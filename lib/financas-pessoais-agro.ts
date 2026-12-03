// ============================================================
// PRIVILEGE LÉO — CONTROLE FINANCEIRO AGRO & LCDPR (POSTGRESQL + WHATSAPP)
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import {
  ETAPAS_PADRAO_PLANTIO,
  REGRAS_LEI_AGRO,
  avaliarConformidadeCampoPorTexto,
  avaliarQualidadeLeite,
  calcularFunruralEstimado,
  calcularProgressoPlantioSafra,
  calcularResumoAgro,
  calcularResumoLeite,
  ehAtividadeLeite,
  encontrarSafraPorTexto,
  etapasPadraoPorAtividade,
  formatarMoedaAgro,
  inferirCategoriaELcdprAgro,
  interpretarComandoAgroTexto,
  normalizarTextoAgro,
  simularMargemSafra,
  type BarterAgroItem,
  type DiarioCampoItem,
  type EstoqueAgroItem,
  type EtapaPlantioItem,
  type LancamentoAgroItem,
  type ProducaoLeiteItem,
  type PropriedadeAgroItem,
  type SafraAgroItem,
} from './financas-pessoais-agro-utils';

export * from './financas-pessoais-agro-utils';

let tabelasAgroGarantidas = false;

export async function ensureFinancasAgroTables() {
  if (tabelasAgroGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_propriedades (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      municipio TEXT NOT NULL DEFAULT '',
      uf TEXT NOT NULL DEFAULT '',
      area_total_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
      inscricao_estadual TEXT NOT NULL DEFAULT '',
      nirf_cib TEXT NOT NULL DEFAULT '',
      tipo_exploracao TEXT NOT NULL DEFAULT 'agricultura',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_prop_owner ON financas_pessoais_agro_propriedades(owner_key, nome ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_safras (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      cultura_ou_atividade TEXT NOT NULL DEFAULT 'Soja',
      talhao_ou_lote TEXT NOT NULL DEFAULT '',
      area_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
      orcamento_custeio DOUBLE PRECISION NOT NULL DEFAULT 0,
      meta_produtividade_sacas_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'ativa',
      data_inicio TEXT NOT NULL DEFAULT '',
      previsao_colheita TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_safra_owner ON financas_pessoais_agro_safras(owner_key, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_lancamentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      lancamento_pf_id TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL DEFAULT 'despesa',
      categoria TEXT NOT NULL DEFAULT 'Outros',
      classificacao_lcdpr TEXT NOT NULL DEFAULT 'custeio_dedutivel',
      tipo_doc_fiscal TEXT NOT NULL DEFAULT 'NF-e',
      numero_doc TEXT NOT NULL DEFAULT '',
      cpf_cnpj_contraparte TEXT NOT NULL DEFAULT '',
      quantidade DOUBLE PRECISION NOT NULL DEFAULT 0,
      unidade TEXT NOT NULL DEFAULT '',
      valor_unitario DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      data TEXT NOT NULL,
      descricao TEXT NOT NULL,
      forma_pagamento TEXT NOT NULL DEFAULT 'PIX',
      status TEXT NOT NULL DEFAULT 'pago',
      dedutivel_lcdpr BOOLEAN NOT NULL DEFAULT TRUE,
      comprovante_data TEXT,
      comprovante_nome TEXT,
      origem TEXT NOT NULL DEFAULT 'painel',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_lanc_owner ON financas_pessoais_agro_lancamentos(owner_key, data DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_estoque (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      nome_item TEXT NOT NULL,
      grupo TEXT NOT NULL DEFAULT 'insumo',
      unidade TEXT NOT NULL DEFAULT 'sc',
      quantidade_atual DOUBLE PRECISION NOT NULL DEFAULT 0,
      custo_medio_unitario DOUBLE PRECISION NOT NULL DEFAULT 0,
      estoque_minimo DOUBLE PRECISION NOT NULL DEFAULT 0,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_est_owner ON financas_pessoais_agro_estoque(owner_key, nome_item ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_barter (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      contraparte TEXT NOT NULL,
      produto_recebido TEXT NOT NULL,
      valor_referencia_insumo DOUBLE PRECISION NOT NULL DEFAULT 0,
      commodity_entrega TEXT NOT NULL DEFAULT 'Soja',
      sacas_comprometidas DOUBLE PRECISION NOT NULL DEFAULT 0,
      sacas_entregues DOUBLE PRECISION NOT NULL DEFAULT 0,
      preco_referencia_saca DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_vencimento TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'aberto',
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_barter_owner ON financas_pessoais_agro_barter(owner_key, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_etapas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      safra_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      ordem INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pendente',
      progresso_pct INTEGER NOT NULL DEFAULT 0,
      data_inicio TEXT NOT NULL DEFAULT '',
      data_conclusao TEXT NOT NULL DEFAULT '',
      observacao TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_etapas_safra ON financas_pessoais_agro_etapas(owner_key, safra_id, ordem ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_diario (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL,
      etapa_id TEXT NOT NULL DEFAULT '',
      etapa_nome TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      descricao TEXT NOT NULL,
      progresso_pct INTEGER NOT NULL DEFAULT 0,
      area_aplicada_ha DOUBLE PRECISION NOT NULL DEFAULT 0,
      produto_ou_cultivar TEXT NOT NULL DEFAULT '',
      foto_data TEXT,
      foto_nome TEXT,
      origem TEXT NOT NULL DEFAULT 'painel',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_diario_safra ON financas_pessoais_agro_diario(owner_key, safra_id, data DESC, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_leite (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      periodo TEXT NOT NULL DEFAULT 'dia',
      tipo_registro TEXT NOT NULL DEFAULT 'ordenha',
      litros DOUBLE PRECISION NOT NULL DEFAULT 0,
      vacas_lactacao INTEGER NOT NULL DEFAULT 0,
      preco_litro DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_venda DOUBLE PRECISION NOT NULL DEFAULT 0,
      laticinio TEXT NOT NULL DEFAULT '',
      ccs INTEGER NOT NULL DEFAULT 0,
      cbt INTEGER NOT NULL DEFAULT 0,
      gordura_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
      proteina_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
      observacao TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'painel',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_leite_owner ON financas_pessoais_agro_leite(owner_key, data DESC, created_at DESC)`
  );

  tabelasAgroGarantidas = true;
}

export async function criarEtapasPadraoParaSafra(params: {
  ownerKey: string;
  safraId: string;
  culturaOuAtividade?: string;
  nomes?: string[];
}): Promise<number> {
  await ensureFinancasAgroTables();
  const existentes = await db.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT id FROM financas_pessoais_agro_etapas WHERE safra_id = $1 LIMIT 1`,
    params.safraId
  );
  if (existentes[0]) return 0;

  let atividade = params.culturaOuAtividade || '';
  if (!atividade && !params.nomes?.length) {
    const sRow = await db
      .$queryRawUnsafe<Array<{ cultura_ou_atividade: string }>>(
        `SELECT cultura_ou_atividade FROM financas_pessoais_agro_safras WHERE id = $1 LIMIT 1`,
        params.safraId
      )
      .catch(() => []);
    atividade = sRow[0]?.cultura_ou_atividade || '';
  }

  const lista =
    params.nomes && params.nomes.length > 0
      ? params.nomes
      : [...(atividade ? etapasPadraoPorAtividade(atividade) : ETAPAS_PADRAO_PLANTIO)];
  for (let i = 0; i < lista.length; i++) {
    const nome = String(lista[i] || '').trim().slice(0, 70);
    if (!nome) continue;
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_etapas
        (id, owner_key, safra_id, nome, ordem, status, progresso_pct, data_inicio, data_conclusao, observacao, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'pendente', 0, '', '', '', NOW(), NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      params.safraId,
      nome,
      i + 1
    );
  }
  return lista.length;
}

function hojeBrasiliaAgro(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export async function carregarDadosAgro(allKeys: string[], anoFiscal?: string) {
  await ensureFinancasAgroTables();
  const keys = allKeys.length > 0 ? allKeys : ['__none__'];

  const [propRows, safraRows, lancRows, estRows, barterRows, etapaRows, diarioRows, leiteRows] = await Promise.all([
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_propriedades WHERE owner_key = ANY($1) ORDER BY nome ASC`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_safras WHERE owner_key = ANY($1) ORDER BY created_at DESC`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT id, owner_key, propriedade_id, safra_id, lancamento_pf_id, tipo, categoria, classificacao_lcdpr,
              tipo_doc_fiscal, numero_doc, cpf_cnpj_contraparte, quantidade, unidade, valor_unitario, valor_total,
              data, descricao, forma_pagamento, status, dedutivel_lcdpr, (comprovante_data IS NOT NULL) AS tem_comprovante,
              comprovante_nome, origem, created_at
       FROM financas_pessoais_agro_lancamentos
       WHERE owner_key = ANY($1)
       ORDER BY data DESC, created_at DESC
       LIMIT 600`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_estoque WHERE owner_key = ANY($1) ORDER BY nome_item ASC`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_barter WHERE owner_key = ANY($1) ORDER BY created_at DESC`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_etapas WHERE owner_key = ANY($1) ORDER BY ordem ASC`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT id, owner_key, safra_id, etapa_id, etapa_nome, data, descricao, progresso_pct, area_aplicada_ha,
              produto_ou_cultivar, (foto_data IS NOT NULL) AS tem_foto, foto_nome, origem, created_at
       FROM financas_pessoais_agro_diario
       WHERE owner_key = ANY($1)
       ORDER BY data DESC, created_at DESC
       LIMIT 300`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_leite WHERE owner_key = ANY($1) ORDER BY data DESC, created_at DESC LIMIT 365`,
      keys
    ),
  ]);

  const propriedades: PropriedadeAgroItem[] = propRows.map((p) => ({
    id: String(p.id),
    nome: String(p.nome || ''),
    municipio: String(p.municipio || ''),
    uf: String(p.uf || ''),
    areaTotalHa: Number(p.area_total_ha || 0),
    inscricaoEstadual: String(p.inscricao_estadual || ''),
    nirfCib: String(p.nirf_cib || ''),
    tipoExploracao: String(p.tipo_exploracao || 'agricultura'),
    createdAt: p.created_at ? new Date(p.created_at).toISOString() : '',
  }));

  const safras: SafraAgroItem[] = safraRows.map((s) => ({
    id: String(s.id),
    propriedadeId: String(s.propriedade_id || ''),
    nome: String(s.nome || ''),
    culturaOuAtividade: String(s.cultura_ou_atividade || 'Soja'),
    talhaoOuLote: String(s.talhao_ou_lote || ''),
    areaHa: Number(s.area_ha || 0),
    orcamentoCusteio: Number(s.orcamento_custeio || 0),
    metaProdutividadeSacasHa: Number(s.meta_produtividade_sacas_ha || 0),
    status: String(s.status || 'ativa'),
    dataInicio: String(s.data_inicio || ''),
    previsaoColheita: String(s.previsao_colheita || ''),
    createdAt: s.created_at ? new Date(s.created_at).toISOString() : '',
  }));

  const lancamentos: Array<LancamentoAgroItem & { temComprovante?: boolean }> = lancRows.map((l) => ({
    id: String(l.id),
    propriedadeId: String(l.propriedade_id || ''),
    safraId: String(l.safra_id || ''),
    lancamentoPfId: String(l.lancamento_pf_id || ''),
    tipo: l.tipo === 'receita' ? 'receita' : 'despesa',
    categoria: String(l.categoria || 'Outros'),
    classificacaoLcdpr: String(l.classificacao_lcdpr || 'custeio_dedutivel'),
    tipoDocFiscal: String(l.tipo_doc_fiscal || 'NF-e'),
    numeroDoc: String(l.numero_doc || ''),
    cpfCnpjContraparte: String(l.cpf_cnpj_contraparte || ''),
    quantidade: Number(l.quantidade || 0),
    unidade: String(l.unidade || ''),
    valorUnitario: Number(l.valor_unitario || 0),
    valorTotal: Number(l.valor_total || 0),
    data: String(l.data || ''),
    descricao: String(l.descricao || ''),
    formaPagamento: String(l.forma_pagamento || 'PIX'),
    status: l.status === 'pendente' ? 'pendente' : 'pago',
    dedutivelLcdpr: l.dedutivel_lcdpr !== false,
    temComprovante: Boolean(l.tem_comprovante),
    comprovanteNome: l.comprovante_nome ? String(l.comprovante_nome) : null,
    origem: String(l.origem || 'painel'),
    createdAt: l.created_at ? new Date(l.created_at).toISOString() : '',
  }));

  const estoques: EstoqueAgroItem[] = estRows.map((e) => ({
    id: String(e.id),
    propriedadeId: String(e.propriedade_id || ''),
    nomeItem: String(e.nome_item || ''),
    grupo: e.grupo === 'grao' ? 'grao' : e.grupo === 'pecuaria' ? 'pecuaria' : 'insumo',
    unidade: String(e.unidade || 'sc'),
    quantidadeAtual: Number(e.quantidade_atual || 0),
    custoMedioUnitario: Number(e.custo_medio_unitario || 0),
    estoqueMinimo: Number(e.estoque_minimo || 0),
    updatedAt: e.updated_at ? new Date(e.updated_at).toISOString() : '',
  }));

  const contratosBarter: BarterAgroItem[] = barterRows.map((b) => ({
    id: String(b.id),
    safraId: String(b.safra_id || ''),
    contraparte: String(b.contraparte || ''),
    produtoRecebido: String(b.produto_recebido || ''),
    valorReferenciaInsumo: Number(b.valor_referencia_insumo || 0),
    commodityEntrega: String(b.commodity_entrega || 'Soja'),
    sacasComprometidas: Number(b.sacas_comprometidas || 0),
    sacasEntregues: Number(b.sacas_entregues || 0),
    precoReferenciaSaca: Number(b.preco_referencia_saca || 0),
    dataVencimento: String(b.data_vencimento || ''),
    status: (['aberto', 'parcial', 'quitado', 'cancelado'].includes(String(b.status))
      ? b.status
      : 'aberto') as BarterAgroItem['status'],
    observacoes: String(b.observacoes || ''),
    createdAt: b.created_at ? new Date(b.created_at).toISOString() : '',
  }));

  const etapasPlantio: EtapaPlantioItem[] = etapaRows.map((e) => ({
    id: String(e.id),
    safraId: String(e.safra_id || ''),
    nome: String(e.nome || ''),
    ordem: Number(e.ordem || 0),
    status: (['pendente', 'em_andamento', 'concluida'].includes(String(e.status))
      ? e.status
      : 'pendente') as EtapaPlantioItem['status'],
    progressoPct: Number(e.progresso_pct || 0),
    dataInicio: String(e.data_inicio || ''),
    dataConclusao: String(e.data_conclusao || ''),
    observacao: String(e.observacao || ''),
  }));

  const diarioCampo: DiarioCampoItem[] = diarioRows.map((d) => ({
    id: String(d.id),
    safraId: String(d.safra_id || ''),
    etapaId: String(d.etapa_id || ''),
    etapaNome: String(d.etapa_nome || ''),
    data: String(d.data || ''),
    descricao: String(d.descricao || ''),
    progressoPct: Number(d.progresso_pct || 0),
    areaAplicadaHa: Number(d.area_aplicada_ha || 0),
    produtoOuCultivar: String(d.produto_ou_cultivar || ''),
    temFoto: Boolean(d.tem_foto),
    fotoNome: d.foto_nome ? String(d.foto_nome) : null,
    origem: String(d.origem || 'painel'),
    createdAt: d.created_at ? new Date(d.created_at).toISOString() : '',
  }));

  const producaoLeite: ProducaoLeiteItem[] = leiteRows.map((l) => ({
    id: String(l.id),
    propriedadeId: String(l.propriedade_id || ''),
    safraId: String(l.safra_id || ''),
    data: String(l.data || ''),
    periodo: (['dia', 'manha', 'tarde', 'fechamento'].includes(String(l.periodo))
      ? l.periodo
      : 'dia') as ProducaoLeiteItem['periodo'],
    tipoRegistro: (['ordenha', 'entrega', 'qualidade'].includes(String(l.tipo_registro))
      ? l.tipo_registro
      : 'ordenha') as ProducaoLeiteItem['tipoRegistro'],
    litros: Number(l.litros || 0),
    vacasLactacao: Number(l.vacas_lactacao || 0),
    precoLitro: Number(l.preco_litro || 0),
    valorVenda: Number(l.valor_venda || 0),
    laticinio: String(l.laticinio || ''),
    ccs: Number(l.ccs || 0),
    cbt: Number(l.cbt || 0),
    gorduraPct: Number(l.gordura_pct || 0),
    proteinaPct: Number(l.proteina_pct || 0),
    observacao: String(l.observacao || ''),
    origem: String(l.origem || 'painel'),
    createdAt: l.created_at ? new Date(l.created_at).toISOString() : '',
  }));

  const resumo = calcularResumoAgro({
    propriedades,
    safras,
    lancamentos,
    estoques,
    contratosBarter,
    etapasPlantio,
    anoFiscal,
  });

  const resumoLeite = calcularResumoLeite({
    registros: producaoLeite,
    lancamentos,
    safras,
  });

  return {
    propriedades,
    safras,
    lancamentos,
    estoques,
    contratosBarter,
    etapasPlantio,
    diarioCampo,
    producaoLeite,
    resumo,
    resumoLeite,
  };
}

export async function registrarProducaoLeite(params: {
  ownerKey: string;
  userId?: string | null;
  phone?: string | null;
  propriedadeId?: string;
  safraId?: string;
  safraNome?: string;
  data?: string;
  periodo?: 'dia' | 'manha' | 'tarde' | 'fechamento';
  tipoRegistro: 'ordenha' | 'entrega' | 'qualidade';
  litros?: number;
  vacasLactacao?: number;
  precoLitro?: number;
  valorVenda?: number;
  laticinio?: string;
  ccs?: number;
  cbt?: number;
  gorduraPct?: number;
  proteinaPct?: number;
  observacao?: string;
  comprovanteData?: string | null;
  comprovanteNome?: string | null;
  origem?: string;
}) {
  await ensureFinancasAgroTables();
  const id = crypto.randomUUID();
  const hoje = params.data || hojeBrasiliaAgro();
  const litros = Math.round(Math.max(0, Number(params.litros || 0)) * 100) / 100;
  const vacas = Math.max(0, Math.trunc(Number(params.vacasLactacao || 0)));
  const preco = Math.round(Math.max(0, Number(params.precoLitro || 0)) * 100) / 100;
  const valorVenda =
    Math.round(
      Math.max(0, Number(params.valorVenda || 0) > 0 ? Number(params.valorVenda) : litros * preco) * 100
    ) / 100;

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_leite
      (id, owner_key, user_id, propriedade_id, safra_id, data, periodo, tipo_registro, litros, vacas_lactacao, preco_litro, valor_venda, laticinio, ccs, cbt, gordura_pct, proteina_pct, observacao, origem, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, NOW())`,
    id,
    params.ownerKey,
    params.userId || '',
    params.propriedadeId || '',
    params.safraId || '',
    hoje,
    params.periodo || 'dia',
    params.tipoRegistro,
    litros,
    vacas,
    preco,
    valorVenda,
    String(params.laticinio || '').slice(0, 80),
    Math.max(0, Math.trunc(Number(params.ccs || 0))),
    Math.max(0, Math.trunc(Number(params.cbt || 0))),
    Math.max(0, Number(params.gorduraPct || 0)),
    Math.max(0, Number(params.proteinaPct || 0)),
    String(params.observacao || '').slice(0, 220),
    params.origem || 'painel'
  );

  // Se houve faturamento/entrega ao laticínio com valor em R$, registra automaticamente como Receita Rural (LCDPR)
  if (params.tipoRegistro === 'entrega' && valorVenda > 0) {
    await registrarLancamentoAgroELancamentoPf({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.phone,
      propriedadeId: params.propriedadeId,
      safraId: params.safraId,
      safraNome: params.safraNome || 'Produção de Leite',
      tipo: 'receita',
      categoria: 'Venda de Produção Rural',
      classificacaoLcdpr: 'receita_rural',
      tipoDocFiscal: 'NF-e / Talão Laticínio',
      quantidade: litros,
      unidade: 'L',
      valorUnitario: preco || (litros > 0 ? Math.round((valorVenda / litros) * 100) / 100 : 0),
      valorTotal: valorVenda,
      data: hoje,
      descricao: `${params.laticinio ? `${params.laticinio} — ` : ''}Entrega de ${litros}L de leite`.slice(0, 140),
      formaPagamento: 'PIX',
      status: 'pago',
      dedutivelLcdpr: true,
      comprovanteData: params.comprovanteData || null,
      comprovanteNome: params.comprovanteNome || null,
      origem: params.origem || 'painel_leite',
    });
  }

  return { id, valorVenda };
}

export async function registrarPassoPlantio(params: {
  ownerKey: string;
  allKeys: string[];
  userId?: string | null;
  safraId: string;
  etapaId?: string | null;
  etapaSugerida?: string;
  novoStatus?: 'pendente' | 'em_andamento' | 'concluida';
  progressoPct?: number | null;
  data?: string;
  descricao: string;
  areaAplicadaHa?: number;
  produtoOuCultivar?: string;
  fotoData?: string | null;
  fotoNome?: string | null;
  origem?: string;
}): Promise<{
  diarioId: string;
  etapaAtualizada: EtapaPlantioItem | null;
  progressoSafra: ReturnType<typeof calcularProgressoPlantioSafra>;
}> {
  await ensureFinancasAgroTables();
  const keys = params.allKeys.length > 0 ? params.allKeys : [params.ownerKey];
  const hoje = params.data || hojeBrasiliaAgro();

  let etapaRows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_agro_etapas WHERE safra_id = $1 AND owner_key = ANY($2) ORDER BY ordem ASC`,
    params.safraId,
    keys
  );
  if (etapaRows.length === 0) {
    await criarEtapasPadraoParaSafra({ ownerKey: params.ownerKey, safraId: params.safraId });
    etapaRows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_etapas WHERE safra_id = $1 AND owner_key = ANY($2) ORDER BY ordem ASC`,
      params.safraId,
      keys
    );
  }

  let etapaAlvo = params.etapaId ? etapaRows.find((e) => String(e.id) === params.etapaId) : undefined;
  if (!etapaAlvo && params.etapaSugerida) {
    const sugNorm = normalizarTextoAgro(params.etapaSugerida);
    etapaAlvo = etapaRows.find((e) => {
      const n = normalizarTextoAgro(String(e.nome || ''));
      return n === sugNorm || n.includes(sugNorm.split(' ')[0]) || sugNorm.includes(n.split(' ')[0]);
    });
  }
  if (!etapaAlvo) {
    etapaAlvo =
      etapaRows.find((e) => String(e.status) === 'em_andamento') ||
      etapaRows.find((e) => String(e.status) === 'pendente') ||
      etapaRows[0];
  }

  let etapaAtualizada: EtapaPlantioItem | null = null;
  if (etapaAlvo) {
    const statusAtual = String(etapaAlvo.status || 'pendente');
    const stNovo: 'pendente' | 'em_andamento' | 'concluida' =
      params.novoStatus ||
      (params.progressoPct === 100
        ? 'concluida'
        : statusAtual === 'concluida'
        ? 'concluida'
        : 'em_andamento');

    const pctAtual = Number(etapaAlvo.progresso_pct || 0);
    const pctNovo =
      stNovo === 'concluida'
        ? 100
        : stNovo === 'pendente'
        ? 0
        : params.progressoPct !== null && params.progressoPct !== undefined
        ? Math.min(100, Math.max(0, Math.round(params.progressoPct)))
        : Math.max(pctAtual, 25);

    const dataInicio = String(etapaAlvo.data_inicio || '') || (stNovo !== 'pendente' ? hoje : '');
    const dataConclusao = stNovo === 'concluida' ? String(etapaAlvo.data_conclusao || '') || hoje : '';
    const obsNova = params.descricao.slice(0, 200);

    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_agro_etapas
       SET status = $2, progresso_pct = $3, data_inicio = $4, data_conclusao = $5, observacao = $6, updated_at = NOW()
       WHERE id = $1`,
      etapaAlvo.id,
      stNovo,
      pctNovo,
      dataInicio,
      dataConclusao,
      obsNova
    );

    etapaAtualizada = {
      id: String(etapaAlvo.id),
      safraId: String(etapaAlvo.safra_id),
      nome: String(etapaAlvo.nome),
      ordem: Number(etapaAlvo.ordem || 0),
      status: stNovo,
      progressoPct: pctNovo,
      dataInicio,
      dataConclusao,
      observacao: obsNova,
    };
  }

  const diarioId = crypto.randomUUID();
  const fotoValida =
    params.fotoData && params.fotoData.startsWith('data:') && params.fotoData.length <= 4 * 1024 * 1024
      ? params.fotoData
      : null;

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_diario
      (id, owner_key, user_id, safra_id, etapa_id, etapa_nome, data, descricao, progresso_pct, area_aplicada_ha, produto_ou_cultivar, foto_data, foto_nome, origem, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())`,
    diarioId,
    params.ownerKey,
    params.userId || '',
    params.safraId,
    etapaAtualizada?.id || '',
    etapaAtualizada?.nome || params.etapaSugerida || 'Registro de Campo',
    hoje,
    params.descricao.slice(0, 260),
    etapaAtualizada?.progressoPct || params.progressoPct || 0,
    Math.max(0, Number(params.areaAplicadaHa || 0)),
    String(params.produtoOuCultivar || '').slice(0, 80),
    fotoValida,
    params.fotoNome || null,
    params.origem || 'painel'
  );

  const etapasAtualizadasRows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_agro_etapas WHERE safra_id = $1 AND owner_key = ANY($2) ORDER BY ordem ASC`,
    params.safraId,
    keys
  );
  const etapasMapeadas: EtapaPlantioItem[] = etapasAtualizadasRows.map((e) => ({
    id: String(e.id),
    safraId: String(e.safra_id),
    nome: String(e.nome),
    ordem: Number(e.ordem || 0),
    status: (['pendente', 'em_andamento', 'concluida'].includes(String(e.status))
      ? e.status
      : 'pendente') as EtapaPlantioItem['status'],
    progressoPct: Number(e.progresso_pct || 0),
    dataInicio: String(e.data_inicio || ''),
    dataConclusao: String(e.data_conclusao || ''),
    observacao: String(e.observacao || ''),
  }));

  return {
    diarioId,
    etapaAtualizada,
    progressoSafra: calcularProgressoPlantioSafra(etapasMapeadas),
  };
}

export async function registrarLancamentoAgroELancamentoPf(params: {
  ownerKey: string;
  userId?: string | null;
  phone?: string | null;
  propriedadeId?: string;
  safraId?: string;
  safraNome?: string;
  tipo: 'receita' | 'despesa';
  categoria: string;
  classificacaoLcdpr: string;
  tipoDocFiscal?: string;
  numeroDoc?: string;
  cpfCnpjContraparte?: string;
  quantidade?: number;
  unidade?: string;
  valorUnitario?: number;
  valorTotal: number;
  data: string;
  descricao: string;
  formaPagamento?: string;
  status?: 'pago' | 'pendente';
  dedutivelLcdpr?: boolean;
  comprovanteData?: string | null;
  comprovanteNome?: string | null;
  origem?: string;
}) {
  await ensureFinancasAgroTables();
  const id = crypto.randomUUID();
  const lancamentoPfId = crypto.randomUUID();
  const val = Math.round(Math.max(0, Number(params.valorTotal || 0)) * 100) / 100;
  const forma = String(params.formaPagamento || 'PIX').trim() || 'PIX';
  const statusFinal = params.status === 'pendente' ? 'pendente' : 'pago';
  const dedutivel = params.dedutivelLcdpr !== false;

  const prefixoSafra = params.safraNome ? ` · ${params.safraNome}` : '';
  const descPf = `[Agro${prefixoSafra}] ${params.descricao}`.slice(0, 140);
  const catPf = params.tipo === 'receita' ? 'Vendas' : 'Compras';

  await db
    .$executeRawUnsafe(
      `INSERT INTO financas_pessoais_lancamentos
        (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, escopo, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'pj', NOW())`,
      lancamentoPfId,
      params.ownerKey,
      params.userId || null,
      params.phone || '',
      params.tipo,
      val,
      catPf,
      forma,
      descPf,
      params.data,
      statusFinal,
      dedutivel,
      params.origem || `agro:${params.safraId || 'geral'}`
    )
    .catch(() => {});

  const compValido =
    params.comprovanteData && params.comprovanteData.startsWith('data:') && params.comprovanteData.length <= 4 * 1024 * 1024
      ? params.comprovanteData
      : null;

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_lancamentos
      (id, owner_key, user_id, propriedade_id, safra_id, lancamento_pf_id, tipo, categoria, classificacao_lcdpr,
       tipo_doc_fiscal, numero_doc, cpf_cnpj_contraparte, quantidade, unidade, valor_unitario, valor_total,
       data, descricao, forma_pagamento, status, dedutivel_lcdpr, comprovante_data, comprovante_nome, origem, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, NOW())`,
    id,
    params.ownerKey,
    params.userId || '',
    params.propriedadeId || '',
    params.safraId || '',
    lancamentoPfId,
    params.tipo,
    params.categoria,
    params.classificacaoLcdpr,
    params.tipoDocFiscal || 'NF-e',
    params.numeroDoc || '',
    params.cpfCnpjContraparte || '',
    Number(params.quantidade || 0),
    params.unidade || '',
    Number(params.valorUnitario || 0),
    val,
    params.data,
    params.descricao.slice(0, 140),
    forma,
    statusFinal,
    dedutivel,
    compValido,
    params.comprovanteNome || null,
    params.origem || 'painel'
  );

  return { id, lancamentoPfId };
}

async function buscarUltimaMidiaChat(chatId?: string): Promise<{ mediaUrl: string; fileName: string } | null> {
  if (!chatId) return null;
  try {
    const rows = await db.$queryRawUnsafe<Array<{ media_url: string | null; text: string | null }>>(
      `SELECT media_url, text FROM whatsapp_messages
       WHERE chat_id = $1 AND from_me = FALSE AND media_type IN ('document', 'image')
         AND media_url IS NOT NULL AND "timestamp" >= NOW() - INTERVAL '15 minutes'
       ORDER BY "timestamp" DESC LIMIT 1`,
      chatId
    );
    if (rows[0]?.media_url) {
      const cleanName = String(rows[0].text || '').replace(/^📄\s*/, '').trim();
      return {
        mediaUrl: String(rows[0].media_url),
        fileName: cleanName && cleanName.length <= 100 ? cleanName : 'Nota_Agro.pdf',
      };
    }
  } catch {
    // ignora erro
  }
  return null;
}

export async function processarComandoAgroWhatsApp(params: {
  ownerKey: string;
  allKeys: string[];
  chatId?: string;
  userId?: string | null;
  cleanPhone: string;
  sendJid: string;
  texto: string;
  formaPagamento?: string;
  mediaUrl?: string | null;
  fileName?: string | null;
  enviarMensagem: (jid: string, msg: string) => Promise<any>;
}): Promise<boolean> {
  const texto = String(params.texto || '').trim();
  if (!texto) return false;

  const cmd = interpretarComandoAgroTexto(texto);
  if (!cmd) return false;

  await ensureFinancasAgroTables();

  if (cmd.kind === 'cotacao_agro') {
    if (cmd.simulacao) {
      const sim = simularMargemSafra({
        hectares: cmd.simulacao.hectares,
        produtividadeSacasHa: cmd.simulacao.prod,
        precoSaca: cmd.simulacao.preco,
        custoPorHa: cmd.simulacao.custoHa,
      });
      await params.enviarMensagem(
        params.sendJid,
        [
          `🌾 *Simulação de Margem da Lavoura*`,
          `• *Área:* ${sim.hectares} ha | *Produção:* ${sim.producaoTotalSacas.toLocaleString('pt-BR')} sacas`,
          `• *Receita bruta estimada:* ${formatarMoedaAgro(sim.receitaBruta)}`,
          sim.custoTotal > 0 ? `• *Custo total:* ${formatarMoedaAgro(sim.custoTotal)}` : '',
          sim.custoTotal > 0
            ? `• *Resultado líquido:* ${formatarMoedaAgro(sim.resultadoLiquido)} (Margem ${sim.margemPct}%)`
            : '',
          sim.pontoEquilibrioSacasHa > 0
            ? `⚖️ *Ponto de equilíbrio:* ${sim.pontoEquilibrioSacasHa} sacas/ha só para pagar o custeio`
            : '',
        ]
          .filter(Boolean)
          .join('\n')
      );
      return true;
    }

    const dados = await carregarDadosAgro(params.allKeys);
    const propRef = dados.propriedades[0];
    const localRef = propRef?.municipio ? `${propRef.municipio}/${propRef.uf || 'PR'}` : 'Paraná / Brasil';

    const iaResp = await generateText({
      system:
        'Você é o Léo, assessor financeiro do agronegócio brasileiro. Pesquise cotações atuais reais na web para o produtor rural e responda em português direto para WhatsApp, com valores em R$, praça/fonte e data de referência.',
      prompt: `Busque a cotação mais recente hoje para "${cmd.commodity}" (referência Brasil / CEPEA / Paraná / ${localRef}) e também dólar comercial se relevante. Pergunta do produtor: "${cmd.texto}". Seja objetivo em até 7 linhas.`,
      webSearch: true,
      maxTokens: 600,
      timeoutMs: 22000,
    }).catch(() => ({ text: null as string | null }));

    if (iaResp?.text) {
      await params.enviarMensagem(
        params.sendJid,
        `🌾 *Cotação Agro ao Vivo (${localRef}):*\n\n${iaResp.text.trim()}\n\n_Se quiser simular sua margem, mande ex.: "Simula 50 ha 65 sc a R$ 130 com custo 4500/ha"._`
      );
      return true;
    }

    await params.enviarMensagem(
      params.sendJid,
      [
        `🌾 *Consulta de Cotação (${cmd.commodity})*`,
        `Não consegui puxar a cotação online agora pela IA. Confira rapidamente nos portais oficiais:`,
        `• CEPEA/Esalq: https://www.cepea.esalq.usp.br/br`,
        `• Agrolink Cotações: https://www.agrolink.com.br/cotacoes`,
        ``,
        `💡 Você também pode simular sua margem aqui: _"Simula 50 ha 65 sc a R$ 130 com custo 4500/ha"_`,
      ].join('\n')
    );
    return true;
  }

  const dados = await carregarDadosAgro(params.allKeys);

  if (cmd.kind === 'duvida_lei_agro') {
    const aud = dados.resumo.auditoriaLcdpr;
    const temaMap: Record<string, string> = {
      lcdpr: 'LCDPR',
      auditoria: 'LCDPR',
      funrural: 'Funrural',
      arrendamento: 'Arrendamento',
      leite: 'Leite',
      campo_defensivos: 'Defensivos',
      sanidade_gta: 'Sanidade',
    };
    const chave = temaMap[cmd.tema] || 'LCDPR';
    const regrasSelecionadas = REGRAS_LEI_AGRO.filter(
      (x) =>
        x.tema.includes(chave) ||
        x.resumo.includes(chave) ||
        (cmd.tema === 'lcdpr' && x.tema.includes('Regime de Caixa'))
    );
    const listaRegras = regrasSelecionadas.length > 0 ? regrasSelecionadas : REGRAS_LEI_AGRO.slice(0, 3);

    const linhas = [
      `⚖️ *Legislação & Conformidade Agro (Brasil)*`,
      ``,
      ...listaRegras.flatMap((x) => [`📘 *${x.tema}* _(${x.lei})_`, x.resumo, ``]),
      (cmd.tema === 'auditoria' || cmd.tema === 'lcdpr') && aud.totalAnalisados > 0
        ? [
            `🔍 *Sua Situação Atual (${aud.ano}):*`,
            `• *Conformidade LCDPR:* *${aud.scoreConformidade}%* (${aud.pctTetoLcdpr}% do teto de R$ 4,8 milhões)`,
            ...(aud.pendencias.length > 0
              ? aud.pendencias.slice(0, 3).map((p) => `• ⚠️ ${p.titulo} _(${p.lei})_`)
              : [`• ✅ Nenhuma pendência fiscal encontrada nos ${aud.totalAnalisados} lançamentos pagos!`]),
          ].join('\n')
        : '',
      `_Consulte sempre sua contabilidade rural / agrônomo para casos específicos (ex.: opção anual do Funrural pela folha em janeiro)._`,
    ].filter(Boolean);

    await params.enviarMensagem(params.sendJid, linhas.join('\n'));
    return true;
  }

  if (cmd.kind === 'resumo_agro') {
    const r = dados.resumo;
    if (
      dados.propriedades.length === 0 &&
      dados.safras.length === 0 &&
      dados.lancamentos.length === 0
    ) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🌾 *Controle Financeiro Agro & LCDPR*`,
          `Você ainda não tem lançamentos rurais registrados.`,
          ``,
          `Você pode cadastrar propriedades/safras na aba *🌾 Agro & LCDPR* ou já começar mandando por aqui:`,
          `• _"Gastei 18.500 de adubo na safra soja 26/27"_`,
          `• _"Vendi 600 sacas de soja a 128 reais na Coasul"_`,
          `• _"Como está meu LCDPR esse ano?"_`,
        ].join('\n')
      );
      return true;
    }

    const safraAlvo = encontrarSafraPorTexto(cmd.texto, dados.safras);
    if (safraAlvo && !cmd.focoLcdpr) {
      const sr = r.porSafra.find((x) => x.id === safraAlvo.id);
      if (sr) {
        const linhas = [
          `🌱 *Resumo da Safra: ${sr.nome}* (${sr.culturaOuAtividade})`,
          sr.talhaoOuLote ? `• *Talhão/Lote:* ${sr.talhaoOuLote}` : '',
          sr.areaHa > 0 ? `• *Área:* ${sr.areaHa} ha` : '',
          `• *Custeio / Despesas:* ${formatarMoedaAgro(sr.custeio)}${sr.custoPorHa > 0 ? ` (${formatarMoedaAgro(sr.custoPorHa)}/ha)` : ''}`,
          `• *Receitas / Vendas:* ${formatarMoedaAgro(sr.receita)}`,
          `• *Resultado:* ${formatarMoedaAgro(sr.lucro)}`,
          sr.orcamentoCusteio > 0
            ? `${sr.alertaOrcamento ? '⚠️' : '✅'} *Orçamento de custeio:* ${sr.pctOrcamento}% usado de ${formatarMoedaAgro(sr.orcamentoCusteio)}`
            : '',
        ].filter(Boolean);
        await params.enviarMensagem(params.sendJid, linhas.join('\n'));
        return true;
      }
    }

    if (cmd.focoLcdpr) {
      const lcd = r.lcdpr;
      const aud = r.auditoriaLcdpr;
      const melhorTxt =
        lcd.regimeMaisVantajoso === 'livro_caixa_real'
          ? `✅ *Livro Caixa Real* está mais vantajoso que os 20% presumidos (Lei 8.023/90).`
          : lcd.regimeMaisVantajoso === 'presumido_20_porcento'
          ? `💡 *Presunção de 20% da receita bruta* está menor que o resultado real hoje (Lei 8.023/90, art. 5º).`
          : `📘 Ainda sem receitas rurais liquidadas (regime de caixa) em ${lcd.ano}.`;

      await params.enviarMensagem(
        params.sendJid,
        [
          `📘 *Prévia LCDPR / IR Rural (${lcd.ano} — Regime de Caixa)*`,
          `• *Receita Rural Tributável:* ${formatarMoedaAgro(lcd.receitaBruta)} (${aud.pctTetoLcdpr}% do teto de R$ 4,8M)`,
          `• *Despesas + Investimentos Dedutíveis:* ${formatarMoedaAgro(lcd.despesaDedutivel)}`,
          `• *Resultado Real (Livro Caixa):* ${formatarMoedaAgro(lcd.resultadoReal)}`,
          `• *Base Presumida (20% sobre receita):* ${formatarMoedaAgro(lcd.basePresumida20Pct)}`,
          `• *Notas/Comprovantes vinculados:* ${lcd.notasAnexadas} | *Conformidade legal:* *${aud.scoreConformidade}%*`,
          ...(aud.pendencias.slice(0, 2).map((p) => `⚠️ ${p.titulo}`)),
          ``,
          melhorTxt,
          `_Você pode exportar o arquivo CSV pronto para o contador na aba 🌾 Agro & LCDPR._`,
        ].join('\n')
      );
      return true;
    }

    const linhas = [
      `🌾 *Resumo Financeiro Agro*`,
      `• *Propriedades:* ${r.totalPropriedades} (${r.areaTotalHa} ha) | *Safras ativas:* ${r.safrasAtivas}`,
      `• *Receitas rurais:* ${formatarMoedaAgro(r.receitasTotais)}`,
      `• *Despesas + Investimentos:* ${formatarMoedaAgro(r.despesasTotais)}`,
      `• *Resultado acumulado:* ${formatarMoedaAgro(r.resultadoGeral)}`,
      r.valorTotalEstoque > 0 ? `• *Valor em estoque:* ${formatarMoedaAgro(r.valorTotalEstoque)}` : '',
      r.contratosBarterAbertos > 0
        ? `• *Barter aberto:* ${r.contratosBarterAbertos} contrato(s) (${r.sacasPendentesBarter} sacas a entregar)`
        : '',
      ``,
      ...r.porSafra.slice(0, 4).map(
        (s) => `• *${s.nome}* — Custeio: ${formatarMoedaAgro(s.custeio)} | Receita: ${formatarMoedaAgro(s.receita)}`
      ),
    ].filter(Boolean);
    await params.enviarMensagem(params.sendJid, linhas.join('\n'));
    return true;
  }

  if (cmd.kind === 'barter_contrato') {
    const safraAlvo =
      encontrarSafraPorTexto(cmd.texto, dados.safras) ||
      dados.safras.find((s) => s.status === 'ativa') ||
      dados.safras[0] ||
      null;
    const id = crypto.randomUUID();
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_barter
        (id, owner_key, user_id, safra_id, contraparte, produto_recebido, valor_referencia_insumo, commodity_entrega, sacas_comprometidas, sacas_entregues, preco_referencia_saca, data_vencimento, status, observacoes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, 0, 0, '', 'aberto', $9, NOW())`,
      id,
      params.ownerKey,
      params.userId || '',
      safraAlvo?.id || '',
      cmd.contraparte,
      cmd.produtoRecebido,
      cmd.commodity.toUpperCase(),
      cmd.sacas,
      cmd.texto.slice(0, 200)
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `🤝 *Contrato de Barter / Troca registrado!*`,
        `• *Contraparte:* ${cmd.contraparte}`,
        `• *Commodity comprometida:* ${cmd.sacas > 0 ? `${cmd.sacas} sacas de ` : ''}${cmd.commodity.toUpperCase()}`,
        safraAlvo ? `• *Safra vinculada:* ${safraAlvo.nome}` : '',
        `• Acompanhe as entregas na aba *🌾 Agro & LCDPR → Barter*.`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'estoque_agro') {
    if (cmd.operacao === 'consulta') {
      if (dados.estoques.length === 0) {
        await params.enviarMensagem(
          params.sendJid,
          `📦 Seu estoque agro está vazio. Registre entradas falando, por exemplo: _"Colhi 1200 sacas de soja no armazém"_ ou _"Entrou 80 sacos de adubo no estoque"_.`
        );
        return true;
      }
      const linhas = [
        `📦 *Estoque Agro (Insumos & Grãos)*`,
        ...dados.estoques.slice(0, 10).map(
          (e) =>
            `• *${e.nomeItem}:* ${e.quantidadeAtual.toLocaleString('pt-BR')} ${e.unidade}${
              e.estoqueMinimo > 0 && e.quantidadeAtual <= e.estoqueMinimo ? ' ⚠️_(baixo)_' : ''
            }`
        ),
      ];
      await params.enviarMensagem(params.sendJid, linhas.join('\n'));
      return true;
    }

    const itemNorm = normalizarTextoAgro(cmd.nomeItem);
    const existente = dados.estoques.find(
      (e) => normalizarTextoAgro(e.nomeItem).includes(itemNorm) || itemNorm.includes(normalizarTextoAgro(e.nomeItem))
    );
    const delta = cmd.operacao === 'saida' ? -Math.abs(cmd.quantidade) : Math.abs(cmd.quantidade);

    if (existente) {
      const novaQtd = Math.max(0, Math.round((existente.quantidadeAtual + delta) * 100) / 100);
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_estoque SET quantidade_atual = $2, updated_at = NOW() WHERE id = $1`,
        existente.id,
        novaQtd
      );
      await params.enviarMensagem(
        params.sendJid,
        `📦 *Estoque atualizado!* ${existente.nomeItem}: ${cmd.operacao === 'saida' ? '-' : '+'}${cmd.quantidade} ${existente.unidade} → *Saldo atual: ${novaQtd} ${existente.unidade}*`
      );
      return true;
    }

    const grupo = /\b(soja|milho|trigo|feij[aã]o|arroz|colhi|armaz[eé]m|silo)\b/i.test(cmd.texto)
      ? 'grao'
      : /\b(gado|boi|vaca|bezerro|leite)\b/i.test(cmd.texto)
      ? 'pecuaria'
      : 'insumo';
    const novaQtd = Math.max(0, delta);
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_estoque
        (id, owner_key, user_id, propriedade_id, nome_item, grupo, unidade, quantidade_atual, custo_medio_unitario, estoque_minimo, updated_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, 0, NOW(), NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      params.userId || '',
      dados.propriedades[0]?.id || '',
      cmd.nomeItem.slice(0, 80),
      grupo,
      cmd.unidade || 'sc',
      novaQtd
    );
    await params.enviarMensagem(
      params.sendJid,
      `📦 *Item adicionado ao Estoque Agro!*\n• *Item:* ${cmd.nomeItem}\n• *Quantidade:* ${novaQtd} ${cmd.unidade || 'sc'}`
    );
    return true;
  }

  if (cmd.kind === 'resumo_leite') {
    const rl = dados.resumoLeite;
    if (dados.producaoLeite.length === 0 && rl.custoLeiteMes === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🥛 *Controle da Produção de Leite*`,
          `Você ainda não tem ordenhas nem entregas de leite registradas.`,
          ``,
          `Comece mandando direto por aqui:`,
          `• _"Ordenha hoje 680 litros com 28 vacas"_`,
          `• _"Deu 350 litros de manhã e 310 à tarde no leite"_`,
          `• _"Entreguei 850 litros de leite a 2,65 na Latco"_`,
          `• _"Qualidade do leite CCS 180 mil CBT 25 mil gordura 3,8%"_`,
        ].join('\n')
      );
      return true;
    }

    const linhas = [
      `🥛 *Resumo da Produção de Leite (${rl.mes})*`,
      rl.litrosOrdenhaMes > 0
        ? `• *Produção no mês:* ${rl.litrosOrdenhaMes.toLocaleString('pt-BR')} L (${rl.diasComProducao} dia(s) · média *${rl.mediaLitrosDia} L/dia*)`
        : '',
      rl.mediaLitrosPorVacaDia > 0
        ? `• *Produtividade:* *${rl.mediaLitrosPorVacaDia} L/vaca/dia*`
        : '',
      rl.litrosEntreguesMes > 0
        ? `• *Entregas ao laticínio:* ${rl.litrosEntreguesMes.toLocaleString('pt-BR')} L`
        : '',
      rl.receitaLeiteMes > 0 || rl.custoLeiteMes > 0
        ? `• *Receita:* ${formatarMoedaAgro(rl.receitaLeiteMes)} | *Custo (ração/vet/manejo):* ${formatarMoedaAgro(rl.custoLeiteMes)} | *Resultado:* ${formatarMoedaAgro(rl.resultadoLeiteMes)}`
        : '',
      rl.precoMedioLitro > 0 || rl.custoPorLitro > 0
        ? `• *Preço médio:* ${formatarMoedaAgro(rl.precoMedioLitro)}/L | *Custo/L:* ${formatarMoedaAgro(rl.custoPorLitro)}/L${
            rl.margemPorLitro !== 0 ? ` | *Margem:* ${formatarMoedaAgro(rl.margemPorLitro)}/L` : ''
          }`
        : '',
      rl.ultimoCcs > 0 || rl.ultimoCbt > 0
        ? `• *Qualidade:* CCS ${rl.ultimoCcs.toLocaleString('pt-BR')} | CBT ${rl.ultimoCbt.toLocaleString('pt-BR')}${
            rl.ultimaGorduraPct > 0 ? ` | Gordura ${rl.ultimaGorduraPct}%` : ''
          }`
        : '',
      rl.alertaQuedaProducao
        ? `⚠️ *Alerta de queda:* última ordenha ficou ${rl.variacaoUltimoDiaPct}% abaixo da média recente!`
        : '',
      rl.qualidadeAvaliacao.nivel === 'critico' || rl.qualidadeAvaliacao.nivel === 'atencao'
        ? `⚠️ ${rl.qualidadeAvaliacao.alerta}`
        : rl.qualidadeAvaliacao.nivel === 'excelente'
        ? `✅ ${rl.qualidadeAvaliacao.alerta}`
        : '',
    ].filter(Boolean);

    await params.enviarMensagem(params.sendJid, linhas.join('\n'));
    return true;
  }

  if (cmd.kind === 'qualidade_leite') {
    const loteLeite =
      dados.safras.find((s) => ehAtividadeLeite(s.culturaOuAtividade)) || null;
    await registrarProducaoLeite({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.cleanPhone,
      propriedadeId: loteLeite?.propriedadeId || dados.propriedades[0]?.id || '',
      safraId: loteLeite?.id || '',
      data: hojeBrasiliaAgro(),
      tipoRegistro: 'qualidade',
      ccs: cmd.ccs,
      cbt: cmd.cbt,
      gorduraPct: cmd.gorduraPct,
      proteinaPct: cmd.proteinaPct,
      observacao: cmd.texto,
      origem: 'whatsapp_leite',
    });

    const av = avaliarQualidadeLeite(cmd.ccs, cmd.cbt);
    const icon = av.nivel === 'critico' ? '🚨' : av.nivel === 'atencao' ? '⚠️' : '✅';
    await params.enviarMensagem(
      params.sendJid,
      [
        `🧪 *Qualidade do Leite registrada!*`,
        cmd.ccs > 0 ? `• *CCS:* ${cmd.ccs.toLocaleString('pt-BR')} cél/mL` : '',
        cmd.cbt > 0 ? `• *CBT:* ${cmd.cbt.toLocaleString('pt-BR')} UFC/mL` : '',
        cmd.gorduraPct > 0 ? `• *Gordura:* ${cmd.gorduraPct}%` : '',
        cmd.proteinaPct > 0 ? `• *Proteína:* ${cmd.proteinaPct}%` : '',
        `${icon} ${av.alerta}`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'ordenha_leite') {
    const loteLeite =
      encontrarSafraPorTexto(cmd.texto, dados.safras) ||
      dados.safras.find((s) => ehAtividadeLeite(s.culturaOuAtividade)) ||
      null;

    let mediaData = params.mediaUrl || null;
    let mediaNome = params.fileName || null;
    if (!mediaData && params.chatId && cmd.ehEntrega) {
      const ult = await buscarUltimaMidiaChat(params.chatId);
      if (ult) {
        mediaData = ult.mediaUrl;
        mediaNome = ult.fileName;
      }
    }

    const res = await registrarProducaoLeite({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.cleanPhone,
      propriedadeId: loteLeite?.propriedadeId || dados.propriedades[0]?.id || '',
      safraId: loteLeite?.id || '',
      safraNome: loteLeite?.nome || 'Produção de Leite',
      data: hojeBrasiliaAgro(),
      periodo: cmd.periodo,
      tipoRegistro: cmd.ehEntrega ? 'entrega' : 'ordenha',
      litros: cmd.litros,
      vacasLactacao: cmd.vacasLactacao,
      precoLitro: cmd.precoLitro,
      valorVenda: cmd.valorVenda,
      laticinio: cmd.laticinio,
      observacao: cmd.texto,
      comprovanteData: mediaData,
      comprovanteNome: mediaNome,
      origem: 'whatsapp_leite',
    });

    const mediaVaca =
      cmd.vacasLactacao > 0 ? Math.round((cmd.litros / cmd.vacasLactacao) * 10) / 10 : 0;
    const rl = dados.resumoLeite;
    const totalMesAtualizado =
      !cmd.ehEntrega ? Math.round((rl.litrosOrdenhaMes + cmd.litros) * 10) / 10 : rl.litrosOrdenhaMes;
    const funruralLeite = res.valorVenda > 0 ? calcularFunruralEstimado({ valorBruto: res.valorVenda }) : null;

    await params.enviarMensagem(
      params.sendJid,
      [
        cmd.ehEntrega ? `🚛 *Entrega de Leite registrada!*` : `🥛 *Ordenha registrada!*`,
        `• *Volume:* ${cmd.litros.toLocaleString('pt-BR')} litros`,
        cmd.vacasLactacao > 0 ? `• *Vacas em lactação:* ${cmd.vacasLactacao} (*${mediaVaca} L/vaca*)` : '',
        cmd.laticinio ? `• *Laticínio/Coop:* ${cmd.laticinio}` : '',
        res.valorVenda > 0
          ? `• *Faturamento bruto:* ${formatarMoedaAgro(res.valorVenda)} (${formatarMoedaAgro(cmd.precoLitro)}/L) — lançado no *LCDPR*!`
          : '',
        funruralLeite
          ? `⚖️ *Funrural PF est. (1,5% — Lei 8.212/91):* ${formatarMoedaAgro(funruralLeite.valorRetencao)} | *Líquido est.:* ${formatarMoedaAgro(funruralLeite.valorLiquidoEstimado)}`
          : '',
        !cmd.ehEntrega && totalMesAtualizado > 0
          ? `• *Acumulado do mês:* ${totalMesAtualizado.toLocaleString('pt-BR')} L`
          : '',
        rl.custoPorLitro > 0 ? `📊 *Custo atual no mês:* ${formatarMoedaAgro(rl.custoPorLitro)}/L` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'status_plantio') {
    if (dados.safras.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🌱 *Controle do Plantio & Diário de Campo*`,
          `Você ainda não tem nenhuma safra cadastrada.`,
          ``,
          `Pode começar agora mesmo falando aqui no WhatsApp:`,
          `• _"Comecei o plantio da soja na safra 26/27"_`,
          `• _"Apliquei herbicida em 30 ha da soja"_`,
          `• _"Terminei o plantio 100%"_`,
        ].join('\n')
      );
      return true;
    }

    const ativas = dados.safras.filter((s) => s.status === 'ativa');
    const safraAlvo = encontrarSafraPorTexto(cmd.texto, dados.safras) || ativas[0] || dados.safras[0];
    let etapasS = dados.etapasPlantio
      .filter((e) => e.safraId === safraAlvo.id)
      .sort((a, b) => a.ordem - b.ordem);
    if (etapasS.length === 0) {
      await criarEtapasPadraoParaSafra({ ownerKey: params.ownerKey, safraId: safraAlvo.id });
      const recarregado = await carregarDadosAgro(params.allKeys);
      etapasS = recarregado.etapasPlantio
        .filter((e) => e.safraId === safraAlvo.id)
        .sort((a, b) => a.ordem - b.ordem);
    }

    const prog = calcularProgressoPlantioSafra(etapasS);
    const ultimosDiarios = dados.diarioCampo.filter((d) => d.safraId === safraAlvo.id).slice(0, 3);

    const linhas = [
      `🚜 *Controle do Plantio: ${safraAlvo.nome}* (${safraAlvo.culturaOuAtividade})`,
      safraAlvo.talhaoOuLote ? `• *Talhão/Lote:* ${safraAlvo.talhaoOuLote}` : '',
      `• *Avanço geral:* *${prog.progressoGeralPct}%* (${prog.etapasConcluidas}/${prog.totalEtapas} etapas concluídas)`,
      ``,
      ...etapasS.map((e) => {
        const icon = e.status === 'concluida' ? '✅' : e.status === 'em_andamento' ? '🟡' : '⏳';
        const extra =
          e.status === 'em_andamento'
            ? ` (${e.progressoPct}%)`
            : e.status === 'concluida' && e.dataConclusao
            ? ` (${e.dataConclusao.split('-').reverse().join('/')})`
            : '';
        return `${icon} ${e.ordem}. ${e.nome}${extra}`;
      }),
      ...(ultimosDiarios.length > 0
        ? [
            ``,
            `*Últimos registros no Diário de Campo:*`,
            ...ultimosDiarios.map(
              (d) => `• ${d.data.split('-').reverse().join('/')} [${d.etapaNome}]: ${d.descricao.slice(0, 90)}${d.temFoto ? ' 📷' : ''}`
            ),
          ]
        : []),
      prog.proximaEtapa ? `\n➡️ *Próximo passo sugerido:* ${prog.proximaEtapa}` : '',
    ].filter(Boolean);

    await params.enviarMensagem(params.sendJid, linhas.join('\n'));
    return true;
  }

  if (cmd.kind === 'atualizar_plantio') {
    let safraAlvo = encontrarSafraPorTexto(cmd.texto, dados.safras);
    if (!safraAlvo) {
      const ativas = dados.safras.filter((s) => s.status === 'ativa');
      if (ativas.length === 1) safraAlvo = ativas[0];
      else if (dados.safras.length === 1) safraAlvo = dados.safras[0];
      else if (dados.safras.length === 0) {
        const novaSafraId = crypto.randomUUID();
        const ehLeite = ehAtividadeLeite(cmd.texto) || /\b(mastite|aftosa|brucelose|iatf|inseminac\w*)\b/i.test(cmd.texto);
        const mCult = cmd.texto.match(/\b(soja|milho|trigo|feij[aã]o|arroz|algod[aã]o|caf[eé]|pastagem|cana|leite|gado)\b/i);
        const cultura = ehLeite
          ? 'Gado de Leite'
          : mCult
          ? mCult[1].charAt(0).toUpperCase() + mCult[1].slice(1).toLowerCase()
          : 'Soja';
        const nomeAuto = ehLeite ? `Lote Leiteiro ${new Date().getFullYear()}` : `Safra ${cultura} ${new Date().getFullYear()}`;
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_agro_safras
            (id, owner_key, user_id, propriedade_id, nome, cultura_ou_atividade, talhao_ou_lote, area_ha, orcamento_custeio, meta_produtividade_sacas_ha, status, data_inicio, previsao_colheita, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, '', $7, 0, 0, 'ativa', $8, '', NOW(), NOW())`,
          novaSafraId,
          params.ownerKey,
          params.userId || '',
          dados.propriedades[0]?.id || '',
          nomeAuto,
          cultura,
          cmd.areaHa || 0,
          hojeBrasiliaAgro()
        );
        await criarEtapasPadraoParaSafra({
          ownerKey: params.ownerKey,
          safraId: novaSafraId,
          culturaOuAtividade: cultura,
        });
        safraAlvo = {
          id: novaSafraId,
          propriedadeId: dados.propriedades[0]?.id || '',
          nome: nomeAuto,
          culturaOuAtividade: cultura,
          talhaoOuLote: '',
          areaHa: cmd.areaHa || 0,
          orcamentoCusteio: 0,
          metaProdutividadeSacasHa: 0,
          status: 'ativa',
          dataInicio: hojeBrasiliaAgro(),
          previsaoColheita: '',
        };
      } else {
        await params.enviarMensagem(
          params.sendJid,
          [
            `🌱 Você tem ${dados.safras.length} safras cadastradas. Em qual delas devo registrar este passo do plantio?`,
            ...dados.safras.slice(0, 6).map((s) => `• *${s.nome}* (${s.culturaOuAtividade})`),
          ].join('\n')
        );
        return true;
      }
    }

    let fotoData = params.mediaUrl || null;
    let fotoNome = params.fileName || null;
    if (!fotoData && params.chatId) {
      const ult = await buscarUltimaMidiaChat(params.chatId);
      if (ult) {
        fotoData = ult.mediaUrl;
        fotoNome = ult.fileName;
      }
    }

    const resPasso = await registrarPassoPlantio({
      ownerKey: params.ownerKey,
      allKeys: params.allKeys,
      userId: params.userId,
      safraId: safraAlvo.id,
      etapaSugerida: cmd.etapaSugerida,
      novoStatus: cmd.novoStatus,
      progressoPct: cmd.progressoPct,
      data: hojeBrasiliaAgro(),
      descricao: cmd.texto,
      areaAplicadaHa: cmd.areaHa,
      fotoData,
      fotoNome,
      origem: 'whatsapp_plantio',
    });

    const et = resPasso.etapaAtualizada;
    const p = resPasso.progressoSafra;
    const avisosLegaisCampo = avaliarConformidadeCampoPorTexto(cmd.texto);
    await params.enviarMensagem(
      params.sendJid,
      [
        `🚜 *Diário de Campo & Plantio atualizado!*`,
        `• *Safra:* ${safraAlvo.nome}`,
        et ? `• *Etapa:* ${et.ordem}. ${et.nome} → ${et.status === 'concluida' ? '✅ Concluída (100%)' : `🟡 Em andamento (${et.progressoPct}%)`}` : '',
        cmd.areaHa > 0 ? `• *Área informada:* ${cmd.areaHa} ha` : '',
        `• *Avanço total da safra:* *${p.progressoGeralPct}%* (${p.etapasConcluidas}/${p.totalEtapas} etapas)`,
        fotoData ? `📷 *Foto do campo salva no Diário da Safra!*` : '',
        p.proximaEtapa ? `➡️ *Próximo passo:* ${p.proximaEtapa}` : `🎉 *Ciclo completo concluído!*`,
        ...avisosLegaisCampo,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  // Lançamento de Venda ou Gasto Agro (+ anexo automático de NF-e/Foto para LCDPR)
  const safraAlvo =
    encontrarSafraPorTexto(cmd.texto, dados.safras) ||
    dados.safras.find((s) => s.status === 'ativa') ||
    dados.safras[0] ||
    null;

  let mediaData = params.mediaUrl || null;
  let mediaNome = params.fileName || null;
  if (!mediaData && params.chatId) {
    const ult = await buscarUltimaMidiaChat(params.chatId);
    if (ult) {
      mediaData = ult.mediaUrl;
      mediaNome = ult.fileName;
    }
  }

  const hoje = hojeBrasiliaAgro();
  const tipo: 'receita' | 'despesa' = cmd.kind === 'venda_agro' ? 'receita' : 'despesa';
  const { categoria, classificacaoLcdpr, dedutivelLcdpr } = inferirCategoriaELcdprAgro(cmd.texto, tipo);
  const valorUnitario =
    cmd.kind === 'venda_agro'
      ? cmd.valorUnitario
      : cmd.quantidade > 0
      ? Math.round((cmd.valorTotal / cmd.quantidade) * 100) / 100
      : 0;

  await registrarLancamentoAgroELancamentoPf({
    ownerKey: params.ownerKey,
    userId: params.userId,
    phone: params.cleanPhone,
    propriedadeId: safraAlvo?.propriedadeId || dados.propriedades[0]?.id || '',
    safraId: safraAlvo?.id || '',
    safraNome: safraAlvo?.nome || '',
    tipo,
    categoria,
    classificacaoLcdpr,
    tipoDocFiscal: cmd.numeroDoc || mediaData ? 'NF-e / Nota Produtor' : 'Comprovante',
    numeroDoc: cmd.numeroDoc || '',
    quantidade: cmd.quantidade,
    unidade: cmd.unidade,
    valorUnitario,
    valorTotal: cmd.valorTotal,
    data: hoje,
    descricao: cmd.texto,
    formaPagamento: params.formaPagamento || 'PIX',
    status: 'pago',
    dedutivelLcdpr,
    comprovanteData: mediaData,
    comprovanteNome: mediaNome,
    origem: 'whatsapp_agro',
  });

  const funruralVenda = tipo === 'receita' ? calcularFunruralEstimado({ valorBruto: cmd.valorTotal }) : null;
  const avisosLegaisLanc = avaliarConformidadeCampoPorTexto(cmd.texto);

  await params.enviarMensagem(
    params.sendJid,
    [
      tipo === 'receita' ? `🌾 *Receita Rural registrada no Agro!*` : `🚜 *Custeio / Gasto Agro lançado!*`,
      `• *Valor bruto:* ${formatarMoedaAgro(cmd.valorTotal)}${cmd.quantidade > 0 ? ` (${cmd.quantidade} ${cmd.unidade})` : ''}`,
      funruralVenda
        ? `• *Funrural PF est. (1,5% — Lei 8.212/91):* ${formatarMoedaAgro(funruralVenda.valorRetencao)} | *Líquido est.:* ${formatarMoedaAgro(funruralVenda.valorLiquidoEstimado)}`
        : '',
      `• *Categoria:* ${categoria}`,
      `• *Classificação LCDPR (Regime de Caixa):* ${
        classificacaoLcdpr === 'receita_rural'
          ? 'Receita Tributável LCDPR'
          : classificacaoLcdpr === 'investimento_dedutivel'
          ? 'Investimento Dedutível LCDPR'
          : 'Custeio Dedutível LCDPR'
      }`,
      safraAlvo ? `• *Safra:* ${safraAlvo.nome}` : '',
      cmd.numeroDoc
        ? `• *Documento Fiscal:* NF ${cmd.numeroDoc}`
        : `⚠️ *Dica LCDPR (IN 1.848/18):* informe o nº da NF/NFP-e e o CPF/CNPJ da contraparte no painel ou mande a foto da nota.`,
      mediaData ? `📎 *Nota/Comprovante arquivado para o contador (LCDPR)!*` : '',
      ...avisosLegaisLanc,
    ]
      .filter(Boolean)
      .join('\n')
  );

  return true;
}
