import { NextRequest, NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { getEmailDbPool } from '../../../../lib/email-db';
import { ensureAgendaGruposTables } from '../../../../lib/agenda-lembretes';
import { encontrarSessaoAdminPorNumero } from '../../../../lib/nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from '../../../../lib/baileys-manager';
import { resolveWhatsAppOwnerId } from '../../../../lib/whatsapp-owner';
import { generateText } from '../../../../lib/ai-provider';
import { getWhatsAppConfig } from '../../../../lib/whatsapp-service';
import { getTodayBrtDateStr } from '../../../../lib/whatsapp-agenda';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

let tabelaEnviosMensaisGarantida = false;

export async function ensureEnviosMensaisTable() {
  if (tabelaEnviosMensaisGarantida) return;
  const pool = getEmailDbPool();
  if (!pool) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS empresa_grupo_envios_mensais (
      id TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      group_jid TEXT NOT NULL,
      competencia TEXT NOT NULL,
      qtd_notas INT NOT NULL DEFAULT 0,
      qtd_boletos INT NOT NULL DEFAULT 0,
      enviado_por TEXT NOT NULL DEFAULT '',
      enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (empresa_id, competencia)
    );
  `);
  tabelaEnviosMensaisGarantida = true;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;
  if (auth.session.role === 'cliente') {
    return NextResponse.json({ error: 'Acesso restrito a consultores e administradores.' }, { status: 403 });
  }

  try {
    await ensureAgendaGruposTables();
    await ensureEnviosMensaisTable();

    const competenciaParam = (req.nextUrl.searchParams.get('competencia') || '').trim();
    const competencia = /^\d{4}-\d{2}$/.test(competenciaParam)
      ? competenciaParam
      : getTodayBrtDateStr().slice(0, 7);
    const empresaIdFiltro = (req.nextUrl.searchParams.get('empresaId') || '').trim();
    const groupJidMensagens = (req.nextUrl.searchParams.get('groupJid') || '').trim();

    // Se pediu o histórico recente de mensagens de um grupo específico
    if (groupJidMensagens) {
      const poolMsgs = getEmailDbPool();
      if (!poolMsgs) return NextResponse.json({ ok: true, mensagens: [] });
      const resMsgs = await poolMsgs
        .query(
          `SELECT m.id, m.from_me, m.sender_name, m.text, m.media_type, m.timestamp
             FROM whatsapp_chats c
             JOIN whatsapp_messages m ON m.chat_id = c.id
            WHERE c.remote_jid = $1
            ORDER BY m.timestamp DESC
            LIMIT 30`,
          [groupJidMensagens]
        )
        .catch(() => null);
      const mensagens = (resMsgs?.rows || []).reverse().map((m) => ({
        id: String(m.id),
        fromMe: Boolean(m.from_me),
        senderName: String(m.sender_name || (m.from_me ? 'Equipe' : 'Cliente')),
        text: String(m.text || ''),
        mediaType: String(m.media_type || 'text'),
        timestamp: m.timestamp ? new Date(m.timestamp).toISOString() : '',
      }));
      return NextResponse.json({ ok: true, groupJid: groupJidMensagens, mensagens });
    }

    const [vinculosRows, empresasRows, nfsesMes] = await Promise.all([
      db.$queryRawUnsafe<
        Array<{ empresa_id: string; group_jid: string; group_name: string | null }>
      >(`SELECT empresa_id, group_jid, group_name FROM empresa_whatsapp_grupos`),
      db.empresa.findMany({
        select: { id: true, nomeFantasia: true, razaoSocial: true, cnpj: true },
      }),
      db.nfsE.findMany({
        where: {
          status: 'emitida',
          OR: [
            { dataCompetencia: { startsWith: competencia } },
            { dataEmissao: { startsWith: competencia } },
          ],
          ...(empresaIdFiltro ? { empresaId: empresaIdFiltro } : {}),
        },
        select: {
          id: true,
          empresaId: true,
          numero: true,
          tomadorRazaoSocial: true,
          valorLiquido: true,
          dataEmissao: true,
          dataCompetencia: true,
          ambiente: true,
          documento: { select: { nfseId: true } },
        },
        orderBy: [{ dataEmissao: 'desc' }, { numero: 'desc' }],
        take: 250,
      }),
    ]);

    // Se pediu apenas as NFS-e de uma empresa específica para o formulário de envio
    if (empresaIdFiltro) {
      return NextResponse.json({
        ok: true,
        competencia,
        nfseDoMes: nfsesMes.map((n) => ({
          id: n.id,
          numero: n.numero,
          tomadorNome: n.tomadorRazaoSocial,
          valorLiquido: n.valorLiquido,
          dataEmissao: n.dataEmissao,
          dataCompetencia: n.dataCompetencia,
          ambiente: n.ambiente || 'producao',
          temXml: Boolean(n.documento?.nfseId),
        })),
      });
    }

    const mapaEmpresas = new Map(empresasRows.map((e) => [e.id, e]));
    const nfseCountPorEmpresa = new Map<string, number>();
    for (const n of nfsesMes) {
      nfseCountPorEmpresa.set(n.empresaId, (nfseCountPorEmpresa.get(n.empresaId) || 0) + 1);
    }

    const pool = getEmailDbPool();
    const enviosPorEmpresa = new Map<
      string,
      { qtdNotas: number; qtdBoletos: number; enviadoEm: string }
    >();
    const ultimaMsgPorGrupo = new Map<
      string,
      { fromMe: boolean; senderName: string; text: string; timestamp: string }
    >();

    if (pool) {
      const envRes = await pool
        .query(
          `SELECT empresa_id, qtd_notas, qtd_boletos, enviado_em
             FROM empresa_grupo_envios_mensais
            WHERE competencia = $1`,
          [competencia]
        )
        .catch(() => null);
      for (const r of envRes?.rows || []) {
        enviosPorEmpresa.set(r.empresa_id, {
          qtdNotas: Number(r.qtd_notas || 0),
          qtdBoletos: Number(r.qtd_boletos || 0),
          enviadoEm: r.enviado_em ? new Date(r.enviado_em).toISOString() : '',
        });
      }

      const jids = vinculosRows.map((v) => v.group_jid).filter(Boolean);
      if (jids.length > 0) {
        const msgRes = await pool
          .query(
            `SELECT DISTINCT ON (c.remote_jid)
                c.remote_jid,
                m.from_me,
                m.sender_name,
                m.text,
                m.timestamp
               FROM whatsapp_chats c
               JOIN whatsapp_messages m ON m.chat_id = c.id
              WHERE c.remote_jid = ANY($1::text[])
              ORDER BY c.remote_jid, m.timestamp DESC`,
            [jids]
          )
          .catch(() => null);
        for (const r of msgRes?.rows || []) {
          ultimaMsgPorGrupo.set(r.remote_jid, {
            fromMe: Boolean(r.from_me),
            senderName: String(r.sender_name || ''),
            text: String(r.text || '').slice(0, 220),
            timestamp: r.timestamp ? new Date(r.timestamp).toISOString() : '',
          });
        }
      }
    }

    const agoraMs = Date.now();
    const grupos = vinculosRows
      .map((v) => {
        const emp = mapaEmpresas.get(v.empresa_id);
        const ultima = ultimaMsgPorGrupo.get(v.group_jid) || null;
        const envioMes = enviosPorEmpresa.get(v.empresa_id) || null;

        let slaStatus: 'critico' | 'aguardando' | 'em_dia' | 'sem_movimento' = 'sem_movimento';
        let semRetornoMinutos = 0;

        if (ultima?.timestamp) {
          if (ultima.fromMe) {
            slaStatus = 'em_dia';
          } else {
            semRetornoMinutos = Math.max(
              0,
              Math.floor((agoraMs - new Date(ultima.timestamp).getTime()) / 60000)
            );
            slaStatus = semRetornoMinutos >= 120 ? 'critico' : 'aguardando';
          }
        }

        return {
          empresaId: v.empresa_id,
          empresaNome: emp ? emp.nomeFantasia || emp.razaoSocial : v.empresa_id,
          groupJid: v.group_jid,
          groupName: (v.group_name || v.group_jid).replace(/^👥\s*/, ''),
          slaStatus,
          semRetornoMinutos,
          ultimaMensagem: ultima,
          envioMes,
          nfseEmitidasMes: nfseCountPorEmpresa.get(v.empresa_id) || 0,
        };
      })
      .sort((a, b) => {
        const peso = { critico: 0, aguardando: 1, em_dia: 2, sem_movimento: 3 };
        if (peso[a.slaStatus] !== peso[b.slaStatus]) return peso[a.slaStatus] - peso[b.slaStatus];
        return b.semRetornoMinutos - a.semRetornoMinutos;
      });

    const resumo = {
      totalGrupos: grupos.length,
      criticos: grupos.filter((g) => g.slaStatus === 'critico').length,
      aguardando: grupos.filter((g) => g.slaStatus === 'aguardando').length,
      emDia: grupos.filter((g) => g.slaStatus === 'em_dia').length,
      faltaEnvioMes: grupos.filter((g) => !g.envioMes).length,
      enviadosMes: grupos.filter((g) => Boolean(g.envioMes)).length,
    };

    return NextResponse.json({ ok: true, competencia, resumo, grupos });
  } catch (err) {
    console.error('[grupos-acompanhamento GET] Erro:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Erro ao carregar acompanhamento de grupos.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;
  if (auth.session.role === 'cliente') {
    return NextResponse.json({ error: 'Acesso restrito a consultores e administradores.' }, { status: 403 });
  }

  try {
    const body = await req.json();
    const action = String(body?.action || '').trim();
    const groupJid = String(body?.groupJid || '').trim();

    if (!groupJid || !groupJid.endsWith('@g.us')) {
      return NextResponse.json({ error: 'Grupo inválido (@g.us).' }, { status: 400 });
    }

    if (action === 'sugerir_resposta') {
      const empresaNome = String(body?.empresaNome || 'Cliente').trim();
      const pool = getEmailDbPool();
      let historico = '';

      if (pool) {
        const res = await pool
          .query(
            `SELECT m.from_me, m.sender_name, m.text
               FROM whatsapp_chats c
               JOIN whatsapp_messages m ON m.chat_id = c.id
              WHERE c.remote_jid = $1
              ORDER BY m.timestamp DESC
              LIMIT 8`,
            [groupJid]
          )
          .catch(() => null);
        if (res?.rows?.length) {
          historico = res.rows
            .reverse()
            .map((r) => `${r.from_me ? 'Nossa equipe' : r.sender_name || 'Cliente'}: ${String(r.text || '').slice(0, 240)}`)
            .join('\n');
        }
      }

      const cfgDef = await getWhatsAppConfig('default').catch(() => null);
      const ai = await generateText({
        system:
          'Você é um consultor empresarial/contábil respondendo no grupo de WhatsApp de uma empresa cliente. Escreva uma resposta curta (2 a 3 linhas), educada, objetiva e humana dando retorno à última mensagem do cliente sem inventar prazos ou valores que não estejam no histórico. Retorne APENAS o texto pronto para enviar.',
        prompt: `Empresa do grupo: ${empresaNome}\nÚltimas mensagens no grupo:\n${historico || '(Sem histórico recente)'}`,
        temperature: 0.35,
        maxTokens: 250,
        configs: [cfgDef],
      }).catch(() => ({ text: null }));

      return NextResponse.json({
        ok: true,
        sugestao:
          ai?.text?.trim() ||
          'Olá pessoal! Vimos a mensagem de vocês aqui, já estamos verificando e damos retorno em seguida.',
      });
    }

    if (action === 'responder_grupo') {
      const texto = String(body?.texto || '').trim();
      if (!texto) {
        return NextResponse.json({ error: 'Digite a mensagem para enviar no grupo.' }, { status: 400 });
      }

      const ownerPref = resolveWhatsAppOwnerId(req);
      const ownerId =
        (await encontrarSessaoAdminPorNumero('46999800010', ownerPref)) || ownerPref || 'default';

      const sendRes = await sendBaileysLiveMessage(
        groupJid,
        texto,
        { mediaType: 'text' },
        ownerId
      );

      if (!sendRes?.sent && !sendRes?.queued) {
        return NextResponse.json(
          { error: sendRes?.error || 'Falha ao enviar resposta no grupo.' },
          { status: 502 }
        );
      }

      return NextResponse.json({ ok: true, queued: Boolean(sendRes.queued) });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err) {
    console.error('[grupos-acompanhamento POST] Erro:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Erro na ação do grupo.' },
      { status: 500 }
    );
  }
}
