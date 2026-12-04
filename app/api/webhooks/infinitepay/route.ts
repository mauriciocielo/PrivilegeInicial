import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { captureError } from '../../../../lib/sentry-helper';
import { criarOuAtivarAssinantePf } from '../../../../lib/financas-pessoais-assinaturas';
import {
  ensureInfinitePayTable,
  verificarPagamentoInfinitePay,
} from '../../../../lib/infinitepay-checkout';

export const dynamic = 'force-dynamic';

/**
 * POST /api/webhooks/infinitepay
 * Recebe notificações de pagamento do Checkout Integrado da InfinitePay.
 * Por segurança (o webhook da InfinitePay não envia assinatura HMAC), sempre valida
 * o pagamento direto na API oficial `payment_check` antes de ativar a assinatura!
 */
export async function POST(request: Request) {
  try {
    await ensureInfinitePayTable();
    const body = await request.json().catch(() => ({}));
    const orderNsu = String(body?.order_nsu || body?.data?.order_nsu || '').trim();
    const transactionNsu = String(body?.transaction_nsu || body?.data?.transaction_nsu || '').trim();
    const slug = String(body?.invoice_slug || body?.slug || '').trim();

    if (!orderNsu) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_cobrancas_cartao WHERE order_nsu = $1 LIMIT 1`,
      orderNsu
    );
    const reg = rows[0];
    if (!reg || String(reg.status).toUpperCase() === 'PAGO') {
      return NextResponse.json({ ok: true, alreadyProcessed: Boolean(reg) });
    }

    // Validação obrigatória na API oficial InfinitePay (`payment_check`)
    const check = await verificarPagamentoInfinitePay({
      orderNsu,
      transactionNsu: transactionNsu || undefined,
      slug: slug || undefined,
    });

    if (!check.paid) {
      return NextResponse.json({ ok: true, verifiedPaid: false });
    }

    const updated = await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_cobrancas_cartao
       SET status = 'PAGO', transaction_nsu = COALESCE(NULLIF($2, ''), transaction_nsu), paid_at = NOW()
       WHERE order_nsu = $1 AND status <> 'PAGO'`,
      orderNsu,
      transactionNsu
    );

    if (updated) {
      const regPlano = String(reg.plano || 'mensal');
      const ehClinicaPlano = regPlano.startsWith('clinica_') || String(orderNsu).startsWith('cli_');
      const planoAtivar = ehClinicaPlano
        ? regPlano === 'anual' || regPlano === 'clinica_anual'
          ? 'clinica_anual'
          : 'clinica_mensal'
        : regPlano === 'anual'
          ? 'anual'
          : 'mensal';
      await criarOuAtivarAssinantePf({
        nome: String(reg.nome || (ehClinicaPlano ? 'Clínica' : 'Assinante PF')),
        email: String(reg.email),
        phone: String(reg.phone || ''),
        plano: planoAtivar,
        valorMensal: ehClinicaPlano
          ? planoAtivar === 'clinica_anual'
            ? Math.round((Number(reg.valor || 0) / 12) * 100) / 100
            : Number(reg.valor || 149.9)
          : undefined,
        modulo: ehClinicaPlano ? 'clinica' : 'pf',
        preservarRotasExistentes: ehClinicaPlano,
        status: 'ativo',
        origem: 'webhook_infinitepay',
        gateway: 'infinitepay',
        externalId: transactionNsu || orderNsu,
        enviarWhatsapp: true,
        appUrl: new URL(request.url).origin,
      });
    }

    return NextResponse.json({ ok: true, activated: Boolean(updated), orderNsu });
  } catch (error) {
    console.error('Erro em POST /api/webhooks/infinitepay:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao processar webhook InfinitePay.' }, { status: 500 });
  }
}
