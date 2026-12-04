import { NextResponse } from 'next/server';
import {
  carregarDadosPublicosDoLink,
  registrarRespostaPublicaLink,
} from '../../../../lib/leo-links-compartilhados';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const dados = await carregarDadosPublicosDoLink(token);
  if (!dados) {
    return NextResponse.json({ error: 'Link não encontrado ou expirado.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...dados });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const body = await request.json().catch(() => ({}));
  const status = body?.status === 'revisao' ? 'revisao' : 'aprovado';
  const r = await registrarRespostaPublicaLink(token, {
    status,
    nome: String(body?.nome || '').trim(),
    observacao: String(body?.observacao || '').trim(),
  });
  if (!r.ok) {
    return NextResponse.json({ error: r.error || 'Erro ao registrar resposta.' }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
