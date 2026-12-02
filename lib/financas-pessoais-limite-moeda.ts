// ============================================================
// PRIVILEGE LÉO — LIMITE DE GASTOS DIÁRIO + GASTOS EM MOEDA ESTRANGEIRA
// ============================================================
// Limite diário: "Meu limite diário é 150" → depois de cada gasto pessoal o Léo mostra
//   quanto já foi gasto hoje e avisa quando passar.
// Moeda estrangeira: "Gastei 40 dólares no free shop" → converte pela cotação do dia
//   (AwesomeAPI, gratuita) e guarda o valor original na descrição.

import db from './prisma';
import { hojeBrasilia } from './nfse/dps';
import { parseNumeroFlexivel } from './valor-br';

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

/** "8.000" = 8000; "12,50" = 12,5; "US$ 1,000.50" = 1000,5 (lib/valor-br.ts) */
function parseNumeroBr(raw: string): number {
  return parseNumeroFlexivel(raw);
}

/** "Hoje" no mesmo formato em que os lançamentos do WhatsApp são gravados (toISOString, AAAA-MM-DD). */
// ---------------------------------------------------------------
// LIMITE DIÁRIO
// ---------------------------------------------------------------

let tabelaLimiteGarantida = false;

export async function ensureLimiteDiarioTable() {
  await garantirTabelaLimite();
}

async function garantirTabelaLimite() {
  if (tabelaLimiteGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_limite_diario (
      owner_key TEXT PRIMARY KEY,
      limite NUMERIC(12,2) NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  tabelaLimiteGarantida = true;
}

export type ComandoLimiteDiario =
  | { acao: 'definir'; valor: number }
  | { acao: 'remover' }
  | { acao: 'consultar' };

export function interpretarComandoLimiteDiario(texto: string): ComandoLimiteDiario | null {
  const t = String(texto || '').toLowerCase().trim();
  const falaDeLimiteDiario = /\blimite\s+(?:de\s+gastos?\s+)?(?:di[aá]rio|por\s+dia|do\s+dia|de\s+hoje)\b|\bgastar\s+(?:no\s+)?m[aá]ximo\s+(?:r\$\s*)?\d[\d.,]*\s*(?:reais\s+)?(?:por|ao)\s+dia\b/.test(t);
  if (!falaDeLimiteDiario) {
    if (/\bquanto\s+(?:ainda\s+)?(?:posso|d[aá]\s+pra|consigo)\s+gastar\s+hoje\b/.test(t)) return { acao: 'consultar' };
    return null;
  }
  if (/\b(tira|tirar|remove|remover|apaga|apagar|cancela|cancelar|desativa|desativar|sem)\b/.test(t)) return { acao: 'remover' };
  const m = t.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(mil|k)?/);
  if (m) {
    let valor = parseNumeroBr(m[1]);
    if (m[2]) valor *= 1000;
    if (valor > 0) return { acao: 'definir', valor: Math.round(valor * 100) / 100 };
  }
  return { acao: 'consultar' };
}

async function obterLimiteDiario(ownerKey: string): Promise<number> {
  await garantirTabelaLimite();
  const rows = await db.$queryRawUnsafe<Array<{ limite: any }>>(
    `SELECT limite FROM financas_pessoais_limite_diario WHERE owner_key = $1`,
    ownerKey
  );
  return Number(rows[0]?.limite || 0);
}

async function somarGastosPessoaisHoje(ownerKey: string): Promise<number> {
  const rows = await db.$queryRawUnsafe<Array<{ total: number }>>(
    `SELECT COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos
     WHERE owner_key = $1 AND tipo = 'despesa' AND COALESCE(escopo, 'pf') = 'pf'
       AND data = $2 AND COALESCE(origem, '') <> 'recorrencia'
       -- Limite é do dia a dia: aluguel e contas fixas não contam
       AND categoria NOT IN ('Moradia', 'Contas Fixas')`,
    ownerKey,
    hojeBrasilia()
  );
  return Number(rows[0]?.total || 0);
}

function linhaSituacaoHoje(gastoHoje: number, limite: number): string {
  const pct = Math.round((gastoHoje / limite) * 100);
  if (gastoHoje > limite) {
    return `🚨 *Limite diário estourado:* hoje você já gastou ${fmtBRL(gastoHoje)} de ${fmtBRL(limite)} (passou ${fmtBRL(gastoHoje - limite)}).`;
  }
  const icone = pct >= 80 ? '⚠️' : '📆';
  return `${icone} *Hoje:* ${fmtBRL(gastoHoje)} de ${fmtBRL(limite)} (${pct}%) — ainda pode gastar ${fmtBRL(limite - gastoHoje)}.`;
}

/** Responde aos comandos de limite diário. Retorna o texto da resposta, ou null se não for comando de limite. */
export async function tratarComandoLimiteDiario(ownerKey: string, texto: string): Promise<string | null> {
  const cmd = interpretarComandoLimiteDiario(texto);
  if (!cmd) return null;
  await garantirTabelaLimite();

  if (cmd.acao === 'definir') {
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_limite_diario (owner_key, limite, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (owner_key) DO UPDATE SET limite = EXCLUDED.limite, updated_at = NOW()`,
      ownerKey,
      cmd.valor
    );
    const gastoHoje = await somarGastosPessoaisHoje(ownerKey);
    return [
      `✅ *Limite diário definido: ${fmtBRL(cmd.valor)} por dia.*`,
      `A cada gasto do dia a dia eu te mostro quanto ainda pode gastar e aviso se passar _(aluguel e contas fixas não entram)_.`,
      ``,
      linhaSituacaoHoje(gastoHoje, cmd.valor),
      `_Para tirar, é só mandar "remover limite diário"._`,
    ].join('\n');
  }

  if (cmd.acao === 'remover') {
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_limite_diario WHERE owner_key = $1`, ownerKey);
    return `👍 *Limite diário removido.* Quando quiser voltar, mande por exemplo _"Meu limite diário é 150"_.`;
  }

  const limite = await obterLimiteDiario(ownerKey);
  const gastoHoje = await somarGastosPessoaisHoje(ownerKey);
  if (limite <= 0) {
    return [
      `📆 Hoje você já gastou *${fmtBRL(gastoHoje)}* (gastos pessoais).`,
      `Quer um limite por dia? Mande por exemplo _"Meu limite diário é 150"_ que eu te aviso a cada gasto.`,
    ].join('\n');
  }
  return linhaSituacaoHoje(gastoHoje, limite);
}

/** Linha para a confirmação de um gasto pessoal (vazia se o cliente não tem limite diário). */
export async function linhaLimiteDiarioAposGasto(ownerKey: string): Promise<string> {
  try {
    const limite = await obterLimiteDiario(ownerKey);
    if (limite <= 0) return '';
    const gastoHoje = await somarGastosPessoaisHoje(ownerKey);
    return linhaSituacaoHoje(gastoHoje, limite);
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------
// MOEDA ESTRANGEIRA
// ---------------------------------------------------------------

export type MoedaEstrangeira = 'USD' | 'EUR' | 'GBP' | 'ARS' | 'PYG' | 'UYU' | 'CLP';

const SIMBOLO_MOEDA: Record<MoedaEstrangeira, string> = {
  USD: 'US$',
  EUR: '€',
  GBP: '£',
  ARS: 'AR$',
  PYG: '₲',
  UYU: 'UY$',
  CLP: 'CLP$',
};

// Aceita também o formato americano ("US$ 1,000.50") e "1,5 mil dólares" (o "mil" é tratado abaixo)
const NUM = '(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';

const PADROES_MOEDA: Array<{ moeda: MoedaEstrangeira; antes?: RegExp; depois?: RegExp }> = [
  { moeda: 'USD', antes: new RegExp(`(?:us\\$|u\\$|usd)\\s*${NUM}(?:\\s*mil\\b)?`, 'i'), depois: new RegExp(`${NUM}(?:\\s*mil)?\\s*(?:de\\s+)?(?:d[oó]lar(?:es)?|usd|bucks)\\b`, 'i') },
  { moeda: 'EUR', antes: new RegExp(`(?:€|eur)\\s*${NUM}(?:\\s*mil\\b)?`, 'i'), depois: new RegExp(`${NUM}(?:\\s*mil)?\\s*(?:de\\s+)?(?:euros?|eur|€)`, 'i') },
  { moeda: 'GBP', antes: new RegExp(`(?:£|gbp)\\s*${NUM}(?:\\s*mil\\b)?`, 'i'), depois: new RegExp(`${NUM}(?:\\s*mil)?\\s*(?:de\\s+)?(?:libras?(?:\\s+esterlinas?)?|gbp)\\b`, 'i') },
  { moeda: 'PYG', depois: new RegExp(`${NUM}\\s*(?:mil\\s+)?(?:guaran[ií]s?|pyg)\\b`, 'i') },
  { moeda: 'UYU', depois: new RegExp(`${NUM}\\s*pesos?\\s+uruguaios?\\b`, 'i') },
  { moeda: 'CLP', depois: new RegExp(`${NUM}\\s*pesos?\\s+chilenos?\\b`, 'i') },
  { moeda: 'ARS', antes: new RegExp(`ar\\$\\s*${NUM}(?:\\s*mil\\b)?`, 'i'), depois: new RegExp(`${NUM}(?:\\s*mil)?\\s*(?:de\\s+)?(?:pesos?(?:\\s+argentinos?)?|ars)\\b`, 'i') },
];

/** Detecta um valor em moeda estrangeira na frase ("40 dólares", "US$ 40", "€30", "50 mil guaranis"). */
export function detectarValorMoedaEstrangeira(texto: string): { moeda: MoedaEstrangeira; valor: number; trecho: string } | null {
  const t = String(texto || '');
  for (const p of PADROES_MOEDA) {
    for (const re of [p.antes, p.depois]) {
      if (!re) continue;
      const m = t.match(re);
      if (!m) continue;
      let valor = parseNumeroBr(m[1]);
      if (/\bmil\b/i.test(m[0])) valor *= 1000;
      if (valor > 0) return { moeda: p.moeda, valor, trecho: m[0] };
    }
  }
  return null;
}

const cacheCotacao = new Map<MoedaEstrangeira, { valor: number; em: number }>();

/** Cotação de compra em reais (AwesomeAPI, gratuita, sem chave). Cache de 30 min. null se indisponível. */
export async function cotacaoEmReais(moeda: MoedaEstrangeira): Promise<number | null> {
  const c = cacheCotacao.get(moeda);
  if (c && Date.now() - c.em < 30 * 60 * 1000) return c.valor;
  try {
    const res = await fetch(`https://economia.awesomeapi.com.br/json/last/${moeda}-BRL`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const valor = Number(data?.[`${moeda}BRL`]?.bid || 0);
    if (!(valor > 0)) return null;
    cacheCotacao.set(moeda, { valor, em: Date.now() });
    return valor;
  } catch {
    return null;
  }
}

/** Formata o valor original: "US$ 40,00" / "₲ 50.000". */
export function formatarValorOriginal(moeda: MoedaEstrangeira, valor: number): string {
  const casas = moeda === 'PYG' || moeda === 'CLP' ? 0 : 2;
  return `${SIMBOLO_MOEDA[moeda]} ${valor.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })}`;
}

/** Remove o trecho da moeda da descrição ("Gastei 40 dólares no free shop" → "Gastei no free shop"). */
export function removerTrechoMoeda(texto: string, trecho: string): string {
  return String(texto || '').replace(trecho, ' ').replace(/\s+/g, ' ').trim();
}
