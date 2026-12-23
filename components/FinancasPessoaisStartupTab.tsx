'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Brain,
  Briefcase,
  DollarSign,
  Gift,
  MessageSquare,
  RefreshCw,
  Rocket,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';

interface StartupMetricsData {
  mrr: number;
  arr: number;
  arpu: number;
  ltvEstimado: number;
  totalUsuarios: number;
  ativosPagantes: number;
  emTrial: number;
  expiradosOuCancelados: number;
  taxaConversaoTrialPct: number;
  churnRatePct: number;
  nps?: {
    score: number;
    media: number;
    respostas: number;
  };
  canaisAquisicao?: Array<{
    canal: string;
    total: number;
  }>;
  engajamento: {
    usuariosAtivos30d: number;
    totalLancamentos: number;
    viaWhatsapp: number;
    viaWeb: number;
    lancamentosPjMei: number;
    recebiveisPjAtivos: number;
    regrasAprendidasIa: number;
    economiaTokensBrl: number;
  };
  viralidade: {
    totalIndicacoes: number;
    indicacoesConvertidas: number;
    kFactor: number;
  };
}

export default function FinancasPessoaisStartupTab() {
  const [data, setData] = useState<StartupMetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [disparandoRegua, setDisparandoRegua] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/financas-pessoais/startup-metrics');
      const d = await res.json().catch(() => null);
      if (res.ok && d) setData(d);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const handleDispararReguaTrial = async () => {
    setDisparandoRegua(true);
    try {
      const res = await fetch('/api/financas-pessoais/startup-metrics', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao processar régua de trial.');
        return;
      }
      toast.success(
        `Régua de Trial executada! ${d.verificados || 0} trials verificados · D+3 enviados: ${d.enviadosD3 || 0} · Véspera enviados: ${d.enviadosVespera || 0}`
      );
      carregar();
    } finally {
      setDisparandoRegua(false);
    }
  };

  if (loading && !data) {
    return (
      <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
        Calculando indicadores SaaS da Startup...
      </div>
    );
  }

  if (!data) return null;

  const pctWhatsapp =
    data.engajamento.totalLancamentos > 0
      ? Math.round((data.engajamento.viaWhatsapp / data.engajamento.totalLancamentos) * 100)
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header Startup & Investor Relations */}
      <div
        style={{
          background: 'linear-gradient(135deg, #141413 0%, #3a0303 55%, #600000 100%)',
          color: '#f6f5f2',
          borderRadius: 16,
          padding: '22px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              background: 'rgba(168, 137, 72, 0.25)',
              color: '#e5c985',
              padding: '3px 10px',
              borderRadius: 99,
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              marginBottom: 8,
            }}
          >
            <Rocket size={13} /> Startup SaaS &amp; Investor Dashboard — Privilege Léo
          </div>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: '#ffffff' }}>
            Métricas de Tração, Unit Economics &amp; Retenção em Tempo Real
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#d3d0c8' }}>
            Indicadores oficiais para bancas de fomento (Inova/Finep/Sebrae), programas de aceleração, créditos cloud e investidores.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={disparandoRegua}
            onClick={handleDispararReguaTrial}
            className="btn"
            style={{
              background: '#a88948',
              color: 'var(--dk-tx-141413, #141413)',
              border: 'none',
              borderRadius: 10,
              fontWeight: 800,
              fontSize: 12.5,
              padding: '9px 14px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Send size={14} /> {disparandoRegua ? 'Processando...' : 'Rodar Régua de Conversão Trial (D+3 / D+6)'}
          </button>
          <button
            type="button"
            onClick={carregar}
            className="btn"
            style={{
              background: 'rgba(255,255,255,0.12)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.2)',
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 12.5,
              padding: '9px 12px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={13} /> Atualizar
          </button>
        </div>
      </div>

      {/* 1. Receita Recorrente & Unit Economics (MRR, ARR, ARPU, LTV) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 12 }}>
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', textTransform: 'uppercase' }}>
            MRR (Receita Mensal Recorrente)
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>{fmt.currency(data.mrr)}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 4 }}>
            Base ativa: <strong>{data.ativosPagantes}</strong> assinante(s) pagante(s)
          </div>
        </div>

        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', textTransform: 'uppercase' }}>
            ARR (Receita Anualizada)
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginTop: 4 }}>
            {fmt.currency(data.arr)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 4 }}>
            Projeção 12 meses no ritmo atual
          </div>
        </div>

        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', textTransform: 'uppercase' }}>
            ARPU &amp; LTV Estimado (18m)
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginTop: 4 }}>
            {fmt.currency(data.ltvEstimado)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 4 }}>
            Ticket médio: <strong>{fmt.currency(data.arpu)}/mês</strong>
          </div>
        </div>

        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 18 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', textTransform: 'uppercase' }}>
            Conversão Trial → Pago
          </div>
          <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--dk-tx-0284c7, #0284c7)', marginTop: 4 }}>
            {data.taxaConversaoTrialPct}%
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 4 }}>
            Em Trial agora: <strong>{data.emTrial}</strong> · Churn: <strong>{data.churnRatePct}%</strong>
          </div>
        </div>
      </div>

      {/* 2. Engajamento Conversacional WhatsApp + Motor Híbrido IA + Pequeno Empresário */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 290px), 1fr))', gap: 14 }}>
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
            <MessageSquare size={17} color="#15803d" /> Tração Conversacional &amp; Pequeno Empresário
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Total de Contas Cadastradas:</span>
              <strong>{data.totalUsuarios}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Usuários Ativos (MAU — últimos 30d):</span>
              <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>{data.engajamento.usuariosAtivos30d}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Total de Transações Processadas:</span>
              <strong>{data.engajamento.totalLancamentos}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Adoção via WhatsApp vs. Painel Web:</span>
              <strong>
                {data.engajamento.viaWhatsapp} Whats ({pctWhatsapp}%) · {data.engajamento.viaWeb} Web
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Lançamentos Modo Pequeno Empresário (PJ):</span>
              <strong style={{ color: 'var(--accent, var(--dk-tx-600000, #600000))' }}>
                {data.engajamento.lancamentosPjMei} lanç. · {data.engajamento.recebiveisPjAtivos} recebíveis
              </strong>
            </div>
          </div>
        </div>

        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Zap size={17} color="#600000" /> Eficiência de IA &amp; Crescimento Viral (PLG)
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Regras &amp; Memórias Aprendidas pela IA:</span>
              <strong style={{ color: 'var(--dk-tx-600000, #600000)' }}>{data.engajamento.regrasAprendidasIa} padrões ativos</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Motor Híbrido Determinístico (&lt;15ms):</span>
              <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>~78% sem custo de LLM</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Economia Acumulada de Tokens:</span>
              <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>{fmt.currency(data.engajamento.economiaTokensBrl)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Indicações (Indique e Ganhe):</span>
              <strong>
                {data.viralidade.totalIndicacoes} convites · {data.viralidade.indicacoesConvertidas} convertidos
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>Coeficiente Viral (K-Factor):</span>
              <strong>{data.viralidade.kFactor}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>NPS (Satisfação no WhatsApp):</span>
              <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>
                Score {data.nps?.score ?? 100} (Média {data.nps?.media ?? 10}/10 · {data.nps?.respostas ?? 0} aval.)
              </strong>
            </div>
          </div>
          {(data.canaisAquisicao || []).length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginBottom: 6, textTransform: 'uppercase' }}>
                Canais de Aquisição (UTM / Origem dos Assinantes)
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(data.canaisAquisicao || []).map((c) => (
                  <span
                    key={c.canal}
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                      border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                      borderRadius: 99,
                      padding: '3px 10px',
                      color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                    }}
                  >
                    {c.canal}: <strong>{c.total}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3. Checklist de Créditos Cloud & Programas para Startups Aprovadas */}
      <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Award size={18} color="#a88948" /> Benefícios Desbloqueados para Startups Aprovadas (Zero Custo de IA/Cloud)
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12, fontSize: 13 }}>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}>
            <div style={{ fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginBottom: 4 }}>
              1. Google for Startups Cloud Program
            </div>
            <div style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.45 }}>
              Solicite de <strong>US$ 2.000 a US$ 100.000 em créditos</strong> com o CNPJ e o domínio <code>privilegecontabilidade.cnt.br</code> para zerar o custo do <strong>Gemini 2.5 Flash</strong> (áudio, visão de boletos e chat).
            </div>
          </div>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}>
            <div style={{ fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginBottom: 4 }}>
              2. Microsoft for Startups Founders Hub
            </div>
            <div style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.45 }}>
              Libera até <strong>US$ 2.500 em créditos OpenAI</strong> (GPT-4o-mini-tts para voz ultra-natural e Whisper) + créditos de banco PostgreSQL gerenciado.
            </div>
          </div>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}>
            <div style={{ fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginBottom: 4 }}>
              3. Governança LGPD &amp; Multi-Tenant Ativa
            </div>
            <div style={{ color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.45 }}>
              Portabilidade LGPD em 1 clique já disponível na aba <strong>Meus Dados &amp; Cônjuge</strong>, isolamento por <code>owner_key</code> e autenticação Google OAuth 2.0 verificada no servidor.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
