import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

const banco = new PGlite();
let usuario = 'titular';
const sql = {
  $executeRawUnsafe: async (query: string, ...args: unknown[]) => (await banco.query(query, args)).affectedRows,
  $queryRawUnsafe: async (query: string, ...args: unknown[]) => (await banco.query(query, args)).rows,
  user: { create: async ({ data: u }: any) => banco.query(
    'INSERT INTO "User" (id,name,email,role,"allowedRoutes","empresaIds") VALUES ($1,$2,$3,$4,$5,$6)',
    [u.id,u.name,u.email,u.role,u.allowedRoutes,u.empresaIds]) },
};
vi.mock('@/lib/prisma', () => ({ default: {
  ...sql, $transaction: (f: (tx: typeof sql) => Promise<void>) => f(sql),
} }));
vi.mock('@/lib/session', () => ({ getSessionFromRequest: () => ({
  userId: usuario, role: 'cliente', whatsappScope: 'consorcio', empresaIds: [],
}) }));
vi.mock('@/lib/consorcio-service', () => ({
  carregarPainelConsorcio: async (dono: string) => ({
    dono, vendedores: [{ id: 'v', comissaoPct: 3 }], cotas: [{ id: 'a', comissaoPct: 2, comissaoParcelas: 13 }],
  }), ensureConsorcioTables: async () => {},
}));
vi.mock('@/lib/baileys-manager', () => ({}));
vi.mock('@/lib/consorcio-comunicados', () => ({}));
vi.mock('@/lib/consorcio-aprendizado', () => ({}));
vi.mock('@/lib/financas-pessoais-fatura', () => ({}));
vi.mock('@/lib/financas-pessoais-assessor', () => ({}));
const { POST, GET } = await import('./route');
const painel = await import('../route');
const { requireAuth } = await import('@/lib/api-auth');
const { resolveWhatsAppOwnerId } = await import('@/lib/whatsapp-owner');
const req = (path: string, body?: object) => new Request('https://teste.local/api/' + path, {
  headers: { referer: 'https://teste.local/cliente/consorcio' },
  ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
});
const alterar = (body: object) => POST(req('consorcio/equipe', body));
beforeAll(async () => {
  await banco.exec(`CREATE TABLE "User" (id text PRIMARY KEY,name text,email text,role text,"allowedRoutes" text[],"empresaIds" text[]);
    INSERT INTO "User" (id,"empresaIds") VALUES ('titular','{empresa1}'),('outro','{empresa2}');
    CREATE TABLE consorcio_vendedores (id text,dono_user_id text,nome text,telefone text,email text,comissao_pct numeric,ativo boolean,updated_at timestamp);
    INSERT INTO consorcio_vendedores (id,dono_user_id,comissao_pct) VALUES ('v','titular',3);`);
}, 45000);
afterAll(() => banco.close());

it('permite gestão local sem conceder administração global nem alterar outros administradores', async () => {
  usuario = 'outro';
  const criar = async (perfil: string) => {
    const email = perfil + '@example.org';
    const res = await alterar({ acao: 'criar', nome: perfil, email, senha: 'senha-ficticia-123', perfil });
    expect(res.status).toBe(200);
    return (await res.json()).membros.find((m: {email: string}) => m.email === email).id;
  };
  const admin = await criar('administrador');
  usuario = admin;
  const membro = await criar('relacionamento');
  expect((await alterar({ acao: 'alterar', id: membro, perfil: 'financeiro' })).status).toBe(200);
  expect((await alterar({ acao: 'alterar', id: membro, perfil: 'administrador' })).status).toBe(403);
  expect((await alterar({ acao: 'suspender', id: admin })).status).toBe(404);
  expect((await alterar({ acao: 'suspender', id: membro })).status).toBe(200);
  expect((await requireAuth(req('nfse/acesso'))).session).toMatchObject({ role: 'cliente', empresaIds: ['empresa2'] });
  expect((await requireAuth(req('consorcio/transferencia'))).error?.status).toBe(403);
  usuario = 'titular';
});

it('isola carteiras, preserva comissões e aplica mudança e suspensão sem novo login', async () => {
  const novo = await alterar({ acao: 'criar', nome: 'Teste', email: 'teste@example.org', senha: 'senha-ficticia-123', perfil: 'relacionamento' });
  const [{ id }] = (await novo.json()).membros;
  usuario = 'outro';
  expect((await alterar({ acao: 'alterar', id, perfil: 'financeiro' })).status).toBe(404);
  expect((await (await GET(req('consorcio/equipe'))).json()).membros.some((m: {id: string}) => m.id === id)).toBe(false);
  usuario = id;
  expect((await alterar({ acao: 'alterar', id, perfil: 'financeiro' })).status).toBe(403);
  const ler = async () => (await painel.GET(req('consorcio'))).json();
  const dados = await ler();
  expect(dados.dono).toBe('titular');
  expect(dados.cotas).toEqual([{ id: 'a' }]);
  expect(dados.vendedores).toEqual([{ id: 'v' }]);
  const wa = req('whatsapp/messages');
  expect(resolveWhatsAppOwnerId(wa, (await requireAuth(wa)).session)).toBe('consorcio_titular');
  for (const path of ['nfse/acesso','nfse/emitir','nfse/lotes','empresas/empresa1/nfse-config']) {
    expect((await requireAuth(req(path))).error?.status).toBe(403);
  }
  expect((await painel.POST(req('consorcio', { acao: 'salvar_vendedor', id: 'v', nome: 'Novo', comissaoPct: 99 }))).status).toBe(200);
  expect((await banco.query('SELECT comissao_pct::int AS pct FROM consorcio_vendedores')).rows).toEqual([{ pct: 3 }]);
  usuario = 'titular';
  expect((await alterar({ acao: 'alterar', id, perfil: 'financeiro' })).status).toBe(200);
  usuario = id;
  expect((await ler()).cotas[0].comissaoPct).toBe(2);
  expect((await requireAuth(req('nfse/acesso'))).session?.empresaIds).toEqual(['empresa1']);
  expect((await requireAuth(req('consorcio/equipe'))).error?.status).toBe(403);
  usuario = 'titular';
  expect((await alterar({ acao: 'suspender', id })).status).toBe(200);
  usuario = id;
  expect((await painel.GET(req('consorcio'))).status).toBe(403);
  expect((await requireAuth(wa)).error?.status).toBe(403);
  expect((await requireAuth(req('nfse/acesso'))).error?.status).toBe(403);
});
