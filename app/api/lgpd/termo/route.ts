import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import {
  VERSAO_TERMO_SISTEMA,
  aceitouTermoSistema,
  precisaTermoDoSistema,
  registrarAceiteTermoSistema,
} from '../../../../lib/lgpd-sistema';

export const dynamic = 'force-dynamic';

/** GET: o usuário logado precisa aceitar a versão vigente do termo do sistema? */
export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  if (!precisaTermoDoSistema(auth.session)) return NextResponse.json({ precisa: false, versao: VERSAO_TERMO_SISTEMA });
  const aceito = await aceitouTermoSistema(auth.session.userId).catch(() => true);
  return NextResponse.json({ precisa: !aceito, versao: VERSAO_TERMO_SISTEMA });
}

/** POST: registra o aceite (versão, data, IP e navegador). */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip');
  await registrarAceiteTermoSistema({
    userId: auth.session.userId,
    papel: auth.session.role,
    ip,
    userAgent: request.headers.get('user-agent'),
  });
  return NextResponse.json({ ok: true, versao: VERSAO_TERMO_SISTEMA });
}
