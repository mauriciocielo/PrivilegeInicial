'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { confirmAsync } from '../ConfirmProvider';
import { parseValorBR } from '../../lib/valor-br';
import { useLogisticaDb } from '@/lib/useLogisticaDb';
import {
  CATEGORIAS_GASTO_LOGISTICA,
  formatarMoedaLogistica,
  formatarPlacaExibicao,
} from '@/lib/financas-pessoais-logistica-utils';

export default function Despesas() {
  const { dados, executarPost, excluirRegistro } = useLogisticaDb();
  const [veiculoId, setVeiculoId] = useState('');
  const [categoria, setCategoria] = useState('Combustível');
  const [valor, setValor] = useState('');
  const [litros, setLitros] = useState('');
  const [kmAtual, setKmAtual] = useState('');
  const [descricao, setDescricao] = useState('');

  const handleAddGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    const vid = veiculoId || dados.veiculos[0]?.id || '';
    if (!vid) return toast.error('Cadastre um veículo primeiro!');
    const val = parseValorBR(valor);
    if (val <= 0) return toast.error('Informe um valor maior que zero.');
    try {
      await executarPost({
        acao: 'lancar_gasto',
        veiculoId: vid,
        data: new Date().toISOString().split('T')[0],
        categoria,
        kmAtual: Number(kmAtual.replace(/\./g, '')) || 0,
        litros: parseValorBR(litros) || 0,
        valorTotal: val,
        descricao: descricao || categoria,
      });
      toast.success('Gasto lançado na frota!');
      setValor('');
      setLitros('');
      setKmAtual('');
      setDescricao('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao lançar gasto.');
    }
  };

  return (
    <div className="page-container" style={{ padding: 20 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 16 }}>Controle de Gastos da Frota</h1>

      <form onSubmit={handleAddGasto} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
        <select value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)} style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)' }}>
          <option value="">{dados.veiculos[0] ? `Padrão: ${formatarPlacaExibicao(dados.veiculos[0].placa)}` : 'Selecione um veículo'}</option>
          {dados.veiculos.map((v) => <option key={v.id} value={v.id}>{formatarPlacaExibicao(v.placa)} · {v.modelo}</option>)}
        </select>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)' }}>
          {CATEGORIAS_GASTO_LOGISTICA.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Valor R$*" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', width: 130 }} />
        <input value={litros} onChange={(e) => setLitros(e.target.value)} placeholder="Litros" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', width: 100 }} />
        <input value={kmAtual} onChange={(e) => setKmAtual(e.target.value)} placeholder="Km atual" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', width: 120 }} />
        <input value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Descrição" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', minWidth: 180 }} />
        <button type="submit" className="btn btn-primary">+ Lançar Gasto</button>
      </form>

      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
        <table className="table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--border-light)', fontSize: 13.5, textTransform: 'uppercase' }}>
              <th style={{ padding: '12px 16px' }}>Data</th>
              <th style={{ padding: '12px 16px' }}>Veículo</th>
              <th style={{ padding: '12px 16px' }}>Categoria</th>
              <th style={{ padding: '12px 16px' }}>Km / Litros</th>
              <th style={{ padding: '12px 16px' }}>Valor</th>
              <th style={{ padding: '12px 16px' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {dados.gastos.map((g) => (
              <tr key={g.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                <td style={{ padding: '12px 16px' }}>{g.data.split('-').reverse().join('/')}</td>
                <td style={{ padding: '12px 16px', fontWeight: 600 }}>{formatarPlacaExibicao(dados.veiculos.find((v) => v.id === g.veiculoId)?.placa || 'N/A')}</td>
                <td style={{ padding: '12px 16px' }}>{g.categoria}</td>
                <td style={{ padding: '12px 16px' }}>
                  {g.kmAtual > 0 ? `${g.kmAtual.toLocaleString('pt-BR')} km` : '—'}
                  {Number(g.litros || 0) > 0 ? ` · ${g.litros}L` : ''}
                </td>
                <td style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--red)' }}>
                  {formatarMoedaLogistica(g.valorTotal)}
                </td>
                <td style={{ padding: '12px 16px' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={async () => {
                      if (await confirmAsync('Excluir lançamento?')) await excluirRegistro('gasto', g.id);
                    }}
                  >
                    Excluir
                  </button>
                </td>
              </tr>
            ))}
            {dados.gastos.length === 0 && (
              <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center' }}>Nenhum gasto registrado.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
