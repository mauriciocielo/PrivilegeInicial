import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { executarCicloAutomacaoWhatsPessoal } from '@/lib/whats-pessoal-automacao';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function autorizarCronOuUsuario(req: NextRequest): Promise<{ ok: boolean; ownerId?: string }> {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const authHeader = req.headers.get('authorization') || '';
  const querySecret = req.nextUrl.searchParams.get('secret') || '';

  if (cronSecret && (authHeader === `Bearer ${cronSecret}` || querySecret === cronSecret)) {
    return { ok: true };
  }

  const auth = await requireAuth(req);
  if (!auth.error && auth.session.role !== 'cliente') {
    const clean = String(auth.session.userId).replace(/[^a-zA-Z0-9_-]/g, '_');
    return { ok: true, ownerId: `pessoal_${clean}` };
  }

  return { ok: false };
}

export async function GET(req: NextRequest) {
  const perm = await autorizarCronOuUsuario(req);
  if (!perm.ok) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }
  try {
    const resultado = await executarCicloAutomacaoWhatsPessoal(perm.ownerId);
    return NextResponse.json(resultado);
  } catch (err) {
    console.error('[cron/whats-pessoal] Erro:', err);
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
