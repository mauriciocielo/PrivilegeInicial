import { createContext, type MutableRefObject } from 'react';

export const ConectarConsorcio = createContext<(() => void) | null>(null);
export const ConsorcioRascunho = createContext<MutableRefObject<{chatId: string; texto: string} | null> | null>(null);
