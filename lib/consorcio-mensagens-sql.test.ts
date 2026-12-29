import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const db = new PGlite();
const receipt = vi.fn(async () => {});
const outbound = vi.fn();
const gerarResposta = vi.fn();
vi.mock('./ai-provider', async importOriginal => ({
  ...await importOriginal<typeof import('./ai-provider')>(),
  generateText: gerarResposta,
}));
vi.mock('./email-db', () => ({
  getEmailDbPool: () => ({
    query: async (sql: string, args?: unknown[]) => {
      const r = await db.query(sql, args);
      return { ...r, rowCount: r.affectedRows ?? r.rows.length };
    },
  }),
}));
vi.mock('./prisma', () => ({ default: {} }));
vi.mock('./consorcio-service', () => ({ registrarComprovanteSemResponderConsorcio: receipt }));
vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: outbound, sendBaileysReaction: outbound, sendBaileysPresence: outbound,
}));
const { processIncomingMessage, ensureChatColumns, getWhatsAppConfig } = await import('./whatsapp-service');

beforeAll(async () => {
  await db.exec(`
    CREATE TABLE whatsapp_config (id text PRIMARY KEY);
    CREATE TABLE whatsapp_chats (id text PRIMARY KEY, phone text, name text, profile_pic text,
      remote_jid text, last_message text, last_message_time timestamptz, unread_count integer,
      bot_enabled boolean, crm_stage text, bot_paused_until timestamptz);
    CREATE TABLE whatsapp_messages (id text PRIMARY KEY, chat_id text REFERENCES whatsapp_chats(id),
      from_me boolean, sender_name text, text text, media_type text, media_url text, file_name text,
      wa_key jsonb, reactions jsonb, status text, timestamp timestamptz, sent_by text);
  `);
  await ensureChatColumns({ query: (sql: string) => db.query(sql) });
  await getWhatsAppConfig('consorcio_a');
}, 30000);
beforeEach(async () => {
  await db.exec('TRUNCATE whatsapp_messages, whatsapp_chats');
  vi.clearAllMocks();
});
afterAll(async () => { await db.close(); });

function receive(phone: string, id: string, ownerId = 'consorcio_a', group = false, text = 'Oi') {
  const remoteJid = phone + (group ? '@g.us' : '@s.whatsapp.net');
  return processIncomingMessage({
    ownerId, phone, chatId: ownerId + '_chat_' + phone, remoteJid, isGroup: group,
    mentionedMe: group, text, waKey: { id, remoteJid },
  });
}
async function counts() {
  return (await db.query<{ phone: string; unread_count: number }>('SELECT phone, unread_count FROM whatsapp_chats ORDER BY phone')).rows;
}

it.each([false, true])('conversa após envio do consultor permanece sem IA (grupo=%s)', async grupo => {
  const phone = grupo ? '120363000000777' : '5546900000077';
  const chat = 'consorcio_a_chat_' + phone;
  const mensagens = [
    'Olá, tem alguém aí?',
    '@Zoe, consegue mandar a segunda via do boleto?',
    'Qual o vencimento da minha cota?',
    'Comprovante de pagamento Pix. Valor R$ 820,00. Pagamento realizado com sucesso.',
    'Léo, quanto gastei este mês?',
    'Quero falar com o consultor. Pode me responder?',
  ];
  for (const [i, texto] of mensagens.entries()) {
    const resultado = await receive(phone, 'turno-' + i, 'consorcio_a', grupo, texto);
    expect(resultado.source).toBe('none');
    expect(resultado.reply).toBeUndefined();
    if (i === 0) {
      // Histórico de um envio humano em uma conversa antiga que tinha bot habilitado.
      await db.query('UPDATE whatsapp_chats SET bot_enabled = true WHERE id = $1', [chat]);
      await db.query(`INSERT INTO whatsapp_messages (id, chat_id, owner_id, from_me, text, sent_by, timestamp)
        VALUES ('manual', $1, 'consorcio_a', true, 'Segue o boleto deste mês.', 'consultor', NOW())`, [chat]);
    }
  }
  expect((await db.query('SELECT bot_enabled FROM whatsapp_chats WHERE id = $1', [chat])).rows)
    .toEqual([{ bot_enabled: false }]);
  expect((await db.query('SELECT id FROM whatsapp_messages WHERE NOT from_me')).rows).toHaveLength(mensagens.length);
  expect((await db.query('SELECT id FROM whatsapp_messages WHERE from_me')).rows).toEqual([{ id: 'manual' }]);
  expect(gerarResposta).not.toHaveBeenCalled();
  expect(outbound).not.toHaveBeenCalled();
  expect(receipt).not.toHaveBeenCalled();
});

it('processa uma vez 32 entregas simultaneas do mesmo evento', async () => {
  const phone = '5546900000001';
  const results = await Promise.all(Array.from({ length: 32 }, () => receive(phone, 'repetida')));
  expect(results.every(r => r.source === 'none' && !r.reply)).toBe(true);
  expect(outbound).not.toHaveBeenCalled();
  expect(await counts()).toEqual([{ phone, unread_count: 1 }]);
  expect((await db.query('SELECT id FROM whatsapp_messages')).rows).toHaveLength(1);
  expect(receipt).not.toHaveBeenCalled();
});

it('nao confunde o DDD 55 com o codigo nacional 55', async () => {
  await receive('5511900000002', 'a');
  await receive('5555900000002', 'b');
  expect(await counts()).toHaveLength(2);
});

it('nao redireciona mensagem privada para um grupo com final parecido', async () => {
  await receive('1203634600000003', 'a', 'consorcio_a', true);
  await receive('5546900000003', 'b');
  expect(await counts()).toHaveLength(2);
});

it('preserva textos iguais com IDs distintos e o mesmo ID em contas e grupos distintos', async () => {
  const ids = ['a', 'b', 'c', 'd'];
  await Promise.all(ids.flatMap(id => [
    receive('5546900000004', id),
    receive('5546900000004', id, 'consorcio_b'),
    receive('1203634600000004', id, 'consorcio_a', true),
  ]));
  expect((await db.query('SELECT id FROM whatsapp_messages')).rows).toHaveLength(12);
  expect(outbound).not.toHaveBeenCalled();
});

it('mantem encerrado um chamado que recebe de novo o evento antigo', async () => {
  const phone = '5546900000005';
  await receive(phone, 'original');
  await db.exec("UPDATE whatsapp_chats SET unread_count=0, ticket_status='encerrado'");
  expect((await receive(phone, 'original')).duplicate).toBe(true);
  const result = await db.query('SELECT unread_count, ticket_status FROM whatsapp_chats');
  expect(result.rows).toEqual([{ unread_count: 0, ticket_status: 'encerrado' }]);
});

it('preserva a conversa com e sem o nono digito no mesmo DDD', async () => {
  await receive('5546981234567', 'msg1');
  await receive('554681234567', 'msg2');
  expect(await counts()).toHaveLength(1);
  expect((await counts())[0].unread_count).toBe(2);
});

it('isola 1000 entregas em 10 contas com os mesmos grupos e IDs', async () => {
  const textos = ['Oi', 'quero falar com o atendente', 'quanto gastei?', 'comprovante', 'boleto', '@Zoe', 'ACEITO', 'agendar', '??', ''];
  for (let rodada = 0; rodada < 10; rodada++) {
    const results = await Promise.all(Array.from({ length: 100 }, (_, i) =>
      receive('1203634600000010', 'evento_' + (i % 10), 'consorcio_' + Math.floor(i / 10), true, textos[i % 10])
    ));
    expect(results.every(r => r.source === 'none' && !r.reply)).toBe(true);
    expect(results.filter(r => r.duplicate)).toHaveLength(rodada ? 100 : 0);
  }
  const rows = (await db.query<{ owner_id: string; total: number }>('SELECT owner_id, count(*)::int AS total FROM whatsapp_messages GROUP BY owner_id')).rows;
  expect(rows).toHaveLength(10);
  expect(rows.every(r => r.total === 10)).toBe(true);
  expect((await counts()).every(r => r.unread_count === 10)).toBe(true);
  expect(outbound).not.toHaveBeenCalled();
}, 30000);

it('rejeita tentativa de gravar no chat de outra carteira', async () => {
  const phone = '5546900000011';
  await receive(phone, 'a');
  const chatId = 'consorcio_a_chat_' + phone;
  await processIncomingMessage({ ownerId: 'consorcio_b', chatId, phone, text: 'mensagem de outra conta' });
  expect(await counts()).toEqual([{ phone, unread_count: 1 }]);
  expect((await db.query('SELECT owner_id, text FROM whatsapp_messages')).rows)
    .toEqual([{ owner_id: 'consorcio_a', text: 'Oi' }]);
  expect(outbound).not.toHaveBeenCalled();
});

it('mantem mensagens iguais sem chave de entrega e nao usa o texto para deduplicar', async () => {
  const phone = '5546900000012';
  await receive(phone, '');
  await receive(phone, '');
  expect(await counts()).toEqual([{ phone, unread_count: 2 }]);
  expect(outbound).not.toHaveBeenCalled();
});
