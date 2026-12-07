// ============================================================
// ASSESSOR PESSOAL PF NO WHATSAPP & PAINEL
// - Agenda & Lembretes (com sincronização Google Calendar)
// - Cofre de Documentos Pessoais (guarda e devolve PDF/foto no WhatsApp)
// - Lista de Compras / Mercado
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { generateText, stripJsonFences } from './ai-provider';
import { normalizarOwnerKeyTelefone } from './financas-pessoais';
import { pareceCompromissoAgenda } from './leo-premium-dia';
import { hojeBrasilia } from './nfse/dps';
import { parseNumeroFlexivel } from './valor-br';
import {
  chavesAgendaCompartilhada,
  chavesDoParceiro,
  normalizarTelefoneConvite,
  telefonesAgendaCompartilhada,
} from './leo-compartilhamento';

let tabelasAssessorGarantidas = false;

export const PASTAS_COFRE = ['IRPF', 'Contratos', 'Garantias', 'Veículos', 'Saúde', 'Pessoais'] as const;

export async function ensureFinancasAssessorTables() {
  if (tabelasAssessorGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_lembretes (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT,
      phone TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL,
      data_hora_iso TEXT NOT NULL,
      recorrencia TEXT NOT NULL DEFAULT 'nenhuma',
      enviado BOOLEAN NOT NULL DEFAULT FALSE,
      concluido BOOLEAN NOT NULL DEFAULT FALSE,
      google_event_id TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_lemb_owner_dt ON financas_pessoais_lembretes(owner_key, data_hora_iso ASC)`
  );
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS compartilhar_com TEXT DEFAULT 'conjuge'`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS cliente_nome TEXT DEFAULT ''`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS cliente_phone TEXT DEFAULT ''`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS local TEXT`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS observacoes TEXT`).catch(() => {});

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_documentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      pasta TEXT NOT NULL DEFAULT 'Pessoais',
      titulo TEXT NOT NULL,
      arquivo_nome TEXT NOT NULL DEFAULT '',
      arquivo_data TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_docs_owner ON financas_pessoais_documentos(owner_key, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_lista_compras (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      lista_nome TEXT NOT NULL DEFAULT 'Mercado',
      item TEXT NOT NULL,
      concluido BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_compras_owner ON financas_pessoais_lista_compras(owner_key, concluido, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_emprestimos_pessoais (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      pessoa TEXT NOT NULL,
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      descricao TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      pago BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_emp_pess_owner ON financas_pessoais_emprestimos_pessoais(owner_key, pago)`
  );

  tabelasAssessorGarantidas = true;
}

/**
 * Obtém um access_token válido do Google Calendar do usuário (renovando via refresh_token se preciso).
 */
export async function obterGoogleCalendarAccessToken(userId: string): Promise<string | null> {
  if (!userId) return null;
  try {
    const rows = await db.$queryRawUnsafe<
      Array<{ access_token: string; refresh_token: string | null; expires_at: string | number }>
    >(
      `SELECT access_token, refresh_token, expires_at FROM google_calendar_tokens WHERE user_id = $1 LIMIT 1`,
      userId
    );
    const row = rows[0];
    if (!row) return null;

    const now = Date.now();
    if (row.access_token && Number(row.expires_at || 0) > now + 3 * 60 * 1000) {
      return row.access_token;
    }

    const clientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!row.refresh_token || !clientId || !clientSecret) return null;

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: row.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    const tokenJson = await tokenRes.json().catch(() => ({}));
    if (tokenRes.ok && tokenJson.access_token) {
      const novoExpiresAt = Date.now() + Number(tokenJson.expires_in || 3600) * 1000;
      await db.$executeRawUnsafe(
        `UPDATE google_calendar_tokens SET access_token = $2, expires_at = $3, updated_at = NOW() WHERE user_id = $1`,
        userId,
        tokenJson.access_token,
        novoExpiresAt
      );
      return String(tokenJson.access_token);
    }
  } catch {
    // tabela pode não existir ainda
  }
  return null;
}

/**
 * Cria um evento no Google Agenda do usuário (fuso America/Sao_Paulo, duração padrão 30 min).
 */
export async function criarEventoGoogleCalendarUsuario(params: {
  userId: string;
  titulo: string;
  dataHoraIso: string; // YYYY-MM-DDTHH:mm
  descricao?: string;
  duracaoMin?: number;
  calendarId?: string;
  attendeesEmails?: string[];
  recurrence?: string[];
  lembreteMinutos?: number;
}): Promise<string | null> {
  const token = await obterGoogleCalendarAccessToken(params.userId);
  if (!token) return null;

  try {
    const startClean = params.dataHoraIso.length === 16 ? `${params.dataHoraIso}:00-03:00` : params.dataHoraIso;
    const startMs = Date.parse(startClean);
    const duracaoMs = Math.max(10, Math.min(480, Number(params.duracaoMin || 30))) * 60 * 1000;
    const endDate = Number.isFinite(startMs) ? new Date(startMs + duracaoMs) : new Date(Date.now() + duracaoMs);
    const endIso = endDate.toISOString();

    const eventBody: Record<string, any> = {
      summary: params.titulo,
      description: params.descricao || 'Agendado pelo Privilege Assessor Pessoal (WhatsApp / Painel)',
      start: { dateTime: startClean, timeZone: 'America/Sao_Paulo' },
      end: { dateTime: endIso, timeZone: 'America/Sao_Paulo' },
      reminders: {
        useDefault: false,
        overrides:
          params.lembreteMinutos && params.lembreteMinutos > 60
            ? [
                { method: 'popup', minutes: params.lembreteMinutos },
                { method: 'popup', minutes: 30 },
                { method: 'popup', minutes: 15 },
                { method: 'popup', minutes: 10 },
                { method: 'popup', minutes: 5 },
              ]
            : [
                { method: 'popup', minutes: 30 },
                { method: 'popup', minutes: 15 },
                { method: 'popup', minutes: 10 },
                { method: 'popup', minutes: 5 },
              ],
      },
    };
    if (Array.isArray(params.recurrence) && params.recurrence.length > 0) {
      eventBody.recurrence = params.recurrence;
    }
    if (Array.isArray(params.attendeesEmails) && params.attendeesEmails.length > 0) {
      const validos = params.attendeesEmails.map((e) => e.trim()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      if (validos.length > 0) {
        eventBody.attendees = validos.map((email) => ({ email }));
      }
    }

    const calId = encodeURIComponent(String(params.calendarId || '').trim() || 'primary');
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${calId}/events`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(eventBody),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return data?.id ? String(data.id) : null;
  } catch {
    return null;
  }
}

/**
 * Cria um evento no Google Agenda do usuário já gerando link oficial do Google Meet.
 */
export async function criarEventoGoogleMeetUsuario(params: {
  userId: string;
  titulo: string;
  dataHoraIso: string; // YYYY-MM-DDTHH:mm
  descricao?: string;
  duracaoMin?: number;
  attendeesEmails?: string[];
  gerarMeet?: boolean;
}): Promise<{ eventId: string; meetLink: string; htmlLink: string } | null> {
  const token = await obterGoogleCalendarAccessToken(params.userId);
  if (!token) return null;

  try {
    const startClean = params.dataHoraIso.length === 16 ? `${params.dataHoraIso}:00-03:00` : params.dataHoraIso;
    const startMs = Date.parse(startClean);
    const duracaoMs = Math.max(15, Math.min(480, Number(params.duracaoMin || 45))) * 60 * 1000;
    const endDate = Number.isFinite(startMs) ? new Date(startMs + duracaoMs) : new Date(Date.now() + duracaoMs);

    const eventBody: Record<string, any> = {
      summary: params.titulo,
      description: params.descricao || 'Reunião agendada pelo painel de Consórcios',
      start: { dateTime: startClean, timeZone: 'America/Sao_Paulo' },
      end: { dateTime: endDate.toISOString(), timeZone: 'America/Sao_Paulo' },
      reminders: {
        useDefault: false,
        overrides: [
          { method: 'popup', minutes: 30 },
          { method: 'popup', minutes: 10 },
        ],
      },
    };

    if (params.gerarMeet !== false) {
      eventBody.conferenceData = {
        createRequest: {
          requestId: `meet-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          conferenceSolutionKey: { type: 'hangoutsMeet' },
        },
      };
    }

    if (Array.isArray(params.attendeesEmails) && params.attendeesEmails.length > 0) {
      const validos = params.attendeesEmails
        .map((e) => String(e || '').trim())
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
      if (validos.length > 0) {
        eventBody.attendees = validos.map((email) => ({ email }));
      }
    }

    const qs = params.gerarMeet !== false ? '?conferenceDataVersion=1&sendUpdates=all' : '?sendUpdates=all';
    const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events${qs}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(eventBody),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    if (!data?.id) return null;

    const entryVideo = Array.isArray(data?.conferenceData?.entryPoints)
      ? data.conferenceData.entryPoints.find((ep: any) => ep?.entryPointType === 'video')?.uri
      : '';
    return {
      eventId: String(data.id),
      meetLink: String(data.hangoutLink || entryVideo || ''),
      htmlLink: String(data.htmlLink || ''),
    };
  } catch {
    return null;
  }
}

export interface EventoGoogleCalendarResumo {
  id: string;
  titulo: string;
  dataHoraIso: string; // YYYY-MM-DDTHH:mm ou YYYY-MM-DD (dia inteiro)
  diaInteiro: boolean;
  local?: string;
}

/**
 * Lista os próximos compromissos do Google Agenda do usuário (fuso America/Sao_Paulo).
 */
export async function listarEventosGoogleCalendarUsuario(params: {
  userId: string;
  dias?: number;
  maxResults?: number;
}): Promise<EventoGoogleCalendarResumo[]> {
  const token = await obterGoogleCalendarAccessToken(params.userId);
  if (!token) return [];

  try {
    const agora = Date.now();
    const dias = Math.max(1, Math.min(30, Number(params.dias || 14)));
    const maxResults = Math.max(1, Math.min(25, Number(params.maxResults || 15)));
    const timeMin = new Date(agora - 60 * 60 * 1000).toISOString();
    const timeMax = new Date(agora + dias * 24 * 60 * 60 * 1000).toISOString();

    const url =
      `https://www.googleapis.com/calendar/v3/calendars/primary/events` +
      `?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}` +
      `&singleEvents=true&orderBy=startTime&maxResults=${maxResults}`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const json = await res.json().catch(() => ({}));
    const items = Array.isArray(json?.items) ? json.items : [];

    const out: EventoGoogleCalendarResumo[] = [];
    for (const it of items) {
      if (it?.status === 'cancelled') continue;
      const id = String(it?.id || '').trim();
      const titulo = String(it?.summary || 'Compromisso').trim();
      const startDt = typeof it?.start?.dateTime === 'string' ? it.start.dateTime : '';
      const startDate = typeof it?.start?.date === 'string' ? it.start.date : '';
      if (!id || (!startDt && !startDate)) continue;

      let dataHoraIso = startDate;
      let diaInteiro = true;
      if (startDt) {
        diaInteiro = false;
        const d = new Date(startDt);
        if (Number.isFinite(d.getTime())) {
          const brt = new Intl.DateTimeFormat('sv-SE', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }).format(d);
          dataHoraIso = brt.replace(' ', 'T').slice(0, 16);
        } else {
          dataHoraIso = startDt.slice(0, 16);
        }
      }

      out.push({
        id,
        titulo,
        dataHoraIso,
        diaInteiro,
        local: typeof it?.location === 'string' && it.location.trim() ? it.location.trim() : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

function inferirPastaDocumento(texto: string): string {
  const t = texto.toLowerCase();
  if (/(irpf|imposto\s+de\s+renda|recibo\s+m[eé]dic|escola|faculdade)/i.test(t)) return 'IRPF';
  if (/(contrato|aluguel|loca[cç][aã]o|procura[cç][aã]o|escritura)/i.test(t)) return 'Contratos';
  if (/(garantia|nota\s+fiscal|nf-?e|geladeira|tv|celular|notebook|eletro|compra)/i.test(t)) return 'Garantias';
  if (/(ipva|crlv|cnh|ve[ií]culo|carro|moto|seguro\s+auto|multa)/i.test(t)) return 'Veículos';
  if (/(exame|laudo|receita|m[eé]dic|dentista|sa[uú]de|vacina|unimed)/i.test(t)) return 'Saúde';
  return 'Pessoais';
}

function formatarDataBr(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return iso;
  return m[4] ? `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}` : `${m[3]}/${m[2]}/${m[1]} (dia inteiro)`;
}

/**
 * Resolve o user_id dono do telefone no painel, priorizando a conta que possui o Google Agenda conectado
 * (ex.: usuário administrador + usuário cliente PF da mesma pessoa).
 */
export async function resolverUsuarioGoogleCalendarPorTelefone(
  cleanPhone: string
): Promise<{ userId: string | null; conectado: boolean }> {
  const { buscarTodosUsuariosPorTelefonePf, extrairDddTelefone } = await import('./financas-pessoais-aprendizado');
  const candidatosSet = new Set<string>();

  const usuarios = await buscarTodosUsuariosPorTelefonePf(cleanPhone);
  for (const u of usuarios) candidatosSet.add(u.id);

  // Também considera user_id ligado à assinatura PF compatível pelo final + DDD
  const sufixo = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  const ddd = extrairDddTelefone(cleanPhone);
  if (sufixo.length === 8) {
    try {
      const assRows = await db.$queryRawUnsafe<Array<{ user_id: string | null; phone: string | null }>>(
        `SELECT user_id, phone FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
           AND user_id IS NOT NULL`,
        sufixo
      );
      for (const r of assRows) {
        const dddAss = extrairDddTelefone(String(r.phone || ''));
        if (!ddd || !dddAss || dddAss === ddd) {
          if (r.user_id) candidatosSet.add(String(r.user_id));
        }
      }
    } catch {
      // ignora
    }
  }

  const candidatos = Array.from(candidatosSet);
  for (const uid of candidatos) {
    const token = await obterGoogleCalendarAccessToken(uid);
    if (token) {
      return { userId: uid, conectado: true };
    }
  }

  return { userId: candidatos[0] || null, conectado: false };
}

async function resolverUserIdPorTelefone(cleanPhone: string): Promise<string | null> {
  const res = await resolverUsuarioGoogleCalendarPorTelefone(cleanPhone);
  return res.userId;
}

let colunaGoogleEventLancGarantida = false;
async function ensureColunaGoogleEventLancamentos() {
  if (colunaGoogleEventLancGarantida) return;
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS google_event_id TEXT`)
    .catch(() => {});
  colunaGoogleEventLancGarantida = true;
}

/**
 * Resolve qual userId possui Google Agenda conectado a partir do userId logado ou do telefone vinculado
 * (cobre o caso em que o usuário conectou o Google Agenda em outra conta com o mesmo telefone).
 */
export async function resolverGoogleCalendarParaUsuarioOuTelefone(params: {
  userId?: string | null;
  cleanPhone?: string | null;
}): Promise<{ userId: string | null; conectado: boolean }> {
  const uid = String(params.userId || '').trim();
  if (uid) {
    const token = await obterGoogleCalendarAccessToken(uid);
    if (token) return { userId: uid, conectado: true };
  }
  let phone = String(params.cleanPhone || '').trim();
  if (!phone && uid) {
    const uRow = await db
      .$queryRawUnsafe<Array<{ phone: string | null }>>(`SELECT phone FROM "User" WHERE id = $1 LIMIT 1`, uid)
      .catch(() => []);
    phone = String(uRow[0]?.phone || '').trim();
  }
  if (phone) {
    const resTel = await resolverUsuarioGoogleCalendarPorTelefone(phone);
    if (resTel.conectado && resTel.userId) return resTel;
    return { userId: uid || resTel.userId, conectado: false };
  }
  return { userId: uid || null, conectado: false };
}

/** Cria evento de vencimento (boleto, parcela ou dívida) no Google Agenda e grava google_event_id no lançamento. */
export async function sincronizarEventoLancamentoGoogleAgenda(params: {
  userId?: string | null;
  cleanPhone?: string | null;
  lancamentoId: string;
  descricao: string;
  valor: number;
  data: string; // YYYY-MM-DD
  categoria?: string;
  origem?: string;
}): Promise<string | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(params.data || ''))) return null;
  const hojeBrt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (params.data < hojeBrt) return null;

  const gcal = await resolverGoogleCalendarParaUsuarioOuTelefone({
    userId: params.userId,
    cleanPhone: params.cleanPhone,
  });
  if (!gcal.conectado || !gcal.userId) return null;

  await ensureColunaGoogleEventLancamentos();
  const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
  const ehDivida = String(params.origem || '').startsWith('divida:');
  const prefixo = ehDivida ? '🏦 Parcela Dívida' : '📄 Vencimento';
  const titulo = `${prefixo}: ${params.descricao} (${fmtBRL(Number(params.valor || 0))})`;
  const desc = [
    `Categoria: ${params.categoria || 'Contas a Pagar'}`,
    `Valor: ${fmtBRL(Number(params.valor || 0))}`,
    'Gerenciado pelo Privilege Léo (Contas a Pagar).',
  ].join(' · ');

  const eventId = await criarEventoGoogleCalendarUsuario({
    userId: gcal.userId,
    titulo,
    dataHoraIso: `${params.data}T09:00`,
    descricao: desc,
    lembreteMinutos: 1440,
  });
  if (eventId && params.lancamentoId) {
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_lancamentos SET google_event_id = $1 WHERE id = $2`,
        eventId,
        params.lancamentoId
      )
      .catch(() => {});
  }
  return eventId;
}

/** Sincroniza lançamentos pendentes futuros (boletos, dívidas e contas a pagar) ainda sem evento no Google Agenda. */
export async function sincronizarLancamentosPendentesGoogleAgenda(params: {
  userId?: string | null;
  cleanPhone?: string | null;
  allKeys: string[];
  limit?: number;
}): Promise<{ conectado: boolean; totalPendentes: number; sincronizadosAgora: number }> {
  const gcal = await resolverGoogleCalendarParaUsuarioOuTelefone({
    userId: params.userId,
    cleanPhone: params.cleanPhone,
  });
  if (!gcal.conectado || !gcal.userId) {
    return { conectado: false, totalPendentes: 0, sincronizadosAgora: 0 };
  }
  await ensureColunaGoogleEventLancamentos();
  const hojeBrt = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const limite = Math.min(24, Math.max(1, Number(params.limit || 12)));

  const pendentes = await db.$queryRawUnsafe<
    Array<{
      id: string;
      descricao: string;
      valor: number;
      data: string;
      categoria: string;
      origem: string;
      google_event_id: string | null;
    }>
  >(
    `SELECT id, descricao, valor, data, categoria, origem, google_event_id
     FROM financas_pessoais_lancamentos
     WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND status = 'pendente'
       AND data >= $2 AND COALESCE(google_event_id, '') = ''
     ORDER BY data ASC
     LIMIT $3`,
    params.allKeys,
    hojeBrt,
    limite
  );

  let sincronizadosAgora = 0;
  for (const p of pendentes) {
    const eid = await sincronizarEventoLancamentoGoogleAgenda({
      userId: gcal.userId,
      lancamentoId: p.id,
      descricao: p.descricao,
      valor: Number(p.valor || 0),
      data: p.data,
      categoria: p.categoria,
      origem: p.origem,
    });
    if (eid) sincronizadosAgora++;
  }

  return { conectado: true, totalPendentes: pendentes.length, sincronizadosAgora };
}

/**
 * Processa comandos do Assessor Pessoal no WhatsApp:
 * 1. Lembretes & Agenda (+ sincronização automática no Google Agenda!)
 * 2. Cofre de Documentos (guardar e reenviar PDF/foto pelo WhatsApp!)
 * 3. Lista de Compras / Mercado
 */
export async function processarComandoAssessorPfWhatsApp(params: {
  chatId?: string;
  sendJid: string;
  cleanPhone: string;
  text: string;
  mediaUrl?: string | null;
  fileName?: string | null;
  enviarMensagem: (
    jid: string,
    texto: string,
    media?: { mediaType?: 'document' | 'image'; mediaUrl?: string; fileName?: string; mimeType?: string }
  ) => Promise<any>;
}): Promise<boolean> {
  const limpo = params.text.replace(/^\[[^\]]+\]:\s*/, '').trim();
  if (!limpo) return false;
  const ownerKey = normalizarOwnerKeyTelefone(params.cleanPhone);
  if (!ownerKey) return false;

  const lower = limpo.toLowerCase();

  // =========================================================================
  // 0. QUEM ME DEVE / EMPRESTEI (Empréstimos pessoais a receber)
  // =========================================================================
  // 0a. Consultar quem está devendo
  if (/\b(?:quem\s+(?:t[aá]|est[aá])?\s*me\s+dev(?:e|endo)|meus?\s+empr[eé]stimos?\s+a\s+receber|quem\s+tem\s+que\s+me\s+pagar)\b/i.test(lower)) {
    await ensureFinancasAssessorTables();
    const pendentes = await db.$queryRawUnsafe<Array<{ pessoa: string; valor: number; descricao: string; data: string }>>(
      `SELECT pessoa, valor, descricao, data FROM financas_pessoais_emprestimos_pessoais WHERE owner_key = $1 AND pago = FALSE ORDER BY created_at DESC`,
      ownerKey
    );
    if (pendentes.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        `✅ Ninguém está registrado te devendo no momento!\nPara anotar, diga: _"Emprestei 200 pro Lucas"_.`
      );
      return true;
    }
    const total = pendentes.reduce((acc, p) => acc + Number(p.valor || 0), 0);
    const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
    const linhas = pendentes.map(
      (p) => `• *${p.pessoa}* — *${fmtBRL(Number(p.valor))}*${p.descricao ? ` (${p.descricao})` : ''} · ${p.data}`
    );
    await params.enviarMensagem(
      params.sendJid,
      `💸 *Quem está te devendo (${pendentes.length}):*\n\n${linhas.join('\n')}\n\n💰 *Total a receber:* ${fmtBRL(total)}\n_Para dar baixa, diga: "Recebi do ${pendentes[0].pessoa}" ou "Me ajuda a cobrar o ${pendentes[0].pessoa}"._`
    );
    return true;
  }

  // 0b. Registrar empréstimo ("Emprestei 200 pro Lucas" / "Lucas está me devendo 150 do churrasco")
  const mEmprestei = limpo.match(
    /\bemprestei\s+(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:reais\s+)?(?:para\s+o?|pro|pra)\s+([a-zA-ZÀ-ÿ\s]{2,35})(?:\s+(?:de|do|da|para)\s+(.+))?/i
  );
  if (mEmprestei) {
    const valEmp = parseNumeroFlexivel(mEmprestei[1]) || 0;
    const pessoa = mEmprestei[2].trim().replace(/[,.!?;:]+$/, '');
    const descEmp = (mEmprestei[3] || '').trim().slice(0, 80);
    if (valEmp > 0 && pessoa.length >= 2) {
      await ensureFinancasAssessorTables();
      const hoje = hojeBrasilia();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_emprestimos_pessoais (id, owner_key, pessoa, valor, descricao, data, pago, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, NOW())`,
        crypto.randomUUID(),
        ownerKey,
        pessoa,
        Math.round(valEmp * 100) / 100,
        descEmp,
        hoje
      );
      const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
      await params.enviarMensagem(
        params.sendJid,
        `📝 *Anotado em "Quem me deve"!*\n• *Pessoa:* ${pessoa}\n• *Valor:* ${fmtBRL(valEmp)}${descEmp ? `\n• *Motivo:* ${descEmp}` : ''}\n\n_Quando receber, diga: "Recebi do ${pessoa}"._`
      );
      return true;
    }
  }

  // 0c. Dar baixa ("Recebi os 200 do Lucas" / "Lucas me pagou" / "Dá baixa no Lucas")
  const mBaixa = limpo.match(
    /(?:d[aá]\s+baixa\s+(?:no|na|do|da)\s+|recebi\s+(?:os?\s+)?(?:\d+(?:[.,]\d{1,2})?\s+)?(?:do|da|de)\s+)([a-zA-ZÀ-ÿ]{2,25})/i
  );
  if (mBaixa) {
    await ensureFinancasAssessorTables();
    const nomeBusca = mBaixa[1].trim().toLowerCase();
    const encontrados = await db.$queryRawUnsafe<Array<{ id: string; pessoa: string; valor: number }>>(
      `SELECT id, pessoa, valor FROM financas_pessoais_emprestimos_pessoais
       WHERE owner_key = $1 AND pago = FALSE AND LOWER(pessoa) LIKE $2
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey,
      `%${nomeBusca}%`
    );
    if (encontrados[0]) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_emprestimos_pessoais SET pago = TRUE WHERE id = $1`,
        encontrados[0].id
      );
      const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
      await params.enviarMensagem(
        params.sendJid,
        `✅ *Baixa confirmada!*\n*${encontrados[0].pessoa}* (${fmtBRL(Number(encontrados[0].valor))}) foi marcado como pago!`
      );
      return true;
    }
  }

  // 0d. Mensagem pronta de cobrança educada ("Me ajuda a cobrar o Lucas")
  const mCobrar = limpo.match(/(?:ajuda\s+a\s+cobrar|mensagem\s+(?:pra|para)\s+cobrar)\s+(?:o|a)?\s*([a-zA-ZÀ-ÿ]{2,25})/i);
  if (mCobrar) {
    await ensureFinancasAssessorTables();
    const nomeBusca = mCobrar[1].trim().toLowerCase();
    const encontrados = await db.$queryRawUnsafe<Array<{ pessoa: string; valor: number; descricao: string }>>(
      `SELECT pessoa, valor, descricao FROM financas_pessoais_emprestimos_pessoais
       WHERE owner_key = $1 AND pago = FALSE AND LOWER(pessoa) LIKE $2
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey,
      `%${nomeBusca}%`
    );
    if (encontrados[0]) {
      const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
      await params.enviarMensagem(
        params.sendJid,
        `💬 *Sugestão de mensagem educada para encaminhar para ${encontrados[0].pessoa}:*\n\n_"Oi ${encontrados[0].pessoa}, tudo bem? Passando só para lembrar daqueles ${fmtBRL(Number(encontrados[0].valor))}${encontrados[0].descricao ? ` (${encontrados[0].descricao})` : ''}. Quando conseguir me mandar no Pix, me avisa! Valeu 😊"_`
      );
      return true;
    }
  }

  // =========================================================================
  // 1. LISTA DE COMPRAS / MERCADO
  // =========================================================================
  const mAddLista = limpo.match(
    /(?:adicion[ae]r?|coloc[ae]r?|p[oõ]e|bota(?:r)?|inclu[ia]r?)\s+(.+?)\s+(?:na|em|para\s+a)\s+lista(?:\s+de\s+(?:compras|mercado))?/i
  );
  if (mAddLista) {
    await ensureFinancasAssessorTables();
    const rawItens = mAddLista[1]
      .split(/,|;|\be\b/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (rawItens.length > 0) {
      for (const item of rawItens) {
        const cap = item.charAt(0).toUpperCase() + item.slice(1);
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_lista_compras (id, owner_key, lista_nome, item, concluido, created_at)
           VALUES ($1, $2, 'Mercado', $3, FALSE, NOW())`,
          crypto.randomUUID(),
          ownerKey,
          cap.slice(0, 100)
        );
      }
      await params.enviarMensagem(
        params.sendJid,
        `🛒 *Adicionado à sua Lista de Mercado:*\n${rawItens.map((i) => `• ${i}`).join('\n')}\n\n_Diga "minha lista de mercado" quando quiser ver tudo!_`
      );
      return true;
    }
  }

  if (/\b(?:minha\s+|ver\s+|qual\s+a\s+)?lista\s+de\s+(?:compras|mercado)\b/i.test(lower)) {
    await ensureFinancasAssessorTables();
    // Casal: uma lista só para os dois
    const itens = await db.$queryRawUnsafe<Array<{ item: string }>>(
      `SELECT item FROM financas_pessoais_lista_compras WHERE owner_key = ANY($1::text[]) AND concluido = FALSE ORDER BY created_at ASC`,
      [ownerKey, ...(await chavesDoParceiro(params.cleanPhone).catch(() => [] as string[]))]
    );
    if (itens.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        `🛒 Sua *Lista de Mercado* está vazia! Diga por exemplo: _"Adiciona arroz, café e leite na lista de mercado"_.`
      );
      return true;
    }
    await params.enviarMensagem(
      params.sendJid,
      `🛒 *Sua Lista de Mercado (${itens.length} itens):*\n${itens.map((i, idx) => `${idx + 1}. ${i.item}`).join('\n')}\n\n_Diga "limpar lista de mercado" quando terminar as compras._`
    );
    return true;
  }

  if (/\b(?:limpar|apagar|zerar)\s+(?:a\s+)?lista\s+de\s+(?:compras|mercado)\b/i.test(lower)) {
    await ensureFinancasAssessorTables();
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_lista_compras SET concluido = TRUE WHERE owner_key = ANY($1::text[]) AND concluido = FALSE`,
      [ownerKey, ...(await chavesDoParceiro(params.cleanPhone).catch(() => [] as string[]))]
    );
    await params.enviarMensagem(params.sendJid, `✅ Sua *Lista de Mercado* foi limpa!`);
    return true;
  }

  // =========================================================================
  // 2. AGENDA & LEMBRETES PESSOAIS (+ GOOGLE AGENDA)
  // =========================================================================
  const pedeConectarGoogle =
    /\b(google\s*agenda|google\s*calendar|agenda\s+do\s+google)\b/i.test(lower) &&
    /\b(conect[ae](r)?|vincul[ae](r)?|sincroniz[ae](r)?|integr[ae](r)?|ativ[ae](r)?|lig[ae](r)?|status)\b/i.test(lower);

  const pedeVerAgenda =
    /\b(?:minha\s+agenda|agenda\s+do\s+google|google\s*agenda|google\s*calendar|meus\s+lembretes|meus\s+compromissos|o\s+que\s+tenho\s+(?:hoje|essa\s+semana|amanh[aã]))(?![a-zà-ÿ])/i.test(lower);

  if (pedeConectarGoogle || pedeVerAgenda) {
    await ensureFinancasAssessorTables();
    const { userId, conectado } = await resolverUsuarioGoogleCalendarPorTelefone(params.cleanPhone);
    const agoraIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');

    const parceiroKeys = await chavesAgendaCompartilhada(params.cleanPhone).catch(() => [] as string[]);
    const allAgendaKeys = Array.from(new Set([ownerKey, ...parceiroKeys]));

    const [lembsRaw, eventosGoogle] = await Promise.all([
      db.$queryRawUnsafe<Array<{ owner_key: string; titulo: string; data_hora_iso: string; recorrencia: string; google_event_id: string | null; local: string | null; compartilhar_com: string | null; cliente_nome: string | null }>>(
        // Casal / agenda compartilhada: mostra compromissos próprios e os compartilhados (exclui privados do parceiro)
        `SELECT owner_key, titulo, data_hora_iso, recorrencia, google_event_id, local, compartilhar_com, cliente_nome
         FROM financas_pessoais_lembretes
         WHERE owner_key = ANY($1::text[]) AND concluido = FALSE AND data_hora_iso >= $2
         ORDER BY data_hora_iso ASC
         LIMIT 20`,
        allAgendaKeys,
        agoraIso
      ),
      userId && conectado ? listarEventosGoogleCalendarUsuario({ userId, dias: 14, maxResults: 15 }) : Promise.resolve([]),
    ]);
    const lembs = lembsRaw.filter((l) => l.owner_key === ownerKey || String(l.compartilhar_com || 'conjuge') !== 'privado').slice(0, 15);

    if (pedeConectarGoogle && !conectado) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `📅 *Conectar seu Google Agenda*`,
          ``,
          `Para autorizar com segurança (1 vez só):`,
          `1️⃣ Acesse ${baseUrl}/cliente/financas-pessoais`,
          `2️⃣ Entre na aba *Agenda, Cofre & Lista*`,
          `3️⃣ Clique no botão azul *Conectar meu Google Agenda*`,
          ``,
          `Depois disso, tudo que você agendar aqui comigo vai direto pro seu Google Agenda e eu também leio seus compromissos de lá!`,
        ].join('\n')
      );
      return true;
    }

    const idsNoGoogle = new Set(eventosGoogle.map((e) => e.id));
    const itensCombinados: Array<{ dataHoraIso: string; linha: string }> = [];

    for (const ev of eventosGoogle) {
      itensCombinados.push({
        dataHoraIso: ev.dataHoraIso.length === 10 ? `${ev.dataHoraIso}T00:00` : ev.dataHoraIso,
        linha: `• *${formatarDataBr(ev.dataHoraIso)}* — ${ev.titulo}${ev.local ? ` _(${ev.local})_` : ''} _(Google Agenda)_`,
      });
    }
    for (const l of lembs) {
      if (l.google_event_id && idsNoGoogle.has(l.google_event_id)) continue;
      itensCombinados.push({
        dataHoraIso: l.data_hora_iso,
        linha: `• *${formatarDataBr(l.data_hora_iso)}* — ${l.titulo}${l.local ? ` _(${l.local})_` : ''}${l.recorrencia !== 'nenhuma' ? ` (${l.recorrencia})` : ''}`,
      });
    }

    itensCombinados.sort((a, b) => a.dataHoraIso.localeCompare(b.dataHoraIso));
    const topItens = itensCombinados.slice(0, 15).map((i) => i.linha);

    if (pedeConectarGoogle && conectado) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `✅ *Seu Google Agenda já está conectado e sincronizado!*`,
          ``,
          topItens.length > 0
            ? `📅 *Seus próximos compromissos:*\n${topItens.join('\n')}`
            : `📅 Sua agenda está livre nos próximos 14 dias!`,
          ``,
          `_Para agendar algo novo (já salvando no Google Agenda), diga: "Me lembra amanhã às 15h de reunião"._`,
        ].join('\n')
      );
      return true;
    }

    if (topItens.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        conectado
          ? `📅 Sua agenda e seu *Google Agenda* estão livres nos próximos 14 dias!\nPara criar um compromisso, diga: _"Me lembra amanhã às 9h de pagar a escola"_.`
          : `📅 Você não tem lembretes futuros agendados.\nPara criar um, diga: _"Me lembra amanhã às 9h de pagar a escola"_.\n\n_Dica: para conectar seu *Google Agenda*, acesse ${baseUrl}/cliente/financas-pessoais → aba *Agenda, Cofre & Lista* → *Conectar meu Google Agenda*._`
      );
      return true;
    }

    await params.enviarMensagem(
      params.sendJid,
      `📅 *Seus próximos compromissos${conectado ? ' (Agenda + Google Agenda)' : ''}:*\n\n${topItens.join('\n')}`
    );
    return true;
  }

  const gatilhoLembrete =
    /\b(?:me\s+lembr[ae]|lembrar?(?:\s+de)?|lembrete|agend[ae]r?(?:\s+compromisso)?|marc[ae]r?\s+(?:compromisso|reuni[aã]o|dentista|m[eé]dico|consulta))\b/i;
  // Também vale o cliente só avisar o compromisso ("hoje tem gravação no alagado às 14:30")
  if (gatilhoLembrete.test(lower) || pareceCompromissoAgenda(limpo)) {
    await ensureFinancasAssessorTables();
    const agoraBrt = new Date(Date.now() - 3 * 60 * 60 * 1000);
    const hojeStr = agoraBrt.toISOString().slice(0, 10);
    const horaStr = agoraBrt.toISOString().slice(11, 16);

    try {
      const ai = await generateText({
        jsonMode: true,
        temperature: 0.05,
        maxTokens: 250,
        timeoutMs: 12000,
        system:
          `Extraia um lembrete/compromisso pessoal em JSON. Data atual no Brasil (BRT): ${hojeStr}, hora atual: ${horaStr}.\n` +
          `Retorne estritamente: {"ehLembrete": true/false, "titulo": "descrição curta", "dataHoraIso": "YYYY-MM-DDTHH:mm", "horarioInformado": true/false, "local": "endereço ou lugar, ou vazio", "observacoes": "o que levar, com quem, detalhes, ou vazio", "presencial": true/false, "recorrencia": "nenhuma"|"diaria"|"semanal"|"mensal"}.\n` +
          `Se o usuário não informar a hora, use 09:00 e horarioInformado=false. Se disser "amanhã", some 1 dia à data atual. Se disser "todo dia 10", use recorrencia="mensal". ` +
          `presencial=true quando exige ir a algum lugar (gravação, visita, consulta, reunião presencial, obra, evento); false para tarefas como pagar conta ou ligar.`,
        prompt: limpo,
      });

      if (ai.text) {
        const parsed = JSON.parse(stripJsonFences(ai.text));
        if (parsed?.ehLembrete && parsed?.titulo && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(parsed?.dataHoraIso || ''))) {
          const titulo = String(parsed.titulo).trim().slice(0, 140);
          const dataHoraIso = String(parsed.dataHoraIso).slice(0, 16);
          const recorrencia = ['diaria', 'semanal', 'mensal'].includes(String(parsed.recorrencia))
            ? String(parsed.recorrencia)
            : 'nenhuma';
          const local = String(parsed.local || '').trim().slice(0, 160);
          const observacoes = String(parsed.observacoes || '').trim().slice(0, 240);
          const horarioInformado = parsed.horarioInformado !== false;

          // O que ainda falta para a agenda ficar completa: 1 pergunta por vez (primeiro o horário)
          const aguardando = !horarioInformado ? 'horario' : parsed.presencial && !local ? 'local' : '';

          const userId = await resolverUserIdPorTelefone(params.cleanPhone);
          const googleConectado = userId ? Boolean(await obterGoogleCalendarAccessToken(userId)) : false;
          const googleEventId =
            userId && googleConectado
              ? await criarEventoGoogleCalendarUsuario({
                  userId,
                  titulo,
                  dataHoraIso,
                  descricao: [local ? `Local: ${local}` : '', observacoes, 'Agendado pelo Privilege Léo (WhatsApp)'].filter(Boolean).join('\n'),
                  lembreteMinutos: 30,
                })
              : null;

          const { ensureLeoPremiumDiaTables } = await import('./leo-premium-dia');
          await ensureLeoPremiumDiaTables();

          const telMatchCli = limpo.match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/);
          const cliPhoneExtraido = telMatchCli ? normalizarTelefoneConvite(telMatchCli[0]) : '';
          const mCliNome = limpo.match(/\b(?:cliente|para\s+o\s+cliente|com\s+(?:o\s+|a\s+)?cliente)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s'.]{1,35})/i);
          const cliNomeExtraido = mCliNome ? mCliNome[1].replace(/(?:\+?55\s*)?\(?\d{2}\)?.*$/, '').trim() : '';
          const compartilharCom =
            /\b(privad[oa]|s[oó]\s+meu|n[aã]o\s+compartilh\w*)\b/i.test(lower)
              ? 'privado'
              : /\b(cliente|visita|atendimento)\b/i.test(lower) || Boolean(cliPhoneExtraido)
              ? 'cliente'
              : 'conjuge';

          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_lembretes
              (id, owner_key, user_id, phone, titulo, data_hora_iso, recorrencia, enviado, concluido, google_event_id,
               local, observacoes, aguardando_info, aguardando_desde, compartilhar_com, cliente_nome, cliente_phone, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, FALSE, $8, $9, $10, $11, $12, $13, $14, $15, NOW())`,
            crypto.randomUUID(),
            ownerKey,
            userId,
            params.cleanPhone,
            titulo,
            dataHoraIso,
            recorrencia,
            googleEventId,
            local || null,
            observacoes || null,
            aguardando || null,
            aguardando ? new Date() : null,
            compartilharCom,
            cliNomeExtraido || null,
            cliPhoneExtraido || null
          );

          const destinatarios = await telefonesAgendaCompartilhada(
            params.cleanPhone,
            compartilharCom,
            cliPhoneExtraido
          ).catch(() => []);

          const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');
          await params.enviarMensagem(
            params.sendJid,
            [
              `📅 *Anotado na sua agenda!*`,
              `• *O quê:* ${titulo}`,
              `• *Quando:* ${horarioInformado ? formatarDataBr(dataHoraIso) : `${formatarDataBr(dataHoraIso).split(' ')[0]} _(horário a confirmar)_`}${recorrencia !== 'nenhuma' ? ` (repete: ${recorrencia})` : ''}`,
              local ? `• *Onde:* ${local}` : '',
              observacoes ? `• *Detalhes:* ${observacoes}` : '',
              cliNomeExtraido || destinatarios.length > 0
                ? `• *Compartilhamento:* ${compartilharCom === 'cliente' ? `Cliente${cliNomeExtraido ? ` (${cliNomeExtraido})` : ''}` : 'Cônjuge / Agenda do casal'}`
                : '',
              `⏰ Te aviso aqui *30, 15, 10 e 5 min antes* e ele aparece no seu *bom dia*.`,
              googleEventId
                ? `✅ Também coloquei no seu *Google Agenda*.`
                : googleConectado
                  ? ''
                  : `\n📲 *Quer que apareça também no seu Google Agenda (com alerta no celular)?* Conecte uma vez no painel: ${baseUrl}/cliente/financas-pessoais → aba *Assessor* → *Conectar meu Google Agenda*. Depois disso eu coloco tudo lá sozinho.`,
              aguardando === 'horario'
                ? `\n🕐 *Que horas é?* (ex.: "às 15h" ou "15:30")`
                : aguardando === 'local'
                  ? `\n📍 *Onde vai ser?* Se tiver algo pra levar ou alguém junto, me conta também. _(Se não precisar, responda "ok".)_`
                  : '',
            ]
              .filter(Boolean)
              .join('\n')
          );
          return true;
        }
      }
    } catch (err) {
      console.warn('[AssessorPF] Erro ao extrair lembrete:', err);
    }
  }

  // =========================================================================
  // 3. COFRE DE DOCUMENTOS PESSOAIS (GUARDAR + BUSCAR E REENVIAR NO WHATSAPP)
  // =========================================================================
  const pedidoGuardarDoc =
    /(?:guard[ae]r?|salv[ae]r?|arquiv[ae]r?)\s+(?:ess[ea]\s+|est[ea]\s+|o\s+|a\s+)?(garantia|contrato|documento|exame|laudo|ap[oó]lice|seguro|ipva|crlv|cnh|nota|comprovante|arquivo)/i.test(lower) &&
    !/\b(irpf|imposto\s+de\s+renda)\b/i.test(lower);

  if (pedidoGuardarDoc) {
    let midiaFinal = params.mediaUrl || null;
    let nomeFinal = params.fileName || null;

    if (!midiaFinal && params.chatId) {
      try {
        const msgAnt = await db.$queryRawUnsafe<Array<{ media_url: string | null; text: string | null }>>(
          `SELECT media_url, text FROM whatsapp_messages
           WHERE chat_id = $1 AND from_me = FALSE AND media_type IN ('document', 'image')
             AND media_url IS NOT NULL AND "timestamp" >= NOW() - INTERVAL '15 minutes'
           ORDER BY "timestamp" DESC LIMIT 1`,
          params.chatId
        );
        if (msgAnt[0]?.media_url) {
          midiaFinal = String(msgAnt[0].media_url);
          const txtAnt = String(msgAnt[0].text || '').replace(/^📄\s*/, '').trim();
          if (txtAnt && txtAnt.length <= 120) nomeFinal = txtAnt;
        }
      } catch {
        // ignora
      }
    }

    if (midiaFinal) {
      await ensureFinancasAssessorTables();
      const pasta = inferirPastaDocumento(`${limpo} ${nomeFinal || ''}`);
      const titulo = limpo
        .replace(/^(?:guard[ae]r?|salv[ae]r?|arquiv[ae]r?)\s+(?:ess[ea]\s+|est[ea]\s+|o\s+|a\s+)?/i, '')
        .trim()
        .slice(0, 100) || nomeFinal || 'Documento Pessoal';
      const arquivoData = midiaFinal.startsWith('data:') && midiaFinal.length <= 4 * 1024 * 1024 ? midiaFinal : null;
      const hoje = hojeBrasilia();
      const arquivoNome =
        nomeFinal || (midiaFinal.startsWith('data:application/pdf') ? `Documento_${hoje}.pdf` : `Documento_${hoje}.jpg`);

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_documentos (id, owner_key, pasta, titulo, arquivo_nome, arquivo_data, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        crypto.randomUUID(),
        ownerKey,
        pasta,
        titulo,
        arquivoNome,
        arquivoData
      );

      await params.enviarMensagem(
        params.sendJid,
        `🗂️ *Documento guardado no seu Cofre!*\n• *Título:* ${titulo}\n• *Pasta:* ${pasta}\n• *Arquivo:* ${arquivoNome}\n\n_Quando precisar dele, é só pedir aqui: "Me manda ${titulo.toLowerCase()}"!_`
      );
      return true;
    }
  }

  // Buscar e reenviar documento do Cofre (ou Pasta IRPF) no WhatsApp!
  const mBuscarDoc = limpo.match(
    /(?:me\s+mand[ae]|envi[ae]|cad[eê]|achei?|procur[ae]|buscar?|preciso\s+d[oa])\s+(?:o\s+|a\s+)?(?:meu\s+|minha\s+)?(.+)/i
  );
  if (
    mBuscarDoc &&
    /(garantia|contrato|documento|exame|laudo|ap[oó]lice|seguro|ipva|crlv|cnh|recibo|comprovante|pdf|irpf)/i.test(lower) &&
    !/\b(nfs-?e|nota\s+fiscal\s+de\s+servi[cç]o)\b/i.test(lower)
  ) {
    await ensureFinancasAssessorTables();
    const termo = mBuscarDoc[1].trim().replace(/[?!.]+$/, '');
    const tokens = termo
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['meu', 'minha', 'pdf', 'arquivo', 'foto', 'documento'].includes(w));

    const docs = await db.$queryRawUnsafe<
      Array<{ id: string; pasta: string; titulo: string; arquivo_nome: string; arquivo_data: string | null }>
    >(
      `SELECT id, pasta, titulo, arquivo_nome, arquivo_data
       FROM financas_pessoais_documentos
       WHERE owner_key = $1 AND arquivo_data IS NOT NULL
       ORDER BY created_at DESC LIMIT 80`,
      ownerKey
    );

    const encontrado =
      docs.find((d) => {
        const hay = `${d.titulo} ${d.arquivo_nome} ${d.pasta}`.toLowerCase();
        return tokens.length > 0 && tokens.some((t) => hay.includes(t));
      }) || (docs.length > 0 && /meus\s+documentos/i.test(lower) ? docs[0] : null);

    if (encontrado?.arquivo_data) {
      const ehPdf = encontrado.arquivo_data.startsWith('data:application/pdf');
      await params.enviarMensagem(
        params.sendJid,
        `🗂️ Encontrei no seu Cofre (*${encontrado.pasta}*): *${encontrado.titulo}*`,
        {
          mediaType: ehPdf ? 'document' : 'image',
          mediaUrl: encontrado.arquivo_data,
          fileName: encontrado.arquivo_nome || (ehPdf ? 'documento.pdf' : 'documento.jpg'),
          mimeType: ehPdf ? 'application/pdf' : 'image/jpeg',
        }
      );
      return true;
    }
  }

  return false;
}
