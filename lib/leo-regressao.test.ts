// ============================================================
// BANCO DE PERGUNTAS DE TESTE DO PRIVILEGE LÉO (regressão antes de publicar)
// ============================================================
// Perguntas reais de clientes passando pelo fluxo completo do WhatsApp (processIncomingMessage),
// com banco e IA reais; só o envio ao WhatsApp é simulado. Consome chamadas de IA, então só roda com:
//   LEO_REGRESSAO=1 npx vitest run lib/leo-regressao.test.ts
// Cria um assinante de teste com telefone aleatório e apaga tudo no final.

import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';

const RODAR = process.env.LEO_REGRESSAO === '1';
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
      crypto.randomUUID(),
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
    ]) {
      await db.$executeRawUnsafe(`DELETE FROM ${t} WHERE owner_key = ANY($1::text[])`, KEYS).catch(() => {});
    }
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_aceites WHERE phone = $1`, PHONE).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_assinaturas WHERE phone = $1`, PHONE).catch(() => {});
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
});
