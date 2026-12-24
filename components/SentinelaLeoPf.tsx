'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, SearchCheck } from 'lucide-react';
import { toast } from 'sonner';

interface AnomaliaItem {
  id: string;
  tipo: string;
  cliente: string;
  final: string;
  mensagemCliente: string;
  respostaLeo: string;
  em: string;
  resolvido: boolean;
  observacao: string;
}

const ROTULO: Record<string, { texto: string; cor: string }> = {
  correcao_cliente: { texto: 'Cliente corrigiu o Léo', cor: '#b45309' },
  resposta_proibida: { texto: 'Resposta que não pode sair', cor: '#b91c1c' },
  gasto_suspeito: { texto: 'Gasto anotado sem ser gasto', cor: '#b91c1c' },
  lancamento_suspeito: { texto: 'Lançamento estranho', cor: '#b45309' },
  repeticao: { texto: 'Cliente repetiu', cor: '#1d4ed8' },
  valor_absurdo: { texto: 'Valor fora da realidade', cor: '#b91c1c' },
  data_suspeita: { texto: 'Data fora do lugar', cor: '#b45309' },
};

/** Erros que a sentinela achou nas conversas do Léo (roda a cada 30 min no servidor do WhatsApp). */
export default function SentinelaLeoPf() {
  const [itens, setItens] = useState<AnomaliaItem[]>([]);
  const [abertas, setAbertas] = useState(0);
  const [verResolvidos, setVerResolvidos] = useState(false);

  const carregar = useCallback(async () => {
    const res = await fetch('/api/financas-pessoais/anomalias');
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setItens(d.anomalias || []);
      setAbertas(Number(d.abertas || 0));
    }
  }, []);
  useEffect(() => {
    carregar();
  }, [carregar]);

  const marcar = async (a: AnomaliaItem, resolvido: boolean) => {
    const res = await fetch('/api/financas-pessoais/anomalias', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: a.id, resolvido }),
    });
    if (!res.ok) {
      toast.error('Não foi possível atualizar.');
      return;
    }
    carregar();
  };

  const visiveis = itens.filter((a) => verResolvidos || !a.resolvido);

  return (
    <div className="card" style={{ padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
            <SearchCheck size={17} color="#b91c1c" /> Erros encontrados nas conversas do Léo ({abertas} em aberto)
          </h3>
          <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            A sentinela lê as conversas a cada 30 min. Cada caso vira teste no banco de perguntas reais antes de ser marcado como resolvido.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <label style={{ fontSize: 12.5, display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={verResolvidos} onChange={(e) => setVerResolvidos(e.target.checked)} /> Mostrar resolvidos
          </label>
          <button type="button" className="btn btn-secondary" onClick={carregar} style={{ fontSize: 12.5 }}>
            <RefreshCw size={13} /> Atualizar
          </button>
        </div>
      </div>

      {visiveis.length === 0 ? (
        <div style={{ padding: 14, color: 'var(--text-muted)', fontSize: 13.5 }}>Nenhum erro em aberto. 👏</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 460, overflowY: 'auto' }}>
          {visiveis.map((a) => {
            const r = ROTULO[a.tipo] || { texto: a.tipo, cor: '#475569' };
            return (
              <div key={a.id} style={{ border: '1px solid var(--border, var(--dk-bd-e2e8f0, #e2e8f0))', borderRadius: 10, padding: 10, opacity: a.resolvido ? 0.6 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
                  <span>
                    <strong style={{ color: r.cor }}>{r.texto}</strong> · {a.cliente} (final {a.final.slice(-4)}) ·{' '}
                    {new Date(a.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '2px 8px' }} onClick={() => marcar(a, !a.resolvido)}>
                    {a.resolvido ? 'Reabrir' : 'Marcar resolvido'}
                  </button>
                </div>
                <div style={{ fontSize: 13, marginTop: 6 }}>
                  <div><strong>Cliente:</strong> {a.mensagemCliente}</div>
                  <div style={{ color: 'var(--text-muted)', whiteSpace: 'pre-line', maxHeight: 90, overflow: 'hidden' }}>
                    <strong>Léo:</strong> {a.respostaLeo}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
