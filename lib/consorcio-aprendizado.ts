import crypto from 'crypto';
import db from './prisma';
import { getEmailDbPool } from './email-db';
import { extrairUserIdDeOwnerConsorcio, normalizarTextoConsorcio } from './consorcio-utils';

export interface RascunhoCopilotoItem {
  id: string;
  remoteJid: string;
  leadNome: string;
  mensagemCliente: string;
  rascunhoIa: string;
  status: 'pendente' | 'aprovado' | 'descartado';
  createdAt: string;
}

export interface MemoriaContatoConsorcio {
  nomePreferido: string;
  objetivo: string;
  preferenciaEstrategia: string;
  valorInteresse: number;
  resumoContexto: string;
}

export interface MemoriaContatoListaItem extends MemoriaContatoConsorcio {
  remoteJid: string;
  updatedAt: string;
}

let tabelasAprendizadoGarantidas = false;

export async function ensureConsorcioAprendizadoTables(): Promise<void> {
  if (tabelasAprendizadoGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_ia_feedback (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      remote_jid TEXT NOT NULL DEFAULT '',
      resposta_ia TEXT NOT NULL,
      correcao_consultor TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_ia_feedback_dono
      ON consorcio_ia_feedback (dono_user_id, created_at DESC)
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_memoria_contato (
      dono_user_id TEXT NOT NULL,
      remote_jid TEXT NOT NULL,
      nome_preferido TEXT NOT NULL DEFAULT '',
      objetivo TEXT NOT NULL DEFAULT '',
      preferencia_estrategia TEXT NOT NULL DEFAULT '',
      valor_interesse NUMERIC(14,2) NOT NULL DEFAULT 0,
      resumo_contexto TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (dono_user_id, remote_jid)
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_rascunhos_copiloto (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      remote_jid TEXT NOT NULL,
      lead_nome TEXT NOT NULL DEFAULT '',
      mensagem_cliente TEXT NOT NULL,
      rascunho_ia TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pendente',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_copiloto_pendentes
      ON consorcio_rascunhos_copiloto (dono_user_id, status, created_at DESC)
  `);

  tabelasAprendizadoGarantidas = true;
}

/**
 * Extrai sinais determinísticos de preferência/objetivo da conversa para memória de longo prazo.
 */
export function extrairSinaisMemoriaContato(
  texto: string,
  nomeFallback?: string
): Partial<MemoriaContatoConsorcio> {
  const t = normalizarTextoConsorcio(texto);
  const out: Partial<MemoriaContatoConsorcio> = {};

  if (nomeFallback && nomeFallback.trim() && !/^\d+$/.test(nomeFallback.trim())) {
    out.nomePreferido = nomeFallback.trim().split(/\s+/)[0];
  }

  if (/\b(home equity|cota equity|capital de giro|levantar recurso)\b/.test(t)) {
    out.objetivo = 'Home Equity / Capital';
  } else if (/\b(aluguel|renda passiva|investimento|aposentadoria imobiliaria|investir)\b/.test(t)) {
    out.objetivo = 'Renda / Investimento Imobiliário';
  } else if (/\b(morar|casa propria|apartamento|terreno|construir|reforma)\b/.test(t)) {
    out.objetivo = 'Imóvel Próprio';
  } else if (/\b(caminhao|frota|pesados|carreta|onibus)\b/.test(t)) {
    out.objetivo = 'Veículos Pesados / Frota';
  } else if (/\b(agro|trator|colheitadeira|fazenda|rural)\b/.test(t)) {
    out.objetivo = 'Agro / Maquinário';
  } else if (/\b(carro|moto|veiculo|suv|picape|trocar de carro)\b/.test(t)) {
    out.objetivo = 'Veículo';
  }

  const estrategias: string[] = [];
  if (/\b(meia parcela|parcela reduzida)\b/.test(t)) estrategias.push('Meia-parcela');
  if (/\b(lance embutido|embutido)\b/.test(t)) estrategias.push('Lance embutido');
  if (/\b(lance fixo|fixo)\b/.test(t)) estrategias.push('Lance fixo');
  if (/\b(lance fidelidade|fidelidade)\b/.test(t)) estrategias.push('Lance fidelidade');
  if (/\bfgts\b/.test(t)) estrategias.push('Uso de FGTS');
  if (estrategias.length > 0) out.preferenciaEstrategia = estrategias.join(', ');

  const mMilhao = t.match(/(\d+(?:[.,]\d+)?)\s*(?:milhao|milhoes|mi)\b/);
  const mMil = t.match(/(\d+(?:[.,]\d+)?)\s*(?:mil|k)\b/);
  const mReais = texto.match(/R\$\s*([\d.]+)(?:,\d{2})?/i);
  if (mMilhao) {
    out.valorInteresse = Math.round(Number(mMilhao[1].replace(',', '.')) * 1_000_000);
  } else if (mMil) {
    out.valorInteresse = Math.round(Number(mMil[1].replace(',', '.')) * 1_000);
  } else if (mReais) {
    const v = Number(mReais[1].replace(/\./g, ''));
    if (v >= 15000) out.valorInteresse = v;
  }

  return out;
}

export async function atualizarMemoriaContatoConsorcio(params: {
  donoUserId: string;
  remoteJid: string;
  texto: string;
  nomeContato?: string;
}): Promise<void> {
  if (!params.donoUserId || !params.remoteJid) return;
  await ensureConsorcioAprendizadoTables();
  const sinais = extrairSinaisMemoriaContato(params.texto, params.nomeContato);
  if (
    !sinais.nomePreferido &&
    !sinais.objetivo &&
    !sinais.preferenciaEstrategia &&
    !sinais.valorInteresse
  ) {
    return;
  }

  await db
    .$executeRawUnsafe(
      `INSERT INTO consorcio_memoria_contato
        (dono_user_id, remote_jid, nome_preferido, objetivo, preferencia_estrategia, valor_interesse, resumo_contexto, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (dono_user_id, remote_jid) DO UPDATE SET
         nome_preferido = CASE WHEN EXCLUDED.nome_preferido <> '' THEN EXCLUDED.nome_preferido ELSE consorcio_memoria_contato.nome_preferido END,
         objetivo = CASE WHEN EXCLUDED.objetivo <> '' THEN EXCLUDED.objetivo ELSE consorcio_memoria_contato.objetivo END,
         preferencia_estrategia = CASE WHEN EXCLUDED.preferencia_estrategia <> '' THEN EXCLUDED.preferencia_estrategia ELSE consorcio_memoria_contato.preferencia_estrategia END,
         valor_interesse = CASE WHEN EXCLUDED.valor_interesse > 0 THEN EXCLUDED.valor_interesse ELSE consorcio_memoria_contato.valor_interesse END,
         resumo_contexto = CASE WHEN EXCLUDED.resumo_contexto <> '' THEN EXCLUDED.resumo_contexto ELSE consorcio_memoria_contato.resumo_contexto END,
         updated_at = NOW()`,
      params.donoUserId,
      params.remoteJid,
      sinais.nomePreferido || '',
      sinais.objetivo || '',
      sinais.preferenciaEstrategia || '',
      sinais.valorInteresse || 0,
      params.texto.trim().slice(0, 180)
    )
    .catch(() => {});
}

export async function montarBlocoMemoriaContatoConsorcio(
  donoUserId: string,
  remoteJid?: string
): Promise<string> {
  if (!donoUserId || !remoteJid) return '';
  await ensureConsorcioAprendizadoTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT nome_preferido, objetivo, preferencia_estrategia, valor_interesse, resumo_contexto
         FROM consorcio_memoria_contato
        WHERE dono_user_id = $1 AND remote_jid = $2
        LIMIT 1`,
      donoUserId,
      remoteJid
    )
    .catch(() => []);
  const r = Array.isArray(rows) ? rows[0] : null;
  if (!r) return '';

  const partes: string[] = [];
  if (r.nome_preferido) partes.push(`• Como chamar: ${r.nome_preferido}`);
  if (r.objetivo) partes.push(`• Objetivo já informado: ${r.objetivo}`);
  if (Number(r.valor_interesse || 0) > 0) {
    partes.push(
      `• Faixa de crédito buscada: R$ ${Number(r.valor_interesse).toLocaleString('pt-BR')}`
    );
  }
  if (r.preferencia_estrategia) partes.push(`• Estratégia/preferência: ${r.preferencia_estrategia}`);
  if (partes.length === 0) return '';

  return [
    'MEMÓRIA DESTE CLIENTE/LEAD (JÁ CONVERSADO ANTES — NÃO REPITA PERGUNTAS JÁ RESPONDIDAS):',
    ...partes,
  ].join('\n');
}

/**
 * Quando o consultor responde manualmente logo após a IA (<= 15 min) em uma sessão consorcio_,
 * registra o par (resposta da IA x correção real) para calibrar as próximas respostas.
 */
export async function registrarCorrecaoConsultorConsorcio(
  ownerId: string,
  chatId: string,
  remoteJid: string,
  textoConsultor: string
): Promise<void> {
  if (!ownerId.startsWith('consorcio_')) return;
  const limpo = (textoConsultor || '').trim();
  if (limpo.length < 8) return;

  const pool = getEmailDbPool();
  if (!pool) return;

  const botRes = await pool
    .query(
      `SELECT text FROM whatsapp_messages
        WHERE owner_id = $1
          AND chat_id = $2
          AND from_me = TRUE
          AND sent_by = 'bot'
          AND timestamp >= NOW() - INTERVAL '15 minutes'
          AND text IS NOT NULL
        ORDER BY timestamp DESC
        LIMIT 1`,
      [ownerId, chatId]
    )
    .catch(() => null);

  const respostaIa = String(botRes?.rows?.[0]?.text || '').trim();
  if (!respostaIa || respostaIa === limpo) return;

  const donoUserId = extrairUserIdDeOwnerConsorcio(ownerId);
  if (!donoUserId) return;
  await registrarFeedbackManualConsorcio(donoUserId, remoteJid || chatId, respostaIa, limpo);
}

export async function registrarFeedbackManualConsorcio(
  donoUserId: string,
  remoteJid: string,
  respostaIa: string,
  correcaoConsultor: string
): Promise<void> {
  if (!donoUserId || !respostaIa.trim() || !correcaoConsultor.trim()) return;
  await ensureConsorcioAprendizadoTables();
  await db
    .$executeRawUnsafe(
      `INSERT INTO consorcio_ia_feedback (id, dono_user_id, remote_jid, resposta_ia, correcao_consultor, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      crypto.randomUUID(),
      donoUserId,
      remoteJid,
      respostaIa.trim().slice(0, 400),
      correcaoConsultor.trim().slice(0, 400)
    )
    .catch(() => {});
}

export async function montarBlocoFeedbackCorrecoesConsorcio(donoUserId: string): Promise<string> {
  if (!donoUserId) return '';
  await ensureConsorcioAprendizadoTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT resposta_ia, correcao_consultor
         FROM consorcio_ia_feedback
        WHERE dono_user_id = $1
        ORDER BY created_at DESC
        LIMIT 5`,
      donoUserId
    )
    .catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) return '';

  const linhas = rows.map(
    (r, idx) =>
      `${idx + 1}. IA tinha escrito: "${String(r.resposta_ia || '').slice(0, 140)}" -> Consultor preferiu: "${String(r.correcao_consultor || '').slice(0, 180)}"`
  );
  return [
    'CORREÇÕES RECENTES DO CONSULTOR (AJUSTE SEU TOM E ABORDAGEM PARA SEGUIR ESTAS PREFERÊNCIAS):',
    ...linhas,
  ].join('\n');
}

export async function criarRascunhoCopiloto(params: {
  donoUserId: string;
  remoteJid: string;
  leadNome?: string;
  mensagemCliente: string;
  rascunhoIa: string;
}): Promise<string> {
  await ensureConsorcioAprendizadoTables();
  const id = crypto.randomUUID();
  await db.$executeRawUnsafe(
    `INSERT INTO consorcio_rascunhos_copiloto
      (id, dono_user_id, remote_jid, lead_nome, mensagem_cliente, rascunho_ia, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'pendente', NOW(), NOW())`,
    id,
    params.donoUserId,
    params.remoteJid,
    (params.leadNome || '').trim(),
    params.mensagemCliente.slice(0, 1000),
    params.rascunhoIa.slice(0, 2000)
  );
  return id;
}

export async function listarRascunhosCopiloto(donoUserId: string): Promise<RascunhoCopilotoItem[]> {
  await ensureConsorcioAprendizadoTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT id, remote_jid, lead_nome, mensagem_cliente, rascunho_ia, status, created_at
         FROM consorcio_rascunhos_copiloto
        WHERE dono_user_id = $1 AND status = 'pendente'
        ORDER BY created_at DESC
        LIMIT 25`,
      donoUserId
    )
    .catch(() => []);
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    id: String(r.id),
    remoteJid: String(r.remote_jid || ''),
    leadNome: String(r.lead_nome || ''),
    mensagemCliente: String(r.mensagem_cliente || ''),
    rascunhoIa: String(r.rascunho_ia || ''),
    status: (String(r.status || 'pendente') as RascunhoCopilotoItem['status']) || 'pendente',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));
}

export async function listarMemoriasContatosConsorcio(
  donoUserId: string
): Promise<MemoriaContatoListaItem[]> {
  await ensureConsorcioAprendizadoTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT remote_jid, nome_preferido, objetivo, preferencia_estrategia, valor_interesse, resumo_contexto, updated_at
         FROM consorcio_memoria_contato
        WHERE dono_user_id = $1
        ORDER BY updated_at DESC
        LIMIT 40`,
      donoUserId
    )
    .catch(() => []);
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    remoteJid: String(r.remote_jid || ''),
    nomePreferido: String(r.nome_preferido || ''),
    objetivo: String(r.objetivo || ''),
    preferenciaEstrategia: String(r.preferencia_estrategia || ''),
    valorInteresse: Number(r.valor_interesse || 0),
    resumoContexto: String(r.resumo_contexto || ''),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : '',
  }));
}

export async function salvarMemoriaContatoManualConsorcio(params: {
  donoUserId: string;
  remoteJid: string;
  nomePreferido: string;
  objetivo: string;
  preferenciaEstrategia: string;
  valorInteresse: number;
}): Promise<void> {
  await ensureConsorcioAprendizadoTables();
  await db.$executeRawUnsafe(
    `INSERT INTO consorcio_memoria_contato
      (dono_user_id, remote_jid, nome_preferido, objetivo, preferencia_estrategia, valor_interesse, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     ON CONFLICT (dono_user_id, remote_jid) DO UPDATE SET
       nome_preferido = EXCLUDED.nome_preferido,
       objetivo = EXCLUDED.objetivo,
       preferencia_estrategia = EXCLUDED.preferencia_estrategia,
       valor_interesse = EXCLUDED.valor_interesse,
       updated_at = NOW()`,
    params.donoUserId,
    params.remoteJid.trim(),
    params.nomePreferido.trim(),
    params.objetivo.trim(),
    params.preferenciaEstrategia.trim(),
    Number(params.valorInteresse || 0)
  );
}

export async function excluirMemoriaContatoConsorcio(
  donoUserId: string,
  remoteJid: string
): Promise<void> {
  await ensureConsorcioAprendizadoTables();
  await db.$executeRawUnsafe(
    `DELETE FROM consorcio_memoria_contato WHERE dono_user_id = $1 AND remote_jid = $2`,
    donoUserId,
    remoteJid
  );
}
