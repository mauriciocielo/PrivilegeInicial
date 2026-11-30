import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  criarConnectTokenPluggy,
  ensureOpenFinanceTables,
  isPluggyConfigured,
} from '../../../../lib/open-finance-pluggy';

export const dynamic = 'force-dynamic';

const ROLES_CONSULTOR = new Set(['consultor', 'admin', 'administrador']);

/**
 * POST /api/open-finance/connect-token
 * Gera o Connect Token do Pluggy para abrir o widget oficial do Open Finance Brasil (uso exclusivo de consultores).
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!ROLES_CONSULTOR.has(String(auth.session.role || '').toLowerCase())) {
      return NextResponse.json({ error: 'Open Finance disponível exclusivamente para consultores.' }, { status: 403 });
    }

    if (!isPluggyConfigured()) {
      return NextResponse.json(
        { error: 'Open Finance (Pluggy) ainda não configurado nas variáveis de ambiente do servidor.' },
        { status: 503 }
      );
    }

    await ensureOpenFinanceTables();
    const body = await request.json().catch(() => ({}));
    const itemId = typeof body?.itemId === 'string' && body.itemId.trim() ? body.itemId.trim() : undefined;
    const escopo = body?.escopo === 'pj' ? 'pj' : 'pf';
    const empresaId = typeof body?.empresaId === 'string' ? body.empresaId.trim() : '';

    const origin = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin || '').replace(/\/$/, '');
    const webhookUrl = origin.startsWith('https://') ? `${origin}/api/webhooks/pluggy` : undefined;

    // Codifica metadados no clientUserId para o webhook saber a quem pertence o item
    const clientUserId = `${escopo}:${auth.session.userId}${empresaId ? `:${empresaId}` : ''}`;

    const { accessToken } = await criarConnectTokenPluggy({
      clientUserId,
      webhookUrl,
      itemId,
    });

    const includeSandbox = process.env.PLUGGY_INCLUDE_SANDBOX === 'true' ? '&include_sandbox=true' : '';
    const connectUrl = `https://connect.pluggy.ai/?connect_token=${encodeURIComponent(accessToken)}${includeSandbox}`;

    return NextResponse.json({
      ok: true,
      accessToken,
      connectUrl,
    });
  } catch (error) {
    console.error('Erro em POST /api/open-finance/connect-token:', error);
    captureError(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao iniciar conexão Open Finance.' },
      { status: 500 }
    );
  }
}
