import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { ensureSentinelaTable } from '../../../../lib/leo-sentinela';

export const dynamic = 'force-dynamic';

function isAdminRole(role?: string): boolean {
  const r = String(role || '').toLowerCase();
  return r === 'consultor' || r === 'administrador' || r === 'admin' || r === 'superadmin';
}

/** GET: erros que a sentinela achou nas conversas do Léo (abertos primeiro). */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    await ensureSentinelaTable();
    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT id, tipo, cliente_nome, phone_final, mensagem_cliente, resposta_leo, ocorreu_em, resolvido, observacao
       FROM leo_anomalias ORDER BY resolvido ASC, ocorreu_em DESC LIMIT 150`
    );
    return NextResponse.json({
      anomalias: rows.map((r) => ({
        id: String(r.id),
        tipo: String(r.tipo),
        cliente: String(r.cliente_nome || ''),
        final: String(r.phone_final || ''),
        mensagemCliente: String(r.mensagem_cliente || ''),
        respostaLeo: String(r.resposta_leo || ''),
        em: new Date(r.ocorreu_em).toISOString(),
        resolvido: Boolean(r.resolvido),
        observacao: r.observacao ? String(r.observacao) : '',
      })),
      abertas: rows.filter((r) => !r.resolvido).length,
    });
  } catch (error) {
    captureError(error);
    return NextResponse.json({ error: 'Erro ao listar os erros das conversas.' }, { status: 500 });
  }
}

/** PATCH { id, resolvido, observacao? } */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    await ensureSentinelaTable();
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '');
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
    await db.$executeRawUnsafe(
      `UPDATE leo_anomalias SET resolvido = $1, observacao = COALESCE($2::text, observacao) WHERE id = $3`,
      body?.resolvido !== false,
      body?.observacao !== undefined ? String(body.observacao).slice(0, 500) : null,
      id
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar.' }, { status: 500 });
  }
}
