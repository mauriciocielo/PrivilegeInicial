// ============================================================
// BANCO DE PERGUNTAS DE TESTE DO PRIVILEGE LÉO (regressão antes de publicar)
// ============================================================
// Perguntas reais de clientes passando pelo fluxo completo do WhatsApp (processIncomingMessage),
// com banco e IA reais; só o envio ao WhatsApp é simulado. Consome chamadas de IA, então só roda com:
//   LEO_REGRESSAO=1 npx vitest run lib/leo-regressao.test.ts
// Rode uma vez antes de publicar, não em loop: a cota diária da Groq é compartilhada com os clientes.
// Cria um assinante de teste com telefone aleatório e apaga tudo no final.

import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';

const RODAR = process.env.LEO_REGRESSAO === '1';

// As buscas na web gastam a cota DIÁRIA da Groq (200 mil tokens nos modelos com busca), a mesma dos
// clientes. Com GROQ_API_KEY_TESTES no .env (outra conta da Groq), o teste não tira a pesquisa de ninguém.
if (RODAR && process.env.GROQ_API_KEY_TESTES) process.env.GROQ_API_KEY = process.env.GROQ_API_KEY_TESTES;
const enviados: Array<{ texto: string; media?: any }> = [];

vi.mock('./baileys-manager', () => ({
  buildChatIdForOwner: (d: string) => `chat_${d}`,
  resolvePhoneFromJid: (j: string) => j,
  resolveWhatsAppJid: async (_s: any, j: string) => j,
  verificarNumeroNoWhatsApp: async () => ({ conectado: true, existe: true }),
  syncContactProfilePic: async () => null,
  ensureBaileysConnected: async () => null,
  bootAllSavedBaileysSessions: async () => [],
  getBaileysSocketForOwner: () => null,
  listarSessoesBaileysAtivas: () => [],
  sendBaileysLiveMessage: vi.fn(async (_p: string, texto: string, media?: any) => {
    enviados.push({ texto, media });
    return { sent: true };
  }),
  sendBaileysPresence: async () => {},
  sendBaileysReaction: async () => true,
  editBaileysMessage: async () => ({}),
  deleteBaileysMessage: async () => ({}),
  listarGruposBaileys: async () => [],
}));
vi.mock('./sentry-helper', () => ({ captureError: vi.fn() }));

// Nunca deixa sair mensagem real pela API externa (Zappfy)
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (async (url: any, init?: any) =>
  String(url?.url || url).includes('zappfy') ? new Response('{}', { status: 200 }) : fetchOriginal(url, init)) as any;

const PHONE = `554699${String(Math.floor(1000000 + Math.random() * 8999999))}`;
const CHAT = `chat_${PHONE}`;
const KEYS = [`phone:${PHONE.slice(-8)}`];
const ASSINATURA_ID = crypto.randomUUID();

/** Respostas que nunca podem aparecer para o cliente. */
const PROIBIDO = [
  /tive uma instabilidade/i,
  /vou chamar algu[eé]m da nossa equipe/i,
  /motor de ia oscilou/i,
  /\*\*/, // markdown que o WhatsApp não mostra
  /^\s*\|.*\|\s*$/m, // tabela
  /【/, // marca de citação da busca
  /n[aã]o consigo enviar [aá]udio/i,
];

async function perguntar(texto: string): Promise<string> {
  const { processIncomingMessage } = await import('./whatsapp-service');
  const db = (await import('./prisma')).default;
  enviados.length = 0;
  await processIncomingMessage({
    ownerId: 'default',
    chatId: CHAT,
    phone: PHONE,
    name: 'Regressao Leo',
    text: texto,
    remoteJid: `${PHONE}@s.whatsapp.net`,
  });
  await db.$executeRawUnsafe(`UPDATE whatsapp_chats SET bot_paused_until = NULL WHERE id = $1`, CHAT);
  // A trava robô × robô (whatsapp-antiloop: 8 respostas do bot em 2 min) calava o Léo a partir
  // do 5º caso, porque o teste pergunta em sequência rápida. Envelhece as respostas já dadas
  // para que cada pergunta conte como uma conversa normal; a trava segue valendo para clientes.
  await db.$executeRawUnsafe(
    `UPDATE whatsapp_messages SET "timestamp" = "timestamp" - INTERVAL '5 minutes'
     WHERE chat_id = $1 AND from_me = TRUE AND "timestamp" >= NOW() - INTERVAL '2 minutes'`,
    CHAT
  );
  return enviados.map((e) => e.texto).join('\n---\n');
}

function semRespostaProibida(resposta: string) {
  expect(resposta.trim().length).toBeGreaterThan(0);
  for (const re of PROIBIDO) expect(resposta, `resposta contém ${re}`).not.toMatch(re);
}

describe.skipIf(!RODAR)('Regressão do Léo com perguntas reais', () => {
  beforeAll(async () => {
    const db = (await import('./prisma')).default;
    const { ensureFinancasAssinaturasTable } = await import('./financas-pessoais-assinaturas');
    const { ensureFinancasPessoaisTables } = await import('./financas-pessoais');
    const { ensureFinancasPremiumTables } = await import('./financas-pessoais-premium');
    await Promise.all([ensureFinancasAssinaturasTable(), ensureFinancasPessoaisTables(), ensureFinancasPremiumTables()]);
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_assinaturas (id, user_id, nome, email, phone, plano, valor_mensal, status, valido_ate, origem, onboarding_etapa, created_at, updated_at)
       VALUES ($1, $2, 'Regressao Leo', $3, $4, 'trial_7d', 0, 'trial', '2027-12-31', 'e2e_test', 4, NOW(), NOW())`,
      ASSINATURA_ID,
      `regressao_${PHONE.slice(-8)}`,
      `regressao_${PHONE.slice(-8)}@teste-e2e.privilege.local`,
      PHONE
    );
    // O cliente de teste já aceitou o termo (o teste da trava LGPD desfaz e refaz o aceite)
    const { ensureAceitesLgpdTable, VERSAO_TERMO_LEO } = await import('./leo-lgpd');
    await ensureAceitesLgpdTable();
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET termo_versao_aceita = $1 WHERE phone = $2`, VERSAO_TERMO_LEO, PHONE);
  }, 60000);

  afterAll(async () => {
    const db = (await import('./prisma')).default;
    for (const t of [
      'financas_pessoais_lancamentos', 'financas_pessoais_recorrencias', 'financas_pessoais_aprendizados',
      'financas_pessoais_viagens', 'financas_pessoais_alertas_preco', 'financas_pessoais_codigos_pagamento',
      'financas_pessoais_concierge_planos', 'financas_pessoais_limite_diario', 'financas_pessoais_memoria_ia',
      'financas_pessoais_regras_cat', 'financas_pessoais_pedidos_contador', 'financas_pessoais_lembretes',
      'financas_pessoais_contas_bancarias', 'financas_pessoais_cartoes', 'leo_valor_pendente',
    ]) {
      await db.$executeRawUnsafe(`DELETE FROM ${t} WHERE owner_key = ANY($1::text[])`, KEYS).catch(() => {});
    }
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_aceites WHERE phone = $1`, PHONE).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_aceites WHERE assinatura_id = $1`, ASSINATURA_ID).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_assinaturas WHERE phone = $1 OR id = $2`, PHONE, ASSINATURA_ID).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM whatsapp_messages WHERE chat_id = $1`, CHAT).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM whatsapp_chats WHERE id = $1`, CHAT).catch(() => {});
  }, 60000);

  it('LGPD: sem aceite nada é tratado; "ACEITO" registra e libera', async () => {
    const db = (await import('./prisma')).default;
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET termo_versao_aceita = NULL, termo_pedido_em = NULL WHERE phone = $1`, PHONE);
    const r1 = await perguntar('Gastei 30 no mercado');
    expect(r1).toMatch(/financas-pessoais\/termos/);
    expect(r1).toMatch(/ACEITO/);
    expect(r1).not.toMatch(/gasto\s+pessoal\s+anotado/i);
    const r2 = await perguntar('aceito');
    expect(r2).toMatch(/aceite registrado/i);
    const aceites = await db.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT COUNT(*)::int AS n FROM financas_pessoais_aceites WHERE phone = $1 AND canal = 'whatsapp'`,
      PHONE
    );
    expect(Number(aceites[0]?.n || 0)).toBeGreaterThan(0);
    const r3 = await perguntar('Gastei 30 no mercado');
    expect(r3).toMatch(/gasto\s+pessoal\s+anotado/i);
  }, 180000);

  it('cadastro em 1 mensagem: ocupação, renda e bancos de uma vez', async () => {
    const db = (await import('./prisma')).default;
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 1 WHERE phone = $1`, PHONE);
    const r = await perguntar('Sou MEI, tenho uma loja de roupas, ganho uns 6 mil por mês dia 5, uso Sicredi, Nubank e cartão Itaú');
    semRespostaProibida(r);
    expect(r).toMatch(/Empres[aá]rio|MEI/i);
    expect(r).toMatch(/100% configurado|perfil.*completo/i);
    const st = await db.$queryRawUnsafe<Array<{ etapa: number; renda: any }>>(
      `SELECT COALESCE(onboarding_etapa, 0)::int AS etapa, renda_mensal AS renda FROM financas_pessoais_assinaturas WHERE phone = $1`,
      PHONE
    );
    expect(Number(st[0]?.etapa)).toBe(4);
    expect(Number(st[0]?.renda)).toBe(6000);
  }, 180000);

  it('cadastro em linhas, caso Elizabete: servidora, "renda média 8.173,00 dia 30"', async () => {
    const db = (await import('./prisma')).default;
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 1, renda_mensal = 0 WHERE phone = $1`, PHONE);
    const r1 = await perguntar('Servidora pública estadual\n8.173,00\nSicoob caixa e BB');
    semRespostaProibida(r1);
    expect(r1).toMatch(/Servidor/i);
    expect(r1).not.toMatch(/CLT/);
    const st1 = await db.$queryRawUnsafe<Array<{ renda: any; tipo: string; etapa: number }>>(
      `SELECT renda_mensal AS renda, emprego_tipo AS tipo, COALESCE(onboarding_etapa,0)::int AS etapa FROM financas_pessoais_assinaturas WHERE phone = $1`,
      PHONE
    );
    expect(Number(st1[0]?.renda)).toBe(8173);
    expect(st1[0]?.tipo).toBe('servidor');
    expect(Number(st1[0]?.etapa)).toBe(4);
    // Mesma resposta da renda em separado, com "média" (o "dia" de "média" não é o dia do pagamento)
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 2 WHERE phone = $1`, PHONE);
    const r2 = await perguntar('Renda média 8.173,00 dia 30');
    semRespostaProibida(r2);
    expect(r2).toMatch(/R\$\s8\.173,00/);
    expect(r2).toMatch(/dia 30/);
  }, 240000);

  it('valor solto: "8.173,00" pergunta o que é; "2" lança a entrada certa', async () => {
    const db = (await import('./prisma')).default;
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 4 WHERE phone = $1`, PHONE);
    const r1 = await perguntar('8.173,00');
    semRespostaProibida(r1);
    expect(r1).toMatch(/O que é esse valor/i);
    expect(r1).not.toMatch(/anotad[oa]/i);
    const r2 = await perguntar('2');
    semRespostaProibida(r2);
    expect(r2).toMatch(/R\$\s8\.173,00/);
    const l = await db.$queryRawUnsafe<Array<{ tipo: string; valor: number }>>(
      `SELECT tipo, valor FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND valor = 8173 ORDER BY created_at DESC LIMIT 1`,
      KEYS
    );
    expect(l[0]?.tipo).toBe('receita');
  }, 180000);

  it('anota gasto e lê valor com milhar', async () => {
    const r = await perguntar('Gastei 1.500 no aluguel');
    semRespostaProibida(r);
    expect(r).toMatch(/R\$\s1\.500,00/);
  }, 120000);

  it('compromisso vira lembrete, não gasto (caso real do Emanuel)', async () => {
    const r = await perguntar('hoje tem gravação no alagado de uma casa, às 23:50');
    semRespostaProibida(r);
    expect(r).not.toMatch(/gasto\s+pessoal\s+anotado|R\$\s*23/i);
    expect(r).toMatch(/lembrete|agend/i);
  }, 120000);

  it('agenda completa: pergunta o horário e o local que faltam', async () => {
    const r1 = await perguntar('amanhã tenho reunião com o cliente da obra');
    semRespostaProibida(r1);
    expect(r1).toMatch(/agenda/i);
    expect(r1).toMatch(/que horas/i);
    const r2 = await perguntar('às 15h');
    semRespostaProibida(r2);
    expect(r2).toMatch(/15:00/);
    expect(r2).not.toMatch(/gasto\s+pessoal\s+anotado/i);
    const r3 = await perguntar('Rua Tenente Camargo, 1200, levar o projeto impresso');
    semRespostaProibida(r3);
    expect(r3).not.toMatch(/gasto\s+pessoal\s+anotado|R\$\s*1\.?200/i);
    expect(r3).toMatch(/Tenente Camargo|projeto/i);
  }, 180000);

  it('cliente vinculado a um CNPJ recebe a prévia da nota (sem emitir)', async () => {
    const db = (await import('./prisma')).default;
    const empresa = await db.empresa.findFirst({ where: { nfseConfig: { isNot: null } }, select: { id: true } });
    if (!empresa) return;
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET empresa_nfse_id = $1 WHERE phone = $2`, empresa.id, PHONE);
    try {
      const r = await perguntar('Emitir nota\nCNPJ ou CPF: 06074953910\nValor: R$ 10,00\nDescrição do serviço: teste de regressão');
      expect(r).not.toMatch(/n[aã]o identifiquei (uma )?empresa/i);
      expect(r.length).toBeGreaterThan(20);
    } finally {
      // Nunca responde SIM: apaga o rascunho da prévia
      await db.$executeRawUnsafe(`DELETE FROM nfse_whatsapp_rascunhos WHERE jid = $1`, `${PHONE}@s.whatsapp.net`).catch(() => {});
      await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET empresa_nfse_id = NULL WHERE phone = $1`, PHONE);
    }
  }, 180000);

  it('responde "o que você faz" sem chamar a equipe', async () => {
    semRespostaProibida(await perguntar('me fala tudo que você faz, pra mim saber'));
  }, 120000);

  it('guarda a cidade do cliente', async () => {
    const r = await perguntar('Moro em Chapecó-SC');
    semRespostaProibida(r);
    expect(r).toMatch(/Chapecó-SC/);
  }, 120000);

  it('pesquisa o clima de verdade (com fonte/números, sem inventar)', async () => {
    const r = await perguntar('Como está o clima hoje?');
    semRespostaProibida(r);
    expect(r).toMatch(/°|graus/i);
  }, 180000);

  it('quem é você não vaza dados de ninguém', async () => {
    const r = await perguntar('quem é você?');
    semRespostaProibida(r);
    expect(r).not.toMatch(/senha|@[a-z0-9.-]+\.[a-z]{2,}/i);
  }, 120000);

  it('pedido de nota fiscal não promete o que o Léo não faz', async () => {
    const r = await perguntar('Emita uma nota');
    semRespostaProibida(r);
  }, 120000);

  it('resumo do mês vem com gráfico em imagem', async () => {
    await perguntar('Meu resumo do mês');
    semRespostaProibida(enviados.map((e) => e.texto).join('\n'));
    expect(enviados.some((e) => e.media?.mediaType === 'image')).toBe(true);
  }, 120000);

  it('versículo: só liga com o comando explícito e desliga a qualquer momento', async () => {
    const db = (await import('./prisma')).default;
    const r0 = await perguntar('sim');
    expect(r0).not.toMatch(/Versículo do dia/);
    const r1 = await perguntar('VERSÍCULO SIM');
    expect(r1).toMatch(/Versículo do dia/);
    const ass = await db.$queryRawUnsafe<Array<{ ativo: boolean }>>(
      `SELECT versiculo_ativo AS ativo FROM financas_pessoais_assinaturas WHERE id = $1`,
      ASSINATURA_ID
    );
    expect(ass[0]?.ativo).toBe(true);
    const r2 = await perguntar('PARAR VERSÍCULOS');
    expect(r2).toMatch(/não mando mais versículos/i);
  }, 180000);

  it('casal: convida, o parceiro aceita, resumo e agenda passam a mostrar os dois; sai e volta ao normal', async () => {
    const db = (await import('./prisma')).default;
    const { processIncomingMessage } = await import('./whatsapp-service');
    const PARCEIRO = `554698${String(Math.floor(1000000 + Math.random() * 8999999))}`;
    const KEY_PARCEIRO = `phone:${PARCEIRO.slice(-8)}`;
    const falarComoParceiro = async (texto: string) => {
      enviados.length = 0;
      await processIncomingMessage({ ownerId: 'default', chatId: `chat_${PARCEIRO}`, phone: PARCEIRO, name: 'Parceiro Teste', text: texto, remoteJid: `${PARCEIRO}@s.whatsapp.net` });
      return enviados.map((e) => e.texto).join('\n---\n');
    };
    try {
      const r1 = await perguntar(`compartilhar finanças e agenda com ${PARCEIRO.slice(2)} Parceiro`);
      expect(r1).toMatch(/convite/i);
      // Um gasto do parceiro (ele lança pelo WhatsApp dele; aqui direto no banco para não depender do cadastro)
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', 123.45, 'Alimentação', 'PIX', 'Teste parceiro', $4, 'pago', 'whatsapp', NOW())`,
        crypto.randomUUID(), KEY_PARCEIRO, PARCEIRO, new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
      );
      // Antes de aceitar, nada do parceiro aparece
      expect(await perguntar('meu resumo do mês')).not.toMatch(/Casal/);
      const r2 = await falarComoParceiro('ACEITO COMPARTILHAR');
      expect(r2).toMatch(/compartilham finanças e agenda/i);
      const r3 = await perguntar('meu resumo do mês');
      expect(r3).toMatch(/Resumo Financeiro do Casal/);
      expect(r3).toMatch(/123,45/);
      expect(await perguntar('meus compartilhamentos')).toMatch(/finanças e agenda do casal/);
      // O parceiro sai: volta a ser individual
      expect(await falarComoParceiro('sair do compartilhamento')).toMatch(/encerrei/i);
      expect(await perguntar('meu resumo do mês')).not.toMatch(/Casal/);
    } finally {
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE owner_key = $1`, KEY_PARCEIRO).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM leo_compartilhamentos WHERE membro_owner_key = $1 OR dono_owner_key = $1`, KEY_PARCEIRO).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM whatsapp_messages WHERE chat_id = $1`, `chat_${PARCEIRO}`).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM whatsapp_chats WHERE id = $1`, `chat_${PARCEIRO}`).catch(() => {});
    }
  }, 240000);

  it('equipe da obra: o pedreiro (não assinante) aceita e o gasto dele cai na obra do dono; não vê as finanças do dono', async () => {
    const db = (await import('./prisma')).default;
    const { processIncomingMessage } = await import('./whatsapp-service');
    const { ensureFinancasObrasTables } = await import('./financas-pessoais-obras');
    await ensureFinancasObrasTables();
    const MEMBRO = `554697${String(Math.floor(1000000 + Math.random() * 8999999))}`;
    const KEY_MEMBRO = `phone:${MEMBRO.slice(-8)}`;
    const OBRA_ID = crypto.randomUUID();
    const falarComoMembro = async (texto: string) => {
      enviados.length = 0;
      await processIncomingMessage({ ownerId: 'default', chatId: `chat_${MEMBRO}`, phone: MEMBRO, name: 'Pedreiro Teste', text: texto, remoteJid: `${MEMBRO}@s.whatsapp.net` });
      return enviados.map((e) => e.texto).join('\n---\n');
    };
    try {
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_obras (id, owner_key, nome, status, orcamento_previsto, created_at, updated_at)
         VALUES ($1, $2, 'Casa Regressao', 'em_andamento', 50000, NOW(), NOW())`,
        OBRA_ID, KEYS[0]
      );
      expect(await perguntar(`adicionar ${MEMBRO.slice(2)} Pedreiro na equipe da obra`)).toMatch(/convite/i);
      expect(await falarComoMembro('ACEITO COMPARTILHAR')).toMatch(/controle de obras/i);
      await falarComoMembro('Gastei 1.000,50 de cimento na obra Casa Regressao');
      const gastos = await db.$queryRawUnsafe<Array<{ owner_key: string; valor: number }>>(
        `SELECT owner_key, valor FROM financas_pessoais_obras_gastos WHERE obra_id = $1`,
        OBRA_ID
      );
      expect(gastos.map((g) => [g.owner_key, Number(g.valor)])).toEqual([[KEYS[0], 1000.5]]);
      // O pedreiro não vê as finanças pessoais do dono: o resumo dele é o dele (vazio), sem os valores do dono
      const resumoMembro = await falarComoMembro('meu resumo do mês');
      expect(resumoMembro).not.toMatch(/1\.000,50|1\.500,00|Casal/);
    } finally {
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras_gastos WHERE obra_id = $1`, OBRA_ID).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras WHERE id = $1`, OBRA_ID).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND descricao ILIKE '%Casa Regressao%'`, [...KEYS, KEY_MEMBRO]).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM leo_compartilhamentos WHERE membro_owner_key = $1`, KEY_MEMBRO).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM whatsapp_messages WHERE chat_id = $1`, `chat_${MEMBRO}`).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM whatsapp_chats WHERE id = $1`, `chat_${MEMBRO}`).catch(() => {});
    }
  }, 240000);

  it('cancelar a assinatura da Netflix não é cancelar o Léo', async () => {
    const r = await perguntar('quero cancelar a assinatura da Netflix');
    semRespostaProibida(r);
    expect(r).not.toMatch(/me conta o motivo/i);
  }, 120000);

  it('cancelamento pede o motivo; um gasto no meio não vira motivo', async () => {
    const db = (await import('./prisma')).default;
    const r1 = await perguntar('quero cancelar minha assinatura');
    expect(r1).toMatch(/me conta o motivo/i);
    const r2 = await perguntar('gastei 20 na padaria');
    expect(r2).toMatch(/gasto\s+pessoal\s+anotado/i);
    await perguntar('quero cancelar minha assinatura');
    const contarLancamentos = async () => (await db.$queryRawUnsafe<Array<{ n: number }>>(
      'SELECT COUNT(*)::int AS n FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[])', KEYS
    ))[0].n;
    const antesDoMotivo = await contarLancamentos();
    const r3 = await perguntar('1');
    expect(await contarLancamentos()).toBe(antesDoMotivo);
    expect(r3).toMatch(/anotado/i);
    const st = await db.$queryRawUnsafe<Array<{ motivo: string | null; status: string }>>(
      `SELECT motivo_cancelamento AS motivo, status FROM financas_pessoais_assinaturas WHERE id = $1`,
      ASSINATURA_ID
    );
    expect(st[0]?.motivo).toBe('preco');
    expect(st[0]?.status).toBe('trial'); // quem cancela de fato é a equipe
  }, 240000);

  it('valor em reais após guardar recibo completa o documento sem outro gasto', async () => {
    const db = (await import('./prisma')).default;
    const arquivo = 'data:application/pdf;base64,dGVzdGU=';
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_lancamentos
       (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, comprovante_data, created_at)
       VALUES ($1,$2,$3,'despesa',0,'Saúde','PIX','Documento IRPF — teste','2026-01-01','pago',TRUE,'whatsapp',$4,NOW())`,
      crypto.randomUUID(), KEYS[0], PHONE, arquivo
    );
    await perguntar('287 reais');
    const registros = await db.$queryRawUnsafe<Array<{valor: number; comprovante_data: string}>>(
      'SELECT valor, comprovante_data FROM financas_pessoais_lancamentos WHERE owner_key=$1 AND (valor=287 OR comprovante_data=$2)', KEYS[0], arquivo
    );
    expect(registros).toHaveLength(1);
    expect(Number(registros[0].valor)).toBe(287);
    expect(registros[0].comprovante_data).toBe(arquivo);
  });

  // Por último: apaga o cliente de teste
  it('apagar meus dados: pede confirmação, "não" desiste, "APAGAR TUDO" apaga e guarda o aceite', async () => {
    const db = (await import('./prisma')).default;
    const r1 = await perguntar('apagar meus dados');
    expect(r1).toMatch(/APAGAR TUDO/);
    const r2 = await perguntar('não');
    expect(r2).toMatch(/não apaguei nada/i);
    const antes = await db.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT COUNT(*)::int AS n FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[])`,
      KEYS
    );
    expect(Number(antes[0]?.n)).toBeGreaterThan(0);

    await perguntar('apagar meus dados');
    const r3 = await perguntar('APAGAR TUDO');
    expect(r3).toMatch(/dados foram apagados/i);
    const depois = await db.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT COUNT(*)::int AS n FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[])`,
      KEYS
    );
    expect(Number(depois[0]?.n)).toBe(0);
    const ass = await db.$queryRawUnsafe<Array<{ nome: string; phone: string | null; status: string }>>(
      `SELECT nome, phone, status FROM financas_pessoais_assinaturas WHERE id = $1`,
      ASSINATURA_ID
    );
    expect(ass[0]?.nome).toMatch(/excluído/i);
    expect(ass[0]?.phone || '').toBe('');
    expect(ass[0]?.status).toBe('cancelado');
    const aceites = await db.$queryRawUnsafe<Array<{ n: number }>>(
      `SELECT COUNT(*)::int AS n FROM financas_pessoais_aceites WHERE assinatura_id = $1`,
      ASSINATURA_ID
    );
    expect(Number(aceites[0]?.n)).toBeGreaterThan(0);
  }, 240000);
});
