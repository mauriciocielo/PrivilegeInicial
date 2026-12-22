'use client';
import { useState, useEffect, useRef } from 'react';

export interface ConfirmOptions {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ConfirmState {
  message: string;
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

type ShowConfirmFn = (message: string, options?: ConfirmOptions) => Promise<boolean>;
let showConfirmImpl: ShowConfirmFn | null = null;

/**
 * Substitui o `window.confirm()` nativo por um modal consistente com o resto
 * da UI, sem travar a thread — use com `await`. Se o provider ainda não
 * montou (ex: chamada muito cedo no boot), cai de volta no confirm nativo.
 */
export function confirmAsync(message: string, options?: ConfirmOptions): Promise<boolean> {
  if (!showConfirmImpl) {
    return Promise.resolve(typeof window !== 'undefined' ? window.confirm(message) : false);
  }
  return showConfirmImpl(message, options);
}

export default function ConfirmProvider() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<ConfirmState | null>(null);

  useEffect(() => {
    showConfirmImpl = (message, options = {}) => {
      return new Promise<boolean>((resolve) => {
        setState({ message, options, resolve });
      });
    };
    return () => { showConfirmImpl = null; };
  }, []);

  useEffect(() => {
    if (state) dialog.current?.showModal();
  }, [state]);

  const handle = async (result: boolean) => {
    const el = dialog.current;
    if (!el || el.dataset.closing || !state) return;
    el.dataset.closing = 'true';
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && el.animate) {
      await el.animate([{ opacity: 1 }, { opacity: 0, translate: '0 5px' }], { duration: 125, easing: 'ease-in' }).finished.catch(() => {});
    }
    el.close();
    setState(null);
    state.resolve(result);
  };

  if (!state) return null;

  return (
    <dialog ref={dialog} className="modal portal-confirm" aria-labelledby="portal-confirm-title"
      aria-describedby="portal-confirm-message" onCancel={e => { e.preventDefault(); void handle(false); }}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) void handle(false);
      }}>
        <div className="modal-header">
          <h2 id="portal-confirm-title">{state.options.title || 'Confirmar ação'}</h2>
        </div>
        <div className="modal-body">
          <p id="portal-confirm-message" style={{ margin: 0, fontSize: 15.5, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
            {state.message}
          </p>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" autoFocus={!!state.options.danger} onClick={() => handle(false)}>
            {state.options.cancelText || 'Cancelar'}
          </button>
          <button
            className={`btn ${state.options.danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => handle(true)}
            autoFocus={!state.options.danger}
          >
            {state.options.confirmText || 'Confirmar'}
          </button>
        </div>
    </dialog>
  );
}
