import { NextResponse } from 'next/server';
import { PRECO_ANUAL_TOTAL_PF, validarCupomPf } from '../../../../../lib/financas-pessoais-assinaturas';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/financas-pessoais/cupom?codigo=PRIVILEGE20
 * Valida cupom de desconto. Conforme o cupom, vale no Plano Anual (R$ 358,80), no Mensal (R$ 39,90) ou nos dois;
 * a resposta traz o preço final de cada plano (valorFinal / valorMensalFinal).
 */
export async function GET(request: Request) {
  try {
    const codigo = (new URL(request.url).searchParams.get('codigo') || '').trim();
    const res = await validarCupomPf(codigo, PRECO_ANUAL_TOTAL_PF);
    if (!res.valido) {
      return NextResponse.json({ valido: false, error: res.erro || 'Cupom inválido.' }, { status: 400 });
    }
    return NextResponse.json(res);
  } catch (error) {
    console.error('Erro em GET /api/public/financas-pessoais/cupom:', error);
    return NextResponse.json({ valido: false, error: 'Erro ao validar cupom.' }, { status: 500 });
  }
}
