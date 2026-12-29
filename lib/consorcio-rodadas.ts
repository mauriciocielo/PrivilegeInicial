/**
 * Rodadas de envio do consórcio que levam horas (lembretes de vencimento, aviso de assembleia): ficam
 * registradas no banco enquanto rodam. Se o servidor reiniciar no meio, a fila (a cada 5 s, no server.js)
 * chama `retomarRodadasPendentes` e a rodada recomeça. Quem já recebeu não recebe de novo: cada envio é
 * gravado em consorcio_notificacoes_log antes de sair, e a rodada pula o que já está lá.
 *
 * Rodada de outro dia não é retomada: lembrete de ontem não sai hoje.
 */
import db from './prisma';
import { captureError } from './sentry-helper';

const diaBr = (agora = new Date()) => new Date(agora.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);

function travas(): Set<string> {
  const g = globalThis as any;
  if (!g.__consorcioRotinasEmAndamento) g.__consorcioRotinasEmAndamento = new Set<string>();
  return g.__consorcioRotinasEmAndamento;
}

let tabelaPronta = false;
async function ensureTabelaRodadas() {
  if (tabelaPronta) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_rodadas (
      chave TEXT PRIMARY KEY,
      dia TEXT NOT NULL,
      tarefa TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'rodando',
      tentativas INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      concluido_em TIMESTAMPTZ
    )
  `);
  await db.$executeRawUnsafe('ALTER TABLE consorcio_rodadas ADD COLUMN IF NOT EXISTS confirmados JSONB');
  tabelaPronta = true;
}

/**
 * Roda `executar` em segundo plano com trava (a próxima chamada não repete o que ainda está saindo) e
 * registro no banco (para retomar depois de um reinício).
 */
export function rodarRodadaPersistida(
  tarefa: string,
  executar: () => Promise<unknown>,
  opcoes: { retomada?: boolean; confirmados: Record<string, string> }
): { ok: true; emSegundoPlano: true; jaEmAndamento: boolean } {
  const t = travas();
  if (t.has(tarefa)) return { ok: true, emSegundoPlano: true, jaEmAndamento: true };
  t.add(tarefa);
  const chave = `${diaBr()}|${tarefa}`;
  (async () => {
    await ensureTabelaRodadas();
    await db.$executeRawUnsafe(
      `INSERT INTO consorcio_rodadas (chave, dia, tarefa, status, confirmados) VALUES ($1, $2, $3, 'rodando', $4::jsonb)
       ON CONFLICT (chave) DO UPDATE SET status = 'rodando', concluido_em = NULL, confirmados = EXCLUDED.confirmados,
         tentativas = consorcio_rodadas.tentativas + ${opcoes.retomada ? 1 : 0}`,
      chave,
      diaBr(),
      tarefa,
      JSON.stringify(opcoes.confirmados)
    );
    const r = await executar();
    await db.$executeRawUnsafe(
      `UPDATE consorcio_rodadas SET status = 'concluida', concluido_em = NOW(), confirmados = NULL WHERE chave = $1`,
      chave
    );
    return r;
  })()
    .then((r) => console.log(`[consorcio] ${tarefa}${opcoes.retomada ? ' (retomada)' : ''} concluído:`, JSON.stringify(r).slice(0, 300)))
    .catch((err) => {
      console.error(`[consorcio] Falha em ${tarefa}:`, err);
      captureError(err);
    })
    .finally(() => t.delete(tarefa));
  return { ok: true, emSegundoPlano: true, jaEmAndamento: false };
}

const MAX_TENTATIVAS = 5;

/**
 * Recomeça as rodadas de hoje que estavam rodando quando o servidor caiu. `resolver` devolve a função
 * de cada tarefa (ou null se a tarefa não é conhecida). No máximo a cada 60 s.
 */
export async function retomarRodadasPendentes(
  resolver: (tarefa: string, confirmados: Record<string, string>) => (() => Promise<unknown>) | null
): Promise<string[]> {
  const g = globalThis as any;
  const agora = Date.now();
  if (g.__consorcioRodadasUltimaChecagem && agora - g.__consorcioRodadasUltimaChecagem < 60_000) return [];
  g.__consorcioRodadasUltimaChecagem = agora;

  await ensureTabelaRodadas();
  const hoje = diaBr();
  // De outro dia, ou que já caíram várias vezes: não retomam mais
  await db
    .$executeRawUnsafe(
      `UPDATE consorcio_rodadas SET status = 'abandonada', concluido_em = NOW(), confirmados = NULL
        WHERE status = 'rodando' AND (dia <> $1 OR tentativas >= ${MAX_TENTATIVAS} OR confirmados IS NULL)`,
      hoje
    )
    .catch(() => {});
  const rows = await db
    .$queryRawUnsafe<any[]>(`SELECT tarefa, confirmados FROM consorcio_rodadas WHERE status = 'rodando' AND dia = $1 AND confirmados IS NOT NULL`, hoje)
    .catch(() => []);
  const retomadas: string[] = [];
  const t = travas();
  for (const r of Array.isArray(rows) ? rows : []) {
    const tarefa = String(r.tarefa || '');
    if (!tarefa || t.has(tarefa)) continue;
    const executar = resolver(tarefa, r.confirmados);
    if (!executar) continue;
    rodarRodadaPersistida(tarefa, executar, { retomada: true, confirmados: r.confirmados });
    retomadas.push(tarefa);
  }
  return retomadas;
}
