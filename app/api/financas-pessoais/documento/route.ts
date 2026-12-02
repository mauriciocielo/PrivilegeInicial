import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { resolverChavesFinancasUsuario } from '../../../../lib/financas-pessoais';
import { ensureFinancasAssessorTables } from '../../../../lib/financas-pessoais-assessor';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/documento?id=...
 * Download autenticado de PDF/imagem salvo no Cofre de Documentos Pessoais.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAssessorTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const id = (new URL(request.url).searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const rows = await db.$queryRawUnsafe<Array<{ arquivo_data: string | null; arquivo_nome: string | null }>>(
      `SELECT arquivo_data, arquivo_nome FROM financas_pessoais_documentos WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
      id,
      allKeys
    );
    const doc = rows[0];
    if (!doc?.arquivo_data) {
      return NextResponse.json({ error: 'Arquivo não encontrado.' }, { status: 404 });
    }

    const match = doc.arquivo_data.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ error: 'Formato de arquivo inválido.' }, { status: 400 });
    }

    const mime = match[1];
    const buf = Buffer.from(match[2], 'base64');
    const nome = (doc.arquivo_nome || 'documento.pdf').replace(/[^\w.\- ()]/g, '_');

    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `attachment; filename="${nome}"`,
        'Cache-Control': 'private, max-age=60',
      },
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/documento:', error);
    return NextResponse.json({ error: 'Erro ao baixar documento.' }, { status: 500 });
  }
}
