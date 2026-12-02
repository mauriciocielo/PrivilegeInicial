import { NextResponse } from 'next/server';
import db from '../../../../../lib/prisma';
import { requireAuth } from '../../../../../lib/api-auth';
import { captureError } from '../../../../../lib/sentry-helper';
import { registrarAuditoriaEscritorio } from '../../../../../lib/escritorio-recursos';

/**
 * Libera ou bloqueia a emissão de NFS-e sem tomador (consumidor não identificado) para uma empresa.
 * Fica fora do PUT de nfse-config de propósito: lá o consultor e o escritório terceiro também
 * gravam, e esta liberação é decisão só do administrador.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') {
      return NextResponse.json({ error: 'Só o administrador pode liberar a emissão sem tomador.' }, { status: 403 });
    }
    const { id: empresaId } = await params;

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (typeof body.permitir !== 'boolean') {
      return NextResponse.json({ error: 'Informe se a emissão sem tomador fica liberada.' }, { status: 400 });
    }
    const permitirSemTomador = body.permitir;

    const alterado = await db.nfseConfig.updateMany({ where: { empresaId }, data: { permitirSemTomador } });
    if (alterado.count === 0) {
      return NextResponse.json({ error: 'Configure o Emissor Nacional desta empresa primeiro.' }, { status: 404 });
    }

    const empresa = await db.empresa.findUnique({ where: { id: empresaId }, select: { razaoSocial: true } });
    await registrarAuditoriaEscritorio({
      userId: auth.session.userId,
      acao: permitirSemTomador ? 'nfse_sem_tomador_liberada' : 'nfse_sem_tomador_bloqueada',
      empresaId,
      empresaNome: empresa?.razaoSocial ?? null,
      detalhes: permitirSemTomador
        ? 'Liberou a emissão de NFS-e sem tomador (consumidor não identificado).'
        : 'Bloqueou a emissão de NFS-e sem tomador.',
    });

    return NextResponse.json({ permitirSemTomador });
  } catch (error) {
    console.error('Erro em PUT nfse-sem-tomador:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar a liberação.' }, { status: 500 });
  }
}
