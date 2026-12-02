import { describe, expect, it } from 'vitest';
import {
  detectarValorMoedaEstrangeira,
  formatarValorOriginal,
  interpretarComandoLimiteDiario,
  removerTrechoMoeda,
} from './financas-pessoais-limite-moeda';
import { extrairDddTelefone, pedidoPareceBuscaNaWeb } from './financas-pessoais-aprendizado';
import { parseValor } from './financas-pessoais';

describe('Leitura do valor do gasto', () => {
  it('entende milhar com ponto e centavos com vírgula', () => {
    expect(parseValor('Gastei 1.500 no aluguel')).toBe(1500);
    expect(parseValor('aluguel 1.250,90')).toBe(1250.9);
    expect(parseValor('Gastei 98 no pix')).toBe(98);
    expect(parseValor('almoço 45,50')).toBe(45.5);
    expect(parseValor('café 12.50')).toBe(12.5);
    expect(parseValor('R$ 2.000.000')).toBe(2000000);
  });
});

describe('Limite de gastos diário', () => {
  it('entende como definir, consultar e remover', () => {
    expect(interpretarComandoLimiteDiario('Meu limite diário é 150')).toEqual({ acao: 'definir', valor: 150 });
    expect(interpretarComandoLimiteDiario('limite de gastos por dia de R$ 1.200,50')).toEqual({ acao: 'definir', valor: 1200.5 });
    expect(interpretarComandoLimiteDiario('quero gastar no máximo 80 reais por dia')).toEqual({ acao: 'definir', valor: 80 });
    expect(interpretarComandoLimiteDiario('Quanto ainda posso gastar hoje?')).toEqual({ acao: 'consultar' });
    expect(interpretarComandoLimiteDiario('qual meu limite diário?')).toEqual({ acao: 'consultar' });
    expect(interpretarComandoLimiteDiario('remover limite diário')).toEqual({ acao: 'remover' });
  });

  it('não confunde com gasto nem com limite do cartão', () => {
    expect(interpretarComandoLimiteDiario('Gastei 150 no mercado')).toBeNull();
    expect(interpretarComandoLimiteDiario('qual o limite do cartão Nubank')).toBeNull();
  });
});

describe('Gasto em moeda estrangeira', () => {
  it('detecta as formas mais comuns', () => {
    expect(detectarValorMoedaEstrangeira('Gastei 40 dólares no free shop')).toMatchObject({ moeda: 'USD', valor: 40 });
    expect(detectarValorMoedaEstrangeira('US$ 12,50 de almoço')).toMatchObject({ moeda: 'USD', valor: 12.5 });
    expect(detectarValorMoedaEstrangeira('paguei €30 no museu')).toMatchObject({ moeda: 'EUR', valor: 30 });
    expect(detectarValorMoedaEstrangeira('gastei 50 mil guaranis em Ciudad del Este')).toMatchObject({ moeda: 'PYG', valor: 50000 });
    expect(detectarValorMoedaEstrangeira('gastei 8.000 pesos argentinos')).toMatchObject({ moeda: 'ARS', valor: 8000 });
    expect(detectarValorMoedaEstrangeira('gastei 3000 pesos chilenos')).toMatchObject({ moeda: 'CLP', valor: 3000 });
  });

  it('ignora gastos em reais', () => {
    expect(detectarValorMoedaEstrangeira('Gastei 40 reais no mercado')).toBeNull();
    expect(detectarValorMoedaEstrangeira('R$ 40 no pix')).toBeNull();
  });

  it('formata o valor original e limpa a descrição', () => {
    expect(formatarValorOriginal('USD', 40)).toBe('US$ 40,00');
    expect(formatarValorOriginal('PYG', 50000)).toBe('₲ 50.000');
    expect(removerTrechoMoeda('Gastei 40 dólares no free shop', '40 dólares')).toBe('Gastei no free shop');
  });
});

describe('Privacidade e aviso de pesquisa', () => {
  it('extrai o DDD com e sem o 55', () => {
    expect(extrairDddTelefone('5546999016003')).toBe('46');
    expect(extrairDddTelefone('46999016003')).toBe('46');
    expect(extrairDddTelefone('+55 (98) 8802-3222')).toBe('98');
    expect(extrairDddTelefone('99016003')).toBe('');
  });

  it('só avisa "pesquisando" quando o pedido parece pedir pesquisa', () => {
    expect(pedidoPareceBuscaNaWeb('me acha passagens pra São Paulo')).toBe(true);
    expect(pedidoPareceBuscaNaWeb('me indica um restaurante barato')).toBe(true);
    expect(pedidoPareceBuscaNaWeb('Oi, tudo bem?')).toBe(false);
    expect(pedidoPareceBuscaNaWeb('quem é você?')).toBe(false);
  });
});
