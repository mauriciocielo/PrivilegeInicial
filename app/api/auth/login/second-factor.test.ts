import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'test.apps.example';
  return { find: vi.fn(), consume: vi.fn(), session: vi.fn(() => 'session') };
});
vi.mock('../../../../lib/prisma', () => ({ default: { user: {
  findFirst: mocks.find, findUnique: mocks.find, updateMany: mocks.consume,
} } }));
vi.mock('../../../../lib/auth-hash', () => ({ verifyPassword: () => true, isHashed: () => true }));
vi.mock('../../../../lib/session', () => ({
  createSessionToken: mocks.session, sessionCookieHeader: () => 'sid=test',
  extractWhatsAppScopeFromRoutes: () => [], createTwoFactorPendingToken: () => 'pending',
  verifyTwoFactorPendingToken: () => 'fake-id',
}));
vi.mock('../../../../lib/two-factor', () => ({ verifyTotpCode: () => false, matchBackupCode: () => 0 }));
vi.mock('../../../../lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), getClientKey: () => 'test' }));
vi.mock('../../../../lib/sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('../../../../lib/financas-pessoais-assinaturas', () => ({}));
vi.mock('google-auth-library', () => ({ OAuth2Client: class {
  async verifyIdToken() { return { getPayload: () => ({ email: 'demo@example.org', email_verified: true }) }; }
} }));

import { POST as login } from './route';
import { POST as google } from '../google/route';
import { POST as verify } from '../2fa/verify/route';

const user = { id: 'fake-id', role: 'cliente', email: 'demo@example.org', empresaIds: ['demo'],
  password: 'fixture', twoFactorEnabled: true, twoFactorSecret: 'fixture', twoFactorBackupCodes: ['fixture'] };
const request = () => new Request('http://localhost', { method: 'POST', body: JSON.stringify({
  email: user.email, password: 'fixture', credential: 'fixture', twoFactorToken: 'pending', code: 'fixture',
}) });
describe('Sessão com segundo fator', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.find.mockResolvedValue(user); });
  it.each([login, google])('aguarda confirmação sem enviar sessão ou perfil %#', async handler => {
    const response = await handler(request());
    expect(await response.json()).toEqual({ requiresTwoFactor: true, twoFactorToken: 'pending' });
    expect(response.headers.has('set-cookie')).toBe(false);
    expect(mocks.session).not.toHaveBeenCalled();
  });
  it('mantém acesso direto sem segundo fator configurado', async () => {
    mocks.find.mockResolvedValue({ ...user, twoFactorEnabled: false });
    expect((await login(request())).headers.has('set-cookie')).toBe(true);
  });
  it('só emite sessão se o código de recuperação foi consumido nesta requisição', async () => {
    mocks.consume.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect((await verify(request())).headers.has('set-cookie')).toBe(true);
    const repeat = await verify(request());
    expect(repeat.status).toBe(401);
    expect(repeat.headers.has('set-cookie')).toBe(false);
    expect(mocks.session).toHaveBeenCalledTimes(1);
  });
});
