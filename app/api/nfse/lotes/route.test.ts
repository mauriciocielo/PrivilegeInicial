import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const banco = new PGlite();
let usuario = 'consultor';
const emissor = vi.fn();
const notas = new Map<string, any>();
vi.mock('../../../../lib/prisma', () => ({ default: {
  $executeRawUnsafe: async (sql: string, ...args: unknown[]) => (await banco.query(sql, args)).affectedRows,
  $queryRawUnsafe: async (sql: string, ...args: unknown[]) => (await banco.query(sql, args)).rows,
  nfseConfig: { findUnique: async () => ({ ambiente: 'homologacao' }) },
  nfsE: { findUnique: async ({ where }: any) => notas.get(where.id), findMany: async () => [...notas.values()] },
} }));
vi.mock('../../../../lib/api-auth', () => ({ requireAuth: async () => ({ session: { userId: usuario } }) }));
vi.mock('../../../../lib/nfse/servidor', () => ({ acessoEmissaoNegado: async () => null }));
vi.mock('../emitir/route', () => ({ POST: (req: Request) => emissor(req) }));
const { POST } = await import('./route');
const chamada = (acao: string, dados: object = {}) => POST(new Request('http://localhost/api/nfse/lotes', {
  method: 'POST', body: JSON.stringify({ acao, empresaId: 'a', ambiente: 'homologacao', ...dados }),
}));
const nota = (id: string) => ({ id, status: 'rascunho', empresaId: 'a', valorServicos: 100,
  tomadorCnpjCpf: '00000000000', prestadorCnpj: '11111111111111', dataCompetencia: '2026-10', discriminacao: 'Teste' });
async function criar() {
  const res = await chamada('criar', { itens: [nota('1'), nota('2')] });
  expect(res.status).toBe(200);
  return (await res.json()).id;
}
const enviar = (lote: string, notaId = '1') => chamada('transmitir', { lote, notaId });
const consultar = async () => (await (await chamada('consultar')).json()).atual;
const autorizada = () => Response.json({ nota: { status: 'emitida', numero: '9', chaveAcesso: 'chave' } });

beforeAll(async () => {
  await banco.exec(`CREATE TABLE "NfsE"(id text,"empresaId" text, ambiente text,status text,"chaveAcesso" text,
    "dataCompetencia" text,"valorServicos" numeric,"tomadorCnpjCpf" text,"prestadorCnpj" text)`);
}, 45000);
beforeEach(async () => {
  usuario = 'consultor';
  notas.clear();
  emissor.mockReset().mockImplementation(autorizada);
  await banco.exec('DELETE FROM "NfsE"');
  await chamada('consultar');
  await banco.exec('DELETE FROM nfse_lote_itens');
});
afterAll(() => banco.close());

it('recupera somente as 115 pendências após 28 autorizações em um lote de 143', async () => {
  const fila = Array.from({ length: 143 }, (_, i) => nota(String(144 - i)));
  expect((await chamada('criar', { itens: fila })).status).toBe(200);
  for (const n of fila.slice(0, 28)) notas.set(n.id, { ...n, status: 'emitida', chaveAcesso: n.id });
  const { lotes, atual } = await (await chamada('consultar')).json();
  expect(lotes[0].pendentes).toBe(115);
  expect(atual.itens.filter((i: { estado: string }) => i.estado === 'pendente')
    .map((i: { nota: { id: string } }) => i.nota.id)).toEqual(fila.slice(28).map(n => n.id));
  expect((await enviar(atual.id, '144')).status).toBe(409);
  expect(emissor).not.toHaveBeenCalled();
});

it('grava tudo antes do envio, retoma com o mesmo ID e mantém o histórico de tentativas', async () => {
  const lote = await criar();
  expect((await consultar()).itens).toHaveLength(2);
  expect(emissor).not.toHaveBeenCalled();
  emissor.mockResolvedValueOnce(Response.json({ error: 'Sem conexão', incerto: true }, { status: 503 }));
  expect((await enviar(lote)).status).toBe(503);
  expect((await consultar()).itens[0].estado).toBe('incerta');
  expect((await enviar(lote)).status).toBe(200);
  expect((await enviar(lote)).status).toBe(409);
  const dados = await consultar();
  expect(dados.itens[0].historico.map((e: any) => e.estado)).toEqual(['enviando','incerta','enviando','autorizada']);
  expect(dados.itens[1].estado).toBe('pendente');
  expect(emissor).toHaveBeenCalledTimes(2);
  for (const [req] of emissor.mock.calls) expect((await req.json()).nota.id).toBe('1');
});

it('não repete autorizada após perda da resposta e separa rejeição de pendência', async () => {
  const lote = await criar();
  emissor.mockResolvedValueOnce(Response.json({ error: 'Código inválido' }, { status: 422 }));
  await enviar(lote);
  expect((await enviar(lote)).status).toBe(409);
  notas.set('2', { ...nota('2'), status: 'emitida', chaveAcesso: 'xyz', numero: '10' });
  expect((await enviar(lote, '2')).status).toBe(409);
  const { itens } = await consultar();
  expect(itens[0].estado).toBe('rejeitada');
  expect(itens[0].historico[1].mensagem).toBe('Código inválido');
  expect(itens[1].estado).toBe('autorizada');
  expect(emissor).toHaveBeenCalledTimes(1);
});

it('impede outra empresa, usuário, ambiente, rascunho repetido e corrida de abas', async () => {
  const lote = await criar();
  expect((await chamada('criar', { itens: [nota('1')] })).status).toBe(409);
  expect((await chamada('criar', { itens: [nota('3'), nota('3')] })).status).toBe(400);
  expect((await chamada('transmitir', { ambiente: 'producao', lote, notaId: '1' })).status).toBe(409);
  expect((await chamada('transmitir', { empresaId: 'b', lote, notaId: '1' })).status).toBe(409);
  usuario = 'outro';
  expect(await consultar()).toBeNull();
  expect((await enviar(lote)).status).toBe(409);
  usuario = 'consultor';
  const respostas = await Promise.all([enviar(lote), enviar(lote)]);
  expect(respostas.map(r => r.status).sort()).toEqual([200,409]);
  expect(emissor).toHaveBeenCalledTimes(1);
});

it('sinaliza duplicata com outro ID, rascunho editado e reserva abandonada', async () => {
  const lote = await criar();
  await banco.exec(`UPDATE nfse_lote_itens SET estado='enviando',atualizado=now()-interval '6 minutes';
    INSERT INTO "NfsE" VALUES ('x','a','homologacao','emitida','x','2026-10',100,'00000000000','11111111111111')`);
  expect((await consultar()).itens[0].estado).toBe('incerta');
  notas.set('2', { ...nota('2'), valorServicos: 50 });
  expect((await enviar(lote)).status).toBe(409);
  expect((await enviar(lote,'2')).status).toBe(409);
  expect(emissor).not.toHaveBeenCalled();
});
