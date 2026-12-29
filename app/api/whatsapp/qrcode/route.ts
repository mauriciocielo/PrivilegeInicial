import { autorizarPainelConsorcio } from '../../../../lib/consorcio-envio-manual';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import {
  getWhatsAppConfig,
  simulateConnectWhatsApp,
} from '@/lib/whatsapp-service';
import {
  getLiveBaileysQR,
  peekBaileysSessionStatus,
  startBaileysSocket,
  disconnectBaileysSocket,
  ensureBaileysConnected,
} from '@/lib/baileys-manager';
import { resolveWhatsAppOwnerId } from '@/lib/whatsapp-owner';
import { resolverContextoClinicaWeb } from '@/lib/financas-pessoais-clinica';

export const dynamic = 'force-dynamic';

async function resolveOwnerParaQr(req: NextRequest, session: { userId: string; role: string; whatsappScope?: string }) {
  const scopeParam = req.nextUrl.searchParams.get('ownerId') || req.headers.get('x-whatsapp-owner') || '';
  if (session.whatsappScope !== 'consorcio' && scopeParam.trim() === 'clinica') {
    const ctx = await resolverContextoClinicaWeb(session.userId).catch(() => null);
    if (ctx?.whatsappOwnerIdSugerido) return ctx.whatsappOwnerIdSugerido;
  }
  return resolveWhatsAppOwnerId(req, session);
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;
  try {
    const ownerId = await resolveOwnerParaQr(req, auth.session);
    if (ownerId.startsWith('consorcio_') && !autorizarPainelConsorcio(req, auth.session, ownerId)) return NextResponse.json({ success: false, error: 'Use a tela de Consórcios com a conta do consultor.' }, { status: 403 });
    const statusOnly = req.nextUrl.searchParams.get('statusOnly') === '1';
    const config = await getWhatsAppConfig(ownerId);
    const peek = peekBaileysSessionStatus(ownerId);

    if (statusOnly) {
      if (peek.status === 'conectado') {
        return NextResponse.json({
          success: true,
          status: 'conectado',
          phone_number: config.phone_number,
          profile_name: config.profile_name,
          ownerId,
        });
      }
      if (config.status === 'conectado') {
        const liveSock = await ensureBaileysConnected(false, ownerId).catch(() => null);
        if (liveSock?.user) {
          return NextResponse.json({
            success: true,
            status: 'conectado',
            phone_number: config.phone_number,
            profile_name: config.profile_name,
            ownerId,
          });
        }
      }
      return NextResponse.json({
        success: true,
        status: peek.status,
        qr_code: peek.status === 'qrcode' ? peek.qr_code : null,
        phone_number: config.phone_number,
        profile_name: config.profile_name,
        ownerId,
      });
    }

    const liveSock = await ensureBaileysConnected(false, ownerId).catch(() => null);
    if (config.status === 'conectado' && liveSock?.user) {
      return NextResponse.json({
        success: true,
        status: 'conectado',
        phone_number: config.phone_number,
        profile_name: config.profile_name,
        ownerId,
      });
    }

    const liveQR = await getLiveBaileysQR(ownerId);
    return NextResponse.json({
      success: true,
      status: liveQR.status,
      qr_code: liveQR.qr_code || config.qr_code,
      ownerId,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;
  try {
    const ownerId = await resolveOwnerParaQr(req, auth.session);
    if (ownerId.startsWith('consorcio_') && !autorizarPainelConsorcio(req, auth.session, ownerId)) return NextResponse.json({ success: false, error: 'Use a tela de Consórcios com a conta do consultor.' }, { status: 403 });
    const body = await req.json().catch(() => ({}));
    const action = body.action || 'generate';

    if (action === 'simulate_connect') {
      const config = await simulateConnectWhatsApp(ownerId);
      return NextResponse.json({ success: true, message: 'WhatsApp conectado em modo teste!', config });
    }

    if (action === 'disconnect') {
      await disconnectBaileysSocket(ownerId);
      return NextResponse.json({ success: true, message: 'WhatsApp desconectado com sucesso' });
    }

    startBaileysSocket(true, ownerId).catch(console.error);
    const liveQR = await getLiveBaileysQR(ownerId);

    return NextResponse.json({
      success: true,
      status: liveQR.status,
      qr_code: liveQR.qr_code,
      ownerId,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
