import { describe, expect, it } from 'vitest';
import { extrairValorDoTexto, numeroPorExtenso, parseNumeroFlexivel, parseValorBR } from './valor-br';
import { limparDescricaoLancamento, parseValor } from './financas-pessoais';
import { detectarValorMoedaEstrangeira } from './financas-pessoais-limite-moeda';

describe('Caso Yasmin (04/12/2026): mesmo separador no milhar e no decimal', () => {
  it('"1.499.43" é R$ 1.499,43, nunca R$ 149.943', () => {
    expect(parseNumeroFlexivel('1.499.43')).toBe(1499.43);
    expect(parseNumeroFlexivel('1,499,43')).toBe(1499.43);
    expect(parseNumeroFlexivel('12.345.6')).toBe(12345.6);
    expect(parseNumeroFlexivel('1.234.567')).toBe(1234567);
    expect(parseValor('Recebi 1.499.43 de salário')).toBe(1499.43);
  });
  it('descrição não fica com pedaço do valor', () => {
    expect(limparDescricaoLancamento('Recebi 1.499.43 de salário')).toBe('Salário');
    expect(limparDescricaoLancamento('Recebi 1.499,43 de salário')).toBe('Salário');
  });
  it('renda "1.621" é R$ 1.621', () => {
    expect(parseValorBR('1.621')).toBe(1621);
  });
});

describe('Número escrito (padrão Real)', () => {
  it('1.000,50 é mil reais e cinquenta centavos, nunca 1,50', () => {
    expect(parseNumeroFlexivel('1.000,50')).toBe(1000.5);
    expect(parseValorBR('1.000,50')).toBe(1000.5);
    expect(parseValor('Gastei 1.000,50 no mercado')).toBe(1000.5);
    expect(parseValor('paguei R$ 1.000,50 de aluguel')).toBe(1000.5);
  });

  it('formatos brasileiros', () => {
    for (const [txt, v] of [
      ['1000,50', 1000.5], ['1.000', 1000], ['8.000', 8000], ['2.293,4', 2293.4], ['2.293,40', 2293.4],
      ['1.234.567,89', 1234567.89], ['99,90', 99.9], ['0,50', 0.5], ['45', 45], ['12500', 12500],
    ] as const) {
      expect(parseNumeroFlexivel(txt), txt).toBe(v);
    }
  });

  it('formato americano e ponto decimal', () => {
    expect(parseNumeroFlexivel('1,000.50')).toBe(1000.5);
    expect(parseNumeroFlexivel('1,000')).toBe(1000);
    expect(parseNumeroFlexivel('12.50')).toBe(12.5);
    expect(parseNumeroFlexivel('8.15')).toBe(8.15);
  });

  it('campos do painel', () => {
    expect(parseValorBR('R$ 2.290,70')).toBe(2290.7);
    expect(parseValorBR('')).toBe(0);
    expect(parseValorBR('abc')).toBe(0);
    expect(parseValorBR('-50,00')).toBe(-50);
  });
});

describe('Valor dentro da frase', () => {
  it('ignora datas, horas, CNPJ, arquivos e telefone', () => {
    expect(parseValor('emitir nota para 12.345.678/0001-90 de 2.500,00')).toBe(2500);
    expect(parseValor('almoço dia 15 às 12:30 foi 48,90')).toBe(48.9);
    expect(parseValor('📄 Comprovante_2026-12-01_144101.pdf')).toBe(0);
    expect(parseValor('liga no (46) 99999-0000 e paga 300')).toBe(300);
  });

  it('quantidade não é valor', () => {
    expect(parseValor('paguei 3 parcelas de 200')).toBe(200);
    expect(parseValor('comprei 2 pizzas de 45')).toBe(45);
    expect(parseValor('10x de 89,90 no cartão')).toBe(89.9);
  });

  it('mil, por extenso e centavos', () => {
    expect(parseValor('ganho 1,5 mil por mês')).toBe(1500);
    expect(parseValor('recebi 2 mil de freela')).toBe(2000);
    expect(parseValor('gastei dois mil e quinhentos no conserto')).toBe(2500);
    expect(parseValor('paguei cento e vinte reais de luz')).toBe(120);
    expect(parseValor('gastei cinquenta centavos no estacionamento')).toBe(0.5);
    expect(parseValor('um almoço no centro')).toBe(0);
    expect(numeroPorExtenso('um milhão e duzentos mil')).toBe(1_200_000);
  });

  it('moeda: Real por padrão, outras quando escritas', () => {
    expect(extrairValorDoTexto('gastei 50 no mercado')).toMatchObject({ valor: 50, moeda: 'BRL', moedaExplicita: false });
    expect(extrairValorDoTexto('paguei US$ 1,000.50 no hotel')).toMatchObject({ valor: 1000.5, moeda: 'USD' });
    expect(extrairValorDoTexto('jantar 80 euros')).toMatchObject({ valor: 80, moeda: 'EUR' });
    expect(extrairValorDoTexto('1,5 mil dólares de passagem')).toMatchObject({ valor: 1500, moeda: 'USD' });
  });

  it('câmbio do Léo entende formato americano e "mil"', () => {
    expect(detectarValorMoedaEstrangeira('Gastei US$ 1,000.50 no free shop')).toMatchObject({ moeda: 'USD', valor: 1000.5 });
    expect(detectarValorMoedaEstrangeira('paguei 1,5 mil dólares')).toMatchObject({ moeda: 'USD', valor: 1500 });
    expect(detectarValorMoedaEstrangeira('40 euros no táxi')).toMatchObject({ moeda: 'EUR', valor: 40 });
  });
});
