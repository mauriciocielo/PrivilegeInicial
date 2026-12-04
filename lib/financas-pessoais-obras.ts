// ============================================================
// PRIVILEGE LÉO — CONTROLE DE OBRAS, FORNECEDORES & COTAÇÕES
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { encontrarSessaoAdminPorNumero } from './nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from './baileys-manager';
import {
  ETAPAS_PADRAO_OBRA,
  calcularResumoObra,
  compararPropostasCotacao,
  encontrarObraPorTexto,
  formatarMoedaBr,
  formatarTelefoneWhatsApp,
  gerarLinkWaMe,
  inferirEtapaETipoGastoObra,
  interpretarComandoObrasTexto,
  montarMensagemCotacaoFornecedor,
  normalizarTextoObra,
} from './financas-pessoais-obras-utils';

export * from './financas-pessoais-obras-utils';

let tabelasObrasGarantidas = false;

export async function ensureFinancasObrasTables() {
  if (tabelasObrasGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_obras (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      cliente_nome TEXT NOT NULL DEFAULT '',
      endereco TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'em_andamento',
      orcamento_previsto DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_inicio TEXT NOT NULL DEFAULT '',
      previsao_entrega TEXT NOT NULL DEFAULT '',
      progresso_pct INTEGER NOT NULL DEFAULT 0,
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_obras_owner ON financas_pessoais_obras(owner_key, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_obras_etapas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      obra_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      ordem INTEGER NOT NULL DEFAULT 0,
      orcamento_previsto DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pendente',
      progresso_pct INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_obras_etapas_obra ON financas_pessoais_obras_etapas(obra_id, ordem ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_fornecedores (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Material Básico',
      telefone TEXT NOT NULL DEFAULT '',
      cidade TEXT NOT NULL DEFAULT '',
      contato_nome TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_forn_owner ON financas_pessoais_fornecedores(owner_key, nome ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_cotacoes (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      obra_id TEXT NOT NULL DEFAULT '',
      etapa_id TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Material Básico',
      itens_texto TEXT NOT NULL,
      prazo_desejado TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'enviada',
      fornecedor_aprovado_id TEXT NOT NULL DEFAULT '',
      valor_aprovado DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_cot_owner ON financas_pessoais_cotacoes(owner_key, created_at DESC)`
  );
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_cotacoes ADD COLUMN IF NOT EXISTS valor_orcamento_cliente DOUBLE PRECISION NOT NULL DEFAULT 0`)
    .catch(() => {});

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_cotacoes_propostas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      cotacao_id TEXT NOT NULL,
      fornecedor_id TEXT NOT NULL DEFAULT '',
      fornecedor_nome TEXT NOT NULL,
      fornecedor_telefone TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pendente',
      valor_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      prazo_entrega TEXT NOT NULL DEFAULT '',
      condicao_pagamento TEXT NOT NULL DEFAULT '',
      observacao TEXT NOT NULL DEFAULT '',
      enviado_via TEXT NOT NULL DEFAULT 'manual',
      enviado_em TIMESTAMP,
      respondido_em TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_cot_prop_cot ON financas_pessoais_cotacoes_propostas(cotacao_id, created_at ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_obras_gastos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      obra_id TEXT NOT NULL,
      etapa_id TEXT NOT NULL DEFAULT '',
      lancamento_id TEXT NOT NULL DEFAULT '',
      cotacao_id TEXT NOT NULL DEFAULT '',
      fornecedor_id TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL DEFAULT 'material',
      descricao TEXT NOT NULL,
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      data TEXT NOT NULL,
      forma_pagamento TEXT NOT NULL DEFAULT 'PIX',
      conta_ou_cartao TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pago',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_obras_gastos_obra ON financas_pessoais_obras_gastos(owner_key, obra_id, data DESC)`
  );

  tabelasObrasGarantidas = true;
}

export async function obterNomeConstrutor(params: { userId?: string | null; allKeys: string[] }): Promise<string> {
  try {
    if (params.userId) {
      const a = await db.$queryRawUnsafe<Array<{ nome: string; nome_empresa_pj: string }>>(
        `SELECT nome, nome_empresa_pj FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
        params.userId
      );
      if (a[0]) {
        const emp = String(a[0].nome_empresa_pj || '').trim();
        const nom = String(a[0].nome || '').trim();
        if (emp) return emp;
        if (nom) return nom;
      }
      const u = await db.user.findUnique({ where: { id: params.userId }, select: { name: true } }).catch(() => null);
      if (u?.name) return u.name;
    }
    const phoneKey = params.allKeys.find((k) => k.startsWith('phone:'));
    if (phoneKey) {
      const suf = phoneKey.slice('phone:'.length);
      const a2 = await db.$queryRawUnsafe<Array<{ nome: string; nome_empresa_pj: string }>>(
        `SELECT nome, nome_empresa_pj FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
         LIMIT 1`,
        suf
      );
      if (a2[0]) {
        return String(a2[0].nome_empresa_pj || a2[0].nome || '').trim();
      }
    }
  } catch {
    // fallback silencioso
  }
  return '';
}

export async function criarEtapasPadraoParaObra(params: {
  ownerKey: string;
  obraId: string;
  nomes?: string[];
}): Promise<number> {
  const lista = params.nomes && params.nomes.length > 0 ? params.nomes : [...ETAPAS_PADRAO_OBRA];
  let criadas = 0;
  for (let i = 0; i < lista.length; i++) {
    const nome = String(lista[i] || '').trim().slice(0, 60);
    if (!nome) continue;
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_obras_etapas
        (id, owner_key, obra_id, nome, ordem, orcamento_previsto, status, progresso_pct, created_at)
       VALUES ($1, $2, $3, $4, $5, 0, 'pendente', 0, NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      params.obraId,
      nome,
      i + 1
    );
    criadas++;
  }
  return criadas;
}

export async function registrarGastoObraELancamento(params: {
  ownerKey: string;
  userId?: string | null;
  phone?: string | null;
  obraId: string;
  obraNome: string;
  etapaId?: string | null;
  etapaNome?: string | null;
  fornecedorId?: string | null;
  cotacaoId?: string | null;
  tipo: 'material' | 'mao_de_obra' | 'servico' | 'equipamento' | 'taxa';
  descricao: string;
  valor: number;
  data: string;
  formaPagamento?: string;
  contaOuCartao?: string;
  status?: 'pago' | 'pendente';
  origem?: string;
}): Promise<{ gastoId: string; lancamentoId: string }> {
  await ensureFinancasObrasTables();
  const gastoId = crypto.randomUUID();
  const lancamentoId = crypto.randomUUID();
  const val = Math.round(Math.max(0, Number(params.valor) || 0) * 100) / 100;
  const statusFinal = params.status === 'pendente' ? 'pendente' : 'pago';
  const formaPag = String(params.formaPagamento || 'PIX').trim() || 'PIX';
  const conta = String(params.contaOuCartao || '').trim().slice(0, 60);
  const categoriaLanc =
    params.tipo === 'mao_de_obra'
      ? 'Contas Fixas'
      : params.obraNome
      ? 'Compras'
      : 'Outros';
  const prefixoEtapa = params.etapaNome ? ` · ${params.etapaNome}` : '';
  const descLanc = `[Obra: ${params.obraNome}${prefixoEtapa}] ${params.descricao}`.slice(0, 140);

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_lancamentos
      (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, escopo, created_at)
     VALUES ($1, $2, $3, $4, 'despesa', $5, $6, $7, $8, $9, $10, $11, FALSE, $12, 'pj', NOW())`,
    lancamentoId,
    params.ownerKey,
    params.userId || null,
    params.phone || '',
    val,
    categoriaLanc,
    formaPag,
    conta,
    descLanc,
    params.data,
    statusFinal,
    params.origem || `obra:${params.obraId}`
  );

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_obras_gastos
      (id, owner_key, obra_id, etapa_id, lancamento_id, cotacao_id, fornecedor_id, tipo, descricao, valor, data, forma_pagamento, conta_ou_cartao, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())`,
    gastoId,
    params.ownerKey,
    params.obraId,
    params.etapaId || '',
    lancamentoId,
    params.cotacaoId || '',
    params.fornecedorId || '',
    params.tipo,
    params.descricao.slice(0, 140),
    val,
    params.data,
    formaPag,
    conta,
    statusFinal
  );

  return { gastoId, lancamentoId };
}

export async function enviarMensagemFornecedorWhatsApp(params: {
  telefoneFornecedor: string;
  mensagem: string;
}): Promise<{ enviado: boolean; via: 'baileys' | 'wa_me'; linkWaMe: string; motivo?: string }> {
  const telFormatado = formatarTelefoneWhatsApp(params.telefoneFornecedor);
  const linkWaMe = gerarLinkWaMe(params.telefoneFornecedor, params.mensagem);
  if (!telFormatado) {
    return {
      enviado: false,
      via: 'wa_me',
      linkWaMe: '',
      motivo: 'Telefone do fornecedor inválido (informe DDD + número).',
    };
  }

  try {
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) {
      return {
        enviado: false,
        via: 'wa_me',
        linkWaMe,
        motivo: 'Nenhuma sessão de WhatsApp conectada no servidor agora; use o botão Abrir no WhatsApp.',
      };
    }

    const res = await sendBaileysLiveMessage(telFormatado, params.mensagem, undefined, ownerId);
    if (res?.sent) {
      return { enviado: true, via: 'baileys', linkWaMe };
    }
    return {
      enviado: false,
      via: 'wa_me',
      linkWaMe,
      motivo: res?.error || 'Não foi possível entregar pelo WhatsApp do servidor; use o link wa.me.',
    };
  } catch (err: any) {
    return {
      enviado: false,
      via: 'wa_me',
      linkWaMe,
      motivo: err?.message || 'Erro no envio automático; use o link wa.me.',
    };
  }
}

export async function carregarDadosObras(allKeys: string[]) {
  await ensureFinancasObrasTables();

  const [obrasRaw, etapasRaw, fornecedoresRaw, cotacoesRaw, propostasRaw, gastosRaw] = await Promise.all([
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_obras WHERE owner_key = ANY($1::text[]) ORDER BY CASE WHEN status = 'em_andamento' THEN 0 WHEN status = 'orcamento' THEN 1 ELSE 2 END, created_at DESC`,
      allKeys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_obras_etapas WHERE owner_key = ANY($1::text[]) ORDER BY ordem ASC, created_at ASC`,
      allKeys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_fornecedores WHERE owner_key = ANY($1::text[]) ORDER BY nome ASC`,
      allKeys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_cotacoes WHERE owner_key = ANY($1::text[]) ORDER BY created_at DESC LIMIT 80`,
      allKeys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_cotacoes_propostas WHERE owner_key = ANY($1::text[]) ORDER BY created_at ASC`,
      allKeys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_obras_gastos WHERE owner_key = ANY($1::text[]) ORDER BY data DESC, created_at DESC LIMIT 400`,
      allKeys
    ),
  ]);

  const etapasPorObra = new Map<string, any[]>();
  for (const e of etapasRaw) {
    const oid = String(e.obra_id);
    if (!etapasPorObra.has(oid)) etapasPorObra.set(oid, []);
    etapasPorObra.get(oid)!.push({
      id: String(e.id),
      obraId: oid,
      nome: String(e.nome),
      ordem: Number(e.ordem || 0),
      orcamentoPrevisto: Number(e.orcamento_previsto || 0),
      status: String(e.status || 'pendente'),
      progressoPct: Number(e.progresso_pct || 0),
    });
  }

  const gastos = gastosRaw.map((g) => ({
    id: String(g.id),
    obraId: String(g.obra_id),
    etapaId: String(g.etapa_id || ''),
    lancamentoId: String(g.lancamento_id || ''),
    cotacaoId: String(g.cotacao_id || ''),
    fornecedorId: String(g.fornecedor_id || ''),
    tipo: String(g.tipo || 'material') as 'material' | 'mao_de_obra' | 'servico' | 'equipamento' | 'taxa',
    descricao: String(g.descricao || ''),
    valor: Number(g.valor || 0),
    data: String(g.data || ''),
    formaPagamento: String(g.forma_pagamento || 'PIX'),
    contaOuCartao: String(g.conta_ou_cartao || ''),
    status: String(g.status || 'pago') as 'pago' | 'pendente',
  }));

  const gastosPorObra = new Map<string, typeof gastos>();
  for (const g of gastos) {
    if (!gastosPorObra.has(g.obraId)) gastosPorObra.set(g.obraId, []);
    gastosPorObra.get(g.obraId)!.push(g);
  }

  const obras = obrasRaw.map((o) => {
    const id = String(o.id);
    const etapas = etapasPorObra.get(id) || [];
    const gastosObra = gastosPorObra.get(id) || [];
    const resumo = calcularResumoObra({
      orcamentoPrevisto: Number(o.orcamento_previsto || 0),
      gastos: gastosObra,
      etapas,
    });
    return {
      id,
      nome: String(o.nome),
      clienteNome: String(o.cliente_nome || ''),
      endereco: String(o.endereco || ''),
      status: String(o.status || 'em_andamento') as 'orcamento' | 'em_andamento' | 'pausada' | 'concluida',
      orcamentoPrevisto: Number(o.orcamento_previsto || 0),
      dataInicio: String(o.data_inicio || ''),
      previsaoEntrega: String(o.previsao_entrega || ''),
      progressoPct: Number(o.progresso_pct || 0),
      observacoes: String(o.observacoes || ''),
      etapas,
      resumo,
    };
  });

  const fornecedores = fornecedoresRaw.map((f) => ({
    id: String(f.id),
    nome: String(f.nome),
    categoria: String(f.categoria || 'Material Básico'),
    telefone: String(f.telefone || ''),
    cidade: String(f.cidade || ''),
    contatoNome: String(f.contato_nome || ''),
    observacoes: String(f.observacoes || ''),
  }));

  const propPorCotacao = new Map<string, any[]>();
  for (const p of propostasRaw) {
    const cid = String(p.cotacao_id);
    if (!propPorCotacao.has(cid)) propPorCotacao.set(cid, []);
    propPorCotacao.get(cid)!.push({
      id: String(p.id),
      cotacaoId: cid,
      fornecedorId: String(p.fornecedor_id || ''),
      fornecedorNome: String(p.fornecedor_nome || ''),
      fornecedorTelefone: String(p.fornecedor_telefone || ''),
      status: String(p.status || 'pendente'),
      valorTotal: Number(p.valor_total || 0),
      prazoEntrega: String(p.prazo_entrega || ''),
      condicaoPagamento: String(p.condicao_pagamento || ''),
      observacao: String(p.observacao || ''),
      enviadoVia: String(p.enviado_via || 'manual'),
      enviadoEm: p.enviado_em ? new Date(p.enviado_em).toISOString() : null,
      respondidoEm: p.respondido_em ? new Date(p.respondido_em).toISOString() : null,
    });
  }

  const cotacoes = cotacoesRaw.map((c) => {
    const id = String(c.id);
    const props = propPorCotacao.get(id) || [];
    const comparativo = compararPropostasCotacao(props);
    return {
      id,
      obraId: String(c.obra_id || ''),
      etapaId: String(c.etapa_id || ''),
      titulo: String(c.titulo || ''),
      categoria: String(c.categoria || 'Material Básico'),
      itensTexto: String(c.itens_texto || ''),
      prazoDesejado: String(c.prazo_desejado || ''),
      status: String(c.status || 'enviada'),
      fornecedorAprovadoId: String(c.fornecedor_aprovado_id || ''),
      valorAprovado: Number(c.valor_aprovado || 0),
      valorOrcamentoCliente: Number(c.valor_orcamento_cliente || 0),
      createdAt: c.created_at ? new Date(c.created_at).toISOString() : '',
      comparativo,
    };
  });

  const orcamentoTotalPrevisto = Math.round(obras.reduce((a, o) => a + o.orcamentoPrevisto, 0) * 100) / 100;
  const totalRealizadoPago = Math.round(gastos.filter((g) => g.status === 'pago').reduce((a, g) => a + g.valor, 0) * 100) / 100;
  const totalPendenteObras = Math.round(gastos.filter((g) => g.status === 'pendente').reduce((a, g) => a + g.valor, 0) * 100) / 100;

  return {
    resumoGeral: {
      totalObras: obras.length,
      obrasAtivas: obras.filter((o) => o.status === 'em_andamento').length,
      orcamentoTotalPrevisto,
      totalRealizadoPago,
      totalPendenteObras,
      cotacoesAbertas: cotacoes.filter((c) => !['aprovada', 'cancelada'].includes(c.status)).length,
      totalFornecedores: fornecedores.length,
    },
    obras,
    fornecedores,
    cotacoes,
    gastos,
  };
}

function hojeBrasiliaObra(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export async function processarComandoObrasWhatsApp(params: {
  ownerKey: string;
  allKeys: string[];
  userId?: string | null;
  cleanPhone: string;
  sendJid: string;
  texto: string;
  formaPagamento?: string;
  contaOuCartao?: string;
  enviarMensagem: (jid: string, msg: string) => Promise<any>;
}): Promise<boolean> {
  const texto = String(params.texto || '').trim();
  if (!texto) return false;

  const cmd = interpretarComandoObrasTexto(texto);
  if (!cmd) return false;

  await ensureFinancasObrasTables();

  if (cmd.kind === 'resumo_obra') {
    const dados = await carregarDadosObras(params.allKeys);
    if (dados.obras.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🏗️ *Controle de Obras (Construtor)*`,
          `Você ainda não tem nenhuma obra cadastrada.`,
          ``,
          `Acesse a aba *🏗️ Obras (Construtor)* no seu painel para cadastrar sua primeira obra e seus fornecedores — ou cadastre um fornecedor por aqui mesmo:`,
          `_"Cadastrar fornecedor Construlândia 46999998888 de cimento"_`,
        ].join('\n')
      );
      return true;
    }

    const obraEspecifica = encontrarObraPorTexto(cmd.texto, dados.obras);
    if (obraEspecifica) {
      const r = obraEspecifica.resumo;
      const linhas = [
        `🏗️ *Resumo da Obra: ${obraEspecifica.nome}*`,
        obraEspecifica.clienteNome ? `• *Cliente:* ${obraEspecifica.clienteNome}` : '',
        obraEspecifica.endereco ? `• *Local:* ${obraEspecifica.endereco}` : '',
        `• *Progresso:* ${r.progressoMedioEtapas}%`,
        obraEspecifica.orcamentoPrevisto > 0
          ? `• *Orçamento previsto:* ${formatarMoedaBr(obraEspecifica.orcamentoPrevisto)}`
          : '',
        `• *Total gasto:* ${formatarMoedaBr(r.totalGasto)} (Pago: ${formatarMoedaBr(r.totalPago)} | Pendente: ${formatarMoedaBr(r.totalPendente)})`,
        `• *Materiais:* ${formatarMoedaBr(r.totalMaterial)} | *Mão de obra:* ${formatarMoedaBr(r.totalMaoDeObra)}`,
        obraEspecifica.orcamentoPrevisto > 0
          ? r.estourouOrcamento
            ? `🚨 *Saldo:* Estourado em ${formatarMoedaBr(Math.abs(r.saldoOrcamento))} (${r.percentualConsumido}%)`
            : `${r.alertaOrcamento ? '⚠️' : '✅'} *Saldo disponível:* ${formatarMoedaBr(r.saldoOrcamento)} (${r.percentualConsumido}% usado)`
          : '',
      ].filter(Boolean);

      const etapasComMovimento = obraEspecifica.etapas
        .filter((e) => (r.gastoPorEtapa[e.id] || 0) > 0 || e.progressoPct > 0)
        .slice(0, 5);
      if (etapasComMovimento.length > 0) {
        linhas.push('', `*Principais etapas:*`);
        for (const e of etapasComMovimento) {
          linhas.push(`• ${e.nome}: ${formatarMoedaBr(r.gastoPorEtapa[e.id] || 0)} (${e.progressoPct}%)`);
        }
      }

      await params.enviarMensagem(params.sendJid, linhas.join('\n'));
      return true;
    }

    const linhas = [
      `🏗️ *Suas Obras (${dados.resumoGeral.obrasAtivas} ativa(s) de ${dados.resumoGeral.totalObras})*`,
      `• *Orçamento total:* ${formatarMoedaBr(dados.resumoGeral.orcamentoTotalPrevisto)}`,
      `• *Realizado pago:* ${formatarMoedaBr(dados.resumoGeral.totalRealizadoPago)}`,
      dados.resumoGeral.totalPendenteObras > 0
        ? `• *A pagar:* ${formatarMoedaBr(dados.resumoGeral.totalPendenteObras)}`
        : '',
      `• *Cotações abertas:* ${dados.resumoGeral.cotacoesAbertas} | *Fornecedores:* ${dados.resumoGeral.totalFornecedores}`,
      ``,
    ].filter(Boolean);

    for (const o of dados.obras.slice(0, 6)) {
      const pct = o.orcamentoPrevisto > 0 ? ` (${o.resumo.percentualConsumido}%)` : '';
      linhas.push(
        `• *${o.nome}* — Gasto: ${formatarMoedaBr(o.resumo.totalGasto)}${o.orcamentoPrevisto > 0 ? ` / ${formatarMoedaBr(o.orcamentoPrevisto)}${pct}` : ''}`
      );
    }

    await params.enviarMensagem(params.sendJid, linhas.join('\n'));
    return true;
  }

  if (cmd.kind === 'cadastrar_fornecedor') {
    const id = crypto.randomUUID();
    const telFmt = formatarTelefoneWhatsApp(cmd.telefone) || cmd.telefone;
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_fornecedores
        (id, owner_key, user_id, nome, categoria, telefone, cidade, contato_nome, observacoes, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, '', '', '', NOW(), NOW())`,
      id,
      params.ownerKey,
      params.userId || '',
      cmd.nome,
      cmd.categoria,
      telFmt
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `✅ *Fornecedor cadastrado!*`,
        `• *Nome:* ${cmd.nome}`,
        `• *Categoria:* ${cmd.categoria}`,
        `• *WhatsApp:* ${telFmt || 'Não informado — complete na aba Obras para disparar cotações'}`,
        ``,
        `Agora você já pode pedir cotações dizendo, por exemplo:`,
        `_"Cota 50 sacos de cimento e 5m de areia"_`,
      ].join('\n')
    );
    return true;
  }

  if (cmd.kind === 'pedir_cotacao') {
    const dados = await carregarDadosObras(params.allKeys);
    const obraAlvo =
      encontrarObraPorTexto(cmd.itensTexto, dados.obras) ||
      dados.obras.find((o) => o.status === 'em_andamento') ||
      dados.obras[0] ||
      null;

    const catNorm = normalizarTextoObra(cmd.categoria);
    let fornecedoresAlvo = dados.fornecedores.filter(
      (f) =>
        Boolean(formatarTelefoneWhatsApp(f.telefone)) &&
        (normalizarTextoObra(f.categoria) === catNorm ||
          normalizarTextoObra(f.categoria).includes('material basico') ||
          catNorm.includes('material basico'))
    );
    if (fornecedoresAlvo.length === 0) {
      fornecedoresAlvo = dados.fornecedores.filter((f) => Boolean(formatarTelefoneWhatsApp(f.telefone)));
    }
    fornecedoresAlvo = fornecedoresAlvo.slice(0, 5);

    const nomeConstrutor = await obterNomeConstrutor({ userId: params.userId, allKeys: params.allKeys });
    const cotacaoId = crypto.randomUUID();
    const titulo = `${cmd.categoria}${obraAlvo ? ` — ${obraAlvo.nome}` : ''}`.slice(0, 120);

    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_cotacoes
        (id, owner_key, user_id, obra_id, etapa_id, titulo, categoria, itens_texto, prazo_desejado, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, '', $5, $6, $7, '', $8, NOW(), NOW())`,
      cotacaoId,
      params.ownerKey,
      params.userId || '',
      obraAlvo?.id || '',
      titulo,
      cmd.categoria,
      cmd.itensTexto,
      fornecedoresAlvo.length > 0 ? 'enviada' : 'rascunho'
    );

    if (fornecedoresAlvo.length === 0) {
      const msgModelo = montarMensagemCotacaoFornecedor({
        construtorNome: nomeConstrutor,
        obraNome: obraAlvo?.nome,
        endereco: obraAlvo?.endereco,
        itensTexto: cmd.itensTexto,
      });
      await params.enviarMensagem(
        params.sendJid,
        [
          `📋 *Cotação salva no painel!*`,
          obraAlvo ? `• *Obra:* ${obraAlvo.nome}` : '',
          `• *Itens:* ${cmd.itensTexto}`,
          ``,
          `Você ainda não tem fornecedores com WhatsApp cadastrado. Cadastre um por aqui:`,
          `_"Cadastrar fornecedor Depósito Central 46999998888 de material básico"_`,
          ``,
          `Ou encaminhe esta mensagem pronta para o seu fornecedor:`,
          `---`,
          msgModelo,
        ]
          .filter(Boolean)
          .join('\n')
      );
      return true;
    }

    let enviadosDireto = 0;
    const linksManual: string[] = [];
    const nomesEnviados: string[] = [];

    for (const f of fornecedoresAlvo) {
      const mensagem = montarMensagemCotacaoFornecedor({
        fornecedorNome: f.nome,
        construtorNome: nomeConstrutor,
        obraNome: obraAlvo?.nome,
        endereco: obraAlvo?.endereco,
        itensTexto: cmd.itensTexto,
      });
      const res = await enviarMensagemFornecedorWhatsApp({
        telefoneFornecedor: f.telefone,
        mensagem,
      });

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_cotacoes_propostas
          (id, owner_key, cotacao_id, fornecedor_id, fornecedor_nome, fornecedor_telefone, status, valor_total, enviado_via, enviado_em, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'pendente', 0, $7, NOW(), NOW())`,
        crypto.randomUUID(),
        params.ownerKey,
        cotacaoId,
        f.id,
        f.nome,
        f.telefone,
        res.enviado ? 'baileys' : 'whatsapp_link'
      );

      if (res.enviado) {
        enviadosDireto++;
        nomesEnviados.push(f.nome);
      } else if (res.linkWaMe) {
        linksManual.push(`• *${f.nome}:* ${res.linkWaMe}`);
      }
    }

    const resposta = [
      `📩 *Cotação criada (${cmd.categoria})*`,
      obraAlvo ? `• *Obra:* ${obraAlvo.nome}` : '',
      `• *Itens:* ${cmd.itensTexto}`,
      enviadosDireto > 0
        ? `✅ *Enviada automaticamente no WhatsApp* para ${enviadosDireto} fornecedor(es): ${nomesEnviados.join(', ')}`
        : '',
      linksManual.length > 0
        ? `\n📲 *Links 1-clique para enviar direto do seu WhatsApp:*\n${linksManual.join('\n')}`
        : '',
      ``,
      `Quando receber os valores, registre na aba *🏗️ Obras → Cotações* para comparar e aprovar a compra.`,
    ]
      .filter(Boolean)
      .join('\n');

    await params.enviarMensagem(params.sendJid, resposta);
    return true;
  }

  if (cmd.kind === 'gasto_obra') {
    const dados = await carregarDadosObras(params.allKeys);
    if (dados.obras.length === 0) {
      // Sem obras cadastradas: deixa seguir para o lançamento pessoal normal
      return false;
    }

    const ativas = dados.obras.filter((o) => o.status === 'em_andamento');
    const obraAlvo =
      encontrarObraPorTexto(texto, dados.obras) ||
      (ativas.length === 1 ? ativas[0] : dados.obras.length === 1 ? dados.obras[0] : null);

    if (!obraAlvo) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🏗️ Você tem ${dados.obras.length} obras cadastradas. Em qual delas devo lançar *${formatarMoedaBr(cmd.valor)}*?`,
          ...dados.obras.slice(0, 6).map((o) => `• ${o.nome}`),
          ``,
          `_Exemplo: "${texto} na obra ${dados.obras[0].nome}"_`,
        ].join('\n')
      );
      return true;
    }

    const { tipo, etapaSugerida } = inferirEtapaETipoGastoObra(texto);
    const chaveEtapa = normalizarTextoObra(etapaSugerida).split(' ')[0];
    const etapaMatch =
      obraAlvo.etapas.find((e) => normalizarTextoObra(e.nome).includes(chaveEtapa)) || obraAlvo.etapas[0] || null;

    await registrarGastoObraELancamento({
      ownerKey: params.ownerKey,
      userId: params.userId,
      phone: params.cleanPhone,
      obraId: obraAlvo.id,
      obraNome: obraAlvo.nome,
      etapaId: etapaMatch?.id || '',
      etapaNome: etapaMatch?.nome || etapaSugerida,
      tipo,
      descricao: cmd.descricao,
      valor: cmd.valor,
      data: hojeBrasiliaObra(),
      formaPagamento: params.formaPagamento || 'PIX',
      contaOuCartao: params.contaOuCartao || '',
      status: 'pago',
      origem: 'whatsapp_obra',
    });

    const novoTotalGasto = Math.round((obraAlvo.resumo.totalGasto + cmd.valor) * 100) / 100;
    const saldoRestante = Math.round((obraAlvo.orcamentoPrevisto - novoTotalGasto) * 100) / 100;

    await params.enviarMensagem(
      params.sendJid,
      [
        `🏗️ *Gasto lançado na obra!*`,
        `• *Obra:* ${obraAlvo.nome}`,
        `• *Etapa:* ${etapaMatch?.nome || etapaSugerida} (${tipo === 'mao_de_obra' ? 'Mão de Obra' : 'Material / Serviço'})`,
        `• *Valor:* ${formatarMoedaBr(cmd.valor)} (${params.formaPagamento || 'PIX'})`,
        `• *Total na obra até agora:* ${formatarMoedaBr(novoTotalGasto)}`,
        obraAlvo.orcamentoPrevisto > 0
          ? saldoRestante < 0
            ? `🚨 *Orçamento estourado em ${formatarMoedaBr(Math.abs(saldoRestante))}*`
            : `• *Saldo do orçamento:* ${formatarMoedaBr(saldoRestante)}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  return false;
}
