'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Copy,
  CreditCard,
  Flame,
  Landmark,
  LineChart as LineChartIcon,
  Plane,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';
import type {
  ResultadoFire,
  ResultadoProjecao12m,
  ResultadoRegra503020,
  ResultadoSimulacaoDividas,
} from '../lib/financas-pessoais-planejamento';
import type { AuditoriaAntiGolpeResultado } from '../lib/financas-pessoais-superpoderes';

interface PlanejamentoApiResponse {
  mes: string;
  resumoBase: {
    saldoInicialContas: number;
    rendaMensalBase: number;
    patrimonioInvestido: number;
    quantidadeRecorrencias: number;
    quantidadeDividasAtivas: number;
  };
  projecao12m: ResultadoProjecao12m;
  regra503020: ResultadoRegra503020;
  simulacaoDividas: ResultadoSimulacaoDividas;
  fire: ResultadoFire;
}

interface SuperpoderesApiResponse {
  mes: string;
  assinaturas: {
    itens: Array<{
      nome: string;
      valor: number;
      tipo: 'tarifa' | 'assinatura' | 'plano';
      origem: string;
      vezes: number;
      scriptRenegociacao: string;
    }>;
    totalMensal: number;
    totalAnual: number;
    economiaAlvoMensal: number;
  };
  inflacaoPessoal: {
    mediaVariacaoPct: number;
    totalRegistros: number;
    comparativos: Array<{
      produto: string;
      precoAtual: number;
      precoAnterior: number;
      dataAtual: string;
      dataAnterior: string;
      localAtual: string;
      variacaoPct: number;
    }>;
    itensRecentes: Array<{ id: string; nome: string; preco: number; local: string; data: string }>;
  };
  acertoCasal: {
    mes: string;
    nomeA: string;
    nomeB: string;
    totalA: number;
    totalB: number;
    totalGeral: number;
    cotaJusta5050: number;
    diferencaPix: number;
    quemPaga: string | null;
    quemRecebe: string | null;
    itensCompartilhados: Array<{
      id: string;
      data: string;
      descricao: string;
      categoria: string;
      valor: number;
      pagador: 'A' | 'B';
      pagadorNome: string;
    }>;
    despesasMesParaMarcar: Array<{
      id: string;
      data: string;
      descricao: string;
      categoria: string;
      valor: number;
      compartilhado: boolean;
      pagadorNome: string;
    }>;
  };
  viagens: {
    ativa: {
      id: string;
      destino: string;
      orcamento: number;
      inicio: string;
      fim: string | null;
      ativa: boolean;
      totalGasto: number;
      pctOrcamento: number;
      categorias: Array<{ categoria: string; total: number; qtd: number }>;
    } | null;
    historico: Array<{
      id: string;
      destino: string;
      orcamento: number;
      inicio: string;
      fim: string | null;
      totalGasto: number;
    }>;
  };
  pedidosContador: Array<{
    id: string;
    tipo: string;
    resumo: string;
    status: string;
    responsavel: string;
    createdAt: string;
  }>;
}

const cardStyle: React.CSSProperties = {
  background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
  borderRadius: 16,
  padding: 20,
  marginBottom: 18,
};

const subCardStyle: React.CSSProperties = {
  background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
  borderRadius: 12,
  padding: 14,
};

// ============================================================================
// ABA 1: PLANEJAMENTO 360° (PROJEÇÃO 12M, 50/30/20, DÍVIDAS & FIRE)
// ============================================================================

export function Planejamento360Tab({ mes }: { mes: string }) {
  const [dados, setDados] = useState<PlanejamentoApiResponse | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aporteExtraDividas, setAporteExtraDividas] = useState<number>(0);
  const [gastoAlvoFire, setGastoAlvoFire] = useState<string>('');
  const [aporteFire, setAporteFire] = useState<string>('');
  const [taxaRealFire, setTaxaRealFire] = useState<string>('6');
  const [mostrarTabela12m, setMostrarTabela12m] = useState(false);

  const carregar = useCallback(
    async (opts?: { extra?: number; gasto?: string; aporte?: string; taxa?: string }) => {
      setCarregando(true);
      try {
        const qs = new URLSearchParams({ mes });
        const ex = opts?.extra ?? aporteExtraDividas;
        if (ex > 0) qs.set('aporteExtra', String(ex));
        const gf = Number(opts?.gasto ?? gastoAlvoFire);
        if (gf > 0) qs.set('gastoAlvoFire', String(gf));
        const af = Number(opts?.aporte ?? aporteFire);
        if (af > 0) qs.set('aporteFire', String(af));
        const tr = Number(opts?.taxa ?? taxaRealFire);
        if (tr > 0) qs.set('taxaReal', String(tr / 100));

        const res = await fetch(`/api/financas-pessoais/planejamento?${qs.toString()}`);
        const d = await res.json().catch(() => null);
        if (!res.ok || !d) {
          toast.error(d?.error || 'Não foi possível carregar o planejamento 360°.');
          return;
        }
        setDados(d);
        if (!gastoAlvoFire && d.fire?.gastoMensalAlvo) {
          setGastoAlvoFire(String(Math.round(d.fire.gastoMensalAlvo)));
        }
        if (!aporteFire && d.fire?.aporteMensal) {
          setAporteFire(String(Math.round(d.fire.aporteMensal)));
        }
      } catch {
        toast.error('Erro de conexão ao carregar o planejamento.');
      } finally {
        setCarregando(false);
      }
    },
    [mes, aporteExtraDividas, gastoAlvoFire, aporteFire, taxaRealFire]
  );

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mes]);

  if (carregando && !dados) {
    return (
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontSize: 13.5 }}>
          <RefreshCw size={16} className="animate-spin" /> Projetando seus próximos 12 meses, regra 50/30/20, dívidas e cenário FIRE...
        </div>
      </div>
    );
  }

  if (!dados) return null;

  const { projecao12m, regra503020, simulacaoDividas, fire, resumoBase } = dados;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Topo Obsidian + Bento KPIs */}
      <div className="saas-bento-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 14 }}>
        <div className="saas-obsidian-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--dk-tx-a88948, #a88948)' }}>
              Projeção 12 Meses
            </span>
            <Compass size={16} color="#a88948" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: '#ffffff', fontVariantNumeric: 'tabular-nums' }}>
            {fmt.currency(projecao12m.saldoFinal12m)}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', marginTop: 4 }}>
            Saldo inicial {fmt.currency(projecao12m.saldoInicial)} · média{' '}
            <strong style={{ color: projecao12m.mediaSaldoMensal >= 0 ? '#86efac' : '#fca5a5' }}>
              {projecao12m.mediaSaldoMensal >= 0 ? '+' : ''}
              {fmt.currency(projecao12m.mediaSaldoMensal)}/mês
            </strong>
          </div>
        </div>

        <div className="saas-bento-kpi-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Taxa Real de Poupança
            </span>
            <Scale size={16} color="#600000" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', fontVariantNumeric: 'tabular-nums' }}>
            {regra503020.taxaPoupancaReal}%
          </div>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            Base renda {fmt.currency(regra503020.rendaConsiderada)} · meta 20%
          </div>
        </div>

        <div className="saas-bento-kpi-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Passivo & Quitação
            </span>
            <CreditCard size={16} color="#600000" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: simulacaoDividas.totalSaldoDevedor > 0 ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-15803d, #15803d)', fontVariantNumeric: 'tabular-nums' }}>
            {fmt.currency(simulacaoDividas.totalSaldoDevedor)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            {simulacaoDividas.totalSaldoDevedor > 0
              ? `${simulacaoDividas.avalanche.mesesParaQuitar}m no Avalanche · economiza ${fmt.currency(simulacaoDividas.avalanche.jurosEconomizadosVsMinimo)}`
              : 'Sem dívidas cadastradas · patrimônio livre'}
          </div>
        </div>

        <div className="saas-bento-kpi-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Liberdade Financeira (FIRE)
            </span>
            <Flame size={16} color="#a88948" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', fontVariantNumeric: 'tabular-nums' }}>
            {fire.progressoPct}%
          </div>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            Alvo {fmt.currency(fire.numeroLiberdade)} ·{' '}
            {fire.anosParaFire !== null ? `${fire.anosParaFire} anos (${fire.anoEstimado})` : 'Defina aportes'}
          </div>
        </div>
      </div>

      {/* 1. Projeção de Fluxo de Caixa 12 Meses */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <LineChartIcon size={18} color="#600000" /> Projeção de Fluxo de Caixa — Próximos 12 Meses
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Combina suas {resumoBase.quantidadeRecorrencias} conta(s) fixa(s)/receita(s) recorrente(s), parcelas de dívidas e lançamentos futuros agendados. Reserva ideal (6 meses): <strong>{fmt.currency(projecao12m.reservaSugerida6Meses)}</strong>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {projecao12m.mesesNegativos > 0 && (
              <span style={{ fontSize: 12, fontWeight: 700, padding: '5px 10px', borderRadius: 999, background: 'var(--dk-bg-fef2f2, #fef2f2)', color: 'var(--dk-tx-b91c1c, #b91c1c)', border: '1px solid var(--dk-bd-fecaca, #fecaca)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <AlertTriangle size={13} /> {projecao12m.mesesNegativos} mês(es) no vermelho
              </span>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setMostrarTabela12m((v) => !v)}
              style={{ fontSize: 12, padding: '6px 12px', borderRadius: 8 }}
            >
              {mostrarTabela12m ? 'Ocultar tabela' : 'Detalhar mês a mês'}
            </button>
          </div>
        </div>

        <div style={{ width: '100%', height: 270 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={projecao12m.meses} margin={{ top: 10, right: 14, left: 6, bottom: 0 }}>
              <defs>
                <linearGradient id="fpGoldGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a88948" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#a88948" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e6e4de" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11.5, fill: '#6e6c66' }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => `R$ ${(Number(v) / 1000).toFixed(0)}k`}
                tick={{ fontSize: 11, fill: '#6e6c66' }}
                axisLine={false}
                tickLine={false}
                width={64}
              />
              <ReferenceLine y={0} stroke="#b91c1c" strokeDasharray="4 4" />
              <Tooltip
                formatter={(value: any, name: any) => [
                  fmt.currency(Number(value || 0)),
                  name === 'saldoAcumulado' ? 'Saldo Acumulado' : name === 'receitasPrevistas' ? 'Entradas' : 'Saídas',
                ]}
                contentStyle={{ borderRadius: 10, border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', fontSize: 12.5 }}
              />
              <Area
                type="monotone"
                dataKey="saldoAcumulado"
                stroke="#600000"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#fpGoldGrad)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {mostrarTabela12m && (
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th style={{ textAlign: 'right' }}>Entradas Previstas</th>
                  <th style={{ textAlign: 'right' }}>Fixas</th>
                  <th style={{ textAlign: 'right' }}>Agendadas + Dívidas</th>
                  <th style={{ textAlign: 'right' }}>Saldo do Mês</th>
                  <th style={{ textAlign: 'right' }}>Caixa Acumulado</th>
                </tr>
              </thead>
              <tbody>
                {projecao12m.meses.map((m) => (
                  <tr key={m.mes}>
                    <td style={{ fontWeight: 700 }}>{m.label}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--dk-tx-15803d, #15803d)' }}>
                      {fmt.currency(m.receitasPrevistas)}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt.currency(m.despesasFixas)}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {fmt.currency(m.despesasAgendadas + m.parcelasDividas)}
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: m.saldoMes >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)',
                      }}
                    >
                      {m.saldoMes >= 0 ? '+' : ''}
                      {fmt.currency(m.saldoMes)}
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        color: m.alertaNegativo ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-141413, #141413)',
                      }}
                    >
                      {fmt.currency(m.saldoAcumulado)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 2. Diagnóstico Orçamentário 50 / 30 / 20 */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Scale size={18} color="#600000" /> Diagnóstico Orçamentário 50 / 30 / 20
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Comparação real do seu mês ({mes}) contra o padrão Private Banking de equilíbrio patrimonial.
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 14 }}>
          {regra503020.buckets.map((b) => {
            const corStatus =
              b.status === 'saudavel' ? '#15803d' : b.status === 'atencao' ? '#b45309' : '#b91c1c';
            const bgStatus =
              b.status === 'saudavel' ? '#f0fdf4' : b.status === 'atencao' ? '#fffbeb' : '#fef2f2';
            const barColor =
              b.chave === 'investimentos' ? '#a88948' : b.status === 'saudavel' ? '#141413' : corStatus;
            return (
              <div key={b.chave} style={subCardStyle}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)' }}>{b.titulo}</span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 999,
                      color: corStatus,
                      background: bgStatus,
                    }}
                  >
                    Meta {b.metaPct}%
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
                  <span style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', fontVariantNumeric: 'tabular-nums' }}>
                    {b.pctRenda}%
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontVariantNumeric: 'tabular-nums' }}>
                    {fmt.currency(b.valor)}
                  </span>
                </div>
                <div style={{ height: 7, background: 'var(--dk-bg-e6e4de, #e6e4de)', borderRadius: 999, overflow: 'hidden', marginBottom: 10 }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, Math.max(0, b.pctRenda))}%`,
                      background: barColor,
                      borderRadius: 999,
                    }}
                  />
                </div>
                {b.topCategorias.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {b.topCategorias.map((tc) => (
                      <div key={tc.categoria} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                        <span>{tc.categoria}</span>
                        <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(tc.valor)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Sem lançamentos nesta faixa neste mês.</div>
                )}
              </div>
            );
          })}
        </div>

        {regra503020.recomendacoes.length > 0 && (
          <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 10, background: 'var(--dk-bg-faf7f2, #faf7f2)', border: '1px solid var(--dk-bd-e7dec8, #e7dec8)', fontSize: 12.5, color: 'var(--dk-tx-141413, #141413)' }}>
            <strong style={{ color: 'var(--dk-tx-600000, #600000)' }}>Leitura do Léo:</strong> {regra503020.recomendacoes.join(' ')}
          </div>
        )}
      </div>

      {/* 3. Quitador Inteligente de Dívidas (Avalanche vs Bola de Neve) */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <TrendingDown size={18} color="#600000" /> Simulador de Quitação: Avalanche vs Bola de Neve
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Teste quanto tempo e quantos reais de juros você economiza acelerando suas dívidas com um aporte extra mensal.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Aporte Extra (R$/mês):</label>
            <input
              type="number"
              min={0}
              step={100}
              className="form-control"
              value={aporteExtraDividas}
              onChange={(e) => setAporteExtraDividas(Math.max(0, Number(e.target.value || 0)))}
              style={{ width: 120 }}
            />
            <button
              type="button"
              className="btn"
              onClick={() => carregar({ extra: aporteExtraDividas })}
              style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12.5 }}
            >
              Simular
            </button>
          </div>
        </div>

        {simulacaoDividas.totalSaldoDevedor <= 0 ? (
          <div style={{ ...subCardStyle, display: 'flex', alignItems: 'center', gap: 10, color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600 }}>
            <CheckCircle2 size={18} /> Nenhuma dívida ativa com saldo devedor encontrada! Cadastre financiamentos ou cartões em &quot;Cartões & Dívidas&quot; para simular quitação acelerada.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))', gap: 14 }}>
            {[simulacaoDividas.avalanche, simulacaoDividas.bolaDeNeve].map((est) => {
              const ehRec = simulacaoDividas.estrategiaRecomendada === est.nome;
              return (
                <div
                  key={est.nome}
                  style={{
                    ...subCardStyle,
                    border: ehRec ? '1.5px solid #a88948' : '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                    background: ehRec ? 'var(--dk-bg-fcfaf6, #fcfaf6)' : 'var(--dk-bg-f6f5f2, #f6f5f2)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 14, color: 'var(--dk-tx-141413, #141413)' }}>{est.titulo}</strong>
                    {ehRec && (
                      <span style={{ fontSize: 10.5, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: '#141413', color: 'var(--dk-tx-a88948, #a88948)' }}>
                        RECOMENDADO
                      </span>
                    )}
                  </div>
                  <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{est.subtitulo}</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Prazo Total</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)' }}>{est.mesesParaQuitar} meses</div>
                    </div>
                    <div>
                      <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Economia vs Mínimo</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', fontVariantNumeric: 'tabular-nums' }}>
                        {fmt.currency(est.jurosEconomizadosVsMinimo)}
                      </div>
                    </div>
                  </div>
                  {est.primeiraPrioridade && (
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-141413, #141413)', paddingTop: 8, borderTop: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
                      <strong>1º Alvo:</strong> {est.primeiraPrioridade.credor} ({est.primeiraPrioridade.taxaJurosMensal}% a.m. · {fmt.currency(est.primeiraPrioridade.saldoDevedor)})
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Simulador FIRE / Independência Financeira */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Flame size={18} color="#a88948" /> Simulador FIRE — Independência Financeira
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Calcula o patrimônio necessário para viver de renda passiva real (regra dos 4% ao ano acima da inflação).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', width: '100%' }}>
            <div style={{ flex: '1 1 130px', minWidth: 0 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block' }}>Gasto Alvo (R$/mês)</label>
              <input
                type="number"
                className="form-control"
                value={gastoAlvoFire}
                onChange={(e) => setGastoAlvoFire(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ flex: '1 1 130px', minWidth: 0 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block' }}>Aporte (R$/mês)</label>
              <input
                type="number"
                className="form-control"
                value={aporteFire}
                onChange={(e) => setAporteFire(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
            <div style={{ flex: '0 1 100px', minWidth: 80 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block' }}>Juro Real (%)</label>
              <input
                type="number"
                step="0.5"
                className="form-control"
                value={taxaRealFire}
                onChange={(e) => setTaxaRealFire(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => carregar({ gasto: gastoAlvoFire, aporte: aporteFire, taxa: taxaRealFire })}
              style={{ background: '#141413', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 12.5 }}
            >
              Recalcular FIRE
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))', gap: 10, marginBottom: 14 }}>
          <div style={subCardStyle}>
            <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontWeight: 700 }}>NÚMERO DA LIBERDADE</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', fontVariantNumeric: 'tabular-nums' }}>
              {fmt.currency(fire.numeroLiberdade)}
            </div>
          </div>
          <div style={subCardStyle}>
            <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontWeight: 700 }}>PATRIMÔNIO ATUAL</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', fontVariantNumeric: 'tabular-nums' }}>
              {fmt.currency(fire.patrimonioInvestido)}
            </div>
          </div>
          <div style={subCardStyle}>
            <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontWeight: 700 }}>RENDA PASSIVA HOJE (4%)</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', fontVariantNumeric: 'tabular-nums' }}>
              {fmt.currency(fire.rendaPassivaMensalAtual)}/mês
            </div>
          </div>
          <div style={subCardStyle}>
            <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontWeight: 700 }}>HORIZONTE ESTIMADO</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-600000, #600000)', fontVariantNumeric: 'tabular-nums' }}>
              {fire.anosParaFire !== null ? `${fire.anosParaFire} anos (${fire.anoEstimado})` : 'Ajuste o aporte'}
            </div>
          </div>
        </div>

        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={fire.projecaoAnual} margin={{ top: 8, right: 14, left: 6, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e6e4de" vertical={false} />
              <XAxis dataKey="anoCalendario" tick={{ fontSize: 11.5, fill: '#6e6c66' }} axisLine={false} tickLine={false} />
              <YAxis
                tickFormatter={(v) => (Number(v) >= 1000000 ? `${(Number(v) / 1000000).toFixed(1)}M` : `${(Number(v) / 1000).toFixed(0)}k`)}
                tick={{ fontSize: 11, fill: '#6e6c66' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                formatter={(value: any, name: any) => [
                  fmt.currency(Number(value || 0)),
                  name === 'patrimonioProjetado' ? 'Patrimônio Projetado' : 'Alvo FIRE',
                ]}
              />
              <ReferenceLine y={fire.numeroLiberdade} stroke="#a88948" strokeDasharray="4 4" />
              <Area type="monotone" dataKey="patrimonioProjetado" stroke="#141413" strokeWidth={2.2} fill="#a88948" fillOpacity={0.18} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// ABA 2: CENTRAL LÉO & SUPERPODERES (ANTI-GOLPE, ASSINATURAS, INFLAÇÃO, CASAL, VIAGEM)
// ============================================================================

export function SuperpoderesSegurancaTab({ mes }: { mes: string }) {
  const [dados, setDados] = useState<SuperpoderesApiResponse | null>(null);
  const [carregando, setCarregando] = useState(true);

  // Escudo Anti-Golpe ao vivo
  const [codigoAuditoria, setCodigoAuditoria] = useState('');
  const [auditando, setAuditando] = useState(false);
  const [resultadoAuditoria, setResultadoAuditoria] = useState<AuditoriaAntiGolpeResultado | null>(null);

  // Novo item mercado
  const [novoProduto, setNovoProduto] = useState('');
  const [novoPreco, setNovoPreco] = useState('');
  const [novoLocal, setNovoLocal] = useState('');

  // Nova viagem
  const [viagemDestino, setViagemDestino] = useState('');
  const [viagemOrcamento, setViagemOrcamento] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch(`/api/financas-pessoais/superpoderes?mes=${encodeURIComponent(mes)}`);
      const d = await res.json().catch(() => null);
      if (!res.ok || !d) {
        toast.error(d?.error || 'Erro ao carregar Central de Superpoderes.');
        return;
      }
      setDados(d);
    } catch {
      toast.error('Erro de conexão ao carregar superpoderes.');
    } finally {
      setCarregando(false);
    }
  }, [mes]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const handleAuditarAntiGolpe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigoAuditoria.trim()) return;
    setAuditando(true);
    try {
      const res = await fetch('/api/financas-pessoais/superpoderes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'auditar_antigolpe', codigo: codigoAuditoria }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Falha na auditoria.');
        return;
      }
      setResultadoAuditoria(d.resultado);
    } finally {
      setAuditando(false);
    }
  };

  const handleAdicionarMercado = async (e: React.FormEvent) => {
    e.preventDefault();
    const preco = Number(String(novoPreco).replace(',', '.'));
    if (!novoProduto.trim() || !Number.isFinite(preco) || preco <= 0) {
      toast.error('Informe produto e preço válidos.');
      return;
    }
    const res = await fetch('/api/financas-pessoais/superpoderes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'registrar_itens_mercado',
        itens: [{ nome: novoProduto.trim(), preco }],
        local: novoLocal.trim(),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao registrar preço.');
      return;
    }
    setNovoProduto('');
    setNovoPreco('');
    toast.success(
      d.alertas?.length
        ? `Registrado! Alerta de variação: ${d.alertas[0].produto} (${d.alertas[0].variacaoPct >= 0 ? '+' : ''}${d.alertas[0].variacaoPct}%)`
        : 'Item catalogado no seu Radar de Inflação Pessoal.'
    );
    carregar();
  };

  const handleToggleCompartilhado = async (id: string, atual: boolean) => {
    const res = await fetch('/api/financas-pessoais/superpoderes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'toggle_compartilhado', lancamentoId: id, compartilhado: !atual }),
    });
    if (res.ok) {
      toast.success(!atual ? 'Marcado como conta da casa/casal.' : 'Removido do acerto do casal.');
      carregar();
    }
  };

  const handleIniciarViagem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viagemDestino.trim()) return;
    const res = await fetch('/api/financas-pessoais/superpoderes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'iniciar_viagem',
        destino: viagemDestino.trim(),
        orcamento: Number(String(viagemOrcamento || '0').replace(',', '.')) || 0,
      }),
    });
    if (res.ok) {
      setViagemDestino('');
      setViagemOrcamento('');
      toast.success('Modo Viagem ativado! Todo gasto lançado no WhatsApp será somado à viagem.');
      carregar();
    }
  };

  const handleEncerrarViagem = async (viagemId: string) => {
    const res = await fetch('/api/financas-pessoais/superpoderes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'encerrar_viagem', viagemId }),
    });
    if (res.ok) {
      toast.success('Viagem encerrada e arquivada no histórico.');
      carregar();
    }
  };

  const copiarTexto = (txt: string, msg: string) => {
    navigator.clipboard?.writeText(txt).then(
      () => toast.success(msg),
      () => toast.info(txt)
    );
  };

  if (carregando && !dados) {
    return (
      <div style={cardStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--dk-tx-6e6c66, #6e6c66)', fontSize: 13.5 }}>
          <RefreshCw size={16} className="animate-spin" /> Carregando Central Léo, Escudo Anti-Golpe, Assinaturas e Radar...
        </div>
      </div>
    );
  }

  if (!dados) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Bento Resumo */}
      <div className="saas-bento-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 14 }}>
        <div className="saas-obsidian-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--dk-tx-a88948, #a88948)' }}>
              Assinaturas & Tarifas
            </span>
            <Sparkles size={16} color="#a88948" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>
            {fmt.currency(dados.assinaturas.totalMensal)}/mês
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.72)', marginTop: 4 }}>
            {dados.assinaturas.itens.length} recorrente(s) · potencial economia{' '}
            <strong style={{ color: '#86efac' }}>{fmt.currency(dados.assinaturas.economiaAlvoMensal)}/mês</strong>
          </div>
        </div>

        <div className="saas-bento-kpi-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Inflação Pessoal (Cesta)
            </span>
            <ShoppingCart size={16} color="#600000" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: dados.inflacaoPessoal.mediaVariacaoPct > 0 ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-15803d, #15803d)', fontVariantNumeric: 'tabular-nums' }}>
            {dados.inflacaoPessoal.comparativos.length > 0
              ? `${dados.inflacaoPessoal.mediaVariacaoPct >= 0 ? '+' : ''}${dados.inflacaoPessoal.mediaVariacaoPct}%`
              : `${dados.inflacaoPessoal.totalRegistros} itens`}
          </div>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            {dados.inflacaoPessoal.comparativos.length} produto(s) comparados entre compras
          </div>
        </div>

        <div className="saas-bento-kpi-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Acerto Casal / Sócios
            </span>
            <Users size={16} color="#600000" />
          </div>
          <div className="saas-kpi-big" style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', fontVariantNumeric: 'tabular-nums' }}>
            {fmt.currency(dados.acertoCasal.diferencaPix)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            {dados.acertoCasal.quemPaga
              ? `${dados.acertoCasal.quemPaga} → ${dados.acertoCasal.quemRecebe}`
              : 'Empate ou sem despesas marcadas'}
          </div>
        </div>

        <div className="saas-bento-kpi-card" style={{ padding: 18, borderRadius: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Modo Viagem 360°
            </span>
            <Plane size={16} color="#600000" />
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {dados.viagens.ativa ? dados.viagens.ativa.destino : 'Desligado'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            {dados.viagens.ativa
              ? `Gasto: ${fmt.currency(dados.viagens.ativa.totalGasto)}`
              : `${dados.viagens.historico.length} viagem(ns) registrada(s)`}
          </div>
        </div>
      </div>

      {/* 1. Escudo Anti-Golpe Ao Vivo */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldCheck size={18} color="#600000" /> Escudo Anti-Golpe ao Vivo (Pix, Boleto & CNPJ na Receita)
        </h2>
        <p style={{ margin: '4px 0 12px', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
          Cole um código Pix Copia e Cola, linha digitável de boleto (47 números) ou CNPJ antes de pagar. O Léo decodifica o emissor e consulta a Receita Federal em tempo real.
        </p>
        <form onSubmit={handleAuditarAntiGolpe} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="form-control"
            value={codigoAuditoria}
            onChange={(e) => setCodigoAuditoria(e.target.value)}
            placeholder="Cole 000201... (Pix), linha digitável (47 dígitos) ou CNPJ..."
            style={{ flex: '1 1 220px', minWidth: 0, width: '100%' }}
          />
          <button
            type="submit"
            className="btn"
            disabled={auditando}
            style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}
          >
            {auditando ? 'Auditando...' : 'Auditar Segurança Agora'}
          </button>
        </form>

        {resultadoAuditoria && (
          <div
            style={{
              marginTop: 14,
              padding: 14,
              borderRadius: 12,
              background:
                resultadoAuditoria.risco === 'alto'
                  ? 'var(--dk-bg-fef2f2, #fef2f2)'
                  : resultadoAuditoria.risco === 'medio'
                    ? 'var(--dk-bg-fffbeb, #fffbeb)'
                    : 'var(--dk-bg-f0fdf4, #f0fdf4)',
              border: `1px solid ${
                resultadoAuditoria.risco === 'alto'
                  ? '#fecaca'
                  : resultadoAuditoria.risco === 'medio'
                    ? '#fde68a'
                    : '#bbf7d0'
              }`,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, fontSize: 13.5, color: 'var(--dk-tx-141413, #141413)', marginBottom: 8 }}>
              {resultadoAuditoria.risco === 'baixo' ? <ShieldCheck size={16} color="#15803d" /> : <ShieldAlert size={16} color="#b91c1c" />}
              {resultadoAuditoria.resumoRisco}
            </div>
            {resultadoAuditoria.detalhes.length > 0 && (
              <ul style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 12.5, color: 'var(--dk-tx-141413, #141413)' }}>
                {resultadoAuditoria.detalhes.map((d, idx) => (
                  <li key={idx}>{d}</li>
                ))}
              </ul>
            )}
            {resultadoAuditoria.alertas.length > 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--dk-tx-991b1b, #991b1b)', fontWeight: 600 }}>
                {resultadoAuditoria.alertas.map((a, idx) => (
                  <div key={idx}>• {a}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Caçador de Assinaturas & Scripts Prontos */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <TrendingUp size={18} color="#600000" /> Caçador de Assinaturas, Planos & Tarifas Bancárias
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Detectado automaticamente nos últimos 90 dias, contas fixas e cartão: <strong>{fmt.currency(dados.assinaturas.totalAnual)}/ano</strong>.
            </p>
          </div>
        </div>

        {dados.assinaturas.itens.length === 0 ? (
          <div style={subCardStyle}>
            Nenhuma tarifa bancária ou assinatura recorrente detectada ainda. Importe sua fatura/extrato para varredura instantânea.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Serviço</th>
                  <th>Tipo</th>
                  <th>Origem</th>
                  <th style={{ textAlign: 'right' }}>Mensal</th>
                  <th style={{ textAlign: 'right' }}>Anual</th>
                  <th style={{ textAlign: 'right' }}>Ação Rápida</th>
                </tr>
              </thead>
              <tbody>
                {dados.assinaturas.itens.map((it) => (
                  <tr key={`${it.nome}-${it.origem}`}>
                    <td style={{ fontWeight: 700 }}>{it.nome}</td>
                    <td>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--dk-bg-f6f5f2, #f6f5f2)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
                        {it.tipo === 'tarifa' ? 'Tarifa / Anuidade' : it.tipo === 'plano' ? 'Plano / Telecom' : 'Assinatura'}
                      </span>
                    </td>
                    <td style={{ color: 'var(--dk-tx-6e6c66, #6e6c66)', fontSize: 12 }}>{it.origem}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(it.valor)}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{fmt.currency(it.valor * 12)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => copiarTexto(it.scriptRenegociacao, 'Script de renegociação copiado!')}
                        style={{ fontSize: 11.5, padding: '5px 10px', borderRadius: 7, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      >
                        <Copy size={12} /> Copiar Script
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Acerto Casal & Modo Viagem */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 18 }}>
        {/* Modo Casal / Sócios */}
        <div style={{ ...cardStyle, marginBottom: 0 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Users size={17} color="#600000" /> Modo Casal / Sócios (50/50)
          </h3>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
            {dados.acertoCasal.nomeA}: <strong>{fmt.currency(dados.acertoCasal.totalA)}</strong> · {dados.acertoCasal.nomeB}:{' '}
            <strong>{fmt.currency(dados.acertoCasal.totalB)}</strong>
          </p>
          <div style={{ ...subCardStyle, marginBottom: 12 }}>
            {dados.acertoCasal.quemPaga ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-141413, #141413)' }}>
                <span>{dados.acertoCasal.quemPaga}</span>
                <ArrowRight size={14} color="#600000" />
                <span>{dados.acertoCasal.quemRecebe}:</span>
                <span style={{ color: 'var(--dk-tx-600000, #600000)', fontSize: 15 }}>{fmt.currency(dados.acertoCasal.diferencaPix)}</span>
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                Marque abaixo quais despesas de {mes} são compartilhadas para calcular o Pix exato do acerto.
              </div>
            )}
          </div>
          {dados.acertoCasal.despesasMesParaMarcar.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 210, overflowY: 'auto' }}>
              {dados.acertoCasal.despesasMesParaMarcar.map((l) => (
                <label
                  key={l.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                    cursor: 'pointer',
                    fontSize: 12,
                    background: l.compartilhado ? 'var(--dk-bg-fcfaf6, #fcfaf6)' : 'var(--dk-bg-ffffff, #fff)',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                    <input
                      type="checkbox"
                      checked={l.compartilhado}
                      onChange={() => handleToggleCompartilhado(l.id, l.compartilhado)}
                    />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {l.descricao || l.categoria}
                    </span>
                  </span>
                  <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                    {fmt.currency(l.valor)}
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Modo Viagem 360° */}
        <div style={{ ...cardStyle, marginBottom: 0 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Plane size={17} color="#600000" /> Modo Viagem 360°
          </h3>
          {dados.viagens.ativa ? (
            <div style={{ ...subCardStyle, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 14, color: 'var(--dk-tx-141413, #141413)' }}>{dados.viagens.ativa.destino} (Em andamento)</strong>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleEncerrarViagem(dados.viagens.ativa!.id)}
                  style={{ fontSize: 11.5, padding: '4px 10px', borderRadius: 7 }}
                >
                  Encerrar Viagem
                </button>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginBottom: 8 }}>
                Total gasto: <strong style={{ color: 'var(--dk-tx-141413, #141413)' }}>{fmt.currency(dados.viagens.ativa.totalGasto)}</strong>
                {dados.viagens.ativa.orcamento > 0 && ` de ${fmt.currency(dados.viagens.ativa.orcamento)} (${dados.viagens.ativa.pctOrcamento}%)`}
              </div>
              {dados.viagens.ativa.orcamento > 0 && (
                <div style={{ height: 7, background: 'var(--dk-bg-e6e4de, #e6e4de)', borderRadius: 999, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, dados.viagens.ativa.pctOrcamento)}%`,
                      background: dados.viagens.ativa.pctOrcamento > 100 ? '#b91c1c' : '#a88948',
                    }}
                  />
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleIniciarViagem} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              <input
                className="form-control"
                value={viagemDestino}
                onChange={(e) => setViagemDestino(e.target.value)}
                placeholder="Destino (ex.: Gramado, Buenos Aires...)"
                required
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="number"
                  className="form-control"
                  value={viagemOrcamento}
                  onChange={(e) => setViagemOrcamento(e.target.value)}
                  placeholder="Orçamento R$ (opcional)"
                />
                <button
                  type="submit"
                  className="btn"
                  style={{ background: '#141413', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  Ligar Viagem
                </button>
              </div>
            </form>
          )}

          {dados.viagens.historico.length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              <strong>Últimas viagens:</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 16 }}>
                {dados.viagens.historico.slice(0, 4).map((v) => (
                  <li key={v.id}>
                    {v.destino} ({v.inicio}) — <strong>{fmt.currency(v.totalGasto)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* 4. Radar de Inflação Pessoal */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingCart size={18} color="#600000" /> Radar de Inflação Pessoal (Supermercado)
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Compare quanto você pagava em cada item básico versus a última compra. Também aceita foto de cupom no WhatsApp!
            </p>
          </div>
          <form onSubmit={handleAdicionarMercado} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: '100%' }}>
            <input
              className="form-control"
              value={novoProduto}
              onChange={(e) => setNovoProduto(e.target.value)}
              placeholder="Produto (ex.: Café 500g)"
              style={{ flex: '2 1 150px', minWidth: 0 }}
            />
            <input
              className="form-control"
              value={novoPreco}
              onChange={(e) => setNovoPreco(e.target.value)}
              placeholder="Preço R$"
              style={{ flex: '1 1 90px', minWidth: 0 }}
            />
            <input
              className="form-control"
              value={novoLocal}
              onChange={(e) => setNovoLocal(e.target.value)}
              placeholder="Mercado"
              style={{ flex: '1 1 110px', minWidth: 0 }}
            />
            <button type="submit" className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>
              Registrar Item
            </button>
          </form>
        </div>

        {dados.inflacaoPessoal.comparativos.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Produto</th>
                  <th style={{ textAlign: 'right' }}>Compra Anterior</th>
                  <th style={{ textAlign: 'right' }}>Compra Atual</th>
                  <th style={{ textAlign: 'right' }}>Variação</th>
                </tr>
              </thead>
              <tbody>
                {dados.inflacaoPessoal.comparativos.map((c) => (
                  <tr key={c.produto}>
                    <td style={{ fontWeight: 700 }}>
                      {c.produto} {c.localAtual && <span style={{ color: 'var(--dk-tx-6e6c66, #6e6c66)', fontWeight: 400, fontSize: 11.5 }}>· {c.localAtual}</span>}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      {fmt.currency(c.precoAnterior)} ({c.dataAnterior.split('-').reverse().join('/')})
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {fmt.currency(c.precoAtual)} ({c.dataAtual.split('-').reverse().join('/')})
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: c.variacaoPct > 0 ? 'var(--dk-bg-fef2f2, #fef2f2)' : 'var(--dk-bg-f0fdf4, #f0fdf4)',
                          color: c.variacaoPct > 0 ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-15803d, #15803d)',
                        }}
                      >
                        {c.variacaoPct >= 0 ? '+' : ''}
                        {c.variacaoPct}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={subCardStyle}>
            {dados.inflacaoPessoal.totalRegistros === 0
              ? 'Nenhum item registrado ainda. Registre seus itens principais acima ou mande "Itens do mercado: café 24,50, arroz 28,90" no WhatsApp.'
              : `${dados.inflacaoPessoal.totalRegistros} registro(s) salvo(s). Na segunda compra de um mesmo produto exibiremos a variação exata %.`}
          </div>
        )}
      </div>

      {/* 5. Guia de Comandos WhatsApp + Contador Humano */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Landmark size={16} color="#a88948" /> Comandos Avançados no WhatsApp do Léo (clique para copiar)
          </h3>
          {dados.pedidosContador.length > 0 && (
            <span style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              {dados.pedidosContador.length} solicitação(ões) com a equipe contábil
            </span>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {[
            'Projeção 12 meses',
            'Como está meu 50 30 20?',
            'Qual dívida pagar primeiro?',
            'Quando alcanço minha independência financeira?',
            'Onde posso cortar gastos?',
            'Acerto do casal',
            'Radar de inflação',
            'Emitir meu DAS',
          ].map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => copiarTexto(cmd, `Comando "${cmd}" copiado — envie no WhatsApp do Léo!`)}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                background: 'var(--dk-bg-f6f5f2, #f6f5f2)',
                color: 'var(--dk-tx-141413, #141413)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Copy size={11} color="#600000" /> {cmd}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
