import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  DIAS_BONUS_INDICADO_PF,
  DIAS_BONUS_INDICADOR_PF,
  ensureFinancasAssinaturasTable,
  garantirCodigoIndicacaoUsuario,
} from '../../../../lib/financas-pessoais-assinaturas';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/indicacoes
 * Retorna o código/link exclusivo do programa Indique e Ganhe do usuário logado,
 * resumo de bônus acumulados e lista de amigos indicados.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAssinaturasTable();
    const codigoIndicacao = await garantirCodigoIndicacaoUsuario(auth.session.userId);
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      new URL(request.url).origin ||
      'https://privilegecontabilidade.cnt.br'
    ).replace(/\/$/, '');

    const linkIndicacao = `${baseUrl}/financas-pessoais?ref=${encodeURIComponent(codigoIndicacao)}`;

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT id, indicado_nome, indicado_email, status, dias_bonus_indicado, dias_bonus_indicador, recompensa_creditada_em, created_at
       FROM financas_pessoais_indicacoes
       WHERE indicador_user_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      auth.session.userId
    );

    const indicacoes = rows.map((r) => ({
      id: String(r.id),
      nome: String(r.indicado_nome || 'Amigo'),
      emailMascarado: mascararEmail(String(r.indicado_email || '')),
      status: r.status === 'convertido' ? 'convertido' : 'cadastrado',
      diasBonusIndicador: Number(r.dias_bonus_indicador || DIAS_BONUS_INDICADOR_PF),
      criadoEm: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : '',
      creditadoEm: r.recompensa_creditada_em ? new Date(r.recompensa_creditada_em).toISOString().slice(0, 10) : null,
    }));

    const totalIndicados = indicacoes.length;
    const totalConvertidos = indicacoes.filter((i) => i.status === 'convertido').length;
    const diasGanhos = indicacoes
      .filter((i) => i.status === 'convertido')
      .reduce((acc, i) => acc + i.diasBonusIndicador, 0);

    return NextResponse.json({
      codigoIndicacao,
      linkIndicacao,
      regras: {
        diasBonusIndicado: DIAS_BONUS_INDICADO_PF,
        diasBonusIndicador: DIAS_BONUS_INDICADOR_PF,
      },
      resumo: {
        totalIndicados,
        totalConvertidos,
        diasGanhos,
        mesesGanhos: Math.floor(diasGanhos / 30),
      },
      indicacoes,
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/indicacoes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar programa Indique e Ganhe.' }, { status: 500 });
  }
}

function mascararEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!user || !domain) return '';
  const visivel = user.slice(0, Math.min(3, user.length));
  return `${visivel}***@${domain}`;
}
