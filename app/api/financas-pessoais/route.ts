import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../lib/prisma';
import { requireAuth } from '../../../lib/api-auth';
import { captureError } from '../../../lib/sentry-helper';
import {
  CATEGORIAS_DEDUTIVEIS_IRPF,
  ehLancamentoTransferencia,
  ensureFinancasPessoaisTables,
  extrairGrupoTransferencia,
  resolverChavesFinancasUsuario,
} from '../../../lib/financas-pessoais';
import { ensureFinancasAssinaturasTable, precosAssinaturaPf } from '../../../lib/financas-pessoais-assinaturas';
import { sincronizarBaixaParcelaDivida } from '../../../lib/financas-pessoais-wealth';
import { sincronizarEventoLancamentoGoogleAgenda } from '../../../lib/financas-pessoais-assessor';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais?mes=YYYY-MM
 * Retorna resumo mensal, gráfico por categoria, metas, lançamentos (WhatsApp + Web) e Pasta Dedutíveis IRPF do ano.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasAssinaturasTable()]);
    const url = new URL(request.url);
    const mesParam = (url.searchParams.get('mes') || '').trim();
    const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : new Date().toISOString().slice(0, 7);
    const ano = mes.slice(0, 4);

    const { allKeys, phone } = await resolverChavesFinancasUsuario(auth.session.userId);

    const [anoNum, mesNum] = mes.split('-').map(Number);
    const proxData = new Date(Date.UTC(anoNum, mesNum, 1));
    const proximoMes = `${proxData.getUTCFullYear()}-${String(proxData.getUTCMonth() + 1).padStart(2, '0')}`;

    const [lancsMes, lancsPendentesProxMes, metasRaw, irpfAno, assinRows] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND data LIKE $2
         ORDER BY data DESC, created_at DESC`,
        allKeys,
        `${mes}%`
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND status = 'pendente' AND data LIKE $2
         ORDER BY data ASC, created_at DESC`,
        allKeys,
        `${proximoMes}%`
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT id, categoria, limite_mensal FROM financas_pessoais_metas
         WHERE owner_key = ANY($1::text[])
         ORDER BY categoria ASC`,
        allKeys
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND dedutivel_irpf = TRUE AND data LIKE $2
         ORDER BY data DESC`,
        allKeys,
        `${ano}%`
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT status, plano, valido_ate, cupom_codigo, valor_renovacao, valor_mensal_cupom FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
        auth.session.userId
      ),
    ]);

    let assinatura: {
      status: string;
      plano: string;
      validoAte: string;
      diasRestantes: number;
      checkoutUrl: string;
      cupomCodigo: string;
      valorAnual: number;
      valorMensal: number;
    } | null = null;

    if (assinRows[0]) {
      const st = String(assinRows[0].status || 'trial');
      const validoAte = String(assinRows[0].valido_ate || '');
      const hojeMs = Date.parse(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`);
      const validMs = validoAte ? Date.parse(`${validoAte}T12:00:00Z`) : hojeMs;
      const diasRestantes = Math.ceil((validMs - hojeMs) / (24 * 60 * 60 * 1000));
      const expirado = (st === 'trial' || st === 'ativo') && diasRestantes < 0;
      const cupomCodigo = String(assinRows[0].cupom_codigo || '');
      const { valorAnual, valorMensal } = precosAssinaturaPf(assinRows[0]);
      assinatura = {
        valorMensal,
        status: expirado ? 'expirado' : st,
        plano: String(assinRows[0].plano || 'trial_7d'),
        validoAte,
        diasRestantes,
        cupomCodigo,
        valorAnual,
        checkoutUrl:
          process.env.NEXT_PUBLIC_PF_CHECKOUT_URL ||
          'https://wa.me/5546999800010?text=Ol%C3%A1!%20Quero%20ativar%20minha%20assinatura%20do%20Privilege%20L%C3%A9o.',
      };
    }

    let entrou = 0;
    let saiu = 0;
    const catMap = new Map<string, number>();

    const lancamentos = lancsMes.map((r) => {
      const val = Number(r.valor || 0);
      const ehTransf = ehLancamentoTransferencia({
        origem: String(r.origem || ''),
        categoria: String(r.categoria || ''),
      });
      if (!ehTransf) {
        if (r.tipo === 'receita') entrou += val;
        else {
          saiu += val;
          const c = String(r.categoria || 'Outros');
          catMap.set(c, (catMap.get(c) || 0) + val);
        }
      }
      return {
        id: String(r.id),
        tipo: r.tipo === 'receita' ? 'receita' : 'despesa',
        valor: val,
        categoria: String(r.categoria || 'Outros'),
        formaPagamento: String(r.forma_pagamento || 'PIX'),
        contaOuCartao: String(r.conta_ou_cartao || ''),
        linhaDigitavel: String(r.linha_digitavel || ''),
        descricao: String(r.descricao || ''),
        data: String(r.data || ''),
        status: r.status === 'pendente' ? 'pendente' : 'pago',
        dedutivelIrpf: Boolean(r.dedutivel_irpf),
        origem: String(r.origem || 'web'),
        temComprovante: Boolean(r.comprovante_data),
        comprovanteNome: r.comprovante_nome ? String(r.comprovante_nome) : null,
      };
    });

    const porCategoria = Array.from(catMap.entries())
      .map(([categoria, total]) => ({ categoria, total: Math.round(total * 100) / 100 }))
      .sort((a, b) => b.total - a.total);

    const metas = metasRaw.map((m) => {
      const cat = String(m.categoria);
      const limite = Number(m.limite_mensal || 0);
      const gasto = Math.round((catMap.get(cat) || 0) * 100) / 100;
      const pct = limite > 0 ? Math.round((gasto / limite) * 100) : 0;
      return { id: String(m.id), categoria: cat, limiteMensal: limite, gastoAtual: gasto, percentual: pct };
    });

    const dedutiveisIrpf = irpfAno.map((r) => ({
      id: String(r.id),
      data: String(r.data || ''),
      categoria: String(r.categoria || ''),
      descricao: String(r.descricao || ''),
      valor: Number(r.valor || 0),
      formaPagamento: String(r.forma_pagamento || ''),
      temComprovante: Boolean(r.comprovante_data),
      comprovanteNome: r.comprovante_nome ? String(r.comprovante_nome) : null,
    }));
    const totalDedutivelAno = dedutiveisIrpf.reduce((acc, d) => acc + d.valor, 0);

    return NextResponse.json({
      mes,
      ano,
      isConsultor: ['consultor', 'admin', 'administrador'].includes(String(auth.session.role || '').toLowerCase()),
      whatsappVinculado: Boolean(phone),
      telefone: phone,
      assinatura,
      resumo: {
        entrou: Math.round(entrou * 100) / 100,
        saiu: Math.round(saiu * 100) / 100,
        saldo: Math.round((entrou - saiu) * 100) / 100,
        totalDedutivelAno: Math.round(totalDedutivelAno * 100) / 100,
      },
      porCategoria,
      metas,
      lancamentos,
      dedutiveisIrpf,
      proximoMes,
      contasAPagarProximoMes: lancsPendentesProxMes.map((r) => ({
        id: String(r.id),
        tipo: 'despesa' as const,
        valor: Number(r.valor || 0),
        categoria: String(r.categoria || 'Outros'),
        formaPagamento: String(r.forma_pagamento || 'PIX'),
        contaOuCartao: String(r.conta_ou_cartao || ''),
        descricao: String(r.descricao || ''),
        data: String(r.data || ''),
        status: 'pendente' as const,
        dedutivelIrpf: Boolean(r.dedutivel_irpf),
        origem: String(r.origem || 'web'),
        temComprovante: Boolean(r.comprovante_data),
        comprovanteNome: r.comprovante_nome ? String(r.comprovante_nome) : null,
      })),
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar finanças pessoais.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPessoaisTables();
    const { primaryKey, phone } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));

    const tipoRaw = String(body?.tipo || 'despesa');
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.data || ''))
      ? String(body.data)
      : new Date().toISOString().slice(0, 10);

    if (tipoRaw === 'transferencia') {
      const valorTransf = Math.round((Number(body?.valor) || 0) * 100) / 100;
      const contaOrigem = String(body?.contaOrigem || '').trim().slice(0, 60);
      const contaDestino = String(body?.contaDestino || '').trim().slice(0, 60);
      const obs = String(body?.descricao || '').trim().slice(0, 80);
      if (valorTransf <= 0 || !contaOrigem || !contaDestino) {
        return NextResponse.json({ error: 'Informe valor, conta de origem e conta de destino.' }, { status: 400 });
      }
      if (contaOrigem.toLowerCase() === contaDestino.toLowerCase()) {
        return NextResponse.json({ error: 'Escolha contas de origem e destino diferentes.' }, { status: 400 });
      }
      const idSaida = crypto.randomUUID();
      const idEntrada = crypto.randomUUID();
      const origemTransf = `transferencia:${crypto.randomUUID()}`;
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, $4, 'despesa', $5, 'Transferência entre Contas', 'Transferência', $6, $7, $8, 'pago', FALSE, $9, NOW())`,
        idSaida,
        primaryKey,
        auth.session.userId,
        phone,
        valorTransf,
        contaOrigem,
        obs ? `Transferência para ${contaDestino} (${obs})`.slice(0, 140) : `Transferência para ${contaDestino}`,
        data,
        origemTransf
      );
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, $4, 'receita', $5, 'Transferência entre Contas', 'Transferência', $6, $7, $8, 'pago', FALSE, $9, NOW())`,
        idEntrada,
        primaryKey,
        auth.session.userId,
        phone,
        valorTransf,
        contaDestino,
        obs ? `Transferência vinda de ${contaOrigem} (${obs})`.slice(0, 140) : `Transferência vinda de ${contaOrigem}`,
        data,
        origemTransf
      );
      return NextResponse.json({ ok: true, ids: [idSaida, idEntrada], totalCriados: 2 });
    }

    const tipo = tipoRaw === 'receita' ? 'receita' : 'despesa';
    const valor = Math.round((Number(body?.valor) || 0) * 100) / 100;
    const categoria = String(body?.categoria || 'Outros').trim();
    const formaPagamento = String(body?.formaPagamento || 'PIX').trim();
    const contaOuCartao = String(body?.contaOuCartao || '').trim().slice(0, 60);
    const descricao = String(body?.descricao || '').trim().slice(0, 140);
    const status = body?.status === 'pendente' ? 'pendente' : 'pago';
    const dedutivelIrpf =
      tipo === 'despesa' && (Boolean(body?.dedutivelIrpf) || CATEGORIAS_DEDUTIVEIS_IRPF.has(categoria));

    const comprovanteData =
      typeof body?.comprovanteData === 'string' &&
      body.comprovanteData.startsWith('data:') &&
      body.comprovanteData.length <= 4 * 1024 * 1024
        ? body.comprovanteData
        : null;
    const comprovanteNome =
      comprovanteData && typeof body?.comprovanteNome === 'string'
        ? body.comprovanteNome.trim().slice(0, 140)
        : null;

    const repetirMeses = Math.max(1, Math.min(48, Math.trunc(Number(body?.repetirMeses) || 1)));

    if (valor <= 0 || !descricao) {
      return NextResponse.json({ error: 'Informe descrição e valor maior que zero.' }, { status: 400 });
    }

    const adicionarMesesData = (isoDate: string, mesesAdd: number): string => {
      if (mesesAdd === 0) return isoDate;
      const [y, m, d] = isoDate.split('-').map(Number);
      const alvo = new Date(Date.UTC(y, m - 1 + mesesAdd, 1));
      const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
      const diaFinal = Math.min(d, ultimoDia);
      return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}-${String(diaFinal).padStart(2, '0')}`;
    };

    const idsCriados: string[] = [];
    for (let i = 0; i < repetirMeses; i++) {
      const id = crypto.randomUUID();
      idsCriados.push(id);
      const dataParcela = adicionarMesesData(data, i);
      const descParcela =
        repetirMeses > 1
          ? `${descricao} (${i + 1}/${repetirMeses})`.slice(0, 140)
          : descricao;
      const statusParcela = i === 0 ? status : 'pendente';

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, comprovante_data, comprovante_nome, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'web', $14, $15, NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        phone,
        tipo,
        valor,
        categoria,
        formaPagamento,
        contaOuCartao,
        descParcela,
        dataParcela,
        statusParcela,
        dedutivelIrpf,
        i === 0 ? comprovanteData : null,
        i === 0 ? comprovanteNome : null
      );
      if (statusParcela === 'pendente' && tipo === 'despesa' && i < 12) {
        await sincronizarEventoLancamentoGoogleAgenda({
          userId: auth.session.userId,
          cleanPhone: phone,
          lancamentoId: id,
          descricao: descParcela,
          valor,
          data: dataParcela,
          categoria,
          origem: 'web',
        }).catch(() => null);
      }
    }

    return NextResponse.json({ ok: true, id: idsCriados[0], ids: idsCriados, totalCriados: idsCriados.length });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar lançamento pessoal.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPessoaisTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const existentes = await db.$queryRawUnsafe<
      Array<{
        id: string;
        tipo: string;
        valor: number;
        categoria: string;
        forma_pagamento: string;
        conta_ou_cartao: string;
        descricao: string;
        data: string;
        status: string;
        dedutivel_irpf: boolean;
        origem: string;
      }>
    >(
      `SELECT id, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem
       FROM financas_pessoais_lancamentos
       WHERE id = $1 AND owner_key = ANY($2::text[])
       LIMIT 1`,
      id,
      allKeys
    );
    const atual = existentes[0];
    if (!atual) {
      return NextResponse.json({ error: 'Lançamento não encontrado.' }, { status: 404 });
    }

    const novoTipo = body?.tipo === 'receita' || body?.tipo === 'despesa' ? String(body.tipo) : String(atual.tipo);
    const novoValor =
      body?.valor !== undefined && Number(body.valor) > 0
        ? Math.round(Number(body.valor) * 100) / 100
        : Number(atual.valor || 0);
    const novaCategoria =
      typeof body?.categoria === 'string' && body.categoria.trim()
        ? body.categoria.trim().slice(0, 60)
        : String(atual.categoria || 'Outros');
    const novaFormaPagamento =
      typeof body?.formaPagamento === 'string' && body.formaPagamento.trim()
        ? body.formaPagamento.trim().slice(0, 40)
        : String(atual.forma_pagamento || 'PIX');
    const novaContaOuCartao =
      typeof body?.contaOuCartao === 'string'
        ? body.contaOuCartao.trim().slice(0, 60)
        : String(atual.conta_ou_cartao || '');
    const novaDescricao =
      typeof body?.descricao === 'string' && body.descricao.trim()
        ? body.descricao.trim().slice(0, 140)
        : String(atual.descricao || '');
    const novaData = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.data || ''))
      ? String(body.data)
      : String(atual.data || '');
    const novoStatus =
      body?.status === 'pago' || body?.status === 'pendente'
        ? String(body.status)
        : String(atual.status || 'pago');
    const novoDedutivelIrpf =
      typeof body?.dedutivelIrpf === 'boolean'
        ? body.dedutivelIrpf
        : Boolean(atual.dedutivel_irpf);

    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_lancamentos
       SET tipo = $2, valor = $3, categoria = $4, forma_pagamento = $5,
           conta_ou_cartao = $6, descricao = $7, data = $8, status = $9, dedutivel_irpf = $10
       WHERE id = $1 AND owner_key = ANY($11::text[])`,
      id,
      novoTipo,
      novoValor,
      novaCategoria,
      novaFormaPagamento,
      novaContaOuCartao,
      novaDescricao,
      novaData,
      novoStatus,
      novoDedutivelIrpf,
      allKeys
    );

    if (extrairGrupoTransferencia(atual.origem)) {
      await db
        .$executeRawUnsafe(
          `UPDATE financas_pessoais_lancamentos
           SET valor = $1, data = $2, status = $3
           WHERE owner_key = ANY($4::text[]) AND origem = $5 AND id <> $6`,
          novoValor,
          novaData,
          novoStatus,
          allKeys,
          atual.origem,
          id
        )
        .catch(() => {});
    }

    const dividaAtualizada = await sincronizarBaixaParcelaDivida({
      origem: atual.origem,
      statusAnterior: String(atual.status || 'pendente'),
      statusNovo: novoStatus,
      valorPago: novoValor,
      allKeys,
    }).catch(() => null);

    if (
      typeof body?.comprovanteData === 'string' &&
      body.comprovanteData.startsWith('data:') &&
      body.comprovanteData.length <= 4 * 1024 * 1024
    ) {
      const nome = typeof body?.comprovanteNome === 'string' ? body.comprovanteNome.trim().slice(0, 140) : 'Documento_IRPF.pdf';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_lancamentos
         SET comprovante_data = $2, comprovante_nome = $3
         WHERE id = $1 AND owner_key = ANY($4::text[])`,
        id,
        body.comprovanteData,
        nome,
        allKeys
      );
    }
    return NextResponse.json({ ok: true, dividaAtualizada });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais:', error);
    return NextResponse.json({ error: 'Erro ao atualizar lançamento.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPessoaisTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const id = (url.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const rows = await db.$queryRawUnsafe<Array<{ origem: string | null }>>(
      `SELECT origem FROM financas_pessoais_lancamentos WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
      id,
      allKeys
    );
    const origem = rows[0]?.origem || '';
    let removidos = 0;

    if (extrairGrupoTransferencia(origem)) {
      const resDel = await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND origem = $2`,
        allKeys,
        origem
      );
      removidos = Number(resDel || 0);
    } else {
      const resDel = await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_lancamentos WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys
      );
      removidos = Number(resDel || 0);
    }
    return NextResponse.json({ ok: true, removidos });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais:', error);
    return NextResponse.json({ error: 'Erro ao excluir lançamento.' }, { status: 500 });
  }
}
