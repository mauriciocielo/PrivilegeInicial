/**
 * Atendimento da assistente de consórcio no WhatsApp, do começo ao fim:
 * mensagem chega (grupo ou privado) → painel carregado do banco → resposta.
 * Banco, IA, Google e WhatsApp simulados. Nomes, telefones e valores inventados.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DONO = 'u-consultor-1';
const GRUPO_HELENA = '120363000000101@g.us';
const GRUPO_SEM_CLIENTE = '120363000000999@g.us';
const TEL_CONSULTOR = '46991112222';
const TEL_HELENA = '46955554444';
const LINHA = '23793.38128 60000.000003 00000.000400 1 84340000123456';

const estado = {
  config: {} as Record<string, any>,
  clientes: [] as any[],
  cotas: [] as any[],
  boletos: [] as any[],
};
const comandos: Array<{ sql: string; args: any[] }> = [];
const envios: Array<{ destino: string; texto: string }> = [];
const chamadasIa: Array<{ system: string; messages: any[] }> = [];
let respostaIa: string | null = 'Resposta da IA';
let bloquearContato = false;

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async (sql: string, ...args: any[]) => {
      comandos.push({ sql, args });
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async (sql: string) => {
      if (/FROM consorcio_config WHERE dono_user_id = \$1 LIMIT 1/.test(sql)) return [estado.config];
      if (/FROM consorcio_clientes WHERE dono_user_id = ANY/.test(sql)) return estado.clientes;
      if (/FROM consorcio_cotas WHERE dono_user_id = ANY/.test(sql)) return estado.cotas;
      if (/FROM consorcio_boletos WHERE dono_user_id = ANY\(\$1::text\[\]\) AND status_envio/.test(sql)) return estado.boletos;
      return [];
    }),
    user: { findMany: vi.fn(async () => [{ id: DONO, name: 'Paulo Teste', email: '', empresaIds: [] }]) },
  },
}));
vi.mock('./ai-provider', () => ({
  generateText: vi.fn(async (p: any) => {
    chamadasIa.push({ system: String(p.system || ''), messages: p.messages || [] });
    return respostaIa ? { text: respostaIa } : { text: '', error: 'cota esgotada' };
  }),
}));
vi.mock('./financas-pessoais-assessor', () => ({
  criarEventoGoogleMeetUsuario: vi.fn(async () => null),
  listarEventosGoogleCalendarUsuario: vi.fn(async () => []),
  obterGoogleCalendarAccessToken: vi.fn(async () => null),
}));
vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: vi.fn(async (destino: string, texto: string) => {
    envios.push({ destino, texto });
    return { sent: true };
  }),
  listarSessoesBaileysAtivas: vi.fn(() => []),
}));
vi.mock('./email-db', () => ({ getEmailDbPool: () => null }));
vi.mock('./whats-pessoal', () => ({
  contatoEhExcecaoEquipeOuFamilia: vi.fn(async () => ({ bloquear: bloquearContato })),
}));
vi.mock('./whats-pessoal-perfil', async (orig) => ({
  ...(await orig<any>()),
  getPerfilEstiloAprendido: vi.fn(async () => ({ ativo: false, perfil: null })),
}));

const { processarMensagemConsorcioWhatsApp } = await import('./consorcio-service');

const cliente = (over: Record<string, any> = {}) => ({
  id: 'cli-helena',
  dono_user_id: DONO,
  nome: 'Helena Moraes Duarte',
  cpf_cnpj: '529.982.247-25',
  telefone: TEL_HELENA,
  email: '',
  whatsapp_grupo_jid: GRUPO_HELENA,
  whatsapp_grupo_nome: 'Consórcio Helena',
  status: 'ativo',
  ...over,
});
const cota = (over: Record<string, any> = {}) => ({
  id: 'cota-helena',
  dono_user_id: DONO,
  cliente_id: 'cli-helena',
  administradora: 'Administradora Fictícia',
  tipo_bem: 'imovel',
  grupo: '3300',
  cota: '45',
  valor_carta: 300000,
  valor_parcela: 980.5,
  dia_vencimento: 12,
  dia_assembleia: 20,
  parcelas_pagas: 12,
  prazo_total: 200,
  status: 'ativa',
  ...over,
});
const boleto = (over: Record<string, any> = {}) => ({
  id: 'bol-helena',
  dono_user_id: DONO,
  cliente_id: 'cli-helena',
  cota_id: 'cota-helena',
  grupo: '3300',
  cota: '45',
  valor: 980.5,
  vencimento: '2027-01-12',
  linha_digitavel: LINHA,
  pix_copia_cola: '',
  destino_jid: GRUPO_HELENA,
  status_envio: 'enviado',
  pago_em: null,
  ...over,
});

const mensagem = (remoteJid: string, texto: string, telefoneRemetente?: string) =>
  processarMensagemConsorcioWhatsApp({ donoUserId: DONO, remoteJid, texto, telefoneRemetente });

beforeEach(() => {
  estado.config = {
    dono_user_id: DONO,
    nome_assistente: 'Zoe',
    telefone_assessor: TEL_CONSULTOR,
    consorciadora_nome: 'Ademicon',
    responder_grupos_auto: true,
  };
  estado.clientes = [
    cliente(),
    cliente({
      id: 'cli-otavio',
      nome: 'Otávio Ribeiro Sampaio',
      cpf_cnpj: '060.749.539-10',
      telefone: '41977776666',
      whatsapp_grupo_jid: '120363000000202@g.us',
      whatsapp_grupo_nome: 'Consórcio Otávio',
    }),
  ];
  estado.cotas = [
    cota(),
    cota({ id: 'cota-otavio', cliente_id: 'cli-otavio', grupo: '7700', cota: '9', valor_carta: 850000, valor_parcela: 4321.99 }),
  ];
  estado.boletos = [boleto()];
  comandos.length = 0;
  envios.length = 0;
  chamadasIa.length = 0;
  respostaIa = 'Resposta da IA';
  bloquearContato = false;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-05T15:00:00Z')); // terça 05/01/2027, 12h em Brasília
});
afterEach(() => vi.useRealTimers());

const semNbsp = (s: string | null) => String(s || '').replace(/ /g, ' ');

describe('Atendimento no grupo do cliente', () => {
  it('pedido de boleto: manda o código do boleto em aberto da própria cliente', async () => {
    const r = await mensagem(GRUPO_HELENA, 'Oi, me manda o boleto por favor');
    expect(r).toContain('Oi, Helena!');
    expect(r).toContain(LINHA);
    expect(semNbsp(r)).toContain('R$ 980,50');
    expect(r).toContain('12/01/2027');
    expect(envios).toHaveLength(0); // não precisou chamar o consultor
    expect(chamadasIa).toHaveLength(0); // dado do sistema, sem gastar IA
  });

  it('nunca mostra dados de outro cliente da carteira', async () => {
    for (const t of ['me manda o boleto', 'quando vence?', 'quando é a assembleia?', 'quero dar lance', 'como está minha cota?']) {
      const r = semNbsp(await mensagem(GRUPO_HELENA, t));
      expect(r).not.toMatch(/Otávio|7700|850\.000|4\.321,99/);
    }
  });

  it('grupo que não é de nenhum cliente: não responde', async () => {
    expect(await mensagem(GRUPO_SEM_CLIENTE, 'me manda o boleto')).toBeNull();
    expect(chamadasIa).toHaveLength(0);
  });

  it('conversa que não é de consórcio no grupo: fica quieta', async () => {
    expect(await mensagem(GRUPO_HELENA, 'obrigada, bom final de semana!')).toBeNull();
    expect(await mensagem(GRUPO_HELENA, 'kkkk')).toBeNull();
  });

  it('boleto vencido: não manda código velho e pede a 2ª via ao consultor', async () => {
    estado.boletos = [boleto({ vencimento: '2026-12-10' })];
    const r = await mensagem(GRUPO_HELENA, 'preciso da segunda via do boleto');
    expect(r).toContain('vencido');
    expect(r).not.toContain(LINHA);
    expect(envios).toHaveLength(1);
    expect(envios[0].destino).toBe(`55${TEL_CONSULTOR}`);
    expect(envios[0].texto).toContain('Helena Moraes Duarte');
  });

  it('comprovante de parcela: registra o pagamento', async () => {
    const r = await mensagem(GRUPO_HELENA, 'Comprovante de pagamento Pix. Valor R$ 980,50. Pagamento realizado com sucesso');
    expect(r).toBeTruthy();
    expect(comandos.some((c) => /UPDATE consorcio_cotas SET parcelas_pagas/i.test(c.sql) || /pago_em/i.test(c.sql))).toBe(true);
  });

  it('grupo sem resposta automática: não fala, mas registra o comprovante', async () => {
    estado.config.responder_grupos_auto = false;
    expect(await mensagem(GRUPO_HELENA, 'me manda o boleto')).toBeNull();
    const r = await mensagem(GRUPO_HELENA, 'Comprovante de pagamento Pix. Valor R$ 980,50. Pagamento realizado com sucesso');
    expect(r).toBeNull();
    expect(comandos.some((c) => /pago_em|parcelas_pagas/i.test(c.sql))).toBe(true);
  });
});

describe('Atendimento no privado', () => {
  it('reconhece a cliente pelo telefone (com 55 na frente) e responde só sobre ela', async () => {
    const r = semNbsp(await mensagem(`55${TEL_HELENA}@s.whatsapp.net`, 'quando vence meu boleto?', `55${TEL_HELENA}`));
    expect(r).toContain('Helena');
    expect(r).toContain('12/01/2027');
    expect(r).not.toMatch(/Otávio|7700/);
  });

  it('mesmos 8 últimos dígitos mas DDD diferente: não é a cliente', async () => {
    const telOutroDdd = `11${TEL_HELENA.slice(2)}`;
    const r = await mensagem(`55${telOutroDdd}@s.whatsapp.net`, 'me manda o boleto', `55${telOutroDdd}`);
    expect(String(r || '')).not.toContain(LINHA);
    expect(String(r || '')).not.toContain('Helena');
  });

  it('contato marcado como família/equipe: a Zoe não atende', async () => {
    bloquearContato = true;
    expect(await mensagem('5546900001111@s.whatsapp.net', 'como funciona o consórcio de imóvel?', '5546900001111')).toBeNull();
    expect(chamadasIa).toHaveLength(0);
  });

  it('cliente cadastrada falando de carta nova no privado: a IA só recebe as cotas dela', async () => {
    await mensagem(`55${TEL_HELENA}@s.whatsapp.net`, 'quero simular uma nova carta de crédito de veículo', `55${TEL_HELENA}`);
    expect(chamadasIa).toHaveLength(1);
    const prompt = chamadasIa[0].system;
    expect(prompt).toContain('Grupo 3300 Cota 45');
    expect(prompt).not.toMatch(/Otávio|Grupo 7700|850000/);
  });

  it('quem ainda não é cliente pergunta sobre consórcio: a IA responde', async () => {
    respostaIa = 'No consórcio você paga parcelas sem juros e pode usar lance para antecipar.';
    const r = await mensagem('5546900001111@s.whatsapp.net', 'como funciona o consórcio de imóvel?', '5546900001111');
    expect(r).toContain('sem juros');
    expect(chamadasIa).toHaveLength(1);
  });

  it('para atender quem não é cliente, a IA não recebe nome nem cota dos clientes da carteira', async () => {
    await mensagem('5546900001111@s.whatsapp.net', 'quero simular uma carta de crédito de imóvel', '5546900001111');
    expect(chamadasIa).toHaveLength(1);
    const prompt = chamadasIa[0].system;
    expect(prompt).not.toMatch(/Helena|Otávio|Grupo 3300|Grupo 7700/);
  });

  it('IA fora do ar: avisa o consultor e responde a mensagem de instabilidade', async () => {
    respostaIa = null;
    const r = await mensagem('5546900001111@s.whatsapp.net', 'como funciona o consórcio de veículo?', '5546900001111');
    expect(r).toMatch(/instabilidade/i);
    // O aviso sai sem a resposta ao lead esperar por ele
    await vi.waitFor(() =>
      expect(envios.some((e) => e.destino === `55${TEL_CONSULTOR}` && /Lead aguardando retorno/.test(e.texto))).toBe(true)
    );
  });

  it('mensagem de quem não é cliente e não fala de consórcio: não responde', async () => {
    expect(await mensagem('5546900001111@s.whatsapp.net', 'oi, tudo bem?', '5546900001111')).toBeNull();
  });

  it('resposta da IA nunca sai com palavras de carinho nem promessa de contemplação', async () => {
    respostaIa = 'Claro, querida! Com o lance certo você tem contemplação garantida. Um beijo, amor!';
    const r = String(await mensagem('5546900001111@s.whatsapp.net', 'como funciona o consórcio de imóvel?', '5546900001111'));
    expect(r).not.toMatch(/querid|\bamor\b/i);
    expect(r).toContain('Claro!');
    expect(r).not.toMatch(/contempla[cç][aã]o garantida/i);
  });
});

describe('Consultor falando com a Zoe', () => {
  const doConsultor = (texto: string) => mensagem(`55${TEL_CONSULTOR}@s.whatsapp.net`, texto, `55${TEL_CONSULTOR}`);

  it('resumo da carteira', async () => {
    const r = await doConsultor('resumo da carteira');
    expect(r).toContain('Resumo da sua Carteira');
    expect(r).toContain('Clientes:* 2');
  });

  it('marca a cota como contemplada e entrega a mensagem pronta para a cliente', async () => {
    const r = await doConsultor('a cota 45 do grupo 3300 foi contemplada');
    expect(r).toContain('Status atualizado');
    expect(r).toContain('Helena Moraes Duarte');
    expect(r).toContain('Parabéns, Helena!');
    const up = comandos.find((c) => /UPDATE consorcio_cotas SET status/.test(c.sql));
    expect(up?.args).toEqual(['contemplada', 'cota-helena', DONO]);
  });

  it('cota que não existe: diz que não encontrou e não altera nada', async () => {
    const r = await doConsultor('a cota 999 do grupo 1234 foi contemplada');
    expect(r).toMatch(/Não encontrei nenhuma cota \*999\*/);
    expect(comandos.some((c) => /UPDATE consorcio_cotas SET status/.test(c.sql))).toBe(false);
  });
});
