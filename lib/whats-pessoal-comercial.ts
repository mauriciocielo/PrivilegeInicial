import { getEmailDbPool } from './email-db';
import { generateText } from './ai-provider';
import { getWhatsAppConfig } from './whatsapp-service';
import { getPerfilEstiloAprendido, montarBlocoPromptEstiloPessoal } from './whats-pessoal-perfil';

export type StatusLeadComercial =
  | 'fila'
  | 'enviado'
  | 'respondeu'
  | 'qualificado'
  | 'agendado'
  | 'erro'
  | 'pausado';

export interface LeadProspeccaoComercial {
  id: string;
  ownerId: string;
  nome: string;
  telefone: string;
  empresa: string;
  segmento: string;
  mensagemEnviada: string | null;
  enviarComoAudio: boolean;
  status: StatusLeadComercial;
  erro: string | null;
  enviadoEm: string | null;
  ultimaInteracaoEm: string | null;
  createdAt: string;
}

export const LIMITE_SEGURO_MAX_POR_MINUTO = 6;
export const LIMITE_SEGURO_PADRAO_POR_MINUTO = 2;

let tabelaComercialGarantida = false;

export async function ensureWhatsPessoalComercialTable(): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;
  if (tabelaComercialGarantida) return true;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_prospeccao (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      nome TEXT NOT NULL DEFAULT '',
      telefone TEXT NOT NULL,
      empresa TEXT NOT NULL DEFAULT '',
      segmento TEXT NOT NULL DEFAULT '',
      mensagem_enviada TEXT,
      enviar_como_audio BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'fila',
      erro TEXT,
      enviado_em TIMESTAMPTZ,
      ultima_interacao_em TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (owner_id, telefone)
    );
  `);

  await pool
    .query(
      `CREATE INDEX IF NOT EXISTS idx_whats_pessoal_prosp_owner_status
       ON whats_pessoal_prospeccao (owner_id, status, created_at ASC)`
    )
    .catch(() => {});

  tabelaComercialGarantida = true;
  return true;
}

export function normalizarTelefoneBr(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/**
 * Calcula intervalo mínimo seguro em segundos entre disparos comerciais com base no limite por minuto.
 * Trava em no máximo 6 msgs/min (>= 10s entre disparos) para proteger o número contra bloqueio.
 */
export function calcularIntervaloSeguroMs(msgsPorMinuto: number): {
  msgsPorMinutoSeguro: number;
  intervaloMinimoMs: number;
  intervaloComJitterMs: number;
} {
  const clamped = Math.min(
    LIMITE_SEGURO_MAX_POR_MINUTO,
    Math.max(1, Math.round(Number(msgsPorMinuto) || LIMITE_SEGURO_PADRAO_POR_MINUTO))
  );
  const intervaloMinimoMs = Math.ceil((60 / clamped) * 1000);
  // Jitter aleatório entre +10% e +35% para comportamento humano anti-ban
  const fatorJitter = 1.1 + Math.random() * 0.25;
  return {
    msgsPorMinutoSeguro: clamped,
    intervaloMinimoMs,
    intervaloComJitterMs: Math.round(intervaloMinimoMs * fatorJitter),
  };
}

/**
 * Faz o parse de texto colado em massa (formatos aceitos:
 * "Nome, Telefone, Empresa", "Nome; Telefone; Empresa", ou só "Telefone").
 */
export function parsearListaLeadsTexto(texto: string): Array<{
  nome: string;
  telefone: string;
  empresa: string;
  segmento: string;
}> {
  const linhas = (texto || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const vistos = new Set<string>();
  const saida: Array<{ nome: string; telefone: string; empresa: string; segmento: string }> = [];

  for (const linha of linhas) {
    const partes = linha.split(/[;,\t|]+/).map((p) => p.trim());
    let nome = '';
    let telefone = '';
    let empresa = '';
    let segmento = '';

    // Encontra qual coluna é o telefone (pelo menos 10 dígitos)
    const idxTel = partes.findIndex((p) => p.replace(/\D/g, '').length >= 10);
    if (idxTel === -1) continue;

    telefone = normalizarTelefoneBr(partes[idxTel]);
    if (telefone.length < 12 || vistos.has(telefone)) continue;
    vistos.add(telefone);

    const outras = partes.filter((_, idx) => idx !== idxTel);
    nome = outras[0] || `Contato ${telefone.slice(-4)}`;
    empresa = outras[1] || '';
    segmento = outras[2] || '';

    saida.push({ nome, telefone, empresa, segmento });
  }

  return saida;
}

export async function listarLeadsProspeccao(ownerId: string): Promise<LeadProspeccaoComercial[]> {
  const pool = getEmailDbPool();
  if (!pool) return [];
  await ensureWhatsPessoalComercialTable();

  const res = await pool.query(
    `SELECT * FROM whats_pessoal_prospeccao
      WHERE owner_id = $1
      ORDER BY
        CASE status
          WHEN 'respondeu' THEN 1
          WHEN 'qualificado' THEN 2
          WHEN 'agendado' THEN 3
          WHEN 'fila' THEN 4
          WHEN 'enviado' THEN 5
          ELSE 6
        END,
        created_at DESC
      LIMIT 300`,
    [ownerId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    nome: r.nome || r.telefone,
    telefone: r.telefone,
    empresa: r.empresa || '',
    segmento: r.segmento || '',
    mensagemEnviada: r.mensagem_enviada || null,
    enviarComoAudio: Boolean(r.enviar_como_audio),
    status: (r.status || 'fila') as StatusLeadComercial,
    erro: r.erro || null,
    enviadoEm: r.enviado_em ? new Date(r.enviado_em).toISOString() : null,
    ultimaInteracaoEm: r.ultima_interacao_em ? new Date(r.ultima_interacao_em).toISOString() : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function importarLeadsProspeccao(
  ownerId: string,
  leads: Array<{ nome?: string; telefone: string; empresa?: string; segmento?: string }>
): Promise<{ adicionados: number; ignorados: number }> {
  const pool = getEmailDbPool();
  if (!pool) return { adicionados: 0, ignorados: leads.length };
  await ensureWhatsPessoalComercialTable();

  let adicionados = 0;
  let ignorados = 0;

  for (const l of leads) {
    const tel = normalizarTelefoneBr(l.telefone);
    if (tel.length < 12) {
      ignorados++;
      continue;
    }
    const id = `wpc_${ownerId}_${tel}`.slice(0, 120);
    const nome = (l.nome || `Contato ${tel.slice(-4)}`).trim().slice(0, 120);
    const empresa = (l.empresa || '').trim().slice(0, 120);
    const segmento = (l.segmento || '').trim().slice(0, 80);

    const r = await pool.query(
      `INSERT INTO whats_pessoal_prospeccao (id, owner_id, nome, telefone, empresa, segmento, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'fila',NOW())
       ON CONFLICT (owner_id, telefone) DO NOTHING`,
      [id, ownerId, nome, tel, empresa, segmento]
    );
    if ((r.rowCount || 0) > 0) adicionados++;
    else ignorados++;
  }

  return { adicionados, ignorados };
}

export async function verificarCooldownRateLimitComercial(
  ownerId: string,
  msgsPorMinuto: number
): Promise<{ liberado: boolean; aguardarSegundos: number; intervaloComJitterMs: number }> {
  const { intervaloMinimoMs, intervaloComJitterMs } = calcularIntervaloSeguroMs(msgsPorMinuto);
  const pool = getEmailDbPool();
  if (!pool) return { liberado: true, aguardarSegundos: 0, intervaloComJitterMs };
  await ensureWhatsPessoalComercialTable();

  const res = await pool.query(
    `SELECT enviado_em FROM whats_pessoal_prospeccao
      WHERE owner_id = $1 AND enviado_em IS NOT NULL
      ORDER BY enviado_em DESC
      LIMIT 1`,
    [ownerId]
  );
  const ultimo = res.rows[0]?.enviado_em ? new Date(res.rows[0].enviado_em).getTime() : 0;
  if (!ultimo) return { liberado: true, aguardarSegundos: 0, intervaloComJitterMs };

  const decorrido = Date.now() - ultimo;
  if (decorrido < intervaloMinimoMs) {
    return {
      liberado: false,
      aguardarSegundos: Math.ceil((intervaloMinimoMs - decorrido) / 1000),
      intervaloComJitterMs,
    };
  }
  return { liberado: true, aguardarSegundos: 0, intervaloComJitterMs };
}

export async function personalizarMensagemAbordagem(params: {
  ownerId: string;
  template: string;
  lead: { nome: string; empresa: string; segmento: string };
  personalizarComIa: boolean;
  nomeDono?: string;
}): Promise<string> {
  const primeiroNome = (params.lead.nome || '').trim().split(/\s+/)[0] || 'tudo bem';
  const base = params.template
    .replace(/\{\{\s*nome\s*\}\}/gi, primeiroNome)
    .replace(/\{\{\s*nome_completo\s*\}\}/gi, params.lead.nome || primeiroNome)
    .replace(/\{\{\s*empresa\s*\}\}/gi, params.lead.empresa || 'sua empresa')
    .replace(/\{\{\s*segmento\s*\}\}/gi, params.lead.segmento || 'seu segmento')
    .trim();

  if (!params.personalizarComIa) return base;

  const [cfgOwner, cfgDefault, estiloAprendido] = await Promise.all([
    getWhatsAppConfig(params.ownerId).catch(() => null),
    getWhatsAppConfig('default').catch(() => null),
    getPerfilEstiloAprendido(params.ownerId).catch(() => ({ ativo: false, perfil: null })),
  ]);
  const blocoEstilo = montarBlocoPromptEstiloPessoal(estiloAprendido.perfil, estiloAprendido.ativo);

  const ai = await generateText({
    system: [
      'Você é um consultor empresarial sênior com excelente comunicação comercial B2B no WhatsApp.',
      'Reescreva esta abordagem inicial mantendo o objetivo, mas deixando-a 100% natural, confiante, leve e humana — como um empresário mandando mensagem para outro empresário.',
      blocoEstilo ? `\n${blocoEstilo}` : '',
      'Regras: máximo de 3 linhas curtas; zero cara de spam ou telemarketing; sem "Prezado", sem hashtags, sem excesso de emojis; termine com uma pergunta leve de baixo atrito que dê vontade de responder.',
      'Retorne APENAS o texto final da mensagem.',
    ]
      .filter(Boolean)
      .join('\n'),
    prompt: [
      params.nomeDono ? `Remetente: ${params.nomeDono}` : '',
      `Destinatário: ${params.lead.nome}${params.lead.empresa ? ` (${params.lead.empresa})` : ''}`,
      `Mensagem base:\n${base}`,
    ]
      .filter(Boolean)
      .join('\n'),
    temperature: 0.7,
    maxTokens: 280,
    configs: [cfgOwner, cfgDefault],
  }).catch(() => ({ text: null }));

  return ai?.text?.trim() || base;
}

export async function buscarLeadComercialPorTelefone(
  ownerId: string,
  phone: string
): Promise<LeadProspeccaoComercial | null> {
  const pool = getEmailDbPool();
  if (!pool) return null;
  await ensureWhatsPessoalComercialTable();

  const dig = phone.replace(/\D/g, '');
  const tail8 = dig.slice(-8);
  if (tail8.length < 8) return null;

  const res = await pool.query(
    `SELECT * FROM whats_pessoal_prospeccao
      WHERE owner_id = $1 AND RIGHT(telefone, 8) = $2
      ORDER BY created_at DESC
      LIMIT 1`,
    [ownerId, tail8]
  );
  const r = res.rows[0];
  if (!r) return null;
  return {
    id: r.id,
    ownerId: r.owner_id,
    nome: r.nome || r.telefone,
    telefone: r.telefone,
    empresa: r.empresa || '',
    segmento: r.segmento || '',
    mensagemEnviada: r.mensagem_enviada || null,
    enviarComoAudio: Boolean(r.enviar_como_audio),
    status: (r.status || 'fila') as StatusLeadComercial,
    erro: r.erro || null,
    enviadoEm: r.enviado_em ? new Date(r.enviado_em).toISOString() : null,
    ultimaInteracaoEm: r.ultima_interacao_em ? new Date(r.ultima_interacao_em).toISOString() : null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  };
}

export async function marcarLeadRespondeu(ownerId: string, leadId: string, temCompromisso = false): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureWhatsPessoalComercialTable();
  const novoStatus: StatusLeadComercial = temCompromisso ? 'agendado' : 'respondeu';
  await pool
    .query(
      `UPDATE whats_pessoal_prospeccao
          SET status = CASE WHEN status IN ('fila', 'enviado', 'respondeu') THEN $3 ELSE status END,
              ultima_interacao_em = NOW()
        WHERE owner_id = $1 AND id = $2`,
      [ownerId, leadId, novoStatus]
    )
    .catch(() => {});
}

export async function atualizarStatusLeadComercial(
  ownerId: string,
  leadId: string,
  status: StatusLeadComercial
): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureWhatsPessoalComercialTable();
  await pool.query(
    `UPDATE whats_pessoal_prospeccao SET status = $3, ultima_interacao_em = NOW() WHERE owner_id = $1 AND id = $2`,
    [ownerId, leadId, status]
  );
}

export async function removerLeadComercial(ownerId: string, leadId: string): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureWhatsPessoalComercialTable();
  await pool.query(`DELETE FROM whats_pessoal_prospeccao WHERE owner_id = $1 AND id = $2`, [ownerId, leadId]);
}
