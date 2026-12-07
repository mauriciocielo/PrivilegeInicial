// ============================================================
// LEITURA DE VALORES EM DINHEIRO — padrão Real (R$), entende outras moedas
// ============================================================
// Um lugar só para todo o sistema ler valores digitados ou falados:
//   "1.000,50" → 1000,50 (nunca 1,50) · "1000,50" · "R$ 2.293,4" · "8.000" → 8000 · "99,90"
//   "US$ 1,000.50" → 1000,50 (formato americano) · "1,5 mil" → 1500 · "2 mil" → 2000
//   "dois mil e quinhentos" → 2500 · "cento e vinte reais" → 120 · "50 centavos" → 0,50
// Regra dos separadores: com ponto E vírgula, o último é o decimal; com um só, 3 dígitos depois
// dele é milhar ("1.000", "1,000") e 1-2 dígitos é decimal ("1,50", "1.5").

export type CodigoMoeda = 'BRL' | 'USD' | 'EUR' | 'GBP' | 'ARS' | 'PYG' | 'UYU' | 'CLP';

/** Converte um número escrito ("1.000,50", "1,000.50", "1000", "1,5") em valor. 0 se não der. */
export function parseNumeroFlexivel(raw: string): number {
  let t = String(raw ?? '').trim().replace(/[\s ]/g, '');
  if (!t) return 0;
  const negativo = /^-/.test(t);
  t = t.replace(/^[-+]/, '');
  if (!/^\d[\d.,]*$/.test(t)) return 0;
  const ultPonto = t.lastIndexOf('.');
  const ultVirgula = t.lastIndexOf(',');
  if (ultPonto >= 0 && ultVirgula >= 0) {
    // Os dois: o último separador é o decimal
    const dec = ultPonto > ultVirgula ? '.' : ',';
    const mil = dec === '.' ? ',' : '.';
    t = t.split(mil).join('').replace(dec, '.');
  } else if (ultVirgula >= 0 || ultPonto >= 0) {
    const sep = ultVirgula >= 0 ? ',' : '.';
    const partes = t.split(sep);
    const ultima = partes[partes.length - 1];
    const meioMilhar = partes.slice(1, -1).every((p) => p.length === 3) && partes[0].length <= 3;
    if (partes.length > 2 && ultima.length <= 2 && meioMilhar) {
      // Mesmo separador para milhar e decimal: "1.499.43" → 1499,43 (nunca 149.943)
      t = `${partes.slice(0, -1).join('')}.${ultima}`;
    } else if (partes.length > 2 || (ultima.length === 3 && partes[0].length <= 3)) {
      t = partes.join(''); // milhar: "1.000", "1,000", "1.234.567"
    } else {
      t = partes.join('.'); // decimal: "1,50", "1.5", "1000,50"
    }
  }
  const n = parseFloat(t);
  if (!Number.isFinite(n)) return 0;
  return negativo ? -n : n;
}

/**
 * Lê um valor digitado num campo (formato brasileiro por padrão).
 * "2.290,70" → 2290.7 · "8.000" → 8000 · "99,90" → 99.9 · "R$ 50" → 50
 */
export function parseValorBR(entrada: unknown): number {
  if (typeof entrada === 'number') return Number.isFinite(entrada) ? entrada : 0;
  const t = String(entrada ?? '')
    .replace(/r\$|us\$|€|£/gi, '')
    .trim();
  const s = t.startsWith('-') ? `-${t.slice(1).trim()}` : t;
  return parseNumeroFlexivel(s);
}

// ------------------------------------------------------------
// Números por extenso (áudio transcrito): "dois mil e quinhentos", "cento e vinte"
// ------------------------------------------------------------
const UNIDADES: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, 'três': 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, 'dezão': 10, dezao: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
  vinte: 20, 'vintão': 20, vintao: 20, trinta: 30, 'trintão': 30, trintao: 30, quarenta: 40, 'quarentão': 40, quarentao: 40,
  cinquenta: 50, 'cinquentão': 50, cinquentao: 50, cinquentinha: 50,
  sessenta: 60, 'sessentão': 60, sessentao: 60, setenta: 70, 'setentão': 70, setentao: 70, oitenta: 80, 'oitentão': 80, oitentao: 80, noventa: 90, 'noventão': 90, noventao: 90,
  cem: 100, cento: 100, 'cenzão': 100, cenzao: 100, duzentos: 200, duzentas: 200, 'duzentão': 200, duzentao: 200,
  trezentos: 300, trezentas: 300, 'trezentão': 300, trezentao: 300, quatrocentos: 400, quatrocentas: 400, 'quatrocentão': 400, quatrocentao: 400,
  quinhentos: 500, quinhentas: 500, 'quinhentão': 500, quinhentao: 500, seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700,
  oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
  'milão': 1000, milao: 1000,
};
const PALAVRA_COLOQUIAL = /(?:dez[aã]o|vint[aã]o|trint[aã]o|quarent[aã]o|cinquent(?:[aã]o|inha)|sessent[aã]o|setent[aã]o|oitent[aã]o|novent[aã]o|cenz[aã]o|duzent[aã]o|trezent[aã]o|quatrocent[aã]o|quinhent[aã]o|mil[aã]o)/i;
const PALAVRA_NUM = `(?:${Object.keys(UNIDADES).sort((a, b) => b.length - a.length).join('|')}|mil|milh[aã]o|milh[oõ]es)`;
const RE_EXTENSO = new RegExp(`(?<![a-zà-ÿ])${PALAVRA_NUM}(?:\\s+(?:e\\s+)?${PALAVRA_NUM})*(?![a-zà-ÿ])`, 'gi');

/** "dois mil e quinhentos" → 2500; "mil" → 1000; "um milhão e duzentos mil" → 1200000. 0 se não for número. */
export function numeroPorExtenso(frase: string): number {
  const palavras = String(frase || '').toLowerCase().split(/\s+/).filter((p) => p && p !== 'e');
  if (!palavras.length) return 0;
  let total = 0;
  let grupo = 0;
  let achou = false;
  for (const p of palavras) {
    if (p in UNIDADES) {
      grupo += UNIDADES[p];
      achou = true;
    } else if (p === 'mil') {
      total += (grupo || 1) * 1000;
      grupo = 0;
      achou = true;
    } else if (/^milh[aãoõ]/.test(p)) {
      total += (grupo || 1) * 1_000_000;
      grupo = 0;
      achou = true;
    } else {
      return 0;
    }
  }
  return achou ? total + grupo : 0;
}

// ------------------------------------------------------------
// Valor dentro de uma frase
// ------------------------------------------------------------
const MOEDAS: Array<{ moeda: CodigoMoeda; antes: RegExp; depois: RegExp }> = [
  { moeda: 'USD', antes: /(?:us\$|u\$|usd)\s*$/i, depois: /^\s*(?:d[oó]lar(?:es)?|usd|bucks)\b/i },
  { moeda: 'EUR', antes: /(?:€|eur)\s*$/i, depois: /^\s*(?:euros?|eur|€)/i },
  { moeda: 'GBP', antes: /(?:£|gbp)\s*$/i, depois: /^\s*(?:libras?(?:\s+esterlinas?)?|gbp)\b/i },
  { moeda: 'PYG', antes: /(?:₲|pyg)\s*$/i, depois: /^\s*(?:guaran[ií]s?|pyg)\b/i },
  { moeda: 'UYU', antes: /uy\$\s*$/i, depois: /^\s*pesos?\s+uruguaios?\b/i },
  { moeda: 'CLP', antes: /clp\$?\s*$/i, depois: /^\s*pesos?\s+chilenos?\b/i },
  { moeda: 'ARS', antes: /ar\$\s*$/i, depois: /^\s*(?:pesos?(?:\s+argentinos?)?|ars)\b/i },
  { moeda: 'BRL', antes: /(?:r\$|brl)\s*$/i, depois: /^\s*(?:reais|real|contos?|pilas?|brl)\b/i },
];

/** Tira da frase o que tem número mas não é dinheiro: datas, horas, CNPJ/CPF, telefone, CEP, arquivos, códigos. */
export function removerNumerosQueNaoSaoValor(texto: string): string {
  return String(texto || '')
    .replace(/\S+\.(?:pdf|jpe?g|png|webp|heic|ofx|csv|xlsx?|docx?)\b/gi, ' ')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, ' ') // CNPJ
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, ' ') // CPF
    .replace(/\b\d{5}[.\s]?\d{5}[.\s]?\d{5}[.\s]?\d{6}[.\s]?\d{5}[.\s]?\d{6}[\s.]?\d[\s.]?\d{14}\b/g, ' ') // linha digitável
    .replace(/\d{20,}/g, ' ') // códigos longos
    .replace(/(?<!\d)\d{4}-\d{1,2}-\d{1,2}(?:[_T-]\d{4,6})?(?!\d)/g, ' ') // 2026-12-01
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ') // 01/12, 01/12/2026
    .replace(/\b\d{1,2}[:h]\d{2}\b/gi, ' ') // 14:30, 14h30
    .replace(/\b\d{1,2}\s*h(?:r|rs|oras?)?\b/gi, ' ') // 14h, 14hr, 9 horas
    .replace(/\b[àa]s\s+\d{1,2}\b/gi, ' ') // às 9
    .replace(/(?<![a-zà-ÿ])dia\s+\d{1,2}\b/gi, ' ') // dia 10 (nunca o "dia" de "média 8.173")
    .replace(/\b\d{5}-\d{3}\b/g, ' ') // CEP
    .replace(/\(?\b\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, ' ') // telefone
    .replace(/\b\d{1,2}\s*[ºª°]\b/g, ' '); // 1º
}

export interface ValorEncontrado {
  valor: number;
  moeda: CodigoMoeda;
  /** Moeda escrita na frase (true) ou assumida como Real (false) */
  moedaExplicita: boolean;
  trecho: string;
}

// Número grudado em letra ("Boa tard3", "abc123") é erro de digitação ou código, não dinheiro
const NUM_FRASE = /(?<![\d.,a-zà-ÿ])\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?(?![\d])|(?<![\d.,a-zà-ÿ])\d+(?:[.,]\d{1,2})?(?![\d.,]?\d)/gi;

/**
 * Acha o valor em dinheiro numa frase. Padrão: Real. Com mais de um número, escolhe o que tem cara de
 * dinheiro (R$, "reais", centavos, depois de "de/por/custou/paguei") e evita quantidades
 * ("3 parcelas de 200" → 200, "2 pizzas de 45" → 45).
 */
export function extrairValorDoTexto(texto: string): ValorEncontrado | null {
  const limpo = removerNumerosQueNaoSaoValor(texto);
  const candidatos: Array<ValorEncontrado & { pontos: number; pos: number }> = [];

  for (const m of limpo.matchAll(NUM_FRASE)) {
    const raw = m[0];
    const pos = m.index ?? 0;
    const antes = limpo.slice(Math.max(0, pos - 25), pos);
    const depois = limpo.slice(pos + raw.length, pos + raw.length + 40);
    let valor = parseNumeroFlexivel(raw);
    if (!(valor > 0)) continue;

    let moeda: CodigoMoeda = 'BRL';
    let explicita = false;
    for (const mo of MOEDAS) {
      if (mo.antes.test(antes) || mo.depois.test(depois.replace(/^\s*mil\b/i, ''))) {
        moeda = mo.moeda;
        explicita = true;
        break;
      }
    }
    // "1,5 mil", "2 mil reais", "50 mil guaranis"
    const mMil = depois.match(/^\s*(mil|milh[aãoõ]\w*|k)(?![a-zà-ÿ])/i);
    if (mMil) valor *= /^milh/i.test(mMil[1]) ? 1_000_000 : 1000;
    if (/^\s*centavos?\b/i.test(depois)) {
      valor = valor / 100;
      explicita = true;
    }

    let pontos = 0;
    if (explicita) pontos += 4;
    if (/[.,]\d{1,2}$/.test(raw) || /\d[.,]\d{3}/.test(raw)) pontos += 2;
    if (/\b(de|por|valor|total|custou|custa|deu|foi|paguei|gastei|pagar|recebi|ganhei|pix|r\$)\s*$/i.test(antes)) pontos += 2;
    if (mMil) pontos += 1;
    // Quantidade, não dinheiro: "3 parcelas", "2 pizzas", "10x", "4 vezes", "12 vacas", "20 sacas"
    if (!explicita && /^\s*(x\b|vezes|parcelas?|presta[cç][oõ]es|unidades?|itens?|un\b|pe[cç]as?|pessoas?|dias?|meses|m[eê]s|anos?|horas?|minutos?|km|kg|litros?|l\b|garrafas?|caixas?|pacotes?|pizzas?|lanches?|cervejas?|refrigerantes?|p[aã]es|sacos?|sacas?|toneladas?|ton\b|hectares?|ha\b|cabe[cç]as?|bois?|vacas?|arrobas?|metros?|m2|m²)/i.test(depois)) pontos -= 4;
    if (!explicita && /^(x)\s*$/i.test(antes.slice(-2))) pontos -= 2;
    candidatos.push({ valor, moeda, moedaExplicita: explicita, trecho: raw, pontos, pos });
  }

  // Por extenso, só se não houver algarismo: "gastei cinquenta reais", "dois mil e quinhentos"
  if (!candidatos.length) {
    for (const m of limpo.matchAll(RE_EXTENSO)) {
      let valor = numeroPorExtenso(m[0]);
      if (!(valor > 0)) continue;
      const depois = limpo.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 40);
      let moeda: CodigoMoeda = 'BRL';
      let explicita = false;
      if (/^\s*centavos?\b/i.test(depois)) {
        valor = valor / 100;
        explicita = true;
      }
      for (const mo of MOEDAS) {
        if (mo.depois.test(depois)) {
          moeda = mo.moeda;
          explicita = true;
          break;
        }
      }
      // "um" / "uma" sozinhos quase sempre são artigo ("um almoço"), não valor
      if (!explicita && /^(um|uma)$/i.test(m[0].trim())) continue;
      // "duas vezes", "três parcelas", "dois dias": quantidade, não dinheiro
      if (!explicita && /^\s*(vezes|parcelas?|presta[cç][oõ]es|dias?|meses|anos?|horas?|semanas?|pessoas?|itens?|unidades?)(?![a-zà-ÿ])/i.test(depois)) continue;
      if (PALAVRA_COLOQUIAL.test(m[0])) {
        explicita = true;
      }
      candidatos.push({ valor, moeda, moedaExplicita: explicita, trecho: m[0], pontos: explicita ? 4 : 1, pos: m.index ?? 0 });
    }
  }

  if (!candidatos.length) return null;
  candidatos.sort((a, b) => b.pontos - a.pontos || a.pos - b.pos);
  const { pontos: _p, pos: _q, ...melhor } = candidatos[0];
  return melhor;
}

/** Só o número (em qualquer moeda escrita), para quem já trata a moeda à parte. 0 se não houver. */
export function extrairNumeroValor(texto: string): number {
  return extrairValorDoTexto(texto)?.valor || 0;
}
