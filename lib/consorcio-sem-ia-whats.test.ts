/**
 * Garante que nenhuma IA (nem Zoe, nem Léo, nem mensagem automática) responda no WhatsApp de Consórcios.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const envios: Array<{ destino: string; texto: string; ownerId?: string }> = [];

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async () => 1),
    $queryRawUnsafe: vi.fn(async () => []),
  },
}));

vi.mock('./email-db', () => ({
  getEmailDbPool: vi.fn(() => null),
}));

vi.mock('./baileys-manager', () => ({
  listarSessoesBaileysAtivas: vi.fn(() => [{ ownerId: 'consorcio_joao', connected: true }]),
  sendBaileysLiveMessage: vi.fn(async (destino: string, texto: string, _media?: any, ownerId?: string) => {
    envios.push({ destino, texto, ownerId });
    return { sent: true };
  }),
  sendBaileysPresence: vi.fn(async () => {}),
}));

const { processIncomingMessage } = await import('./whatsapp-service');
const { iaConsorcioRespondeAutomatico, executarFollowUpLeadsZoeConsorcio } = await import('./consorcio-service');

describe('Consórcios — nenhuma IA responde automaticamente no WhatsApp', () => {
  beforeEach(() => {
    envios.length = 0;
  });

  it('mantém iaConsorcioRespondeAutomatico sempre desligado (false)', () => {
    expect(iaConsorcioRespondeAutomatico()).toBe(false);
  });

  it('não responde saudação ("Opaa") no privado do WhatsApp de Consórcios (nem Zoe, nem Léo)', async () => {
    const res = await processIncomingMessage({
      chatId: 'consorcio_joao_chat_554699016003',
      phone: '554699016003',
      remoteJid: '554699016003@s.whatsapp.net',
      name: 'Contato Teste',
      text: 'Opaa',
      ownerId: 'consorcio_joao',
    });

    expect(res.source).toBe('none');
    expect(res.reply).toBeUndefined();
    expect(envios).toHaveLength(0);
  });

  it('não responde pergunta comercial/simulação no privado do WhatsApp de Consórcios', async () => {
    const res = await processIncomingMessage({
      chatId: 'consorcio_joao_chat_5546999990001',
      phone: '5546999990001',
      remoteJid: '5546999990001@s.whatsapp.net',
      name: 'Lead Teste',
      text: 'Oi, quero simular uma carta de consórcio de imóvel de 300 mil',
      ownerId: 'consorcio_joao',
    });

    expect(res.source).toBe('none');
    expect(res.reply).toBeUndefined();
    expect(envios).toHaveLength(0);
  });

  it('não responde mensagens em grupos do WhatsApp de Consórcios (mesmo com menção ou comprovante)', async () => {
    const resNormal = await processIncomingMessage({
      chatId: 'consorcio_joao_120363000000009@g.us',
      phone: '5546999990002',
      remoteJid: '120363000000009@g.us',
      name: 'Cliente Grupo',
      text: 'Bom dia, manda meu boleto',
      isGroup: true,
      ownerId: 'consorcio_joao',
    });
    expect(resNormal.source).toBe('none');
    expect(resNormal.reply).toBeUndefined();

    const resMencao = await processIncomingMessage({
      chatId: 'consorcio_joao_120363000000009@g.us',
      phone: '5546999990002',
      remoteJid: '120363000000009@g.us',
      name: 'Cliente Grupo',
      text: 'Me ajuda aqui com meu consórcio e 2ª via',
      isGroup: true,
      mentionedMe: true,
      ownerId: 'consorcio_joao',
    });
    expect(resMencao.source).toBe('none');
    expect(resMencao.reply).toBeUndefined();

    const resComprovante = await processIncomingMessage({
      chatId: 'consorcio_joao_120363000000009@g.us',
      phone: '5546999990002',
      remoteJid: '120363000000009@g.us',
      name: 'Cliente Grupo',
      text: 'Segue o comprovante do pagamento da cota 088 grupo 1045 valor R$ 2.450,50',
      isGroup: true,
      ownerId: 'consorcio_joao',
    });
    expect(resComprovante.source).toBe('none');
    expect(resComprovante.reply).toBeUndefined();

    expect(envios).toHaveLength(0);
  });

  it('bloqueia follow-up automático de IA na rotina do Consórcio', async () => {
    const res = await executarFollowUpLeadsZoeConsorcio('joao');
    expect(res).toEqual({ enviados: 0, pulados: 0 });
    expect(envios).toHaveLength(0);
  });
});
