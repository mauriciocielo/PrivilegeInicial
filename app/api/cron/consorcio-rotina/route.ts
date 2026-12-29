import { NextResponse } from 'next/server';
import { tiposConsorcio } from '../../../../lib/consorcio-utils';
import { captureError } from '../../../../lib/sentry-helper';
import { executarAvisosAssembleiaConsorcio } from '../../../../lib/consorcio-service';
import { processarFilaBoletosConsorcio } from '../../../../lib/consorcio-disparo-lote';
import { retomarRodadasPendentes } from '../../../../lib/consorcio-rodadas';
import { retomarEnviosGruposPendentes } from '../../../../lib/consorcio-comunicados';

export const dynamic = 'force-dynamic';

function tarefaDaRodada(tarefa: string, confirmados: Record<string, string>): (() => Promise<unknown>) | null {
  // Aviso de assembleia disparado pelo consultor: na retomada, só para quem ainda não recebeu este mês
  if (tarefa.startsWith('assembleia_tipo:')) {
    const tipo = tiposConsorcio.find(t => tarefa.startsWith(`assembleia_tipo:${t}:`));
    if (!tipo) return null;
    const donoId = tarefa.slice(`assembleia_tipo:${tipo}:`.length);
    return donoId ? () => executarAvisosAssembleiaConsorcio(donoId, 'retomada', confirmados, tipo) : null;
  }
  if (tarefa.startsWith('assembleia_manual:')) {
    const donoId = tarefa.slice('assembleia_manual:'.length);
    return donoId ? () => executarAvisosAssembleiaConsorcio(donoId, 'retomada', confirmados) : null;
  }
  return null;
}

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

    if (url.searchParams.get('modo') !== 'fila') {
      return NextResponse.json({ ok: true, modo: 'manual', enviados: 0 });
    }
    // Somente lotes solicitados pelo consultor. Nunca iniciar campanhas por horario.
    await Promise.all([
      retomarEnviosGruposPendentes().catch((err) => captureError(err)),
      retomarRodadasPendentes(tarefaDaRodada).catch((err) => captureError(err)),
    ]);
    return NextResponse.json({ ok: true, ...(await processarFilaBoletosConsorcio()) });
  } catch (error) {
    console.error('Erro em GET /api/cron/consorcio-rotina:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao executar rotina de consórcios.' }, { status: 500 });
  }
}
