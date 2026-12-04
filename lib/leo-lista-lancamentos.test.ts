import { describe, expect, it } from 'vitest';
import { extrairListaLancamentos } from './leo-lista-lancamentos';
import { parseListaContasFixasTexto } from './financas-pessoais-premium';

describe('Lista de contas fixas: milhar', () => {
  it('"Aluguel - 1.200" é R$ 1.200, não R$ 1,20', () => {
    const r = parseListaContasFixasTexto('Contas fixas:\nAluguel - 1.200\nLuz - 180,50\nTodos com vencimento pra dia 10');
    expect(r.itens.map((i) => i.valor)).toEqual([1200, 180.5]);
  });

  it('mensagem real da Yasmin: "Moto 370,00" sem traço e sem dia; seções de receita e gastos ficam de fora', () => {
    const msg =
      'Contas fixas \nMoto 370,00\nÁlbum 184,00\nPenteadeira 476,00\nCrédito 30,00\nSeguro de vida 30,00\nInternet 50,00\nNetflix 30,00\nAcademia 100,00\nCílios 90,00\nFALTAM PARA PAGAR DAS CONTAS FIXAS\nacademia \nÁlbum\nCílios\nO RESTANTE ESTÁ PAGO\n\n\n\nOQUE RECEBI\n1.499,43 (salário)(foi para as contas fixas)\n161,00 (pensão) (foi para as contas fixas)\n240,00 (not q vendi) ( foi para caixinha)\n\n\nOQUE GASTEI A PARTE DAS CONTAS FIXAS\n\n8,96 de Uber\n7,93 de uber\n15,35 do mercado';
    const r = parseListaContasFixasTexto(msg);
    expect(r.itens.map((i) => `${i.descricao} ${i.valor}`)).toEqual([
      'Moto 370', 'Álbum 184', 'Penteadeira 476', 'Crédito 30', 'Seguro de vida 30', 'Internet 50', 'Netflix 30', 'Academia 100', 'Cílios 90',
    ]);
    expect(r.diaPadrao).toBeNull();
  });
});

const resumo = (t: string) =>
  extrairListaLancamentos(t)?.itens.map((i) => `${i.tipo === 'receita' ? '+' : '-'}${i.valor} ${i.descricao}`) ?? null;

describe('Lista de lançamentos numa mensagem (sem IA)', () => {
  it('caso Yasmin: uma linha por item, com receita no meio', () => {
    expect(
      resumo('8,96 de Uber\n161 que recebi do meu pai \n7,93 de uber\n5,94 de uber\n15,35 do mercado\n19,22 do mercado\n9 compra AliExpress \n7,94 Uber')
    ).toEqual([
      '-8.96 Uber',
      '+161 Recebido do meu pai',
      '-7.93 Uber',
      '-5.94 Uber',
      '-15.35 Mercado',
      '-19.22 Mercado',
      '-9 Compra AliExpress',
      '-7.94 Uber',
    ]);
  });

  it('formato "Item - valor", "Item: valor", com marcadores e cabeçalho', () => {
    expect(resumo('Gastos de hoje:\n- Mercado - 50\n• Farmácia: 32,90\n3) Uber 18\nPadaria R$ 1.250,00')).toEqual([
      '-50 Mercado',
      '-32.9 Farmácia',
      '-18 Uber',
      '-1250 Padaria',
    ]);
  });

  it('numa linha só, separada por vírgula e "e"', () => {
    expect(resumo('Paguei hoje: 50 mercado, 30 farmácia e 20 de uber')).toEqual(['-50 Mercado', '-30 Farmácia', '-20 Uber']);
    expect(resumo('gastei 12,50 no lanche, 8,90 de café e 100 na farmácia')).toEqual(['-12.5 Lanche', '-8.9 Café', '-100 Farmácia']);
  });

  it('cabeçalho de recebimentos vira receita', () => {
    expect(resumo('Recebimentos:\nCliente João 300\nCliente Ana 450,50')).toEqual(['+300 Cliente João', '+450.5 Cliente Ana']);
  });

  it('item sem valor fica avisado, não some', () => {
    const r = extrairListaLancamentos('Mercado 50\nSeguro de vida -\nUber 20');
    expect(r?.itens.length).toBe(2);
    expect(r?.semValor).toEqual(['Seguro de vida']);
  });

  it('não é lista: um gasto só, pergunta, meta/limite, negação, foto', () => {
    expect(extrairListaLancamentos('gastei 50 no mercado')).toBeNull();
    expect(extrairListaLancamentos('comprei arroz e feijão por 30')).toBeNull();
    expect(extrairListaLancamentos('quanto gastei de 50 e 30?')).toBeNull();
    expect(extrairListaLancamentos('meta de alimentação 800 e limite diário 50')).toBeNull();
    expect(extrairListaLancamentos('não gastei 50 nem 30 hoje')).toBeNull();
    expect(extrairListaLancamentos('[Análise da imagem enviada pelo cliente: total 50, troco 10]')).toBeNull();
    expect(extrairListaLancamentos('comprei 2 pizzas de 45')).toBeNull();
  });
});
