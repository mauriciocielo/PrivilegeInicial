'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { confirmAsync } from '../ConfirmProvider';
import { parseValorBR } from '../../lib/valor-br';
import { useLogisticaDb } from '@/lib/useLogisticaDb';
import {
  formatarMoedaLogistica,
  formatarPlacaExibicao,
} from '@/lib/financas-pessoais-logistica-utils';

export default function Orcamentos() {
  const { dados, executarPost, excluirRegistro } = useLogisticaDb();
  const [veiculoId, setVeiculoId] = useState('');
  const [mes, setMes] = useState(() => new Date().toISOString().slice(0, 7));
  const [limite, setLimite] = useState('');

  const handleAddOrcamento = async (e: React.FormEvent) => {
    e.preventDefault();
    const vid = veiculoId || dados.veiculos[0]?.id || '';
    if (!vid) return toast.error('Cadastre um veículo primeiro!');
    const val = parseValorBR(limite);
    if (val <= 0) return toast.error('Informe o limite mensal.');
    try {
      await executarPost({
        acao: 'definir_orcamento',
        veiculoId: vid,
        mes,
        limiteGasto: val,
      });
      toast.success('Orçamento definido!');
      setLimite('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar orçamento.');
    }
  };

  return (
    <div className="page-container" style={{ padding: 20 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 16 }}>Orçamentos por Veículo</h1>

      <form onSubmit={handleAddOrcamento} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)} style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)' }}>
          <option value="">{dados.veiculos[0] ? `Padrão: ${formatarPlacaExibicao(dados.veiculos[0].placa)}` : 'Selecione um veículo'}</option>
          {dados.veiculos.map((v) => <option key={v.id} value={v.id}>{formatarPlacaExibicao(v.placa)} · {v.modelo}</option>)}
        </select>
        <input value={mes} onChange={(e) => setMes(e.target.value)} type="month" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)' }} />
        <input value={limite} onChange={(e) => setLimite(e.target.value)} placeholder="Limite mensal R$*" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', width: 160 }} />
        <button type="submit" className="btn btn-primary">+ Definir Orçamento</button>
      </form>

      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
        <table className="table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--border-light)', fontSize: 13.5, textTransform: 'uppercase' }}>
              <th style={{ padding: '12px 16px' }}>Mês</th>
              <th style={{ padding: '12px 16px' }}>Veículo</th>
              <th style={{ padding: '12px 16px' }}>Limite de Gasto</th>
              <th style={{ padding: '12px 16px' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {dados.orcamentos.map((o) => (
              <tr key={o.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                <td style={{ padding: '12px 16px' }}>{o.mes}</td>
                <td style={{ padding: '12px 16px', fontWeight: 600 }}>{formatarPlacaExibicao(dados.veiculos.find((v) => v.id === o.veiculoId)?.placa || 'N/A')}</td>
                <td style={{ padding: '12px 16px', fontWeight: 600 }}>
                  {formatarMoedaLogistica(o.limiteGasto)}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={async () => {
                      if (await confirmAsync('Excluir orçamento?')) await excluirRegistro('orcamento', o.id);
                    }}
                  >
                    Excluir
                  </button>
                </td>
              </tr>
            ))}
            {dados.orcamentos.length === 0 && (
              <tr><td colSpan={4} style={{ padding: 20, textAlign: 'center' }}>Nenhum orçamento definido.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
