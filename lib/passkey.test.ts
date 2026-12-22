import { createHash } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findUser: vi.fn(), findKey: vi.fn(), update: vi.fn(), consume: vi.fn(), verify: vi.fn(),
  create: vi.fn(), clean: vi.fn(), save: vi.fn(), transaction: vi.fn(), remove: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({
  default: {
    user: { findUnique: mocks.findUser },
    passkey: { findUnique: mocks.findKey, updateMany: mocks.update, create: mocks.save, deleteMany: mocks.remove },
    passkeyChallenge: { create: mocks.create, deleteMany: mocks.clean },
    $queryRaw: mocks.consume, $transaction: mocks.transaction,
  },
}));
vi.mock('@simplewebauthn/server', async original => ({
  ...await original<typeof import('@simplewebauthn/server')>(),
  verifyAuthenticationResponse: mocks.verify,
}));
vi.stubEnv('SESSION_SECRET', 'temporary-test-only');
const { POST } = await import('../app/api/auth/passkey/route');
const { verifySessionToken, verifyTwoFactorPendingToken } = await import('./session');
afterAll(() => vi.unstubAllEnvs());

const origin = 'http://localhost:3410';
const user = {
  id: 'teste', role: 'consultor', email: 'teste@example.test', password: 'senha-ficticia',
  twoFactorEnabled: false, twoFactorBackupCodes: [], twoFactorSecret: null,
  empresaIds: [], allowedRoutes: ['somente-consorcio'],
};
const credential = { id: 'chave', response: { userHandle: createHash('sha256').update(user.id).digest('base64url') } };
function request(body: object, source = origin) {
  return POST(new NextRequest(origin + '/api/auth/passkey', {
    method: 'POST', headers: { origin: source, cookie: 'cf_passkey=teste' }, body: JSON.stringify(body),
  }));
}
function verify() { return request({ action: 'verify', credential }); }
beforeEach(() => {
  vi.resetAllMocks();
  mocks.consume.mockResolvedValue([{ userId: null, challenge: 'desafio' }]);
  mocks.findUser.mockResolvedValue(user);
  mocks.findKey.mockResolvedValue({ user, publicKey: new Uint8Array(), id: credential.id, counter: BigInt(0) });
  mocks.verify.mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 1 } });
  mocks.update.mockResolvedValue({ count: 1 });
});

it('exige origem autorizada e verifica o aparelho', async () => {
  expect((await request({ action: 'login' }, 'https://outro.example')).status).toBe(403);
  const result = await request({ action: 'login' });
  expect((await result.json()).options.userVerification).toBe('required');
  expect(result.headers.get('set-cookie')).toContain('HttpOnly');
});
it.each(['register', 'revoke'])('exige senha e segundo fator para %s', async action => {
  expect((await request({ action, email: user.email, password: 'errada' })).status).toBe(401);
  mocks.findUser.mockResolvedValue({ ...user, twoFactorEnabled: true });
  expect((await request({ action, email: user.email, password: user.password })).status).toBe(401);
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.create).not.toHaveBeenCalled();
});
it('rejeita desafio expirado ou ja consumido', async () => {
  mocks.consume.mockResolvedValue([]);
  expect((await verify()).status).toBe(401);
  expect(mocks.verify).not.toHaveBeenCalled();
});
it('rejeita uma chave removida inclusive durante a verificacao', async () => {
  mocks.findKey.mockResolvedValueOnce(null);
  expect((await verify()).status).toBe(401);
  mocks.update.mockResolvedValueOnce({ count: 0 });
  expect((await verify()).status).toBe(401);
});
it('nao mistura a chave de outra conta', async () => {
  const res = await request({ action: 'verify', credential: { ...credential, response: { userHandle: 'outra' } } });
  expect(res.status).toBe(401);
  expect(mocks.verify).not.toHaveBeenCalled();
});
it('nao abre sessao quando a verificacao falha', async () => {
  mocks.verify.mockResolvedValueOnce({ verified: false });
  const res = await verify();
  expect(res.status).toBe(401);
  expect(res.headers.has('set-cookie')).toBe(false);
});
it('mantem a segunda etapa pendente sem liberar o perfil', async () => {
  mocks.findKey.mockResolvedValueOnce({ user: { ...user, twoFactorEnabled: true }, publicKey: [], counter: BigInt(0) });
  const res = await verify();
  const data = await res.json();
  expect(verifyTwoFactorPendingToken(data.twoFactorToken)).toBe(user.id);
  expect(verifySessionToken(data.twoFactorToken)).toBeNull();
  expect(res.headers.has('set-cookie')).toBe(false);
  expect(data.user).toBeUndefined();
});
it('preserva o escopo de consorcio e omite os segredos', async () => {
  const res = await verify();
  const token = res.headers.get('set-cookie')?.match(/cf_session=([^;]+)/)?.[1];
  expect(verifySessionToken(token || '')?.whatsappScope).toBe('consorcio');
  const profile = (await res.json()).user;
  for (const key of ['password', 'twoFactorSecret', 'twoFactorBackupCodes']) expect(profile).not.toHaveProperty(key);
  expect(mocks.verify).toHaveBeenCalledWith(expect.objectContaining({
    requireUserVerification: true, expectedChallenge: 'desafio', expectedOrigin: origin, expectedRPID: 'localhost',
  }));
});
