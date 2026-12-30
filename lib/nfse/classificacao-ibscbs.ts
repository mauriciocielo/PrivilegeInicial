import tabela from './dados/anexo-viii-ibscbs.json';

/**
 * Classificação IBS/CBS sugerida a partir da tabela oficial de correlação do Portal da NFS-e
 * (Anexo VIII: item da LC 116 × NBS × cIndOp × cClassTrib).
 *
 * As alíquotas de IBS e CBS (e o redutor de compra governamental) NÃO vão na DPS: o Sefin
 * aplica as alíquotas parametrizadas pela União, Estados e Municípios (NT 005, item 2.2).
 * O emitente informa só a classificação da operação: cIndOp, CST e cClassTrib.
 *
 * O próprio portal diz que o Anexo VIII ainda é "um trabalho inicial": por isso a sugestão
 * informa o grau de certeza e as outras opções do item, para o usuário revisar.
 */

export type CertezaClassificacao =
  /** A tabela traz uma única classificação para o item: pode ser usada direto. */
  | 'unica'
  /** O item tem várias classificações; usamos a de tributação integral (000001) e pedimos revisão. */
  | 'integral_revisar'
  /** Várias classificações e nenhuma é a integral: o usuário precisa escolher. */
  | 'escolher'
  /** Item fora da tabela ou sem classificação. */
  | 'sem_tabela';

export interface ClassificacaoIbsCbs {
  certeza: CertezaClassificacao;
  cIndOp: string | null;
  cst: string | null;
  cClassTrib: string | null;
  nomeClassTrib: string | null;
  /** Todas as classificações que a tabela aceita para o item (código, nome). */
  opcoes: Array<{ codigo: string; nome: string }>;
  /** O NBS informado não aparece entre os NBS do item na tabela (sinal de cadastro a conferir). */
  nbsForaDoItem: boolean;
  versaoTabela: string;
}

interface ItemTabela {
  cIndOp: string;
  nbs: string[];
  cClassTrib: Array<[string, string]>;
}

const ITENS = (tabela as unknown as { itens: Record<string, ItemTabela> }).itens;
export const VERSAO_TABELA_IBSCBS = (tabela as { versao: string }).versao;

const CLASS_INTEGRAL = '000001';
const digitos = (v?: string | null) => String(v || '').replace(/\D/g, '');

/** O CST do IBS/CBS são os 3 primeiros dígitos do cClassTrib (ex.: 000001 → 000, 200046 → 200). */
export function cstDoCClassTrib(cClassTrib: string): string {
  return digitos(cClassTrib).slice(0, 3);
}

/** cTribNac (6 dígitos: item, subitem, desdobro) → chave do item da LC 116 na tabela (4 dígitos). */
function chaveItem(cTribNac?: string | null): string {
  return digitos(cTribNac).slice(0, 4);
}

export function classificarIbsCbs(cTribNac?: string | null, cNbs?: string | null): ClassificacaoIbsCbs {
  const item = ITENS[chaveItem(cTribNac)];
  const vazio: ClassificacaoIbsCbs = {
    certeza: 'sem_tabela', cIndOp: null, cst: null, cClassTrib: null, nomeClassTrib: null,
    opcoes: [], nbsForaDoItem: false, versaoTabela: VERSAO_TABELA_IBSCBS,
  };
  if (!item) return vazio;

  const opcoes = item.cClassTrib.map(([codigo, nome]) => ({ codigo, nome }));
  const nbs = digitos(cNbs);
  const nbsForaDoItem = !!nbs && item.nbs.length > 0 && !item.nbs.includes(nbs);
  const cIndOp = item.cIndOp || null;
  const base = { ...vazio, cIndOp, opcoes, nbsForaDoItem };

  if (!cIndOp || opcoes.length === 0) return base;

  const escolhida =
    opcoes.length === 1 ? opcoes[0] : opcoes.find((o) => o.codigo === CLASS_INTEGRAL) || null;
  if (!escolhida) return { ...base, certeza: 'escolher' };

  return {
    ...base,
    certeza: opcoes.length === 1 ? 'unica' : 'integral_revisar',
    cst: cstDoCClassTrib(escolhida.codigo),
    cClassTrib: escolhida.codigo,
    nomeClassTrib: escolhida.nome,
  };
}

/**
 * Serviços em que a DPS exige o tipo de operação (tpOper) mesmo fora de compra governamental
 * (regra E0903 do Anexo VI: subitens 25.05, 15.09, 17.12 e 10.05 da LC 116).
 */
export function servicoExigeTpOper(cTribNac?: string | null): boolean {
  return ['2505', '1509', '1712', '1005'].includes(chaveItem(cTribNac));
}
