// Testes de mensagens reais de WhatsApp para os módulos de Obras, Agro e Logística do Léo.
// Escritos com o comportamento CORRETO esperado: cada falha é um erro que o cliente veria.
import { describe, expect, it } from 'vitest';
import {
  calcularResumoObra,
  compararPropostasCotacao,
  encontrarObraPorTexto,
  interpretarComandoObrasTexto,
} from './financas-pessoais-obras-utils';
import { calcularResumoAgro, interpretarComandoAgroTexto, simularMargemSafra } from './financas-pessoais-agro-utils';
import {
  calcularConsumoVeiculo,
  interpretarComandoLogisticaTexto,
  telefonesIguaisComDdd,
} from './financas-pessoais-logistica-utils';

const valorDe = (r: any): number | undefined => r?.valor ?? r?.valorTotal;

// ============================================================
// OBRAS
// ============================================================
describe('Obras: gasto pelo WhatsApp', () => {
  it('valores brasileiros', () => {
    expect(valorDe(interpretarComandoObrasTexto('Gastei 1.000,50 de cimento na obra Casa Silva'))).toBe(1000.5);
    expect(valorDe(interpretarComandoObrasTexto('Paguei 2.500 de diária do pedreiro na obra Centro'))).toBe(2500);
    expect(valorDe(interpretarComandoObrasTexto('Diária pedreiro 250 obra Centro'))).toBe(250);
    expect(valorDe(interpretarComandoObrasTexto('Gastei R$ 12.345,67 de material na obra Residencial Sol'))).toBe(12345.67);
  });

  it('quantidade não é valor', () => {
    expect(valorDe(interpretarComandoObrasTexto('Comprei 10 metros de fio por 320 na obra Casa Silva'))).toBe(320);
    expect(valorDe(interpretarComandoObrasTexto('Paguei 50 sacos de cimento 1.750 na obra Silva'))).toBe(1750);
  });

  it('"2 mil" é dois mil', () => {
    expect(valorDe(interpretarComandoObrasTexto('Gastei 2 mil de tijolo na obra Silva'))).toBe(2000);
  });

  it('pergunta e negação não viram gasto', () => {
    expect(interpretarComandoObrasTexto('quanto custa 50 sacos de cimento pra obra?')?.kind).not.toBe('gasto_obra');
    expect(interpretarComandoObrasTexto('Não paguei 500 do pedreiro na obra Silva ainda')?.kind).not.toBe('gasto_obra');
  });

  it('cadastro de fornecedor, cotação e resumo', () => {
    const f = interpretarComandoObrasTexto('Cadastrar fornecedor Construlândia 46999998888 de cimento');
    expect(f).toMatchObject({ kind: 'cadastrar_fornecedor', nome: 'Construlândia', telefone: '46999998888' });
    expect(interpretarComandoObrasTexto('Cota 50 sacos de cimento e 5m de areia pra obra Casa Silva')?.kind).toBe('pedir_cotacao');
    expect(interpretarComandoObrasTexto('Como está minha obra?')?.kind).toBe('resumo_obra');
    expect(interpretarComandoObrasTexto('quanto gastei na obra este mês?')?.kind).toBe('resumo_obra');
  });

  it('acha a obra certa pelo nome', () => {
    const obras = [
      { id: '1', nome: 'Casa Silva', status: 'em_andamento' },
      { id: '2', nome: 'Residencial Sol', status: 'em_andamento' },
    ];
    expect(encontrarObraPorTexto('gastei 200 na obra casa silva', obras)?.id).toBe('1');
    expect(encontrarObraPorTexto('piso do residencial sol', obras)?.id).toBe('2');
    expect(encontrarObraPorTexto('gastei 50 no mercado', obras)).toBeNull();
  });

  it('contas da obra', () => {
    const r = calcularResumoObra({
      orcamentoPrevisto: 100000,
      gastos: [
        { valor: 50000, status: 'pago', tipo: 'material' },
        { valor: 40000, status: 'pendente', tipo: 'mao_de_obra' },
      ],
    });
    expect(r).toMatchObject({ totalGasto: 90000, totalPago: 50000, totalPendente: 40000, saldoOrcamento: 10000, percentualConsumido: 90, alertaOrcamento: true, estourouOrcamento: false });
    const c = compararPropostasCotacao([
      { id: 'a', fornecedorNome: 'A', fornecedorTelefone: '', status: 'recebida', valorTotal: 1000 },
      { id: 'b', fornecedorNome: 'B', fornecedorTelefone: '', status: 'recebida', valorTotal: 800 },
      { id: 'c', fornecedorNome: 'C', fornecedorTelefone: '', status: 'aguardando', valorTotal: 0 },
    ]);
    expect(c).toMatchObject({ melhorPropostaId: 'b', menorValor: 800, maiorValor: 1000, economiaVsMaior: 200 });
  });
});

// ============================================================
// AGRO
// ============================================================
describe('Agro: mensagens do produtor', () => {
  it('venda por saca calcula o total', () => {
    expect(interpretarComandoAgroTexto('Vendi 600 sacas de soja a 128 reais na Coasul')).toMatchObject({ kind: 'venda_agro', valorTotal: 76800, quantidade: 600 });
    expect(interpretarComandoAgroTexto('Vendi 600 sacas de soja a R$ 128,50')).toMatchObject({ kind: 'venda_agro', valorTotal: 77100 });
  });

  it('milhar nas quantidades ("3.500 sacas" não é 500)', () => {
    expect(interpretarComandoAgroTexto('Vendi 3.500 sacas de soja a 120')).toMatchObject({ kind: 'venda_agro', quantidade: 3500, valorTotal: 420000 });
    expect(interpretarComandoAgroTexto('Colhi 3.500 sacas de soja no silo')).toMatchObject({ kind: 'estoque_agro', quantidade: 3500 });
  });

  it('valores brasileiros na receita e no custeio', () => {
    expect(interpretarComandoAgroTexto('Recebi 42.000 de venda de leite')).toMatchObject({ kind: 'venda_agro', valorTotal: 42000 });
    expect(interpretarComandoAgroTexto('Recebi 42.000,50 da cooperativa pela soja')).toMatchObject({ kind: 'venda_agro', valorTotal: 42000.5 });
    expect(interpretarComandoAgroTexto('Comprei adubo 12.500 nota fiscal 4521')).toMatchObject({ kind: 'gasto_agro', valorTotal: 12500, numeroDoc: '4521' });
    expect(interpretarComandoAgroTexto('Paguei 1.000,50 de diesel do trator')).toMatchObject({ kind: 'gasto_agro', valorTotal: 1000.5 });
  });

  it('"2 mil" é dois mil', () => {
    expect(interpretarComandoAgroTexto('Gastei 2 mil de semente de milho')).toMatchObject({ kind: 'gasto_agro', valorTotal: 2000 });
  });

  it('estoque, simulação, cotação, barter e LCDPR', () => {
    expect(interpretarComandoAgroTexto('Apliquei 10 litros de herbicida do estoque')).toMatchObject({ kind: 'estoque_agro', operacao: 'saida', quantidade: 10 });
    expect(interpretarComandoAgroTexto('Simula soja 100 ha 60 sc/ha a R$ 120 custo 3.800')).toMatchObject({
      kind: 'cotacao_agro',
      simulacao: { hectares: 100, prod: 60, preco: 120, custoHa: 3800 },
    });
    expect(interpretarComandoAgroTexto('Cotação da soja hoje')).toMatchObject({ kind: 'cotacao_agro', commodity: 'soja' });
    expect(interpretarComandoAgroTexto('Fiz barter de 2.000 sacas de soja com a Coamo')).toMatchObject({ kind: 'barter_contrato', sacas: 2000 });
    expect(interpretarComandoAgroTexto('resumo do LCDPR')).toMatchObject({ kind: 'resumo_agro', focoLcdpr: true });
  });

  it('não confunde com obra nem com gasto comum', () => {
    expect(interpretarComandoAgroTexto('Comprei cimento pra obra Casa Silva')).toBeNull();
    expect(interpretarComandoAgroTexto('Gastei 50 no mercado')).toBeNull();
    expect(interpretarComandoAgroTexto('quanto está a soja?')?.kind).toBe('cotacao_agro');
  });

  it('conta da safra e LCDPR', () => {
    expect(simularMargemSafra({ hectares: 100, produtividadeSacasHa: 60, precoSaca: 120, custoPorHa: 3800 })).toMatchObject({
      producaoTotalSacas: 6000, receitaBruta: 720000, custoTotal: 380000, resultadoLiquido: 340000, pontoEquilibrioSacasHa: 31.7,
    });
    const r = calcularResumoAgro({
      propriedades: [], safras: [], estoques: [], contratosBarter: [], anoFiscal: '2026',
      lancamentos: [
        { id: '1', propriedadeId: 'p', safraId: 's', tipo: 'receita', categoria: '', classificacaoLcdpr: 'receita_rural', tipoDocFiscal: '', numeroDoc: '', cpfCnpjContraparte: '', quantidade: 0, unidade: '', valorUnitario: 0, valorTotal: 1000000, data: '2026-05-01', descricao: '', formaPagamento: '', status: 'pago', dedutivelLcdpr: true },
        { id: '2', propriedadeId: 'p', safraId: 's', tipo: 'despesa', categoria: '', classificacaoLcdpr: 'custeio_dedutivel', tipoDocFiscal: '', numeroDoc: '', cpfCnpjContraparte: '', quantidade: 0, unidade: '', valorUnitario: 0, valorTotal: 900000, data: '2026-03-01', descricao: '', formaPagamento: '', status: 'pago', dedutivelLcdpr: true },
      ],
    });
    // Resultado real 100 mil < presunção de 20% (200 mil): livro caixa é melhor
    expect(r.lcdpr).toMatchObject({ resultadoReal: 100000, basePresumida20Pct: 200000, regimeMaisVantajoso: 'livro_caixa_real' });
  });
});

// ============================================================
// LOGÍSTICA
// ============================================================
describe('Logística: mensagens da frota', () => {
  it('abastecimento com litros, km e placa', () => {
    expect(interpretarComandoLogisticaTexto('Abasteci 450 litros de diesel 2.700,50 placa ABC1D23 km 248.500')).toMatchObject({
      kind: 'abastecimento', valor: 2700.5, litros: 450, km: 248500,
    });
    expect(interpretarComandoLogisticaTexto('Abasteci o caminhão R$ 1.000,50')).toMatchObject({ kind: 'abastecimento', valor: 1000.5 });
  });

  it('despesas da frota', () => {
    expect(interpretarComandoLogisticaTexto('Paguei pedágio 85,40 na carreta')).toMatchObject({ kind: 'despesa_frota', valor: 85.4, categoria: 'Pedágio' });
    expect(interpretarComandoLogisticaTexto('Paguei 1.250 na oficina do caminhão ABC1234 troca de embreagem')).toMatchObject({ kind: 'despesa_frota', valor: 1250, categoria: 'Manutenção' });
    expect(interpretarComandoLogisticaTexto('Gastei 2 mil em pneu da carreta')).toMatchObject({ kind: 'despesa_frota', valor: 2000, categoria: 'Pneus' });
  });

  it('frete com rota', () => {
    expect(interpretarComandoLogisticaTexto('Frete Chapecó para Curitiba 4.500')).toMatchObject({ kind: 'frete_receita', valor: 4500, origemRota: 'Chapecó', destinoRota: 'Curitiba' });
    expect(interpretarComandoLogisticaTexto('Recebi frete de R$ 4.500,00 Beltrão x Cascavel')).toMatchObject({ kind: 'frete_receita', valor: 4500 });
  });

  it('cadastros', () => {
    expect(interpretarComandoLogisticaTexto('Cadastrar veículo placa ABC-1234 Scania R450 2022')).toMatchObject({
      kind: 'cadastrar_veiculo', placa: 'ABC-1234', modelo: 'Scania R450', ano: 2022,
    });
    expect(interpretarComandoLogisticaTexto('Cadastrar motorista João Silva 46999998888 CNH 12345678 vencimento 10/05/2027')).toMatchObject({
      kind: 'cadastrar_motorista', nome: 'João Silva', telefone: '46999998888', cnh: '12345678', vencimentoCnh: '2027-05-10',
    });
  });

  it('resumo e CNH', () => {
    expect(interpretarComandoLogisticaTexto('Média de diesel da frota')?.kind).toBe('resumo_frota');
    expect(interpretarComandoLogisticaTexto('CNH vencendo dos motoristas')).toMatchObject({ kind: 'resumo_frota', apenasCnh: true });
  });

  it('não confunde com gasto comum nem com agro', () => {
    expect(interpretarComandoLogisticaTexto('Gastei 50 no mercado')).toBeNull();
    expect(interpretarComandoLogisticaTexto('Gastei 300 de diesel na colheita da soja')).toBeNull();
  });

  it('pergunta e negação não viram despesa', () => {
    expect(interpretarComandoLogisticaTexto('quanto custa um pneu de caminhão?')?.kind).not.toBe('despesa_frota');
    expect(interpretarComandoLogisticaTexto('quanto custa o pneu da carreta 1.200?')).toBeNull();
    expect(interpretarComandoLogisticaTexto('não paguei o pedágio de 85 da carreta')).toBeNull();
  });

  it('pergunta sobre frete não vira receita', () => {
    expect(interpretarComandoLogisticaTexto('quanto cobro de frete Chapecó para Curitiba?')?.kind).not.toBe('frete_receita');
  });

  it('consumo do veículo', () => {
    const c = calcularConsumoVeiculo([
      { id: '1', veiculoId: 'v', data: '2026-12-01', categoria: 'Combustível', kmAtual: 10000, litros: 300, valorTotal: 1800, descricao: '' },
      { id: '2', veiculoId: 'v', data: '2026-12-05', categoria: 'Combustível', kmAtual: 11000, litros: 400, valorTotal: 2400, descricao: '' },
    ]);
    expect(c).toMatchObject({ kmRodados: 1000, consumoMedioKmPorLitro: 2.5, custoPorKm: 4.2 });
  });

  it('telefone: mesmo final em DDD diferente não é a mesma pessoa', () => {
    expect(telefonesIguaisComDdd('5546999998888', '4199998888')).toBe(false);
    expect(telefonesIguaisComDdd('5546999998888', '46999998888')).toBe(true);
  });
});
