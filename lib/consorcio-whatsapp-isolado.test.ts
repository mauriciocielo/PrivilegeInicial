/**
 * WhatsApp do consultor de consórcio (ownerId consorcio_<userId>): somente o consultor envia mensagens.
 * Caso real (21/12/2026): com a resposta automática desligada, a assistente ficava quieta, mas a mensagem
 * seguia para o Léo e para o atendimento do escritório, que respondiam pelo número do consultor
 * ("fora do escopo da contabilidade", "qual o segmento da sua empresa?" e o caixa do mês de quem escreveu).
 * Banco, WhatsApp e IA simulados; nomes e telefones inventados.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enviados: Array<{ destino: string; texto: string }> = [];
const presencas: string[] = [];
let respostaZoe: string | null = null;
const chamadosOutrosRobos: string[] = [];

vi.mock('./email-db', () => ({ getEmailDbPool: () => null }));
vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async () => 1),
    $queryRawUnsafe: vi.fn(async () => []),
  },
}));
vi.mock('./sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: vi.fn(async (destino: string, texto: string) => {
    enviados.push({ destino, texto });
    return { sent: true };
  }),
  sendBaileysPresence: vi.fn(async (destino: string) => {
    presencas.push(destino);
  }),
  listarSessoesBaileysAtivas: vi.fn(() => []),
}));
const zoeChamada: string[] = [];
const comprovantesRegistrados: string[] = [];
vi.mock('./consorcio-service', () => ({
  iaConsorcioRespondeAutomatico: () => false,
  registrarComprovanteSemResponderConsorcio: vi.fn(async (p: any) => {
    comprovantesRegistrados.push(p.texto);
  }),
  processarMensagemConsorcioWhatsApp: vi.fn(async (p: any) => {
    zoeChamada.push(p.texto);
    return respostaZoe;
  }),
  deveResponderAudioConsorcio: vi.fn(async () => false),
}));
// Robôs que não podem falar no número do consórcio
vi.mock('./leo-saida-cliente', () => ({
  tratarSaidaClienteWhatsApp: vi.fn(async () => {
    chamadosOutrosRobos.push('leo-saida');
    return false;
  }),
}));
vi.mock('./leo-compartilhamento', () => ({
  tratarComandoCompartilhar: vi.fn(async () => {
    chamadosOutrosRobos.push('leo-compartilhar');
    return null;
  }),
}));
vi.mock('./leo-lgpd', () => ({
  tratarTravaLgpdWhatsApp: vi.fn(async () => {
    chamadosOutrosRobos.push('leo-lgpd');
    return false;
  }),
}));
vi.mock('./financas-pessoais-clinica', () => ({
  tratarConfirmacaoConsultaClinicaPorTelefone: vi.fn(async () => {
    chamadosOutrosRobos.push('clinica');
    return false;
  }),
}));

const { processIncomingMessage } = await import('./whatsapp-service');

const OWNER = 'consorcio_u-joao-teste';
const msg = (over: Record<string, any> = {}) =>
  processIncomingMessage({
    ownerId: OWNER,
    chatId: `${OWNER}_chat_5546988887777`,
    phone: '5546988887777',
    name: 'Contato Fictício',
    text: 'Mor, pede pro pessoal adicionar todo mundo no grupo novo',
    remoteJid: '5546988887777@s.whatsapp.net',
    isGroup: false,
    ...over,
  });

beforeEach(() => {
  delete process.env.CONSORCIO_IA_RESPONDER;
  zoeChamada.length = 0;
  comprovantesRegistrados.length = 0;
  enviados.length = 0;
  presencas.length = 0;
  chamadosOutrosRobos.length = 0;
  respostaZoe = null;
});

describe('IA do consórcio desligada (padrão): só mensagens manuais', () => {
  it('ninguém responde, nem a assistente de consórcio, no privado e no grupo', async () => {
    respostaZoe = 'Oi! Aqui está o seu boleto.';
    for (const over of [
      { text: 'me manda o boleto' },
      { text: 'quanto gastei esse mês?' },
      { chatId: `${OWNER}_chat_120363000000555`, remoteJid: '120363000000555@g.us', isGroup: true, text: 'qual o vencimento?' },
    ]) {
      const r = await msg(over);
      expect(r.source).toBe('none');
    }
    expect(zoeChamada).toEqual([]);
    expect(enviados).toHaveLength(0);
    expect(presencas).toHaveLength(0);
    expect(chamadosOutrosRobos).toEqual([]);
  });

  it('ignora comprovantes no privado e no grupo, sem baixa ou resposta', async () => {
    const t = 'Comprovante de pagamento Pix. Valor R$ 980,50. Pagamento realizado com sucesso';
    const r = await msg({ chatId: `${OWNER}_chat_120363000000555`, remoteJid: '120363000000555@g.us', isGroup: true, text: t });
    expect(r.source).toBe('none');
    const privado = await msg({ text: t });
    expect(privado.source).toBe('none');
    expect(comprovantesRegistrados).toEqual([]);
    expect(enviados).toHaveLength(0);
  });
});

describe('Zoe removida: nada religa a resposta automática no número do consórcio', () => {
  beforeEach(() => {
    // Mesmo com a variável antiga ligada e a assistente "querendo" responder
    process.env.CONSORCIO_IA_RESPONDER = '1';
    respostaZoe = 'Olá! Aqui é a Zoe, assistente virtual do consultor.';
  });

  it('contato que não quer consórcio (caso real, dados trocados): ninguém responde, nem Zoe nem Léo', async () => {
    for (const text of [
      'Eu atuo na ademicon, não quero consórcio e não tenho desafio por que meu produto é bom',
      '😂😂😂😂',
    ]) {
      const r = await msg({ text });
      expect(r.source).toBe('none');
    }
    expect(zoeChamada).toEqual([]);
    expect(enviados).toHaveLength(0);
    expect(presencas).toHaveLength(0);
    expect(chamadosOutrosRobos).toEqual([]);
  });

  it('pergunta de dinheiro de quem é assinante do Léo também não cai no Léo pelo número do consultor', async () => {
    const r = await msg({ text: 'quanto gastei esse mês?' });
    expect(r.source).toBe('none');
    expect(enviados).toHaveLength(0);
    expect(chamadosOutrosRobos).toEqual([]);
  });

  it('grupo do cliente pedindo boleto: nenhuma resposta automática', async () => {
    const r = await msg({
      chatId: `${OWNER}_chat_120363000000555`,
      remoteJid: '120363000000555@g.us',
      isGroup: true,
      text: 'me manda o boleto',
    });
    expect(r.source).toBe('none');
    expect(zoeChamada).toEqual([]);
    expect(enviados).toHaveLength(0);
  });
});
