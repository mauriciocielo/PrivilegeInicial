'use client';
import { useEffect, useState, useMemo } from 'react';
import { store } from '../lib/store';
import { fmt } from '../lib/reports';
import { Sparkles, Rocket, TrendingDown, AlertTriangle, Wallet, AlertOctagon, Lightbulb, BrainCircuit, type LucideIcon } from 'lucide-react';

export default function AIInsights({ empresaId, mesSelecionado }: { empresaId: string, mesSelecionado: string }) {
  const [insights, setInsights] = useState<{ type: 'positive' | 'negative' | 'warning', title: string, desc: string, icon: LucideIcon }[]>([]);
  // Recalcula quando os lançamentos terminam de carregar ou mudam.
  const [versaoDados, setVersaoDados] = useState(0);
  useEffect(() => {
    const aoMudar = () => setVersaoDados(v => v + 1);
    window.addEventListener('cfDataChange', aoMudar);
    return () => window.removeEventListener('cfDataChange', aoMudar);
  }, []);

  useEffect(() => {
    if (!empresaId || !mesSelecionado) return;

    // Load last 2 months for comparisons
    const [ano, mes] = mesSelecionado.split('-').map(Number);
    
    // Mes atual (Selecionado)
    const dAtual = new Date(ano, mes - 1, 1);
    const mAtualStr = `${dAtual.getFullYear()}-${String(dAtual.getMonth() + 1).padStart(2, '0')}`;
    
    // Mes anterior
    const dAnt = new Date(ano, mes - 2, 1);
    const mAntStr = `${dAnt.getFullYear()}-${String(dAnt.getMonth() + 1).padStart(2, '0')}`;

    const plans = new Map(store.getPlanoContas(empresaId).map(plan => [plan.id, plan]));
    const lancs = store.getLancamentos(empresaId).filter(l =>
      l.status === 'realizado' && l.planoContaId !== 'transf' && plans.get(l.planoContaId)?.tipo !== 'transferencia'
    );
    function total(month: string, type: 'receita' | 'despesa') {
      return lancs.filter(l => l.tipo === type && l.data.startsWith(month)).reduce((sum, entry) => {
        const deduction = type === 'receita' && plans.get(entry.planoContaId)?.descricao.trim().startsWith('( - )');
        return sum + (deduction ? -entry.valor : entry.valor);
      }, 0);
    }
    const recAtual = total(mAtualStr, 'receita');
    const despAtual = total(mAtualStr, 'despesa');
    const recAnt = total(mAntStr, 'receita');
    const despAnt = total(mAntStr, 'despesa');

    const generated: { type: 'positive' | 'negative' | 'warning', title: string, desc: string, icon: LucideIcon }[] = [];

    // Regra 1: Crescimento de Receita (Wow factor)
    if (recAtual > 0 && recAnt > 0) {
      const variacao = ((recAtual - recAnt) / recAnt) * 100;
      if (variacao > 5) {
        generated.push({
          type: 'positive',
          icon: Rocket,
          title: 'Crescimento Acelerado',
          desc: `O seu volume de faturamento aumentou ${variacao.toFixed(1)}% comparado ao mês anterior.`
        });
      } else if (variacao < -10) {
        generated.push({
          type: 'warning',
          icon: TrendingDown,
          title: 'Queda de Receita',
          desc: `Atenção: Houve uma retração de ${Math.abs(variacao).toFixed(1)}% nas suas entradas deste mês.`
        });
      }
    }

    // Regra 2: Alerta de Despesas Perigosas
    if (despAtual > 0 && despAnt > 0) {
      const variacaoDesp = ((despAtual - despAnt) / despAnt) * 100;
      if (variacaoDesp > 10) {
         generated.push({
           type: 'negative',
           icon: AlertTriangle,
           title: 'Despesas Infladas',
           desc: `Os gastos da empresa subiram ${variacaoDesp.toFixed(1)}% (${fmt.currency(despAtual - despAnt)} a mais que no mês anterior).`
         });
      }
    }

    // Regra 3: Fôlego Financeiro (Margem Liquida)
    const margemAtual = recAtual > 0 ? ((recAtual - despAtual) / recAtual) * 100 : 0;
    if (margemAtual > 20) {
      generated.push({
        type: 'positive',
        icon: Wallet,
        title: 'Margem do período',
        desc: `A cada R$ 100 de receitas realizadas, o resultado foi de R$ ${margemAtual.toFixed(2).replace('.', ',')}.`
      });
    } else if (margemAtual < 0) {
      generated.push({
        type: 'negative',
        icon: AlertOctagon,
        title: 'Operação no Vermelho',
        desc: 'O fluxo de caixa deste mês gerou déficit. As saídas superaram a capacidade de geração de caixa.'
      });
    }

    // Regra 4: Custo de oportunidade (Se sobrou mt)
    if (margemAtual > 5 && generated.length < 3) {
       generated.push({
          type: 'positive',
          icon: Lightbulb,
          title: 'Fôlego Confirmado',
          desc: 'A operação do mês apresentou superávit. Fale com seu consultor sobre estratégias de alocação segura.'
       });
    }

    // Regra 5: Boas Vindas se não tiver dados suficientes
    if (generated.length === 0) {
       generated.push({
         type: 'positive',
         icon: BrainCircuit,
         title: 'Comparação mensal',
         desc: 'Não há alertas nos indicadores analisados. Confira se os lançamentos dos dois meses estão completos.'
       });
    }

    setInsights(generated.slice(0, 3)); // Max 3 cards
  }, [empresaId, mesSelecionado, versaoDados]);

  if (insights.length === 0) return null;

  return (
    <div style={{ marginBottom: 32 }}>
      <h3 className="ai-insights-title" style={{ fontSize: 14.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 7 }}>
        <Sparkles size={14} /> Privilege Insights
      </h3>
      <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
        {insights.map((insight, idx) => {
          const isPos = insight.type === 'positive';
          const isWarn = insight.type === 'warning';
          const accentColor = isPos ? 'var(--green)' : isWarn ? 'var(--yellow)' : 'var(--red)';
          const accentBg = isPos ? 'var(--green-bg)' : isWarn ? 'var(--yellow-bg)' : 'var(--red-bg)';
          const Icon = insight.icon;
          return (
            <div
              key={idx}
              className="card"
              style={{
                padding: '18px 20px',
                display: 'flex', gap: 14, alignItems: 'flex-start',
              }}
            >
              <div style={{
                width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: accentBg, color: accentColor,
              }}>
                <Icon size={17} strokeWidth={2.2} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: 14.5, letterSpacing: 0.2, marginBottom: 4 }}>
                  {insight.title}
                </div>
                <div style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {insight.desc}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
