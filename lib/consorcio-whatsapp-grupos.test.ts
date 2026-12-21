/**
 * Tela do WhatsApp do consórcio: mostra só os grupos dos clientes (decisão de 21/12/2026).
 * Banco simulado; nomes inventados.
 */
import { describe, expect, it, vi } from 'vitest';

const consultas: Array<{ sql: string; params: any[] }> = [];
const linhas = [
  { id: 'c1', phone: '120363000000111', name: '👥 Cliente Fictício - Grupo 1234', remote_jid: '120363000000111@g.us' },
  { id: 'c2', phone: '5546988887777', name: 'Contato Fictício', remote_jid: '5546988887777@s.whatsapp.net' },
];
const pool = {
  query: vi.fn(async (sql: string, params: any[] = []) => {
    consultas.push({ sql, params });
    if (/FROM whatsapp_chats/i.test(sql)) {
      const soGrupos = /remote_jid, ''\) LIKE '%@g\.us'/.test(sql);
      return { rows: soGrupos ? linhas.filter((l) => l.remote_jid.endsWith('@g.us')) : linhas };
    }
    return { rows: [] };
  }),
};
vi.mock('./email-db', () => ({ getEmailDbPool: () => pool }));
vi.mock('./baileys-manager', () => ({
  ensureBaileysConnected: vi.fn(async () => null),
  sendBaileysLiveMessage: vi.fn(async () => ({ sent: true })),
  listarSessoesBaileysAtivas: vi.fn(() => []),
}));
vi.mock('./sentry-helper', () => ({ captureError: vi.fn() }));

const { listChats } = await import('./whatsapp-service');

describe('Lista de conversas do WhatsApp do consórcio', () => {
  it('número do consórcio: só grupos, conversa privada não aparece', async () => {
    const chats = await listChats(undefined, undefined, 'consorcio_u-joao-teste');
    expect(chats.map((c) => c.name)).toEqual(['👥 Cliente Fictício - Grupo 1234']);
    expect(chats.every((c) => c.is_group)).toBe(true);
  });

  it('outros números continuam mostrando tudo', async () => {
    const chats = await listChats(undefined, undefined, 'default');
    expect(chats).toHaveLength(2);
    expect(chats.find((c) => c.id === 'c2')?.is_group).toBe(false);
  });
});
