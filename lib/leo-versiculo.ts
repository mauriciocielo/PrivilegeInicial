// ============================================================
// PRIVILEGE LÉO — VERSÍCULO DO DIA E MEDITAÇÃO (OPCIONAIS)
// ============================================================
// Convicção religiosa é dado SENSÍVEL na LGPD (art. 5º, II): por isso o versículo não vem no termo
// geral. É um consentimento separado, específico e destacado (art. 11, I): o Léo pergunta UMA vez
// no bom dia; só liga com "VERSÍCULO SIM"; "PARAR VERSÍCULOS" desliga a qualquer momento.
// Guardamos só a preferência (quer / não quer) e o registro do aceite. Nunca perguntamos a religião.
//
// Texto: Bíblia Livre (lib/leo-versiculos-dados.ts, gerado do texto oficial; só livros comuns às
// Bíblias católica e evangélica). A IA nunca escreve o versículo; na meditação ela só comenta o
// versículo do dia, com regras para não entrar em doutrina que divida as igrejas.

import crypto from 'crypto';
import db from './prisma';
import { VERSICULOS } from './leo-versiculos-dados';

export const ATRIBUICAO_BIBLIA_LIVRE = 'Bíblia Livre (Diego Santos, Mario Sérgio e Marco Teles), licença CC BY 3.0 BR';

let colunasOk = false;
export async function ensureVersiculoColumns() {
  if (colunasOk) return;
  for (const col of [
    'versiculo_ativo BOOLEAN NOT NULL DEFAULT FALSE',
    'versiculo_consentido_em TIMESTAMP',
    'versiculo_perguntado_em TIMESTAMP',
    'meditacao_ativa BOOLEAN NOT NULL DEFAULT FALSE',
  ]) {
    await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ${col}`);
  }
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS leo_meditacoes (
      data TEXT PRIMARY KEY,
      ref TEXT NOT NULL,
      texto TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  colunasOk = true;
}

/** O mesmo versículo para todos no dia; percorre a lista inteira antes de repetir. */
export function versiculoDoDia(hojeIso: string): { ref: string; texto: string } {
  const dias = Math.floor(Date.parse(`${hojeIso.slice(0, 10)}T12:00:00Z`) / 86400000);
  return VERSICULOS[((dias % VERSICULOS.length) + VERSICULOS.length) % VERSICULOS.length];
}

/** Bloco no fim do bom dia. */
export function blocoVersiculo(v: { ref: string; texto: string }): string {
  return `📖 *Versículo do dia* (${v.ref})\n_“${v.texto}”_`;
}

export function urlVersiculosLeo(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');
  return `${base}/financas-pessoais/versiculos`;
}

export function perguntaVersiculo(): string {
  return [
    `📖 *Opcional:* quer receber um *versículo bíblico por dia* aqui no seu bom dia? Vale para qualquer igreja.`,
    `Se quiser, responda *VERSÍCULO SIM*. Se não, é só ignorar: eu não pergunto de novo.`,
    `_Como funciona: ${urlVersiculosLeo()}_`,
  ].join('\n');
}

export type ComandoVersiculo = 'ativar' | 'desativar' | 'meditacao_on' | 'meditacao_off';

/** Comandos explícitos (um "sim" solto não liga nada: pode ser resposta a outra pergunta). */
export function detectarComandoVersiculo(texto: string): ComandoVersiculo | null {
  const t = String(texto || '').toLowerCase().trim().replace(/[.!]+$/, '');
  if (t.length > 80) return null;
  const vers = 'vers[ií]culos?(\\s+(di[aá]rios?|do\\s+dia|b[ií]blicos?))?';
  const med = 'medita[cç](?:[aã]o|[oõ]es)(\\s+(di[aá]rias?|do\\s+dia))?';
  if (new RegExp(`^(parar?|pare|desativar|desligar|cancelar|sair\\s+d[oe]s?|n[aã]o\\s+quero(\\s+mais)?)\\s+((de\\s+)?receber\\s+)?(o\\s+|os\\s+|a\\s+|as\\s+)?${med}$`).test(t) || new RegExp(`^${med}\\s+n[aã]o$`).test(t)) {
    return 'meditacao_off';
  }
  if (new RegExp(`^${med}\\s+sim$`).test(t) || new RegExp(`^((sim,?\\s+)?quero|ativar|ligar)\\s+((receber\\s+)?(a\\s+|as\\s+)?)?${med}$`).test(t)) {
    return 'meditacao_on';
  }
  if (new RegExp(`^(parar?|pare|desativar|desligar|cancelar|sair\\s+d[oe]s?|n[aã]o\\s+quero(\\s+mais)?)\\s+((de\\s+)?receber\\s+)?(o\\s+|os\\s+)?${vers}$`).test(t) || new RegExp(`^${vers}\\s+n[aã]o$`).test(t)) {
    return 'desativar';
  }
  if (new RegExp(`^${vers}\\s+sim$`).test(t) || new RegExp(`^((sim,?\\s+)?quero|ativar|ligar)\\s+((receber\\s+)?(o\\s+|os\\s+)?)?${vers}$`).test(t)) {
    return 'ativar';
  }
  return null;
}

async function registrarConsentimento(assinaturaId: string, phone: string, versao: string, texto: string) {
  await db
    .$executeRawUnsafe(
      `INSERT INTO financas_pessoais_aceites (id, assinatura_id, phone, versao, canal, texto_resposta, created_at)
       VALUES ($1, $2, $3, $4, 'whatsapp', $5, NOW())`,
      crypto.randomUUID(),
      assinaturaId,
      phone.replace(/\D/g, ''),
      versao,
      texto.slice(0, 200)
    )
    .catch(() => {});
}

/** Trata os comandos de versículo/meditação no WhatsApp. Retorna a resposta, ou null. */
export async function tratarComandoVersiculo(cleanPhone: string, texto: string): Promise<string | null> {
  const cmd = detectarComandoVersiculo(texto);
  if (!cmd) return null;
  const { telefoneConfereComAssinaturaPf } = await import('./financas-pessoais-aprendizado');
  if (!(await telefoneConfereComAssinaturaPf(cleanPhone))) return null;
  await ensureVersiculoColumns();
  const suf = cleanPhone.replace(/\D/g, '').slice(-8);
  const rows = await db.$queryRawUnsafe<Array<{ id: string; versiculo_ativo: boolean }>>(
    `SELECT id, versiculo_ativo FROM financas_pessoais_assinaturas
     WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 ORDER BY updated_at DESC LIMIT 1`,
    suf
  );
  const a = rows[0];
  if (!a) return null;
  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);

  if (cmd === 'ativar' || cmd === 'meditacao_on') {
    const comMeditacao = cmd === 'meditacao_on';
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_assinaturas
       SET versiculo_ativo = TRUE, versiculo_consentido_em = COALESCE(versiculo_consentido_em, NOW()),
           versiculo_perguntado_em = COALESCE(versiculo_perguntado_em, NOW()),
           meditacao_ativa = CASE WHEN $2 THEN TRUE ELSE meditacao_ativa END, updated_at = NOW()
       WHERE id = $1`,
      a.id,
      comMeditacao
    );
    await registrarConsentimento(a.id, cleanPhone, comMeditacao ? 'consentimento-meditacao-v1' : 'consentimento-versiculo-v1', texto);
    return [
      comMeditacao
        ? `🙏 *Combinado!* Todo dia, junto do bom dia, vai o versículo e uma meditação curta sobre ele.`
        : `🙏 *Combinado!* Todo dia, no fim do seu bom dia, vai um versículo.`,
      ``,
      blocoVersiculo(versiculoDoDia(hoje)),
      ``,
      comMeditacao ? `_Para parar a meditação: "PARAR MEDITAÇÃO". Os versículos: "PARAR VERSÍCULOS"._` : `_Quer também uma meditação curta sobre o versículo? Responda "QUERO MEDITAÇÃO". Para parar: "PARAR VERSÍCULOS"._`,
    ].join('\n');
  }

  if (cmd === 'meditacao_off') {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET meditacao_ativa = FALSE, updated_at = NOW() WHERE id = $1`, a.id);
    return `👍 Pronto, a meditação parou.${a.versiculo_ativo ? ' O versículo continua no seu bom dia.' : ''}`;
  }

  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas SET versiculo_ativo = FALSE, meditacao_ativa = FALSE, updated_at = NOW() WHERE id = $1`,
    a.id
  );
  return `👍 Pronto, não mando mais versículos nem meditação. Se mudar de ideia, é só mandar *VERSÍCULO SIM*.`;
}

const PROIBIDO_MEDITACAO =
  /\b(maria|nossa\s+senhora|santos?|santa|sacramento|eucaristia|missa|culto|igreja\s+(cat[oó]lica|evang[eé]lica)|cat[oó]lic|evang[eé]lic|protestante|pastor|padre|papa|dizimo|d[ií]zimo|denomina|purgat[oó]rio|ter[cç]o|ros[aá]rio)/i;

/** Confere o texto da IA: curto, sem outras citações bíblicas e sem doutrina que divida as igrejas. */
export function meditacaoAceitavel(texto: string): boolean {
  const t = String(texto || '').trim();
  if (t.length < 80 || t.length > 650) return false;
  if (PROIBIDO_MEDITACAO.test(t)) return false;
  // Nenhuma outra referência bíblica (a IA poderia citar errado): "João 3:16", "Sl 23", "cap. 5"
  if (/\b\d{1,3}\s*[:.]\s*\d{1,3}\b/.test(t) || /\b(cap[ií]tulo|vers[ií]culo\s+\d)/i.test(t)) return false;
  return true;
}

/** Meditação do dia (uma para todos, guardada no banco). null quando a IA falha ou sai do combinado. */
export async function meditacaoDoDia(hojeIso: string): Promise<string | null> {
  await ensureVersiculoColumns();
  const v = versiculoDoDia(hojeIso);
  const cache = await db.$queryRawUnsafe<Array<{ texto: string }>>(`SELECT texto FROM leo_meditacoes WHERE data = $1 AND ref = $2`, hojeIso, v.ref);
  if (cache[0]) return cache[0].texto;

  const texto = await escreverMeditacao(v);
  if (texto) {
    await db.$executeRawUnsafe(
      `INSERT INTO leo_meditacoes (data, ref, texto, created_at) VALUES ($1, $2, $3, NOW()) ON CONFLICT (data) DO UPDATE SET ref = $2, texto = $3`,
      hojeIso,
      v.ref,
      texto
    );
  }
  return texto;
}

/** Pede a meditação à IA e só devolve se passar nas regras (sem gravar nada). */
export async function escreverMeditacao(v: { ref: string; texto: string }): Promise<string | null> {
  const { generateText } = await import('./ai-provider');
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const res = await generateText({
      preferred: 'groq',
      maxTokens: 400,
      temperature: 0.5,
      timeoutMs: 30000,
      system: [
        'Você escreve uma meditação cristã curta (3 a 4 frases, até 500 caracteres) sobre UM versículo, em português do Brasil.',
        'Ela é lida por católicos e evangélicos: fale só do que é comum aos dois. Não mencione Maria, santos, sacramentos, missa, culto, igrejas, denominações, padres, pastores ou dízimo.',
        'Não cite nem mencione nenhum outro versículo ou passagem bíblica. Não use números de capítulo ou versículo.',
        'Tom acolhedor e prático: uma aplicação para o dia, de preferência ligada a trabalho, família, decisões ou dinheiro, sem prometer prosperidade.',
        'Sem título, sem markdown, sem emojis. Termine com uma frase curta de incentivo.',
      ].join('\n'),
      prompt: `Versículo (${v.ref}): "${v.texto}"`,
    }).catch(() => ({ text: null }) as { text: string | null });
    const texto = String(res.text || '').replace(/\*+/g, '').trim();
    if (meditacaoAceitavel(texto)) return texto;
  }
  return null;
}

export function mensagemMeditacao(v: { ref: string; texto: string }, meditacao: string): string {
  return `🕊️ *Meditação do dia* — ${v.ref}\n\n${meditacao}`;
}
