import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ error: 'Assistente desativado para Consórcios.' }, { status: 403 });
}
