import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { ensureConsorcioTables } from '../../../../lib/consorcio-service';
import { MENSAGEM_PADRAO_BOLETO_CONSORCIO, ownerIdWhatsAppConsorcio, somenteDigitos } from '../../../../lib/consorcio-utils';
import { listarSessoesBaileysAtivas, sendBaileysLiveMessage } from '../../../../lib/baileys-manager';

export const dynamic = 'force-dynamic';

/**
 * GET /api/consorcio/perfil-usuario?userId=...
 * Lista perfis comerciais de usuários de Consórcio (consorciadora vinculada, papel vendedor/gestor, gestor vinculado).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador' && auth.session.role !== 'consultor') {
      return NextResponse.json({ error: 'Acesso restrito a administradores e consultores.' }, { status: 403 });
    }

    await ensureConsorcioTables();
    const { searchParams } = new URL(request.url);
    const userId = String(searchParams.get('userId') || '').trim();

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT dono_user_id, nome_assessoria, consorciadora_nome, papel_usuario, gestor_user_id
         FROM consorcio_config
        ORDER BY updated_at DESC`
    );

    const perfis = (Array.isArray(rows) ? rows : []).map((r) => ({
      userId: String(r.dono_user_id || ''),
      nomeAssessoria: String(r.nome_assessoria || ''),
      consorciadoraNome: String(r.consorciadora_nome || ''),
      papelUsuario: String(r.papel_usuario || 'vendedor') === 'gestor' ? 'gestor' : 'vendedor',
      gestorUserId: String(r.gestor_user_id || ''),
    }));

    const perfil = userId ? perfis.find((p) => p.userId === userId) || null : null;
    const vendedoresVinculados =
      userId && perfil?.papelUsuario === 'gestor'
        ? perfis.filter((p) => p.gestorUserId === userId).map((p) => p.userId)
        : [];

    return NextResponse.json({
      ok: true,
      perfil,
      vendedoresVinculados,
      perfis,
    });
  } catch (error) {
    console.error('Erro em GET /api/consorcio/perfil-usuario:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao consultar perfil comercial de consórcio.' }, { status: 500 });
  }
}

/**
 * POST /api/consorcio/perfil-usuario
 * Vincula um usuário comercializado à sua Consorciadora, define papel (vendedor | gestor)
 * e configura vínculo com o Gestor (ou lista de vendedores gerenciados pelo Gestor).
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador' && auth.session.role !== 'consultor') {
      return NextResponse.json({ error: 'Apenas administradores ou consultores podem configurar licenças de consórcio.' }, { status: 403 });
    }

    await ensureConsorcioTables();
    const body = await request.json().catch(() => ({}));
    const userId = String(body?.userId || '').trim();
    const emailRaw = String(body?.email || '').trim().toLowerCase();

    const user = userId
      ? await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } })
      : emailRaw
        ? await db.user.findFirst({ where: { email: emailRaw }, select: { id: true, name: true, email: true } })
        : null;

    if (!user) {
      return NextResponse.json({ error: 'Usuário não encontrado.' }, { status: 404 });
    }

    const consorciadoraNome = String(body?.consorciadoraNome || '').trim();
    const papelUsuario = String(body?.papelUsuario || 'vendedor') === 'gestor' ? 'gestor' : 'vendedor';
    const gestorUserId = papelUsuario === 'vendedor' ? String(body?.gestorUserId || '').trim() : '';
    const nomeAssessoria =
      String(body?.nomeAssessoria || '').trim() ||
      (consorciadoraNome ? `${user.name} · ${consorciadoraNome}` : user.name || 'Minha Carteira de Consórcios');

    await db.$executeRawUnsafe(
      `INSERT INTO consorcio_config
        (dono_user_id, nome_assessoria, consorciadora_nome, papel_usuario, gestor_user_id, administradoras, nome_assistente, mensagem_padrao_boleto, updated_at)
       VALUES ($1,$2,$3,$4,$5,$3,'Zoe',$6,NOW())
       ON CONFLICT (dono_user_id) DO UPDATE SET
        consorciadora_nome = EXCLUDED.consorciadora_nome,
        papel_usuario = EXCLUDED.papel_usuario,
        gestor_user_id = EXCLUDED.gestor_user_id,
        administradoras = CASE WHEN consorcio_config.administradoras = '' THEN EXCLUDED.consorciadora_nome ELSE consorcio_config.administradoras END,
        updated_at = NOW()`,
      user.id,
      nomeAssessoria,
      consorciadoraNome,
      papelUsuario,
      gestorUserId,
      MENSAGEM_PADRAO_BOLETO_CONSORCIO
    );

    // Se o usuário é Gestor e recebeu lista de vendedores vinculados, atualiza o gestor_user_id desses vendedores
    if (papelUsuario === 'gestor' && Array.isArray(body?.vendedoresVinculadosIds)) {
      const novosIds = (body.vendedoresVinculadosIds as string[])
        .map((x) => String(x || '').trim())
        .filter((x) => x && x !== user.id);

      // Remove vínculo anterior deste gestor de quem saiu da lista
      await db.$executeRawUnsafe(
        `UPDATE consorcio_config SET gestor_user_id = '', updated_at = NOW() WHERE gestor_user_id = $1`,
        user.id
      );

      // Vincula cada vendedor selecionado a este gestor (e herda consorciadora se ainda vazia)
      for (const vendId of novosIds) {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_config
            (dono_user_id, nome_assessoria, consorciadora_nome, papel_usuario, gestor_user_id, administradoras, nome_assistente, mensagem_padrao_boleto, updated_at)
           VALUES ($1,$2,$3,'vendedor',$4,$3,'Zoe',$5,NOW())
           ON CONFLICT (dono_user_id) DO UPDATE SET
            gestor_user_id = EXCLUDED.gestor_user_id,
            consorciadora_nome = CASE WHEN consorcio_config.consorciadora_nome = '' THEN EXCLUDED.consorciadora_nome ELSE consorcio_config.consorciadora_nome END,
            updated_at = NOW()`,
          vendId,
          consorciadoraNome ? `Consórcios · ${consorciadoraNome}` : 'Minha Carteira de Consórcios',
          consorciadoraNome,
          user.id,
          MENSAGEM_PADRAO_BOLETO_CONSORCIO
        );
      }
    }

    let whatsappEnviado = false;
    let emailEnviado = false;

    if (body?.enviarBoasVindas === true) {
      const originUrl = (() => {
        const envUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
        if (envUrl) return `${envUrl}/login`;
        try {
          const u = new URL(request.url);
          if (!u.hostname.includes('localhost')) return `${u.origin}/login`;
        } catch {
          // ignore
        }
        return 'https://app.privilegecontabilidade.cnt.br/login';
      })();

      const primeiroNome = (user.name || 'Consultor').trim().split(/\s+/)[0];
      const senhaPlana = String(body?.senhaPlana || '').trim();
      const telLimpo = somenteDigitos(String(body?.phone || ''));

      const msgBoasVindas =
        `Olá, *${primeiroNome}*! Seja bem-vindo(a) ao seu painel exclusivo de *Consórcios${consorciadoraNome ? ` · ${consorciadoraNome}` : ''}*! 🎉\n\n` +
        `Seu acesso já está liberado:\n` +
        `🔗 *Link:* ${originUrl}\n` +
        `👤 *Login:* ${user.email}\n` +
        (senhaPlana ? `🔑 *Senha:* ${senhaPlana}\n` : '') +
        `\nPor lá você já pode:\n` +
        `• Disparar boletos em lote nos grupos do WhatsApp\n` +
        `• Conectar seu WhatsApp com a Assistente Virtual (Zoe) 24h\n` +
        `• Cadastrar suas cartas básicas, promoções e simular vendas\n` +
        `• Agendar reuniões no Google Meet e acompanhar assembleias\n\n` +
        `_Dica: após entrar, acesse WhatsApp & Rotina para conectar seu WhatsApp e personalizar o nome da assistente e as cores do painel._`;

      if (telLimpo.length >= 10) {
        const destinoWa = telLimpo.startsWith('55') ? telLimpo : `55${telLimpo}`;
        const sessoes = listarSessoesBaileysAtivas();
        const ownerCons = ownerIdWhatsAppConsorcio(auth.session.userId);
        const ownerWa = sessoes.some((s) => s.ownerId === ownerCons && s.connected) ? ownerCons : 'default';
        const envWa = await sendBaileysLiveMessage(destinoWa, msgBoasVindas, undefined, ownerWa).catch(() => null);
        whatsappEnviado = Boolean(envWa?.sent || envWa?.queued);
      }

      if (user.email && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        try {
          const nodemailer = (await import('nodemailer')).default;
          const porta = Number(process.env.SMTP_PORT) || 465;
          const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: porta,
            secure: porta === 465,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
          });
          const html = msgBoasVindas
            .split('\n')
            .map((l) =>
              l
                .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)
                .replace(/\*([^*]+)\*/g, '<b>$1</b>')
                .replace(/_([^_]+)_/g, '<i>$1</i>')
            )
            .join('<br>');
          await transporter.sendMail({
            from: `Privilege Consórcios <${process.env.SMTP_USER}>`,
            to: user.email,
            subject: `Bem-vindo(a) ao seu Painel de Consórcios${consorciadoraNome ? ` (${consorciadoraNome})` : ''}`,
            text: msgBoasVindas.replace(/[*_]/g, ''),
            html,
          });
          emailEnviado = true;
        } catch (err) {
          console.warn('[Consorcio] Erro ao enviar e-mail de boas-vindas:', err);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      userId: user.id,
      consorciadoraNome,
      papelUsuario,
      gestorUserId,
      boasVindas: body?.enviarBoasVindas === true ? { whatsappEnviado, emailEnviado } : undefined,
    });
  } catch (error) {
    console.error('Erro em POST /api/consorcio/perfil-usuario:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar perfil comercial de consórcio.' }, { status: 500 });
  }
}
