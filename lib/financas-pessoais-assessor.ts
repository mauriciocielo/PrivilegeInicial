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
}): Promise<string | null> {
  const token = await obterGoogleCalendarAccessToken(params.userId);
  if (!token) return null;

  try {
    const startClean = params.dataHoraIso.length === 16 ? `${params.dataHoraIso}:00-03:00` : params.dataHoraIso;
    const startMs = Date.parse(startClean);
    const endDate = Number.isFinite(startMs) ? new Date(startMs + 30 * 60 * 1000) : new Date(Date.now() + 30 * 60 * 1000);
    const endIso = endDate.toISOString();

    const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: params.titulo,
        description: 'Agendado pelo Privilege Assessor Pessoal (WhatsApp / Painel)',
        start: { dateTime: startClean, timeZone: 'America/Sao_Paulo' },
        end: { dateTime: endIso, timeZone: 'America/Sao_Paulo' },
        reminders: {
          useDefault: false,
          overrides: [{ method: 'popup', minutes: 15 }],
        },
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return data?.id ? String(data.id) : null;
  } catch {
    return null;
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
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]} às ${m[4]}:${m[5]}`;
}

async function resolverUserIdPorTelefone(cleanPhone: string): Promise<string | null> {
  const ult8 = cleanPhone.replace(/\D/g, '').slice(-8);
  if (ult8.length !== 8) return null;
  try {
    const rows = await db.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM "User" WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
      ult8
    );
    return rows[0]?.id ? String(rows[0].id) : null;
  } catch {
    return null;
  }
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
    const itens = await db.$queryRawUnsafe<Array<{ item: string }>>(
      `SELECT item FROM financas_pessoais_lista_compras WHERE owner_key = $1 AND concluido = FALSE ORDER BY created_at ASC`,
      ownerKey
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
      `UPDATE financas_pessoais_lista_compras SET concluido = TRUE WHERE owner_key = $1 AND concluido = FALSE`,
      ownerKey
    );
    await params.enviarMensagem(params.sendJid, `✅ Sua *Lista de Mercado* foi limpa!`);
    return true;
  }

  // =========================================================================
  // 2. AGENDA & LEMBRETES PESSOAIS (+ GOOGLE AGENDA)
  // =========================================================================
  if (/\b(?:minha\s+agenda|meus\s+lembretes|meus\s+compromissos|o\s+que\s+tenho\s+(?:hoje|essa\s+semana|amanh[aã]))\b/i.test(lower)) {
    await ensureFinancasAssessorTables();
    const agoraIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
    const lembs = await db.$queryRawUnsafe<Array<{ titulo: string; data_hora_iso: string; recorrencia: string }>>(
      `SELECT titulo, data_hora_iso, recorrencia
       FROM financas_pessoais_lembretes
       WHERE owner_key = $1 AND concluido = FALSE AND data_hora_iso >= $2
       ORDER BY data_hora_iso ASC
       LIMIT 10`,
      ownerKey,
      agoraIso
    );
    if (lembs.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        `📅 Você não tem lembretes futuros agendados.\nPara criar um, diga: _"Me lembra amanhã às 9h de pagar a escola"_.`
      );
      return true;
    }
    const linhas = lembs.map(
      (l) => `• *${formatarDataBr(l.data_hora_iso)}* — ${l.titulo}${l.recorrencia !== 'nenhuma' ? ` (${l.recorrencia})` : ''}`
    );
    await params.enviarMensagem(params.sendJid, `📅 *Seus próximos compromissos e lembretes:*\n\n${linhas.join('\n')}`);
    return true;
  }

  const gatilhoLembrete =
    /\b(?:me\s+lembr[ae]|lembrar?(?:\s+de)?|lembrete|agend[ae]r?(?:\s+compromisso)?|marc[ae]r?\s+(?:compromisso|reuni[aã]o|dentista|m[eé]dico|consulta))\b/i;
  if (gatilhoLembrete.test(lower)) {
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
          `Retorne estritamente: {"ehLembrete": true/false, "titulo": "descrição curta", "dataHoraIso": "YYYY-MM-DDTHH:mm", "recorrencia": "nenhuma"|"diaria"|"semanal"|"mensal"}.\n` +
          `Se o usuário não informar a hora, use 09:00. Se disser "amanhã", some 1 dia à data atual. Se disser "todo dia 10", use recorrencia="mensal".`,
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

          const userId = await resolverUserIdPorTelefone(params.cleanPhone);
          const googleEventId = userId
            ? await criarEventoGoogleCalendarUsuario({ userId, titulo, dataHoraIso })
            : null;

          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_lembretes
              (id, owner_key, user_id, phone, titulo, data_hora_iso, recorrencia, enviado, concluido, google_event_id, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, FALSE, $8, NOW())`,
            crypto.randomUUID(),
            ownerKey,
            userId,
            params.cleanPhone,
            titulo,
            dataHoraIso,
            recorrencia,
            googleEventId
          );

          await params.enviarMensagem(
            params.sendJid,
            [
              `⏰ *Lembrete agendado!*`,
              `• *O quê:* ${titulo}`,
              `• *Quando:* ${formatarDataBr(dataHoraIso)}${recorrencia !== 'nenhuma' ? ` (repete: ${recorrencia})` : ''}`,
              googleEventId
                ? `• 📅 *Google Agenda:* Sincronizado automaticamente!`
                : `• _Dica: conecte seu Google Agenda na aba Assessor do painel para sincronizar automaticamente!_`,
            ].join('\n')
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
             AND media_url IS NOT NULL AND created_at >= NOW() - INTERVAL '15 minutes'
           ORDER BY created_at DESC LIMIT 1`,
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
      const hoje = new Date().toISOString().slice(0, 10);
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
