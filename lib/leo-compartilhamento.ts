// ============================================================
// PRIVILEGE LÉO — COMPARTILHAMENTO (CASAL E EQUIPES)
// ============================================================
// Escopos:
//  • casal      → finanças e agenda em comum: os dois veem os lançamentos, contas, lista de compras
//                 e compromissos um do outro, e os dois recebem os lembretes.
//  • obras/agro/logistica → equipe: o membro trabalha no espaço do DONO. O que ele manda (gasto
//                 da obra, custeio, abastecimento) é gravado no controle do dono. Ele não vê as
//                 finanças pessoais do dono, só o módulo compartilhado.
// Consentimento: quem é convidado recebe o convite no WhatsApp e só entra respondendo
// "ACEITO COMPARTILHAR". Qualquer um dos dois pode sair quando quiser.
// Regra de ouro: telefone confere com DDD; ninguém entra sem aceitar; dado só passa entre quem aceitou.

import crypto from 'crypto';
import db from './prisma';

export type EscopoCompartilhamento = 'casal' | 'obras' | 'agro' | 'logistica';
export type PapelCompartilhamento = 'gestor' | 'operacional';

export const NOME_ESCOPO: Record<EscopoCompartilhamento, string> = {
  casal: 'finanças e agenda do casal',
  obras: 'controle de obras',
  agro: 'controle agro (fazenda e safras)',
  logistica: 'controle da frota',
};

const DIAS_VALIDADE_CONVITE = 7;

let tabelaOk = false;
export async function ensureCompartilhamentoTable() {
  if (tabelaOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS leo_compartilhamentos (
      id TEXT PRIMARY KEY,
      escopo TEXT NOT NULL,
      dono_owner_key TEXT NOT NULL,
      dono_phone TEXT NOT NULL DEFAULT '',
      dono_nome TEXT NOT NULL DEFAULT '',
      dono_user_id TEXT,
      membro_phone TEXT NOT NULL,
      membro_owner_key TEXT NOT NULL,
      membro_nome TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pendente',
      convidado_em TIMESTAMP NOT NULL DEFAULT NOW(),
      respondido_em TIMESTAMP,
      encerrado_em TIMESTAMP,
      encerrado_por TEXT,
      papel TEXT NOT NULL DEFAULT 'gestor'
    )
  `);
  await db.$executeRawUnsafe(`ALTER TABLE leo_compartilhamentos ADD COLUMN IF NOT EXISTS papel TEXT NOT NULL DEFAULT 'gestor'`).catch(() => {});
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_leo_comp_dono ON leo_compartilhamentos(dono_owner_key, escopo, status)`);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_leo_comp_membro ON leo_compartilhamentos(membro_owner_key, escopo, status)`);
  tabelaOk = true;
}

// ------------------------------------------------------------
// Telefone
// ------------------------------------------------------------
const digitos = (s: string) => String(s || '').replace(/\D/g, '');

/** "46 99999-8888", "(46) 99999-8888", "5546999998888" → "5546999998888". '' se inválido. */
export function normalizarTelefoneConvite(s: string): string {
  let d = digitos(s);
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return '';
  return `55${d}`;
}

/** Mesma pessoa: mesmos 8 finais E mesmo DDD (nunca confunde números de cidades diferentes). */
export function mesmoTelefone(a: string, b: string): boolean {
  const na = normalizarTelefoneConvite(a);
  const nb = normalizarTelefoneConvite(b);
  if (!na || !nb) return false;
  return na.slice(-8) === nb.slice(-8) && na.slice(2, 4) === nb.slice(2, 4);
}

const chaveDoTelefone = (tel: string) => `phone:${digitos(tel).slice(-8)}`;

// ------------------------------------------------------------
// Comandos (funções puras, testadas)
// ------------------------------------------------------------
export type ComandoCompartilhar =
  | { kind: 'convidar'; escopo: EscopoCompartilhamento; telefone: string; nome: string; papel?: PapelCompartilhamento }
  | { kind: 'remover'; escopo: EscopoCompartilhamento | null; telefone: string }
  | { kind: 'sair'; escopo: EscopoCompartilhamento | null }
  | { kind: 'listar' }
  | { kind: 'aceitar' }
  | { kind: 'recusar' };

function escopoNoTexto(t: string): EscopoCompartilhamento | null {
  if (/\b(obras?|constru[cç][aã]o|pedreiro|empreiteiro)\b/.test(t)) return 'obras';
  if (/\b(agro|fazenda|s[ií]tio|safras?|lavoura|lcdpr|propriedade\s+rural)\b/.test(t)) return 'agro';
  if (/\b(frota|log[ií]stica|caminh[oõ]es|caminh[aã]o|ve[ií]culos?|gestor\s+da\s+frota)\b/.test(t)) return 'logistica';
  if (/\b(finan[cç]as|agenda|gastos?|contas?|casal|c[oô]njuge|esposa|esposo|marido|mulher|namorad[oa]|tudo|minha\s+vida\s+financeira)\b/.test(t)) return 'casal';
  return null;
}

function telefoneNoTexto(texto: string): string {
  const m = String(texto || '').match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/);
  return m ? normalizarTelefoneConvite(m[0]) : '';
}

function nomeNoTexto(texto: string, telefone: string): string {
  const m = String(texto || '').match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/);
  const resto = (m ? texto.slice((m.index ?? 0) + m[0].length) : '').trim();
  const n = resto
    .replace(/^[,;:\-–(]+/, '')
    .replace(/\b(?:como\s+(?:pe[aã]o|capataz|vaqueiro|campeiro|operador|operacional|funcion[aá]rio|gestor|gerente)|(?:na|da|do|[àa]|pra|para)\s+(?:equipe|obra|fazenda|frota)).*$/i, '')
    .replace(/[)().,;:]+$/g, '')
    .trim();
  return telefone && n && /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.-]{1,40}$/.test(n) ? n : '';
}

export function interpretarComandoCompartilhar(texto: string): ComandoCompartilhar | null {
  const bruto = String(texto || '').trim();
  const t = bruto.toLowerCase();
  if (!t || t.length > 200) return null;

  if (/^(aceito|aceitar|sim,?\s+aceito)\s+(o\s+)?(compartilhar|compartilhamento|convite)[.!]*$/.test(t)) return { kind: 'aceitar' };
  if (/^(recuso|recusar|n[aã]o\s+aceito)\s+(o\s+)?(compartilhar|compartilhamento|convite)[.!]*$/.test(t)) return { kind: 'recusar' };
  if (/^(meus\s+compartilhamentos|com\s+quem\s+(eu\s+)?compartilho|quem\s+v[eê]\s+(os\s+)?meus\s+dados|minha\s+equipe|minhas\s+equipes)[?.!]*$/.test(t)) {
    return { kind: 'listar' };
  }
  if (/^(sair|quero\s+sair|parar\s+de\s+participar)\s+(do|da|de)\s+(compartilhamento|equipe)/.test(t) && !telefoneNoTexto(bruto)) {
    return { kind: 'sair', escopo: escopoNoTexto(t.replace(/^(sair|quero\s+sair|parar\s+de\s+participar)\s+(do|da|de)\s+(compartilhamento|equipe)/, '')) };
  }

  const telefone = telefoneNoTexto(bruto);
  if (!telefone) return null;

  if (/^(parar\s+de\s+compartilhar|descompartilhar|remover|tirar|excluir)\b/.test(t)) {
    return { kind: 'remover', escopo: escopoNoTexto(t), telefone };
  }
  if (/^(compartilh\w*|adicion\w*|incluir|inclui|convid\w*|coloca\w*|cadastra\w*)\b/.test(t) && /\b(compartilh\w*|equipe|c[oô]njuge|casal|esposa|esposo|marido|mulher)\b/.test(t)) {
    const escopo = escopoNoTexto(t) || 'casal';
    const papelExplicit: PapelCompartilhamento | undefined = /\b(pe[aã]o|capataz|vaqueiro|campeiro|operador|operacional|funcion[aá]rio)\b/.test(t)
      ? 'operacional'
      : /\b(gestor|gerente|administrador)\b/.test(t)
      ? 'gestor'
      : undefined;
    return {
      kind: 'convidar',
      escopo,
      telefone,
      nome: nomeNoTexto(bruto, telefone),
      ...(papelExplicit ? { papel: papelExplicit } : {}),
    };
  }
  return null;
}

// ------------------------------------------------------------
// Banco
// ------------------------------------------------------------
export interface Compartilhamento {
  id: string;
  escopo: EscopoCompartilhamento;
  donoOwnerKey: string;
  donoPhone: string;
  donoNome: string;
  donoUserId: string | null;
  membroPhone: string;
  membroOwnerKey: string;
  membroNome: string;
  status: string;
  papel: PapelCompartilhamento;
}

const mapear = (r: any): Compartilhamento => ({
  id: String(r.id),
  escopo: r.escopo,
  donoOwnerKey: String(r.dono_owner_key),
  donoPhone: String(r.dono_phone || ''),
  donoNome: String(r.dono_nome || ''),
  donoUserId: r.dono_user_id ? String(r.dono_user_id) : null,
  membroPhone: String(r.membro_phone),
  membroOwnerKey: String(r.membro_owner_key),
  membroNome: String(r.membro_nome || ''),
  status: String(r.status),
  papel: r.papel === 'operacional' ? 'operacional' : 'gestor',
});

/** Compartilhamentos ativos em que o telefone participa (como dono ou membro), com checagem de DDD. */
export async function compartilhamentosAtivosDoTelefone(cleanPhone: string, escopo?: EscopoCompartilhamento): Promise<Compartilhamento[]> {
  await ensureCompartilhamentoTable();
  const chave = chaveDoTelefone(cleanPhone);
  const rows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM leo_compartilhamentos
     WHERE status = 'ativo' AND (dono_owner_key = $1 OR membro_owner_key = $1) ${escopo ? 'AND escopo = $2' : ''}
     ORDER BY respondido_em DESC NULLS LAST`,
    ...(escopo ? [chave, escopo] : [chave])
  );
  return rows.map(mapear).filter((c) => mesmoTelefone(c.donoOwnerKey === chave ? c.donoPhone : c.membroPhone, cleanPhone));
}

/**
 * Chaves extras do casal para um cliente: as do parceiro (phone:<8> e user:<id> quando houver).
 * Vazio se não houver casal ativo.
 */
export async function chavesDoParceiro(cleanPhone: string): Promise<string[]> {
  const [c] = await compartilhamentosAtivosDoTelefone(cleanPhone, 'casal').catch(() => []);
  if (!c) return [];
  const souDono = mesmoTelefone(c.donoPhone, cleanPhone);
  const outroPhone = souDono ? c.membroPhone : c.donoPhone;
  const chaves = new Set<string>([chaveDoTelefone(outroPhone)]);
  const users = await db
    .$queryRawUnsafe<Array<{ user_id: string | null; phone: string }>>(
      `SELECT user_id, phone FROM financas_pessoais_assinaturas WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1`,
      digitos(outroPhone).slice(-8)
    )
    .catch(() => []);
  for (const u of users) if (u.user_id && mesmoTelefone(u.phone, outroPhone)) chaves.add(`user:${u.user_id}`);
  return Array.from(chaves);
}

/** Telefone do parceiro do casal (para mandar o lembrete aos dois). '' se não houver. */
export async function telefoneDoParceiro(cleanPhone: string): Promise<{ telefone: string; nome: string } | null> {
  const [c] = await compartilhamentosAtivosDoTelefone(cleanPhone, 'casal').catch(() => []);
  if (!c) return null;
  return mesmoTelefone(c.donoPhone, cleanPhone)
    ? { telefone: c.membroPhone, nome: c.membroNome }
    : { telefone: c.donoPhone, nome: c.donoNome };
}

/**
 * Espaço de trabalho do módulo para quem manda a mensagem: se ele é MEMBRO da equipe de alguém,
 * o espaço é o do dono; senão, o dele mesmo (null).
 */
export async function espacoDoMembro(
  cleanPhone: string,
  escopo: Exclude<EscopoCompartilhamento, 'casal'>
): Promise<{ ownerKey: string; userId: string | null; donoNome: string; donoPhone: string; papel: PapelCompartilhamento } | null> {
  const lista = await compartilhamentosAtivosDoTelefone(cleanPhone, escopo).catch(() => []);
  const comoMembro = lista.find((c) => mesmoTelefone(c.membroPhone, cleanPhone));
  if (!comoMembro) return null;
  return {
    ownerKey: comoMembro.donoOwnerKey,
    userId: comoMembro.donoUserId,
    donoNome: comoMembro.donoNome,
    donoPhone: comoMembro.donoPhone,
    papel: comoMembro.papel,
  };
}

async function dadosDoDono(cleanPhone: string): Promise<{ nome: string; userId: string | null; assinante: boolean }> {
  const r = await db
    .$queryRawUnsafe<Array<{ nome: string; user_id: string | null; phone: string }>>(
      `SELECT nome, user_id, phone FROM financas_pessoais_assinaturas
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 AND status IN ('ativo', 'trial')
       ORDER BY updated_at DESC`,
      digitos(cleanPhone).slice(-8)
    )
    .catch(() => []);
  const a = r.find((x) => mesmoTelefone(x.phone, cleanPhone));
  return { nome: String(a?.nome || '').trim() || 'Cliente do Léo', userId: a?.user_id || null, assinante: Boolean(a) };
}

export function mensagemConvite(p: { donoNome: string; escopo: EscopoCompartilhamento }): string {
  const primeiro = p.donoNome.split(/\s+/)[0];
  const oQue =
    p.escopo === 'casal'
      ? `as *finanças e a agenda* com você: vocês dois vão ver os gastos, contas, lista de compras e compromissos um do outro, e os dois recebem os lembretes.`
      : `o *${NOME_ESCOPO[p.escopo]}* com você: o que você mandar aqui sobre isso vai direto para o controle dele(a). Você *não* vê as finanças pessoais de ${primeiro}.`;
  return [
    `🤝 *${p.donoNome} quer compartilhar* ${oQue}`,
    ``,
    `Para aceitar, responda *ACEITO COMPARTILHAR*. Se não quiser, responda *RECUSO O CONVITE* (ou só ignore).`,
    `_O convite vale ${DIAS_VALIDADE_CONVITE} dias. Você pode sair quando quiser mandando "sair do compartilhamento"._`,
  ].join('\n');
}

async function enviarWhatsApp(telefone: string, texto: string): Promise<boolean> {
  try {
    const { encontrarSessaoAdminPorNumero } = await import('./nfse/enviar-whatsapp-nfse');
    const { sendBaileysLiveMessage } = await import('./baileys-manager');
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) return false;
    const r = await sendBaileysLiveMessage(telefone, texto, undefined, ownerId);
    return Boolean(r?.sent);
  } catch {
    return false;
  }
}

/** Cria o convite e manda para o convidado. Devolve a resposta para quem convidou. */
export async function convidar(p: {
  donoPhone: string;
  membroPhone: string;
  membroNome: string;
  escopo: EscopoCompartilhamento;
  papel?: PapelCompartilhamento;
  enviar?: (telefone: string, texto: string) => Promise<boolean>;
}): Promise<string> {
  await ensureCompartilhamentoTable();
  const papelFinal: PapelCompartilhamento = p.papel || 'gestor';
  const membro = normalizarTelefoneConvite(p.membroPhone);
  if (!membro) return `Não entendi o número. Mande com DDD, por exemplo: _compartilhar agenda com 46 99999-8888 Ana_.`;
  if (mesmoTelefone(membro, p.donoPhone)) return `Esse é o seu próprio número. 🙂 Mande o número da outra pessoa.`;

  const donoChave = chaveDoTelefone(p.donoPhone);
  const membroChave = chaveDoTelefone(membro);
  const dono = await dadosDoDono(p.donoPhone);
  if (!dono.assinante) return `Para compartilhar, você precisa ter o Privilege Léo ativo.`;

  if (p.escopo === 'casal') {
    const meus = await compartilhamentosAtivosDoTelefone(p.donoPhone, 'casal');
    if (meus.length) {
      const outro = mesmoTelefone(meus[0].donoPhone, p.donoPhone) ? meus[0].membroPhone : meus[0].donoPhone;
      return `Você já compartilha as finanças com outra pessoa. Para trocar, mande primeiro _parar de compartilhar com ${outro.slice(2)}_.`;
    }
    const dele = await compartilhamentosAtivosDoTelefone(membro, 'casal');
    if (dele.length) return `Esse número já compartilha as finanças com outra pessoa.`;
  } else {
    const outraEquipe = (await compartilhamentosAtivosDoTelefone(membro, p.escopo)).find(
      (c) => mesmoTelefone(c.membroPhone, membro) && c.donoOwnerKey !== donoChave
    );
    if (outraEquipe) return `Esse número já participa do ${NOME_ESCOPO[p.escopo]} de outra pessoa. Ele precisa sair de lá primeiro.`;
  }

  const ja = await db.$queryRawUnsafe<Array<{ id: string; status: string }>>(
    `SELECT id, status FROM leo_compartilhamentos
     WHERE dono_owner_key = $1 AND membro_owner_key = $2 AND escopo = $3 AND status IN ('pendente', 'ativo')`,
    donoChave,
    membroChave,
    p.escopo
  );
  if (ja.some((x) => x.status === 'ativo')) return `✅ Esse número já participa do seu ${NOME_ESCOPO[p.escopo]}.`;
  if (ja[0]) {
    await db.$executeRawUnsafe(
      `UPDATE leo_compartilhamentos SET convidado_em = NOW(), membro_nome = COALESCE(NULLIF($2, ''), membro_nome), papel = $3 WHERE id = $1`,
      ja[0].id,
      p.membroNome,
      papelFinal
    );
  } else {
    await db.$executeRawUnsafe(
      `INSERT INTO leo_compartilhamentos (id, escopo, dono_owner_key, dono_phone, dono_nome, dono_user_id, membro_phone, membro_owner_key, membro_nome, status, papel, convidado_em)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pendente', $10, NOW())`,
      crypto.randomUUID(),
      p.escopo,
      donoChave,
      normalizarTelefoneConvite(p.donoPhone),
      dono.nome,
      dono.userId,
      membro,
      membroChave,
      p.membroNome,
      papelFinal
    );
  }
  const enviou = await (p.enviar || enviarWhatsApp)(membro, mensagemConvite({ donoNome: dono.nome, escopo: p.escopo }));
  const quem = p.membroNome || `o número ${membro.slice(2)}`;
  return enviou
    ? `📨 *Convite enviado para ${quem}!* Assim que aceitar, vocês passam a compartilhar o ${NOME_ESCOPO[p.escopo]}. Eu te aviso aqui.`
    : `Registrei o convite para ${quem}, mas não consegui mandar a mensagem agora. Peça para essa pessoa me chamar no WhatsApp e responder *ACEITO COMPARTILHAR*.`;
}

/** O convidado responde. Devolve a resposta para ele e avisa o dono. */
export async function responderConvite(p: {
  membroPhone: string;
  aceita: boolean;
  enviar?: (telefone: string, texto: string) => Promise<boolean>;
}): Promise<string | null> {
  await ensureCompartilhamentoTable();
  const chave = chaveDoTelefone(p.membroPhone);
  const pend = (
    await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM leo_compartilhamentos
       WHERE membro_owner_key = $1 AND status = 'pendente' AND convidado_em >= NOW() - ($2::int * INTERVAL '1 day')
       ORDER BY convidado_em DESC`,
      chave,
      DIAS_VALIDADE_CONVITE
    )
  )
    .map(mapear)
    .filter((c) => mesmoTelefone(c.membroPhone, p.membroPhone));
  if (!pend.length) return null;
  const c = pend[0];
  await db.$executeRawUnsafe(
    `UPDATE leo_compartilhamentos SET status = $2, respondido_em = NOW() WHERE id = $1`,
    c.id,
    p.aceita ? 'ativo' : 'recusado'
  );
  const enviar = p.enviar || enviarWhatsApp;
  const nomeMembro = c.membroNome || `o número ${c.membroPhone.slice(2)}`;
  await enviar(
    c.donoPhone,
    p.aceita
      ? `🤝 *${nomeMembro} aceitou!* Agora vocês compartilham o ${NOME_ESCOPO[c.escopo]}.`
      : `${nomeMembro} recusou o convite para compartilhar o ${NOME_ESCOPO[c.escopo]}.`
  ).catch(() => false);
  if (!p.aceita) return `👍 Tudo bem, recusei o convite. Nada foi compartilhado.`;
  const donoPrimeiro = c.donoNome.split(/\s+/)[0];
  return c.escopo === 'casal'
    ? `🤝 *Pronto! Você e ${donoPrimeiro} agora compartilham finanças e agenda.* O resumo do mês, a agenda e a lista de compras mostram os dois, e os lembretes chegam para os dois.`
    : `🤝 *Pronto! Você entrou no ${NOME_ESCOPO[c.escopo]} de ${donoPrimeiro}.* É só me mandar os lançamentos normalmente que eu registro no controle dele(a).`;
}

/** Encerra um compartilhamento (o dono remove alguém, ou o membro sai). */
export async function encerrar(p: { quemPhone: string; outroPhone?: string; escopo: EscopoCompartilhamento | null }): Promise<string> {
  const lista = await compartilhamentosAtivosDoTelefone(p.quemPhone, p.escopo || undefined);
  const alvo = lista.filter((c) => {
    if (!p.outroPhone) return true;
    return mesmoTelefone(c.donoPhone, p.outroPhone) || mesmoTelefone(c.membroPhone, p.outroPhone);
  });
  if (!alvo.length) return `Não encontrei compartilhamento ativo${p.outroPhone ? ' com esse número' : ''}.`;
  for (const c of alvo) {
    await db.$executeRawUnsafe(
      `UPDATE leo_compartilhamentos SET status = 'encerrado', encerrado_em = NOW(), encerrado_por = $2 WHERE id = $1`,
      c.id,
      normalizarTelefoneConvite(p.quemPhone)
    );
    const outro = mesmoTelefone(c.donoPhone, p.quemPhone) ? c.membroPhone : c.donoPhone;
    await enviarWhatsApp(outro, `ℹ️ O compartilhamento do ${NOME_ESCOPO[c.escopo]} foi encerrado. Cada um volta a ver só os próprios dados.`).catch(() => false);
  }
  return `✅ Pronto, encerrei ${alvo.length === 1 ? `o compartilhamento do ${NOME_ESCOPO[alvo[0].escopo]}` : `${alvo.length} compartilhamentos`}. Cada um volta a ver só os próprios dados.`;
}

export async function listar(cleanPhone: string): Promise<string> {
  const lista = await compartilhamentosAtivosDoTelefone(cleanPhone);
  if (!lista.length) {
    return [
      `Você não compartilha nada ainda. Exemplos:`,
      `• _compartilhar finanças e agenda com 46 99999-8888 Ana_ (casal)`,
      `• _adicionar 46 99999-7777 João na equipe da obra_`,
      `• _compartilhar fazenda com 46 99999-6666 Pedro_`,
      `• _compartilhar frota com 46 99999-5555 Carla_`,
    ].join('\n');
  }
  const linhas = lista.map((c) => {
    const souDono = mesmoTelefone(c.donoPhone, cleanPhone);
    const outro = souDono ? `${c.membroNome || c.membroPhone.slice(2)}` : `${c.donoNome} (você participa)`;
    return `• *${NOME_ESCOPO[c.escopo]}* com ${outro}`;
  });
  return [`🤝 *Seus compartilhamentos:*`, ...linhas, ``, `_Para encerrar: "parar de compartilhar com <número>" ou "sair do compartilhamento"._`].join('\n');
}

/**
 * Chaves e dono do módulo para quem manda a mensagem: o espaço do dono, se for membro da equipe;
 * senão, as chaves da própria pessoa. Usado pelo Léo antes de chamar obras/agro/frota.
 */
export async function chavesDoModulo(
  cleanPhone: string,
  escopo: Exclude<EscopoCompartilhamento, 'casal'>,
  proprias: { ownerKey: string; allKeys: string[]; userId: string | null }
): Promise<{ ownerKey: string; allKeys: string[]; userId: string | null; membroDe: string | null; papel: PapelCompartilhamento }> {
  const espaco = await espacoDoMembro(cleanPhone, escopo).catch(() => null);
  if (!espaco) return { ...proprias, membroDe: null, papel: 'gestor' };
  const allKeys = [espaco.ownerKey, ...(espaco.userId ? [`user:${espaco.userId}`] : [])];
  return { ownerKey: espaco.ownerKey, allKeys, userId: espaco.userId, membroDe: espaco.donoNome, papel: espaco.papel };
}

/**
 * Mensagem de quem NÃO é assinante mas é membro de uma equipe (obras, agro, frota): roda o módulo
 * no espaço do dono. true se tratou.
 */
export async function tratarMensagemMembroEquipe(p: {
  cleanPhone: string;
  chatId?: string;
  sendJid: string;
  texto: string;
  mediaUrl?: string | null;
  fileName?: string | null;
  enviar: (
    msg: string,
    media?: { mediaType?: 'document' | 'image'; mediaUrl?: string; fileName?: string; mimeType?: string }
  ) => Promise<void>;
}): Promise<boolean> {
  const texto = String(p.texto || '').trim();
  if (!texto && !p.mediaUrl) return false;
  const lista = await compartilhamentosAtivosDoTelefone(p.cleanPhone).catch(() => []);
  const comoMembro = lista.filter((c) => c.escopo !== 'casal' && mesmoTelefone(c.membroPhone, p.cleanPhone));
  if (!comoMembro.length) return false;
  const enviarMensagem = async (
    _jid: string,
    msg: string,
    media?: { mediaType?: 'document' | 'image'; mediaUrl?: string; fileName?: string; mimeType?: string }
  ) => p.enviar(msg, media);

  for (const c of comoMembro) {
    const allKeys = [c.donoOwnerKey, ...(c.donoUserId ? [`user:${c.donoUserId}`] : [])];
    if (c.escopo === 'obras') {
      if (!texto) continue;
      const { interpretarComandoObrasTexto, processarComandoObrasWhatsApp } = await import('./financas-pessoais-obras');
      if (!interpretarComandoObrasTexto(texto)) continue;
      if (await processarComandoObrasWhatsApp({ ownerKey: c.donoOwnerKey, allKeys, userId: c.donoUserId, cleanPhone: p.cleanPhone, sendJid: p.sendJid, texto, formaPagamento: 'PIX', contaOuCartao: '', enviarMensagem })) return true;
    }
    if (c.escopo === 'agro') {
      const { pareceAnexoOuComandoAgro, pareceMensagemAgroLivre, processarComandoAgroWhatsApp } = await import('./financas-pessoais-agro');
      if (!pareceAnexoOuComandoAgro({ texto, mediaUrl: p.mediaUrl, fileName: p.fileName }) && !pareceMensagemAgroLivre(texto)) continue;
      if (
        await processarComandoAgroWhatsApp({
          ownerKey: c.donoOwnerKey,
          allKeys,
          chatId: p.chatId,
          userId: c.donoUserId,
          cleanPhone: p.cleanPhone,
          sendJid: p.sendJid,
          texto,
          formaPagamento: 'PIX',
          mediaUrl: p.mediaUrl || null,
          fileName: p.fileName || null,
          apenasOperacional: c.papel === 'operacional',
          enviarMensagem,
        })
      ) {
        return true;
      }
    }
    if (c.escopo === 'logistica') {
      const { interpretarComandoLogisticaTexto, processarComandoLogisticaWhatsApp } = await import('./financas-pessoais-logistica');
      if (!interpretarComandoLogisticaTexto(texto)) continue;
      if (await processarComandoLogisticaWhatsApp({ ownerKey: c.donoOwnerKey, allKeys, userId: c.donoUserId, cleanPhone: p.cleanPhone, sendJid: p.sendJid, texto, mediaUrl: p.mediaUrl || null, enviarMensagem })) return true;
    }
  }
  return false;
}

/** Trata os comandos de compartilhamento no WhatsApp. Retorna a resposta, ou null se não for comando. */
export async function tratarComandoCompartilhar(cleanPhone: string, texto: string): Promise<string | null> {
  const cmd = interpretarComandoCompartilhar(texto);
  if (!cmd) return null;
  // Mesmo final com DDD diferente de um assinante não é ele: não mexe no compartilhamento de ninguém
  const { telefoneConfereComAssinaturaPf } = await import('./financas-pessoais-aprendizado');
  if (!(await telefoneConfereComAssinaturaPf(cleanPhone))) return null;
  // Quem não é assinante (pedreiro, motorista) só aceita, recusa, lista ou sai; convidar é do dono
  if (cmd.kind === 'convidar' || cmd.kind === 'remover') {
    const dono = await dadosDoDono(cleanPhone);
    if (!dono.assinante) return null;
  }
  switch (cmd.kind) {
    case 'aceitar':
    case 'recusar':
      return responderConvite({ membroPhone: cleanPhone, aceita: cmd.kind === 'aceitar' });
    case 'listar':
      return listar(cleanPhone);
    case 'sair':
      return encerrar({ quemPhone: cleanPhone, escopo: cmd.escopo });
    case 'remover':
      return encerrar({ quemPhone: cleanPhone, outroPhone: cmd.telefone, escopo: cmd.escopo });
    case 'convidar':
      return convidar({
        donoPhone: cleanPhone,
        membroPhone: cmd.telefone,
        membroNome: cmd.nome,
        escopo: cmd.escopo,
        papel: cmd.papel,
      });
  }
}
