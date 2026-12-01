import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { resolverChavesFinancasUsuario } from '../../../../lib/financas-pessoais';
import {
  detectarIntencaoConcierge,
  ensureConciergeTables,
  executarAcaoRapidaConcierge,
  executarConciergeWhatsApp,
  gerarPdfPlanoConcierge,
  type AcaoRapidaConcierge,
  type PlanoConciergeSalvo,
  type TipoConcierge,
} from '../../../../lib/financas-pessoais-concierge';

export const dynamic = 'force-dynamic';

function mapPlanoRow(r: any): PlanoConciergeSalvo {
  return {
    id: String(r.id),
    ownerKey: String(r.owner_key),
    tipo: (r.tipo as TipoConcierge) || 'dia_a_dia',
    titulo: String(r.titulo || ''),
    pergunta: String(r.pergunta || ''),
    respostaTexto: String(r.resposta_texto || ''),
    valorTotal: Number(r.valor_total || 0),
    itens: JSON.parse(String(r.itens_json || '[]')),
    listaCompras: JSON.parse(String(r.lista_compras_json || '[]')),
    links: JSON.parse(String(r.links_json || '[]')),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at || ''),
  };
}

/**
 * GET /api/financas-pessoais/concierge
 * Lista os últimos planos/pesquisas do Concierge 360° ou baixa um plano em PDF (?pdfId=...).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureConciergeTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const pdfId = (url.searchParams.get('pdfId') || '').trim();

    if (pdfId) {
      const rows = await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_concierge_planos
         WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        pdfId,
        allKeys
      );
      if (!rows[0]) {
        return NextResponse.json({ error: 'Plano não encontrado.' }, { status: 404 });
      }
      const plano = mapPlanoRow(rows[0]);
      const pdfB64 = await gerarPdfPlanoConcierge(plano);
      const bytes = Buffer.from(pdfB64, 'base64');
      const slug =
        plano.titulo
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_|_$/g, '')
          .slice(0, 40) || 'Plano_Concierge';
      return new NextResponse(bytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${slug}.pdf"`,
        },
      });
    }

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_concierge_planos
       WHERE owner_key = ANY($1::text[])
       ORDER BY created_at DESC
       LIMIT 20`,
      allKeys
    );

    return NextResponse.json({
      planos: rows.map(mapPlanoRow),
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/concierge:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar pesquisas do Concierge.' }, { status: 500 });
  }
}

/**
 * POST /api/financas-pessoais/concierge
 * - { pergunta }: executa nova pesquisa no Modo Concierge 360° cruzando com o bolso real.
 * - { planoId, acao }: executa ação rápida ('salvar_sonho' | 'lancar_contas_pagar' | 'salvar_lista_compras').
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureConciergeTables();
    const { primaryKey, allKeys, phone } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));

    if (typeof body?.planoId === 'string' && typeof body?.acao === 'string') {
      const acao = body.acao as AcaoRapidaConcierge;
      if (!['salvar_sonho', 'lancar_contas_pagar', 'salvar_lista_compras'].includes(acao)) {
        return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
      }
      const rows = await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_concierge_planos
         WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        body.planoId.trim(),
        allKeys
      );
      if (!rows[0]) {
        return NextResponse.json({ error: 'Plano não encontrado.' }, { status: 404 });
      }
      const plano = mapPlanoRow(rows[0]);
      const resAcao = await executarAcaoRapidaConcierge({
        ownerKey: primaryKey,
        cleanPhone: phone || '',
        acao,
        plano,
      });
      return NextResponse.json({ ok: true, mensagem: resAcao.texto });
    }

    const pergunta = typeof body?.pergunta === 'string' ? body.pergunta.trim() : '';
    if (pergunta.length < 5) {
      return NextResponse.json({ error: 'Descreva o que você deseja pesquisar ou planejar.' }, { status: 400 });
    }

    const tipo = detectarIntencaoConcierge(pergunta) || 'dia_a_dia';
    const { mensagem, plano } = await executarConciergeWhatsApp({
      ownerKey: primaryKey,
      ownerKeys: allKeys,
      tipo,
      pergunta,
    });

    return NextResponse.json({ ok: true, mensagem, plano });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/concierge:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao executar pesquisa do Concierge.' }, { status: 500 });
  }
}
