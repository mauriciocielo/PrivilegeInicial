import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { VERSAO_TERMO_LEO, registrarAceiteTermo, termoAceitoPorUsuario } from '../../../../lib/leo-lgpd';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/termo
 * O usuário logado já aceitou a versão vigente do Termo de Uso e da Política de Privacidade do Léo?
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const status = await termoAceitoPorUsuario(auth.session.userId);
    return NextResponse.json({ ...status, versao: VERSAO_TERMO_LEO, url: '/financas-pessoais/termos' });
  } catch (error) {
    captureError(error);
    // Em erro, não bloqueia o painel (o WhatsApp continua exigindo o aceite)
    return NextResponse.json({ assinante: false, aceito: true, versao: VERSAO_TERMO_LEO });
  }
}

/**
 * POST /api/financas-pessoais/termo
 * Registra o aceite do usuário logado (canal web), com IP e navegador para comprovação.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const ok = await registrarAceiteTermo({
      canal: 'web',
      userId: auth.session.userId,
      ip: (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip'),
      userAgent: request.headers.get('user-agent'),
    });
    if (!ok) return NextResponse.json({ error: 'Assinatura do Privilege Léo não encontrada.' }, { status: 404 });
    return NextResponse.json({ ok: true, versao: VERSAO_TERMO_LEO });
  } catch (error) {
    captureError(error);
    return NextResponse.json({ error: 'Não foi possível registrar o aceite.' }, { status: 500 });
  }
}
