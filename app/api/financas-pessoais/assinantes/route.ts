import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  PLANOS_PF,
  calcularDataValidade,
  criarOuAtivarAssinantePf,
  ensureFinancasAssinaturasTable,
  enviarBoasVindasPfWhatsApp,
} from '../../../../lib/financas-pessoais-assinaturas';
import { ensureLeoPremiumDiaTables } from '../../../../lib/leo-premium-dia';
import { VERSAO_TERMO_LEO, ensureAceitesLgpdTable } from '../../../../lib/leo-lgpd';
import { MOTIVOS_CANCELAMENTO, ensureSaidaClienteColumns } from '../../../../lib/leo-saida-cliente';

export const dynamic = 'force-dynamic';

function isAdminRole(role?: string): boolean {
  const r = String(role || '').toLowerCase();
  return r === 'consultor' || r === 'administrador' || r === 'admin' || r === 'superadmin';
}

/**
 * GET /api/financas-pessoais/assinantes
 * Lista todos os assinantes do produto Finanças Pessoais (PF) e KPIs (Ativos, Trial, MRR).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) {
      return NextResponse.json({ error: 'Acesso restrito a consultores/administradores.' }, { status: 403 });
    }

    await ensureFinancasAssinaturasTable();
    await ensureLeoPremiumDiaTables();
    await ensureAceitesLgpdTable();
    await ensureSaidaClienteColumns();

    // Empresas com NFS-e configurada, para vincular o cliente do Léo e emitir notas pelo WhatsApp
    const empresasNfse = await db.empresa.findMany({
      where: { nfseConfig: { isNot: null } },
      select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true },
      orderBy: { razaoSocial: 'asc' },
    });
    const nomeEmpresa = new Map(empresasNfse.map((e) => [e.id, e.nomeFantasia || e.razaoSocial]));

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_assinaturas ORDER BY created_at DESC LIMIT 500`
    );

    // Funil de ativação: lançamentos por cliente e quem mandou mensagem nos últimos 7 dias
    const [lancsPorCliente, ativos7d] = await Promise.all([
      db
        .$queryRawUnsafe<Array<{ owner_key: string; n: number }>>(
          `SELECT owner_key, COUNT(*)::int AS n FROM financas_pessoais_lancamentos
           WHERE owner_key LIKE 'phone:%' GROUP BY owner_key`
        )
        .catch(() => [] as Array<{ owner_key: string; n: number }>),
      db
        .$queryRawUnsafe<Array<{ suf: string }>>(
          `SELECT DISTINCT RIGHT(REGEXP_REPLACE(COALESCE(c.phone, ''), '[^0-9]', '', 'g'), 8) AS suf
           FROM whatsapp_messages m JOIN whatsapp_chats c ON c.id = m.chat_id
           WHERE COALESCE(m.owner_id, 'default') = 'default' AND COALESCE(c.owner_id, 'default') = 'default'
             AND m.from_me = FALSE AND m."timestamp" >= NOW() - INTERVAL '7 days'`
        )
        .catch(() => [] as Array<{ suf: string }>),
    ]);
    const lancsMap = new Map(lancsPorCliente.map((l) => [l.owner_key, Number(l.n || 0)]));
    const ativosSet = new Set(ativos7d.map((a) => String(a.suf)));

    const hoje = new Date().toISOString().slice(0, 10);
    const assinantes = rows.map((r) => {
      const validoAte = String(r.valido_ate || '');
      const statusRaw = String(r.status || 'trial');
      const expirado = (statusRaw === 'trial' || statusRaw === 'ativo') && validoAte && validoAte < hoje;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        nome: String(r.nome),
        email: String(r.email),
        phone: String(r.phone || ''),
        plano: String(r.plano || 'trial_7d'),
        planoNome: PLANOS_PF[String(r.plano)]?.nome || String(r.plano),
        valorMensal: Number(r.valor_mensal || 0),
        status: expirado ? 'expirado' : statusRaw,
        validoAte,
        origem: String(r.origem || 'painel'),
        gateway: String(r.gateway || ''),
        createdAt: r.created_at,
        empresaNfseId: r.empresa_nfse_id ? String(r.empresa_nfse_id) : '',
        empresaNfseNome: r.empresa_nfse_id ? nomeEmpresa.get(String(r.empresa_nfse_id)) || '' : '',
        termoAceito: String(r.termo_versao_aceita || '') === VERSAO_TERMO_LEO,
        termoAceitoEm: r.termo_aceito_em || null,
        perfilCompleto: Number(r.onboarding_etapa || 0) >= 4,
        lancamentos: lancsMap.get(`phone:${String(r.phone || '').replace(/\D/g, '').slice(-8)}`) || 0,
        ativo7d: ativosSet.has(String(r.phone || '').replace(/\D/g, '').slice(-8)),
        npsNota: r.nps_nota !== null && r.nps_nota !== undefined ? Number(r.nps_nota) : null,
        motivoCancelamento: r.motivo_cancelamento ? String(r.motivo_cancelamento) : '',
        motivoCancelamentoTexto: r.motivo_cancelamento_texto ? String(r.motivo_cancelamento_texto) : '',
        cancelamentoSolicitadoEm: r.cancelamento_solicitado_em || null,
        dadosExcluidos: Boolean(r.dados_excluidos_em),
      };
    });

    // Retenção: NPS (0 a 10) e por que os clientes saem
    const notas = assinantes.map((a) => a.npsNota).filter((n): n is number => n !== null);
    const promotores = notas.filter((n) => n >= 9).length;
    const detratores = notas.filter((n) => n <= 6).length;
    const contagemMotivos = new Map<string, number>();
    for (const a of assinantes) {
      if (a.motivoCancelamento) contagemMotivos.set(a.motivoCancelamento, (contagemMotivos.get(a.motivoCancelamento) || 0) + 1);
    }
    const retencao = {
      npsRespostas: notas.length,
      npsMedia: notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
      nps: notas.length ? Math.round(((promotores - detratores) / notas.length) * 100) : null,
      motivos: Array.from(contagemMotivos.entries())
        .map(([codigo, qtd]) => ({ codigo, rotulo: MOTIVOS_CANCELAMENTO[codigo] || (codigo === 'exclusao_lgpd' ? 'Apagou os dados (LGPD)' : codigo), qtd }))
        .sort((x, y) => y.qtd - x.qtd),
      pedidosCancelamento: assinantes
        .filter((a) => a.cancelamentoSolicitadoEm && a.status !== 'cancelado')
        .map((a) => ({ id: a.id, nome: a.nome, phone: a.phone, motivo: MOTIVOS_CANCELAMENTO[a.motivoCancelamento] || a.motivoCancelamento, texto: a.motivoCancelamentoTexto, em: a.cancelamentoSolicitadoEm })),
    };

    const funil = {
      cadastrados: assinantes.length,
      aceitaramTermo: assinantes.filter((a) => a.termoAceito).length,
      perfilCompleto: assinantes.filter((a) => a.perfilCompleto).length,
      primeiroLancamento: assinantes.filter((a) => a.lancamentos > 0).length,
      ativos7d: assinantes.filter((a) => a.ativo7d).length,
    };

    const ativos = assinantes.filter((a) => a.status === 'ativo').length;
    const emTrial = assinantes.filter((a) => a.status === 'trial').length;
    const expirados = assinantes.filter((a) => a.status === 'expirado' || a.status === 'suspenso').length;
    const mrr = Math.round(
      assinantes.filter((a) => a.status === 'ativo').reduce((acc, a) => acc + a.valorMensal, 0) * 100
    ) / 100;

    return NextResponse.json({
      kpis: { total: assinantes.length, ativos, emTrial, expirados, mrr },
      funil,
      retencao,
      assinantes,
      empresasNfse: empresasNfse.map((e) => ({
        id: e.id,
        nome: e.nomeFantasia || e.razaoSocial,
        cnpj: e.cnpj,
      })),
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/assinantes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao listar assinantes PF.' }, { status: 500 });
  }
}

/**
 * POST /api/financas-pessoais/assinantes
 * Cadastro rápido de 1 cliente PF pelo painel + envio automático das credenciais no WhatsApp.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const nome = String(body?.nome || '').trim();
    const email = String(body?.email || '').trim().toLowerCase();
    const phone = String(body?.phone || '').trim();
    const plano = String(body?.plano || 'trial_7d');
    const senha = String(body?.senha || '').trim();
    const enviarWhatsapp = body?.enviarWhatsapp !== false;

    if (!nome || !email || !email.includes('@')) {
      return NextResponse.json({ error: 'Informe nome e um e-mail válido.' }, { status: 400 });
    }

    const origin = new URL(request.url).origin;
    const res = await criarOuAtivarAssinantePf({
      nome,
      email,
      phone,
      senha: senha || undefined,
      plano,
      origem: 'painel_admin',
      enviarWhatsapp,
      appUrl: origin,
    });

    return NextResponse.json({
      ok: true,
      id: res.assinaturaId,
      userId: res.user.id,
      usuarioNovo: res.usuarioNovo,
      senhaGerada: res.senhaGerada,
      validoAte: res.validoAte,
      whatsappEnviado: res.whatsappEnviado,
    });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/assinantes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao cadastrar assinante PF.' }, { status: 500 });
  }
}

/**
 * PATCH /api/financas-pessoais/assinantes
 * Atualiza status, renova validade (+30d / +365d) ou reenvia mensagem de acesso no WhatsApp.
 */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    await ensureFinancasAssinaturasTable();
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    const acao = String(body?.acao || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_assinaturas WHERE id = $1 LIMIT 1`,
      id
    );
    const atual = rows[0];
    if (!atual) return NextResponse.json({ error: 'Assinante não encontrado.' }, { status: 404 });

    if (acao === 'reenviar_whatsapp') {
      const origin = new URL(request.url).origin;
      const ok = await enviarBoasVindasPfWhatsApp({
        nome: String(atual.nome),
        email: String(atual.email),
        phone: String(atual.phone || ''),
        planoNome: PLANOS_PF[String(atual.plano)]?.nome || String(atual.plano),
        validoAte: String(atual.valido_ate || ''),
        appUrl: origin,
      });
      return NextResponse.json({ ok: true, whatsappEnviado: ok });
    }

    // Vincula o cliente do Léo a uma empresa (CNPJ) já cadastrada com NFS-e: ele passa a emitir notas
    // dessa empresa pelo WhatsApp. Só o consultor faz isso (o cliente não pode se vincular sozinho).
    if (acao === 'vincular_empresa') {
      await ensureLeoPremiumDiaTables();
      const empresaId = String(body?.empresaId || '').trim();
      if (!empresaId) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET empresa_nfse_id = NULL, updated_at = NOW() WHERE id = $1`,
          id
        );
        return NextResponse.json({ ok: true, empresaNfseId: '' });
      }
      const empresa = await db.empresa.findUnique({
        where: { id: empresaId },
        select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true, nfseConfig: { select: { id: true } } },
      });
      if (!empresa?.nfseConfig) {
        return NextResponse.json({ error: 'Empresa não encontrada ou sem NFS-e configurada.' }, { status: 400 });
      }
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas SET empresa_nfse_id = $1, updated_at = NOW() WHERE id = $2`,
        empresa.id,
        id
      );

      // Avisa o cliente no WhatsApp com o modelo de pedido de nota
      let whatsappEnviado = false;
      if (body?.avisarCliente !== false && atual.phone) {
        try {
          const { encontrarSessaoAdminPorNumero } = await import('../../../../lib/nfse/enviar-whatsapp-nfse');
          const { sendBaileysLiveMessage } = await import('../../../../lib/baileys-manager');
          const { normalizarTelefoneBr } = await import('../../../../lib/financas-pessoais-assinaturas');
          const ownerId = await encontrarSessaoAdminPorNumero();
          const tel = normalizarTelefoneBr(String(atual.phone));
          if (ownerId && tel) {
            const primeiroNome = String(atual.nome || '').trim().split(/\s+/)[0] || 'Cliente';
            const nomeEmp = empresa.nomeFantasia || empresa.razaoSocial;
            const res = await sendBaileysLiveMessage(
              tel,
              [
                `🧾 *${primeiroNome}, agora você emite as notas da ${nomeEmp} aqui pelo WhatsApp!*`,
                ``,
                `É só me mandar assim (texto ou áudio):`,
                `_Emitir nota_`,
                `_CNPJ ou CPF do cliente: 00.000.000/0001-00_`,
                `_Valor: R$ 1.500,00_`,
                `_Descrição do serviço: Manutenção elétrica_`,
                ``,
                `Eu te mostro a prévia e só emito depois do seu *SIM*. 👍`,
              ].join('\n'),
              undefined,
              ownerId
            );
            whatsappEnviado = Boolean(res?.sent);
          }
        } catch (err) {
          console.warn('Falha ao avisar cliente do vínculo de NFS-e:', err);
        }
      }
      return NextResponse.json({
        ok: true,
        empresaNfseId: empresa.id,
        empresaNfseNome: empresa.nomeFantasia || empresa.razaoSocial,
        whatsappEnviado,
      });
    }

    if (acao === 'renovar_30d' || acao === 'renovar_365d') {
      const dias = acao === 'renovar_365d' ? 365 : 30;
      const planoNovo = acao === 'renovar_365d' ? 'anual' : 'mensal';
      const valorNovo = PLANOS_PF[planoNovo].valorMensal;
      const novaValidade = calcularDataValidade(dias);
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET status = 'ativo', plano = $1, valor_mensal = $2, valido_ate = $3, updated_at = NOW()
         WHERE id = $4`,
        planoNovo,
        valorNovo,
        novaValidade,
        id
      );
      return NextResponse.json({ ok: true, status: 'ativo', validoAte: novaValidade });
    }

    if (body?.status && ['ativo', 'trial', 'suspenso', 'cancelado'].includes(String(body.status))) {
      const novoStatus = String(body.status);
      const motivo = String(body?.motivo || '').trim();
      await ensureSaidaClienteColumns();
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET status = $1, updated_at = NOW(),
             motivo_cancelamento = CASE WHEN $3::text <> '' THEN $3::text ELSE motivo_cancelamento END,
             cancelamento_solicitado_em = CASE WHEN $1 = 'ativo' THEN NULL ELSE cancelamento_solicitado_em END
         WHERE id = $2`,
        novoStatus,
        id,
        (novoStatus === 'cancelado' || novoStatus === 'suspenso') && MOTIVOS_CANCELAMENTO[motivo] ? motivo : ''
      );
      return NextResponse.json({ ok: true, status: String(body.status) });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/assinantes:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar assinante PF.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    await ensureFinancasAssinaturasTable();
    const id = (new URL(request.url).searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_assinaturas WHERE id = $1`, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/assinantes:', error);
    return NextResponse.json({ error: 'Erro ao excluir assinante.' }, { status: 500 });
  }
}
