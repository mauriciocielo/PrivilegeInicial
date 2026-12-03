import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensureFinancasPessoaisTables,
  resolverChavesFinancasUsuario,
} from '../../../../lib/financas-pessoais';
import { ensureFinancasPremiumTables } from '../../../../lib/financas-pessoais-premium';
import { ensureFinancasWealthTables } from '../../../../lib/financas-pessoais-wealth';
import {
  calcularDiagnostico503020,
  projetarFluxoCaixa12Meses,
  simularIndependenciaFire,
  simularQuitacaoDividas,
} from '../../../../lib/financas-pessoais-planejamento';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/planejamento?mes=YYYY-MM&aporteExtra=0&gastoAlvoFire=0&aporteFire=0&taxaReal=0.06&taxaRetirada=0.04
 * Retorna Projeção de Caixa 12 Meses, Diagnóstico 50/30/20, Simulador Avalanche vs Bola de Neve e FIRE.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([
      ensureFinancasPessoaisTables(),
      ensureFinancasPremiumTables(),
      ensureFinancasWealthTables(),
    ]);

    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const mesParam = (url.searchParams.get('mes') || '').trim();
    const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : new Date().toISOString().slice(0, 7);

    const aporteExtraParam = Number(url.searchParams.get('aporteExtra') || 0);
    const gastoAlvoFireParam = Number(url.searchParams.get('gastoAlvoFire') || 0);
    const aporteFireParam = Number(url.searchParams.get('aporteFire') || 0);
    const taxaRealParam = Number(url.searchParams.get('taxaReal') || 0.06);
    const taxaRetiradaParam = Number(url.searchParams.get('taxaRetirada') || 0.04);

    const hoje = new Date();
    const inicio3m = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 2, 1))
      .toISOString()
      .slice(0, 10);

    const [
      contasRaw,
      movimentosContasRaw,
      recorrenciasRaw,
      lancamentosRaw,
      dividasRaw,
      patrimonioRaw,
      perfilRaw,
    ] = await Promise.all([
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, nome, saldo_inicial FROM financas_pessoais_contas_bancarias WHERE owner_key = ANY($1::text[])`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT conta_ou_cartao, tipo, COALESCE(SUM(valor), 0)::float AS total
           FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND status = 'pago' AND conta_ou_cartao <> ''
           GROUP BY conta_ou_cartao, tipo`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT tipo, valor, descricao, categoria, dia_vencimento
           FROM financas_pessoais_recorrencias
           WHERE owner_key = ANY($1::text[]) AND ativo = TRUE`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT tipo, valor, categoria, descricao, data, status, COALESCE(escopo, 'pf') AS escopo
           FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND data >= $2
           ORDER BY data ASC`,
          allKeys,
          inicio3m
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, credor, tipo, saldo_devedor, taxa_juros_mensal, valor_parcela, parcelas_restantes
           FROM financas_pessoais_dividas
           WHERE owner_key = ANY($1::text[]) AND saldo_devedor > 0
           ORDER BY taxa_juros_mensal DESC`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT classe, valor_atual FROM financas_pessoais_patrimonio WHERE owner_key = ANY($1::text[])`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT renda_mensal FROM financas_pessoais_perfil WHERE owner_key = ANY($1::text[]) LIMIT 1`,
          allKeys
        )
        .catch(() => []),
    ]);

    // Saldo consolidado atual em contas bancárias
    let saldoInicialContas = 0;
    for (const c of contasRaw) {
      const nomeLower = String(c.nome || '').trim().toLowerCase();
      let movs = 0;
      for (const m of movimentosContasRaw) {
        if (String(m.conta_ou_cartao || '').trim().toLowerCase() === nomeLower) {
          movs += m.tipo === 'receita' ? Number(m.total || 0) : -Number(m.total || 0);
        }
      }
      saldoInicialContas += Number(c.saldo_inicial || 0) + movs;
    }

    const lancsPf = lancamentosRaw.filter((l) => String(l.escopo || 'pf') === 'pf');
    const lancsMes = lancsPf.filter((l) => String(l.data || '').startsWith(mes));
    const receitasMes = lancsMes
      .filter((l) => l.tipo === 'receita')
      .reduce((acc, l) => acc + Number(l.valor || 0), 0);
    const despesasMesList = lancsMes
      .filter((l) => l.tipo === 'despesa')
      .map((l) => ({
        categoria: String(l.categoria || 'Outros'),
        valor: Number(l.valor || 0),
        descricao: String(l.descricao || ''),
      }));

    // Médias dos últimos 3 meses para fallback quando não há recorrências cadastradas
    const receitas3m = lancsPf
      .filter((l) => l.tipo === 'receita' && String(l.data || '') <= `${mes}-31`)
      .reduce((acc, l) => acc + Number(l.valor || 0), 0);
    const despesas3m = lancsPf
      .filter((l) => l.tipo === 'despesa' && String(l.data || '') <= `${mes}-31`)
      .reduce((acc, l) => acc + Number(l.valor || 0), 0);
    const mediaReceitaFallback = Math.round((receitas3m / 3) * 100) / 100;
    const mediaDespesaFallback = Math.round((despesas3m / 3) * 100) / 100;

    // Se ainda não há contas cadastradas, usa fluxo líquido do mês como ponto de partida
    if (contasRaw.length === 0) {
      const totalDespMes = despesasMesList.reduce((acc, d) => acc + d.valor, 0);
      saldoInicialContas = Math.round((receitasMes - totalDespMes) * 100) / 100;
    }

    const recorrencias = recorrenciasRaw.map((r) => ({
      tipo: (r.tipo === 'receita' ? 'receita' : 'despesa') as 'receita' | 'despesa',
      valor: Number(r.valor || 0),
      descricao: String(r.descricao || ''),
      categoria: String(r.categoria || ''),
      diaVencimento: Number(r.dia_vencimento || 5),
    }));

    const dividas = dividasRaw.map((d) => ({
      id: String(d.id),
      credor: String(d.credor || 'Dívida'),
      tipo: String(d.tipo || 'emprestimo'),
      saldoDevedor: Number(d.saldo_devedor || 0),
      taxaJurosMensal: Number(d.taxa_juros_mensal || 0),
      valorParcela: Number(d.valor_parcela || 0),
      parcelasRestantes: Number(d.parcelas_restantes || 1),
    }));

    const lancamentosFuturos = lancsPf
      .filter((l) => String(l.data || '') >= `${mes}-01`)
      .map((l) => ({
        tipo: (l.tipo === 'receita' ? 'receita' : 'despesa') as 'receita' | 'despesa',
        valor: Number(l.valor || 0),
        data: String(l.data || ''),
        status: String(l.status || 'pago'),
        descricao: String(l.descricao || ''),
        categoria: String(l.categoria || ''),
      }));

    const projecao12m = projetarFluxoCaixa12Meses({
      saldoInicial: saldoInicialContas,
      mesBase: mes,
      recorrencias,
      lancamentosFuturos,
      dividas,
      mediaReceitaFallback,
      mediaDespesaFallback,
    });

    const rendaPerfil = Number(perfilRaw[0]?.renda_mensal || 0);
    const recReceitasTotal = recorrencias
      .filter((r) => r.tipo === 'receita')
      .reduce((acc, r) => acc + r.valor, 0);
    const rendaMensalBase = Math.max(receitasMes, rendaPerfil, recReceitasTotal);

    const regra503020 = calcularDiagnostico503020({
      rendaMensal: rendaMensalBase,
      despesas: despesasMesList,
    });

    const simulacaoDividas = simularQuitacaoDividas({
      dividas,
      aporteExtraMensal: Number.isFinite(aporteExtraParam) && aporteExtraParam > 0 ? aporteExtraParam : 0,
      mesBase: mes,
    });

    const patrimonioInvestido = patrimonioRaw.reduce((acc, p) => acc + Math.max(0, Number(p.valor_atual || 0)), 0);
    const despesasMesTotal = despesasMesList.reduce((acc, d) => acc + d.valor, 0);
    const gastoMensalAuto =
      gastoAlvoFireParam > 0
        ? gastoAlvoFireParam
        : Math.max(2500, Math.round((despesasMesTotal || mediaDespesaFallback || 4500) * 100) / 100);
    const aporteFireAuto =
      aporteFireParam > 0
        ? aporteFireParam
        : Math.max(500, Math.round(Math.max(0, rendaMensalBase - gastoMensalAuto) * 100) / 100);

    const fire = simularIndependenciaFire({
      patrimonioInvestido,
      gastoMensalAlvo: gastoMensalAuto,
      aporteMensal: aporteFireAuto,
      taxaJurosRealAnual: Number.isFinite(taxaRealParam) && taxaRealParam > 0 ? taxaRealParam : 0.06,
      taxaRetiradaSeguraAnual: Number.isFinite(taxaRetiradaParam) && taxaRetiradaParam > 0 ? taxaRetiradaParam : 0.04,
    });

    return NextResponse.json({
      mes,
      resumoBase: {
        saldoInicialContas: Math.round(saldoInicialContas * 100) / 100,
        rendaMensalBase: Math.round(rendaMensalBase * 100) / 100,
        patrimonioInvestido: Math.round(patrimonioInvestido * 100) / 100,
        quantidadeRecorrencias: recorrencias.length,
        quantidadeDividasAtivas: dividas.length,
      },
      projecao12m,
      regra503020,
      simulacaoDividas,
      fire,
    });
  } catch (err) {
    captureError(err);
    return NextResponse.json({ error: 'Erro ao calcular planejamento financeiro 360°.' }, { status: 500 });
  }
}
