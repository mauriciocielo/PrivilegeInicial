import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { ensureEscritoriosNfseTables } from '../../../../lib/nfse/escritorios-terceiros';

export const dynamic = 'force-dynamic';

/**
 * GET /api/saas/escritorios-nfse
 * Lista todos os escritórios contábeis terceiros cadastrados, com status do certificado,
 * quantidade de usuários e empresas vinculadas (isolados entre si e da Privilege).
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') {
      return NextResponse.json({ error: 'Apenas administradores podem gerenciar escritórios terceiros.' }, { status: 403 });
    }

    await ensureEscritoriosNfseTables();

    const rows = await db.$queryRawUnsafe<any[]>(`
      SELECT
        e.id,
        e.nome,
        e.cnpj,
        e.responsavel,
        e.email,
        e.telefone,
        e.ativo,
        e.limite_empresas,
        e.created_at,
        c.titular AS cert_titular,
        c.documento AS cert_documento,
        c."validoAte" AS cert_valido_ate,
        (SELECT COUNT(*)::int FROM nfse_escritorio_usuarios u WHERE u.escritorio_id = e.id) AS total_usuarios,
        (SELECT COUNT(*)::int FROM nfse_empresa_escritorio em WHERE em.escritorio_id = e.id) AS total_empresas
      FROM nfse_escritorios e
      LEFT JOIN "NfseCertificadoEscritorio" c ON c.id = e.id
      ORDER BY e.created_at DESC
    `);

    const usuariosVinculados = await db.$queryRawUnsafe<any[]>(`
      SELECT eu.escritorio_id, eu.papel, u.id, u.name, u.email
      FROM nfse_escritorio_usuarios eu
      INNER JOIN "User" u ON u.id = eu.user_id
      ORDER BY u.name ASC
    `);

    const usersByEsc = new Map<string, any[]>();
    for (const u of usuariosVinculados) {
      const arr = usersByEsc.get(u.escritorio_id) || [];
      arr.push({ id: u.id, name: u.name, email: u.email, papel: u.papel });
      usersByEsc.set(u.escritorio_id, arr);
    }

    const empresasVinculadasRows = await db.$queryRawUnsafe<any[]>(`
      SELECT ee.escritorio_id, emp.id, emp."razaoSocial", emp."nomeFantasia", emp.cnpj
      FROM nfse_empresa_escritorio ee
      INNER JOIN "Empresa" emp ON emp.id = ee.empresa_id
      ORDER BY emp."razaoSocial" ASC
    `);
    const empresasByEsc = new Map<string, Array<{ id: string; nome: string; cnpj: string }>>();
    const idsJaVinculadas = new Set<string>();
    for (const em of empresasVinculadasRows) {
      idsJaVinculadas.add(String(em.id));
      const arr = empresasByEsc.get(em.escritorio_id) || [];
      arr.push({
        id: String(em.id),
        nome: String(em.nomeFantasia || em.razaoSocial || ''),
        cnpj: String(em.cnpj || ''),
      });
      empresasByEsc.set(em.escritorio_id, arr);
    }

    const todasEmpresas = await db.empresa.findMany({
      select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true },
      orderBy: { razaoSocial: 'asc' },
    });
    const empresasDisponiveis = todasEmpresas
      .filter(e => !idsJaVinculadas.has(e.id))
      .map(e => ({ id: e.id, nome: e.nomeFantasia || e.razaoSocial, cnpj: e.cnpj }));

    // Ativação: empresas com NFS-e configurada e notas emitidas por escritório
    const idsVinculadas = Array.from(idsJaVinculadas);
    const trintaDiasAtras = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [configs, notasPorEmpresa, notas30d] = idsVinculadas.length
      ? await Promise.all([
          db.nfseConfig.findMany({ where: { empresaId: { in: idsVinculadas } }, select: { empresaId: true } }),
          db.nfsE.groupBy({
            by: ['empresaId'],
            where: { empresaId: { in: idsVinculadas }, status: 'emitida' },
            _count: { _all: true },
            _max: { createdAt: true },
          }),
          db.nfsE.groupBy({
            by: ['empresaId'],
            where: { empresaId: { in: idsVinculadas }, status: 'emitida', createdAt: { gte: trintaDiasAtras } },
            _count: { _all: true },
          }),
        ])
      : [[], [], []];
    const comConfig = new Set(configs.map((c) => c.empresaId));
    const notasMap = new Map(notasPorEmpresa.map((n) => [n.empresaId, { total: n._count._all, ultima: n._max.createdAt }]));
    const notas30Map = new Map(notas30d.map((n) => [n.empresaId, n._count._all]));
    const atividade = (escId: string) => {
      const emps = empresasByEsc.get(escId) || [];
      let notas = 0;
      let notasUlt30d = 0;
      let ultima: Date | null = null;
      for (const e of emps) {
        const n = notasMap.get(e.id);
        notas += n?.total || 0;
        notasUlt30d += notas30Map.get(e.id) || 0;
        if (n?.ultima && (!ultima || n.ultima > ultima)) ultima = n.ultima;
      }
      return { empresasComNfse: emps.filter((e) => comConfig.has(e.id)).length, notasEmitidas: notas, notasUlt30d, ultimaNota: ultima };
    };
    const atividades = new Map(rows.map((r) => [String(r.id), atividade(String(r.id))]));
    const funil = {
      cadastrados: rows.length,
      comEmpresa: rows.filter((r) => Number(r.total_empresas || 0) > 0).length,
      comNfseConfigurada: rows.filter((r) => (atividades.get(String(r.id))?.empresasComNfse || 0) > 0).length,
      primeiraNota: rows.filter((r) => (atividades.get(String(r.id))?.notasEmitidas || 0) > 0).length,
      ativos30d: rows.filter((r) => (atividades.get(String(r.id))?.notasUlt30d || 0) > 0).length,
    };

    return NextResponse.json({
      success: true,
      empresasDisponiveis,
      funil,
      escritorios: rows.map((r) => ({
        ...atividades.get(String(r.id)),
        id: r.id,
        nome: r.nome,
        cnpj: r.cnpj || '',
        responsavel: r.responsavel || '',
        email: r.email || '',
        telefone: r.telefone || '',
        ativo: Boolean(r.ativo),
        limiteEmpresas: Number(r.limite_empresas || 0),
        createdAt: r.created_at,
        certificado: r.cert_titular
          ? { titular: r.cert_titular, documento: r.cert_documento, validoAte: r.cert_valido_ate }
          : null,
        totalUsuarios: Number(r.total_usuarios || 0),
        totalEmpresas: Number(r.total_empresas || 0),
        usuarios: usersByEsc.get(r.id) || [],
        empresas: empresasByEsc.get(r.id) || [],
      })),
    });
  } catch (error) {
    console.error('Erro em GET /api/saas/escritorios-nfse:', error);
    return NextResponse.json({ error: 'Erro ao listar escritórios terceiros.' }, { status: 500 });
  }
}

/**
 * POST /api/saas/escritorios-nfse
 * Cria um novo Escritório Contábil Terceiro isolado e, opcionalmente, já cria
 * o usuário administrador desse contador (com acesso exclusivo ao módulo NFS-e).
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') {
      return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 });
    }

    await ensureEscritoriosNfseTables();
    const body = await request.json().catch(() => ({}));

    const nome = typeof body?.nome === 'string' ? body.nome.trim() : '';
    if (!nome) {
      return NextResponse.json({ error: 'Informe o nome do escritório contábil.' }, { status: 400 });
    }

    const cnpj = typeof body?.cnpj === 'string' ? body.cnpj.trim() : '';
    const responsavel = typeof body?.responsavel === 'string' ? body.responsavel.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const telefone = typeof body?.telefone === 'string' ? body.telefone.trim() : '';
    // Contadores parceiros operam sem limite de CNPJs (0 = ilimitado)
    const limiteEmpresas = 0;

    const criarLogin = Boolean(body?.criarLogin);
    const loginEmail = typeof body?.loginEmail === 'string' ? body.loginEmail.trim().toLowerCase() : email;
    const loginSenha = typeof body?.loginSenha === 'string' ? body.loginSenha.trim() : '';

    if (criarLogin) {
      if (!loginEmail || !loginEmail.includes('@')) {
        return NextResponse.json({ error: 'Informe um e-mail válido para o login do contador.' }, { status: 400 });
      }
      if (loginSenha.length < 6) {
        return NextResponse.json({ error: 'A senha inicial deve ter pelo menos 6 caracteres.' }, { status: 400 });
      }
      const existente = await db.user.findUnique({ where: { email: loginEmail }, select: { id: true } });
      if (existente) {
        return NextResponse.json({ error: `Já existe um usuário com o e-mail ${loginEmail}.` }, { status: 409 });
      }
    }

    const escritorioId = `esc_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

    await db.$executeRawUnsafe(
      `INSERT INTO nfse_escritorios (id, nome, cnpj, responsavel, email, telefone, ativo, limite_empresas, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7, NOW(), NOW())`,
      escritorioId,
      nome,
      cnpj,
      responsavel,
      email,
      telefone,
      limiteEmpresas
    );

    let usuarioCriado: { id: string; email: string } | null = null;
    if (criarLogin) {
      const passwordHash = await bcrypt.hash(loginSenha, 10);
      const novoUser = await db.user.create({
        data: {
          name: responsavel || nome,
          email: loginEmail,
          password: passwordHash,
          role: 'consultor',
          phone: telefone || null,
          empresaIds: [],
          allowedRoutes: ['contador-terceiro-nfse', '/consultor/nfse', '/consultor/nfe-destinadas', 'somente-painel-fiscal'],
        },
        select: { id: true, email: true },
      });

      await db.$executeRawUnsafe(
        `INSERT INTO nfse_escritorio_usuarios (user_id, escritorio_id, papel, created_at)
         VALUES ($1, $2, 'admin_escritorio', NOW())`,
        novoUser.id,
        escritorioId
      );
      usuarioCriado = novoUser;
    }

    return NextResponse.json({ success: true, id: escritorioId, usuarioCriado }, { status: 201 });
  } catch (error) {
    console.error('Erro em POST /api/saas/escritorios-nfse:', error);
    return NextResponse.json({ error: 'Erro ao cadastrar escritório terceiro.' }, { status: 500 });
  }
}

/**
 * PATCH /api/saas/escritorios-nfse
 * Atualiza status (ativo/suspenso) ou limite de empresas do escritório terceiro.
 */
export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') {
      return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 });
    }

    await ensureEscritoriosNfseTables();
    const body = await request.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) return NextResponse.json({ error: 'ID do escritório ausente.' }, { status: 400 });

    if (typeof body?.ativo === 'boolean') {
      await db.$executeRawUnsafe(
        `UPDATE nfse_escritorios SET ativo = $2, updated_at = NOW() WHERE id = $1`,
        id,
        body.ativo
      );
    }
    if (body?.limiteEmpresas != null) {
      const lim = Math.max(0, Number(body.limiteEmpresas) || 0);
      await db.$executeRawUnsafe(
        `UPDATE nfse_escritorios SET limite_empresas = $2, updated_at = NOW() WHERE id = $1`,
        id,
        lim
      );
    }

    // Vincula uma empresa / cliente avulso a este contador parceiro
    if (typeof body?.vincularEmpresaId === 'string' && body.vincularEmpresaId.trim()) {
      const empId = body.vincularEmpresaId.trim();
      const existe = await db.empresa.findUnique({ where: { id: empId }, select: { id: true } });
      if (!existe) {
        return NextResponse.json({ error: 'Empresa não encontrada.' }, { status: 404 });
      }
      await db.$executeRawUnsafe(
        `INSERT INTO nfse_empresa_escritorio (empresa_id, escritorio_id, created_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (empresa_id) DO UPDATE SET escritorio_id = EXCLUDED.escritorio_id`,
        empId,
        id
      );
    }

    // Desvincula uma empresa deste contador parceiro (volta para avulso/padrão)
    if (typeof body?.desvincularEmpresaId === 'string' && body.desvincularEmpresaId.trim()) {
      await db.$executeRawUnsafe(
        `DELETE FROM nfse_empresa_escritorio WHERE empresa_id = $1 AND escritorio_id = $2`,
        body.desvincularEmpresaId.trim(),
        id
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Erro em PATCH /api/saas/escritorios-nfse:', error);
    return NextResponse.json({ error: 'Erro ao atualizar escritório terceiro.' }, { status: 500 });
  }
}

/**
 * DELETE /api/saas/escritorios-nfse?id=esc_...
 * Remove o escritório terceiro e seu certificado isolado (não apaga empresas nem notas emitidas).
 */
export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role !== 'administrador') {
      return NextResponse.json({ error: 'Sem permissão.' }, { status: 403 });
    }

    await ensureEscritoriosNfseTables();
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id')?.trim() || '';
    if (!id || id === 'padrao') {
      return NextResponse.json({ error: 'Escritório inválido para exclusão.' }, { status: 400 });
    }

    await db.$executeRawUnsafe(`DELETE FROM nfse_escritorios WHERE id = $1`, id);
    await db.nfseCertificadoEscritorio.deleteMany({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Erro em DELETE /api/saas/escritorios-nfse:', error);
    return NextResponse.json({ error: 'Erro ao remover escritório terceiro.' }, { status: 500 });
  }
}
