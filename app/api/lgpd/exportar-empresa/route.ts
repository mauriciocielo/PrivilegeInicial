import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { acessoNegado } from '../../../../lib/nfse/servidor';
import { exportarDadosEmpresa, registrarLogDados } from '../../../../lib/lgpd-sistema';

export const dynamic = 'force-dynamic';

/**
 * GET /api/lgpd/exportar-empresa?empresaId=...
 * Portabilidade (LGPD art. 18): todos os dados da empresa num JSON, sem senhas, certificados e chaves.
 * Só quem tem acesso à empresa; cada exportação fica registrada.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const empresaId = (new URL(request.url).searchParams.get('empresaId') || '').trim();
    if (!empresaId) return NextResponse.json({ error: 'Informe a empresa.' }, { status: 400 });
    const negado = await acessoNegado(auth.session, empresaId);
    if (negado) return negado;

    const dados = await exportarDadosEmpresa(empresaId);
    const totalLinhas = Object.values(dados.tabelas).reduce((s, t) => s + t.linhas, 0);
    await registrarLogDados({
      userId: auth.session.userId,
      userEmail: auth.session.email,
      empresaId,
      acao: 'exportacao_lgpd',
      detalhes: `${Object.keys(dados.tabelas).length} tabela(s), ${totalLinhas} registro(s)`,
      ip: (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null,
    });

    const corpo = JSON.stringify(dados, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2);
    return new NextResponse(corpo, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="dados-empresa-${empresaId.slice(0, 8)}-${dados.geradoEm.slice(0, 10)}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Erro em GET /api/lgpd/exportar-empresa:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao exportar os dados da empresa.' }, { status: 500 });
  }
}
