import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../lib/prisma';
import { requireAuth } from '../../../lib/api-auth';
import { captureError } from '../../../lib/sentry-helper';
import {
  ensureFinancasPessoaisTables,
  resolverChavesFinancasUsuario,
} from '../../../lib/financas-pessoais';
import {
  apenasDigitosLogistica,
  carregarDadosLogistica,
  ensureLogisticaTables,
  formatarPlacaExibicao,
  normalizarPlaca,
  registrarGastoLogisticaELancamento,
  registrarReceitaLogisticaELancamento,
} from '../../../lib/financas-pessoais-logistica';

export const dynamic = 'force-dynamic';

function verificarAcessoEmpresa(
  session: { role: string; empresaIds: string[] },
  empresaId: string
): boolean {
  if (!empresaId) return true;
  if (session.role === 'administrador') return true;
  return Array.isArray(session.empresaIds) && session.empresaIds.includes(empresaId);
}

function clausulaEscopoMutacao(params: { allKeys: string[]; empresaId?: string; paramIndexStart: number }) {
  if (params.empresaId) {
    return { sql: `empresa_id = $${params.paramIndexStart}`, args: [params.empresaId] };
  }
  return { sql: `owner_key = ANY($${params.paramIndexStart})`, args: [params.allKeys] };
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const empresaId = String(url.searchParams.get('empresaId') || '').trim();
    if (empresaId && !verificarAcessoEmpresa(auth.session, empresaId)) {
      return NextResponse.json({ error: 'Sem acesso a esta empresa.' }, { status: 403 });
    }

    await Promise.all([ensureFinancasPessoaisTables(), ensureLogisticaTables()]);
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const empresaIdsCliente =
      !empresaId && auth.session.role === 'cliente' ? auth.session.empresaIds : [];

    const dados = await carregarDadosLogistica({
      allKeys,
      empresaId: empresaId || undefined,
      empresaIdsCliente,
    });

    return NextResponse.json({ ok: true, ...dados });
  } catch (error) {
    console.error('Erro em GET /api/logistica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar dados de logística.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureLogisticaTables()]);
    const { primaryKey, allKeys, phone } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();
    const empresaId = String(body?.empresaId || '').trim();

    if (empresaId && !verificarAcessoEmpresa(auth.session, empresaId)) {
      return NextResponse.json({ error: 'Sem acesso a esta empresa.' }, { status: 403 });
    }

    if (acao === 'criar_veiculo') {
      const placaNorm = normalizarPlaca(String(body?.placa || ''));
      if (placaNorm.length < 6) {
        return NextResponse.json({ error: 'Informe uma placa válida (ex.: ABC-1234).' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO logistica_veiculos
          (id, owner_key, empresa_id, user_id, placa, modelo, marca, ano, capacidade_tanque, km_atual, apelido, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())`,
        id,
        primaryKey,
        empresaId,
        auth.session.userId,
        formatarPlacaExibicao(placaNorm),
        String(body?.modelo || '').trim().slice(0, 70),
        String(body?.marca || '').trim().slice(0, 50),
        Math.max(1970, Math.min(2099, Number(body?.ano || new Date().getFullYear()))),
        Math.max(0, Number(body?.capacidadeTanque || 0)),
        Math.max(0, Math.trunc(Number(body?.kmAtual || 0))),
        String(body?.apelido || '').trim().slice(0, 50),
        body?.status === 'inativo' ? 'inativo' : 'ativo'
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'criar_motorista') {
      const nome = String(body?.nome || '').trim().slice(0, 90);
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome do motorista.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO logistica_motoristas
          (id, owner_key, empresa_id, user_id, nome, cnh, vencimento_cnh, telefone, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ativo', NOW(), NOW())`,
        id,
        primaryKey,
        empresaId,
        auth.session.userId,
        nome,
        String(body?.cnh || '').trim().slice(0, 25),
        String(body?.vencimentoCnh || '').trim().slice(0, 10),
        apenasDigitosLogistica(String(body?.telefone || '')).slice(0, 15)
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'lancar_gasto') {
      const veiculoId = String(body?.veiculoId || '').trim();
      const valorTotal = Math.max(0, Number(body?.valorTotal || 0));
      if (!veiculoId || valorTotal <= 0) {
        return NextResponse.json({ error: 'Informe veículo e valor maior que zero.' }, { status: 400 });
      }
      const vRows = await db.$queryRawUnsafe<Array<{ id: string; placa: string; empresa_id: string }>>(
        `SELECT id, placa, empresa_id FROM logistica_veiculos WHERE id = $1 LIMIT 1`,
        veiculoId
      );
      if (!vRows[0]) {
        return NextResponse.json({ error: 'Veículo não encontrado.' }, { status: 404 });
      }
      const res = await registrarGastoLogisticaELancamento({
        ownerKey: primaryKey,
        empresaId: empresaId || vRows[0].empresa_id || '',
        userId: auth.session.userId,
        phone,
        veiculoId,
        placa: vRows[0].placa,
        motoristaId: String(body?.motoristaId || ''),
        data: String(body?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        categoria: String(body?.categoria || 'Combustível').trim(),
        kmAtual: Number(body?.kmAtual || 0),
        litros: Number(body?.litros || 0),
        valorTotal,
        descricao: String(body?.descricao || body?.categoria || 'Lançamento de frota').trim(),
        origem: 'painel_logistica',
        espelharFinanceiroPf: !empresaId,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'lancar_receita') {
      const veiculoId = String(body?.veiculoId || '').trim();
      const valor = Math.max(0, Number(body?.valor || 0));
      if (!veiculoId || valor <= 0) {
        return NextResponse.json({ error: 'Informe veículo e valor do frete/receita.' }, { status: 400 });
      }
      const vRows = await db.$queryRawUnsafe<Array<{ id: string; placa: string; empresa_id: string }>>(
        `SELECT id, placa, empresa_id FROM logistica_veiculos WHERE id = $1 LIMIT 1`,
        veiculoId
      );
      if (!vRows[0]) {
        return NextResponse.json({ error: 'Veículo não encontrado.' }, { status: 404 });
      }
      const res = await registrarReceitaLogisticaELancamento({
        ownerKey: primaryKey,
        empresaId: empresaId || vRows[0].empresa_id || '',
        userId: auth.session.userId,
        phone,
        veiculoId,
        placa: vRows[0].placa,
        motoristaId: String(body?.motoristaId || ''),
        data: String(body?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        valor,
        origemRota: String(body?.origemRota || '').trim(),
        destinoRota: String(body?.destinoRota || '').trim(),
        descricao: String(body?.descricao || 'Frete / Viagem').trim(),
        origem: 'painel_logistica',
        espelharFinanceiroPf: !empresaId,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'definir_orcamento') {
      const veiculoId = String(body?.veiculoId || '').trim();
      const mes = String(body?.mes || new Date().toISOString().slice(0, 7)).slice(0, 7);
      const limiteGasto = Math.max(0, Number(body?.limiteGasto || 0));
      if (!veiculoId || limiteGasto <= 0) {
        return NextResponse.json({ error: 'Informe veículo e limite mensal.' }, { status: 400 });
      }
      const existente = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM logistica_orcamentos WHERE veiculo_id = $1 AND mes = $2 AND owner_key = ANY($3) LIMIT 1`,
        veiculoId,
        mes,
        allKeys
      );
      if (existente[0]) {
        await db.$executeRawUnsafe(
          `UPDATE logistica_orcamentos SET limite_gasto = $2, updated_at = NOW() WHERE id = $1`,
          existente[0].id,
          limiteGasto
        );
        return NextResponse.json({ ok: true, id: existente[0].id });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO logistica_orcamentos
          (id, owner_key, empresa_id, veiculo_id, mes, limite_gasto, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())`,
        id,
        primaryKey,
        empresaId,
        veiculoId,
        mes,
        limiteGasto
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'importar_local') {
      // Segurança: cada item pode trazer um empresaId próprio. Só aceita empresa que o usuário pode
      // acessar; sem isso, um usuário gravaria veículos e gastos na frota de outra empresa.
      const empresaDoItem = (item: any): string | null => {
        const e = String(item?.empresaId || '').trim();
        if (!e || e === empresaId) return empresaId || '';
        return verificarAcessoEmpresa(auth.session, e) ? e : null;
      };
      const veiculosLocal = Array.isArray(body?.veiculos) ? body.veiculos : [];
      const motoristasLocal = Array.isArray(body?.motoristas) ? body.motoristas : [];
      const gastosLocal = Array.isArray(body?.gastos) ? body.gastos : [];
      const receitasLocal = Array.isArray(body?.receitas) ? body.receitas : [];
      const orcamentosLocal = Array.isArray(body?.orcamentos) ? body.orcamentos : [];
      let migrados = 0;

      for (const v of veiculosLocal.slice(0, 100)) {
        const id = String(v?.id || '').trim();
        if (!id || !v?.placa) continue;
        if (empresaDoItem(v) === null) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO logistica_veiculos
            (id, owner_key, empresa_id, user_id, placa, modelo, marca, ano, capacidade_tanque, km_atual, apelido, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, '', $10, NOW(), NOW())
           ON CONFLICT (id) DO NOTHING`,
          id,
          primaryKey,
          empresaDoItem(v) as string,
          auth.session.userId,
          formatarPlacaExibicao(String(v.placa)),
          String(v?.modelo || '').slice(0, 70),
          String(v?.marca || '').slice(0, 50),
          Number(v?.ano || 2024),
          Number(v?.capacidadeTanque || 0),
          v?.status === 'inativo' ? 'inativo' : 'ativo'
        );
        migrados++;
      }

      for (const m of motoristasLocal.slice(0, 100)) {
        const id = String(m?.id || '').trim();
        if (!id || !m?.nome) continue;
        if (empresaDoItem(m) === null) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO logistica_motoristas
            (id, owner_key, empresa_id, user_id, nome, cnh, vencimento_cnh, telefone, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ativo', NOW(), NOW())
           ON CONFLICT (id) DO NOTHING`,
          id,
          primaryKey,
          empresaDoItem(m) as string,
          auth.session.userId,
          String(m.nome).slice(0, 90),
          String(m?.cnh || '').slice(0, 25),
          String(m?.vencimentoCnh || '').slice(0, 10),
          apenasDigitosLogistica(String(m?.telefone || ''))
        );
        migrados++;
      }

      for (const g of gastosLocal.slice(0, 300)) {
        const id = String(g?.id || '').trim();
        if (!id || !g?.veiculoId) continue;
        if (empresaDoItem(g) === null) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO logistica_gastos
            (id, owner_key, empresa_id, veiculo_id, motorista_id, lancamento_id, data, categoria, km_atual, litros, valor_total, descricao, origem, created_at)
           VALUES ($1, $2, $3, $4, $5, '', $6, $7, $8, $9, $10, $11, 'migrado_local', NOW())
           ON CONFLICT (id) DO NOTHING`,
          id,
          primaryKey,
          empresaDoItem(g) as string,
          String(g.veiculoId),
          String(g?.motoristaId || ''),
          String(g?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
          String(g?.categoria || 'Outros'),
          Math.max(0, Math.trunc(Number(g?.kmAtual || 0))),
          Math.max(0, Number(g?.litros || 0)),
          Math.max(0, Number(g?.valorTotal || 0)),
          String(g?.descricao || '').slice(0, 140)
        );
        migrados++;
      }

      for (const r of receitasLocal.slice(0, 300)) {
        const id = String(r?.id || '').trim();
        if (!id || !r?.veiculoId) continue;
        if (empresaDoItem(r) === null) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO logistica_receitas
            (id, owner_key, empresa_id, veiculo_id, motorista_id, lancamento_id, data, valor, origem_rota, destino_rota, descricao, origem, created_at)
           VALUES ($1, $2, $3, $4, $5, '', $6, $7, '', '', $8, 'migrado_local', NOW())
           ON CONFLICT (id) DO NOTHING`,
          id,
          primaryKey,
          empresaDoItem(r) as string,
          String(r.veiculoId),
          String(r?.motoristaId || ''),
          String(r?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
          Math.max(0, Number(r?.valor || 0)),
          String(r?.descricao || '').slice(0, 140)
        );
        migrados++;
      }

      for (const o of orcamentosLocal.slice(0, 100)) {
        const id = String(o?.id || '').trim();
        if (!id || !o?.veiculoId) continue;
        if (empresaDoItem(o) === null) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO logistica_orcamentos
            (id, owner_key, empresa_id, veiculo_id, mes, limite_gasto, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
           ON CONFLICT (id) DO NOTHING`,
          id,
          primaryKey,
          empresaDoItem(o) as string,
          String(o.veiculoId),
          String(o?.mes || new Date().toISOString().slice(0, 7)).slice(0, 7),
          Math.max(0, Number(o?.limiteGasto || 0))
        );
        migrados++;
      }

      return NextResponse.json({ ok: true, migrados });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/logistica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar dados de logística.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureLogisticaTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const tipo = String(body?.tipo || '').trim();
    const id = String(body?.id || '').trim();
    const empresaId = String(body?.empresaId || '').trim();

    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });
    if (empresaId && !verificarAcessoEmpresa(auth.session, empresaId)) {
      return NextResponse.json({ error: 'Sem acesso a esta empresa.' }, { status: 403 });
    }

    const scope = clausulaEscopoMutacao({ allKeys, empresaId: empresaId || undefined, paramIndexStart: 3 });

    if (tipo === 'veiculo_status') {
      const novoStatus = body?.status === 'inativo' ? 'inativo' : 'ativo';
      await db.$executeRawUnsafe(
        `UPDATE logistica_veiculos SET status = $1, updated_at = NOW() WHERE id = $2 AND ${scope.sql}`,
        novoStatus,
        id,
        ...scope.args
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'motorista_status') {
      const novoStatus = body?.status === 'inativo' ? 'inativo' : 'ativo';
      await db.$executeRawUnsafe(
        `UPDATE logistica_motoristas SET status = $1, updated_at = NOW() WHERE id = $2 AND ${scope.sql}`,
        novoStatus,
        id,
        ...scope.args
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Tipo de atualização inválido.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/logistica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar registro de logística.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureLogisticaTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const tipo = String(url.searchParams.get('tipo') || '').trim();
    const id = String(url.searchParams.get('id') || '').trim();
    const empresaId = String(url.searchParams.get('empresaId') || '').trim();

    if (!id || !tipo) {
      return NextResponse.json({ error: 'Informe tipo e id.' }, { status: 400 });
    }
    if (empresaId && !verificarAcessoEmpresa(auth.session, empresaId)) {
      return NextResponse.json({ error: 'Sem acesso a esta empresa.' }, { status: 403 });
    }

    const scope = clausulaEscopoMutacao({ allKeys, empresaId: empresaId || undefined, paramIndexStart: 2 });
    const tabelasPermitidas: Record<string, string> = {
      veiculo: 'logistica_veiculos',
      motorista: 'logistica_motoristas',
      gasto: 'logistica_gastos',
      receita: 'logistica_receitas',
      orcamento: 'logistica_orcamentos',
    };
    const tabela = tabelasPermitidas[tipo];
    if (!tabela) {
      return NextResponse.json({ error: 'Tipo inválido para exclusão.' }, { status: 400 });
    }

    await db.$executeRawUnsafe(`DELETE FROM ${tabela} WHERE id = $1 AND ${scope.sql}`, id, ...scope.args);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/logistica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao excluir registro de logística.' }, { status: 500 });
  }
}
