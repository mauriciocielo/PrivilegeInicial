import { describe, expect, it } from 'vitest';
import {
  calcularResumoObra,
  compararPropostasCotacao,
  encontrarObraPorTexto,
  formatarTelefoneWhatsApp,
  gerarLinkWaMe,
  inferirEtapaETipoGastoObra,
  interpretarComandoObrasTexto,
  montarMensagemCotacaoFornecedor,
  montarMensagemPedidoCompraFornecedor,
} from './financas-pessoais-obras-utils';

describe('Controle de Obras — utilitários e comandos WhatsApp', () => {
  it('formata telefone BR e gera link wa.me codificado', () => {
    expect(formatarTelefoneWhatsApp('(46) 99980-0010')).toBe('5546999800010');
    expect(formatarTelefoneWhatsApp('55 46 99980-0010')).toBe('5546999800010');
    expect(formatarTelefoneWhatsApp('12345')).toBe('');

    const link = gerarLinkWaMe('(46) 99980-0010', 'Olá, cotação de 50 sacos');
    expect(link).toContain('https://wa.me/5546999800010?text=');
    expect(decodeURIComponent(link.split('?text=')[1])).toBe('Olá, cotação de 50 sacos');
  });

  it('monta mensagens prontas de cotação e pedido de compra', () => {
    const msgCot = montarMensagemCotacaoFornecedor({
      fornecedorNome: 'Depósito Silva',
      construtorNome: 'Construtora Alpha',
      obraNome: 'Residencial Jardim',
      endereco: 'Rua das Flores, 120',
      itensTexto: '50 sacos de cimento CP-II\n5m3 de areia média',
      prazoDesejado: 'Amanhã 14h',
    });
    expect(msgCot).toContain('Depósito Silva');
    expect(msgCot).toContain('Construtora Alpha');
    expect(msgCot).toContain('Residencial Jardim');
    expect(msgCot).toContain('50 sacos de cimento CP-II');
    expect(msgCot).toContain('Rua das Flores, 120');

    const msgPed = montarMensagemPedidoCompraFornecedor({
      fornecedorNome: 'Depósito Silva',
      construtorNome: 'Construtora Alpha',
      obraNome: 'Residencial Jardim',
      itensTexto: '50 sacos de cimento CP-II',
      valorAprovado: 1850,
      condicaoPagamento: 'Pix na entrega',
    });
    expect(msgPed).toContain('Pedido de Compra Aprovado');
    expect(msgPed).toContain('1.850,00');
    expect(msgPed).toContain('Pix na entrega');
  });

  it('compara propostas destacando o menor preço e economia vs maior/média', () => {
    const comp = compararPropostasCotacao([
      { id: 'p1', fornecedorNome: 'Fornecedor A', fornecedorTelefone: '4699991111', status: 'respondida', valorTotal: 2200 },
      { id: 'p2', fornecedorNome: 'Fornecedor B', fornecedorTelefone: '4699992222', status: 'respondida', valorTotal: 1850 },
      { id: 'p3', fornecedorNome: 'Fornecedor C', fornecedorTelefone: '4699993333', status: 'pendente', valorTotal: 0 },
    ]);

    expect(comp.melhorPropostaId).toBe('p2');
    expect(comp.menorValor).toBe(1850);
    expect(comp.maiorValor).toBe(2200);
    expect(comp.economiaVsMaior).toBe(350);
    expect(comp.propostasOrdenadas[0].ehMelhorPreco).toBe(true);
    expect(comp.propostasOrdenadas[1].diferencaParaMelhor).toBe(350);
    expect(comp.propostasOrdenadas[2].valorTotal).toBe(0);
  });

  it('calcula resumo financeiro da obra e alerta de estouro', () => {
    const resumo = calcularResumoObra({
      orcamentoPrevisto: 10000,
      gastos: [
        { valor: 6500, status: 'pago', tipo: 'material', etapaId: 'e1' },
        { valor: 2500, status: 'pendente', tipo: 'mao_de_obra', etapaId: 'e2' },
      ],
      etapas: [
        { id: 'e1', nome: 'Fundação', orcamentoPrevisto: 5000, status: 'concluida', progressoPct: 100 },
        { id: 'e2', nome: 'Alvenaria', orcamentoPrevisto: 5000, status: 'em_andamento', progressoPct: 50 },
      ],
    });

    expect(resumo.totalGasto).toBe(9000);
    expect(resumo.totalPago).toBe(6500);
    expect(resumo.totalPendente).toBe(2500);
    expect(resumo.totalMaterial).toBe(6500);
    expect(resumo.totalMaoDeObra).toBe(2500);
    expect(resumo.saldoOrcamento).toBe(1000);
    expect(resumo.percentualConsumido).toBe(90);
    expect(resumo.alertaOrcamento).toBe(true);
    expect(resumo.estourouOrcamento).toBe(false);
    expect(resumo.progressoMedioEtapas).toBe(75);
  });

  it('encontra obra correspondente por nome ou tokens relevantes', () => {
    const obras = [
      { id: '1', nome: 'Residencial Jardim', status: 'em_andamento' },
      { id: '2', nome: 'Casa da Praia', status: 'em_andamento' },
    ];
    expect(encontrarObraPorTexto('gastei 500 de cimento na obra jardim', obras)?.id).toBe('1');
    expect(encontrarObraPorTexto('diária pedreiro casa da praia', obras)?.id).toBe('2');
    expect(encontrarObraPorTexto('mercado hoje', obras)).toBeNull();
  });

  it('infere etapa e categoria de fornecedor pelo texto do material ou serviço', () => {
    expect(inferirEtapaETipoGastoObra('Diária do pedreiro Marcos').tipo).toBe('mao_de_obra');
    expect(inferirEtapaETipoGastoObra('50 sacos de cimento e areia').categoriaFornecedorSugerida).toBe(
      'Cimento / Areia / Brita'
    );
    expect(inferirEtapaETipoGastoObra('200m de cabo flexível e disjuntor').etapaSugerida).toBe('Elétrica');
    expect(inferirEtapaETipoGastoObra('Tubos e conexões PVC esgoto').etapaSugerida).toBe('Hidráulica');
  });

  it('interpreta comandos naturais do WhatsApp para obras e rejeita falso-positivos', () => {
    const forn = interpretarComandoObrasTexto('Cadastrar fornecedor Construlândia 46999998888 de cimento');
    expect(forn).toEqual({
      kind: 'cadastrar_fornecedor',
      nome: 'Construlândia',
      telefone: '46999998888',
      categoria: 'Cimento / Areia / Brita',
    });

    const cot = interpretarComandoObrasTexto('Cota 50 sacos de cimento e 5m de areia pra obra Jardim');
    expect(cot?.kind).toBe('pedir_cotacao');
    if (cot?.kind === 'pedir_cotacao') {
      expect(cot.itensTexto).toContain('50 sacos de cimento');
      expect(cot.categoria).toBe('Cimento / Areia / Brita');
    }

    const gasto = interpretarComandoObrasTexto('Gastei 850 de areia na obra Residencial Alpha');
    expect(gasto).toEqual({
      kind: 'gasto_obra',
      valor: 850,
      descricao: 'Gastei 850 de areia na obra Residencial Alpha',
    });

    const diaria = interpretarComandoObrasTexto('Diária pedreiro 250 obra Centro');
    expect(diaria?.kind).toBe('gasto_obra');
    if (diaria?.kind === 'gasto_obra') {
      expect(diaria.valor).toBe(250);
    }

    const resumo = interpretarComandoObrasTexto('Como está o orçamento das minhas obras?');
    expect(resumo?.kind).toBe('resumo_obra');

    // Não pode confundir com cotação de dólar/viagem ou transferência bancária nem gasto pessoal comum
    expect(interpretarComandoObrasTexto('Cotação do dólar hoje')).toBeNull();
    expect(interpretarComandoObrasTexto('Quanto gastei no mercado')).toBeNull();
    expect(interpretarComandoObrasTexto('Paguei 120 de luz no pix')).toBeNull();
    expect(interpretarComandoObrasTexto('Quantos dias para terminar a obra da casa?')).toBeNull();
  });
});
