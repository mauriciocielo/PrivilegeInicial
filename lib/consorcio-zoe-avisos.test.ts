/**
 * Consórcios: lembrete de vencimento do boleto, comprovante de lance e respostas da assistente.
 * WhatsApp e banco simulados. Nomes, documentos e valores inventados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoletoConsorcioItem, ClienteConsorcioItem, CotaConsorcioItem } from './consorcio-utils';

const envios: Array<{ destino: string; texto: string }> = [];
const comandos: Array<{ sql: string; args: any[] }> = [];

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async (sql: string, ...args: any[]) => {
      comandos.push({ sql, args });
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async () => []),
  },
}));
vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: vi.fn(async (destino: string, texto: string) => {
    envios.push({ destino, texto });
    return { sent: true };
  }),
}));

const { selecionarBoletosParaAvisoVencimento, montarMensagemAvisoVencimento, dataLimitePagamentoBoleto } = await import('./consorcio-utils');
const { classificarComandoConsultorZoe } = await import('./consorcio-rotina');
const { detectarComprovantePagamentoConsorcio } = await import('./consorcio-carteira-pro');
const { responderClienteConsorcio, tratarComprovanteConsorcio } = await import('./consorcio-service');

const GRUPO = '120363000000009@g.us';
const LINHA = '23793.38128 60000.000003 00000.000400 1 84340000123456';

const boleto = (over: Partial<any> = {}) => ({
  id: 'b1',
  clienteId: 'cli-1',
  clienteNome: 'Helena Moraes Duarte',
  grupo: '3300',
  cota: '45',
  valor: 980.5,
  vencimento: '2027-01-12', // terça
  linhaDigitavel: LINHA,
  pixCopiaCola: '',
  destinoJid: GRUPO,
  statusEnvio: 'enviado',
  pagoEm: null,
  ...over,
});

describe('Lembrete de vencimento do boleto', () => {
  it('véspera pega o boleto que vence amanhã; dia e 17h pegam o que vence hoje', () => {
    const lista = [boleto(), boleto({ id: 'b2', cota: '46', vencimento: '2027-01-11', linhaDigitavel: '' })];
    expect(selecionarBoletosParaAvisoVencimento(lista, '2027-01-11', 'vespera')[0].boletos.map((b) => b.id)).toEqual(['b1']);
    expect(selecionarBoletosParaAvisoVencimento(lista, '2027-01-11', 'dia')[0].boletos.map((b) => b.id)).toEqual(['b2']);
    expect(selecionarBoletosParaAvisoVencimento(lista, '2027-01-12', 'dia_17h')[0].boletos.map((b) => b.id)).toEqual(['b1']);
  });

  it('não lembra boleto pago, não enviado, sem destino ou repetido; junta as cotas do mesmo grupo', () => {
    const lista = [
      boleto(),
      boleto({ id: 'b-reenvio' }), // mesmo boleto mandado de novo
      boleto({ id: 'b-pago', cota: '47', linhaDigitavel: '1'.repeat(47), pagoEm: '2027-01-08' }),
      boleto({ id: 'b-erro', cota: '48', linhaDigitavel: '2'.repeat(47), statusEnvio: 'erro' }),
      boleto({ id: 'b-sem-destino', cota: '49', linhaDigitavel: '3'.repeat(47), destinoJid: '' }),
      boleto({ id: 'b-outra-cota', cota: '50', linhaDigitavel: '4'.repeat(47) }),
    ];
    const grupos = selecionarBoletosParaAvisoVencimento(lista, '2027-01-12', 'dia');
    expect(grupos).toHaveLength(1);
    expect(grupos[0].boletos.map((b) => b.id)).toEqual(['b1', 'b-outra-cota']);
  });

  it('mensagens: amanhã / hoje / último aviso, com o código para pagar e sem palavras de casal', () => {
    const base = { clienteNome: 'Helena Moraes Duarte', boletos: [boleto()], assinatura: 'Zoe, assistente virtual do consultor Paulo' };
    const v = montarMensagemAvisoVencimento({ ...base, etapa: 'vespera' });
    const d = montarMensagemAvisoVencimento({ ...base, etapa: 'dia' });
    const t = montarMensagemAvisoVencimento({ ...base, etapa: 'dia_17h' });
    expect(v).toContain('*amanhã* (terça, 12/01/2027)');
    expect(d).toContain('*hoje* (12/01/2027)');
    expect(t).toContain('Último lembrete do dia');
    for (const m of [v, d, t]) {
      expect(m).toContain('Oi, Helena!');
      expect(m).toContain(LINHA);
      expect(m).toContain('mandar o comprovante');
      expect(m).not.toMatch(/\b(amor|querida|linda|meu bem)\b/i);
    }
  });

  it('vence no sábado: avisa na sexta que dá para pagar até segunda; o aviso do dia vai na segunda', () => {
    const sab = [boleto({ vencimento: '2027-01-09' })];
    const sexta = selecionarBoletosParaAvisoVencimento(sab, '2027-01-08', 'vespera');
    expect(sexta).toHaveLength(1);
    expect(montarMensagemAvisoVencimento({ etapa: 'vespera', clienteNome: 'Helena', boletos: sexta[0].boletos, assinatura: 'Zoe' })).toContain(
      'dá para pagar até segunda (11/01/2027) sem multa'
    );
    expect(selecionarBoletosParaAvisoVencimento(sab, '2027-01-09', 'dia')).toHaveLength(0); // sábado: nada
    const segunda = selecionarBoletosParaAvisoVencimento(sab, '2027-01-11', 'dia');
    expect(segunda).toHaveLength(1);
    expect(montarMensagemAvisoVencimento({ etapa: 'dia', clienteNome: 'Helena', boletos: segunda[0].boletos, assinatura: 'Zoe' })).toContain('pode ser pago *hoje* sem multa');
  });

  it('feriados bancários: Carnaval e Natal empurram o último dia para pagar', () => {
    expect(dataLimitePagamentoBoleto('2027-02-06')).toBe('2027-02-10'); // sábado de Carnaval → quarta de cinzas
    expect(dataLimitePagamentoBoleto('2026-12-25')).toBe('2026-12-28'); // Natal (sexta) → segunda
    expect(dataLimitePagamentoBoleto('2027-01-12')).toBe('2027-01-12');
  });
});

describe('Comprovante de lance x comprovante de parcela', () => {
  it('reconhece comprovante e protocolo de lance', () => {
    const a = detectarComprovantePagamentoConsorcio('Segue o comprovante do lance da cota 45, lance embutido de 25%');
    expect(a).toMatchObject({ ehComprovante: true, tipo: 'lance', cotaDetectada: '45', percentualLance: 25, modalidadeLance: 'embutido' });
    const b = detectarComprovantePagamentoConsorcio(
      '[Conteúdo do PDF enviado pelo cliente: COMPROVANTE DE OFERTA DE LANCE Grupo 3300 Cota 45 Percentual ofertado 30,5% Lance livre]'
    );
    expect(b).toMatchObject({ tipo: 'lance', grupoDetectado: '3300', cotaDetectada: '45', percentualLance: 30.5, modalidadeLance: 'livre' });
    expect(detectarComprovantePagamentoConsorcio('ofertei o lance agora').tipo).toBe('lance');
  });

  it('pergunta sobre lance não é comprovante; pagamento de parcela continua como parcela', () => {
    expect(detectarComprovantePagamentoConsorcio('quero dar um lance, como faço?').ehComprovante).toBe(false);
    expect(detectarComprovantePagamentoConsorcio('Segue o comprovante do boleto da cota 45 R$ 980,50').tipo).toBe('parcela');
  });
});

const CLIENTE: ClienteConsorcioItem = {
  id: 'cli-1',
  nome: 'Helena Moraes Duarte',
  cpfCnpj: '',
  telefone: '46955554444',
  email: '',
  vendedorId: '',
  vendedorNome: '',
  whatsappGrupoJid: GRUPO,
  whatsappGrupoNome: 'Consórcio Helena',
  status: 'ativo',
  observacoes: '',
  createdAt: '',
} as ClienteConsorcioItem;

const COTA: CotaConsorcioItem = {
  id: 'cota-1',
  clienteId: 'cli-1',
  clienteNome: 'Helena Moraes Duarte',
  vendedorId: '',
  vendedorNome: '',
  administradoraId: '',
  administradora: 'Administradora Fictícia',
  tipoBem: 'imovel',
  grupo: '3300',
  cota: '45',
  valorCarta: 300000,
  valorParcela: 980.5,
  diaVencimento: 10,
  diaAssembleia: 20,
  parcelasPagas: 12,
  prazoTotal: 200,
  status: 'ativa',
  observacoes: '',
  createdAt: '',
};

const BOLETO_PAINEL = (over: Partial<BoletoConsorcioItem> = {}): BoletoConsorcioItem => ({
  id: 'b1',
  clienteId: 'cli-1',
  clienteNome: 'Helena Moraes Duarte',
  cotaId: 'cota-1',
  grupo: '3300',
  cota: '45',
  arquivoNome: 'b.pdf',
  pagadorExtraido: '',
  cpfCnpjExtraido: '',
  valor: 980.5,
  vencimento: '2027-01-10',
  linhaDigitavel: LINHA,
  pixCopiaCola: '',
  destinoJid: GRUPO,
  destinoNome: '',
  statusEnvio: 'enviado',
  erroEnvio: '',
  enviadoEm: '',
  pagoEm: '',
  createdAt: '',
  ...over,
});

describe('Respostas da assistente ao cliente', () => {
  const painel = (telefoneAssessor = '46991112222') =>
    ({ config: { nomeAssistente: 'Zoe', consultorNome: 'Paulo', telefoneAssessor, nomeAssessoria: 'X' }, clientes: [CLIENTE], cotas: [COTA], boletos: [] }) as any;
  const responder = (texto: string, boletos: BoletoConsorcioItem[], p = painel()) =>
    responderClienteConsorcio({
      donoUserId: 'u1',
      painel: p,
      cliente: CLIENTE,
      cotasCli: [COTA],
      boletosCli: boletos,
      texto,
      tNorm: texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''),
    });

  beforeEach(() => {
    envios.length = 0;
    comandos.length = 0;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-05T15:00:00Z')); // 05/01/2027 12h em Brasília
  });
  afterEach(() => vi.useRealTimers());

  it('boleto no prazo: manda o código e não chama o consultor', async () => {
    const r = await responder('me manda o boleto', [BOLETO_PAINEL()]);
    expect(r).toContain(LINHA);
    expect(r).toContain('10/01/2027');
    expect(envios).toHaveLength(0);
  });

  it('boleto vencido: não manda código velho, pede 2ª via ao consultor de verdade', async () => {
    const r = await responder('me manda o boleto', [BOLETO_PAINEL({ vencimento: '2027-01-02' })]);
    expect(r).toContain('vencido');
    expect(r).not.toContain(LINHA);
    expect(envios).toHaveLength(1);
    expect(envios[0].destino).toBe('5546991112222');
    expect(r).toContain('Já pedi a 2ª via');
  });

  it('sem telefone do consultor: nunca diz que avisou', async () => {
    const r = await responder('me manda o boleto', [], painel(''));
    expect(r).not.toMatch(/avisei|pedi/i);
    expect(envios).toHaveLength(0);
  });

  it('boleto já pago: diz que consta pago', async () => {
    const r = await responder('boleto', [BOLETO_PAINEL({ pagoEm: '2027-01-04T10:00:00Z' })]);
    expect(r).toMatch(/pago/);
    expect(r).not.toContain(LINHA);
  });

  it('"quando vence?" responde a data; "quando é a assembleia?" responde em quantos dias', async () => {
    expect(await responder('quando vence?', [BOLETO_PAINEL()])).toContain('10/01/2027');
    expect(await responder('quando é a assembleia?', [])).toContain('dia 20 (em 15 dias)');
  });

  it('pergunta de lance: explica as opções (com FGTS no imóvel) e chama o consultor', async () => {
    const r = await responder('quero dar um lance', []);
    expect(r).toContain('Lance livre');
    expect(r).toContain('Lance embutido');
    expect(r).toContain('FGTS');
    expect(r).toContain('Já avisei o consultor Paulo');
    expect(envios).toHaveLength(1);
  });

  it('comprovante de lance: registra o lance, não soma parcela paga e avisa o consultor', async () => {
    const r = await tratarComprovanteConsorcio({
      donoUserId: 'u1',
      painel: painel(),
      cliente: CLIENTE,
      cotasCli: [COTA],
      texto: 'Segue o comprovante do lance, 25% lance livre',
    });
    expect(r).toContain('Comprovante do lance recebido');
    expect(r).toContain('Grupo 3300 · Cota 45');
    expect(r).toContain('boleto continua valendo');
    expect(comandos.some((c) => /parcelas_pagas/.test(c.sql))).toBe(false);
    expect(comandos.some((c) => /pago_em/.test(c.sql))).toBe(false);
    expect(comandos.some((c) => /lance_ofertado/.test(c.sql))).toBe(true);
    expect(envios.map((e) => e.destino)).toEqual(['5546991112222']);
  });

  it('comprovante de parcela: soma parcela e dá baixa no boleto (para os lembretes)', async () => {
    const r = await tratarComprovanteConsorcio({
      donoUserId: 'u1',
      painel: painel(),
      cliente: CLIENTE,
      cotasCli: [COTA],
      texto: 'Segue o comprovante do pagamento R$ 980,50',
    });
    expect(r).toContain('Comprovante registrado');
    expect(comandos.some((c) => /parcelas_pagas/.test(c.sql))).toBe(true);
    expect(comandos.some((c) => /SET pago_em = NOW\(\)/.test(c.sql))).toBe(true);
  });
});

describe('Resultado do lance (consultor)', () => {
  it('"não contemplada" volta a cota para ativa; "contemplada" marca contemplada', () => {
    expect(classificarComandoConsultorZoe('cota 45 grupo 3300 não contemplada')).toMatchObject({ tipo: 'atualizar_status_cota', novoStatus: 'ativa' });
    expect(classificarComandoConsultorZoe('cota 45 grupo 3300 nao foi contemplada')).toMatchObject({ novoStatus: 'ativa' });
    expect(classificarComandoConsultorZoe('cota 45 grupo 3300 contemplada')).toMatchObject({ novoStatus: 'contemplada' });
  });
});
