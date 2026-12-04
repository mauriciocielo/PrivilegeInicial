// ============================================================
// LISTA DE LANÇAMENTOS NUMA MENSAGEM SÓ (sem IA)
// ============================================================
// O cliente manda a lista do dia e o Léo precisa anotar item por item, mesmo com a IA fora do ar:
//   "8,96 de Uber\n161 que recebi do meu pai\n15,35 do mercado"
//   "Mercado - 50\nFarmácia: 32,90\n• Uber 18"
//   "Paguei hoje: 50 mercado, 30 farmácia e 20 de uber"
// Listas de CONTAS FIXAS (com vencimento) têm fluxo próprio (parseListaContasFixasTexto).

import { extrairValorDoTexto } from './valor-br';
import { mensagemNaoEhLancamento, negaGasto } from './leo-intencao';

export interface ItemListaLancamento {
  tipo: 'despesa' | 'receita';
  valor: number;
  descricao: string;
  /** Texto original do item, para categoria e forma de pagamento */
  trecho: string;
}

export interface ListaLancamentos {
  itens: ItemListaLancamento[];
  /** Itens escritos sem valor ("Seguro de vida -") */
  semValor: string[];
}

const RE_RECEITA =
  /(?<![a-zà-ÿ])(recebi|recebido|recebida|ganhei|entrou|entrada|sal[aá]rio|pr[oó]-?labore|vendi|venda|reembolso|me\s+pagou|me\s+pagaram|me\s+devolveu|pix\s+recebido|freela|comiss[aã]o)(?![a-zà-ÿ])/i;
const RE_CABECALHO_RECEITA = /(?<![a-zà-ÿ])(receitas?|recebimentos?|entradas?|ganhos?)(?![a-zà-ÿ])/i;
const RE_VERBO_LANCAMENTO =
  /(?<![a-zà-ÿ])(gastei|gastos?|paguei|comprei|despesas?|recebi|ganhei|lan[cç]a(r|mentos?)?|anota(r)?|registra(r)?|hoje|ontem)(?![a-zà-ÿ])/i;
// Fala de meta, limite, orçamento, pergunta: não é lista de gastos
const RE_NAO_LISTA =
  /(?<![a-zà-ÿ])(metas?|limites?|or[cç]amentos?|quanto|qual|quais|saldo|fatura|parcelas?|vezes|juros|taxa|cota[cç][aã]o|d[oó]lar|previs[aã]o)(?![a-zà-ÿ])|\?/i;

function limparItem(s: string): string {
  return s
    .replace(/^\s*(?:[-•*·–—>]+|\d{1,2}[.)]\s+|\d{1,2}\s*[-–—]\s+(?=[a-zà-ÿ])|[a-z][.)]\s+)\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function descricaoDoItem(trecho: string, valorTrecho: string, tipo: 'despesa' | 'receita'): string {
  let d = trecho;
  const pos = d.indexOf(valorTrecho);
  if (pos >= 0) d = d.slice(0, pos) + ' ' + d.slice(pos + valorTrecho.length);
  const recebiDe = tipo === 'receita' ? d.match(/recebi(?:do|da)?\s+(d[eoa]s?\s+.+)$/i) : null;
  d = d
    .replace(/\b(?:r\$|us\$|reais|real|contos?|pilas?|mil)(?![a-zà-ÿ])/gi, ' ')
    .replace(/(?<![a-zà-ÿ])(?:que\s+)?(?:eu\s+)?(?:gastei|paguei|comprei|torrei|recebi|ganhei)(?![a-zà-ÿ])/gi, ' ')
    .replace(/(?<![a-zà-ÿ])(?:no|na|pelo|pela|via|em|com)\s+(?:pix|cr[eé]dito|d[eé]bito|dinheiro|cart[aã]o)\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:=\-–—]+|[\s,.;:=\-–—]+$/g, '')
    .replace(/^(?:de|do|da|dos|das|no|na|nos|nas|em|com|pro|pra|para|o|a|um|uma)\s+/i, '')
    .replace(/^[\s,.;:=\-–—]+|[\s,.;:=\-–—]+$/g, '')
    .trim();
  if (recebiDe && d) {
    const origem = recebiDe[1].replace(/\s+/g, ' ').replace(/[\s,.;:]+$/, '').trim();
    d = `Recebido ${origem}`;
  }
  d = d.slice(0, 100);
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : '';
}

/** Quebra a mensagem em itens: uma linha por item; numa linha só, separa por vírgula/";"/" e ". */
function quebrarEmItens(texto: string): { cabecalho: string; pedacos: string[]; umaLinha: boolean } {
  const linhas = texto
    .split(/\r?\n|\s\|\s|;\s*/)
    .map((l) => l.trim())
    .filter(Boolean);
  let cabecalho = '';
  // Cabeçalho: primeira linha sem número ("Gastos de hoje:") ou "Paguei hoje:" antes dos itens
  if (linhas.length > 1 && !/\d/.test(linhas[0])) cabecalho = linhas.shift() || '';
  if (linhas.length === 1) {
    let linha = linhas[0];
    const mPrefixo = linha.match(/^([^\d:]{2,40}):\s*(.+)$/);
    if (mPrefixo) {
      cabecalho = `${cabecalho} ${mPrefixo[1]}`.trim();
      linha = mPrefixo[2];
    }
    // vírgula decimal ("8,96") não tem espaço depois; a separadora tem
    const brutos = linha.split(/,\s+|\s+e\s+/i);
    // pedaço sem número ("arroz" em "arroz e feijão por 30") se junta ao próximo
    const pedacos: string[] = [];
    let pendente = '';
    for (const b of brutos) {
      if (!/\d/.test(b)) {
        pendente = pendente ? `${pendente} e ${b}` : b;
        continue;
      }
      pedacos.push(pendente ? `${pendente} e ${b}` : b);
      pendente = '';
    }
    if (pendente && pedacos.length) pedacos[pedacos.length - 1] += ` e ${pendente}`;
    return { cabecalho, pedacos, umaLinha: true };
  }
  return { cabecalho, pedacos: linhas, umaLinha: false };
}

/**
 * Lê uma lista de gastos/receitas. Devolve null quando não é lista (menos de 2 itens com valor),
 * quando é foto/PDF, fala de meta/limite/pergunta, ou quando nega o gasto.
 */
export function extrairListaLancamentos(textoOriginal: string): ListaLancamentos | null {
  const texto = String(textoOriginal || '').trim();
  if (!texto || /\[an[aá]lise da imagem/i.test(texto) || /https?:\/\//i.test(texto)) return null;
  if (negaGasto(texto)) return null;

  const { cabecalho, pedacos, umaLinha } = quebrarEmItens(texto);
  if (pedacos.length < 2) return null;
  if (umaLinha && (RE_NAO_LISTA.test(texto) || !RE_VERBO_LANCAMENTO.test(texto) && pedacos.some((p) => p.split(/\s+/).length > 6))) {
    return null;
  }
  const cabecalhoReceita = RE_CABECALHO_RECEITA.test(cabecalho) && !/gast|despes|pagu/i.test(cabecalho);

  const itens: ItemListaLancamento[] = [];
  const semValor: string[] = [];
  for (const bruto of pedacos) {
    const trecho = limparItem(bruto);
    if (!trecho) continue;
    const v = extrairValorDoTexto(trecho);
    if (!v || !(v.valor > 0)) {
      const nome = trecho.replace(/[\s:=\-–—]+$/, '').trim();
      if (/[a-zà-ÿ]{3,}/i.test(nome) && nome.split(/\s+/).length <= 5) semValor.push(nome);
      continue;
    }
    // Item que é conversa e não lançamento ("às 14h tenho dentista")
    if (mensagemNaoEhLancamento(trecho)) continue;
    const tipo: 'despesa' | 'receita' = RE_RECEITA.test(trecho) || cabecalhoReceita ? 'receita' : 'despesa';
    const descricao = descricaoDoItem(trecho, v.trecho, tipo);
    itens.push({ tipo, valor: Math.round(v.valor * 100) / 100, descricao, trecho });
  }

  // Em várias linhas, linhas de texto sem valor que não parecem item ("Obrigada!") não contam
  if (itens.length < 2) return null;
  // Menu numerado ("1 - Departamento Contábil, 2 - Fiscal, 3 - RH"): os "valores" são 1, 2, 3… — é numeração, não dinheiro
  const valores = itens.map((i) => i.valor);
  if (valores[0] === 1 && valores.every((v, i) => v === i + 1)) return null;
  // Lista em linhas onde metade é conversa: melhor não arriscar
  if (!umaLinha && itens.length < Math.ceil(pedacos.length / 2)) return null;
  return { itens: itens.slice(0, 30), semValor };
}
