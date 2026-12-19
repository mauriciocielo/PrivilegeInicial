/**
 * Testes do envio de boletos dos consórcios, do PDF até o WhatsApp:
 * PDF real (gerado aqui) → leitura do texto → extração → cliente certo → mensagem → disparo.
 * O WhatsApp e o banco são simulados: nada sai para cliente de verdade.
 * Todos os nomes, documentos e valores são inventados.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jsPDF } from 'jspdf';
import type { ClienteConsorcioItem, CotaConsorcioItem } from './consorcio-utils';

const envios: Array<{ destino: string; texto: string; anexo?: string; owner: string }> = [];
const gravados: any[][] = [];
let respostaEnvio: { sent: boolean; queued?: boolean; error?: string } = { sent: true };
let painelAtual: any;
let jaEnviados: any[] = [];

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async (_sql: string, ...args: any[]) => {
      gravados.push(args);
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async () => jaEnviados),
  },
}));
vi.mock('./api-auth', () => ({
  requireAuth: vi.fn(async () => ({ session: { userId: 'u_teste', role: 'cliente' } })),
}));
vi.mock('./sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: vi.fn(async (destino: string, texto: string, opts: any, owner: string) => {
    envios.push({ destino, texto, anexo: opts?.fileName, owner });
    return respostaEnvio;
  }),
}));
vi.mock('./consorcio-service', () => ({
  ensureConsorcioTables: vi.fn(async () => {}),
  carregarPainelConsorcio: vi.fn(async () => painelAtual),
}));

const { extrairTextoPdfServidor } = await import('./financas-pessoais-fatura');
const { extrairDadosBoletoConsorcio, identificarClienteDoBoleto } = await import('./consorcio-utils');
const { POST } = await import('../app/api/consorcio/boletos/route');

const CLIENTES: ClienteConsorcioItem[] = [
  {
    id: 'cli-a',
    nome: 'Roberto Antunes Silveira',
    cpfCnpj: '321.654.987-11',
    telefone: '46988887777',
    email: '',
    vendedorId: '',
    vendedorNome: '',
    whatsappGrupoJid: '120363000000001@g.us',
    whatsappGrupoNome: 'Consórcio · Roberto',
    status: 'ativo',
    observacoes: '',
    createdAt: '',
  } as ClienteConsorcioItem,
  {
    id: 'cli-b',
    nome: 'Construtora Pedra Alta Ltda',
    cpfCnpj: '11.222.333/0001-44',
    telefone: '46977776666',
    email: '',
    vendedorId: '',
    vendedorNome: '',
    whatsappGrupoJid: '120363000000002@g.us',
    whatsappGrupoNome: 'Consórcio · Pedra Alta',
    status: 'ativo',
    observacoes: '',
    createdAt: '',
  } as ClienteConsorcioItem,
];

const COTAS: CotaConsorcioItem[] = [
  { id: 'cota-a1', clienteId: 'cli-a', clienteNome: 'Roberto Antunes Silveira', grupo: '001234', cota: '0567', apelido: 'Casa', status: 'ativa', whatsappGrupoJid: '', whatsappGrupoNome: '' } as any,
  { id: 'cota-a2', clienteId: 'cli-a', clienteNome: 'Roberto Antunes Silveira', grupo: '001234', cota: '0568', apelido: 'Caminhonete', status: 'ativa', whatsappGrupoJid: '', whatsappGrupoNome: '' } as any,
  { id: 'cota-b1', clienteId: 'cli-b', clienteNome: 'Construtora Pedra Alta Ltda', grupo: '2045', cota: '321', apelido: '', status: 'ativa', whatsappGrupoJid: '', whatsappGrupoNome: '' } as any,
];

/** Gera um PDF de verdade com as linhas na posição informada (mesma linha = mesma altura). */
function gerarPdf(linhas: Array<Array<[number, string]>>): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFontSize(9);
  linhas.forEach((cols, i) => {
    for (const [x, texto] of cols) doc.text(texto, x, 40 + i * 16);
  });
  return 'data:application/pdf;base64,' + Buffer.from(doc.output('arraybuffer')).toString('base64');
}

const LINHA_A1 = '23793.38128 60000.000003 00000.000400 1 84340000123456';
const LINHA_A2 = '23793.38128 60000.000003 00000.000401 9 84340000045000';
const LINHA_B1 = '75691.31407 01130.051202 02685.970010 3 84350000089010';

// Layout simples, tudo com rótulo e valor na mesma linha
const PDF_A1 = gerarPdf([
  [[40, 'Beneficiário: ADMINISTRADORA FICTICIA DE CONSORCIOS LTDA CNPJ: 99.888.777/0001-66']],
  [[40, 'Pagador: ROBERTO ANTUNES SILVEIRA CPF: 321.654.987-11']],
  [[40, 'Grupo: 001234 Cota: 0567']],
  [[40, 'Vencimento: 15/01/2027']],
  [[40, 'Valor do Documento: R$ 1.234,56']],
  [[40, LINHA_A1]],
]);

// Layout de banco: cabeçalho numa linha e valores na linha de baixo, "Recibo do Pagador" no topo
const PDF_B1 = gerarPdf([
  [[40, 'Recibo do Pagador']],
  [[40, 'Beneficiário'], [380, 'CPF/CNPJ']],
  [[40, 'ADMINISTRADORA FICTICIA DE CONSORCIOS LTDA'], [380, '99.888.777/0001-66']],
  [[40, 'Local de Pagamento'], [420, 'Vencimento']],
  [[40, 'PAGÁVEL EM QUALQUER BANCO ATÉ O VENCIMENTO'], [420, '10/01/2027']],
  [[40, 'Data do Documento'], [140, 'Nº Documento'], [240, 'Espécie'], [300, 'Aceite'], [420, 'Valor do Documento']],
  [[40, '18/12/2026'], [140, '000123'], [240, 'DM'], [300, 'N'], [420, '890,10']],
  [[40, 'Grupo'], [120, 'Cota'], [200, 'R'], [240, 'D']],
  [[40, '2045'], [120, '0321'], [200, '0'], [240, '1']],
  [[40, 'Pagador']],
  [[40, 'CONSTRUTORA PEDRA ALTA LTDA CNPJ 11.222.333/0001-44']],
  [[40, LINHA_B1]],
]);

describe('Boletos de consórcio — leitura do PDF', () => {
  it('lê o layout simples: cliente pelo CPF, grupo/cota, valor, vencimento e linha digitável', async () => {
    const texto = await extrairTextoPdfServidor(PDF_A1, { semVision: true });
    const d = extrairDadosBoletoConsorcio(texto, 'boleto-roberto.pdf');
    expect(d).toMatchObject({
      pagador: 'ROBERTO ANTUNES SILVEIRA',
      cpfCnpj: '32165498711',
      grupo: '001234',
      cota: '0567',
      valor: 1234.56,
      vencimento: '2027-01-15',
      linhaDigitavel: LINHA_A1,
    });
    const m = identificarClienteDoBoleto(d, CLIENTES, COTAS, 'boleto-roberto.pdf');
    expect(m).toMatchObject({ clienteId: 'cli-a', cotaId: 'cota-a1', confianca: 'alta', destinoJid: '120363000000001@g.us' });
  });

  it('lê o layout de banco (rótulos em cima, valores embaixo) sem confundir a administradora com o pagador', async () => {
    const texto = await extrairTextoPdfServidor(PDF_B1, { semVision: true });
    const d = extrairDadosBoletoConsorcio(texto, 'boleto.pdf');
    expect(d.grupo).toBe('2045');
    expect(d.cota).toBe('0321');
    expect(d.valor).toBe(890.1);
    expect(d.vencimento).toBe('2027-01-10');
    expect(d.linhaDigitavel).toBe(LINHA_B1);
    expect(d.cpfCnpj).toBe('11222333000144');
    expect(d.pagador).toBe('CONSTRUTORA PEDRA ALTA LTDA');
    const m = identificarClienteDoBoleto(d, CLIENTES, COTAS, 'boleto.pdf');
    expect(m).toMatchObject({ clienteId: 'cli-b', cotaId: 'cota-b1', confianca: 'alta' });
  });

  it('não pega palavra como número do grupo ("Grupo de consórcio", "Grupo Cota")', () => {
    const d = extrairDadosBoletoConsorcio('Seu grupo de consórcio\nGrupo Cota\nPagador: FULANO DE TAL', 'x.pdf');
    expect(d.grupo).toBe('');
    expect(d.cota).toBe('');
  });

  it('não usa "Código do cliente" nem o beneficiário como nome do pagador', () => {
    const d = extrairDadosBoletoConsorcio(
      'Recibo do Pagador\nBeneficiário: ADMINISTRADORA FICTICIA LTDA\nCódigo do Cliente: 000123456\nVencimento 10/01/2027',
      'boleto.pdf'
    );
    expect(d.pagador).toBe('');
  });
});

describe('Boletos de consórcio — disparo no WhatsApp (simulado)', () => {
  beforeEach(() => {
    envios.length = 0;
    gravados.length = 0;
    jaEnviados = [];
    respostaEnvio = { sent: true };
    painelAtual = { config: { mensagemPadraoBoleto: '' }, clientes: CLIENTES, cotas: COTAS };
  });

  const chamar = (body: any) =>
    POST(new Request('http://localhost/api/consorcio/boletos', { method: 'POST', body: JSON.stringify(body) }));

  async function analisar(arquivos: Array<{ arquivoNome: string; dataUrl: string }>) {
    const res = await chamar({ acao: 'analisar_lote', arquivos });
    expect(res.status).toBe(200);
    const d = await res.json();
    return d.itens.map((it: any, i: number) => ({ ...it, dataUrl: arquivos[i].dataUrl }));
  }

  it('fluxo completo: analisa 3 PDFs, manda resumo + 2 PDFs no grupo do Roberto e 1 no da construtora', async () => {
    const PDF_A2 = gerarPdf([
      [[40, 'Pagador: ROBERTO ANTUNES SILVEIRA CPF: 321.654.987-11']],
      [[40, 'Grupo: 001234 Cota: 0568']],
      [[40, 'Vencimento: 15/01/2027']],
      [[40, 'Valor do Documento: R$ 450,00']],
      [[40, LINHA_A2]],
    ]);
    const itens = await analisar([
      { arquivoNome: 'roberto-casa.pdf', dataUrl: PDF_A1 },
      { arquivoNome: 'roberto-caminhonete.pdf', dataUrl: PDF_A2 },
      { arquivoNome: 'pedra-alta.pdf', dataUrl: PDF_B1 },
    ]);
    expect(itens.map((i: any) => [i.clienteId, i.cotaId])).toEqual([
      ['cli-a', 'cota-a1'],
      ['cli-a', 'cota-a2'],
      ['cli-b', 'cota-b1'],
    ]);

    const res = await chamar({ acao: 'disparar_lote', itens });
    const d = await res.json();
    expect(d).toMatchObject({ enviados: 3, falhas: 0 });

    // Sempre pela sessão do consórcio do próprio usuário
    expect(new Set(envios.map((e) => e.owner))).toEqual(new Set(['consorcio_u_teste']));
    // Roberto: 1 resumo (sem anexo) + 2 PDFs; construtora: 1 PDF com a mensagem completa
    const semNbsp = (t: string) => t.replace(/\u00a0/g, ' ');
    const roberto = envios.filter((e) => e.destino === '120363000000001@g.us').map((e) => ({ ...e, texto: semNbsp(e.texto) }));
    expect(roberto.map((e) => e.anexo)).toEqual([undefined, 'roberto-casa.pdf', 'roberto-caminhonete.pdf']);
    expect(roberto[0].texto).toContain('*2 boletos*');
    expect(roberto[0].texto).toContain('R$ 1.684,56');
    expect(roberto[1].texto).toContain(LINHA_A1);
    const pedra = envios.filter((e) => e.destino === '120363000000002@g.us').map((e) => ({ ...e, texto: semNbsp(e.texto) }));
    expect(pedra).toHaveLength(1);
    expect(pedra[0].texto).toContain('Olá, Construtora Pedra Alta Ltda!');
    expect(pedra[0].texto).toContain('R$ 890,10');
    expect(pedra[0].texto).toContain('10/01/2027');
    expect(pedra[0].texto).toContain(LINHA_B1);
    // Nenhum dado de um cliente no grupo do outro
    expect(roberto.some((e) => e.texto.includes(LINHA_B1))).toBe(false);
    expect(pedra.some((e) => e.texto.includes(LINHA_A1))).toBe(false);

    expect(gravados).toHaveLength(3);
    expect(gravados.every((g) => g[16] === 'enviado')).toBe(true);
  });

  it('boleto sem grupo de destino não é enviado e fica como erro', async () => {
    const res = await chamar({
      acao: 'disparar_lote',
      itens: [{ arquivoNome: 'sem-destino.pdf', clienteNome: 'Roberto', destinoJid: '', valor: 10 }],
    });
    const d = await res.json();
    expect(d).toMatchObject({ enviados: 0, falhas: 1 });
    expect(envios).toHaveLength(0);
    expect(gravados[0][16]).toBe('erro');
  });

  it('WhatsApp do consórcio desconectado: não diz que enviou, avisa que ficou na fila', async () => {
    respostaEnvio = { sent: true, queued: true };
    const res = await chamar({
      acao: 'disparar_lote',
      itens: [{ arquivoNome: 'a.pdf', clienteNome: 'Roberto', destinoJid: '120363000000001@g.us', valor: 10, linhaDigitavel: LINHA_A1 }],
    });
    const d = await res.json();
    expect(d.enviados).toBe(0);
    expect(d.naFila).toBe(1);
    expect(gravados[0][16]).toBe('pendente');
    expect(String(gravados[0][17])).toMatch(/fila/i);
  });

  it('o mesmo boleto não sai duas vezes (clique duplo ou reenvio do mesmo PDF)', async () => {
    jaEnviados = [{ linha_digitavel: LINHA_A1, destino_jid: '120363000000001@g.us' }];
    const res = await chamar({
      acao: 'disparar_lote',
      itens: [{ arquivoNome: 'a.pdf', clienteNome: 'Roberto', destinoJid: '120363000000001@g.us', valor: 10, linhaDigitavel: LINHA_A1 }],
    });
    const d = await res.json();
    expect(envios).toHaveLength(0);
    expect(d.enviados).toBe(0);
    expect(d.relatorio[0].erro).toMatch(/já foi enviado/i);
  });
});
