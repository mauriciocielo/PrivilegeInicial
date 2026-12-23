'use client';

import AnimatedCounter, { useReducedMotion } from '../../../components/AnimatedCounter';
import { MetricPlaceholders } from '../../../components/PortalLoading';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  Calendar,
  Download,
  Gift,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fmt } from '../../../lib/reports';
import { useWealthData } from '../../../components/FinancasPessoaisWealthTabs';
import {
  ScoreESugestoesIaBar,
  useFinancasPremium,
} from '../../../components/FinancasPessoaisPremiumWidgets';
import OportunidadePrivilegeCard from '../../../components/OportunidadePrivilegeCard';

const CORES_PIZZA = ['#600000', '#a88948', '#15803d', '#1d4ed8', '#b45309', '#0f766e', '#525252'];

/**
 * Dashboard 3 — Visão Executiva de Finanças Pessoais (PF)
 * Exclusivo para acompanhamento consolidado da vida financeira pessoal (padrão editorial Privilege).
 */
export default function ClienteDashboard3FinancasPfPage() {
  const reduzirMovimento = useReducedMotion();
  const [mes, setMes] = useState(() => new Date().toISOString().slice(0, 7));
  const [carregando, setCarregando] = useState(true);
  const [resumo, setResumo] = useState({ entrou: 0, saiu: 0, saldo: 0, totalDedutivelAno: 0 });
  const [porCategoria, setPorCategoria] = useState<Array<{ categoria: string; total: number }>>([]);
  const [metas, setMetas] = useState<Array<{ id: string; categoria: string; limiteMensal: number; gastoAtual: number; percentual: number }>>([]);
  const [ultimosLancs, setUltimosLancs] = useState<
    Array<{ id: string; tipo: string; valor: number; categoria: string; descricao: string; data: string }>
  >([]);

  const { data: wealthData, recarregar: recarregarWealth } = useWealthData(mes);
  const { data: premiumData, recarregar: recarregarPremium } = useFinancasPremium(mes);

  const carregar = useCallback(async (m: string) => {
    setCarregando(true);
    try {
      const res = await fetch(`/api/financas-pessoais?mes=${encodeURIComponent(m)}`);
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setResumo(d.resumo || { entrou: 0, saiu: 0, saldo: 0, totalDedutivelAno: 0 });
        setPorCategoria(Array.isArray(d.porCategoria) ? d.porCategoria : []);
        setMetas(Array.isArray(d.metas) ? d.metas : []);
        setUltimosLancs(Array.isArray(d.lancamentos) ? d.lancamentos.slice(0, 6) : []);
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar(mes);
  }, [mes, carregar]);

  const patrimonioLiquido =
    (wealthData?.resumoWealth?.totalAtivos || 0) - (wealthData?.resumoWealth?.totalDividas || 0);

  return (
    <div style={{ maxWidth: 1240, margin: '0 auto', padding: '8px 4px 40px' }}>
      {/* Cabeçalho Editorial Privilege */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          marginBottom: 20,
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11.5,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: 'var(--accent, var(--dk-tx-600000, #600000))',
            }}
          >
            Dashboard 3 · Finanças Pessoais (PF)
          </div>
          <h1
            style={{
              margin: '4px 0 0',
              fontSize: 26,
              fontWeight: 800,
              color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
              letterSpacing: '-0.02em',
            }}
          >
            Visão Geral das suas Finanças
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
            Resumo executivo do seu mês, evolução patrimonial, metas, sonhos e recomendações da IA em tempo real
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <input
            type="month"
            className="form-control"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            style={{ width: 165, fontWeight: 600 }}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              carregar(mes);
              recarregarWealth();
              recarregarPremium();
            }}
            style={{ borderRadius: 10 }}
          >
            <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => window.open(`/api/financas-pessoais/relatorio-pdf?mes=${encodeURIComponent(mes)}`, '_blank')}
            style={{ borderRadius: 10, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Download size={14} /> PDF do Mês
          </button>
          <Link
            href="/cliente/financas-pessoais"
            className="btn"
            style={{
              background: 'var(--accent, #600000)',
              color: '#ffffff',
              border: 'none',
              borderRadius: 10,
              fontWeight: 700,
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            Abrir Painel Completo <ArrowRight size={15} />
          </Link>
        </div>
      </div>

      {/* 4 KPIs Executivos */}
      {carregando ? <MetricPlaceholders /> : <div className="saas-bento-kpi-grid">
        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Entrou ({mes})</span>
            <ArrowUpCircle size={16} style={{ color: 'var(--green)' }} />
          </div>
          <div className="saas-bento-kpi-val" style={{ color: 'var(--green)' }}>
            <AnimatedCounter target={resumo.entrou} prefix="R$ " decimals={2} />
          </div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Saiu ({mes})</span>
            <ArrowDownCircle size={16} style={{ color: 'var(--red)' }} />
          </div>
          <div className="saas-bento-kpi-val" style={{ color: 'var(--red)' }}>
            <AnimatedCounter target={resumo.saiu} prefix="R$ " decimals={2} />
          </div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Saldo do Mês</span>
            <Wallet size={16} style={{ color: 'var(--accent)' }} />
          </div>
          <div className="saas-bento-kpi-val" style={{ color: resumo.saldo >= 0 ? 'var(--green)' : 'var(--red)' }}>
            <AnimatedCounter target={resumo.saldo} prefix="R$ " decimals={2} />
          </div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Patrimônio Líquido</span>
            <PiggyBank size={16} style={{ color: 'var(--gold)' }} />
          </div>
          <div className="saas-bento-kpi-val">
            <AnimatedCounter target={patrimonioLiquido} prefix="R$ " decimals={2} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Pasta IRPF ({mes.slice(0, 4)}): <strong>{fmt.currency(resumo.totalDedutivelAno)}</strong>
          </div>
        </div>
      </div>}

      {/* Score de Saúde Financeira (0-100) + Previsão + IA Ativa em Tempo Real */}
      <ScoreESugestoesIaBar
        premium={premiumData}
        onIrParaPremium={() => {
          window.location.href = '/cliente/financas-pessoais';
        }}
      />

      {/* Recomendação Consultiva Privilege (Capital de Giro / Consórcio Patrimonial) */}
      <OportunidadePrivilegeCard
        origem="pf_painel"
        saldoAtual={resumo.saldo}
        totalDividas={wealthData?.resumoWealth?.totalDividas || 0}
        maiorTaxaJuros={(wealthData?.dividas || []).reduce(
          (acc, d) => Math.max(acc, Number(d.taxaJurosMensal || 0)),
          0
        )}
        totalPatrimonio={wealthData?.resumoWealth?.totalAtivos || 0}
        temConsorcio={(wealthData?.patrimonio || []).some((p) => p.classe === 'consorcio')}
        contextoResumo={`Dashboard 3 PF (${mes}): Entrou ${fmt.currency(resumo.entrou)}, Saiu ${fmt.currency(resumo.saiu)}, Saldo ${fmt.currency(resumo.saldo)}, Patrimônio ${fmt.currency(wealthData?.resumoWealth?.totalAtivos || 0)}`}
      />

      {/* Gráficos: Evolução 6 Meses + Gastos por Categoria */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
          gap: 16,
          marginBottom: 20,
        }}
      >
        <div style={{ background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 6 }}>
            <TrendingUp size={16} color="var(--accent, #600000)" /> Evolução dos Últimos 6 Meses
          </h3>
          {(wealthData?.evolucao6Meses || []).length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13 }}>
              Sem histórico suficiente nos últimos 6 meses.
            </div>
          ) : (
            <div style={{ width: '100%', height: 210 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={wealthData?.evolucao6Meses || []}>
                  <XAxis dataKey="mes" tick={{ fontSize: 11.5 }} />
                  <YAxis tick={{ fontSize: 11 }} width={58} />
                  <Tooltip formatter={(v: any) => fmt.currency(Number(v || 0))} />
                  <Bar isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} dataKey="receitas" name="Entrou" fill="#15803d" radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} dataKey="despesas" name="Saiu" fill="#600000" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div style={{ background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
            Distribuição de Gastos ({mes})
          </h3>
          {porCategoria.length === 0 ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13 }}>
              Nenhuma despesa lançada neste mês ainda.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 14, alignItems: 'center' }}>
              <div style={{ width: '100%', height: 170 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} data={porCategoria} dataKey="total" nameKey="categoria" innerRadius={46} outerRadius={74} paddingAngle={3}>
                      {porCategoria.map((_, idx) => (
                        <Cell key={idx} fill={CORES_PIZZA[idx % CORES_PIZZA.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val: any) => fmt.currency(Number(val || 0))} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {porCategoria.slice(0, 6).map((c, idx) => (
                  <div key={c.categoria} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
                      <span style={{ width: 9, height: 9, borderRadius: 99, background: CORES_PIZZA[idx % CORES_PIZZA.length] }} />
                      {c.categoria}
                    </span>
                    <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{fmt.currency(c.total)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Últimos Lançamentos + Metas / Sonhos */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
          gap: 16,
          marginBottom: 20,
        }}
      >
        <div style={{ background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
              Últimos Lançamentos
            </h3>
            <Link href="/cliente/financas-pessoais" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent, var(--dk-tx-600000, #600000))', textDecoration: 'none' }}>
              Ver todos →
            </Link>
          </div>
          {ultimosLancs.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', padding: '16px 0' }}>
              Mande um áudio ou texto no WhatsApp (ex.: &quot;Gastei 65 no mercado&quot;) para começar!
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {ultimosLancs.map((l) => (
                <div
                  key={l.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 10px',
                    borderRadius: 10,
                    background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                    fontSize: 13,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{l.descricao}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                      {l.data} · {l.categoria}
                    </div>
                  </div>
                  <strong style={{ color: l.tipo === 'receita' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                    {l.tipo === 'receita' ? '+' : '-'}{fmt.currency(l.valor)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Target size={16} color="var(--accent, #600000)" /> Metas & Sonhos
            </h3>
            <Link href="/cliente/financas-pessoais" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent, var(--dk-tx-600000, #600000))', textDecoration: 'none' }}>
              Gerenciar →
            </Link>
          </div>
          {metas.length === 0 && (premiumData?.sonhos || []).length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', padding: '16px 0' }}>
              Defina tetos de gasto por categoria ou crie metas de sonhos (Reserva, Viagem, Imóvel) no painel completo.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {metas.slice(0, 3).map((m) => (
                <div key={m.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                    <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{m.categoria}</strong>
                    <span style={{ color: m.percentual >= 100 ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                      {fmt.currency(m.gastoAtual)} / {fmt.currency(m.limiteMensal)} ({m.percentual}%)
                    </span>
                  </div>
                  <div style={{ height: 7, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', borderRadius: 99, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.min(100, m.percentual)}%`,
                        height: '100%',
                        background: m.percentual >= 100 ? '#b91c1c' : m.percentual >= 80 ? '#b45309' : '#15803d',
                      }}
                    />
                  </div>
                </div>
              ))}
              {(premiumData?.sonhos || []).slice(0, 2).map((s) => (
                <div key={s.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                    <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                      {s.emoji} {s.titulo}
                    </strong>
                    <span style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                      {fmt.currency(s.valorAtual)} / {fmt.currency(s.valorAlvo)} ({s.percentual}%)
                    </span>
                  </div>
                  <div style={{ height: 7, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${s.percentual}%`, height: '100%', background: 'var(--accent, #600000)' }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Atalhos Rápidos */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        {[
          { icon: Sparkles, title: 'Lançamentos & IA', sub: 'Conciliar extrato, fatura PDF e metas', href: '/cliente/financas-pessoais' },
          { icon: Calendar, title: 'Agenda, Cofre & Lista', sub: 'Google Agenda, documentos e compras', href: '/cliente/financas-pessoais' },
          { icon: ShieldCheck, title: 'Pasta IRPF com PDF', sub: 'Recibos dedutíveis prontos para o leão', href: '/cliente/financas-pessoais' },
          { icon: Gift, title: 'Indique e Ganhe', sub: '+30 dias grátis por cada amigo que assinar', href: '/cliente/financas-pessoais' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.title}
              href={item.href}
              style={{
                background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
                border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                borderRadius: 14,
                padding: '14px 16px',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'rgba(96, 0, 0, 0.07)',
                  color: 'var(--accent, var(--dk-tx-600000, #600000))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon size={17} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{item.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{item.sub}</div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
