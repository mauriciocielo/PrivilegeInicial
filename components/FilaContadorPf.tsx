'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { confirmAsync } from './ConfirmProvider';

type PedidoContador = {
  id: string;
  phone: string;
  nome: string;
  tipo: string;
  resumo: string;
  status: string;
  observacao: string;
  responsavel: string;
  clienteAvisado: boolean;
  criadoEm: string;
  prazoEm: string;
  concluidoEm: string | null;
  atrasado: boolean;
};

const ROTULO_TIPO: Record<string, string> = { das_mei: 'Emitir DAS-MEI', revisao_irpf: 'Revisão de IRPF' };
const ROTULO_STATUS: Record<string, { texto: string; bg: string; cor: string }> = {
  novo: { texto: 'Novo', bg: '#dbeafe', cor: '#1d4ed8' },
  em_andamento: { texto: 'Em andamento', bg: '#fef3c7', cor: '#b45309' },
  concluido: { texto: 'Concluído', bg: '#dcfce7', cor: '#166534' },
  cancelado: { texto: 'Cancelado', bg: '#f1f5f9', cor: '#64748b' },
};

function dataHora(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
}

/** Fila dos pedidos que os clientes do Léo fazem ao contador, com prazo (SLA) e aviso ao concluir. */
export default function FilaContadorPf() {
  const [pedidos, setPedidos] = useState<PedidoContador[]>([]);
  const [kpis, setKpis] = useState({ abertos: 0, atrasados: 0, concluidos60d: 0, noPrazoPct: null as number | null });
  const [carregando, setCarregando] = useState(true);
  const [mostrarConcluidos, setMostrarConcluidos] = useState(false);
  const [obs, setObs] = useState<Record<string, string>>({});
  const [salvandoId, setSalvandoId] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/financas-pessoais/pedidos-contador');
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setPedidos(d.pedidos || []);
        if (d.kpis) setKpis(d.kpis);
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const atualizar = async (p: PedidoContador, status: string) => {
    const observacao = obs[p.id] ?? p.observacao;
    if (status === 'concluido') {
      const ok = await confirmAsync(
        `Concluir o pedido de ${p.nome} (${ROTULO_TIPO[p.tipo] || p.tipo})? O cliente recebe um aviso no WhatsApp${observacao ? ' com o seu recado' : ''}.`
      );
      if (!ok) return;
    }
    setSalvandoId(p.id);
    try {
      const res = await fetch('/api/financas-pessoais/pedidos-contador', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: p.id, status, observacao }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao atualizar pedido.');
        return;
      }
      toast.success(
        status === 'concluido'
          ? d.whatsappEnviado
            ? 'Pedido concluído e cliente avisado no WhatsApp.'
            : 'Pedido concluído (o WhatsApp não saiu: avise o cliente manualmente).'
          : 'Pedido atualizado.'
      );
      carregar();
    } finally {
      setSalvandoId('');
    }
  };

  const visiveis = pedidos.filter((p) => mostrarConcluidos || p.status === 'novo' || p.status === 'em_andamento');

  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <UserCheck size={17} color="#7c3aed" /> Fila do contador (pedidos feitos no Léo)
          </h3>
          <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            Prazo prometido ao cliente: DAS-MEI em 1 dia útil, revisão de IRPF em 2 dias úteis (até 18h). Ao concluir, o cliente é avisado no WhatsApp.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label style={{ fontSize: 12.5, display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
            <input type="checkbox" checked={mostrarConcluidos} onChange={(e) => setMostrarConcluidos(e.target.checked)} />
            Mostrar concluídos
          </label>
          <button type="button" className="btn btn-secondary" onClick={carregar} style={{ fontSize: 12.5 }}>
            <RefreshCw size={13} /> Atualizar
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 12 }}>
        {[
          { rotulo: 'Em aberto', valor: String(kpis.abertos), cor: '#0f172a' },
          { rotulo: 'Atrasados', valor: String(kpis.atrasados), cor: kpis.atrasados > 0 ? '#b91c1c' : '#15803d' },
          { rotulo: 'Concluídos (60d)', valor: String(kpis.concluidos60d), cor: '#0f172a' },
          {
            rotulo: 'Dentro do prazo',
            valor: kpis.noPrazoPct === null ? '—' : `${kpis.noPrazoPct}%`,
            cor: kpis.noPrazoPct === null || kpis.noPrazoPct >= 90 ? '#15803d' : '#b45309',
          },
        ].map((k) => (
          <div key={k.rotulo} style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--dk-bg-f8fafc, #f8fafc)', border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)' }}>
            <div style={{ fontSize: 11.5, color: 'var(--dk-tx-64748b, #64748b)', fontWeight: 600 }}>{k.rotulo}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: k.cor }}>{k.valor}</div>
          </div>
        ))}
      </div>

      {carregando ? (
        <div style={{ padding: 18, textAlign: 'center', color: 'var(--dk-tx-64748b, #64748b)' }}>Carregando pedidos...</div>
      ) : visiveis.length === 0 ? (
        <div style={{ padding: 18, textAlign: 'center', color: 'var(--dk-tx-64748b, #64748b)', fontSize: 13.5 }}>
          Nenhum pedido em aberto. Quando um cliente pedir &quot;emitir meu DAS&quot; ou a revisão do IRPF no Léo, ele aparece aqui.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visiveis.map((p) => {
            const st = ROTULO_STATUS[p.status] || ROTULO_STATUS.novo;
            const aberto = p.status === 'novo' || p.status === 'em_andamento';
            return (
              <div
                key={p.id}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: `1px solid ${p.atrasado ? '#fca5a5' : '#e2e8f0'}`,
                  background: p.atrasado ? 'var(--dk-bg-fef2f2, #fef2f2)' : 'var(--dk-bg-ffffff, #fff)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ fontWeight: 800, fontSize: 14 }}>
                    {ROTULO_TIPO[p.tipo] || p.tipo} · {p.nome}{' '}
                    <span style={{ fontWeight: 500, color: 'var(--dk-tx-64748b, #64748b)', fontSize: 12.5 }}>({p.phone})</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                    <span style={{ padding: '2px 8px', borderRadius: 99, fontWeight: 700, background: st.bg, color: st.cor }}>{st.texto}</span>
                    {p.atrasado && (
                      <span style={{ padding: '2px 8px', borderRadius: 99, fontWeight: 700, background: 'var(--dk-bg-fee2e2, #fee2e2)', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>Atrasado</span>
                    )}
                    {p.clienteAvisado && (
                      <span style={{ padding: '2px 8px', borderRadius: 99, fontWeight: 700, background: 'var(--dk-bg-dcfce7, #dcfce7)', color: 'var(--dk-tx-166534, #166534)' }}>Cliente avisado</span>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-475569, #475569)', marginTop: 4, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <span>Aberto em {dataHora(p.criadoEm)}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: p.atrasado ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-475569, #475569)', fontWeight: p.atrasado ? 700 : 400 }}>
                    <Clock size={12} /> Prazo {dataHora(p.prazoEm)}
                  </span>
                  {p.concluidoEm && <span>Concluído em {dataHora(p.concluidoEm)}</span>}
                  {p.responsavel && <span>Por {p.responsavel}</span>}
                </div>
                {p.resumo && <div style={{ fontSize: 13, marginTop: 6 }}>{p.resumo}</div>}
                {aberto ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <input
                      className="form-control"
                      style={{ flex: '1 1 260px', fontSize: 13 }}
                      placeholder="Recado ao cliente (opcional, vai junto no aviso de concluído)"
                      value={obs[p.id] ?? p.observacao}
                      onChange={(e) => setObs((o) => ({ ...o, [p.id]: e.target.value }))}
                    />
                    {p.status === 'novo' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={salvandoId === p.id}
                        style={{ fontSize: 12.5 }}
                        onClick={() => atualizar(p, 'em_andamento')}
                      >
                        Assumir
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={salvandoId === p.id}
                      style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      onClick={() => atualizar(p, 'concluido')}
                    >
                      <CheckCircle2 size={13} /> Concluir e avisar
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={salvandoId === p.id}
                      style={{ fontSize: 12.5, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                      onClick={() => atualizar(p, 'cancelado')}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  p.observacao && <div style={{ fontSize: 12.5, marginTop: 6, color: 'var(--dk-tx-475569, #475569)' }}>📝 {p.observacao}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
