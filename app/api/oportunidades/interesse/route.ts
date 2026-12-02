import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { registrarInteresseOportunidade } from '../../../../lib/oportunidades-privilege';

export const dynamic = 'force-dynamic';

/**
 * POST /api/oportunidades/interesse
 * Registra interesse do cliente (PF ou PJ/BPO) em Capital de Giro ou Consórcio Estratégico
 * e notifica imediatamente o WhatsApp comercial da Privilege (46 99980-0010).
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const tipo = body?.tipo === 'consorcio' ? 'consorcio' : 'capital_giro';
    const origem =
      body?.origem === 'pj_bpo' ? 'pj_bpo' : body?.origem === 'pf_whatsapp' ? 'pf_whatsapp' : 'pf_painel';

    const user = await db.user.findUnique({
      where: { id: auth.session.userId },
      select: { name: true, email: true, phone: true },
    });

    const res = await registrarInteresseOportunidade({
      userId: auth.session.userId,
      origem,
      tipo,
      nome: String(body?.nome || user?.name || 'Cliente'),
      email: String(body?.email || user?.email || ''),
      phone: String(body?.phone || user?.phone || ''),
      empresaNome: String(body?.empresaNome || ''),
      valorInteresse: Number(body?.valorInteresse || 0),
      modalidade: String(body?.modalidade || ''),
      motivoGatilho: String(body?.motivoGatilho || ''),
      contextoResumo: String(body?.contextoResumo || ''),
    });

    return NextResponse.json({
      ok: true,
      id: res.id,
      notificadoWhatsApp: res.notificadoWhatsApp,
      whatsappUrl: res.whatsappUrl,
    });
  } catch (error) {
    console.error('Erro em POST /api/oportunidades/interesse:', error);
    captureError(error);
    return NextResponse.json({ error: 'Não foi possível enviar sua solicitação agora.' }, { status: 500 });
  }
}
