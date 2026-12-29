'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { TableSkeleton } from './ui';

const NfsePainel = dynamic(() => import('./NfsePainel'), {
  ssr: false,
  loading: () => (
    <div style={{ padding: 28 }}>
      <TableSkeleton rows={6} cols={6} />
    </div>
  ),
});

const NfseResumoContador = dynamic(() => import('./NfseResumoContador'), {
  ssr: false,
  loading: () => (
    <div style={{ padding: 28 }}>
      <TableSkeleton rows={8} cols={6} />
    </div>
  ),
});

export default function NfseUnificado({
  modoCliente = false,
  abaInicial = 'emissor',
}: {
  modoCliente?: boolean;
  abaInicial?: 'emissor' | 'resumo';
}) {
  const [modoConsolidado, setModoConsolidado] = useState(abaInicial === 'resumo');
  const [empresaCompartilhadaId, setEmpresaCompartilhadaId] = useState<string>('');
  const [abrirNovaNotaAuto, setAbrirNovaNotaAuto] = useState(false);

  return (
    <div style={{ padding: '14px clamp(8px, 2vw, 22px) 22px', background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))', minHeight: '100%' }}>
      {!modoConsolidado ? (
        <NfsePainel
          modoCliente={modoCliente}
          embutido
          empresaInicialId={empresaCompartilhadaId || undefined}
          onEmpresaChange={setEmpresaCompartilhadaId}
          onAbrirConsolidado={!modoCliente ? () => setModoConsolidado(true) : undefined}
          abrirNovaNotaAuto={abrirNovaNotaAuto}
          onConsumirAbrirNovaNota={() => setAbrirNovaNotaAuto(false)}
        />
      ) : (
        <NfseResumoContador
          embutido
          empresaInicialId={empresaCompartilhadaId || 'todas'}
          onEmpresaChange={(id) => setEmpresaCompartilhadaId(id === 'todas' ? '' : id)}
          onIrParaEmissor={() => setModoConsolidado(false)}
          onNovaNota={(empId) => {
            if (empId && empId !== 'todas') setEmpresaCompartilhadaId(empId);
            setAbrirNovaNotaAuto(true);
            setModoConsolidado(false);
          }}
        />
      )}
    </div>
  );
}
