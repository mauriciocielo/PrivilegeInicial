'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';
import { confirmAsync } from './ConfirmProvider';

interface ContaOpenFinance {
  id: string;
  accountId: string;
  tipo: string;
  subtipo: string;
  nome: string;
  numero: string;
  saldo: number;
  limiteCredito: number;
  limiteDisponivel: number;
  faturaFechamento: string;
  faturaVencimento: string;
}

interface ConexaoOpenFinance {
  id: string;
  itemId: string;
  instituicaoNome: string;
  instituicaoLogo: string;
  status: string;
  ultimoSyncEm: string | null;
  consentimentoExpiraEm: string;
  contas: ContaOpenFinance[];
}

export default function OpenFinanceModal({
  aberto,
  onFechar,
  escopo = 'pf',
  empresaId,
  onSincronizado,
}: {
  aberto: boolean;
  onFechar: () => void;
  escopo?: 'pf' | 'pj';
  empresaId?: string;
  onSincronizado?: () => void;
}) {
  const [carregando, setCarregando] = useState(false);
  const [conexoes, setConexoes] = useState<ConexaoOpenFinance[]>([]);
  const [saldoTotal, setSaldoTotal] = useState(0);
  const [abrindoWidget, setAbrindoWidget] = useState(false);
  const [connectUrl, setConnectUrl] = useState<string | null>(null);
  const [sincronizandoId, setSincronizandoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const qs = new URLSearchParams({ escopo });
      if (empresaId) qs.set('empresaId', empresaId);
      const res = await fetch(`/api/open-finance/conexoes?${qs.toString()}`);
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setConexoes(Array.isArray(d.conexoes) ? d.conexoes : []);
        setSaldoTotal(Number(d.saldoTotalBancos || 0));
      }
    } finally {
      setCarregando(false);
    }
  }, [escopo, empresaId]);

  useEffect(() => {
    if (aberto) {
      carregar();
    } else {
      setConnectUrl(null);
    }
  }, [aberto, carregar]);

  const registrarItemConectado = useCallback(
    async (itemId: string) => {
      setConnectUrl(null);
      setSincronizandoId(itemId);
      try {
        const res = await fetch('/api/open-finance/conexoes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemId, escopo, empresaId }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(d.error || 'Erro ao sincronizar banco conectado.');
          return;
        }
        toast.success(
          `${d.instituicao || 'Banco'} conectado! ${d.contasSincronizadas || 0} conta(s) e ${d.lancamentosNovos || 0} lançamento(s) importado(s).`
        );
        await carregar();
        onSincronizado?.();
      } finally {
        setSincronizandoId(null);
      }
    },
    [carregar, empresaId, escopo, onSincronizado]
  );

  // Escuta eventos do Pluggy Connect iframe (onSuccess / onClose / onError)
  useEffect(() => {
    if (!connectUrl) return;
    const onMessage = (event: MessageEvent) => {
      if (!event.origin.includes('pluggy.ai')) return;
      let payload: any = event.data;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || typeof payload !== 'object') return;

      const evName = String(payload.event || payload.type || '').toLowerCase();
      const itemId = String(payload?.item?.id || payload?.data?.item?.id || payload?.itemId || '').trim();

      if ((evName.includes('success') || evName.includes('item_created')) && itemId) {
        registrarItemConectado(itemId);
      } else if (evName === 'close' || evName === 'onclose') {
        setConnectUrl(null);
      } else if (evName === 'error' || evName === 'onerror') {
        toast.error(payload?.message || 'Não foi possível concluir a conexão bancária.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [connectUrl, registrarItemConectado]);

  const handleConectarNovoBanco = async () => {
    setAbrindoWidget(true);
    try {
      const res = await fetch('/api/open-finance/connect-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ escopo, empresaId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.connectUrl) {
        toast.error(d.error || 'Não foi possível abrir o Open Finance agora.');
        return;
      }
      setConnectUrl(d.connectUrl);
    } catch {
      toast.error('Erro de conexão ao abrir o Open Finance.');
    } finally {
      setAbrindoWidget(false);
    }
  };

  const handleAtualizarBanco = async (itemId: string) => {
    setSincronizandoId(itemId);
    try {
      const res = await fetch('/api/open-finance/conexoes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao atualizar banco.');
        return;
      }
      toast.success(
        `${d.instituicao || 'Banco'} atualizado! ${d.lancamentosNovos || 0} novo(s) lançamento(s) sincronizado(s).`
      );
      await carregar();
      onSincronizado?.();
    } finally {
      setSincronizandoId(null);
    }
  };

  const handleDesconectar = async (conn: ConexaoOpenFinance) => {
    const ok = await confirmAsync(`Desconectar ${conn.instituicaoNome} do Open Finance?`);
    if (!ok) return;
    await fetch(`/api/open-finance/conexoes?itemId=${encodeURIComponent(conn.itemId)}`, { method: 'DELETE' });
    toast.success(`${conn.instituicaoNome} desconectado.`);
    await carregar();
    onSincronizado?.();
  };

  if (!aberto) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onFechar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: connectUrl ? 560 : 740,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--dk-bg-ffffff, #ffffff)',
          borderRadius: 18,
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.3)',
          border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
        }}
      >
        {/* Cabeçalho */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'rgba(96, 0, 0, 0.08)',
                color: 'var(--dk-tx-600000, #600000)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Landmark size={19} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                Open Finance Brasil {escopo === 'pj' ? '(Conta PJ)' : '(Bancos & Cartões)'}
              </h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                Conexão oficial regulada pelo Banco Central · Somente leitura
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', cursor: 'pointer', padding: 4 }}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: 20 }}>
          {connectUrl ? (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <ShieldCheck size={15} /> Autorize seu banco com segurança no ambiente oficial
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <a
                    href={connectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 12, color: 'var(--dk-tx-600000, #600000)', fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <ExternalLink size={13} /> Nova aba
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setConnectUrl(null);
                      carregar();
                    }}
                    style={{ background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', border: 'none', borderRadius: 6, padding: '4px 9px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Voltar
                  </button>
                </div>
              </div>
              <iframe
                src={connectUrl}
                title="Conectar Banco via Open Finance Brasil"
                style={{
                  width: '100%',
                  height: 540,
                  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  borderRadius: 12,
                  background: 'var(--dk-bg-ffffff, #ffffff)',
                }}
                allow="clipboard-read; clipboard-write"
              />
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Barra de resumo + Botão Conectar */}
              <div
                style={{
                  background: 'linear-gradient(135deg, var(--text-primary, #141413) 0%, #262523 100%)',
                  color: '#ffffff',
                  borderRadius: 14,
                  padding: '16px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600 }}>
                    Saldo Consolidado em Contas Conectadas
                  </div>
                  <div style={{ fontSize: 24, fontWeight: 900, marginTop: 2 }}>{fmt.currency(saldoTotal)}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--border-dark, #d3d0c8)', marginTop: 2 }}>
                    Nubank, Itaú, Bradesco, BB, Caixa, Santander, Inter, Sicoob, Sicredi, XP e mais
                  </div>
                </div>
                <button
                  type="button"
                  disabled={abrindoWidget}
                  onClick={handleConectarNovoBanco}
                  style={{
                    background: '#16a34a',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 10,
                    padding: '10px 16px',
                    fontWeight: 800,
                    fontSize: 13.5,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Plus size={16} /> {abrindoWidget ? 'Preparando conexão...' : 'Conectar Novo Banco'}
                </button>
              </div>

              {/* Lista de bancos conectados */}
              {carregando ? (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13.5 }}>
                  Carregando bancos conectados...
                </div>
              ) : conexoes.length === 0 ? (
                <div
                  style={{
                    padding: 28,
                    textAlign: 'center',
                    border: '1px dashed var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                    borderRadius: 14,
                    background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                  }}
                >
                  <Building2 size={28} color="var(--text-muted, #6e6c66)" style={{ marginBottom: 8 }} />
                  <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                    Nenhum banco conectado ainda
                  </div>
                  <p style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', maxWidth: 440, margin: '6px auto 0', lineHeight: 1.5 }}>
                    Conecte suas contas via <strong>Open Finance Brasil</strong> para puxar automaticamente saldos, extratos (sem duplicar o que você já lançou no WhatsApp), limites de cartão e investimentos.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {conexoes.map((conn) => (
                    <div
                      key={conn.itemId}
                      style={{
                        border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                        borderRadius: 14,
                        padding: 14,
                        background: 'var(--dk-bg-ffffff, #ffffff)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {conn.instituicaoLogo ? (
                            <img
                              src={conn.instituicaoLogo}
                              alt={conn.instituicaoNome}
                              style={{ width: 32, height: 32, borderRadius: 8, objectFit: 'contain', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', padding: 2 }}
                            />
                          ) : (
                            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Landmark size={16} color="var(--text-secondary, #4a4945)" />
                            </div>
                          )}
                          <div>
                            <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 6 }}>
                              {conn.instituicaoNome}
                              <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 99, background: 'var(--dk-bg-dcfce7, #dcfce7)', color: 'var(--dk-tx-166534, #166534)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <CheckCircle2 size={11} /> Conectado
                              </span>
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                              {conn.ultimoSyncEm
                                ? `Último sync: ${new Date(conn.ultimoSyncEm).toLocaleString('pt-BR')}`
                                : 'Aguardando sincronização'}
                              {conn.consentimentoExpiraEm ? ` · Válido até ${conn.consentimentoExpiraEm}` : ''}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            disabled={sincronizandoId === conn.itemId}
                            onClick={() => handleAtualizarBanco(conn.itemId)}
                            style={{
                              padding: '6px 10px',
                              borderRadius: 8,
                              border: '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                              background: 'var(--dk-bg-ffffff, #fff)',
                              color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            <RefreshCw size={13} /> {sincronizandoId === conn.itemId ? 'Sincronizando...' : 'Sincronizar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDesconectar(conn)}
                            title="Desconectar banco"
                            style={{
                              padding: '6px 9px',
                              borderRadius: 8,
                              border: '1px solid var(--dk-bd-fecaca, #fecaca)',
                              background: 'var(--dk-bg-fef2f2, #fef2f2)',
                              color: 'var(--dk-tx-b91c1c, #b91c1c)',
                              cursor: 'pointer',
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {conn.contas.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                          {conn.contas.map((c) => (
                            <div
                              key={c.accountId}
                              style={{
                                background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                                border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                                borderRadius: 10,
                                padding: '9px 11px',
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', display: 'flex', alignItems: 'center', gap: 5 }}>
                                {c.tipo === 'CREDIT' ? <CreditCard size={13} color="#600000" /> : <Landmark size={13} color="#15803d" />}
                                {c.nome}
                              </div>
                              {c.tipo === 'CREDIT' ? (
                                <div style={{ marginTop: 4 }}>
                                  <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                                    Fatura: {fmt.currency(Math.abs(c.saldo))}
                                  </div>
                                  <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                                    Limite disp.: {fmt.currency(c.limiteDisponivel)} / {fmt.currency(c.limiteCredito)}
                                  </div>
                                </div>
                              ) : (
                                <div style={{ fontSize: 15, fontWeight: 800, color: c.saldo >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 4 }}>
                                  {fmt.currency(c.saldo)}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={14} color="#15803d" />
                Você nunca informa sua senha bancária para nós. A autorização acontece direto no app do seu banco e pode ser revogada a qualquer momento.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
