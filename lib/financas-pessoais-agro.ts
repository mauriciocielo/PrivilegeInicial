// ============================================================
// PRIVILEGE LÉO — CONTROLE FINANCEIRO AGRO & LCDPR (POSTGRESQL + WHATSAPP)
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import { criarZipBuffer, type ArquivoZip } from './nfse/zip';
import { lerImagemComVision } from './whatsapp-premium-plus';
import { climaDeHoje } from './leo-premium-dia';
import {
  ETAPAS_PADRAO_PLANTIO,
  REGRAS_LEI_AGRO,
  TETO_OBRIGATORIEDADE_LCDPR,
  avaliarConformidadeCampoPorTexto,
  avaliarJanelaPulverizacao,
  avaliarQualidadeLeite,
  calcularArrobasGado,
  calcularFunruralEstimado,
  calcularPrevisoesGestacaoBovina,
  calcularProgressoPlantioSafra,
  calcularResumoAgro,
  calcularResumoCreditoRural,
  calcularResumoLeite,
  calcularResumoRebanho,
  ehAtividadeLeite,
  encontrarSafraPorTexto,
  etapasPadraoPorAtividade,
  formatarMoedaAgro,
  gerarArquivoLcdprTxt,
  gerarCsvLcdprAgro,
  gerarCsvRebanhoAgro,
  inferirBaixaEstoquePorTexto,
  inferirCategoriaELcdprAgro,
  interpretarComandoAgroTexto,
  calcularTotalOrcamentoAgro,
  normalizarItensOrcamentoAgro,
  normalizarTextoAgro,
  pareceMensagemAgroLivre,
  parseDocumentoAgroPorImagemJson,
  parseExtratoLaticinioJson,
  parseIntencaoAgroIaJson,
  parseXmlNfeAgro,
  simularMargemSafra,
  type AnimalRebanhoItem,
  type BarterAgroItem,
  type ConfigFiscalAgroItem,
  type ContaBancariaRuralItem,
  type CreditoRuralItem,
  type DiarioCampoItem,
  type EstoqueAgroItem,
  type EtapaPlantioItem,
  type EventoRebanhoItem,
  type ExtratoLaticinioDados,
  type ItemOrcamentoAgro,
  type LancamentoAgroItem,
  type OrcamentoProdutosAgroItem,
  type PesagemAnimalItem,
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

  // Extensões incrementais para LCDPR oficial (.txt), Parcerias/Funrural, Contas 0050, Carência Sanitária/GTA e IRPF
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_propriedades ADD COLUMN IF NOT EXISTS participacao_pct DOUBLE PRECISION NOT NULL DEFAULT 100`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_propriedades ADD COLUMN IF NOT EXISTS tipo_contrato TEXT NOT NULL DEFAULT 'propria'`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_propriedades ADD COLUMN IF NOT EXISTS regime_funrural TEXT NOT NULL DEFAULT 'pf_comercializacao_1_5'`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_lancamentos ADD COLUMN IF NOT EXISTS conta_bancaria_id TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_lancamentos ADD COLUMN IF NOT EXISTS modalidade_venda TEXT NOT NULL DEFAULT 'pj_subrogacao'`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_lancamentos ADD COLUMN IF NOT EXISTS chave_nfe TEXT NOT NULL DEFAULT ''`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_contas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      banco_codigo TEXT NOT NULL DEFAULT '001',
      banco_nome TEXT NOT NULL DEFAULT '',
      agencia TEXT NOT NULL DEFAULT '',
      numero_conta TEXT NOT NULL DEFAULT '',
      tipo_conta TEXT NOT NULL DEFAULT 'corrente',
      titular_cpf_cnpj TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_contas_owner ON financas_pessoais_agro_contas(owner_key, banco_nome ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_rebanho_eventos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      identificacao_animal TEXT NOT NULL,
      tipo_evento TEXT NOT NULL DEFAULT 'antibiotico_carencia',
      data_evento TEXT NOT NULL,
      data_liberacao TEXT NOT NULL DEFAULT '',
      dias_carencia INTEGER NOT NULL DEFAULT 0,
      numero_gta TEXT NOT NULL DEFAULT '',
      observacao TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_reb_owner ON financas_pessoais_agro_rebanho_eventos(owner_key, status, data_liberacao ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_config (
      owner_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      cpf_declarante TEXT NOT NULL DEFAULT '',
      nome_declarante TEXT NOT NULL DEFAULT '',
      prejuizo_acumulado_anterior DOUBLE PRECISION NOT NULL DEFAULT 0,
      regime_funrural_padrao TEXT NOT NULL DEFAULT 'pf_comercializacao_1_5',
      email_contador TEXT NOT NULL DEFAULT '',
      whatsapp_contador TEXT NOT NULL DEFAULT '',
      envio_mensal_automatico BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_config ADD COLUMN IF NOT EXISTS email_contador TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_config ADD COLUMN IF NOT EXISTS whatsapp_contador TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_agro_config ADD COLUMN IF NOT EXISTS envio_mensal_automatico BOOLEAN NOT NULL DEFAULT FALSE`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_alertas_log (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'diario',
      data_envio TEXT NOT NULL,
      resumo TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_alertas_day ON financas_pessoais_agro_alertas_log(owner_key, data_envio)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_credito (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      banco TEXT NOT NULL DEFAULT '',
      linha_credito TEXT NOT NULL DEFAULT 'Custeio Rural',
      numero_cedula TEXT NOT NULL DEFAULT '',
      finalidade TEXT NOT NULL DEFAULT 'custeio',
      valor_principal DOUBLE PRECISION NOT NULL DEFAULT 0,
      taxa_juros_aa DOUBLE PRECISION NOT NULL DEFAULT 0,
      parcelas_total INTEGER NOT NULL DEFAULT 1,
      parcelas_pagas INTEGER NOT NULL DEFAULT 0,
      data_liberacao TEXT NOT NULL DEFAULT '',
      data_vencimento TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_cred_owner ON financas_pessoais_agro_credito(owner_key, status, data_vencimento ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_animais (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      brinco TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL DEFAULT '',
      especie TEXT NOT NULL DEFAULT 'bovino_leite',
      categoria TEXT NOT NULL DEFAULT 'vaca_lactacao',
      raca TEXT NOT NULL DEFAULT '',
      sexo TEXT NOT NULL DEFAULT 'F',
      quantidade_cabecas INTEGER NOT NULL DEFAULT 1,
      data_nascimento TEXT NOT NULL DEFAULT '',
      peso_atual_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
      pai_ou_touro TEXT NOT NULL DEFAULT '',
      mae_brinco TEXT NOT NULL DEFAULT '',
      sisbov TEXT NOT NULL DEFAULT '',
      pasto_ou_lote TEXT NOT NULL DEFAULT '',
      data_ultima_cobertura TEXT NOT NULL DEFAULT '',
      data_secagem_prevista TEXT NOT NULL DEFAULT '',
      data_parto_previsto TEXT NOT NULL DEFAULT '',
      situacao TEXT NOT NULL DEFAULT 'ativo',
      data_situacao TEXT NOT NULL DEFAULT '',
      numero_gta_saida TEXT NOT NULL DEFAULT '',
      valor_aquisicao DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_venda DOUBLE PRECISION NOT NULL DEFAULT 0,
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_animais_owner ON financas_pessoais_agro_animais(owner_key, situacao, categoria)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_pesagens (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      animal_id TEXT NOT NULL DEFAULT '',
      identificacao_animal TEXT NOT NULL DEFAULT '',
      data_pesagem TEXT NOT NULL,
      peso_kg DOUBLE PRECISION NOT NULL DEFAULT 0,
      quantidade_cabecas INTEGER NOT NULL DEFAULT 1,
      observacao TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_pesagens_animal ON financas_pessoais_agro_pesagens(owner_key, animal_id, data_pesagem DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_agro_orcamentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      propriedade_id TEXT NOT NULL DEFAULT '',
      safra_id TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Insumos',
      destinatario_nome TEXT NOT NULL DEFAULT '',
      destinatario_telefone TEXT NOT NULL DEFAULT '',
      alvo_tipo TEXT NOT NULL DEFAULT 'cliente',
      itens_json TEXT NOT NULL DEFAULT '[]',
      valor_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      validade TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'rascunho',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_agro_orc_owner ON financas_pessoais_agro_orcamentos(owner_key, created_at DESC)`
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

  const [
    propRows,
    safraRows,
    lancRows,
    estRows,
    barterRows,
    etapaRows,
    diarioRows,
    leiteRows,
    contaRows,
    rebanhoRows,
    configRows,
    creditoRows,
    animalRows,
    pesagemRows,
    orcamentoRows,
  ] = await Promise.all([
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
              data, descricao, forma_pagamento, status, dedutivel_lcdpr, conta_bancaria_id, modalidade_venda, chave_nfe,
              (comprovante_data IS NOT NULL) AS tem_comprovante,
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
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_contas WHERE owner_key = ANY($1) ORDER BY banco_nome ASC`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_rebanho_eventos WHERE owner_key = ANY($1) ORDER BY status ASC, data_liberacao ASC, data_evento DESC LIMIT 200`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_config WHERE owner_key = ANY($1) ORDER BY updated_at DESC LIMIT 1`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_credito WHERE owner_key = ANY($1) ORDER BY status ASC, data_vencimento ASC, created_at DESC LIMIT 100`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_animais WHERE owner_key = ANY($1) ORDER BY situacao ASC, categoria ASC, brinco ASC, nome ASC LIMIT 500`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_pesagens WHERE owner_key = ANY($1) ORDER BY data_pesagem DESC, created_at DESC LIMIT 600`,
      keys
    ),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_agro_orcamentos WHERE owner_key = ANY($1) ORDER BY created_at DESC LIMIT 80`,
        keys
      )
      .catch(() => [] as any[]),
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
    participacaoPct: p.participacao_pct !== undefined && p.participacao_pct !== null ? Number(p.participacao_pct) : 100,
    tipoContrato: (['propria', 'parceria', 'arrendamento', 'comodato'].includes(String(p.tipo_contrato))
      ? p.tipo_contrato
      : 'propria') as PropriedadeAgroItem['tipoContrato'],
    regimeFunrural: (['pf_comercializacao_1_5', 'folha_pagamento', 'exportacao_imune'].includes(String(p.regime_funrural))
      ? p.regime_funrural
      : 'pf_comercializacao_1_5') as PropriedadeAgroItem['regimeFunrural'],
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
    contaBancariaId: String(l.conta_bancaria_id || ''),
    modalidadeVenda: (['pj_subrogacao', 'pf_direto', 'exportacao'].includes(String(l.modalidade_venda))
      ? l.modalidade_venda
      : 'pj_subrogacao') as LancamentoAgroItem['modalidadeVenda'],
    chaveNfe: String(l.chave_nfe || ''),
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

  const contasBancarias: ContaBancariaRuralItem[] = contaRows.map((c) => ({
    id: String(c.id),
    propriedadeId: String(c.propriedade_id || ''),
    bancoCodigo: String(c.banco_codigo || '001'),
    bancoNome: String(c.banco_nome || ''),
    agencia: String(c.agencia || ''),
    numeroConta: String(c.numero_conta || ''),
    tipoConta: (['corrente', 'poupanca', 'rural'].includes(String(c.tipo_conta))
      ? c.tipo_conta
      : 'corrente') as ContaBancariaRuralItem['tipoConta'],
    titularCpfCnpj: String(c.titular_cpf_cnpj || ''),
  }));

  const eventosRebanho: EventoRebanhoItem[] = rebanhoRows.map((r) => ({
    id: String(r.id),
    propriedadeId: String(r.propriedade_id || ''),
    safraId: String(r.safra_id || ''),
    identificacaoAnimal: String(r.identificacao_animal || ''),
    tipoEvento: (['antibiotico_carencia', 'secagem', 'iatf_cio', 'parto_previsto', 'vacinacao', 'gta_movimentacao'].includes(
      String(r.tipo_evento)
    )
      ? r.tipo_evento
      : 'antibiotico_carencia') as EventoRebanhoItem['tipoEvento'],
    dataEvento: String(r.data_evento || ''),
    dataLiberacao: String(r.data_liberacao || ''),
    diasCarencia: Number(r.dias_carencia || 0),
    numeroGta: String(r.numero_gta || ''),
    observacao: String(r.observacao || ''),
    status: r.status === 'concluido' ? 'concluido' : 'ativo',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const cfgRow = configRows[0];
  const configFiscal: ConfigFiscalAgroItem = {
    cpfDeclarante: String(cfgRow?.cpf_declarante || ''),
    nomeDeclarante: String(cfgRow?.nome_declarante || ''),
    prejuizoAcumuladoAnterior: Number(cfgRow?.prejuizo_acumulado_anterior || 0),
    regimeFunruralPadrao: (['pf_comercializacao_1_5', 'folha_pagamento', 'exportacao_imune'].includes(
      String(cfgRow?.regime_funrural_padrao)
    )
      ? cfgRow.regime_funrural_padrao
      : 'pf_comercializacao_1_5') as ConfigFiscalAgroItem['regimeFunruralPadrao'],
    emailContador: String(cfgRow?.email_contador || ''),
    whatsappContador: String(cfgRow?.whatsapp_contador || ''),
    envioMensalAutomatico: Boolean(cfgRow?.envio_mensal_automatico),
  };

  const resumoLeite = calcularResumoLeite({
    registros: producaoLeite,
    lancamentos,
    safras,
  });

  const creditosRurais: CreditoRuralItem[] = creditoRows.map((c) => ({
    id: String(c.id),
    propriedadeId: String(c.propriedade_id || ''),
    safraId: String(c.safra_id || ''),
    banco: String(c.banco || ''),
    linhaCredito: String(c.linha_credito || 'Custeio Rural'),
    numeroCedula: String(c.numero_cedula || ''),
    finalidade: (['custeio', 'investimento', 'comercializacao'].includes(String(c.finalidade))
      ? c.finalidade
      : 'custeio') as CreditoRuralItem['finalidade'],
    valorPrincipal: Number(c.valor_principal || 0),
    taxaJurosAa: Number(c.taxa_juros_aa || 0),
    parcelasTotal: Number(c.parcelas_total || 1),
    parcelasPagas: Number(c.parcelas_pagas || 0),
    dataLiberacao: String(c.data_liberacao || ''),
    dataVencimento: String(c.data_vencimento || ''),
    status: c.status === 'quitado' ? 'quitado' : 'ativo',
    createdAt: c.created_at ? new Date(c.created_at).toISOString() : '',
  }));

  const resumoCredito = calcularResumoCreditoRural(creditosRurais);

  const animais: AnimalRebanhoItem[] = animalRows.map((a) => ({
    id: String(a.id),
    propriedadeId: String(a.propriedade_id || ''),
    safraId: String(a.safra_id || ''),
    brinco: String(a.brinco || ''),
    nome: String(a.nome || ''),
    especie: String(a.especie || 'bovino_leite'),
    categoria: String(a.categoria || 'vaca_lactacao'),
    raca: String(a.raca || ''),
    sexo: a.sexo === 'M' ? 'M' : 'F',
    quantidadeCabecas: Math.max(1, Math.trunc(Number(a.quantidade_cabecas || 1))),
    dataNascimento: String(a.data_nascimento || ''),
    pesoAtualKg: Number(a.peso_atual_kg || 0),
    paiOuTouro: String(a.pai_ou_touro || ''),
    maeBrinco: String(a.mae_brinco || ''),
    sisbov: String(a.sisbov || ''),
    pastoOuLote: String(a.pasto_ou_lote || ''),
    dataUltimaCobertura: String(a.data_ultima_cobertura || ''),
    dataSecagemPrevista: String(a.data_secagem_prevista || ''),
    dataPartoPrevisto: String(a.data_parto_previsto || ''),
    situacao: (['ativo', 'secagem', 'vendido', 'abatido', 'morto', 'transferido'].includes(String(a.situacao))
      ? a.situacao
      : 'ativo') as AnimalRebanhoItem['situacao'],
    dataSituacao: String(a.data_situacao || ''),
    numeroGtaSaida: String(a.numero_gta_saida || ''),
    valorAquisicao: Number(a.valor_aquisicao || 0),
    valorVenda: Number(a.valor_venda || 0),
    observacoes: String(a.observacoes || ''),
    createdAt: a.created_at ? new Date(a.created_at).toISOString() : '',
  }));

  const pesagens: PesagemAnimalItem[] = pesagemRows.map((p) => ({
    id: String(p.id),
    animalId: String(p.animal_id || ''),
    identificacaoAnimal: String(p.identificacao_animal || ''),
    dataPesagem: String(p.data_pesagem || ''),
    pesoKg: Number(p.peso_kg || 0),
    quantidadeCabecas: Math.max(1, Math.trunc(Number(p.quantidade_cabecas || 1))),
    observacao: String(p.observacao || ''),
    createdAt: p.created_at ? new Date(p.created_at).toISOString() : '',
  }));

  const orcamentos: OrcamentoProdutosAgroItem[] = orcamentoRows.map((o) => {
    let parsedItens: any[] = [];
    try {
      const p = JSON.parse(String(o.itens_json || '[]'));
      if (Array.isArray(p)) parsedItens = p;
    } catch {
      parsedItens = [];
    }
    const itens = normalizarItensOrcamentoAgro(parsedItens);
    const totalCalc = Number(o.valor_total || 0) || calcularTotalOrcamentoAgro(itens);
    return {
      id: String(o.id),
      propriedadeId: String(o.propriedade_id || ''),
      safraId: String(o.safra_id || ''),
      titulo: String(o.titulo || ''),
      categoria: String(o.categoria || 'Insumos'),
      destinatarioNome: String(o.destinatario_nome || ''),
      destinatarioTelefone: String(o.destinatario_telefone || ''),
      alvoTipo: (o.alvo_tipo === 'conjuge' || o.alvo_tipo === 'equipe' ? o.alvo_tipo : 'cliente'),
      itens,
      valorTotal: totalCalc,
      validade: String(o.validade || ''),
      observacoes: String(o.observacoes || ''),
      status: (['rascunho', 'enviado', 'aprovado', 'revisao'].includes(String(o.status)) ? o.status : 'rascunho') as OrcamentoProdutosAgroItem['status'],
      createdAt: o.created_at ? new Date(o.created_at).toISOString() : '',
    };
  });

  const resumo = calcularResumoAgro({
    propriedades,
    safras,
    lancamentos,
    estoques,
    contratosBarter,
    etapasPlantio,
    animais,
    prejuizoAcumuladoAnterior: configFiscal.prejuizoAcumuladoAnterior,
    anoFiscal,
  });

  const resumoRebanho = calcularResumoRebanho({
    animais,
    pesagens,
    eventosRebanho,
    dataRef: hojeBrasiliaAgro(),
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
    contasBancarias,
    eventosRebanho,
    creditosRurais,
    animais,
    pesagens,
    orcamentos,
    configFiscal,
    resumo,
    resumoLeite,
    resumoCredito,
    resumoRebanho,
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
  baixaEstoque: {
    estoqueId: string;
    nomeItem: string;
    quantidadeBaixa: number;
    unidade: string;
    novoSaldo: number;
    custoApropriado: number;
  } | null;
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

  let baixaEstoque: {
    estoqueId: string;
    nomeItem: string;
    quantidadeBaixa: number;
    unidade: string;
    novoSaldo: number;
    custoApropriado: number;
  } | null = null;

  try {
    const estRows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_agro_estoque WHERE owner_key = ANY($1)`,
      keys
    );
    const estoquesMapeados: EstoqueAgroItem[] = estRows.map((e) => ({
      id: String(e.id),
      propriedadeId: String(e.propriedade_id || ''),
      nomeItem: String(e.nome_item || ''),
      grupo: e.grupo === 'grao' ? 'grao' : e.grupo === 'pecuaria' ? 'pecuaria' : 'insumo',
      unidade: String(e.unidade || 'sc'),
      quantidadeAtual: Number(e.quantidade_atual || 0),
      custoMedioUnitario: Number(e.custo_medio_unitario || 0),
      estoqueMinimo: Number(e.estoque_minimo || 0),
    }));
    const textoBuscaEst = `${params.produtoOuCultivar ? `${params.produtoOuCultivar} ` : ''}${params.descricao}`;
    const infBaixa = inferirBaixaEstoquePorTexto({ texto: textoBuscaEst, estoques: estoquesMapeados });
    if (infBaixa && infBaixa.quantidadeBaixa > 0) {
      const novoSaldo = Math.max(
        0,
        Math.round((Number(infBaixa.estoque.quantidadeAtual || 0) - infBaixa.quantidadeBaixa) * 100) / 100
      );
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_estoque SET quantidade_atual = $2, updated_at = NOW() WHERE id = $1`,
        infBaixa.estoque.id,
        novoSaldo
      );
      baixaEstoque = {
        estoqueId: infBaixa.estoque.id,
        nomeItem: infBaixa.estoque.nomeItem,
        quantidadeBaixa: infBaixa.quantidadeBaixa,
        unidade: infBaixa.estoque.unidade,
        novoSaldo,
        custoApropriado: infBaixa.custoApropriado,
      };
    }
  } catch {
    // falha não bloqueia o registro no diário de campo
  }

  return {
    diarioId,
    etapaAtualizada,
    progressoSafra: calcularProgressoPlantioSafra(etapasMapeadas),
    baixaEstoque,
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
  contaBancariaId?: string;
  modalidadeVenda?: 'pj_subrogacao' | 'pf_direto' | 'exportacao';
  chaveNfe?: string;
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
       data, descricao, forma_pagamento, status, dedutivel_lcdpr, conta_bancaria_id, modalidade_venda, chave_nfe,
       comprovante_data, comprovante_nome, origem, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, NOW())`,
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
    params.contaBancariaId || '',
    params.modalidadeVenda || 'pj_subrogacao',
    String(params.chaveNfe || '').replace(/\D/g, '').slice(0, 44),
    compValido,
    params.comprovanteNome || null,
    params.origem || 'painel'
  );

  return { id, lancamentoPfId };
}

export async function registrarEventoRebanho(params: {
  ownerKey: string;
  userId?: string | null;
  propriedadeId?: string;
  safraId?: string;
  identificacaoAnimal: string;
  tipoEvento: EventoRebanhoItem['tipoEvento'];
  dataEvento?: string;
  diasCarencia?: number;
  dataLiberacao?: string;
  numeroGta?: string;
  observacao?: string;
}) {
  await ensureFinancasAgroTables();
  const id = crypto.randomUUID();
  const dataEv = params.dataEvento || hojeBrasiliaAgro();
  const dias = Math.max(0, Math.trunc(Number(params.diasCarencia || 0)));
  let dataLib = params.dataLiberacao || '';
  if (!dataLib && dias > 0) {
    const dt = new Date(`${dataEv}T12:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      dt.setUTCDate(dt.getUTCDate() + dias);
      dataLib = dt.toISOString().slice(0, 10);
    }
  }
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_rebanho_eventos
      (id, owner_key, user_id, propriedade_id, safra_id, identificacao_animal, tipo_evento, data_evento, data_liberacao, dias_carencia, numero_gta, observacao, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'ativo', NOW())`,
    id,
    params.ownerKey,
    params.userId || '',
    params.propriedadeId || '',
    params.safraId || '',
    params.identificacaoAnimal.slice(0, 80) || 'Lote / Vaca',
    params.tipoEvento,
    dataEv,
    dataLib,
    dias,
    String(params.numeroGta || '').slice(0, 30),
    String(params.observacao || '').slice(0, 220)
  );
  return { id, dataEvento: dataEv, dataLiberacao: dataLib };
}

export async function moverArrendamentoParaCarneLeao(allKeys: string[]) {
  await ensureFinancasAgroTables();
  const keys = allKeys.length > 0 ? allKeys : ['__none__'];
  const rows = await db.$queryRawUnsafe<Array<{ id: string; lancamento_pf_id: string }>>(
    `SELECT id, lancamento_pf_id
     FROM financas_pessoais_agro_lancamentos
     WHERE owner_key = ANY($1)
       AND tipo = 'receita'
       AND dedutivel_lcdpr = TRUE
       AND (LOWER(categoria) LIKE '%arrendamento%' OR LOWER(descricao) LIKE '%arrendamento%')`,
    keys
  );
  if (rows.length === 0) return { movidos: 0 };

  const ids = rows.map((r) => String(r.id));
  const pfIds = rows.map((r) => String(r.lancamento_pf_id || '')).filter(Boolean);

  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_agro_lancamentos
     SET dedutivel_lcdpr = FALSE, classificacao_lcdpr = 'nao_dedutivel'
     WHERE id = ANY($1)`,
    ids
  );

  if (pfIds.length > 0) {
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_lancamentos
         SET escopo = 'pf', categoria = 'Aluguel / Arrendamento (Carnê-Leão)', dedutivel_irpf = FALSE
         WHERE id = ANY($1)`,
        pfIds
      )
      .catch(() => {});
  }

  return { movidos: ids.length };
}

export function extrairXmlDeMediaUrl(mediaUrl?: string | null): string | null {
  if (!mediaUrl || typeof mediaUrl !== 'string') return null;
  const m = mediaUrl.match(/^data:[^;]*(?:xml|text)[^;]*;base64,(.+)$/i);
  if (m) {
    try {
      const dec = Buffer.from(m[1], 'base64').toString('utf8');
      if (/<(?:[a-z0-9_]+:)?(?:infNFe|nfeProc)/i.test(dec)) return dec;
    } catch {
      return null;
    }
  }
  return null;
}

export async function verificarAlertasAgroDiarios(
  enviarMensagem: (telefone: string, texto: string) => Promise<boolean>,
  enviarDocumento?: (
    telefone: string,
    legenda: string,
    media: { mediaType: 'document'; mediaUrl: string; fileName: string; mimeType: string }
  ) => Promise<boolean>
): Promise<{ verificados: number; enviados: number; dossiesMensaisEnviados: number }> {
  await ensureFinancasAgroTables();
  const hoje = hojeBrasiliaAgro();
  const diaMes = parseInt(hoje.slice(8, 10), 10);
  const mesAtual = hoje.slice(0, 7);
  const em48hDt = new Date(`${hoje}T12:00:00Z`);
  em48hDt.setUTCDate(em48hDt.getUTCDate() + 2);
  const em48h = em48hDt.toISOString().slice(0, 10);
  const em7dDt = new Date(`${hoje}T12:00:00Z`);
  em7dDt.setUTCDate(em7dDt.getUTCDate() + 7);
  const em7d = em7dDt.toISOString().slice(0, 10);

  const ownerRows = await db.$queryRawUnsafe<Array<{ owner_key: string }>>(
    `SELECT DISTINCT owner_key FROM (
       SELECT owner_key FROM financas_pessoais_agro_safras
       UNION SELECT owner_key FROM financas_pessoais_agro_leite
       UNION SELECT owner_key FROM financas_pessoais_agro_lancamentos
       UNION SELECT owner_key FROM financas_pessoais_agro_rebanho_eventos
       UNION SELECT owner_key FROM financas_pessoais_agro_animais
     ) t`
  );

  let verificados = 0;
  let enviados = 0;
  let dossiesMensaisEnviados = 0;

  for (const row of ownerRows) {
    const ownerKey = String(row.owner_key || '');
    if (!ownerKey) continue;
    verificados++;

    const jaEnviado = await db.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financas_pessoais_agro_alertas_log WHERE owner_key = $1 AND data_envio = $2 LIMIT 1`,
      ownerKey,
      hoje
    );
    if (jaEnviado[0]) continue;

    let phoneDestino = '';
    if (ownerKey.startsWith('phone:')) {
      phoneDestino = ownerKey.slice(6);
    } else {
      const ass = await db
        .$queryRawUnsafe<Array<{ phone: string }>>(
          `SELECT phone FROM financas_pessoais_assinaturas
           WHERE owner_key = $1 OR user_id = $2
           ORDER BY updated_at DESC LIMIT 1`,
          ownerKey,
          ownerKey.replace(/^user:/, '')
        )
        .catch(() => []);
      phoneDestino = String(ass[0]?.phone || '').replace(/\D/g, '');
    }
    if (phoneDestino.length < 10) continue;

    const dados = await carregarDadosAgro([ownerKey], hoje.slice(0, 4));
    const alertas: string[] = [];

    // 1. Carência de antibiótico no leite (IN MAPA 77) ativa ou encerrando hoje/em 48h
    const carenciasAtivas = dados.eventosRebanho.filter(
      (ev) => ev.status === 'ativo' && ev.tipoEvento === 'antibiotico_carencia' && (!ev.dataLiberacao || ev.dataLiberacao >= hoje)
    );
    if (carenciasAtivas.length > 0) {
      const liberando = carenciasAtivas.filter((c) => c.dataLiberacao && c.dataLiberacao <= em48h);
      alertas.push(
        liberando.length > 0
          ? `🥛 *IN MAPA nº 77 (Carência Leite):* ${liberando
              .map((c) => `${c.identificacaoAnimal} libera em ${c.dataLiberacao.split('-').reverse().join('/')}`)
              .join('; ')}.`
          : `🥛 *IN MAPA nº 77:* ${carenciasAtivas.length} animal(is) ainda em carência de antibiótico (${carenciasAtivas
              .map((c) => c.identificacaoAnimal)
              .slice(0, 3)
              .join(', ')}) — manter leite fora do tanque.`
      );
    }

    // 2. Queda brusca ou qualidade CCS/CBT crítica no leite
    if (dados.resumoLeite.alertaQuedaProducao) {
      alertas.push(
        `📉 *Produção de Leite:* última ordenha ficou ${dados.resumoLeite.variacaoUltimoDiaPct}% abaixo da média recente!`
      );
    }
    if (dados.resumoLeite.qualidadeAvaliacao.nivel === 'critico') {
      alertas.push(`🚨 *Qualidade do Leite (IN 76/77):* ${dados.resumoLeite.qualidadeAvaliacao.alerta}`);
    }

    // 3. Estoque mínimo e vencimento de Barter em 7 dias
    if (dados.resumo.itensEstoqueBaixo.length > 0) {
      alertas.push(
        `📦 *Estoque agro baixo:* ${dados.resumo.itensEstoqueBaixo
          .slice(0, 3)
          .map((i) => `${i.nomeItem} (${i.quantidadeAtual} ${i.unidade})`)
          .join(', ')}.`
      );
    }
    const bartersVencendo = dados.contratosBarter.filter(
      (b) => (b.status === 'aberto' || b.status === 'parcial') && b.dataVencimento && b.dataVencimento >= hoje && b.dataVencimento <= em7d
    );
    if (bartersVencendo.length > 0) {
      alertas.push(
        `🤝 *Barter vencendo em breve:* ${bartersVencendo
          .slice(0, 2)
          .map((b) => `${b.contraparte} (${b.sacasComprometidas - b.sacasEntregues} sc até ${b.dataVencimento.split('-').reverse().join('/')})`)
          .join('; ')}.`
      );
    }

    // 4. Alerta de teto do LCDPR (80% ou >100% de R$ 4,8M)
    const aud = dados.resumo.auditoriaLcdpr;
    if (aud.obrigatorioLcdpr || aud.proximoLimiteLcdpr) {
      alertas.push(
        `⚖️ *LCDPR (IN 1.848/18):* receita em regime de caixa atingiu *${aud.pctTetoLcdpr}%* do teto de R$ 4,8M (Conformidade atual: ${aud.scoreConformidade}%).`
      );
    }

    // 5. Agenda de Secagem & Partos Previstos do Rebanho (próximos 7 dias)
    const secagensHoje7d = dados.resumoRebanho.secagensProximas15d.filter((a) => a.dataSecagemPrevista <= em7d);
    if (secagensHoje7d.length > 0) {
      alertas.push(
        `🐄 *Secagem de Vacas (Pré-parto):* ${secagensHoje7d
          .slice(0, 3)
          .map((a) => `${a.nome || a.brinco} (${a.dataSecagemPrevista.split('-').reverse().join('/')})`)
          .join(', ')}.`
      );
    }
    const partos7d = dados.resumoRebanho.partosProximos30d.filter((a) => a.dataPartoPrevisto <= em7d);
    if (partos7d.length > 0) {
      alertas.push(
        `🍼 *Partos Previstos (próximos 7 dias):* ${partos7d
          .slice(0, 3)
          .map((a) => `${a.nome || a.brinco} (${a.dataPartoPrevisto.split('-').reverse().join('/')})`)
          .join(', ')}.`
      );
    }

    if (alertas.length > 0) {
      const msg = [
        `🌾 *Radar Diário do Agro (${hoje.split('-').reverse().join('/')})*`,
        ``,
        ...alertas,
        ``,
        `_Responda "Como está meu LCDPR?" ou "Resumo do leite" para ver o detalhamento._`,
      ].join('\n');

      const ok = await enviarMensagem(phoneDestino, msg).catch(() => false);
      if (ok) {
        enviados++;
        await db
          .$executeRawUnsafe(
            `INSERT INTO financas_pessoais_agro_alertas_log (id, owner_key, categoria, data_envio, resumo, created_at)
             VALUES ($1, $2, 'diario', $3, $4, NOW())`,
            crypto.randomUUID(),
            ownerKey,
            hoje,
            alertas.join(' | ').slice(0, 250)
          )
          .catch(() => {});
      }
    }

    // 6. Envio mensal automático do Dossiê .ZIP ao Contador (dias 1 a 5 de cada mês)
    if (diaMes >= 1 && diaMes <= 5 && dados.configFiscal.envioMensalAutomatico) {
      const jaEnviouMensal = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_agro_alertas_log WHERE owner_key = $1 AND categoria = 'dossie_mensal' AND data_envio = $2 LIMIT 1`,
        ownerKey,
        mesAtual
      );
      if (!jaEnviouMensal[0]) {
        const dtRef = new Date(`${hoje}T12:00:00Z`);
        dtRef.setUTCDate(0); // último dia do mês anterior (trata janeiro -> dezembro do ano anterior!)
        const anoDossie = dtRef.toISOString().slice(0, 4);
        const mesDossie = dtRef.toISOString().slice(0, 7);
        const zip = await gerarDossieZipContadorAgro({ allKeys: [ownerKey], anoFiscal: anoDossie }).catch(() => null);
        if (zip) {
          let enviadoContador = false;
          const destWhats = dados.configFiscal.whatsappContador || phoneDestino;
          if (enviarDocumento && destWhats) {
            const okDoc = await enviarDocumento(
              destWhats,
              `📦 Fechamento Mensal Agro (${mesDossie}) — Dossiê .ZIP automático para o contador (${zip.totalArquivos} arquivos).`,
              {
                mediaType: 'document',
                mediaUrl: `data:application/zip;base64,${zip.buffer.toString('base64')}`,
                fileName: zip.nomeArquivo,
                mimeType: 'application/zip',
              }
            ).catch(() => false);
            if (okDoc) enviadoContador = true;
          }
          if (dados.configFiscal.emailContador && process.env.SMTP_HOST && process.env.SMTP_USER) {
            try {
              const nodemailer = (await import('nodemailer')).default;
              const transporter = nodemailer.createTransport({
                host: process.env.SMTP_HOST,
                port: Number(process.env.SMTP_PORT || 587),
                secure: Number(process.env.SMTP_PORT || 587) === 465,
                auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' },
              });
              await transporter.sendMail({
                from: `Privilege Agro <${process.env.SMTP_USER}>`,
                to: dados.configFiscal.emailContador,
                subject: `Dossiê Agro / LCDPR (${mesDossie}) — ${dados.configFiscal.nomeDeclarante || 'Produtor Rural'}`,
                text: `Segue em anexo o Dossiê Contábil Rural automático (${anoDossie}, referência fechamento ${mesDossie}) com LCDPR .TXT PVA, Livro Caixa CSV, Resumo IRPF Rural, comprovantes e Inventário do Rebanho.`,
                attachments: [{ filename: zip.nomeArquivo, content: zip.buffer }],
              });
              enviadoContador = true;
            } catch {
              // ignora falha SMTP pontual
            }
          }
          if (enviadoContador) {
            dossiesMensaisEnviados++;
            await db
              .$executeRawUnsafe(
                `INSERT INTO financas_pessoais_agro_alertas_log (id, owner_key, categoria, data_envio, resumo, created_at)
                 VALUES ($1, $2, 'dossie_mensal', $3, $4, NOW())`,
                crypto.randomUUID(),
                ownerKey,
                mesAtual,
                `Dossie ${anoDossie} (${mesDossie}) -> ${dados.configFiscal.emailContador || destWhats}`.slice(0, 250)
              )
              .catch(() => {});
          }
        }
      }
    }
  }

  return { verificados, enviados, dossiesMensaisEnviados };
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

export async function registrarCreditoRural(params: {
  ownerKey: string;
  userId?: string | null;
  phone?: string | null;
  propriedadeId?: string;
  safraId?: string;
  banco: string;
  linhaCredito: string;
  numeroCedula?: string;
  finalidade?: CreditoRuralItem['finalidade'];
  valorPrincipal: number;
  taxaJurosAa?: number;
  parcelasTotal?: number;
  dataLiberacao?: string;
  dataVencimento?: string;
}) {
  await ensureFinancasAgroTables();
  const id = crypto.randomUUID();
  const principal = Math.round(Math.max(0, Number(params.valorPrincipal || 0)) * 100) / 100;
  const taxa = Math.max(0, Number(params.taxaJurosAa || 0));
  const parcelas = Math.max(1, Math.trunc(Number(params.parcelasTotal || 1)));
  const dataLib = params.dataLiberacao || hojeBrasiliaAgro();
  const dataVenc = params.dataVencimento || '';

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_credito
      (id, owner_key, user_id, propriedade_id, safra_id, banco, linha_credito, numero_cedula, finalidade, valor_principal, taxa_juros_aa, parcelas_total, parcelas_pagas, data_liberacao, data_vencimento, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 0, $13, $14, 'ativo', NOW())`,
    id,
    params.ownerKey,
    params.userId || '',
    params.propriedadeId || '',
    params.safraId || '',
    String(params.banco || 'Banco Rural').slice(0, 60),
    String(params.linhaCredito || 'Custeio Rural').slice(0, 60),
    String(params.numeroCedula || '').slice(0, 40),
    params.finalidade || 'custeio',
    principal,
    taxa,
    parcelas,
    dataLib,
    dataVenc
  );

  // Se houver vencimento definido, cria lembrete no Contas a Pagar PF (escopo pj) sem contaminar a dedutibilidade do LCDPR antes da quitação
  if (dataVenc && principal > 0) {
    await db
      .$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, escopo, created_at)
         VALUES ($1, $2, $3, $4, 'despesa', $5, 'Crédito Rural', 'Débito/Boleto', $6, $7, 'pendente', FALSE, 'agro_credito', 'pj', NOW())`,
        crypto.randomUUID(),
        params.ownerKey,
        params.userId || null,
        params.phone || '',
        principal,
        `[Plano Safra] ${params.linhaCredito} - ${params.banco}`.slice(0, 140),
        dataVenc
      )
      .catch(() => {});
  }

  return { id };
}

export async function lerExtratoLaticinioPorImagem(mediaUrl: string): Promise<ExtratoLaticinioDados | null> {
  if (!mediaUrl || !mediaUrl.startsWith('data:image/')) return null;
  const instrucao = [
    'Você é um especialista contábil de pecuária leiteira brasileira.',
    'Analise a imagem enviada e extraia os dados do extrato/romaneio/nota de entrega do laticínio ou cooperativa em JSON válido estrito (sem markdown):',
    '{',
    '  "ehExtratoLaticinio": boolean,',
    '  "laticinio": string,',
    '  "dataEntrega": "YYYY-MM-DD",',
    '  "litrosTotais": number,',
    '  "precoMedioLitro": number,',
    '  "valorBruto": number,',
    '  "funruralRetido": number,',
    '  "descontos": number,',
    '  "valorLiquido": number,',
    '  "ccs": number,',
    '  "cbt": number,',
    '  "gorduraPct": number,',
    '  "proteinaPct": number',
    '}',
    'Se não for extrato/romaneio/nota de leite, retorne {"ehExtratoLaticinio":false}. Números devem usar ponto decimal.',
  ].join('\n');

  const raw = await lerImagemComVision({ mediaUrl, instrucao, maxTokens: 700, timeoutMs: 25000 }).catch(() => null);
  if (!raw) return null;
  return parseExtratoLaticinioJson(raw);
}

export async function lerDocumentoCampoPorImagem(mediaUrl: string) {
  if (!mediaUrl || !mediaUrl.startsWith('data:image/')) return null;
  const instrucao = [
    'Você é um especialista contábil e sanitário do agronegócio brasileiro.',
    'Analise a imagem enviada (GTA Guia de Trânsito Animal, romaneio de abate/frigorífico, ou ticket de balança de grãos/soja/milho).',
    'Responda em JSON válido estrito (sem markdown):',
    '{',
    '  "tipoDocumento": "gta" | "romaneio_frigorifico" | "ticket_balanca" | "outro",',
    '  "numeroDoc": string,',
    '  "numeroGta": string,',
    '  "contraparte": string,',
    '  "cpfCnpjContraparte": string,',
    '  "dataDocumento": "YYYY-MM-DD",',
    '  "especie": "bovino_corte" | "bovino_leite" | "suino" | "ovino",',
    '  "categoria": "boi_engorda" | "vaca_lactacao" | "novilha" | "bezerro",',
    '  "identificacaoAnimal": string,',
    '  "quantidadeCabecas": number,',
    '  "pesoVivoTotalKg": number,',
    '  "pesoCarcacaKg": number,',
    '  "arrobasTotais": number,',
    '  "produtoGrao": string,',
    '  "pesoLiquidoKg": number,',
    '  "umidadePct": number,',
    '  "sacasLiquidas": number,',
    '  "valorTotal": number,',
    '  "observacao": string',
    '}',
    'Números devem usar ponto decimal. Se não reconhecer nenhum desses documentos, retorne {"tipoDocumento":"outro"}.',
  ].join('\n');

  const raw = await lerImagemComVision({ mediaUrl, instrucao, maxTokens: 750, timeoutMs: 25000 }).catch(() => null);
  if (!raw) return null;
  return parseDocumentoAgroPorImagemJson(raw);
}

export async function interpretarComandoAgroComIA(texto: string) {
  const prompt = [
    `Converta a mensagem livre do produtor rural para JSON estrito (sem markdown), escolhendo o "kind" exato que melhor representa a intenção:`,
    `Kinds permitidos:`,
    `- {"kind":"cadastro_animal","ehNascimento":boolean,"brinco":string,"nome":string,"especie":"bovino_leite"|"bovino_corte"|"suino"|"ovino","categoria":"vaca_lactacao"|"vaca_seca"|"novilha"|"bezerro"|"boi_engorda"|"touro"|"matriz","raca":string,"sexo":"F"|"M","quantidadeCabecas":number,"pesoKg":number,"maeBrinco":string,"sisbov":string,"dataNascimento":"YYYY-MM-DD","pastoOuLote":string,"valorAquisicao":number}`,
    `- {"kind":"pesagem_animal","identificacao":string,"pesoKg":number}`,
    `- {"kind":"prenhez_animal","identificacao":string,"dataCobertura":"YYYY-MM-DD","paiOuTouro":string}`,
    `- {"kind":"baixa_animal","identificacao":string,"situacao":"vendido"|"abatido"|"morto"|"transferido","quantidadeBaixa":number,"valorVenda":number,"numeroGta":string}`,
    `- {"kind":"editar_animal_rebanho","identificacao":string,"novaSituacao":"ativo"|"secagem"|null,"sisbov":string,"pastoOuLote":string}`,
    `- {"kind":"ordenha_leite","litros":number,"vacasLactacao":number,"periodo":"dia"|"manha"|"tarde","precoLitro":number,"valorVenda":number,"laticinio":string,"ehEntrega":boolean}`,
    `- {"kind":"atualizar_plantio","etapaSugerida":string,"novoStatus":"em_andamento"|"concluida","progressoPct":number|null,"areaHa":number}`,
    `- {"kind":"gasto_agro"|"venda_agro","valorTotal":number,"quantidade":number,"unidade":string,"numeroDoc":string}`,
    `- {"kind":"nenhum"} se não for comando agro acionável.`,
    `Hoje é ${hojeBrasiliaAgro()}. Mensagem do produtor: "${texto}"`,
  ].join('\n');

  const resp = await generateText({
    system: 'Você é um parser JSON determinístico do módulo Agro brasileiro. Responda APENAS um objeto JSON válido.',
    prompt,
    maxTokens: 420,
    timeoutMs: 14000,
  }).catch(() => ({ text: null as string | null }));

  if (!resp?.text) return null;
  return parseIntencaoAgroIaJson(resp.text, texto);
}

export async function consultarClimaPulverizacaoFazenda(params: {
  municipio?: string;
  uf?: string;
}): Promise<{
  municipio: string;
  temperaturaC: number;
  umidadePct: number;
  ventoKmh: number;
  probChuvaPct: number;
  chuvaMm: number;
  severidade: 'favoravel' | 'atencao' | 'desfavoravel';
  motivos: string[];
  recomendacao: string;
  fonte: string;
  fallbackTexto?: string;
}> {
  const cidade = String(params.municipio || 'Francisco Beltrao').trim();
  const uf = String(params.uf || 'PR').trim();
  const busca = `${cidade}, ${uf}, Brazil`;

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cidade)}&count=5&language=pt&format=json`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (geoRes.ok) {
      const geoJson: any = await geoRes.json().catch(() => null);
      const results: any[] = Array.isArray(geoJson?.results) ? geoJson.results : [];
      const br = results.find((r) => String(r.country_code || '').toUpperCase() === 'BR') || results[0];
      if (br?.latitude && br?.longitude) {
        const fcRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${br.latitude}&longitude=${br.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation&hourly=precipitation_probability&forecast_days=1&timezone=America%2FSao_Paulo`,
          { signal: AbortSignal.timeout(7000) }
        );
        if (fcRes.ok) {
          const fc: any = await fcRes.json().catch(() => null);
          const cur = fc?.current || {};
          const probs: number[] = Array.isArray(fc?.hourly?.precipitation_probability)
            ? fc.hourly.precipitation_probability.slice(0, 6).map((x: any) => Number(x || 0))
            : [0];
          const probMax = probs.length > 0 ? Math.max(...probs) : 0;
          const temperaturaC = Math.round(Number(cur.temperature_2m || 0) * 10) / 10;
          const umidadePct = Math.round(Number(cur.relative_humidity_2m || 0));
          const ventoKmh = Math.round(Number(cur.wind_speed_10m || 0) * 10) / 10;
          const chuvaMm = Math.round(Number(cur.precipitation || 0) * 10) / 10;
          const av = avaliarJanelaPulverizacao({
            temperaturaC,
            umidadePct,
            ventoKmh,
            probChuvaPct: probMax,
            chuvaMm,
            municipio: `${br.name || cidade}/${uf}`,
          });
          return {
            municipio: `${br.name || cidade}/${uf}`,
            temperaturaC,
            umidadePct,
            ventoKmh,
            probChuvaPct: probMax,
            chuvaMm,
            ...av,
            fonte: 'Open-Meteo (Tempo Real)',
          };
        }
      }
    }
  } catch {
    // fallback para busca web/texto do Léo abaixo
  }

  const hoje = hojeBrasiliaAgro();
  const txtFallback = await climaDeHoje(busca, hoje).catch(() => '');
  return {
    municipio: `${cidade}/${uf}`,
    temperaturaC: 0,
    umidadePct: 0,
    ventoKmh: 0,
    probChuvaPct: 0,
    chuvaMm: 0,
    severidade: 'atencao',
    motivos: [txtFallback || 'Consulta meteorológica indisponível no momento — confira vento e umidade no local.'],
    recomendacao: txtFallback
      ? `🌤️ Previsão em ${cidade}/${uf}: ${txtFallback}. Respeite vento <= 10 km/h e UR >= 55% antes de pulverizar (NR-31).`
      : `⚠️ Não foi possível obter os sensores horários de ${cidade}/${uf} agora. Confirme vento (< 10 km/h) e UR (> 55%) antes de pulverizar.`,
    fonte: txtFallback ? 'Previsão Web' : 'Contingência',
    fallbackTexto: txtFallback,
  };
}

function decodificarDataUrlBuffer(dataUrl: string): { buffer: Buffer; ext: string } | null {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const ext = mime.includes('pdf')
    ? 'pdf'
    : mime.includes('png')
    ? 'png'
    : mime.includes('xml') || mime.includes('text')
    ? 'xml'
    : 'jpg';
  try {
    return { buffer: Buffer.from(m[2], 'base64'), ext };
  } catch {
    return null;
  }
}

export async function gerarDossieZipContadorAgro(params: {
  allKeys: string[];
  anoFiscal?: string;
}): Promise<{ buffer: Buffer; nomeArquivo: string; totalArquivos: number }> {
  await ensureFinancasAgroTables();
  const ano = /^\d{4}$/.test(String(params.anoFiscal || '')) ? String(params.anoFiscal) : hojeBrasiliaAgro().slice(0, 4);
  const keys = params.allKeys.length > 0 ? params.allKeys : ['__none__'];
  const dados = await carregarDadosAgro(keys, ano);

  const arquivos: ArquivoZip[] = [];

  // 1. LCDPR oficial .TXT (PVA Receita Federal)
  const lcdprTxt = gerarArquivoLcdprTxt({
    configFiscal: dados.configFiscal,
    propriedades: dados.propriedades,
    contasBancarias: dados.contasBancarias,
    lancamentos: dados.lancamentos,
    anoFiscal: ano,
  });
  arquivos.push({
    nome: `01_${lcdprTxt.nomeArquivo}`,
    conteudo: Buffer.from(lcdprTxt.conteudoTxt, 'utf8'),
  });

  // 2. Planilha CSV do Livro Caixa Rural
  const csvLivroCaixa = gerarCsvLcdprAgro({
    lancamentos: dados.lancamentos,
    safras: dados.safras,
    propriedades: dados.propriedades,
    anoFiscal: ano,
  });
  arquivos.push({
    nome: `02_Livro_Caixa_${ano}.csv`,
    conteudo: Buffer.from(csvLivroCaixa, 'utf8'),
  });

  // 3. Resumo IRPF Rural & Auditoria Legal
  const lcd = dados.resumo.lcdpr;
  const aud = dados.resumo.auditoriaLcdpr;
  const resumoTxt = [
    `DOSSIE CONTABIL RURAL / IRPF ATIVIDADE RURAL - ANO CALENDARIO ${ano}`,
    `Declarante: ${dados.configFiscal.nomeDeclarante || 'Nao informado'} | CPF: ${dados.configFiscal.cpfDeclarante || 'Nao informado'}`,
    `-------------------------------------------------------------------`,
    `Receita Bruta Rural (Regime de Caixa - Lei 8.023/90): ${formatarMoedaAgro(lcd.receitaBruta)}`,
    `Despesas + Investimentos Dedutiveis no Ano: ${formatarMoedaAgro(lcd.despesaDedutivel)}`,
    `  (Sendo Investimentos deduzidos integralmente no ano: ${formatarMoedaAgro(lcd.investimentosDedutidosNoAno || 0)})`,
    `Resultado Real Antes Prejuizo: ${formatarMoedaAgro(lcd.resultadoReal)}`,
    `Prejuizo Acumulado Anterior: ${formatarMoedaAgro(lcd.prejuizoAnterior || 0)}`,
    `Prejuizo Compensado no Ano: ${formatarMoedaAgro(lcd.prejuizoCompensado || 0)}`,
    `Resultado Real Tributavel Apos Prejuizo: ${formatarMoedaAgro(lcd.resultadoRealPosPrejuizo ?? lcd.resultadoReal)}`,
    `Base Presumida (20% sobre Receita Bruta - Art. 5o Lei 8.023/90): ${formatarMoedaAgro(lcd.basePresumida20Pct)}`,
    `Regime Mais Vantajoso: ${lcd.regimeMaisVantajoso}`,
    `Prejuizo Acumulado p/ Proximo Ano: ${formatarMoedaAgro(lcd.prejuizoSaldoRestante || 0)}`,
    `Receitas de Arrendamento Fora do LCDPR (Carne-Leao / Aluguel): ${formatarMoedaAgro(lcd.receitasArrendamentoForaLcdpr || 0)}`,
    `Credito Rural Ativo (Saldo Devedor Est. - Plano Safra): ${formatarMoedaAgro(dados.resumoCredito.saldoDevedorEstimado)}`,
    `-------------------------------------------------------------------`,
    `AUDITORIA IN RFB 1.848/2018: Score ${aud.scoreConformidade}% | ${aud.pctTetoLcdpr}% do teto de R$ 4.800.000,00`,
    ...(aud.pendencias.length > 0
      ? aud.pendencias.map((p) => `- [${p.gravidade.toUpperCase()}] ${p.titulo} (${p.lei})`)
      : ['- Nenhuma pendencia fiscal encontrada.']),
  ].join('\r\n');
  arquivos.push({
    nome: `03_Resumo_IRPF_Rural_${ano}.txt`,
    conteudo: Buffer.from(resumoTxt, 'utf8'),
  });

  // 4. Comprovantes e XMLs anexados aos lançamentos do ano
  const midiaLancs = await db
    .$queryRawUnsafe<Array<{ id: string; data: string; numero_doc: string; comprovante_data: string; comprovante_nome: string | null }>>(
      `SELECT id, data, numero_doc, comprovante_data, comprovante_nome
       FROM financas_pessoais_agro_lancamentos
       WHERE owner_key = ANY($1) AND data LIKE $2 AND comprovante_data IS NOT NULL
       ORDER BY data ASC LIMIT 180`,
      keys,
      `${ano}%`
    )
    .catch(() => []);

  midiaLancs.forEach((m, idx) => {
    const dec = decodificarDataUrlBuffer(m.comprovante_data);
    if (!dec) return;
    const mes = String(m.data || ano).slice(0, 7);
    const nfSlug = String(m.numero_doc || `doc${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '');
    arquivos.push({
      nome: `04_Comprovantes_Notas/${mes}/${m.data}_NF_${nfSlug}_${m.id.slice(0, 6)}.${dec.ext}`,
      conteudo: dec.buffer,
    });
  });

  // 5. Fotos do Diário de Campo no ano
  const midiaDiario = await db
    .$queryRawUnsafe<Array<{ id: string; data: string; foto_data: string }>>(
      `SELECT id, data, foto_data
       FROM financas_pessoais_agro_diario
       WHERE owner_key = ANY($1) AND data LIKE $2 AND foto_data IS NOT NULL
       ORDER BY data ASC LIMIT 120`,
      keys,
      `${ano}%`
    )
    .catch(() => []);

  midiaDiario.forEach((f) => {
    const dec = decodificarDataUrlBuffer(f.foto_data);
    if (!dec) return;
    arquivos.push({
      nome: `05_Diario_Campo_Fotos/${f.data}_${f.id.slice(0, 6)}.${dec.ext}`,
      conteudo: dec.buffer,
    });
  });

  // 6. Inventário do Rebanho (Defesa Sanitária / ITR / Contador)
  if (dados.animais.length > 0) {
    arquivos.push({
      nome: `06_Inventario_Rebanho_${ano}.csv`,
      conteudo: Buffer.from(gerarCsvRebanhoAgro(dados.animais), 'utf8'),
    });
  }

  return {
    buffer: criarZipBuffer(arquivos),
    nomeArquivo: `Dossie_Agro_Contador_${ano}.zip`,
    totalArquivos: arquivos.length,
  };
}

export function encontrarAnimalNoRebanho(texto: string, animais: AnimalRebanhoItem[]): AnimalRebanhoItem | null {
  const t = normalizarTextoAgro(texto);
  if (!t || animais.length === 0) return null;
  const ativos = animais.filter((a) => a.situacao === 'ativo' || a.situacao === 'secagem');
  const pool = ativos.length > 0 ? ativos : animais;

  // 1. Tenta por brinco exato ou citado ("brinco 104", "vaca 104")
  for (const a of pool) {
    const b = normalizarTextoAgro(a.brinco);
    if (b && b.length >= 1 && new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(t)) {
      return a;
    }
  }
  // 2. Tenta por nome ("Mimosa", "Estrela")
  for (const a of pool) {
    const n = normalizarTextoAgro(a.nome);
    if (n && n.length >= 3 && t.includes(n)) {
      return a;
    }
  }
  // 3. Tenta por pasto/lote
  for (const a of pool) {
    const p = normalizarTextoAgro(a.pastoOuLote);
    if (p && p.length >= 3 && t.includes(p)) {
      return a;
    }
  }
  return null;
}

export async function cadastrarAnimalRebanho(params: {
  ownerKey: string;
  userId?: string | null;
  phone?: string | null;
  propriedadeId?: string;
  safraId?: string;
  brinco?: string;
  nome?: string;
  especie?: string;
  categoria?: string;
  raca?: string;
  sexo?: 'F' | 'M';
  quantidadeCabecas?: number;
  dataNascimento?: string;
  pesoAtualKg?: number;
  paiOuTouro?: string;
  maeBrinco?: string;
  sisbov?: string;
  pastoOuLote?: string;
  valorAquisicao?: number;
  observacoes?: string;
  registrarCusteioLcdpr?: boolean;
}) {
  await ensureFinancasAgroTables();
  const id = crypto.randomUUID();
  const cab = Math.max(1, Math.trunc(Number(params.quantidadeCabecas || 1)));
  const peso = Math.max(0, Number(params.pesoAtualKg || 0));
  const valAq = Math.max(0, Number(params.valorAquisicao || 0));
  const hoje = hojeBrasiliaAgro();

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_animais
      (id, owner_key, user_id, propriedade_id, safra_id, brinco, nome, especie, categoria, raca, sexo, quantidade_cabecas,
       data_nascimento, peso_atual_kg, pai_ou_touro, mae_brinco, sisbov, pasto_ou_lote, situacao, valor_aquisicao, observacoes, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'ativo',$19,$20,NOW(),NOW())`,
    id,
    params.ownerKey,
    params.userId || '',
    params.propriedadeId || '',
    params.safraId || '',
    String(params.brinco || '').slice(0, 30),
    String(params.nome || '').slice(0, 80),
    String(params.especie || 'bovino_leite').slice(0, 30),
    String(params.categoria || 'vaca_lactacao').slice(0, 30),
    String(params.raca || '').slice(0, 40),
    params.sexo === 'M' ? 'M' : 'F',
    cab,
    String(params.dataNascimento || '').slice(0, 10),
    peso,
    String(params.paiOuTouro || '').slice(0, 60),
    String(params.maeBrinco || '').slice(0, 40),
    String(params.sisbov || '').slice(0, 30),
    String(params.pastoOuLote || '').slice(0, 60),
    valAq,
    String(params.observacoes || '').slice(0, 240)
  );

  if (peso > 0) {
    await db
      .$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_pesagens
          (id, owner_key, user_id, animal_id, identificacao_animal, data_pesagem, peso_kg, quantidade_cabecas, observacao, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pesagem inicial no cadastro', NOW())`,
        crypto.randomUUID(),
        params.ownerKey,
        params.userId || '',
        id,
        String(params.nome || params.brinco || 'Animal').slice(0, 80),
        hoje,
        peso,
        cab
      )
      .catch(() => {});
  }

  if (params.registrarCusteioLcdpr && valAq > 0) {
    await registrarLancamentoAgroELancamentoPf({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.phone,
      propriedadeId: params.propriedadeId,
      safraId: params.safraId,
      tipo: 'despesa',
      categoria: 'Investimento / Benfeitoria',
      classificacaoLcdpr: 'investimento_dedutivel',
      tipoDocFiscal: 'NF-e + GTA',
      quantidade: cab,
      unidade: 'cab',
      valorUnitario: Math.round((valAq / cab) * 100) / 100,
      valorTotal: valAq,
      data: hoje,
      descricao: `Aquisição de rebanho (${cab} cab. ${params.nome || params.brinco || params.categoria || ''})`.slice(0, 140),
      status: 'pago',
      dedutivelLcdpr: true,
      origem: 'cadastro_animal_agro',
    });
  }

  return { id };
}

export async function registrarPesagemAnimal(params: {
  ownerKey: string;
  allKeys: string[];
  userId?: string | null;
  animalId?: string;
  identificacao?: string;
  dataPesagem?: string;
  pesoKg: number;
  quantidadeCabecas?: number;
  observacao?: string;
}) {
  await ensureFinancasAgroTables();
  const keys = params.allKeys.length > 0 ? params.allKeys : [params.ownerKey];
  const data = params.dataPesagem || hojeBrasiliaAgro();
  const pesoKg = Math.round(Math.max(0, Number(params.pesoKg || 0)) * 100) / 100;

  let animalId = String(params.animalId || '').trim();
  let identFinal = String(params.identificacao || '').trim();
  let cab = Math.max(1, Math.trunc(Number(params.quantidadeCabecas || 1)));

  const animalRows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_agro_animais WHERE owner_key = ANY($1)`,
    keys
  );
  const animais: AnimalRebanhoItem[] = animalRows.map((a) => ({
    id: String(a.id),
    propriedadeId: String(a.propriedade_id || ''),
    safraId: String(a.safra_id || ''),
    brinco: String(a.brinco || ''),
    nome: String(a.nome || ''),
    especie: String(a.especie || 'bovino_leite'),
    categoria: String(a.categoria || 'vaca_lactacao'),
    raca: String(a.raca || ''),
    sexo: a.sexo === 'M' ? 'M' : 'F',
    quantidadeCabecas: Math.max(1, Math.trunc(Number(a.quantidade_cabecas || 1))),
    dataNascimento: '',
    pesoAtualKg: Number(a.peso_atual_kg || 0),
    paiOuTouro: '',
    maeBrinco: '',
    sisbov: '',
    pastoOuLote: String(a.pasto_ou_lote || ''),
    dataUltimaCobertura: '',
    dataSecagemPrevista: '',
    dataPartoPrevisto: '',
    situacao: (a.situacao || 'ativo') as any,
    dataSituacao: '',
    numeroGtaSaida: '',
    valorAquisicao: 0,
    valorVenda: 0,
    observacoes: '',
  }));

  const alvo =
    (animalId ? animais.find((a) => a.id === animalId) : null) ||
    (identFinal ? encontrarAnimalNoRebanho(identFinal, animais) : null);

  if (alvo) {
    animalId = alvo.id;
    identFinal = `${alvo.brinco ? `#${alvo.brinco} ` : ''}${alvo.nome}`.trim() || identFinal;
    cab = alvo.quantidadeCabecas;
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_agro_animais SET peso_atual_kg = $2, updated_at = NOW() WHERE id = $1`,
      alvo.id,
      pesoKg
    );
  }

  const prevPesagens = animalId
    ? await db.$queryRawUnsafe<any[]>(
        `SELECT data_pesagem, peso_kg FROM financas_pessoais_agro_pesagens WHERE animal_id = $1 AND owner_key = ANY($2) ORDER BY data_pesagem ASC`,
        animalId,
        keys
      )
    : [];

  const id = crypto.randomUUID();
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_agro_pesagens
      (id, owner_key, user_id, animal_id, identificacao_animal, data_pesagem, peso_kg, quantidade_cabecas, observacao, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
    id,
    params.ownerKey,
    params.userId || '',
    animalId,
    identFinal.slice(0, 80) || 'Animal / Lote',
    data,
    pesoKg,
    cab,
    String(params.observacao || '').slice(0, 200)
  );

  let gmdKgDia = 0;
  let ganhoDesdeUltimaKg = 0;
  if (prevPesagens.length > 0) {
    const ult = prevPesagens[prevPesagens.length - 1];
    const dt1 = new Date(`${String(ult.data_pesagem)}T12:00:00Z`).getTime();
    const dt2 = new Date(`${data}T12:00:00Z`).getTime();
    const dias = Math.max(1, Math.round((dt2 - dt1) / (24 * 60 * 60 * 1000)));
    ganhoDesdeUltimaKg = Math.round((pesoKg - Number(ult.peso_kg || 0)) * 100) / 100;
    gmdKgDia = Math.round((ganhoDesdeUltimaKg / dias) * 1000) / 1000;
  }

  return {
    id,
    animalEncontrado: Boolean(alvo),
    identificacao: identFinal || 'Animal / Lote',
    pesoKg,
    arrobasEst: calcularArrobasGado(pesoKg),
    gmdKgDia,
    ganhoDesdeUltimaKg,
  };
}

export async function registrarPrenhezAnimal(params: {
  ownerKey: string;
  allKeys: string[];
  userId?: string | null;
  animalId?: string;
  identificacao: string;
  dataCobertura: string;
  paiOuTouro?: string;
}) {
  await ensureFinancasAgroTables();
  const keys = params.allKeys.length > 0 ? params.allKeys : [params.ownerKey];
  const prev = calcularPrevisoesGestacaoBovina(params.dataCobertura);

  const animalRows = await db.$queryRawUnsafe<any[]>(
    `SELECT id, brinco, nome, pasto_ou_lote, propriedade_id, safra_id, situacao, quantidade_cabecas
     FROM financas_pessoais_agro_animais WHERE owner_key = ANY($1)`,
    keys
  );
  const animais: AnimalRebanhoItem[] = animalRows.map((a) => ({
    id: String(a.id),
    propriedadeId: String(a.propriedade_id || ''),
    safraId: String(a.safra_id || ''),
    brinco: String(a.brinco || ''),
    nome: String(a.nome || ''),
    especie: 'bovino_leite',
    categoria: 'vaca_lactacao',
    raca: '',
    sexo: 'F',
    quantidadeCabecas: Math.max(1, Number(a.quantidade_cabecas || 1)),
    dataNascimento: '',
    pesoAtualKg: 0,
    paiOuTouro: '',
    maeBrinco: '',
    sisbov: '',
    pastoOuLote: String(a.pasto_ou_lote || ''),
    dataUltimaCobertura: '',
    dataSecagemPrevista: '',
    dataPartoPrevisto: '',
    situacao: (a.situacao || 'ativo') as any,
    dataSituacao: '',
    numeroGtaSaida: '',
    valorAquisicao: 0,
    valorVenda: 0,
    observacoes: '',
  }));

  const alvo =
    (params.animalId ? animais.find((a) => a.id === params.animalId) : null) ||
    encontrarAnimalNoRebanho(params.identificacao, animais);

  if (alvo) {
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_agro_animais
       SET data_ultima_cobertura = $2,
           data_secagem_prevista = $3,
           data_parto_previsto = $4,
           pai_ou_touro = COALESCE(NULLIF($5, ''), pai_ou_touro),
           updated_at = NOW()
       WHERE id = $1`,
      alvo.id,
      prev.dataCobertura,
      prev.dataSecagemIdeal,
      prev.dataPartoPrevisto,
      params.paiOuTouro || ''
    );
  }

  const identTexto = alvo ? `${alvo.brinco ? `#${alvo.brinco} ` : ''}${alvo.nome}`.trim() : params.identificacao;
  await registrarEventoRebanho({
    ownerKey: params.ownerKey,
    userId: params.userId,
    propriedadeId: alvo?.propriedadeId || '',
    safraId: alvo?.safraId || '',
    identificacaoAnimal: identTexto,
    tipoEvento: 'parto_previsto',
    dataEvento: prev.dataCobertura,
    dataLiberacao: prev.dataPartoPrevisto,
    observacao: `Secagem ideal: ${prev.dataSecagemIdeal.split('-').reverse().join('/')}${
      params.paiOuTouro ? ` · Touro: ${params.paiOuTouro}` : ''
    }`,
  });

  return {
    animalEncontrado: Boolean(alvo),
    identificacao: identTexto,
    ...prev,
  };
}

export async function darBaixaAnimalRebanho(params: {
  ownerKey: string;
  allKeys: string[];
  userId?: string | null;
  phone?: string | null;
  animalId?: string;
  identificacao: string;
  situacao: 'vendido' | 'abatido' | 'morto' | 'transferido';
  quantidadeBaixa?: number;
  valorVenda?: number;
  numeroGta?: string;
  observacao?: string;
}) {
  await ensureFinancasAgroTables();
  const keys = params.allKeys.length > 0 ? params.allKeys : [params.ownerKey];
  const hoje = hojeBrasiliaAgro();
  const qtdBaixa = Math.max(1, Math.trunc(Number(params.quantidadeBaixa || 1)));
  const valorVenda = Math.max(0, Number(params.valorVenda || 0));

  const animalRows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_agro_animais WHERE owner_key = ANY($1) AND situacao IN ('ativo', 'secagem')`,
    keys
  );
  const animais: AnimalRebanhoItem[] = animalRows.map((a) => ({
    id: String(a.id),
    propriedadeId: String(a.propriedade_id || ''),
    safraId: String(a.safra_id || ''),
    brinco: String(a.brinco || ''),
    nome: String(a.nome || ''),
    especie: String(a.especie || 'bovino_leite'),
    categoria: String(a.categoria || 'vaca_lactacao'),
    raca: String(a.raca || ''),
    sexo: a.sexo === 'M' ? 'M' : 'F',
    quantidadeCabecas: Math.max(1, Math.trunc(Number(a.quantidade_cabecas || 1))),
    dataNascimento: '',
    pesoAtualKg: Number(a.peso_atual_kg || 0),
    paiOuTouro: '',
    maeBrinco: '',
    sisbov: '',
    pastoOuLote: String(a.pasto_ou_lote || ''),
    dataUltimaCobertura: '',
    dataSecagemPrevista: '',
    dataPartoPrevisto: '',
    situacao: (a.situacao || 'ativo') as any,
    dataSituacao: '',
    numeroGtaSaida: '',
    valorAquisicao: Number(a.valor_aquisicao || 0),
    valorVenda: 0,
    observacoes: '',
  }));

  const alvo =
    (params.animalId ? animais.find((a) => a.id === params.animalId) : null) ||
    encontrarAnimalNoRebanho(params.identificacao, animais) ||
    animais.find((a) => normalizarTextoAgro(params.identificacao).includes(normalizarTextoAgro(a.categoria.replace(/_/g, ' ')))) ||
    null;

  let identFinal = params.identificacao;
  if (alvo) {
    identFinal = `${alvo.brinco ? `#${alvo.brinco} ` : ''}${alvo.nome}`.trim() || params.identificacao;
    if (alvo.quantidadeCabecas > qtdBaixa) {
      const restante = alvo.quantidadeCabecas - qtdBaixa;
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_animais SET quantidade_cabecas = $2, updated_at = NOW() WHERE id = $1`,
        alvo.id,
        restante
      );
    } else {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_animais
         SET situacao = $2, data_situacao = $3, numero_gta_saida = $4, valor_venda = $5, updated_at = NOW()
         WHERE id = $1`,
        alvo.id,
        params.situacao,
        hoje,
        params.numeroGta || '',
        valorVenda
      );
    }
  }

  if (params.numeroGta) {
    await registrarEventoRebanho({
      ownerKey: params.ownerKey,
      userId: params.userId,
      propriedadeId: alvo?.propriedadeId || '',
      safraId: alvo?.safraId || '',
      identificacaoAnimal: identFinal,
      tipoEvento: 'gta_movimentacao',
      numeroGta: params.numeroGta,
      observacao: `${params.situacao.toUpperCase()} (${qtdBaixa} cab.) ${params.observacao || ''}`.trim(),
    });
  }

  if (valorVenda > 0 && (params.situacao === 'vendido' || params.situacao === 'abatido')) {
    await registrarLancamentoAgroELancamentoPf({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.phone,
      propriedadeId: alvo?.propriedadeId || '',
      safraId: alvo?.safraId || '',
      tipo: 'receita',
      categoria: 'Venda de Produção Rural',
      classificacaoLcdpr: 'receita_rural',
      tipoDocFiscal: params.numeroGta ? 'NF-e + GTA' : 'NFP-e',
      numeroDoc: params.numeroGta || '',
      quantidade: qtdBaixa,
      unidade: 'cab',
      valorUnitario: Math.round((valorVenda / qtdBaixa) * 100) / 100,
      valorTotal: valorVenda,
      data: hoje,
      descricao: `Venda/Abate rebanho: ${identFinal} (${qtdBaixa} cab.)`.slice(0, 140),
      status: 'pago',
      dedutivelLcdpr: true,
      origem: 'baixa_rebanho_agro',
    });
  }

  return {
    animalEncontrado: Boolean(alvo),
    identificacao: identFinal,
    situacao: params.situacao,
    quantidadeBaixa: qtdBaixa,
    valorVenda,
  };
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
  apenasOperacional?: boolean;
  enviarMensagem: (
    jid: string,
    msg: string,
    media?: { mediaType?: 'document' | 'image'; mediaUrl?: string; fileName?: string; mimeType?: string }
  ) => Promise<any>;
}): Promise<boolean> {
  const texto = String(params.texto || '').trim();
  const xmlTexto = extrairXmlDeMediaUrl(params.mediaUrl);
  if (xmlTexto && (!texto || /\b(agro|lcdpr|fazenda|safra|rural|leite|gado|soja|milho|xml|nf-?e?|nfp-?e?)\b/i.test(texto) || /\.xml$/i.test(String(params.fileName || '')))) {
    const nfe = parseXmlNfeAgro(xmlTexto);
    if (nfe && nfe.valido && nfe.valorTotal > 0) {
      const dadosXml = await carregarDadosAgro(params.allKeys);
      const inf = inferirCategoriaELcdprAgro(`${nfe.itensResumo} ${nfe.nomeEmitente}`, nfe.tipoSugerido);
      if (
        dadosXml.propriedades.length > 0 ||
        dadosXml.safras.length > 0 ||
        Boolean(nfe.cpfEmitente) ||
        inf.categoria !== 'Outros' ||
        pareceMensagemAgroLivre(`${nfe.itensResumo} ${nfe.nomeEmitente}`) ||
        /\b(agro|lcdpr|fazenda|safra|rural|leite|gado|soja|milho)\b/i.test(texto)
      ) {
        const safraAlvo =
          encontrarSafraPorTexto(texto || nfe.itensResumo, dadosXml.safras) ||
          dadosXml.safras.find((s) => s.status === 'ativa') ||
          dadosXml.safras[0] ||
          null;
        const propAlvo = dadosXml.propriedades.find((p) => p.id === safraAlvo?.propriedadeId) || dadosXml.propriedades[0];
        await registrarLancamentoAgroELancamentoPf({
          ownerKey: params.ownerKey,
          userId: params.userId,
          phone: params.cleanPhone,
          propriedadeId: propAlvo?.id || '',
          safraId: safraAlvo?.id || '',
          safraNome: safraAlvo?.nome || '',
          tipo: nfe.tipoSugerido,
          categoria: inf.categoria,
          classificacaoLcdpr: inf.classificacaoLcdpr,
          tipoDocFiscal: 'NF-e XML',
          numeroDoc: nfe.numeroDoc,
          cpfCnpjContraparte: nfe.cpfCnpjContraparte,
          chaveNfe: nfe.chaveNfe,
          quantidade: nfe.quantidade,
          unidade: nfe.unidade,
          valorUnitario: nfe.quantidade > 0 ? Math.round((nfe.valorTotal / nfe.quantidade) * 100) / 100 : 0,
          valorTotal: nfe.valorTotal,
          data: nfe.dataEmissao,
          descricao: `${nfe.itensResumo}${nfe.nomeEmitente ? ` · ${nfe.nomeEmitente}` : ''}`.slice(0, 140),
          formaPagamento: params.formaPagamento || 'PIX',
          status: 'pago',
          dedutivelLcdpr: inf.dedutivelLcdpr,
          comprovanteNome: params.fileName || `NFe_${nfe.numeroDoc || 'agro'}.xml`,
          origem: 'whatsapp_xml_nfe',
        });
        const funEst =
          nfe.tipoSugerido === 'receita'
            ? calcularFunruralEstimado({ valorBruto: nfe.valorTotal, modalidade: propAlvo?.regimeFunrural || dadosXml.configFiscal.regimeFunruralPadrao })
            : null;
        await params.enviarMensagem(
          params.sendJid,
          [
            `📄 *XML NF-e/NFP-e lido e lançado no Agro & LCDPR!*`,
            `• *NF nº:* ${nfe.numeroDoc || '—'} | *Valor:* ${formatarMoedaAgro(nfe.valorTotal)}`,
            nfe.cpfCnpjContraparte ? `• *CPF/CNPJ Contraparte:* ${nfe.cpfCnpjContraparte}` : '',
            `• *Descrição:* ${nfe.itensResumo}`,
            funEst ? `⚖️ *Funrural est. (${funEst.aliquotaPct}%):* ${formatarMoedaAgro(funEst.valorRetencao)}` : '',
            `✅ Todos os campos fiscais exigidos pela IN RFB nº 1.848/2018 foram preenchidos automaticamente!`,
          ]
            .filter(Boolean)
            .join('\n')
        );
        return true;
      }
    }
  }

  if (
    params.mediaUrl &&
    params.mediaUrl.startsWith('data:image/') &&
    /\b(latic[ií]nio|extrato.*leite|romaneio.*leite|tanque.*leite|fechamento.*leite)\b/i.test(
      `${texto} ${params.fileName || ''}`
    )
  ) {
    const ext = await lerExtratoLaticinioPorImagem(params.mediaUrl);
    if (ext && ext.ehExtratoLaticinio && ext.litrosTotais > 0) {
      const dadosExt = await carregarDadosAgro(params.allKeys);
      const loteLeite =
        dadosExt.safras.find((s) => ehAtividadeLeite(s.culturaOuAtividade)) || dadosExt.safras[0] || null;
      await registrarProducaoLeite({
        ownerKey: params.ownerKey,
        userId: params.userId,
        phone: params.cleanPhone,
        propriedadeId: loteLeite?.propriedadeId || dadosExt.propriedades[0]?.id || '',
        safraId: loteLeite?.id || '',
        safraNome: loteLeite?.nome || 'Produção de Leite',
        data: ext.dataEntrega,
        tipoRegistro: 'entrega',
        litros: ext.litrosTotais,
        precoLitro: ext.precoMedioLitro,
        valorVenda: ext.valorBruto || Math.round(ext.litrosTotais * ext.precoMedioLitro * 100) / 100,
        laticinio: ext.laticinio || 'Laticínio',
        ccs: ext.ccs,
        cbt: ext.cbt,
        gorduraPct: ext.gorduraPct,
        proteinaPct: ext.proteinaPct,
        observacao: `Extrato Laticínio lido via OCR${ext.funruralRetido > 0 ? ` · Funrural retido R$ ${ext.funruralRetido.toFixed(2)}` : ''}`,
        comprovanteData: params.mediaUrl,
        comprovanteNome: params.fileName || 'Extrato_Laticinio.jpg',
        origem: 'whatsapp_extrato_leite',
      });
      if (ext.ccs > 0 || ext.cbt > 0) {
        await registrarProducaoLeite({
          ownerKey: params.ownerKey,
          userId: params.userId,
          propriedadeId: loteLeite?.propriedadeId || dadosExt.propriedades[0]?.id || '',
          safraId: loteLeite?.id || '',
          data: ext.dataEntrega,
          tipoRegistro: 'qualidade',
          ccs: ext.ccs,
          cbt: ext.cbt,
          gorduraPct: ext.gorduraPct,
          proteinaPct: ext.proteinaPct,
          observacao: `Análise do extrato (${ext.laticinio || 'Laticínio'})`,
          origem: 'whatsapp_extrato_leite',
        });
      }
      const avQual = ext.ccs > 0 || ext.cbt > 0 ? avaliarQualidadeLeite(ext.ccs, ext.cbt) : null;
      await params.enviarMensagem(
        params.sendJid,
        [
          `🧾 *Extrato do Laticínio lido e lançado!*`,
          ext.laticinio ? `• *Laticínio/Coop:* ${ext.laticinio}` : '',
          `• *Volume entregue:* ${ext.litrosTotais.toLocaleString('pt-BR')} L${ext.precoMedioLitro > 0 ? ` (${formatarMoedaAgro(ext.precoMedioLitro)}/L)` : ''}`,
          ext.valorBruto > 0 ? `• *Bruto (LCDPR):* ${formatarMoedaAgro(ext.valorBruto)}` : '',
          ext.funruralRetido > 0 ? `• *Funrural retido na nota:* ${formatarMoedaAgro(ext.funruralRetido)}` : '',
          ext.valorLiquido > 0 ? `• *Líquido recebido:* ${formatarMoedaAgro(ext.valorLiquido)}` : '',
          ext.ccs > 0 || ext.cbt > 0 ? `• *Qualidade:* CCS ${ext.ccs.toLocaleString('pt-BR')} | CBT ${ext.cbt.toLocaleString('pt-BR')}` : '',
          avQual ? `🧪 ${avQual.alerta}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      );
      return true;
    }
  }

  // OCR de Documentos de Campo por Foto (GTA Animal, Romaneio Frigorífico ou Ticket de Balança/Grãos)
  if (
    params.mediaUrl &&
    params.mediaUrl.startsWith('data:image/') &&
    /\b(gta|guia.*transito|romaneio|frigorifico|abate|balanca|ticket.*pesagem|umidade|impureza)\b/i.test(
      normalizarTextoAgro(`${texto} ${params.fileName || ''}`)
    )
  ) {
    const docCampo = await lerDocumentoCampoPorImagem(params.mediaUrl);
    if (docCampo && docCampo.tipoDocumento !== 'outro') {
      await ensureFinancasAgroTables();
      if (docCampo.tipoDocumento === 'gta' || docCampo.tipoDocumento === 'romaneio_frigorifico') {
        const qtd = Math.max(1, docCampo.quantidadeCabecas || 1);
        const resBaixa = await darBaixaAnimalRebanho({
          ownerKey: params.ownerKey,
          allKeys: params.allKeys,
          userId: params.userId,
          phone: params.cleanPhone,
          identificacao: docCampo.identificacaoAnimal || docCampo.contraparte || 'Rebanho',
          situacao: docCampo.tipoDocumento === 'romaneio_frigorifico' ? 'abatido' : 'vendido',
          quantidadeBaixa: qtd,
          valorVenda: docCampo.valorTotal,
          numeroGta: docCampo.numeroGta || docCampo.numeroDoc,
          observacao: `OCR ${docCampo.tipoDocumento}: ${docCampo.contraparte || ''} ${docCampo.arrobasTotais ? `${docCampo.arrobasTotais} @` : ''}`.trim(),
        });
        await params.enviarMensagem(
          params.sendJid,
          [
            docCampo.tipoDocumento === 'romaneio_frigorifico'
              ? `🥩 *Romaneio de Frigorífico lido e lançado!*`
              : `🐄 *GTA (Guia de Trânsito Animal) lida e registrada!*`,
            `• *Lote/Animal:* ${resBaixa.identificacao} (${resBaixa.quantidadeBaixa} cab.)`,
            docCampo.numeroGta ? `• *Nº GTA:* ${docCampo.numeroGta} (Lei 12.097/2010)` : '',
            docCampo.contraparte ? `• *Destino/Frigorífico:* ${docCampo.contraparte}` : '',
            docCampo.arrobasTotais > 0
              ? `• *Carcaça:* ${docCampo.pesoCarcacaKg} kg (~*${docCampo.arrobasTotais} @*)`
              : docCampo.pesoVivoTotalKg > 0
              ? `• *Peso vivo total:* ${docCampo.pesoVivoTotalKg} kg`
              : '',
            docCampo.valorTotal > 0 ? `• *Receita lançada no LCDPR:* ${formatarMoedaAgro(docCampo.valorTotal)}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        );
        return true;
      }

      if (docCampo.tipoDocumento === 'ticket_balanca' && (docCampo.sacasLiquidas > 0 || docCampo.pesoLiquidoKg > 0)) {
        const sacasAdd = docCampo.sacasLiquidas > 0 ? docCampo.sacasLiquidas : Math.round((docCampo.pesoLiquidoKg / 60) * 100) / 100;
        const itemNome = docCampo.produtoGrao || 'Soja em Grãos';
        const rowsEst = await db
          .$queryRawUnsafe<Array<{ id: string; quantidade_atual: number; unidade: string }>>(
            `SELECT id, quantidade_atual, unidade FROM financas_pessoais_agro_estoque WHERE owner_key = ANY($1) AND LOWER(nome_item) LIKE $2 LIMIT 1`,
            params.allKeys,
            `%${itemNome.toLowerCase().slice(0, 12)}%`
          )
          .catch(() => []);
        if (rowsEst[0]) {
          const novoSaldo = Math.round((Number(rowsEst[0].quantidade_atual || 0) + sacasAdd) * 100) / 100;
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_agro_estoque SET quantidade_atual = $2, updated_at = NOW() WHERE id = $1`,
            rowsEst[0].id,
            novoSaldo
          );
        } else {
          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_agro_estoque
              (id, owner_key, user_id, propriedade_id, nome_item, grupo, unidade, quantidade_atual, custo_medio_unitario, estoque_minimo, updated_at, created_at)
             VALUES ($1, $2, $3, '', $4, 'grao', 'sc', $5, 0, 0, NOW(), NOW())`,
            crypto.randomUUID(),
            params.ownerKey,
            params.userId || '',
            itemNome,
            sacasAdd
          );
        }
        await params.enviarMensagem(
          params.sendJid,
          [
            `⚖️ *Ticket de Balança / Romaneio de Colheita lido!*`,
            `• *Produto:* ${itemNome}${docCampo.contraparte ? ` (${docCampo.contraparte})` : ''}`,
            docCampo.pesoLiquidoKg > 0 ? `• *Peso líquido:* ${docCampo.pesoLiquidoKg.toLocaleString('pt-BR')} kg` : '',
            docCampo.umidadePct > 0 ? `• *Umidade:* ${docCampo.umidadePct}%` : '',
            `• *Entrada automática no Estoque:* +${sacasAdd} sc`,
          ]
            .filter(Boolean)
            .join('\n')
        );
        return true;
      }
    }
  }

  if (!texto) return false;

  const cmd =
    interpretarComandoAgroTexto(texto) ||
    (pareceMensagemAgroLivre(texto) ? await interpretarComandoAgroComIA(texto) : null);
  if (!cmd) return false;

  await ensureFinancasAgroTables();

  // Trava de permissão para perfil operacional (peão/capataz): não exporta arquivos nem acessa financeiro/LCDPR/exclusões
  const restritoOperacional =
    params.apenasOperacional &&
    (cmd.kind === 'exportar_agro_arquivo' ||
      cmd.kind === 'config_fiscal_agro' ||
      cmd.kind === 'cadastro_conta_agro' ||
      cmd.kind === 'credito_rural' ||
      cmd.kind === 'mover_arrendamento_carne_leao' ||
      cmd.kind === 'resumo_agro' ||
      (cmd.kind === 'acao_agro_registro' && cmd.acao !== 'liberar_carencia'));
  if (restritoOperacional) {
    await params.enviarMensagem(
      params.sendJid,
      `🔒 *Acesso operacional:* seu perfil na fazenda permite lançar manejo de campo, plantio, leite, pesagem, nascimentos e carências. Consultas financeiras do LCDPR, exportações para o contador e exclusões ficam restritas ao gestor/proprietário.`
    );
    return true;
  }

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

  if (cmd.kind === 'ajuda_agro') {
    await params.enviarMensagem(
      params.sendJid,
      [
        `🌾 *Comandos Agro, Rebanho, Leite & LCDPR (100% pelo Léo)*`,
        ``,
        `🏡 *1. Fazendas, Safras, Conta Rural & Declarante:*`,
        `• _"Cadastrar fazenda São José em Francisco Beltrão PR 45 ha IE 123456 CIB 987654"_`,
        `• _"Cadastrar safra Soja 2026/27 50 ha orçamento 180.000 meta 65 sc talhão 2"_`,
        `• _"Cadastrar conta rural Sicredi agência 0710 conta 12345-6"_`,
        `• _"Configurar declarante LCDPR João da Silva CPF 123.456.789-00"_`,
        ``,
        `🐄 *2. Rebanho, Pesagem, Prenhez, Manejo & Baixa:*`,
        `• _"Cadastrei vaca Mimosa brinco 104 holandesa 580 kg SISBOV BR123456"_`,
        `• _"Nasceu bezerro macho da vaca Mimosa"_`,
        `• _"Pesei brinco 104 deu 610 kg"_ (calcula *GMD* e *@*)`,
        `• _"Prenhez confirmada vaca Mimosa hoje"_ (agenda secagem +223d e parto +283d)`,
        `• _"Secar vaca Mimosa"_ / _"Voltar vaca Mimosa para lactação"_ / _"Mover brinco 104 para piquete 3"_`,
        `• _"Vaca Mimosa em antibiótico 5 dias de carência"_ / _"Liberar vaca Mimosa da carência"_`,
        `• _"Baixa vaca 104 vendida por 4200 GTA 99812"_ / _"Como está meu rebanho?"_`,
        ``,
        `🥛 *3. Leite & 🚜 Plantio:*`,
        `• _"Ordenha hoje 680 litros com 28 vacas"_ / _"Entreguei 850 litros de leite a 2,65 na Latco"_`,
        `• _"Qualidade do leite CCS 180 mil CBT 25 mil"_ ou mande foto de *Extrato do Laticínio*`,
        `• _"Comecei o plantio da soja"_, _"Apliquei herbicida em 30 ha"_, _"Como está o plantio?"_`,
        ``,
        `💰 *4. Notas XML, Barter, Crédito Rural & Arquivos do Contador:*`,
        `• Mande arquivo *.xml* de NF-e/NFP-e ou _"Gastei 18.500 de adubo NF 4521"_`,
        `• _"Entreguei 150 sacas do barter Coamo"_ / _"Quitar pronaf Banco do Brasil"_`,
        `• _"Informar CPF 12345678900 NF 4580 no último lançamento agro"_`,
        `• _"Baixar dossiê contador agro"_ / _"Exportar LCDPR txt"_ / _"Exportar inventário rebanho"_`,
        `• _"Excluir último lançamento agro"_ / _"Excluir animal brinco 104"_`,
      ].join('\n')
    );
    return true;
  }

  if (cmd.kind === 'exportar_agro_arquivo') {
    const ano = cmd.anoFiscal || hojeBrasiliaAgro().slice(0, 4);
    const dadosAno = ano === hojeBrasiliaAgro().slice(0, 4) ? dados : await carregarDadosAgro(params.allKeys, ano);

    if (cmd.formato === 'dossie_zip') {
      const zip = await gerarDossieZipContadorAgro({ allKeys: params.allKeys, anoFiscal: ano });
      const b64 = zip.buffer.toString('base64');
      await params.enviarMensagem(
        params.sendJid,
        `📦 Dossiê completo do Contador Agro (${ano}) — ${zip.totalArquivos} arquivo(s) dentro (LCDPR .TXT PVA, Livro Caixa CSV, Resumo IRPF Rural, NFs/Comprovantes, Fotos do Diário e Inventário do Rebanho).`,
        {
          mediaType: 'document',
          mediaUrl: `data:application/zip;base64,${b64}`,
          fileName: zip.nomeArquivo,
          mimeType: 'application/zip',
        }
      );
      return true;
    }

    if (cmd.formato === 'lcdpr_txt') {
      const txt = gerarArquivoLcdprTxt({
        configFiscal: dadosAno.configFiscal,
        propriedades: dadosAno.propriedades,
        contasBancarias: dadosAno.contasBancarias,
        lancamentos: dadosAno.lancamentos,
        anoFiscal: ano,
      });
      const b64 = Buffer.from(txt.conteudoTxt, 'utf8').toString('base64');
      await params.enviarMensagem(
        params.sendJid,
        `📘 Arquivo LCDPR ${ano} (.TXT layout oficial PVA Receita Federal — IN RFB nº 1.848/2018).`,
        {
          mediaType: 'document',
          mediaUrl: `data:text/plain;base64,${b64}`,
          fileName: txt.nomeArquivo,
          mimeType: 'text/plain',
        }
      );
      return true;
    }

    if (cmd.formato === 'rebanho_csv') {
      const csv = gerarCsvRebanhoAgro(dadosAno.animais);
      const b64 = Buffer.from(csv, 'utf8').toString('base64');
      await params.enviarMensagem(
        params.sendJid,
        `🐄 Planilha Inventário do Rebanho (${dadosAno.resumoRebanho.totalCabecasAtivas} cabeças ativas · ~${dadosAno.resumoRebanho.totalArrobasEstimadas} @).`,
        {
          mediaType: 'document',
          mediaUrl: `data:text/csv;base64,${b64}`,
          fileName: `Inventario_Rebanho_${ano}.csv`,
          mimeType: 'text/csv',
        }
      );
      return true;
    }

    const csvLcdpr = gerarCsvLcdprAgro({
      lancamentos: dadosAno.lancamentos,
      safras: dadosAno.safras,
      propriedades: dadosAno.propriedades,
      anoFiscal: ano,
    });
    const b64 = Buffer.from(csvLcdpr, 'utf8').toString('base64');
    await params.enviarMensagem(
      params.sendJid,
      `📊 Planilha CSV do Livro Caixa Rural / LCDPR (${ano}).`,
      {
        mediaType: 'document',
        mediaUrl: `data:text/csv;base64,${b64}`,
        fileName: `LCDPR_Agro_${ano}.csv`,
        mimeType: 'text/csv',
      }
    );
    return true;
  }

  if (cmd.kind === 'cadastro_propriedade') {
    const id = crypto.randomUUID();
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_propriedades
        (id, owner_key, user_id, nome, municipio, uf, area_total_ha, inscricao_estadual, nirf_cib, tipo_exploracao, participacao_pct, tipo_contrato, regime_funrural, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'agricultura_pecuaria', $10, $11, $12, NOW(), NOW())`,
      id,
      params.ownerKey,
      params.userId || '',
      cmd.nome,
      cmd.municipio,
      cmd.uf,
      cmd.areaTotalHa,
      cmd.inscricaoEstadual,
      cmd.nirfCib,
      cmd.participacaoPct,
      cmd.tipoContrato || 'propria',
      cmd.regimeFunrural || 'pf_comercializacao_1_5'
    );
    await params.enviarMensagem(
      params.sendJid,
      [
        `🏡 *Propriedade Rural cadastrada!*`,
        `• *Imóvel:* ${cmd.nome}${cmd.municipio ? ` (${cmd.municipio}/${cmd.uf})` : ''}`,
        cmd.areaTotalHa > 0 ? `• *Área total:* ${cmd.areaTotalHa} ha` : '',
        cmd.inscricaoEstadual ? `• *Inscrição Estadual/CAD-PRO:* ${cmd.inscricaoEstadual}` : '',
        cmd.nirfCib ? `• *CIB/NIRF:* ${cmd.nirfCib}` : '',
        `• *Contrato:* ${cmd.tipoContrato || 'propria'} (${cmd.participacaoPct}%) · *Funrural:* ${cmd.regimeFunrural}`,
        `🌦️ A previsão de pulverização (NR-31) e o Registro 0040 do LCDPR já vão usar esta fazenda automaticamente!`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'cadastro_safra') {
    const id = crypto.randomUUID();
    const propAlvo = dados.propriedades.find((p) =>
      normalizarTextoAgro(cmd.texto).includes(normalizarTextoAgro(p.nome))
    ) || dados.propriedades[0];
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_safras
        (id, owner_key, user_id, propriedade_id, nome, cultura_ou_atividade, talhao_ou_lote, area_ha, orcamento_custeio, meta_produtividade_sacas_ha, status, data_inicio, previsao_colheita, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ativa', $11, '', NOW(), NOW())`,
      id,
      params.ownerKey,
      params.userId || '',
      propAlvo?.id || '',
      cmd.nome,
      cmd.culturaOuAtividade,
      cmd.talhaoOuLote,
      cmd.areaHa,
      cmd.orcamentoCusteio,
      cmd.metaProdutividadeSacasHa,
      hojeBrasiliaAgro()
    );
    await criarEtapasPadraoParaSafra({
      ownerKey: params.ownerKey,
      safraId: id,
      culturaOuAtividade: cmd.culturaOuAtividade,
    });
    await params.enviarMensagem(
      params.sendJid,
      [
        `🌱 *Safra / Lote cadastrado com etapas automáticas!*`,
        `• *Nome:* ${cmd.nome} (${cmd.culturaOuAtividade})`,
        propAlvo ? `• *Propriedade:* ${propAlvo.nome}` : '',
        cmd.talhaoOuLote ? `• *Talhão/Lote:* ${cmd.talhaoOuLote}` : '',
        cmd.areaHa > 0 ? `• *Área:* ${cmd.areaHa} ha` : '',
        cmd.orcamentoCusteio > 0 ? `• *Orçamento de custeio:* ${formatarMoedaAgro(cmd.orcamentoCusteio)}` : '',
        cmd.metaProdutividadeSacasHa > 0 ? `• *Meta:* ${cmd.metaProdutividadeSacasHa} sc/ha` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'config_fiscal_agro') {
    const cpfFinal = cmd.cpfDeclarante || dados.configFiscal.cpfDeclarante;
    const nomeFinal = cmd.nomeDeclarante || dados.configFiscal.nomeDeclarante;
    const prejFinal =
      cmd.prejuizoAcumuladoAnterior !== null
        ? cmd.prejuizoAcumuladoAnterior
        : dados.configFiscal.prejuizoAcumuladoAnterior;
    const funFinal = cmd.regimeFunruralPadrao || dados.configFiscal.regimeFunruralPadrao;
    const emailFinal = cmd.emailContador || dados.configFiscal.emailContador || '';
    const whatsFinal = cmd.whatsappContador || dados.configFiscal.whatsappContador || '';
    const envioAutoFinal =
      cmd.envioMensalAutomatico !== undefined && cmd.envioMensalAutomatico !== null
        ? cmd.envioMensalAutomatico
        : Boolean(dados.configFiscal.envioMensalAutomatico);

    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_config
        (owner_key, user_id, cpf_declarante, nome_declarante, prejuizo_acumulado_anterior, regime_funrural_padrao, email_contador, whatsapp_contador, envio_mensal_automatico, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
       ON CONFLICT (owner_key) DO UPDATE SET
         cpf_declarante = EXCLUDED.cpf_declarante,
         nome_declarante = EXCLUDED.nome_declarante,
         prejuizo_acumulado_anterior = EXCLUDED.prejuizo_acumulado_anterior,
         regime_funrural_padrao = EXCLUDED.regime_funrural_padrao,
         email_contador = EXCLUDED.email_contador,
         whatsapp_contador = EXCLUDED.whatsapp_contador,
         envio_mensal_automatico = EXCLUDED.envio_mensal_automatico,
         updated_at = NOW()`,
      params.ownerKey,
      params.userId || '',
      cpfFinal,
      nomeFinal,
      prejFinal,
      funFinal,
      emailFinal,
      whatsFinal,
      envioAutoFinal
    );
    await params.enviarMensagem(
      params.sendJid,
      [
        `📘 *Perfil Fiscal & Contador LCDPR atualizado!*`,
        `• *Declarante:* ${nomeFinal || 'Não informado'}${cpfFinal ? ` (CPF ${cpfFinal})` : ''}`,
        `• *Prejuízo rural anterior (compensável Lei 8.023/90):* ${formatarMoedaAgro(prejFinal)}`,
        `• *Funrural padrão:* ${funFinal}`,
        emailFinal ? `• *E-mail do contador:* ${emailFinal}` : '',
        whatsFinal ? `• *WhatsApp do contador:* ${whatsFinal}` : '',
        `• *Envio mensal automático do .ZIP:* ${envioAutoFinal ? 'ATIVADO ✅ (dias 1 a 5)' : 'Desativado'}`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'cadastro_conta_agro') {
    const id = crypto.randomUUID();
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_agro_contas
        (id, owner_key, user_id, propriedade_id, banco_codigo, banco_nome, agencia, numero_conta, tipo_conta, titular_cpf_cnpj, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
      id,
      params.ownerKey,
      params.userId || '',
      dados.propriedades[0]?.id || '',
      cmd.bancoCodigo,
      cmd.bancoNome,
      cmd.agencia,
      cmd.numeroConta,
      cmd.tipoConta,
      cmd.titularCpfCnpj || dados.configFiscal.cpfDeclarante
    );
    await params.enviarMensagem(
      params.sendJid,
      [
        `🏦 *Conta Bancária Rural cadastrada (Registro 0050 LCDPR)!*`,
        `• *Banco:* ${cmd.bancoCodigo} · ${cmd.bancoNome}`,
        cmd.agencia ? `• *Agência:* ${cmd.agencia}` : '',
        `• *Conta (${cmd.tipoConta}):* ${cmd.numeroConta}`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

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

  if (cmd.kind === 'mover_arrendamento_carne_leao') {
    const { movidos } = await moverArrendamentoParaCarneLeao(params.allKeys);
    await params.enviarMensagem(
      params.sendJid,
      movidos > 0
        ? `⚖️ *${movidos} lançamento(s) de arrendamento* foram separados do LCDPR e marcados como *Aluguel / Carnê-Leão (Estatuto da Terra — Lei nº 4.504/1964)*.`
        : `📘 Não encontrei receitas de arrendamento marcadas dentro do LCDPR.`
    );
    return true;
  }

  if (cmd.kind === 'evento_rebanho') {
    const loteAlvo =
      encontrarSafraPorTexto(cmd.texto, dados.safras) ||
      dados.safras.find((s) => ehAtividadeLeite(s.culturaOuAtividade)) ||
      dados.safras[0] ||
      null;
    const ev = await registrarEventoRebanho({
      ownerKey: params.ownerKey,
      userId: params.userId,
      propriedadeId: loteAlvo?.propriedadeId || dados.propriedades[0]?.id || '',
      safraId: loteAlvo?.id || '',
      identificacaoAnimal: cmd.identificacaoAnimal,
      tipoEvento: cmd.tipoEvento,
      diasCarencia: cmd.diasCarencia,
      numeroGta: cmd.numeroGta,
      observacao: cmd.texto,
    });
    const titMap: Record<EventoRebanhoItem['tipoEvento'], string> = {
      antibiotico_carencia: '💉 *Carência de Antibiótico / Leite registrada (IN MAPA nº 77/2018)*',
      secagem: '🐄 *Secagem de Vaca registrada*',
      parto_previsto: '🍼 *Previsão de Parto registrada*',
      iatf_cio: '🧬 *Protocolo IATF / Cio registrado*',
      vacinacao: '🛡️ *Vacinação do Rebanho registrada*',
      gta_movimentacao: '🚚 *GTA & Movimentação Animal registrada (Lei nº 12.097/2010)*',
    };
    await params.enviarMensagem(
      params.sendJid,
      [
        titMap[cmd.tipoEvento],
        `• *Animal / Lote:* ${cmd.identificacaoAnimal}`,
        cmd.numeroGta ? `• *Nº GTA:* ${cmd.numeroGta}` : '',
        cmd.diasCarencia > 0 ? `• *Carência:* ${cmd.diasCarencia} dia(s) (descartar leite fora do tanque)` : '',
        ev.dataLiberacao ? `• *Liberação prevista:* ${ev.dataLiberacao.split('-').reverse().join('/')}` : '',
        `⏰ Vou monitorar o prazo no seu radar diário automático.`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'resumo_rebanho') {
    const rr = dados.resumoRebanho;
    if (rr.totalRegistros === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🐄 *Controle de Rebanho & Animais*`,
          `Você ainda não tem animais ou lotes cadastrados.`,
          `Pode começar mandando direto aqui no WhatsApp:`,
          `• _"Cadastrei vaca Mimosa brinco 104 holandesa 580 kg"_`,
          `• _"Cadastrar 25 bois nelore engorda peso 380 kg"_`,
          `• _"Pesei brinco 104 deu 610 kg"_`,
        ].join('\n')
      );
      return true;
    }

    await params.enviarMensagem(
      params.sendJid,
      [
        `🐄 *Inventário Vivo do Rebanho (${rr.totalCabecasAtivas} cabeças ativas)*`,
        rr.totalVacasLactacao > 0 ? `• *Vacas em lactação:* ${rr.totalVacasLactacao}` : '',
        rr.totalVacasSecas > 0 ? `• *Vacas secas / pré-parto:* ${rr.totalVacasSecas}` : '',
        rr.totalNovilhas > 0 ? `• *Novilhas:* ${rr.totalNovilhas}` : '',
        rr.totalBezerros > 0 ? `• *Bezerros / Crias:* ${rr.totalBezerros}` : '',
        rr.totalBoisEngorda > 0 ? `• *Bois de engorda:* ${rr.totalBoisEngorda}` : '',
        rr.totalTouros > 0 ? `• *Touros:* ${rr.totalTouros}` : '',
        rr.pesoVivoTotalKg > 0
          ? `• *Peso vivo total:* ${rr.pesoVivoTotalKg.toLocaleString('pt-BR')} kg (~*${rr.totalArrobasEstimadas.toLocaleString('pt-BR')} @*) | Média ${rr.pesoMedioKg} kg/cab.`
          : '',
        rr.gmdMedioRebanho > 0 ? `• *GMD médio nas pesagens:* *${rr.gmdMedioRebanho} kg/dia*` : '',
        rr.valorPatrimonioEstimado > 0
          ? `• *Valor estimado do rebanho:* ${formatarMoedaAgro(rr.valorPatrimonioEstimado)}`
          : '',
        rr.carenciasAtivas > 0
          ? `💉 *Atenção IN MAPA 77:* ${rr.carenciasAtivas} animal(is) em carência de antibiótico.`
          : '',
        rr.secagensProximas15d.length > 0
          ? `🐄 *Secagens próximas:* ${rr.secagensProximas15d
              .slice(0, 3)
              .map((a) => `${a.nome || a.brinco} (${a.dataSecagemPrevista.split('-').reverse().join('/')})`)
              .join(', ')}`
          : '',
        rr.partosProximos30d.length > 0
          ? `🍼 *Partos nos próximos 30d:* ${rr.partosProximos30d
              .slice(0, 3)
              .map((a) => `${a.nome || a.brinco} (${a.dataPartoPrevisto.split('-').reverse().join('/')})`)
              .join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'cadastro_animal') {
    const loteAlvo =
      dados.safras.find((s) => ehAtividadeLeite(s.culturaOuAtividade)) || dados.safras[0] || null;
    await cadastrarAnimalRebanho({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.cleanPhone,
      propriedadeId: loteAlvo?.propriedadeId || dados.propriedades[0]?.id || '',
      safraId: loteAlvo?.id || '',
      brinco: cmd.brinco,
      nome: cmd.nome,
      especie: cmd.especie,
      categoria: cmd.categoria,
      raca: cmd.raca,
      sexo: cmd.sexo,
      quantidadeCabecas: cmd.quantidadeCabecas,
      pesoAtualKg: cmd.pesoKg,
      maeBrinco: cmd.maeBrinco,
      sisbov: cmd.sisbov,
      dataNascimento: cmd.dataNascimento || (cmd.ehNascimento ? hojeBrasiliaAgro() : ''),
      pastoOuLote: cmd.pastoOuLote,
      valorAquisicao: cmd.valorAquisicao,
      observacoes: cmd.texto,
      registrarCusteioLcdpr: !cmd.ehNascimento && cmd.valorAquisicao > 0,
    });
    const ar = cmd.pesoKg > 0 ? calcularArrobasGado(cmd.pesoKg) : 0;
    await params.enviarMensagem(
      params.sendJid,
      [
        cmd.ehNascimento ? `🍼 *Nascimento registrado no Rebanho!*` : `🐄 *Animal / Lote cadastrado no Rebanho!*`,
        `• *Identificação:* ${cmd.brinco ? `#${cmd.brinco} · ` : ''}${cmd.nome}`,
        `• *Categoria:* ${cmd.categoria.replace(/_/g, ' ')} (${cmd.sexo}) · *Qtde:* ${cmd.quantidadeCabecas} cab.${
          cmd.raca ? ` · ${cmd.raca}` : ''
        }`,
        cmd.sisbov ? `• *SISBOV:* ${cmd.sisbov}` : '',
        cmd.maeBrinco ? `• *Mãe:* ${cmd.maeBrinco}` : '',
        cmd.pesoKg > 0 ? `• *Peso:* ${cmd.pesoKg} kg (~${ar} @)` : '',
        cmd.valorAquisicao > 0 ? `• *Valor registrado:* ${formatarMoedaAgro(cmd.valorAquisicao)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'pesagem_animal') {
    const pRes = await registrarPesagemAnimal({
      ownerKey: params.ownerKey,
      allKeys: params.allKeys,
      userId: params.userId,
      identificacao: cmd.identificacao,
      pesoKg: cmd.pesoKg,
      observacao: cmd.texto,
    });
    await params.enviarMensagem(
      params.sendJid,
      [
        `⚖️ *Pesagem registrada!*`,
        `• *Animal/Lote:* ${pRes.identificacao}`,
        `• *Peso atual:* *${pRes.pesoKg} kg* (~${pRes.arrobasEst} @ carcaça est.)`,
        pRes.ganhoDesdeUltimaKg !== 0
          ? `• *Evolução:* ${pRes.ganhoDesdeUltimaKg > 0 ? '+' : ''}${pRes.ganhoDesdeUltimaKg} kg · *GMD: ${pRes.gmdKgDia} kg/dia*`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'prenhez_animal') {
    const gRes = await registrarPrenhezAnimal({
      ownerKey: params.ownerKey,
      allKeys: params.allKeys,
      userId: params.userId,
      identificacao: cmd.identificacao,
      dataCobertura: cmd.dataCobertura,
      paiOuTouro: cmd.paiOuTouro,
    });
    await params.enviarMensagem(
      params.sendJid,
      [
        `🤰 *Prenhez / Inseminação registrada no Rebanho!*`,
        `• *Matriz:* ${gRes.identificacao}`,
        `• *Data base:* ${gRes.dataCobertura.split('-').reverse().join('/')}`,
        `• *Secagem ideal (-60d):* *${gRes.dataSecagemIdeal.split('-').reverse().join('/')}*`,
        `• *Parto previsto (+283d):* *${gRes.dataPartoPrevisto.split('-').reverse().join('/')}*`,
        `⏰ Vou te lembrar automaticamente perto da secagem e do parto.`,
      ].join('\n')
    );
    return true;
  }

  if (cmd.kind === 'baixa_animal') {
    const bRes = await darBaixaAnimalRebanho({
      ownerKey: params.ownerKey,
      allKeys: params.allKeys,
      userId: params.userId,
      phone: params.cleanPhone,
      identificacao: cmd.identificacao,
      situacao: cmd.situacao,
      quantidadeBaixa: cmd.quantidadeBaixa,
      valorVenda: cmd.valorVenda,
      numeroGta: cmd.numeroGta,
      observacao: cmd.texto,
    });
    await params.enviarMensagem(
      params.sendJid,
      [
        `📋 *Baixa no Rebanho registrada!*`,
        `• *Animal/Lote:* ${bRes.identificacao} (${bRes.quantidadeBaixa} cab.)`,
        `• *Motivo/Situação:* ${bRes.situacao.toUpperCase()}`,
        cmd.numeroGta ? `• *GTA nº:* ${cmd.numeroGta} (Lei 12.097/2010)` : '',
        bRes.valorVenda > 0
          ? `• *Receita lançada no LCDPR:* ${formatarMoedaAgro(bRes.valorVenda)}`
          : '',
        (bRes.situacao === 'vendido' || bRes.situacao === 'abatido') && !cmd.numeroGta
          ? `⚠️ *Lei 12.097/2010:* lembre de vincular o nº da *GTA* e NF-e.`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'editar_animal_rebanho') {
    const alvo = encontrarAnimalNoRebanho(cmd.identificacao, dados.animais);
    if (!alvo) {
      await params.enviarMensagem(
        params.sendJid,
        `🐄 Não encontrei nenhum animal ou lote com identificação *"${cmd.identificacao}"* no rebanho.`
      );
      return true;
    }
    const novaSit = cmd.novaSituacao || alvo.situacao;
    const novoSisbov = cmd.sisbov ?? alvo.sisbov;
    const novoPasto = cmd.pastoOuLote ?? alvo.pastoOuLote;
    const novaNasc = cmd.dataNascimento ?? alvo.dataNascimento;
    const novoTouro = cmd.paiOuTouro ?? alvo.paiOuTouro;
    const novaCat =
      cmd.novaSituacao === 'secagem'
        ? 'vaca_seca'
        : cmd.novaSituacao === 'ativo' && alvo.categoria === 'vaca_seca'
        ? 'vaca_lactacao'
        : alvo.categoria;

    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_agro_animais
       SET situacao = $2, categoria = $3, sisbov = $4, pasto_ou_lote = $5, data_nascimento = $6, pai_ou_touro = $7, data_situacao = $8, updated_at = NOW()
       WHERE id = $1`,
      alvo.id,
      novaSit,
      novaCat,
      novoSisbov,
      novoPasto,
      novaNasc,
      novoTouro,
      hojeBrasiliaAgro()
    );

    if (cmd.novaSituacao === 'secagem') {
      await registrarEventoRebanho({
        ownerKey: params.ownerKey,
        userId: params.userId,
        propriedadeId: alvo.propriedadeId,
        safraId: alvo.safraId,
        identificacaoAnimal: `${alvo.brinco ? `#${alvo.brinco} ` : ''}${alvo.nome}`.trim(),
        tipoEvento: 'secagem',
        observacao: cmd.texto,
      });
    }

    await params.enviarMensagem(
      params.sendJid,
      [
        `🐄 *Ficha do animal atualizada!*`,
        `• *Animal:* ${alvo.brinco ? `#${alvo.brinco} ` : ''}${alvo.nome}`,
        `• *Situação:* ${novaSit.toUpperCase()} (${novaCat.replace(/_/g, ' ')})`,
        novoSisbov ? `• *SISBOV:* ${novoSisbov}` : '',
        novoPasto ? `• *Pasto/Piquete:* ${novoPasto}` : '',
        novaNasc ? `• *Nascimento:* ${novaNasc.split('-').reverse().join('/')}` : '',
        novoTouro ? `• *Pai/Touro:* ${novoTouro}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'acao_agro_registro') {
    const alvoNorm = normalizarTextoAgro(cmd.alvoTexto);

    if (cmd.acao === 'entrega_barter') {
      const abertos = dados.contratosBarter.filter((b) => b.status !== 'quitado' && b.status !== 'cancelado');
      const contrato =
        abertos.find((b) => alvoNorm && normalizarTextoAgro(`${b.contraparte} ${b.produtoRecebido}`).includes(alvoNorm)) ||
        abertos[0];
      if (!contrato) {
        await params.enviarMensagem(params.sendJid, `🤝 Não encontrei contrato de Barter em aberto para dar baixa.`);
        return true;
      }
      const addSc = cmd.quantidade && cmd.quantidade > 0 ? cmd.quantidade : Math.max(0, contrato.sacasComprometidas - contrato.sacasEntregues);
      const novoTotal = Math.round((contrato.sacasEntregues + addSc) * 100) / 100;
      const novoStatus = novoTotal >= contrato.sacasComprometidas ? 'quitado' : 'parcial';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_barter SET sacas_entregues = $2, status = $3 WHERE id = $1`,
        contrato.id,
        novoTotal,
        novoStatus
      );
      await params.enviarMensagem(
        params.sendJid,
        `🤝 *Entrega de Barter registrada!* ${contrato.contraparte}: +${addSc} sc → *${novoTotal}/${contrato.sacasComprometidas} sc* (${novoStatus.toUpperCase()}).`
      );
      return true;
    }

    if (cmd.acao === 'quitar_credito') {
      const ativos = dados.creditosRurais.filter((c) => c.status !== 'quitado');
      const cred =
        ativos.find((c) => normalizarTextoAgro(`${c.linhaCredito} ${c.banco}`).split(' ').some((w) => w.length > 2 && alvoNorm.includes(w))) ||
        ativos[0];
      if (!cred) {
        await params.enviarMensagem(params.sendJid, `🏦 Não há contratos de Crédito Rural ativos para atualizar.`);
        return true;
      }
      const parcelasAdd = cmd.quantidade || 1;
      const novasPagas = Math.min(cred.parcelasTotal, cred.parcelasPagas + parcelasAdd);
      const quitado = novasPagas >= cred.parcelasTotal;
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_credito SET parcelas_pagas = $2, status = $3 WHERE id = $1`,
        cred.id,
        novasPagas,
        quitado ? 'quitado' : 'ativo'
      );
      await params.enviarMensagem(
        params.sendJid,
        `🏦 *Crédito Rural atualizado!* *${cred.linhaCredito}* (${cred.banco}): ${novasPagas}/${cred.parcelasTotal} parcelas pagas · Status: *${
          quitado ? 'QUITADO ✅' : 'ATIVO'
        }*.`
      );
      return true;
    }

    if (cmd.acao === 'liberar_carencia') {
      const ativos = dados.eventosRebanho.filter((e) => e.status === 'ativo' && e.tipoEvento === 'antibiotico_carencia');
      const ev =
        ativos.find((e) => normalizarTextoAgro(e.identificacaoAnimal).includes(alvoNorm) || alvoNorm.includes(normalizarTextoAgro(e.identificacaoAnimal))) ||
        ativos[0];
      if (!ev) {
        await params.enviarMensagem(params.sendJid, `💉 Não encontrei nenhuma carência de antibiótico ativa no momento.`);
        return true;
      }
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_rebanho_eventos SET status = 'concluido' WHERE id = $1`,
        ev.id
      );
      await params.enviarMensagem(
        params.sendJid,
        `✅ *Carência liberada!* *${ev.identificacaoAnimal}* marcada como liberada (leite liberado conforme IN MAPA nº 77/2018).`
      );
      return true;
    }

    if (cmd.acao === 'completar_fiscal_lancamento') {
      const ult = dados.lancamentos[0];
      if (!ult) {
        await params.enviarMensagem(params.sendJid, `📘 Ainda não há lançamentos agro para complementar.`);
        return true;
      }
      const novoCpfCnpj = cmd.cpfCnpj || ult.cpfCnpjContraparte;
      const novoDoc = cmd.numeroDoc || ult.numeroDoc;
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_lancamentos SET cpf_cnpj_contraparte = $2, numero_doc = $3 WHERE id = $1`,
        ult.id,
        novoCpfCnpj,
        novoDoc
      );
      await params.enviarMensagem(
        params.sendJid,
        `📘 *Dados fiscais LCDPR completados no último lançamento!*\n• *Descrição:* ${ult.descricao}\n• *NF/Doc:* ${
          novoDoc || '—'
        } | *CPF/CNPJ:* ${novoCpfCnpj || '—'}`
      );
      return true;
    }

    // excluir_registro
    const tabelaMap: Record<string, string> = {
      lancamento: 'financas_pessoais_agro_lancamentos',
      animal: 'financas_pessoais_agro_animais',
      pesagem: 'financas_pessoais_agro_pesagens',
      leite: 'financas_pessoais_agro_leite',
      barter: 'financas_pessoais_agro_barter',
      safra: 'financas_pessoais_agro_safras',
      propriedade: 'financas_pessoais_agro_propriedades',
      credito: 'financas_pessoais_agro_credito',
      conta: 'financas_pessoais_agro_contas',
      evento_rebanho: 'financas_pessoais_agro_rebanho_eventos',
    };
    const tipoTab = cmd.tabelaAlvo || 'lancamento';
    let idExcluir = '';
    let descExcluir = '';

    if (tipoTab === 'animal') {
      const matchAn =
        (alvoNorm && alvoNorm !== 'ultimo' ? encontrarAnimalNoRebanho(cmd.alvoTexto, dados.animais) : null) ||
        dados.animais[0];
      idExcluir = matchAn?.id || '';
      descExcluir = matchAn ? `${matchAn.brinco ? `#${matchAn.brinco} ` : ''}${matchAn.nome}` : '';
    } else if (tipoTab === 'pesagem') {
      idExcluir = dados.pesagens[0]?.id || '';
      descExcluir = dados.pesagens[0] ? `${dados.pesagens[0].identificacaoAnimal} (${dados.pesagens[0].pesoKg} kg)` : '';
    } else if (tipoTab === 'leite') {
      idExcluir = dados.producaoLeite[0]?.id || '';
      descExcluir = dados.producaoLeite[0] ? `${dados.producaoLeite[0].data} (${dados.producaoLeite[0].litros} L)` : '';
    } else if (tipoTab === 'barter') {
      const m = dados.contratosBarter.find((b) => alvoNorm !== 'ultimo' && normalizarTextoAgro(b.contraparte).includes(alvoNorm)) || dados.contratosBarter[0];
      idExcluir = m?.id || '';
      descExcluir = m ? `Barter ${m.contraparte}` : '';
    } else if (tipoTab === 'safra') {
      const m = (alvoNorm !== 'ultimo' ? encontrarSafraPorTexto(cmd.alvoTexto, dados.safras) : null) || dados.safras[0];
      idExcluir = m?.id || '';
      descExcluir = m?.nome || '';
    } else if (tipoTab === 'propriedade') {
      const m = dados.propriedades.find((p) => alvoNorm !== 'ultimo' && normalizarTextoAgro(p.nome).includes(alvoNorm)) || dados.propriedades[0];
      idExcluir = m?.id || '';
      descExcluir = m?.nome || '';
    } else if (tipoTab === 'credito') {
      idExcluir = dados.creditosRurais[0]?.id || '';
      descExcluir = dados.creditosRurais[0] ? `${dados.creditosRurais[0].linhaCredito} (${dados.creditosRurais[0].banco})` : '';
    } else if (tipoTab === 'conta') {
      idExcluir = dados.contasBancarias[0]?.id || '';
      descExcluir = dados.contasBancarias[0] ? `${dados.contasBancarias[0].bancoNome} ${dados.contasBancarias[0].numeroConta}` : '';
    } else if (tipoTab === 'evento_rebanho') {
      idExcluir = dados.eventosRebanho[0]?.id || '';
      descExcluir = dados.eventosRebanho[0]?.identificacaoAnimal || '';
    } else {
      idExcluir = dados.lancamentos[0]?.id || '';
      descExcluir = dados.lancamentos[0] ? `${dados.lancamentos[0].descricao} (${formatarMoedaAgro(dados.lancamentos[0].valorTotal)})` : '';
    }

    if (!idExcluir) {
      await params.enviarMensagem(params.sendJid, `🗑️ Não encontrei nenhum registro de *${tipoTab}* para excluir.`);
      return true;
    }

    await db.$executeRawUnsafe(
      `DELETE FROM ${tabelaMap[tipoTab]} WHERE id = $1 AND owner_key = ANY($2)`,
      idExcluir,
      params.allKeys
    );
    await params.enviarMensagem(
      params.sendJid,
      `🗑️ *Registro excluído com sucesso!* (${tipoTab}: ${descExcluir})`
    );
    return true;
  }

  if (cmd.kind === 'clima_agro') {
    const prop = dados.propriedades[0];
    const clima = await consultarClimaPulverizacaoFazenda({
      municipio: prop?.municipio || 'Francisco Beltrao',
      uf: prop?.uf || 'PR',
    });
    await params.enviarMensagem(
      params.sendJid,
      [
        `🌦️ *Janela Climática & Pulverização (NR-31)*`,
        `• *Região:* ${clima.municipio} _(${clima.fonte})_`,
        clima.temperaturaC > 0 || clima.ventoKmh > 0
          ? `• *Condições agora:* ${clima.temperaturaC}°C | UR ${clima.umidadePct}% | Vento ${clima.ventoKmh} km/h | Chuva (6h): ${clima.probChuvaPct}%`
          : '',
        clima.recomendacao,
        !prop?.municipio
          ? `_Dica: cadastre o município da sua fazenda na aba Propriedades & Safras para previsão exata da região._`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'credito_rural') {
    if (cmd.operacao === 'consulta') {
      if (dados.creditosRurais.length === 0) {
        await params.enviarMensagem(
          params.sendJid,
          [
            `🏦 *Crédito Rural / Plano Safra (PRONAF & PRONAMP)*`,
            `Você ainda não tem cédulas de crédito rural cadastradas.`,
            `Para lançar, mande por exemplo:`,
            `• _"Custeio Pronaf Banco do Brasil 120.000 juros 6% vence 15/10/2027"_`,
          ].join('\n')
        );
        return true;
      }
      const rc = dados.resumoCredito;
      await params.enviarMensagem(
        params.sendJid,
        [
          `🏦 *Resumo Crédito Rural & Plano Safra*`,
          `• *Contratos ativos:* ${rc.totalContratosAtivos} | *Saldo devedor est.:* ${formatarMoedaAgro(rc.saldoDevedorEstimado)}`,
          `• *Juros anuais est.:* ${formatarMoedaAgro(rc.jurosAnualEstimado)}`,
          ...dados.creditosRurais
            .filter((c) => c.status !== 'quitado')
            .slice(0, 5)
            .map(
              (c) =>
                `• *${c.linhaCredito}* (${c.banco}): ${formatarMoedaAgro(c.valorPrincipal)}${
                  c.taxaJurosAa > 0 ? ` · ${c.taxaJurosAa}% a.a.` : ''
                }${c.dataVencimento ? ` · vence ${c.dataVencimento.split('-').reverse().join('/')}` : ''}`
            ),
          `⚖️ _${rc.notaLegalLcdpr}_`,
        ].join('\n')
      );
      return true;
    }

    const safraAlvo =
      encontrarSafraPorTexto(cmd.texto, dados.safras) || dados.safras.find((s) => s.status === 'ativa') || null;
    await registrarCreditoRural({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.cleanPhone,
      propriedadeId: safraAlvo?.propriedadeId || dados.propriedades[0]?.id || '',
      safraId: safraAlvo?.id || '',
      banco: cmd.banco,
      linhaCredito: cmd.linhaCredito,
      finalidade: cmd.finalidade,
      valorPrincipal: cmd.valorPrincipal,
      taxaJurosAa: cmd.taxaJurosAa,
      dataVencimento: cmd.dataVencimento,
    });
    await params.enviarMensagem(
      params.sendJid,
      [
        `🏦 *Crédito Rural / Plano Safra registrado!*`,
        `• *Linha:* ${cmd.linhaCredito} (${cmd.finalidade}) | *Banco:* ${cmd.banco}`,
        `• *Valor contratado:* ${formatarMoedaAgro(cmd.valorPrincipal)}${cmd.taxaJurosAa > 0 ? ` (${cmd.taxaJurosAa}% a.a.)` : ''}`,
        cmd.dataVencimento ? `• *Vencimento agendado no Contas a Pagar:* ${cmd.dataVencimento.split('-').reverse().join('/')}` : '',
        `⚖️ _Lei 8.023/90: a tomada do empréstimo não altera seu resultado do LCDPR; lance normalmente as NFs dos insumos comprados e os juros quando pagos._`,
      ]
        .filter(Boolean)
        .join('\n')
    );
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

    const hojeStr = hojeBrasiliaAgro();
    const carenciasAtivas = dados.eventosRebanho.filter(
      (ev) => ev.status === 'ativo' && ev.tipoEvento === 'antibiotico_carencia' && (!ev.dataLiberacao || ev.dataLiberacao >= hojeStr)
    );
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
      carenciasAtivas.length > 0
        ? `💉 *Vacas em carência (IN 77 — descartar leite):* ${carenciasAtivas
            .map((c) => `${c.identificacaoAnimal}${c.dataLiberacao ? ` (até ${c.dataLiberacao.split('-').reverse().join('/')})` : ''}`)
            .join(', ')}`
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

    const vacasRebanhoAuto =
      cmd.vacasLactacao > 0
        ? cmd.vacasLactacao
        : !cmd.ehEntrega && dados.resumoRebanho.totalVacasLactacao > 0
        ? dados.resumoRebanho.totalVacasLactacao
        : 0;
    const veioDoRebanho = cmd.vacasLactacao === 0 && vacasRebanhoAuto > 0;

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
      vacasLactacao: vacasRebanhoAuto,
      precoLitro: cmd.precoLitro,
      valorVenda: cmd.valorVenda,
      laticinio: cmd.laticinio,
      observacao: cmd.texto,
      comprovanteData: mediaData,
      comprovanteNome: mediaNome,
      origem: 'whatsapp_leite',
    });

    const mediaVaca =
      vacasRebanhoAuto > 0 ? Math.round((cmd.litros / vacasRebanhoAuto) * 10) / 10 : 0;
    const rl = dados.resumoLeite;
    const totalMesAtualizado =
      !cmd.ehEntrega ? Math.round((rl.litrosOrdenhaMes + cmd.litros) * 10) / 10 : rl.litrosOrdenhaMes;
    const funruralLeite = res.valorVenda > 0 ? calcularFunruralEstimado({ valorBruto: res.valorVenda }) : null;
    const hojeStrLeite = hojeBrasiliaAgro();
    const carenciasAtivasLeite = dados.eventosRebanho.filter(
      (ev) => ev.status === 'ativo' && ev.tipoEvento === 'antibiotico_carencia' && (!ev.dataLiberacao || ev.dataLiberacao >= hojeStrLeite)
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        cmd.ehEntrega ? `🚛 *Entrega de Leite registrada!*` : `🥛 *Ordenha registrada!*`,
        `• *Volume:* ${cmd.litros.toLocaleString('pt-BR')} litros`,
        vacasRebanhoAuto > 0
          ? `• *Vacas em lactação:* ${vacasRebanhoAuto}${veioDoRebanho ? ' _(do rebanho)_' : ''} (*${mediaVaca} L/vaca*)`
          : '',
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
        carenciasAtivasLeite.length > 0
          ? `💉 *ATENÇÃO IN MAPA 77 — DESCARTE O LEITE DE:* ${carenciasAtivasLeite
              .map((c) => `${c.identificacaoAnimal}${c.dataLiberacao ? ` (até ${c.dataLiberacao.split('-').reverse().join('/')})` : ''}`)
              .join(', ')} (não misturar no tanque!).`
          : '',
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
    const bx = resPasso.baixaEstoque;
    const avisosLegaisCampo = avaliarConformidadeCampoPorTexto(cmd.texto);
    await params.enviarMensagem(
      params.sendJid,
      [
        `🚜 *Diário de Campo & Plantio atualizado!*`,
        `• *Safra:* ${safraAlvo.nome}`,
        et ? `• *Etapa:* ${et.ordem}. ${et.nome} → ${et.status === 'concluida' ? '✅ Concluída (100%)' : `🟡 Em andamento (${et.progressoPct}%)`}` : '',
        cmd.areaHa > 0 ? `• *Área informada:* ${cmd.areaHa} ha` : '',
        bx
          ? `📦 *Baixa automática no estoque:* -${bx.quantidadeBaixa} ${bx.unidade} de *${bx.nomeItem}* (saldo: ${bx.novoSaldo} ${bx.unidade}${
              bx.custoApropriado > 0 ? ` · custo apropriado ${formatarMoedaAgro(bx.custoApropriado)}` : ''
            })`
          : '',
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

  const propAlvo = dados.propriedades.find((p) => p.id === safraAlvo?.propriedadeId) || dados.propriedades[0];
  const regFunrural = propAlvo?.regimeFunrural || dados.configFiscal.regimeFunruralPadrao || 'pf_comercializacao_1_5';
  const funruralVenda =
    tipo === 'receita' ? calcularFunruralEstimado({ valorBruto: cmd.valorTotal, modalidade: regFunrural }) : null;
  const avisosLegaisLanc = avaliarConformidadeCampoPorTexto(cmd.texto);

  await params.enviarMensagem(
    params.sendJid,
    [
      tipo === 'receita' ? `🌾 *Receita Rural registrada no Agro!*` : `🚜 *Custeio / Gasto Agro lançado!*`,
      `• *Valor bruto:* ${formatarMoedaAgro(cmd.valorTotal)}${cmd.quantidade > 0 ? ` (${cmd.quantidade} ${cmd.unidade})` : ''}`,
      funruralVenda
        ? `• *Funrural est. (${funruralVenda.aliquotaPct}%):* ${formatarMoedaAgro(funruralVenda.valorRetencao)} | *Líquido est.:* ${formatarMoedaAgro(funruralVenda.valorLiquidoEstimado)}`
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
