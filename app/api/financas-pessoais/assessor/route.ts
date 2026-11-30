import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { resolverChavesFinancasUsuario } from '../../../../lib/financas-pessoais';
import {
  criarEventoGoogleCalendarUsuario,
  ensureFinancasAssessorTables,
  obterGoogleCalendarAccessToken,
} from '../../../../lib/financas-pessoais-assessor';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/assessor
 * Retorna Lembretes/Agenda, Cofre de Documentos, Lista de Compras e status do Google Agenda do usuário.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAssessorTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);

    const [lembsRaw, docsRaw, comprasRaw, gToken] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_lembretes WHERE owner_key = ANY($1::text[]) ORDER BY concluido ASC, data_hora_iso ASC LIMIT 120`,
        allKeys
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT id, pasta, titulo, arquivo_nome, (arquivo_data IS NOT NULL) AS tem_arquivo, created_at
         FROM financas_pessoais_documentos
         WHERE owner_key = ANY($1::text[])
         ORDER BY created_at DESC LIMIT 150`,
        allKeys
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_lista_compras WHERE owner_key = ANY($1::text[]) ORDER BY concluido ASC, created_at DESC LIMIT 150`,
        allKeys
      ),
      obterGoogleCalendarAccessToken(auth.session.userId),
    ]);

    return NextResponse.json({
      googleCalendarConnected: Boolean(gToken),
      googleClientId: (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim(),
      lembretes: lembsRaw.map((l) => ({
        id: String(l.id),
        titulo: String(l.titulo),
        dataHoraIso: String(l.data_hora_iso),
        recorrencia: String(l.recorrencia || 'nenhuma'),
        enviado: Boolean(l.enviado),
        concluido: Boolean(l.concluido),
        googleEventId: l.google_event_id ? String(l.google_event_id) : null,
      })),
      documentos: docsRaw.map((d) => ({
        id: String(d.id),
        pasta: String(d.pasta || 'Pessoais'),
        titulo: String(d.titulo),
        arquivoNome: String(d.arquivo_nome || ''),
        temArquivo: Boolean(d.tem_arquivo),
        createdAt: d.created_at,
      })),
      listaCompras: comprasRaw.map((c) => ({
        id: String(c.id),
        listaNome: String(c.lista_nome || 'Mercado'),
        item: String(c.item),
        concluido: Boolean(c.concluido),
      })),
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/assessor:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar dados do Assessor Pessoal.' }, { status: 500 });
  }
}

/**
 * POST /api/financas-pessoais/assessor
 * Cadastra recurso: 'lembrete' | 'documento' | 'compra'.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAssessorTables();
    const { primaryKey, phone } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const recurso = String(body?.recurso || '');
    const id = crypto.randomUUID();

    if (recurso === 'lembrete') {
      const titulo = String(body?.titulo || '').trim().slice(0, 140);
      const dataHoraIso = String(body?.dataHoraIso || '').trim().slice(0, 16);
      const recorrencia = ['diaria', 'semanal', 'mensal'].includes(String(body?.recorrencia))
        ? String(body.recorrencia)
        : 'nenhuma';
      const sincronizarGoogle = body?.sincronizarGoogle !== false;

      if (!titulo || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(dataHoraIso)) {
        return NextResponse.json({ error: 'Informe o título e a data/hora do lembrete.' }, { status: 400 });
      }

      const googleEventId = sincronizarGoogle
        ? await criarEventoGoogleCalendarUsuario({ userId: auth.session.userId, titulo, dataHoraIso })
        : null;

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lembretes
          (id, owner_key, user_id, phone, titulo, data_hora_iso, recorrencia, enviado, concluido, google_event_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, FALSE, $8, NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        phone || '',
        titulo,
        dataHoraIso,
        recorrencia,
        googleEventId
      );

      return NextResponse.json({ ok: true, id, sincronizadoGoogle: Boolean(googleEventId) });
    }

    if (recurso === 'documento') {
      const pasta = String(body?.pasta || 'Pessoais').trim().slice(0, 40);
      const titulo = String(body?.titulo || '').trim().slice(0, 120);
      const arquivoNome = String(body?.arquivoNome || '').trim().slice(0, 140);
      const arquivoData =
        typeof body?.arquivoData === 'string' &&
        body.arquivoData.startsWith('data:') &&
        body.arquivoData.length <= 4.5 * 1024 * 1024
          ? body.arquivoData
          : null;

      if (!titulo) return NextResponse.json({ error: 'Informe o título do documento.' }, { status: 400 });

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_documentos (id, owner_key, pasta, titulo, arquivo_nome, arquivo_data, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        id,
        primaryKey,
        pasta,
        titulo,
        arquivoNome || `${titulo}.pdf`,
        arquivoData
      );
      return NextResponse.json({ ok: true, id });
    }

    if (recurso === 'compra') {
      const item = String(body?.item || '').trim().slice(0, 120);
      const listaNome = String(body?.listaNome || 'Mercado').trim().slice(0, 40);
      if (!item) return NextResponse.json({ error: 'Informe o item da lista.' }, { status: 400 });

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lista_compras (id, owner_key, lista_nome, item, concluido, created_at)
         VALUES ($1, $2, $3, $4, FALSE, NOW())`,
        id,
        primaryKey,
        listaNome,
        item
      );
      return NextResponse.json({ ok: true, id });
    }

    return NextResponse.json({ error: 'Recurso inválido.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/assessor:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar item.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAssessorTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const recurso = String(body?.recurso || '');
    const id = String(body?.id || '').trim();

    if (recurso === 'lembrete' && id) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_lembretes SET concluido = $1 WHERE id = $2 AND owner_key = ANY($3::text[])`,
        Boolean(body?.concluido),
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (recurso === 'compra' && id) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_lista_compras SET concluido = $1 WHERE id = $2 AND owner_key = ANY($3::text[])`,
        Boolean(body?.concluido),
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (recurso === 'limpar_compras_concluidas') {
      await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_lista_compras WHERE owner_key = ANY($1::text[]) AND concluido = TRUE`,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/assessor:', error);
    return NextResponse.json({ error: 'Erro ao atualizar item.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAssessorTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const recurso = (url.searchParams.get('recurso') || '').trim();
    const id = (url.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const tabela =
      recurso === 'lembrete'
        ? 'financas_pessoais_lembretes'
        : recurso === 'documento'
        ? 'financas_pessoais_documentos'
        : recurso === 'compra'
        ? 'financas_pessoais_lista_compras'
        : null;
    if (!tabela) return NextResponse.json({ error: 'Recurso inválido.' }, { status: 400 });

    await db.$executeRawUnsafe(`DELETE FROM ${tabela} WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/assessor:', error);
    return NextResponse.json({ error: 'Erro ao excluir item.' }, { status: 500 });
  }
}
