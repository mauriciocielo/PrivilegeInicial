import { NextResponse } from 'next/server';
import db from '../../../lib/prisma';
import { requireAuth } from '../../../lib/api-auth';
import { captureError } from '../../../lib/sentry-helper';
import {
  emailConfigurado,
  enviarTesteParaGestao,
  ensureAvisosTables,
  lerConfigAvisos,
  normalizarConfig,
  salvarConfigAvisos,
} from '../../../lib/avisos-automaticos';
import { numeroGestao } from '../../../lib/saude-plataforma';

export const dynamic = 'force-dynamic';

/** GET: configuração atual e os últimos envios. Só administrador. */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') return NextResponse.json({ error: 'Apenas administradores.' }, { status: 403 });
    await ensureAvisosTables();
    const [config, envios] = await Promise.all([
      lerConfigAvisos(),
      db.$queryRawUnsafe<any[]>(
        `SELECT empresa_nome, tipo, canal, destino, ok, erro, teste, created_at FROM avisos_envios ORDER BY created_at DESC LIMIT 40`
      ),
    ]);
    return NextResponse.json({
      config,
      emailConfigurado: emailConfigurado(),
      numeroGestao: numeroGestao(),
      envios: envios.map((e) => ({
        empresa: String(e.empresa_nome || ''),
        tipo: String(e.tipo),
        canal: String(e.canal),
        destino: String(e.destino || ''),
        ok: Boolean(e.ok),
        erro: e.erro ? String(e.erro) : null,
        teste: Boolean(e.teste),
        em: new Date(e.created_at).toISOString(),
      })),
    });
  } catch (error) {
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar os avisos automáticos.' }, { status: 500 });
  }
}

/** PUT: salva a configuração. */
export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') return NextResponse.json({ error: 'Apenas administradores.' }, { status: 403 });
    const body = await request.json().catch(() => ({}));
    const cfg = normalizarConfig(body?.config);
    if (cfg.ativo && cfg.modo === 'piloto' && cfg.empresasPiloto.length === 0) {
      return NextResponse.json({ error: 'No modo piloto, escolha pelo menos uma empresa antes de ligar.' }, { status: 400 });
    }
    if (cfg.ativo && cfg.canal !== 'whatsapp' && !emailConfigurado()) {
      return NextResponse.json(
        { error: 'O e-mail ainda não está configurado no servidor (SMTP_HOST, SMTP_USER e SMTP_PASS). Use só WhatsApp por enquanto.' },
        { status: 400 }
      );
    }
    const salva = await salvarConfigAvisos(cfg, auth.session.email);
    return NextResponse.json({ ok: true, config: salva });
  } catch (error) {
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar os avisos automáticos.' }, { status: 500 });
  }
}

/** POST { acao: 'teste', empresaId }: manda os avisos daquela empresa só para o WhatsApp da gestão. */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') return NextResponse.json({ error: 'Apenas administradores.' }, { status: 403 });
    const body = await request.json().catch(() => ({}));
    if (body?.acao !== 'teste' || !body?.empresaId) return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
    const r = await enviarTesteParaGestao(String(body.empresaId));
    if (!r.ok) return NextResponse.json({ error: r.erro || 'Falha ao enviar o teste.' }, { status: 422 });
    return NextResponse.json({ ok: true, mensagens: r.mensagens });
  } catch (error) {
    captureError(error);
    return NextResponse.json({ error: 'Erro ao enviar o teste.' }, { status: 500 });
  }
}
