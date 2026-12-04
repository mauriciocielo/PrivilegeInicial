import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  criarOuAtivarAssinantePf,
  ensureFinancasAssinaturasTable,
  precosAssinaturaClinica,
  precosAssinaturaPf,
} from '../../../../lib/financas-pessoais-assinaturas';
import { ehSomenteClinica } from '../../../../lib/rotas-modulos';
import {
  criarLinkCheckoutInfinitePay,
  ensureInfinitePayTable,
  isInfinitePayConfigured,
  verificarPagamentoInfinitePay,
} from '../../../../lib/infinitepay-checkout';

export const dynamic = 'force-dynamic';

/**
 * POST /api/financas-pessoais/cartao-infinitepay
 * Gera link oficial de Checkout Integrado da InfinitePay (Cartão de Crédito em até 12x / Pix)
 * para assinatura ou renovação do Privilege Léo.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    if (!isInfinitePayConfigured()) {
      return NextResponse.json(
        { error: 'Checkout por Cartão (InfinitePay) ainda não configurado no servidor.' },
        { status: 503 }
      );
    }

    await Promise.all([ensureInfinitePayTable(), ensureFinancasAssinaturasTable()]);
    const body = await request.json().catch(() => ({}));
    const plano = body?.plano === 'anual' ? 'anual' : 'mensal';

    const [user, assinRows] = await Promise.all([
      db.user.findUnique({ where: { id: auth.session.userId } }),
      db.$queryRawUnsafe<
        Array<{ valor_renovacao: number; valor_anual_custom?: number; modulo?: string; cupom_codigo: string; valor_mensal_cupom: number }>
      >(
        `SELECT valor_renovacao, valor_anual_custom, modulo, cupom_codigo, valor_mensal_cupom FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
        auth.session.userId
      ),
    ]);
    if (!user) return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });

    const isClinica =
      body?.modulo === 'clinica' ||
      assinRows[0]?.modulo === 'clinica' ||
      ehSomenteClinica(user.allowedRoutes);

    const precos = isClinica ? precosAssinaturaClinica(assinRows[0]) : precosAssinaturaPf(assinRows[0]);
    const valor = plano === 'anual' ? precos.valorAnual : precos.valorMensal;
    const planoDb = isClinica ? (plano === 'anual' ? 'clinica_anual' : 'clinica_mensal') : plano;

    const orderNsu = `${isClinica ? 'cli' : 'pf'}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const origin = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin || '').replace(/\/$/, '');
    const destinoRetorno = isClinica
      ? user.role === 'consultor'
        ? '/consultor/clinica'
        : '/cliente/clinica'
      : '/cliente/financas-pessoais';
    const redirectUrl = `${origin}${destinoRetorno}?pagamento=infinitepay&order_nsu=${encodeURIComponent(orderNsu)}`;
    const webhookUrl = origin.startsWith('https://') ? `${origin}/api/webhooks/infinitepay` : undefined;

    const descricao = isClinica
      ? plano === 'anual'
        ? `Privilege Clínicas — Plano Anual (12 meses)`
        : `Privilege Clínicas — Plano Mensal (30 dias)`
      : plano === 'anual'
        ? `Privilege Léo — Plano Anual (12 meses)`
        : `Privilege Léo — Plano Mensal (30 dias)`;

    const { checkoutUrl } = await criarLinkCheckoutInfinitePay({
      orderNsu,
      descricao,
      valorReais: valor,
      redirectUrl,
      webhookUrl,
      customer: {
        name: user.name,
        email: user.email,
        phone: user.phone || undefined,
      },
    });

    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_cobrancas_cartao
        (order_nsu, user_id, email, nome, phone, plano, valor, checkout_url, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDENTE', NOW())`,
      orderNsu,
      user.id,
      user.email,
      user.name,
      user.phone || '',
      planoDb,
      valor,
      checkoutUrl
    );

    return NextResponse.json({
      ok: true,
      orderNsu,
      plano,
      valor,
      checkoutUrl,
    });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/cartao-infinitepay:', error);
    captureError(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao gerar checkout no cartão InfinitePay.' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/financas-pessoais/cartao-infinitepay?orderNsu=...
 * Consulta o status real do pagamento na InfinitePay (`payment_check`).
 * Se confirmado (`paid: true`), ativa a assinatura na hora!
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureInfinitePayTable();
    const orderNsu = (new URL(request.url).searchParams.get('orderNsu') || '').trim();
    if (!orderNsu) return NextResponse.json({ error: 'orderNsu obrigatório.' }, { status: 400 });

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_cobrancas_cartao WHERE order_nsu = $1 AND user_id = $2 LIMIT 1`,
      orderNsu,
      auth.session.userId
    );
    const reg = rows[0];
    if (!reg) return NextResponse.json({ error: 'Cobrança não encontrada.' }, { status: 404 });

    if (String(reg.status).toUpperCase() === 'PAGO') {
      return NextResponse.json({ ok: true, orderNsu, pago: true });
    }

    const check = await verificarPagamentoInfinitePay({ orderNsu });
    if (check.paid) {
      const updated = await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cobrancas_cartao SET status = 'PAGO', paid_at = NOW()
         WHERE order_nsu = $1 AND status <> 'PAGO'`,
        orderNsu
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
        const resAtiv = await criarOuAtivarAssinantePf({
          nome: String(reg.nome || (ehClinicaPlano ? 'Clínica' : 'Cliente PF')),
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
          origem: 'infinitepay_cartao',
          gateway: 'infinitepay',
          externalId: orderNsu,
          enviarWhatsapp: true,
          appUrl: new URL(request.url).origin,
        });
        return NextResponse.json({ ok: true, orderNsu, pago: true, validoAte: resAtiv.validoAte });
      }
      return NextResponse.json({ ok: true, orderNsu, pago: true });
    }

    return NextResponse.json({ ok: true, orderNsu, pago: false });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/cartao-infinitepay:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao verificar pagamento InfinitePay.' }, { status: 500 });
  }
}
