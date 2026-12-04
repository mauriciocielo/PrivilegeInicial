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

export const ETAPAS_PADRAO_PECUARIA_LEITE = [
  'Formação & Divisão de Lotes (Lactação / Secas / Novilhas)',
  'Manejo de Pastagem & Silagem',
  'Vacinação Obrigatória (Aftosa / Brucelose / Raiva)',
  'Vermifugação & Controle de Carrapatos/Moscas',
  'Manejo Nutricional (Ração / Sal Mineral)',
  'Protocolo Reprodutivo (Cio / Inseminação / IATF)',
  'Diagnóstico de Gestação (Toque / Ultrassom)',
  'Pré-Parto & Secagem das Vacas',
  'Controle de Mastite & Qualidade do Leite (CCS/CBT)',
  'Fechamento Mensal & Entrega ao Laticínio',
] as const;

export function ehAtividadeLeite(culturaOuAtividade: string): boolean {
  const t = String(culturaOuAtividade || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(leite|leiteiro|leiteira|vaca|gado|bovino|pecuaria|lactacao|novilha|ordenha)\b/.test(t);
}

export function etapasPadraoPorAtividade(culturaOuAtividade: string): readonly string[] {
  return ehAtividadeLeite(culturaOuAtividade) ? ETAPAS_PADRAO_PECUARIA_LEITE : ETAPAS_PADRAO_PLANTIO;
}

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
  participacaoPct?: number;
  tipoContrato?: 'propria' | 'parceria' | 'arrendamento' | 'comodato';
  regimeFunrural?: 'pf_comercializacao_1_5' | 'folha_pagamento' | 'exportacao_imune';
  createdAt?: string;
}

export interface ContaBancariaRuralItem {
  id: string;
  propriedadeId?: string;
  bancoCodigo: string;
  bancoNome: string;
  agencia: string;
  numeroConta: string;
  tipoConta?: 'corrente' | 'poupanca' | 'rural';
  titularCpfCnpj?: string;
}

export interface EventoRebanhoItem {
  id: string;
  propriedadeId: string;
  safraId: string;
  identificacaoAnimal: string;
  tipoEvento:
    | 'antibiotico_carencia'
    | 'secagem'
    | 'iatf_cio'
    | 'parto_previsto'
    | 'vacinacao'
    | 'gta_movimentacao';
  dataEvento: string;
  dataLiberacao: string;
  diasCarencia: number;
  numeroGta: string;
  observacao: string;
  status: 'ativo' | 'concluido';
  createdAt?: string;
}

export interface ConfigFiscalAgroItem {
  cpfDeclarante: string;
  nomeDeclarante: string;
  prejuizoAcumuladoAnterior: number;
  regimeFunruralPadrao: 'pf_comercializacao_1_5' | 'folha_pagamento' | 'exportacao_imune';
  emailContador?: string;
  whatsappContador?: string;
  envioMensalAutomatico?: boolean;
}

export interface DocumentoCampoDados {
  tipoDocumento: 'gta' | 'romaneio_frigorifico' | 'ticket_balanca' | 'outro';
  numeroDoc: string;
  numeroGta: string;
  contraparte: string;
  cpfCnpjContraparte: string;
  dataDocumento: string;
  especie: string;
  categoria: string;
  identificacaoAnimal: string;
  quantidadeCabecas: number;
  pesoVivoTotalKg: number;
  pesoCarcacaKg: number;
  arrobasTotais: number;
  produtoGrao: string;
  pesoLiquidoKg: number;
  umidadePct: number;
  sacasLiquidas: number;
  valorTotal: number;
  observacao: string;
}

export interface CreditoRuralItem {
  id: string;
  propriedadeId: string;
  safraId: string;
  banco: string;
  linhaCredito: string;
  numeroCedula: string;
  finalidade: 'custeio' | 'investimento' | 'comercializacao';
  valorPrincipal: number;
  taxaJurosAa: number;
  parcelasTotal: number;
  parcelasPagas: number;
  dataLiberacao: string;
  dataVencimento: string;
  status: 'ativo' | 'quitado';
  createdAt?: string;
}

export interface ExtratoLaticinioDados {
  ehExtratoLaticinio: boolean;
  laticinio: string;
  dataEntrega: string;
  litrosTotais: number;
  precoMedioLitro: number;
  valorBruto: number;
  funruralRetido: number;
  descontos: number;
  valorLiquido: number;
  ccs: number;
  cbt: number;
  gorduraPct: number;
  proteinaPct: number;
}

export const ESPECIES_REBANHO = [
  { value: 'bovino_leite', label: 'Bovino de Leite' },
  { value: 'bovino_corte', label: 'Bovino de Corte' },
  { value: 'suino', label: 'Suínos' },
  { value: 'ovino', label: 'Ovinos' },
  { value: 'caprino', label: 'Caprinos' },
  { value: 'equino', label: 'Equinos / Trabalho' },
  { value: 'aves', label: 'Aves / Granja' },
  { value: 'outro', label: 'Outros' },
] as const;

export const CATEGORIAS_ANIMAL_AGRO = [
  { value: 'vaca_lactacao', label: 'Vaca em Lactação' },
  { value: 'vaca_seca', label: 'Vaca Seca / Pré-parto' },
  { value: 'novilha', label: 'Novilha / Garrote Fêmea' },
  { value: 'bezerro', label: 'Bezerro(a) / Cria' },
  { value: 'boi_engorda', label: 'Boi / Garrote Engorda' },
  { value: 'touro', label: 'Touro / Reprodutor' },
  { value: 'matriz', label: 'Matriz (Suíno/Ovino/Outro)' },
  { value: 'lote_misto', label: 'Lote Misto' },
] as const;

export interface AnimalRebanhoItem {
  id: string;
  propriedadeId: string;
  safraId: string;
  brinco: string;
  nome: string;
  especie: string;
  categoria: string;
  raca: string;
  sexo: 'F' | 'M';
  quantidadeCabecas: number;
  dataNascimento: string;
  pesoAtualKg: number;
  paiOuTouro: string;
  maeBrinco: string;
  sisbov: string;
  pastoOuLote: string;
  dataUltimaCobertura: string;
  dataSecagemPrevista: string;
  dataPartoPrevisto: string;
  situacao: 'ativo' | 'secagem' | 'vendido' | 'abatido' | 'morto' | 'transferido';
  dataSituacao: string;
  numeroGtaSaida: string;
  valorAquisicao: number;
  valorVenda: number;
  observacoes: string;
  createdAt?: string;
}

export interface PesagemAnimalItem {
  id: string;
  animalId: string;
  identificacaoAnimal: string;
  dataPesagem: string;
  pesoKg: number;
  quantidadeCabecas: number;
  observacao: string;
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
  contaBancariaId?: string;
  modalidadeVenda?: 'pj_subrogacao' | 'pf_direto' | 'exportacao';
  chaveNfe?: string;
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

export interface ProducaoLeiteItem {
  id: string;
  propriedadeId: string;
  safraId: string;
  data: string;
  periodo: 'dia' | 'manha' | 'tarde' | 'fechamento';
  tipoRegistro: 'ordenha' | 'entrega' | 'qualidade';
  litros: number;
  vacasLactacao: number;
  precoLitro: number;
  valorVenda: number;
  laticinio: string;
  ccs: number;
  cbt: number;
  gorduraPct: number;
  proteinaPct: number;
  observacao: string;
  origem?: string;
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
  // Etapas de Pecuária & Produção de Leite
  if (/\b(mastite|ccs|cbt|cmt|caneca|qualidade do leite)\b/.test(t)) {
    return 'Controle de Mastite & Qualidade do Leite (CCS/CBT)';
  }
  if (/\b(vacin\w*|aftosa|brucelose|raiva|clostridiose)\b/.test(t)) {
    return 'Vacinação Obrigatória (Aftosa / Brucelose / Raiva)';
  }
  if (/\b(vermifug\w*|carrapato|mosca|berne|parasita)\b/.test(t)) {
    return 'Vermifugação & Controle de Carrapatos/Moscas';
  }
  if (/\b(inseminac\w*|iatf|cio|cobertura touro|semen)\b/.test(t)) {
    return 'Protocolo Reprodutivo (Cio / Inseminação / IATF)';
  }
  if (/\b(toque|ultrassom|prenhez|prenhe|gestacao|diagnostico.*gest)\b/.test(t)) {
    return 'Diagnóstico de Gestação (Toque / Ultrassom)';
  }
  if (/\b(secagem|seca das vacas|pre.?parto|pariu|parto|bezerro nasceu)\b/.test(t)) {
    return 'Pré-Parto & Secagem das Vacas';
  }
  if (/\b(racao|sal mineral|dieta|volumoso|nutricao)\b/.test(t)) {
    return 'Manejo Nutricional (Ração / Sal Mineral)';
  }
  if (/\b(piquete|rotacionado|pastagem|pasto|silagem)\b/.test(t)) {
    return 'Manejo de Pastagem & Silagem';
  }
  return '';
}

export function avaliarQualidadeLeite(ccs: number, cbt: number): {
  nivel: 'excelente' | 'atencao' | 'critico' | 'sem_dados';
  alerta: string;
} {
  const ccsN = Math.max(0, Number(ccs || 0));
  const cbtN = Math.max(0, Number(cbt || 0));
  if (ccsN === 0 && cbtN === 0) {
    return { nivel: 'sem_dados', alerta: 'Sem análise de CCS/CBT registrada ainda.' };
  }
  // Limites oficiais MAPA IN 76/77 (CCS até 500.000 cél/mL, CBT até 300.000 UFC/mL)
  if (ccsN > 500000 || cbtN > 300000) {
    return {
      nivel: 'critico',
      alerta: 'Acima do limite IN 76/77 (CCS > 500 mil ou CBT > 300 mil) — risco de bloqueio de coleta/desconto.',
    };
  }
  if (ccsN > 250000 || cbtN > 100000) {
    return {
      nivel: 'atencao',
      alerta: 'Qualidade intermediária — vale revisar mastite subclínica e higiene da ordenhadeira/tanque.',
    };
  }
  return {
    nivel: 'excelente',
    alerta: 'Dentro da faixa de bonificação (CCS <= 250 mil e CBT <= 100 mil).',
  };
}

export function calcularResumoLeite(params: {
  registros: ProducaoLeiteItem[];
  lancamentos: LancamentoAgroItem[];
  safras: SafraAgroItem[];
  mesReferencia?: string;
}) {
  const mes = String(params.mesReferencia || new Date().toISOString().slice(0, 7)).slice(0, 7);
  const doMes = params.registros.filter((r) => String(r.data || '').startsWith(mes));

  let litrosOrdenhaMes = 0;
  let litrosEntreguesMes = 0;
  let valorVendasRegistros = 0;
  let litrosComPreco = 0;
  let somaVacas = 0;
  let litrosComVacas = 0;
  const diasOrdenha = new Map<string, number>();

  for (const r of doMes) {
    const l = Math.max(0, Number(r.litros || 0));
    if (r.tipoRegistro === 'ordenha') {
      litrosOrdenhaMes += l;
      if (l > 0 && r.data) {
        diasOrdenha.set(r.data, (diasOrdenha.get(r.data) || 0) + l);
      }
      if (Number(r.vacasLactacao || 0) > 0 && l > 0) {
        somaVacas += Number(r.vacasLactacao);
        litrosComVacas += l;
      }
    } else if (r.tipoRegistro === 'entrega') {
      litrosEntreguesMes += l;
    }

    const vVenda = Number(r.valorVenda || 0) > 0 ? Number(r.valorVenda) : l > 0 && Number(r.precoLitro || 0) > 0 ? l * Number(r.precoLitro) : 0;
    if (vVenda > 0) {
      valorVendasRegistros += vVenda;
      if (l > 0) litrosComPreco += l;
    }
  }

  const litrosBase = litrosOrdenhaMes > 0 ? litrosOrdenhaMes : litrosEntreguesMes;
  const diasComProducao = diasOrdenha.size;
  const mediaLitrosDia = diasComProducao > 0 ? Math.round((litrosOrdenhaMes / diasComProducao) * 10) / 10 : 0;
  const mediaLitrosPorVacaDia = somaVacas > 0 ? Math.round((litrosComVacas / somaVacas) * 10) / 10 : 0;

  // Detecta queda brusca (>= 15%) comparando último dia com média dos dias anteriores do mês
  const diasOrd = Array.from(diasOrdenha.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  let alertaQuedaProducao = false;
  let variacaoUltimoDiaPct = 0;
  if (diasOrd.length >= 3) {
    const ult = diasOrd[diasOrd.length - 1][1];
    const ant = diasOrd.slice(0, -1);
    const medAnt = ant.reduce((a, x) => a + x[1], 0) / ant.length;
    if (medAnt > 0) {
      variacaoUltimoDiaPct = Math.round(((ult - medAnt) / medAnt) * 1000) / 10;
      if (variacaoUltimoDiaPct <= -15) alertaQuedaProducao = true;
    }
  }

  const idsSafrasLeite = new Set(params.safras.filter((s) => ehAtividadeLeite(s.culturaOuAtividade)).map((s) => s.id));
  const lancsLeiteMes = params.lancamentos.filter((l) => {
    if (!String(l.data || '').startsWith(mes)) return false;
    if (l.safraId && idsSafrasLeite.has(l.safraId)) return true;
    const descNorm = normalizarTextoAgro(`${l.categoria} ${l.descricao}`);
    return /\b(leite|laticinio|ordenha|ordenhadeira|vaca|bezerro|mastite|racao|silagem|sal mineral|veterinario|vacina)\b/.test(descNorm);
  });

  const custoLeiteMes =
    Math.round(lancsLeiteMes.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + Number(l.valorTotal || 0), 0) * 100) / 100;
  const receitaLancLeiteMes =
    Math.round(
      lancsLeiteMes
        .filter((l) => l.tipo === 'receita')
        .reduce((a, l) => a + Number(l.valorTotal || 0), 0) * 100
    ) / 100;

  const receitaLeiteMes = receitaLancLeiteMes > 0 ? receitaLancLeiteMes : Math.round(valorVendasRegistros * 100) / 100;
  const precoMedioLitro =
    litrosComPreco > 0
      ? Math.round((valorVendasRegistros / litrosComPreco) * 100) / 100
      : litrosBase > 0 && receitaLeiteMes > 0
      ? Math.round((receitaLeiteMes / litrosBase) * 100) / 100
      : 0;
  const custoPorLitro = litrosBase > 0 && custoLeiteMes > 0 ? Math.round((custoLeiteMes / litrosBase) * 100) / 100 : 0;
  const margemPorLitro =
    precoMedioLitro > 0 && custoPorLitro > 0 ? Math.round((precoMedioLitro - custoPorLitro) * 100) / 100 : 0;

  const ultimoComQualidade =
    [...params.registros]
      .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))
      .find((r) => Number(r.ccs || 0) > 0 || Number(r.cbt || 0) > 0) || null;

  const qualidadeAvaliacao = avaliarQualidadeLeite(
    Number(ultimoComQualidade?.ccs || 0),
    Number(ultimoComQualidade?.cbt || 0)
  );

  return {
    mes,
    totalRegistrosMes: doMes.length,
    litrosOrdenhaMes: Math.round(litrosOrdenhaMes * 10) / 10,
    litrosEntreguesMes: Math.round(litrosEntreguesMes * 10) / 10,
    diasComProducao,
    mediaLitrosDia,
    mediaLitrosPorVacaDia,
    alertaQuedaProducao,
    variacaoUltimoDiaPct,
    receitaLeiteMes,
    custoLeiteMes,
    resultadoLeiteMes: Math.round((receitaLeiteMes - custoLeiteMes) * 100) / 100,
    precoMedioLitro,
    custoPorLitro,
    margemPorLitro,
    ultimoCcs: Number(ultimoComQualidade?.ccs || 0),
    ultimoCbt: Number(ultimoComQualidade?.cbt || 0),
    ultimaGorduraPct: Number(ultimoComQualidade?.gorduraPct || 0),
    qualidadeAvaliacao,
  };
}

export const TETO_OBRIGATORIEDADE_LCDPR = 4800000;

export const REGRAS_LEI_AGRO = [
  {
    tema: 'LCDPR & Obrigatoriedade',
    lei: 'IN RFB nº 1.848/2018 (e alterações)',
    resumo:
      'Produtor rural PF com receita bruta anual superior a R$ 4.800.000,00 é obrigado a entregar o LCDPR, informando CPF/CNPJ da contraparte, documento fiscal, imóvel rural (CIB/NIRF) e conta bancária.',
  },
  {
    tema: 'Regime de Caixa & Opção de 20%',
    lei: 'Lei nº 8.023/1990 (arts. 4º e 5º)',
    resumo:
      'Receitas e despesas da atividade rural seguem estritamente o regime de caixa (data do efetivo recebimento ou pagamento). Na apuração do IRPF, o produtor pode optar pela tributação de 20% da receita bruta se for menor que o resultado real.',
  },
  {
    tema: 'Funrural & SENAR (Pessoa Física)',
    lei: 'Lei nº 8.212/1991 (art. 25) e Lei nº 13.606/2018',
    resumo:
      'Alíquota padrão sobre comercialização PF é de 1,5% (1,2% INSS + 0,1% RAT + 0,2% SENAR), retida por sub-rogação em vendas a cooperativa/laticínio/PJ — ou opção anual irretratável em janeiro pela folha de pagamento.',
  },
  {
    tema: 'Arrendamento x Parceria Rural',
    lei: 'Estatuto da Terra (Lei nº 4.504/1964) e RIR',
    resumo:
      'Arrendamento recebido tributa como rendimento de aluguel comum (Carnê-Leão), fora do LCDPR. Já na parceria rural, cada parceiro tributa sua cota como atividade rural.',
  },
  {
    tema: 'Qualidade do Leite & Carência',
    lei: 'IN MAPA nº 76/2018 e nº 77/2018',
    resumo:
      'Limites oficiais: CCS até 500.000 cél/mL e CBT até 300.000 UFC/mL, resfriamento a <= 4 °C em 3h e descarte obrigatório do leite em período de carência de antibióticos.',
  },
  {
    tema: 'Defensivos, EPI & Trabalho Rural',
    lei: 'Lei nº 14.785/2023, NR-31 e Lei nº 5.889/1973',
    resumo:
      'Aplicação de defensivos exige Receituário Agronômico, respeito à carência pré-colheita, EPI (NR-31), devolução de embalagens vazias em 1 ano e contrato/eSocial para safristas.',
  },
  {
    tema: 'Sanidade Animal & GTA',
    lei: 'Lei nº 12.097/2010 e Defesa Sanitária Estadual',
    resumo:
      'Todo trânsito de bovinos/rebanho exige emissão prévia da GTA (Guia de Trânsito Animal) e comprovação das vacinas obrigatórias vigentes no estado.',
  },
] as const;

export function calcularFunruralEstimado(params: {
  valorBruto: number;
  modalidade?: 'pf_comercializacao_1_5' | 'folha_pagamento' | 'exportacao_imune';
  modalidadeVenda?: 'pj_subrogacao' | 'pf_direto' | 'exportacao';
}) {
  const bruto = Math.max(0, Number(params.valorBruto || 0));
  const mod =
    params.modalidadeVenda === 'exportacao'
      ? 'exportacao_imune'
      : params.modalidade || 'pf_comercializacao_1_5';
  const responsabilidadeTexto =
    params.modalidadeVenda === 'pf_direto'
      ? 'Venda direta PF-a-PF: recolher via GPS/DARF Web até o dia 20 do mês seguinte.'
      : 'Venda para PJ/Cooperativa/Laticínio: retenção feita por sub-rogação na própria nota.';
  if (mod === 'exportacao_imune') {
    return {
      aliquotaPct: 0,
      valorRetencao: 0,
      valorLiquidoEstimado: Math.round(bruto * 100) / 100,
      responsabilidade: 'Imune (EC 33/2001) — validar com contador.',
      notaLegal: 'EC 33/2001: exportação direta de produção rural tem imunidade de contribuições sociais (validar caso com contador).',
    };
  }
  if (mod === 'folha_pagamento') {
    return {
      aliquotaPct: 0.2,
      valorRetencao: Math.round(bruto * 0.002 * 100) / 100,
      valorLiquidoEstimado: Math.round(bruto * 0.998 * 100) / 100,
      responsabilidade: responsabilidadeTexto,
      notaLegal: 'Opção pela folha (Lei 13.606/2018): não há retenção de 1,3% INSS/RAT na nota, mantendo atenção ao SENAR 0,2%.',
    };
  }
  const valorRetencao = Math.round(bruto * 0.015 * 100) / 100;
  return {
    aliquotaPct: 1.5,
    valorRetencao,
    valorLiquidoEstimado: Math.round((bruto - valorRetencao) * 100) / 100,
    responsabilidade: responsabilidadeTexto,
    notaLegal: 'Funrural PF 1,5% (Lei 8.212/91 art. 25 & Lei 13.606/18: 1,2% INSS + 0,1% RAT + 0,2% SENAR).',
  };
}

function extrairTagXml(bloco: string, tag: string): string {
  const m = bloco.match(new RegExp(`<(?:[a-z0-9_]+:)?${tag}[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9_]+:)?${tag}>`, 'i'));
  return m ? m[1].trim() : '';
}

export function parseXmlNfeAgro(xmlText: string): {
  valido: boolean;
  numeroDoc: string;
  serie: string;
  chaveNfe: string;
  dataEmissao: string;
  tipoSugerido: 'receita' | 'despesa';
  cnpjEmitente: string;
  cpfEmitente: string;
  nomeEmitente: string;
  cnpjDestinatario: string;
  cpfDestinatario: string;
  nomeDestinatario: string;
  cpfCnpjContraparte: string;
  valorTotal: number;
  quantidade: number;
  unidade: string;
  itensResumo: string;
  funruralRetidoXml: number;
} | null {
  const raw = String(xmlText || '').trim();
  if (!raw || (!/<nfe/i.test(raw) && !/<infNFe/i.test(raw))) return null;

  const infNfeMatch = raw.match(/<(?:[a-z0-9_]+:)?infNFe[^>]*Id="NFe(\d{44})"[^>]*>/i);
  const chProtMatch = raw.match(/<(?:[a-z0-9_]+:)?chNFe[^>]*>(\d{44})<\//i);
  const chaveNfe = infNfeMatch?.[1] || chProtMatch?.[1] || '';

  const ide = extrairTagXml(raw, 'ide') || raw;
  const emit = extrairTagXml(raw, 'emit');
  const dest = extrairTagXml(raw, 'dest');
  const total = extrairTagXml(raw, 'ICMSTot') || extrairTagXml(raw, 'total') || raw;
  const prod = extrairTagXml(raw, 'prod') || raw;

  const numeroDoc = extrairTagXml(ide, 'nNF');
  const serie = extrairTagXml(ide, 'serie');
  const dhEmiRaw = extrairTagXml(ide, 'dhEmi') || extrairTagXml(ide, 'dEmi');
  const dataEmissao = /^\d{4}-\d{2}-\d{2}/.test(dhEmiRaw)
    ? dhEmiRaw.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const natOp = extrairTagXml(ide, 'natOp').toLowerCase();
  const tpNf = extrairTagXml(ide, 'tpNF');

  const cnpjEmitente = extrairTagXml(emit, 'CNPJ').replace(/\D/g, '');
  const cpfEmitente = extrairTagXml(emit, 'CPF').replace(/\D/g, '');
  const nomeEmitente = extrairTagXml(emit, 'xNome');
  const cnpjDestinatario = extrairTagXml(dest, 'CNPJ').replace(/\D/g, '');
  const cpfDestinatario = extrairTagXml(dest, 'CPF').replace(/\D/g, '');
  const nomeDestinatario = extrairTagXml(dest, 'xNome');

  const valorTotal = parseValorAgro(extrairTagXml(total, 'vNF'));
  const quantidade = parseValorAgro(extrairTagXml(prod, 'qCom'));
  const unidade = extrairTagXml(prod, 'uCom').slice(0, 15);
  const primeiroProd = extrairTagXml(prod, 'xProd');
  const qtdItens = (raw.match(/<(?:[a-z0-9_]+:)?det\b/gi) || []).length;
  const itensResumo =
    primeiroProd && qtdItens > 1
      ? `${primeiroProd} (+${qtdItens - 1} itens)`
      : primeiroProd || (natOp ? natOp.toUpperCase() : 'Nota Fiscal Agro');

  const infCpl = extrairTagXml(raw, 'infCpl');
  const mFun = infCpl.match(
    /funrural(?:\s*\d+(?:[.,]\d+)?%[^0-9]{0,16}|[^0-9]{0,25})(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i
  );
  const funruralRetidoXml = mFun ? parseValorAgro(mFun[1]) : 0;

  // Se emitente for PF (CPF / NFP-e série 920+) ou natureza de venda/remessa do produtor, sugere receita
  const ehVenda =
    /\b(venda|comercializacao|entrega\s+de\s+leite|exportacao|remessa.*producao)\b/.test(
      normalizarTextoAgro(natOp)
    ) ||
    (Boolean(cpfEmitente) && !cnpjEmitente && tpNf === '1');
  const tipoSugerido: 'receita' | 'despesa' = ehVenda ? 'receita' : 'despesa';
  const cpfCnpjContraparte =
    tipoSugerido === 'receita'
      ? cnpjDestinatario || cpfDestinatario
      : cnpjEmitente || cpfEmitente;

  return {
    valido: Boolean(numeroDoc || chaveNfe || valorTotal > 0),
    numeroDoc,
    serie,
    chaveNfe,
    dataEmissao,
    tipoSugerido,
    cnpjEmitente,
    cpfEmitente,
    nomeEmitente,
    cnpjDestinatario,
    cpfDestinatario,
    nomeDestinatario,
    cpfCnpjContraparte,
    valorTotal,
    quantidade,
    unidade,
    itensResumo: itensResumo.slice(0, 140),
    funruralRetidoXml,
  };
}

export function inferirBaixaEstoquePorTexto(params: {
  texto: string;
  estoques: EstoqueAgroItem[];
}): {
  estoque: EstoqueAgroItem;
  quantidadeBaixa: number;
  custoApropriado: number;
} | null {
  const t = normalizarTextoAgro(params.texto);
  if (!t || params.estoques.length === 0) return null;
  if (!/\b(apliquei|usei|consumi|gastei|coloquei|forneci|baixei|retirei|dosagem|pulveriz)\b/.test(t)) {
    return null;
  }

  const qtdInfo = extrairQuantidadeEUnidadeAgro(params.texto);
  if (!qtdInfo.quantidade || qtdInfo.quantidade <= 0) return null;
  // Evita confundir área ("30 ha") com consumo de insumo se não houver outra unidade
  if (/^ha|^hectare/.test(qtdInfo.unidade)) return null;

  let melhor: EstoqueAgroItem | null = null;
  let melhorPontos = 0;
  for (const est of params.estoques) {
    if (Number(est.quantidadeAtual || 0) <= 0) continue;
    const palavras = normalizarTextoAgro(est.nomeItem)
      .split(' ')
      .filter((w) => w.length >= 3);
    const pontos = palavras.filter((w) => t.includes(w)).length;
    if (pontos > melhorPontos) {
      melhorPontos = pontos;
      melhor = est;
    }
  }
  if (!melhor || melhorPontos === 0) return null;

  const baixaReal = Math.min(Number(melhor.quantidadeAtual || 0), qtdInfo.quantidade);
  const custoApropriado = Math.round(baixaReal * Math.max(0, Number(melhor.custoMedioUnitario || 0)) * 100) / 100;
  return {
    estoque: melhor,
    quantidadeBaixa: Math.round(baixaReal * 100) / 100,
    custoApropriado,
  };
}

function soDigitos(s: string): string {
  return String(s || '').replace(/\D/g, '');
}

function dataBrLcdpr(iso: string): string {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}${m[2]}${m[1]}` : '01012026';
}

function centavosLcdpr(v: number): string {
  return String(Math.round(Math.max(0, Number(v || 0)) * 100));
}

export function gerarArquivoLcdprTxt(params: {
  configFiscal?: Partial<ConfigFiscalAgroItem>;
  propriedades: PropriedadeAgroItem[];
  contasBancarias?: ContaBancariaRuralItem[];
  lancamentos: LancamentoAgroItem[];
  anoFiscal?: string;
}): {
  conteudoTxt: string;
  nomeArquivo: string;
  totalLinhas: number;
  totalLancamentosQ100: number;
  receitaBrutaQ100: number;
  despesaQ100: number;
  saldoFinalQ100: number;
} {
  const ano = /^\d{4}$/.test(String(params.anoFiscal || '')) ? String(params.anoFiscal) : String(new Date().getFullYear());
  const cpfDecl = soDigitos(params.configFiscal?.cpfDeclarante || '').padEnd(11, '0').slice(0, 11);
  const nomeDecl = String(params.configFiscal?.nomeDeclarante || 'PRODUTOR RURAL').toUpperCase().replace(/\|/g, ' ').slice(0, 80);

  const props =
    params.propriedades.length > 0
      ? params.propriedades
      : [
          {
            id: 'default-prop',
            nome: 'PROPRIEDADE RURAL PADRAO',
            municipio: 'FRANCISCO BELTRAO',
            uf: 'PR',
            areaTotalHa: 0,
            inscricaoEstadual: '',
            nirfCib: '',
            tipoExploracao: 'agricultura',
            participacaoPct: 100,
            tipoContrato: 'propria',
          } as PropriedadeAgroItem,
        ];

  const contas =
    params.contasBancarias && params.contasBancarias.length > 0
      ? params.contasBancarias
      : [
          {
            id: '001',
            bancoCodigo: '001',
            bancoNome: 'CONTA RURAL / CAIXA',
            agencia: '0001',
            numeroConta: '000000',
            tipoConta: 'corrente' as const,
            titularCpfCnpj: cpfDecl,
          },
        ];

  const propCodeMap = new Map<string, string>();
  props.forEach((p, idx) => propCodeMap.set(p.id, String(idx + 1).padStart(3, '0')));
  const contaCodeMap = new Map<string, string>();
  contas.forEach((c, idx) => contaCodeMap.set(c.id, String(idx + 1).padStart(3, '0')));

  const linhas: string[] = [];
  // Bloco 0000 — Abertura
  linhas.push(`0000|LCDPR|0013|${cpfDecl}|${nomeDecl}|0||0101${ano}|3112${ano}|`);
  linhas.push(`0010|1|`);
  linhas.push(`0030||${props[0]?.municipio || ''}|${props[0]?.uf || 'PR'}|`);

  // Bloco 0040 & 0045 — Imóveis Rurais e Parcerias/Condôminos
  props.forEach((p, idx) => {
    const cod = String(idx + 1).padStart(3, '0');
    const tipoExp = p.tipoContrato === 'arrendamento' ? '2' : p.tipoContrato === 'parceria' ? '3' : '1';
    const pct = Math.min(100, Math.max(1, Number(p.participacaoPct ?? 100)));
    linhas.push(
      `0040|${cod}|105|BRL|${soDigitos(p.nirfCib)}|${soDigitos(p.inscricaoEstadual)}||${String(p.nome || '').replace(/\|/g, ' ')}||${String(p.municipio || '').replace(/\|/g, ' ')}|${String(p.uf || 'PR').toUpperCase().slice(0, 2)}|${tipoExp}|${pct.toFixed(2).replace('.', ',')}|`
    );
    if (pct < 100) {
      linhas.push(`0045|${cod}|${p.tipoContrato === 'parceria' ? '3' : '2'}||PARCEIRO RURAL / CONDOMINO|${(100 - pct).toFixed(2).replace('.', ',')}|`);
    }
  });

  // Bloco 0050 — Contas Bancárias Rurais
  contas.forEach((c, idx) => {
    const cod = String(idx + 1).padStart(3, '0');
    linhas.push(
      `0050|${cod}|105|${String(c.bancoCodigo || '001').slice(0, 5)}|${String(c.bancoNome || 'BANCO').replace(/\|/g, ' ')}|${soDigitos(c.agencia)}|${String(c.numeroConta || '').replace(/\|/g, '')}|`
    );
  });

  // Bloco Q100 — Apenas Regime de Caixa (pago) e Atividade Rural (exclui nao_dedutivel/arrendamento aluguel)
  const movsCaixa = params.lancamentos
    .filter((l) => {
      if (!String(l.data || '').startsWith(ano)) return false;
      if (l.status === 'pendente' || l.dedutivelLcdpr === false) return false;
      if (l.classificacaoLcdpr === 'nao_dedutivel') return false;
      const ehArrendRecebido =
        l.tipo === 'receita' && /\barrendamento\b/i.test(normalizarTextoAgro(`${l.categoria} ${l.descricao}`));
      return !ehArrendRecebido;
    })
    .sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));

  let saldoAcumulado = 0;
  let receitaBrutaQ100 = 0;
  let despesaQ100 = 0;
  const porMes = new Map<string, { entrada: number; saida: number }>();

  for (const l of movsCaixa) {
    const prop = props.find((p) => p.id === l.propriedadeId) || props[0];
    const fatorCota =
      prop?.tipoContrato === 'parceria' && prop?.participacaoPct && prop.participacaoPct < 100
        ? prop.participacaoPct / 100
        : 1;
    const valorBase = Math.round(Math.max(0, Number(l.valorTotal || 0)) * fatorCota * 100) / 100;
    const codImovel = propCodeMap.get(prop?.id || '') || '001';
    const codConta = (l.contaBancariaId && contaCodeMap.get(l.contaBancariaId)) || '001';
    const numDoc = String(l.numeroDoc || 'S/N').replace(/\|/g, '').slice(0, 20);
    const tipoDoc = /recibo/i.test(l.tipoDocFiscal || '') ? '2' : /contrato/i.test(l.tipoDocFiscal || '') ? '3' : '1';
    const hist = String(l.descricao || l.categoria || '').replace(/\|/g, ' ').slice(0, 120);
    const cpfCnpj = soDigitos(l.cpfCnpjContraparte || '');
    const tipoLanc = l.tipo === 'receita' ? '1' : '2';

    const mesKey = `${String(l.data).slice(5, 7)}${ano}`;
    const bucket = porMes.get(mesKey) || { entrada: 0, saida: 0 };

    if (l.tipo === 'receita') {
      receitaBrutaQ100 += valorBase;
      saldoAcumulado = Math.round((saldoAcumulado + valorBase) * 100) / 100;
      bucket.entrada += valorBase;
    } else {
      despesaQ100 += valorBase;
      saldoAcumulado = Math.round((saldoAcumulado - valorBase) * 100) / 100;
      bucket.saida += valorBase;
    }
    porMes.set(mesKey, bucket);

    const natSaldo = saldoAcumulado >= 0 ? 'P' : 'N';
    linhas.push(
      `Q100|${dataBrLcdpr(l.data)}|${codImovel}|${codConta}|${numDoc}|${tipoDoc}|${hist}|${cpfCnpj}|${tipoLanc}|${centavosLcdpr(valorBase)}|${centavosLcdpr(Math.abs(saldoAcumulado))}|${natSaldo}|`
    );
  }

  // Bloco Q200 — Totais Mensais
  let saldoMensalAcum = 0;
  for (const [mesAno, b] of Array.from(porMes.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    saldoMensalAcum = Math.round((saldoMensalAcum + b.entrada - b.saida) * 100) / 100;
    const nat = saldoMensalAcum >= 0 ? 'P' : 'N';
    linhas.push(`Q200|${mesAno}|${centavosLcdpr(b.entrada)}|${centavosLcdpr(b.saida)}|${centavosLcdpr(Math.abs(saldoMensalAcum))}|${nat}|`);
  }

  const totalLinhas = linhas.length + 1;
  linhas.push(`9999|${totalLinhas}|`);

  return {
    conteudoTxt: linhas.join('\r\n') + '\r\n',
    nomeArquivo: `LCDPR_${ano}.txt`,
    totalLinhas,
    totalLancamentosQ100: movsCaixa.length,
    receitaBrutaQ100: Math.round(receitaBrutaQ100 * 100) / 100,
    despesaQ100: Math.round(despesaQ100 * 100) / 100,
    saldoFinalQ100: Math.round(saldoAcumulado * 100) / 100,
  };
}

export interface PendenciaLegalAgro {
  gravidade: 'alta' | 'media' | 'info';
  lei: string;
  titulo: string;
  quantidade: number;
  orientacao: string;
}

export function auditarConformidadeLcdpr(params: {
  propriedades: PropriedadeAgroItem[];
  lancamentos: Array<LancamentoAgroItem & { temComprovante?: boolean }>;
  animais?: AnimalRebanhoItem[];
  anoFiscal?: string;
}) {
  const ano = String(params.anoFiscal || new Date().getFullYear());
  const doAno = params.lancamentos.filter((l) => String(l.data || '').startsWith(ano));
  const pagosDedutiveis = doAno.filter((l) => l.status !== 'pendente' && l.dedutivelLcdpr !== false);

  const receitaBrutaCaixa = pagosDedutiveis
    .filter((l) => l.tipo === 'receita')
    .reduce((a, l) => a + Math.max(0, Number(l.valorTotal || 0)), 0);

  const pctTetoLcdpr = Math.round((receitaBrutaCaixa / TETO_OBRIGATORIEDADE_LCDPR) * 1000) / 10;
  const obrigatorioLcdpr = receitaBrutaCaixa > TETO_OBRIGATORIEDADE_LCDPR;
  const proximoLimiteLcdpr = !obrigatorioLcdpr && pctTetoLcdpr >= 80;

  const semNumeroDoc = pagosDedutiveis.filter((l) => !String(l.numeroDoc || '').trim()).length;
  const semCpfCnpj = pagosDedutiveis.filter((l) => !String(l.cpfCnpjContraparte || '').trim()).length;
  const pendentesNoAno = doAno.filter((l) => l.status === 'pendente' && l.dedutivelLcdpr !== false).length;
  const propsSemCibOuIe = params.propriedades.filter(
    (p) => !String(p.inscricaoEstadual || '').trim() && !String(p.nirfCib || '').trim()
  ).length;
  const receitasArrendamento = pagosDedutiveis.filter(
    (l) => l.tipo === 'receita' && /\barrendamento\b/i.test(normalizarTextoAgro(`${l.categoria} ${l.descricao}`))
  ).length;

  const pendencias: PendenciaLegalAgro[] = [];

  if (obrigatorioLcdpr) {
    pendencias.push({
      gravidade: 'alta',
      lei: 'IN RFB nº 1.848/2018',
      titulo: 'Receita bruta ultrapassou R$ 4.800.000,00 — Entrega do LCDPR obrigatória',
      quantidade: 1,
      orientacao: 'Garanta 100% dos lançamentos com CPF/CNPJ, nº da NF/documento, CIB/NIRF e conta bancária.',
    });
  } else if (proximoLimiteLcdpr) {
    pendencias.push({
      gravidade: 'media',
      lei: 'IN RFB nº 1.848/2018',
      titulo: `Receita em ${pctTetoLcdpr}% do teto de R$ 4,8 milhões do LCDPR`,
      quantidade: 1,
      orientacao: 'Mantenha notas e CPF/CNPJ em dia: se ultrapassar R$ 4,8M no ano, o LCDPR passa a ser obrigatório.',
    });
  }

  if (semNumeroDoc > 0) {
    pendencias.push({
      gravidade: 'media',
      lei: 'IN RFB nº 1.848/2018 (Bloco Q100)',
      titulo: `${semNumeroDoc} lançamento(s) pago(s) sem número de NF-e/NFP-e ou recibo`,
      quantidade: semNumeroDoc,
      orientacao: 'Informe o número da Nota do Produtor/NF-e ou contrato para validar a dedutibilidade no LCDPR.',
    });
  }

  if (semCpfCnpj > 0) {
    pendencias.push({
      gravidade: 'media',
      lei: 'IN RFB nº 1.848/2018 (Bloco Q100)',
      titulo: `${semCpfCnpj} lançamento(s) sem CPF/CNPJ da contraparte`,
      quantidade: semCpfCnpj,
      orientacao: 'Preencha o CPF ou CNPJ do fornecedor/cooperativa para evitar erro de validação no PVA/LCDPR.',
    });
  }

  if (propsSemCibOuIe > 0) {
    pendencias.push({
      gravidade: 'media',
      lei: 'IN RFB nº 1.848/2018 (Registro 0040)',
      titulo: `${propsSemCibOuIe} propriedade(s) sem Inscrição Estadual/CAD-PRO ou CIB/NIRF`,
      quantidade: propsSemCibOuIe,
      orientacao: 'Complete a Inscrição Estadual ou CIB/NIRF do imóvel rural para vinculação no LCDPR e ITR.',
    });
  }

  if (pendentesNoAno > 0) {
    pendencias.push({
      gravidade: 'info',
      lei: 'Lei nº 8.023/1990 (Regime de Caixa)',
      titulo: `${pendentesNoAno} lançamento(s) em aberto (pendentes) excluídos da prévia do LCDPR`,
      quantidade: pendentesNoAno,
      orientacao: 'Pela Lei 8.023/90, despesas/vendas a prazo só entram no Livro Caixa na data do efetivo pagamento/recebimento.',
    });
  }

  if (receitasArrendamento > 0) {
    pendencias.push({
      gravidade: 'alta',
      lei: 'Lei nº 4.504/1964 & RIR (Arrendamento Rural)',
      titulo: `${receitasArrendamento} receita(s) citando "arrendamento" marcada(s) como atividade rural`,
      quantidade: receitasArrendamento,
      orientacao: 'Atenção: arrendamento recebido é tributado como aluguel comum (Carnê-Leão), diferente da parceria rural.',
    });
  }

  const baixasSemGta = (params.animais || []).filter(
    (a) => (a.situacao === 'vendido' || a.situacao === 'abatido') && !String(a.numeroGtaSaida || '').trim()
  ).length;
  if (baixasSemGta > 0) {
    pendencias.push({
      gravidade: 'media',
      lei: 'Lei nº 12.097/2010 (Rastreabilidade & GTA)',
      titulo: `${baixasSemGta} saída(s) de rebanho (venda/abate) sem nº de GTA vinculado`,
      quantidade: baixasSemGta,
      orientacao: 'Informe o número da Guia de Trânsito Animal (GTA) para regularidade sanitária e cruzamento com a NF-e.',
    });
  }

  let desconto = 0;
  for (const p of pendencias) {
    if (p.gravidade === 'alta') desconto += 25;
    else if (p.gravidade === 'media') desconto += 12;
    else desconto += 4;
  }
  const scoreConformidade = Math.max(15, 100 - desconto);

  return {
    ano,
    scoreConformidade,
    tetoLcdpr: TETO_OBRIGATORIEDADE_LCDPR,
    pctTetoLcdpr,
    obrigatorioLcdpr,
    proximoLimiteLcdpr,
    totalAnalisados: pagosDedutiveis.length,
    pendencias,
  };
}

export function avaliarConformidadeCampoPorTexto(texto: string): string[] {
  const t = normalizarTextoAgro(texto);
  if (!t) return [];
  const avisos: string[] = [];

  if (/\b(defensivos?|herbicidas?|fungicidas?|inseticidas?|veneno|roundup|glifosato|pulveriz\w*|dessec\w*)\b/.test(t)) {
    avisos.push(
      '⚖️ *Lei 14.785/2023 & NR-31:* mantenha o Receituário Agronômico, uso de EPI completo, respeite a carência pré-colheita e devolva as embalagens vazias em até 1 ano.'
    );
  }
  if (/\b(mastite|antibioticos?|secagem|remedios?.*vacas?|vacin\w*|medicamentos?)\b/.test(t) && /\b(vacas?|leite|gado|novilhas?|ordenha)\b/.test(t)) {
    avisos.push(
      '⚖️ *IN MAPA nº 77/2018:* se houve uso de antibiótico, descarte o leite das ordenhas durante o período de carência (resíduo no tanque gera bloqueio de coleta).'
    );
  }
  if (/\b(vendi|vendemos|venda|comprei|compramos|transporte|embarque|transferencia)\b/.test(t) && /\b(bois?|vacas?|gado|bezerros?|bezerras?|novilhas?|novilhos?|suinos?|lotes?)\b/.test(t)) {
    avisos.push(
      '⚖️ *Lei nº 12.097/2010 & Defesa Sanitária:* movimentação/venda de animais exige emissão prévia da *GTA* e NF-e/NFP-e correspondente.'
    );
  }
  if (/\b(diaristas?|safristas?|peao|peoes|vaqueiros?|mao de obra|chapas?)\b/.test(t)) {
    avisos.push(
      '⚖️ *Lei nº 5.889/1973 & eSocial Rural:* contratações temporárias/safristas exigem registro no eSocial e controle de jornada/EPI (NR-31).'
    );
  }
  if (/\barrendamento\b/.test(t)) {
    avisos.push(
      '⚖️ *Estatuto da Terra / IRPF:* quem paga arrendamento deduz como custeio no regime de caixa; quem recebe tributa como aluguel comum (fora do LCDPR, ao contrário da parceria rural).'
    );
  }

  return avisos;
}

export function calcularResumoAgro(params: {
  propriedades: PropriedadeAgroItem[];
  safras: SafraAgroItem[];
  lancamentos: LancamentoAgroItem[];
  estoques: EstoqueAgroItem[];
  contratosBarter: BarterAgroItem[];
  etapasPlantio?: EtapaPlantioItem[];
  animais?: AnimalRebanhoItem[];
  prejuizoAcumuladoAnterior?: number;
  anoFiscal?: string;
}) {
  const ano = String(params.anoFiscal || new Date().getFullYear());
  const prejuizoAnterior = Math.round(Math.max(0, Number(params.prejuizoAcumuladoAnterior || 0)) * 100) / 100;

  let receitasTotais = 0;
  let despesasTotais = 0;
  let despesasCusteio = 0;
  let investimentosDedutiveis = 0;
  let pendentesPagar = 0;
  let pendentesReceber = 0;

  let receitaLcdprAno = 0;
  let despesaDedutivelLcdprAno = 0;
  let investimentosLcdprAno = 0;
  let notasAnexadasLcdpr = 0;
  let receitasArrendamentoForaLcdpr = 0;

  for (const l of params.lancamentos) {
    const v = Math.max(0, Number(l.valorTotal || 0));
    const mesmoAno = String(l.data || '').startsWith(ano);
    const prop = params.propriedades.find((p) => p.id === l.propriedadeId);
    const fatorCota =
      prop?.tipoContrato === 'parceria' && prop?.participacaoPct !== undefined && prop.participacaoPct < 100
        ? Math.max(0, Math.min(100, Number(prop.participacaoPct))) / 100
        : 1;
    const vCota = Math.round(v * fatorCota * 100) / 100;
    const ehArrendamentoReceita =
      l.tipo === 'receita' && /\barrendamento\b/i.test(normalizarTextoAgro(`${l.categoria} ${l.descricao}`));
    // Lei nº 8.023/1990 (Regime de Caixa): só entram no LCDPR valores efetivamente pagos/recebidos
    const entraCaixaLcdpr =
      mesmoAno && l.dedutivelLcdpr !== false && l.status !== 'pendente' && l.classificacaoLcdpr !== 'nao_dedutivel';
    if (l.tipo === 'receita') {
      receitasTotais += v;
      if (l.status === 'pendente') pendentesReceber += v;
      if (mesmoAno && l.status !== 'pendente' && ehArrendamentoReceita && l.dedutivelLcdpr === false) {
        receitasArrendamentoForaLcdpr += v;
      } else if (entraCaixaLcdpr) {
        receitaLcdprAno += vCota;
      }
    } else {
      despesasTotais += v;
      if (l.status === 'pendente') pendentesPagar += v;
      if (l.classificacaoLcdpr === 'investimento_dedutivel') {
        investimentosDedutiveis += v;
        if (entraCaixaLcdpr) investimentosLcdprAno += vCota;
      } else {
        despesasCusteio += v;
      }
      if (entraCaixaLcdpr) despesaDedutivelLcdprAno += vCota;
    }
    if (l.comprovanteData || l.numeroDoc) notasAnexadasLcdpr++;
  }

  const resultadoLcdprReal = Math.round((receitaLcdprAno - despesaDedutivelLcdprAno) * 100) / 100;
  const prejuizoCompensado =
    resultadoLcdprReal > 0 ? Math.round(Math.min(resultadoLcdprReal, prejuizoAnterior) * 100) / 100 : 0;
  const resultadoRealPosPrejuizo =
    resultadoLcdprReal > 0
      ? Math.round((resultadoLcdprReal - prejuizoCompensado) * 100) / 100
      : resultadoLcdprReal;
  const prejuizoSaldoRestante =
    resultadoLcdprReal < 0
      ? Math.round((prejuizoAnterior + Math.abs(resultadoLcdprReal)) * 100) / 100
      : Math.round((prejuizoAnterior - prejuizoCompensado) * 100) / 100;

  const basePresumida20Pct = Math.round(receitaLcdprAno * 0.2 * 100) / 100;
  // Comparativo educativo para decisão entre Apuração Real (Livro Caixa após compensação integral) x Presunção de 20%
  const baseTributavelMenor =
    receitaLcdprAno > 0
      ? resultadoRealPosPrejuizo <= 0
        ? 0
        : Math.min(resultadoRealPosPrejuizo, basePresumida20Pct)
      : 0;
  const regimeMaisVantajoso =
    receitaLcdprAno <= 0
      ? 'sem_receita'
      : resultadoRealPosPrejuizo <= basePresumida20Pct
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

  const auditoriaLcdpr = auditarConformidadeLcdpr({
    propriedades: params.propriedades,
    lancamentos: params.lancamentos,
    animais: params.animais,
    anoFiscal: ano,
  });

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
      investimentosDedutidosNoAno: Math.round(investimentosLcdprAno * 100) / 100,
      resultadoReal: resultadoLcdprReal,
      prejuizoAnterior,
      prejuizoCompensado,
      resultadoRealPosPrejuizo,
      prejuizoSaldoRestante,
      basePresumida20Pct,
      baseTributavelMenor,
      regimeMaisVantajoso,
      notasAnexadas: notasAnexadasLcdpr,
      receitasArrendamentoForaLcdpr: Math.round(receitasArrendamentoForaLcdpr * 100) / 100,
    },
    auditoriaLcdpr,
    porSafra,
    valorTotalEstoque,
    itensEstoqueBaixo,
    sacasPendentesBarter,
    contratosBarterAbertos: barterAberto.length,
  };
}

export function gerarCsvRebanhoAgro(animais: AnimalRebanhoItem[]): string {
  const cleanCsv = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
  const linhas = [
    [
      'Brinco',
      'Nome',
      'Especie',
      'Categoria',
      'Raca',
      'Sexo',
      'Cabecas',
      'Peso_Kg',
      'Arrobas_Est',
      'SISBOV',
      'Pasto_Lote',
      'Situacao',
      'Parto_Previsto',
      'Secagem_Prevista',
      'GTA_Saida',
    ].join(';'),
    ...animais.map((a) =>
      [
        cleanCsv(a.brinco),
        cleanCsv(a.nome),
        a.especie,
        a.categoria,
        cleanCsv(a.raca),
        a.sexo,
        String(a.quantidadeCabecas),
        String(a.pesoAtualKg).replace('.', ','),
        String(calcularArrobasGado(a.pesoAtualKg * a.quantidadeCabecas)).replace('.', ','),
        cleanCsv(a.sisbov),
        cleanCsv(a.pastoOuLote),
        a.situacao,
        a.dataPartoPrevisto || '',
        a.dataSecagemPrevista || '',
        a.numeroGtaSaida || '',
      ].join(';')
    ),
  ];
  return '\uFEFF' + linhas.join('\r\n');
}

export function gerarCsvLcdprAgro(params: {
  lancamentos: LancamentoAgroItem[];
  safras: SafraAgroItem[];
  propriedades: PropriedadeAgroItem[];
  anoFiscal?: string;
}): string {
  const ano = /^\d{4}$/.test(String(params.anoFiscal || ''))
    ? String(params.anoFiscal)
    : new Date().toISOString().slice(0, 4);
  const cleanCsv = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
  const linhas = [
    [
      'Data',
      'Status_Regime_Caixa',
      'Tipo',
      'Classificacao_LCDPR',
      'Categoria',
      'Documento',
      'Numero_Doc',
      'CPF_CNPJ_Contraparte',
      'Imovel_CIB_IE',
      'Safra',
      'Descricao',
      'Dedutivel_LCDPR',
      'Funrural_PF_1_5_Estimado',
      'Valor_BRL',
    ].join(';'),
    ...params.lancamentos
      .filter((l) => String(l.data || '').startsWith(ano))
      .map((l) => {
        const safra = params.safras.find((s) => s.id === l.safraId)?.nome || 'Geral';
        const prop = params.propriedades.find((p) => p.id === l.propriedadeId);
        const imovelId = [prop?.nirfCib, prop?.inscricaoEstadual].filter(Boolean).join(' / ') || prop?.nome || '';
        const statusCaixa = l.status !== 'pendente' ? 'PAGO_ENTRA_LCDPR' : 'PENDENTE_FORA_CAIXA';
        const funruralEst =
          l.tipo === 'receita' && l.status !== 'pendente'
            ? (Number(l.valorTotal || 0) * 0.015).toFixed(2).replace('.', ',')
            : '0,00';
        return [
          l.data,
          statusCaixa,
          l.tipo === 'receita' ? 'RECEITA_RURAL' : 'DESPESA_CUSTEIO_INVEST',
          l.classificacaoLcdpr,
          cleanCsv(l.categoria),
          cleanCsv(l.tipoDocFiscal),
          cleanCsv(l.numeroDoc),
          cleanCsv(l.cpfCnpjContraparte),
          cleanCsv(imovelId),
          cleanCsv(safra),
          cleanCsv(l.descricao),
          l.dedutivelLcdpr && l.status !== 'pendente' ? 'SIM' : 'NAO',
          funruralEst,
          Number(l.valorTotal || 0).toFixed(2).replace('.', ','),
        ].join(';');
      }),
  ];
  return '\uFEFF' + linhas.join('\r\n');
}

export type IntencaoAgroWhatsApp =
  | { kind: 'duvida_lei_agro'; tema: string; texto: string }
  | { kind: 'ajuda_agro'; texto: string }
  | { kind: 'mover_arrendamento_carne_leao'; texto: string }
  | {
      kind: 'exportar_agro_arquivo';
      formato: 'dossie_zip' | 'lcdpr_txt' | 'lcdpr_csv' | 'rebanho_csv';
      anoFiscal: string;
      texto: string;
    }
  | {
      kind: 'cadastro_propriedade';
      nome: string;
      municipio: string;
      uf: string;
      areaTotalHa: number;
      inscricaoEstadual: string;
      nirfCib: string;
      tipoContrato: PropriedadeAgroItem['tipoContrato'];
      participacaoPct: number;
      regimeFunrural: PropriedadeAgroItem['regimeFunrural'];
      texto: string;
    }
  | {
      kind: 'cadastro_safra';
      nome: string;
      culturaOuAtividade: string;
      talhaoOuLote: string;
      areaHa: number;
      orcamentoCusteio: number;
      metaProdutividadeSacasHa: number;
      texto: string;
    }
  | {
      kind: 'config_fiscal_agro';
      cpfDeclarante: string;
      nomeDeclarante: string;
      prejuizoAcumuladoAnterior: number | null;
      regimeFunruralPadrao: ConfigFiscalAgroItem['regimeFunruralPadrao'] | null;
      emailContador?: string;
      whatsappContador?: string;
      envioMensalAutomatico?: boolean | null;
      texto: string;
    }
  | {
      kind: 'cadastro_conta_agro';
      bancoNome: string;
      bancoCodigo: string;
      agencia: string;
      numeroConta: string;
      tipoConta: 'corrente' | 'poupanca' | 'rural';
      titularCpfCnpj: string;
      texto: string;
    }
  | {
      kind: 'editar_animal_rebanho';
      identificacao: string;
      novaSituacao?: 'ativo' | 'secagem';
      sisbov?: string;
      pastoOuLote?: string;
      dataNascimento?: string;
      paiOuTouro?: string;
      texto: string;
    }
  | {
      kind: 'acao_agro_registro';
      acao:
        | 'entrega_barter'
        | 'quitar_credito'
        | 'liberar_carencia'
        | 'completar_fiscal_lancamento'
        | 'excluir_registro';
      alvoTexto: string;
      tabelaAlvo?:
        | 'lancamento'
        | 'animal'
        | 'pesagem'
        | 'leite'
        | 'barter'
        | 'safra'
        | 'propriedade'
        | 'credito'
        | 'conta'
        | 'evento_rebanho';
      quantidade?: number;
      cpfCnpj?: string;
      numeroDoc?: string;
      texto: string;
    }
  | {
      kind: 'cadastro_animal';
      ehNascimento: boolean;
      brinco: string;
      nome: string;
      especie: string;
      categoria: string;
      raca: string;
      sexo: 'F' | 'M';
      quantidadeCabecas: number;
      pesoKg: number;
      maeBrinco: string;
      sisbov: string;
      dataNascimento: string;
      pastoOuLote: string;
      valorAquisicao: number;
      texto: string;
    }
  | {
      kind: 'pesagem_animal';
      identificacao: string;
      pesoKg: number;
      texto: string;
    }
  | {
      kind: 'prenhez_animal';
      identificacao: string;
      dataCobertura: string;
      paiOuTouro: string;
      texto: string;
    }
  | {
      kind: 'baixa_animal';
      identificacao: string;
      situacao: 'vendido' | 'abatido' | 'morto' | 'transferido';
      quantidadeBaixa: number;
      valorVenda: number;
      numeroGta: string;
      texto: string;
    }
  | { kind: 'resumo_rebanho'; texto: string }
  | {
      kind: 'evento_rebanho';
      tipoEvento: EventoRebanhoItem['tipoEvento'];
      identificacaoAnimal: string;
      diasCarencia: number;
      numeroGta: string;
      texto: string;
    }
  | { kind: 'clima_agro'; focoPulverizacao: boolean; texto: string }
  | {
      kind: 'credito_rural';
      operacao: 'consulta' | 'registrar';
      finalidade: CreditoRuralItem['finalidade'];
      linhaCredito: string;
      banco: string;
      valorPrincipal: number;
      taxaJurosAa: number;
      dataVencimento: string;
      texto: string;
    }
  | { kind: 'cotacao_agro'; commodity: string; simulacao?: { hectares: number; prod: number; preco: number; custoHa: number }; texto: string }
  | { kind: 'barter_contrato'; sacas: number; commodity: string; contraparte: string; produtoRecebido: string; texto: string }
  | { kind: 'estoque_agro'; operacao: 'entrada' | 'saida' | 'consulta'; nomeItem: string; quantidade: number; unidade: string; texto: string }
  | { kind: 'resumo_leite'; texto: string }
  | { kind: 'qualidade_leite'; ccs: number; cbt: number; gorduraPct: number; proteinaPct: number; texto: string }
  | { kind: 'ordenha_leite'; litros: number; vacasLactacao: number; periodo: 'dia' | 'manha' | 'tarde'; precoLitro: number; valorVenda: number; laticinio: string; ehEntrega: boolean; texto: string }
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

export function calcularResumoCreditoRural(creditos: CreditoRuralItem[]) {
  const ativos = creditos.filter((c) => c.status !== 'quitado');
  let totalTomadoAtivo = 0;
  let saldoDevedorEstimado = 0;
  let jurosAnualEstimado = 0;

  for (const c of ativos) {
    const princ = Math.max(0, Number(c.valorPrincipal || 0));
    const totalP = Math.max(1, Number(c.parcelasTotal || 1));
    const pagas = Math.min(totalP, Math.max(0, Number(c.parcelasPagas || 0)));
    const saldoItem = Math.round(princ * ((totalP - pagas) / totalP) * 100) / 100;
    const jurosItem = Math.round(saldoItem * (Math.max(0, Number(c.taxaJurosAa || 0)) / 100) * 100) / 100;
    totalTomadoAtivo += princ;
    saldoDevedorEstimado += saldoItem;
    jurosAnualEstimado += jurosItem;
  }

  return {
    totalContratosAtivos: ativos.length,
    totalTomadoAtivo: Math.round(totalTomadoAtivo * 100) / 100,
    saldoDevedorEstimado: Math.round(saldoDevedorEstimado * 100) / 100,
    jurosAnualEstimado: Math.round(jurosAnualEstimado * 100) / 100,
    notaLegalLcdpr:
      'Lei nº 8.023/1990: tomada de empréstimo/custeio rural não entra como despesa nem receita no LCDPR; entram as notas dos insumos/máquinas pagos e os juros efetivamente quitados.',
  };
}

export function avaliarJanelaPulverizacao(dados: {
  temperaturaC: number;
  umidadePct: number;
  ventoKmh: number;
  probChuvaPct: number;
  chuvaMm?: number;
  municipio?: string;
}) {
  const temp = Number(dados.temperaturaC || 0);
  const umid = Number(dados.umidadePct || 0);
  const vento = Number(dados.ventoKmh || 0);
  const probChuva = Number(dados.probChuvaPct || 0);
  const chuvaMm = Number(dados.chuvaMm || 0);

  const motivos: string[] = [];
  if (chuvaMm > 0.3 || probChuva >= 55) {
    motivos.push(`risco de chuva (${probChuva}%${chuvaMm > 0 ? `, ${chuvaMm} mm` : ''}) pode lavar o defensivo`);
  }
  if (vento > 15) {
    motivos.push(`vento forte (${vento} km/h > 15 km/h) gera risco de deriva (NR-31)`);
  } else if (vento > 10) {
    motivos.push(`vento moderado (${vento} km/h — usar ponta anti-deriva)`);
  }
  if (umid > 0 && umid < 50) {
    motivos.push(`umidade baixa (${umid}% < 50%) acelera evaporação das gotas`);
  }
  if (temp > 30) {
    motivos.push(`temperatura alta (${temp} °C > 30 °C) reduz absorção foliar`);
  }

  const severidade: 'favoravel' | 'atencao' | 'desfavoravel' =
    chuvaMm > 0.3 || probChuva >= 55 || vento > 15 || (umid > 0 && umid < 45)
      ? 'desfavoravel'
      : vento > 10 || (umid > 0 && umid < 55) || temp > 30 || probChuva >= 35
      ? 'atencao'
      : 'favoravel';

  const recomendacao =
    severidade === 'desfavoravel'
      ? `🚫 Janela DESFAVORÁVEL para pulverização${dados.municipio ? ` em ${dados.municipio}` : ''}: ${motivos.join('; ')}.`
      : severidade === 'atencao'
      ? `⚠️ Janela com ATENÇÃO${dados.municipio ? ` em ${dados.municipio}` : ''}: ${motivos.join('; ')}.`
      : `✅ Janela FAVORÁVEL para pulverização${dados.municipio ? ` em ${dados.municipio}` : ''} (${temp}°C · UR ${umid}% · Vento ${vento} km/h).`;

  return { severidade, motivos, recomendacao };
}

export function parseExtratoLaticinioJson(rawText: string): ExtratoLaticinioDados | null {
  const s = String(rawText || '').trim();
  if (!s) return null;
  const cleaned = s.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const mObj = cleaned.match(/\{[\s\S]*\}/);
  if (!mObj) return null;
  try {
    const j = JSON.parse(mObj[0]);
    const ehExtratoLaticinio = Boolean(
      j.ehExtratoLaticinio || j.litrosTotais > 0 || (j.laticinio && j.valorBruto > 0)
    );
    return {
      ehExtratoLaticinio,
      laticinio: String(j.laticinio || '').trim().slice(0, 80),
      dataEntrega: /^\d{4}-\d{2}-\d{2}$/.test(String(j.dataEntrega || ''))
        ? String(j.dataEntrega)
        : new Date().toISOString().slice(0, 10),
      litrosTotais: Math.round(Math.max(0, Number(j.litrosTotais || 0)) * 100) / 100,
      precoMedioLitro: Math.round(Math.max(0, Number(j.precoMedioLitro || 0)) * 1000) / 1000,
      valorBruto: Math.round(Math.max(0, Number(j.valorBruto || 0)) * 100) / 100,
      funruralRetido: Math.round(Math.max(0, Number(j.funruralRetido || 0)) * 100) / 100,
      descontos: Math.round(Math.max(0, Number(j.descontos || 0)) * 100) / 100,
      valorLiquido: Math.round(Math.max(0, Number(j.valorLiquido || 0)) * 100) / 100,
      ccs: Math.max(0, Math.trunc(Number(j.ccs || 0))),
      cbt: Math.max(0, Math.trunc(Number(j.cbt || 0))),
      gorduraPct: Math.round(Math.max(0, Number(j.gorduraPct || 0)) * 100) / 100,
      proteinaPct: Math.round(Math.max(0, Number(j.proteinaPct || 0)) * 100) / 100,
    };
  } catch {
    return null;
  }
}

export function parseDocumentoAgroPorImagemJson(rawText: string): DocumentoCampoDados | null {
  const s = String(rawText || '').trim();
  if (!s) return null;
  const cleaned = s.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const mObj = cleaned.match(/\{[\s\S]*\}/);
  if (!mObj) return null;
  try {
    const j = JSON.parse(mObj[0]);
    const tipoRaw = String(j.tipoDocumento || '').toLowerCase();
    const tipoDocumento: DocumentoCampoDados['tipoDocumento'] =
      tipoRaw === 'gta' || tipoRaw === 'romaneio_frigorifico' || tipoRaw === 'ticket_balanca'
        ? tipoRaw
        : j.numeroGta
        ? 'gta'
        : j.arrobasTotais > 0 || j.pesoCarcacaKg > 0
        ? 'romaneio_frigorifico'
        : j.pesoLiquidoKg > 0 || j.sacasLiquidas > 0
        ? 'ticket_balanca'
        : 'outro';

    if (tipoDocumento === 'outro' && !j.numeroGta && !(j.pesoLiquidoKg > 0) && !(j.arrobasTotais > 0)) {
      return null;
    }

    const pesoLiquidoKg = Math.round(Math.max(0, Number(j.pesoLiquidoKg || 0)) * 100) / 100;
    const pesoCarcacaKg = Math.round(Math.max(0, Number(j.pesoCarcacaKg || 0)) * 100) / 100;
    const arrobasCalc =
      Number(j.arrobasTotais || 0) > 0
        ? Math.round(Number(j.arrobasTotais) * 100) / 100
        : pesoCarcacaKg > 0
        ? Math.round((pesoCarcacaKg / 15) * 100) / 100
        : 0;
    const sacasCalc =
      Number(j.sacasLiquidas || 0) > 0
        ? Math.round(Number(j.sacasLiquidas) * 100) / 100
        : pesoLiquidoKg > 0
        ? Math.round((pesoLiquidoKg / 60) * 100) / 100
        : 0;

    return {
      tipoDocumento,
      numeroDoc: String(j.numeroDoc || j.numeroGta || '').trim().slice(0, 40),
      numeroGta: String(j.numeroGta || '').trim().slice(0, 30),
      contraparte: String(j.contraparte || j.frigorifico || j.armazem || '').trim().slice(0, 80),
      cpfCnpjContraparte: String(j.cpfCnpjContraparte || '').replace(/\D/g, '').slice(0, 14),
      dataDocumento: /^\d{4}-\d{2}-\d{2}$/.test(String(j.dataDocumento || ''))
        ? String(j.dataDocumento)
        : new Date().toISOString().slice(0, 10),
      especie: String(j.especie || 'bovino_corte').trim().slice(0, 30),
      categoria: String(j.categoria || 'boi_engorda').trim().slice(0, 30),
      identificacaoAnimal: String(j.identificacaoAnimal || j.lote || 'Rebanho').trim().slice(0, 60),
      quantidadeCabecas: Math.max(0, Math.trunc(Number(j.quantidadeCabecas || 0))),
      pesoVivoTotalKg: Math.round(Math.max(0, Number(j.pesoVivoTotalKg || 0)) * 100) / 100,
      pesoCarcacaKg,
      arrobasTotais: arrobasCalc,
      produtoGrao: String(j.produtoGrao || 'Soja').trim().slice(0, 60),
      pesoLiquidoKg,
      umidadePct: Math.round(Math.max(0, Number(j.umidadePct || 0)) * 100) / 100,
      sacasLiquidas: sacasCalc,
      valorTotal: Math.round(Math.max(0, Number(j.valorTotal || 0)) * 100) / 100,
      observacao: String(j.observacao || '').trim().slice(0, 200),
    };
  } catch {
    return null;
  }
}

/** Impede que compras cotidianas de mercado, padaria ou restaurante sejam tratadas como produção rural (Agro). */
export function ehMensagemDomesticaNaoAgro(texto: string): boolean {
  const t = normalizarTextoAgro(texto);
  if (!t) return false;
  const sinalRuralForte =
    /\b(agro|fazenda|sitio|chacara|lavoura|safra|safrinha|talhao|hectare|ha\b|sacas?|sc\b|toneladas?|arroba|ordenha|vacas?|boi\s+gordo|rebanho|gado|laticinio|tanque de leite|cooperativa|custeio|lcdpr|funrural|adubo|fertilizante|ureia|sementes?|defensivo|herbicida|fungicida|inseticida|calcario|silagem|racao|sal mineral|plantio|colheita|pasto|piquete|curral|bezerro|novilha|touro|brinco|sisbov|gmd|prenhez|iatf|gta|barter|pronaf|pronamp|produtor rural|trator|colheitadeira|plantadeira|pulverizador|armazem|silo|mao de obra rural)\b/.test(
      t
    );
  if (sinalRuralForte) return false;

  if (
    /\b(itens do (?:mercado|supermercado|cupom)|supermercado|mercado|padaria|cafeteria|lanchonete|restaurante|acougue|cafe da manha|cafe da tarde|cafezinho|ifood|delivery|marmita|almoco|jantar|lanche)\b/.test(
      t
    )
  ) {
    return true;
  }

  // Substantivos alimentícios ambíguos ("café", "arroz", "feijão", "leite", "frango") sem contexto rural forte pertencem ao PF
  const alimentoAmbiguo = /\b(cafe|arroz|feijao|leite|frango|milho|suino|ovino)\b/.test(t);
  const consultaOuGastoDomestico =
    /\b(gastei|paguei|comprei|quanto gastei|quanto sobrou|orcamento)\b/.test(t) &&
    !/\b(leite|ordenha|ccs|cbt|vacas?|cotacao|preco d[oa])\b/.test(t);
  if (alimentoAmbiguo && (consultaOuGastoDomestico || /\b\d+(?:[.,]\d+)?\s*(?:g|kg|ml|pct|un)\b/.test(t))) {
    return true;
  }
  // Mesmo em pergunta simples: "quanto gastei de café?" nunca é agro
  if (/\bquanto\s+(?:eu\s+)?gastei\s+de\s+(?:cafe|arroz|feijao|frango|leite)\b/.test(t)) {
    return true;
  }
  return false;
}

export function pareceMensagemAgroLivre(texto: string): boolean {
  const limpo = String(texto || '').trim();
  if (limpo.length < 8) return false;
  if (/\b(obra\s+[a-z]|cimento|pedreiro|reboco|alvenaria|nfs-e|emitir nota)\b/i.test(limpo)) return false;
  if (ehMensagemDomesticaNaoAgro(limpo)) return false;
  const t = normalizarTextoAgro(limpo);
  return /\b(agro|fazenda|sitio|chacara|lavoura|safra|safrinha|talhao|hectare|soja|milho|trigo|feijao|algodao|arroz|cafe|pastagem|pasto|piquete|curral|rebanho|gado|bois?|boi|arroba|bezerros?|bezerras?|vacas?|novilhas?|touros?|brinco|sisbov|gmd|pesagem|pesei|prenhez|prenha|insemin\w*|leite|ordenha|laticinio|ccs|cbt|mastite|iatf|aftosa|brucelose|suino|ovino|cooperativa|armazem|silo|adubo|semente|defensivo|herbicida|fungicida|racao|sal mineral|silagem|calcario|ureia|trator|colheitadeira|lcdpr|funrural|arrendamento|parceria rural|gta|barter|pronaf|pronamp|mao de obra rural)\b/.test(
    t
  );
}

export function parseIntencaoAgroIaJson(rawText: string, textoOriginal: string): IntencaoAgroWhatsApp {
  const s = String(rawText || '').trim();
  if (!s) return null;
  const cleaned = s.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const mObj = cleaned.match(/\{[\s\S]*\}/);
  if (!mObj) return null;
  try {
    const j = JSON.parse(mObj[0]);
    const kind = String(j.kind || '').trim();
    if (!kind || kind === 'nenhum' || kind === 'null') return null;

    if (kind === 'cadastro_animal') {
      return {
        kind: 'cadastro_animal',
        ehNascimento: Boolean(j.ehNascimento),
        brinco: String(j.brinco || '').trim(),
        nome: String(j.nome || 'Animal').trim(),
        especie: String(j.especie || 'bovino_leite').trim(),
        categoria: String(j.categoria || 'vaca_lactacao').trim(),
        raca: String(j.raca || '').trim(),
        sexo: j.sexo === 'M' ? 'M' : 'F',
        quantidadeCabecas: Math.max(1, Math.trunc(Number(j.quantidadeCabecas || 1))),
        pesoKg: Math.max(0, Number(j.pesoKg || 0)),
        maeBrinco: String(j.maeBrinco || '').trim(),
        sisbov: String(j.sisbov || '').trim(),
        dataNascimento: /^\d{4}-\d{2}-\d{2}$/.test(String(j.dataNascimento || '')) ? String(j.dataNascimento) : '',
        pastoOuLote: String(j.pastoOuLote || '').trim(),
        valorAquisicao: Math.max(0, Number(j.valorAquisicao || 0)),
        texto: textoOriginal,
      };
    }

    if (kind === 'pesagem_animal' && Number(j.pesoKg || 0) > 0) {
      return {
        kind: 'pesagem_animal',
        identificacao: String(j.identificacao || 'Rebanho').trim(),
        pesoKg: Math.round(Number(j.pesoKg) * 100) / 100,
        texto: textoOriginal,
      };
    }

    if (kind === 'prenhez_animal') {
      return {
        kind: 'prenhez_animal',
        identificacao: String(j.identificacao || 'Vaca / Matriz').trim(),
        dataCobertura: /^\d{4}-\d{2}-\d{2}$/.test(String(j.dataCobertura || ''))
          ? String(j.dataCobertura)
          : new Date().toISOString().slice(0, 10),
        paiOuTouro: String(j.paiOuTouro || '').trim(),
        texto: textoOriginal,
      };
    }

    if (kind === 'baixa_animal') {
      const sit = ['vendido', 'abatido', 'morto', 'transferido'].includes(String(j.situacao))
        ? (String(j.situacao) as 'vendido' | 'abatido' | 'morto' | 'transferido')
        : 'vendido';
      return {
        kind: 'baixa_animal',
        identificacao: String(j.identificacao || 'Rebanho').trim(),
        situacao: sit,
        quantidadeBaixa: Math.max(1, Math.trunc(Number(j.quantidadeBaixa || 1))),
        valorVenda: Math.max(0, Number(j.valorVenda || 0)),
        numeroGta: String(j.numeroGta || '').trim(),
        texto: textoOriginal,
      };
    }

    if (kind === 'editar_animal_rebanho') {
      return {
        kind: 'editar_animal_rebanho',
        identificacao: String(j.identificacao || '').trim(),
        novaSituacao: j.novaSituacao === 'secagem' || j.novaSituacao === 'ativo' ? j.novaSituacao : undefined,
        sisbov: j.sisbov ? String(j.sisbov).trim() : undefined,
        pastoOuLote: j.pastoOuLote ? String(j.pastoOuLote).trim() : undefined,
        dataNascimento: /^\d{4}-\d{2}-\d{2}$/.test(String(j.dataNascimento || '')) ? String(j.dataNascimento) : undefined,
        paiOuTouro: j.paiOuTouro ? String(j.paiOuTouro).trim() : undefined,
        texto: textoOriginal,
      };
    }

    if (kind === 'ordenha_leite' && Number(j.litros || 0) > 0) {
      const litros = Math.round(Number(j.litros) * 100) / 100;
      const precoLitro = Math.max(0, Number(j.precoLitro || 0));
      const valorVenda = Math.max(0, Number(j.valorVenda || 0)) || (precoLitro > 0 ? Math.round(litros * precoLitro * 100) / 100 : 0);
      return {
        kind: 'ordenha_leite',
        litros,
        vacasLactacao: Math.max(0, Math.trunc(Number(j.vacasLactacao || 0))),
        periodo: ['dia', 'manha', 'tarde'].includes(String(j.periodo)) ? (String(j.periodo) as 'dia' | 'manha' | 'tarde') : 'dia',
        precoLitro,
        valorVenda,
        laticinio: String(j.laticinio || '').trim(),
        ehEntrega: Boolean(j.ehEntrega || precoLitro > 0 || valorVenda > 0 || j.laticinio),
        texto: textoOriginal,
      };
    }

    if (kind === 'atualizar_plantio') {
      return {
        kind: 'atualizar_plantio',
        etapaSugerida: String(j.etapaSugerida || inferirEtapaPlantioPorTexto(textoOriginal)).trim(),
        novoStatus: j.novoStatus === 'concluida' ? 'concluida' : 'em_andamento',
        progressoPct: j.progressoPct !== undefined && j.progressoPct !== null ? Math.min(100, Math.max(0, Number(j.progressoPct))) : null,
        areaHa: Math.max(0, Number(j.areaHa || 0)),
        texto: textoOriginal,
      };
    }

    if ((kind === 'gasto_agro' || kind === 'venda_agro') && Number(j.valorTotal || 0) > 0) {
      const valorTotal = Math.round(Number(j.valorTotal) * 100) / 100;
      const quantidade = Math.max(0, Number(j.quantidade || 0));
      const unidade = String(j.unidade || 'un').trim();
      const numeroDoc = String(j.numeroDoc || '').trim();
      if (kind === 'venda_agro') {
        return {
          kind: 'venda_agro',
          valorTotal,
          quantidade,
          unidade,
          valorUnitario: quantidade > 0 ? Math.round((valorTotal / quantidade) * 100) / 100 : 0,
          numeroDoc,
          texto: textoOriginal,
        };
      }
      return {
        kind: 'gasto_agro',
        valorTotal,
        quantidade,
        unidade,
        numeroDoc,
        texto: textoOriginal,
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function calcularPrevisoesGestacaoBovina(dataCoberturaIso: string): {
  dataCobertura: string;
  dataSecagemIdeal: string;
  dataPartoPrevisto: string;
} {
  const baseStr = /^\d{4}-\d{2}-\d{2}$/.test(String(dataCoberturaIso || ''))
    ? String(dataCoberturaIso)
    : new Date().toISOString().slice(0, 10);
  const dtSec = new Date(`${baseStr}T12:00:00Z`);
  dtSec.setUTCDate(dtSec.getUTCDate() + 223);
  const dtParto = new Date(`${baseStr}T12:00:00Z`);
  dtParto.setUTCDate(dtParto.getUTCDate() + 283);
  return {
    dataCobertura: baseStr,
    dataSecagemIdeal: dtSec.toISOString().slice(0, 10),
    dataPartoPrevisto: dtParto.toISOString().slice(0, 10),
  };
}

export function calcularArrobasGado(pesoVivoKg: number, rendimentoCarcacaPct = 50): number {
  const peso = Math.max(0, Number(pesoVivoKg || 0));
  const rend = Math.min(70, Math.max(35, Number(rendimentoCarcacaPct || 50)));
  return Math.round(((peso * (rend / 100)) / 15) * 100) / 100;
}

export function calcularResumoRebanho(params: {
  animais: AnimalRebanhoItem[];
  pesagens: PesagemAnimalItem[];
  eventosRebanho?: EventoRebanhoItem[];
  precoArrobaRef?: number;
  dataRef?: string;
}) {
  const hoje = params.dataRef || new Date().toISOString().slice(0, 10);
  const precoArroba = Math.max(0, Number(params.precoArrobaRef || 310));
  const em15dDt = new Date(`${hoje}T12:00:00Z`);
  em15dDt.setUTCDate(em15dDt.getUTCDate() + 15);
  const em15d = em15dDt.toISOString().slice(0, 10);
  const em30dDt = new Date(`${hoje}T12:00:00Z`);
  em30dDt.setUTCDate(em30dDt.getUTCDate() + 30);
  const em30d = em30dDt.toISOString().slice(0, 10);

  const ativos = params.animais.filter((a) => a.situacao === 'ativo' || a.situacao === 'secagem');

  let totalCabecasAtivas = 0;
  let totalVacasLactacao = 0;
  let totalVacasSecas = 0;
  let totalNovilhas = 0;
  let totalBezerros = 0;
  let totalBoisEngorda = 0;
  let totalTouros = 0;
  let totalOutras = 0;
  let pesoVivoTotalKg = 0;
  let valorPatrimonioEstimado = 0;

  for (const a of ativos) {
    const cab = Math.max(1, Math.trunc(Number(a.quantidadeCabecas || 1)));
    const pesoUnit = Math.max(0, Number(a.pesoAtualKg || 0));
    totalCabecasAtivas += cab;
    pesoVivoTotalKg += pesoUnit * cab;

    const arUnit = calcularArrobasGado(pesoUnit);
    const valUnit = Number(a.valorAquisicao || 0) > 0 ? Number(a.valorAquisicao) : arUnit * precoArroba;
    valorPatrimonioEstimado += valUnit * (Number(a.valorAquisicao || 0) > 0 ? 1 : cab);

    if (a.categoria === 'vaca_lactacao') totalVacasLactacao += cab;
    else if (a.categoria === 'vaca_seca' || a.situacao === 'secagem') totalVacasSecas += cab;
    else if (a.categoria === 'novilha') totalNovilhas += cab;
    else if (a.categoria === 'bezerro') totalBezerros += cab;
    else if (a.categoria === 'boi_engorda') totalBoisEngorda += cab;
    else if (a.categoria === 'touro') totalTouros += cab;
    else totalOutras += cab;
  }

  const totalArrobasEstimadas = calcularArrobasGado(pesoVivoTotalKg);

  // GMD (Ganho Médio Diário) por animal/lote com >= 2 pesagens
  const gmdPorAnimal: Record<string, { gmdKgDia: number; ganhoKg: number; dias: number; arrobasAtuais: number }> = {};
  let somaGmd = 0;
  let contGmd = 0;

  for (const a of params.animais) {
    const ps = params.pesagens
      .filter((p) => p.animalId === a.id && Number(p.pesoKg || 0) > 0)
      .sort((x, y) => String(x.dataPesagem).localeCompare(String(y.dataPesagem)));
    if (ps.length >= 2) {
      const primeira = ps[0];
      const ultima = ps[ps.length - 1];
      const dt1 = new Date(`${primeira.dataPesagem}T12:00:00Z`).getTime();
      const dt2 = new Date(`${ultima.dataPesagem}T12:00:00Z`).getTime();
      const dias = Math.max(1, Math.round((dt2 - dt1) / (24 * 60 * 60 * 1000)));
      const ganhoKg = Math.round((ultima.pesoKg - primeira.pesoKg) * 100) / 100;
      const gmdKgDia = Math.round((ganhoKg / dias) * 1000) / 1000;
      gmdPorAnimal[a.id] = {
        gmdKgDia,
        ganhoKg,
        dias,
        arrobasAtuais: calcularArrobasGado(ultima.pesoKg),
      };
      if (a.situacao === 'ativo' || a.situacao === 'secagem') {
        somaGmd += gmdKgDia;
        contGmd++;
      }
    } else if (a.pesoAtualKg > 0) {
      gmdPorAnimal[a.id] = {
        gmdKgDia: 0,
        ganhoKg: 0,
        dias: 0,
        arrobasAtuais: calcularArrobasGado(a.pesoAtualKg),
      };
    }
  }

  const partosProximos30d = ativos.filter(
    (a) => a.dataPartoPrevisto && a.dataPartoPrevisto >= hoje && a.dataPartoPrevisto <= em30d
  );
  const secagensProximas15d = ativos.filter(
    (a) =>
      a.situacao === 'ativo' &&
      a.dataSecagemPrevista &&
      a.dataSecagemPrevista >= hoje &&
      a.dataSecagemPrevista <= em15d
  );
  const carenciasAtivas = (params.eventosRebanho || []).filter(
    (e) =>
      e.status === 'ativo' &&
      e.tipoEvento === 'antibiotico_carencia' &&
      (!e.dataLiberacao || e.dataLiberacao >= hoje)
  ).length;

  return {
    totalRegistros: params.animais.length,
    totalCabecasAtivas,
    totalVacasLactacao,
    totalVacasSecas,
    totalNovilhas,
    totalBezerros,
    totalBoisEngorda,
    totalTouros,
    totalOutras,
    pesoVivoTotalKg: Math.round(pesoVivoTotalKg * 10) / 10,
    pesoMedioKg: totalCabecasAtivas > 0 ? Math.round((pesoVivoTotalKg / totalCabecasAtivas) * 10) / 10 : 0,
    totalArrobasEstimadas,
    valorPatrimonioEstimado: Math.round(valorPatrimonioEstimado * 100) / 100,
    gmdMedioRebanho: contGmd > 0 ? Math.round((somaGmd / contGmd) * 1000) / 1000 : 0,
    gmdPorAnimal,
    partosProximos30d,
    secagensProximas15d,
    carenciasAtivas,
  };
}

export function pareceAnexoOuComandoAgro(params: {
  texto?: string | null;
  mediaUrl?: string | null;
  fileName?: string | null;
}): boolean {
  const texto = String(params.texto || '').trim();
  const fileName = String(params.fileName || '').trim();
  if (texto && interpretarComandoAgroTexto(texto)) return true;

  const mediaUrl = String(params.mediaUrl || '');
  if (!mediaUrl) return false;

  // XML NF-e/NFP-e sem legenda ou com nome .xml
  if (/^data:[^;]*(?:xml|text)[^;]*;base64,/i.test(mediaUrl) || /\.xml$/i.test(fileName)) {
    return true;
  }

  // Imagem de extrato/romaneio de laticínio, GTA, romaneio frigorífico, ticket de balança ou nota do produtor rural
  if (mediaUrl.startsWith('data:image/')) {
    const comb = normalizarTextoAgro(`${texto} ${fileName}`);
    if (
      /\b(laticinio|extrato.*leite|romaneio|nota.*produtor|nfp-?e|ccs|cbt|gta|guia.*transito|frigorifico|abate|balanca|ticket.*pesagem|umidade|impureza)\b/.test(
        comb
      )
    ) {
      return true;
    }
  }
  return false;
}

export function interpretarComandoAgroTexto(texto: string): IntencaoAgroWhatsApp {
  const limpo = String(texto || '').trim();
  const lower = limpo.toLowerCase();
  if (!limpo) return null;

  // Não conflita com obras de construção nem cotidiano doméstico (mercado, padaria, café da manhã)
  if (/(?<!m[aã]o\s+de\s+)\bobra\s+[a-z]|\b(cimento|pedreiro|reboco|alvenaria)\b/i.test(lower)) return null;
  if (ehMensagemDomesticaNaoAgro(limpo)) return null;

  const tNormLei = normalizarTextoAgro(limpo);
  const termosAgro =
    /\b(agro|fazenda|sitio|s[ií]tio|ch[aá]cara|lavoura|safra|safrinha|talh[aã]o|hectare|ha\b|soja|milho|trigo|feij[aã]o|algod[aã]o|arroz|caf[eé]|cana|pastagem|pasto|rebanho|gado|bois?|boi\s+gordo|arroba|bezerros?|bezerras?|vacas?|novilhas?|touros?|brinco|sisbov|gmd|pesagem|pesei|prenhez|inseminad\w*|leite|ordenha|ordenhadeira|latic[ií]nio|tanque\s+de\s+leite|ccs|cbt|mastite|iatf|aftosa|brucelose|verm[ií]fug\w*|su[ií]no|ovino|granja|frango|cooperativa|armaz[eé]m|silo|adubo|fertilizante|ureia|calc[aá]rio|semente|defensivo|herbicida|fungicida|inseticida|ra[cç][aã]o|sal\s+mineral|silagem|trator|colheitadeira|plantadeira|pulverizador|lcdpr|livro\s+caixa\s+(?:rural|do\s+produtor)|funrural|senar|arrendamento|parceria\s+rural|gta|nr-?31|in\s*76|in\s*77|barter|troca\s+de\s+(?:soja|milho|insumo)|nota\s+do\s+produtor|pronaf|pronamp|plano\s+safra|m[aã]o\s+de\s+obra\s+rural)(?![a-zà-ÿ])/i;

  // 0.0-A Ajuda / Menu completo Agro no WhatsApp
  if (
    (/\b(ajuda|comandos|menu|o que (?:voce|vc) faz|o que da pra fazer|como funciona)\b/.test(tNormLei) &&
      /\b(agro|fazenda|sitio|rebanho|gado|leite|safra|plantio|lcdpr|barter)\b/.test(tNormLei)) ||
    /^(?:ajuda agro|comandos agro|menu agro)$/.test(tNormLei)
  ) {
    return { kind: 'ajuda_agro', texto: limpo };
  }

  // 0.0-B Exportar / Enviar arquivos (.ZIP Contador, .TXT PVA LCDPR, .CSV LCDPR, .CSV Rebanho) no WhatsApp
  if (
    /\b(baixar|exportar|gerar\s+arquivo|manda(?:r)?|envia(?:r)?|me\s+manda|me\s+envia)\b/.test(tNormLei) &&
    (/\b(dossie|zip|contador|pva|txt|csv|planilha|inventario)\b/.test(tNormLei) ||
      /\b(baixar|exportar)\b.*\b(rebanho|lcdpr)\b/.test(tNormLei)) &&
    /\b(agro|lcdpr|contador|rebanho|inventario|livro caixa|fazenda|rural)\b/.test(tNormLei)
  ) {
    const mAno = limpo.match(/\b(20\d{2})\b/);
    const anoFiscal = mAno?.[1] || new Date().toISOString().slice(0, 4);
    const formato: 'dossie_zip' | 'lcdpr_txt' | 'lcdpr_csv' | 'rebanho_csv' = /\b(rebanho|inventario|animais)\b/.test(tNormLei)
      ? 'rebanho_csv'
      : /\b(dossie|zip|contador)\b/.test(tNormLei)
      ? 'dossie_zip'
      : /\b(csv|planilha|excel)\b/.test(tNormLei)
      ? 'lcdpr_csv'
      : 'lcdpr_txt';
    return { kind: 'exportar_agro_arquivo', formato, anoFiscal, texto: limpo };
  }

  // 0.0-C Cadastro de Fazenda / Propriedade Rural pelo WhatsApp
  const mCadProp = limpo.match(
    /^(?:quero\s+|pode\s+)?(?:cadastrar?|cadastrei|nov[ao]|criar?|registrar?|adicionar?)\s+(?:a\s+|o\s+|uma\s+|um\s+)?(?:fazenda|propriedade(?:\s+rural)?|s[ií]tio|ch[aá]cara|im[oó]vel\s+rural)\s+(.+)$/i
  );
  if (mCadProp && !/\b(como funciona|regra|lei|excluir|apagar)\b/.test(tNormLei)) {
    const resto = mCadProp[1].trim();
    const mMun = resto.match(/\bem\s+([A-ZÀ-ÿa-z][A-Za-zÀ-ÿ\s]{2,40}?)(?:\s+[-\/]?\s*\b([A-Za-z]{2})\b|\s+\d|\s+ie\b|\s+cib\b|\s+nirf\b|\s+parceria|\s+arrend|\s*$)/i);
    const mUfSolta = resto.match(/\b(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
    const mArea = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*(?:ha|hectares?)\b/i);
    const mIe = limpo.match(/\b(?:ie|inscricao\s*estadual|cad[-\s]*pro)\s*(?:n[°ºo.]?|:)?\s*([A-Za-z0-9./-]{4,25})/i);
    const mCib = limpo.match(/\b(?:cib|nirf)\s*(?:n[°ºo.]?|:)?\s*([A-Za-z0-9./-]{4,25})/i);
    const mPart = limpo.match(/\b(\d{1,3})\s*%/);
    const tipoContrato: PropriedadeAgroItem['tipoContrato'] = /\bparceria\b/.test(tNormLei)
      ? 'parceria'
      : /\barrend\w*\b/.test(tNormLei)
      ? 'arrendamento'
      : /\bcomodato\b/.test(tNormLei)
      ? 'comodato'
      : 'propria';
    const regimeFunrural: PropriedadeAgroItem['regimeFunrural'] = /\bfolha\b/.test(tNormLei)
      ? 'folha_pagamento'
      : /\bexporta\w*|imune\b/.test(tNormLei)
      ? 'exportacao_imune'
      : 'pf_comercializacao_1_5';
    const nomeRaw = resto
      .split(/\s+(?:em|com|no|na|\d+(?:[.,]\d+)?\s*(?:ha|hectares?)|ie|cib|nirf|parceria|arrend|comodato|funrural)\b/i)[0]
      .trim()
      .slice(0, 80);
    return {
      kind: 'cadastro_propriedade',
      nome: nomeRaw || 'Propriedade Rural',
      municipio: (mMun?.[1] || '').trim().slice(0, 60),
      uf: (mMun?.[2] || mUfSolta?.[1] || 'PR').toUpperCase().slice(0, 2),
      areaTotalHa: mArea ? parseValorAgro(mArea[1]) : 0,
      inscricaoEstadual: (mIe?.[1] || '').trim(),
      nirfCib: (mCib?.[1] || '').trim(),
      tipoContrato,
      participacaoPct: mPart ? Math.min(100, Math.max(1, parseInt(mPart[1], 10))) : 100,
      regimeFunrural,
      texto: limpo,
    };
  }

  // 0.0-D Cadastro manual de Safra / Talhão / Lote pelo WhatsApp
  const mCadSafra = limpo.match(
    /^(?:quero\s+|pode\s+)?(?:cadastrar?|cadastrei|nov[ao]|criar?|abrir?|registrar?)\s+(?:a\s+|o\s+|uma\s+|um\s+)?(safra|safrinha|talh[aã]o|lote\s+(?:de\s+)?(?:leite|gado(?:\s+de\s+leite)?|corte|lavoura))\s+(.+)$/i
  );
  if (mCadSafra && !/\b(como funciona|regra|lei|excluir|apagar)\b/.test(tNormLei)) {
    const resto = mCadSafra[2].trim();
    const mArea = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*(?:ha|hectares?)\b/i);
    const mOrc = limpo.match(/\b(?:orcamento|or[cç]amento)\s*(?:de\s*)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
    const mMeta = limpo.match(/\bmeta\s*(?:de\s*)?(\d+(?:[.,]\d+)?)\s*(?:sc|sacas?)/i);
    const mTalhao = limpo.match(/\b(talh[aã]o\s*[A-Za-z0-9_-]{1,20})/i);
    const mCult = limpo.match(/\b(soja|milho|trigo|feij[aã]o|arroz|algod[aã]o|caf[eé]|pastagem|cana|gado\s+de\s+leite|leite|gado(?:\s+de\s+corte)?)/i);
    const cultura = mCult
      ? /leite/i.test(mCult[1])
        ? 'Gado de Leite'
        : mCult[1].charAt(0).toUpperCase() + mCult[1].slice(1).toLowerCase()
      : 'Soja';
    const nomeSafra = resto
      .split(/\s+(?:\d+(?:[.,]\d+)?\s*(?:ha|hectares?)|or[cç]amento|meta|talh[aã]o|na\s+fazenda|em\s+)\b/i)[0]
      .trim()
      .slice(0, 80);
    return {
      kind: 'cadastro_safra',
      nome: nomeSafra || `${cultura} ${new Date().getFullYear()}`,
      culturaOuAtividade: cultura,
      talhaoOuLote: (mTalhao?.[1] || '').trim(),
      areaHa: mArea ? parseValorAgro(mArea[1]) : 0,
      orcamentoCusteio: mOrc ? parseValorAgro(mOrc[1]) : 0,
      metaProdutividadeSacasHa: mMeta ? parseValorAgro(mMeta[1]) : 0,
      texto: limpo,
    };
  }

  // 0.0-E Configuração Fiscal do Declarante LCDPR (CPF, nome, prejuízo anterior, Funrural padrão, contador automático)
  if (
    (/\b(configurar|salvar|definir|atualizar|meu|ativar|desativar)\b/.test(tNormLei) &&
      /\b(declarante|config(?:uracao)?\s+fiscal|prejuizo\s+(?:acumulado|anterior)\s*(?:rural)?|funrural\s+padrao|regime\s+(?:do\s+)?funrural|contador|envio\s+(?:mensal|automatico))\b/.test(
        tNormLei
      )) ||
    /\b(prejuizo\s+acumulado\s+(?:rural|anterior))\b/.test(tNormLei)
  ) {
    const mCpf = limpo.match(/\bcpf\s*(?:do\s+declarante\s*)?(?::)?\s*([\d.\-]{11,14})/i);
    const cpfDeclarante = (mCpf?.[1] || '').replace(/\D/g, '').slice(0, 11);
    const mNome = limpo.match(/\bdeclarante(?:\s+lcdpr)?\s+([A-ZÀ-ÿ][A-Za-zÀ-ÿ\s]{2,60}?)(?=\s+\bcpf\b|\s+preju[ií]zo|\s+funrural|\s+contador|\s+email|$)/i);
    const mPrej = limpo.match(/\bpreju[ií]zo(?:\s+acumulado)?(?:\s+rural)?(?:\s+anterior)?\s*(?:de\s*)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
    const mEmail = limpo.match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/);
    const mWhats = limpo.match(/\b(?:whatsapp|zap|celular|fone)\s*(?:(?:d[eo]\s+)?contador\s*)?(?::)?\s*((?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4})/i);
    let regimeFunruralPadrao: ConfigFiscalAgroItem['regimeFunruralPadrao'] | null = null;
    if (/\bfolha\b/.test(tNormLei)) regimeFunruralPadrao = 'folha_pagamento';
    else if (/\bexporta\w*|imune\b/.test(tNormLei)) regimeFunruralPadrao = 'exportacao_imune';
    else if (/\b(1[.,]5|comercializa\w*)\b/.test(tNormLei) && /\bfunrural\b/.test(tNormLei)) regimeFunruralPadrao = 'pf_comercializacao_1_5';

    const envioMensalAutomatico: boolean | null = /\b(desativar|parar|desligar)\b/.test(tNormLei)
      ? false
      : /\b(envio\s+(?:mensal|automatico)|automatico\s+mensal|ativar|todo\s+mes)\b/.test(tNormLei) || Boolean(mEmail)
      ? true
      : null;

    return {
      kind: 'config_fiscal_agro',
      cpfDeclarante,
      nomeDeclarante: (mNome?.[1] || '').trim(),
      prejuizoAcumuladoAnterior: mPrej ? parseValorAgro(mPrej[1]) : null,
      regimeFunruralPadrao,
      emailContador: mEmail?.[1]?.trim() || '',
      whatsappContador: mWhats ? mWhats[1].replace(/\D/g, '') : '',
      envioMensalAutomatico,
      texto: limpo,
    };
  }

  // 0.0-F Cadastro de Conta Bancária Rural (Registro 0050 LCDPR)
  if (
    /\b(cadastrar?|cadastrei|nova?|criar?|adicionar?)\b/.test(tNormLei) &&
    /\bconta(?:\s+bancaria)?\s+rural\b|\bconta\b.*\bag(?:encia)?\b.*\bconta\b/i.test(tNormLei)
  ) {
    const mAg = limpo.match(/\bag(?:encia|[êe]ncia)?\s*(?::|n[°ºo.]?)?\s*([0-9A-Za-z-]{2,12})/i);
    const mConta = limpo.match(/\bconta(?:\s+n[°ºo.]?)?\s*(?::)?\s*([0-9]{3,12}(?:-[0-9Xx])?)/i);
    const mBanco = limpo.match(/\b(banco do brasil|bb|sicoob|sicredi|cresol|bradesco|itau|ita[uú]|santander|caixa)\b/i);
    const mCpfCnpj = limpo.match(/\b(?:cpf|cnpj|titular)\s*(?::)?\s*([\d.\-\/]{11,18})/i);
    const bancoRaw = mBanco?.[1] || 'Banco Rural';
    const bNorm = normalizarTextoAgro(bancoRaw);
    const codMap: Record<string, string> = {
      'banco do brasil': '001',
      bb: '001',
      santander: '033',
      caixa: '104',
      cresol: '133',
      bradesco: '237',
      itau: '341',
      sicredi: '748',
      sicoob: '756',
    };
    const tipoConta: 'corrente' | 'poupanca' | 'rural' = /\bcorrente\b/.test(tNormLei)
      ? 'corrente'
      : /\bpoupanca\b/.test(tNormLei)
      ? 'poupanca'
      : 'rural';
    if (mConta?.[1]) {
      return {
        kind: 'cadastro_conta_agro',
        bancoNome: bancoRaw.toUpperCase() === 'BB' ? 'Banco do Brasil' : bancoRaw,
        bancoCodigo: codMap[bNorm] || '001',
        agencia: mAg?.[1] || '',
        numeroConta: mConta[1],
        tipoConta,
        titularCpfCnpj: (mCpfCnpj?.[1] || '').replace(/\D/g, '').slice(0, 14),
        texto: limpo,
      };
    }
  }

  // 0.0 Resumo / Inventário do Rebanho & Animais
  if (
    (/\b(como (?:ta|esta|anda)|resumo|saldo|inventario|quantas cabecas|quantos animais|ver)\b/.test(tNormLei) &&
      /\b(rebanho|animais|gado|bois|vacas|bezerros|novilhas)\b/.test(tNormLei) &&
      !/\b(leite|ccs|cbt|vacin\w*|carencia|gta|preco|cotacao)\b/.test(tNormLei)) ||
    /^(?:rebanho|meu rebanho|inventario do rebanho)$/.test(tNormLei)
  ) {
    return { kind: 'resumo_rebanho', texto: limpo };
  }

  // 0.0B Cadastro de Animal / Nascimento / Lote no Rebanho
  if (
    (/\b(cadastrei|cadastrar|novo|nova|nasceu|nascido|nascida|cria)\b/.test(tNormLei) &&
      /\b(vaca|vacas|boi|bois|bezerro|bezerra|novilha|novilho|touro|matriz|suino|ovino|rebanho|lote|animal|brinco)\b/.test(
        tNormLei
      ) &&
      !/\b(gastei|paguei|como funciona|regra|lei)\b/.test(tNormLei))
  ) {
    const ehNascimento = /\b(nasceu|nascido|nascida|cria)\b/.test(tNormLei);
    const mQtd = limpo.match(/\b(\d{1,4})\s*(?:cabecas?|cabe[cç]as|bois?|vacas?|novilhas?|bezerros?|bezerras?|garrotes?|su[ií]nos?|ovinos?)\b/i);
    const quantidadeCabecas = mQtd ? Math.max(1, parseInt(mQtd[1], 10)) : 1;
    const mBrinco = limpo.match(/\bbrinco\s*(?:n[°ºo.]?|#)?\s*([A-Za-z0-9_-]{1,20})/i);
    const mNomeVaca = limpo.match(/\b(?:vaca|novilha|touro|boi|bezerro|bezerra)\s+([A-ZÀ-ÿa-z][A-Za-zÀ-ÿ0-9_-]{1,22})/i);
    const mMae = limpo.match(/\b(?:da\s+vaca|m[aã]e)\s+([A-Za-zÀ-ÿ0-9_-]{1,25})/i);
    const mPeso = limpo.match(/\b(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:kg|kilos?)\b/i);
    const mPasto = limpo.match(/\b(?:no|na)\s+(pasto\s*\w*|piquete\s*\w*|lote\s*\w*)/i);
    const mVal = limpo.match(/(?:por|valor|custo)\s*(?:de\s*)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);

    const categoria = ehNascimento || /\bbezerro|bezerra\b/.test(tNormLei)
      ? 'bezerro'
      : /\bnovilha\b/.test(tNormLei)
      ? 'novilha'
      : /\btouro\b/.test(tNormLei)
      ? 'touro'
      : /\bboi|garrote|engorda\b/.test(tNormLei)
      ? 'boi_engorda'
      : /\bvaca\s+seca\b/.test(tNormLei)
      ? 'vaca_seca'
      : /\bvaca|lactacao|leite\b/.test(tNormLei)
      ? 'vaca_lactacao'
      : /\bsuino|ovino|matriz\b/.test(tNormLei)
      ? 'matriz'
      : 'lote_misto';

    const especie = /\bsuino\b/.test(tNormLei)
      ? 'suino'
      : /\bovino\b/.test(tNormLei)
      ? 'ovino'
      : categoria === 'boi_engorda' || /\bnelore|angus|corte\b/.test(tNormLei)
      ? 'bovino_corte'
      : 'bovino_leite';

    const textoSemMae = tNormLei.replace(/\b(?:d[ao]\s+vaca|mae)\s+[a-z0-9_-]+/g, ' ');
    const sexo: 'F' | 'M' =
      /\b(macho|boi|bezerro|touro|garrote)\b/.test(textoSemMae) &&
      !/\b(femea|vaca|novilha|bezerra)\b/.test(textoSemMae)
        ? 'M'
        : 'F';

    const racaM = limpo.match(/\b(holandesa|jersey|girolando|nelore|angus|brahman|senepol|tabapua|gir|guzera)\b/i);
    const brincoStr = mBrinco?.[1] || '';
    const nomeStr =
      mNomeVaca && !/^(nelore|holandesa|jersey|girolando|angus|macho|femea|em|com|da|de|no|na|brinco|peso|\d+)/i.test(mNomeVaca[1])
        ? mNomeVaca[1]
        : '';

    const mSisbov = limpo.match(/\bsisbov\s*(?:n[°ºo.]?|:)?\s*([A-Za-z0-9-]{4,25})/i);
    const mNasc = limpo.match(/\b(?:nascid[ao]\s*(?:em)?|nasc(?:imento)?)\s*(?::)?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
    const dataNascIso = mNasc ? `${mNasc[3]}-${mNasc[2]}-${mNasc[1]}` : '';

    return {
      kind: 'cadastro_animal',
      ehNascimento,
      brinco: brincoStr || (nomeStr ? '' : ehNascimento ? `CRIA-${Date.now().toString().slice(-4)}` : ''),
      nome: nomeStr || (ehNascimento ? 'Cria Recém-nascida' : quantidadeCabecas > 1 ? `Lote ${quantidadeCabecas} cab.` : 'Animal'),
      especie,
      categoria,
      raca: racaM?.[1] || '',
      sexo,
      quantidadeCabecas,
      pesoKg: mPeso ? parseValorAgro(mPeso[1]) : 0,
      maeBrinco: mMae?.[1] || '',
      sisbov: mSisbov?.[1] || '',
      dataNascimento: dataNascIso,
      pastoOuLote: mPasto?.[1] || '',
      valorAquisicao: mVal ? parseValorAgro(mVal[1]) : 0,
      texto: limpo,
    };
  }

  // 0.0C Pesagem de Animal / Lote (GMD & @)
  if (
    (/\b(pesei|pesagem|peso atual|pesou)\b/.test(tNormLei) &&
      /\b(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:kg|kilos?)\b/.test(tNormLei))
  ) {
    const mPeso = limpo.match(/\b(\d{2,4}(?:[.,]\d{1,2})?)\s*(?:kg|kilos?)\b/i);
    const mId =
      limpo.match(/\b((?:brinco|vaca|novilha|boi|lote)\s+[A-Za-zÀ-ÿ0-9_-]{1,25})/i) ||
      limpo.match(/\b(?:pesei|pesagem)\s+(?:d[ao]\s+)?([A-Za-zÀ-ÿ0-9_-]{2,20})/i);
    return {
      kind: 'pesagem_animal',
      identificacao: mId?.[1]?.trim() || 'Rebanho',
      pesoKg: mPeso ? parseValorAgro(mPeso[1]) : 0,
      texto: limpo,
    };
  }

  // 0.0D Prenhez / Inseminação com previsão automática de Secagem (223d) e Parto (283d)
  if (
    /\b(prenhez|prenha|prenhe|cobertura|inseminad\w*|iatf)\b/.test(tNormLei) &&
    /\b(vaca|novilha|brinco|mimosa|matriz|[0-9]{1,5})\b/.test(tNormLei) &&
    !/\b(como funciona|regra|lei)\b/.test(tNormLei)
  ) {
    const mId = limpo.match(/\b((?:vaca|novilha|brinco)\s+[A-Za-zÀ-ÿ0-9_-]{1,25})/i);
    const mData = limpo.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
    const dataCobertura = mData ? `${mData[3]}-${mData[2]}-${mData[1]}` : new Date().toISOString().slice(0, 10);
    const mTouro = limpo.match(/\b(?:touro|semen)\s+([A-Za-zÀ-ÿ0-9_-]{2,25})/i);
    return {
      kind: 'prenhez_animal',
      identificacao: mId?.[1]?.trim() || 'Vaca / Matriz',
      dataCobertura,
      paiOuTouro: mTouro?.[1] || '',
      texto: limpo,
    };
  }

  // 0.0E Baixa do Rebanho (Morte, Abate, Venda com GTA/LCDPR)
  if (
    (/\b(morreu|morte|perdi|perdemos|baixa|abate|abati|abatido)\b/.test(tNormLei) &&
      /\b(vaca|vacas|boi|bois|bezerro|bezerra|novilha|touro|brinco|cabeca|cabecas|rebanho)\b/.test(tNormLei)) ||
    (/\b(baixa)\b/.test(tNormLei) && /\b(vendid\w*|venda)\b/.test(tNormLei) && /\b(vaca|boi|brinco|lote|cabeca)\b/.test(tNormLei))
  ) {
    const situacao: 'vendido' | 'abatido' | 'morto' | 'transferido' = /\b(morreu|morte|perdi|perdemos)\b/.test(tNormLei)
      ? 'morto'
      : /\b(abate|abati|abatido)\b/.test(tNormLei)
      ? 'abatido'
      : 'vendido';
    const mQtd = limpo.match(/\b(\d{1,4})\s*(?:cabecas?|cabe[cç]as|bois?|vacas?|novilhas?|bezerros?|bezerras?)\b/i);
    const mId = limpo.match(/\b((?:brinco|vaca|novilha|boi|bezerro|lote)\s+[A-Za-zÀ-ÿ0-9_-]{1,25})/i);
    const mGta = limpo.match(/\bgta\s*(?:n[°ºo.]?|#)?\s*(\d{3,12})\b/i);
    const mVal = limpo.match(/(?:por|valor)\s*(?:de\s*)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
    return {
      kind: 'baixa_animal',
      identificacao: mId?.[1]?.trim() || 'Rebanho',
      situacao,
      quantidadeBaixa: mQtd ? Math.max(1, parseInt(mQtd[1], 10)) : 1,
      valorVenda: mVal ? parseValorAgro(mVal[1]) : 0,
      numeroGta: mGta?.[1] || '',
      texto: limpo,
    };
  }

  // 0.0F Editar / Atualizar ficha de Animal no Rebanho (Secar vaca, voltar lactação, SISBOV, pasto/piquete, data nascimento, touro)
  if (
    (/\b(secar|secagem\s+d[ao]|voltar\s+.*lactacao|entrou\s+em\s+lactacao|atualizar|editar|mudar|mover|transferir)\b/.test(tNormLei) &&
      /\b(vaca|novilha|boi|bezerro|bezerra|touro|brinco|lote|animal)\b/.test(tNormLei) &&
      !/\b(gastei|paguei|comprei|vendi|como funciona|regra|lei|excluir|apagar)\b/.test(tNormLei))
  ) {
    const mId = limpo.match(/\b((?:vaca|novilha|boi|bezerro|bezerra|touro|brinco|lote|animal)\s+[A-Za-zÀ-ÿ0-9_-]{1,25})/i);
    const novaSituacao: 'ativo' | 'secagem' | undefined = /\bsecar\b/.test(tNormLei)
      ? 'secagem'
      : /\b(lactacao|voltar\s+.*lactacao|parida)\b/.test(tNormLei)
      ? 'ativo'
      : undefined;
    const mSisbov = limpo.match(/\bsisbov\s*(?:n[°ºo.]?|:|para)?\s*([A-Za-z0-9-]{4,25})/i);
    const mPasto = limpo.match(/\b(?:para|p\/|pro|pra|no|na)\s+(?:o\s+|a\s+)?((?:pasto|piquete|lote|curral)\s*[A-Za-zÀ-ÿ0-9_-]*)/i);
    const mNasc = limpo.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
    const mTouro = limpo.match(/\b(?:touro|pai|semen)\s+(?:para\s+)?([A-Za-zÀ-ÿ0-9_-]{2,25})/i);

    if (mId && (novaSituacao || mSisbov || mPasto || mNasc || mTouro)) {
      return {
        kind: 'editar_animal_rebanho',
        identificacao: mId[1].trim(),
        novaSituacao,
        sisbov: mSisbov?.[1] || undefined,
        pastoOuLote: mPasto?.[1]?.trim() || undefined,
        dataNascimento: mNasc ? `${mNasc[3]}-${mNasc[2]}-${mNasc[1]}` : undefined,
        paiOuTouro: mTouro?.[1] || undefined,
        texto: limpo,
      };
    }
  }

  // 0.0G Ações Operacionais Agro (Entrega Barter, Quitar/Pagar Crédito Rural, Liberar Carência, Complementar CPF/NF do Lançamento, Excluir Registro Agro)
  // 1) Entrega de Barter
  if (/\b(entreguei|baixar\s+barter|entrega\s+(?:de\s+)?barter)\b/.test(tNormLei) && /\bbarter\b/.test(tNormLei)) {
    const mQtd = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*(?:sc|sacas?)\b/i);
    const mAlvo = limpo.match(/\bbarter\s+(?:da|do|de|na|no|com)?\s*([A-Za-zÀ-ÿ0-9\s-]{2,40})/i);
    return {
      kind: 'acao_agro_registro',
      acao: 'entrega_barter',
      alvoTexto: (mAlvo?.[1] || '').trim(),
      quantidade: mQtd ? parseValorAgro(mQtd[1]) : 0,
      texto: limpo,
    };
  }

  // 2) Quitar / pagar parcela de Crédito Rural
  if (
    /\b(quitar|quitei|paguei\s+.*parcela|baixar\s+(?:o\s+)?(?:pronaf|pronamp|credito))\b/.test(tNormLei) &&
    /\b(pronaf|pronamp|credito rural|financiamento rural|cedula rural)\b/.test(tNormLei)
  ) {
    const mQtd = limpo.match(/\b(\d{1,3})\s*parcelas?\b/i);
    return {
      kind: 'acao_agro_registro',
      acao: 'quitar_credito',
      alvoTexto: limpo,
      quantidade: /\b(quitar|quitei)\b/.test(tNormLei) ? 9999 : mQtd ? parseInt(mQtd[1], 10) : 1,
      texto: limpo,
    };
  }

  // 3) Liberar carência / concluir evento do rebanho
  if (
    /\b(liberar|liberei|concluir|encerrar|finalizar)\b/.test(tNormLei) &&
    /\b(carencia|antibiotico|tratamento|mastite)\b/.test(tNormLei)
  ) {
    const mId = limpo.match(/\b((?:vaca|novilha|brinco|lote)\s+[A-Za-zÀ-ÿ0-9_-]{1,25})/i);
    return {
      kind: 'acao_agro_registro',
      acao: 'liberar_carencia',
      alvoTexto: mId?.[1]?.trim() || limpo,
      texto: limpo,
    };
  }

  // 4) Informar / completar CPF/CNPJ ou nº NF no último lançamento agro / LCDPR
  if (
    /\b(informar|completar|adicionar|atualizar|colocar)\b/.test(tNormLei) &&
    /\b(cpf|cnpj|nf|nota|nfp-?e?)\b/.test(tNormLei) &&
    /\b(lancamento|lcdpr|agro|ultimo)\b/.test(tNormLei)
  ) {
    const mDocNum = limpo.match(/\b(?:nf-?e?|nfp-?e?|nota)\s*(?:n[°ºo.]?|#|:)?\s*(\d{2,10})/i);
    const mCpfCnpj = limpo.match(/\b(?:cpf|cnpj)\s*(?::)?\s*([\d.\-\/]{11,18})/i);
    if (mDocNum || mCpfCnpj) {
      return {
        kind: 'acao_agro_registro',
        acao: 'completar_fiscal_lancamento',
        alvoTexto: 'ultimo',
        cpfCnpj: (mCpfCnpj?.[1] || '').replace(/\D/g, ''),
        numeroDoc: mDocNum?.[1] || '',
        texto: limpo,
      };
    }
  }

  // 5) Excluir / apagar registro agro pelo WhatsApp
  if (
    /\b(excluir|exclui|exclua|apagar|apague|remover|remova|deletar)\b/.test(tNormLei) &&
    /\b(agro|lcdpr|animal|vaca|boi|brinco|pesagem|leite|ordenha|barter|safra|fazenda|propriedade|credito|pronaf|pronamp|conta rural|carencia|rebanho)\b/.test(tNormLei)
  ) {
    const tabelaAlvo:
      | 'animal'
      | 'pesagem'
      | 'leite'
      | 'barter'
      | 'safra'
      | 'propriedade'
      | 'credito'
      | 'conta'
      | 'evento_rebanho'
      | 'lancamento' = /\bpesagem\b/.test(tNormLei)
      ? 'pesagem'
      : /\b(animal|vaca|boi|brinco|novilha|bezerro|touro)\b/.test(tNormLei)
      ? 'animal'
      : /\b(leite|ordenha)\b/.test(tNormLei)
      ? 'leite'
      : /\bbarter\b/.test(tNormLei)
      ? 'barter'
      : /\b(safra|talhao)\b/.test(tNormLei)
      ? 'safra'
      : /\b(fazenda|propriedade|sitio)\b/.test(tNormLei)
      ? 'propriedade'
      : /\b(credito|pronaf|pronamp)\b/.test(tNormLei)
      ? 'credito'
      : /\bconta\b/.test(tNormLei)
      ? 'conta'
      : /\b(carencia|antibiotico|evento)\b/.test(tNormLei)
      ? 'evento_rebanho'
      : 'lancamento';

    const mId =
      limpo.match(/\b((?:brinco|vaca|novilha|boi|barter|safra|fazenda|propriedade|pronaf|pronamp)\s+[A-Za-zÀ-ÿ0-9_-]{1,35})/i) ||
      limpo.match(/\b(?:animal)\s+(?!brinco\b|vaca\b|boi\b)([A-Za-zÀ-ÿ0-9_-]{1,35})/i);
    return {
      kind: 'acao_agro_registro',
      acao: 'excluir_registro',
      tabelaAlvo,
      alvoTexto: mId?.[1]?.trim() || 'ultimo',
      texto: limpo,
    };
  }

  // 0.1 Converter arrendamento recebido para Carnê-Leão / fora do LCDPR
  if (
    /\barrendamento\b/.test(tNormLei) &&
    /\b(mover|tirar|transferir|separar|marcar|passar|corrigir)\b/.test(tNormLei) &&
    /\b(carne[\s-]*leao|aluguel|fora do lcdpr|nao dedutivel)\b/.test(tNormLei)
  ) {
    return { kind: 'mover_arrendamento_carne_leao', texto: limpo };
  }

  // 0.2 Controle individual de rebanho: carência de antibiótico no leite (IN MAPA 77), secagem, parto previsto ou GTA
  if (
    !/\b(gastei|paguei|comprei|vendi|recebi|como funciona|regra|lei|qual)\b/.test(tNormLei) &&
    (/\b(carencia|antibiotico|em tratamento)\b/.test(tNormLei) &&
      /\b(vacas?|leite|gado|novilhas?|mastite|brinco|ordenha|rebanho)\b/.test(tNormLei) ||
      /\bgta\s*(?:n[o°º.]?|#)?\s*\d{3,12}\b/.test(tNormLei) ||
      (/\b(parto previsto|previsao de parto)\b/.test(tNormLei) && /\b(vaca|novilha|brinco|rebanho)\b/.test(tNormLei)))
  ) {
    const mDias = limpo.match(/\b(\d{1,3})\s*dias?\b/i);
    const mGta = limpo.match(/\bgta\s*(?:n[°ºo.]?|#)?\s*(\d{3,12})\b/i);
    const mAnimal =
      limpo.match(/\b((?:vaca|novilha|brinco|lote)\s+[A-Za-zÀ-ÿ0-9_-]{1,25}(?:\s+[A-Za-zÀ-ÿ0-9_-]{1,15})?)/i) ||
      limpo.match(/\b(\d{1,5})\s+(?:em|com)\s+(?:antibiotico|mastite|carencia)/i);
    const tipoEvento: EventoRebanhoItem['tipoEvento'] = mGta
      ? 'gta_movimentacao'
      : /\b(secagem|sequei)\b/.test(tNormLei)
      ? 'secagem'
      : /\b(parto previsto|previsao de parto)\b/.test(tNormLei)
      ? 'parto_previsto'
      : 'antibiotico_carencia';

    return {
      kind: 'evento_rebanho',
      tipoEvento,
      identificacaoAnimal: mAnimal?.[1]?.trim() || (mGta ? `GTA ${mGta[1]}` : 'Lote / Vaca'),
      diasCarencia: mDias ? parseInt(mDias[1], 10) : tipoEvento === 'antibiotico_carencia' ? 4 : 0,
      numeroGta: mGta?.[1] || '',
      texto: limpo,
    };
  }

  // 0.3 Dúvida ou auditoria sobre Lei do Agro (LCDPR, Funrural, Regime de Caixa, Arrendamento, IN 76/77, Defensivos, GTA, NR-31)
  if (
    termosAgro.test(lower) &&
    /\b(lei|legislacao|regra|regras|obrigatori\w*|limite|teto|aliquota|porcentagem|como funciona|pode deduzir|entra no lcdpr|regime de caixa|conformidade|auditoria|base legal|senar|funrural|gta|nr 31|nr-31|in 76|in 77|8\.?023|1\.?848)\b/.test(
      tNormLei
    ) &&
    !/\b(gastei|paguei|comprei|vendi|recebi|entreguei|ordenh|abastec)\b/.test(tNormLei)
  ) {
    const tema = /\b(funrural|senar|13\.?606|8\.?212)\b/.test(tNormLei)
      ? 'funrural'
      : /\b(leite|ccs|cbt|in 76|in 77|carencia|antibiotico)\b/.test(tNormLei)
      ? 'leite'
      : /\b(arrendamento|parceria)\b/.test(tNormLei)
      ? 'arrendamento'
      : /\b(defensiv\w*|agrotoxico|receituario|nr 31|nr-31|safrista|e?social)\b/.test(tNormLei)
      ? 'campo_defensivos'
      : /\b(gta|aftosa|brucelose)\b/.test(tNormLei)
      ? 'sanidade_gta'
      : /\b(auditoria|conformidade|pendencia)\b/.test(tNormLei)
      ? 'auditoria'
      : 'lcdpr';
    return { kind: 'duvida_lei_agro', tema, texto: limpo };
  }

  // 0.4 Janela climática & pulverização na fazenda ("Posso pulverizar hoje?", "Janela de pulverização", "Vai chover na fazenda?")
  if (
    (/\bpulveriz\w*|janela\s+(?:de\s+)?(?:pulveriz\w*|aplicac\w*)|deriva\b/.test(tNormLei) &&
      !/\b(apliquei|pulverizei|gastei|paguei|comprei)\b/.test(tNormLei)) ||
    (/\b(clima|tempo|chuva|vai chover|vento)\b/.test(tNormLei) &&
      /\b(fazenda|sitio|lavoura|soja|milho|plantio|defensivo|campo)\b/.test(tNormLei) &&
      !/\b(gastei|paguei|comprei|vendi)\b/.test(tNormLei))
  ) {
    return {
      kind: 'clima_agro',
      focoPulverizacao: /\b(pulveriz\w*|deriva|defensiv\w*|herbicida|fungicida|inseticida)\b/.test(tNormLei),
      texto: limpo,
    };
  }

  // 0.5 Crédito Rural / Plano Safra / PRONAF / PRONAMP / Cédula Rural
  if (
    /\b(pronaf|pronamp|custeio bancario|credito rural|plano safra|cedula rural|financiei.*(?:trator|colheitadeira|plantadeira|maquina)|financiamento rural)\b/.test(
      tNormLei
    )
  ) {
    const consulta =
      /\b(como (?:ta|esta|anda)|resumo|saldo|ver|quais|tenho|meu credito)\b/.test(tNormLei) &&
      !/\b(\d{3,}|mil)\b/.test(tNormLei);
    const valBruto = extrairNumeroValor(
      limpo
        .replace(/\b\d+(?:[.,]\d+)?\s*%/g, ' ')
        .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    );
    const mJuros = limpo.match(/\b(\d+(?:[.,]\d+)?)\s*%\s*(?:a\.?a\.?|ao\s+ano|de\s+juros)?/i);
    const mVenc = limpo.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
    const dataVencimento = mVenc ? `${mVenc[3]}-${mVenc[2]}-${mVenc[1]}` : '';
    const mBanco = limpo.match(
      /\b(banco do brasil|bb|sicoob|sicredi|cresol|bradesco|itau|ita[uú]|santander|caixa|rabobank)\b/i
    );
    const linha = /\bpronaf\b/i.test(limpo)
      ? 'PRONAF'
      : /\bpronamp\b/i.test(limpo)
      ? 'PRONAMP'
      : /\bmoderfrota|maquina|trator|colheitadeira\b/i.test(tNormLei)
      ? 'Moderfrota / Investimento'
      : 'Custeio Rural';
    const finalidade: CreditoRuralItem['finalidade'] = /\b(trator|colheitadeira|plantadeira|maquina|investimento)\b/.test(
      tNormLei
    )
      ? 'investimento'
      : /\bcomercializacao\b/.test(tNormLei)
      ? 'comercializacao'
      : 'custeio';

    return {
      kind: 'credito_rural',
      operacao: consulta || valBruto <= 0 ? 'consulta' : 'registrar',
      finalidade,
      linhaCredito: linha,
      banco: mBanco ? mBanco[1].toUpperCase() : 'Banco / Cooperativa',
      valorPrincipal: Math.round(Math.max(0, valBruto) * 100) / 100,
      taxaJurosAa: mJuros ? parseValorAgro(mJuros[1]) : 0,
      dataVencimento,
      texto: limpo,
    };
  }

  // 1. Simulação rápida de margem ou cotação ao vivo de commodities agro
  const mSim = limpo.match(
    /\b(\d+(?:[.,]\d+)?)\s*ha\b.*?\b(\d+(?:[.,]\d+)?)\s*(?:sc|sacas?)(?:\/ha)?\b.*?(?:r\$\s*|a\s+)(\d+(?:[.,]\d+)?)/i
  );
  if (mSim && termosAgro.test(lower)) {
    const mCusto = limpo.match(/\bcusto\s*(?:de)?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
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

  const tNormPre = normalizarTextoAgro(limpo);

  // 3.1 Produção de Leite — Resumo / Custo por Litro / Média por Vaca
  if (
    (/\b(resumo|como (?:ta|esta|anda)|media|custo|quanto custa|lucro|margem|producao|resultado)\b/.test(tNormPre) &&
      /\b(leite|ordenha|vacas em lactacao)\b/.test(tNormPre) &&
      !/\b\d+(?:[.,]\d+)?\s*(?:l|lt|lts|litros?)\b/.test(tNormPre)) ||
    /^(?:leite|resumo do leite|producao de leite)$/.test(tNormPre)
  ) {
    return { kind: 'resumo_leite', texto: limpo };
  }

  // 3.2 Produção de Leite — Qualidade (CCS / CBT / Gordura / Proteína)
  if (/\b(ccs|cbt)\b/.test(tNormPre)) {
    const parseContagem = (rotulo: 'ccs' | 'cbt') => {
      const m = limpo.match(new RegExp(`\\b${rotulo}\\s*[:=]?\\s*(\\d+(?:[.,]\\d+)?)\\s*(mil|k)?`, 'i'));
      if (!m) return 0;
      const base = parseValorAgro(m[1]);
      return m[2] ? Math.round(base * 1000) : base < 1500 ? Math.round(base * 1000) : Math.round(base);
    };
    const mGord = limpo.match(/\bgordura\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*%?/i);
    const mProt = limpo.match(/\bprote[ií]na\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*%?/i);
    return {
      kind: 'qualidade_leite',
      ccs: parseContagem('ccs'),
      cbt: parseContagem('cbt'),
      gorduraPct: mGord ? parseValorAgro(mGord[1]) : 0,
      proteinaPct: mProt ? parseValorAgro(mProt[1]) : 0,
      texto: limpo,
    };
  }

  // 3.3 Produção de Leite — Ordenha Diária / Manhã+Tarde / Entrega no Laticínio
  const mDuplaLeite = tNormPre.match(
    /\b(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litros?)?\s*(?:de|na|pela)?\s*manha.*?\b(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litros?)?\s*(?:de|a|na|pela)?\s*tarde\b/
  );
  if (
    /\b(leite|ordenha)\b/.test(tNormPre) &&
    (mDuplaLeite || /\b\d+(?:[.,]\d+)?\s*(?:l|lt|lts|litros?)\b/.test(tNormPre))
  ) {
    const matchesLitros = Array.from(limpo.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litros?)\b/gi));
    const litros = mDuplaLeite
      ? Math.round((parseValorAgro(mDuplaLeite[1]) + parseValorAgro(mDuplaLeite[2])) * 100) / 100
      : Math.round(matchesLitros.reduce((acc, m) => acc + parseValorAgro(m[1]), 0) * 100) / 100;
    if (litros > 0) {
      const mVacas = limpo.match(/\b(\d{1,4})\s*vacas?\b/i);
      const vacasLactacao = mVacas ? parseInt(mVacas[1], 10) : 0;
      const periodo: 'dia' | 'manha' | 'tarde' =
        matchesLitros.length >= 2 || (/\bmanha\b/.test(tNormPre) && /\btarde\b/.test(tNormPre))
          ? 'dia'
          : /\bmanha\b/.test(tNormPre)
          ? 'manha'
          : /\btarde\b/.test(tNormPre)
          ? 'tarde'
          : 'dia';
      const ehEntrega = /\b(entreguei|entrega|laticinio|cooperativa|vendi|recebi)\b/.test(tNormPre);
      const mPreco = limpo.match(/(?:\ba|\bpor)\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\b/i);
      const precoLitro = mPreco && parseValorAgro(mPreco[1]) <= 30 ? parseValorAgro(mPreco[1]) : 0;
      const mLat = limpo.match(/\b(?:n[ao]|d[ao]|pela|pro)\s+([A-ZÀ-ÿa-z0-9\s]{3,35}?)(?:\s+(?:a\s+\d|r\$|com|$))/i);
      const semLitrosEVacas = limpo
        .replace(/\b\d+(?:[.,]\d+)?\s*(?:l|lt|lts|litros?)\b/gi, ' ')
        .replace(/\b\d{1,4}\s*vacas?\b/gi, ' ');
      const valExplicito = Math.round(extrairNumeroValor(semLitrosEVacas) * 100) / 100;
      const valorVenda =
        ehEntrega && precoLitro > 0
          ? Math.round(litros * precoLitro * 100) / 100
          : ehEntrega && valExplicito > 30
          ? valExplicito
          : 0;
      const precoFinal = precoLitro > 0 ? precoLitro : valorVenda > 0 ? Math.round((valorVenda / litros) * 100) / 100 : 0;

      return {
        kind: 'ordenha_leite',
        litros,
        vacasLactacao,
        periodo,
        precoLitro: precoFinal,
        valorVenda,
        laticinio: mLat?.[1]?.trim() || '',
        ehEntrega,
        texto: limpo,
      };
    }
  }

  const numeroDoc = extrairDocFiscalNoTexto(limpo);
  const { quantidade, unidade } = extrairQuantidadeEUnidadeAgro(limpo);

  // Pergunta ("quanto rende 600 sacas?") e negação ("não vendi 600 sacas") não viram lançamento
  const naoLancar = mensagemNaoEhLancamento(limpo);

  // 4. Venda / Receita Rural ("Vendi 600 sacas de soja a 128 reais na Coasul" / "Recebi 42000 de venda de leite")
  if (!naoLancar && /\b(vendi|venda|entreguei|recebi|faturei|liquidei)\b/i.test(lower)) {
    // Detecta "600 sacas a 128" ou "300 sacas a 1450" -> usa + em (?:\.\d{3})+ para não truncar 1450 em 145!
    const mPorUnid = limpo.match(/(?:\ba|\bpor|\bcada)\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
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
    /\b(plantio|plantando|plantei|plantamos|semeadura|semeando|semeamos|dessec\w*|preparo d[eo] solo|calcario|calagem|gradagem|emergencia|emergiu|germinacao|nasceu|nascendo|brotou|cobertura|capina|herbicida|fungicida|inseticida|pulveriz\w*|floracao|enchimento|pre colheita|pre-colheita|colhendo|colheita|mastite|vacin\w*|aftosa|brucelose|vermifug\w*|inseminac\w*|iatf|secagem|toque|ultrassom|diario de campo|etapa d[ao] (?:plantio|safra|lote)|passo d[ao] agro)\b/.test(
      tNorm
    );

  // 4.5 Consulta de andamento / etapas do plantio ("Como está o plantio?", "Em que etapa está a safra?", "Diário de campo")
  if (
    (/\b(como (?:ta|esta|anda)|status|andamento|resumo|progresso|em que (?:etapa|passo|fase)|quais (?:etapas|passos)|diario de campo)\b/.test(
      tNorm
    ) &&
      /\b(plantio|lavoura|talhao|campo|etapas?|passos?|ciclo|colheita|emergencia|safra|rebanho|lote|vacas?)\b/.test(tNorm) &&
      !/\b(lcdpr|livro caixa|gastei|custeio|lucro|orcamento|leite)\b/.test(tNorm)) ||
    /^(?:plantio|diario de campo|etapas? d[ao] (?:plantio|safra))$/.test(tNorm)
  ) {
    return { kind: 'status_plantio', texto: limpo };
  }

  // 4.6 Atualização de passo / etapa do plantio ou lote ("Comecei o plantio da soja", "Vacinei as vacas contra aftosa 100%")
  const acaoCampo =
    /\b(comecei|iniciei|terminei|conclui|finalizei|acabei|plantei|plantando|plantamos|semeando|semeamos|apliquei|passei|pulverizei|emergiu|nasceu|nascendo|germinou|brotou|colhendo|fiz|testei|vacinei|vermifuguei|inseminei|sequei|pariu|avanca(?:r)?|atualiza(?:r)?)\b/.test(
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
    /\b(gastei|paguei|comprei|lan[cç]a(?:r)?|anota(?:r)?|nota\s+fiscal|nf-?e?|custeio|investimento|adubo|ureia|calc[aá]rio|semente|defensivo|herbicida|fungicida|ra[cç][aã]o|sal\s+mineral|silagem|vacina|veterin[aá]ri\w*|diesel|arrendamento|trator|frete|armazenagem|m[aã]o\s+de\s+obra)\b/i.test(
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

// ============================================================
// ORÇAMENTOS DE PRODUTOS / INSUMOS AGRO (COMPARTILHÁVEIS)
// ============================================================

export interface ItemOrcamentoAgro {
  produto: string;
  categoria: string;
  quantidade: number;
  unidade: string;
  valorUnitario: number;
  subtotal: number;
  fornecedor: string;
}

export interface OrcamentoProdutosAgroItem {
  id: string;
  propriedadeId: string;
  safraId: string;
  titulo: string;
  categoria: string;
  destinatarioNome: string;
  destinatarioTelefone: string;
  alvoTipo: 'cliente' | 'conjuge' | 'equipe';
  itens: ItemOrcamentoAgro[];
  valorTotal: number;
  validade: string;
  observacoes: string;
  status: 'rascunho' | 'enviado' | 'aprovado' | 'revisao';
  createdAt: string;
}

export function normalizarItensOrcamentoAgro(raw: unknown): ItemOrcamentoAgro[] {
  if (!Array.isArray(raw)) return [];
  const out: ItemOrcamentoAgro[] = [];
  for (const r of raw) {
    const produto = String((r as any)?.produto || '').trim().slice(0, 120);
    if (!produto) continue;
    const quantidade = Math.max(0, Number((r as any)?.quantidade || 0));
    const valorUnitario = Math.max(0, Number((r as any)?.valorUnitario || 0));
    const subtotalRaw = Number((r as any)?.subtotal);
    const subtotal =
      Number.isFinite(subtotalRaw) && subtotalRaw >= 0 && (valorUnitario === 0 || quantidade === 0)
        ? Math.round(subtotalRaw * 100) / 100
        : Math.round(quantidade * valorUnitario * 100) / 100;
    out.push({
      produto,
      categoria: String((r as any)?.categoria || 'Insumos').trim().slice(0, 50) || 'Insumos',
      quantidade: quantidade || 1,
      unidade: String((r as any)?.unidade || 'un').trim().slice(0, 20) || 'un',
      valorUnitario: Math.round(valorUnitario * 100) / 100,
      subtotal,
      fornecedor: String((r as any)?.fornecedor || '').trim().slice(0, 80),
    });
  }
  return out;
}

export function calcularTotalOrcamentoAgro(itens: ItemOrcamentoAgro[]): number {
  const soma = (itens || []).reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0);
  return Math.round(soma * 100) / 100;
}

export function montarMensagemOrcamentoAgroWhatsApp(p: {
  titulo: string;
  destinatarioNome?: string;
  fazendaNome?: string;
  safraNome?: string;
  itens: ItemOrcamentoAgro[];
  valorTotal: number;
  validade?: string;
  linkPublico?: string;
}): string {
  const linhasItens = p.itens.slice(0, 25).map(
    (it) =>
      `• *${it.produto}* — ${it.quantidade} ${it.unidade} × ${formatarMoedaAgro(it.valorUnitario)} = *${formatarMoedaAgro(it.subtotal)}*${it.fornecedor ? ` _(${it.fornecedor})_` : ''}`
  );
  return [
    `🌱 *Orçamento de Produtos / Insumos Agro*`,
    p.destinatarioNome ? `Para: *${p.destinatarioNome}*` : '',
    `*Descrição:* ${p.titulo}`,
    p.fazendaNome ? `*Propriedade:* ${p.fazendaNome}` : '',
    p.safraNome ? `*Safra / Lote:* ${p.safraNome}` : '',
    ``,
    ...linhasItens,
    ``,
    `💰 *Total Geral:* ${formatarMoedaAgro(p.valorTotal)}`,
    p.validade ? `📅 *Validade:* ${p.validade}` : '',
    p.linkPublico ? `\n🔗 *Acompanhar e aprovar online:* ${p.linkPublico}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
