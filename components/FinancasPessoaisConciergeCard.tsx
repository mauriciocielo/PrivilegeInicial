'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Compass, Download, ExternalLink, Calendar, Target, ShoppingCart, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

const fmtBRL = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);

interface PlanoConciergeItem {
  id: string;
  tipo: string;
  titulo: string;
  pergunta: string;
  respostaTexto: string;
  valorTotal: number;
  itens: Array<{ descricao: string; valor: number; categoria?: string }>;
  listaCompras: string[];
  links: Array<{ titulo: string; url: string }>;
  createdAt: string;
}

const EXEMPLOS_RAPIDOS = [
  'Monta uma viagem de 4 dias pra Gramado saindo de Pato Branco para 2 pessoas com hotel barato, alimentação e comparativo de carro vs aéreo',
  'Quanto gasto de gasolina e pedágio pra ir de carro de Pato Branco a Curitiba ida e volta?',
  'Compensa financiar um carro de 65 mil com 15 mil de entrada ou fazer consórcio?',
  'Monta uma compra do mês econômica de até R$ 800 para 2 pessoas',
];

export default function FinancasPessoaisConciergeCard({ onAtualizarPainel }: { onAtualizarPainel?: () => void }) {
  const [planos, setPlanos] = useState<PlanoConciergeItem[]>([]);
  const [pergunta, setPergunta] = useState('');
  const [pesquisando, setPesquisando] = useState(false);
  const [executandoId, setExecutandoId] = useState<string | null>(null);
  const [abertoId, setAbertoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const res = await fetch('/api/financas-pessoais/concierge', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.planos)) {
        setPlanos(data.planos);
      }
    } catch {
      /* silencioso */
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const handlePesquisar = async (e?: React.FormEvent, textoForcado?: string) => {
    if (e) e.preventDefault();
    const q = (textoForcado ?? pergunta).trim();
    if (q.length < 5) {
      toast.error('Escreva o que você quer pesquisar ou planejar.');
      return;
    }
    setPesquisando(true);
    try {
      const res = await fetch('/api/financas-pessoais/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pergunta: q }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Não foi possível concluir a pesquisa.');
        return;
      }
      toast.success('Plano montado cruzando com o seu bolso real!');
      setPergunta('');
      if (data.plano?.id) setAbertoId(data.plano.id);
      await carregar();
    } catch {
      toast.error('Erro de conexão com o servidor.');
    } finally {
      setPesquisando(false);
    }
  };

  const handleAcao = async (planoId: string, acao: 'salvar_sonho' | 'lancar_contas_pagar' | 'salvar_lista_compras') => {
    setExecutandoId(`${planoId}:${acao}`);
    try {
      const res = await fetch('/api/financas-pessoais/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planoId, acao }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Não foi possível executar a ação.');
        return;
      }
      toast.success(
        acao === 'salvar_sonho'
          ? 'Sonho criado com sucesso!'
          : acao === 'lancar_contas_pagar'
            ? 'Contas a pagar agendadas no seu caixa!'
            : 'Itens adicionados à sua Lista de Compras!'
      );
      onAtualizarPainel?.();
    } catch {
      toast.error('Erro de conexão.');
    } finally {
      setExecutandoId(null);
    }
  };

  return (
    <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20, marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Compass size={18} /> Concierge 360° — Pesquisas, Viagens & Simulações no Bolso Real
          </h3>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
            Pesquise hotéis baratos, viagens completas (carro vs ônibus vs aéreo), preços, compras do mês ou financiamento vs consórcio — tudo já cruzado com seu saldo real.
          </p>
        </div>
      </div>

      <form onSubmit={handlePesquisar} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <input
          className="form-control"
          style={{ flex: '1 1 280px' }}
          value={pergunta}
          onChange={(e) => setPergunta(e.target.value)}
          disabled={pesquisando}
          placeholder="Ex.: Monta uma viagem de 4 dias pra Gramado com hotel barato e alimentação..."
        />
        <button
          type="submit"
          className="btn"
          disabled={pesquisando}
          style={{ background: 'var(--accent, #600000)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 16px' }}
        >
          <Sparkles size={14} /> {pesquisando ? 'Pesquisando...' : 'Pesquisar com Léo'}
        </button>
      </form>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {EXEMPLOS_RAPIDOS.map((ex, i) => (
          <button
            key={i}
            type="button"
            disabled={pesquisando}
            onClick={() => {
              setPergunta(ex);
              handlePesquisar(undefined, ex);
            }}
            style={{
              fontSize: 11.5,
              padding: '4px 10px',
              borderRadius: 99,
              border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
              color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            {ex.slice(0, 48)}...
          </button>
        ))}
      </div>

      {planos.length === 0 ? (
        <div style={{ padding: 16, borderRadius: 10, background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
          Nenhuma pesquisa salva ainda. Faça uma pergunta acima ou pelo WhatsApp (ex.: <em>&quot;Acha um hotel barato em Florianópolis&quot;</em>).
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {planos.map((p) => {
            const aberto = abertoId === p.id;
            return (
              <div key={p.id} style={{ border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14, background: 'var(--dk-bg-fffdf9, #fffdf9)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => setAbertoId(aberto ? null : p.id)}>
                    <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{p.titulo}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                      {new Date(p.createdAt).toLocaleString('pt-BR')}
                      {p.valorTotal > 0 ? ` · Orçamento estimado: ${fmtBRL(p.valorTotal)}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: 11.5, padding: '4px 9px' }}
                      onClick={() => setAbertoId(aberto ? null : p.id)}
                    >
                      {aberto ? 'Ocultar' : 'Ver plano'}
                    </button>
                    <a
                      href={`/api/financas-pessoais/concierge?pdfId=${encodeURIComponent(p.id)}`}
                      className="btn btn-secondary"
                      style={{ fontSize: 11.5, padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
                    >
                      <Download size={12} /> PDF
                    </a>
                    {p.valorTotal > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={executandoId === `${p.id}:salvar_sonho`}
                        onClick={() => handleAcao(p.id, 'salvar_sonho')}
                        style={{ fontSize: 11.5, padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <Target size={12} /> Sonho
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={executandoId === `${p.id}:lancar_contas_pagar`}
                      onClick={() => handleAcao(p.id, 'lancar_contas_pagar')}
                      style={{ fontSize: 11.5, padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <Calendar size={12} /> Contas a Pagar
                    </button>
                    {p.listaCompras.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={executandoId === `${p.id}:salvar_lista_compras`}
                        onClick={() => handleAcao(p.id, 'salvar_lista_compras')}
                        style={{ fontSize: 11.5, padding: '4px 9px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        <ShoppingCart size={12} /> Lista
                      </button>
                    )}
                  </div>
                </div>

                {aberto && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>
                    <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.55, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                      {p.respostaTexto}
                    </div>
                    {p.links.length > 0 && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                        {p.links.slice(0, 4).map((lk, idx) => (
                          <a
                            key={idx}
                            href={lk.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: 'var(--dk-tx-1d4ed8, #1d4ed8)',
                              background: 'var(--dk-bg-eff6ff, #eff6ff)',
                              border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)',
                              padding: '4px 10px',
                              borderRadius: 8,
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <ExternalLink size={12} /> {lk.titulo}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
