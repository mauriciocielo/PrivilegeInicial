'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  CreditCard,
  FileText,
  LogIn,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { GoogleLogin } from '@react-oauth/google';
import { store } from '../../lib/store';
import BrandLogo from '../../components/BrandLogo';
import EquipeAssessoresDemo from '../../components/EquipeAssessoresDemo';

export default function VendasFinancasPessoaisPage() {
  const router = useRouter();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [cpf, setCpf] = useState('');
  const [cep, setCep] = useState('');
  const [endereco, setEndereco] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [empregoEmpresa, setEmpregoEmpresa] = useState('');
  const [empregoCargo, setEmpregoCargo] = useState('');
  const [empregoTipo, setEmpregoTipo] = useState('clt');
  const [senha, setSenha] = useState('');
  const [cupomInput, setCupomInput] = useState('');
  const [validandoCupom, setValidandoCupom] = useState(false);
  const [cupomAplicado, setCupomAplicado] = useState<{
    codigo: string;
    valorOriginal: number;
    desconto: number;
    valorFinal: number;
    valorMensalEquivalente?: number;
    diasTrialExtra: number;
    aplicaEm: 'anual' | 'mensal' | 'ambos';
    descontoMensal: number;
    valorMensalFinal: number;
  } | null>(null);
  // O cupom pode dar desconto no anual, no mensal ou nos dois
  const cupomNoAnual = Boolean(cupomAplicado && cupomAplicado.desconto > 0);
  const cupomNoMensal = Boolean(cupomAplicado && cupomAplicado.descontoMensal > 0);
  const textoOndeCupomVale = cupomNoAnual && cupomNoMensal ? 'nos planos Mensal e Anual' : cupomNoMensal ? 'no Plano Mensal' : 'no Plano Anual';
  const [indicacaoAplicada, setIndicacaoAplicada] = useState<{
    codigo: string;
    indicadorNome: string;
    diasBonusIndicado: number;
  } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aceiteTermo, setAceiteTermo] = useState(false);

  const aplicarCupom = useCallback(async (codigoRaw: string, silencioso = false) => {
    const cod = codigoRaw.trim().toUpperCase();
    if (!cod) return;
    setValidandoCupom(true);
    try {
      const res = await fetch(`/api/public/financas-pessoais/cupom?codigo=${encodeURIComponent(cod)}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.valido) {
        setCupomAplicado(null);
        if (!silencioso) toast.error(d.error || 'Cupom inválido ou expirado.');
        return;
      }
      setCupomAplicado({
        codigo: d.codigo,
        valorOriginal: d.valorOriginal,
        desconto: d.desconto,
        valorFinal: d.valorFinal,
        valorMensalEquivalente: d.valorMensalEquivalente,
        diasTrialExtra: d.diasTrialExtra || 0,
        aplicaEm: d.aplicaEm === 'mensal' || d.aplicaEm === 'ambos' ? d.aplicaEm : 'anual',
        descontoMensal: Number(d.descontoMensal || 0),
        valorMensalFinal: Number(d.valorMensalFinal || 39.9),
      });
      if (!silencioso) {
        const onde = d.aplicaEm === 'ambos' ? 'nos planos Mensal e Anual' : d.aplicaEm === 'mensal' ? 'no Plano Mensal' : 'no Plano Anual';
        toast.success(`Cupom ${d.codigo} aplicado ${onde}!`);
      }
    } catch {
      if (!silencioso) toast.error('Erro ao validar cupom.');
    } finally {
      setValidandoCupom(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const codUrl = params.get('cupom');
    if (codUrl) {
      const limpo = codUrl.trim().toUpperCase();
      setCupomInput(limpo);
      aplicarCupom(limpo, true);
    }
    const refUrl = params.get('ref');
    if (refUrl) {
      const refLimpo = refUrl.trim().toUpperCase();
      fetch(`/api/public/financas-pessoais/indicacao?ref=${encodeURIComponent(refLimpo)}`)
        .then((r) => r.json().catch(() => ({})))
        .then((d) => {
          if (d?.valido) {
            setIndicacaoAplicada({
              codigo: d.codigo,
              indicadorNome: d.indicadorNome || 'Um amigo',
              diasBonusIndicado: Number(d.diasBonusIndicado || 7),
            });
          }
        })
        .catch(() => {});
    }
  }, [aplicarCupom]);

  const buscarCep = async (cepRaw: string) => {
    const dig = cepRaw.replace(/\D/g, '');
    if (dig.length !== 8) return;
    try {
      const res = await fetch(`https://viacep.com.br/ws/${dig}/json/`);
      const d = await res.json();
      if (!d.erro) {
        setEndereco([d.logradouro, d.bairro].filter(Boolean).join(', '));
        setCidade(d.localidade || '');
        setUf(d.uf || '');
      }
    } catch {
      // ignora
    }
  };

  const handleCadastrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aceiteTermo) {
      toast.error('Para criar sua conta, marque o aceite do Termo de Uso e da Política de Privacidade.');
      return;
    }
    setEnviando(true);
    try {
      const searchParams =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
      const res = await fetch('/api/public/financas-pessoais/cadastro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome,
          email,
          phone,
          cpf,
          cep,
          endereco,
          cidade,
          uf,
          empregoEmpresa,
          empregoCargo,
          empregoTipo,
          senha,
          cupom: cupomAplicado?.codigo || '',
          codigoIndicacao: indicacaoAplicada?.codigo || '',
          utmSource: searchParams.get('utm_source') || '',
          utmMedium: searchParams.get('utm_medium') || '',
          utmCampaign: searchParams.get('utm_campaign') || '',
          aceiteTermo,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível criar sua conta.');
        return;
      }
      const totalDias = 7 + (cupomAplicado?.diasTrialExtra || 0) + (indicacaoAplicada?.diasBonusIndicado || 0);
      toast.success(`Conta criada! ${totalDias} dias grátis liberados — redirecionando...`);
      router.push(d.redirectTo || '/cliente/dashboard3');
    } catch {
      toast.error('Erro de conexão. Tente novamente.');
    } finally {
      setEnviando(false);
    }
  };

  const [pendingGoogle, setPendingGoogle] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  const handleGooglePfSuccess = async (credentialResponse: any) => {
    if (enviando || (!pendingGoogle && !credentialResponse?.credential)) return;
    setEnviando(true);
    try {
      if (!aceiteTermo) return;
      const res = await fetch(pendingGoogle ? '/api/auth/2fa/verify' : '/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingGoogle ? { twoFactorToken: pendingGoogle, code: verificationCode.trim() } : {
          credential: credentialResponse.credential,
          autoCreatePf: true,
          cupom: cupomAplicado?.codigo || '',
          codigoIndicacao: indicacaoAplicada?.codigo || '',
          phone,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.requiresTwoFactor && d.twoFactorToken) {
        setPendingGoogle(d.twoFactorToken);
        setVerificationCode('');
        return;
      }
      if (!res.ok || !d.user) {
        toast.error(d.error || 'Não foi possível entrar com o Google.');
        return;
      }
      store.setCurrentUser(d.user);
      // Registra o aceite do termo (marcado antes do botão do Google) com a sessão recém-criada
      await fetch('/api/financas-pessoais/termo', { method: 'POST' }).catch(() => {});
      toast.success('Acesso liberado com Google! Redirecionando para o seu painel...');
      router.push('/cliente/dashboard3');
    } catch {
      toast.error('Erro de conexão ao autenticar com o Google.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      className="pf-landing"
      style={{
        minHeight: '100vh',
        background: 'var(--bg-base, #f6f5f2)',
        color: 'var(--text-primary, #141413)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <style jsx global>{`
        .pf-landing-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
          gap: 32px;
          align-items: start;
        }
        .pf-features-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }
        @media (max-width: 900px) {
          .pf-landing-grid {
            grid-template-columns: 1fr;
            gap: 24px;
          }
        }
        @media (max-width: 640px) {
          .pf-features-grid {
            grid-template-columns: 1fr;
          }
          .pf-nav-links {
            display: none !important;
          }
          .pf-landing input {
            font-size: 16px !important;
          }
          .pf-landing main {
            padding: 20px var(--site-gutter) 48px !important;
          }
          .pf-landing form,
          .pf-landing form > * {
            max-width: 100%;
            min-width: 0;
          }
          .pf-landing h1 {
            overflow-wrap: anywhere;
          }
        }
      `}</style>

      {/* Cabeçalho Institucional Privilege */}
      <header
        style={{
          background: '#ffffff',
          borderBottom: '1px solid var(--border, #e6e4de)',
          position: 'sticky',
          top: 0,
          zIndex: 40,
        }}
      >
        <div
          style={{
            maxWidth: 'var(--site-shell)',
            margin: '0 auto',
            padding: '14px var(--site-gutter)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
          }}
        >
          <Link href="/" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <BrandLogo size={38} />
          </Link>

          <nav style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div className="pf-nav-links" style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <Link href="/" style={{ color: 'var(--text-secondary, #4a4945)', textDecoration: 'none', fontSize: 14.5, fontWeight: 500 }}>
                Início
              </Link>
              <Link href="/contato" style={{ color: 'var(--text-secondary, #4a4945)', textDecoration: 'none', fontSize: 14.5, fontWeight: 500 }}>
                Contato
              </Link>
            </div>
            <Link
              href="/login"
              style={{
                background: 'var(--accent, #600000)',
                color: '#ffffff',
                textDecoration: 'none',
                fontSize: 14,
                fontWeight: 600,
                padding: '9px 16px',
                borderRadius: 10,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: 'var(--shadow-accent, 0 2px 8px rgba(96, 0, 0, 0.16))',
              }}
            >
              <LogIn size={15} /> Entrar no Painel
            </Link>
          </nav>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main style={{ maxWidth: 'var(--site-shell)', width: '100%', margin: '0 auto', padding: '32px var(--site-gutter) 64px', flex: 1 }}>
        <div className="pf-landing-grid">
          {/* Coluna Editorial / Proposta de Valor */}
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                background: 'rgba(96, 0, 0, 0.06)',
                border: '1px solid rgba(96, 0, 0, 0.18)',
                color: 'var(--accent, #600000)',
                padding: '6px 13px',
                borderRadius: 99,
                fontSize: 12.5,
                fontWeight: 700,
                letterSpacing: '0.02em',
                marginBottom: 16,
              }}
            >
              <Sparkles size={14} /> Privilege Léo · 7 dias grátis
            </div>

            <h1
              style={{
                margin: 0,
                fontFamily: "'Instrument Serif', Georgia, serif",
                fontSize: 'clamp(34px, 5vw, 52px)',
                fontWeight: 400,
                lineHeight: 1.08,
                color: 'var(--text-primary, #141413)',
                letterSpacing: '-0.01em',
              }}
            >
              Organize suas finanças pelo <span style={{ color: 'var(--accent, #600000)', fontStyle: 'italic' }}>WhatsApp</span>.
            </h1>

            <p
              style={{
                margin: '16px 0 24px',
                fontSize: 15.5,
                lineHeight: 1.65,
                color: 'var(--text-secondary, #4a4945)',
              }}
            >
              Envie uma mensagem, um áudio ou a foto de um cupom para registrar uma despesa. O Léo confere os gastos com o extrato bancário e organiza os recibos médicos em PDF na sua <strong>Pasta do IRPF</strong>.
            </p>

            {/* Benefícios em Cards no padrão Privilege */}
            <div className="pf-features-grid">
              {[
                {
                  icon: MessageSquare,
                  title: 'Lançamento por Áudio e Foto',
                  desc: 'Mande "Gastei 85 no mercado no pix" ou a foto do comprovante direto no WhatsApp.',
                },
                {
                  icon: Brain,
                  title: 'Conciliação de Extrato com IA',
                  desc: 'Sobe seu OFX/CSV: a IA identifica o que já foi lançado e categoriza usando o seu histórico.',
                },
                {
                  icon: TrendingUp,
                  title: 'Investimentos & Rendimentos',
                  desc: 'Renda Fixa, Bolsa, Day Trade (DARF 20%), Consórcios e rendimentos vinculados por ativo.',
                },
                {
                  icon: FileText,
                  title: 'Pasta IRPF com PDF',
                  desc: 'Guarda recibos de Saúde, Educação e Previdência com o documento fiscal pronto para baixar.',
                },
                {
                  icon: CreditCard,
                  title: 'Cartões & Plano anti-Dívidas',
                  desc: 'Consultor IA cria um plano prático para quitar juros caros e melhorar seus investimentos.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Segurança e Privacidade',
                  desc: 'Seus dados pessoais ficam 100% isolados, acessíveis no celular ou computador.',
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    style={{
                      background: 'var(--bg-card, #ffffff)',
                      border: '1px solid var(--border, #e6e4de)',
                      borderRadius: 14,
                      padding: 16,
                      boxShadow: 'var(--shadow, 0 1px 2px rgba(20, 20, 19, 0.04))',
                    }}
                  >
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 9,
                        background: 'rgba(96, 0, 0, 0.07)',
                        color: 'var(--accent, #600000)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 10,
                      }}
                    >
                      <Icon size={17} />
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary, #141413)' }}>{item.title}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-muted, #6e6c66)', marginTop: 4, lineHeight: 1.5 }}>{item.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Coluna Card de Assinatura / Autocadastro */}
          <div
            style={{
              background: 'var(--bg-card, #ffffff)',
              border: '1px solid var(--border, #e6e4de)',
              borderTop: '4px solid var(--accent, #600000)',
              borderRadius: 16,
              padding: '26px 24px',
              boxShadow: 'var(--shadow-lg, 0 12px 28px rgba(20, 20, 19, 0.08))',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--gold, #a88948)',
                }}
              >
                Teste Grátis por {7 + (cupomAplicado?.diasTrialExtra || 0) + (indicacaoAplicada?.diasBonusIndicado || 0)} Dias
              </span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  background: 'rgba(21, 128, 61, 0.08)',
                  color: '#15803d',
                  padding: '3px 9px',
                  borderRadius: 99,
                }}
              >
                Sem cartão agora
              </span>
            </div>

            {indicacaoAplicada && (
              <div
                style={{
                  marginBottom: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #ecfdf5 0%, #fefce8 100%)',
                  border: '1px solid #86efac',
                  fontSize: 12.5,
                  color: '#166534',
                  fontWeight: 700,
                  lineHeight: 1.4,
                }}
              >
                🎁 Convite de <strong>{indicacaoAplicada.indicadorNome}</strong> aplicado! Você ganhou{' '}
                <strong>+{indicacaoAplicada.diasBonusIndicado} dias grátis extras</strong> ({7 + indicacaoAplicada.diasBonusIndicado} dias no total).
              </div>
            )}

            <h2
              style={{
                margin: 0,
                fontFamily: "'Instrument Serif', Georgia, serif",
                fontSize: 28,
                fontWeight: 400,
                color: 'var(--text-primary, #141413)',
              }}
            >
              Comece agora mesmo
            </h2>

            <div
              style={{
                margin: '12px 0 18px',
                padding: '12px 14px',
                borderRadius: 12,
                background: 'var(--bg-card2, #f3f2ee)',
                border: '1px solid var(--border, #e6e4de)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#15803d', fontWeight: 700 }}>
                    Plano Anual · 25% OFF {cupomAplicado && cupomNoAnual ? `+ Cupom ${cupomAplicado.codigo}` : ''}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted, #6e6c66)' }}>
                    Após os {7 + (cupomAplicado?.diasTrialExtra || 0) + (indicacaoAplicada?.diasBonusIndicado || 0)} dias grátis ·{' '}
                    {cupomAplicado && cupomNoAnual ? (
                      <>
                        <span style={{ textDecoration: 'line-through' }}>R$ 358,80</span>{' '}
                        <strong style={{ color: '#15803d' }}>
                          R$ {cupomAplicado.valorFinal.toFixed(2).replace('.', ',')}/ano
                        </strong>
                      </>
                    ) : (
                      'R$ 358,80/ano'
                    )}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  {cupomAplicado && cupomNoAnual && (
                    <div style={{ fontSize: 12, color: '#6e6c66', textDecoration: 'line-through' }}>
                      R$ 29,90/mês
                    </div>
                  )}
                  <span style={{ fontSize: 25, fontWeight: 800, color: 'var(--accent, #600000)' }}>
                    R$ {(cupomAplicado && cupomNoAnual ? (cupomAplicado.valorMensalEquivalente ?? cupomAplicado.valorFinal / 12) : 29.9).toFixed(2).replace('.', ',')}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted, #6e6c66)' }}>/mês</span>
                </div>
              </div>
              <div
                style={{
                  borderTop: '1px dashed var(--border-dark, #d3d0c8)',
                  paddingTop: 7,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 12,
                  color: 'var(--text-muted, #6e6c66)',
                }}
              >
                <span>
                  Plano Mensal (cancele quando quiser){cupomAplicado && cupomNoMensal ? ` · Cupom ${cupomAplicado.codigo}` : ''}
                </span>
                {cupomAplicado && cupomNoMensal ? (
                  <span>
                    <span style={{ textDecoration: 'line-through', marginRight: 6 }}>R$ 39,90</span>
                    <strong style={{ color: '#15803d' }}>
                      R$ {cupomAplicado.valorMensalFinal.toFixed(2).replace('.', ',')}/mês
                    </strong>
                  </span>
                ) : (
                  <strong style={{ color: 'var(--text-primary, #141413)' }}>R$ 39,90/mês</strong>
                )}
              </div>
            </div>

              {/* LGPD: aceite obrigatório antes de qualquer cadastro (Google ou e-mail) */}
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  marginBottom: 14,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${aceiteTermo ? '#86efac' : 'var(--border, #e6e4de)'}`,
                  background: aceiteTermo ? '#f0fdf4' : 'var(--bg-base, #faf9f6)',
                  fontSize: 13,
                  lineHeight: 1.45,
                  color: 'var(--text-secondary, #4a4945)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={aceiteTermo}
                  onChange={(e) => setAceiteTermo(e.target.checked)}
                  style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
                />
                <span>
                  Li e aceito o{' '}
                  <a href="/financas-pessoais/termos" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent, #600000)', fontWeight: 700 }}>
                    Termo de Uso e a Política de Privacidade do Privilege Léo
                  </a>
                  , inclusive o uso de inteligência artificial para ler meus áudios, fotos e mensagens.
                </span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
                {aceiteTermo ? (
                  pendingGoogle ? (
                    <div style={{ display: 'grid', gap: 12 }}>
                      <label htmlFor="pf-otp">Código do aplicativo autenticador ou de recuperação</label>
                      <input id="pf-otp" autoComplete="one-time-code" autoFocus value={verificationCode}
                        onChange={event => setVerificationCode(event.target.value)}
                        onKeyDown={event => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            if (verificationCode.trim() && !enviando) void handleGooglePfSuccess(null);
                          }
                        }} />
                      <button type="button" className="btn btn-primary" disabled={enviando || !verificationCode.trim()}
                        onClick={() => handleGooglePfSuccess(null)}>Confirmar código</button>
                      <button type="button" className="btn btn-secondary" disabled={enviando}
                        onClick={() => { setPendingGoogle(''); setVerificationCode(''); }}>Voltar</button>
                    </div>
                  ) : <GoogleLogin
                    onSuccess={handleGooglePfSuccess}
                    onError={() => toast.error('Não foi possível conectar com o Google.')}
                    theme="outline"
                    size="large"
                    text="continue_with"
                    shape="rectangular"
                    width="320"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => toast.info('Marque o aceite do Termo de Uso e da Política de Privacidade para continuar.')}
                    style={{
                      width: 320,
                      maxWidth: '100%',
                      padding: '10px 14px',
                      borderRadius: 6,
                      border: '1px solid #dadce0',
                      background: '#f8f9fa',
                      color: '#9aa0a6',
                      fontSize: 14,
                      fontWeight: 500,
                      cursor: 'not-allowed',
                    }}
                  >
                    Continuar com o Google
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, fontSize: 12, color: 'var(--text-muted, #6e6c66)' }}>
                <div style={{ flex: 1, height: 1, background: 'var(--border, #e6e4de)' }} />
                <span>ou cadastre com seu e-mail</span>
                <div style={{ flex: 1, height: 1, background: 'var(--border, #e6e4de)' }} />
              </div>

            <form onSubmit={handleCadastrar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary, #4a4945)', display: 'block', marginBottom: 4 }}>
                  Nome completo
                </label>
                <input
                  className="form-control"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Maria Silva"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-dark, #d3d0c8)', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary, #4a4945)', display: 'block', marginBottom: 4 }}>
                  E-mail de acesso
                </label>
                <input
                  className="form-control"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="maria@email.com"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-dark, #d3d0c8)', boxSizing: 'border-box' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary, #4a4945)', display: 'block', marginBottom: 4 }}>
                  WhatsApp com DDD * (nosso assistente IA vai configurar seu perfil por lá!)
                </label>
                <input
                  className="form-control"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(46) 99999-9999"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-dark, #d3d0c8)', boxSizing: 'border-box' }}
                />
              </div>
              <div
                style={{
                  background: 'var(--bg-card2, #f3f2ee)',
                  border: '1px solid var(--border, #e6e4de)',
                  borderRadius: 10,
                  padding: '9px 12px',
                  fontSize: 12,
                  color: 'var(--text-secondary, #4a4945)',
                  lineHeight: 1.45,
                }}
              >
                🤖 <strong>Sem formulários longos:</strong> assim que você entrar, o <strong>Léo (nossa IA no WhatsApp)</strong> te dá as boas-vindas e pergunta seu emprego, salário e contas por áudio ou texto em 30 segundos!
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary, #4a4945)', display: 'block', marginBottom: 4 }}>
                  Crie sua senha (mín. 6 caracteres)
                </label>
                <input
                  className="form-control"
                  type="password"
                  required
                  minLength={6}
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="••••••"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-dark, #d3d0c8)', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary, #4a4945)', display: 'block', marginBottom: 4 }}>
                  Cupom de desconto (opcional)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="form-control"
                    value={cupomInput}
                    onChange={(e) => setCupomInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                    placeholder="Ex.: PRIVILEGE20"
                    style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-dark, #d3d0c8)', boxSizing: 'border-box', fontFamily: 'monospace' }}
                  />
                  <button
                    type="button"
                    disabled={validandoCupom || !cupomInput.trim()}
                    onClick={() => aplicarCupom(cupomInput)}
                    style={{
                      padding: '10px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--accent, #600000)',
                      background: '#fff',
                      color: 'var(--accent, #600000)',
                      fontWeight: 700,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {validandoCupom ? '...' : 'Aplicar'}
                  </button>
                </div>
                {cupomAplicado && (
                  <div style={{ marginTop: 6, fontSize: 12.5, fontWeight: 700, color: '#15803d', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>
                      ✓ Cupom {cupomAplicado.codigo} aplicado {textoOndeCupomVale} (
                      {[
                        cupomNoMensal ? `economia de R$ ${cupomAplicado.descontoMensal.toFixed(2).replace('.', ',')}/mês` : '',
                        cupomNoAnual ? `economia de R$ ${cupomAplicado.desconto.toFixed(2).replace('.', ',')}/ano` : '',
                        cupomAplicado.diasTrialExtra > 0 ? `+ ${cupomAplicado.diasTrialExtra} dias grátis` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      )
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCupomAplicado(null);
                        setCupomInput('');
                      }}
                      style={{ background: 'transparent', border: 'none', color: '#b91c1c', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                    >
                      Remover
                    </button>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={enviando}
                style={{
                  marginTop: 6,
                  width: '100%',
                  padding: '13px 16px',
                  borderRadius: 10,
                  border: 'none',
                  background: 'var(--accent, #600000)',
                  color: '#ffffff',
                  fontSize: 15,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  boxShadow: 'var(--shadow-accent, 0 2px 8px rgba(96, 0, 0, 0.16))',
                }}
              >
                {enviando
                  ? 'Liberando seu acesso...'
                  : `Criar conta e testar ${7 + (cupomAplicado?.diasTrialExtra || 0) + (indicacaoAplicada?.diasBonusIndicado || 0)} dias grátis`}
                {!enviando && <ArrowRight size={17} />}
              </button>
            </form>

            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-light, #efede8)', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12.5, color: 'var(--text-secondary, #4a4945)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <CheckCircle2 size={14} color="#15803d" /> Acesso imediato no painel e integrado ao seu WhatsApp
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <CheckCircle2 size={14} color="#15803d" /> Layout otimizado para celular e computador
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <CheckCircle2 size={14} color="#15803d" /> Compartilhe com seu cônjuge sem custo extra
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <CheckCircle2 size={14} color="#15803d" /> Indique e Ganhe: +1 mês grátis por cada amigo que assinar
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <CheckCircle2 size={14} color="#15803d" /> Tecnologia Privilege Contabilidade e Consultoria
              </div>
            </div>
          </div>
        </div>

        {/* SEÇÃO 2: Demonstração Interativa — Equipe Privilege de Assessores IA */}
        <EquipeAssessoresDemo />

        {/* SEÇÃO 3: Perguntas Frequentes (FAQ) */}
        <section style={{ marginTop: 56, paddingTop: 48, borderTop: '1px solid var(--border, #e6e4de)' }}>
          <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 26px' }}>
            <h2 style={{ margin: 0, fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 'clamp(28px, 4vw, 38px)', fontWeight: 400 }}>
              Dúvidas frequentes
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
            {[
              {
                q: 'Preciso baixar algum aplicativo?',
                a: 'Não! Você lança direto no seu WhatsApp (áudio, texto, foto ou PDF) e acessa o painel completo direto no navegador do celular ou computador.',
              },
              {
                q: 'Como funciona o teste grátis de 7 dias?',
                a: 'Você cria sua conta agora sem cadastrar cartão de crédito e usa tudo liberado por 7 dias. Depois, se gostar, ativa direto via Pix por R$ 39,90/mês no plano mensal ou R$ 29,90/mês no plano anual (R$ 358,80/ano).',
              },
              {
                q: 'Posso compartilhar com meu marido ou esposa?',
                a: 'Sim! Dentro da aba "Perfil, Emprego & Casal" você cadastra o WhatsApp e e-mail do seu cônjuge sem custo adicional e escolhe se quer unificar os lançamentos.',
              },
              {
                q: 'Como funciona o programa Indique e Ganhe?',
                a: 'Dentro do seu painel você recebe um link exclusivo. Cada amigo que se cadastrar pelo seu link ganha 14 dias grátis (em vez de 7), e quando ele ativar a assinatura você ganha +30 dias grátis automaticamente — sem limite de indicações!',
              },
              {
                q: 'Meus dados financeiros ficam privados?',
                a: '100% privados. Cada conta tem isolamento total dos dados e documentos fiscais, com a segurança da Privilege Contabilidade e Consultoria.',
              },
            ].map((faq) => (
              <div key={faq.q} style={{ background: '#ffffff', border: '1px solid var(--border, #e6e4de)', borderRadius: 14, padding: 18 }}>
                <div style={{ fontWeight: 700, fontSize: 14.5, color: '#141413', marginBottom: 6 }}>{faq.q}</div>
                <div style={{ fontSize: 13.5, color: 'var(--text-secondary, #4a4945)', lineHeight: 1.55 }}>{faq.a}</div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Rodapé Institucional */}
      <footer
        style={{
          background: '#ffffff',
          borderTop: '1px solid var(--border, #e6e4de)',
          padding: '20px',
          textAlign: 'center',
          fontSize: 13,
          color: 'var(--text-muted, #6e6c66)',
        }}
      >
        © {new Date().getFullYear()} Privilege Contabilidade e Consultoria ·{' '}
        <Link href="/financas-pessoais/termos" style={{ color: 'var(--accent, #600000)', textDecoration: 'none', fontWeight: 600 }}>
          Termo de Uso e Privacidade do Léo (LGPD)
        </Link>
      </footer>
    </div>
  );
}
