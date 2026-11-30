import { NextResponse } from 'next/server';
import { validarCodigoIndicacaoPf } from '../../../../../lib/financas-pessoais-assinaturas';

export const dynamic = 'force-dynamic';

/**
 * GET /api/public/financas-pessoais/indicacao?ref=CODIGO
 * Valida o código de indicação (Indique e Ganhe) na página pública de vendas `/financas-pessoais`.
 */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const ref = (url.searchParams.get('ref') || url.searchParams.get('codigo') || '').trim();
    const res = await validarCodigoIndicacaoPf(ref);
    if (!res.valido) {
      return NextResponse.json({ valido: false }, { status: 404 });
    }
    return NextResponse.json({
      valido: true,
      codigo: res.codigo,
      indicadorNome: res.indicadorNome,
      diasBonusIndicado: res.diasBonusIndicado,
      diasBonusIndicador: res.diasBonusIndicador,
    });
  } catch (error) {
    console.error('Erro em GET /api/public/financas-pessoais/indicacao:', error);
    return NextResponse.json({ valido: false }, { status: 500 });
  }
}
