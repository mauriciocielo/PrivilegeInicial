import { describe, expect, it } from 'vitest';
import {
  atualizarEstagiosLembreteTexto,
  detectarPedidoAlertaPreco,
  extrairCodigoPagamento,
  extrairItemAlertaPreco,
  extrairPrecoPesquisa,
  extrairTodosCodigosPagamento,
  extrairValorDeBoletoTexto,
  extrairVencimentoDeBoletoTexto,
  interpretarBoletoComIA,
  interpretarComandoPerfil,
  montarMensagemBomDia,
  pedidoGuardarBoleto,
  proximoEstagioLembreteAgenda,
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
  // Carrega o módulo grande do Léo: com a suíte inteira em paralelo passa de 5 s
  it('horário e data não viram valor', { timeout: 60000 }, async () => {
    const { parseValor } = await import('./financas-pessoais');
    expect(parseValor('hoje tem gravação no alagado de uma casa, às 14:30')).toBe(0);
    expect(parseValor('uber 32 às 14h')).toBe(32);
    expect(parseValor('paguei 80 no dia 15/12')).toBe(80);
    expect(parseValor('Gastei 1.500 no aluguel')).toBe(1500);
    expect(parseValor('almoço 45,50')).toBe(45.5);
    expect(parseValor('📄 Comprovante_2026-12-01_144101.pdf')).toBe(0);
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
    expect(interpretarComandoPerfil('Francisco Beltrão PR')).toEqual({ cidade: 'Francisco Beltrão-PR' });
    expect(interpretarComandoPerfil('sou de Dois Vizinhos - PR')).toEqual({ cidade: 'Dois Vizinhos-PR' });
    expect(interpretarComandoPerfil('Moradia')).toBeNull();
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
  // Dígitos verificadores dos campos válidos (a linha sem DV certo não é mais aceita como boleto)
  const linha = '23793.38128 60000.000004 00000.000406 1 16560000015990';
  it('extrai linha digitável e Pix copia e cola', () => {
    expect(extrairCodigoPagamento(`Pague até o vencimento ${linha}`)).toEqual({
      tipo: 'boleto',
      codigo: '23793381286000000000400000000406116560000015990',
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

  it('casos reais Caixa Habitação (Data de Emissão 01/12 vs Vencimento 07/12, Valor 2.293,40) e Parcelamento Cartão Caixa (1300,97)', async () => {
    const { interpretarFichaEscritaNfse } = await import('./nfse/whatsapp-emissor-bot');

    const textoHabitacao = `Recibo de Pagamento – Habitação
Beneficiário/CNPJ/CPF/Endereço: CAIXA ECONOMICA FEDERAL (HABITACAO)
Data de Emissão Valor a Pagar Emitente Número documento Data Vencimento
01/12/2026 2.293,4 8444444434837 07/12/2026
Valor a Pagar
07/12/2026 0,00 0,00 2.293,40 2.293,40`;
    expect(extrairVencimentoDeBoletoTexto(textoHabitacao)).toBe('2026-12-07');
    expect(extrairValorDeBoletoTexto(textoHabitacao)).toBe(2293.4);
    const interpHab = await interpretarBoletoComIA({
      conteudo: textoHabitacao,
      textoUsuario: 'Boleto financiamento habitacional caixa',
      fileName: 'CaixaHabitacao_boleto.pdf',
      valorDetectado: extrairValorDeBoletoTexto(textoHabitacao),
    });
    expect(interpHab.vencimento).toBe('2026-12-07');
    expect(interpHab.valor).toBe(2293.4);
    expect(interpHab.categoria).toBe('Moradia');

    const msgParcelamento = `Parcelamento Cartão Caixa Mauricio 10498.18824 62002.133544 70626.002185 7 00000000000000

Vencimento 10/12 
Valor: 1300,97
[Análise da imagem enviada pelo cliente: Valor da parcela: R$ 1.300,97.]`;

    // Nunca cai no emissor de NFS-e mesmo tendo 00000000000000 e "Valor:" / "cliente:"
    expect(interpretarFichaEscritaNfse(msgParcelamento)).toBeNull();
    expect(
      interpretarFichaEscritaNfse(
        'Parcelamento Cartão Caixa Mauricio - codigo de barras 10498.18824 62002.133544 70626.002185 7 00000000000000\n\nVencimento 10/12 \nValor: 1300,'
      )
    ).toBeNull();

    // Captura como boleto em texto mesmo sem a palavra "guarda"
    expect(pedidoGuardarBoleto(msgParcelamento, false)).toBe(true);
    expect(extrairCodigoPagamento(msgParcelamento)).toEqual({
      tipo: 'boleto',
      codigo: '10498188246200213354470626002185700000000000000',
    });
    expect(extrairValorDeBoletoTexto(msgParcelamento)).toBe(1300.97);
    expect(extrairVencimentoDeBoletoTexto(msgParcelamento)).toMatch(/^\d{4}-12-10$/);

    const interpParc = await interpretarBoletoComIA({
      conteudo: msgParcelamento,
      textoUsuario: msgParcelamento,
      valorDetectado: extrairValorDeBoletoTexto(msgParcelamento),
    });
    expect(interpParc.valor).toBe(1300.97);
    expect(interpParc.vencimento).toMatch(/^\d{4}-12-10$/);
    expect(interpParc.categoria).toBe('Cartão de Crédito');
  });
});

describe('Lembretes da agenda em 30, 15, 10 e 5 min', () => {
  it('dispara todos os 4 estágios sem repetir para qualquer minuto inicial de evento com cron a cada 5 min', () => {
    for (let offset = 0; offset < 5; offset++) {
      let enviados = '';
      const disparados: number[] = [];
      for (let rest = 40 + offset; rest >= 0; rest -= 5) {
        const est = proximoEstagioLembreteAgenda(rest, enviados);
        if (est) {
          disparados.push(est);
          enviados = atualizarEstagiosLembreteTexto(enviados, est);
        }
      }
      expect(disparados).toEqual([30, 15, 10, 5]);
      expect(enviados).toBe('30,15,10,5');
    }
  });

  it('se evento entra perto da hora (ex.: 12 min antes), avisa em 10 e depois em 5 sem voltar para 30/15', () => {
    const e1 = proximoEstagioLembreteAgenda(12, null);
    expect(e1).toBe(10);
    const marca1 = atualizarEstagiosLembreteTexto(null, e1!);
    expect(marca1).toBe('30,15,10');
    expect(proximoEstagioLembreteAgenda(10, marca1)).toBeNull();
    const e2 = proximoEstagioLembreteAgenda(5, marca1);
    expect(e2).toBe(5);
  });
});

describe('Categoria Juros, transferência entre contas e vencimento de dívidas', () => {
  it('classifica Juros/IOF/encargos corretamente e reconhece transferências sem inflar gastos', async () => {
    const { ehLancamentoTransferencia, inferirCategoria, resolverNomeContaBancaria } = await import('./financas-pessoais');
    const { classificarCategoriaFatura } = await import('./financas-pessoais-fatura');

    expect(inferirCategoria('paguei 45 de juros do cheque especial', 'despesa')).toBe('Juros');
    expect(inferirCategoria('cobrança de IOF 12,50', 'despesa')).toBe('Juros');
    expect(classificarCategoriaFatura('COBRANCA DE JUROS')).toBe('Juros');
    expect(classificarCategoriaFatura('DEBITO DE IOF')).toBe('Juros');

    expect(ehLancamentoTransferencia({ origem: 'transferencia', categoria: 'Transferência entre Contas' })).toBe(true);
    expect(ehLancamentoTransferencia({ origem: 'whatsapp', categoria: 'Moradia' })).toBe(false);
    expect(resolverNomeContaBancaria('caixa', ['Conta Caixa', 'Conta Sicredi'])).toBe('Conta Caixa');
    expect(resolverNomeContaBancaria('Conta Sicredi', ['Conta Caixa', 'Conta Sicredi'])).toBe('Conta Sicredi');
  });

  it('gera vencimentos mensais da dívida para o Contas a Pagar respeitando dia e virada de mês', async () => {
    const { calcularVencimentosDivida, categoriaPorTipoDivida } = await import('./financas-pessoais-wealth');

    expect(
      calcularVencimentosDivida({
        primeiroVencimento: '2026-12-07',
        parcelasRestantes: 3,
      })
    ).toEqual(['2026-12-07', '2027-01-07', '2027-02-07']);

    expect(
      calcularVencimentosDivida({
        diaVencimento: 5,
        parcelasRestantes: 2,
        referenciaIso: '2026-12-10',
      })
    ).toEqual(['2027-01-05', '2027-02-05']);

    expect(categoriaPorTipoDivida('financiamento_imovel')).toBe('Moradia');
    expect(categoriaPorTipoDivida('cheque_especial')).toBe('Juros');
  });

  it('abate e estorna dívida corretamente ao pagar/reabrir parcela, pareia transferências e detecta transferência no extrato', async () => {
    const { ehLancamentoTransferencia, extrairGrupoTransferencia } = await import('./financas-pessoais');
    const {
      calcularAbatimentoDivida,
      ehDescricaoTransferenciaExtrato,
      extrairIdDividaOrigem,
    } = await import('./financas-pessoais-wealth');

    expect(extrairIdDividaOrigem('divida:abc-123')).toBe('abc-123');
    expect(extrairIdDividaOrigem('whatsapp')).toBeNull();

    expect(
      calcularAbatimentoDivida({
        saldoDevedor: 12000,
        parcelasRestantes: 12,
        valorParcela: 1000,
        valorPago: 1000,
        direcao: 'pagar',
      })
    ).toEqual({ novoSaldoDevedor: 11000, novasParcelasRestantes: 11 });

    expect(
      calcularAbatimentoDivida({
        saldoDevedor: 11000,
        parcelasRestantes: 11,
        valorParcela: 1000,
        valorPago: 1000,
        direcao: 'estornar',
      })
    ).toEqual({ novoSaldoDevedor: 12000, novasParcelasRestantes: 12 });

    expect(extrairGrupoTransferencia('transferencia:grp-1')).toBe('grp-1');
    expect(extrairGrupoTransferencia('transferencia')).toBeNull();
    expect(ehLancamentoTransferencia({ origem: 'transferencia:grp-1', categoria: 'Transferência entre Contas' })).toBe(true);

    expect(ehDescricaoTransferenciaExtrato('PIX MESMA TITULARIDADE SICREDI')).toBe(true);
    expect(ehDescricaoTransferenciaExtrato('TRANSF ENTRE CONTAS')).toBe(true);
    expect(ehDescricaoTransferenciaExtrato('PIX ENVIADO MAURICIO MATHEUS CIELO', 'Mauricio Cielo')).toBe(true);
    expect(ehDescricaoTransferenciaExtrato('SUPERMERCADO MODELO')).toBe(false);
  });

  it('calcula resumo projetado da conciliação e saldo acumulado linha a linha do extrato', async () => {
    const { calcularResumoConciliacaoBancaria, calcularSaldoAcumuladoExtrato } = await import(
      './financas-pessoais-conciliacao'
    );

    expect(
      calcularResumoConciliacaoBancaria({
        saldoAtualConta: 2500,
        itens: [
          { selecionado: true, tipo: 'receita', valor: 800, acaoConciliacao: 'novo' },
          { selecionado: true, tipo: 'despesa', valor: 300, acaoConciliacao: 'baixar_pendente' },
          { selecionado: false, tipo: 'despesa', valor: 500, acaoConciliacao: 'ignorar' },
        ],
      })
    ).toEqual({
      qtdSelecionados: 2,
      qtdNovos: 1,
      qtdBaixarPendentes: 1,
      totalCreditos: 800,
      totalDebitos: 300,
      resultadoLiquido: 500,
      saldoProjetado: 3000,
    });

    const mapa = calcularSaldoAcumuladoExtrato(
      [
        { id: 'l3', data: '2026-12-03', tipo: 'despesa', valor: 250, status: 'pendente' },
        { id: 'l2', data: '2026-12-02', tipo: 'despesa', valor: 150, status: 'pago' },
        { id: 'l1', data: '2026-12-01', tipo: 'receita', valor: 500, status: 'pago' },
      ],
      1000
    );
    expect(mapa.get('l1')).toBe(1500);
    expect(mapa.get('l2')).toBe(1350);
    expect(mapa.get('l3')).toBeNull();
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
