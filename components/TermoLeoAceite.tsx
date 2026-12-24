'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

/**
 * LGPD no painel do Privilege Léo: enquanto o assinante não aceitar a versão vigente do
 * Termo de Uso e da Política de Privacidade, mostra um aviso que bloqueia o painel.
 * Também deixa o link do termo sempre à vista (canto da tela).
 */
export default function TermoLeoAceite() {
  const [precisaAceitar, setPrecisaAceitar] = useState(false);
  const [marcado, setMarcado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    fetch('/api/financas-pessoais/termo')
      .then((r) => r.json().catch(() => ({})))
      .then((d) => setPrecisaAceitar(Boolean(d?.assinante && !d?.aceito)))
      .catch(() => {});
  }, []);

  const aceitar = async () => {
    setSalvando(true);
    try {
      const res = await fetch('/api/financas-pessoais/termo', { method: 'POST' });
      if (!res.ok) throw new Error();
      setPrecisaAceitar(false);
      toast.success('Aceite registrado. Obrigado!');
    } catch {
      toast.error('Não foi possível registrar o aceite. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <>
      <a
        href="/financas-pessoais/termos"
        target="_blank"
        rel="noopener noreferrer"
        style={{
          position: 'fixed',
          left: 12,
          bottom: 12,
          zIndex: 40,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 10px',
          borderRadius: 999,
          background: 'var(--bg-card, var(--dk-bg-ffffff, #fff))',
          border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
          color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
          fontSize: 12,
          textDecoration: 'none',
          boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
        }}
      >
        <ShieldCheck size={13} /> Privacidade e termos
      </a>

      {precisaAceitar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-termo-leo"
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
              maxWidth: 520,
              background: 'var(--bg-card, var(--dk-bg-ffffff, #fff))',
              color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
              borderRadius: 16,
              padding: 24,
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--dk-tx-600000, #600000)', marginBottom: 8 }}>
              <ShieldCheck size={20} />
              <strong id="titulo-termo-leo" style={{ fontSize: 17 }}>
                Sua privacidade no Privilege Léo
              </strong>
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 12px 0' }}>
              Para cuidar das suas finanças, o Léo guarda seus gastos, contas e compromissos, transcreve seus áudios e lê
              fotos e PDFs que você manda, usando serviços de inteligência artificial e de voz (alguns com servidores fora
              do Brasil). Seus dados <strong>nunca</strong> são vendidos nem usados para propaganda, e você pode pedir para
              ver, corrigir, levar ou apagar tudo quando quiser.
            </p>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13.5, lineHeight: 1.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={marcado}
                onChange={(e) => setMarcado(e.target.checked)}
                style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
              />
              <span>
                Li e aceito o{' '}
                <a href="/financas-pessoais/termos" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--dk-tx-600000, #600000)', fontWeight: 700 }}>
                  Termo de Uso e a Política de Privacidade
                </a>
                .
              </span>
            </label>
            <button
              type="button"
              onClick={aceitar}
              disabled={!marcado || salvando}
              className="btn btn-primary"
              style={{
                marginTop: 16,
                width: '100%',
                background: '#600000',
                borderColor: '#600000',
                opacity: !marcado || salvando ? 0.55 : 1,
                cursor: !marcado || salvando ? 'not-allowed' : 'pointer',
              }}
            >
              {salvando ? 'Registrando...' : 'Aceitar e continuar'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
