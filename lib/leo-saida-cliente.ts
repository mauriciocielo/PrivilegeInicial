// ============================================================
// PRIVILEGE LÉO — SAÍDA DO CLIENTE: APAGAR OS DADOS (LGPD) E CANCELAR COM MOTIVO
// ============================================================
// "Apagar meus dados" pelo WhatsApp, com confirmação "APAGAR TUDO" em até 10 minutos.
// Apaga tudo o que o Léo guarda do cliente (lançamentos, contas, agenda, metas, memórias, conversas)
// e anonimiza a assinatura. Ficam só o registro dos aceites do termo (prova do consentimento)
// e as cobranças pagas (obrigação fiscal), que não guardam dados financeiros pessoais.
//
// "Cancelar minha assinatura": o Léo pergunta o motivo (vai para o painel) e avisa a equipe.

import crypto from 'crypto';
import db from './prisma';

const MINUTOS_PARA_CONFIRMAR = 10;
const MINUTOS_PARA_MOTIVO = 30;

/** Tabelas que nunca são apagadas: o histórico de aceites comprova o consentimento (LGPD art. 8º, §2º). */
const TABELAS_PRESERVADAS = new Set(['financas_pessoais_aceites', 'financas_pessoais_assinaturas']);

/** Colunas da assinatura mantidas na anonimização (cobrança, plano, consentimento e métricas sem dado pessoal). */
const COLUNAS_ASSINATURA_MANTIDAS = new Set([
  'id', 'user_id', 'nome', 'email', 'phone', 'plano', 'valor_mensal', 'valor_renovacao', 'valido_ate', 'status',
  'origem', 'gateway', 'utm_source', 'created_at', 'updated_at', 'termo_versao_aceita', 'termo_aceito_em',
  'termo_pedido_em', 'nps_nota', 'motivo_cancelamento', 'motivo_cancelamento_texto', 'cancelamento_pedido_em',
  'cancelamento_solicitado_em', 'exclusao_pedida_em', 'dados_excluidos_em',
]);

export const MOTIVOS_CANCELAMENTO: Record<string, string> = {
  preco: 'Preço',
  sem_uso: 'Não usei / sem tempo',
  faltou_funcao: 'Faltou alguma função',
  problema: 'Erro ou problema no Léo',
  outro: 'Outro motivo',
};

let colunasOk = false;
export async function ensureSaidaClienteColumns() {
  if (colunasOk) return;
  for (const col of [
    'exclusao_pedida_em TIMESTAMP',
    'dados_excluidos_em TIMESTAMP',
    'cancelamento_pedido_em TIMESTAMP',
    'cancelamento_solicitado_em TIMESTAMP',
    'motivo_cancelamento TEXT',
    'motivo_cancelamento_texto TEXT',
  ]) {
    await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ${col}`);
  }
  colunasOk = true;
}

// ------------------------------------------------------------
// Reconhecimento das mensagens
// ------------------------------------------------------------

/** "Apagar meus dados", "exclua minha conta", "quero que você apague tudo sobre mim"... */
export function pedeExclusaoDeDados(texto: string): boolean {
  const t = String(texto || '').toLowerCase().trim();
  if (t.length > 160) return false;
  return (
    /\b(apag|exclu|delet|remov|elimin)\w*\s+(todos\s+)?(os\s+)?(meus\s+dados|minhas\s+informa[cç][oõ]es|minha\s+conta|meu\s+cadastro)\b/.test(t) ||
    /\b(apag|exclu|delet)\w*\s+tudo\s+((o\s+)?que\s+(voc[eê]|vc)\s+(sabe|tem|guardou)|sobre\s+mim|de\s+mim|meu)\b/.test(t) ||
    /\bexclus[aã]o\s+(dos\s+)?(meus\s+)?dados\b/.test(t)
  );
}

export function ehConfirmacaoExclusao(texto: string): boolean {
  return /^\s*apagar\s+tudo\s*[.!]*\s*$/i.test(String(texto || ''));
}

/** "Cancelar minha assinatura", "quero cancelar o Léo", "não quero mais o plano"... */
export function pedeCancelamento(texto: string): boolean {
  const t = String(texto || '').toLowerCase().trim();
  if (t.length > 160 || t.endsWith('?')) return false;
  // "Cancelar a assinatura da Netflix / o plano da Vivo" é sobre outra empresa, não sobre o Léo
  const outraEmpresa = /\b(assinatura|plano|servi[cç]o|mensalidade)\s+(d[aoe]s?|n[ao]s?|com\s+[ao]?)\s+(?!l[eé]o\b|privilege\b)\w/.test(t);
  if (outraEmpresa) return false;
  return (
    /\b(cancel\w*|encerr\w*)\s+(a\s+|o\s+|minha\s+|meu\s+)?(assinatura|plano|l[eé]o|privilege|servi[cç]o|mensalidade)\b/.test(t) ||
    /\bn[aã]o\s+quero\s+mais\s+(a\s+|o\s+)?(assinatura|plano|l[eé]o|servi[cç]o|usar)\b/.test(t)
  );
}

/** Resposta à pergunta do motivo: número da lista ou texto livre. */
export function classificarMotivoCancelamento(texto: string): { codigo: string; texto: string } {
  const t = String(texto || '').trim();
  const n = t.match(/^\s*([1-5])\b/);
  const porNumero = ['preco', 'sem_uso', 'faltou_funcao', 'problema', 'outro'];
  if (n) return { codigo: porNumero[Number(n[1]) - 1], texto: t.slice(0, 500) };
  const l = t.toLowerCase();
  if (/\b(caro|pre[cç]o|valor|dinheiro|grana|pagar|custo)\b/.test(l)) return { codigo: 'preco', texto: t.slice(0, 500) };
  if (/\b(tempo|n[aã]o\s+us(o|ei|ava)|esque[cç]o|esqueci|n[aã]o\s+consigo\s+usar)\b/.test(l)) return { codigo: 'sem_uso', texto: t.slice(0, 500) };
  if (/\b(falt(a|ou)|n[aã]o\s+tem|queria\s+que|fun[cç][aã]o|integra[cç][aã]o)\b/.test(l)) return { codigo: 'faltou_funcao', texto: t.slice(0, 500) };
  if (/\b(erro|bug|problema|n[aã]o\s+funciona|travou|errado|errou)\b/.test(l)) return { codigo: 'problema', texto: t.slice(0, 500) };
  return { codigo: 'outro', texto: t.slice(0, 500) };
}

/** "Desisti", "não quero mais cancelar", "deixa", "vou continuar"... */
export function desisteDoCancelamento(texto: string): boolean {
  return /^\s*(desist\w*|deixa(\s+pra\s+l[aá])?|esquece|n[aã]o\s+(quero\s+mais\s+)?cancel\w*|vou\s+(continuar|ficar)|mudei\s+de\s+ideia|fico)\b/i.test(
    String(texto || '')
  );
}

/**
 * A mensagem responde à pergunta do motivo? Número da lista, ou um texto sem valor em dinheiro
 * (um "gastei 50 no mercado" é lançamento, não motivo).
 */
export function pareceRespostaDeMotivo(texto: string): boolean {
  const t = String(texto || '').trim();
  if (/^\s*[1-5]\s*([.)\-–:]|$|\s)/.test(t)) return true;
  if (t.length > 400 || t.endsWith('?')) return false;
  if (/\b(gastei|paguei|comprei|recebi|ganhei|lan[cç]a|anota)\b/i.test(t) || /(r\$\s*)?\d+[.,]?\d*\s*(reais|conto|pila)?/i.test(t)) {
    return /\b(caro|pre[cç]o|valor|tempo|fun[cç][aã]o|erro|problema|motivo)\b/i.test(t);
  }
  return true;
}

export function mensagemPedidoConfirmacaoExclusao(primeiroNome: string): string {
  return [
    `⚠️ *${primeiroNome}, você pediu para apagar seus dados.*`,
    ``,
    `Vou apagar *para sempre*: lançamentos, contas fixas, cartões, metas, agenda, documentos, memórias do Léo e o histórico das nossas conversas. Seu acesso ao Léo também é encerrado.`,
    ``,
    `Ficam guardados só o registro de que você aceitou o termo e os pagamentos já feitos, porque a lei obriga.`,
    ``,
    `💾 Se quiser uma cópia antes, baixe em Perfil → *Baixar Meus Dados* no painel.`,
    ``,
    `👉 Para confirmar, responda *APAGAR TUDO* em até ${MINUTOS_PARA_CONFIRMAR} minutos. Qualquer outra resposta cancela o pedido.`,
  ].join('\n');
}

export function mensagemPerguntaMotivo(primeiroNome: string): string {
  return [
    `😔 *Poxa, ${primeiroNome}. Antes de eu passar seu pedido para a equipe, me conta o motivo?*`,
    `Isso me ajuda a melhorar. É só responder o número:`,
    ``,
    `*1.* Preço`,
    `*2.* Não usei / sem tempo`,
    `*3.* Faltou alguma função`,
    `*4.* Erro ou problema no Léo`,
    `*5.* Outro (pode escrever)`,
  ].join('\n');
}

// ------------------------------------------------------------
// Banco
// ------------------------------------------------------------

interface AssinaturaSaida {
  id: string;
  user_id: string | null;
  nome: string;
  phone: string | null;
  status: string;
  exclusao_ativa: boolean | null;
  cancelamento_ativo: boolean | null;
}

async function assinaturaDoTelefone(cleanPhone: string): Promise<AssinaturaSaida | null> {
  const suf = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (suf.length !== 8) return null;
  await ensureSaidaClienteColumns();
  const rows = await db.$queryRawUnsafe<AssinaturaSaida[]>(
    // As colunas são TIMESTAMP sem fuso. Compare com o relógio local do próprio banco.
    `SELECT id, user_id, nome, phone, status,
       exclusao_pedida_em <= LOCALTIMESTAMP AND exclusao_pedida_em > LOCALTIMESTAMP - $2::int * INTERVAL '1 minute' AS exclusao_ativa,
       cancelamento_pedido_em <= LOCALTIMESTAMP AND cancelamento_pedido_em > LOCALTIMESTAMP - $3::int * INTERVAL '1 minute' AS cancelamento_ativo
     FROM financas_pessoais_assinaturas
     WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
       AND dados_excluidos_em IS NULL
     ORDER BY updated_at DESC LIMIT 1`,
    suf, MINUTOS_PARA_CONFIRMAR, MINUTOS_PARA_MOTIVO
  );
  return rows[0] || null;
}

const nomeSeguro = (n: string) => /^[a-z0-9_]+$/.test(n);

/**
 * Apaga os dados do Léo de um cliente. Só toca em tabelas do produto (financas_pessoais_*, open_finance_*)
 * e só nas linhas das chaves dele (phone:<8 dígitos> e user:<id>).
 */
export async function executarExclusaoDadosLeo(p: {
  assinaturaId: string;
  userId: string | null;
  cleanPhone: string;
}): Promise<{ linhasApagadas: number; mensagensApagadas: number }> {
  await ensureSaidaClienteColumns();
  const suf = String(p.cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (suf.length !== 8) throw new Error('Telefone inválido para exclusão.');
  const ownerKeys = [`phone:${suf}`, ...(p.userId ? [`user:${p.userId}`] : [])];

  const tabelas = await db.$queryRawUnsafe<Array<{ table_name: string }>>(
    `SELECT DISTINCT table_name FROM information_schema.columns
     WHERE table_schema = current_schema() AND column_name = 'owner_key'
       AND (table_name LIKE 'financas\\_pessoais\\_%' OR table_name LIKE 'open\\_finance\\_%')`
  );
  let linhasApagadas = 0;
  for (const { table_name } of tabelas) {
    if (!nomeSeguro(table_name) || TABELAS_PRESERVADAS.has(table_name)) continue;
    linhasApagadas += Number(
      await db.$executeRawUnsafe(`DELETE FROM ${table_name} WHERE owner_key = ANY($1::text[])`, ownerKeys).catch(() => 0)
    );
  }

  // Histórico das conversas: só o chat com o número exato do titular (com DDD)
  const digitos = String(p.cleanPhone).replace(/\D/g, '');
  const variantes = Array.from(new Set([digitos, digitos.startsWith('55') ? digitos.slice(2) : `55${digitos}`]));
  const mensagensApagadas = Number(
    await db
      .$executeRawUnsafe(
        `DELETE FROM whatsapp_messages WHERE COALESCE(owner_id, 'default') = 'default' AND chat_id IN (
           SELECT id FROM whatsapp_chats WHERE COALESCE(owner_id, 'default') = 'default' AND REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g') = ANY($1::text[])
         )`,
        variantes
      )
      .catch(() => 0)
  );

  // Assinatura: anonimizada (fica só o necessário para cobrança e para provar o consentimento)
  const colunas = await db.$queryRawUnsafe<Array<{ column_name: string; is_nullable: string; column_default: string | null }>>(
    `SELECT column_name, is_nullable, column_default FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = 'financas_pessoais_assinaturas'`
  );
  const sets: string[] = [];
  for (const c of colunas) {
    if (COLUNAS_ASSINATURA_MANTIDAS.has(c.column_name) || !nomeSeguro(c.column_name)) continue;
    if (c.column_default !== null) sets.push(`${c.column_name} = DEFAULT`);
    else if (c.is_nullable === 'YES') sets.push(`${c.column_name} = NULL`);
  }
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas
     SET nome = 'Titular excluído (LGPD)', email = $2, phone = '', status = 'cancelado',
         motivo_cancelamento = COALESCE(motivo_cancelamento, 'exclusao_lgpd'),
         dados_excluidos_em = NOW(), updated_at = NOW()${sets.length ? `, ${sets.join(', ')}` : ''}
     WHERE id = $1`,
    p.assinaturaId,
    `excluido+${p.assinaturaId}@removido.invalid`
  );

  // Login: tira o acesso ao Léo. Se o usuário só existia para o Léo, anonimiza e bloqueia a senha.
  if (p.userId) {
    const user = await db.user.findUnique({ where: { id: p.userId } }).catch(() => null);
    if (user) {
      const rotasLeo = ['/cliente/dashboard3', '/cliente/financas-pessoais'];
      const outrasRotas = (user.allowedRoutes || []).filter((r) => !rotasLeo.includes(r));
      const soDoLeo = user.role === 'cliente' && (user.empresaIds || []).length === 0 && outrasRotas.length === 0;
      await db.user
        .update({
          where: { id: user.id },
          data: soDoLeo
            ? {
                name: 'Titular excluído (LGPD)',
                email: `excluido+${user.id}@removido.invalid`,
                password: crypto.randomBytes(32).toString('hex'),
                phone: null,
                avatarData: null,
                allowedRoutes: [],
              }
            : { allowedRoutes: outrasRotas },
        })
        .catch((err) => console.warn('[Léo] Falha ao bloquear o login após exclusão:', err));
    }
  }

  return { linhasApagadas, mensagensApagadas };
}

async function avisarEquipe(texto: string) {
  try {
    const { encontrarSessaoAdminPorNumero } = await import('./nfse/enviar-whatsapp-nfse');
    const { sendBaileysLiveMessage } = await import('./baileys-manager');
    const ownerId = await encontrarSessaoAdminPorNumero();
    const numero = String(process.env.PRIVILEGE_WHATSAPP_CONTABIL || '554630351018').replace(/\D/g, '');
    if (ownerId) await sendBaileysLiveMessage(numero, texto, undefined, ownerId);
  } catch (err) {
    console.warn('[Léo] Falha ao avisar a equipe:', err);
  }
}

/**
 * Trata "apagar meus dados" (com confirmação) e "cancelar assinatura" (com motivo).
 * Retorna true quando a mensagem foi tratada aqui. Roda antes da trava do termo:
 * o direito de apagar vale mesmo para quem não aceitou.
 */
export async function tratarSaidaClienteWhatsApp(p: {
  cleanPhone: string;
  texto: string;
  enviar: (texto: string) => Promise<any>;
}): Promise<boolean> {
  const texto = String(p.texto || '').trim();
  if (!texto) return false;
  const querApagar = pedeExclusaoDeDados(texto);
  const confirmou = ehConfirmacaoExclusao(texto);
  const querCancelar = pedeCancelamento(texto);

  const a = await assinaturaDoTelefone(p.cleanPhone).catch(() => null);
  if (!a) return false;
  const primeiroNome = String(a.nome || '').trim().split(/\s+/)[0] || 'Cliente';
  const pediuExclusaoAgora = a.exclusao_ativa;
  const aguardandoMotivo = a.cancelamento_ativo;
  if (!querApagar && !confirmou && !querCancelar && !pediuExclusaoAgora && !aguardandoMotivo) return false;

  // Mesmo final com DDD diferente não é o titular: nunca apaga nem cancela a conta de outra pessoa
  const { telefoneConfereComAssinaturaPf } = await import('./financas-pessoais-aprendizado');
  if (!(await telefoneConfereComAssinaturaPf(p.cleanPhone))) return false;

  // 1. Confirmação da exclusão
  if (pediuExclusaoAgora) {
    if (confirmou) {
      let r: { linhasApagadas: number; mensagensApagadas: number };
      try {
        r = await executarExclusaoDadosLeo({ assinaturaId: a.id, userId: a.user_id, cleanPhone: p.cleanPhone });
      } catch (err) {
        console.error(`[Léo] Falha ao apagar os dados da assinatura ${a.id}:`, err);
        await p.enviar(
          `⚠️ ${primeiroNome}, comecei a apagar seus dados mas tive um problema para terminar. Já avisei a equipe da Privilege, que conclui a exclusão em até *1 dia útil* e te confirma aqui.`
        );
        await avisarEquipe(
          `🚨 *Privilege Léo:* falha ao concluir a exclusão LGPD da assinatura ${a.id} (WhatsApp ${String(p.cleanPhone).replace(/\D/g, '')}). Conclua manualmente e confirme com o cliente.`
        );
        return true;
      }
      console.log(`[Léo] Dados apagados a pedido do titular (assinatura ${a.id}): ${r.linhasApagadas} linhas, ${r.mensagensApagadas} mensagens.`);
      await p.enviar(
        [
          `🗑️ *Pronto, ${primeiroNome}. Seus dados foram apagados.*`,
          `Lançamentos, contas, agenda, memórias e conversas não existem mais aqui. Seu acesso ao Léo foi encerrado.`,
          ``,
          `Obrigado por ter usado o Privilege Léo. Se um dia quiser voltar, é só chamar. 💚`,
        ].join('\n')
      );
      await avisarEquipe(`🗑️ *Privilege Léo:* um cliente apagou os dados pela LGPD (assinatura ${a.id}). Se houver cobrança recorrente no gateway, cancele por lá.`);
      return true;
    }
    // Qualquer outra resposta desiste da exclusão
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET exclusao_pedida_em = NULL WHERE id = $1`, a.id);
    if (!querApagar) {
      await p.enviar(`👍 Tudo certo, ${primeiroNome}: *não apaguei nada*. Seus dados continuam aqui.`);
      // Resposta curta ("não", "deixa") termina aqui; mensagem de verdade (um gasto, uma pergunta) segue o fluxo
      return texto.length <= 25;
    }
  }

  // 2. Pedido de exclusão
  if (querApagar) {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET exclusao_pedida_em = NOW() WHERE id = $1`, a.id);
    await p.enviar(mensagemPedidoConfirmacaoExclusao(primeiroNome));
    return true;
  }
  if (confirmou) {
    await p.enviar(`Para apagar seus dados, primeiro me mande *"apagar meus dados"*. Eu explico o que sai e peço a confirmação.`);
    return true;
  }

  // 3. Motivo do cancelamento (resposta à pergunta)
  if (aguardandoMotivo && !querCancelar) {
    if (desisteDoCancelamento(texto)) {
      await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET cancelamento_pedido_em = NULL WHERE id = $1`, a.id);
      await p.enviar(`💚 Que bom, ${primeiroNome}! Sigo com você. Pode me mandar seus gastos normalmente.`);
      return true;
    }
    if (!pareceRespostaDeMotivo(texto)) {
      // Mandou outra coisa (um gasto, uma pergunta): esquece o pedido e segue o fluxo normal
      await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET cancelamento_pedido_em = NULL WHERE id = $1`, a.id);
      return false;
    }
    const motivo = classificarMotivoCancelamento(texto);
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_assinaturas
       SET motivo_cancelamento = $1, motivo_cancelamento_texto = $2, cancelamento_pedido_em = NULL,
           cancelamento_solicitado_em = NOW(), updated_at = NOW()
       WHERE id = $3`,
      motivo.codigo,
      motivo.texto,
      a.id
    );
    await p.enviar(
      [
        `📝 Anotado, ${primeiroNome}. Obrigado pela sinceridade.`,
        `Passei seu pedido de cancelamento para a equipe da Privilege: eles confirmam com você aqui em até *1 dia útil*, e nenhuma nova cobrança é feita depois disso.`,
        motivo.codigo === 'problema'
          ? `\nSe quiser, me conta o que deu errado que eu já repasso. Às vezes dá pra resolver na hora.`
          : motivo.codigo === 'preco'
            ? `\n💡 Se for o valor, o *plano anual* sai por R$ 29,90/mês. Posso pedir para a equipe te oferecer?`
            : '',
        `\n_Se quiser também apagar seus dados, é só mandar "apagar meus dados"._`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    await avisarEquipe(
      [
        `🚪 *Privilege Léo — pedido de cancelamento*`,
        `• *Cliente:* ${a.nome}`,
        `• *WhatsApp:* ${String(p.cleanPhone).replace(/\D/g, '')}`,
        `• *Motivo:* ${MOTIVOS_CANCELAMENTO[motivo.codigo]}${motivo.texto && !/^\s*[1-5]\s*$/.test(motivo.texto) ? ` — "${motivo.texto}"` : ''}`,
        ``,
        `Confirme com o cliente e mude o status em Assinantes PF (e no gateway, se houver cobrança recorrente).`,
      ].join('\n')
    );
    return true;
  }

  // 4. Pedido de cancelamento: pergunta o motivo
  if (querCancelar) {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET cancelamento_pedido_em = NOW() WHERE id = $1`, a.id);
    await p.enviar(mensagemPerguntaMotivo(primeiroNome));
    return true;
  }

  return false;
}
