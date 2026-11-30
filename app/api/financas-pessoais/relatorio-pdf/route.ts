import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensureFinancasPessoaisTables,
  resolverChavesFinancasUsuario,
} from '../../../../lib/financas-pessoais';
import { gerarPdfResumoMensalPf } from '../../../../lib/financas-pessoais-pdf';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/relatorio-pdf?mes=YYYY-MM
 * Gera e faz download do Relatório Financeiro Mensal em PDF diretamente no painel web.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPessoaisTables();
    const url = new URL(request.url);
    const mesParam = (url.searchParams.get('mes') || '').trim();
    const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : new Date().toISOString().slice(0, 7);

    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const [user, lancs] = await Promise.all([
      db.user.findUnique({ where: { id: auth.session.userId }, select: { name: true } }),
      db.$queryRawUnsafe<any[]>(
        `SELECT data, tipo, categoria, forma_pagamento, descricao, valor
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND data LIKE $2
         ORDER BY data DESC, created_at DESC`,
        allKeys,
        `${mes}%`
      ),
    ]);

    let entrou = 0;
    let saiu = 0;
    const catMap = new Map<string, number>();
    for (const r of lancs) {
      const v = Number(r.valor || 0);
      if (r.tipo === 'receita') entrou += v;
      else {
        saiu += v;
        const c = String(r.categoria || 'Outros');
        catMap.set(c, (catMap.get(c) || 0) + v);
      }
    }

    const pdfDataUrl = gerarPdfResumoMensalPf({
      mes,
      entrou,
      saiu,
      saldo: entrou - saiu,
      porCategoria: Array.from(catMap.entries())
        .map(([categoria, total]) => ({ categoria, total }))
        .sort((a, b) => b.total - a.total),
      lancamentos: lancs.map((r) => ({
        data: String(r.data || ''),
        tipo: r.tipo === 'receita' ? 'receita' : 'despesa',
        categoria: String(r.categoria || 'Outros'),
        formaPagamento: String(r.forma_pagamento || 'PIX'),
        descricao: String(r.descricao || ''),
        valor: Number(r.valor || 0),
      })),
    });

    const base64 = pdfDataUrl.split('base64,')[1] || '';
    const pdfBuf = Buffer.from(base64, 'base64');

    return new NextResponse(pdfBuf, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Relatorio_Financas_${mes}.pdf"`,
      },
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/relatorio-pdf:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao gerar relatório PDF.' }, { status: 500 });
  }
}
