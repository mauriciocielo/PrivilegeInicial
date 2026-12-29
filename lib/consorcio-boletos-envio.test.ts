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
let respostaEnvio: { sent: boolean; queued?: boolean; error?: string; waKey?: any } = { sent: true };
let painelAtual: any;
let conectados: string[] = ['consorcio_u_teste'];
/** Tabela consorcio_boletos e log de notificações em memória (só as consultas que o disparo usa). */
let tabela: any[] = [];
let logNotif: Array<{ tipo: string; chave: string }> = [];

const COLS_INSERT = ['id', 'dono_user_id', 'cliente_id', 'cliente_nome', 'cota_id', 'grupo', 'cota', 'arquivo_nome', 'pagador_extraido', 'cpf_cnpj_extraido', 'valor', 'vencimento', 'linha_digitavel', 'pix_copia_cola', 'destino_jid', 'destino_nome', 'lote_id', 'ordem', 'pdf_data', 'mensagem_personalizada', 'cota_apelido'];
const digitos = (v: any) => String(v || '').replace(/\D/g, '');

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async (sql: string, ...a: any[]) => {
      if (/INSERT INTO consorcio_boletos/.test(sql)) {
        const row: any = { status_envio: 'fila', tentativas: 0, created_at: new Date(Date.now() + tabela.length) };
        COLS_INSERT.forEach((c, i) => (row[c] = a[i]));
        tabela.push(row);
      } else if (/INSERT INTO consorcio_notificacoes_log/.test(sql)) {
        logNotif.push({ tipo: (sql.match(/'(\w+)',\$3/) || [])[1] || '', chave: a[2] });
      } else if (/SET status_envio = 'enviado'/.test(sql)) {
        Object.assign(tabela.find((r) => r.id === a[0]), { status_envio: 'enviado', wa_msg_id: a[1], pdf_data: null });
      } else if (/SET tentativas = \$2/.test(sql)) {
        Object.assign(tabela.find((r) => r.id === a[0]), { tentativas: a[1], status_envio: a[2], erro_envio: a[3] });
      } else if (/Venceu antes do envio/.test(sql)) {
        const r = tabela.find((x) => x.id === a[0]);
        if (r) Object.assign(r, { status_envio: 'erro', erro_envio: 'Venceu antes do envio' });
      } else if (/SET status_envio = 'cancelado'/.test(sql)) {
        const alvo = tabela.filter((r) => r.lote_id === a[1] && r.status_envio === 'fila');
        alvo.forEach((r) => (r.status_envio = 'cancelado'));
        return alvo.length;
      }
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async (sql: string, ...a: any[]) => {
      if (/SELECT linha_digitavel FROM consorcio_boletos/.test(sql)) {
        return tabela.filter((r) => ['enviado', 'pendente', 'fila'].includes(r.status_envio) && a[1].includes(digitos(r.linha_digitavel)));
      }
      if (/MAX\(ordem\)/.test(sql)) return [{ m: Math.max(0, ...tabela.filter((r) => r.lote_id === a[1]).map((r) => r.ordem)) }];
      if (/COUNT\(\*\)::int AS n/.test(sql)) return [{ n: tabela.filter((r) => r.lote_id === a[1]).length }];
      if (/SELECT id, vencimento FROM consorcio_boletos/.test(sql)) {
        return tabela.filter((r) => r.status_envio === 'fila' && /^\d{4}-\d{2}-\d{2}$/.test(r.vencimento) && r.vencimento < a[0]);
      }
      if (/SELECT DISTINCT dono_user_id FROM consorcio_boletos WHERE status_envio = 'fila'/.test(sql)) {
        return Array.from(new Set(tabela.filter((r) => r.status_envio === 'fila').map((r) => r.dono_user_id))).map((d) => ({ dono_user_id: d }));
      }
      if (/SELECT \* FROM consorcio_boletos WHERE dono_user_id = \$1 AND status_envio = 'fila'/.test(sql)) {
        return tabela
          .filter((r) => r.dono_user_id === a[0] && r.status_envio === 'fila')
          .sort((x, y) => x.created_at - y.created_at || x.destino_jid.localeCompare(y.destino_jid) || x.ordem - y.ordem)
          .slice(0, 2);
      }
      if (/SELECT grupo, cota, cota_apelido/.test(sql)) {
        return tabela.filter((r) => r.lote_id === a[1] && r.destino_jid === a[2] && ['fila', 'enviado'].includes(r.status_envio)).sort((x, y) => x.ordem - y.ordem);
      }
      if (/FROM consorcio_notificacoes_log/.test(sql)) return logNotif.filter((l) => l.chave === a[1]);
      return [];
    }),
  },
}));
vi.mock('./api-auth', () => ({
  requireAuth: vi.fn(async () => ({ session: { userId: 'u_teste', role: 'cliente', whatsappScope: 'consorcio' } })),
}));
vi.mock('./sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('./baileys-manager', () => ({
  listarSessoesBaileysAtivas: vi.fn(() => conectados.map((ownerId) => ({ ownerId, connected: true, userId: '1', sock: null }))),
  sendBaileysLiveMessage: vi.fn(async (destino: string, texto: string, opts: any, owner: string) => {
    envios.push({ destino, texto, anexo: opts?.fileName, owner });
    return { waKey: { id: `wa_${envios.length}` }, ...respostaEnvio };
  }),
}));
vi.mock('./consorcio-service', () => ({
  ensureConsorcioTables: vi.fn(async () => {}),
  carregarPainelConsorcio: vi.fn(async () => painelAtual),
}));

const { extrairTextoPdfServidor } = await import('./financas-pessoais-fatura');
const { extrairDadosBoletoConsorcio, identificarClienteDoBoleto } = await import('./consorcio-utils');
const { POST } = await import('../app/api/consorcio/boletos/route');
const { processarFilaBoletosConsorcio, proximoIntervaloDisparoMs, horarioPermiteDisparo, destinoPermitidoParaCliente, RITMO_DISPARO } = await import('./consorcio-disparo-lote');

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

  it('layout da Caixa: nome depois de "PIX COPIA E COLA", vencimento 2 linhas abaixo e CPF na máscara de CNPJ', () => {
    const texto = [
      'Beneficiário CPF/CNPJ',
      'CAIXA ECONOMICA FEDERAL - SIAPI 00.360.305/0001-04',
      'Pagador CPF/CNPJ',
      'PIX COPIA E COLA',
      'ROBERTO ANTUNES SILVEIRA 00.032.165/4987-11',
      'Sacador/Beneficiário Final CPF/CNPJ',
      '00.000.000/0000-00',
      'Valor do Documento Vencimento',
      '14039800000002547-0 0647/0837039',
      '15/01/2027 R$ 560,21',
    ].join('\n');
    const d = extrairDadosBoletoConsorcio(texto, 'boleto.pdf');
    expect(d.pagador).toBe('ROBERTO ANTUNES SILVEIRA');
    expect(d.cpfCnpj).toBe('32165498711');
    expect(d.vencimento).toBe('2027-01-15');
    expect(identificarClienteDoBoleto(d, CLIENTES, COTAS, 'boleto.pdf')).toMatchObject({ clienteId: 'cli-a', confianca: 'alta' });
  });

  it('CPF cadastrado sem o zero da frente (planilha) ainda confere', () => {
    const cli = [{ ...CLIENTES[0], cpfCnpj: '6074953910' }];
    const d = extrairDadosBoletoConsorcio('Pagador: FULANO DE TAL CPF: 060.749.539-10', 'b.pdf');
    expect(identificarClienteDoBoleto(d, cli, [], 'b.pdf')).toMatchObject({ clienteId: 'cli-a', confianca: 'alta' });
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

  it('identifica cliente por CPF/CNPJ com pontuação, sem pontuação, com espaços ou zeros à esquerda', () => {
    const textos = [
      'Dados do documento\nCPF 32165498711\nBeneficiário CNPJ 99.888.777/0001-66',
      'Pagador\n321 . 654 . 987 - 11\nVencimento 10/01/2027',
      'SACADO 00032165498711\nValor 1.250,00',
    ];
    for (const texto of textos) {
      const d = extrairDadosBoletoConsorcio(texto, 'boleto-avulso.pdf');
      const m = identificarClienteDoBoleto(d, CLIENTES, COTAS, 'boleto-avulso.pdf', texto);
      expect(m.clienteId).toBe('cli-a');
      expect(m.confianca).toBe('alta');
    }

    const textoCnpj = 'Tomador CNPJ 11222333000144 Valor 3.100,00';
    const dCnpj = extrairDadosBoletoConsorcio(textoCnpj, 'boleto-pj.pdf');
    const mCnpj = identificarClienteDoBoleto(dCnpj, CLIENTES, COTAS, 'boleto-pj.pdf', textoCnpj);
    expect(mCnpj.clienteId).toBe('cli-b');
    expect(mCnpj.confianca).toBe('alta');
  });

  it('identifica cliente mesmo quando o PDF junta palavras sem espaço (ex.: ELSACASTILHO)', () => {
    const clientesTeste = [
      { id: 'cli-elsa', nome: 'Elsa Castilho', cpfCnpj: '167.471.439-49', whatsappGrupoJid: '123@g.us', whatsappGrupoNome: 'Grupo Elsa' },
    ] as ClienteConsorcioItem[];
    const clientesSemCpf = [
      { id: 'cli-elsa', nome: 'Elsa Castilho', cpfCnpj: '', whatsappGrupoJid: '123@g.us', whatsappGrupoNome: 'Grupo Elsa' },
    ] as ClienteConsorcioItem[];

    const textoHavan = 'Pagador\nELSACASTILHO- 167.471.439-49\nVencimento 10/09/2026\nValor Cobrado 111,98';
    const d = extrairDadosBoletoConsorcio(textoHavan, 'boleto-havan.pdf');
    expect(d.cpfCnpj).toBe('16747143949');
    expect(d.valor).toBe(111.98);
    expect(d.vencimento).toBe('2026-09-10');

    expect(identificarClienteDoBoleto(d, clientesTeste, [], 'boleto-havan.pdf', textoHavan).clienteId).toBe('cli-elsa');
    expect(identificarClienteDoBoleto(d, clientesSemCpf, [], 'boleto-havan.pdf', textoHavan).clienteId).toBe('cli-elsa');
  });
});

describe('Boletos de consórcio — disparo em lote no WhatsApp (simulado)', () => {
  // Terça, 05/01/2027 10h em Brasília
  const T0 = new Date('2027-01-05T13:00:00Z').getTime();
  beforeEach(() => {
    envios.length = 0;
    tabela = [];
    logNotif = [];
    conectados = ['consorcio_u_teste'];
    respostaEnvio = { sent: true };
    painelAtual = { config: { mensagemPadraoBoleto: '' }, clientes: CLIENTES, cotas: COTAS };
    (globalThis as any).__consorcioRitmoEstado = new Map();
  });

  const chamar = (body: any) =>
    POST(new Request('http://localhost/api/consorcio/boletos', { method: 'POST', headers: { referer: 'http://localhost/cliente/consorcio' }, body: JSON.stringify(body) }));

  async function analisar(arquivos: Array<{ arquivoNome: string; dataUrl: string }>) {
    const res = await chamar({ acao: 'analisar_lote', arquivos });
    expect(res.status).toBe(200);
    const d = await res.json();
    return d.itens.map((it: any, i: number) => ({ ...it, dataUrl: arquivos[i].dataUrl }));
  }

  /** Roda o disparo minuto a minuto até esvaziar a fila (ou o limite de passos). */
  async function rodarFila(inicio = T0, passos = 200, passoMs = 5000) {
    const momentos: number[] = [];
    for (let i = 0; i < passos && tabela.some((r) => r.status_envio === 'fila'); i++) {
      const antes = envios.length;
      await processarFilaBoletosConsorcio(new Date(inicio + i * passoMs));
      for (let k = antes; k < envios.length; k++) momentos.push(inicio + i * passoMs);
    }
    return momentos;
  }

  it('fluxo completo: 3 PDFs entram na fila e saem aos poucos (resumo + 2 PDFs no grupo do Roberto, 1 na construtora)', async () => {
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

    const d = await (await chamar({ acao: 'disparar_lote', itens })).json();
    expect(d).toMatchObject({ naFila: 3, falhas: 0, enviados: 0 });
    expect(envios).toHaveLength(0); // nada sai na hora

    const momentos = await rodarFila();
    expect(tabela.every((r) => r.status_envio === 'enviado')).toBe(true);
    expect(tabela.every((r) => r.pdf_data === null && r.wa_msg_id)).toBe(true); // PDF apagado, id guardado para entregue/visto
    expect(new Set(envios.map((e) => e.owner))).toEqual(new Set(['consorcio_u_teste']));

    const semNbsp = (t: string) => t.replace(/\u00a0/g, ' ');
    const roberto = envios.filter((e) => e.destino === '120363000000001@g.us').map((e) => ({ ...e, texto: semNbsp(e.texto) }));
    expect(roberto.map((e) => e.anexo)).toEqual([undefined, 'roberto-casa.pdf', 'roberto-caminhonete.pdf']);
    expect(roberto[0].texto).toContain('*2 boletos*');
    expect(roberto[0].texto).toContain('R$ 1.684,56');
    expect(roberto[1].texto).toContain(LINHA_A1);
    const pedra = envios.filter((e) => e.destino === '120363000000002@g.us').map((e) => ({ ...e, texto: semNbsp(e.texto) }));
    expect(pedra).toHaveLength(1);
    expect(pedra[0].texto).toContain('Olá, Construtora Pedra Alta Ltda!');
    expect(pedra[0].texto).toContain(LINHA_B1);
    expect(roberto.some((e) => e.texto.includes(LINHA_B1))).toBe(false);

    // Ritmo: nunca dois envios no mesmo instante; entre grupos diferentes, pelo menos 15s
    for (let i = 1; i < momentos.length; i++) expect(momentos[i] - momentos[i - 1]).toBeGreaterThanOrEqual(RITMO_DISPARO.mesmoDestino[0]);
    const iPedra = envios.findIndex((e) => e.destino === '120363000000002@g.us');
    expect(momentos[iPedra] - momentos[iPedra - 1]).toBeGreaterThanOrEqual(RITMO_DISPARO.outroDestino[0]);
  });

  it('não entra na fila: sem destino, grupo de outro cliente, número que não é do cliente', async () => {
    const d = await (
      await chamar({
        acao: 'disparar_lote',
        itens: [
          { arquivoNome: 'sem-destino.pdf', clienteId: 'cli-a', destinoJid: '' },
          { arquivoNome: 'grupo-errado.pdf', clienteId: 'cli-a', destinoJid: '120363000000002@g.us' },
          { arquivoNome: 'numero-errado.pdf', clienteId: 'cli-a', destinoJid: '5546911112222' },
          { arquivoNome: 'cliente-de-fora.pdf', clienteId: 'cli-x', destinoJid: '120363000000009@g.us' },
        ],
      })
    ).json();
    expect(d.naFila).toBe(0);
    expect(d.relatorio.map((r: any) => r.erro)).toEqual([
      'Cliente sem grupo/WhatsApp de destino.',
      'Este grupo é de outro cliente da carteira.',
      'O número de destino não é o do cliente.',
      'Cliente não encontrado na sua carteira.',
    ]);
    expect(tabela).toHaveLength(0);
  });

  it('o mesmo boleto não entra duas vezes (clique duplo ou o mesmo PDF de novo)', async () => {
    const item = { arquivoNome: 'a.pdf', clienteId: 'cli-a', clienteNome: 'Roberto', destinoJid: '120363000000001@g.us', valor: 10, linhaDigitavel: LINHA_A1 };
    await chamar({ acao: 'disparar_lote', itens: [item, item] });
    const d2 = await (await chamar({ acao: 'disparar_lote', itens: [item] })).json();
    expect(tabela).toHaveLength(1);
    expect(d2.relatorio[0].erro).toMatch(/já foi enviado/i);
  });

  it('WhatsApp do consórcio desconectado: espera na fila e nunca sai por outro número', async () => {
    conectados = ['default', 'pessoal_u_x'];
    await chamar({ acao: 'disparar_lote', itens: [{ arquivoNome: 'a.pdf', clienteId: 'cli-a', destinoJid: '120363000000001@g.us', linhaDigitavel: LINHA_A1 }] });
    await rodarFila(T0, 20);
    expect(envios).toHaveLength(0);
    expect(tabela[0].status_envio).toBe('fila');
    conectados = ['consorcio_u_teste'];
    await rodarFila(T0 + 3600000, 5);
    expect(envios).toHaveLength(1);
  });

  it('não envia no domingo nem fora do horário; boleto que venceu na fila não sai', async () => {
    expect(horarioPermiteDisparo(new Date('2027-01-10T13:00:00Z'))).toBe(false); // domingo 10h
    expect(horarioPermiteDisparo(new Date('2027-01-05T23:30:00Z'))).toBe(false); // terça 20h30
    expect(horarioPermiteDisparo(new Date('2027-01-09T13:00:00Z'))).toBe(true); // sábado 10h
    await chamar({ acao: 'disparar_lote', itens: [{ arquivoNome: 'a.pdf', clienteId: 'cli-a', destinoJid: '120363000000001@g.us', vencimento: '2027-01-04', linhaDigitavel: LINHA_A1 }] });
    await rodarFila(T0, 3);
    expect(envios).toHaveLength(0);
    expect(tabela[0].status_envio).toBe('erro');
  });

  it('ritmo anti-banimento: pausa longa a cada bloco de envios', () => {
    const meio = () => 0.5;
    expect(proximoIntervaloDisparoMs({ enviadosNaSequencia: 1, proximoMesmoDestino: true, rnd: meio })).toBe(6000);
    expect(proximoIntervaloDisparoMs({ enviadosNaSequencia: 1, proximoMesmoDestino: false, rnd: meio })).toBe(22500);
    expect(proximoIntervaloDisparoMs({ enviadosNaSequencia: RITMO_DISPARO.blocoEnvios, proximoMesmoDestino: true, rnd: meio })).toBe(8 * 60000);
  });

  it('cancelar lote tira da fila o que ainda não saiu', async () => {
    const d = await (await chamar({ acao: 'disparar_lote', itens: [{ arquivoNome: 'a.pdf', clienteId: 'cli-a', destinoJid: '120363000000001@g.us', linhaDigitavel: LINHA_A1 }] })).json();
    const c = await (await chamar({ acao: 'cancelar_lote', loteId: d.loteId })).json();
    expect(c.cancelados).toBe(1);
    await rodarFila(T0, 5);
    expect(envios).toHaveLength(0);
  });

  it('grupo escolhido à mão para cliente sem grupo é aceito, se não for de outro cliente', () => {
    expect(destinoPermitidoParaCliente('120363999@g.us', 'cli-a', CLIENTES, COTAS).ok).toBe(true);
    expect(destinoPermitidoParaCliente('5546988887777', 'cli-a', CLIENTES, COTAS).ok).toBe(true); // telefone do próprio cliente
  });

  it('gestor: boleto de cliente da carteira de um vendedor não sai pelo WhatsApp do gestor', async () => {
    painelAtual = {
      config: { mensagemPadraoBoleto: '' },
      clientes: [{ ...CLIENTES[0], donoUserId: 'u_vendedor', vendedorNome: 'Vendedor Teste' }, { ...CLIENTES[1], donoUserId: 'u_teste' }],
      cotas: COTAS,
    };
    const d = await (
      await chamar({
        acao: 'disparar_lote',
        itens: [
          { arquivoNome: 'do-vendedor.pdf', clienteId: 'cli-a', destinoJid: '120363000000001@g.us', linhaDigitavel: LINHA_A1 },
          { arquivoNome: 'do-gestor.pdf', clienteId: 'cli-b', destinoJid: '120363000000002@g.us', linhaDigitavel: LINHA_B1 },
        ],
      })
    ).json();
    expect(d.naFila).toBe(1);
    expect(d.relatorio[0].erro).toContain('Cliente da carteira de Vendedor Teste');
    expect(tabela.map((r) => r.arquivo_nome)).toEqual(['do-gestor.pdf']);
  });
});
