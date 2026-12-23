'use client';
import { useState, useEffect, useCallback } from 'react';
import { store } from '../lib/store';
import { fmt } from '../lib/reports';
import { askClaude } from '../lib/claude-client';
import { AlertTriangle, BarChart3, FolderOpen, Gem, Lightbulb, Rocket, Search, ClipboardList, TrendingUp, Wallet, Sparkles, ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react';

// A IA devolve um emoji como ícone; na tela ele vira um ícone de traço do sistema.
const ICONES: Record<string, LucideIcon> = {
  '⚠': AlertTriangle, '💰': Wallet, '📈': TrendingUp, '📂': FolderOpen, '📋': ClipboardList,
  '🔍': Search, '💎': Gem, '📊': BarChart3, '🚀': Rocket,
};
const iconeDe = (emoji: string): LucideIcon => ICONES[(emoji || '').replace(/️/g, '').trim()] || Lightbulb;

interface GeminiTipsProps {
  empresaId: string;
  dataIni?: string;
  dataFim?: string;
  status?: string;
  portadorId?: string;
  contextKey?: string;
}

interface TipItem {
  icon: string;
  title: string;
  text: string;
}

export default function GeminiTips({ empresaId, dataIni, dataFim, status = 'realizado', portadorId = '', contextKey = '' }: GeminiTipsProps) {
  const [tips, setTips] = useState<TipItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandido, setExpandido] = useState(false);

  const generateTips = useCallback(async () => {
    setLoading(true);
    const e = store.getEmpresas().find(x => x.id === empresaId);
    let lancs = store.getLancamentos(empresaId);
    if (status) lancs = lancs.filter(l => l.status === status);
    if (portadorId) lancs = lancs.filter(l => l.portadorId === portadorId);
    const mesAtual = new Date();
    const periodLabel = dataIni && dataFim
      ? `${fmt.date(dataIni)} a ${fmt.date(dataFim)}`
      : mesAtual.toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
    const lancsMs = dataIni && dataFim
      ? lancs.filter(l => l.data >= dataIni && l.data <= dataFim)
      : lancs.filter(l => {
        const d = new Date(l.data);
        return d.getMonth() === mesAtual.getMonth() && d.getFullYear() === mesAtual.getFullYear();
      });

    const rec = lancsMs.filter(l => l.tipo === 'receita').reduce((a, l) => a + l.valor, 0);
    const desp = lancsMs.filter(l => l.tipo === 'despesa').reduce((a, l) => a + l.valor, 0);
    const saldo = rec - desp;

    const plano = store.getPlanoContas(empresaId);
    const despCats: Record<string, number> = {};
    lancsMs.filter(l => l.tipo === 'despesa').forEach(l => {
      const pc = plano.find(p => p.id === l.planoContaId);
      const nome = pc?.descricao || 'Outras despesas';
      despCats[nome] = (despCats[nome] || 0) + l.valor;
    });

    const topDespesas = Object.entries(despCats)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([nome, valor]) => `${nome}: R$ ${valor.toLocaleString('pt-BR')}`)
      .join(', ');

    const intelDocs = store.getInteligenciaDocs() || [];
    const txtDocs = intelDocs.filter(d => d.type.startsWith('text/') || d.name.endsWith('.txt') || d.name.endsWith('.json') || d.name.endsWith('.csv') || d.name.endsWith('.md'));
    const docsContext = txtDocs.length > 0
      ? `\nDIRETRIZES DA BASE DE CONHECIMENTO COMPARTILHADA:\n` + txtDocs.map(d => `- ${d.name}: ${d.content.slice(0, 1000)}`).join('\n')
      : '';

    const activeEmp = store.getEmpresas().find(x => x.id === empresaId);
    const policiesContext = activeEmp 
      ? `\nPOLÍTICAS FINANCEIRAS DA EMPRESA:\n` +
        [
          activeEmp.politicaReceberTexto ? `- Política de Receber: ${activeEmp.politicaReceberTexto.slice(0, 500)}` : '',
          activeEmp.politicaCobrancaTexto ? `- Política de Cobrança: ${activeEmp.politicaCobrancaTexto.slice(0, 500)}` : '',
          activeEmp.politicaComprasTexto ? `- Política de Compras: ${activeEmp.politicaComprasTexto.slice(0, 500)}` : '',
          activeEmp.politicaPagamentosTexto ? `- Política de Pagamentos: ${activeEmp.politicaPagamentosTexto.slice(0, 500)}` : '',
          activeEmp.politicaCreditoTexto ? `- Política de Crédito: ${activeEmp.politicaCreditoTexto.slice(0, 500)}` : ''
        ].filter(Boolean).join('\n')
      : '';

    const prompt = `Você é o robô Privilege AI, consultor contábil e assistente financeiro sênior (braço direito) do escritório Privilege Consultoria.
Você deve agir com inteligência de BPO Financeiro Premium.
Analise e faça auditoria rápida do fluxo de caixa da empresa "${e?.razaoSocial || 'Cliente'}" no período "${periodLabel}", com base nos filtros operacionais apresentados da tela onde você foi chamado:
- Faturamento (Receitas Realizadas): R$ ${rec.toLocaleString('pt-BR')}
- Custos/Despesas (Saídas Realizadas): R$ ${desp.toLocaleString('pt-BR')}
- Geração de Caixa (Saldo do Filtro): R$ ${saldo.toLocaleString('pt-BR')}
- Top 3 Categorias de Consumo: ${topDespesas || 'Nenhum débito importante'}
${policiesContext}
${docsContext}

Forneça 3 "super dicas" altamente estratégicas, voltadas para o dono do negócio/consultor financeiro, contendo alertas e planos de ação diretos e factíveis. Não dê dicas clichês, analise a proporção das saídas contra o faturamento e seja analítico. 

Retorne estritamente um array JSON válido sem blocos de código ou markdown adicionais. Cada item do array deve ter o formato exato:
{
  "icon": "Emoji condizente",
  "title": "Título incisivo",
  "text": "Ação ou observação prática"
}

Responda em Português do Brasil com postura de Conselheiro Financeiro de BPO de elite.`;

    try {
      const text = await askClaude({
        prompt,
        jsonMode: true,
        maxTokens: 1200,
      });
      if (text) {
        const parsed = JSON.parse(text.trim()) as TipItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTips(parsed);
          setLoading(false);
          return;
        }
      }
    } catch (err) {
      console.error('Gemini API Integration Error:', err);
    }

    // Smart simulated fallback
    await new Promise(r => setTimeout(r, 600));
    let mockTips: TipItem[] = [];
    if (saldo < 0) {
      mockTips = [
        {
          icon: '⚠️',
          title: 'Contenção Imediata',
          text: `Suas saídas excederam o faturamento em ${fmt.currency(Math.abs(saldo))}. Suspenda compras não urgentes de armações e lentes até estabilização.`
        },
        {
          icon: '💰',
          title: 'Estímulo de Receita',
          text: 'Foque em recebimentos à vista via PIX para entrada de capital imediata, evitando antecipações de cartão com altas taxas.'
        },
        {
          icon: '📈',
          title: 'Plano de Ação de Custos',
          text: `As principais saídas estão concentradas em: ${topDespesas || 'despesas operacionais'}. Revise a viabilidade destas contas no próximo ciclo.`
        }
      ];
    } else if (rec === 0) {
      mockTips = [
        {
          icon: '📂',
          title: 'Importação Inteligente',
          text: 'Adicione transações do extrato bancário através da importação de arquivos OFX na aba principal para análise em tempo real.'
        },
        {
          icon: '📋',
          title: 'Sincronização de Contas',
          text: 'Verifique no Plano de Contas se as receitas e custos estão classificados e vinculados aos portadores ativos.'
        },
        {
          icon: '🔍',
          title: 'Ponto de Equilíbrio',
          text: 'Determine o valor médio mensal das despesas fixas para projetar a meta de faturamento necessária para o equilíbrio.'
        }
      ];
    } else {
      mockTips = [
        {
          icon: '💎',
          title: 'Fundo de Reserva',
          text: `Com saldo positivo de ${fmt.currency(saldo)}, transfira de 10% a 15% para um portador com liquidez para criar um caixa de contingência.`
        },
        {
          icon: '📊',
          title: 'Otimização de Custos',
          text: `Suas principais contas de despesa são: ${topDespesas}. Identifique oportunidades de renegociação com fornecedores dessas classes.`
        },
        {
          icon: '🚀',
          title: 'Investimento de Capital',
          text: 'Aproveite o superávit saudável para planejar aportes estratégicos de marketing e imobilizados na Categoria 5 de investimentos.'
        }
      ];
    }
    setTips(mockTips);
    setLoading(false);
  }, [empresaId, dataIni, dataFim, status, portadorId, contextKey]);

  useEffect(() => {
    generateTips();
    const handler = () => generateTips();
    window.addEventListener('cfDataChange', handler);
    return () => window.removeEventListener('cfDataChange', handler);
  }, [generateTips]);

  return (
    <div style={{ marginBottom: 20 }}>
      <div
        className="card"
        style={{
          padding: expandido ? '16px 20px' : '10px 16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="saas-icon-box burgundy">
              <Sparkles size={15} />
            </span>
            <div>
              <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                Análise Gerencial do Período
              </span>
              {!expandido && (
                <span style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginLeft: 8 }}>
                  {loading ? 'Atualizando leitura...' : `${tips.length} ponto(s) de atenção disponíveis`}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setExpandido(prev => !prev)}
            className="btn btn-secondary btn-sm"
            style={{ borderRadius: 9 }}
          >
            {expandido ? (
              <>Recolher <ChevronUp size={14} /></>
            ) : (
              <>Ver Análise <ChevronDown size={14} /></>
            )}
          </button>
        </div>

        {expandido && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border-light)' }}>
            {loading ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 0', justifyContent: 'center' }}>
                <div className="animate-pulse" style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent)' }} />
                <span style={{ fontSize: 13.5, color: 'var(--text-secondary)', fontWeight: 500 }}>Gerando leitura dos relatórios financeiros...</span>
              </div>
            ) : (
              <div className="grid-3">
                {tips.map((item, index) => (
                  <div
                    key={index}
                    style={{
                      background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
                      border: '1px solid var(--border, var(--dk-bd-e2dfd7, #e2dfd7))',
                      borderRadius: 12,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {(() => { const Icone = iconeDe(item.icon); return <Icone size={16} color="var(--accent)" aria-hidden />; })()}
                      <h4 style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)', margin: 0 }}>{item.title}</h4>
                    </div>
                    <p style={{ fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.5, margin: 0 }}>{item.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
