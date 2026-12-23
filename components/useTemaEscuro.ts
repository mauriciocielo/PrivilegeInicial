import { useCallback, useEffect, useState } from 'react';

// Tema escuro das telas do portal (vale para o aparelho, não para a empresa).
// Chave nova: a antiga (cf_theme) era apagada quando o tema foi desligado.
const CHAVE = 'cf_tema_tela';
const EVENTO = 'cfTemaChange';

function lerTema(): boolean {
  try { return localStorage.getItem(CHAVE) === 'escuro'; } catch { return false; }
}

export function useTemaEscuro() {
  const [escuro, setEscuro] = useState(false);
  useEffect(() => {
    setEscuro(lerTema());
    const ouvir = () => setEscuro(lerTema());
    window.addEventListener(EVENTO, ouvir);
    window.addEventListener('storage', ouvir);
    return () => {
      window.removeEventListener(EVENTO, ouvir);
      window.removeEventListener('storage', ouvir);
    };
  }, []);
  const alternar = useCallback(() => {
    const proximo = !lerTema();
    try { localStorage.setItem(CHAVE, proximo ? 'escuro' : 'claro'); } catch { /* navegação privada */ }
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  return { escuro, alternar };
}

// Aplica o tema na página enquanto o portal estiver aberto; ao sair, volta ao claro
// (o site público e o login não têm tema escuro).
export function useAplicarTemaEscuro(escuro: boolean) {
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-theme', escuro ? 'dark' : 'light');
    html.style.colorScheme = escuro ? 'dark' : 'light';
    return () => {
      html.setAttribute('data-theme', 'light');
      html.style.colorScheme = '';
    };
  }, [escuro]);
}
