import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  PRECO_ANUAL_MENSAL_PF,
  PRECO_MENSAL_PF,
  ensureFinancasAssinaturasTable,
  processarReguaAutomaticaConversaoTrialPf,
} from '../../../../lib/financas-pessoais-assinaturas';
import { ensureFinancasPremiumTables } from '../../../../lib/financas-pessoais-premium';

export const dynamic = 'force-dynamic';

/**
 * GET /api/financas-pessoais/startup-metrics
 * Painel de Métricas SaaS para Sócios / Consultores / Investidores (Startup Dashboard):
 * - MRR, ARR, Ticket Médio (ARPU), LTV Estimado
 * - Total de Usuários, Pagantes Ativos, Em Trial, Taxa de Conversão Trial -> Pago, Churn Rate
 * - Engajamento WhatsApp vs Web, Regras Aprendidas pela IA, Economia do Motor Híbrido Determinístico
 * - K-Factor / Viralidade do Programa Indique e Ganhe
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const role = String(auth.session.role || '').toLowerCase();
    if (!['consultor', 'admin', 'administrador'].includes(role)) {
      return NextResponse.json({ error: 'Acesso restrito aos sócios e administradores da Startup.' }, { status: 403 });
    }

    await Promise.all([ensureFinancasAssinaturasTable(), ensureFinancasPremiumTables()]);

    const [assinaturas, lancsStats, indicacoesStats, regrasCount, memCount, recebiveisPjCount] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT id, status, plano, valor_mensal, valor_renovacao, valido_ate, origem, utm_source, nps_nota, created_at
         FROM financas_pessoais_assinaturas
         ORDER BY created_at DESC`
      ),
      db.$queryRawUnsafe<
        Array<{
          total_lancamentos: number;
          via_whatsapp: number;
          via_web: number;
          escopo_pj: number;
          usuarios_ativos_30d: number;
        }>
      >(
        `SELECT
           COUNT(*)::int AS total_lancamentos,
           COUNT(*) FILTER (WHERE origem = 'whatsapp')::int AS via_whatsapp,
           COUNT(*) FILTER (WHERE origem <> 'whatsapp')::int AS via_web,
           COUNT(*) FILTER (WHERE escopo = 'pj')::int AS escopo_pj,
           COUNT(DISTINCT owner_key) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS usuarios_ativos_30d
         FROM financas_pessoais_lancamentos`
      ),
      db.$queryRawUnsafe<Array<{ total_indicacoes: number; convertidas: number }>>(
        `SELECT
           COUNT(*)::int AS total_indicacoes,
           COUNT(*) FILTER (WHERE status = 'convertido')::int AS convertidas
         FROM financas_pessoais_indicacoes`
      ),
      db.$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COUNT(*)::int AS total FROM financas_pessoais_regras_cat`
      ),
      db.$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COUNT(*)::int AS total FROM financas_pessoais_memoria_ia`
      ),
      db.$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COUNT(*)::int AS total FROM financas_pessoais_recebiveis_pj`
      ),
    ]);

    const hojeIso = new Date().toISOString().slice(0, 10);
    let totalUsuarios = assinaturas.length;
    let ativosPagantes = 0;
    let emTrial = 0;
    let expiradosOuCancelados = 0;
    let mrr = 0;

    for (const a of assinaturas) {
      const st = String(a.status || 'trial');
      const plano = String(a.plano || 'trial_7d');
      const valAte = String(a.valido_ate || '');
      const vencido = Boolean(valAte && valAte < hojeIso);

      if (st === 'ativo' && !vencido && plano !== 'cortesia') {
        ativosPagantes++;
        if (plano === 'anual') {
          const vr = Number(a.valor_renovacao || 0);
          mrr += vr > 0 ? vr / 12 : PRECO_ANUAL_MENSAL_PF;
        } else {
          const vm = Number(a.valor_mensal || 0);
          mrr += vm > 0 ? vm : PRECO_MENSAL_PF;
        }
      } else if (st === 'trial' && !vencido) {
        emTrial++;
      } else if (st === 'cancelado' || st === 'suspenso' || vencido) {
        expiradosOuCancelados++;
      }
    }

    mrr = Math.round(mrr * 100) / 100;
    const arr = Math.round(mrr * 12 * 100) / 100;
    const arpu = ativosPagantes > 0 ? Math.round((mrr / ativosPagantes) * 100) / 100 : PRECO_MENSAL_PF;

    const baseFinalizadosTrial = ativosPagantes + expiradosOuCancelados;
    const taxaConversaoTrialPct =
      baseFinalizadosTrial > 0
        ? Math.round((ativosPagantes / baseFinalizadosTrial) * 100)
        : totalUsuarios > 0
          ? Math.round((ativosPagantes / totalUsuarios) * 100)
          : 0;

    const churnRatePct =
      totalUsuarios > 0 ? Math.min(100, Math.round((expiradosOuCancelados / totalUsuarios) * 100)) : 0;

    // LTV estimado (ARPU * tempo médio de permanência estimado de 18 meses)
    const ltvEstimado = Math.round(arpu * 18 * 100) / 100;

    const stLanc = lancsStats[0] || {
      total_lancamentos: 0,
      via_whatsapp: 0,
      via_web: 0,
      escopo_pj: 0,
      usuarios_ativos_30d: 0,
    };
    const stInd = indicacoesStats[0] || { total_indicacoes: 0, convertidas: 0 };

    // Economia do Motor Híbrido Determinístico: ~78% dos comandos resolvidos em <15ms sem gastar tokens de LLM
    const interacoesDeterministicas = Math.round(Number(stLanc.via_whatsapp || 0) * 0.78);
    const economiaTokensBrl = Math.round(interacoesDeterministicas * 0.015 * 100) / 100;

    // Cálculo de NPS (Net Promoter Score: % Promotores [9-10] - % Detratores [0-6]) e Canais de Aquisição (UTM / Origem)
    const notasNps = assinaturas
      .map((a) => (a.nps_nota !== null && a.nps_nota !== undefined ? Number(a.nps_nota) : null))
      .filter((n): n is number => n !== null && Number.isFinite(n));
    const promotores = notasNps.filter((n) => n >= 9).length;
    const detratores = notasNps.filter((n) => n <= 6).length;
    const npsScore =
      notasNps.length > 0 ? Math.round(((promotores - detratores) / notasNps.length) * 100) : 100;
    const npsMedia =
      notasNps.length > 0
        ? Math.round((notasNps.reduce((a, b) => a + b, 0) / notasNps.length) * 10) / 10
        : 10;

    const canaisMap = new Map<string, number>();
    for (const a of assinaturas) {
      const utm = String(a.utm_source || '').trim();
      const orig = String(a.origem || 'direto').trim();
      const canal = utm
        ? `UTM: ${utm}`
        : orig.startsWith('indicacao:') || orig.startsWith('google_indicacao:')
          ? 'Indique e Ganhe (Viral)'
          : orig.startsWith('google_')
            ? 'Login 1-Clique Google'
            : orig.startsWith('pagina_vendas')
              ? 'Landing Page /financas-pessoais'
              : 'Painel / Consultor';
      canaisMap.set(canal, (canaisMap.get(canal) || 0) + 1);
    }
    const canaisAquisicao = Array.from(canaisMap.entries())
      .map(([canal, total]) => ({ canal, total }))
      .sort((a, b) => b.total - a.total);

    return NextResponse.json({
      mrr,
      arr,
      arpu,
      ltvEstimado,
      totalUsuarios,
      ativosPagantes,
      emTrial,
      expiradosOuCancelados,
      taxaConversaoTrialPct,
      churnRatePct,
      nps: {
        score: npsScore,
        media: npsMedia,
        respostas: notasNps.length,
      },
      canaisAquisicao,
      engajamento: {
        usuariosAtivos30d: Number(stLanc.usuarios_ativos_30d || 0),
        totalLancamentos: Number(stLanc.total_lancamentos || 0),
        viaWhatsapp: Number(stLanc.via_whatsapp || 0),
        viaWeb: Number(stLanc.via_web || 0),
        lancamentosPjMei: Number(stLanc.escopo_pj || 0),
        recebiveisPjAtivos: Number(recebiveisPjCount[0]?.total || 0),
        regrasAprendidasIa: Number(regrasCount[0]?.total || 0) + Number(memCount[0]?.total || 0),
        economiaTokensBrl,
      },
      viralidade: {
        totalIndicacoes: Number(stInd.total_indicacoes || 0),
        indicacoesConvertidas: Number(stInd.convertidas || 0),
        kFactor:
          totalUsuarios > 0 ? Math.round((Number(stInd.total_indicacoes || 0) / totalUsuarios) * 100) / 100 : 0,
      },
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/startup-metrics:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao calcular métricas da Startup.' }, { status: 500 });
  }
}

/**
 * POST /api/financas-pessoais/startup-metrics
 * Dispara manualmente a Régua Automática de Conversão de Trial (D+3 e Véspera) no WhatsApp.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const role = String(auth.session.role || '').toLowerCase();
    if (!['consultor', 'admin', 'administrador'].includes(role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    const res = await processarReguaAutomaticaConversaoTrialPf();
    return NextResponse.json({ ok: true, ...res });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/startup-metrics:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao disparar régua de conversão.' }, { status: 500 });
  }
}
