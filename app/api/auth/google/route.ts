import { NextResponse } from 'next/server';
import { OAuth2Client } from 'google-auth-library';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth-hash';
import { checkRateLimit, getClientKey } from '../../../../lib/rate-limit';
import { captureError } from '../../../../lib/sentry-helper';
import { TIPO_EMPRESA_SO_EMISSOR } from '../../../../lib/nfse/emissor';
import { createSessionToken, createTwoFactorPendingToken, extractWhatsAppScopeFromRoutes, sessionCookieHeader } from '../../../../lib/session';
import {
  PRECO_ANUAL_TOTAL_PF,
  consumirCupomPf,
  criarOuAtivarAssinantePf,
  registrarIndicacaoPf,
  validarCodigoIndicacaoPf,
  validarCupomPf,
} from '../../../../lib/financas-pessoais-assinaturas';

const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const client = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

const cleanCnpj = (val: string) => String(val || '').replace(/\D/g, '');

export async function POST(request: Request) {
  try {
    if (!client || !GOOGLE_CLIENT_ID) {
      return NextResponse.json(
        { error: 'Login com Google não está configurado no servidor (GOOGLE_CLIENT_ID ausente).' },
        { status: 501 }
      );
    }

    const rate = checkRateLimit(`auth-google:${getClientKey(request)}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Muitas tentativas. Tente novamente em ${Math.ceil(rate.retryAfterSeconds / 60)} minuto(s).` },
        { status: 429 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { credential, cnpj, autoCreatePf, cupom, codigoIndicacao, phone } = body || {};
    if (!credential) {
      return NextResponse.json({ error: 'Credencial do Google ausente.' }, { status: 400 });
    }

    // Verifica a assinatura do token direto com o Google — é o único jeito seguro de
    // confiar no e-mail. Decodificar o JWT sem validar (como era feito antes, só no
    // navegador) permite forjar login como qualquer usuário do sistema.
    let payload;
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
      payload = ticket.getPayload();
    } catch {
      return NextResponse.json({ error: 'Token do Google inválido ou expirado.' }, { status: 401 });
    }

    if (!payload || !payload.email || !payload.email_verified) {
      return NextResponse.json({ error: 'Não foi possível verificar o e-mail da conta Google.' }, { status: 401 });
    }

    const email = payload.email.toLowerCase();
    const name = payload.name || email;
    const picture = payload.picture || null;

    let user = await db.user.findFirst({ where: { email } });

    const ehUsuarioPfExistente = Boolean(
      user &&
        Array.isArray(user.allowedRoutes) &&
        user.allowedRoutes.some((r) => r.includes('financas-pessoais') || r.includes('dashboard3'))
    );

    // Cadastro ou login 1-clique com Google na página /financas-pessoais
    if (autoCreatePf && (!user || !ehUsuarioPfExistente)) {
      let cupomAplicado = '';
      let valorRenovacao = PRECO_ANUAL_TOTAL_PF;
      let valorMensalCupom: number | undefined;
      let diasTrial = 7;

      if (cupom) {
        const checkCup = await validarCupomPf(String(cupom), PRECO_ANUAL_TOTAL_PF);
        if (checkCup.valido) {
          cupomAplicado = checkCup.codigo || '';
          valorRenovacao = checkCup.valorFinal;
          if (checkCup.aplicaEm !== 'anual') valorMensalCupom = checkCup.valorMensalFinal;
          diasTrial += checkCup.diasTrialExtra;
        }
      }

      let indicacaoValida: { indicadorUserId: string; codigo: string } | null = null;
      if (codigoIndicacao) {
        const checkInd = await validarCodigoIndicacaoPf(String(codigoIndicacao));
        if (checkInd.valido && checkInd.indicadorUserId && checkInd.codigo && checkInd.indicadorEmail !== email) {
          indicacaoValida = { indicadorUserId: checkInd.indicadorUserId, codigo: checkInd.codigo };
          diasTrial += checkInd.diasBonusIndicado;
        }
      }

      const resPf = await criarOuAtivarAssinantePf({
        nome: name,
        email,
        phone: String(phone || ''),
        plano: 'trial_7d',
        diasValidade: diasTrial,
        cupomCodigo: cupomAplicado,
        valorRenovacao,
        valorMensalCupom,
        origem: indicacaoValida ? `google_indicacao:${indicacaoValida.codigo}` : 'google_pagina_vendas',
        enviarWhatsapp: Boolean(phone),
        appUrl: new URL(request.url).origin,
      });

      if (cupomAplicado) await consumirCupomPf(cupomAplicado).catch(() => {});
      if (indicacaoValida) {
        await registrarIndicacaoPf({
          indicadorUserId: indicacaoValida.indicadorUserId,
          indicadorCodigo: indicacaoValida.codigo,
          indicadoUserId: resPf.user.id,
          indicadoNome: name,
          indicadoEmail: email,
        }).catch(() => {});
      }

      user = await db.user.update({
        where: { id: resPf.user.id },
        data: { avatarData: picture || resPf.user.avatarData },
      });
    }

    const ehPfFinal = Boolean(
      user &&
        Array.isArray(user.allowedRoutes) &&
        user.allowedRoutes.some((r) => r.includes('financas-pessoais') || r.includes('dashboard3'))
    );
    const needsEmpresa = !ehPfFinal && (!user || user.empresaIds.length === 0);

    if (needsEmpresa) {
      if (!cnpj) {
        // Primeiro acesso (ou conta sem empresa vinculada) — pede o CNPJ antes de criar/vincular.
        return NextResponse.json({ requiresCnpj: true, email, name, picture });
      }

      const cnpjDigits = cleanCnpj(cnpj);
      // Emissor por procuração não é cliente: ninguém entra no sistema vinculando-se a ele.
      const empresas = await db.empresa.findMany({ where: { tipo: { not: TIPO_EMPRESA_SO_EMISSOR } }, select: { id: true, cnpj: true, email: true } });
      const empresa = empresas.find(e => cleanCnpj(e.cnpj) === cnpjDigits);
      if (!empresa) {
        return NextResponse.json({ error: 'Nenhuma empresa encontrada com este CNPJ.' }, { status: 404 });
      }
      // Segurança: o CNPJ é público; só vincula automaticamente se o e-mail Google
      // bater com o e-mail cadastrado na própria empresa. Caso contrário, o vínculo
      // precisa ser feito pelo escritório em Cadastros -> Usuários.
      if (!empresa.email || empresa.email.trim().toLowerCase() !== email) {
        return NextResponse.json(
          { error: 'Este e-mail Google não corresponde ao e-mail cadastrado da empresa. Solicite a liberação do acesso ao escritório.' },
          { status: 403 }
        );
      }

      if (!user) {
        user = await db.user.create({
          data: {
            name,
            email,
            // Login desta conta é só via Google — senha aleatória com hash, nunca usada/exibida.
            password: hashPassword(crypto.randomUUID()),
            role: 'cliente',
            empresaIds: [empresa.id],
            avatarData: picture,
          }
        });
      } else {
        user = await db.user.update({
          where: { id: user.id },
          data: { empresaIds: Array.from(new Set([...user.empresaIds, empresa.id])) }
        });
      }
    }

    if (!user) {
      return NextResponse.json({ error: 'Não foi possível localizar ou criar o usuário.' }, { status: 500 });
    }

    const token = createSessionToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      empresaIds: user.empresaIds,
      whatsappScope: extractWhatsAppScopeFromRoutes(user.allowedRoutes, user.role),
    });

    const { password: _password, twoFactorSecret: _tfs, twoFactorBackupCodes: _tfbc, ...userWithoutPassword } = user;

    if (user.twoFactorEnabled) {
      const twoFactorToken = createTwoFactorPendingToken(user.id);
      const response = NextResponse.json({ 
        requiresTwoFactor: true, 
        twoFactorToken,
        user: userWithoutPassword
      });
      response.headers.set('Set-Cookie', sessionCookieHeader(token));
      return response;
    }

    const response = NextResponse.json({ success: true, user: userWithoutPassword });
    response.headers.set('Set-Cookie', sessionCookieHeader(token));
    return response;
  } catch (error) {
    console.error('Erro na autenticação Google:', error);
    captureError(error);
    return NextResponse.json({ error: 'Falha ao processar o login com Google.' }, { status: 500 });
  }
}
