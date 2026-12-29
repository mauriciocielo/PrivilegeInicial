import { PGlite } from '@electric-sql/pglite';
import { afterAll, expect, it, vi } from 'vitest';

const banco = new PGlite();
vi.mock('./prisma', () => ({ default: {
  $executeRawUnsafe: (sql: string, ...args: unknown[]) => banco.query(sql, args),
  $queryRawUnsafe: async (sql: string, ...args: unknown[]) => (await banco.query(sql, args)).rows,
} }));
const { prepararConferencia, guardarPdf, listarConferencia, recuperarPdfs, retirarConferencia } = await import('./consorcio-conferencia');
afterAll(() => banco.close());

it('retoma PDFs sem disparo e separa contas mesmo com arquivos idênticos', async () => {
  await prepararConferencia();
  const url = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7\nTeste').toString('base64');
  const id = await guardarPdf('a', 'original.pdf', url);
  await guardarPdf('a', 'copia.pdf', url);
  expect(await listarConferencia('a')).toEqual([id]);
  expect(await recuperarPdfs('b', [id])).toEqual([]);
  await retirarConferencia('b', [id]);
  expect(await recuperarPdfs('a', [id])).toEqual([{ codigo: id, arquivoNome: 'original.pdf', dataUrl: url }]);
  await guardarPdf('b', 'segundo.pdf', url);
  await retirarConferencia('a', [id]);
  expect(await listarConferencia('a')).toEqual([]);
  expect(await listarConferencia('b')).toEqual([id]);
  await expect(guardarPdf('a', 'falso.pdf', 'data:application/pdf;base64,YWJj')).rejects.toThrow();
}, 45000);
