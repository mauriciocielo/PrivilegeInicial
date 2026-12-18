import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import db from '@/lib/prisma';
import { getEmailDbPool } from '@/lib/email-db';
import { listarGruposBaileys, sendBaileysLiveMessage, syncMissingProfilePicsForOwner } from '@/lib/baileys-manager';
import { createAgendaTaskFromDemand, getNextSlotBrtHorario, getTodayBrtDateStr } from '@/lib/whatsapp-agenda';
import {
  criarEventoGoogleCalendar,
  obterTokenGoogleCalendarServidor,
} from '@/lib/whats-pessoal-contexto';
import {
  analisarMensagemWhatsPessoal,
  decidirSeRespondeAutomatico,
  detectarMencaoNoTexto,
  ensureWhatsPessoalTables,
  enviarRespostaWhatsPessoal,
  getWhatsPessoalConfig,
  listarRegrasWhatsPessoal,
  listarTriagensWhatsPessoal,
  obterStatsWhatsPessoal,
  removerRegraWhatsPessoal,
  salvarRegraWhatsPessoal,
  saveWhatsPessoalConfig,
  type AcaoRegraWhatsPessoal,
} from '@/lib/whats-pessoal';
import {
  atualizarStatusLeadComercial,
  ensureWhatsPessoalComercialTable,
  importarLeadsProspeccao,
  listarLeadsProspeccao,
  parsearListaLeadsTexto,
  personalizarMensagemAbordagem,
  removerLeadComercial,
  verificarCooldownRateLimitComercial,
  type StatusLeadComercial,
} from '@/lib/whats-pessoal-comercial';
import {
  aprenderPerfilEstiloDoHistorico,
  getPerfilEstiloAprendido,
  setPerfilEstiloAtivo,
} from '@/lib/whats-pessoal-perfil';
import {
  adicionarBlacklist,
  agendarProximoFollowupLead,
  dispararProximoFollowupPendente,
  enviarBriefingDiarioWhatsPessoal,
  estaBloqueadoParaProspeccao,
  executarPesquisaDiariaLeads,
  getAutomacaoConfig,
  listarBlacklist,
  registrarPausaManualChat,
  removerBlacklist,
  saveAutomacaoConfig,
  validarNumeroNoWhatsApp,
  type TipoBlacklist,
} from '@/lib/whats-pessoal-automacao';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function resolvePersonalOwnerId(userId: string): string {
  const clean = String(userId).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `pessoal_${clean}`;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;

  try {
    const ownerId = resolvePersonalOwnerId(auth.session.userId);
    const filtroStatus = req.nextUrl.searchParams.get('status') || 'todos';
    const incluirGrupos = req.nextUrl.searchParams.get('grupos') === '1';
    const chatIdParam = (req.nextUrl.searchParams.get('chatId') || '').trim();
    const chatIdsParam = (req.nextUrl.searchParams.get('chatIds') || '').trim();

    // Se pediu apenas as mensagens de uma conversa específica (unificando todos os chatIds mesclados do contato)
    if (chatIdParam || chatIdsParam) {
      const ids = Array.from(
        new Set(
          (chatIdsParam ? chatIdsParam.split(',') : [chatIdParam])
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      const pool = getEmailDbPool();
      if (!pool || ids.length === 0) return NextResponse.json({ ok: true, mensagens: [] });
      const msgRes = await pool
        .query(
          `SELECT id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, status, timestamp, sent_by, wa_key
             FROM whatsapp_messages
            WHERE owner_id = $1 AND chat_id = ANY($2::text[])
            ORDER BY timestamp DESC
            LIMIT 120`,
          [ownerId, ids]
        )
        .catch(() => null);
      const vistosWa = new Set<string>();
      const mensagens: Array<{
        id: string;
        chatId: string;
        fromMe: boolean;
        senderName: string;
        text: string;
        mediaType: string;
        mediaUrl: string | null;
        fileName: string | null;
        status: string;
        sentBy: string;
        timestamp: string;
      }> = [];
      for (const m of (msgRes?.rows || []).reverse()) {
        const waId = m.wa_key?.id ? String(m.wa_key.id) : '';
        const dedupeKey = waId || `${m.from_me}|${String(m.text || '').slice(0, 60)}|${Math.floor(new Date(m.timestamp).getTime() / 2000)}`;
        if (vistosWa.has(dedupeKey)) continue;
        vistosWa.add(dedupeKey);
        mensagens.push({
          id: m.id,
          chatId: m.chat_id,
          fromMe: Boolean(m.from_me),
          senderName: m.sender_name || '',
          text: m.text || '',
          mediaType: m.media_type || 'text',
          mediaUrl: m.media_url || null,
          fileName: m.file_name || null,
          status: m.status || 'enviado',
          sentBy: m.sent_by || '',
          timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : '',
        });
      }
      return NextResponse.json({ ok: true, chatId: ids[0], mensagens });
    }

    const [
      config,
      regras,
      triagens,
      stats,
      gcalStatus,
      empresasRows,
      leadsComercial,
      automacaoConfig,
      blacklist,
      perfilEstilo,
    ] = await Promise.all([
      getWhatsPessoalConfig(ownerId),
      listarRegrasWhatsPessoal(ownerId),
      listarTriagensWhatsPessoal(ownerId, filtroStatus, 80),
      obterStatsWhatsPessoal(ownerId),
      obterTokenGoogleCalendarServidor(auth.session.userId),
      db.empresa
        .findMany({
          select: { id: true, nomeFantasia: true, razaoSocial: true },
          orderBy: { nomeFantasia: 'asc' },
        })
        .catch(() => []),
      listarLeadsProspeccao(ownerId),
      getAutomacaoConfig(ownerId),
      listarBlacklist(ownerId),
      getPerfilEstiloAprendido(ownerId),
    ]);

    const empresasDisponiveis = empresasRows.map((e) => ({
      id: e.id,
      nome: e.nomeFantasia || e.razaoSocial,
    }));

    let gruposDisponiveis: Array<{ jid: string; nome: string; participantes: number }> = [];
    if (incluirGrupos) {
      const mapa = new Map<string, { jid: string; nome: string; participantes: number }>();
      const aoVivo = await listarGruposBaileys(ownerId).catch(() => []);
      for (const g of aoVivo) mapa.set(g.jid, g);

      const pool = getEmailDbPool();
      if (pool) {
        const res = await pool
          .query(
            `SELECT DISTINCT remote_jid, name
               FROM whatsapp_chats
              WHERE owner_id = $1 AND remote_jid LIKE '%@g.us'
              ORDER BY name ASC`,
            [ownerId]
          )
          .catch(() => null);
        for (const r of res?.rows || []) {
          if (r.remote_jid && !mapa.has(r.remote_jid)) {
            mapa.set(r.remote_jid, {
              jid: r.remote_jid,
              nome: String(r.name || r.remote_jid).replace(/^👥\s*/, ''),
              participantes: 0,
            });
          }
        }
      }
      gruposDisponiveis = Array.from(mapa.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    }

    // Carrega e deduplica conversas sincronizadas da sessão pessoal (unifica 9º dígito, @lid e grupos)
    let conversas: Array<{
      id: string;
      allChatIds: string[];
      phone: string;
      name: string;
      profilePic: string | null;
      remoteJid: string;
      ehGrupo: boolean;
      lastMessage: string;
      lastMessageTime: string;
      unreadCount: number;
    }> = [];
    const poolChats = getEmailDbPool();
    if (poolChats) {
      const chatsRes = await poolChats
        .query(
          `SELECT id, phone, name, profile_pic, remote_jid, last_message, last_message_time, unread_count
             FROM whatsapp_chats
            WHERE owner_id = $1
              AND COALESCE(TRIM(last_message), '') <> ''
            ORDER BY last_message_time DESC NULLS LAST
            LIMIT 250`,
          [ownerId]
        )
        .catch(() => null);

      const nomeEhSoNumero = (s: string) => /^[+\d\s().-]+$/.test((s || '').trim());
      const ehNumeroLid = (phone: string, rjid: string) => {
        if (rjid.endsWith('@lid')) return true;
        const dig = (phone || '').replace(/\D/g, '');
        return dig.length >= 14 && !dig.startsWith('55');
      };
      const chaveCanonica = (phone: string, rjid: string, ehGrupo: boolean): string => {
        if (ehGrupo) return `g:${rjid.toLowerCase()}`;
        const dig = (phone || '').replace(/\D/g, '');
        // Telefone BR (com ou sem 55, com ou sem 9º dígito) -> DDD + 8 últimos dígitos
        const sem55 = dig.startsWith('55') && dig.length >= 12 ? dig.slice(2) : dig;
        if (sem55.length === 10 || sem55.length === 11) {
          return `br:${sem55.slice(0, 2)}${sem55.slice(-8)}`;
        }
        return `p:${dig || rjid.toLowerCase()}`;
      };

      const mapa = new Map<string, (typeof conversas)[number]>();
      const chavePorNomeLimpo = new Map<string, string>();

      for (const c of chatsRes?.rows || []) {
        const rjid = String(c.remote_jid || '').trim();
        const ehGrupo = rjid.endsWith('@g.us');
        const ehLid = ehNumeroLid(String(c.phone || ''), rjid);
        const phone = String(c.phone || '').trim();
        const rawName = String(c.name || phone || rjid).trim();
        const cleanNameKey = !ehGrupo && rawName && !nomeEhSoNumero(rawName)
          ? rawName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
          : '';

        let key = chaveCanonica(phone, rjid, ehGrupo);
        // Se for @lid e já existe uma conversa com o mesmo nome real, mescla na mesma conversa!
        if (ehLid && cleanNameKey && chavePorNomeLimpo.has(cleanNameKey)) {
          key = chavePorNomeLimpo.get(cleanNameKey)!;
        } else if (!ehLid && cleanNameKey && !chavePorNomeLimpo.has(cleanNameKey)) {
          chavePorNomeLimpo.set(cleanNameKey, key);
        }

        const tsIso = c.last_message_time ? new Date(c.last_message_time).toISOString() : '';
        const existente = mapa.get(key);

        if (!existente) {
          mapa.set(key, {
            id: String(c.id),
            allChatIds: [String(c.id)],
            phone,
            name: rawName,
            profilePic: c.profile_pic ? String(c.profile_pic) : null,
            remoteJid: rjid,
            ehGrupo,
            lastMessage: String(c.last_message || ''),
            lastMessageTime: tsIso,
            unreadCount: Number(c.unread_count || 0),
          });
        } else {
          if (!existente.allChatIds.includes(String(c.id))) {
            existente.allChatIds.push(String(c.id));
          }
          // Prefere nome real ao invés de só número
          if (nomeEhSoNumero(existente.name) && !nomeEhSoNumero(rawName)) {
            existente.name = rawName;
          }
          // Prefere foto de perfil preenchida
          if (!existente.profilePic && c.profile_pic) {
            existente.profilePic = String(c.profile_pic);
          }
          // Prefere JID real (@s.whatsapp.net) ao invés de @lid para envio
          if (existente.remoteJid.endsWith('@lid') && rjid && !ehLid) {
            existente.remoteJid = rjid;
            existente.phone = phone || existente.phone;
          }
          // Mantém a mensagem mais recente
          if (tsIso && (!existente.lastMessageTime || tsIso > existente.lastMessageTime)) {
            existente.lastMessageTime = tsIso;
            if (c.last_message) existente.lastMessage = String(c.last_message);
          } else if (!existente.lastMessage && c.last_message) {
            existente.lastMessage = String(c.last_message);
          }
          existente.unreadCount = Math.max(existente.unreadCount, Number(c.unread_count || 0));
        }
      }

      conversas = Array.from(mapa.values())
        .sort((a, b) => (b.lastMessageTime || '').localeCompare(a.lastMessageTime || ''))
        .slice(0, 100);

      if (conversas.some((c) => !c.profilePic)) {
        syncMissingProfilePicsForOwner(ownerId, 45).catch(() => {});
      }
    }

    let pausasAtivas = 0;
    const poolPausas = getEmailDbPool();
    if (poolPausas) {
      const pr = await poolPausas
        .query(
          `SELECT COUNT(*)::int AS total FROM whats_pessoal_pausas_manuais WHERE owner_id = $1 AND pausado_ate > NOW()`,
          [ownerId]
        )
        .catch(() => null);
      pausasAtivas = Number(pr?.rows?.[0]?.total || 0);
    }

    return NextResponse.json({
      ok: true,
      ownerId,
      config,
      regras,
      triagens,
      stats,
      gruposDisponiveis,
      googleCalendarConectado: gcalStatus.connected,
      empresasDisponiveis,
      leadsComercial,
      automacaoConfig,
      blacklist,
      perfilEstilo,
      conversas,
      pausasAtivas,
    });
  } catch (err) {
    console.error('[api/whats-pessoal GET] Erro:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Erro ao carregar Whats Pessoal.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;

  try {
    const ownerId = resolvePersonalOwnerId(auth.session.userId);
    const body = await req.json();
    const saved = await saveWhatsPessoalConfig(ownerId, body);
    return NextResponse.json({ ok: true, config: saved });
  } catch (err) {
    console.error('[api/whats-pessoal PUT] Erro:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Erro ao salvar configuração.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;

  try {
    const ownerId = resolvePersonalOwnerId(auth.session.userId);
    const body = await req.json();
    const action = String(body?.action || '').trim();

    if (action === 'salvar_regra') {
      const alvoJid = String(body?.alvoJid || '').trim();
      if (!alvoJid) {
        return NextResponse.json({ error: 'Informe o telefone ou grupo.' }, { status: 400 });
      }
      const regra = await salvarRegraWhatsPessoal(ownerId, {
        alvoJid,
        nomeAlvo: String(body?.nomeAlvo || alvoJid).trim(),
        ehGrupo: Boolean(body?.ehGrupo || alvoJid.endsWith('@g.us')),
        acao: (body?.acao || 'rascunho') as AcaoRegraWhatsPessoal,
        instrucaoExtra: String(body?.instrucaoExtra || '').trim(),
        empresaId: body?.empresaId ? String(body.empresaId).trim() : null,
      });
      return NextResponse.json({ ok: true, regra });
    }

    if (action === 'remover_regra') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'ID da regra obrigatório.' }, { status: 400 });
      await removerRegraWhatsPessoal(ownerId, id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'aprovar_rascunho') {
      const id = String(body?.id || '').trim();
      const texto = String(body?.texto || '').trim();
      const comoAudio = Boolean(body?.comoAudio);
      if (!id || !texto) {
        return NextResponse.json({ error: 'ID da triagem e texto são obrigatórios.' }, { status: 400 });
      }
      const pool = getEmailDbPool();
      if (!pool) return NextResponse.json({ error: 'Banco indisponível.' }, { status: 500 });
      await ensureWhatsPessoalTables();

      const found = await pool.query(
        `SELECT remote_jid, phone FROM whats_pessoal_triagem WHERE owner_id = $1 AND id = $2`,
        [ownerId, id]
      );
      const row = found.rows[0];
      if (!row) {
        return NextResponse.json({ error: 'Item de triagem não encontrado.' }, { status: 404 });
      }

      const sendRes = await enviarRespostaWhatsPessoal({
        ownerId,
        target: row.remote_jid || row.phone,
        texto,
        comoAudio,
      });
      if (!sendRes?.sent && !sendRes?.queued) {
        return NextResponse.json(
          { error: sendRes?.error || 'Falha ao enviar resposta pelo WhatsApp.' },
          { status: 502 }
        );
      }

      const textoSalvo = sendRes.enviadoComoAudio ? `🎧 [Áudio] ${texto}` : texto;
      await pool.query(
        `UPDATE whats_pessoal_triagem
            SET status = 'aprovado_manual',
                resposta_enviada = $3,
                updated_at = NOW()
          WHERE owner_id = $1 AND id = $2`,
        [ownerId, id, textoSalvo]
      );

      return NextResponse.json({
        ok: true,
        queued: Boolean(sendRes.queued),
        enviadoComoAudio: sendRes.enviadoComoAudio,
      });
    }

    if (action === 'ignorar_triagem') {
      const id = String(body?.id || '').trim();
      const pool = getEmailDbPool();
      if (pool && id) {
        await ensureWhatsPessoalTables();
        await pool.query(
          `UPDATE whats_pessoal_triagem
              SET status = 'ignorado', updated_at = NOW()
            WHERE owner_id = $1 AND id = $2`,
          [ownerId, id]
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'criar_compromisso') {
      const id = String(body?.id || '').trim();
      const titulo = String(body?.titulo || '').trim();
      if (!titulo) {
        return NextResponse.json({ error: 'Título do compromisso é obrigatório.' }, { status: 400 });
      }

      const dataComp =
        typeof body?.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.data)
          ? body.data
          : getTodayBrtDateStr();
      const horarioComp =
        typeof body?.horario === 'string' && /^\d{2}:\d{2}$/.test(body.horario)
          ? body.horario
          : getNextSlotBrtHorario();
      const localComp = String(body?.local || 'WhatsApp Pessoal').trim();
      const participanteComp = String(body?.participante || '').trim();

      const task = await createAgendaTaskFromDemand({
        title: titulo,
        clienteParticipante: participanteComp || undefined,
        dateStr: dataComp,
        horario: horarioComp,
        consultorId: auth.session.userId,
        location: localComp,
      });

      const gcalRes = await criarEventoGoogleCalendar(auth.session.userId, {
        titulo,
        data: dataComp,
        horario: horarioComp,
        local: localComp,
        descricao: participanteComp ? `Participante: ${participanteComp}\nAgendado via Whats Pessoal IA` : undefined,
      });

      if (gcalRes.created && gcalRes.googleEventId) {
        await db.agendaTask
          .update({
            where: { id: task.id },
            data: { googleEventId: gcalRes.googleEventId },
          })
          .catch(() => {});
      }

      const pool = getEmailDbPool();
      if (pool && id) {
        await ensureWhatsPessoalTables();
        await pool.query(
          `UPDATE whats_pessoal_triagem
              SET compromisso_criado_id = $3, updated_at = NOW()
            WHERE owner_id = $1 AND id = $2`,
          [ownerId, id, task.id]
        );
      }

      return NextResponse.json({
        ok: true,
        task,
        googleCalendarCriado: gcalRes.created,
        googleEventLink: gcalRes.htmlLink || null,
      });
    }

    if (action === 'simular') {
      const mensagem = String(body?.mensagem || '').trim();
      if (!mensagem) {
        return NextResponse.json({ error: 'Digite uma mensagem para simular.' }, { status: 400 });
      }
      const ehGrupo = Boolean(body?.ehGrupo);
      const senderName = String(body?.senderName || 'Contato Teste').trim();
      const ehAudio = Boolean(body?.ehAudio);
      const config = await getWhatsPessoalConfig(ownerId);
      const mencionouVoce = ehGrupo
        ? Boolean(body?.mencionouVoce) || detectarMencaoNoTexto(mensagem, config)
        : false;

      const empresaIdSim = body?.empresaId ? String(body.empresaId).trim() : null;
      const empSim = empresaIdSim
        ? await db.empresa
            .findUnique({
              where: { id: empresaIdSim },
              select: { id: true, nomeFantasia: true, razaoSocial: true },
            })
            .catch(() => null)
        : null;

      const analise = await analisarMensagemWhatsPessoal({
        ownerId,
        config,
        senderName,
        ehGrupo,
        mensagem,
        ehAudio,
        empresaId: empSim?.id || null,
        empresaNome: empSim ? empSim.nomeFantasia || empSim.razaoSocial : null,
      });

      const decisao = decidirSeRespondeAutomatico({
        config,
        regra: null,
        ehGrupo,
        mencionouVoce,
      });

      return NextResponse.json({
        ok: true,
        analise,
        decisao,
        mencionouVoce,
      });
    }

    if (action === 'comercial_importar_leads') {
      const textoLista = typeof body?.textoLista === 'string' ? body.textoLista : '';
      const leadsInput = Array.isArray(body?.leads) ? body.leads : parsearListaLeadsTexto(textoLista);
      if (!leadsInput.length) {
        return NextResponse.json(
          { error: 'Nenhum telefone válido encontrado. Use formato: Nome, 46999998888, Empresa' },
          { status: 400 }
        );
      }
      const resImp = await importarLeadsProspeccao(ownerId, leadsInput);
      return NextResponse.json({ ok: true, ...resImp });
    }

    if (action === 'comercial_disparar_proximo') {
      const template = String(body?.template || '').trim();
      const personalizarComIa = body?.personalizarComIa !== false;
      const enviarComoAudio = Boolean(body?.enviarComoAudio);
      const msgsPorMinuto = Number(body?.msgsPorMinuto || 2);

      if (!template) {
        return NextResponse.json({ error: 'Escreva a mensagem de abordagem comercial.' }, { status: 400 });
      }

      const pool = getEmailDbPool();
      if (!pool) return NextResponse.json({ error: 'Banco indisponível.' }, { status: 500 });
      await ensureWhatsPessoalComercialTable();

      const rate = await verificarCooldownRateLimitComercial(ownerId, msgsPorMinuto);
      if (!rate.liberado) {
        return NextResponse.json({
          ok: true,
          rateLimited: true,
          aguardarSegundos: rate.aguardarSegundos,
        });
      }

      const nextRes = await pool.query(
        `SELECT * FROM whats_pessoal_prospeccao
          WHERE owner_id = $1 AND status = 'fila'
          ORDER BY created_at ASC
          LIMIT 1`,
        [ownerId]
      );
      const row = nextRes.rows[0];
      if (!row) {
        return NextResponse.json({ ok: true, finalizado: true, restantes: 0 });
      }

      // Verifica lista "Não Chamar" e clientes ativos antes de disparar
      const checkBloq = await estaBloqueadoParaProspeccao(ownerId, {
        telefone: row.telefone,
        empresa: row.empresa,
      });
      if (checkBloq.bloqueado) {
        await pool.query(
          `UPDATE whats_pessoal_prospeccao
              SET status = 'pausado', erro = $3, ultima_interacao_em = NOW()
            WHERE owner_id = $1 AND id = $2`,
          [ownerId, row.id, checkBloq.motivo || 'Na lista Não Chamar']
        );
        const countRes = await pool.query(
          `SELECT COUNT(*)::int AS restantes FROM whats_pessoal_prospeccao WHERE owner_id = $1 AND status = 'fila'`,
          [ownerId]
        );
        return NextResponse.json({
          ok: true,
          enviado: false,
          erro: checkBloq.motivo,
          lead: { id: row.id, nome: row.nome, telefone: row.telefone },
          restantes: Number(countRes.rows[0]?.restantes || 0),
          proximoDelaySegundos: 2,
        });
      }

      // Valida se o número realmente tem WhatsApp antes de tentar enviar (proteção anti-ban)
      const checkWa = await validarNumeroNoWhatsApp(ownerId, row.telefone);
      if (!checkWa.valido) {
        await pool.query(
          `UPDATE whats_pessoal_prospeccao
              SET status = 'erro', erro = $3, ultima_interacao_em = NOW()
            WHERE owner_id = $1 AND id = $2`,
          [ownerId, row.id, checkWa.motivo || 'Número sem WhatsApp']
        );
        const countRes = await pool.query(
          `SELECT COUNT(*)::int AS restantes FROM whats_pessoal_prospeccao WHERE owner_id = $1 AND status = 'fila'`,
          [ownerId]
        );
        return NextResponse.json({
          ok: true,
          enviado: false,
          erro: checkWa.motivo,
          lead: { id: row.id, nome: row.nome, telefone: row.telefone },
          restantes: Number(countRes.rows[0]?.restantes || 0),
          proximoDelaySegundos: 3,
        });
      }

      const cfg = await getWhatsPessoalConfig(ownerId);
      const mensagemFinal = await personalizarMensagemAbordagem({
        ownerId,
        template,
        lead: { nome: row.nome || '', empresa: row.empresa || '', segmento: row.segmento || '' },
        personalizarComIa,
        nomeDono: cfg.nomeDono,
      });

      const sendRes = await enviarRespostaWhatsPessoal({
        ownerId,
        target: row.telefone,
        texto: mensagemFinal,
        comoAudio: enviarComoAudio,
      });

      if (sendRes.sent || sendRes.queued) {
        await pool.query(
          `UPDATE whats_pessoal_prospeccao
              SET status = 'enviado',
                  mensagem_enviada = $3,
                  enviar_como_audio = $4,
                  erro = NULL,
                  enviado_em = NOW(),
                  ultima_interacao_em = NOW()
            WHERE owner_id = $1 AND id = $2`,
          [ownerId, row.id, mensagemFinal, sendRes.enviadoComoAudio]
        );
        await agendarProximoFollowupLead(ownerId, row.id, 0);
      } else {
        await pool.query(
          `UPDATE whats_pessoal_prospeccao
              SET status = 'erro',
                  erro = $3,
                  ultima_interacao_em = NOW()
            WHERE owner_id = $1 AND id = $2`,
          [ownerId, row.id, sendRes.error || 'Falha ao enviar']
        );
      }

      const countRes = await pool.query(
        `SELECT COUNT(*)::int AS restantes FROM whats_pessoal_prospeccao WHERE owner_id = $1 AND status = 'fila'`,
        [ownerId]
      );
      const restantes = Number(countRes.rows[0]?.restantes || 0);

      return NextResponse.json({
        ok: true,
        enviado: Boolean(sendRes.sent || sendRes.queued),
        enviadoComoAudio: sendRes.enviadoComoAudio,
        erro: sendRes.error || null,
        lead: { id: row.id, nome: row.nome, telefone: row.telefone },
        restantes,
        proximoDelaySegundos: Math.ceil(rate.intervaloComJitterMs / 1000),
      });
    }

    if (action === 'comercial_atualizar_status') {
      const id = String(body?.id || '').trim();
      const status = String(body?.status || '').trim() as StatusLeadComercial;
      if (!id || !status) return NextResponse.json({ error: 'ID e status obrigatórios.' }, { status: 400 });
      await atualizarStatusLeadComercial(ownerId, id, status);
      return NextResponse.json({ ok: true });
    }

    if (action === 'comercial_remover_lead') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
      await removerLeadComercial(ownerId, id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'salvar_automacao_config') {
      const saved = await saveAutomacaoConfig(ownerId, body?.config || body);
      return NextResponse.json({ ok: true, automacaoConfig: saved });
    }

    if (action === 'rodar_pesquisa_agora') {
      const resPesq = await executarPesquisaDiariaLeads(ownerId, true);
      return NextResponse.json(resPesq);
    }

    if (action === 'rodar_followup_agora') {
      const resFu = await dispararProximoFollowupPendente(ownerId);
      return NextResponse.json({ ok: true, ...resFu });
    }

    if (action === 'enviar_briefing_agora') {
      const resBr = await enviarBriefingDiarioWhatsPessoal(ownerId, true);
      return NextResponse.json({ ok: resBr.enviado, ...resBr });
    }

    if (action === 'blacklist_adicionar') {
      const tipo = (['telefone', 'empresa', 'cnpj'].includes(body?.tipo)
        ? body.tipo
        : 'telefone') as TipoBlacklist;
      const valor = String(body?.valor || '').trim();
      if (!valor) {
        return NextResponse.json({ error: 'Informe o telefone, empresa ou CNPJ para bloquear.' }, { status: 400 });
      }
      const item = await adicionarBlacklist(ownerId, {
        tipo,
        valor,
        motivo: String(body?.motivo || '').trim(),
        origem: 'manual',
      });
      return NextResponse.json({ ok: true, item });
    }

    if (action === 'blacklist_remover') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
      await removerBlacklist(ownerId, id);
      return NextResponse.json({ ok: true });
    }

    if (action === 'aprender_perfil_estilo') {
      const textoExtra = typeof body?.textoExtra === 'string' ? body.textoExtra : undefined;
      const cfg = await getWhatsPessoalConfig(ownerId);
      const resPerf = await aprenderPerfilEstiloDoHistorico(ownerId, {
        textoExtra,
        nomeDono: cfg.nomeDono,
      });
      return NextResponse.json(resPerf, { status: resPerf.ok ? 200 : 400 });
    }

    if (action === 'toggle_perfil_estilo') {
      await setPerfilEstiloAtivo(ownerId, Boolean(body?.ativo));
      return NextResponse.json({ ok: true });
    }

    if (action === 'limpar_pausas_manuais') {
      const pool = getEmailDbPool();
      if (pool) {
        await pool
          .query(`DELETE FROM whats_pessoal_pausas_manuais WHERE owner_id = $1`, [ownerId])
          .catch(() => {});
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'enviar_anexo_chat') {
      const chatId = String(body?.chatId || '').trim();
      const target = String(body?.remoteJid || body?.phone || '').trim();
      const fileName = String(body?.fileName || 'documento.pdf').trim().slice(0, 180);
      const mimeType = String(body?.mimeType || 'application/pdf').trim().toLowerCase();
      const rawB64 = String(body?.base64 || '').trim();
      const cleanB64 = rawB64.includes('base64,') ? rawB64.split('base64,')[1] : rawB64;
      const legenda = String(body?.legenda || '').trim();

      if (!target || !cleanB64) {
        return NextResponse.json({ error: 'Selecione um arquivo válido para enviar.' }, { status: 400 });
      }
      const estimatedBytes = Math.floor((cleanB64.length * 3) / 4);
      if (estimatedBytes > 12 * 1024 * 1024) {
        return NextResponse.json({ error: 'Arquivo excede o limite de 12 MB.' }, { status: 400 });
      }

      const mediaType: 'image' | 'document' = mimeType.startsWith('image/') ? 'image' : 'document';
      const mediaUrl = `data:${mimeType};base64,${cleanB64}`;
      const caption = legenda || (mediaType === 'image' ? '📷 Imagem' : `📄 ${fileName}`);

      const sendRes = await sendBaileysLiveMessage(
        target,
        caption,
        { mediaType, mediaUrl, fileName, mimeType, remetente: { nome: 'Você', sentBy: 'consultor' } },
        ownerId
      );

      if (!sendRes?.sent && !sendRes?.queued) {
        return NextResponse.json(
          { error: sendRes?.error || 'Falha ao enviar anexo no WhatsApp.' },
          { status: 502 }
        );
      }

      // Você assumiu a conversa: a IA para de responder neste chat.
      if (chatId) {
        await registrarPausaManualChat(ownerId, chatId, target.split('@')[0]).catch(() => {});
      }
      // Enviado na hora, o próprio envio já grava no histórico (como "Você"). Só grava aqui quando foi para a fila.
      const pool = getEmailDbPool();
      if (pool && chatId) {
        const msgId = `msg_wp_doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        if (sendRes.queued) await pool
          .query(
            `INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, status, timestamp, sent_by)
             VALUES ($1, $2, $3, TRUE, 'Você', $4, $5, $6, $7, 'enviado', NOW(), 'consultor')
             ON CONFLICT (id) DO NOTHING`,
            [msgId, ownerId, chatId, caption, mediaType, mediaType === 'image' ? mediaUrl : null, fileName]
          )
          .catch(() => {});
        await pool
          .query(
            `UPDATE whatsapp_chats SET last_message = $3, last_message_time = NOW(), unread_count = 0 WHERE owner_id = $1 AND id = $2`,
            [ownerId, chatId, caption]
          )
          .catch(() => {});
      }

      return NextResponse.json({ ok: true, queued: Boolean(sendRes.queued) });
    }

    if (action === 'marcar_lida') {
      const ids: string[] = Array.isArray(body?.chatIds)
        ? body.chatIds.map((x: any) => String(x || '').trim()).filter(Boolean)
        : body?.chatId
          ? [String(body.chatId).trim()]
          : [];
      const pool = getEmailDbPool();
      if (pool && ids.length > 0) {
        await pool
          .query(
            `UPDATE whatsapp_chats SET unread_count = 0 WHERE owner_id = $1 AND id = ANY($2::text[])`,
            [ownerId, ids]
          )
          .catch(() => {});
      }
      return NextResponse.json({ ok: true });
    }

    if (action === 'enviar_mensagem_chat') {
      const chatId = String(body?.chatId || '').trim();
      const target = String(body?.remoteJid || body?.phone || '').trim();
      const texto = String(body?.texto || '').trim();
      const comoAudio = Boolean(body?.comoAudio);
      if (!target || !texto) {
        return NextResponse.json({ error: 'Selecione a conversa e digite a mensagem.' }, { status: 400 });
      }
      const cfg = await getWhatsPessoalConfig(ownerId);
      const sendRes = await enviarRespostaWhatsPessoal({
        ownerId,
        target,
        texto,
        comoAudio,
        modoHumano: false, // Envio manual direto do painel: sem delay artificial
        voiceId: cfg.voiceIdClonado || undefined,
        envioManual: true,
      });
      if (!sendRes.sent && !sendRes.queued) {
        return NextResponse.json({ error: sendRes.error || 'Falha ao enviar mensagem.' }, { status: 502 });
      }
      // Você assumiu a conversa pelo painel: a IA para de responder neste chat.
      if (chatId) {
        await registrarPausaManualChat(ownerId, chatId, target.split('@')[0]).catch(() => {});
      }
      // Enviado na hora, o próprio envio já grava no histórico (como "Você"). Só grava aqui quando foi para a fila.
      const pool = getEmailDbPool();
      if (pool && chatId) {
        const msgId = `msg_wp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const textoSalvo = sendRes.enviadoComoAudio ? `🎧 [Áudio] ${texto}` : texto;
        if (sendRes.queued) await pool
          .query(
            `INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, status, timestamp, sent_by)
             VALUES ($1, $2, $3, TRUE, 'Você', $4, $5, 'enviado', NOW(), 'consultor')
             ON CONFLICT (id) DO NOTHING`,
            [msgId, ownerId, chatId, textoSalvo, sendRes.enviadoComoAudio ? 'audio' : 'text']
          )
          .catch(() => {});
        await pool
          .query(
            `UPDATE whatsapp_chats SET last_message = $3, last_message_time = NOW(), unread_count = 0 WHERE owner_id = $1 AND id = $2`,
            [ownerId, chatId, textoSalvo]
          )
          .catch(() => {});
      }
      return NextResponse.json({ ok: true, enviadoComoAudio: sendRes.enviadoComoAudio });
    }

    if (action === 'sugerir_resposta_chat') {
      const chatId = String(body?.chatId || '').trim();
      const senderName = String(body?.senderName || 'Contato').trim();
      const ehGrupo = Boolean(body?.ehGrupo);
      const pool = getEmailDbPool();
      if (!pool || !chatId) {
        return NextResponse.json({ error: 'Conversa inválida.' }, { status: 400 });
      }
      const histRes = await pool
        .query(
          `SELECT from_me, sender_name, text FROM whatsapp_messages WHERE owner_id = $1 AND chat_id = $2 ORDER BY timestamp DESC LIMIT 10`,
          [ownerId, chatId]
        )
        .catch(() => null);
      const rows = (histRes?.rows || []).reverse();
      const ultimaRecebida = [...rows].reverse().find((r) => !r.from_me)?.text || rows[rows.length - 1]?.text || 'Oi';
      const historicoRecente = rows
        .map((r) => `${r.from_me ? 'Você' : r.sender_name || senderName}: ${String(r.text || '').slice(0, 220)}`)
        .join('\n');
      const config = await getWhatsPessoalConfig(ownerId);
      const analise = await analisarMensagemWhatsPessoal({
        ownerId,
        config,
        senderName,
        ehGrupo,
        mensagem: String(ultimaRecebida),
        ehAudio: false,
        historicoRecente,
      });
      return NextResponse.json({ ok: true, sugestao: analise.rascunhoResposta });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err) {
    console.error('[api/whats-pessoal POST] Erro:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Erro ao executar ação.' },
      { status: 500 }
    );
  }
}
