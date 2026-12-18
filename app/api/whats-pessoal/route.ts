import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import db from '@/lib/prisma';
import { getEmailDbPool } from '@/lib/email-db';
import { listarGruposBaileys } from '@/lib/baileys-manager';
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
      const resPerf = await aprenderPerfilEstiloDoHistorico(ownerId);
      return NextResponse.json(resPerf, { status: resPerf.ok ? 200 : 400 });
    }

    if (action === 'toggle_perfil_estilo') {
      await setPerfilEstiloAtivo(ownerId, Boolean(body?.ativo));
      return NextResponse.json({ ok: true });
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
