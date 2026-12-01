import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensurePremiumPlusTables,
  montarAvisoPedidoConcluido,
  prazoSlaPedidoContador,
} from '../../../../lib/financas-pessoais-premium-plus';

export const dynamic = 'force-dynamic';

const STATUS_VALIDOS = ['novo', 'em_andamento', 'concluido', 'cancelado'];

function isAdminRole(role?: string): boolean {
  const r = String(role || '').toLowerCase();
  return r === 'consultor' || r === 'administrador' || r === 'admin' || r === 'superadmin';
}

/**
 * GET /api/financas-pessoais/pedidos-contador
 * Fila de pedidos que os clientes do Léo fizeram para o contador (DAS-MEI, revisão de IRPF).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) {
      return NextResponse.json({ error: 'Acesso restrito a consultores/administradores.' }, { status: 403 });
    }
    await ensurePremiumPlusTables();

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT id, phone, nome, tipo, resumo, status, observacao, responsavel, cliente_avisado,
              prazo_em, created_at, atualizado_em, concluido_em
       FROM financas_pessoais_pedidos_contador
       WHERE status IN ('novo', 'em_andamento') OR created_at >= NOW() - INTERVAL '60 days'
       ORDER BY (status IN ('novo', 'em_andamento')) DESC, COALESCE(prazo_em, created_at) ASC
       LIMIT 300`
    );

    const agora = Date.now();
    const pedidos = rows.map((r) => {
      const criado = new Date(r.created_at);
      const prazo = r.prazo_em ? new Date(r.prazo_em) : prazoSlaPedidoContador(String(r.tipo), criado);
      const aberto = r.status === 'novo' || r.status === 'em_andamento';
      return {
        id: String(r.id),
        phone: String(r.phone || ''),
        nome: String(r.nome || ''),
        tipo: String(r.tipo),
        resumo: String(r.resumo || ''),
        status: String(r.status),
        observacao: String(r.observacao || ''),
        responsavel: r.responsavel ? String(r.responsavel) : '',
        clienteAvisado: Boolean(r.cliente_avisado),
        criadoEm: criado.toISOString(),
        prazoEm: prazo.toISOString(),
        concluidoEm: r.concluido_em ? new Date(r.concluido_em).toISOString() : null,
        atrasado: aberto && prazo.getTime() < agora,
      };
    });

    const abertos = pedidos.filter((p) => p.status === 'novo' || p.status === 'em_andamento');
    const concluidos = pedidos.filter((p) => p.status === 'concluido' && p.concluidoEm);
    const noPrazo = concluidos.filter((p) => new Date(p.concluidoEm as string).getTime() <= new Date(p.prazoEm).getTime());
    return NextResponse.json({
      kpis: {
        abertos: abertos.length,
        atrasados: abertos.filter((p) => p.atrasado).length,
        concluidos60d: concluidos.length,
        noPrazoPct: concluidos.length ? Math.round((noPrazo.length / concluidos.length) * 100) : null,
      },
      pedidos,
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/pedidos-contador:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao listar pedidos do contador.' }, { status: 500 });
  }
}

/**
 * PATCH /api/financas-pessoais/pedidos-contador
 * { id, status?, observacao?, avisarCliente? } — ao concluir, avisa o cliente no WhatsApp (só ele).
 */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (!isAdminRole(auth.session.role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }
    await ensurePremiumPlusTables();

    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
    const status = body?.status !== undefined ? String(body.status) : null;
    if (status !== null && !STATUS_VALIDOS.includes(status)) {
      return NextResponse.json({ error: 'Status inválido.' }, { status: 400 });
    }
    const observacao = body?.observacao !== undefined ? String(body.observacao).slice(0, 1000) : null;

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_pedidos_contador WHERE id = $1 LIMIT 1`,
      id
    );
    const atual = rows[0];
    if (!atual) return NextResponse.json({ error: 'Pedido não encontrado.' }, { status: 404 });

    const responsavel = String(auth.session.email || '').slice(0, 120) || null;
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_pedidos_contador
       SET status = COALESCE($1::text, status),
           observacao = COALESCE($2::text, observacao),
           responsavel = COALESCE($3::text, responsavel),
           atualizado_em = NOW(),
           concluido_em = CASE WHEN $1::text = 'concluido' THEN COALESCE(concluido_em, NOW())
                               WHEN $1::text IS NOT NULL THEN NULL ELSE concluido_em END
       WHERE id = $4`,
      status,
      observacao,
      responsavel,
      id
    );

    // Ao concluir, avisa o próprio cliente do pedido (telefone gravado no pedido, nunca outro)
    let whatsappEnviado = false;
    const concluindoAgora = status === 'concluido' && atual.status !== 'concluido';
    if (concluindoAgora && body?.avisarCliente !== false && atual.phone && !atual.cliente_avisado) {
      try {
        const { encontrarSessaoAdminPorNumero } = await import('../../../../lib/nfse/enviar-whatsapp-nfse');
        const { sendBaileysLiveMessage } = await import('../../../../lib/baileys-manager');
        const { normalizarTelefoneBr } = await import('../../../../lib/financas-pessoais-assinaturas');
        const ownerId = await encontrarSessaoAdminPorNumero();
        const tel = normalizarTelefoneBr(String(atual.phone));
        if (ownerId && tel) {
          const res = await sendBaileysLiveMessage(
            tel,
            montarAvisoPedidoConcluido({
              nome: String(atual.nome || ''),
              tipo: String(atual.tipo),
              observacao: observacao ?? String(atual.observacao || ''),
            }),
            undefined,
            ownerId
          );
          whatsappEnviado = Boolean(res?.sent);
          if (whatsappEnviado) {
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_pedidos_contador SET cliente_avisado = TRUE WHERE id = $1`,
              id
            );
          }
        }
      } catch (err) {
        console.warn('Falha ao avisar cliente sobre pedido concluído:', err);
      }
    }

    return NextResponse.json({ ok: true, whatsappEnviado });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/pedidos-contador:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar pedido.' }, { status: 500 });
  }
}
