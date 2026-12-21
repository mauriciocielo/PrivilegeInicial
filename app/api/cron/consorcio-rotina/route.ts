import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensureConsorcioTables,
  executarAvisosAssembleiaConsorcio,
  executarAvisosVencimentoBoletoConsorcio,
  executarFollowUpLanceConsorcio,
  executarFollowUpLeadsZoeConsorcio,
  executarRotinaMatinalConsorcio,
  iaConsorcioRespondeAutomatico,
} from '../../../../lib/consorcio-service';
import { processarFilaBoletosConsorcio } from '../../../../lib/consorcio-disparo-lote';
import type { EtapaAvisoVencimento } from '../../../../lib/consorcio-utils';
import { retomarRodadasPendentes, rodarRodadaPersistida } from '../../../../lib/consorcio-rodadas';
import { retomarEnviosGruposPendentes } from '../../../../lib/consorcio-comunicados';

/** Lembrete do boleto: véspera e dia às 9h, último aviso no dia às 17h (agendado no server.js). */
async function rodarAvisosVencimentoTodos(etapas: EtapaAvisoVencimento[]) {
  await ensureConsorcioTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT DISTINCT b.dono_user_id
         FROM consorcio_boletos b
         LEFT JOIN consorcio_config c ON c.dono_user_id = b.dono_user_id
        WHERE b.status_envio = 'enviado' AND b.pago_em IS NULL
          AND COALESCE(c.aviso_vencimento_auto, TRUE) = TRUE
          AND b.created_at > NOW() - INTERVAL '120 days'`
    )
    .catch(() => []);
  const totais = { assessores: 0, enviados: 0, pulados: 0, erros: 0 };
  // Cada consultor tem o seu número: rodam em paralelo; dentro de cada número vale o ritmo anti-banimento
  const donos = (Array.isArray(rows) ? rows : []).map((r) => String(r.dono_user_id || '').trim()).filter(Boolean);
  totais.assessores = donos.length;
  await Promise.all(
    donos.map(async (donoId) => {
      for (const etapa of etapas) {
        const r = await executarAvisosVencimentoBoletoConsorcio(donoId, etapa).catch(() => ({ enviados: 0, pulados: 0, erros: 1 }));
        totais.enviados += r.enviados;
        totais.pulados += r.pulados;
        totais.erros += r.erros;
      }
    })
  );
  return { ok: true, etapas, ...totais };
}

export const dynamic = 'force-dynamic';

/**
 * Com o ritmo anti-banimento, lembretes para centenas de grupos levam horas: rodam em segundo plano no
 * servidor contínuo e a resposta volta na hora. A trava impede a próxima chamada de repetir o que ainda
 * está saindo, e o registro no banco faz a rodada recomeçar se o servidor reiniciar no meio
 * (ver consorcio-rodadas.ts).
 */
const rodarEmSegundoPlano = (tarefa: string, executar: () => Promise<unknown>) => rodarRodadaPersistida(tarefa, executar);

/** Função de cada rodada registrada, para retomar depois de um reinício. */
function tarefaDaRodada(tarefa: string): (() => Promise<unknown>) | null {
  if (tarefa === 'vencimento:manha') return () => rodarAvisosVencimentoTodos(['vespera', 'dia']);
  if (tarefa === 'vencimento:dia_17h') return () => rodarAvisosVencimentoTodos(['dia_17h']);
  if (tarefa === 'rotina') return () => rodarRotinasConsorcioTodos();
  // Aviso de assembleia disparado pelo consultor: na retomada, só para quem ainda não recebeu este mês
  if (tarefa.startsWith('assembleia_manual:')) {
    const donoId = tarefa.slice('assembleia_manual:'.length);
    return donoId ? () => executarAvisosAssembleiaConsorcio(donoId, false) : null;
  }
  return null;
}

async function rodarRotinasConsorcioTodos() {
  await ensureConsorcioTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT dono_user_id, resumo_matinal_ativo, aviso_assembleia_auto
         FROM consorcio_config`
    )
    .catch(() => []);

  let resumosEnviados = 0;
  let followUpsLance = 0;
  let followUpsLeads = 0;
  let avisosAssembleiaEnviados = 0;
  let erros = 0;

  await Promise.all((Array.isArray(rows) ? rows : []).map(async (row) => {
    const donoId = String(row.dono_user_id || '').trim();
    if (!donoId) return;

    // Desde 21/12/2026 a única automação do consórcio é o envio nos grupos dos clientes (boletos, lembrete de
    // vencimento e aviso de assembleia). Resumo matinal e acompanhamento de lance (no WhatsApp do consultor)
    // e follow-up de leads (texto da IA) não saem mais. A Zoe foi removida.
    if (iaConsorcioRespondeAutomatico()) {
      if (Boolean(row.resumo_matinal_ativo)) {
        const r = await executarRotinaMatinalConsorcio(donoId, false).catch(() => ({
          enviado: false,
        }));
        if (r.enviado) resumosEnviados++;
      }

      const f = await executarFollowUpLanceConsorcio(donoId).catch(() => ({ enviado: false, cotas: 0 }));
      if (f.enviado) followUpsLance++;

      const fl = await executarFollowUpLeadsZoeConsorcio(donoId).catch(() => ({ enviados: 0, pulados: 0 }));
      followUpsLeads += fl.enviados;
    }

    if (Boolean(row.aviso_assembleia_auto)) {
      const a = await executarAvisosAssembleiaConsorcio(donoId, false).catch(() => ({
        enviados: 0,
        pulados: 0,
        erros: 1,
      }));
      avisosAssembleiaEnviados += a.enviados;
      erros += a.erros;
    }
  }));

  return {
    ok: true,
    assessoresProcessados: Array.isArray(rows) ? rows.length : 0,
    resumosEnviados,
    avisosAssembleiaEnviados,
    followUpsLance,
    followUpsLeads,
    erros,
  };
}

/**
 * GET /api/cron/consorcio-rotina
 * Chamado por agendador externo (cron) protegido por CRON_SECRET.
 */
export async function GET(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET || '';
    const url = new URL(request.url);
    const authHeader = request.headers.get('authorization') || '';
    const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const querySecret = url.searchParams.get('secret') || '';

    if (cronSecret && bearer !== cronSecret && querySecret !== cronSecret) {
      return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
    }

    if (url.searchParams.get('modo') === 'fila') {
      // Comunicados, resultado da assembleia e lembretes que estavam saindo quando o servidor reiniciou
      await Promise.all([
        retomarEnviosGruposPendentes().catch((err) => captureError(err)),
        retomarRodadasPendentes(tarefaDaRodada).catch((err) => captureError(err)),
      ]);
      return NextResponse.json({ ok: true, ...(await processarFilaBoletosConsorcio()) });
    }

    if (url.searchParams.get('modo') === 'vencimento') {
      const etapaParam = url.searchParams.get('etapa') || '';
      const etapas: EtapaAvisoVencimento[] =
        etapaParam === 'manha' ? ['vespera', 'dia'] : etapaParam === 'dia_17h' ? ['dia_17h'] : [];
      if (etapas.length === 0) {
        return NextResponse.json({ error: 'Informe etapa=manha ou etapa=dia_17h.' }, { status: 400 });
      }
      return NextResponse.json(rodarEmSegundoPlano(`vencimento:${etapaParam}`, () => rodarAvisosVencimentoTodos(etapas)));
    }

    return NextResponse.json(rodarEmSegundoPlano('rotina', () => rodarRotinasConsorcioTodos()));
  } catch (error) {
    console.error('Erro em GET /api/cron/consorcio-rotina:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao executar rotina de consórcios.' }, { status: 500 });
  }
}

/**
 * POST /api/cron/consorcio-rotina
 * Disparo manual pelo painel administrativo.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const role = String(auth.session.role || '').toLowerCase();
    if (!['consultor', 'administrador', 'admin', 'superadmin'].includes(role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    return NextResponse.json(rodarEmSegundoPlano('rotina', () => rodarRotinasConsorcioTodos()));
  } catch (error) {
    console.error('Erro em POST /api/cron/consorcio-rotina:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao disparar rotina de consórcios.' }, { status: 500 });
  }
}
