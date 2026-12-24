import { beforeEach, expect, it, vi } from 'vitest';
import { resolverEscopoPortal } from './portal-scope';

const mocks = vi.hoisted(() => ({ user: vi.fn(), companies: vi.fn(), office: vi.fn() }));
vi.mock('./prisma', () => ({ default: {
  user: { findUnique: mocks.user }, empresa: { findMany: mocks.companies },
} }));
vi.mock('./nfse/escritorios-terceiros', () => ({
  obterEscritorioDoUsuario: mocks.office,
  idsEmpresasDoEscritorio: async () => ['external'],
  idsEmpresasDeTerceiros: async () => ['external'],
}));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.user.mockResolvedValue({ role: 'consultor', empresaIds: ['a','external'], allowedRoutes: [] });
  mocks.office.mockResolvedValue(null);
});
it('nega empresas de outra carteira sem ampliar a consulta', async () => {
  mocks.user.mockResolvedValueOnce({ role: 'cliente', empresaIds: ['a'] });
  expect(await resolverEscopoPortal('u','cliente','b')).toBeNull();
  expect(await resolverEscopoPortal('u','consultor','external')).toBeNull();
});
it('filtra o grupo econômico pela carteira permitida', async () => {
  mocks.companies.mockResolvedValue([{ id: 'a' }]);
  const scope = await resolverEscopoPortal('u','consultor','grupo:Sul');
  expect(mocks.companies).toHaveBeenCalledWith({
    where: { grupoEconomico: 'Sul', id: { in: ['a'] } }, select: { id: true },
  });
  expect(scope?.filtroEmpresas).toEqual({ empresaId: { in: ['a'] } });
});
it('respeita a carteira de um escritório parceiro', async () => {
  mocks.office.mockResolvedValue({ escritorioId: 'e' });
  expect(await resolverEscopoPortal('u','consultor','a')).toBeNull();
  expect((await resolverEscopoPortal('u','consultor','external'))?.empresaAlvo).toBe('external');
});
it('nega usuário removido e não consulta uma carteira vazia', async () => {
  mocks.user.mockResolvedValueOnce(null).mockResolvedValueOnce({ role: 'cliente', empresaIds: [] });
  expect(await resolverEscopoPortal('u','administrador','')).toBeNull();
  expect((await resolverEscopoPortal('u','cliente',''))?.filtroEmpresas).toBeNull();
});
