import { randomBytes, createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import db from '@/lib/prisma';
import { verifyPassword } from '@/lib/auth-hash';
import { verifyTotpCode } from '@/lib/two-factor';
import { checkRateLimit, getClientKey } from '@/lib/rate-limit';
import { createSessionToken, createTwoFactorPendingToken, extractWhatsAppScopeFromRoutes, sessionCookieHeader } from '@/lib/session';

const ttl = 180;
const cookie = 'cf_passkey';
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const invalid = () => error('Não foi possível confirmar a chave. Tente de novo ou use sua senha.', 401);

function site(req: NextRequest) {
  const local = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(req.nextUrl.hostname);
  const url = new URL(local ? req.nextUrl.origin :
    process.env.WEBAUTHN_ORIGIN || process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br');
  if ((!local && url.protocol !== 'https:') || req.headers.get('origin') !== url.origin) return null;
  return { origin: url.origin, rpID: url.hostname, secure: url.protocol === 'https:' };
}

export async function POST(req: NextRequest) {
  try {
    const context = site(req);
    if (!context) return error('Abra o portal pelo endereço oficial para usar sua chave.', 403);
    const { origin, rpID, secure } = context;
    const client = getClientKey(req);
    if (!checkRateLimit('passkey:' + client, 60, 15 * 60000).allowed) return error('Tente novamente mais tarde.', 429);
    const body = await req.json();
    const { action } = body;
    const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure, path: '/api/auth/passkey' };

    if (action === 'login' || action === 'register' || action === 'revoke') {
      let userId: string | null = null;
      if (action !== 'login') {
        if (!checkRateLimit('login:' + client, 10, 15 * 60000).allowed) return error('Tente novamente mais tarde.', 429);
        if (typeof body.email !== 'string' || typeof body.password !== 'string' || !body.password) {
          return error('Informe seu e-mail e sua senha.');
        }
        const user = await db.user.findUnique({ where: { email: body.email.trim().toLowerCase() } });
        if (!user || !verifyPassword(body.password, user.password)) return error('E-mail ou senha incorretos.', 401);
        if (user.twoFactorEnabled && (!user.twoFactorSecret || !verifyTotpCode(String(body.code || ''), user.twoFactorSecret))) {
          return error('Informe o código atual do seu aplicativo autenticador.', 401);
        }
        userId = user.id;
        if (action === 'revoke') {
          await db.$transaction([
            db.passkeyChallenge.deleteMany({ where: { userId } }),
            db.passkey.deleteMany({ where: { userId } }),
          ]);
          return NextResponse.json({ success: true });
        }
      }
      const options = userId ? await generateRegistrationOptions({
        rpName: 'Privilege', rpID,
        userID: new Uint8Array(createHash('sha256').update(userId).digest()),
        userName: body.email.trim().toLowerCase(),
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
        excludeCredentials: await db.passkey.findMany({ where: { userId }, select: { id: true } }),
      }) : await generateAuthenticationOptions({ rpID, userVerification: 'required' });
      const id = randomBytes(32).toString('base64url');
      await db.passkeyChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await db.passkeyChallenge.create({ data: { id, userId, challenge: options.challenge, expiresAt: new Date(Date.now() + ttl * 1000) } });
      const response = NextResponse.json({ options });
      response.cookies.set(cookie, id, { ...cookieOptions, maxAge: ttl });
      return response;
    }

    const id = req.cookies.get(cookie)?.value;
    if (action !== 'verify' || !id || !body.credential?.id) return invalid();
    // DELETE RETURNING impede que duas requisições usem o mesmo desafio.
    const [pending] = await db.$queryRaw<Array<{ challenge: string; userId: string | null }>>`
      DELETE FROM "PasskeyChallenge" WHERE id = ${id} AND "expiresAt" > CURRENT_TIMESTAMP
      RETURNING challenge, "userId"`;
    if (!pending) return invalid();
    const expected = {
      response: body.credential, expectedChallenge: pending.challenge, expectedOrigin: origin,
      expectedRPID: rpID, requireUserVerification: true,
    };
    if (pending.userId) {
      const result = await verifyRegistrationResponse(expected).catch(() => null);
      if (!result?.verified || !result.registrationInfo) return invalid();
      const { credential } = result.registrationInfo;
      await db.passkey.create({ data: {
        id: credential.id, publicKey: new Uint8Array(credential.publicKey),
        counter: BigInt(credential.counter), userId: pending.userId,
      } });
      const response = NextResponse.json({ registered: true });
      response.cookies.set(cookie, '', { ...cookieOptions, maxAge: 0 });
      return response;
    }

    const key = await db.passkey.findUnique({ where: { id: body.credential.id }, include: { user: true } });
    if (!key) return invalid();
    const user = key.user;
    const handle = createHash('sha256').update(user.id).digest('base64url');
    if (body.credential.response?.userHandle !== handle) return invalid();
    const result = await verifyAuthenticationResponse({
      ...expected,
      credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: Number(key.counter) },
    }).catch(() => null);
    if (!result?.verified) return invalid();
    const updated = await db.passkey.updateMany({
      where: { id: key.id, counter: key.counter },
      data: { counter: BigInt(result.authenticationInfo.newCounter), lastUsedAt: new Date() },
    });
    if (!updated.count) return invalid();
    if (user.twoFactorEnabled) {
      return NextResponse.json({ requiresTwoFactor: true, twoFactorToken: createTwoFactorPendingToken(user.id) });
    }
    const { password, twoFactorSecret, twoFactorBackupCodes, ...profile } = user;
    const token = createSessionToken({
      userId: user.id, email: user.email, role: user.role, empresaIds: user.empresaIds,
      whatsappScope: extractWhatsAppScopeFromRoutes(user.allowedRoutes, user.role),
    });
    const response = NextResponse.json({ success: true, user: profile });
    response.headers.set('Set-Cookie', sessionCookieHeader(token));
    return response;
  } catch {
    return error('Chaves de acesso indisponíveis no momento. Use sua senha.', 503);
  }
}
