import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../../lib/api-auth';
import db from '../../../../../lib/prisma';
import { captureError } from '../../../../../lib/sentry-helper';
import {
  PRECO_ANUAL_TOTAL_CLINICA,
  PRECO_MENSAL_CLINICA,
  criarOuAtivarAssinantePf,
  resolverStatusAssinaturaClinica,
} from '../../../../../lib/financas-pessoais-assinaturas';
import { parseValorBR } from '../../../../../lib/valor-br';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/clinica/assinatura?userId=...
 * Consulta o status/preço de assinatura da clínica (administrador/consultor consultando usuário ou a própria clínica).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const paramUserId = (url.searchParams.get('userId') || '').trim();
    const targetUserId =
      paramUserId && (auth.session.role === 'administrador' || auth.session.role === 'consultor')
        ? paramUserId
        : auth.session.userId;

    const st = await resolverStatusAssinaturaClinica(targetUserId);
    return NextResponse.json({ ok: true, assinatura: st });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/clinica/assinatura:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao consultar assinatura da clínica.' }, { status: 500 });
  }
}

/**
 * POST /api/financas-pessoais/clinica/assinatura
 * Configura (pelo administrador/consultor ao cadastrar ou editar o usuário da clínica)
 * o modelo de cobrança inicial (7 dias grátis, pagamento imediato no login ou cortesia)
 * e os valores mensais/anuais negociados para essa clínica.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    if (auth.session.role !== 'administrador' && auth.session.role !== 'consultor') {
      return NextResponse.json({ error: 'Apenas administradores ou consultores podem configurar cobrança de clínicas.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const userId = String(body?.userId || '').trim();
    const emailRaw = String(body?.email || '').trim().toLowerCase();
    const user = userId
      ? await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, phone: true } })
      : emailRaw
        ? await db.user.findFirst({ where: { email: emailRaw }, select: { id: true, name: true, email: true, phone: true } })
        : null;

    if (!user) {
      return NextResponse.json({ error: 'Usuário da clínica não encontrado.' }, { status: 404 });
    }

    const modoCobranca = String(body?.modoCobranca || 'trial_7d'); // 'trial_7d' | 'aguardando_pagamento' | 'cortesia'
    const valorMensalNum = parseValorBR(body?.valorMensal);
    const valorMensalFinal = valorMensalNum > 0 ? Math.round(valorMensalNum * 100) / 100 : PRECO_MENSAL_CLINICA;
    const valorAnualNum = parseValorBR(body?.valorAnual);
    const valorAnualFinal =
      valorAnualNum > 0
        ? Math.round(valorAnualNum * 100) / 100
        : Math.abs(valorMensalFinal - PRECO_MENSAL_CLINICA) > 0.01
          ? Math.round(valorMensalFinal * 12 * 0.8 * 100) / 100
          : PRECO_ANUAL_TOTAL_CLINICA;

    let plano = 'trial_7d';
    let status: 'trial' | 'ativo' | 'suspenso' = 'trial';
    let diasValidade = Math.min(90, Math.max(1, Math.trunc(Number(body?.diasTrial || 7))));

    if (modoCobranca === 'aguardando_pagamento') {
      plano = 'clinica_mensal';
      status = 'suspenso'; // força paywall no primeiro acesso até concluir Pix ou Cartão
      diasValidade = 0;
    } else if (modoCobranca === 'cortesia') {
      plano = 'cortesia';
      status = 'ativo';
      diasValidade = 365;
    }

    const res = await criarOuAtivarAssinantePf({
      nome: user.name,
      email: user.email,
      phone: user.phone || '',
      plano,
      valorMensal: modoCobranca === 'cortesia' ? 0 : valorMensalFinal,
      diasValidade,
      status,
      origem: 'clinica_cadastro',
      valorRenovacao: valorMensalFinal,
      valorAnualCustom: valorAnualFinal,
      modulo: 'clinica',
      preservarRotasExistentes: true,
      enviarWhatsapp: false,
    });

    const atualizado = await resolverStatusAssinaturaClinica(user.id);
    return NextResponse.json({ ok: true, assinaturaId: res.assinaturaId, assinatura: atualizado });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/clinica/assinatura:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar configuração de assinatura da clínica.' }, { status: 500 });
  }
}
