// ============================================================
// PRIVILEGE LÉO — CONTROLE FINANCEIRO AGRO & LCDPR (POSTGRESQL + WHATSAPP)
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import {
  calcularResumoAgro,
  encontrarSafraPorTexto,
  formatarMoedaAgro,
  inferirCategoriaELcdprAgro,
  interpretarComandoAgroTexto,
  normalizarTextoAgro,
  simularMargemSafra,
  type BarterAgroItem,
  type EstoqueAgroItem,
  type LancamentoAgroItem,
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

  tabelasAgroGarantidas = true;
}

function hojeBrasiliaAgro(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export async function carregarDadosAgro(allKeys: string[], anoFiscal?: string) {
  await ensureFinancasAgroTables();
  const keys = allKeys.length > 0 ? allKeys : ['__none__'];

  const [propRows, safraRows, lancRows, estRows, barterRows] = await Promise.all([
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

  const resumo = calcularResumoAgro({
    propriedades,
    safras,
    lancamentos,
    estoques,
    contratosBarter,
    anoFiscal,
  });

  return { propriedades, safras, lancamentos, estoques, contratosBarter, resumo };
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
      const melhorTxt =
        lcd.regimeMaisVantajoso === 'livro_caixa_real'
          ? `✅ *Livro Caixa Real* está mais vantajoso que os 20% presumidos.`
          : lcd.regimeMaisVantajoso === 'presumido_20_porcento'
          ? `💡 *Presunção de 20% da receita bruta* está menor que o resultado real hoje.`
          : `📘 Ainda sem receitas rurais lançadas em ${lcd.ano}.`;

      await params.enviarMensagem(
        params.sendJid,
        [
          `📘 *Prévia LCDPR / IR Rural (${lcd.ano})*`,
          `• *Receita Rural Tributável:* ${formatarMoedaAgro(lcd.receitaBruta)}`,
          `• *Despesas + Investimentos Dedutíveis:* ${formatarMoedaAgro(lcd.despesaDedutivel)}`,
          `• *Resultado Real (Livro Caixa):* ${formatarMoedaAgro(lcd.resultadoReal)}`,
          `• *Base Presumida (20% sobre receita):* ${formatarMoedaAgro(lcd.basePresumida20Pct)}`,
          `• *Notas/Comprovantes vinculados:* ${lcd.notasAnexadas}`,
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

  await params.enviarMensagem(
    params.sendJid,
    [
      tipo === 'receita' ? `🌾 *Receita Rural registrada no Agro!*` : `🚜 *Custeio / Gasto Agro lançado!*`,
      `• *Valor:* ${formatarMoedaAgro(cmd.valorTotal)}${cmd.quantidade > 0 ? ` (${cmd.quantidade} ${cmd.unidade})` : ''}`,
      `• *Categoria:* ${categoria}`,
      `• *Classificação LCDPR:* ${
        classificacaoLcdpr === 'receita_rural'
          ? 'Receita Tributável LCDPR'
          : classificacaoLcdpr === 'investimento_dedutivel'
          ? 'Investimento Dedutível LCDPR'
          : 'Custeio Dedutível LCDPR'
      }`,
      safraAlvo ? `• *Safra:* ${safraAlvo.nome}` : '',
      cmd.numeroDoc ? `• *Documento Fiscal:* NF ${cmd.numeroDoc}` : '',
      mediaData ? `📎 *Nota/Comprovante arquivado para o contador (LCDPR)!*` : '',
    ]
      .filter(Boolean)
      .join('\n')
  );

  return true;
}
