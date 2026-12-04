import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { resolverChavesFinancasUsuario } from '../../../../lib/financas-pessoais';
import {
  convidarPeloPainel,
  encerrarCompartilhamentoPorId,
  listarCompartilhamentosDoUsuario,
  type EscopoCompartilhamento,
  type PapelCompartilhamento,
} from '../../../../lib/leo-compartilhamento';
import {
  criarLinkCompartilhado,
  listarLinksCompartilhados,
  revogarLinkCompartilhado,
  type AlvoLinkCompartilhado,
  type TipoLinkCompartilhado,
} from '../../../../lib/leo-links-compartilhados';

export const dynamic = 'force-dynamic';

const ESCOPOS_VALIDOS: EscopoCompartilhamento[] = [
  'casal',
  'agro_familia',
  'agenda_conjuge',
  'agenda_cliente',
  'obras',
  'agro',
  'logistica',
  'clinica',
];

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const tipoParam = url.searchParams.get('tipo') as TipoLinkCompartilhado | null;
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);

    const [compartilhamentos, links] = await Promise.all([
      listarCompartilhamentosDoUsuario(auth.session.userId),
      listarLinksCompartilhados(
        allKeys,
        tipoParam && ['agenda', 'orcamento_obra', 'orcamento_agro', 'orcamento_clinica'].includes(tipoParam) ? tipoParam : undefined
      ),
    ]);

    return NextResponse.json({
      ok: true,
      compartilhamentos,
      links,
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/compartilhamentos:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao listar compartilhamentos.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'convidar') {
      const escopo = String(body?.escopo || 'agenda_conjuge') as EscopoCompartilhamento;
      if (!ESCOPOS_VALIDOS.includes(escopo)) {
        return NextResponse.json({ error: 'Escopo de compartilhamento inválido.' }, { status: 400 });
      }
      const papel: PapelCompartilhamento = body?.papel === 'operacional' ? 'operacional' : 'gestor';
      const r = await convidarPeloPainel({
        userId: auth.session.userId,
        membroPhone: String(body?.telefone || ''),
        membroNome: String(body?.nome || ''),
        escopo,
        papel,
        enviarWhatsAppAgora: body?.enviarWhatsApp !== false,
      });
      if (!r.ok) {
        return NextResponse.json({ error: r.mensagem }, { status: 400 });
      }
      return NextResponse.json(r);
    }

    if (acao === 'criar_link') {
      const tipo = String(body?.tipo || '') as TipoLinkCompartilhado;
      if (!['agenda', 'orcamento_obra', 'orcamento_agro', 'orcamento_clinica'].includes(tipo)) {
        return NextResponse.json({ error: 'Tipo de link inválido.' }, { status: 400 });
      }
      const alvoTipo = (['conjuge', 'cliente', 'equipe'].includes(String(body?.alvoTipo))
        ? String(body.alvoTipo)
        : 'cliente') as AlvoLinkCompartilhado;

      const [{ primaryKey }, user] = await Promise.all([
        resolverChavesFinancasUsuario(auth.session.userId),
        db.user.findUnique({ where: { id: auth.session.userId }, select: { name: true } }).catch(() => null),
      ]);

      const origin = new URL(request.url).origin;
      const criado = await criarLinkCompartilhado({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        donoNome: String(user?.name || 'Cliente Privilege Léo').trim(),
        tipo,
        recursoId: String(body?.recursoId || tipo),
        titulo: String(body?.titulo || '').trim() || 'Compartilhamento Privilege Léo',
        alvoTipo,
        destinatarioNome: String(body?.destinatarioNome || '').trim(),
        destinatarioTelefone: String(body?.destinatarioTelefone || '').trim(),
        permiteAprovar: body?.permiteAprovar !== false,
        incluirFinancas: Boolean(body?.incluirFinancas),
        enviarWhatsApp: Boolean(body?.enviarWhatsApp),
        origin,
        valorTotal: Number(body?.valorTotal || 0) || undefined,
      });

      return NextResponse.json({ ok: true, ...criado });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/compartilhamentos:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar compartilhamento.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const tipo = String(url.searchParams.get('tipo') || 'convite');
    const id = String(url.searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
    }

    if (tipo === 'link') {
      const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
      await revogarLinkCompartilhado(id, allKeys);
      return NextResponse.json({ ok: true });
    }

    const ok = await encerrarCompartilhamentoPorId(id, auth.session.userId);
    if (!ok) {
      return NextResponse.json({ error: 'Compartilhamento não encontrado ou sem permissão.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/compartilhamentos:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao encerrar compartilhamento.' }, { status: 500 });
  }
}
