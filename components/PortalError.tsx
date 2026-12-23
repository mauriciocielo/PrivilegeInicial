'use client';

import { RefreshCw } from 'lucide-react';

export default function PortalError({ error, unstable_retry }: {
  error: Error & { digest?: string }; unstable_retry: () => void;
}) {
  return (
    <section className="page-body" role="alert">
      <div className="card" style={{ maxWidth: 560, margin: '8vh auto' }}>
        <h1 className="page-title">Não foi possível exibir esta tela</h1>
        <p className="page-subtitle">Confira a conexão e tente novamente. Se você estava salvando uma operação, confira o histórico antes de repeti-la.</p>
        {error.digest && <p>Referência para o suporte · {error.digest}</p>}
        <button type="button" className="btn btn-primary" onClick={() => unstable_retry()}>
          <RefreshCw size={16}/> Tentar novamente
        </button>
      </div>
    </section>
  );
}
