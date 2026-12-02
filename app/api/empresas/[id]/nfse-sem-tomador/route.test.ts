import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  nfseConfig: { updateMany: vi.fn() },
  empresa: { findUnique: vi.fn() },
}));
const sessao = vi.hoisted(() => ({ role: 'administrador' }));

vi.mock('../../../../../lib/prisma', () => ({ default: db }));
vi.mock('../../../../../lib/sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('../../../../../lib/escritorio-recursos', () => ({ registrarAuditoriaEscritorio: vi.fn() }));
vi.mock('../../../../../lib/session', () => ({
  getSessionFromRequest: () => ({ userId: 'u1', email: 'a@x.com', role: sessao.role, empresaIds: ['e1'] }),
}));

import { PUT } from './route';

const alterar = (body: object) => PUT(
  new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }),
  { params: Promise.resolve({ id: 'e1' }) },
);

beforeEach(() => {
  sessao.role = 'administrador';
  db.nfseConfig.updateMany.mockReset().mockResolvedValue({ count: 1 });
  db.empresa.findUnique.mockReset().mockResolvedValue({ razaoSocial: 'Farmácia Exemplo' });
});

describe('liberação da emissão sem tomador', () => {
  it.each(['consultor', 'cliente'])('%s não pode liberar', async (role) => {
    sessao.role = role;
    const res = await alterar({ permitir: true });
    expect(res.status).toBe(403);
    expect(db.nfseConfig.updateMany).not.toHaveBeenCalled();
  });

  it('o administrador libera e bloqueia', async () => {
    expect((await (await alterar({ permitir: true })).json()).permitirSemTomador).toBe(true);
    expect(db.nfseConfig.updateMany).toHaveBeenLastCalledWith({ where: { empresaId: 'e1' }, data: { permitirSemTomador: true } });
    expect((await (await alterar({ permitir: false })).json()).permitirSemTomador).toBe(false);
  });

  it('exige um valor sim/não', async () => {
    expect((await alterar({ permitir: 'sim' })).status).toBe(400);
  });

  it('empresa sem Emissor configurado devolve 404', async () => {
    db.nfseConfig.updateMany.mockResolvedValue({ count: 0 });
    expect((await alterar({ permitir: true })).status).toBe(404);
  });
});
