import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { getEmailDbPool } from '@/lib/email-db';
import { ensureConsorcioTables } from '@/lib/consorcio-service';
import {
  catalogoTransferencia, prepararTransferencias, transferirCarteira, TransferenciaRecusada,
  type BancoTransferencia,
} from '@/lib/consorcio-transferencia';

const erro = (error: string, status: number) => NextResponse.json({ error }, { status });

async function atender(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  if (auth.session.role !== 'administrador') return erro('Acesso restrito à administração.', 403);
  const adminId = auth.session.userId;
  const leitura = request.method === 'GET';
  if (!leitura && (!request.headers.get('content-type')?.startsWith('application/json') ||
      request.headers.get('sec-fetch-site') === 'cross-site')) return erro('Solicitação inválida.', 403);
  const body = leitura ? null : await request.json().catch(() => null);
  if (!leitura && (!['prever','confirmar'].includes(body?.acao) ||
    ![body.origem, body.destino, body.vendedor].every(v => typeof v === 'string' && v.length > 0) ||
    (body.acao === 'confirmar' && (typeof body.token !== 'string' || typeof body.nomeDestino !== 'string'))))
    return erro('Confira os dados da transferência.', 400);
  const pool = getEmailDbPool();
  if (!pool) return erro('Banco indisponível.', 503);
  await ensureConsorcioTables();
  const conn = await pool.connect();
  try {
    await conn.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await conn.query("SET LOCAL lock_timeout='4s'");
    const q: BancoTransferencia = async (sql, args) => (await conn.query(sql, args)).rows;
    if (leitura) await prepararTransferencias(q, adminId);
    const resultado = leitura ? await catalogoTransferencia(q) : await transferirCarteira(q, adminId, body,
      body.acao === 'confirmar' ? { token: body.token, nomeDestino: body.nomeDestino } : undefined);
    await conn.query('COMMIT');
    return NextResponse.json(resultado, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    await conn.query('ROLLBACK').catch(() => {});
    if (e instanceof TransferenciaRecusada) return erro(e.message, 409);
    return erro('Não foi possível concluir a operação. Atualize a prévia e confira o histórico.', 500);
  } finally {
    conn.release();
  }
}

export const GET = atender;
export const POST = atender;
