import { createContext, type MutableRefObject } from 'react';

export const ConsorcioRascunho = createContext<MutableRefObject<{chatId: string; texto: string} | null> | null>(null);
