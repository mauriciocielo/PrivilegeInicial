'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { confirmAsync } from '../ConfirmProvider';
import { useLogisticaDb } from '@/lib/useLogisticaDb';
import { formatarPlacaExibicao } from '@/lib/financas-pessoais-logistica-utils';

export default function Veiculos() {
  const { dados, executarPost, excluirRegistro } = useLogisticaDb();
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [ano, setAno] = useState(String(new Date().getFullYear()));
  const [nomeMot, setNomeMot] = useState('');
  const [telMot, setTelMot] = useState('');
  const [cnhMot, setCnhMot] = useState('');
  const [vencCnh, setVencCnh] = useState('');

  const handleAddVeiculo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placa.trim()) return toast.error('Informe a placa do veículo.');
    try {
      await executarPost({ acao: 'criar_veiculo', placa, modelo, ano: Number(ano) || 2024 });
      toast.success('Veículo salvo no banco!');
      setPlaca('');
      setModelo('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar veículo.');
    }
  };

  const handleAddMotorista = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeMot.trim()) return toast.error('Informe o nome do motorista.');
    try {
      await executarPost({ acao: 'criar_motorista', nome: nomeMot, telefone: telMot, cnh: cnhMot, vencimentoCnh: vencCnh });
      toast.success('Motorista autorizado no WhatsApp!');
      setNomeMot('');
      setTelMot('');
      setCnhMot('');
      setVencCnh('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar motorista.');
    }
  };

  return (
    <div className="page-container" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 14 }}>Veículos e Motoristas (Sincronizado WhatsApp)</h1>

        <form onSubmit={handleAddVeiculo} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
          <input value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="Placa (ABC-1234)*" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', minWidth: 150 }} />
          <input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Modelo (ex.: Scania R450)" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', minWidth: 210 }} />
          <input value={ano} onChange={(e) => setAno(e.target.value)} placeholder="Ano" type="number" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', width: 100 }} />
          <button type="submit" className="btn btn-primary">+ Novo Veículo</button>
        </form>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
          <table className="table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--border-light)', fontSize: 13.5, textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 16px' }}>Placa</th>
                <th style={{ padding: '12px 16px' }}>Modelo</th>
                <th style={{ padding: '12px 16px' }}>Km Atual</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {dados.veiculos.map((v) => (
                <tr key={v.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '12px 16px', fontWeight: 600 }}>{formatarPlacaExibicao(v.placa)}</td>
                  <td style={{ padding: '12px 16px' }}>{v.modelo || '—'}</td>
                  <td style={{ padding: '12px 16px' }}>{v.kmAtual ? `${v.kmAtual.toLocaleString('pt-BR')} km` : '—'}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <span style={{ padding: '4px 8px', borderRadius: 4, background: v.status === 'ativo' ? 'var(--green-bg)' : 'var(--red-bg)', color: v.status === 'ativo' ? 'var(--green)' : 'var(--red)', fontSize: 13 }}>
                      {v.status.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={async () => {
                        if (await confirmAsync('Excluir veículo?')) await excluirRegistro('veiculo', v.id);
                      }}
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
              {dados.veiculos.length === 0 && (
                <tr><td colSpan={5} style={{ padding: 20, textAlign: 'center' }}>Nenhum veículo cadastrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 10 }}>Motoristas Autorizados no WhatsApp</h2>
        <form onSubmit={handleAddMotorista} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          <input value={nomeMot} onChange={(e) => setNomeMot(e.target.value)} placeholder="Nome completo*" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', minWidth: 190 }} />
          <input value={telMot} onChange={(e) => setTelMot(e.target.value)} placeholder="WhatsApp (46999998888)" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', minWidth: 165 }} />
          <input value={cnhMot} onChange={(e) => setCnhMot(e.target.value)} placeholder="CNH" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)', minWidth: 120 }} />
          <input value={vencCnh} onChange={(e) => setVencCnh(e.target.value)} type="date" style={{ padding: 9, borderRadius: 6, border: '1px solid var(--border)' }} />
          <button type="submit" className="btn btn-primary">+ Autorizar Motorista</button>
        </form>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
          <table className="table" style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--border-light)', fontSize: 13.5, textTransform: 'uppercase' }}>
                <th style={{ padding: '12px 16px' }}>Motorista</th>
                <th style={{ padding: '12px 16px' }}>WhatsApp</th>
                <th style={{ padding: '12px 16px' }}>CNH / Vencimento</th>
                <th style={{ padding: '12px 16px' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {dados.motoristas.map((m) => (
                <tr key={m.id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                  <td style={{ padding: '12px 16px', fontWeight: 600 }}>{m.nome}</td>
                  <td style={{ padding: '12px 16px' }}>{m.telefone || '—'}</td>
                  <td style={{ padding: '12px 16px' }}>{m.cnh || '—'} {m.vencimentoCnh ? `(vence ${m.vencimentoCnh})` : ''}</td>
                  <td style={{ padding: '12px 16px' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={async () => {
                        if (await confirmAsync('Excluir motorista?')) await excluirRegistro('motorista', m.id);
                      }}
                    >
                      Excluir
                    </button>
                  </td>
                </tr>
              ))}
              {dados.motoristas.length === 0 && (
                <tr><td colSpan={4} style={{ padding: 20, textAlign: 'center' }}>Nenhum motorista cadastrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
