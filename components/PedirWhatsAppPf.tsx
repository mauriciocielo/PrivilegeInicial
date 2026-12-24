'use client';

import { useEffect, useState } from 'react';
import WhatsAppIcon from './WhatsAppIcon';
import { toast } from 'sonner';
import { store } from '../lib/store';

/**
 * Pede o WhatsApp ao cliente do Privilege Léo que ainda não tem número cadastrado
 * (ex.: entrou com "Continuar com Google"). Sem o número o Léo não consegue falar com ele.
 * Confere no servidor antes de abrir, para não depender de um usuário desatualizado no navegador.
 */
export default function PedirWhatsAppPf() {
  const [aberto, setAberto] = useState(false);
  const [phone, setPhone] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const user = store.getCurrentUser();
    const ehClienteLeo =
      user?.role === 'cliente' &&
      Array.isArray(user.allowedRoutes) &&
      user.allowedRoutes.some((r) => r.includes('financas-pessoais'));
    if (!ehClienteLeo) return;

    let cancelado = false;
    fetch('/api/financas-pessoais/perfil')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelado && d?.perfil && !String(d.perfil.phone || '').trim()) setAberto(true);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, []);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const res = await fetch('/api/financas-pessoais/perfil', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível salvar o WhatsApp.');
        return;
      }
      const user = store.getCurrentUser();
      if (user) store.setCurrentUser({ ...user, phone: d.phone });
      toast.success(
        d.whatsappEnviado
          ? 'Pronto! O Léo acabou de te mandar uma mensagem no WhatsApp.'
          : 'WhatsApp salvo! Já pode mandar seus gastos para o Léo.'
      );
      setAberto(false);
    } catch {
      toast.error('Erro de conexão. Tente novamente.');
    } finally {
      setSalvando(false);
    }
  };

  if (!aberto) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pedir-whats-titulo"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(20, 20, 19, 0.55)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <form
        onSubmit={salvar}
        style={{
          background: 'var(--dk-bg-ffffff, #fff)',
          borderRadius: 16,
          borderTop: '4px solid var(--accent, #600000)',
          width: '100%',
          maxWidth: 420,
          padding: '22px 20px',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <WhatsAppIcon size={22} />
          <h2 id="pedir-whats-titulo" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
            Qual é o seu WhatsApp?
          </h2>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
          O Léo funciona pelo WhatsApp: é por lá que você anota gastos, recebe lembretes das contas e guarda as notas do IRPF.
        </p>
        <input
          className="form-control"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          autoFocus
          placeholder="(46) 99999-0000"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          style={{ width: '100%', fontSize: 16, minHeight: 46, boxSizing: 'border-box', marginBottom: 12 }}
        />
        <button
          type="submit"
          className="btn"
          disabled={salvando}
          style={{
            width: '100%',
            minHeight: 46,
            justifyContent: 'center',
            background: 'var(--accent, #600000)',
            color: '#fff',
            border: 'none',
            borderRadius: 10,
            fontWeight: 700,
            fontSize: 15,
          }}
        >
          {salvando ? 'Salvando...' : 'Salvar e falar com o Léo'}
        </button>
        <button
          type="button"
          onClick={() => setAberto(false)}
          style={{
            width: '100%',
            marginTop: 8,
            background: 'none',
            border: 'none',
            color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))',
            fontSize: 13,
            cursor: 'pointer',
            padding: 8,
          }}
        >
          Agora não
        </button>
      </form>
    </div>
  );
}
