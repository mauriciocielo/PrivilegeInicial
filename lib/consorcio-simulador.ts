import type {
  BoletoConsorcioItem,
  ClienteConsorcioItem,
  CotaConsorcioItem,
  ReuniaoLeadConsorcioItem,
  TipoBemConsorcio,
} from './consorcio-utils';

export interface InputSimulacaoConsorcio {
  valorCarta: number;
  prazoMeses: number;
  taxaAdmTotalPct: number; // ex: 18% total diluída no prazo
  fundoReservaPct?: number; // ex: 2%
  lanceEmbutidoPct?: number; // ex: 25% da própria carta
  lanceProprioValor?: number; // recurso próprio em R$
  lanceFgtsValor?: number; // FGTS em R$ (imóveis)
  taxaFinanciamentoAnualPct?: number; // ex: 11.5% a.a. (imóvel) ou 18% a.a. (veículo)
  tipoBem?: TipoBemConsorcio;
  rendaAluguelMensalPct?: number; // ex: 0.65% a.m. sobre o crédito líquido (imóvel)
}

export interface ResultadoSimulacaoConsorcio {
  valorCartaBruta: number;
  lanceEmbutidoValor: number;
  lanceProprioValor: number;
  lanceFgtsValor: number;
  lanceTotalValor: number;
  lanceTotalPct: number;
  creditoLiquido: number;
  taxaAdmValor: number;
  fundoReservaValor: number;
  custoTotalConsorcio: number;
  parcelaInicialConsorcio: number;
  parcelaPosLanceReduzida: number;
  prazoReduzidoMeses: number;
  taxaFinanciamentoAnualPct: number;
  parcelaFinanciamentoPrice: number;
  custoTotalFinanciamento: number;
  economiaTotalReais: number;
  economiaPct: number;
  rendaAluguelEstimadaMes: number;
  fluxoLiquidoAlavancagemMes: number;
}

function r2(v: number): number {
  return Math.round((Number(v) || 0) * 100) / 100;
}

/**
 * Simulador Patrimonial: compara Consórcio (com estratégia de Lance Livre + Embutido + FGTS)
 * contra Financiamento Bancário (Tabela Price) sobre o mesmo crédito líquido entregue ao cliente.
 */
export function simularConsorcioVsFinanciamento(
  input: InputSimulacaoConsorcio
): ResultadoSimulacaoConsorcio {
  const valorCartaBruta = Math.max(10000, Number(input.valorCarta) || 0);
  const prazoMeses = Math.max(12, Math.min(360, Math.trunc(Number(input.prazoMeses) || 180)));
  const taxaAdmTotalPct = Math.max(0, Math.min(60, Number(input.taxaAdmTotalPct ?? 18)));
  const fundoReservaPct = Math.max(0, Math.min(15, Number(input.fundoReservaPct ?? 2)));
  const lanceEmbutidoPct = Math.max(0, Math.min(50, Number(input.lanceEmbutidoPct ?? 0)));
  const lanceProprioValor = Math.max(0, Number(input.lanceProprioValor) || 0);
  const lanceFgtsValor = Math.max(0, Number(input.lanceFgtsValor) || 0);
  const tipoBem = input.tipoBem || 'imovel';

  const taxaFinAnualDefault = tipoBem === 'imovel' ? 11.49 : tipoBem === 'veiculo' ? 18.9 : 15.5;
  const taxaFinanciamentoAnualPct = Math.max(
    1,
    Math.min(45, Number(input.taxaFinanciamentoAnualPct ?? taxaFinAnualDefault))
  );

  const lanceEmbutidoValor = r2(valorCartaBruta * (lanceEmbutidoPct / 100));
  const creditoLiquido = r2(Math.max(1000, valorCartaBruta - lanceEmbutidoValor));
  const lanceTotalValor = r2(lanceEmbutidoValor + lanceProprioValor + lanceFgtsValor);
  const lanceTotalPct = r2((lanceTotalValor / valorCartaBruta) * 100);

  const taxaAdmValor = r2(valorCartaBruta * (taxaAdmTotalPct / 100));
  const fundoReservaValor = r2(valorCartaBruta * (fundoReservaPct / 100));
  const custoTotalConsorcio = r2(valorCartaBruta + taxaAdmValor + fundoReservaValor);
  const parcelaInicialConsorcio = r2(custoTotalConsorcio / prazoMeses);

  const saldoAposLance = Math.max(0, custoTotalConsorcio - lanceTotalValor);
  const prazoRestante = Math.max(1, prazoMeses - 1);
  const parcelaPosLanceReduzida = r2(saldoAposLance / prazoRestante);
  const prazoReduzidoMeses =
    parcelaInicialConsorcio > 0
      ? Math.max(1, Math.ceil(saldoAposLance / parcelaInicialConsorcio))
      : prazoMeses;

  // Financiamento bancário equivalente (Tabela Price) financiando o mesmo crédito líquido menos o recurso próprio/FGTS de entrada
  const principalFinanciado = Math.max(0, creditoLiquido - lanceProprioValor - lanceFgtsValor);
  const taxaMensal = Math.pow(1 + taxaFinanciamentoAnualPct / 100, 1 / 12) - 1;
  let parcelaFinanciamentoPrice = 0;
  if (principalFinanciado > 0 && taxaMensal > 0) {
    const fator = Math.pow(1 + taxaMensal, prazoMeses);
    parcelaFinanciamentoPrice = r2((principalFinanciado * (taxaMensal * fator)) / (fator - 1));
  }
  const custoTotalFinanciamento = r2(
    parcelaFinanciamentoPrice * prazoMeses + lanceProprioValor + lanceFgtsValor
  );

  // Economia real comparando o desembolso total do bolso (no consórcio o embutido sai da própria carta, não do bolso)
  const desembolsoBolsoConsorcio = r2(custoTotalConsorcio - lanceEmbutidoValor);
  const economiaTotalReais = r2(Math.max(0, custoTotalFinanciamento - desembolsoBolsoConsorcio));
  const economiaPct =
    custoTotalFinanciamento > 0 ? r2((economiaTotalReais / custoTotalFinanciamento) * 100) : 0;

  // Alavancagem patrimonial estimada (imóvel alugado após contemplação)
  const pctAluguel = Number(input.rendaAluguelMensalPct ?? (tipoBem === 'imovel' ? 0.65 : 0));
  const rendaAluguelEstimadaMes = r2(creditoLiquido * (pctAluguel / 100));
  const fluxoLiquidoAlavancagemMes = r2(rendaAluguelEstimadaMes - parcelaPosLanceReduzida);

  return {
    valorCartaBruta,
    lanceEmbutidoValor,
    lanceProprioValor,
    lanceFgtsValor,
    lanceTotalValor,
    lanceTotalPct,
    creditoLiquido,
    taxaAdmValor,
    fundoReservaValor,
    custoTotalConsorcio: desembolsoBolsoConsorcio,
    parcelaInicialConsorcio,
    parcelaPosLanceReduzida,
    prazoReduzidoMeses,
    taxaFinanciamentoAnualPct,
    parcelaFinanciamentoPrice,
    custoTotalFinanciamento,
    economiaTotalReais,
    economiaPct,
    rendaAluguelEstimadaMes,
    fluxoLiquidoAlavancagemMes,
  };
}

export interface OportunidadeRadarConsorcio {
  id: string;
  prioridade: 'alta' | 'media' | 'oportunidade';
  tipo: 'assembleia_proxima' | 'cota_atrasada' | 'sem_grupo' | 'reuniao_proxima' | 'potencial_lance';
  titulo: string;
  descricao: string;
  acaoSugerida: string;
  clienteId?: string;
}

export function calcularRadarOportunidadesConsorcio(params: {
  clientes: ClienteConsorcioItem[];
  cotas: CotaConsorcioItem[];
  boletos: BoletoConsorcioItem[];
  reunioes: ReuniaoLeadConsorcioItem[];
  hojeDate?: Date;
}): {
  scoreSaude: number;
  nivelSaude: 'Excelente' | 'Atenção' | 'Crítico';
  oportunidades: OportunidadeRadarConsorcio[];
} {
  const hoje = params.hojeDate || new Date(Date.now() - 3 * 60 * 60 * 1000);
  const diaHoje = hoje.getUTCDate();
  const hojeIso = hoje.toISOString().slice(0, 10);
  const oportunidades: OportunidadeRadarConsorcio[] = [];

  // 1) Cotas em atraso (prioridade máxima de retenção)
  const atrasadas = params.cotas.filter((c) => c.status === 'atrasada');
  for (const c of atrasadas.slice(0, 5)) {
    oportunidades.push({
      id: `atr-${c.id}`,
      prioridade: 'alta',
      tipo: 'cota_atrasada',
      titulo: `Retenção urgente · ${c.clienteNome || 'Cliente'}`,
      descricao: `Grupo ${c.grupo} · Cota ${c.cota} (${c.administradora || 'Consórcio'}) está marcada como Em Atraso — risco de ficar fora da assembleia.`,
      acaoSugerida: 'Enviar 2ª via no grupo e renegociar antes da assembleia',
      clienteId: c.clienteId,
    });
  }

  // 2) Assembleias nos próximos 7 dias (ouro para ofertar lance!)
  const cotasAtivas = params.cotas.filter((c) => c.status === 'ativa' || c.status === 'lance_ofertado');
  for (const c of cotasAtivas) {
    const diff = c.diaAssembleia - diaHoje;
    if (diff >= 0 && diff <= 7) {
      oportunidades.push({
        id: `ass-${c.id}`,
        prioridade: 'oportunidade',
        tipo: 'assembleia_proxima',
        titulo: `Assembleia em ${diff === 0 ? 'HOJE' : `${diff} dia(s)`} · ${c.clienteNome || 'Cliente'}`,
        descricao: `Grupo ${c.grupo} · Cota ${c.cota} · Carta de ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(c.valorCarta)}. Momento ideal para alinhar lance.`,
        acaoSugerida: 'Chamar no grupo para confirmar estratégia de lance',
        clienteId: c.clienteId,
      });
    }
  }

  // 3) Reuniões agendadas para hoje
  const reunioesHoje = params.reunioes.filter(
    (r) => r.status !== 'cancelada' && r.status !== 'realizada' && r.dataHoraIso.startsWith(hojeIso)
  );
  for (const r of reunioesHoje) {
    oportunidades.push({
      id: `reun-${r.id}`,
      prioridade: 'oportunidade',
      tipo: 'reuniao_proxima',
      titulo: `Reunião hoje às ${r.dataHoraIso.slice(11, 16)} · ${r.leadNome}`,
      descricao: `${r.titulo}${r.meetLink ? ' · Google Meet pronto' : ' · Sem link Meet ainda'}.`,
      acaoSugerida: r.meetLink ? 'Preparar simulação PDF para apresentar no Meet' : 'Gerar link do Google Meet',
    });
  }

  // 4) Clientes ativos sem grupo de WhatsApp (impede disparo automático de boletos)
  const semGrupo = params.clientes.filter((c) => c.status !== 'inativo' && !c.whatsappGrupoJid);
  if (semGrupo.length > 0) {
    oportunidades.push({
      id: 'sem-grupo-lote',
      prioridade: 'media',
      tipo: 'sem_grupo',
      titulo: `${semGrupo.length} cliente(s) sem grupo de WhatsApp vinculado`,
      descricao: `Ex.: ${semGrupo.slice(0, 3).map((c) => c.nome).join(', ')}${semGrupo.length > 3 ? '...' : ''}. Vincule os grupos para liberar o disparo automático de boletos.`,
      acaoSugerida: 'Vincular grupos na aba Carteira & Cotas',
    });
  }

  // Score de saúde da carteira (0 a 100)
  let score = 100;
  if (atrasadas.length > 0) score -= Math.min(40, atrasadas.length * 15);
  if (params.clientes.length > 0) {
    const pctSemGrupo = semGrupo.length / params.clientes.length;
    score -= Math.round(pctSemGrupo * 25);
  }
  const boletosComErro = params.boletos.filter((b) => b.statusEnvio === 'erro').length;
  if (boletosComErro > 0) score -= Math.min(15, boletosComErro * 5);

  const scoreSaude = Math.max(15, Math.min(100, score));
  const nivelSaude: 'Excelente' | 'Atenção' | 'Crítico' =
    scoreSaude >= 80 ? 'Excelente' : scoreSaude >= 55 ? 'Atenção' : 'Crítico';

  return {
    scoreSaude,
    nivelSaude,
    oportunidades: oportunidades.slice(0, 10),
  };
}

export function montarMensagemSimulacaoWhatsApp(params: {
  nomeLead?: string;
  consorciadora?: string;
  simulacao: ResultadoSimulacaoConsorcio;
  prazoMeses: number;
}): string {
  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
  const s = params.simulacao;
  const saudacao = params.nomeLead ? `Olá, ${params.nomeLead}!` : 'Olá!';

  return (
    `${saudacao} Segue o resumo da sua simulação estratégica de consórcio${params.consorciadora ? ` (${params.consorciadora})` : ''}:\n\n` +
    `• *Carta Bruta:* ${fmt(s.valorCartaBruta)} (${params.prazoMeses} meses)\n` +
    `• *Crédito Líquido na Mão:* ${fmt(s.creditoLiquido)}\n` +
    `• *Parcela Inicial Estimada:* ${fmt(s.parcelaInicialConsorcio)}/mês\n` +
    (s.lanceTotalValor > 0
      ? `• *Estratégia de Lance:* ${s.lanceTotalPct}% (${fmt(s.lanceTotalValor)})\n` +
        `• *Parcela Pós-Contemplação:* ${fmt(s.parcelaPosLanceReduzida)}/mês\n`
      : '') +
    `\n*Comparativo vs Financiamento (${s.taxaFinanciamentoAnualPct}% a.a.):*\n` +
    `• Parcela Financiamento: ${fmt(s.parcelaFinanciamentoPrice)}/mês\n` +
    `• *Economia Estimada:* *${fmt(s.economiaTotalReais)}* (${s.economiaPct}% mais econômico)\n` +
    (s.rendaAluguelEstimadaMes > 0
      ? `\n*Alavancagem Patrimonial (Imóvel):*\n• Renda estimada de aluguel: ${fmt(s.rendaAluguelEstimadaMes)}/mês\n`
      : '') +
    `\nVamos revisar os detalhes em uma conversa rápida de 15 min no Google Meet?`
  );
}
