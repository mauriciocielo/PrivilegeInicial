import { NextResponse } from 'next/server';
import db from '../../../../../lib/prisma';
import { checkRateLimit, getClientKey } from '../../../../../lib/rate-limit';
import { createSessionToken, extractWhatsAppScopeFromRoutes, sessionCookieHeader } from '../../../../../lib/session';
import { captureError } from '../../../../../lib/sentry-helper';
import {
  PRECO_ANUAL_TOTAL_PF,
  consumirCupomPf,
  criarOuAtivarAssinantePf,
  registrarIndicacaoPf,
  validarCodigoIndicacaoPf,
  validarCupomPf,
} from '../../../../../lib/financas-pessoais-assinaturas';

export const dynamic = 'force-dynamic';

/**
 * POST /api/public/financas-pessoais/cadastro
 * Autocadastro público da página de vendas `/financas-pessoais`.
 * Cria conta PF com 7 dias grátis (trial), envia boas-vindas no WhatsApp e já autentica a sessão.
 */
export async function POST(request: Request) {
  try {
    const rate = checkRateLimit(`pf-signup:${getClientKey(request)}`, 6, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.' },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const nome = String(body?.nome || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const senha = String(body?.senha || '').trim();
    const cupomRaw = String(body?.cupom || '').trim();
    const codigoIndicacaoRaw = String(body?.codigoIndicacao || body?.ref || '').trim();
    const cpf = String(body?.cpf || '').trim();
    const cep = String(body?.cep || '').trim();
    const endereco = String(body?.endereco || '').trim();
    const cidade = String(body?.cidade || '').trim();
    const uf = String(body?.uf || '').trim();
    const empregoEmpresa = String(body?.empregoEmpresa || '').trim();
    const empregoCargo = String(body?.empregoCargo || '').trim();
    const empregoTipo = String(body?.empregoTipo || 'clt').trim();
    const utmSource = String(body?.utmSource || '').trim().slice(0, 60);
    const utmMedium = String(body?.utmMedium || '').trim().slice(0, 60);
    const utmCampaign = String(body?.utmCampaign || '').trim().slice(0, 80);

    if (!nome || nome.length < 2) {
      return NextResponse.json({ error: 'Informe seu nome completo.' }, { status: 400 });
    }
    if (!email || !email.includes('@')) {
      return NextResponse.json({ error: 'Informe um e-mail válido.' }, { status: 400 });
    }
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      return NextResponse.json({ error: 'Informe seu WhatsApp com DDD (ex.: 46 99999-9999).' }, { status: 400 });
    }
    // LGPD: o aceite do Termo de Uso e da Política de Privacidade é obrigatório
    if (body?.aceiteTermo !== true) {
      return NextResponse.json(
        { error: 'Para criar sua conta, leia e aceite o Termo de Uso e a Política de Privacidade.' },
        { status: 400 }
      );
    }
    if (!senha || senha.length < 6) {
      return NextResponse.json({ error: 'Crie uma senha com pelo menos 6 caracteres.' }, { status: 400 });
    }

    const jaExiste = await db.user.findFirst({ where: { email } });
    if (jaExiste) {
      return NextResponse.json(
        { error: 'Este e-mail já possui cadastro. Faça login na tela de acesso.' },
        { status: 409 }
      );
    }

    let cupomAplicado = '';
    let valorRenovacao = PRECO_ANUAL_TOTAL_PF;
    let valorMensalCupom: number | undefined;
    let diasTrial = 7;

    if (cupomRaw) {
      const check = await validarCupomPf(cupomRaw, PRECO_ANUAL_TOTAL_PF);
      if (!check.valido) {
        return NextResponse.json({ error: check.erro || 'Cupom de desconto inválido.' }, { status: 400 });
      }
      cupomAplicado = check.codigo || '';
      valorRenovacao = check.valorFinal; // Anual com desconto (ou cheio, se o cupom for só do mensal)
      if (check.aplicaEm !== 'anual') valorMensalCupom = check.valorMensalFinal;
      diasTrial += check.diasTrialExtra;
    }

    let indicacaoValida: { indicadorUserId: string; codigo: string } | null = null;
    if (codigoIndicacaoRaw) {
      const checkInd = await validarCodigoIndicacaoPf(codigoIndicacaoRaw);
      if (checkInd.valido && checkInd.indicadorUserId && checkInd.codigo && checkInd.indicadorEmail !== email) {
        indicacaoValida = { indicadorUserId: checkInd.indicadorUserId, codigo: checkInd.codigo };
        diasTrial += checkInd.diasBonusIndicado; // +7 dias grátis extras para quem entra por indicação
      }
    }

    const origin = new URL(request.url).origin;
    const origemCadastro = indicacaoValida
      ? `indicacao:${indicacaoValida.codigo}`
      : utmSource
        ? `utm:${utmSource}${utmCampaign ? `:${utmCampaign}` : ''}`
        : cupomAplicado
          ? `pagina_vendas:${cupomAplicado}`
          : 'pagina_vendas';

    const res = await criarOuAtivarAssinantePf({
      nome,
      email,
      phone,
      senha,
      plano: 'trial_7d',
      diasValidade: diasTrial,
      cupomCodigo: cupomAplicado,
      valorRenovacao,
      valorMensalCupom,
      cpf,
      cep,
      endereco,
      cidade,
      uf,
      empregoEmpresa,
      empregoCargo,
      empregoTipo,
      origem: origemCadastro,
      enviarWhatsapp: true,
      appUrl: origin,
      aceiteTermo: {
        ip: (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || request.headers.get('x-real-ip'),
        userAgent: request.headers.get('user-agent'),
      },
    });

    if (utmSource || utmMedium || utmCampaign) {
      await db
        .$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas
           SET utm_source = $1, utm_medium = $2, utm_campaign = $3
           WHERE user_id = $4`,
          utmSource,
          utmMedium,
          utmCampaign,
          res.user.id
        )
        .catch(() => {});
    }

    if (cupomAplicado) {
      await consumirCupomPf(cupomAplicado).catch(() => { });
    }
    if (indicacaoValida) {
      await registrarIndicacaoPf({
        indicadorUserId: indicacaoValida.indicadorUserId,
        indicadorCodigo: indicacaoValida.codigo,
        indicadoUserId: res.user.id,
        indicadoNome: nome,
        indicadoEmail: email,
      }).catch(() => { });
    }

    const token = createSessionToken({
      userId: res.user.id,
      email: res.user.email,
      role: res.user.role,
      empresaIds: res.user.empresaIds,
      whatsappScope: extractWhatsAppScopeFromRoutes(res.user.allowedRoutes, res.user.role),
    });

    const response = NextResponse.json({
      ok: true,
      redirectTo: '/cliente/financas-pessoais',
      validoAte: res.validoAte,
      whatsappEnviado: res.whatsappEnviado,
    });
    response.headers.set('Set-Cookie', sessionCookieHeader(token));
    return response;
  } catch (error) {
    console.error('Erro em POST /api/public/financas-pessoais/cadastro:', error);
    captureError(error);
    return NextResponse.json({ error: 'Não foi possível concluir seu cadastro agora.' }, { status: 500 });
  }
}
