import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { executarAssistenteConsorcio } from '../../../../lib/consorcio-service';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const modo = (['cadastro', 'duvida', 'mensagem', 'simular_lead'].includes(String(body?.modo))
      ? String(body.modo)
      : 'duvida') as 'cadastro' | 'duvida' | 'mensagem' | 'simular_lead';
    const texto = String(body?.texto || '').trim();

    if (texto.length < 3) {
      return NextResponse.json({ error: 'Descreva o que precisa para o assistente.' }, { status: 400 });
    }

    const res = await executarAssistenteConsorcio({
      donoUserId: auth.session.userId,
      modo,
      texto,
    });

    return NextResponse.json({ ok: true, ...res });
  } catch (error) {
    console.error('Erro em POST /api/consorcio/assistente:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao consultar assistente de consórcios.' }, { status: 500 });
  }
}
