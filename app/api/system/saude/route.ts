import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import { listCampaigns, startCampaignWorker } from '../../../../lib/campaign-manager';
import { bootAllSavedBaileysSessions, sendBaileysLiveMessage } from '../../../../lib/baileys-manager';
import { iniciarWorkerFilaEmail } from '../../../../lib/email-queue';
import { runWhatsAppBackgroundTick } from '../../../../lib/whatsapp-service';
import { coletarSaude } from '../../../../lib/saude-plataforma';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  if (auth.session.role === 'cliente') {
    return NextResponse.json({ error: 'Acesso restrito a consultores e administradores.' }, { status: 403 });
  }

  const dados = await coletarSaude();
  return NextResponse.json(dados);
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  if (auth.session.role === 'cliente') {
    return NextResponse.json({ error: 'Acesso restrito a consultores e administradores.' }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || '');

  if (action === 'rodar_daemon') {
    const booted = await bootAllSavedBaileysSessions().catch(() => []);
    await runWhatsAppBackgroundTick().catch(() => {});
    const camps = await listCampaigns().catch(() => []);
    const ativas = camps.filter(c => c.status === 'em_andamento');
    if (ativas.length > 0) startCampaignWorker();
    iniciarWorkerFilaEmail();
    const saude = await coletarSaude();
    return NextResponse.json({
      ok: true,
      tick: { bootedSessions: booted.length, campanhasAtivas: ativas.length },
      saude,
    });
  }

  if (action === 'enviar_alerta_gestao') {
    const telefoneRaw = String(body?.telefone || '46999048990').replace(/\D/g, '');
    if (telefoneRaw.length < 10) {
      return NextResponse.json({ error: 'Informe um número de WhatsApp válido (com DDD).' }, { status: 400 });
    }
    const telefone = telefoneRaw.startsWith('55') ? telefoneRaw : `55${telefoneRaw}`;
    const saude = await coletarSaude();

    const sessaoAtiva = saude.whatsapp.sessoes.find(s => s.conectada && !s.ownerId.startsWith('consorcio_'));
    if (!sessaoAtiva) {
      return NextResponse.json(
        { error: 'Nenhuma sessão do WhatsApp está conectada no momento para enviar o alerta.' },
        { status: 422 }
      );
    }

    const linhas = [
      `🛡️ *Monitor 24h — Privilege Gestão*`,
      ``,
      `• *Banco PostgreSQL:* ${saude.banco.ok ? `OK (${saude.banco.latencyMs}ms)` : 'ERRO'}`,
      `• *WhatsApp 24h:* ${saude.whatsapp.conectadas}/${saude.whatsapp.totalSessoes} sessão(ões) conectada(s)`,
      `• *Campanhas WhatsApp:* ${saude.filas24h.campanhasAtivas} ativa(s) (${saude.filas24h.campanhasTotalRestante} envios pendentes)`,
      `• *Fila de E-mail 24h:* ${saude.filas24h.emailsPendentes} pendente(s) | ${saude.filas24h.emailsErros} falha(s)`,
      `• *NFS-e com erro:* ${saude.fiscal.nfseComErro}`,
      `• *IA do Léo:* ${saude.ia.alerta ? `⚠️ ${saude.ia.alerta}` : 'OK'}`,
    ];

    if (saude.fiscal.certificadosAlerta.length > 0) {
      linhas.push(``, `⚠️ *Certificados A1 em atenção:*`);
      for (const c of saude.fiscal.certificadosAlerta.slice(0, 5)) {
        linhas.push(`  - ${c.nome}: ${c.vencido ? 'VENCIDO' : `vence em ${c.dias}d (${c.validoAte})`}`);
      }
    } else {
      linhas.push(`• *Certificados A1:* Todos em dia`);
    }

    const res = await sendBaileysLiveMessage(telefone, linhas.join('\n'), undefined, sessaoAtiva.ownerId);
    if (!res?.sent) {
      return NextResponse.json({ error: 'Não foi possível enviar o alerta no WhatsApp.' }, { status: 500 });
    }
    return NextResponse.json({ ok: true, enviadoPara: telefone });
  }

  if (action === 'enviar_alerta_certificados') {
    const { enviarAlertaCertificadosWhatsApp } = await import('@/lib/certificado-alertas');
    const { resolveWhatsAppOwnerId } = await import('@/lib/whatsapp-owner');
    const ownerIdPreferencial = resolveWhatsAppOwnerId(request);
    const resultado = await enviarAlertaCertificadosWhatsApp(body?.telefone, ownerIdPreferencial);
    if (!resultado.ok) {
      return NextResponse.json({ error: resultado.erro || 'Falha ao enviar aviso de certificados.' }, { status: 422 });
    }
    return NextResponse.json({
      ok: true,
      enviadoPara: resultado.enviadoPara,
      quantidade: resultado.quantidade,
    });
  }

  return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
}
