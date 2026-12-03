// ============================================================
// FUNÇÕES PURAS DO CONTROLE FINANCEIRO AGRO & LCDPR (BROWSER + SERVER)
// ============================================================

import { extrairNumeroValor, parseNumeroFlexivel } from './valor-br';
import { mensagemNaoEhLancamento } from './leo-intencao';

export const CATEGORIAS_CUSTEIO_AGRO = [
  'Sementes & Mudas',
  'Adubos & Fertilizantes',
  'Defensivos / Herbicidas',
  'Diesel & Lubrificantes',
  'Ração & Sal Mineral',
  'Veterinário & Vacinas',
  'Arrendamento / Terra',
  'Frete & Armazenagem',
  'Mão de Obra Rural',
  'Manutenção de Máquinas',
  'Energia & Água Rural',
  'Investimento / Benfeitoria',
  'Outros',
] as const;

export const ETAPAS_PADRAO_PLANTIO = [
  'Análise & Preparo de Solo',
  'Dessecação Pré-Plantio',
  'Plantio / Semeadura',
  'Emergência & Stand Inicial',
  'Adubação de Cobertura',
  'Capina / Herbicida (Pós)',
  'Manejo de Pragas & Doenças',
  'Floração & Enchimento de Grãos',
  'Dessecação Pré-Colheita',
  'Colheita & Entrega',
] as const;

export const CLASSIFICACOES_LCDPR = [
  { value: 'custeio_dedutivel', label: 'Despesa de Custeio (Dedutível LCDPR)' },
  { value: 'investimento_dedutivel', label: 'Investimento / Atividade Rural (Dedutível LCDPR)' },
  { value: 'receita_rural', label: 'Receita da Atividade Rural (Tributável LCDPR)' },
  { value: 'nao_dedutivel', label: 'Não Dedutível / Outros' },
] as const;

export type ClassificacaoLcdpr = (typeof CLASSIFICACOES_LCDPR)[number]['value'];

export interface PropriedadeAgroItem {
  id: string;
  nome: string;
  municipio: string;
  uf: string;
  areaTotalHa: number;
  inscricaoEstadual: string;
  nirfCib: string;
  tipoExploracao: string;
  createdAt?: string;
}

export interface SafraAgroItem {
  id: string;
  propriedadeId: string;
  nome: string;
  culturaOuAtividade: string;
  talhaoOuLote: string;
  areaHa: number;
  orcamentoCusteio: number;
  metaProdutividadeSacasHa: number;
  status: string;
  dataInicio: string;
  previsaoColheita: string;
  createdAt?: string;
}

export interface LancamentoAgroItem {
  id: string;
  propriedadeId: string;
  safraId: string;
  lancamentoPfId?: string;
  tipo: 'receita' | 'despesa';
  categoria: string;
  classificacaoLcdpr: string;
  tipoDocFiscal: string;
  numeroDoc: string;
  cpfCnpjContraparte: string;
  quantidade: number;
  unidade: string;
  valorUnitario: number;
  valorTotal: number;
  data: string;
  descricao: string;
  formaPagamento: string;
  status: 'pago' | 'pendente';
  dedutivelLcdpr: boolean;
  comprovanteData?: string | null;
  comprovanteNome?: string | null;
  origem?: string;
  createdAt?: string;
}

export interface EstoqueAgroItem {
  id: string;
  propriedadeId: string;
  nomeItem: string;
  grupo: 'insumo' | 'grao' | 'pecuaria';
  unidade: string;
  quantidadeAtual: number;
  custoMedioUnitario: number;
  estoqueMinimo: number;
  updatedAt?: string;
}

export interface BarterAgroItem {
  id: string;
  safraId: string;
  contraparte: string;
  produtoRecebido: string;
  valorReferenciaInsumo: number;
  commodityEntrega: string;
  sacasComprometidas: number;
  sacasEntregues: number;
  precoReferenciaSaca: number;
  dataVencimento: string;
  status: 'aberto' | 'parcial' | 'quitado' | 'cancelado';
  observacoes: string;
  createdAt?: string;
}

export interface EtapaPlantioItem {
  id: string;
  safraId: string;
  nome: string;
  ordem: number;
  status: 'pendente' | 'em_andamento' | 'concluida';
  progressoPct: number;
  dataInicio: string;
  dataConclusao: string;
  observacao: string;
}

export interface DiarioCampoItem {
  id: string;
  safraId: string;
  etapaId: string;
  etapaNome: string;
  data: string;
  descricao: string;
  progressoPct: number;
  areaAplicadaHa: number;
  produtoOuCultivar: string;
  temFoto?: boolean;
  fotoNome?: string | null;
  origem: string;
  createdAt?: string;
}

export function normalizarTextoAgro(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatarMoedaAgro(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);
}

export function parseValorAgro(raw: string): number {
  const v = parseNumeroFlexivel(String(raw || ''));
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

// Número com milhar ("3.500 sacas", "2.000") ou decimal ("12,5 kg"): o antigo \d+ lia "3.500" como 500
const NUM_AGRO = '\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const UNIDADES_AGRO = 'sacas?|sacos?|sc|kg|kilos?|toneladas?|ton|t|litros?|l|lt|arrobas?|cabecas?|cabe[cç]as?|bois?|vacas?|bezerros?|doses?|ha|hectares?';
const RE_QTD_AGRO = new RegExp(`(?<![\\d.,])(${NUM_AGRO})\\s*(${UNIDADES_AGRO})(?![a-zà-ÿ])`, 'i');
const RE_QTD_AGRO_G = new RegExp(`(?<![\\d.,])(?:${NUM_AGRO})\\s*(?:${UNIDADES_AGRO})(?![a-zà-ÿ])`, 'gi');

export function inferirCategoriaELcdprAgro(
  texto: string,
  tipo: 'receita' | 'despesa'
): {
  categoria: string;
  classificacaoLcdpr: ClassificacaoLcdpr;
  dedutivelLcdpr: boolean;
} {
  if (tipo === 'receita') {
    return {
      categoria: 'Venda de Produção Rural',
      classificacaoLcdpr: 'receita_rural',
      dedutivelLcdpr: true,
    };
  }
  const t = normalizarTextoAgro(texto);
  if (/\b(semente|muda|inocular|inoculante|cultivar)\b/.test(t)) {
    return { categoria: 'Sementes & Mudas', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(adubo|fertilizante|ureia|npk|cloreto|calcario|gesso|fosfato|potassio|foliar)\b/.test(t)) {
    return { categoria: 'Adubos & Fertilizantes', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(defensivo|herbicida|fungicida|inseticida|veneno|agrotoxico|roundup|glifosato|dessecante)\b/.test(t)) {
    return { categoria: 'Defensivos / Herbicidas', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(diesel|oleo diesel|lubrificante|graxa|arla|combustivel)\b/.test(t)) {
    return { categoria: 'Diesel & Lubrificantes', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(racao|silagem|sal mineral|farelo|suplemento|milho moido)\b/.test(t)) {
    return { categoria: 'Ração & Sal Mineral', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(veterinario|vacina|vermifugo|inseminacao|semen|medicamento gado)\b/.test(t)) {
    return { categoria: 'Veterinário & Vacinas', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(arrendamento|aluguel terra|parceria rural)\b/.test(t)) {
    return { categoria: 'Arrendamento / Terra', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(frete|armazenagem|secagem|classificacao|cooperativa|silo)\b/.test(t)) {
    return { categoria: 'Frete & Armazenagem', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(trator|colheitadeira|plantadeira|pulverizador|implemento|galpao|barrac[aã]o|pivo|curral|cerca|benfeitoria|maquina)\b/.test(t)) {
    return { categoria: 'Investimento / Benfeitoria', classificacaoLcdpr: 'investimento_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(diaria|peao|vaqueiro|operador|folha rural|mao de obra|colhedor)\b/.test(t)) {
    return { categoria: 'Mão de Obra Rural', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(oficina|peca trator|manutencao|pneu trator|rolamento|correia)\b/.test(t)) {
    return { categoria: 'Manutenção de Máquinas', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  if (/\b(energia|luz|agua|irrigacao)\b/.test(t)) {
    return { categoria: 'Energia & Água Rural', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
  }
  return { categoria: 'Outros', classificacaoLcdpr: 'custeio_dedutivel', dedutivelLcdpr: true };
}

export function encontrarSafraPorTexto<
  T extends { id: string; nome: string; culturaOuAtividade?: string; talhaoOuLote?: string; status?: string },
>(texto: string, safras: T[]): T | null {
  if (!safras || safras.length === 0) return null;
  const tNorm = normalizarTextoAgro(texto);
  if (!tNorm) return null;

  let melhor: { safra: T; score: number } | null = null;
  for (const s of safras) {
    const campos = [s.nome, s.culturaOuAtividade, s.talhaoOuLote]
      .map((c) => normalizarTextoAgro(String(c || '')))
      .filter(Boolean);

    let score = 0;
    for (const c of campos) {
      if (tNorm.includes(c)) {
        score += 80 + c.length;
      } else {
        const toks = c.split(' ').filter((w) => w.length >= 3 && !['safra', 'talhao', 'lote', 'area'].includes(w));
        const hits = toks.filter((tok) => tNorm.includes(tok));
        score += hits.length * 25;
      }
    }
    if (score > 0 && s.status === 'ativa') score += 5;
    if (score > 0 && (!melhor || score > melhor.score)) {
      melhor = { safra: s, score };
    }
  }
  return melhor ? melhor.safra : null;
}

export function simularMargemSafra(params: {
  hectares: number;
  produtividadeSacasHa: number;
  precoSaca: number;
  custoPorHa: number;
}) {
  const ha = Math.max(0, Number(params.hectares || 0));
  const prod = Math.max(0, Number(params.produtividadeSacasHa || 0));
  const preco = Math.max(0, Number(params.precoSaca || 0));
  const custoHa = Math.max(0, Number(params.custoPorHa || 0));

  const producaoTotalSacas = Math.round(ha * prod * 100) / 100;
  const receitaBruta = Math.round(producaoTotalSacas * preco * 100) / 100;
  const custoTotal = Math.round(ha * custoHa * 100) / 100;
  const resultadoLiquido = Math.round((receitaBruta - custoTotal) * 100) / 100;
  const margemPct = receitaBruta > 0 ? Math.round((resultadoLiquido / receitaBruta) * 1000) / 10 : 0;
  const pontoEquilibrioSacasHa = preco > 0 && ha > 0 ? Math.round(((custoHa / preco) * 10)) / 10 : 0;

  return {
    hectares: ha,
    producaoTotalSacas,
    receitaBruta,
    custoTotal,
    resultadoLiquido,
    margemPct,
    pontoEquilibrioSacasHa,
  };
}

export function calcularProgressoPlantioSafra(etapas: EtapaPlantioItem[]): {
  progressoGeralPct: number;
  etapasConcluidas: number;
  totalEtapas: number;
  etapaAtual: string;
  proximaEtapa: string;
} {
  if (!etapas || etapas.length === 0) {
    return {
      progressoGeralPct: 0,
      etapasConcluidas: 0,
      totalEtapas: 0,
      etapaAtual: '',
      proximaEtapa: '',
    };
  }
  const ordenadas = [...etapas].sort((a, b) => a.ordem - b.ordem);
  const concluidas = ordenadas.filter((e) => e.status === 'concluida' || e.progressoPct >= 100);
  const somaPct = ordenadas.reduce(
    (acc, e) => acc + (e.status === 'concluida' ? 100 : Math.min(100, Math.max(0, Number(e.progressoPct || 0)))),
    0
  );
  const progressoGeralPct = Math.round(somaPct / ordenadas.length);
  const emAndamento = ordenadas.find((e) => e.status === 'em_andamento');
  const pendentes = ordenadas.filter((e) => e.status === 'pendente');
  const etapaAtual = emAndamento?.nome || concluidas[concluidas.length - 1]?.nome || pendentes[0]?.nome || '';
  const proximaEtapa = emAndamento
    ? ordenadas.find((e) => e.ordem > emAndamento.ordem && e.status === 'pendente')?.nome || ''
    : pendentes[0]?.nome || '';

  return {
    progressoGeralPct,
    etapasConcluidas: concluidas.length,
    totalEtapas: ordenadas.length,
    etapaAtual,
    proximaEtapa,
  };
}

export function inferirEtapaPlantioPorTexto(texto: string): string {
  const t = normalizarTextoAgro(texto);
  if (!t) return '';
  if (/\b(preparo|calcario|calagem|gessagem|grade|gradagem|subsolag|analise.*solo|terraceamento|correcao de solo)\b/.test(t)) {
    return 'Análise & Preparo de Solo';
  }
  if (/\b(dessecacao.*colheita|dessec.*pre.?colheita|pre.?colheita|maturacao|paraquat|diquat)\b/.test(t)) {
    return 'Dessecação Pré-Colheita';
  }
  if (/\b(dessec|pre.?plantio|limpeza de area|manejo inicial)\b/.test(t)) {
    return 'Dessecação Pré-Plantio';
  }
  if (/\b(emergencia|emergiu|germinacao|germinou|nasceu|nascendo|stand|falha|replantio|brotou|brotacao|estande)\b/.test(t)) {
    return 'Emergência & Stand Inicial';
  }
  if (/\b(cobertura|ureia|nitrogenio|cloreto|adubacao foliar|foliar)\b/.test(t)) {
    return 'Adubação de Cobertura';
  }
  if (/\b(capina|herbicida|inço|daninha|mato|buva|capim|pos.?emergente|pos emergente)\b/.test(t)) {
    return 'Capina / Herbicida (Pós)';
  }
  if (/\b(praga|lagarta|percevejo|ferrugem|fungicida|inseticida|doenca|pulgao|cigarrinha|pulveriz)\b/.test(t)) {
    return 'Manejo de Pragas & Doenças';
  }
  if (/\b(floracao|floresc|vagem|enchimento|canivete|pendoamento|chuva|estiagem|espiga)\b/.test(t)) {
    return 'Floração & Enchimento de Grãos';
  }
  if (/\b(colheit|colhendo|colhemos|colheita|ceifando|ceifa|entrega no silo|descarga no silo)\b/.test(t)) {
    return 'Colheita & Entrega';
  }
  if (/\b(plantio|plantando|plantei|plantamos|semeadura|semeando|semeamos|plantadeira)\b/.test(t)) {
    return 'Plantio / Semeadura';
  }
  return '';
}

export function calcularResumoAgro(params: {
  propriedades: PropriedadeAgroItem[];
  safras: SafraAgroItem[];
  lancamentos: LancamentoAgroItem[];
  estoques: EstoqueAgroItem[];
  contratosBarter: BarterAgroItem[];
  etapasPlantio?: EtapaPlantioItem[];
  anoFiscal?: string;
}) {
  const ano = String(params.anoFiscal || new Date().getFullYear());

  let receitasTotais = 0;
  let despesasTotais = 0;
  let despesasCusteio = 0;
  let investimentosDedutiveis = 0;
  let pendentesPagar = 0;
  let pendentesReceber = 0;

  let receitaLcdprAno = 0;
  let despesaDedutivelLcdprAno = 0;
  let notasAnexadasLcdpr = 0;

  for (const l of params.lancamentos) {
    const v = Math.max(0, Number(l.valorTotal || 0));
    const mesmoAno = String(l.data || '').startsWith(ano);
    if (l.tipo === 'receita') {
      receitasTotais += v;
      if (l.status === 'pendente') pendentesReceber += v;
      if (mesmoAno && l.dedutivelLcdpr !== false) receitaLcdprAno += v;
    } else {
      despesasTotais += v;
      if (l.status === 'pendente') pendentesPagar += v;
      if (l.classificacaoLcdpr === 'investimento_dedutivel') investimentosDedutiveis += v;
      else despesasCusteio += v;
      if (mesmoAno && l.dedutivelLcdpr !== false) despesaDedutivelLcdprAno += v;
    }
    if (l.comprovanteData || l.numeroDoc) notasAnexadasLcdpr++;
  }

  const resultadoLcdprReal = Math.round((receitaLcdprAno - despesaDedutivelLcdprAno) * 100) / 100;
  const basePresumida20Pct = Math.round(receitaLcdprAno * 0.2 * 100) / 100;
  // Comparativo educativo para decisão entre Apuração Real (Livro Caixa) x Presunção de 20% da Receita Bruta
  const baseTributavelMenor =
    receitaLcdprAno > 0
      ? resultadoLcdprReal <= 0
        ? 0
        : Math.min(resultadoLcdprReal, basePresumida20Pct)
      : 0;
  const regimeMaisVantajoso =
    receitaLcdprAno <= 0
      ? 'sem_receita'
      : resultadoLcdprReal <= basePresumida20Pct
      ? 'livro_caixa_real'
      : 'presumido_20_porcento';

  const porSafra = params.safras.map((s) => {
    const ls = params.lancamentos.filter((l) => l.safraId === s.id);
    const custeio = Math.round(ls.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + Number(l.valorTotal || 0), 0) * 100) / 100;
    const receita = Math.round(ls.filter((l) => l.tipo === 'receita').reduce((a, l) => a + Number(l.valorTotal || 0), 0) * 100) / 100;
    const lucro = Math.round((receita - custeio) * 100) / 100;
    const custoPorHa = s.areaHa > 0 ? Math.round((custeio / s.areaHa) * 100) / 100 : 0;
    const receitaPorHa = s.areaHa > 0 ? Math.round((receita / s.areaHa) * 100) / 100 : 0;
    const pctOrcamento = s.orcamentoCusteio > 0 ? Math.round((custeio / s.orcamentoCusteio) * 1000) / 10 : 0;
    const etapasS = (params.etapasPlantio || []).filter((e) => e.safraId === s.id);
    const plantioProg = calcularProgressoPlantioSafra(etapasS);
    return {
      ...s,
      custeio,
      receita,
      lucro,
      custoPorHa,
      receitaPorHa,
      pctOrcamento,
      alertaOrcamento: s.orcamentoCusteio > 0 && pctOrcamento >= 85,
      ...plantioProg,
    };
  });

  const valorTotalEstoque =
    Math.round(
      params.estoques.reduce((a, e) => a + Math.max(0, Number(e.quantidadeAtual || 0)) * Math.max(0, Number(e.custoMedioUnitario || 0)), 0) *
        100
    ) / 100;
  const itensEstoqueBaixo = params.estoques.filter(
    (e) => Number(e.estoqueMinimo || 0) > 0 && Number(e.quantidadeAtual || 0) <= Number(e.estoqueMinimo || 0)
  );

  const barterAberto = params.contratosBarter.filter((b) => b.status === 'aberto' || b.status === 'parcial');
  const sacasPendentesBarter = Math.round(
    barterAberto.reduce((a, b) => a + Math.max(0, Number(b.sacasComprometidas || 0) - Number(b.sacasEntregues || 0)), 0) * 100
  ) / 100;

  return {
    totalPropriedades: params.propriedades.length,
    areaTotalHa: Math.round(params.propriedades.reduce((a, p) => a + Number(p.areaTotalHa || 0), 0) * 100) / 100,
    safrasAtivas: params.safras.filter((s) => s.status === 'ativa').length,
    receitasTotais: Math.round(receitasTotais * 100) / 100,
    despesasTotais: Math.round(despesasTotais * 100) / 100,
    resultadoGeral: Math.round((receitasTotais - despesasTotais) * 100) / 100,
    despesasCusteio: Math.round(despesasCusteio * 100) / 100,
    investimentosDedutiveis: Math.round(investimentosDedutiveis * 100) / 100,
    pendentesPagar: Math.round(pendentesPagar * 100) / 100,
    pendentesReceber: Math.round(pendentesReceber * 100) / 100,
    lcdpr: {
      ano,
      receitaBruta: Math.round(receitaLcdprAno * 100) / 100,
      despesaDedutivel: Math.round(despesaDedutivelLcdprAno * 100) / 100,
      resultadoReal: resultadoLcdprReal,
      basePresumida20Pct,
      baseTributavelMenor,
      regimeMaisVantajoso,
      notasAnexadas: notasAnexadasLcdpr,
    },
    porSafra,
    valorTotalEstoque,
    itensEstoqueBaixo,
    sacasPendentesBarter,
    contratosBarterAbertos: barterAberto.length,
  };
}

export type IntencaoAgroWhatsApp =
  | { kind: 'cotacao_agro'; commodity: string; simulacao?: { hectares: number; prod: number; preco: number; custoHa: number }; texto: string }
  | { kind: 'barter_contrato'; sacas: number; commodity: string; contraparte: string; produtoRecebido: string; texto: string }
  | { kind: 'estoque_agro'; operacao: 'entrada' | 'saida' | 'consulta'; nomeItem: string; quantidade: number; unidade: string; texto: string }
  | { kind: 'status_plantio'; texto: string }
  | { kind: 'atualizar_plantio'; etapaSugerida: string; novoStatus: 'em_andamento' | 'concluida'; progressoPct: number | null; areaHa: number; texto: string }
  | { kind: 'venda_agro'; valorTotal: number; quantidade: number; unidade: string; valorUnitario: number; numeroDoc: string; texto: string }
  | { kind: 'gasto_agro'; valorTotal: number; quantidade: number; unidade: string; numeroDoc: string; texto: string }
  | { kind: 'resumo_agro'; focoLcdpr: boolean; texto: string }
  | null;

function extrairDocFiscalNoTexto(texto: string): string {
  const m = texto.match(/\b(?:nf-?e?|nota\s*(?:fiscal|produtor)?|nfp-?e?)\s*(?:n[°ºo.]?|#)?\s*(\d{2,10})\b/i);
  return m ? m[1] : '';
}

function extrairQuantidadeEUnidadeAgro(texto: string): { quantidade: number; unidade: string } {
  const m = texto.match(RE_QTD_AGRO);
  if (!m) return { quantidade: 0, unidade: '' };
  return {
    quantidade: parseValorAgro(m[1]),
    unidade: m[2].toLowerCase(),
  };
}

export function interpretarComandoAgroTexto(texto: string): IntencaoAgroWhatsApp {
  const limpo = String(texto || '').trim();
  const lower = limpo.toLowerCase();
  if (!limpo) return null;

  // Não conflita com obras nem frota específica por placa
  if (/\b(obra\s+[a-z]|cimento|pedreiro|reboco|alvenaria)\b/i.test(lower)) return null;

  const termosAgro =
    /\b(agro|fazenda|sitio|s[ií]tio|ch[aá]cara|lavoura|safra|safrinha|talh[aã]o|hectare|ha\b|soja|milho|trigo|feij[aã]o|algod[aã]o|arroz|caf[eé]|cana|pastagem|pasto|gado|boi\s+gordo|arroba|bezerro|vaca|leite|su[ií]no|granja|frango|cooperativa|armaz[eé]m|silo|adubo|fertilizante|ureia|semente|defensivo|herbicida|fungicida|inseticida|ra[cç][aã]o|sal\s+mineral|silagem|trator|colheitadeira|plantadeira|pulverizador|lcdpr|livro\s+caixa\s+(?:rural|do\s+produtor)|funrural|barter|troca\s+de\s+(?:soja|milho|insumo)|nota\s+do\s+produtor)(?![a-zà-ÿ])/i;

  // 1. Simulação rápida de margem ou cotação ao vivo de commodities agro
  const mSim = limpo.match(
    /\b(\d+(?:[.,]\d+)?)\s*ha\b.*?\b(\d+(?:[.,]\d+)?)\s*(?:sc|sacas?)(?:\/ha)?\b.*?(?:r\$\s*|a\s+)(\d+(?:[.,]\d+)?)/i
  );
  if (mSim && termosAgro.test(lower)) {
    const mCusto = limpo.match(/\bcusto\s*(?:de)?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
    return {
      kind: 'cotacao_agro',
      commodity: 'soja/milho',
      simulacao: {
        hectares: parseValorAgro(mSim[1]),
        prod: parseValorAgro(mSim[2]),
        preco: parseValorAgro(mSim[3]),
        custoHa: mCusto ? parseValorAgro(mCusto[1]) : 0,
      },
      texto: limpo,
    };
  }

  if (
    // (?![a-zà-ÿ]) e não \b no fim: no JavaScript o \b não vê "á"/"é" como letra ("está", "café" nunca casavam)
    /\b(cota[cç][aã]o|pre[cç]o|quanto\s+(?:t[aá]|est[aá]|vale))(?![a-zà-ÿ])/i.test(lower) &&
    /\b(soja|milho|trigo|boi(?:\s+gordo)?|arroba|leite|caf[eé]|feij[aã]o|d[oó]lar\s+agro|fertilizante|ureia)(?![a-zà-ÿ])/i.test(lower)
  ) {
    const mCom = lower.match(/\b(soja|milho|trigo|boi\s+gordo|boi|arroba|leite|caf[eé]|feij[aã]o|d[oó]lar|ureia)(?![a-zà-ÿ])/i);
    return {
      kind: 'cotacao_agro',
      commodity: mCom?.[1] || 'soja',
      texto: limpo,
    };
  }

  // 2. Contrato de Barter / Troca por grãos
  if (/\b(barter|troca\s+(?:de\s+)?(?:soja|milho|sacas?)|contrato\s+(?:de\s+)?troca)\b/i.test(lower)) {
    const qtd = extrairQuantidadeEUnidadeAgro(limpo);
    const mCom = lower.match(/\b(soja|milho|trigo|caf[eé]|algod[aã]o)(?![a-zà-ÿ])/i);
    const mCoop = limpo.match(/\b(?:n[ao]|com|pela)\s+([A-ZÀ-ÿa-z0-9\s]{3,40}?)(?:\s+(?:safra|para|por)|$)/i);
    return {
      kind: 'barter_contrato',
      sacas: qtd.quantidade,
      commodity: mCom?.[1] || 'soja',
      contraparte: mCoop?.[1]?.trim() || 'Cooperativa / Fornecedor',
      produtoRecebido: limpo.slice(0, 120),
      texto: limpo,
    };
  }

  // Só segue para estoque/venda/gasto/resumo se tiver contexto claro de agro
  if (!termosAgro.test(lower)) return null;

  // 3. Estoque de insumos ou grãos colhidos (quando cita estoque/armazém ou sacas/kg/toneladas)
  if (
    /\b(estoque|armaz[eé]m|silo|entrou\s+no\s+estoque|usei\s+.+\s+do\s+estoque|retirei\s+do\s+estoque)\b/i.test(lower) ||
    (/\b(colhi|colhemos)\b/i.test(lower) && /\b\d+(?:[.,]\d+)?\s*(?:sacas?|sacos?|sc|kg|kilos?|toneladas?|ton|t)\b/i.test(lower))
  ) {
    const qtd = extrairQuantidadeEUnidadeAgro(limpo);
    const consulta = /\b(como\s+(?:t[aá]|est[aá])|quanto\s+tem|saldo|meu\s+estoque|ver\s+estoque)\b/i.test(lower) && qtd.quantidade === 0;
    const operacao: 'entrada' | 'saida' | 'consulta' = consulta
      ? 'consulta'
      : /\b(usei|apliquei|gastei|tirei|retirei|baixei|saiu)\b/i.test(lower)
      ? 'saida'
      : 'entrada';
    const itemLimpo = limpo
      .replace(/^(?:l[eé]o[,:\s]*)?(?:entrou|colhi|colhemos|usei|apliquei|tirei|retirei|lancar|lan[cç]ar)\s+/i, '')
      .replace(new RegExp(`${RE_QTD_AGRO.source}\\s*(?:de\\s+)?`, 'i'), '')
      .replace(/\b(?:no|na|do|da)\s+(?:estoque|armaz[eé]m|silo)\b/gi, '')
      .trim()
      .slice(0, 80);

    return {
      kind: 'estoque_agro',
      operacao,
      nomeItem: itemLimpo || 'Insumo / Grão',
      quantidade: qtd.quantidade,
      unidade: qtd.unidade || 'sc',
      texto: limpo,
    };
  }

  const numeroDoc = extrairDocFiscalNoTexto(limpo);
  const { quantidade, unidade } = extrairQuantidadeEUnidadeAgro(limpo);

  // Pergunta ("quanto rende 600 sacas?") e negação ("não vendi 600 sacas") não viram lançamento
  const naoLancar = mensagemNaoEhLancamento(limpo);

  // 4. Venda / Receita Rural ("Vendi 600 sacas de soja a 128 reais na Coasul" / "Recebi 42000 de venda de leite")
  if (!naoLancar && /\b(vendi|venda|entreguei|recebi|faturei|liquidei)\b/i.test(lower)) {
    // Detecta "600 sacas a 128" -> calcula total automaticamente!
    const mPorUnid = limpo.match(/(?:\ba|\bpor|\bcada)\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
    if (quantidade > 0 && mPorUnid && !/\btotal\b/i.test(lower)) {
      const unit = parseValorAgro(mPorUnid[1]);
      if (unit > 0) {
        return {
          kind: 'venda_agro',
          valorTotal: Math.round(quantidade * unit * 100) / 100,
          quantidade,
          unidade: unidade || 'un',
          valorUnitario: unit,
          numeroDoc,
          texto: limpo,
        };
      }
    }

    const limpoSemQtd = limpo
      .replace(RE_QTD_AGRO_G, ' ')
      .replace(/\b(?:nf-?e?|nota)\s*(?:n[°ºo.]?|#)?\s*\d+\b/gi, ' ')
      .replace(/\b20\d{2}\/\d{2}\b|\b\d{2}\/\d{2}\b/g, ' ');
    const total = Math.round(extrairNumeroValor(limpoSemQtd) * 100) / 100;
    if (total > 0) {
      return {
        kind: 'venda_agro',
        valorTotal: total,
        quantidade,
        unidade: unidade || 'un',
        valorUnitario: quantidade > 0 ? Math.round((total / quantidade) * 100) / 100 : 0,
        numeroDoc,
        texto: limpo,
      };
    }
  }

  const tNorm = normalizarTextoAgro(limpo);
  const temVerboFinanceiro = /\b(gastei|paguei|comprei|vendi|recebi|custeio|nota fiscal|nf-?e?)\b|r\$|reais/.test(tNorm) || /r\$/i.test(lower);
  const sinalPlantioCampo =
    /\b(plantio|plantando|plantei|plantamos|semeadura|semeando|semeamos|dessec\w*|preparo d[eo] solo|calcario|calagem|gradagem|emergencia|emergiu|germinacao|nasceu|nascendo|brotou|cobertura|capina|herbicida|fungicida|inseticida|pulveriz\w*|floracao|enchimento|pre colheita|pre-colheita|colhendo|colheita|diario de campo|etapa d[ao] (?:plantio|safra)|passo d[ao] agro)\b/.test(
      tNorm
    );

  // 4.5 Consulta de andamento / etapas do plantio ("Como está o plantio?", "Em que etapa está a safra?", "Diário de campo")
  if (
    (/\b(como (?:ta|esta|anda)|status|andamento|resumo|progresso|em que (?:etapa|passo|fase)|quais (?:etapas|passos)|diario de campo)\b/.test(
      tNorm
    ) &&
      /\b(plantio|lavoura|talhao|campo|etapas?|passos?|ciclo|colheita|emergencia|safra)\b/.test(tNorm) &&
      !/\b(lcdpr|livro caixa|gastei|custeio|lucro|orcamento)\b/.test(tNorm)) ||
    /^(?:plantio|diario de campo|etapas? d[ao] (?:plantio|safra))$/.test(tNorm)
  ) {
    return { kind: 'status_plantio', texto: limpo };
  }

  // 4.6 Atualização de passo / etapa do plantio ("Comecei o plantio da soja", "Terminei o plantio 100%", "Apliquei fungicida em 30 ha")
  const acaoCampo =
    /\b(comecei|iniciei|terminei|conclui|finalizei|acabei|plantei|plantando|plantamos|semeando|semeamos|apliquei|passei|pulverizei|emergiu|nasceu|nascendo|germinou|brotou|colhendo|avanca(?:r)?|atualiza(?:r)?)\b/.test(
      tNorm
    ) || /\b\d{1,3}\s*%/.test(lower);

  if (sinalPlantioCampo && acaoCampo && !temVerboFinanceiro) {
    const mPct = limpo.match(/\b(\d{1,3})\s*%/);
    const concluiu = /\b(terminei|conclui|finalizei|acabei|pront[oa]|finalizada?|encerrada?)\b/.test(tNorm) || /\b100\s*%/.test(lower);
    const pctNum = mPct ? Math.min(100, Math.max(0, parseInt(mPct[1], 10))) : concluiu ? 100 : null;
    const novoStatus: 'em_andamento' | 'concluida' = concluiu || pctNum === 100 ? 'concluida' : 'em_andamento';
    const mArea = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*(?:ha|hectares?)\b/i);
    const areaHa = mArea ? parseValorAgro(mArea[1]) : 0;

    return {
      kind: 'atualizar_plantio',
      etapaSugerida: inferirEtapaPlantioPorTexto(limpo),
      novoStatus,
      progressoPct: pctNum,
      areaHa,
      texto: limpo,
    };
  }

  // 5. Gasto / Custeio / Investimento Rural
  if (
    !naoLancar &&
    (temVerboFinanceiro || !(sinalPlantioCampo && acaoCampo)) &&
    /\b(gastei|paguei|comprei|lan[cç]a(?:r)?|anota(?:r)?|nota\s+fiscal|nf-?e?|custeio|investimento|adubo|semente|defensivo|herbicida|fungicida|ra[cç][aã]o|vacina|diesel|arrendamento|trator)\b/i.test(
      lower
    )
  ) {
    const semQtd = limpo
      .replace(RE_QTD_AGRO_G, ' ')
      .replace(/\b\d{1,3}\s*%/g, ' ')
      .replace(/\b(?:nf-?e?|nota\s*(?:fiscal|produtor)?)\s*(?:n[°ºo.]?|#)?\s*\d+\b/gi, ' ')
      .replace(/\b20\d{2}\/\d{2}\b|\b\d{2}\/\d{2}\b/g, ' ');
    const valorTotal = Math.round(extrairNumeroValor(semQtd) * 100) / 100;
    if (valorTotal > 0) {
      return {
        kind: 'gasto_agro',
        valorTotal,
        quantidade,
        unidade,
        numeroDoc,
        texto: limpo,
      };
    }
  }

  // 6. Resumo agro / LCDPR / safra
  if (
    /\b(resumo|status|resultado|lucro|quanto\s+(?:eu\s+)?gastei|custeio|or[cç]amento|lcdpr|livro\s+caixa|como\s+(?:t[aá]|est[aá]))\b/i.test(
      lower
    )
  ) {
    return {
      kind: 'resumo_agro',
      focoLcdpr: /\b(lcdpr|livro\s+caixa|dedut[ií]vel|imposto|ir\s+rural)\b/i.test(lower),
      texto: limpo,
    };
  }

  return null;
}
