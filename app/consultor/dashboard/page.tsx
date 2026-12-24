'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useCallback } from 'react';
import { store, Empresa, Lancamento, Portador, PlanoConta } from '../../../lib/store';
import { fmt } from '../../../lib/reports';
import GeminiTips from '../../../components/GeminiTips';
import AnimatedCounter, { useReducedMotion } from '../../../components/AnimatedCounter';
import ProjecaoCaixaResumo from '../../../components/ProjecaoCaixaResumo';
import PortalInsights from '../../../components/PortalInsights';
import { weeklyPayments } from '../../../lib/portal-finance';
import DailyAiBriefing from '../../../components/DailyAiBriefing';
import OpenFinanceModal from '../../../components/OpenFinanceModal';
import { TrendingUp, TrendingDown, Activity, Scale, Printer, Plus, LogOut, ShieldCheck, Landmark, Banknote, ShoppingBag, ArrowRight } from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

export default function ConsultorDashboard() {
  const reduzirMovimento = useReducedMotion();
  const router = useRouter();
  const [showLogout, setShowLogout] = useState(false);
  const handleLogout = () => {
    store.setCurrentUser(null);
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.push('/');
  };

  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [empresaId, setEmpresaId] = useState('');
  const [contasSemana, setContasSemana] = useState({ qtd: 0, valor: 0 });
  const [resumo, setResumo] = useState<ReturnType<typeof store.getResumoMensal>>([]);
  const [totais, setTotais] = useState({ receitas: 0, despesas: 0, saldo: 0, portadores: 0 });
  const [totaisAnterior, setTotaisAnterior] = useState({ receitas: 0, despesas: 0 });
  const [carregado, setCarregado] = useState(false);
  const [portadoresList, setPortadoresList] = useState<{ nome: string; saldo: number; tipo: string }[]>([]);
  const [buscaRadar, setBuscaRadar] = useState('');
  const [tipoRadar, setTipoRadar] = useState('');
  const [lancRecentes, setLancRecentes] = useState<ReturnType<typeof store.getLancamentos>>([]);
  const [categorias, setCategorias] = useState<{ name: string; value: number; color: string }[]>([]);
  const [endividamentos, setEndividamentos] = useState<ReturnType<typeof store.getEndividamentos>>([]);
  const [totalDivida, setTotalDivida] = useState(0);
  const [titulosErp, setTitulosErp] = useState({ receberAberto: 0, pagarAberto: 0, vencidos: 0 });
  const [indicador, setIndicador] = useState<ReturnType<typeof store.getIndicadores>[0] | null>(null);
  const [valuation, setValuation] = useState({ ebitdaMedio: 0, mult: 5, divida: 0, valor: 0 });
  const [mesSelecionado, setMesSelecionado] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  });
  const [userName, setUserName] = useState('');
  const [modalOpenFinance, setModalOpenFinance] = useState(false);

  useEffect(() => {
    const u = store.getCurrentUser();
    if (u) {
      setUserName(u.name);
    }
  }, []);

  const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4'];

  const load = useCallback((eId: string) => {
    const isGroup = eId.startsWith('grupo:');
    const grupoName = isGroup ? eId.split(':')[1] : '';

    let activeEmp: Empresa | null = null;
    let targetLancs: Lancamento[] = [];
    let targetPorts: Portador[] = [];
    let targetPlano: PlanoConta[] = [];

    if (isGroup) {
      const empsInGroup = store.getEmpresas().filter(e => e.grupoEconomico === grupoName);
      activeEmp = {
        id: eId,
        razaoSocial: `Grupo Consolidado - ${grupoName}`,
        nomeFantasia: `Grupo ${grupoName}`,
        cnpj: '',
        responsavel: '',
        email: '',
        telefone: '',
        createdAt: new Date().toISOString()
      };
      empsInGroup.forEach(emp => {
        targetLancs.push(...store.getLancamentos(emp.id));
        targetPorts.push(...store.getPortadores(emp.id));
        targetPlano.push(...store.getPlanoContas(emp.id));
      });
    } else {
      activeEmp = store.getEmpresas().find(x => x.id === eId) || null;
      targetLancs = store.getLancamentos(eId);
      targetPorts = store.getPortadores(eId);
      targetPlano = store.getPlanoContas(eId);
    }

    setContasSemana(weeklyPayments(targetLancs, targetPlano));
    setEmpresa(activeEmp);
    setEmpresaId(eId);

    const r = isGroup
      ? store.getResumoMensalGrupoEconomico(grupoName, 6)
      : store.getResumoMensal(eId, 6);
    setResumo(r);

    const lancs = targetLancs.filter(l => l.status === 'realizado');
    const lancsMs = lancs.filter(l => l.data.startsWith(mesSelecionado));

    const rec = lancsMs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'receita';
    }).reduce((a, l) => {
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      const isRedutora = pc && pc.descricao.trim().startsWith('( - )');
      return a + (isRedutora ? -l.valor : l.valor);
    }, 0);
    const desp = lancsMs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'despesa';
    }).reduce((a, l) => a + l.valor, 0);

    const [anoPeriodo, mesPeriodo] = mesSelecionado.split('-');
    const lastDay = new Date(Number(anoPeriodo), Number(mesPeriodo), 0).getDate();
    const dataFimPeriodo = `${mesSelecionado}-${String(lastDay).padStart(2, '0')}`;
    
    const totalPort = targetPorts.reduce((a, p) => a + store.getSaldoPortador(p.id, p.empresaId, dataFimPeriodo), 0);

    setTotais({ receitas: rec, despesas: desp, saldo: rec - desp, portadores: totalPort });
    setPortadoresList(targetPorts.map(p => ({ nome: p.nome, saldo: store.getSaldoPortador(p.id, p.empresaId, dataFimPeriodo), tipo: p.tipo })));

    // Mesma competência, mês anterior — só para calcular a variação (MoM)
    // exibida nos cards de KPI, sempre relativa ao mês selecionado no filtro
    // (não ao mês corrente do calendário).
    const dataMesSelecionado = new Date(Number(anoPeriodo), Number(mesPeriodo) - 1, 1);
    const mesAnteriorDate = new Date(dataMesSelecionado.getFullYear(), dataMesSelecionado.getMonth() - 1, 1);
    const mesAnteriorStr = `${mesAnteriorDate.getFullYear()}-${String(mesAnteriorDate.getMonth() + 1).padStart(2, '0')}`;
    const lancsMsAnterior = lancs.filter(l => l.data.startsWith(mesAnteriorStr));
    const recAnterior = lancsMsAnterior.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'receita';
    }).reduce((a, l) => {
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      const isRedutora = pc && pc.descricao.trim().startsWith('( - )');
      return a + (isRedutora ? -l.valor : l.valor);
    }, 0);
    const despAnterior = lancsMsAnterior.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'despesa';
    }).reduce((a, l) => a + l.valor, 0);
    setTotaisAnterior({ receitas: recAnterior, despesas: despAnterior });

    const sorted = [...lancs].sort((a, b) => b.data.localeCompare(a.data)).slice(0, 8);
    setLancRecentes(sorted);

    const despCats: Record<string, number> = {};
    lancsMs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'despesa';
    }).forEach(l => {
      const pc = targetPlano.find(p => p.id === l.planoContaId);
      const nome = pc?.descricao || 'Outros';
      despCats[nome] = (despCats[nome] || 0) + l.valor;
    });
    setCategorias(
      Object.entries(despCats)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([name, value], i) => ({ name, value, color: COLORS[i % COLORS.length] }))
    );

    let endivs: any[] = [];
    let inds: any[] = [];
    if (isGroup) {
      const empsInGroup = store.getEmpresas().filter(e => e.grupoEconomico === grupoName);
      empsInGroup.forEach(emp => {
        endivs.push(...store.getEndividamentos(emp.id));
        inds.push(...store.getIndicadores(emp.id));
      });
    } else {
      endivs = store.getEndividamentos(eId);
      inds = store.getIndicadores(eId);
    }

    const totalDiv = endivs.reduce((acc, e) => acc + Math.max(0, e.valorAPagar - e.pagamentoMes), 0);
    setEndividamentos(endivs);
    setTotalDivida(totalDiv);
    setIndicador(inds.find(i => i.mes === mesSelecionado) || null);

    // Motor de Valuation 
    const ebitdas = r.map(m => m.receitas - m.despesas);
    const ebitdaMedio = ebitdas.reduce((acc, cur) => acc + cur, 0) / Math.max(ebitdas.length, 1);
    // Fórmula: (EBITDA Anualizado * Múltiplo Setorial) - Dívidas
    const valor = (ebitdaMedio * 12 * 5) - totalDiv;
    setValuation({ ebitdaMedio, mult: 5, divida: totalDiv, valor: valor > 0 ? valor : 0 });

    setCarregado(true);
  }, [mesSelecionado]);

  useEffect(() => {
    const saved = sessionStorage.getItem('cf_empresa_sel') || (store.getEmpresas()[0]?.id ?? '');
    load(saved);
    const handler = (e: Event) => load((e as CustomEvent).detail);
    // Recarrega quando os dados mudam localmente, via WebSocket ou via sync com o servidor,
    // para que o dashboard atualize sozinho sem precisar dar F5.
    const dataChangeHandler = () => {
      const current = sessionStorage.getItem('cf_empresa_sel') || (store.getEmpresas()[0]?.id ?? '');
      load(current);
    };
    window.addEventListener('empresaChange', handler);
    window.addEventListener('cfDataChange', dataChangeHandler);
    return () => {
      window.removeEventListener('empresaChange', handler);
      window.removeEventListener('cfDataChange', dataChangeHandler);
    };
  }, [load]);

  // Títulos lançados pelo ERP do cliente via API v1 — fora do sync local-first
  // (lib/store.ts), então precisam de uma busca própria. Visão consolidada de
  // grupo econômico fica de fora: a rota é por empresa.
  useEffect(() => {
    if (!empresaId || empresaId.startsWith('grupo:')) { setTitulosErp({ receberAberto: 0, pagarAberto: 0, vencidos: 0 }); return; }
    const controller = new AbortController();
    setTitulosErp({ receberAberto: 0, pagarAberto: 0, vencidos: 0 });
    const hojeIso = new Date().toISOString().split('T')[0];
    Promise.all([
      fetch(`/api/contas-financeiras?tipo=receber&status=aberto,parcial&empresaId=${encodeURIComponent(empresaId)}`, { signal: controller.signal }).then(r => r.ok ? r.json() : { contas: [] }),
      fetch(`/api/contas-financeiras?tipo=pagar&status=aberto,parcial&empresaId=${encodeURIComponent(empresaId)}`, { signal: controller.signal }).then(r => r.ok ? r.json() : { contas: [] }),
    ]).then(([rec, pag]) => {
      if (controller.signal.aborted) return;
      const emAberto = (c: any) => c.valorLiquido - c.baixas.reduce((s: number, b: any) => s + b.valor, 0);
      const contasRec = rec.contas || [];
      const contasPag = pag.contas || [];
      const vencidos = [...contasRec, ...contasPag].filter((c: any) => c.dataVencimento < hojeIso).length;
      setTitulosErp({
        receberAberto: contasRec.reduce((s: number, c: any) => s + emAberto(c), 0),
        pagarAberto: contasPag.reduce((s: number, c: any) => s + emAberto(c), 0),
        vencidos,
      });
    }).catch(() => { /* Sem dados disponíveis, o cartão permanece oculto. */ });
    return () => controller.abort();
  }, [empresaId]);

  const [anoLabel, mesLabel] = mesSelecionado.split('-');
  const mesAtualLabel = new Date(Number(anoLabel), Number(mesLabel)-1, 1).toLocaleString('pt-BR', { month: 'long', year: 'numeric' });

  const horaAgora = new Date().getHours();
  const saudacao = horaAgora < 12 ? 'Bom dia' : horaAgora < 18 ? 'Boa tarde' : 'Boa noite';
  const primeiroNome = userName.split(' ')[0];

  /** % de variação vs. o mesmo indicador no mês anterior — null quando a base é zero (evita ±Infinity/NaN). */
  const variacaoPct = (atual: number, anterior: number): number | null => anterior > 0 ? ((atual - anterior) / anterior) * 100 : null;
  const TrendBadge = ({ atual, anterior, favoravelSeMaior }: { atual: number; anterior: number; favoravelSeMaior: boolean }) => {
    const pct = variacaoPct(atual, anterior);
    if (pct === null) return null;
    const subiu = pct >= 0;
    const favoravel = subiu === favoravelSeMaior;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
        <span className={`saas-delta-pill ${favoravel ? 'up' : 'down'}`}>
          {subiu ? '↑' : '↓'} {Math.abs(pct).toFixed(1)}%
        </span>
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 500 }}>vs. mês anterior</span>
      </div>
    );
  };

  const mesesOptions: string[] = [];
  const hoje = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    mesesOptions.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`);
  }

  const normalizar = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const termos = normalizar(buscaRadar.trim()).split(/\s+/);
  const portadoresRadar = store.getPortadores(empresaId);
  const resultadosRadar = lancRecentes.map(l => ({
    l, port: portadoresRadar.find(p => p.id === l.portadorId),
  })).filter(({ l, port }) => {
    if (tipoRadar && l.tipo !== tipoRadar) return false;
    const texto = normalizar([l.descricao, port?.nome, l.tipo, fmt.date(l.data), fmt.currency(l.valor),
      l.status === 'realizado' ? 'Realizado' : 'Previsto'].join(' '));
    return termos.every(t => texto.includes(t));
  });

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">
            {primeiroNome ? `${saudacao}, ${primeiroNome}` : 'Painel de Controle — Consultoria'}
          </div>
          <div className="page-subtitle">
            {empresa?.razaoSocial} • Competência: {mesAtualLabel}
          </div>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: 10 }}>
          <select 
            className="form-control" 
            value={mesSelecionado} 
            onChange={e => setMesSelecionado(e.target.value)}
            style={{ minWidth: 170, width: 'auto', background: 'var(--bg-card)', borderRadius: 10, border: '1px solid var(--border)', fontWeight: 500, padding: '8px 12px' }}
          >
            {mesesOptions.map(m => {
              const [y, mo] = m.split('-');
              const d = new Date(Number(y), Number(mo)-1, 1);
              return <option key={m} value={m}>{d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}</option>;
            })}
          </select>
          <button
            type="button"
            onClick={() => setModalOpenFinance(true)}
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}
          >
            <Landmark size={14} /> Open Finance
          </button>
          <a 
            href="/consultor/dashboard2" 
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderColor: 'rgba(96, 0, 0, 0.28)', color: 'var(--accent)', fontWeight: 600 }}
          >
            <ShieldCheck size={14} /> Dashboard 2 (Fiscal & CNDs)
          </a>
          <a href={`/consultor/report-board?empresaId=${empresaId}&mes=${mesSelecionado}`} className="btn btn-secondary">
             <Printer size={14} /> Emitir Report (PDF)
          </a>
          <a href="/consultor/lancamentos" className="btn btn-primary">
            <Plus size={14} /> Novo Lançamento
          </a>
        </div>
      </div>

      <div className="page-body">
        <OpenFinanceModal
          aberto={modalOpenFinance}
          onFechar={() => setModalOpenFinance(false)}
          escopo="pj"
          empresaId={empresaId}
        />
        {carregado && empresa && <>
          <DailyAiBriefing key={empresaId} empresaId={empresaId} />
          <PortalInsights key={empresaId + mesSelecionado} month={mesSelecionado} current={totais} previous={totaisAnterior}
            company={empresa.nomeFantasia || empresa.razaoSocial} payments={contasSemana} />
        </>}
        {/* Bento Destaque Superior: Caixa Consolidado + Valuation */}
        <div className="saas-bento-main" style={{ marginBottom: 20 }}>
          <div style={{
            background: '#141413',
            color: '#ffffff',
            borderRadius: 14,
            border: '1px solid #2a2926',
            padding: '24px 26px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#a3a3a3' }}>
                Caixa Consolidado ({empresa?.nomeFantasia || 'Empresa'})
              </span>
              <span style={{ fontSize: 12.5, padding: '3px 10px', borderRadius: 99, background: 'rgba(255,255,255,0.1)', color: '#e5e5e5' }}>
                {mesAtualLabel}
              </span>
            </div>
            <div style={{
              fontVariantNumeric: 'tabular-nums',
              fontSize: 34,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: '-0.025em',
              color: '#ffffff',
              margin: '14px 0 10px',
            }}>
              <AnimatedCounter target={totais.portadores} prefix="R$ " decimals={2} />
            </div>
            <div style={{ fontSize: 13.5, color: '#a3a3a3' }}>
              Saldo consolidado nas contas e portadores ativos até o encerramento do período selecionado.
            </div>
          </div>

          <div className="card" style={{
            padding: '24px 26px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 6 }}>
                Valuation Estimado (Múltiplo {valuation.mult}x EBITDA)
              </div>
              <div style={{
                fontVariantNumeric: 'tabular-nums',
                fontSize: 30,
                fontWeight: 700,
                lineHeight: 1.1,
                letterSpacing: '-0.02em',
                color: 'var(--text-primary)',
              }}>
                <AnimatedCounter target={valuation.valor} prefix="R$ " decimals={2} />
              </div>
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 8 }}>
                Baseado no EBITDA médio mensal de <strong><AnimatedCounter target={valuation.ebitdaMedio} prefix="R$ " decimals={2} /></strong> anualizado, deduzido do passivo de <strong><AnimatedCounter target={valuation.divida} prefix="R$ " decimals={2} /></strong>.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', paddingTop: 12, marginTop: 12, borderTop: '1px solid var(--border-light)', fontSize: 13.5 }}>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Faturamento Meta: </span>
                <strong style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(indicador?.faturamento || empresa?.receitaMensalEstimada || 0)}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Limite Compras: </span>
                <strong style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(indicador?.compras || empresa?.comprasMensalEstimada || 0)}</strong>
              </div>
            </div>
          </div>
        </div>

        <GeminiTips
          empresaId={empresaId}
          dataIni={`${mesSelecionado}-01`}
          dataFim={`${mesSelecionado}-${new Date(Number(anoLabel), Number(mesLabel), 0).getDate()}`}
          contextKey={mesSelecionado}
        />
        
        {/* KPI Cards */}
        <div className="stat-grid" style={{ marginBottom: 28 }}>
          <div className="stat-card" style={{ opacity: carregado ? 1 : 0.4, transition: 'opacity .3s' }}>
            <div className="stat-icon green"><TrendingUp size={18} /></div>
            <div className="stat-label">Receitas Efetivas (Mês)</div>
            <div className="stat-value"><AnimatedCounter target={totais.receitas} prefix="R$ " decimals={2} /></div>
            {carregado && <TrendBadge atual={totais.receitas} anterior={totaisAnterior.receitas} favoravelSeMaior={true} />}
          </div>
          <div className="stat-card" style={{ opacity: carregado ? 1 : 0.4, transition: 'opacity .3s' }}>
            <div className="stat-icon red"><TrendingDown size={18} /></div>
            <div className="stat-label">Despesas Efetivas (Mês)</div>
            <div className="stat-value"><AnimatedCounter target={totais.despesas} prefix="R$ " decimals={2} /></div>
            {carregado && <TrendBadge atual={totais.despesas} anterior={totaisAnterior.despesas} favoravelSeMaior={false} />}
          </div>
          <div className="stat-card" style={{ opacity: carregado ? 1 : 0.4, transition: 'opacity .3s' }}>
            <div className={`stat-icon ${totais.saldo >= 0 ? 'blue' : 'red'}`}><Activity size={18} /></div>
            <div className="stat-label">Resultado Operacional Líquido</div>
            <div className="stat-value" style={{ color: totais.saldo >= 0 ? 'var(--green)' : 'var(--red)' }}>
              <AnimatedCounter target={totais.saldo} prefix="R$ " decimals={2} />
            </div>
            {carregado && <TrendBadge atual={totais.saldo} anterior={totaisAnterior.receitas - totaisAnterior.despesas} favoravelSeMaior={true} />}
          </div>
          {totalDivida > 0 && (
          <div className="stat-card">
            <div className="stat-icon yellow"><Scale size={18} /></div>
            <div className="stat-label">Total Endividamento Ativo</div>
            <div className="stat-value" style={{ color: 'var(--dk-tx-b45309, #b45309)' }}><AnimatedCounter target={totalDivida} prefix="R$ " decimals={2} /></div>
          </div>
          )}
          {(titulosErp.receberAberto > 0 || titulosErp.pagarAberto > 0) && (
          <a href="/consultor/contas-erp" className="stat-card" style={{ textDecoration: 'none', color: 'inherit', cursor: 'pointer' }}>
            <div className={`stat-icon ${titulosErp.vencidos > 0 ? 'red' : 'blue'}`}>
              <Scale size={18} />
            </div>
            <div className="stat-label">Títulos ERP em aberto {titulosErp.vencidos > 0 && `(${titulosErp.vencidos} vencidos)`}</div>
            <div className="stat-value" style={{ fontSize: 22 }}>
              <span style={{ color: 'var(--green)' }}>+{fmt.currency(titulosErp.receberAberto)}</span>
              {' / '}
              <span style={{ color: 'var(--red)' }}>-{fmt.currency(titulosErp.pagarAberto)}</span>
            </div>
          </a>
          )}
        </div>

        {/* Leitura rápida do caixa futuro — o detalhamento fica na tela dedicada */}
        <ProjecaoCaixaResumo empresaId={empresaId} meses={6} />

        {/* Charts Row */}
        <div className="saas-bento-main" style={{ marginBottom: 20 }}>
          <div className="card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column' }}>
            <div className="card-header">
              <div>
                <div className="card-title" style={{ fontSize: 17, fontWeight: 700 }}>Receitas, despesas e resultado</div>
                <div className="card-subtitle" style={{ fontSize: 13.5 }}>Últimos 6 meses</div>
              </div>
            </div>
            <div className="chart-container" style={{ paddingTop: 10, flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={resumo} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fill: 'var(--text-muted)', fontSize: 12.5, fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 12.5 }} axisLine={false} tickLine={false} tickFormatter={v => `R$${(v/1000).toFixed(0)}k`} />
                  <Tooltip
                    contentStyle={{ background: 'var(--dk-bg-ffffff, #ffffff)', border: '1px solid var(--border)', borderRadius: 10, boxShadow: '0 4px 14px rgba(0,0,0,0.06)' }}
                    labelStyle={{ color: 'var(--text-primary)', fontWeight: 700 }}
                    formatter={(v: any) => fmt.currency(Number(v || 0))}
                  />
                  <Legend wrapperStyle={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600, paddingTop: 10 }} />
                  <Bar isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} dataKey="receitas" name="Receitas" fill="#15803d" radius={[4,4,0,0]} />
                  <Bar isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} dataKey="despesas" name="Despesas" fill="#dc2626" radius={[4,4,0,0]} />
                  <Bar isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} dataKey="saldo" name="Resultado" fill="#a88948" radius={[4,4,0,0]} />
                </BarChart>
              </ResponsiveContainer>
              
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                 {resumo.length >= 2 && (() => {
                    const atual = resumo[resumo.length - 1];
                    const anterior = resumo[resumo.length - 2];
                    const diffRec = atual.receitas - anterior.receitas;
                    const pctRec = anterior.receitas > 0 ? (diffRec / anterior.receitas) * 100 : 0;
                    return (
                      <div style={{ padding: '10px 12px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                         <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>MoM Receita</span>
                         <span className={`saas-delta-pill ${diffRec >= 0 ? 'up' : 'down'}`}>
                           {diffRec >= 0 ? '↑' : '↓'} {Math.abs(pctRec).toFixed(1)}% ({fmt.currency(diffRec)})
                         </span>
                      </div>
                    )
                 })()}
                 {resumo.length >= 2 && (() => {
                    const atual = resumo[resumo.length - 1];
                    const anterior = resumo[resumo.length - 2];
                    const diffDesp = atual.despesas - anterior.despesas;
                    const pctDesp = anterior.despesas > 0 ? (diffDesp / anterior.despesas) * 100 : 0;
                    return (
                      <div style={{ padding: '10px 12px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                         <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>MoM Despesas</span>
                         <span className={`saas-delta-pill ${diffDesp <= 0 ? 'up' : 'down'}`}>
                           {diffDesp <= 0 ? '↓' : '↑'} {Math.abs(pctDesp).toFixed(1)}% ({fmt.currency(diffDesp)})
                         </span>
                      </div>
                    )
                 })()}
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: '22px 24px' }}>
            <div className="card-header">
              <div>
                <div className="card-title" style={{ fontSize: 17, fontWeight: 700 }}>Mapeamento de Despesas</div>
                <div className="card-subtitle" style={{ fontSize: 13.5 }}>Classificação ABC — Mês atual</div>
              </div>
            </div>
            <div className="chart-container" style={{ position: 'relative' }}>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie isAnimationActive={!reduzirMovimento} animationDuration={650} animationBegin={0} data={categorias} cx="50%" cy="50%" innerRadius={68} outerRadius={100} paddingAngle={3} dataKey="value" stroke="none">
                    {categorias.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip 
                    formatter={(v: any) => fmt.currency(Number(v || 0))} 
                    contentStyle={{ background: 'var(--dk-bg-ffffff, #ffffff)', border: '1px solid var(--border)', borderRadius: 10, boxShadow: '0 4px 14px rgba(0,0,0,0.06)' }} 
                  />
                  <Legend wrapperStyle={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 600, paddingTop: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Central de Relatórios + Portadores */}
        <div className="saas-bento-main" style={{ marginBottom: 20 }}>
          <div className="card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column' }}>
            <div className="card-header" style={{ marginBottom: 16 }}>
              <div>
                <div className="card-title" style={{ fontSize: 17, fontWeight: 700 }}>Central de Relatórios e Auditoria</div>
                <div className="card-subtitle" style={{ fontSize: 13.5 }}>Demonstrativos detalhados e leitura gerencial</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12, flex: 1 }}>
                <a href={`/consultor/relatorios?empresaId=${empresaId}&tab=fluxo&mes=${mesSelecionado}`} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', background: 'var(--bg-base)', borderRadius: 12, border: '1px solid var(--border)', textDecoration: 'none', color: 'inherit', transition: 'border-color 0.16s ease' }}>
                  <div style={{ width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--blue-bg)', color: 'var(--blue)', borderRadius: 10, flexShrink: 0 }}>
                    <Activity size={20} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>Fluxo de Caixa Mensal</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Entradas, Saídas e Saldos Diários (Regime de Caixa)</div>
                  </div>
                  <ArrowRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                </a>

                <a href={`/consultor/relatorios?empresaId=${empresaId}&tab=dre&mes=${mesSelecionado}`} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', background: 'var(--bg-base)', borderRadius: 12, border: '1px solid var(--border)', textDecoration: 'none', color: 'inherit', transition: 'border-color 0.16s ease' }}>
                  <div style={{ width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--green-bg)', color: 'var(--green)', borderRadius: 10, flexShrink: 0 }}>
                    <TrendingUp size={20} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>DRE Gerencial</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Análise de Resultados e Provisões (Regime de Competência)</div>
                  </div>
                  <ArrowRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                </a>

                <a href={`/consultor/balanco-patrimonial?empresaId=${empresaId}&mes=${mesSelecionado}`} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 18px', background: 'var(--bg-base)', borderRadius: 12, border: '1px solid var(--border)', textDecoration: 'none', color: 'inherit', transition: 'border-color 0.16s ease' }}>
                  <div style={{ width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--yellow-bg)', color: 'var(--yellow)', borderRadius: 10, flexShrink: 0 }}>
                    <Scale size={20} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>Balanço Patrimonial</div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>Ativos, Passivos, PL e Indicadores de Liquidez</div>
                  </div>
                  <ArrowRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                </a>
            </div>
          </div>

          <div className="card" style={{ padding: '22px 24px' }}>
            <div className="card-header" style={{ marginBottom: 16 }}>
              <div className="card-title" style={{ fontSize: 17, fontWeight: 700 }}>Concentração nos Portadores</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {portadoresList.map((p, i) => {
                const pct = totais.portadores > 0 ? (Math.max(0, p.saldo) / totais.portadores) * 100 : 0;
                const color = COLORS[i % COLORS.length];
                return (
                  <div key={i} style={{ padding: '10px 12px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 24, height: 24, background: `${color}18`, borderRadius: 6, color, flexShrink: 0 }}>
                          <Landmark size={13} />
                        </span>
                        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nome}</span>
                      </div>
                      <span style={{ fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: p.saldo >= 0 ? 'var(--green)' : 'var(--red)', flexShrink: 0 }}>
                        {fmt.currency(p.saldo)}
                      </span>
                    </div>
                    <div style={{ height: 6, background: 'var(--border)', borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: color, borderRadius: 99, transition: 'width 0.7s ease' }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Políticas e Diretrizes Estratégicas */}
            {(empresa?.politicaReceberName || empresa?.politicaComprasName || empresa?.politicaCobrancaName) && (
              <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border-light)' }}>
                <h4 style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>Políticas Estratégicas</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {empresa.politicaReceberName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Banknote size={16} style={{ color: 'var(--green)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>Contas a Receber</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>{empresa.politicaReceberName}</div>
                        </div>
                      </div>
                      <a
                        href={`/api/empresas/policy?id=${empresa.id}&type=receber`}
                        download={empresa.politicaReceberName}
                        className="btn btn-secondary btn-sm"
                      >
                        Baixar Doc
                      </a>
                    </div>
                  )}
                  {empresa.politicaComprasName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <ShoppingBag size={16} style={{ color: 'var(--gold)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>Compras / Suprimentos</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>{empresa.politicaComprasName}</div>
                        </div>
                      </div>
                      <a
                        href={`/api/empresas/policy?id=${empresa.id}&type=compras`}
                        download={empresa.politicaComprasName}
                        className="btn btn-secondary btn-sm"
                      >
                        Baixar Doc
                      </a>
                    </div>
                  )}
                  {empresa.politicaCobrancaName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'var(--bg-base)', borderRadius: 10, border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Scale size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)' }}>Cobrança / Crédito</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>{empresa.politicaCobrancaName}</div>
                        </div>
                      </div>
                      <a
                        href={`/api/empresas/policy?id=${empresa.id}&type=cobranca`}
                        download={empresa.politicaCobrancaName}
                        className="btn btn-secondary btn-sm"
                      >
                        Baixar Doc
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Endividamentos List (Se houver) */}
        {endividamentos.length > 0 && (
          <div className="card" style={{ marginBottom: 20, padding: '22px 24px' }}>
            <div className="card-header" style={{ marginBottom: 16 }}>
              <div>
                <div className="card-title" style={{ fontSize: 17, fontWeight: 700 }}>Resumo de Endividamentos</div>
                <div className="card-subtitle" style={{ fontSize: 13.5 }}>Acompanhamento de contratos e financiamentos em andamento</div>
              </div>
              <a href="/consultor/endividamento" className="btn btn-secondary btn-sm">
                Ver Detalhes <ArrowRight size={14} />
              </a>
            </div>
            
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Banco / Conta</th>
                    <th>Contrato</th>
                    <th>Taxa</th>
                    <th>Faltantes</th>
                    <th>Parcela</th>
                    <th style={{ textAlign: 'right' }}>Saldo Devedor Estimado</th>
                  </tr>
                </thead>
                <tbody>
                  {endividamentos.slice(0, 5).map(e => (
                    <tr key={e.id}>
                      <td style={{ fontWeight: 600 }}>{e.banco}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{e.contrato}</td>
                      <td>{e.taxa}% /m</td>
                      <td>{e.parcelasFaltantes}x</td>
                      <td style={{ color: 'var(--red)', fontWeight: 600 }}>{fmt.currency(e.parcela)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--yellow)' }}>
                        {fmt.currency(Math.max(0, e.valorAPagar - e.pagamentoMes))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recent Lancamentos */}
        <div className="card" style={{ padding: '22px 24px' }}>
          <div className="card-header" style={{ marginBottom: 16 }}>
            <div>
              <div className="card-title" style={{ fontSize: 17, fontWeight: 700 }}>Radar de Lançamentos</div>
              <div className="card-subtitle" style={{ fontSize: 13.5 }}>Últimas movimentações financeiras executadas ou previstas</div>
            </div>
            <a href="/consultor/lancamentos" className="btn btn-primary btn-sm">
              Gestão Completa <ArrowRight size={14} />
            </a>
          </div>
          
          <div className="portal-filters">
            <input type="search" aria-label="Buscar nos últimos lançamentos" placeholder="Descrição, portador ou status" value={buscaRadar} onChange={e => setBuscaRadar(e.target.value)} />
            <select aria-label="Tipo de lançamento" value={tipoRadar} onChange={e => setTipoRadar(e.target.value)}>
              <option value="">Todos os tipos</option><option value="receita">Receitas</option><option value="despesa">Despesas</option>
            </select>
            <span role="status">{resultadosRadar.length} de {lancRecentes.length}</span>
            {(buscaRadar || tipoRadar) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setBuscaRadar(''); setTipoRadar(''); }}>Limpar</button>}
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Tipo</th>
                  <th>Portador</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Valor</th>
                </tr>
              </thead>
              <tbody>
                {!resultadosRadar.length && <tr><td colSpan={6}>Nenhum lançamento encontrado.</td></tr>}
                {resultadosRadar.map(({ l, port }) => {
                  return (
                    <tr key={l.id}>
                      <td style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>{fmt.date(l.data)}</td>
                      <td style={{ fontWeight: 600 }}>{l.descricao}</td>
                      <td>
                        {l.tipo === 'receita' ? (
                          <span className="saas-delta-pill up"><TrendingUp size={12} /> Receita</span>
                        ) : (
                          <span className="saas-delta-pill down"><TrendingDown size={12} /> Despesa</span>
                        )}
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>{port?.nome || '-'}</td>
                      <td>
                        {l.status === 'realizado' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--blue)', fontSize: 13, fontWeight: 600 }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--blue)', display: 'inline-block' }} /> Realizado
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--yellow)', fontSize: 13, fontWeight: 600 }}>
                            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--yellow)', display: 'inline-block' }} /> Previsto
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: l.tipo === 'receita' ? 'var(--green)' : 'var(--red)' }}>
                        {l.tipo === 'receita' ? '+' : '-'}{fmt.currency(l.valor)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
