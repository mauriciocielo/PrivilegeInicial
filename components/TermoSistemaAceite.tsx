'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

/**
 * LGPD no sistema: enquanto o usuário não aceitar a versão vigente dos Termos de Uso e da
 * Política de Privacidade, mostra um aviso que bloqueia o painel (uma vez por versão).
 * Clientes só do Privilege Léo não veem: eles têm o termo próprio (TermoLeoAceite).
 */
export default function TermoSistemaAceite() {
  const [precisa, setPrecisa] = useState(false);
  const [marcado, setMarcado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    fetch('/api/lgpd/termo')
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: any) => setPrecisa(Boolean(d?.precisa)))
      .catch(() => {});
  }, []);

  const aceitar = async () => {
    setSalvando(true);
    try {
      const res = await fetch('/api/lgpd/termo', { method: 'POST' });
      if (!res.ok) throw new Error();
      setPrecisa(false);
      toast.success('Aceite registrado. Obrigado!');
    } catch {
      toast.error('Não foi possível registrar o aceite. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  };

  if (!precisa) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-termo-sistema"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(20, 20, 19, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 540,
          background: 'var(--bg-card, var(--dk-bg-ffffff, #fff))',
          color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
          borderRadius: 16,
          padding: 24,
          boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginBottom: 8 }}>
          <ShieldCheck size={20} />
          <strong id="titulo-termo-sistema" style={{ fontSize: 17 }}>
            Privacidade e proteção de dados (LGPD)
          </strong>
        </div>
        <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 12px 0' }}>
          O sistema guarda dados financeiros, fiscais e cadastrais das empresas e de seus clientes e fornecedores. Eles são
          usados só para prestar o serviço contratado, ficam isolados por empresa e por escritório, e nunca são vendidos.
          Você pode exportar todos os dados de uma empresa quando quiser, e cada exportação fica registrada.
        </p>
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, lineHeight: 1.5, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={marcado}
            onChange={(e) => setMarcado(e.target.checked)}
            style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
          />
          <span>
            Li e aceito os{' '}
            <a href="/termos" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent, var(--dk-tx-600000, #600000))', fontWeight: 700 }}>
              Termos de Uso
            </a>{' '}
            e a{' '}
            <a href="/privacidade" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent, var(--dk-tx-600000, #600000))', fontWeight: 700 }}>
              Política de Privacidade
            </a>
            .
          </span>
        </label>
        <button
          type="button"
          onClick={aceitar}
          disabled={!marcado || salvando}
          className="btn btn-primary"
          style={{ marginTop: 16, width: '100%', opacity: !marcado || salvando ? 0.55 : 1, cursor: !marcado || salvando ? 'not-allowed' : 'pointer' }}
        >
          {salvando ? 'Registrando...' : 'Aceitar e continuar'}
        </button>
      </div>
    </div>
  );
}
