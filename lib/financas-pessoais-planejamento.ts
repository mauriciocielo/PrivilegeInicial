/**
 * Motor puro de Planejamento Financeiro 360° do Privilege Léo:
 * 1. Projeção de Fluxo de Caixa 12 Meses
 * 2. Diagnóstico Orçamentário 50 / 30 / 20
 * 3. Simulador de Quitação de Dívidas (Avalanche vs Bola de Neve)
 * 4. Simulador FIRE / Independência Financeira
 *
 * Funções determinísticas sem dependência direta de banco para reuso idêntico
 * entre APIs Web, Cockpit Private Banking e respostas instantâneas no WhatsApp.
 */

export interface RecorrenciaPlanejamento {
  tipo: 'receita' | 'despesa';
  valor: number;
  descricao: string;
  categoria?: string;
  diaVencimento?: number;
}

export interface LancamentoFuturoPlanejamento {
  tipo: 'receita' | 'despesa';
  valor: number;
  data: string; // YYYY-MM-DD
  status?: string;
  descricao?: string;
  categoria?: string;
}

export interface DividaPlanejamento {
  id: string;
  credor: string;
  tipo?: string;
  saldoDevedor: number;
  taxaJurosMensal: number; // Ex.: 2.5 => 2.5% a.m.
  valorParcela: number;
  parcelasRestantes?: number;
}

export interface MesProjetado12m {
  mes: string; // YYYY-MM
  label: string; // Ex.: Dez/26
  receitasPrevistas: number;
  despesasFixas: number;
  despesasAgendadas: number;
  parcelasDividas: number;
  despesasTotais: number;
  saldoMes: number;
  saldoAcumulado: number;
  alertaNegativo: boolean;
}

export interface ResultadoProjecao12m {
  saldoInicial: number;
  saldoFinal12m: number;
  mediaSaldoMensal: number;
  mesesNegativos: number;
  piorMes: { mes: string; label: string; saldoAcumulado: number } | null;
  melhorMes: { mes: string; label: string; saldoAcumulado: number } | null;
  reservaSugerida6Meses: number;
  meses: MesProjetado12m[];
}

export interface Bucket503020 {
  chave: 'necessidades' | 'desejos' | 'investimentos';
  titulo: string;
  metaPct: number;
  valor: number;
  pctRenda: number;
  desvioPct: number;
  status: 'saudavel' | 'atencao' | 'critico';
  topCategorias: Array<{ categoria: string; valor: number }>;
}

export interface ResultadoRegra503020 {
  rendaConsiderada: number;
  totalGasto: number;
  saldoNaoAlocado: number;
  taxaPoupancaReal: number;
  buckets: Bucket503020[];
  recomendacoes: string[];
}

export interface OrdemQuitacaoItem {
  id: string;
  credor: string;
  mesQuitacao: number;
  jurosPagos: number;
  saldoInicial: number;
  taxaJurosMensal: number;
}

export interface EstrategiaQuitacaoResumo {
  nome: 'avalanche' | 'bola_de_neve';
  titulo: string;
  subtitulo: string;
  mesesParaQuitar: number;
  dataEstimadaQuitacao: string; // YYYY-MM
  jurosTotais: number;
  totalPago: number;
  jurosEconomizadosVsMinimo: number;
  mesesAntecipadosVsMinimo: number;
  primeiraPrioridade: { credor: string; taxaJurosMensal: number; saldoDevedor: number } | null;
  ordemQuitacao: OrdemQuitacaoItem[];
  timeline: Array<{ mesIndex: number; mes: string; saldoRestante: number }>;
}

export interface ResultadoSimulacaoDividas {
  totalSaldoDevedor: number;
  totalParcelaMensalAtual: number;
  taxaMediaPonderadaMensal: number;
  aporteExtraMensal: number;
  estrategiaRecomendada: 'avalanche' | 'bola_de_neve';
  cenarioMinimo: { mesesParaQuitar: number; jurosTotais: number };
  avalanche: EstrategiaQuitacaoResumo;
  bolaDeNeve: EstrategiaQuitacaoResumo;
}

export interface ResultadoFire {
  patrimonioInvestido: number;
  gastoMensalAlvo: number;
  aporteMensal: number;
  taxaJurosRealAnual: number;
  taxaRetiradaSeguraAnual: number;
  numeroLiberdade: number;
  progressoPct: number;
  rendaPassivaMensalAtual: number;
  mesesParaFire: number | null;
  anosParaFire: number | null;
  anoEstimado: number | null;
  marcos: {
    reserva6Meses: number;
    coastFire25Pct: number;
    metade50Pct: number;
    liberdade100Pct: number;
  };
  projecaoAnual: Array<{
    anoOffset: number;
    anoCalendario: number;
    patrimonioProjetado: number;
    metaFire: number;
  }>;
}

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function fmtBRL(valor: number): string {
  return (Number(valor) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function parseMesBase(mesBase?: string): { ano: number; mesZeroBased: number } {
  if (mesBase && /^\d{4}-\d{2}$/.test(mesBase)) {
    const [a, m] = mesBase.split('-').map(Number);
    return { ano: a, mesZeroBased: Math.max(0, Math.min(11, m - 1)) };
  }
  const now = new Date();
  return { ano: now.getUTCFullYear(), mesZeroBased: now.getUTCMonth() };
}

function somarMeses(ano: number, mesZeroBased: number, offset: number): { ym: string; label: string; ano: number } {
  const d = new Date(Date.UTC(ano, mesZeroBased + offset, 1));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
  const label = `${MESES_CURTOS[m]}/${String(y).slice(-2)}`;
  return { ym, label, ano: y };
}

// ============================================================================
// 1. PROJEÇÃO DE FLUXO DE CAIXA 12 MESES
// ============================================================================

export function projetarFluxoCaixa12Meses(input: {
  saldoInicial: number;
  mesBase?: string;
  recorrencias: RecorrenciaPlanejamento[];
  lancamentosFuturos: LancamentoFuturoPlanejamento[];
  dividas?: DividaPlanejamento[];
  mediaReceitaFallback?: number;
  mediaDespesaFallback?: number;
}): ResultadoProjecao12m {
  const { ano, mesZeroBased } = parseMesBase(input.mesBase);
  const saldoInicial = round2(input.saldoInicial);

  const recReceitas = round2(
    input.recorrencias
      .filter((r) => r.tipo === 'receita' && Number(r.valor) > 0)
      .reduce((acc, r) => acc + Number(r.valor || 0), 0)
  );
  const recDespesas = round2(
    input.recorrencias
      .filter((r) => r.tipo === 'despesa' && Number(r.valor) > 0)
      .reduce((acc, r) => acc + Number(r.valor || 0), 0)
  );

  // Se usuário ainda não cadastrou recorrências fixas, usa média histórica como referência para projeção não ficar zerada
  const receitaRecorrenteBase = recReceitas > 0 ? recReceitas : round2(Math.max(0, input.mediaReceitaFallback || 0));
  const despesaFixaBase = recDespesas > 0 ? recDespesas : round2(Math.max(0, input.mediaDespesaFallback || 0));

  const dividasAtivas = (input.dividas || []).filter((d) => Number(d.saldoDevedor) > 0 && Number(d.valorParcela) > 0);
  const meses: MesProjetado12m[] = [];
  let saldoAcumulado = saldoInicial;

  for (let offset = 0; offset < 12; offset++) {
    const { ym, label } = somarMeses(ano, mesZeroBased, offset);

    const agendadosMes = (input.lancamentosFuturos || []).filter((l) => {
      if (!String(l.data || '').startsWith(ym)) return false;
      if (offset === 0 && l.status && l.status !== 'pendente') return false;
      return Number(l.valor) > 0;
    });

    const receitasAgendadas = round2(
      agendadosMes.filter((l) => l.tipo === 'receita').reduce((acc, l) => acc + Number(l.valor || 0), 0)
    );
    const despesasAgendadas = round2(
      agendadosMes.filter((l) => l.tipo === 'despesa').reduce((acc, l) => acc + Number(l.valor || 0), 0)
    );

    const parcelasDividas = round2(
      dividasAtivas
        .filter((d) => {
          const rest = d.parcelasRestantes && d.parcelasRestantes > 0
            ? d.parcelasRestantes
            : Math.ceil(d.saldoDevedor / Math.max(1, d.valorParcela));
          return offset < rest;
        })
        .reduce((acc, d) => acc + Math.min(Number(d.valorParcela), Number(d.saldoDevedor)), 0)
    );

    const receitasPrevistas = round2(receitaRecorrenteBase + receitasAgendadas);
    const despesasTotais = round2(despesaFixaBase + despesasAgendadas + parcelasDividas);
    const saldoMes = round2(receitasPrevistas - despesasTotais);
    saldoAcumulado = round2(saldoAcumulado + saldoMes);

    meses.push({
      mes: ym,
      label,
      receitasPrevistas,
      despesasFixas: despesaFixaBase,
      despesasAgendadas,
      parcelasDividas,
      despesasTotais,
      saldoMes,
      saldoAcumulado,
      alertaNegativo: saldoAcumulado < 0,
    });
  }

  let piorMes: { mes: string; label: string; saldoAcumulado: number } | null = null;
  let melhorMes: { mes: string; label: string; saldoAcumulado: number } | null = null;
  for (const m of meses) {
    if (!piorMes || m.saldoAcumulado < piorMes.saldoAcumulado) {
      piorMes = { mes: m.mes, label: m.label, saldoAcumulado: m.saldoAcumulado };
    }
    if (!melhorMes || m.saldoAcumulado > melhorMes.saldoAcumulado) {
      melhorMes = { mes: m.mes, label: m.label, saldoAcumulado: m.saldoAcumulado };
    }
  }

  const mediaDespesaMensal = meses.length > 0
    ? meses.reduce((acc, m) => acc + m.despesasTotais, 0) / meses.length
    : 0;

  return {
    saldoInicial,
    saldoFinal12m: meses[meses.length - 1]?.saldoAcumulado ?? saldoInicial,
    mediaSaldoMensal: meses.length > 0 ? round2(meses.reduce((acc, m) => acc + m.saldoMes, 0) / meses.length) : 0,
    mesesNegativos: meses.filter((m) => m.alertaNegativo).length,
    piorMes,
    melhorMes,
    reservaSugerida6Meses: round2(mediaDespesaMensal * 6),
    meses,
  };
}

// ============================================================================
// 2. DIAGNÓSTICO ORÇAMENTÁRIO 50 / 30 / 20
// ============================================================================

export function classificarCategoria503020(categoria: string, descricao = ''): 'necessidades' | 'desejos' | 'investimentos' {
  const texto = `${categoria} ${descricao}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    /\b(investimento|investimentos|reserva|poupanca|previdencia|tesouro|cdb|acao|acoes|fii|divida|dividas|emprestimo|emprestimos|financiamento|quitacao|amortizacao|consorcio|aporte)\b/.test(
      texto
    )
  ) {
    return 'investimentos';
  }

  if (
    /\b(lazer|entretenimento|restaurante|restaurantes|bar|balada|viagem|viagens|hotel|streaming|assinatura|assinaturas|netflix|spotify|disney|prime|vestuario|roupa|roupas|beleza|presente|presentes|delivery|ifood|compras|jogos|hobby|academia)\b/.test(
      texto
    )
  ) {
    return 'desejos';
  }

  // Padrão conservador: Moradia, Alimentação, Mercado, Saúde, Transporte, Educação, Contas, Impostos, Rural, Obras
  return 'necessidades';
}

export function calcularDiagnostico503020(input: {
  rendaMensal: number;
  despesas: Array<{ categoria: string; valor: number; descricao?: string }>;
  aportesPatrimonioMes?: number;
}): ResultadoRegra503020 {
  const somaDespesas = input.despesas.reduce((acc, d) => acc + Math.max(0, Number(d.valor || 0)), 0);
  const rendaConsiderada = round2(Math.max(Number(input.rendaMensal) || 0, 0));

  const grupos: Record<'necessidades' | 'desejos' | 'investimentos', Map<string, number>> = {
    necessidades: new Map(),
    desejos: new Map(),
    investimentos: new Map(),
  };
  const totais = { necessidades: 0, desejos: 0, investimentos: 0 };

  for (const item of input.despesas) {
    const val = Math.max(0, Number(item.valor || 0));
    if (val <= 0) continue;
    const bucket = classificarCategoria503020(item.categoria || '', item.descricao || '');
    totais[bucket] += val;
    const catNome = (item.categoria || 'Outros').trim() || 'Outros';
    grupos[bucket].set(catNome, (grupos[bucket].get(catNome) || 0) + val);
  }

  const aportesExtras = Math.max(0, Number(input.aportesPatrimonioMes || 0));
  if (aportesExtras > 0) {
    totais.investimentos += aportesExtras;
    grupos.investimentos.set('Aportes em Patrimônio', (grupos.investimentos.get('Aportes em Patrimônio') || 0) + aportesExtras);
  }

  // Sobra líquida de caixa do mês também compõe a capacidade real de poupança se o cliente gasta abaixo da renda
  const gastoConsumido = totais.necessidades + totais.desejos;
  const sobraMes = round2(Math.max(0, rendaConsiderada - somaDespesas));
  const poupancaEfetiva = round2(totais.investimentos + (totais.investimentos === 0 ? sobraMes : 0));
  if (totais.investimentos === 0 && sobraMes > 0) {
    grupos.investimentos.set('Sobra de Caixa no Mês', sobraMes);
  }

  const baseCalculo = rendaConsiderada > 0 ? rendaConsiderada : Math.max(somaDespesas, 1);

  const montarBucket = (
    chave: 'necessidades' | 'desejos' | 'investimentos',
    titulo: string,
    metaPct: number,
    valorBruto: number
  ): Bucket503020 => {
    const valor = round2(valorBruto);
    const pctRenda = rendaConsiderada > 0 || somaDespesas > 0 ? Math.round((valor / baseCalculo) * 1000) / 10 : 0;
    const desvioPct = Math.round((pctRenda - metaPct) * 10) / 10;

    let status: 'saudavel' | 'atencao' | 'critico' = 'saudavel';
    if (chave === 'investimentos') {
      status = pctRenda >= metaPct - 2 ? 'saudavel' : pctRenda >= metaPct * 0.5 ? 'atencao' : 'critico';
    } else {
      status = pctRenda <= metaPct + 3 ? 'saudavel' : pctRenda <= metaPct + 12 ? 'atencao' : 'critico';
    }

    const topCategorias = Array.from(grupos[chave].entries())
      .map(([categoria, v]) => ({ categoria, valor: round2(v) }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 4);

    return { chave, titulo, metaPct, valor, pctRenda, desvioPct, status, topCategorias };
  };

  const buckets: Bucket503020[] = [
    montarBucket('necessidades', 'Necessidades Essenciais', 50, totais.necessidades),
    montarBucket('desejos', 'Estilo de Vida & Desejos', 30, totais.desejos),
    montarBucket('investimentos', 'Liberdade & Quitação', 20, poupancaEfetiva),
  ];

  const recomendacoes: string[] = [];
  if (rendaConsiderada <= 0) {
    recomendacoes.push('Lance suas receitas do mês ou informe sua renda no Perfil para medir os percentuais exatos sobre a renda.');
  } else {
    if (buckets[0].pctRenda > 55) {
      const excesso = round2(buckets[0].valor - rendaConsiderada * 0.5);
      recomendacoes.push(
        `Custos essenciais estão em ${buckets[0].pctRenda}% (ideal até 50%). Renegocie fixas ou revise moradia/contas para liberar ~${fmtBRL(excesso)}/mês.`
      );
    }
    if (buckets[1].pctRenda > 33) {
      const excesso = round2(buckets[1].valor - rendaConsiderada * 0.3);
      recomendacoes.push(
        `Estilo de vida atingiu ${buckets[1].pctRenda}% (teto recomendado 30%). Reduzir ${fmtBRL(excesso)}/mês acelera sua reserva.`
      );
    }
    if (buckets[2].pctRenda < 15) {
      const falta = round2(rendaConsiderada * 0.2 - buckets[2].valor);
      recomendacoes.push(
        `Poupança/quitação em ${buckets[2].pctRenda}% (meta 20%). Busque direcionar mais ${fmtBRL(Math.max(0, falta))}/mês para patrimônio ou dívidas caras.`
      );
    }
    if (recomendacoes.length === 0) {
      recomendacoes.push('Distribuição exemplar: você respeita o equilíbrio 50/30/20 e constrói patrimônio todo mês.');
    }
  }

  return {
    rendaConsiderada,
    totalGasto: round2(somaDespesas),
    saldoNaoAlocado: round2(Math.max(0, rendaConsiderada - gastoConsumido - totais.investimentos)),
    taxaPoupancaReal: rendaConsiderada > 0 ? Math.round(((rendaConsiderada - gastoConsumido) / rendaConsiderada) * 1000) / 10 : 0,
    buckets,
    recomendacoes,
  };
}

// ============================================================================
// 3. SIMULADOR DE QUITAÇÃO DE DÍVIDAS (AVALANCHE VS BOLA DE NEVE)
// ============================================================================

function simularEstrategiaDividas(
  dividasInput: DividaPlanejamento[],
  estrategia: 'avalanche' | 'bola_de_neve' | 'minimo',
  aporteExtraMensal: number,
  mesBase?: string
): {
  mesesParaQuitar: number;
  dataEstimadaQuitacao: string;
  jurosTotais: number;
  totalPago: number;
  primeiraPrioridade: { credor: string; taxaJurosMensal: number; saldoDevedor: number } | null;
  ordemQuitacao: OrdemQuitacaoItem[];
  timeline: Array<{ mesIndex: number; mes: string; saldoRestante: number }>;
} {
  const { ano, mesZeroBased } = parseMesBase(mesBase);
  const ativas = dividasInput
    .filter((d) => Number(d.saldoDevedor) > 0.01)
    .map((d) => ({
      id: d.id,
      credor: d.credor,
      saldoInicial: round2(d.saldoDevedor),
      saldo: Number(d.saldoDevedor),
      taxa: Math.max(0, Number(d.taxaJurosMensal || 0)) / 100,
      taxaPct: Math.max(0, Number(d.taxaJurosMensal || 0)),
      parcelaMin: Math.max(Number(d.valorParcela || 0), Number(d.saldoDevedor) * 0.02, 50),
      jurosPagos: 0,
      quitadoEm: 0,
    }));

  if (ativas.length === 0) {
    return {
      mesesParaQuitar: 0,
      dataEstimadaQuitacao: somarMeses(ano, mesZeroBased, 0).ym,
      jurosTotais: 0,
      totalPago: 0,
      primeiraPrioridade: null,
      ordemQuitacao: [],
      timeline: [{ mesIndex: 0, mes: somarMeses(ano, mesZeroBased, 0).label, saldoRestante: 0 }],
    };
  }

  const ordenarAlvos = (lista: typeof ativas) => {
    const abertas = lista.filter((d) => d.saldo > 0.01);
    if (estrategia === 'avalanche') {
      return abertas.sort((a, b) => b.taxaPct - a.taxaPct || a.saldo - b.saldo);
    }
    return abertas.sort((a, b) => a.saldo - b.saldo || b.taxaPct - a.taxaPct);
  };

  const ordenadasInicio = ordenarAlvos(ativas);
  const primeiraPrioridade = ordenadasInicio[0]
    ? {
        credor: ordenadasInicio[0].credor,
        taxaJurosMensal: ordenadasInicio[0].taxaPct,
        saldoDevedor: ordenadasInicio[0].saldoInicial,
      }
    : null;

  const orcamentoBaseParcelas = ativas.reduce((acc, d) => acc + d.parcelaMin, 0);
  const timeline: Array<{ mesIndex: number; mes: string; saldoRestante: number }> = [
    {
      mesIndex: 0,
      mes: somarMeses(ano, mesZeroBased, 0).label,
      saldoRestante: round2(ativas.reduce((acc, d) => acc + d.saldo, 0)),
    },
  ];

  let jurosTotais = 0;
  let totalPago = 0;
  let mes = 0;
  const maxMeses = 360;

  while (ativas.some((d) => d.saldo > 0.01) && mes < maxMeses) {
    mes++;
    // 1. Aplica juros mensais
    for (const d of ativas) {
      if (d.saldo <= 0.01) continue;
      const juros = d.saldo * d.taxa;
      d.saldo += juros;
      d.jurosPagos += juros;
      jurosTotais += juros;
    }

    // 2. Paga parcelas mínimas e apura sobra de snowball/avalanche
    let caixaDisponivel =
      estrategia === 'minimo'
        ? ativas.filter((d) => d.saldo > 0.01).reduce((acc, d) => acc + d.parcelaMin, 0)
        : orcamentoBaseParcelas + Math.max(0, aporteExtraMensal);

    for (const d of ativas) {
      if (d.saldo <= 0.01) continue;
      const pago = Math.min(d.saldo, d.parcelaMin, caixaDisponivel);
      d.saldo -= pago;
      caixaDisponivel -= pago;
      totalPago += pago;
      if (d.saldo <= 0.01) {
        d.saldo = 0;
        if (!d.quitadoEm) d.quitadoEm = mes;
      }
    }

    // 3. Direciona todo caixa excedente (parcelas liberadas + aporte extra) para a dívida prioridade
    if (estrategia !== 'minimo' && caixaDisponivel > 0.01) {
      const fila = ordenarAlvos(ativas);
      for (const alvo of fila) {
        if (caixaDisponivel <= 0.01) break;
        const amort = Math.min(alvo.saldo, caixaDisponivel);
        alvo.saldo -= amort;
        caixaDisponivel -= amort;
        totalPago += amort;
        if (alvo.saldo <= 0.01) {
          alvo.saldo = 0;
          if (!alvo.quitadoEm) alvo.quitadoEm = mes;
        }
      }
    }

    if (mes <= 36 || mes % 3 === 0 || ativas.every((d) => d.saldo <= 0.01)) {
      timeline.push({
        mesIndex: mes,
        mes: somarMeses(ano, mesZeroBased, mes).label,
        saldoRestante: round2(ativas.reduce((acc, d) => acc + d.saldo, 0)),
      });
    }
  }

  for (const d of ativas) {
    if (!d.quitadoEm && d.saldo <= 0.01) d.quitadoEm = mes;
    if (!d.quitadoEm) d.quitadoEm = maxMeses;
  }

  const ordemQuitacao = [...ativas]
    .sort((a, b) => a.quitadoEm - b.quitadoEm || b.taxaPct - a.taxaPct)
    .map((d) => ({
      id: d.id,
      credor: d.credor,
      mesQuitacao: d.quitadoEm,
      jurosPagos: round2(d.jurosPagos),
      saldoInicial: d.saldoInicial,
      taxaJurosMensal: d.taxaPct,
    }));

  return {
    mesesParaQuitar: mes,
    dataEstimadaQuitacao: somarMeses(ano, mesZeroBased, mes).ym,
    jurosTotais: round2(jurosTotais),
    totalPago: round2(totalPago),
    primeiraPrioridade,
    ordemQuitacao,
    timeline: timeline.slice(0, 48),
  };
}

export function simularQuitacaoDividas(input: {
  dividas: DividaPlanejamento[];
  aporteExtraMensal?: number;
  mesBase?: string;
}): ResultadoSimulacaoDividas {
  const validas = (input.dividas || []).filter((d) => Number(d.saldoDevedor) > 0.01);
  const aporteExtra = Math.max(0, Number(input.aporteExtraMensal || 0));

  const totalSaldoDevedor = round2(validas.reduce((acc, d) => acc + Number(d.saldoDevedor || 0), 0));
  const totalParcelaMensalAtual = round2(validas.reduce((acc, d) => acc + Number(d.valorParcela || 0), 0));
  const taxaMediaPonderadaMensal =
    totalSaldoDevedor > 0
      ? Math.round(
          (validas.reduce((acc, d) => acc + Number(d.saldoDevedor || 0) * Number(d.taxaJurosMensal || 0), 0) /
            totalSaldoDevedor) *
            100
        ) / 100
      : 0;

  const minimo = simularEstrategiaDividas(validas, 'minimo', 0, input.mesBase);
  const av = simularEstrategiaDividas(validas, 'avalanche', aporteExtra, input.mesBase);
  const bn = simularEstrategiaDividas(validas, 'bola_de_neve', aporteExtra, input.mesBase);

  return {
    totalSaldoDevedor,
    totalParcelaMensalAtual,
    taxaMediaPonderadaMensal,
    aporteExtraMensal: round2(aporteExtra),
    estrategiaRecomendada: av.jurosTotais <= bn.jurosTotais ? 'avalanche' : 'bola_de_neve',
    cenarioMinimo: { mesesParaQuitar: minimo.mesesParaQuitar, jurosTotais: minimo.jurosTotais },
    avalanche: {
      nome: 'avalanche',
      titulo: 'Método Avalanche (Menor Juros Total)',
      subtitulo: 'Ataca primeiro a dívida com maior taxa mensal — maximiza a economia em reais.',
      ...av,
      jurosEconomizadosVsMinimo: round2(Math.max(0, minimo.jurosTotais - av.jurosTotais)),
      mesesAntecipadosVsMinimo: Math.max(0, minimo.mesesParaQuitar - av.mesesParaQuitar),
    },
    bolaDeNeve: {
      nome: 'bola_de_neve',
      titulo: 'Método Bola de Neve (Vitória Rápida)',
      subtitulo: 'Elimina primeiro o menor saldo para liberar fôlego emocional e caixa mais cedo.',
      ...bn,
      jurosEconomizadosVsMinimo: round2(Math.max(0, minimo.jurosTotais - bn.jurosTotais)),
      mesesAntecipadosVsMinimo: Math.max(0, minimo.mesesParaQuitar - bn.mesesParaQuitar),
    },
  };
}

// ============================================================================
// 4. SIMULADOR FIRE / INDEPENDÊNCIA FINANCEIRA
// ============================================================================

export function simularIndependenciaFire(input: {
  patrimonioInvestido: number;
  gastoMensalAlvo: number;
  aporteMensal: number;
  taxaJurosRealAnual?: number; // Ex.: 0.06 (6% acima da inflação)
  taxaRetiradaSeguraAnual?: number; // Ex.: 0.04 (regra dos 4%)
  anoAtual?: number;
}): ResultadoFire {
  const patrimonioInvestido = round2(Math.max(0, input.patrimonioInvestido || 0));
  const gastoMensalAlvo = round2(Math.max(500, input.gastoMensalAlvo || 0));
  const aporteMensal = round2(Math.max(0, input.aporteMensal || 0));
  const taxaRealAnual = Math.max(0.01, Math.min(0.25, input.taxaJurosRealAnual ?? 0.06));
  const swr = Math.max(0.02, Math.min(0.08, input.taxaRetiradaSeguraAnual ?? 0.04));
  const anoAtual = input.anoAtual ?? new Date().getUTCFullYear();

  const numeroLiberdade = round2((gastoMensalAlvo * 12) / swr);
  const progressoPct = numeroLiberdade > 0 ? Math.min(100, Math.round((patrimonioInvestido / numeroLiberdade) * 1000) / 10) : 100;
  const taxaMensalReal = Math.pow(1 + taxaRealAnual, 1 / 12) - 1;
  const rendaPassivaMensalAtual = round2((patrimonioInvestido * swr) / 12);

  let mesesParaFire: number | null = patrimonioInvestido >= numeroLiberdade ? 0 : null;
  let patSim = patrimonioInvestido;
  const maxMeses = 600; // 50 anos

  if (mesesParaFire === null && (patrimonioInvestido > 0 || aporteMensal > 0)) {
    for (let m = 1; m <= maxMeses; m++) {
      patSim = patSim * (1 + taxaMensalReal) + aporteMensal;
      if (patSim >= numeroLiberdade) {
        mesesParaFire = m;
        break;
      }
    }
  }

  const anosParaFire = mesesParaFire !== null ? Math.round((mesesParaFire / 12) * 10) / 10 : null;
  const anoEstimado = mesesParaFire !== null ? anoAtual + Math.ceil(mesesParaFire / 12) : null;

  const horizonteAnos = Math.min(30, Math.max(10, Math.ceil((anosParaFire || 15) + 2)));
  const projecaoAnual: ResultadoFire['projecaoAnual'] = [];
  let patAnual = patrimonioInvestido;
  for (let a = 0; a <= horizonteAnos; a++) {
    projecaoAnual.push({
      anoOffset: a,
      anoCalendario: anoAtual + a,
      patrimonioProjetado: round2(patAnual),
      metaFire: numeroLiberdade,
    });
    for (let m = 0; m < 12; m++) {
      patAnual = patAnual * (1 + taxaMensalReal) + aporteMensal;
    }
  }

  return {
    patrimonioInvestido,
    gastoMensalAlvo,
    aporteMensal,
    taxaJurosRealAnual: taxaRealAnual,
    taxaRetiradaSeguraAnual: swr,
    numeroLiberdade,
    progressoPct,
    rendaPassivaMensalAtual,
    mesesParaFire,
    anosParaFire,
    anoEstimado,
    marcos: {
      reserva6Meses: round2(gastoMensalAlvo * 6),
      coastFire25Pct: round2(numeroLiberdade * 0.25),
      metade50Pct: round2(numeroLiberdade * 0.5),
      liberdade100Pct: numeroLiberdade,
    },
    projecaoAnual,
  };
}

// ============================================================================
// 5. DETECÇÃO & FORMATADORES PARA WHATSAPP DO LÉO
// ============================================================================

export type TipoPedidoPlanejamento = 'projecao_12m' | 'regra_50_30_20' | 'quitador_dividas' | 'fire';

export function detectarPedidoPlanejamentoWhatsApp(texto: string): TipoPedidoPlanejamento | null {
  const t = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(50\s*[-/ ]\s*30\s*[-/ ]\s*20|regra\s+50|diagnostico\s+orcament|distribuicao\s+d[eo]\s+gastos)\b/.test(t)) {
    return 'regra_50_30_20';
  }
  if (
    /\b(projecao\s+(de\s+)?(12\s+meses|um\s+ano|caixa|fluxo)|fluxo\s+de\s+caixa\s+(futuro|12)|como\s+fica\s+(meu\s+)?caixa|previsao\s+(de\s+)?(12\s+meses|caixa))\b/.test(
      t
    )
  ) {
    return 'projecao_12m';
  }
  if (
    /\b(qual\s+divida\s+pagar\s+primeiro|quitador\s+de\s+dividas|plano\s+(para|pra)\s+quitar|avalanche\s+ou\s+bola|bola\s+de\s+neve|sair\s+das?\s+dividas)\b/.test(
      t
    )
  ) {
    return 'quitador_dividas';
  }
  if (
    /\b(independencia\s+financeira|simulacao\s+fire|\bfire\b|quando\s+(eu\s+)?me\s+aposento|viver\s+de\s+renda|numero\s+da\s+liberdade)\b/.test(
      t
    )
  ) {
    return 'fire';
  }
  return null;
}

export function formatarProjecao12MesesWhatsApp(res: ResultadoProjecao12m): string {
  const linhas = [
    `📈 *PROJEÇÃO DE FLUXO DE CAIXA — 12 MESES*`,
    `• *Saldo base em contas:* ${fmtBRL(res.saldoInicial)}`,
    `• *Saldo projetado daqui 12 meses:* *${fmtBRL(res.saldoFinal12m)}*`,
    `• *Geração média mensal:* ${res.mediaSaldoMensal >= 0 ? '+' : ''}${fmtBRL(res.mediaSaldoMensal)}/mês`,
    res.mesesNegativos > 0
      ? `• 🚨 *Alerta:* ${res.mesesNegativos} mês(es) projetam caixa negativo${res.piorMes ? ` (pior ponto: ${res.piorMes.label} em ${fmtBRL(res.piorMes.saldoAcumulado)})` : ''}.`
      : `• ✅ *Caixa positivo em todos os 12 meses!*${res.melhorMes ? ` Pico em ${res.melhorMes.label} (${fmtBRL(res.melhorMes.saldoAcumulado)}).` : ''}`,
    ``,
    `*Próximos 4 meses:*`,
    ...res.meses.slice(0, 4).map(
      (m) =>
        `• *${m.label}:* Entradas ${fmtBRL(m.receitasPrevistas)} | Saídas ${fmtBRL(m.despesasTotais)} → Acumulado *${fmtBRL(m.saldoAcumulado)}*`
    ),
    ``,
    `🛡️ *Reserva de segurança ideal (6 meses):* ${fmtBRL(res.reservaSugerida6Meses)}`,
  ];
  return linhas.join('\n');
}

export function formatarRegra503020WhatsApp(res: ResultadoRegra503020): string {
  const iconStatus = (s: Bucket503020['status']) => (s === 'saudavel' ? '🟢' : s === 'atencao' ? '🟡' : '🔴');
  const linhas = [
    `⚖️ *DIAGNÓSTICO 50 / 30 / 20 DO LÉO*`,
    `• *Renda considerada:* ${fmtBRL(res.rendaConsiderada)}`,
    `• *Total gasto no mês:* ${fmtBRL(res.totalGasto)} · *Taxa real de poupança:* *${res.taxaPoupancaReal}%*`,
    ``,
    ...res.buckets.map(
      (b) =>
        `${iconStatus(b.status)} *${b.titulo} (meta ${b.metaPct}%):* *${b.pctRenda}%* (${fmtBRL(b.valor)})`
    ),
    ``,
    ...res.recomendacoes.map((r) => `💡 ${r}`),
  ];
  return linhas.join('\n');
}

export function formatarQuitadorDividasWhatsApp(res: ResultadoSimulacaoDividas): string {
  if (res.totalSaldoDevedor <= 0) {
    return `🎉 *Parabéns!* Você não tem dívidas ativas cadastradas no Privilege Léo. Continue direcionando seus aportes para a independência financeira!`;
  }
  const av = res.avalanche;
  const bn = res.bolaDeNeve;
  const melhor = av.jurosTotais <= bn.jurosTotais ? av : bn;

  return [
    `🧨 *PLANO DE QUITAÇÃO INTELIGENTE DO LÉO*`,
    `• *Saldo devedor total:* ${fmtBRL(res.totalSaldoDevedor)} (taxa média ${res.taxaMediaPonderadaMensal}% a.m.)`,
    `• *Parcelas atuais:* ${fmtBRL(res.totalParcelaMensalAtual)}/mês${res.aporteExtraMensal > 0 ? ` + *${fmtBRL(res.aporteExtraMensal)} extra*` : ''}`,
    ``,
    `🏆 *Estratégia recomendada: ${melhor.titulo}*`,
    melhor.primeiraPrioridade
      ? `• 🎯 *1º alvo para atacar:* *${melhor.primeiraPrioridade.credor}* (${melhor.primeiraPrioridade.taxaJurosMensal}% a.m. · saldo ${fmtBRL(melhor.primeiraPrioridade.saldoDevedor)})`
      : '',
    `• ⏱️ *Quitação total:* ${av.mesesParaQuitar} meses (Avalanche) vs ${bn.mesesParaQuitar} meses (Bola de Neve)`,
    `• 💰 *Economia vs mínimo:* até *${fmtBRL(av.jurosEconomizadosVsMinimo)}* em juros`,
    ``,
    `_Abra a aba Planejamento & 12m no painel web para simular aportes extras mês a mês._`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatarFireWhatsApp(res: ResultadoFire): string {
  return [
    `🏛️ *SIMULADOR DE INDEPENDÊNCIA FINANCEIRA (FIRE)*`,
    `• *Patrimônio investido atual:* ${fmtBRL(res.patrimonioInvestido)}`,
    `• *Padrão de vida alvo:* ${fmtBRL(res.gastoMensalAlvo)}/mês`,
    `• *Número da Liberdade (regra ${Math.round(res.taxaRetiradaSeguraAnual * 100)}%):* *${fmtBRL(res.numeroLiberdade)}*`,
    `• *Progresso atual:* *${res.progressoPct}%* (renda passiva segura: ${fmtBRL(res.rendaPassivaMensalAtual)}/mês)`,
    res.anosParaFire !== null
      ? `• 🚀 *Prazo estimado com aporte de ${fmtBRL(res.aporteMensal)}/mês (juro real ${(res.taxaJurosRealAnual * 100).toFixed(1)}% a.a.):* *${res.anosParaFire} anos* (~${res.anoEstimado})`
      : `• 💡 Aumente os aportes mensais para atingir o Número da Liberdade com mais velocidade.`,
  ].join('\n');
}
