'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Copy, Gift, Share2, Sparkles, Users } from 'lucide-react';
import { toast } from 'sonner';

interface IndicacaoItem {
  id: string;
  nome: string;
  emailMascarado: string;
  status: 'cadastrado' | 'convertido';
  diasBonusIndicador: number;
  criadoEm: string;
  creditadoEm: string | null;
}

export default function FinancasPessoaisIndiqueTab() {
  const [carregando, setCarregando] = useState(true);
  const [codigo, setCodigo] = useState('');
  const [link, setLink] = useState('');
  const [resumo, setResumo] = useState({ totalIndicados: 0, totalConvertidos: 0, diasGanhos: 0, mesesGanhos: 0 });
  const [regras, setRegras] = useState({ diasBonusIndicado: 7, diasBonusIndicador: 30 });
  const [indicacoes, setIndicacoes] = useState<IndicacaoItem[]>([]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/financas-pessoais/indicacoes');
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setCodigo(d.codigoIndicacao || '');
        setLink(d.linkIndicacao || '');
        if (d.regras) setRegras(d.regras);
        if (d.resumo) setResumo(d.resumo);
        setIndicacoes(Array.isArray(d.indicacoes) ? d.indicacoes : []);
      }
    } catch {
      toast.error('Erro ao carregar dados do Indique e Ganhe.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const copiarLink = () => {
    if (!link) return;
    navigator.clipboard.writeText(link);
    toast.success('Link de indicação copiado! Envie para seus amigos no WhatsApp.');
  };

  const compartilharWhatsapp = () => {
    if (!link) return;
    const texto = [
      `Oi! Estou usando o *Privilege Léo* pelo WhatsApp para controlar meus gastos, cartões, agenda e recibos do IRPF com IA.`,
      ``,
      `Se você se cadastrar pelo meu link, ganha *${7 + regras.diasBonusIndicado} dias grátis* para testar sem cartão:`,
      link,
    ].join('\n');
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Hero Card Indique e Ganhe */}
      <div
        style={{
          background: 'linear-gradient(135deg, #600000 0%, #3b0000 100%)',
          color: '#ffffff',
          borderRadius: 18,
          padding: '24px 24px',
          boxShadow: '0 10px 26px rgba(96, 0, 0, 0.18)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(255, 255, 255, 0.14)',
            padding: '4px 11px',
            borderRadius: 99,
            fontSize: 12,
            fontWeight: 700,
            marginBottom: 10,
          }}
        >
          <Gift size={14} /> Programa Indique e Ganhe · Sem Limite
        </div>

        <h2 style={{ margin: '0 0 8px', fontSize: 23, fontWeight: 800, letterSpacing: '-0.01em' }}>
          Indique amigos e ganhe +{regras.diasBonusIndicador} dias grátis por cada assinatura!
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: 14, color: 'rgba(255,255,255,0.88)', lineHeight: 1.55, maxWidth: 680 }}>
          Seu amigo entra pelo seu link e ganha <strong>{7 + regras.diasBonusIndicado} dias grátis</strong> para testar (o dobro do teste padrão). Assim que ele assinar o plano mensal ou anual, você recebe <strong>+{regras.diasBonusIndicador} dias grátis automaticamente</strong> na sua assinatura — e ainda é avisado no WhatsApp!
        </p>

        {/* Box do Link Exclusivo */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.1)',
            border: '1px solid rgba(255, 255, 255, 0.22)',
            borderRadius: 12,
            padding: 12,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'rgba(255,255,255,0.72)', fontWeight: 700 }}>
              Seu link exclusivo {codigo ? `(código ${codigo})` : ''}
            </div>
            <div
              style={{
                fontFamily: 'monospace',
                fontSize: 13.5,
                fontWeight: 700,
                color: '#ffffff',
                marginTop: 3,
                wordBreak: 'break-all',
              }}
            >
              {carregando ? 'Gerando seu link...' : link}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={copiarLink}
              disabled={!link}
              className="btn"
              style={{
                background: 'var(--dk-bg-ffffff, #ffffff)',
                color: 'var(--dk-tx-600000, #600000)',
                border: 'none',
                borderRadius: 10,
                fontWeight: 800,
                fontSize: 13,
                padding: '9px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Copy size={14} /> Copiar Link
            </button>
            <button
              type="button"
              onClick={compartilharWhatsapp}
              disabled={!link}
              className="btn"
              style={{
                background: '#16a34a',
                color: '#ffffff',
                border: 'none',
                borderRadius: 10,
                fontWeight: 800,
                fontSize: 13,
                padding: '9px 14px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Share2 size={14} /> Enviar no WhatsApp
            </button>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Users size={14} color="#600000" /> Amigos Indicados
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginTop: 4 }}>{resumo.totalIndicados}</div>
        </div>
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={14} color="#15803d" /> Assinaturas Ativadas
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>{resumo.totalConvertidos}</div>
        </div>
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={14} color="#a88948" /> Dias Grátis Ganhos
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--dk-tx-600000, #600000)', marginTop: 4 }}>
            +{resumo.diasGanhos}d
            {resumo.mesesGanhos > 0 && (
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginLeft: 6 }}>
                ({resumo.mesesGanhos} {resumo.mesesGanhos === 1 ? 'mês' : 'meses'})
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Como Funciona (3 passos) */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>Como funciona</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 12 }}>
          {[
            {
              n: '1',
              titulo: 'Compartilhe seu link',
              desc: 'Envie seu link exclusivo no WhatsApp para amigos, família ou colegas.',
            },
            {
              n: '2',
              titulo: `Seu amigo ganha ${7 + regras.diasBonusIndicado} dias grátis`,
              desc: 'Ele cria a conta sem cartão e já começa com o dobro de dias para testar tudo.',
            },
            {
              n: '3',
              titulo: `Você ganha +${regras.diasBonusIndicador} dias grátis`,
              desc: 'Quando ele pagar a primeira assinatura (mensal ou anual), seu acesso é estendido na hora.',
            },
          ].map((p) => (
            <div key={p.n} style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}>
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 99,
                  background: '#600000',
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 8,
                }}
              >
                {p.n}
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{p.titulo}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 3, lineHeight: 1.45 }}>{p.desc}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Histórico de Indicações */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 15.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
          Suas indicações ({indicacoes.length})
        </h3>
        {carregando ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13.5 }}>Carregando...</div>
        ) : indicacoes.length === 0 ? (
          <div style={{ padding: 26, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13.5 }}>
            Você ainda não tem indicações registradas. Clique em <strong>Enviar no WhatsApp</strong> acima para indicar seu primeiro amigo!
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Amigo</th>
                  <th>Data do cadastro</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Recompensa</th>
                </tr>
              </thead>
              <tbody>
                {indicacoes.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{item.nome}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{item.emailMascarado}</div>
                    </td>
                    <td style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>{item.criadoEm}</td>
                    <td>
                      {item.status === 'convertido' ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 9px',
                            borderRadius: 99,
                            fontSize: 12,
                            fontWeight: 700,
                            background: 'var(--dk-bg-dcfce7, #dcfce7)',
                            color: 'var(--dk-tx-166534, #166534)',
                          }}
                        >
                          <CheckCircle2 size={13} /> Assinou
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 9px',
                            borderRadius: 99,
                            fontSize: 12,
                            fontWeight: 700,
                            background: 'var(--dk-bg-eff6ff, #eff6ff)',
                            color: 'var(--dk-tx-1d4ed8, #1d4ed8)',
                          }}
                        >
                          <Clock size={13} /> Em teste ({7 + regras.diasBonusIndicado}d)
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontSize: 13, fontWeight: 700, color: item.status === 'convertido' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                      {item.status === 'convertido'
                        ? `+${item.diasBonusIndicador} dias creditados`
                        : `Aguardando assinatura (+${item.diasBonusIndicador}d)`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
