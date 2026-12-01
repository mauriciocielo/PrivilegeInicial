// ============================================================
// FINANÇAS PESSOAIS WEALTH & DÍVIDAS (Cartões, Investimentos,
// Bolsa, Day Trade, Consórcios, Empréstimos e Extrato OFX/CSV)
// ============================================================

import db from './prisma';

let tabelasWealthGarantidas = false;

export async function ensureFinancasWealthTables() {
  if (tabelasWealthGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_cartoes (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      nome TEXT NOT NULL,
      banco TEXT NOT NULL DEFAULT '',
      limite_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      dia_fechamento INTEGER NOT NULL DEFAULT 5,
      dia_vencimento INTEGER NOT NULL DEFAULT 15,
      cor TEXT NOT NULL DEFAULT '#1d4ed8',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_cartoes_owner ON financas_pessoais_cartoes(owner_key)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_patrimonio (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      classe TEXT NOT NULL DEFAULT 'renda_fixa',
      nome TEXT NOT NULL,
      instituicao TEXT NOT NULL DEFAULT '',
      quantidade DOUBLE PRECISION NOT NULL DEFAULT 1,
      valor_aplicado DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_atual DOUBLE PRECISION NOT NULL DEFAULT 0,
      taxa_ou_detalhe TEXT NOT NULL DEFAULT '',
      data_referencia TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_patr_owner ON financas_pessoais_patrimonio(owner_key, classe)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_dividas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      credor TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'emprestimo',
      saldo_devedor DOUBLE PRECISION NOT NULL DEFAULT 0,
      taxa_juros_mensal DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_parcela DOUBLE PRECISION NOT NULL DEFAULT 0,
      parcelas_restantes INTEGER NOT NULL DEFAULT 1,
      dia_vencimento INTEGER NOT NULL DEFAULT 10,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_dividas_owner ON financas_pessoais_dividas(owner_key)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_rendimentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      patrimonio_id TEXT,
      ativo_nome TEXT NOT NULL,
      tipo_rendimento TEXT NOT NULL DEFAULT 'dividendo',
      valor_bruto DOUBLE PRECISION NOT NULL DEFAULT 0,
      ir_retido DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_liquido DOUBLE PRECISION NOT NULL DEFAULT 0,
      data TEXT NOT NULL,
      observacao TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_rend_owner_data ON financas_pessoais_rendimentos(owner_key, data DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_assinaturas_cartao (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      cartao_id TEXT,
      cartao_nome TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Lazer',
      valor_mensal DOUBLE PRECISION NOT NULL DEFAULT 0,
      dia_cobranca INTEGER NOT NULL DEFAULT 10,
      ativa BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_assin_cartao_owner ON financas_pessoais_assinaturas_cartao(owner_key)`
  );

  tabelasWealthGarantidas = true;
}

export interface TransacaoExtratoPf {
  data: string; // YYYY-MM-DD
  descricao: string;
  valor: number;
  tipo: 'despesa' | 'receita';
}

/**
 * Parser leve para extratos bancários PF em formato OFX ou CSV (Nubank, Itaú, Inter, Bradesco, Sicredi, BB).
 */
export function parseExtratoBancarioPf(conteudo: string, nomeArquivo: string): TransacaoExtratoPf[] {
  const texto = (conteudo || '').trim();
  if (!texto) return [];
  const lowerName = (nomeArquivo || '').toLowerCase();

  // 1. OFX
  if (lowerName.endsWith('.ofx') || /<STMTTRN>/i.test(texto)) {
    const out: TransacaoExtratoPf[] = [];
    const blocos = texto.match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || texto.split(/<STMTTRN>/i).slice(1);
    for (const b of blocos) {
      const mData = b.match(/<DTPOSTED>(\d{8})/i);
      const mVal = b.match(/<TRNAMT>([-+]?\d+(?:[.,]\d+)?)/i);
      const mMemo = b.match(/<(?:MEMO|NAME)>([^\r\n<]+)/i);
      if (!mData || !mVal) continue;
      const dRaw = mData[1];
      const data = `${dRaw.slice(0, 4)}-${dRaw.slice(4, 6)}-${dRaw.slice(6, 8)}`;
      const num = parseFloat(mVal[1].replace(',', '.'));
      if (!Number.isFinite(num) || num === 0) continue;
      out.push({
        data,
        descricao: (mMemo?.[1] || 'Lançamento bancário').trim().slice(0, 120),
        valor: Math.round(Math.abs(num) * 100) / 100,
        tipo: num > 0 ? 'receita' : 'despesa',
      });
    }
    return out;
  }

  // 2. CSV (separador ; ou ,)
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length < 2) return [];
  const sep = linhas[0].includes(';') ? ';' : ',';
  const out: TransacaoExtratoPf[] = [];

  for (let i = 1; i < linhas.length; i++) {
    const cols = linhas[i].split(sep).map((c) => c.replace(/^"|"$/g, '').trim());
    if (cols.length < 3) continue;

    // Detecta coluna de data (DD/MM/YYYY ou YYYY-MM-DD)
    let data = '';
    let desc = '';
    let valNum = 0;

    for (const c of cols) {
      if (!data) {
        const mBr = c.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
        const mIso = c.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (mBr) {
          data = `${mBr[3]}-${mBr[2]}-${mBr[1]}`;
          continue;
        }
        if (mIso) {
          data = `${mIso[1]}-${mIso[2]}-${mIso[3]}`;
          continue;
        }
      }
      if (valNum === 0 && /^[-+]?(?:R\$\s*)?[\d.,]+$/.test(c)) {
        const cleaned = c.replace(/R\$/gi, '').trim();
        const parsed = cleaned.includes(',')
          ? parseFloat(cleaned.replace(/\./g, '').replace(',', '.'))
          : parseFloat(cleaned);
        if (Number.isFinite(parsed) && parsed !== 0) {
          valNum = parsed;
          continue;
        }
      }
      if (c.length > desc.length && !/^\d+$/.test(c)) {
        desc = c;
      }
    }

    if (data && valNum !== 0) {
      out.push({
        data,
        descricao: (desc || 'Movimentação bancária').slice(0, 120),
        valor: Math.round(Math.abs(valNum) * 100) / 100,
        tipo: valNum > 0 ? 'receita' : 'despesa',
      });
    }
  }

  return out;
}

/**
 * Fallback determinístico para texto extraído de extratos bancários em PDF
 * (Nubank, Sicoob, Itaú, Bradesco, Inter, BB, Caixa, C6, Santander).
 */
export function parseTextoExtratoPdfPf(texto: string): TransacaoExtratoPf[] {
  const linhas = (texto || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const out: TransacaoExtratoPf[] = [];
  const anoAtual = new Date().getFullYear();

  // Tenta detectar ano de referência no cabeçalho do extrato
  let anoRef = anoAtual;
  const mAno = texto.match(/\b(202[0-9])\b/);
  if (mAno) anoRef = Number(mAno[1]);

  for (const linha of linhas) {
    if (
      /(saldo\s+(anterior|atual|final|bloqueado|dispon[ií]vel|total|(?:do\s+)?dia)|per[ií]odo\s+dos\s+lan[cç]amentos|total\s+de\s+(entradas|sa[ií]das)|extrato\s+de\s+conta)/i.test(
        linha
      )
    ) {
      continue;
    }

    // Data DD/MM/YYYY ou DD/MM
    const mDataFull = linha.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
    const mDataCurta = !mDataFull ? linha.match(/^(\d{2})\/(\d{2})\b/) : null;
    if (!mDataFull && !mDataCurta) continue;

    const data = mDataFull
      ? `${mDataFull[3]}-${mDataFull[2]}-${mDataFull[1]}`
      : `${anoRef}-${mDataCurta![2]}-${mDataCurta![1]}`;

    // Valor monetário brasileiro (ex.: -120,50 | 1.250,00 D | + 500,00 | R$ 85,00-)
    const mValores = [...linha.matchAll(/([-+]?\s*(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}\s*[-+CD]?)/gi)];
    if (mValores.length === 0) continue;

    // Pega o penúltimo valor se houver 2 valores na mesma linha (valor + saldo do dia), senão o único
    const rawValMatch = mValores.length >= 2 ? mValores[mValores.length - 2][1] : mValores[0][1];
    const cleanVal = rawValMatch.trim();
    const isNeg =
      cleanVal.startsWith('-') ||
      cleanVal.endsWith('-') ||
      /\bD$/i.test(cleanVal) ||
      /(pix\s+enviado|pagto|pagamento|compra|d[eé]bito|tarifa|saque|boleto\s+pago)/i.test(linha);
    const isPos =
      cleanVal.startsWith('+') ||
      cleanVal.endsWith('+') ||
      /\bC$/i.test(cleanVal) ||
      /(pix\s+recebido|cr[eé]dito|dep[oó]sito|sal[aá]rio|dividendo|rendimento|resgate|ted\s+receb)/i.test(linha);

    const numStr = cleanVal.replace(/[^\d,]/g, '').replace(',', '.');
    const valor = Math.round(parseFloat(numStr) * 100) / 100;
    if (!Number.isFinite(valor) || valor <= 0) continue;

    const descricao = linha
      .replace(/\b\d{2}\/\d{2}(?:\/\d{4})?\b/g, '')
      .replace(/[-+]?\s*(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}\s*[-+CD]?/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);

    out.push({
      data,
      descricao: descricao || 'Movimentação bancária (PDF)',
      valor,
      tipo: isPos && !isNeg ? 'receita' : isNeg ? 'despesa' : 'despesa',
    });
  }

  return out;
}

/** Mapeia o tipo de dívida para a categoria financeira PF mais adequada no Contas a Pagar. */
export function categoriaPorTipoDivida(tipoDivida: string): string {
  switch (String(tipoDivida || '').toLowerCase()) {
    case 'financiamento_imovel':
      return 'Moradia';
    case 'financiamento_veiculo':
      return 'Transporte';
    case 'rotativo_cartao':
      return 'Cartão de Crédito';
    case 'cheque_especial':
      return 'Juros';
    default:
      return 'Contas Fixas';
  }
}

/** Calcula as datas mensais de vencimento (YYYY-MM-DD) para lançar parcelas de uma dívida no Contas a Pagar. */
export function calcularVencimentosDivida(params: {
  primeiroVencimento?: string;
  diaVencimento?: number;
  parcelasRestantes: number;
  referenciaIso?: string;
  limiteParcelas?: number;
}): string[] {
  const total = Math.min(params.limiteParcelas ?? 24, Math.max(1, Math.trunc(Number(params.parcelasRestantes) || 1)));
  let anoBase: number;
  let mesBase: number; // 1..12
  let diaBase: number;

  if (params.primeiroVencimento && /^\d{4}-\d{2}-\d{2}$/.test(params.primeiroVencimento)) {
    const [y, m, d] = params.primeiroVencimento.split('-').map(Number);
    anoBase = y;
    mesBase = m;
    diaBase = d;
  } else {
    const ref = params.referenciaIso && /^\d{4}-\d{2}-\d{2}$/.test(params.referenciaIso)
      ? params.referenciaIso
      : new Date().toISOString().slice(0, 10);
    const [ry, rm, rd] = ref.split('-').map(Number);
    diaBase = Math.min(31, Math.max(1, Math.trunc(Number(params.diaVencimento) || 10)));
    anoBase = ry;
    mesBase = rm;
    // Se o dia de vencimento já passou neste mês, começa no próximo mês
    if (diaBase < rd) {
      mesBase += 1;
      if (mesBase > 12) {
        mesBase = 1;
        anoBase += 1;
      }
    }
  }

  const datas: string[] = [];
  for (let i = 0; i < total; i++) {
    const alvo = new Date(Date.UTC(anoBase, mesBase - 1 + i, 1));
    const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    const diaFinal = Math.min(diaBase, ultimoDia);
    datas.push(
      `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}-${String(diaFinal).padStart(2, '0')}`
    );
  }
  return datas;
}
