'use client';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { store, Empresa } from '../../../lib/store';
import { fmt } from '../../../lib/reports';
import GeminiTips from '../../../components/GeminiTips';
import AnimatedCounter from '../../../components/AnimatedCounter';
import AIInsights from '../../../components/AIInsights';
import HealthScore from '../../../components/HealthScore';
import ProjecaoCaixaResumo from '../../../components/ProjecaoCaixaResumo';
import DailyAiBriefing from '../../../components/DailyAiBriefing';
import OportunidadePrivilegeCard from '../../../components/OportunidadePrivilegeCard';
import OpenFinanceModal from '../../../components/OpenFinanceModal';
import { TrendingUp, TrendingDown, Activity, Percent, Scale, CalendarDays, ShieldCheck, ReceiptText, UploadCloud, MessageSquare, Clock, Landmark } from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';

export default function ClienteDashboard() {
  const router = useRouter();
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  // Dynamically initialize from the user's assigned company
  const [empresaId, setEmpresaId] = useState(() => {
    const saved = typeof window !== 'undefined' ? sessionStorage.getItem('cf_empresa_sel') : null;
    return store.getSafeEmpresaId(saved);
  });
  const [resumo, setResumo] = useState<ReturnType<typeof store.getResumoMensal>>([]);
  const [totais, setTotais] = useState({ receitas: 0, despesas: 0, saldo: 0, portadores: 0 });
  const [totaisAnterior, setTotaisAnterior] = useState({ receitas: 0, despesas: 0 });
  const [carregado, setCarregado] = useState(false);
  const [portadoresList, setPortadoresList] = useState<{ nome: string; saldo: number; tipo: string }[]>([]);
  const [categorias, setCategorias] = useState<{ name: string; value: number; color: string }[]>([]);
  const [tendencia, setTendencia] = useState<{ mes: string; receitas: number; despesas: number; saldo: number }[]>([]);
  const [valuation, setValuation] = useState({ ebitdaMedio: 0, mult: 5, divida: 0, valor: 0 });
  const [agendasSemana, setAgendasSemana] = useState<any[]>([]);
  const [contasSemana, setContasSemana] = useState<{ qtd: number; valor: number }>({ qtd: 0, valor: 0 });
  const [userName, setUserName] = useState('');
  const [modalOpenFinancePj, setModalOpenFinancePj] = useState(false);
  
  const [mesSelecionado, setMesSelecionado] = useState(() => {
    const hoje = new Date();
    return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
  });

  const meses = useMemo(() => {
    const list: string[] = [];
    const hoje = new Date();
    for (let i = 0; i < 12; i++) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
      list.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return list;
  }, []);

  const [dataIni, dataFim] = useMemo(() => {
    const [ano, mes] = mesSelecionado.split('-').map(Number);
    const dIni = `${mesSelecionado}-01`;
    const dFim = new Date(ano, mes, 0).toISOString().split('T')[0];
    return [dIni, dFim];
  }, [mesSelecionado]);

  useEffect(() => {
    const u = store.getCurrentUser();
    if (u) {
      setUserName(u.name);
    }
  }, []);

  const COLORS = ['#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#ef4444', '#06b6d4'];

  const load = useCallback((eId: string, mesSel: string) => {
    const safeId = store.getSafeEmpresaId(eId);
    if (!safeId) return;
    const e = store.getEmpresas().find(x => x.id === safeId) || null;
    setEmpresa(e);
    setEmpresaId(safeId);

    const r = store.getResumoMensal(safeId, 6);
    setResumo(r);
    setTendencia(r);

    const todosLancs = store.getLancamentos(safeId);
    const hojeIso = new Date().toISOString().slice(0, 10);
    const em7DiasIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const pendentes7d = todosLancs.filter(
      l => l.status === 'previsto' && l.data >= hojeIso && l.data <= em7DiasIso
    );
    setContasSemana({
      qtd: pendentes7d.length,
      valor: pendentes7d.reduce((acc, l) => acc + (Number(l.valor) || 0), 0),
    });

    const lancs = todosLancs.filter(l => l.status === 'realizado');
    const lancsMs = lancs.filter(l => l.data.startsWith(mesSel));
    const plano = store.getPlanoContas(safeId);
    const rec = lancsMs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = plano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'receita';
    }).reduce((a, l) => {
      const pc = plano.find(p => p.id === l.planoContaId);
      const isRedutora = pc && pc.descricao.trim().startsWith('( - )');
      return a + (isRedutora ? -l.valor : l.valor);
    }, 0);
    const desp = lancsMs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = plano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'despesa';
    }).reduce((a, l) => a + l.valor, 0);

    const [ano, mes] = mesSel.split('-').map(Number);
    const dataFimPeriodo = new Date(ano, mes, 0).toISOString().split('T')[0];
    const ports = store.getPortadores(eId);
    const totalPort = ports.reduce((a, p) => a + store.getSaldoPortador(p.id, eId, dataFimPeriodo), 0);
    setTotais({ receitas: rec, despesas: desp, saldo: rec - desp, portadores: totalPort });
    setPortadoresList(ports.map(p => ({ nome: p.nome, saldo: store.getSaldoPortador(p.id, eId, dataFimPeriodo), tipo: p.tipo })));

    // Mesma competência, mês anterior — só para a variação (MoM) dos cards.
    const dataMesSel = new Date(ano, mes - 1, 1);
    const mesAntDate = new Date(dataMesSel.getFullYear(), dataMesSel.getMonth() - 1, 1);
    const mesAntStr = `${mesAntDate.getFullYear()}-${String(mesAntDate.getMonth() + 1).padStart(2, '0')}`;
    const lancsMsAnt = lancs.filter(l => l.data.startsWith(mesAntStr));
    const recAnt = lancsMsAnt.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = plano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'receita';
    }).reduce((a, l) => {
      const pc = plano.find(p => p.id === l.planoContaId);
      const isRedutora = pc && pc.descricao.trim().startsWith('( - )');
      return a + (isRedutora ? -l.valor : l.valor);
    }, 0);
    const despAnt = lancsMsAnt.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = plano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'despesa';
    }).reduce((a, l) => a + l.valor, 0);
    setTotaisAnterior({ receitas: recAnt, despesas: despAnt });

    const despCats: Record<string, number> = {};
    lancsMs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = plano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return l.tipo === 'despesa';
    }).forEach(l => {
      const pc = plano.find(p => p.id === l.planoContaId);
      const nome = pc?.descricao || 'Outros';
      despCats[nome] = (despCats[nome] || 0) + l.valor;
    });
    setCategorias(
      Object.entries(despCats).sort((a,b)=>b[1]-a[1]).slice(0,6)
        .map(([name,value],i)=>({ name, value, color: COLORS[i % COLORS.length] }))
    );

    // Motor de Valuation Estimativa no Dashboard do Cliente
    const ebitdas = r.map(m => m.receitas - m.despesas);
    const ebitdaMedio = ebitdas.reduce((acc, cur) => acc + cur, 0) / Math.max(ebitdas.length, 1);
    
    // Calcula divida do Endividamento
    const endivs = store.getEndividamentos(eId);
    const totalDiv = endivs.reduce((acc, e) => acc + Math.max(0, e.valorAPagar - e.pagamentoMes), 0);
    
    const valor = (ebitdaMedio * 12 * 5) - totalDiv;
    setValuation({ ebitdaMedio, mult: 5, divida: totalDiv, valor: valor > 0 ? valor : 0 });

    // Próximos compromissos — janela de 14 dias (não só a semana corrente),
    // pra sempre dar algo útil pra mostrar mesmo perto do fim de semana.
    const hj = new Date();
    const sIni = `${hj.getFullYear()}-${String(hj.getMonth() + 1).padStart(2, '0')}-${String(hj.getDate()).padStart(2, '0')}`;
    const dtFim = new Date(hj); dtFim.setDate(hj.getDate() + 14);
    const sFim = `${dtFim.getFullYear()}-${String(dtFim.getMonth() + 1).padStart(2, '0')}-${String(dtFim.getDate()).padStart(2, '0')}`;
    const tarefas = store.getAgendaTasks()
      .filter(t => t.empresaId === eId && t.dateStr >= sIni && t.dateStr <= sFim && !t.completed)
      .sort((a,b) => a.dateStr.localeCompare(b.dateStr) || (a.horario || '').localeCompare(b.horario || ''));
    setAgendasSemana(tarefas);

    setCarregado(true);
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem('cf_empresa_sel');
    const safeId = store.getSafeEmpresaId(saved);
    load(safeId, mesSelecionado);
    
    const handler = (e: Event) => load((e as CustomEvent).detail, mesSelecionado);
    const dataHandler = () => {
      const current = sessionStorage.getItem('cf_empresa_sel');
      load(store.getSafeEmpresaId(current), mesSelecionado);
    };

    window.addEventListener('empresaChange', handler);
    window.addEventListener('cfDataChange', dataHandler);
    return () => {
      window.removeEventListener('empresaChange', handler);
      window.removeEventListener('cfDataChange', dataHandler);
    };
  }, [load, mesSelecionado]);

  const margem = totais.receitas > 0 ? ((totais.saldo / totais.receitas) * 100) : 0;
  
  const hojeData = new Date();
  const diaDaSemana = hojeData.getDay(); // 0 (Dom) a 6 (Sáb)
  
  const inicioSemana = new Date(hojeData);
  inicioSemana.setDate(hojeData.getDate() - diaDaSemana);
  const inicioSemanaStr = inicioSemana.toISOString().split('T')[0];

  const fimSemana = new Date(hojeData);
  fimSemana.setDate(hojeData.getDate() + (6 - diaDaSemana));
  const fimSemanaStr = fimSemana.toISOString().split('T')[0];

  // Cálculos da semana atual
  const lancsSemana = store.getLancamentos(empresaId).filter(l => 
    l.data >= inicioSemanaStr && l.data <= fimSemanaStr && l.planoContaId !== 'transf'
  );

  const entradasSemana = lancsSemana.filter(l => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0);
  const saidasSemana = lancsSemana.filter(l => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0);
  
  const [ySel, moSel] = mesSelecionado.split('-');
  const dSel = new Date(Number(ySel), Number(moSel) - 1, 1);
  const mesAtualLabel = dSel.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });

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
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 6, fontSize: 13, fontWeight: 800, color: favoravel ? 'var(--green)' : 'var(--red)' }}>
        {subiu ? '▲' : '▼'} {Math.abs(pct).toFixed(1)}% <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>vs. mês anterior</span>
      </div>
    );
  };

  const rotularDia = (iso: string): string => {
    const hojeIso = new Date().toISOString().split('T')[0];
    const amanhaIso = new Date(Date.now() + 86400000).toISOString().split('T')[0];
    if (iso === hojeIso) return 'Hoje';
    if (iso === amanhaIso) return 'Amanhã';
    const [a, m, d] = iso.split('-');
    return `${d}/${m}`;
  };

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Painel Executivo — {empresa?.nomeFantasia}</div>
          <div className="page-subtitle">
            Evolução Mensal • {mesAtualLabel}
          </div>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <a
            href="/cliente/dashboard2"
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#600000', borderColor: '#600000', fontWeight: 600 }}
          >
            <ShieldCheck size={14} /> Dashboard 2 (Fiscal & CNDs)
          </a>
          <select 
            className="form-control" 
            value={mesSelecionado} 
            onChange={e => setMesSelecionado(e.target.value)}
            style={{ 
              width: '185px', 
              background: '#ffffff', 
              borderRadius: '99px',
              border: '1px solid #e5e5e5',
              fontWeight: 500,
              padding: '8px 14px',
            }}
          >
            {meses.map(m => {
              const [y, mo] = m.split('-');
              const d = new Date(Number(y), Number(mo) - 1, 1);
              return (
                <option key={m} value={m}>
                  {d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      <div className="page-body">
        <DailyAiBriefing empresaId={empresaId} />
        {/* Modo Executivo — Ações Rápidas em 1 toque (Mobile & Desktop) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: 12,
            marginBottom: 20,
          }}
        >
          {[
            {
              titulo: 'Emitir NFS-e',
              sub: 'Nota fiscal em 1 clique',
              icon: ReceiptText,
              bg: 'rgba(96, 0, 0, 0.08)',
              color: '#600000',
              href: '/cliente/nfse',
            },
            {
              titulo: 'Enviar Comprovante',
              sub: 'Lançamento rápido com IA',
              icon: UploadCloud,
              bg: '#eff6ff',
              color: '#1d4ed8',
              href: '/cliente/lancamentos',
            },
            {
              titulo: 'Contas da Semana',
              sub: contasSemana.qtd > 0 ? `${contasSemana.qtd} prevista(s) • ${fmt.currency(contasSemana.valor)}` : 'Nenhuma pendência em 7 dias',
              icon: Clock,
              bg: contasSemana.qtd > 0 ? '#fffbeb' : '#f0fdf4',
              color: contasSemana.qtd > 0 ? '#b45309' : '#15803d',
              href: '/cliente/lancamentos',
            },
            {
              titulo: 'Open Finance PJ',
              sub: 'Conectar bancos da empresa',
              icon: Landmark,
              bg: '#f1f5f9',
              color: '#0f172a',
              href: '#open-finance-pj',
            },
            {
              titulo: 'Falar com Consultor',
              sub: 'Atendimento Privilege',
              icon: MessageSquare,
              bg: '#f0fdf4',
              color: '#15803d',
              href: 'https://wa.me/5546999048990?text=Ol%C3%A1%2C%20preciso%20falar%20com%20meu%20consultor%20da%20Privilege.',
            },
          ].map(card => {
            const Icon = card.icon;
            return (
              <button
                key={card.titulo}
                type="button"
                onClick={() => {
                  if (card.href === '#open-finance-pj') {
                    setModalOpenFinancePj(true);
                  } else if (card.href.startsWith('http')) {
                    window.open(card.href, '_blank', 'noopener,noreferrer');
                  } else {
                    router.push(card.href);
                  }
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '14px 16px',
                  borderRadius: 16,
                  border: '1px solid var(--border, #e5e5e5)',
                  background: 'var(--bg-card, #ffffff)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'border-color 0.15s, transform 0.15s',
                }}
              >
                <span
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 12,
                    background: card.bg,
                    color: card.color,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={18} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: 'var(--text-primary, #171717)' }}>
                    {card.titulo}
                  </span>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 13.5,
                      color: 'var(--text-muted, #737373)',
                      marginTop: 2,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {card.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Card Editorial Principal (Padrão Home: #0a0a0a + Card Claro) */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 20,
          marginBottom: 28,
        }}>
          <div style={{
            background: '#0a0a0a',
            color: '#ffffff',
            borderRadius: 24,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#a3a3a3' }}>
                Saldo Disponível nas Contas
              </span>
              <span style={{ fontSize: 13, padding: '3px 10px', borderRadius: 99, background: 'rgba(255,255,255,0.1)', color: '#e5e5e5' }}>
                {primeiroNome ? `${saudacao}, ${primeiroNome}` : mesAtualLabel}
              </span>
            </div>
            <div style={{
              fontVariantNumeric: 'tabular-nums',
              fontSize: 38,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: '-0.02em',
              color: '#ffffff',
              margin: '16px 0 12px',
            }}>
              <AnimatedCounter target={totais.portadores} prefix="R$ " decimals={2} />
            </div>
            <div style={{ fontSize: 14, color: '#a3a3a3' }}>
              Posição consolidada de liquidez da <strong style={{ color: '#fff' }}>{empresa?.razaoSocial}</strong>.
            </div>
          </div>

          <div className="card" style={{
            borderRadius: 24,
            padding: '28px 32px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#600000', marginBottom: 6 }}>
                Valuation Estimado do Negócio ({valuation.mult}x EBITDA)
              </div>
              <div style={{
                fontVariantNumeric: 'tabular-nums',
                fontSize: 32,
                fontWeight: 700,
                lineHeight: 1.1,
                color: '#000000',
              }}>
                <AnimatedCounter target={valuation.valor} prefix="R$ " decimals={2} />
              </div>
              <div style={{ fontSize: 14, color: '#525252', marginTop: 8 }}>
                Valor estimado construindo um EBITDA médio consistente de <strong><AnimatedCounter target={valuation.ebitdaMedio} prefix="R$ " decimals={2} /></strong>/mês.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 24, paddingTop: 14, marginTop: 14, borderTop: '1px solid #f0f0f0', fontSize: 14 }}>
              <div>
                <span style={{ color: '#737373' }}>Entradas na Semana: </span>
                <strong style={{ color: 'var(--green)' }}>{fmt.currency(entradasSemana)}</strong>
              </div>
              <div>
                <span style={{ color: '#737373' }}>Saídas na Semana: </span>
                <strong style={{ color: 'var(--red)' }}>{fmt.currency(saidasSemana)}</strong>
              </div>
            </div>
          </div>
        </div>
        
        {/* Próximos compromissos — sempre visível (com estado vazio), próximos 14 dias */}
        <div className="card" style={{
          marginBottom: 28, padding: '22px 28px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: agendasSemana.length > 0 ? 16 : 4, flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', color: '#000000', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <CalendarDays size={18} style={{ color: 'var(--accent)' }} /> Próximos Compromissos
            </h3>
            <a href="/cliente/agenda" style={{ fontSize: 14, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>
              Ver agenda completa →
            </a>
          </div>

          {agendasSemana.length === 0 ? (
            <div style={{ fontSize: 14.5, color: 'var(--text-muted)', padding: '8px 0 4px' }}>
              Nenhum compromisso agendado para os próximos 14 dias.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
              {agendasSemana.slice(0, 6).map(ag => {
                const rotulo = rotularDia(ag.dateStr);
                const isHoje = rotulo === 'Hoje';
                return (
                  <div key={ag.id} style={{
                    padding: 16, borderRadius: 14, background: isHoje ? 'rgba(96,0,0,0.03)' : '#fafafa',
                    border: `1px solid ${isHoje ? 'rgba(96,0,0,0.2)' : '#e5e5e5'}`,
                  }}>
                    <div style={{ fontSize: 14, color: 'var(--accent)', fontWeight: 600, marginBottom: 4, textTransform: 'capitalize' }}>
                      {rotulo} às {ag.horario}
                    </div>
                    <div style={{ fontSize: 15.5, fontWeight: 600, color: '#171717', marginBottom: 4 }}>{ag.title}</div>
                    {ag.location && <div style={{ fontSize: 13.5, color: '#737373' }}>{ag.location}</div>}
                  </div>
                );
              })}
              {agendasSemana.length > 6 && (
                <a href="/cliente/agenda" style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none',
                  padding: 16, borderRadius: 14, background: '#fafafa', border: '1px dashed #d4d4d4',
                  fontSize: 14.5, fontWeight: 600, color: '#525252',
                }}>
                  +{agendasSemana.length - 6} mais →
                </a>
              )}
            </div>
          )}
        </div>

        <GeminiTips
          empresaId={empresaId}
          dataIni={dataIni}
          dataFim={dataFim}
          contextKey={mesSelecionado}
        />
        
        {/* Painel de IA / Inteligência */}
        <AIInsights empresaId={empresaId} mesSelecionado={mesSelecionado} />

        {/* Foco na Semana */}
        <ProjecaoCaixaResumo empresaId={empresaId} meses={6} href={null} />

        {/* Recomendação Consultiva Privilege: Capital de Giro & Consórcio Patrimonial */}
        {carregado && (
          <div style={{ marginTop: 18 }}>
            <OportunidadePrivilegeCard
              origem="pj_bpo"
              empresaNome={empresa?.nomeFantasia || empresa?.razaoSocial}
              saldoAtual={totais.saldo}
              saldoProjetado={totais.portadores - contasSemana.valor}
              totalDividas={valuation.divida}
              totalPatrimonio={Math.max(0, totais.portadores)}
              contextoResumo={`Empresa ${empresa?.nomeFantasia || empresa?.razaoSocial || ''} (${mesSelecionado}): Receitas ${fmt.currency(totais.receitas)}, Despesas ${fmt.currency(totais.despesas)}, Resultado ${fmt.currency(totais.saldo)}, Caixa atual ${fmt.currency(totais.portadores)}, Contas 7d ${fmt.currency(contasSemana.valor)}, Dívidas ${fmt.currency(valuation.divida)}`}
            />
          </div>
        )}

        <OpenFinanceModal
          aberto={modalOpenFinancePj}
          onFechar={() => setModalOpenFinancePj(false)}
          escopo="pj"
          empresaId={empresaId}
        />

        <div className="stat-grid" style={{ marginBottom: 28 }}>
          <div className="stat-card" style={{ opacity: carregado ? 1 : 0.4, transition: 'opacity .3s' }}>
            <div className="stat-icon green"><TrendingUp size={18} /></div>
            <div className="stat-label">Entradas no Mês</div>
            <div className="stat-value"><AnimatedCounter target={totais.receitas} prefix="R$ " decimals={2} /></div>
            {carregado && <TrendBadge atual={totais.receitas} anterior={totaisAnterior.receitas} favoravelSeMaior={true} />}
          </div>
          <div className="stat-card" style={{ opacity: carregado ? 1 : 0.4, transition: 'opacity .3s' }}>
            <div className="stat-icon red"><TrendingDown size={18} /></div>
            <div className="stat-label">Saídas no Mês</div>
            <div className="stat-value"><AnimatedCounter target={totais.despesas} prefix="R$ " decimals={2} /></div>
            {carregado && <TrendBadge atual={totais.despesas} anterior={totaisAnterior.despesas} favoravelSeMaior={false} />}
          </div>
          <div className="stat-card" style={{ opacity: carregado ? 1 : 0.4, transition: 'opacity .3s' }}>
            <div className={`stat-icon ${totais.saldo >= 0 ? 'blue' : 'red'}`}><Activity size={18} /></div>
            <div className="stat-label">Resultado Líquido (Mês)</div>
            <div className="stat-value" style={{ color: totais.saldo >= 0 ? 'var(--green)' : 'var(--red)' }}>
              <AnimatedCounter target={totais.saldo} prefix="R$ " decimals={2} />
            </div>
            {carregado && <TrendBadge atual={totais.saldo} anterior={totaisAnterior.receitas - totaisAnterior.despesas} favoravelSeMaior={true} />}
          </div>
          <div className="stat-card">
            <div className="stat-icon purple"><Percent size={18} /></div>
            <div className="stat-label">Margem Operacional</div>
            <div className="stat-value" style={{ color: margem >= 20 ? 'var(--green)' : margem >= 0 ? 'var(--yellow)' : 'var(--red)' }}>
              {margem.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid-21" style={{ marginBottom: 24 }}>
          <div className="glass-card card-dynamic animate-slide-up" style={{ padding: '24px 28px', border: '1px solid rgba(255,255,255,0.96)', background: 'rgba(255,255,255,0.94)', animationDelay: '1000ms' }}>
            <div className="card-header">
              <div>
                <div className="card-title text-gradient" style={{ fontSize: '20px', fontWeight: 800 }}>Evolução Financeira</div>
                <div className="card-subtitle" style={{ fontSize: '14.5px' }}>Receitas, despesas e resultado líquido mensal</div>
              </div>
            </div>
            <div className="chart-container" style={{ paddingTop: '12px' }}>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={resumo} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
                  <XAxis dataKey="mes" tick={{ fill: 'var(--text-muted)', fontSize: 13, fontWeight: 600 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 12.5 }} axisLine={false} tickLine={false} tickFormatter={v => `R$${(v/1000).toFixed(0)}k`} />
                  <Tooltip 
                    contentStyle={{ background: 'rgba(255,255,255,0.9)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.8)', borderRadius: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }} 
                    formatter={(v: any) => fmt.currency(Number(v || 0))} 
                  />
                  <Legend wrapperStyle={{ fontSize: 14, color: 'var(--text-secondary)', fontWeight: 600 }} />
                  <Bar dataKey="receitas" name="Receitas" fill="url(#colorRec)" radius={[6,6,0,0]} />
                  <Bar dataKey="despesas" name="Despesas" fill="url(#colorDesp)" radius={[6,6,0,0]} />
                  <defs>
                    <linearGradient id="colorRec" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.9}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.6}/>
                    </linearGradient>
                    <linearGradient id="colorDesp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.9}/>
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0.6}/>
                    </linearGradient>
                  </defs>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-card card-dynamic animate-slide-up" style={{ padding: '24px 28px', border: '1px solid rgba(255,255,255,0.96)', background: 'rgba(255,255,255,0.45)', animationDelay: '1100ms' }}>
            <div className="card-header">
              <div className="card-title" style={{ fontSize: '18px', fontWeight: 800 }}>Distribuição de Despesas</div>
            </div>
            <div className="chart-container" style={{ position: 'relative' }}>
              {/* Glow center */}
              <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', width: '100px', height: '100px', background: 'rgba(255,255,255,0.8)', filter: 'blur(20px)', borderRadius: '50%', zIndex: 0 }} />
              <ResponsiveContainer width="100%" height={280} style={{ zIndex: 1, position: 'relative' }}>
                <PieChart>
                  <Pie data={categorias} cx="50%" cy="50%" innerRadius={65} outerRadius={95} paddingAngle={4} dataKey="value" stroke="none">
                    {categorias.map((entry, i) => <Cell key={i} fill={entry.color} style={{ filter: 'drop-shadow(0px 4px 6px rgba(0,0,0,0.1))' }} />)}
                  </Pie>
                  <Tooltip 
                    formatter={(v: any) => fmt.currency(Number(v || 0))} 
                    contentStyle={{ background: 'rgba(255,255,255,0.95)', border: 'none', borderRadius: 12, boxShadow: '0 4px 20px rgba(0,0,0,0.1)' }} 
                  />
                  <Legend wrapperStyle={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600, paddingTop: '10px' }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Área de Central de Relatórios + portadores */}
        <div className="grid-21">
          <div className="glass-card card-dynamic animate-slide-up" style={{ padding: '24px 28px', border: '1px solid rgba(255,255,255,0.94)', background: 'linear-gradient(145deg, rgba(255,255,255,0.8) 0%, rgba(255,255,255,0.4) 100%)', animationDelay: '800ms', display: 'flex', flexDirection: 'column' }}>
            <div className="card-header" style={{ marginBottom: 24 }}>
              <div>
                <div className="card-title text-gradient" style={{ fontSize: '18px', fontWeight: 800 }}>Sua Central Financeira</div>
                <div className="card-subtitle" style={{ fontSize: '14.5px' }}>Acesse rapidamente os demonstrativos completos</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px', flex: 1 }}>
                <a href={`/cliente/relatorios?empresaId=${empresaId}&tab=fluxo&mes=${mesSelecionado}`} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px', background: 'rgba(255,255,255,0.9)', borderRadius: '16px', border: '1px solid rgba(59, 130, 246, 0.2)', textDecoration: 'none', color: 'inherit', boxShadow: '0 4px 15px rgba(0,0,0,0.03)', transition: 'all 0.3s' }} className="card-dynamic">
                  <div style={{ width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(59, 130, 246, 0.1)', color: '#3b82f6', borderRadius: '12px' }}>
                    <Activity size={24} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>Fluxo de Caixa Mensal</div>
                    <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>Entradas e Saídas Efetivas (Despesas Pagas e Receitas Recebidas)</div>
                  </div>
                  <div style={{ width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#3b82f6', color: '#fff', borderRadius: '50%', fontWeight: 800 }}>-&gt;</div>
                </a>

                <a href={`/cliente/relatorios?empresaId=${empresaId}&tab=dre&mes=${mesSelecionado}`} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px', background: 'rgba(255,255,255,0.9)', borderRadius: '16px', border: '1px solid rgba(16, 185, 129, 0.2)', textDecoration: 'none', color: 'inherit', boxShadow: '0 4px 15px rgba(0,0,0,0.03)', transition: 'all 0.3s' }} className="card-dynamic">
                  <div style={{ width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', borderRadius: '12px' }}>
                    <TrendingUp size={24} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>DRE Gerencial</div>
                    <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>Saúde Financeira pela Competência e Indicadores de Capacidade</div>
                  </div>
                  <div style={{ width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#10b981', color: '#fff', borderRadius: '50%', fontWeight: 800 }}>-&gt;</div>
                </a>

                <a href={`/cliente/relatorios?empresaId=${empresaId}&tab=balanco&mes=${mesSelecionado}`} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '20px', background: 'rgba(255,255,255,0.9)', borderRadius: '16px', border: '1px solid rgba(245, 158, 11, 0.2)', textDecoration: 'none', color: 'inherit', boxShadow: '0 4px 15px rgba(0,0,0,0.03)', transition: 'all 0.3s' }} className="card-dynamic">
                  <div style={{ width: 48, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', borderRadius: '12px' }}>
                    <Scale size={24} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>Balanço Patrimonial</div>
                    <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>Controle do Capital de Giro, Contas, Passivos e Valuation Estimado</div>
                  </div>
                  <div style={{ width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f59e0b', color: '#fff', borderRadius: '50%', fontWeight: 800 }}>-&gt;</div>
                </a>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            <HealthScore empresaId={empresaId} mesSelecionado={mesSelecionado} />
            
            <div className="card">
              <div className="card-header">
                <div className="card-title">Saldo por Portador no Periodo</div>
              </div>
              {portadoresList.map((p, i) => {
                const pct = totais.portadores > 0 ? (Math.max(0, p.saldo) / Math.max(totais.portadores, 1)) * 100 : 0;
                return (
                  <div key={i} style={{ marginBottom: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
                      <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}> {p.nome}</span>
                      <span style={{ fontSize: 14.5, fontWeight: 700, color: p.saldo >= 0 ? 'var(--green)' : 'var(--red)' }}>
                        {fmt.currency(p.saldo)}
                      </span>
                    </div>
                    <div className="progress-bar">
                      <div className="progress-fill" style={{ width: `${pct}%`, background: COLORS[i % COLORS.length] }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Políticas e Diretrizes Estratégicas */}
            {(empresa?.politicaReceberName || empresa?.politicaComprasName || empresa?.politicaCobrancaName) && (
              <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px dashed var(--border-light)' }}>
                <h4 style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 12 }}>Políticas Estratégicas</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {empresa.politicaReceberName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--bg-card2)', borderRadius: 8, border: '1px solid var(--border-light)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: 16 }}></span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>Contas a Receber</div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '120px' }}>{empresa.politicaReceberName}</div>
                        </div>
                      </div>
                      <a 
                        href={`/api/empresas/policy?id=${empresa.id}&type=receber`} 
                        download={empresa.politicaReceberName}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 12.5, padding: '2px 8px' }}
                      >
                        Baixar
                      </a>
                    </div>
                  )}
                  {empresa.politicaComprasName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--bg-card2)', borderRadius: 8, border: '1px solid var(--border-light)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: 16 }}></span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>Compras / Suprimentos</div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '120px' }}>{empresa.politicaComprasName}</div>
                        </div>
                      </div>
                      <a 
                        href={`/api/empresas/policy?id=${empresa.id}&type=compras`} 
                        download={empresa.politicaComprasName}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 12.5, padding: '2px 8px' }}
                      >
                        Baixar
                      </a>
                    </div>
                  )}
                  {empresa.politicaCobrancaName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', background: 'var(--bg-card2)', borderRadius: 8, border: '1px solid var(--border-light)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{ fontSize: 16 }}></span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>Cobrança / Crédito</div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '120px' }}>{empresa.politicaCobrancaName}</div>
                        </div>
                      </div>
                      <a 
                        href={`/api/empresas/policy?id=${empresa.id}&type=cobranca`} 
                        download={empresa.politicaCobrancaName}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 12.5, padding: '2px 8px' }}
                      >
                        Baixar
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
