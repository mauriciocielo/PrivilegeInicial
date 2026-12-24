'use client';

import { useMemo, useState } from 'react';
import { Building2, CheckCircle2, Landmark, Sparkles, TrendingUp, X } from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';
import { toast } from 'sonner';

export interface OportunidadePrivilegeProps {
  origem: 'pf_painel' | 'pj_bpo';
  empresaNome?: string;
  saldoAtual: number;
  saldoProjetado?: number;
  totalDividas?: number;
  maiorTaxaJuros?: number;
  totalPatrimonio?: number;
  temConsorcio?: boolean;
  contextoResumo: string;
}

const MODALIDADES_CONSORCIO = [
  { id: 'Imóvel (Alavancagem Patrimonial)', label: 'Imóvel', prazo: 180, taxaAdminTotal: 0.16, jurosFinancMes: 0.0095 },
  { id: 'Veículo / Frota', label: 'Veículo / Frota', prazo: 80, taxaAdminTotal: 0.14, jurosFinancMes: 0.0165 },
  { id: 'Capital / Expansão / Serviços', label: 'Expansão / Capital', prazo: 60, taxaAdminTotal: 0.15, jurosFinancMes: 0.022 },
];

const VALORES_CARTA = [100000, 200000, 350000, 500000];
const VALORES_GIRO_PF = [15000, 30000, 50000, 100000];
const VALORES_GIRO_PJ = [50000, 100000, 250000, 500000];

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(
    Number(v || 0)
  );
}

function fmtBRLDec(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export default function OportunidadePrivilegeCard({
  origem,
  empresaNome,
  saldoAtual,
  saldoProjetado,
  totalDividas = 0,
  maiorTaxaJuros = 0,
  totalPatrimonio = 0,
  temConsorcio = false,
  contextoResumo,
}: OportunidadePrivilegeProps) {
  const precisaCapitalGiro =
    saldoAtual < 0 ||
    (typeof saldoProjetado === 'number' && saldoProjetado < 0) ||
    (totalDividas > 0 && maiorTaxaJuros >= 2.2);

  const perfilAlavancagem = saldoAtual >= 500 || totalPatrimonio >= 10000;

  const [dispensado, setDispensado] = useState(false);
  const [abaAtiva, setAbaAtiva] = useState<'capital_giro' | 'consorcio'>(
    precisaCapitalGiro ? 'capital_giro' : 'consorcio'
  );
  const [modalidadeIdx, setModalidadeIdx] = useState(0);
  const [valorCarta, setValorCarta] = useState(origem === 'pj_bpo' ? 350000 : 200000);
  const [valorGiro, setValorGiro] = useState(origem === 'pj_bpo' ? 100000 : 30000);
  const [enviando, setEnviando] = useState(false);
  const [enviadoOk, setEnviadoOk] = useState<{ tipo: string; whatsappUrl: string } | null>(null);

  const simulacao = useMemo(() => {
    const mod = MODALIDADES_CONSORCIO[modalidadeIdx] || MODALIDADES_CONSORCIO[0];
    const totalConsorcio = valorCarta * (1 + mod.taxaAdminTotal);
    const parcelaConsorcio = totalConsorcio / mod.prazo;

    // Tabela Price para financiamento bancário equivalente
    const i = mod.jurosFinancMes;
    const n = mod.prazo;
    const fator = (i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1);
    const parcelaFinanc = valorCarta * fator;
    const totalFinanc = parcelaFinanc * n;
    const economiaEstimada = Math.max(0, totalFinanc - totalConsorcio);

    return {
      mod,
      parcelaConsorcio,
      parcelaFinanc,
      economiaEstimada,
    };
  }, [modalidadeIdx, valorCarta]);

  if (dispensado) return null;
  if (!precisaCapitalGiro && !perfilAlavancagem) return null;

  const motivoGatilho =
    abaAtiva === 'capital_giro'
      ? saldoAtual < 0
        ? `Caixa negativo em ${fmtBRLDec(saldoAtual)}`
        : typeof saldoProjetado === 'number' && saldoProjetado < 0
        ? `Projeção de caixa negativa (${fmtBRLDec(saldoProjetado)})`
        : `Dívidas com juros de ${maiorTaxaJuros.toFixed(1)}% a.m.`
      : saldoAtual >= 500
      ? `Sobra mensal de ${fmtBRLDec(saldoAtual)} — potencial de alavancagem${temConsorcio ? '' : ' sem consórcio ativo'}`
      : `Patrimônio de ${fmtBRLDec(totalPatrimonio)} pronto para alavancagem estratégica`;

  const handleSolicitar = async () => {
    setEnviando(true);
    try {
      const payload =
        abaAtiva === 'consorcio'
          ? {
              origem,
              tipo: 'consorcio',
              empresaNome,
              valorInteresse: valorCarta,
              modalidade: `${simulacao.mod.id} (${simulacao.mod.prazo}x · est. ${fmtBRLDec(simulacao.parcelaConsorcio)}/mês)`,
              motivoGatilho,
              contextoResumo,
            }
          : {
              origem,
              tipo: 'capital_giro',
              empresaNome,
              valorInteresse: valorGiro,
              modalidade: origem === 'pj_bpo' ? 'Capital de Giro Empresarial' : 'Crédito / Troca de Dívida Cara',
              motivoGatilho,
              contextoResumo,
            };

      const res = await fetch('/api/oportunidades/interesse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível enviar sua solicitação.');
        return;
      }
      setEnviadoOk({ tipo: abaAtiva, whatsappUrl: d.whatsappUrl });
      toast.success('Solicitação enviada! Nossa equipe Privilege já foi avisada no WhatsApp.');
    } catch {
      toast.error('Erro de conexão ao enviar solicitação.');
    } finally {
      setEnviando(false);
    }
  };

  const valoresGiroOpcoes = origem === 'pj_bpo' ? VALORES_GIRO_PJ : VALORES_GIRO_PF;

  return (
    <div
      className="card"
      style={{
        marginBottom: 20,
        padding: '18px 20px',
      }}
    >
      {/* Topo com seletor sutil entre Capital de Giro e Consórcio */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11.5,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              padding: '3px 10px',
              borderRadius: 99,
              background: 'var(--dk-bg-fbf8f1, #fbf8f1)',
              border: '1px solid var(--dk-bd-e4d7b7, #e4d7b7)',
              color: 'var(--dk-tx-846522, #846522)',
            }}
          >
            <Sparkles size={12} /> Recomendação Privilege
          </span>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 500 }}>{motivoGatilho}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            onClick={() => {
              setAbaAtiva('capital_giro');
              setEnviadoOk(null);
            }}
            className={abaAtiva === 'capital_giro' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            style={{ borderRadius: 8 }}
          >
            Capital de Giro
          </button>
          <button
            type="button"
            onClick={() => {
              setAbaAtiva('consorcio');
              setEnviadoOk(null);
            }}
            className={abaAtiva === 'consorcio' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            style={{ borderRadius: 8 }}
          >
            Consórcio Patrimonial
          </button>
          <button
            type="button"
            onClick={() => setDispensado(true)}
            title="Ocultar sugestão"
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', cursor: 'pointer', padding: 4 }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {abaAtiva === 'capital_giro' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: '0 0 6px', fontSize: 16.5, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="saas-icon-box gold"><Landmark size={16} /></span>
              {origem === 'pj_bpo'
                ? 'Fôlego de Caixa com Capital de Giro Estruturado'
                : 'Alívio no Caixa e Troca de Dívidas Caras'}
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.55 }}>
              {origem === 'pj_bpo'
                ? 'A Privilege já estruturou mais de R$ 10 milhões em crédito e linhas de fomento com taxas abaixo do banco de varejo. Simule capital de giro com carência sob medida.'
                : 'Evite pagar juros altos de cartão ou cheque especial. Nossa mesa de crédito busca linhas com juros reduzidos e prazo confortável.'}
            </p>
          </div>

          <div style={{ background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))', border: '1px solid var(--border, var(--dk-bd-e2dfd7, #e2dfd7))', borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginBottom: 8 }}>
              Qual valor de fôlego você gostaria de simular?
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {valoresGiroOpcoes.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setValorGiro(v)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: `1.5px solid ${valorGiro === v ? 'var(--accent, #600000)' : 'var(--border-dark, #d3d0c8)'}`,
                    background: valorGiro === v ? 'var(--accent, #600000)' : 'var(--dk-bg-ffffff, #fff)',
                    color: valorGiro === v ? '#fff' : 'var(--text-primary, var(--dk-tx-141413, #141413))',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {fmtBRL(v)}
                </button>
              ))}
            </div>

            {enviadoOk && enviadoOk.tipo === 'capital_giro' ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--dk-tx-166534, #166534)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={15} /> Especialista avisado!
                </span>
                <a
                  href={enviadoOk.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-success btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <WhatsAppIcon size={14} color="#ffffff" /> Abrir no WhatsApp
                </a>
              </div>
            ) : (
              <button
                type="button"
                disabled={enviando}
                onClick={handleSolicitar}
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', borderRadius: 10 }}
              >
                <WhatsAppIcon size={15} color="#ffffff" />
                {enviando ? 'Enviando para o especialista...' : `Simular ${fmtBRL(valorGiro)} com a Privilege`}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16, alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Building2 size={18} color="#600000" />
              Alavancagem Patrimonial com Consórcio Estratégico
            </h3>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.55 }}>
              Multiplique seu patrimônio (imóveis, frota ou expansão) <strong>sem pagar juros de financiamento bancário</strong>. Com planejamento de lance e carta contemplada, você transforma sobra mensal em patrimônio real.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {MODALIDADES_CONSORCIO.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModalidadeIdx(idx)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 8,
                    border: `1.5px solid ${modalidadeIdx === idx ? '#600000' : 'var(--border-dark, #d3d0c8)'}`,
                    background: modalidadeIdx === idx ? '#600000' : 'var(--dk-bg-ffffff, #fff)',
                    color: modalidadeIdx === idx ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {m.label} ({m.prazo}x)
                </button>
              ))}
            </div>
          </div>

          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginBottom: 6 }}>
              Simule sua Carta de Crédito ({simulacao.mod.label})
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {VALORES_CARTA.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setValorCarta(v)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: 8,
                    border: `1.5px solid ${valorCarta === v ? '#600000' : 'var(--border-dark, #d3d0c8)'}`,
                    background: valorCarta === v ? 'rgba(96, 0, 0, 0.08)' : 'var(--dk-bg-ffffff, #fff)',
                    color: valorCarta === v ? 'var(--dk-tx-600000, #600000)' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {fmtBRL(v)}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 9, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600 }}>Consórcio (est.)</div>
                <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--dk-tx-600000, #600000)' }}>{fmtBRLDec(simulacao.parcelaConsorcio)}/mês</div>
              </div>
              <div style={{ background: 'var(--dk-bg-ecfdf5, #ecfdf5)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)', borderRadius: 9, padding: '8px 10px' }}>
                <div style={{ fontSize: 11, color: 'var(--dk-tx-166534, #166534)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                  <TrendingUp size={12} /> Economia vs. Banco
                </div>
                <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)' }}>~{fmtBRL(simulacao.economiaEstimada)}</div>
              </div>
            </div>

            {enviadoOk && enviadoOk.tipo === 'consorcio' ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--dk-tx-166534, #166534)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <CheckCircle2 size={15} /> Proposta solicitada!
                </span>
                <a
                  href={enviadoOk.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    background: '#16a34a',
                    color: '#fff',
                    textDecoration: 'none',
                    padding: '7px 12px',
                    borderRadius: 8,
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <WhatsAppIcon size={14} color="#ffffff" /> Abrir no WhatsApp
                </a>
              </div>
            ) : (
              <button
                type="button"
                disabled={enviando}
                onClick={handleSolicitar}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  borderRadius: 10,
                  border: 'none',
                  background: '#600000',
                  color: '#fff',
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <WhatsAppIcon size={15} color="#ffffff" />
                {enviando ? 'Enviando para o especialista...' : `Receber proposta de ${fmtBRL(valorCarta)}`}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
