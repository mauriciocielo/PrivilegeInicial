import { describe, expect, it } from 'vitest';
import {
  detectarPedidoAlertaPreco,
  extrairCodigoPagamento,
  extrairItemAlertaPreco,
  extrairPrecoPesquisa,
  extrairTodosCodigosPagamento,
  extrairVencimentoDeBoletoTexto,
  interpretarBoletoComIA,
  interpretarComandoPerfil,
  montarMensagemBomDia,
  pedidoGuardarBoleto,
  reconciliarVencimentoBoleto,
  vencimentoPorFatorBoleto,
} from './leo-premium-dia';

describe('Compromisso não é gasto (caso real: "às 14:30" virou R$ 14,00)', () => {
  it('reconhece avisos de compromisso', async () => {
    const { pareceCompromissoAgenda } = await import('./leo-premium-dia');
    expect(pareceCompromissoAgenda('hoje tem gravação no alagado de uma casa, às 14:30')).toBe(true);
    expect(pareceCompromissoAgenda('amanhã tenho reunião às 10h')).toBe(true);
    expect(pareceCompromissoAgenda('dia 15 consulta no dentista')).toBe(true);
    expect(pareceCompromissoAgenda('sexta tenho aula às 19h30')).toBe(true);
  });
  it('gasto continua sendo gasto', async () => {
    const { pareceCompromissoAgenda } = await import('./leo-premium-dia');
    expect(pareceCompromissoAgenda('Gastei 50 no mercado')).toBe(false);
    expect(pareceCompromissoAgenda('paguei 120 na consulta do dentista hoje às 14h')).toBe(false);
    expect(pareceCompromissoAgenda('almoço 45 no pix')).toBe(false);
    expect(pareceCompromissoAgenda('Paguei 5 reais de multa de trânsito')).toBe(false);
  });
  it('horário e data não viram valor', async () => {
    const { parseValor } = await import('./financas-pessoais');
    expect(parseValor('hoje tem gravação no alagado de uma casa, às 14:30')).toBe(0);
    expect(parseValor('uber 32 às 14h')).toBe(32);
    expect(parseValor('paguei 80 no dia 15/12')).toBe(80);
    expect(parseValor('Gastei 1.500 no aluguel')).toBe(1500);
    expect(parseValor('almoço 45,50')).toBe(45.5);
  });
});

describe('Agenda: horário na resposta', () => {
  it('entende os jeitos comuns de dizer a hora', async () => {
    const { extrairHorario } = await import('./leo-premium-dia');
    expect(extrairHorario('às 15h')).toBe('15:00');
    expect(extrairHorario('15:30')).toBe('15:30');
    expect(extrairHorario('14h30')).toBe('14:30');
    expect(extrairHorario('3 da tarde')).toBe('15:00');
    expect(extrairHorario('9 da manhã')).toBe('09:00');
    expect(extrairHorario('meio-dia')).toBe('12:00');
    expect(extrairHorario('Rua Tenente Camargo')).toBe('');
  });
});

describe('Perfil do cliente', () => {
  it('entende a cidade', () => {
    expect(interpretarComandoPerfil('Moro em Chapecó-SC')).toEqual({ cidade: 'Chapecó-SC' });
    expect(interpretarComandoPerfil('moro em francisco beltrão')).toEqual({ cidade: 'Francisco Beltrão' });
    expect(interpretarComandoPerfil('Minha cidade é Pato Branco, PR')).toEqual({ cidade: 'Pato Branco-PR' });
  });
  it('entende a preferência de resposta', () => {
    expect(interpretarComandoPerfil('responde sempre em áudio')).toEqual({ preferencia: 'audio' });
    expect(interpretarComandoPerfil('prefiro texto')).toEqual({ preferencia: 'texto' });
    expect(interpretarComandoPerfil('só texto por favor')).toEqual({ preferencia: 'texto' });
    expect(interpretarComandoPerfil('Gastei 50 no mercado')).toBeNull();
  });
});

describe('Alerta de preço', () => {
  it('detecta o pedido e extrai o item', () => {
    expect(detectarPedidoAlertaPreco('me avisa quando a passagem de Chapecó para São Paulo baixar')).toBe(true);
    expect(detectarPedidoAlertaPreco('me avisa se baixar')).toBe(true);
    expect(detectarPedidoAlertaPreco('me avisa amanhã às 9h de pagar a escola')).toBe(false);
    expect(extrairItemAlertaPreco('me avisa quando a passagem de Chapecó para São Paulo no dia 15 baixar de 800')).toBe(
      'passagem de Chapecó para São Paulo no dia 15'
    );
    expect(extrairItemAlertaPreco('me avisa se baixar')).toBe('');
  });
  it('lê o preço da pesquisa', () => {
    expect(extrairPrecoPesquisa('Achei na Latam...\nPRECO: 459,90')).toBe(459.9);
    expect(extrairPrecoPesquisa('PRECO: R$ 1.299,00')).toBe(1299);
    expect(extrairPrecoPesquisa('PRECO: 0')).toBe(0);
  });
});

describe('Boleto e Pix', () => {
  const linha = '23793.38128 60000.000003 00000.000400 1 16560000015990';
  it('extrai linha digitável e Pix copia e cola', () => {
    expect(extrairCodigoPagamento(`Pague até o vencimento ${linha}`)).toEqual({
      tipo: 'boleto',
      codigo: '23793381286000000000300000000400116560000015990',
    });
    const pix = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D';
    expect(extrairCodigoPagamento(`pix: ${pix}`)).toEqual({ tipo: 'pix', codigo: pix });
  });
  it('calcula o vencimento pelo fator (base nova de 2025)', () => {
    // fator 1000 = 22/02/2025 → fator 1656 = +656 dias = 10/12/2026
    expect(vencimentoPorFatorBoleto('23793381286000000000300000000400116560000015990')).toBe('2026-12-10');
  });
  it('sabe quando é para guardar e quando é para o Escudo Anti-Golpe', () => {
    expect(pedidoGuardarBoleto('📄 boleto da internet.pdf', true)).toBe(true);
    expect(pedidoGuardarBoleto('', true, 'boleto.pdf')).toBe(true);
    expect(pedidoGuardarBoleto('esse boleto é golpe?', true)).toBe(false);
    expect(pedidoGuardarBoleto('Gastei 50 no mercado', false)).toBe(false);
  });
  it('caso real BELTRÃONET: extrai Pix quebrado em linhas, linha digitável antes de 001-9, vencimento 10/12 e categoria Contas Fixas', async () => {
    const pdfReal = `Sua Fatura da BELTRAONET chegou!
Combo 3 - Turbo (OTT)
Internet 1000 Mbps
Vencimento
Skeelo E-book - Premium (OTT)
10/12/2026
Total a pagar
R$ 114,99
00020101021226900014br.gov.bcb.pix2568qrcodepix.bb.com.br/pix/v2/cobv/04790a60-a1e7-4bb5-9dde-
7bff20e62fe55204000053039865406114.995802BR5925BELTRAONET_TELECOMUNICACO6015FRANCISCO_BELTR62070503***6304521C
00190.00009 03076.620008 01140.859172 5 16560000011499
001-9
Vencimento
Beneficiário Conta Beneficiário
10/12/2026 BELTRÃONET Telecom CNPJ 27.600.200/0001-31 **16-5/**32-5 |
Valor do Documento
Data do Documento Nº do Documento Nosso Número
R$ 114,99 30/11/2026 1140859 30766200001140859`;

    const cods = extrairTodosCodigosPagamento(pdfReal);
    expect(cods.boleto).toBe('00190000090307662000801140859172516560000011499');
    expect(cods.pix).toContain('00020101021226900014br.gov.bcb.pix');
    expect(cods.pix).toContain('04790a60-a1e7-4bb5-9dde-7bff20e62fe5');
    expect(cods.pix).toMatch(/6304521C$/);

    const fatorVenc = vencimentoPorFatorBoleto(cods.boleto!);
    expect(fatorVenc).toBe('2026-12-10');
    expect(extrairVencimentoDeBoletoTexto(pdfReal)).toBe('2026-12-10');
    expect(
      reconciliarVencimentoBoleto({
        vencimentoFator: fatorVenc,
        vencimentoTexto: '2026-11-30',
        textoCompleto: pdfReal,
      })
    ).toBe('2026-12-10');

    const interp = await interpretarBoletoComIA({
      conteudo: pdfReal,
      textoUsuario: 'https://api.cpsadmin.com.br/print/boleto?id=1140859&k=abc',
      fileName: 'boleto.pdf',
      vencimentoFator: fatorVenc,
      valorDetectado: 114.99,
      recebedorPix: 'BELTRAONET_TELECOMUNICACO',
    });
    expect(interp.vencimento).toBe('2026-12-10');
    expect(interp.valor).toBe(114.99);
    expect(interp.categoria).toBe('Contas Fixas');
    expect(interp.descricao).not.toContain('http');
    expect(interp.descricao.toLowerCase()).toContain('beltr');
  });
});

describe('Bom dia completo', () => {
  it('monta compromissos, contas, insights, clima e notícias', () => {
    const msg = montarMensagemBomDia({
      primeiroNome: 'Ana',
      cidade: 'Chapecó-SC',
      cidadeInformada: true,
      hojeIso: '2026-12-02',
      diaSemana: 'quarta-feira',
      compromissos: ['14:00 — Dentista'],
      contasHoje: [{ descricao: 'Internet', valor: 99.9 }],
      contasAmanha: [],
      codigosHoje: [{ descricao: 'Internet', codigo: '123' }],
      insights: ['Ontem você gastou *R$ 80,00*.'],
      clima: 'Sol com nuvens, 18 a 29 °C, 20% de chuva',
      noticias: ['Selic fica em 14,25% (G1)'],
    });
    expect(msg).toContain('Bom dia, Ana!');
    expect(msg).toContain('Tempo em Chapecó-SC');
    expect(msg).toContain('14:00 — Dentista');
    expect(msg).toContain('*HOJE:* Internet');
    expect(msg).toContain('Os códigos para pagar chegam na próxima mensagem');
    expect(msg).toContain('Notícias do dia');
    expect(msg).not.toContain('Me diga sua cidade');
  });
});
