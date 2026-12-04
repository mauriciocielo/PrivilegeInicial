'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, CreditCard, Lock, QrCode, RefreshCw, Sparkles, Stethoscope, X } from 'lucide-react';
import { toast } from 'sonner';

export interface AssinaturaClinicaResumo {
  isento: boolean;
  bloqueado: boolean;
  status: string;
  plano: string;
  validoAte: string;
  diasRestantes: number;
  valorMensal: number;
  valorAnual: number;
  personalizado: boolean;
}

function fmtBRL(v: number) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function ClinicaAssinaturaCheckout({
  assinatura,
  onAtualizado,
  modo = 'paywall',
  onFecharModal,
}: {
  assinatura: AssinaturaClinicaResumo;
  onAtualizado: () => void;
  modo?: 'paywall' | 'modal';
  onFecharModal?: () => void;
}) {
  const [plano, setPlano] = useState<'mensal' | 'anual'>('mensal');
  const [gerandoPix, setGerandoPix] = useState(false);
  const [verificandoPix, setVerificandoPix] = useState(false);
  const [pixCobranca, setPixCobranca] = useState<{
    txid: string;
    valor: number;
    brcode: string;
    qrCodeUrl: string;
  } | null>(null);

  const [gerandoCartao, setGerandoCartao] = useState(false);
  const [verificandoCartao, setVerificandoCartao] = useState(false);
  const [cartaoOrderNsu, setCartaoOrderNsu] = useState('');

  const handleGerarPix = async () => {
    setGerandoPix(true);
    try {
      const res = await fetch('/api/financas-pessoais/pix-sicoob', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plano, modulo: 'clinica' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível gerar o Pix no Sicoob.');
        return;
      }
      setPixCobranca({
        txid: d.txid,
        valor: Number(d.valor || 0),
        brcode: d.brcode,
        qrCodeUrl: d.qrCodeUrl,
      });
      toast.success('QR Code Pix gerado! Assim que pagar, o acesso é liberado automaticamente.');
    } finally {
      setGerandoPix(false);
    }
  };

  const verificarPixAgora = async (silencioso = false) => {
    if (!pixCobranca?.txid) return;
    if (!silencioso) setVerificandoPix(true);
    try {
      const res = await fetch(`/api/financas-pessoais/pix-sicoob?txid=${encodeURIComponent(pixCobranca.txid)}`);
      const d = await res.json().catch(() => ({}));
      if (d?.pago) {
        toast.success('Pagamento Pix confirmado pelo Sicoob! Assinatura Clínicas ativa.');
        setPixCobranca(null);
        onFecharModal?.();
        onAtualizado();
      } else if (!silencioso) {
        toast.info('Pix ainda aguardando confirmação bancária. Tente em alguns segundos.');
      }
    } finally {
      if (!silencioso) setVerificandoPix(false);
    }
  };

  useEffect(() => {
    if (!pixCobranca?.txid) return;
    const t = setInterval(() => {
      verificarPixAgora(true);
    }, 4500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pixCobranca?.txid]);

  const handlePagarCartao = async () => {
    setGerandoCartao(true);
    try {
      const res = await fetch('/api/financas-pessoais/cartao-infinitepay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plano, modulo: 'clinica' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.checkoutUrl) {
        toast.error(d.error || 'Checkout InfinitePay não disponível no momento.');
        return;
      }
      setCartaoOrderNsu(String(d.orderNsu || ''));
      window.open(d.checkoutUrl, '_blank', 'noopener,noreferrer');
      toast.success('Checkout InfinitePay aberto! Conclua o pagamento para liberar sua clínica.');
    } finally {
      setGerandoCartao(false);
    }
  };

  const verificarCartaoAgora = async () => {
    if (!cartaoOrderNsu) return;
    setVerificandoCartao(true);
    try {
      const res = await fetch(`/api/financas-pessoais/cartao-infinitepay?orderNsu=${encodeURIComponent(cartaoOrderNsu)}`);
      const d = await res.json().catch(() => ({}));
      if (d?.pago) {
        toast.success('Pagamento no cartão confirmado! Assinatura Clínicas ativa.');
        setCartaoOrderNsu('');
        onFecharModal?.();
        onAtualizado();
      } else {
        toast.info('Pagamento ainda não confirmado na InfinitePay. Conclua o checkout e tente novamente.');
      }
    } finally {
      setVerificandoCartao(false);
    }
  };

  const mensal = Number(assinatura.valorMensal || 149.9);
  const anual = Number(assinatura.valorAnual || 1438.8);
  const equivMensalAnual = Math.round((anual / 12) * 100) / 100;
  const economizouPct = mensal > 0 ? Math.max(0, Math.round((1 - equivMensalAnual / mensal) * 100)) : 20;

  return (
    <div
      style={{
        background: '#ffffff',
        border: '1px solid #e2dfd7',
        borderRadius: 16,
        padding: 24,
        maxWidth: 560,
        width: '100%',
        margin: modo === 'paywall' ? '16px auto' : 0,
        boxShadow: '0 14px 36px rgba(20, 20, 19, 0.12)',
        position: 'relative',
      }}
    >
      {modo === 'modal' && onFecharModal && (
        <button
          type="button"
          onClick={onFecharModal}
          aria-label="Fechar janela de pagamento"
          style={{
            position: 'absolute',
            right: 16,
            top: 16,
            background: '#f3f2ee',
            border: 'none',
            borderRadius: 99,
            width: 30,
            height: 30,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={16} />
        </button>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <span
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            background: assinatura.bloqueado ? '#fef2f2' : '#f8f5ef',
            color: assinatura.bloqueado ? '#b91c1c' : '#600000',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {assinatura.bloqueado ? <Lock size={20} /> : <Stethoscope size={20} />}
        </span>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#a88948' }}>
            Privilege Clínicas · Théo IA &amp; NFS-e
          </div>
          <h3 style={{ margin: '2px 0 0', fontSize: 19, fontWeight: 800, color: '#141413' }}>
            {assinatura.bloqueado
              ? 'Ative sua Assinatura para Continuar'
              : assinatura.status === 'trial'
                ? `Teste Grátis (${Math.max(0, assinatura.diasRestantes)} dia(s) restante(s))`
                : 'Gerenciar Assinatura da Clínica'}
          </h3>
        </div>
      </div>

      <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#4a4945', lineHeight: 1.55 }}>
        {assinatura.bloqueado
          ? 'Seu acesso à Agenda de Consultas, Prontuário, Orçamentos e Automação do Théo no WhatsApp está aguardando pagamento. Escolha um plano abaixo para liberar na hora:'
          : `Inclui Agenda por Médico, Prontuário, PDFs Timbrados, WhatsApp Próprio com Théo IA e Emissão de NFS-e.${assinatura.validoAte ? ` Válido até ${assinatura.validoAte.split('-').reverse().join('/')}.` : ''}`}
      </p>

      {/* Seletor Mensal vs Anual */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10, marginBottom: 16 }}>
        <button
          type="button"
          onClick={() => {
            setPlano('mensal');
            setPixCobranca(null);
          }}
          style={{
            padding: 14,
            borderRadius: 12,
            border: `2px solid ${plano === 'mensal' ? '#600000' : '#e2dfd7'}`,
            background: plano === 'mensal' ? 'rgba(96, 0, 0, 0.05)' : '#faf9f6',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#6e6c66' }}>
            Plano Mensal {assinatura.personalizado ? '· Especial' : ''}
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#600000', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
            {fmtBRL(mensal)}
          </div>
          <div style={{ fontSize: 12, color: '#6e6c66', marginTop: 2 }}>Renovação a cada 30 dias</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setPlano('anual');
            setPixCobranca(null);
          }}
          style={{
            padding: 14,
            borderRadius: 12,
            border: `2px solid ${plano === 'anual' ? '#600000' : '#e2dfd7'}`,
            background: plano === 'anual' ? 'rgba(96, 0, 0, 0.05)' : '#faf9f6',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: '#15803d', display: 'flex', alignItems: 'center', gap: 4 }}>
            <Sparkles size={12} /> Plano Anual · {economizouPct}% OFF
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#600000', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>
            {fmtBRL(anual)}
          </div>
          <div style={{ fontSize: 12, color: '#6e6c66', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
            Equivale a {fmtBRL(equivMensalAnual)}/mês · 365 dias
          </div>
        </button>
      </div>

      {!pixCobranca ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            disabled={gerandoPix}
            onClick={handleGerarPix}
            className="btn"
            style={{
              width: '100%',
              padding: '12px 16px',
              background: '#600000',
              color: '#ffffff',
              border: 'none',
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 14,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              cursor: 'pointer',
            }}
          >
            <QrCode size={16} />
            {gerandoPix
              ? 'Gerando QR Code Pix no Sicoob...'
              : `Pagar via Pix Sicoob (${fmtBRL(plano === 'anual' ? anual : mensal)})`}
          </button>

          <button
            type="button"
            disabled={gerandoCartao}
            onClick={handlePagarCartao}
            className="btn"
            style={{
              width: '100%',
              padding: '12px 16px',
              background: '#141413',
              color: '#ffffff',
              border: 'none',
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 14,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              cursor: 'pointer',
            }}
          >
            <CreditCard size={16} />
            {gerandoCartao ? 'Abrindo Checkout InfinitePay...' : 'Pagar com Cartão (até 12x) · InfinitePay'}
          </button>

          {cartaoOrderNsu && (
            <button
              type="button"
              disabled={verificandoCartao}
              onClick={verificarCartaoAgora}
              className="btn btn-secondary"
              style={{ width: '100%', justifyContent: 'center', fontWeight: 600 }}
            >
              <RefreshCw size={14} /> {verificandoCartao ? 'Verificando InfinitePay...' : 'Já paguei no Cartão — Verificar agora'}
            </button>
          )}
        </div>
      ) : (
        <div style={{ padding: 16, borderRadius: 12, background: '#faf9f6', border: '1px solid #e2dfd7', textAlign: 'center' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#141413', marginBottom: 8 }}>
            Escaneie o QR Code Pix ({fmtBRL(pixCobranca.valor)})
          </div>
          {pixCobranca.qrCodeUrl && (
            <img
              src={pixCobranca.qrCodeUrl}
              alt="QR Code Pix Sicoob"
              style={{ width: 200, height: 200, margin: '0 auto 12px', borderRadius: 10, border: '1px solid #e2dfd7', background: '#fff' }}
            />
          )}
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <input className="form-control" readOnly value={pixCobranca.brcode} style={{ fontSize: 12 }} />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pixCobranca.brcode);
                toast.success('Código Pix Copia e Cola copiado!');
              }}
              className="btn btn-secondary"
              style={{ flexShrink: 0 }}
            >
              <Copy size={14} /> Copiar
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={verificandoPix}
              onClick={() => verificarPixAgora(false)}
              className="btn"
              style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 9, fontWeight: 700 }}
            >
              <CheckCircle2 size={14} /> {verificandoPix ? 'Confirmando...' : 'Já paguei · Verificar agora'}
            </button>
            <button type="button" onClick={() => setPixCobranca(null)} className="btn btn-secondary">
              Trocar forma de pagamento
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
