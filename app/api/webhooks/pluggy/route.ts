import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensureOpenFinanceTables,
  sincronizarItemOpenFinance,
} from '../../../../lib/open-finance-pluggy';

export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/pluggy
 * Recebe notificações em tempo real do Pluggy (item/created, item/updated, transactions/created, transactions/updated)
 * e sincroniza automaticamente saldos e lançamentos no banco de dados.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const event = String(body?.event || '');
    const itemId = String(body?.itemId || body?.data?.itemId || body?.id || '').trim();
    const clientUserId = String(body?.clientUserId || body?.data?.clientUserId || '').trim();

    if (!itemId) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    await ensureOpenFinanceTables();

    if (event === 'item/deleted') {
      await db.$executeRawUnsafe(`DELETE FROM open_finance_contas WHERE item_id = $1`, itemId);
      await db.$executeRawUnsafe(`DELETE FROM open_finance_conexoes WHERE item_id = $1`, itemId);
      return NextResponse.json({ ok: true, action: 'deleted' });
    }

    // Resolve dono do item via tabela local ou clientUserId ("pf:userId" ou "pj:userId:empresaId")
    let userId = '';
    let escopo: 'pf' | 'pj' = 'pf';
    let empresaId = '';

    const exist = await db.$queryRawUnsafe<any[]>(
      `SELECT user_id, escopo, empresa_id FROM open_finance_conexoes WHERE item_id = $1 LIMIT 1`,
      itemId
    );

    if (exist[0]) {
      userId = String(exist[0].user_id);
      escopo = exist[0].escopo === 'pj' ? 'pj' : 'pf';
      empresaId = String(exist[0].empresa_id || '');
    } else if (clientUserId.includes(':')) {
      const [esc, uid, emp] = clientUserId.split(':');
      escopo = esc === 'pj' ? 'pj' : 'pf';
      userId = uid || '';
      empresaId = emp || '';
    }

    if (!userId) {
      return NextResponse.json({ ok: true, ignored: true, reason: 'owner_not_found' });
    }

    const res = await sincronizarItemOpenFinance({
      itemId,
      userId,
      escopo,
      empresaId,
      diasExtrato: 45,
    });

    return NextResponse.json({ ok: true, event, ...res });
  } catch (error) {
    console.error('Erro em POST /api/webhooks/pluggy:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao processar webhook Pluggy.' }, { status: 500 });
  }
}
