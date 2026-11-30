import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  dispararAtualizacaoItemPluggy,
  ensureOpenFinanceTables,
  isPluggyConfigured,
  removerItemPluggy,
  sincronizarItemOpenFinance,
} from '../../../../lib/open-finance-pluggy';
import { resolverChavesFinancasUsuario } from '../../../../lib/financas-pessoais';

export const dynamic = 'force-dynamic';

const ROLES_CONSULTOR = new Set(['consultor', 'admin', 'administrador']);
function isConsultorRole(role?: string | null): boolean {
  return ROLES_CONSULTOR.has(String(role || '').toLowerCase());
}

/**
 * GET /api/open-finance/conexoes?escopo=pf|pj&empresaId=...
 * Lista bancos conectados, saldos e limites via Open Finance Brasil (exclusivo consultores).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isConsultorRole(auth.session.role)) {
      return NextResponse.json({ error: 'Open Finance disponível exclusivamente para consultores.' }, { status: 403 });
    }

    await ensureOpenFinanceTables();
    const url = new URL(request.url);
    const escopo = url.searchParams.get('escopo') === 'pj' ? 'pj' : 'pf';
    const empresaId = (url.searchParams.get('empresaId') || '').trim();

    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);

    const connRows =
      escopo === 'pj' && empresaId
        ? await db.$queryRawUnsafe<any[]>(
            `SELECT * FROM open_finance_conexoes
             WHERE escopo = 'pj' AND (empresa_id = $1 OR user_id = $2)
             ORDER BY updated_at DESC`,
            empresaId,
            auth.session.userId
          )
        : await db.$queryRawUnsafe<any[]>(
            `SELECT * FROM open_finance_conexoes
             WHERE escopo = 'pf' AND (user_id = $1 OR owner_key = ANY($2::text[]))
             ORDER BY updated_at DESC`,
            auth.session.userId,
            allKeys
          );

    const itemIds = connRows.map((c) => String(c.item_id));
    const accRows =
      itemIds.length > 0
        ? await db.$queryRawUnsafe<any[]>(
            `SELECT * FROM open_finance_contas WHERE item_id = ANY($1::text[]) ORDER BY tipo ASC, saldo DESC`,
            itemIds
          )
        : [];

    const contasPorItem = new Map<string, any[]>();
    for (const a of accRows) {
      const iid = String(a.item_id);
      const list = contasPorItem.get(iid) || [];
      list.push({
        id: String(a.id),
        accountId: String(a.account_id),
        tipo: String(a.tipo || 'BANK'),
        subtipo: String(a.subtipo || ''),
        nome: String(a.nome || 'Conta'),
        numero: String(a.numero || ''),
        saldo: Number(a.saldo || 0),
        limiteCredito: Number(a.limite_credito || 0),
        limiteDisponivel: Number(a.limite_disponivel || 0),
        faturaFechamento: String(a.fatura_fechamento || ''),
        faturaVencimento: String(a.fatura_vencimento || ''),
      });
      contasPorItem.set(iid, list);
    }

    const conexoes = connRows.map((c) => ({
      id: String(c.id),
      itemId: String(c.item_id),
      instituicaoNome: String(c.instituicao_nome || 'Banco'),
      instituicaoLogo: String(c.instituicao_logo || ''),
      status: String(c.status || 'UPDATED'),
      ultimoSyncEm: c.ultimo_sync_em ? new Date(c.ultimo_sync_em).toISOString() : null,
      consentimentoExpiraEm: String(c.consentimento_expira_em || ''),
      contas: contasPorItem.get(String(c.item_id)) || [],
    }));

    const saldoTotalBancos = accRows
      .filter((a) => String(a.tipo).toUpperCase() === 'BANK')
      .reduce((acc, a) => acc + Number(a.saldo || 0), 0);

    return NextResponse.json({
      configurado: isPluggyConfigured(),
      saldoTotalBancos: Math.round(saldoTotalBancos * 100) / 100,
      conexoes,
    });
  } catch (error) {
    console.error('Erro em GET /api/open-finance/conexoes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao listar conexões Open Finance.' }, { status: 500 });
  }
}

/**
 * POST /api/open-finance/conexoes
 * Salva um itemId recém-autorizado no Pluggy Connect e executa a sincronização imediata.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isConsultorRole(auth.session.role)) {
      return NextResponse.json({ error: 'Open Finance disponível exclusivamente para consultores.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const itemId = String(body?.itemId || '').trim();
    const escopo = body?.escopo === 'pj' ? 'pj' : 'pf';
    const empresaId = String(body?.empresaId || '').trim();

    if (!itemId) {
      return NextResponse.json({ error: 'itemId do Pluggy obrigatório.' }, { status: 400 });
    }

    const res = await sincronizarItemOpenFinance({
      itemId,
      userId: auth.session.userId,
      escopo,
      empresaId,
      diasExtrato: 60,
    });

    return NextResponse.json({ ok: true, ...res });
  } catch (error) {
    console.error('Erro em POST /api/open-finance/conexoes:', error);
    captureError(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao sincronizar banco conectado.' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/open-finance/conexoes
 * Dispara atualização no Pluggy e re-sincroniza contas e lançamentos do item.
 */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isConsultorRole(auth.session.role)) {
      return NextResponse.json({ error: 'Open Finance disponível exclusivamente para consultores.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const itemId = String(body?.itemId || '').trim();
    if (!itemId) return NextResponse.json({ error: 'itemId obrigatório.' }, { status: 400 });

    await ensureOpenFinanceTables();
    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT escopo, empresa_id FROM open_finance_conexoes WHERE item_id = $1 AND user_id = $2 LIMIT 1`,
      itemId,
      auth.session.userId
    );
    if (!rows[0]) return NextResponse.json({ error: 'Conexão bancária não encontrada.' }, { status: 404 });

    await dispararAtualizacaoItemPluggy(itemId).catch(() => {});
    const res = await sincronizarItemOpenFinance({
      itemId,
      userId: auth.session.userId,
      escopo: rows[0].escopo === 'pj' ? 'pj' : 'pf',
      empresaId: String(rows[0].empresa_id || ''),
      diasExtrato: 45,
    });

    return NextResponse.json({ ok: true, ...res });
  } catch (error) {
    console.error('Erro em PATCH /api/open-finance/conexoes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar conexão Open Finance.' }, { status: 500 });
  }
}

/**
 * DELETE /api/open-finance/conexoes?itemId=...
 * Desconecta o banco no Pluggy e remove a conexão local.
 */
export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isConsultorRole(auth.session.role)) {
      return NextResponse.json({ error: 'Open Finance disponível exclusivamente para consultores.' }, { status: 403 });
    }

    const itemId = (new URL(request.url).searchParams.get('itemId') || '').trim();
    if (!itemId) return NextResponse.json({ error: 'itemId obrigatório.' }, { status: 400 });

    await ensureOpenFinanceTables();
    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT id FROM open_finance_conexoes WHERE item_id = $1 AND user_id = $2 LIMIT 1`,
      itemId,
      auth.session.userId
    );
    if (!rows[0]) return NextResponse.json({ error: 'Conexão não encontrada.' }, { status: 404 });

    await removerItemPluggy(itemId).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM open_finance_contas WHERE item_id = $1`, itemId);
    await db.$executeRawUnsafe(`DELETE FROM open_finance_conexoes WHERE item_id = $1`, itemId);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/open-finance/conexoes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao desconectar banco.' }, { status: 500 });
  }
}
