import { PGlite } from '@electric-sql/pglite';
import { afterAll, expect, it, vi } from 'vitest';

const db = new PGlite();
vi.mock('./prisma', () => ({ default: {
  $executeRawUnsafe: (sql: string, ...args: unknown[]) => db.query(sql, args),
  $queryRawUnsafe: async (sql: string, ...args: unknown[]) => (await db.query(sql, args)).rows,
} }));
vi.mock('./sentry-helper', () => ({ captureError: vi.fn() }));
const { retomarRodadasPendentes, rodarRodadaPersistida } = await import('./consorcio-rodadas');
afterAll(async () => { await db.close(); });

it('retoma somente destinos confirmados e apaga a lista ao concluir', async () => {
  const chave = 'assembleia_manual:ficticio';
  const confirmados = { cliente: '123@g.us' };
  const executar = vi.fn(async () => true);
  rodarRodadaPersistida(chave, executar, { confirmados });
  await vi.waitFor(() => expect(executar).toHaveBeenCalledTimes(1), { timeout: 30000 });
  const linhas = async () => (await db.query('SELECT status, confirmados FROM consorcio_rodadas ORDER BY tarefa')).rows;
  await vi.waitFor(async () => expect(await linhas()).toEqual([{ status: 'concluida', confirmados: null }]));
  await db.query("UPDATE consorcio_rodadas SET status = 'rodando', confirmados = $1::jsonb", [JSON.stringify(confirmados)]);
  await db.query("INSERT INTO consorcio_rodadas (chave,dia,tarefa) SELECT 'antiga',dia,'antiga' FROM consorcio_rodadas");
  const resolver = vi.fn(() => executar);
  expect(await retomarRodadasPendentes(resolver)).toEqual([chave]);
  expect(resolver).toHaveBeenCalledWith(chave, confirmados);
  await vi.waitFor(async () => expect(await linhas()).toEqual([
    { status: 'abandonada', confirmados: null }, { status: 'concluida', confirmados: null },
  ]));
}, 45000);
