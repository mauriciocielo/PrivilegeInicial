// ============================================================
// FUNÇÕES PURAS DE LOGÍSTICA & FROTA (BROWSER + SERVER)
// ============================================================

import { extrairNumeroValor, parseNumeroFlexivel } from './valor-br';
import { mensagemNaoEhLancamento } from './leo-intencao';

export const CATEGORIAS_GASTO_LOGISTICA = [
  'Combustível',
  'Manutenção',
  'Pedágio',
  'Pneus',
  'IPVA/Seguro',
  'Diária Motorista',
  'Outros',
] as const;

export type CategoriaGastoLogistica = (typeof CATEGORIAS_GASTO_LOGISTICA)[number];

export interface VeiculoLogisticaItem {
  id: string;
  empresaId?: string;
  placa: string;
  modelo: string;
  marca?: string;
  ano?: number;
  capacidadeTanque?: number;
  kmAtual?: number;
  apelido?: string;
  status: 'ativo' | 'inativo';
  createdAt?: string;
}

export interface MotoristaLogisticaItem {
  id: string;
  empresaId?: string;
  nome: string;
  cnh: string;
  vencimentoCnh: string;
  telefone: string;
  status?: 'ativo' | 'inativo';
  createdAt?: string;
}

export interface GastoLogisticaItem {
  id: string;
  empresaId?: string;
  veiculoId: string;
  motoristaId?: string;
  data: string;
  categoria: string;
  kmAtual: number;
  litros?: number;
  valorTotal: number;
  descricao: string;
  origem?: string;
  comprovanteData?: string | null;
  createdAt?: string;
}

export interface ReceitaLogisticaItem {
  id: string;
  empresaId?: string;
  veiculoId: string;
  motoristaId?: string;
  data: string;
  valor: number;
  origemRota?: string;
  destinoRota?: string;
  descricao: string;
  origem?: string;
  createdAt?: string;
}

export interface OrcamentoLogisticaItem {
  id: string;
  empresaId?: string;
  veiculoId: string;
  mes: string;
  limiteGasto: number;
  createdAt?: string;
}

export function normalizarTextoLogistica(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function apenasDigitosLogistica(s: string): string {
  return String(s || '').replace(/\D/g, '');
}

/** Confere dois telefones com segurança de DDD (nunca confunde mesmo sufixo de 8 dígitos em DDDs diferentes). */
export function telefonesIguaisComDdd(a: string, b: string): boolean {
  const da = apenasDigitosLogistica(a);
  const db = apenasDigitosLogistica(b);
  if (da.length < 8 || db.length < 8) return false;
  if (da.slice(-8) !== db.slice(-8)) return false;

  const semPais = (d: string) => (d.startsWith('55') && d.length >= 12 ? d.slice(2) : d);
  const na = semPais(da);
  const nb = semPais(db);
  if (na.length >= 10 && nb.length >= 10) {
    return na.slice(0, 2) === nb.slice(0, 2);
  }
  return true;
}

export function normalizarPlaca(placa: string): string {
  return String(placa || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 7);
}

export function formatarPlacaExibicao(placa: string): string {
  const clean = normalizarPlaca(placa);
  if (clean.length === 7 && /^[A-Z]{3}[0-9]{4}$/.test(clean)) {
    return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  }
  return clean || String(placa || '').toUpperCase().trim();
}

export function extrairPlacaNoTexto(texto: string): string {
  const m = String(texto || '')
    .toUpperCase()
    .match(/\b([A-Z]{3}[-\s]?[0-9][A-Z0-9][0-9]{2})\b/);
  return m ? normalizarPlaca(m[1]) : '';
}

export function formatarMoedaLogistica(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);
}

export function parseNumeroMonetarioLogistica(raw: string): number {
  const val = parseNumeroFlexivel(String(raw || ''));
  return Number.isFinite(val) ? Math.round(val * 100) / 100 : 0;
}

export function encontrarVeiculoPorTexto<
  T extends { id: string; placa: string; modelo?: string; marca?: string; apelido?: string; status?: string },
>(texto: string, veiculos: T[]): T | null {
  if (!veiculos || veiculos.length === 0) return null;
  const placaExtraida = extrairPlacaNoTexto(texto);
  if (placaExtraida) {
    const matchPlaca = veiculos.find((v) => normalizarPlaca(v.placa) === placaExtraida);
    if (matchPlaca) return matchPlaca;
  }

  const tNorm = normalizarTextoLogistica(texto);
  if (!tNorm) return null;

  let melhor: { veiculo: T; score: number } | null = null;
  for (const v of veiculos) {
    const pClean = normalizarPlaca(v.placa).toLowerCase();
    const candidatos = [v.apelido, v.modelo, v.marca, pClean]
      .map((x) => normalizarTextoLogistica(String(x || '')))
      .filter(Boolean);

    let score = 0;
    if (pClean && tNorm.replace(/[-\s]/g, '').includes(pClean)) {
      score = 150;
    } else {
      for (const c of candidatos) {
        if (c.length >= 2 && tNorm.includes(c)) {
          score = Math.max(score, 60 + c.length);
        } else {
          const toks = c.split(' ').filter((w) => w.length >= 3 && !['caminhao', 'carreta', 'truck', 'van'].includes(w));
          const hits = toks.filter((tok) => tNorm.includes(tok));
          if (hits.length > 0) {
            score = Math.max(score, hits.length * 25 + (v.status === 'ativo' ? 5 : 0));
          }
        }
      }
    }
    if (score > 0 && (!melhor || score > melhor.score)) {
      melhor = { veiculo: v, score };
    }
  }
  return melhor ? melhor.veiculo : null;
}

export function calcularConsumoVeiculo(gastos: GastoLogisticaItem[]): {
  kmRodados: number;
  totalLitros: number;
  totalCombustivel: number;
  totalGastos: number;
  consumoMedioKmPorLitro: number;
  custoPorKm: number;
  ultimoKm: number;
} {
  let totalLitros = 0;
  let totalCombustivel = 0;
  let totalGastos = 0;
  const kms = new Set<number>();

  for (const g of gastos) {
    const val = Math.max(0, Number(g.valorTotal || 0));
    totalGastos += val;
    if (g.categoria === 'Combustível') {
      totalCombustivel += val;
      totalLitros += Math.max(0, Number(g.litros || 0));
    }
    const km = Number(g.kmAtual || 0);
    if (km > 0) kms.add(km);
  }

  const kmsOrd = Array.from(kms).sort((a, b) => a - b);
  const kmRodados = kmsOrd.length >= 2 ? kmsOrd[kmsOrd.length - 1] - kmsOrd[0] : 0;
  const ultimoKm = kmsOrd.length > 0 ? kmsOrd[kmsOrd.length - 1] : 0;

  // Para km/L preciso, exclui os litros do primeiro abastecimento da janela quando houver >= 2 marcos de km
  let litrosJanela = totalLitros;
  if (kmsOrd.length >= 2) {
    const primeiroKm = kmsOrd[0];
    const abastecimentosOrdenados = gastos
      .filter((g) => g.categoria === 'Combustível' && Number(g.litros || 0) > 0 && Number(g.kmAtual || 0) > 0)
      .sort((a, b) => Number(a.kmAtual) - Number(b.kmAtual));
    if (abastecimentosOrdenados.length >= 2 && Number(abastecimentosOrdenados[0].kmAtual) === primeiroKm) {
      litrosJanela = Math.max(
        0,
        totalLitros - Number(abastecimentosOrdenados[0].litros || 0)
      );
    }
  }

  const consumoMedioKmPorLitro =
    kmRodados > 0 && litrosJanela > 0 ? Math.round((kmRodados / litrosJanela) * 100) / 100 : 0;
  const custoPorKm = kmRodados > 0 ? Math.round((totalGastos / kmRodados) * 100) / 100 : 0;

  return {
    kmRodados,
    totalLitros: Math.round(totalLitros * 100) / 100,
    totalCombustivel: Math.round(totalCombustivel * 100) / 100,
    totalGastos: Math.round(totalGastos * 100) / 100,
    consumoMedioKmPorLitro,
    custoPorKm,
    ultimoKm,
  };
}

export function diasParaVencimento(dataIso: string, referenciaIso?: string): number | null {
  const s = String(dataIso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const refStr = referenciaIso ? referenciaIso.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const dAlvo = new Date(`${s}T12:00:00Z`).getTime();
  const dRef = new Date(`${refStr}T12:00:00Z`).getTime();
  return Math.round((dAlvo - dRef) / 86400000);
}

export function calcularResumoFrota(params: {
  veiculos: VeiculoLogisticaItem[];
  motoristas: MotoristaLogisticaItem[];
  gastos: GastoLogisticaItem[];
  receitas: ReceitaLogisticaItem[];
  orcamentos: OrcamentoLogisticaItem[];
  referenciaIso?: string;
}) {
  const refIso = (params.referenciaIso || new Date().toISOString()).slice(0, 10);
  const mesAtual = refIso.slice(0, 7);

  const totalGastos = Math.round(params.gastos.reduce((a, g) => a + Math.max(0, Number(g.valorTotal || 0)), 0) * 100) / 100;
  const totalCombustivel =
    Math.round(
      params.gastos.filter((g) => g.categoria === 'Combustível').reduce((a, g) => a + Math.max(0, Number(g.valorTotal || 0)), 0) *
        100
    ) / 100;
  const totalManutencao =
    Math.round(
      params.gastos.filter((g) => g.categoria === 'Manutenção').reduce((a, g) => a + Math.max(0, Number(g.valorTotal || 0)), 0) *
        100
    ) / 100;
  const totalPedagio =
    Math.round(
      params.gastos.filter((g) => g.categoria === 'Pedágio').reduce((a, g) => a + Math.max(0, Number(g.valorTotal || 0)), 0) * 100
    ) / 100;
  const totalReceitas =
    Math.round(params.receitas.reduce((a, r) => a + Math.max(0, Number(r.valor || 0)), 0) * 100) / 100;
  const saldoLiquido = Math.round((totalReceitas - totalGastos) * 100) / 100;

  const porVeiculo = params.veiculos.map((v) => {
    const gastosV = params.gastos.filter((g) => g.veiculoId === v.id);
    const receitasV = params.receitas.filter((r) => r.veiculoId === v.id);
    const cons = calcularConsumoVeiculo(gastosV);
    const recTotalV = Math.round(receitasV.reduce((a, r) => a + Math.max(0, Number(r.valor || 0)), 0) * 100) / 100;
    const gastosMesV =
      Math.round(
        gastosV.filter((g) => String(g.data || '').startsWith(mesAtual)).reduce((a, g) => a + Number(g.valorTotal || 0), 0) * 100
      ) / 100;
    const orc = params.orcamentos.find((o) => o.veiculoId === v.id && o.mes === mesAtual);
    const limiteMes = orc ? Number(orc.limiteGasto || 0) : 0;
    const pctOrcamento = limiteMes > 0 ? Math.round((gastosMesV / limiteMes) * 1000) / 10 : 0;

    return {
      veiculoId: v.id,
      placa: formatarPlacaExibicao(v.placa),
      modelo: v.modelo,
      status: v.status,
      ...cons,
      totalReceitas: recTotalV,
      saldoLiquido: Math.round((recTotalV - cons.totalGastos) * 100) / 100,
      gastosMesAtual: gastosMesV,
      limiteMesAtual: limiteMes,
      pctOrcamento,
      alertaOrcamento: limiteMes > 0 && pctOrcamento >= 80,
    };
  });

  const kmRodadosTotal = porVeiculo.reduce((a, v) => a + v.kmRodados, 0);
  const mediasValidas = porVeiculo.filter((v) => v.consumoMedioKmPorLitro > 0);
  const consumoMedioGeralKmL =
    mediasValidas.length > 0
      ? Math.round((mediasValidas.reduce((a, v) => a + v.consumoMedioKmPorLitro, 0) / mediasValidas.length) * 100) / 100
      : 0;
  const custoMedioPorKm = kmRodadosTotal > 0 ? Math.round((totalGastos / kmRodadosTotal) * 100) / 100 : 0;

  const cnhsAlerta = params.motoristas
    .map((m) => ({
      motoristaId: m.id,
      nome: m.nome,
      telefone: m.telefone,
      cnh: m.cnh,
      vencimentoCnh: m.vencimentoCnh,
      diasRestantes: diasParaVencimento(m.vencimentoCnh, refIso),
    }))
    .filter((x) => x.diasRestantes !== null && x.diasRestantes <= 30)
    .sort((a, b) => (a.diasRestantes ?? 999) - (b.diasRestantes ?? 999));

  return {
    mesAtual,
    totalVeiculos: params.veiculos.length,
    veiculosAtivos: params.veiculos.filter((v) => v.status === 'ativo').length,
    totalMotoristas: params.motoristas.length,
    totalGastos,
    totalCombustivel,
    totalManutencao,
    totalPedagio,
    totalReceitas,
    saldoLiquido,
    kmRodadosTotal,
    consumoMedioGeralKmL,
    custoMedioPorKm,
    cnhsAlerta,
    porVeiculo: [...porVeiculo].sort((a, b) => b.totalGastos - a.totalGastos),
  };
}

export type IntencaoLogisticaWhatsApp =
  | { kind: 'cadastrar_veiculo'; placa: string; modelo: string; ano: number }
  | { kind: 'cadastrar_motorista'; nome: string; telefone: string; cnh: string; vencimentoCnh: string }
  | { kind: 'abastecimento'; valor: number; litros: number; km: number; texto: string }
  | { kind: 'despesa_frota'; valor: number; categoria: CategoriaGastoLogistica; km: number; texto: string }
  | { kind: 'frete_receita'; valor: number; origemRota: string; destinoRota: string; texto: string }
  | { kind: 'resumo_frota'; texto: string; apenasCnh: boolean }
  | null;

export function inferirCategoriaLogisticaTexto(texto: string): CategoriaGastoLogistica {
  const t = normalizarTextoLogistica(texto);
  if (/\b(abastec|diesel|gasolina|etanol|alcool|arla|combustivel|posto|litros?)\b/.test(t)) return 'Combustível';
  if (/\b(pneu|recapagem|borracharia|alinhamento|balanceamento|rodizio)\b/.test(t)) return 'Pneus';
  if (/\b(pedagio|sem parar|veloe|tag)\b/.test(t)) return 'Pedágio';
  if (/\b(ipva|seguro|licenciamento|dpvat)\b/.test(t)) return 'IPVA/Seguro';
  if (/\b(diaria|motorista|chapa|descarga|ajudante viagem|pernoite)\b/.test(t)) return 'Diária Motorista';
  if (/\b(manutencao|oficina|mecanico|peca|freio|oleo|filtro|embreagem|radiador|bateria|revisao|conserto)\b/.test(t)) {
    return 'Manutenção';
  }
  return 'Outros';
}

function extrairValorMonetarioLogistica(texto: string): number {
  // Com "R$" escrito, esse é o valor ("R$ 1.120 km 248500": 1.120, não o km)
  const mRs = texto.match(/r\$\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*mil\b)?/i);
  if (mRs) return Math.round(parseNumeroFlexivel(mRs[1]) * (mRs[2] ? 1000 : 1) * 100) / 100;

  // Remove litros, km, placas e anos para não confundir "180L" ou "km 248500" com R$;
  // o resto vai para o leitor único ("1.000,50", "2 mil")
  const limpo = texto
    .replace(/\b[A-Z]{3}[-\s]?[0-9][A-Z0-9][0-9]{2}\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:l|lt|lts|litros?)\b/gi, ' ')
    .replace(/\b(?:km|od[oô]metro|hod[oô]metro)\s*[:.]?\s*(?:\d{1,3}(?:\.\d{3})+|\d{1,7})(?![\d.,])/gi, ' ')
    .replace(/\b\d{1,3}(?:\.\d{3})*\s*km\b/gi, ' ')
    .replace(/(?<![\d.,])(?:19|20)\d{2}(?![\d.,])/g, ' ');

  return Math.round(extrairNumeroValor(limpo) * 100) / 100;
}

function extrairLitrosLogistica(texto: string): number {
  const m = texto.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:l|lt|lts|litros?)\b/i);
  return m ? parseNumeroMonetarioLogistica(m[1]) : 0;
}

function extrairKmLogistica(texto: string): number {
  const m1 = texto.match(/\b(?:km|od[oô]metro|hod[oô]metro)\s*[:.]?\s*(\d{1,3}(?:\.\d{3})+|\d{3,7})\b/i);
  if (m1) return Math.round(parseFloat(m1[1].replace(/\./g, '')));
  const m2 = texto.match(/\b(\d{1,3}(?:\.\d{3})+|\d{4,7})\s*km\b/i);
  return m2 ? Math.round(parseFloat(m2[1].replace(/\./g, ''))) : 0;
}

export function interpretarComandoLogisticaTexto(texto: string): IntencaoLogisticaWhatsApp {
  const limpo = String(texto || '').trim();
  const lower = limpo.toLowerCase();
  if (!limpo) return null;

  // Nunca intercepta agro / obras explícitas
  if (/\b(safra|talhao|talh[aã]o|adubo|soja|milho|saca|hectare|lcdpr|barter|obra|cimento|pedreiro|reboco)\b/i.test(lower)) {
    return null;
  }

  // 1. Cadastrar veículo ("Cadastrar veículo placa ABC-1234 Scania R450 2022")
  const mVeic = limpo.match(
    /^(?:cadastra(?:r)?|adiciona(?:r)?|novo|salva(?:r)?)\s+(?:ve[ií]culo|caminh[aã]o|carreta|carro|utilit[aá]rio|frota)[:\s-]+(.+)$/i
  );
  if (mVeic) {
    const corpo = mVeic[1].trim();
    const placa = extrairPlacaNoTexto(corpo);
    if (placa) {
      const mAno = corpo.match(/\b(19\d{2}|20\d{2})\b/);
      const ano = mAno ? Number(mAno[1]) : new Date().getFullYear();
      const modelo = corpo
        .replace(/\bplaca\b[:\s-]*/gi, ' ')
        .replace(/\b[A-Z]{3}[-\s]?[0-9][A-Z0-9][0-9]{2}\b/gi, ' ')
        .replace(/\b(19\d{2}|20\d{2})\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 70);
      return {
        kind: 'cadastrar_veiculo',
        placa: formatarPlacaExibicao(placa),
        modelo: modelo || 'Veículo da Frota',
        ano,
      };
    }
  }

  // 2. Cadastrar motorista ("Cadastrar motorista João Silva 46999998888 CNH 123456 vencimento 2027-05-10")
  const mMot = limpo.match(/^(?:cadastra(?:r)?|adiciona(?:r)?|novo|salva(?:r)?)\s+motorista[:\s-]+(.+)$/i);
  if (mMot) {
    const corpo = mMot[1].trim();
    const telMatch = corpo.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})/);
    const telefone = telMatch ? apenasDigitosLogistica(telMatch[0]) : '';
    const cnhMatch = corpo.match(/\bcnh\s*[:#]?\s*(\d{6,12})\b/i);
    const vencMatch = corpo.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/);
    let vencimentoCnh = '';
    if (vencMatch) {
      vencimentoCnh = vencMatch[1].includes('/')
        ? vencMatch[1].split('/').reverse().join('-')
        : vencMatch[1];
    }
    const nome = (telMatch ? corpo.replace(telMatch[0], ' ') : corpo)
      .replace(/\bcnh\s*[:#]?\s*\d{6,12}\b/gi, ' ')
      .replace(/\b(?:vencimento|vence|val(?:idade)?|tel(?:efone)?|whats(?:app)?|cel)\b[:\s-]*/gi, ' ')
      .replace(/\b(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (nome.length >= 2) {
      return {
        kind: 'cadastrar_motorista',
        nome,
        telefone,
        cnh: cnhMatch?.[1] || '',
        vencimentoCnh,
      };
    }
  }

  const temPlaca = Boolean(extrairPlacaNoTexto(limpo));
  const citaFrota =
    temPlaca ||
    /\b(frota|caminh[aã]o|carreta|cavalo\s+mec[aâ]nico|bitrem|rodotrem|furg[aã]o|van|ve[ií]culo|km\/l|media\s+d[eo]\s+diesel|abastec|frete|ped[aá]gio|diesel|arla|cnh)\b/i.test(
      lower
    );

  // 3. Consulta / resumo de frota ou CNHs vencendo
  if (
    (/\b(resumo|status|relat[oó]rio|como\s+(?:t[aá]|est[aá])|m[eé]dia|consumo|custo\s+por\s+km|or[cç]amento)\b/i.test(lower) &&
      citaFrota &&
      !/\b(abasteci|paguei|gastei|comprei|recebi|frete\s+de)\b/i.test(lower)) ||
    /\b(?:cnh|habilita[cç][aã]o)\s+(?:vencendo|vencida|vence|alerta|dos?\s+motoristas?)\b/i.test(lower) ||
    /^(?:frota|minha\s+frota|log[ií]stica|resumo\s+log[ií]stica)$/i.test(lower)
  ) {
    return {
      kind: 'resumo_frota',
      texto: limpo,
      apenasCnh: /\b(cnh|habilita[cç][aã]o)\b/i.test(lower),
    };
  }

  // Pergunta ("quanto custa um pneu de 1.200?") e negação ("não paguei o pedágio de 85") não são lançamento
  if (mensagemNaoEhLancamento(limpo)) return null;

  // 4. Receita de frete / viagem
  if (/\bfrete\b/i.test(lower)) {
    const valor = extrairValorMonetarioLogistica(limpo);
    if (valor > 0) {
      // Separador de rota inteiro ("para", "x", "->"): antes o "a" de "Chapecó" cortava a cidade
      const mRota = limpo.match(
        /\bfrete\s+(?:de\s+(?:r\$\s*)?[\d.,]+\s+)?([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ0-9\s]{1,24}?)(?:\s*(?:->|→)\s*|\s+(?:pra|para|a|at[eé]|x)\s+)([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ0-9\s]{1,24}?)(?=\s+(?:placa|r\$|\d)|\s*$)/i
      );
      return {
        kind: 'frete_receita',
        valor,
        origemRota: mRota?.[1]?.trim() || '',
        destinoRota: mRota?.[2]?.trim() || '',
        texto: limpo,
      };
    }
  }

  // 5. Abastecimento (mesmo foto de cupom de posto encaminhada com contexto de placa/caminhão/litros)
  const ehAbastecimento = /\b(abastec\w*|diesel|arla|tanque\s+cheio|km\/l|posto)\b/i.test(lower) || (citaFrota && extrairLitrosLogistica(limpo) > 0);
  if (ehAbastecimento && citaFrota) {
    const valor = extrairValorMonetarioLogistica(limpo);
    const litros = extrairLitrosLogistica(limpo);
    const km = extrairKmLogistica(limpo);
    if (valor > 0 || litros > 0) {
      return {
        kind: 'abastecimento',
        valor,
        litros,
        km,
        texto: limpo,
      };
    }
  }

  // 6. Outros gastos de frota (manutenção, pedágio, pneus, diária motorista) quando cita veículo/placa/frota
  if (citaFrota) {
    const valor = extrairValorMonetarioLogistica(limpo);
    const temVerboOuCat =
      /\b(gastei|paguei|comprei|lancei|nota|manuten[cç][aã]o|oficina|mec[aâ]nico|ped[aá]gio|pneu|borracharia|seguro|ipva|di[aá]ria|conserto|pe[cç]a|troca\s+de\s+[oó]leo)\b/i.test(
        lower
      );
    if (valor > 0 && temVerboOuCat) {
      return {
        kind: 'despesa_frota',
        valor,
        categoria: inferirCategoriaLogisticaTexto(limpo),
        km: extrairKmLogistica(limpo),
        texto: limpo,
      };
    }
  }

  return null;
}
