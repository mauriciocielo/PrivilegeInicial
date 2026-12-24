'use client';

import { useLogisticaDb } from '@/lib/useLogisticaDb';
import { formatarMoedaLogistica } from '@/lib/financas-pessoais-logistica-utils';

export default function DashboardFrota() {
  const { dados, carregando } = useLogisticaDb();
  const r = dados.resumo;

  return (
    <div className="page-container" style={{ padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>Dashboard de Frota</h1>
        {carregando && <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Sincronizando...</span>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 16, marginBottom: 24 }}>
        <div style={{ padding: 20, background: 'var(--bg-card)', borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Receitas de Fretes</div>
          <div style={{ fontSize: 23, fontWeight: 700, color: 'var(--green)' }}>
            {formatarMoedaLogistica(r.totalReceitas)}
          </div>
        </div>
        <div style={{ padding: 20, background: 'var(--bg-card)', borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Total Gasto (Geral)</div>
          <div style={{ fontSize: 23, fontWeight: 700, color: 'var(--red)' }}>
            {formatarMoedaLogistica(r.totalGastos)}
          </div>
        </div>
        <div style={{ padding: 20, background: 'var(--bg-card)', borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Combustível / Manut.</div>
          <div style={{ fontSize: 17, fontWeight: 700 }}>
            {formatarMoedaLogistica(r.totalCombustivel)} / {formatarMoedaLogistica(r.totalManutencao)}
          </div>
        </div>
        <div style={{ padding: 20, background: 'var(--bg-card)', borderRadius: 8, border: '1px solid var(--border)' }}>
          <div style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Veículos / Consumo</div>
          <div style={{ fontSize: 23, fontWeight: 700 }}>
            {r.veiculosAtivos}{' '}
            <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)' }}>
              ({r.consumoMedioGeralKmL > 0 ? `${r.consumoMedioGeralKmL.toFixed(2)} km/L` : 'sem média'})
            </span>
          </div>
        </div>
      </div>

      {r.cnhsAlerta.length > 0 && (
        <div style={{ marginBottom: 20, padding: 14, borderRadius: 8, background: 'var(--dk-bg-fef2f2, #fef2f2)', border: '1px solid var(--dk-bd-fecaca, #fecaca)', color: 'var(--dk-tx-991b1b, #991b1b)', fontSize: 14 }}>
          <strong>Alerta CNH ({r.cnhsAlerta.length}):</strong>{' '}
          {r.cnhsAlerta.map((c) => `${c.nome} (${c.vencimentoCnh})`).join(' · ')}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 20 }}>
        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>Resultado & Consumo por Veículo</h3>
          {r.porVeiculo.slice(0, 6).map((v) => (
            <div key={v.veiculoId} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <span style={{ fontWeight: 600 }}>{v.placa}</span> {v.modelo ? `(${v.modelo})` : ''}
                {v.consumoMedioKmPorLitro > 0 && (
                  <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginLeft: 8 }}>
                    {v.consumoMedioKmPorLitro.toFixed(2)} km/L
                  </span>
                )}
              </div>
              <span style={{ fontWeight: 600 }}>{formatarMoedaLogistica(v.totalGastos)}</span>
            </div>
          ))}
          {r.porVeiculo.length === 0 && <div style={{ color: 'var(--text-muted)' }}>Sem veículos cadastrados.</div>}
        </div>

        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 16 }}>Alerta de Orçamento ({r.mesAtual})</h3>
          {r.porVeiculo
            .filter((v) => v.limiteMesAtual > 0)
            .map((v) => (
              <div key={v.veiculoId} style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, marginBottom: 4 }}>
                  <span>{v.placa}</span>
                  <span>
                    {formatarMoedaLogistica(v.gastosMesAtual)} / {formatarMoedaLogistica(v.limiteMesAtual)} ({v.pctOrcamento}%)
                  </span>
                </div>
                <div style={{ width: '100%', height: 8, background: 'var(--border)', borderRadius: 4, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(v.pctOrcamento, 100)}%`,
                      background: v.alertaOrcamento ? 'var(--red)' : 'var(--green)',
                      borderRadius: 4,
                    }}
                  />
                </div>
              </div>
            ))}
          {r.porVeiculo.every((v) => v.limiteMesAtual === 0) && (
            <div style={{ color: 'var(--text-muted)' }}>Nenhum orçamento definido para o mês atual.</div>
          )}
        </div>
      </div>
    </div>
  );
}
