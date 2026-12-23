'use client';
// Relatório mensal da empresa (o que o cliente recebe no começo do mês), com dados reais do sistema.
// "Salvar PDF" usa a impressão do navegador: só o bloco .print-report-only vai para o papel.
// Nenhuma mensagem é enviada por esta tela: a prévia dos avisos é só para conferência.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Building2 as IcoBuilding2, FileDown as IcoFileDown, MessageSquare as IcoMessage } from 'lucide-react';
import { store, type Empresa, type Lancamento, type PlanoConta } from '../../../../lib/store';
import { fmt } from '../../../../lib/reports';
import AvisosAutomaticosConfig from '../../../../components/AvisosAutomaticosConfig';

const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function mesAnterior(ym: string, n = 1): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
const nomeMes = (ym: string) => `${NOMES_MES[Number(ym.slice(5, 7)) - 1]} de ${ym.slice(0, 4)}`;
const nomeMesCurto = (ym: string) => NOMES_MES[Number(ym.slice(5, 7)) - 1].slice(0, 3);
const variacao = (atual: number, antes: number) => (antes > 0 ? Math.round(((atual - antes) / antes) * 100) : null);

function totaisDoMes(lancs: Lancamento[], ym: string) {
  let receita = 0;
  let despesa = 0;
  for (const l of lancs) {
    if (l.status !== 'realizado' || !l.data.startsWith(ym)) continue;
    if (l.tipo === 'receita') receita += Math.abs(l.valor);
    else despesa += Math.abs(l.valor);
  }
  return { receita, despesa, resultado: receita - despesa };
}

export default function RelatorioMensalPage() {
  const [empresaId, setEmpresaId] = useState('');
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [planoContas, setPlanoContas] = useState<PlanoConta[]>([]);
  const hoje = new Date().toISOString().slice(0, 10);
  const [mes, setMes] = useState(mesAnterior(hoje.slice(0, 7)));
  const [ehAdmin, setEhAdmin] = useState(false);
  useEffect(() => {
    setEhAdmin(store.getCurrentUser()?.role === 'administrador');
  }, []);

  const load = useCallback((eId: string) => {
    if (!eId || eId.startsWith('grupo:')) {
      setEmpresaId(eId);
      return;
    }
    setEmpresaId(eId);
    setLancamentos(store.getLancamentos(eId));
    setPlanoContas(store.getPlanoContas(eId));
    setEmpresa(store.getEmpresas().find((e) => e.id === eId) || null);
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem('cf_empresa_sel') || '';
    if (saved) load(saved);
    const onEmpresa = (e: Event) => load((e as CustomEvent).detail);
    const onDados = () => load(sessionStorage.getItem('cf_empresa_sel') || '');
    window.addEventListener('empresaChange', onEmpresa);
    window.addEventListener('cfDataChange', onDados);
    return () => {
      window.removeEventListener('empresaChange', onEmpresa);
      window.removeEventListener('cfDataChange', onDados);
    };
  }, [load]);

  const r = useMemo(() => {
    const atual = totaisDoMes(lancamentos, mes);
    const antes = totaisDoMes(lancamentos, mesAnterior(mes));
    const serie = Array.from({ length: 6 }, (_, i) => mesAnterior(mes, 5 - i)).map((ym) => ({
      mes: nomeMesCurto(ym),
      ...totaisDoMes(lancamentos, ym),
    }));

    const nomeConta = new Map(planoContas.map((p) => [p.id, p.descricao]));
    const porCat = new Map<string, { atual: number; antes: number }>();
    for (const l of lancamentos) {
      if (l.tipo !== 'despesa' || l.status !== 'realizado') continue;
      const ehAtual = l.data.startsWith(mes);
      const ehAntes = l.data.startsWith(mesAnterior(mes));
      if (!ehAtual && !ehAntes) continue;
      const cat = nomeConta.get(l.planoContaId) || 'Sem categoria';
      const c = porCat.get(cat) || { atual: 0, antes: 0 };
      if (ehAtual) c.atual += Math.abs(l.valor);
      else c.antes += Math.abs(l.valor);
      porCat.set(cat, c);
    }
    const categorias = Array.from(porCat.entries())
      .filter(([, v]) => v.atual > 0)
      .sort((a, b) => b[1].atual - a[1].atual)
      .slice(0, 6);

    const em15 = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const previstos = lancamentos.filter((l) => l.status === 'previsto');
    const pagarVencidas = previstos.filter((l) => l.tipo === 'despesa' && l.data < hoje);
    const receberAtrasado = previstos.filter((l) => l.tipo === 'receita' && l.data < hoje);
    const proximos = previstos
      .filter((l) => l.tipo === 'despesa' && l.data >= hoje && l.data <= em15)
      .sort((a, b) => a.data.localeCompare(b.data));
    const soma = (ls: Lancamento[]) => ls.reduce((s, l) => s + Math.abs(l.valor), 0);

    return { atual, antes, serie, categorias, pagarVencidas, receberAtrasado, proximos, soma };
  }, [lancamentos, planoContas, mes, hoje]);

  const varRes = variacao(r.atual.resultado, r.antes.resultado);
  const temDados = r.atual.receita > 0 || r.atual.despesa > 0;
  const nomeEmpresa = empresa?.nomeFantasia || empresa?.razaoSocial || '';
  const achado = !temDados
    ? `Ainda não há lançamentos realizados em ${nomeMes(mes)}.`
    : r.atual.resultado >= 0
      ? `${nomeMes(mes).replace(/^./, (c) => c.toUpperCase())} fechou com ${fmt.currency(r.atual.resultado)} de resultado${varRes !== null ? `, ${varRes >= 0 ? `${varRes}% acima` : `${Math.abs(varRes)}% abaixo`} do mês anterior` : ''}.`
      : `${nomeMes(mes).replace(/^./, (c) => c.toUpperCase())} fechou no negativo: as despesas passaram a receita em ${fmt.currency(Math.abs(r.atual.resultado))}.`;

  const meses = useMemo(() => Array.from({ length: 12 }, (_, i) => mesAnterior(hoje.slice(0, 7), i)), [hoje]);

  if (!empresaId || empresaId.startsWith('grupo:')) {
    return (
      <div className="page-body">
        <div className="empty-state">
          <div className="empty-state-icon"><IcoBuilding2 size={20} strokeWidth={2} aria-hidden /></div>
          <h3>Selecione uma empresa</h3>
          <p>O relatório mensal é por empresa. Escolha uma no seletor do menu lateral.</p>
        </div>
      </div>
    );
  }

  const kpi = (rotulo: string, valor: number, antes: number, cor: string, inverter = false) => {
    const v = variacao(valor, antes);
    const bom = v === null ? null : inverter ? v <= 0 : v >= 0;
    return (
      <div className="stat-card" style={{ borderLeft: `3px solid ${cor}` }}>
        <div className="stat-label">{rotulo}</div>
        <div className="stat-value" style={{ fontSize: 20, color: cor }}>{fmt.currency(valor)}</div>
        <div style={{ fontSize: 13, marginTop: 4, color: bom === null ? 'var(--text-muted)' : bom ? 'var(--green, var(--dk-tx-15803d, #15803d))' : 'var(--red)' }}>
          {v === null ? 'sem mês anterior para comparar' : `${v >= 0 ? '+' : ''}${v}% vs. mês anterior`}
        </div>
      </div>
    );
  };

  const avisoResumo = [
    `📊 *Relatório de ${nomeMes(mes)} — ${nomeEmpresa}*`,
    temDados ? `Resultado do mês: *${fmt.currency(r.atual.resultado)}*.` : 'Sem lançamentos realizados no mês.',
    `O PDF completo segue anexo.`,
  ].join('\n');
  const avisoContas = r.pagarVencidas.length
    ? `⚠️ *${r.pagarVencidas.length} conta(s) a pagar vencida(s)*, total de *${fmt.currency(r.soma(r.pagarVencidas))}*.\nQuer ajuda para organizar? Responda aqui.`
    : r.proximos.length
      ? `🔔 *Próximos 15 dias:* ${r.proximos.length} conta(s) a pagar, ${fmt.currency(r.soma(r.proximos))}.\nA primeira vence em ${fmt.date(r.proximos[0].data)}.`
      : '';

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Relatório Mensal</div>
          <div className="page-subtitle">{nomeEmpresa} — o que a empresa recebe no começo de cada mês</div>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="form-control" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mês do relatório" style={{ minWidth: 190 }}>
            {meses.map((m) => (
              <option key={m} value={m}>{nomeMes(m)}</option>
            ))}
          </select>
          <button className="btn btn-primary" onClick={() => window.print()} title="Abre a impressão: escolha 'Salvar como PDF'">
            <IcoFileDown size={16} aria-hidden /> Salvar PDF
          </button>
        </div>
      </div>

      <div className="page-body">
        <div className="card print-report-only" style={{ padding: 24, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12, borderBottom: '3px solid var(--accent)', paddingBottom: 12, marginBottom: 18 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 18, color: 'var(--accent)' }}>Privilege Contabilidade</div>
              <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>Relatório de {nomeMes(mes)}</div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 14 }}>
              <div style={{ fontWeight: 700 }}>{empresa?.razaoSocial}</div>
              {empresa?.cnpj && <div style={{ color: 'var(--text-muted)' }}>CNPJ {empresa.cnpj}</div>}
            </div>
          </div>

          <div style={{ fontSize: 'clamp(19px, 2.2vw, 24px)', fontWeight: 800, lineHeight: 1.25, marginBottom: 18 }}>{achado}</div>

          <div className="stat-grid" style={{ marginBottom: 20 }}>
            {kpi('Receita', r.atual.receita, r.antes.receita, 'var(--green, #15803d)')}
            {kpi('Despesas', r.atual.despesa, r.antes.despesa, 'var(--red)', true)}
            {kpi('Resultado', r.atual.resultado, r.antes.resultado, r.atual.resultado >= 0 ? 'var(--accent)' : 'var(--red)')}
          </div>

          <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>Receita e despesas, últimos 6 meses</h3>
          <div style={{ width: '100%', height: 240, marginBottom: 20 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r.serie} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="mes" />
                <YAxis tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} width={44} />
                <Tooltip formatter={(v: any) => fmt.currency(Number(v || 0))} />
                <Legend />
                <Bar dataKey="receita" name="Receita" fill="#15803d" radius={[3, 3, 0, 0]} />
                <Bar dataKey="despesa" name="Despesas" fill="#b91c1c" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 20 }}>
            <div>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>Para onde foi o dinheiro</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Categoria</th><th style={{ textAlign: 'right' }}>Valor</th><th style={{ textAlign: 'right' }}>vs. mês anterior</th></tr></thead>
                  <tbody>
                    {r.categorias.length === 0 ? (
                      <tr><td colSpan={3} style={{ color: 'var(--text-muted)' }}>Sem despesas realizadas no mês.</td></tr>
                    ) : (
                      r.categorias.map(([cat, v]) => {
                        const d = variacao(v.atual, v.antes);
                        return (
                          <tr key={cat}>
                            <td>{cat}</td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmt.currency(v.atual)}</td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{d === null ? 'novo' : `${d >= 0 ? '+' : ''}${d}%`}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 style={{ fontSize: 15, margin: '0 0 8px' }}>Pendências e próximos vencimentos</h3>
              <div className="table-wrap">
                <table>
                  <tbody>
                    <tr>
                      <td>Contas a pagar vencidas</td>
                      <td style={{ textAlign: 'right' }}>
                        <span className={`badge ${r.pagarVencidas.length ? 'badge-red' : 'badge-blue'}`}>
                          {r.pagarVencidas.length ? `${r.pagarVencidas.length} · ${fmt.currency(r.soma(r.pagarVencidas))}` : 'nenhuma'}
                        </span>
                      </td>
                    </tr>
                    <tr>
                      <td>A receber em atraso</td>
                      <td style={{ textAlign: 'right' }}>
                        <span className={`badge ${r.receberAtrasado.length ? 'badge-yellow' : 'badge-blue'}`}>
                          {r.receberAtrasado.length ? `${r.receberAtrasado.length} · ${fmt.currency(r.soma(r.receberAtrasado))}` : 'nenhum'}
                        </span>
                      </td>
                    </tr>
                    {r.proximos.slice(0, 5).map((l) => (
                      <tr key={l.id}>
                        <td>{fmt.date(l.data)} · {l.descricao}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{fmt.currency(Math.abs(l.valor))}</td>
                      </tr>
                    ))}
                    {r.proximos.length === 0 && (
                      <tr><td colSpan={2} style={{ color: 'var(--text-muted)' }}>Nada a pagar nos próximos 15 dias.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', borderTop: '1px solid var(--border)', marginTop: 20, paddingTop: 10 }}>
            Valores realizados (regime de caixa), conforme lançados no sistema Privilege até {fmt.date(hoje)}. Dúvidas: fale com a Privilege pelo WhatsApp ou abra um chamado no painel.
          </div>
        </div>

        <div className="card no-print" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 4px', fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <IcoMessage size={17} aria-hidden /> Prévia dos avisos no WhatsApp
          </h3>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text-muted)' }}>
            Como as mensagens chegariam para esta empresa. <strong>Nada é enviado por esta tela</strong>: o envio automático só será ligado depois da sua aprovação.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
            {[avisoResumo, avisoContas].filter(Boolean).map((t, i) => (
              <div key={i} style={{ background: 'rgba(37, 211, 102, 0.12)', borderRadius: '10px 10px 10px 2px', padding: '12px 14px', fontSize: 14, whiteSpace: 'pre-line' }}>
                {t.split(/(\*[^*]+\*)/g).map((parte, j) => (parte.startsWith('*') && parte.endsWith('*') ? <strong key={j}>{parte.slice(1, -1)}</strong> : <span key={j}>{parte}</span>))}
              </div>
            ))}
          </div>
        </div>

        {ehAdmin && <AvisosAutomaticosConfig empresaAtualId={empresaId} />}
      </div>
    </>
  );
}
