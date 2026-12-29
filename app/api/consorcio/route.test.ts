import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const banco = new PGlite();
vi.mock('../../../lib/prisma', () => ({ default: {
  $executeRawUnsafe: async (sql: string, ...args: unknown[]) => (await banco.query(sql, args)).affectedRows,
  $queryRawUnsafe: async (sql: string, ...args: unknown[]) => (await banco.query(sql, args)).rows,
} }));
vi.mock('../../../lib/api-auth', () => ({ requireAuth: async () => ({ session: { userId: 'teste' } }) }));
vi.mock('../../../lib/consorcio-envio-manual', () => ({ autorizarPainelConsorcio: () => true }));
vi.mock('../../../lib/consorcio-service', () => ({ ensureConsorcioTables: async () => {} }));
vi.mock('../../../lib/consorcio-comunicados', () => ({}));
vi.mock('../../../lib/baileys-manager', () => ({}));
vi.mock('../../../lib/financas-pessoais-fatura', () => ({}));
vi.mock('../../../lib/financas-pessoais-assessor', () => ({}));
vi.mock('../../../lib/consorcio-aprendizado', () => ({}));
vi.mock('../../../lib/sentry-helper', () => ({ captureError: vi.fn() }));
const { POST } = await import('./route');
const chamar = (dados: object) => POST(new Request('http://localhost/api/consorcio', {
  method: 'POST', body: JSON.stringify({ acao: 'salvar_cliente', id: 'a', nome: 'Teste', ...dados }),
}));

beforeAll(async () => {
  await banco.exec(`CREATE TABLE consorcio_clientes (
    id text PRIMARY KEY, dono_user_id text, nome text, cpf_cnpj text, telefone text, email text,
    vendedor_id text, vendedor_nome text, whatsapp_grupo_jid text, whatsapp_grupo_nome text,
    status text, observacoes text, data_aniversario date, tipo_aniversario text, felicitado_ano int,
    created_at timestamp, updated_at timestamp)`);
}, 45000);
afterAll(() => banco.close());

it('salva, preserva e permite apagar o aniversário no cadastro', async () => {
  const data = async () => (await banco.query('SELECT data_aniversario::text AS dia, felicitado_ano AS ano FROM consorcio_clientes')).rows[0];
  expect((await chamar({ aniversario: '2000-02-29' })).status).toBe(200);
  await banco.exec('UPDATE consorcio_clientes SET felicitado_ano=2026');
  expect((await chamar({})).status).toBe(200);
  expect(await data()).toEqual({ dia: '2000-02-29', ano: 2026 });
  expect((await chamar({ aniversario: '2001-02-29' })).status).toBe(400);
  expect((await chamar({ aniversario: '2999-01-01' })).status).toBe(400);
  expect((await chamar({ aniversario: '' })).status).toBe(200);
  expect(await data()).toEqual({ dia: null, ano: null });
});

it('bloqueia tipo desconhecido e lista vazia antes de iniciar envios', async () => {
  expect((await chamar({ acao: 'enviar_comunicado', gruposJids: [] })).status).toBe(400);
  expect((await chamar({ acao: 'enviar_resultado_assembleia_imagem', filtroTipo: 'invalido' })).status).toBe(400);
});
