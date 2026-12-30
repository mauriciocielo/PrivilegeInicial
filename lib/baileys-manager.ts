import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  WASocket,
  downloadMediaMessage,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import path from 'path';
import fs from 'fs';
import QRCode from 'qrcode';
import { getEmailDbPool } from './email-db';
import { processIncomingMessage, ensureChatColumns } from './whatsapp-service';
import { updateMessageDeliveryAndReadStatus } from './campaign-read-tracker';
import {
  clearPostgresAuthState,
  hasPostgresAuthCreds,
  listPostgresAuthOwners,
  usePostgresAuthState,
} from './baileys-pg-auth';

interface BaileysSessionState {
  sock: WASocket | null;
  starting: boolean;
  qr: string | null;
  connected: boolean;
  reconnectTimer: any;
  sentWaIds: Set<string>;
}

const g = globalThis as unknown as {
  __baileysSessions?: Map<string, BaileysSessionState>;
  __baileysBooted?: boolean;
};

if (!g.__baileysSessions) {
  g.__baileysSessions = new Map<string, BaileysSessionState>();
}

function getSessionState(ownerId = 'default'): BaileysSessionState {
  const key = ownerId || 'default';
  let st = g.__baileysSessions!.get(key);
  if (!st) {
    st = {
      sock: null,
      starting: false,
      qr: null,
      connected: false,
      reconnectTimer: null,
      sentWaIds: new Set<string>(),
    };
    g.__baileysSessions!.set(key, st);
  }
  return st;
}

// Pasta onde ficam as sessões pareadas. Em produção (Railway) aponte WHATSAPP_AUTH_DIR
// para um volume persistente; sem ela, usa a raiz do projeto, como no ambiente de teste.
function getAuthRoot(): string {
  return path.resolve(process.env.WHATSAPP_AUTH_DIR || process.cwd());
}

function getAuthDir(ownerId = 'default'): string {
  const key = (ownerId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  if (key === 'default') {
    return path.join(getAuthRoot(), '.baileys_auth');
  }
  return path.join(getAuthRoot(), `.baileys_auth_${key}`);
}

export function buildChatIdForOwner(digits: string, ownerId = 'default'): string {
  const clean = digits.replace(/[^0-9]/g, '');
  if (!ownerId || ownerId === 'default') {
    return `chat_${clean}`;
  }
  return `${ownerId}_chat_${clean}`;
}

function getSock(ownerId = 'default'): WASocket | null {
  return getSessionState(ownerId).sock || null;
}

/**
 * Desembrulha mensagens encapsuladas do WhatsApp (mensagens temporárias, viewOnce, deviceSent, etc.)
 */
function unwrapWhatsAppMessage(message: any): any {
  if (!message) return null;
  if (message.ephemeralMessage?.message) {
    return unwrapWhatsAppMessage(message.ephemeralMessage.message);
  }
  if (message.viewOnceMessage?.message) {
    return unwrapWhatsAppMessage(message.viewOnceMessage.message);
  }
  if (message.viewOnceMessageV2?.message) {
    return unwrapWhatsAppMessage(message.viewOnceMessageV2.message);
  }
  if (message.viewOnceMessageV2Extension?.message) {
    return unwrapWhatsAppMessage(message.viewOnceMessageV2Extension.message);
  }
  if (message.documentWithCaptionMessage?.message) {
    return unwrapWhatsAppMessage(message.documentWithCaptionMessage.message);
  }
  if (message.deviceSentMessage?.message) {
    return unwrapWhatsAppMessage(message.deviceSentMessage.message);
  }
  if (message.editedMessage?.message?.protocolMessage?.editedMessage) {
    return unwrapWhatsAppMessage(message.editedMessage.message.protocolMessage.editedMessage);
  }
  return message;
}

/** Quantas mensagens do histórico importar por conversa ao conectar. */
const HISTORY_MSGS_PER_CHAT = 40;
/** Conversas com atividade nesses últimos dias (ou com não lidas) entram como "abertas". */
const HISTORY_OPEN_DAYS = 7;

function toUnixSeconds(ts: any): number {
  if (!ts) return 0;
  const n = Number(typeof ts === 'object' && typeof ts.toString === 'function' ? ts.toString() : ts);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Texto de uma mensagem do histórico, sem baixar mídia (mídia vira um rótulo). */
function describeHistoryMessage(u: any): string {
  if (!u) return '';
  const caption =
    u.imageMessage?.caption || u.videoMessage?.caption || u.documentMessage?.caption || '';
  const text = u.conversation || u.extendedTextMessage?.text || '';
  if (text) return String(text);
  if (u.imageMessage) return caption ? `📷 ${caption}` : '📷 Imagem';
  if (u.videoMessage) return caption ? `🎥 ${caption}` : '🎥 Vídeo';
  if (u.audioMessage) return '🎤 Mensagem de áudio';
  if (u.documentMessage) return `📄 ${u.documentMessage.fileName || 'Documento'}`;
  if (u.stickerMessage) return '🖼️ Figurinha';
  if (u.locationMessage || u.liveLocationMessage) return '📍 Localização';
  if (u.contactMessage || u.contactsArrayMessage) return '👤 Contato';
  return '';
}

/**
 * Importa as conversas e mensagens que o WhatsApp envia logo após conectar
 * (evento messaging-history.set). Não aciona o bot: é só histórico.
 */
async function syncHistoryBatch(params: {
  ownerId: string;
  chats?: any[];
  messages?: any[];
}): Promise<void> {
  const { ownerId } = params;
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureChatColumns(pool);

  type Agg = {
    chatId: string;
    phone: string;
    sendJid: string;
    isGroup: boolean;
    name: string;
    lastTs: number;
    lastText: string;
    unread: number;
    msgs: Array<{ key: any; fromMe: boolean; sender: string; text: string; ts: number }>;
  };
  const byChat = new Map<string, Agg>();

  const getAgg = (rawJid: string, key?: any): Agg | null => {
    if (!rawJid || rawJid.includes('broadcast') || rawJid.includes('status@') || rawJid.includes('@newsletter')) {
      return null;
    }
    const { phone, sendJid } = resolvePhoneFromJid(rawJid, key, ownerId);
    const isGroup = rawJid.endsWith('@g.us');
    if (!phone || (!isGroup && phone.length < 10)) return null;
    const chatId = buildChatIdForOwner(phone, ownerId);
    let agg = byChat.get(chatId);
    if (!agg) {
      agg = { chatId, phone, sendJid, isGroup, name: '', lastTs: 0, lastText: '', unread: 0, msgs: [] };
      byChat.set(chatId, agg);
    }
    return agg;
  };

  for (const ch of params.chats || []) {
    const rawId = String(ch?.id || '');
    const agg = getAgg(rawId, ch?.pnJid ? { remoteJidAlt: ch.pnJid } : undefined);
    if (!agg) continue;
    if (ch?.name) agg.name = String(ch.name).trim();
    agg.unread = Math.max(agg.unread, Number(ch?.unreadCount || 0));
    agg.lastTs = Math.max(agg.lastTs, toUnixSeconds(ch?.conversationTimestamp));
  }

  for (const m of params.messages || []) {
    const rawJid = String(m?.key?.remoteJid || '');
    const agg = getAgg(rawJid, m?.key);
    if (!agg || !m?.message) continue;
    const unwrapped = unwrapWhatsAppMessage(m.message);
    if (!unwrapped || unwrapped.reactionMessage || unwrapped.protocolMessage) continue;
    let text = describeHistoryMessage(unwrapped);
    if (!text) continue;
    const fromMe = !!m.key.fromMe;
    const sender = fromMe ? 'Consultor (Celular)' : String(m.pushName || agg.phone);
    if (agg.isGroup && !fromMe) text = `[${sender}]: ${text}`;
    if (!agg.isGroup && !fromMe && m.pushName && !agg.name) agg.name = String(m.pushName).trim();
    const ts = toUnixSeconds(m.messageTimestamp);
    agg.msgs.push({ key: m.key, fromMe, sender, text, ts });
    if (ts >= agg.lastTs) {
      agg.lastTs = ts;
      agg.lastText = text;
    }
  }

  const openSince = Date.now() / 1000 - HISTORY_OPEN_DAYS * 86400;
  let synced = 0;

  for (const agg of byChat.values()) {
    const baseName = agg.name || (agg.isGroup ? 'Grupo WhatsApp' : agg.phone);
    const displayName = agg.isGroup && !baseName.startsWith('👥') ? `👥 ${baseName}` : baseName;
    const isRecent = agg.unread > 0 || (agg.lastTs > 0 && agg.lastTs >= openSince);

    try {
      await pool.query(
        `INSERT INTO whatsapp_chats (id, owner_id, phone, name, remote_jid, last_message, last_message_time, unread_count, bot_enabled, crm_stage, ticket_status)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::bigint > 0 THEN to_timestamp($7::bigint) ELSE NULL END, $8, $9, 'em_atendimento', $10)
         ON CONFLICT (id) DO UPDATE SET
           name = CASE
             WHEN whatsapp_chats.name IS NULL OR whatsapp_chats.name = '' OR whatsapp_chats.name = '👥 Grupo WhatsApp'
               OR whatsapp_chats.name ~ '^[0-9+()\\s-]+$'
               THEN EXCLUDED.name
             ELSE whatsapp_chats.name
           END,
           remote_jid = COALESCE(whatsapp_chats.remote_jid, EXCLUDED.remote_jid),
           -- Chats criados só pela agenda/lista de grupos não têm mensagem, e o last_message_time
           -- deles é o padrão NOW() da tabela: nesse caso vale a data real vinda do histórico.
           last_message = CASE
             WHEN EXCLUDED.last_message <> '' AND EXCLUDED.last_message_time IS NOT NULL
               AND (COALESCE(whatsapp_chats.last_message, '') = '' OR whatsapp_chats.last_message_time IS NULL
                    OR EXCLUDED.last_message_time >= whatsapp_chats.last_message_time)
               THEN EXCLUDED.last_message
             ELSE whatsapp_chats.last_message
           END,
           last_message_time = CASE
             WHEN COALESCE(whatsapp_chats.last_message, '') = ''
               THEN COALESCE(EXCLUDED.last_message_time, whatsapp_chats.last_message_time)
             ELSE GREATEST(whatsapp_chats.last_message_time, EXCLUDED.last_message_time)
           END,
           unread_count = GREATEST(COALESCE(whatsapp_chats.unread_count, 0), EXCLUDED.unread_count),
           ticket_status = CASE
             WHEN EXCLUDED.ticket_status = 'aberto' AND whatsapp_chats.closed_at IS NULL THEN 'aberto'
             ELSE whatsapp_chats.ticket_status
           END`,
        [
          agg.chatId,
          ownerId,
          agg.phone,
          displayName,
          agg.sendJid,
          agg.lastText,
          Math.floor(agg.lastTs),
          agg.unread,
          !agg.isGroup,
          isRecent ? 'aberto' : 'encerrado',
        ]
      );
    } catch (e) {
      console.warn(`[Baileys:${ownerId}] Aviso ao importar conversa ${agg.chatId}:`, e);
      continue;
    }

    const recentMsgs = agg.msgs.sort((a, b) => a.ts - b.ts).slice(-HISTORY_MSGS_PER_CHAT);
    for (const msg of recentMsgs) {
      const waId = String(msg.key?.id || '');
      if (!waId) continue;
      await pool
        .query(
          `INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, wa_key, reactions, status, timestamp, sent_by)
           SELECT $1::text, $2::text, $3::text, $4::boolean, $5::text, $6::text, 'text', NULL, NULL, $7::jsonb, '[]'::jsonb, $8::text,
                  CASE WHEN $9::bigint > 0 THEN to_timestamp($9::bigint) ELSE NOW() END, $10::text
           WHERE NOT EXISTS (SELECT 1 FROM whatsapp_messages WHERE chat_id = $3::text AND wa_key->>'id' = $11::text)
           ON CONFLICT (id) DO NOTHING`,
          [
            (msg.fromMe ? 'msg_out_' : 'msg_hist_') + waId,
            ownerId,
            agg.chatId,
            msg.fromMe,
            msg.sender,
            msg.text,
            JSON.stringify(msg.key),
            msg.fromMe ? 'enviado' : 'recebido',
            Math.floor(msg.ts),
            msg.fromMe ? 'consultor' : 'cliente',
            waId,
          ]
        )
        .catch(() => {});
    }

    if (isRecent) syncContactProfilePic(agg.chatId, agg.sendJid, ownerId).catch(() => {});
    synced++;
  }

  if (synced > 0) {
    console.log(`[Baileys:${ownerId}] Histórico importado: ${synced} conversa(s).`);
    notifySocketIoClients('sync', ownerId);
  }
}

/**
 * Converte JIDs @lid (Linked Identity do WhatsApp) para o número de telefone real usando o mapeamento do Baileys
 */
export function resolvePhoneFromJid(
  remoteJid: string,
  msgKey?: any,
  ownerId = 'default'
): { phone: string; sendJid: string } {
  if (remoteJid.includes('@g.us')) {
    const groupId = remoteJid.split('@')[0].replace(/[^0-9-]/g, '');
    return { phone: groupId, sendJid: remoteJid };
  }

  const authDir = getAuthDir(ownerId);

  // 1. Verifica se o Baileys v7 forneceu remoteJidAlt ou participantAlt com @s.whatsapp.net
  const altJid = msgKey?.remoteJidAlt || msgKey?.participantAlt || '';
  if (altJid && altJid.includes('@s.whatsapp.net')) {
    const clean = altJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    if (clean.length >= 10) {
      return { phone: clean, sendJid: `${clean}@s.whatsapp.net` };
    }
  }

  // 2. Se for @lid, consulta o arquivo lid-mapping-<lid>_reverse.json salvo pelo Baileys
  if (remoteJid.includes('@lid')) {
    const lidId = remoteJid.split('@')[0].split(':')[0];
    const reverseFile = path.join(authDir, `lid-mapping-${lidId}_reverse.json`);
    if (fs.existsSync(reverseFile)) {
      try {
        const mappedPhone = JSON.parse(fs.readFileSync(reverseFile, 'utf8'));
        if (mappedPhone && typeof mappedPhone === 'string') {
          const clean = mappedPhone.replace(/[^0-9]/g, '');
          if (clean.length >= 10) {
            return { phone: clean, sendJid: `${clean}@s.whatsapp.net` };
          }
        }
      } catch {}
    }
    return { phone: lidId, sendJid: remoteJid };
  }

  const cleanPhone = remoteJid.split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
  return { phone: cleanPhone, sendJid: `${cleanPhone}@s.whatsapp.net` };
}

/**
 * Normaliza números brasileiros e resolve o JID real registrado no WhatsApp
 */
export async function resolveWhatsAppJid(
  sock: WASocket,
  phoneOrChatId: string,
  ownerId = 'default'
): Promise<string> {
  if (phoneOrChatId.includes('@g.us') || phoneOrChatId.includes('@s.whatsapp.net') || phoneOrChatId.includes('@lid')) {
    return phoneOrChatId;
  }

  const pool = getEmailDbPool();
  const authDir = getAuthDir(ownerId);

  if (pool) {
    try {
      const cleanDigits = phoneOrChatId.replace(/^.*_chat_/, '').replace(/^chat_/, '').replace(/[^0-9]/g, '');
      const chatId = phoneOrChatId.includes('chat_')
        ? phoneOrChatId
        : buildChatIdForOwner(cleanDigits, ownerId);
      const res = await pool.query(
        `SELECT remote_jid, phone FROM whatsapp_chats WHERE COALESCE(owner_id, 'default') = $2 AND (id = $1 OR phone = $3) ORDER BY (id = $1) DESC LIMIT 1`,
        [chatId, ownerId, cleanDigits]
      );
      if (res.rows[0]?.remote_jid && res.rows[0].remote_jid.includes('@')) {
        return res.rows[0].remote_jid;
      }
    } catch {}
  }

  if (phoneOrChatId.includes('@s.whatsapp.net') || phoneOrChatId.includes('@lid') || phoneOrChatId.includes('@g.us')) {
    return phoneOrChatId;
  }

  let digits = phoneOrChatId.replace(/^.*_chat_/, '').replace(/^chat_/, '').replace(/[^0-9]/g, '');

  if (digits.length === 10 || digits.length === 11) {
    digits = '55' + digits;
  }

  const reverseFile = path.join(authDir, `lid-mapping-${digits}_reverse.json`);
  if (fs.existsSync(reverseFile)) {
    try {
      const mapped = JSON.parse(fs.readFileSync(reverseFile, 'utf8'));
      if (mapped) digits = String(mapped).replace(/[^0-9]/g, '');
    } catch {}
  }

  try {
    const candidates = [digits];
    if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
      candidates.push(digits.slice(0, 4) + digits.slice(5));
    } else if (digits.startsWith('55') && digits.length === 12) {
      candidates.push(digits.slice(0, 4) + '9' + digits.slice(4));
    }

    for (const num of candidates) {
      const results = await sock.onWhatsApp(num);
      const found = results?.[0];
      if (found && found.exists && found.jid) {
        if (pool) {
          const cid = phoneOrChatId.includes('chat_')
            ? phoneOrChatId
            : buildChatIdForOwner(digits, ownerId);
          await pool
            .query(`UPDATE whatsapp_chats SET remote_jid = $1 WHERE id = $2`, [found.jid, cid])
            .catch(() => {});
        }
        return found.jid;
      }
    }
  } catch (e) {
    console.warn(`[Baileys:${ownerId}] Aviso ao consultar onWhatsApp:`, e);
  }

  return `${digits}@s.whatsapp.net`;
}

/**
 * Verifica ao vivo no WhatsApp conectado (Baileys) se o número possui conta ativa.
 * Se o socket não estiver conectado, retorna `conectado: false`.
 */
export async function verificarNumeroNoWhatsApp(
  phoneOrChatId: string,
  ownerId = 'default'
): Promise<{ conectado: boolean; existe: boolean; jid?: string }> {
  const sock = await ensureBaileysConnected(true, ownerId);
  if (!sock) return { conectado: false, existe: false };

  let digits = phoneOrChatId.replace(/^.*_chat_/, '').replace(/^chat_/, '').replace(/[^0-9]/g, '');
  if (digits.length === 10 || digits.length === 11) {
    digits = '55' + digits;
  }
  if (digits.length < 10) return { conectado: true, existe: false };

  const candidates = [digits];
  if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
    candidates.push(digits.slice(0, 4) + digits.slice(5));
  } else if (digits.startsWith('55') && digits.length === 12) {
    candidates.push(digits.slice(0, 4) + '9' + digits.slice(4));
  }

  try {
    for (const num of candidates) {
      const results = await sock.onWhatsApp(num);
      const found = results?.[0];
      if (found && found.exists && found.jid) {
        return { conectado: true, existe: true, jid: found.jid };
      }
    }
    return { conectado: true, existe: false };
  } catch {
    // Em erro transitório de consulta, permite tentar o envio normal
    return { conectado: true, existe: true };
  }
}

/**
 * Busca a foto de perfil do contato no WhatsApp e salva no banco
 */
export async function syncContactProfilePic(
  chatId: string,
  jid: string,
  ownerId = 'default'
): Promise<string | null> {
  const sock = getSock(ownerId);
  if (!sock) return null;

  try {
    const picUrl = await sock.profilePictureUrl(jid, 'image').catch(() => null);
    if (picUrl) {
      const pool = getEmailDbPool();
      if (pool) {
        await pool.query(`UPDATE whatsapp_chats SET profile_pic = $1 WHERE id = $2`, [picUrl, chatId]);
      }
      return picUrl;
    }
  } catch {}
  return null;
}

const lastPicBatchSyncByOwner = new Map<string, number>();

/**
 * Busca em segundo plano (com throttle e espaçamento seguro) as fotos de perfil
 * das pessoas e grupos que ainda estão sem `profile_pic` no banco.
 */
export async function syncMissingProfilePicsForOwner(
  ownerId = 'default',
  limit = 45
): Promise<number> {
  const sock = getSock(ownerId);
  if (!sock?.user?.id) return 0;

  const now = Date.now();
  const last = lastPicBatchSyncByOwner.get(ownerId) || 0;
  if (now - last < 45_000) return 0;
  lastPicBatchSyncByOwner.set(ownerId, now);

  const pool = getEmailDbPool();
  if (!pool) return 0;

  const rows = await pool
    .query(
      `SELECT id, phone, remote_jid
         FROM whatsapp_chats
        WHERE COALESCE(owner_id, 'default') = $1
          AND (profile_pic IS NULL OR profile_pic = '')
        ORDER BY last_message_time DESC NULLS LAST
        LIMIT $2`,
      [ownerId, limit]
    )
    .catch(() => null);

  let atualizadas = 0;
  for (const row of rows?.rows || []) {
    const rawJid = String(row.remote_jid || '').trim();
    const digits = String(row.phone || '').replace(/\D/g, '');
    const targetJid = rawJid || (digits ? `${digits}@s.whatsapp.net` : '');
    if (!targetJid) continue;
    const url = await syncContactProfilePic(String(row.id), targetJid, ownerId).catch(() => null);
    if (url) atualizadas++;
    await new Promise((r) => setTimeout(r, 120));
  }
  return atualizadas;
}

export function peekBaileysSessionStatus(ownerId = 'default'): {
  status: 'conectado' | 'qrcode' | 'conectando' | 'desconectado';
  qr_code: string | null;
} {
  const st = g.__baileysSessions?.get(ownerId || 'default');
  if (!st) return { status: 'desconectado', qr_code: null };
  if (st.sock && st.connected && st.sock.user) {
    return { status: 'conectado', qr_code: null };
  }
  if (st.qr) {
    return { status: 'qrcode', qr_code: st.qr };
  }
  if (st.starting || (ehSessaoConsorcio(ownerId) && (st.sock || st.reconnectTimer))) {
    return { status: 'conectando', qr_code: null };
  }
  return { status: 'desconectado', qr_code: null };
}

export async function getLiveBaileysQR(
  ownerId = 'default'
): Promise<{ qr_code: string | null; status: string }> {
  const st = getSessionState(ownerId);
  if (st.sock && st.connected && st.sock.user) {
    return { qr_code: null, status: 'conectado' };
  }

  if (st.qr) {
    return { qr_code: st.qr, status: 'qrcode' };
  }

  startBaileysSocket(false, ownerId).catch(err =>
    console.error(`[Baileys:${ownerId}] Erro ao iniciar socket:`, err)
  );

  for (let i = 0; i < 16; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (st.qr) {
      return { qr_code: st.qr, status: 'qrcode' };
    }
    if (st.sock?.user && st.connected) {
      return { qr_code: null, status: 'conectado' };
    }
  }

  return { qr_code: st.qr || null, status: st.qr ? 'qrcode' : 'conectando' };
}

/**
 * Garante que o socket Baileys da sessão do usuário está ativo caso já existam credenciais salvas em disco
 */
export async function ensureBaileysConnected(
  waitForOpen = true,
  ownerId = 'default'
): Promise<WASocket | null> {
  const st = getSessionState(ownerId);
  if (st.sock && st.connected) {
    return st.sock;
  }

  if (st.sock || st.starting) {
    if (!waitForOpen) return st.sock || null;
    for (let i = 0; i < 10; i++) {
      if (st.sock && st.connected) {
        return st.sock;
      }
      await new Promise(r => setTimeout(r, 500));
    }
    return st.sock || null;
  }

  const credsFile = path.join(getAuthDir(ownerId), 'creds.json');
  const hasSavedAuth = fs.existsSync(credsFile) || (await hasPostgresAuthCreds(ownerId));
  if (hasSavedAuth) {
    if (!waitForOpen) {
      startBaileysSocket(false, ownerId).catch(err =>
        console.error(`[Baileys:${ownerId}] Auto-connect erro:`, err)
      );
      return st.sock || null;
    }

    await startBaileysSocket(false, ownerId);
    for (let i = 0; i < 10; i++) {
      if (st.sock && st.connected) {
        return st.sock;
      }
      await new Promise(r => setTimeout(r, 500));
    }
  }

  return st.sock || null;
}

/**
 * Inicializa automaticamente todas as sessões Baileys salvas em disco ou no PostgreSQL
 * para que o sistema funcione em 2º plano 24h mesmo após deploys/restarts no Railway.
 */
export async function bootAllSavedBaileysSessions(): Promise<string[]> {
  const owners = new Set<string>();

  try {
    const pgOwners = await listPostgresAuthOwners();
    for (const o of pgOwners) owners.add(o);
  } catch {}

  try {
    const rootDir = getAuthRoot();
    const entries = fs.readdirSync(rootDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name === '.baileys_auth') {
        if (fs.existsSync(path.join(rootDir, entry.name, 'creds.json'))) {
          owners.add('default');
        }
      } else if (entry.name.startsWith('.baileys_auth_')) {
        if (fs.existsSync(path.join(rootDir, entry.name, 'creds.json'))) {
          owners.add(entry.name.replace('.baileys_auth_', ''));
        }
      }
    }
  } catch {}

  const pool = getEmailDbPool();
  if (pool) {
    try {
      const res = await pool.query(
        `SELECT id FROM whatsapp_config WHERE status = 'conectado'`
      );
      for (const r of res.rows) {
        if (r.id) owners.add(r.id);
      }
    } catch {}
  }

  const started: string[] = [];
  for (const ownerId of owners) {
    const credsFile = path.join(getAuthDir(ownerId), 'creds.json');
    const hasAuth = fs.existsSync(credsFile) || (await hasPostgresAuthCreds(ownerId));
    if (hasAuth) {
      ensureBaileysConnected(false, ownerId).catch(() => {});
      started.push(ownerId);
    }
  }

  g.__baileysBooted = true;
  return started;
}

function notifySocketIoClients(
  chatId: string,
  ownerId = 'default',
  extra?: Record<string, any>
) {
  try {
    const io = (globalThis as any).io;
    if (io) {
      io.emit('whatsapp_update', {
        chatId,
        ownerId,
        timestamp: Date.now(),
        ...(extra || {}),
      });
    }
  } catch {}
}

export async function startBaileysSocket(
  forceReset = false,
  ownerId = 'default'
): Promise<void> {
  const st = getSessionState(ownerId);
  const authDir = getAuthDir(ownerId);

  if (!whatsappPodeConectarNesteProcesso()) {
    if (!avisoConexaoLocalDada) {
      avisoConexaoLocalDada = true;
      console.warn(
        '[Baileys] WhatsApp não conecta neste servidor (fora da produção): derrubaria a conexão do Railway. Para conectar mesmo assim, use WHATSAPP_LOCAL=1.'
      );
    }
    return;
  }

  if (!forceReset && (st.starting || st.connected || st.sock)) {
    return;
  }
  st.starting = true;

  if (st.reconnectTimer) {
    clearTimeout(st.reconnectTimer);
    st.reconnectTimer = null;
  }

  try {
    if (st.sock) {
      try {
        st.sock.ev.removeAllListeners('connection.update');
        st.sock.ev.removeAllListeners('messages.upsert');
        st.sock.ev.removeAllListeners('messages.update');
        st.sock.ev.removeAllListeners('message-receipt.update');
        st.sock.ev.removeAllListeners('contacts.upsert');
        st.sock.ev.removeAllListeners('contacts.update');
        st.sock.ev.removeAllListeners('messaging-history.set');
        st.sock.ev.removeAllListeners('chats.upsert');
        st.sock.ev.removeAllListeners('creds.update');
        st.sock.end(undefined);
      } catch {}
      st.sock = null;
    }

    if (forceReset) {
      st.qr = null;
      st.connected = false;
      await clearPostgresAuthState(ownerId);
      if (fs.existsSync(authDir)) {
        try {
          fs.rmSync(authDir, { recursive: true, force: true });
        } catch {}
      }
    }

    const { state, saveCreds } = await usePostgresAuthState(ownerId, authDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({
      version: [2, 3000, 1015901307] as [number, number, number],
    }));

    const logger = pino({ level: 'silent' });

    const sock = makeWASocket({
      version,
      logger,
      printQRInTerminal: false,
      auth: state,
      browser: ['Privilege Contabilidade', 'Chrome', '124.0.0.0'],
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      keepAliveIntervalMs: 15000,
      syncFullHistory: ownerId.startsWith('pessoal_'),
    });

    st.sock = sock;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async update => {
      if (st.sock !== sock) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        console.log(`[Baileys:${ownerId}] Novo QR Code autêntico recebido do WhatsApp!`);
        try {
          const qrBase64 = await QRCode.toDataURL(qr, {
            width: 360,
            margin: 2,
            color: { dark: '#000000', light: '#ffffff' },
          });
          // A conversão pode terminar depois do pareamento ou da troca de socket.
          if (ehSessaoConsorcio(ownerId) && (st.sock !== sock || st.connected)) return;
          st.qr = qrBase64;
          st.connected = false;

          const pool = getEmailDbPool();
          if (pool) {
            await pool.query(
              `INSERT INTO whatsapp_config (id, provider, status, qr_code, updated_at)
               VALUES ($1, 'baileys', 'qrcode', $2, NOW())
               ON CONFLICT (id) DO UPDATE SET qr_code = EXCLUDED.qr_code, status = 'qrcode', updated_at = NOW()`,
              [ownerId, qrBase64]
            );
          }
        } catch (e) {
          console.error(`[Baileys:${ownerId}] Erro ao converter QR para base64:`, e);
        }
      }

      if (connection === 'open') {
        console.log(`[Baileys:${ownerId}] WhatsApp conectado e escutando em segundo plano!`);
        st.qr = null;
        st.connected = true;
        st.starting = false;
        iniciarWorkerOutboxWhatsApp();
        const phone = sock.user?.id ? sock.user.id.split(':')[0] : 'Conectado';
        const name = sock.user?.name || 'Privilege Contabilidade';

        const pool = getEmailDbPool();
        if (pool) {
          await pool.query(
            `INSERT INTO whatsapp_config (id, provider, status, phone_number, profile_name, qr_code, updated_at)
             VALUES ($1, 'baileys', 'conectado', $2, $3, NULL, NOW())
             ON CONFLICT (id) DO UPDATE SET status = 'conectado', phone_number = EXCLUDED.phone_number, profile_name = EXCLUDED.profile_name, qr_code = NULL, updated_at = NOW()`,
            [ownerId, '+' + phone, name]
          );

          if (ownerId.startsWith('pessoal_')) {
            import('./whats-pessoal-perfil')
              .then(({ agendarAprendizadoPerfilAposSync }) => agendarAprendizadoPerfilAposSync(ownerId))
              .catch(() => {});
          }

          try {
            const chatsRes = await pool.query(
              `SELECT id, phone, remote_jid FROM whatsapp_chats WHERE COALESCE(owner_id, 'default') = $1 LIMIT 30`,
              [ownerId]
            );
            for (const row of chatsRes.rows) {
              const targetJid = row.remote_jid || `${row.phone.replace(/[^0-9]/g, '')}@s.whatsapp.net`;
              syncContactProfilePic(row.id, targetJid, ownerId).catch(() => {});
            }
          } catch {}

          // Sincroniza grupos participantes do WhatsApp conectado
          sock
            .groupFetchAllParticipating()
            .then(async (groupsMap: Record<string, any>) => {
              const entries = Object.values(groupsMap || {});
              if (entries.length === 0) return;
              await ensureChatColumns(pool);
              for (const g of entries) {
                const gid = String(g?.id || '');
                if (!gid.endsWith('@g.us')) continue;
                const cleanGroupPhone = gid.split('@')[0].replace(/[^0-9-]/g, '');
                const chatId = buildChatIdForOwner(cleanGroupPhone, ownerId);
                const subject = String(g?.subject || 'Grupo WhatsApp').trim();
                const displayName = subject.startsWith('👥') ? subject : `👥 ${subject}`;
                await pool
                  .query(
                    `INSERT INTO whatsapp_chats (id, owner_id, phone, name, remote_jid, last_message, last_message_time, unread_count, bot_enabled, crm_stage, ticket_status)
                     VALUES ($1, $2, $3, $4, $5, '', NOW(), 0, FALSE, 'em_atendimento', 'aberto')
                     ON CONFLICT (id) DO UPDATE SET
                       name = EXCLUDED.name,
                       remote_jid = EXCLUDED.remote_jid,
                       bot_enabled = FALSE`,
                    [chatId, ownerId, cleanGroupPhone, displayName, gid]
                  )
                  .catch(() => {});
                syncContactProfilePic(chatId, gid, ownerId).catch(() => {});
              }
              notifySocketIoClients('sync', ownerId);
            })
            .catch(() => {});
        }
      }

      if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as any)?.output?.statusCode;
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        const isReplaced = statusCode === DisconnectReason.connectionReplaced;
        if (ehSessaoConsorcio(ownerId) && st.sock === sock) st.qr = null;

        st.connected = false;
        st.starting = false;
        if (st.sock === sock) {
          st.sock = null;
        }

        console.log(`[Baileys:${ownerId}] Conexão fechada (code=${statusCode}).`);

        if (isLoggedOut) {
          // O WhatsApp desconectou este aparelho: as credenciais não servem mais. Sem apagá-las,
          // o daemon tentava reconectar a cada 30s para sempre. Para voltar, é só ler um QR novo.
          st.qr = null;
          await clearPostgresAuthState(ownerId).catch(() => {});
          if (fs.existsSync(authDir)) {
            try {
              fs.rmSync(authDir, { recursive: true, force: true });
            } catch {}
          }
          const pool = getEmailDbPool();
          if (pool) {
            await pool
              .query(`UPDATE whatsapp_config SET status = 'desconectado' WHERE id = $1`, [ownerId])
              .catch((err) => console.error(`[Baileys:${ownerId}] Falha ao marcar desconectado:`, err?.message));
          }
        } else if (!isReplaced) {
          if (st.reconnectTimer) clearTimeout(st.reconnectTimer);
          st.reconnectTimer = setTimeout(() => {
            st.reconnectTimer = null;
            startBaileysSocket(false, ownerId).catch(console.error);
          }, 4000);
        }
      }
    });

    // Recepção ao vivo de mensagens (funciona mesmo sem a tela aberta)
    sock.ev.on('messages.upsert', async ({ messages: msgs, type }) => {
      if (type !== 'notify' && type !== 'append') return;

      for (const m of msgs) {
        if (!m.message) continue;
        const rawJid = m.key.remoteJid || '';
        if (!rawJid || rawJid.includes('broadcast') || rawJid.includes('status@') || rawJid.includes('@newsletter')) {
          continue;
        }
        const isGroup = rawJid.endsWith('@g.us');

        if (m.key.id && st.sentWaIds.has(m.key.id)) {
          continue;
        }

        const unwrapped = unwrapWhatsAppMessage(m.message);
        if (!unwrapped) continue;

        const { phone: cleanPhone, sendJid } = resolvePhoneFromJid(rawJid, m.key, ownerId);
        if (!cleanPhone) continue;

        const chatId = buildChatIdForOwner(cleanPhone, ownerId);
        const senderName = m.pushName || cleanPhone;
        let chatDisplayName = senderName;
        if (isGroup) {
          const meta = await sock.groupMetadata(rawJid).catch(() => null);
          const subj = meta?.subject ? String(meta.subject).trim() : 'Grupo WhatsApp';
          chatDisplayName = subj.startsWith('👥') ? subj : `👥 ${subj}`;
        }
        const pool = getEmailDbPool();

        // Trata reação recebida
        if (unwrapped.reactionMessage) {
          const emoji = unwrapped.reactionMessage.text || '';
          const targetWaId = unwrapped.reactionMessage.key?.id;
          if (pool && targetWaId && emoji) {
            await pool
              .query(
                `UPDATE whatsapp_messages 
                 SET reactions = COALESCE(reactions, '[]'::jsonb) || $1::jsonb
                 WHERE chat_id = $2 AND (wa_key->>'id' = $3 OR id = $3)`,
                [JSON.stringify([emoji]), chatId, targetWaId]
              )
              .catch(() => {});
            notifySocketIoClients(chatId, ownerId);
          }
          continue;
        }

        let text =
          unwrapped.conversation ||
          unwrapped.extendedTextMessage?.text ||
          unwrapped.imageMessage?.caption ||
          unwrapped.videoMessage?.caption ||
          unwrapped.documentMessage?.caption ||
          '';

        let mediaType = 'text';
        let mediaUrl: string | null = null;
        let fileName: string | null = null;

        try {
          if (unwrapped.imageMessage) {
            mediaType = 'image';
            const buf = (await downloadMediaMessage(m, 'buffer', {})) as Buffer;
            const mime = unwrapped.imageMessage.mimetype || 'image/jpeg';
            mediaUrl = `data:${mime};base64,${buf.toString('base64')}`;
            if (!text) text = '📷 Imagem';
          } else if (unwrapped.audioMessage) {
            mediaType = 'audio';
            let buf: Buffer;
            try {
              buf = (await downloadMediaMessage(m, 'buffer', {})) as Buffer;
            } catch {
              await new Promise((r) => setTimeout(r, 800));
              const noopLogger: any = {
                level: 'silent',
                trace: () => {},
                debug: () => {},
                info: () => {},
                warn: () => {},
                error: () => {},
                fatal: () => {},
                child: () => noopLogger,
              };
              buf = (await downloadMediaMessage(
                m,
                'buffer',
                {},
                { logger: noopLogger, reuploadRequest: sock.updateMediaMessage }
              )) as Buffer;
            }
            const mime = unwrapped.audioMessage.mimetype || 'audio/ogg; codecs=opus';
            mediaUrl = `data:${mime};base64,${buf.toString('base64')}`;
            if (!text) text = '🎤 Mensagem de áudio';
          } else if (unwrapped.documentMessage) {
            mediaType = 'document';
            fileName = unwrapped.documentMessage.fileName || 'documento.pdf';
            const buf = (await downloadMediaMessage(m, 'buffer', {})) as Buffer;
            const mime = unwrapped.documentMessage.mimetype || 'application/pdf';
            mediaUrl = `data:${mime};base64,${buf.toString('base64')}`;
            if (!text) text = `📄 ${fileName}`;
          }
        } catch (mediaErr) {
          console.warn(`[Baileys:${ownerId}] Aviso ao baixar mídia:`, mediaErr);
        }

        if (!text && !mediaUrl) continue;

        if (isGroup && !m.key.fromMe && text) {
          text = `[${senderName}]: ${text}`;
        }

        console.log(
          `[Baileys:${ownerId}] Mensagem (${m.key.fromMe ? 'Enviada pelo Celular' : 'Recebida'}) de ${senderName} (${cleanPhone}): "${text.slice(0, 60)}"`
        );

        const profilePic = await sock.profilePictureUrl(sendJid, 'image').catch(() => null);

        if (m.key.fromMe) {
          if (pool) {
            await ensureChatColumns(pool);
            const msgId = 'msg_out_' + (m.key.id || Date.now());
            await pool
              .query(
                `INSERT INTO whatsapp_chats (id, owner_id, phone, name, profile_pic, remote_jid, last_message, last_message_time, unread_count, bot_enabled, crm_stage)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), 0, $8, 'em_atendimento')
                 ON CONFLICT (id) DO UPDATE SET
                   profile_pic = COALESCE(EXCLUDED.profile_pic, whatsapp_chats.profile_pic),
                   remote_jid = COALESCE(EXCLUDED.remote_jid, whatsapp_chats.remote_jid),
                   last_message = EXCLUDED.last_message,
                   last_message_time = NOW()`,
                [chatId, ownerId, cleanPhone, cleanPhone, profilePic, sendJid, text, !isGroup]
              )
              .catch(() => {});

            await pool
              .query(
                `INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, wa_key, reactions, status, timestamp, sent_by)
                 VALUES ($1, $2, $3, TRUE, 'Consultor (Celular)', $4, $5, $6, $7, $8, '[]'::jsonb, 'enviado', NOW(), 'consultor')
                 ON CONFLICT (id) DO NOTHING`,
                [
                  msgId,
                  ownerId,
                  chatId,
                  text,
                  mediaType,
                  mediaUrl,
                  fileName,
                  JSON.stringify(m.key),
                ]
              )
              .catch(() => {});
            notifySocketIoClients(chatId, ownerId);
            if (ownerId.startsWith('pessoal_')) {
              // Só ativa pausa manual (24h) se NÃO for eco do que a IA acabou de enviar.
              // O eco é reconhecido pelo texto: por tempo, o dono respondendo logo após a IA era confundido com eco
              // e a IA continuava respondendo por cima dele.
              import('./whats-pessoal-guardas')
                .then(async ({ ehEcoDeEnvioDaIa }) => {
                  if (ehEcoDeEnvioDaIa(cleanPhone, text || '')) return;
                  await pool
                    .query(
                      `UPDATE whats_pessoal_triagem
                          SET status = 'respondido_manual', updated_at = NOW()
                        WHERE owner_id = $1 AND chat_id = $2 AND status = 'pendente'`,
                      [ownerId, chatId]
                    )
                    .catch(() => {});
                  const { registrarPausaManualChat } = await import('./whats-pessoal-automacao');
                  await registrarPausaManualChat(ownerId, chatId, cleanPhone);
                  const { notificarMensagemManualParaAprendizado } = await import('./whats-pessoal-perfil');
                  notificarMensagemManualParaAprendizado(ownerId);
                })
                .catch(() => {});
            }
          }
          continue;
        }

        let mentionedMe = false;
        if (isGroup) {
          const ctxInfo =
            unwrapped.extendedTextMessage?.contextInfo ||
            unwrapped.imageMessage?.contextInfo ||
            unwrapped.videoMessage?.contextInfo ||
            unwrapped.documentMessage?.contextInfo ||
            unwrapped.audioMessage?.contextInfo ||
            null;
          const ownJidBase = String(sock.user?.id || '').split(':')[0].split('@')[0].replace(/\D/g, '');
          const ownLidBase = String((sock.user as any)?.lid || '').split(':')[0].split('@')[0];
          const mentionedJids: string[] = Array.isArray(ctxInfo?.mentionedJid) ? ctxInfo.mentionedJid : [];
          const quotedParticipant = String(ctxInfo?.participant || '');
          const checkMatchesMe = (jid: string) => {
            if (!jid) return false;
            const left = jid.split(':')[0].split('@')[0];
            const digits = left.replace(/\D/g, '');
            if (ownJidBase && digits && (digits === ownJidBase || digits.endsWith(ownJidBase.slice(-8)))) {
              return true;
            }
            if (ownLidBase && left && left === ownLidBase) return true;
            return false;
          };
          mentionedMe =
            mentionedJids.some(checkMatchesMe) ||
            (Boolean(quotedParticipant) && checkMatchesMe(quotedParticipant));
        }

        const incoming = await processIncomingMessage({
          ownerId,
          chatId,
          phone: cleanPhone,
          name: chatDisplayName,
          text,
          profilePic: profilePic || undefined,
          mediaType,
          mediaUrl: mediaUrl || undefined,
          fileName: fileName || undefined,
          waKey: m.key,
          remoteJid: sendJid,
          isGroup,
          mentionedMe,
        });

        if (incoming.duplicate) continue;
        notifySocketIoClients(chatId, ownerId, {
          isNewMessage: true,
          fromMe: false,
          senderName,
          phone: cleanPhone,
          preview: text.slice(0, 140),
          mediaType,
          profilePic: profilePic || undefined,
        });
      }
    });

    // Rastreia entrega e visualização (check azul) das mensagens enviadas
    sock.ev.on('messages.update', async (updates) => {
      for (const u of updates) {
        const waId = u.key?.id;
        const status = Number(u.update?.status || 0);
        if (!waId || status < 3) continue;
        const deliveryStatus = status >= 4 ? 'visualizado' : 'entregue';
        updateMessageDeliveryAndReadStatus(waId, deliveryStatus).catch(() => {});
        if (ownerId.startsWith('consorcio_')) {
          registrarLeituraBoletoConsorcio(waId, status >= 4 ? 'visto' : 'entregue', String(u.key?.remoteJid || '')).catch(() => {});
        }
      }
    });

    // Em grupo, a confirmação chega por participante: guarda quem viu o boleto
    sock.ev.on('message-receipt.update', async (recibos: any[]) => {
      if (!ownerId.startsWith('consorcio_')) return;
      for (const r of recibos || []) {
        const waId = r?.key?.id;
        if (!waId || !r?.key?.fromMe) continue;
        const viu = Boolean(r?.receipt?.readTimestamp || r?.receipt?.playedTimestamp);
        const participante = String(r?.receipt?.userJid || '');
        registrarLeituraBoletoConsorcio(waId, viu ? 'visto' : 'entregue', participante).catch(() => {});
      }
    });

    // Sincroniza contatos da agenda do WhatsApp conectado para busca na caixa de entrada e campanhas
    const syncContactsBatch = async (contactsList: any[]) => {
      if (!Array.isArray(contactsList) || contactsList.length === 0) return;
      const pool = getEmailDbPool();
      if (!pool) return;
      await ensureChatColumns(pool);

      let synced = 0;
      for (const c of contactsList) {
        const rawId = String(c?.id || '');
        if (!rawId || rawId.includes('broadcast') || rawId.includes('status@')) {
          continue;
        }
        const isGroupItem = rawId.endsWith('@g.us');
        const altPhone = (c as any)?.phoneNumber ? String((c as any).phoneNumber) : '';
        const { phone: cleanPhone, sendJid } = resolvePhoneFromJid(
          rawId,
          altPhone ? { remoteJidAlt: `${altPhone.replace(/\D/g, '')}@s.whatsapp.net` } : undefined,
          ownerId
        );
        if (!cleanPhone || cleanPhone.length < 10) continue;

        const savedName = String(c?.name || c?.verifiedName || c?.notify || '').trim();
        const displayName = isGroupItem
          ? savedName
            ? savedName.startsWith('👥')
              ? savedName
              : `👥 ${savedName}`
            : '👥 Grupo WhatsApp'
          : savedName || cleanPhone;
        const chatId = buildChatIdForOwner(cleanPhone, ownerId);

        await pool
          .query(
            `INSERT INTO whatsapp_chats (id, owner_id, phone, name, remote_jid, last_message, unread_count, bot_enabled, crm_stage, ticket_status)
             VALUES ($1, $2, $3, $4, $5, '', 0, $7, 'novo', 'encerrado')
             ON CONFLICT (id) DO UPDATE SET
               name = CASE
                 WHEN $6 <> '' AND (whatsapp_chats.name IS NULL OR whatsapp_chats.name = '' OR whatsapp_chats.name ~ '^[0-9+()\\s-]+$')
                   THEN $4
                 ELSE whatsapp_chats.name
               END,
               remote_jid = COALESCE(EXCLUDED.remote_jid, whatsapp_chats.remote_jid)`,
            [chatId, ownerId, cleanPhone, displayName, sendJid, savedName, !isGroupItem]
          )
          .catch(() => {});
        synced++;
      }

      if (synced > 0) {
        notifySocketIoClients('sync', ownerId);
      }
    };

    sock.ev.on('contacts.upsert', (contacts) => {
      syncContactsBatch(contacts).catch(() => {});
    });

    sock.ev.on('contacts.update', (updates) => {
      syncContactsBatch(updates).catch(() => {});
    });

    sock.ev.on('chats.upsert', (chatsList) => {
      const mapped = (chatsList || []).map((ch: any) => ({
        id: ch?.id,
        name: ch?.name,
        phoneNumber: ch?.pnJid,
      }));
      syncContactsBatch(mapped).catch(() => {});
    });

    sock.ev.on('messaging-history.set', ({ contacts, chats: histChats, messages: histMessages }) => {
      // Contatos primeiro (nomes da agenda); depois conversas e mensagens com data real
      (async () => {
        if (Array.isArray(contacts) && contacts.length > 0) {
          await syncContactsBatch(contacts).catch(() => {});
        }
        await syncHistoryBatch({
          ownerId,
          chats: Array.isArray(histChats) ? histChats : [],
          messages: Array.isArray(histMessages) ? histMessages : [],
        });
        if (ownerId.startsWith('pessoal_')) {
          syncMissingProfilePicsForOwner(ownerId, 60).catch(() => {});
          import('./whats-pessoal-perfil')
            .then(({ agendarAprendizadoPerfilAposSync }) => agendarAprendizadoPerfilAposSync(ownerId))
            .catch(() => {});
        }
      })().catch(err => console.warn(`[Baileys:${ownerId}] Aviso ao importar histórico:`, err));
    });
  } catch (err) {
    console.error(`[Baileys:${ownerId}] Falha geral no startBaileysSocket:`, err);
  } finally {
    st.starting = false;
  }
}

export function getBaileysSocketForOwner(ownerId = 'default'): WASocket | null {
  return getSessionState(ownerId).sock;
}

/**
 * Lista todas as sessões Baileys atualmente carregadas em memória (independente do formato do ownerId).
 */
export function listarSessoesBaileysAtivas(): Array<{
  ownerId: string;
  connected: boolean;
  userId: string;
  sock: WASocket | null;
}> {
  const result: Array<{ ownerId: string; connected: boolean; userId: string; sock: WASocket | null }> = [];
  for (const [ownerId, st] of g.__baileysSessions!.entries()) {
    const userId = String(st.sock?.user?.id || '');
    const connected = Boolean(st.connected || (st.sock && userId));
    result.push({ ownerId, connected, userId, sock: st.sock });
  }
  return result;
}

export async function disconnectBaileysSocket(ownerId = 'default'): Promise<void> {
  const st = getSessionState(ownerId);
  const authDir = getAuthDir(ownerId);

  if (st.sock) {
    try {
      await st.sock.logout();
    } catch {}
    st.sock = null;
  }
  st.qr = null;
  st.connected = false;
  await clearPostgresAuthState(ownerId);
  if (fs.existsSync(authDir)) {
    try {
      fs.rmSync(authDir, { recursive: true, force: true });
    } catch {}
  }

  const pool = getEmailDbPool();
  if (pool) {
    await pool.query(
      `UPDATE whatsapp_config SET status = 'desconectado', phone_number = NULL, qr_code = NULL WHERE id = $1`,
      [ownerId]
    );
  }
}

let outboxTableEnsured = false;

async function ensureWhatsAppOutboxTable(pool: ReturnType<typeof getEmailDbPool>) {
  if (!pool || outboxTableEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS whatsapp_outbox (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL DEFAULT 'default',
      telefone TEXT NOT NULL,
      texto TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'text',
      media_url TEXT,
      file_name TEXT,
      mime_type TEXT,
      status TEXT NOT NULL DEFAULT 'pendente',
      tentativas INTEGER NOT NULL DEFAULT 0,
      erro TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      sent_at TIMESTAMP
    )
  `);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_wa_outbox_status_dt ON whatsapp_outbox(status, created_at ASC)`
  );
  // Marca de quem passou pelo portão do consórcio. Item de número consorcio_* sem a marca nunca sai.
  await pool.query(`ALTER TABLE whatsapp_outbox ADD COLUMN IF NOT EXISTS liberado_consorcio BOOLEAN NOT NULL DEFAULT FALSE`);
  // Itens antigos podem ter sido gerados por lembretes automaticos. Nao retoma-los.
  await pool.query(`ALTER TABLE whatsapp_outbox ADD COLUMN IF NOT EXISTS manual_consorcio BOOLEAN NOT NULL DEFAULT FALSE`);
  outboxTableEnsured = true;
}

function isServerlessRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

/**
 * As credenciais do WhatsApp ficam no banco de produção. Um servidor local (npm run dev) que
 * conecte o mesmo número derruba a produção a cada ~30s (código 440), inclusive o número do Léo.
 * Por isso só a produção (NODE_ENV=production, como no Railway) conecta; localmente, só com WHATSAPP_LOCAL=1.
 * Fora disso os envios vão para a fila (whatsapp_outbox) e o Railway entrega.
 */
export function whatsappPodeConectarNesteProcesso(): boolean {
  if (isServerlessRuntime()) return false;
  return process.env.NODE_ENV === 'production' || process.env.WHATSAPP_LOCAL === '1';
}
let avisoConexaoLocalDada = false;

async function enfileirarOutboxWhatsApp(params: {
  ownerId: string;
  telefone: string;
  texto: string;
  options?: {
    mediaType?: 'text' | 'image' | 'audio' | 'document';
    mediaUrl?: string;
    fileName?: string;
    mimeType?: string;
    liberadoConsorcio?: boolean;
  };
}): Promise<{ queued: boolean; id?: string; error?: string }> {
  const pool = getEmailDbPool();
  if (!pool) return { queued: false, error: 'Banco indisponível para enfileirar envio.' };
  try {
    await ensureWhatsAppOutboxTable(pool);
    const id = `out_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await pool.query(
      `INSERT INTO whatsapp_outbox (id, owner_id, telefone, texto, media_type, media_url, file_name, mime_type, status, tentativas, created_at, liberado_consorcio, manual_consorcio)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pendente', 0, NOW(), $9, $9)`,
      [
        id,
        params.ownerId || 'default',
        params.telefone,
        params.texto || '',
        params.options?.mediaType || 'text',
        params.options?.mediaUrl || null,
        params.options?.fileName || null,
        params.options?.mimeType || null,
        params.options?.liberadoConsorcio === true,
      ]
    );
    console.log(`[Baileys:Outbox] Mensagem enfileirada (${id}) para ${params.telefone} (owner=${params.ownerId || 'default'}).`);
    return { queued: true, id };
  } catch (err: any) {
    console.error('[Baileys:Outbox] Erro ao enfileirar mensagem:', err);
    return { queued: false, error: err?.message || 'Erro ao enfileirar no outbox.' };
  }
}

/**
 * Confirmação do WhatsApp para boletos de consórcio: entregue no aparelho e visto.
 * lido_por guarda os números (só dígitos) que viram, para saber se foi o próprio cliente.
 * Quem desligou a confirmação de leitura no WhatsApp nunca aparece como "visto".
 */
async function registrarLeituraBoletoConsorcio(waId: string, tipo: 'entregue' | 'visto', quemJid: string) {
  const pool = getEmailDbPool();
  if (!pool || !waId) return;
  const quem = quemJid.endsWith('@g.us') || quemJid.endsWith('@lid') ? '' : quemJid.split('@')[0].split(':')[0].replace(/\D/g, '');
  if (tipo === 'entregue') {
    await pool.query(`UPDATE consorcio_boletos SET entregue_em = COALESCE(entregue_em, NOW()) WHERE wa_msg_id = $1`, [waId]);
    return;
  }
  await pool.query(
    `UPDATE consorcio_boletos
        SET entregue_em = COALESCE(entregue_em, NOW()),
            lido_em = COALESCE(lido_em, NOW()),
            lido_por = CASE
              WHEN $2 = '' OR (',' || lido_por || ',') LIKE ('%,' || $2 || ',%') THEN lido_por
              WHEN lido_por = '' THEN $2
              ELSE left(lido_por || ',' || $2, 2000)
            END
      WHERE wa_msg_id = $1`,
    [waId, quem]
  );
}

/** Sessão de WhatsApp de consultor de consórcio (consorcio_<userId>). */
export function ehSessaoConsorcio(ownerId?: string | null): boolean {
  return String(ownerId || '').startsWith('consorcio_');
}

/**
 * Portão único do número de consórcio (decisão de 21/12/2026: sem Zoe, sem Léo, sem nenhuma IA).
 * Somente mensagens manuais e lotes iniciados pelo consultor podem usar essa linha.
 */
export function envioBloqueadoNoNumeroConsorcio(ownerId: string, liberadoConsorcio?: boolean): boolean {
  if (!ehSessaoConsorcio(ownerId) || liberadoConsorcio === true) return false;
  console.warn(`[Baileys:${ownerId}] Envio BLOQUEADO: o número do consórcio só envia o que o consórcio libera.`);
  return true;
}

/**
 * Por qual número sai uma mensagem da fila: sempre pelo mesmo que a criou.
 * Nunca por outro conectado: o boleto de um consultor sairia pelo número do Léo ou
 * pelo WhatsApp pessoal de outra pessoa. Sem o número dono conectado, a mensagem espera.
 */
export function sessaoParaEnviarItemDaFila(ownerIdDoItem: string, ownersConectados: string[]): string | null {
  const dono = String(ownerIdDoItem || '').trim() || 'default';
  return ownersConectados.includes(dono) ? dono : null;
}

/**
 * Worker residente (roda no Railway onde o Baileys está conectado 24h):
 * drena a fila `whatsapp_outbox` criada por funções serverless (Vercel/Netlify)
 * — ex.: NFS-e emitida, boas-vindas do Privilege Léo, lembretes e fechamento mensal.
 */
export function iniciarWorkerOutboxWhatsApp() {
  if (isServerlessRuntime()) return;
  const g = globalThis as any;
  if (g.__waOutboxWorkerStarted) return;
  g.__waOutboxWorkerStarted = true;
  // Deixa registrado no Monitor 24h quais chaves de IA o servidor do WhatsApp enxerga
  import('./ia-monitor').then((m) => m.registrarEventoIa({ tipo: 'inicio', ok: true })).catch(() => {});

  let rodando = false;
  const processarLote = async () => {
    if (rodando) return;
    const ativas = listarSessoesBaileysAtivas().filter((s) => s.connected || s.userId);
    if (ativas.length === 0) return;

    const pool = getEmailDbPool();
    if (!pool) return;

    rodando = true;
    try {
      await ensureWhatsAppOutboxTable(pool);
      // Mensagem parada há mais de 24h (número desconectado) não sai mais: chegaria fora de hora
      // (ex.: boleto vencido, "bom dia" à noite) e em rajada quando o número reconectar.
      await pool.query(
        `UPDATE whatsapp_outbox SET status = 'expirado', erro = 'Mais de 24h na fila sem o número conectado.'
          WHERE status = 'pendente' AND created_at < NOW() - INTERVAL '24 hours'`
      );
      // Só pega mensagens de números conectados agora: as dos outros esperam na fila.
      const { rows } = await pool.query(
        `UPDATE whatsapp_outbox
         SET status = 'processando', tentativas = tentativas + 1
         WHERE id IN (
           SELECT id FROM whatsapp_outbox
           WHERE status = 'pendente' AND tentativas < 3 AND owner_id = ANY($1::text[])
             AND (LEFT(owner_id, 10) <> 'consorcio_' OR manual_consorcio IS TRUE)
           ORDER BY created_at ASC
           LIMIT 10
           FOR UPDATE SKIP LOCKED
         )
         RETURNING *`,
        [ativas.map((s) => s.ownerId)]
      );
      for (const item of rows) {
        const ownerAlvo = sessaoParaEnviarItemDaFila(String(item.owner_id || ''), ativas.map((s) => s.ownerId));
        if (!ownerAlvo) {
          await pool.query(`UPDATE whatsapp_outbox SET status = 'pendente', tentativas = tentativas - 1 WHERE id = $1`, [item.id]);
          continue;
        }
        const res = await sendBaileysLiveMessage(
          String(item.telefone),
          String(item.texto || ''),
          item.media_url
            ? {
                mediaType: (item.media_type as any) || 'document',
                mediaUrl: String(item.media_url),
                fileName: item.file_name ? String(item.file_name) : undefined,
                mimeType: item.mime_type ? String(item.mime_type) : undefined,
                liberadoConsorcio: item.liberado_consorcio === true,
              }
            : { liberadoConsorcio: item.liberado_consorcio === true },
          ownerAlvo,
          true
        );
        if (res.sent) {
          await pool.query(
            `UPDATE whatsapp_outbox SET status = 'enviado', sent_at = NOW(), erro = NULL WHERE id = $1`,
            [item.id]
          );
        } else {
          const proxStatus = Number(item.tentativas || 1) >= 3 ? 'falha' : 'pendente';
          await pool.query(
            `UPDATE whatsapp_outbox SET status = $2, erro = $3 WHERE id = $1`,
            [item.id, proxStatus, String(res.error || 'Falha no envio').slice(0, 300)]
          );
        }
      }
    } catch (err) {
      console.warn('[Baileys:Outbox] Erro no worker:', err);
    } finally {
      rodando = false;
    }
  };

  setInterval(() => {
    processarLote().catch(() => {});
  }, 3000);
  // Executa uma primeira drenagem imediata
  setTimeout(() => {
    processarLote().catch(() => {});
  }, 1500);
}

/**
 * Grava no histórico (whatsapp_messages) uma mensagem enviada direto para um número.
 * Reaproveita a conversa existente do contato (mesmos 8 últimos dígitos + DDD, como no recebimento).
 * A mídia não é guardada (só o nome/legenda), para não encher o banco com PDFs e áudios repetidos.
 */
async function registrarEnvioDiretoNoHistorico(params: {
  ownerId: string;
  digits: string;
  jid: string;
  texto: string;
  mediaType: string;
  fileName?: string;
  waKey?: any;
  remetente?: { nome: string; sentBy: 'bot' | 'consultor' };
}): Promise<string | null> {
  const pool = getEmailDbPool();
  const digits = params.digits.replace(/\D/g, '');
  if (!pool || digits.length < 10) return null;

  const last8 = digits.slice(-8);
  const ddd = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2, 4) : digits.length <= 11 ? digits.slice(0, 2) : '';
  const existente = await pool.query(
    `SELECT id FROM whatsapp_chats
     WHERE COALESCE(owner_id, 'default') = $1
       AND RIGHT(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $2
       AND ($3 = '' OR regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g') LIKE $4)
     ORDER BY last_message_time DESC NULLS LAST LIMIT 1`,
    [params.ownerId, last8, ddd, `%${ddd}%${last8}`]
  );

  const snippet =
    params.mediaType === 'document'
      ? `📄 ${params.fileName || 'Documento'}`
      : params.mediaType === 'image'
        ? `📷 ${params.texto || 'Imagem'}`
        : params.mediaType === 'audio'
          ? '🎤 Mensagem de áudio'
          : params.texto;

  let chatId: string = existente.rows[0]?.id;
  if (!chatId) {
    chatId = buildChatIdForOwner(digits, params.ownerId);
    await pool.query(
      `INSERT INTO whatsapp_chats (id, owner_id, phone, name, remote_jid, last_message, last_message_time, unread_count, bot_enabled, crm_stage)
       VALUES ($1, $2, $3, $3, $4, $5, NOW(), 0, TRUE, 'em_atendimento')
       ON CONFLICT (id) DO NOTHING`,
      [chatId, params.ownerId, digits, params.jid, snippet.slice(0, 500)]
    );
  } else {
    await pool.query(`UPDATE whatsapp_chats SET last_message = $1, last_message_time = NOW() WHERE id = $2`, [
      snippet.slice(0, 500),
      chatId,
    ]);
  }

  await pool.query(
    `INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, wa_key, reactions, status, timestamp, sent_by)
     VALUES ($1, $2, $3, TRUE, $8, $4, $5, NULL, $6, $7, '[]'::jsonb, 'enviado', NOW(), $9)
     ON CONFLICT (id) DO NOTHING`,
    [
      `msg_out_${params.waKey?.id || `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`}`,
      params.ownerId,
      chatId,
      params.texto || snippet,
      params.mediaType,
      params.fileName || null,
      params.waKey ? JSON.stringify(params.waKey) : null,
      // WhatsApp pessoal não é o Léo: a IA de lá aparece como "Assistente IA"
      params.remetente?.nome ||
        (ehSessaoConsorcio(params.ownerId) ? 'Consultor' : params.ownerId.startsWith('pessoal_') ? 'Assistente IA' : 'Léo (Assistente Virtual)'),
      params.remetente?.sentBy || (ehSessaoConsorcio(params.ownerId) ? 'consultor' : 'bot'),
    ]
  );
  return chatId;
}

/**
 * Envia mensagem de texto, imagem, áudio ou documento pelo WhatsApp real via Baileys.
 * Em ambiente serverless (Vercel/Netlify) ou quando o socket não está conectado em memória,
 * enfileira automaticamente na tabela `whatsapp_outbox` para entrega imediata pelo Railway!
 */
export async function sendBaileysLiveMessage(
  phoneOrChatId: string,
  text: string,
  options?: {
    mediaType?: 'text' | 'image' | 'audio' | 'document';
    mediaUrl?: string;
    fileName?: string;
    mimeType?: string;
    /** Quem aparece no histórico (padrão: a IA). Envio digitado pelo dono no painel: { nome: 'Você', sentBy: 'consultor' }. */
    remetente?: { nome: string; sentBy: 'bot' | 'consultor' };
    /** Só os envios do próprio consórcio passam isto. Sem ele, nada sai pelo número consorcio_*. */
    liberadoConsorcio?: boolean;
  },
  ownerId = 'default',
  pularOutbox = false
): Promise<{ sent: boolean; queued?: boolean; waKey?: any; profilePic?: string | null; error?: string }> {
  const chat = /^(?:(.+)_)?chat_[0-9]+$/.exec(phoneOrChatId);
  if (chat && (chat[1] || 'default') !== ownerId) {
    return { sent: false, error: 'Conversa de outra conta.' };
  }
  if (ehSessaoConsorcio(ownerId) && options?.remetente?.sentBy === 'bot') {
    return { sent: false, error: 'Somente envio manual.' };
  }
  if (envioBloqueadoNoNumeroConsorcio(ownerId, options?.liberadoConsorcio)) {
    return { sent: false, error: 'O número do consórcio só envia mensagens do consórcio.' };
  }
  const stInicial = getSessionState(ownerId);
  const temSocketVivoEmMemoria = Boolean(stInicial.sock && (stInicial.connected || stInicial.sock.user?.id));

  // Em funções serverless (Vercel/Netlify), nunca abre socket Baileys concorrente (derrubaria o Railway!):
  // enfileira no PostgreSQL para o worker do Railway entregar em até 3 segundos.
  if (!temSocketVivoEmMemoria && !pularOutbox && !whatsappPodeConectarNesteProcesso()) {
    const q = await enfileirarOutboxWhatsApp({ ownerId, telefone: phoneOrChatId, texto: text, options });
    if (q.queued) return { sent: true, queued: true };
    return { sent: false, error: q.error };
  }

  const sock = temSocketVivoEmMemoria ? stInicial.sock : await ensureBaileysConnected(true, ownerId);
  const st = getSessionState(ownerId);
  if (!sock) {
    console.warn(`[Baileys:${ownerId}] Socket não está conectado no momento do envio.`);
    if (!pularOutbox) {
      const q = await enfileirarOutboxWhatsApp({ ownerId, telefone: phoneOrChatId, texto: text, options });
      if (q.queued) return { sent: true, queued: true };
    }
    return { sent: false, error: `Socket da sessão "${ownerId}" não está conectado.` };
  }

  try {
    const jid = await resolveWhatsAppJid(sock, phoneOrChatId, ownerId);
    let sentMsg: any = null;

    if (options?.mediaUrl && options.mediaType && options.mediaType !== 'text') {
      const base64Data = options.mediaUrl.includes('base64,')
        ? options.mediaUrl.split('base64,')[1]
        : options.mediaUrl;
      const buffer = Buffer.from(base64Data, 'base64');
      const mimeMatch = options.mediaUrl.match(/^data:([^;]+);base64,/);
      const mime = options.mimeType || (mimeMatch ? mimeMatch[1] : 'application/octet-stream');

      if (options.mediaType === 'image') {
        sentMsg = await sock.sendMessage(jid, {
          image: buffer,
          caption: text && text !== '📷 Imagem' ? text : undefined,
          mimetype: mime,
        });
      } else if (options.mediaType === 'audio') {
        const isOggOpus =
          mime.includes('ogg') ||
          mime.includes('opus') ||
          (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS');
        const isMp3 =
          !isOggOpus &&
          (mime.includes('mpeg') ||
            mime.includes('mp3') ||
            (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') ||
            (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0));
        sentMsg = await sock.sendMessage(jid, {
          audio: buffer,
          mimetype: isOggOpus ? 'audio/ogg; codecs=opus' : isMp3 ? 'audio/mpeg' : mime || 'audio/mpeg',
          ptt: isOggOpus,
        });
      } else if (options.mediaType === 'document') {
        sentMsg = await sock.sendMessage(jid, {
          document: buffer,
          fileName: options.fileName || 'documento.pdf',
          mimetype: mime,
          caption: text && !text.startsWith('📄') ? text : undefined,
        });
      }
    } else {
      sentMsg = await sock.sendMessage(jid, { text });
    }

    if (sentMsg?.key?.id) {
      st.sentWaIds.add(sentMsg.key.id);
    }

    const cleanDigits = phoneOrChatId.replace(/^.*_chat_/, '').replace(/^chat_/, '').replace(/[^0-9]/g, '');
    let chatId = phoneOrChatId.includes('chat_')
      ? phoneOrChatId
      : buildChatIdForOwner(cleanDigits, ownerId);

    // Envio direto para um número (boas-vindas, NFS-e, PDFs do Léo, lembretes): o eco do próprio
    // envio é ignorado no recebimento, então sem isto a mensagem nunca entra no histórico — o painel
    // mostra a conversa vazia e a IA não sabe o que foi perguntado ao cliente.
    // (Envios por chatId já são gravados por sendMessage em whatsapp-service.)
    // @lid é um identificador interno do WhatsApp, não um telefone: não dá para achar a conversa por ele
    if (!phoneOrChatId.includes('chat_') && !jid.endsWith('@g.us') && !jid.endsWith('@lid') && !phoneOrChatId.includes('@lid')) {
      chatId =
        (await registrarEnvioDiretoNoHistorico({
          ownerId,
          digits: cleanDigits,
          jid,
          texto: text,
          mediaType: options?.mediaUrl && options.mediaType && options.mediaType !== 'text' ? options.mediaType : 'text',
          fileName: options?.fileName,
          waKey: sentMsg?.key,
          remetente: options?.remetente,
        }).catch(() => null)) || chatId;
    }
    const profilePic = await syncContactProfilePic(chatId, jid, ownerId).catch(() => null);

    notifySocketIoClients(chatId, ownerId);

    return { sent: true, waKey: sentMsg?.key, profilePic };
  } catch (err: any) {
    console.error(`[Baileys:${ownerId}] Erro ao enviar mensagem ao vivo:`, err);
    return { sent: false, error: err?.message || String(err) };
  }
}

/**
 * Lista os grupos do WhatsApp em que a sessão conectada participa.
 */
export async function listarGruposBaileys(ownerId = 'default'): Promise<Array<{ jid: string; nome: string; participantes: number }>> {
  const sock = await ensureBaileysConnected(true, ownerId);
  if (!sock || typeof sock.groupFetchAllParticipating !== 'function') {
    return [];
  }
  try {
    const groupsMap = await sock.groupFetchAllParticipating();
    return Object.values(groupsMap || {})
      .map((g: any) => ({
        jid: String(g?.id || ''),
        nome: String(g?.subject || 'Grupo sem nome'),
        participantes: Array.isArray(g?.participants) ? g.participants.length : 0,
      }))
      .filter(g => g.jid.endsWith('@g.us'))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  } catch (err) {
    console.warn(`[Baileys:${ownerId}] Falha ao listar grupos:`, err);
    return [];
  }
}

/**
 * Envia reação (emoji) para uma mensagem específica no WhatsApp
 */
export async function sendBaileysReaction(
  phoneOrChatId: string,
  emoji: string,
  waKey?: any,
  ownerId = 'default',
  liberadoConsorcio = false
): Promise<boolean> {
  if (envioBloqueadoNoNumeroConsorcio(ownerId, liberadoConsorcio)) return false;
  const sock = await ensureBaileysConnected(true, ownerId);
  if (!sock) return false;

  try {
    const jid = waKey?.remoteJid || (await resolveWhatsAppJid(sock, phoneOrChatId, ownerId));
    if (waKey && waKey.id) {
      await sock.sendMessage(jid, {
        react: {
          text: emoji,
          key: waKey,
        },
      });
      return true;
    }
  } catch (err) {
    console.warn(`[Baileys:${ownerId}] Aviso ao enviar reação no WhatsApp:`, err);
  }
  return false;
}

/**
 * Edita uma mensagem enviada ao vivo no WhatsApp (Baileys Protocol Edit).
 */
export async function editBaileysMessage(
  phoneOrChatId: string,
  newText: string,
  waKey?: any,
  ownerId = 'default'
): Promise<boolean> {
  const sock = await ensureBaileysConnected(true, ownerId);
  if (!sock || !waKey?.id) return false;

  try {
    const jid = waKey.remoteJid || (await resolveWhatsAppJid(sock, phoneOrChatId, ownerId));
    await sock.sendMessage(jid, {
      text: newText,
      edit: waKey,
    });
    return true;
  } catch (err) {
    console.warn(`[Baileys:${ownerId}] Aviso ao editar mensagem no WhatsApp:`, err);
    return false;
  }
}

/**
 * Exclui (apaga para todos) uma mensagem enviada ao vivo no WhatsApp.
 */
export async function deleteBaileysMessage(
  phoneOrChatId: string,
  waKey?: any,
  ownerId = 'default'
): Promise<boolean> {
  const sock = await ensureBaileysConnected(true, ownerId);
  if (!sock || !waKey?.id) return false;

  try {
    const jid = waKey.remoteJid || (await resolveWhatsAppJid(sock, phoneOrChatId, ownerId));
    await sock.sendMessage(jid, {
      delete: waKey,
    });
    return true;
  } catch (err) {
    console.warn(`[Baileys:${ownerId}] Aviso ao apagar mensagem no WhatsApp:`, err);
    return false;
  }
}

/**
 * Envia status de presença humana ("digitando..." / "gravando áudio..." / "paused") no WhatsApp.
 */
export async function sendBaileysPresence(
  phoneOrJid: string,
  presence: 'composing' | 'recording' | 'paused',
  ownerId = 'default'
): Promise<void> {
  // Número do consórcio nunca mostra "digitando…" (era sinal de robô respondendo)
  if (ehSessaoConsorcio(ownerId)) return;
  try {
    const sock = getBaileysSocketForOwner(ownerId);
    if (!sock?.user?.id || !phoneOrJid) return;
    const jid = phoneOrJid.includes('@')
      ? phoneOrJid
      : await resolveWhatsAppJid(sock, phoneOrJid, ownerId);
    await sock.sendPresenceUpdate(presence, jid);
  } catch {
    // silencioso
  }
}
