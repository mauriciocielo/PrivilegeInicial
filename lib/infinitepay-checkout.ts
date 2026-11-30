// ============================================================
// INFINITEPAY CHECKOUT INTEGRADO (CARTÃO DE CRÉDITO / LINK)
// ============================================================
// Documentação oficial: https://api.checkout.infinitepay.io/links
// e validação segura via https://api.checkout.infinitepay.io/payment_check

import db from './prisma';
import { apenasDigitos } from './nfse/dps';

const INFINITEPAY_BASE_URL = 'https://api.checkout.infinitepay.io';

let tabelaInfinitePayGarantida = false;

export function isInfinitePayConfigured(): boolean {
  return Boolean((process.env.INFINITEPAY_API_KEY || '').trim() || (process.env.INFINITEPAY_HANDLE || '').trim());
}

export async function ensureInfinitePayTable() {
  if (tabelaInfinitePayGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_cobrancas_cartao (
      order_nsu TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      nome TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      plano TEXT NOT NULL DEFAULT 'mensal',
      valor DOUBLE PRECISION NOT NULL DEFAULT 39.9,
      checkout_url TEXT NOT NULL DEFAULT '',
      transaction_nsu TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PENDENTE',
      paid_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_cartao_user ON financas_pessoais_cobrancas_cartao(user_id)`
  );
  tabelaInfinitePayGarantida = true;
}

function getInfinitePayHeaders(): Record<string, string> {
  const apiKey = (process.env.INFINITEPAY_API_KEY || '').trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['X-Api-Key'] = apiKey;
  }
  return headers;
}

export async function criarLinkCheckoutInfinitePay(params: {
  orderNsu: string;
  descricao: string;
  valorReais: number;
  redirectUrl: string;
  webhookUrl?: string;
  customer?: {
    name?: string;
    email?: string;
    phone?: string;
  };
}): Promise<{ checkoutUrl: string; raw: any }> {
  const apiKey = (process.env.INFINITEPAY_API_KEY || '').trim();
  const handle = (process.env.INFINITEPAY_HANDLE || '').trim().replace(/^\$/, '');
  if (!apiKey && !handle) {
    throw new Error('InfinitePay não configurado (defina INFINITEPAY_API_KEY no servidor).');
  }

  const priceCents = Math.max(100, Math.round(Number(params.valorReais || 0) * 100));
  const phoneDig = apenasDigitos(params.customer?.phone || '');
  const phoneFormatted =
    phoneDig.length >= 10 ? `+${phoneDig.startsWith('55') ? phoneDig : `55${phoneDig}`}` : undefined;

  const payload: Record<string, any> = {
    items: [
      {
        description: params.descricao.slice(0, 120),
        price: priceCents,
        quantity: 1,
      },
    ],
    order_nsu: params.orderNsu,
    redirect_url: params.redirectUrl,
    payment_methods_enabled: ['credit_card', 'pix'],
    single_payment: true,
  };

  if (handle) payload.handle = handle;
  if (params.webhookUrl && params.webhookUrl.startsWith('https://')) {
    payload.webhook_url = params.webhookUrl;
  }
  if (params.customer?.name || params.customer?.email || phoneFormatted) {
    payload.customer = {
      ...(params.customer?.name ? { name: params.customer.name } : {}),
      ...(params.customer?.email ? { email: params.customer.email } : {}),
      ...(phoneFormatted ? { phoneNumber: phoneFormatted } : {}),
    };
  }

  const res = await fetch(`${INFINITEPAY_BASE_URL}/links`, {
    method: 'POST',
    headers: getInfinitePayHeaders(),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(18000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `Erro InfinitePay (HTTP ${res.status}): ${String(data?.message || data?.error || JSON.stringify(data)).slice(0, 200)}`
    );
  }

  const checkoutUrl = String(data?.url || data?.checkout_url || data?.link || '');
  if (!checkoutUrl) {
    throw new Error('InfinitePay não retornou a URL de checkout.');
  }

  return { checkoutUrl, raw: data };
}

export async function verificarPagamentoInfinitePay(params: {
  orderNsu: string;
  transactionNsu?: string;
  slug?: string;
}): Promise<{ paid: boolean; paidAmount?: number; raw: any }> {
  const handle = (process.env.INFINITEPAY_HANDLE || '').trim().replace(/^\$/, '');
  const payload: Record<string, any> = {
    order_nsu: params.orderNsu,
  };
  if (handle) payload.handle = handle;
  if (params.transactionNsu) payload.transaction_nsu = params.transactionNsu;
  if (params.slug) payload.slug = params.slug;

  const res = await fetch(`${INFINITEPAY_BASE_URL}/payment_check`, {
    method: 'POST',
    headers: getInfinitePayHeaders(),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { paid: false, raw: data };
  }

  const paid = Boolean(data?.paid === true || String(data?.status || '').toLowerCase() === 'paid');
  return {
    paid,
    paidAmount: typeof data?.paid_amount === 'number' ? data.paid_amount / 100 : undefined,
    raw: data,
  };
}
