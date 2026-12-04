// ============================================================
// PRIVILEGE LÉO — LINKS PÚBLICOS DE COMPARTILHAMENTO COM ESCOPO
// ============================================================
// Gera links criptográficos curtos (/compartilhar/<token>) para:
//  • agenda         → compartilhar agenda filtrada com Cônjuge ou Cliente (zero dados financeiros)
//  • orcamento_obra → compartilhar orçamento de produtos/cotações da Obra (cliente/cônjuge/equipe)
//  • orcamento_agro → compartilhar orçamento de produtos/insumos do Agro (cliente/sócio/cônjuge)
// Inclui aprovação online pelo cliente/destinatário e disparo opcional via WhatsApp.

import crypto from 'crypto';
import db from './prisma';
import { mesmoTelefone, normalizarTelefoneConvite } from './leo-compartilhamento';

export type TipoLinkCompartilhado = 'agenda' | 'orcamento_obra' | 'orcamento_agro' | 'orcamento_clinica';
export type AlvoLinkCompartilhado = 'conjuge' | 'cliente' | 'equipe';

export interface LinkCompartilhadoItem {
  id: string;
  token: string;
  tipo: TipoLinkCompartilhado;
  recursoId: string;
  ownerKey: string;
  donoNome: string;
  titulo: string;
  alvoTipo: AlvoLinkCompartilhado;
  destinatarioNome: string;
  destinatarioTelefone: string;
  permiteAprovar: boolean;
  incluirFinancas: boolean;
  aprovadoStatus: 'pendente' | 'aprovado' | 'revisao';
  aprovadoPor: string;
  aprovadoObs: string;
  aprovadoEm: string | null;
  visualizacoes: number;
  ativo: boolean;
  createdAt: string;
}

let tabelaLinksOk = false;
export async function ensureLinksCompartilhadosTable() {
  if (tabelaLinksOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS leo_links_compartilhados (
      id TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      recurso_id TEXT NOT NULL DEFAULT '',
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      dono_nome TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL DEFAULT '',
      alvo_tipo TEXT NOT NULL DEFAULT 'cliente',
      destinatario_nome TEXT NOT NULL DEFAULT '',
      destinatario_telefone TEXT NOT NULL DEFAULT '',
      permite_aprovar BOOLEAN NOT NULL DEFAULT TRUE,
      incluir_financas BOOLEAN NOT NULL DEFAULT FALSE,
      aprovado_status TEXT NOT NULL DEFAULT 'pendente',
      aprovado_por TEXT NOT NULL DEFAULT '',
      aprovado_obs TEXT NOT NULL DEFAULT '',
      aprovado_em TIMESTAMP,
      visualizacoes INTEGER NOT NULL DEFAULT 0,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_leo_links_owner ON leo_links_compartilhados(owner_key, tipo, ativo, created_at DESC)`
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_leo_links_token ON leo_links_compartilhados(token)`
  );
  await db
    .$executeRawUnsafe(`ALTER TABLE leo_links_compartilhados ADD COLUMN IF NOT EXISTS incluir_financas BOOLEAN NOT NULL DEFAULT FALSE`)
    .catch(() => {});
  tabelaLinksOk = true;
}

export function gerarTokenCompartilhamento(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function montarUrlPublicaCompartilhamento(token: string, origin?: string): string {
  const base = (
    origin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://privilegecontabilidade.cnt.br'
  ).replace(/\/$/, '');
  return `${base}/compartilhar/${encodeURIComponent(token)}`;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

export function montarMensagemWhatsAppLinkCompartilhado(p: {
  tipo: TipoLinkCompartilhado;
  donoNome: string;
  destinatarioNome?: string;
  titulo: string;
  url: string;
  valorTotal?: number;
  alvoTipo?: AlvoLinkCompartilhado;
}): string {
  const saudacao = p.destinatarioNome ? `Olá, *${p.destinatarioNome}*!` : 'Olá!';
  if (p.tipo === 'agenda') {
    const sub =
      p.alvoTipo === 'conjuge'
        ? 'nossa *Agenda Compartilhada* de compromissos e lembretes'
        : 'a *Agenda de Compromissos e Visitas* atualizada';
    return [
      `📅 ${saudacao}`,
      `*${p.donoNome}* compartilhou ${sub} com você:`,
      ``,
      `🔗 ${p.url}`,
      ``,
      `_Abra o link no celular para acompanhar datas, horários e locais em tempo real._`,
    ].join('\n');
  }
  const moduloLabel =
    p.tipo === 'orcamento_obra'
      ? 'Orçamento de Produtos da Obra'
      : p.tipo === 'orcamento_clinica'
        ? 'Orçamento / Plano de Tratamento'
        : 'Orçamento de Insumos / Produtos Agro';
  const emoji = p.tipo === 'orcamento_obra' ? '🧱' : p.tipo === 'orcamento_clinica' ? '🩺' : '🌱';
  return [
    `${emoji} ${saudacao}`,
    `*${p.donoNome}* enviou o *${moduloLabel}*:`,
    `• *Descrição:* ${p.titulo}`,
    p.valorTotal && p.valorTotal > 0 ? `• *Valor estimado:* ${fmtBRL(p.valorTotal)}` : '',
    ``,
    `Acesse o detalhamento completo dos itens e valores (com opção de aprovação online):`,
    `🔗 ${p.url}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function gerarWaMeUrl(telefone: string, mensagem: string): string {
  const tel = normalizarTelefoneConvite(telefone);
  if (!tel) return `https://wa.me/?text=${encodeURIComponent(mensagem)}`;
  return `https://wa.me/${tel}?text=${encodeURIComponent(mensagem)}`;
}

async function enviarWhatsappSimples(telefone: string, mensagem: string): Promise<boolean> {
  const tel = normalizarTelefoneConvite(telefone);
  if (!tel) return false;
  try {
    const { encontrarSessaoAdminPorNumero } = await import('./nfse/enviar-whatsapp-nfse');
    const { sendBaileysLiveMessage } = await import('./baileys-manager');
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) return false;
    const res = await sendBaileysLiveMessage(tel, mensagem, undefined, ownerId);
    return Boolean(res?.sent);
  } catch {
    return false;
  }
}

const mapLinkRow = (r: any): LinkCompartilhadoItem => ({
  id: String(r.id),
  token: String(r.token),
  tipo: r.tipo as TipoLinkCompartilhado,
  recursoId: String(r.recurso_id || ''),
  ownerKey: String(r.owner_key),
  donoNome: String(r.dono_nome || ''),
  titulo: String(r.titulo || ''),
  alvoTipo: (r.alvo_tipo === 'conjuge' || r.alvo_tipo === 'equipe' ? r.alvo_tipo : 'cliente') as AlvoLinkCompartilhado,
  destinatarioNome: String(r.destinatario_nome || ''),
  destinatarioTelefone: String(r.destinatario_telefone || ''),
  permiteAprovar: r.permite_aprovar !== false,
  incluirFinancas: Boolean(r.incluir_financas),
  aprovadoStatus: (r.aprovado_status === 'aprovado' || r.aprovado_status === 'revisao' ? r.aprovado_status : 'pendente'),
  aprovadoPor: String(r.aprovado_por || ''),
  aprovadoObs: String(r.aprovado_obs || ''),
  aprovadoEm: r.aprovado_em ? new Date(r.aprovado_em).toISOString() : null,
  visualizacoes: Number(r.visualizacoes || 0),
  ativo: r.ativo !== false,
  createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
});

export async function listarLinksCompartilhados(allKeys: string[], tipo?: TipoLinkCompartilhado): Promise<LinkCompartilhadoItem[]> {
  await ensureLinksCompartilhadosTable();
  const keys = allKeys.length > 0 ? allKeys : ['__none__'];
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT * FROM leo_links_compartilhados
       WHERE owner_key = ANY($1::text[]) AND ativo = TRUE ${tipo ? 'AND tipo = $2' : ''}
       ORDER BY created_at DESC LIMIT 60`,
      ...(tipo ? [keys, tipo] : [keys])
    )
    .catch(() => []);
  return rows.map(mapLinkRow);
}

export async function criarLinkCompartilhado(p: {
  ownerKey: string;
  userId?: string;
  donoNome: string;
  tipo: TipoLinkCompartilhado;
  recursoId?: string;
  titulo: string;
  alvoTipo: AlvoLinkCompartilhado;
  destinatarioNome?: string;
  destinatarioTelefone?: string;
  permiteAprovar?: boolean;
  incluirFinancas?: boolean;
  enviarWhatsApp?: boolean;
  origin?: string;
  valorTotal?: number;
}): Promise<{
  link: LinkCompartilhadoItem;
  url: string;
  mensagem: string;
  linkWaMe: string;
  whatsappEnviado: boolean;
}> {
  await ensureLinksCompartilhadosTable();
  const token = gerarTokenCompartilhamento();
  const id = crypto.randomUUID();
  const telNorm = p.destinatarioTelefone ? normalizarTelefoneConvite(p.destinatarioTelefone) : '';
  const permiteAprovar = p.tipo === 'agenda' ? false : p.permiteAprovar !== false;
  // Segurança: links voltados para cliente externo NUNCA incluem resumo financeiro pessoal/agro
  const incluirFinancas = p.alvoTipo !== 'cliente' && p.tipo === 'orcamento_agro' && Boolean(p.incluirFinancas);
  const recursoId = String(p.recursoId || p.tipo).trim().slice(0, 120);
  const destNome = String(p.destinatarioNome || '').trim().slice(0, 80);
  const titulo = String(p.titulo || '').trim().slice(0, 140) || 'Compartilhamento Privilege Léo';

  await db.$executeRawUnsafe(
    `INSERT INTO leo_links_compartilhados
      (id, token, tipo, recurso_id, owner_key, user_id, dono_nome, titulo, alvo_tipo, destinatario_nome, destinatario_telefone, permite_aprovar, incluir_financas, ativo, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, TRUE, NOW())`,
    id,
    token,
    p.tipo,
    recursoId,
    p.ownerKey,
    String(p.userId || ''),
    String(p.donoNome || 'Cliente Privilege Léo').trim().slice(0, 80),
    titulo,
    p.alvoTipo,
    destNome,
    telNorm,
    permiteAprovar,
    incluirFinancas
  );

  const url = montarUrlPublicaCompartilhamento(token, p.origin);
  const mensagem = montarMensagemWhatsAppLinkCompartilhado({
    tipo: p.tipo,
    donoNome: p.donoNome,
    destinatarioNome: destNome,
    titulo,
    url,
    valorTotal: p.valorTotal,
    alvoTipo: p.alvoTipo,
  });
  const linkWaMe = gerarWaMeUrl(telNorm, mensagem);

  let whatsappEnviado = false;
  if (p.enviarWhatsApp && telNorm) {
    whatsappEnviado = await enviarWhatsappSimples(telNorm, mensagem);
  }

  const rows = await db.$queryRawUnsafe<any[]>(`SELECT * FROM leo_links_compartilhados WHERE id = $1 LIMIT 1`, id);
  return {
    link: mapLinkRow(rows[0] || {
      id,
      token,
      tipo: p.tipo,
      recurso_id: recursoId,
      owner_key: p.ownerKey,
      dono_nome: p.donoNome,
      titulo,
      alvo_tipo: p.alvoTipo,
      destinatario_nome: destNome,
      destinatario_telefone: telNorm,
      permite_aprovar: permiteAprovar,
      aprovado_status: 'pendente',
      visualizacoes: 0,
      ativo: true,
    }),
    url,
    mensagem,
    linkWaMe,
    whatsappEnviado,
  };
}

export async function revogarLinkCompartilhado(id: string, allKeys: string[]): Promise<boolean> {
  await ensureLinksCompartilhadosTable();
  const keys = allKeys.length > 0 ? allKeys : ['__none__'];
  const res = await db
    .$executeRawUnsafe(
      `UPDATE leo_links_compartilhados SET ativo = FALSE WHERE id = $1 AND owner_key = ANY($2::text[])`,
      id,
      keys
    )
    .catch(() => 0);
  return Number(res) > 0;
}

export interface DadosPublicosLinkCompartilhado {
  link: LinkCompartilhadoItem;
  agenda?: {
    compromissos: Array<{
      id: string;
      titulo: string;
      dataHoraIso: string;
      recorrencia: string;
      local: string;
      observacoes: string;
      compartilharCom: string;
    }>;
  };
  orcamentoObra?: {
    obraNome: string;
    clienteNome: string;
    endereco: string;
    cotacoes: Array<{
      id: string;
      titulo: string;
      categoria: string;
      itensTexto: string;
      prazoDesejado: string;
      status: string;
      valorOrcamentoCliente: number;
      valorAprovado: number;
      propostas: Array<{
        id: string;
        fornecedorNome: string;
        status: string;
        valorTotal: number;
        prazoEntrega: string;
        condicaoPagamento: string;
        observacao: string;
      }>;
    }>;
    valorTotalSugerido: number;
  };
  orcamentoAgro?: {
    orcamento: {
      id: string;
      titulo: string;
      categoria: string;
      propriedadeNome: string;
      safraNome: string;
      destinatarioNome: string;
      validade: string;
      observacoes: string;
      status: string;
      valorTotal: number;
      itens: Array<{
        produto: string;
        categoria: string;
        quantidade: number;
        unidade: string;
        valorUnitario: number;
        subtotal: number;
        fornecedor: string;
      }>;
    };
    resumoFinanceiro?: {
      receitasAgro: number;
      despesasAgro: number;
      resultadoAgro: number;
      mesReferencia: string;
      receitasFamiliaMes: number;
      despesasFamiliaMes: number;
      saldoFamiliaMes: number;
    };
  };
  orcamentoClinica?: {
    orcamento: {
      id: string;
      titulo: string;
      pacienteNome: string;
      profissional: string;
      clinicaNome: string;
      validade: string;
      observacoes: string;
      status: string;
      desconto: number;
      valorTotal: number;
      itens: Array<{
        procedimento: string;
        denteOuRegiao: string;
        quantidade: number;
        valorUnitario: number;
        subtotal: number;
      }>;
    };
  };
}

export async function carregarDadosPublicosDoLink(token: string): Promise<DadosPublicosLinkCompartilhado | null> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return null;
  await ensureLinksCompartilhadosTable();

  const rows = await db
    .$queryRawUnsafe<any[]>(`SELECT * FROM leo_links_compartilhados WHERE token = $1 AND ativo = TRUE LIMIT 1`, cleanToken)
    .catch(() => []);
  const row = rows[0];
  if (!row) return null;

  await db
    .$executeRawUnsafe(`UPDATE leo_links_compartilhados SET visualizacoes = visualizacoes + 1 WHERE id = $1`, String(row.id))
    .catch(() => {});

  const link = mapLinkRow(row);
  const ownerKeys = Array.from(new Set([link.ownerKey, ...(row.user_id ? [`user:${String(row.user_id)}`] : [])]));

  if (link.tipo === 'agenda') {
    const agoraIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
    const lembs = await db
      .$queryRawUnsafe<any[]>(
        `SELECT id, titulo, data_hora_iso, recorrencia, local, observacoes, compartilhar_com, cliente_phone
         FROM financas_pessoais_lembretes
         WHERE owner_key = ANY($1::text[]) AND concluido = FALSE AND data_hora_iso >= $2
         ORDER BY data_hora_iso ASC LIMIT 60`,
        ownerKeys,
        agoraIso
      )
      .catch(() => []);

    const filtrados = lembs.filter((l) => {
      if (link.recursoId && link.recursoId !== 'agenda' && String(l.id) !== link.recursoId) {
        return false;
      }
      const esc = String(l.compartilhar_com || 'conjuge').toLowerCase();
      if (esc === 'privado') return false;
      if (link.alvoTipo === 'cliente') {
        if (esc !== 'cliente' && esc !== 'todos') return false;
        if (link.destinatarioTelefone && l.cliente_phone && !mesmoTelefone(String(l.cliente_phone), link.destinatarioTelefone)) {
          return false;
        }
        return true;
      }
      // conjuge ou equipe
      return esc === 'conjuge' || esc === 'todos';
    });

    return {
      link,
      agenda: {
        compromissos: filtrados.map((l) => ({
          id: String(l.id),
          titulo: String(l.titulo || ''),
          dataHoraIso: String(l.data_hora_iso || ''),
          recorrencia: String(l.recorrencia || 'nenhuma'),
          local: String(l.local || ''),
          observacoes: String(l.observacoes || ''),
          compartilharCom: String(l.compartilhar_com || 'conjuge'),
        })),
      },
    };
  }

  if (link.tipo === 'orcamento_obra') {
    const isByObra = link.recursoId.startsWith('obra:');
    const targetId = isByObra ? link.recursoId.slice(5) : link.recursoId;

    const cotsRaw = await db
      .$queryRawUnsafe<any[]>(
        isByObra
          ? `SELECT * FROM financas_pessoais_cotacoes WHERE obra_id = $1 AND owner_key = ANY($2::text[]) ORDER BY created_at DESC LIMIT 20`
          : `SELECT * FROM financas_pessoais_cotacoes WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        targetId,
        ownerKeys
      )
      .catch(() => []);
    if (cotsRaw.length === 0) return null;

    const obraId = isByObra ? targetId : String(cotsRaw[0]?.obra_id || '');
    const [obraRows, propRows] = await Promise.all([
      obraId
        ? db
            .$queryRawUnsafe<any[]>(`SELECT nome, cliente_nome, endereco FROM financas_pessoais_obras WHERE id = $1 LIMIT 1`, obraId)
            .catch(() => [])
        : Promise.resolve([]),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_cotacoes_propostas WHERE cotacao_id = ANY($1::text[]) ORDER BY valor_total ASC`,
          cotsRaw.map((c) => String(c.id))
        )
        .catch(() => []),
    ]);

    const cotacoes = cotsRaw.map((c) => {
      const props = propRows
        .filter((p) => String(p.cotacao_id) === String(c.id))
        .map((p) => ({
          id: String(p.id),
          fornecedorNome: String(p.fornecedor_nome || ''),
          status: String(p.status || 'pendente'),
          valorTotal: Number(p.valor_total || 0),
          prazoEntrega: String(p.prazo_entrega || ''),
          condicaoPagamento: String(p.condicao_pagamento || ''),
          observacao: String(p.observacao || ''),
        }));
      return {
        id: String(c.id),
        titulo: String(c.titulo || ''),
        categoria: String(c.categoria || 'Material'),
        itensTexto: String(c.itens_texto || ''),
        prazoDesejado: String(c.prazo_desejado || ''),
        status: String(c.status || 'enviada'),
        valorOrcamentoCliente: Number(c.valor_orcamento_cliente || 0),
        valorAprovado: Number(c.valor_aprovado || 0),
        propostas: props,
      };
    });

    const valorTotalSugerido = cotacoes.reduce((acc, c) => {
      if (c.valorOrcamentoCliente > 0) return acc + c.valorOrcamentoCliente;
      if (c.valorAprovado > 0) return acc + c.valorAprovado;
      const respondidas = c.propostas.filter((p) => p.valorTotal > 0);
      if (respondidas.length > 0) return acc + Math.min(...respondidas.map((p) => p.valorTotal));
      return acc;
    }, 0);

    return {
      link,
      orcamentoObra: {
        obraNome: String(obraRows[0]?.nome || ''),
        clienteNome: String(obraRows[0]?.cliente_nome || link.destinatarioNome || ''),
        endereco: String(obraRows[0]?.endereco || ''),
        cotacoes,
        valorTotalSugerido: Math.round(valorTotalSugerido * 100) / 100,
      },
    };
  }

  if (link.tipo === 'orcamento_agro') {
    const orcRows = await db
      .$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_agro_orcamentos WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        link.recursoId,
        ownerKeys
      )
      .catch(() => []);
    const orc = orcRows[0];
    if (!orc) return null;

    const [propRows, safraRows] = await Promise.all([
      orc.propriedade_id
        ? db
            .$queryRawUnsafe<Array<{ nome: string }>>(
              `SELECT nome FROM financas_pessoais_agro_propriedades WHERE id = $1 LIMIT 1`,
              String(orc.propriedade_id)
            )
            .catch(() => [])
        : Promise.resolve([]),
      orc.safra_id
        ? db
            .$queryRawUnsafe<Array<{ nome: string }>>(
              `SELECT nome FROM financas_pessoais_agro_safras WHERE id = $1 LIMIT 1`,
              String(orc.safra_id)
            )
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    let itens: any[] = [];
    try {
      const parsed = JSON.parse(String(orc.itens_json || '[]'));
      if (Array.isArray(parsed)) itens = parsed;
    } catch {
      itens = [];
    }

    let resumoFinanceiro: NonNullable<DadosPublicosLinkCompartilhado['orcamentoAgro']>['resumoFinanceiro'];
    if (link.incluirFinancas && link.alvoTipo !== 'cliente') {
      const mesAtual = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 7);
      const [agroFinRows, pfMesRows] = await Promise.all([
        db
          .$queryRawUnsafe<Array<{ tipo: string; total: number }>>(
            `SELECT tipo, COALESCE(SUM(valor_total), 0)::float AS total
             FROM financas_pessoais_agro_lancamentos
             WHERE owner_key = ANY($1::text[])
             GROUP BY tipo`,
            ownerKeys
          )
          .catch(() => []),
        db
          .$queryRawUnsafe<Array<{ tipo: string; total: number }>>(
            `SELECT tipo, COALESCE(SUM(valor), 0)::float AS total
             FROM financas_pessoais_lancamentos
             WHERE owner_key = ANY($1::text[]) AND data LIKE $2
             GROUP BY tipo`,
            ownerKeys,
            `${mesAtual}%`
          )
          .catch(() => []),
      ]);
      const recAgro = agroFinRows.filter((r) => r.tipo === 'receita').reduce((a, r) => a + Number(r.total || 0), 0);
      const despAgro = agroFinRows.filter((r) => r.tipo !== 'receita').reduce((a, r) => a + Number(r.total || 0), 0);
      const recMes = pfMesRows.filter((r) => r.tipo === 'receita').reduce((a, r) => a + Number(r.total || 0), 0);
      const despMes = pfMesRows.filter((r) => r.tipo !== 'receita').reduce((a, r) => a + Number(r.total || 0), 0);
      resumoFinanceiro = {
        receitasAgro: Math.round(recAgro * 100) / 100,
        despesasAgro: Math.round(despAgro * 100) / 100,
        resultadoAgro: Math.round((recAgro - despAgro) * 100) / 100,
        mesReferencia: mesAtual,
        receitasFamiliaMes: Math.round(recMes * 100) / 100,
        despesasFamiliaMes: Math.round(despMes * 100) / 100,
        saldoFamiliaMes: Math.round((recMes - despMes) * 100) / 100,
      };
    }

    return {
      link,
      orcamentoAgro: {
        orcamento: {
          id: String(orc.id),
          titulo: String(orc.titulo || ''),
          categoria: String(orc.categoria || 'Insumos'),
          propriedadeNome: String(propRows[0]?.nome || ''),
          safraNome: String(safraRows[0]?.nome || ''),
          destinatarioNome: String(orc.destinatario_nome || link.destinatarioNome || ''),
          validade: String(orc.validade || ''),
          observacoes: String(orc.observacoes || ''),
          status: String(orc.status || 'rascunho'),
          valorTotal: Number(orc.valor_total || 0),
          itens: itens.map((it) => ({
            produto: String(it.produto || ''),
            categoria: String(it.categoria || 'Insumo'),
            quantidade: Number(it.quantidade || 0),
            unidade: String(it.unidade || 'un'),
            valorUnitario: Number(it.valorUnitario || 0),
            subtotal: Number(it.subtotal || 0),
            fornecedor: String(it.fornecedor || ''),
          })),
        },
        ...(resumoFinanceiro ? { resumoFinanceiro } : {}),
      },
    };
  }

  if (link.tipo === 'orcamento_clinica') {
    const orcRows = await db
      .$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_clinica_orcamentos WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        link.recursoId,
        ownerKeys
      )
      .catch(() => []);
    const orc = orcRows[0];
    if (!orc) return null;

    const cfgRows = await db
      .$queryRawUnsafe<any[]>(
        `SELECT nome_clinica FROM financas_pessoais_clinica_config WHERE owner_key = ANY($1::text[]) LIMIT 1`,
        ownerKeys
      )
      .catch(() => []);

    let itens: any[] = [];
    try {
      const parsed = JSON.parse(String(orc.itens_json || '[]'));
      if (Array.isArray(parsed)) itens = parsed;
    } catch {}

    return {
      link,
      orcamentoClinica: {
        orcamento: {
          id: String(orc.id),
          titulo: String(orc.titulo || 'Plano de Tratamento'),
          pacienteNome: String(orc.paciente_nome || link.destinatarioNome || ''),
          profissional: String(orc.profissional || ''),
          clinicaNome: String(cfgRows[0]?.nome_clinica || link.donoNome || 'Clínica'),
          validade: String(orc.validade || ''),
          observacoes: String(orc.observacoes || ''),
          status: String(orc.status || 'rascunho'),
          desconto: Number(orc.desconto || 0),
          valorTotal: Number(orc.valor_total || 0),
          itens: itens.map((it) => {
            const qtd = Math.max(1, Number(it.sessoes || it.quantidade || 1));
            const vUnit = Number(it.valorUnitario || 0);
            return {
              procedimento: String(it.procedimento || it.descricao || 'Procedimento'),
              denteOuRegiao: String(it.observacao || it.denteOuRegiao || ''),
              quantidade: qtd,
              valorUnitario: vUnit,
              subtotal: Number(it.subtotal || qtd * vUnit),
            };
          }),
        },
      },
    };
  }

  return null;
}

export async function registrarRespostaPublicaLink(
  token: string,
  p: { status: 'aprovado' | 'revisao'; nome?: string; observacao?: string }
): Promise<{ ok: boolean; error?: string }> {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return { ok: false, error: 'Token inválido.' };
  await ensureLinksCompartilhadosTable();

  const rows = await db
    .$queryRawUnsafe<any[]>(`SELECT * FROM leo_links_compartilhados WHERE token = $1 AND ativo = TRUE LIMIT 1`, cleanToken)
    .catch(() => []);
  const row = rows[0];
  if (!row) return { ok: false, error: 'Link não encontrado ou expirado.' };
  if (row.permite_aprovar === false) {
    return { ok: false, error: 'Este link é apenas para visualização.' };
  }

  const nome = String(p.nome || row.destinatario_nome || 'Cliente').trim().slice(0, 80);
  const obs = String(p.observacao || '').trim().slice(0, 300);

  await db.$executeRawUnsafe(
    `UPDATE leo_links_compartilhados
     SET aprovado_status = $1, aprovado_por = $2, aprovado_obs = $3, aprovado_em = NOW()
     WHERE id = $4`,
    p.status,
    nome,
    obs,
    String(row.id)
  );

  if (row.tipo === 'orcamento_agro' && row.recurso_id) {
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_orcamentos SET status = $1, updated_at = NOW() WHERE id = $2`,
        p.status === 'aprovado' ? 'aprovado' : 'revisao',
        String(row.recurso_id)
      )
      .catch(() => {});
  }

  if (row.tipo === 'orcamento_clinica' && row.recurso_id) {
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_clinica_orcamentos SET status = $1, updated_at = NOW() WHERE id = $2`,
        p.status === 'aprovado' ? 'aprovado' : 'revisao',
        String(row.recurso_id)
      )
      .catch(() => {});
  }

  if (row.tipo === 'orcamento_obra' && row.recurso_id && !String(row.recurso_id).startsWith('obra:')) {
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes
         SET status = CASE WHEN status = 'aprovada' THEN 'aprovada' WHEN $1 = 'aprovado' THEN 'em_analise' ELSE status END,
             updated_at = NOW()
         WHERE id = $2`,
        p.status,
        String(row.recurso_id)
      )
      .catch(() => {});
  }

  // Notifica o dono no WhatsApp se ele tiver telefone em owner_key (phone:...)
  const donoKey = String(row.owner_key || '');
  if (donoKey.startsWith('phone:')) {
    const assRows = await db
      .$queryRawUnsafe<Array<{ phone: string }>>(
        `SELECT phone FROM financas_pessoais_assinaturas WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
        donoKey.slice(6)
      )
      .catch(() => []);
    const donoPhone = assRows[0]?.phone;
    if (donoPhone) {
      const emoji = p.status === 'aprovado' ? '✅' : '📝';
      const label = p.status === 'aprovado' ? 'APROVOU' : 'PEDIU REVISÃO NO';
      await enviarWhatsappSimples(
        donoPhone,
        `${emoji} *${nome}* ${label} o orçamento compartilhado:\n• *Item:* ${row.titulo}${obs ? `\n• *Observação:* ${obs}` : ''}`
      ).catch(() => {});
    }
  }

  return { ok: true };
}
