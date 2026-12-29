/**
 * Garante que nenhuma IA (nem Zoe, nem Léo, nem mensagem automática) responda no WhatsApp de Consórcios.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const envios: Array<{ destino: string; texto: string; ownerId?: string }> = [];

vi.mock('./voice-assistant', async importOriginal => ({
  ...await importOriginal<typeof import('./voice-assistant')>(),
  transcribeWhatsAppAudio: vi.fn(async () => 'transcricao'),
}));
vi.mock('./whatsapp-premium-plus', () => ({ analisarImagemWhatsApp: vi.fn(async () => 'imagem') }));
vi.mock('./financas-pessoais-fatura', () => ({ extrairTextoPdfServidor: vi.fn(async () => 'pdf') }));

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

describe('Isolamento da linha do consultor', () => {
  const chatId = 'consorcio_teste_chat_5546000000000';
  const ownerId = 'consorcio_teste';

  it.each(['bot', 'consultor'] as const)('recusa envio interno sem iniciativa manual (%s)', async sentBy => {
    const { sendMessage } = await import('./whatsapp-service');
    envios.length = 0;
    await expect(sendMessage({ chatId, ownerId, sentBy, text: 'teste' })).rejects.toThrow(/manual/);
    expect(envios).toHaveLength(0);
  });

  it('recusa outra conta mesmo com envio manual', async () => {
    const { sendMessage } = await import('./whatsapp-service');
    const mensagem = { chatId, ownerId: 'consorcio_outro', sentBy: 'consultor' as const, text: 'teste', manual: true };
    envios.length = 0;
    await expect(sendMessage(mensagem)).rejects.toThrow(/conta/);
    expect(envios).toHaveLength(0);
  });

  it('mantem envio manual pelo proprio consultor', async () => {
    const { sendMessage } = await import('./whatsapp-service');
    const mensagem = { chatId, ownerId, sentBy: 'consultor' as const, text: 'teste', manual: true };
    envios.length = 0;
    await expect(sendMessage(mensagem)).rejects.toThrow(/manual/);
    await sendMessage({ ...mensagem, painelConsorcio: ownerId });
    expect(envios).toEqual([{ destino: chatId, texto: 'teste', ownerId }]);
  });
});

describe('Conta dedicada e anexos', () => {
  it('mantem a linha da carteira mesmo com cabecalho ausente ou de outro modulo', async () => {
    const { extractWhatsAppScopeFromRoutes } = await import('./session');
    const { resolveWhatsAppOwnerId } = await import('./whatsapp-owner');
    const whatsappScope = extractWhatsAppScopeFromRoutes(['somente-consorcio', '/consultor/whatsapp'], 'consultor');
    for (const scope of ['', 'linha1', 'linha2', 'clinica', 'pessoal', 'consorcio_outro']) {
      const req = new Request('http://localhost/api/whatsapp/chats?ownerId=' + scope);
      expect(resolveWhatsAppOwnerId(req, { userId: 'teste', role: 'consultor', whatsappScope })).toBe('consorcio_teste');
    }
  });

  it('nao interpreta audios, fotos ou PDFs da carteira', async () => {
    const { transcribeWhatsAppAudio } = await import('./voice-assistant');
    const { analisarImagemWhatsApp } = await import('./whatsapp-premium-plus');
    const { extrairTextoPdfServidor } = await import('./financas-pessoais-fatura');
    for (const mediaType of ['image', 'audio', 'document'] as const) {
      const mime = mediaType === 'document' ? 'application/pdf' : mediaType + '/teste';
      const res = await processIncomingMessage({
        ownerId: 'consorcio_teste', chatId: 'consorcio_teste_chat_5546000000000',
        phone: '5546000000000', name: 'Teste', text: '', mediaType, mediaUrl: 'data:' + mime + ';base64,AA==',
      });
      expect(res).toEqual({ source: 'none' });
    }
    expect(transcribeWhatsAppAudio).not.toHaveBeenCalled();
    expect(analisarImagemWhatsApp).not.toHaveBeenCalled();
    expect(extrairTextoPdfServidor).not.toHaveBeenCalled();
  });

  it('recusa o bot mesmo com a marca manual', async () => {
    const { sendMessage } = await import('./whatsapp-service');
    await expect(sendMessage({ ownerId: 'consorcio_teste', chatId: 'consorcio_teste_chat_5546000000000',
      text: 'teste', sentBy: 'bot', manual: true })).rejects.toThrow(/manual/);
  });
});

describe('Historico e follow-up', () => {
  it('registra grupo, menção e privado sem ativar o bot mesmo com configuração antiga ligada', async () => {
    const { getEmailDbPool } = await import('./email-db');
    const salvas: unknown[][] = [];
    const query = vi.fn(async (sql: string, args: unknown[]) => {
      if (sql.includes('WITH recebida AS')) salvas.push(args);
      return { rowCount: 1, rows: sql.includes('SELECT * FROM whatsapp_config')
        ? [{ bot_enabled: true, off_hours_message: 'Fora do horário', status: 'conectado' }] : [] };
    });
    vi.mocked(getEmailDbPool).mockReturnValue({ query } as unknown as ReturnType<typeof getEmailDbPool>);
    envios.length = 0;
    try {
      for (const destino of ['120363000000001@g.us', '5511000000000@s.whatsapp.net', '11000000000000@lid']) {
        const phone = destino.split('@')[0];
        const ownerId = 'consorcio_teste';
        for (const [i, text] of ['Oi', '@consultor preciso do boleto', 'Quero falar com a IA', 'Comprovante pago', '/ajuda', ''].entries()) {
          const res = await processIncomingMessage({
            chatId: ownerId + '_chat_' + phone, ownerId, phone, text, remoteJid: destino,
            isGroup: destino.endsWith('@g.us'), mentionedMe: i === 1, waKey: { id: 'evento-' + i, remoteJid: destino },
            mediaType: i === 5 ? 'audio' : 'text', mediaUrl: i === 5 ? 'data:audio/ogg;base64,AA==' : undefined,
          });
          expect(res).toEqual({ source: 'none' });
        }
      }
      expect(salvas).toHaveLength(18);
      for (const args of salvas) {
        expect(args[1]).toBe('consorcio_teste');
        expect(args.slice(8, 10)).toEqual([false, true]);
      }
      expect(envios).toHaveLength(0);
    } finally {
      vi.mocked(getEmailDbPool).mockReturnValue(null);
    }
  });

  it('nao despacha nem marca como enviado um retorno antigo agendado', async () => {
    const { checkAndDispatchDueFollowups } = await import('./whatsapp-service');
    const query = vi.fn(async (sql: string) => ({
      rows: sql.includes('SELECT id, COALESCE(owner_id') ? [{
        id: 'consorcio_teste_chat_5546000000000', owner_id: 'consorcio_teste', followup_message: 'texto agendado',
      }] : [],
    }));
    envios.length = 0;
    await checkAndDispatchDueFollowups({ query });
    expect(query.mock.calls.some(([sql]) => sql.includes('followup_auto_send = TRUE'))).toBe(true);
    expect(query.mock.calls.some(([sql]) => sql.includes("followup_status = 'enviado'"))).toBe(false);
    expect(envios).toHaveLength(0);
  });

  it('limita leitura e marcacao de lidas ao mesmo dono', async () => {
    const { getChatMessages } = await import('./whatsapp-service');
    const { getEmailDbPool } = await import('./email-db');
    const query = vi.fn(async (_sql: string, _args: unknown[]) => ({ rows: [] }));
    vi.mocked(getEmailDbPool).mockReturnValueOnce({ query } as unknown as ReturnType<typeof getEmailDbPool>);
    await getChatMessages('consorcio_teste_chat_5546000000000', 40, 'consorcio_teste');
    expect(query).toHaveBeenCalledTimes(2);
    for (const [sql, args] of query.mock.calls) {
      expect(sql).toContain("COALESCE(owner_id, 'default')");
      expect(args.at(-1)).toBe('consorcio_teste');
    }
  });
});

it('nao permite que o WhatsApp pessoal aprenda o estilo da carteira', async () => {
  const { aprenderPerfilEstiloDoHistorico } = await import('./whats-pessoal-perfil');
  const res = await aprenderPerfilEstiloDoHistorico('consorcio_teste');
  expect(res).toMatchObject({ ok: false, mensagensAnalisadas: 0, motivo: 'Conta fora do WhatsApp pessoal.' });
});
