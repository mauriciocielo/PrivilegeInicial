// Casos reais da auditoria de todas as conversas do Léo (30/11 a 02/12/2026).
// Todo erro encontrado pela sentinela entra aqui antes de ser marcado como resolvido.
import { describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));

import { mensagemNaoEhLancamento } from './leo-premium-dia';
import { iaAnunciaAcaoQueNaoFez } from './financas-pessoais-aprendizado';
import { pareceRespostaRendaOnboarding, pareceRespostaOcupacaoOnboarding } from './financas-pessoais-parametrizacao';
import { descricaoLancamentoSuspeita, detectarAnomaliasConversa } from './leo-sentinela';
import { parseValorBR } from './valor-br';

describe('Número na mensagem não é gasto (casos reais)', () => {
  it('perguntas, pedidos, correções e resumos com número não viram gasto', () => {
    for (const t of [
      'E 220 ou 110?',
      'Esse mês eu só gastei 5,00. Não teve mais gastos além disso',
      'Eu quero que você apague os gastos de 14,00 só tem um gasto o mês todo de 5,00',
      'agende um pagamento do eletrecista para semana que vem de 150 reais',
      'Agende um teste hoje às 14hr',
      'o valor é 2.293,4',
      '3000 varia os dias, mas dentre a primeira sexta do mês',
      '📄 Comprovante_2026-12-01_144101.pdf',
      'Não teve gasto de 14 reais, mas amanhã haverá corte de cabelo na barbearia às 11:15',
      'O valor de 14,00 de hoje; tem que cancelar, não ocorreu',
      'quanto gastei dia 15?',
      'me mostra os gastos de 2025',
      'editar o lançamento de 50 para mercado',
    ]) {
      expect(mensagemNaoEhLancamento(t), t).toBe(true);
    }
  });

  it('gasto e receita de verdade continuam sendo anotados', () => {
    for (const t of [
      'Gastei 1.500 no aluguel',
      'gastei 50 em mercado',
      '50,00 combustivel',
      'Paguei 5 reais de multa de trânsito',
      'Almoço 45 no pix pela Conta Sicredi',
      'Uber 23,50',
      'Mercado 85',
      'Recebi 3000 de salário',
      'Lança 50 de mercado',
      'Pix de 120 pro João do conserto',
    ]) {
      expect(mensagemNaoEhLancamento(t), t).toBe(false);
    }
  });
});

describe('Cadastro: resposta de renda do João', () => {
  it('"3000 varia os dias, mas dentre a primeira sexta do mês" é resposta de renda', () => {
    expect(pareceRespostaRendaOnboarding('3000 varia os dias, mas dentre a primeira sexta do mês')).toBe(true);
    expect(pareceRespostaRendaOnboarding('Ganho 4.500 todo dia 5')).toBe(true);
    expect(pareceRespostaRendaOnboarding('Vendi 850 pro Marcos pra receber dia 20')).toBe(false);
  });

  it('pedido no meio do cadastro não vira profissão', () => {
    expect(pareceRespostaOcupacaoOnboarding('me envie em audio')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('editar o lançamento para mercado')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('Sou CLT, vendedor de materiais de construção')).toBe(true);
  });
});

describe('IA anunciando ação que não fez (casos reais)', () => {
  it('pega os anúncios falsos', () => {
    for (const t of [
      '✅ *Alerta de preço cancelado!*\nSe precisar de outra pesquisa, é só falar.',
      '🧾 *Gasto cancelado*\n• Valor: R$ 2.293,40\n\nO registro foi removido do seu balanço.',
      '✅ Fatura registrada no seu histórico. Se precisar de algo mais, é só falar!',
      'Pronto, já agendei pra você.',
    ]) {
      expect(iaAnunciaAcaoQueNaoFez(t), t).toBe(true);
    }
  });
  it('não bloqueia explicações', () => {
    expect(iaAnunciaAcaoQueNaoFez('Você tem 3 contas registradas para dezembro, somando R$ 900.')).toBe(false);
    expect(iaAnunciaAcaoQueNaoFez('A Pizzaria Luthi abre às 19h e o rodízio custa em média R$ 50.')).toBe(false);
  });
});

describe('Valor digitado no painel (casos reais da Karen e da Elizabete)', () => {
  it('lê o formato brasileiro', () => {
    expect(parseValorBR('2.290,70')).toBe(2290.7);
    expect(parseValorBR('8.000')).toBe(8000);
    expect(parseValorBR('8.150')).toBe(8150);
    expect(parseValorBR('1.234.567,89')).toBe(1234567.89);
    expect(parseValorBR('99,90')).toBe(99.9);
    expect(parseValorBR('8.15')).toBe(8.15);
    expect(parseValorBR('R$ 50')).toBe(50);
    expect(parseValorBR('')).toBe(0);
    expect(parseValorBR('abc')).toBe(0);
  });
});

describe('Sentinela', () => {
  const t0 = new Date('2026-12-02T00:10:00Z').getTime();
  const m = (min: number, fromMe: boolean, texto: string) => ({ fromMe, texto, em: new Date(t0 + min * 60000) });

  it('acha os erros da conversa do Emanuel', () => {
    const a = detectarAnomaliasConversa([
      m(0, false, 'Não teve gasto de 14 reais, mas amanhã haverá corte de cabelo na barbearia às 11:15'),
      m(0.1, true, '✅ *Gasto pessoal anotado!*\n• *Valor:* R$ 14,00'),
      m(1, false, 'Eu quero que você apague os gastos de 14,00'),
      m(1.1, true, 'Vou chamar alguém da nossa equipe, que te responde por aqui mesmo!'),
      m(2, false, 'Eu quero que você apague os gastos de 14,00'),
    ]);
    const tipos = a.map((x) => x.tipo);
    expect(tipos).toContain('gasto_suspeito');
    expect(tipos).toContain('resposta_proibida');
    expect(tipos).toContain('repeticao');
  });

  it('cliente dizendo "não" logo depois de uma resposta é correção', () => {
    const a = detectarAnomaliasConversa([m(0, false, 'Grava na agenda'), m(0.1, true, '📍 Anotado na agenda'), m(1, false, 'não')]);
    expect(a.map((x) => x.tipo)).toEqual(['correcao_cliente']);
  });

  it('conversa normal não gera alerta', () => {
    expect(
      detectarAnomaliasConversa([
        m(0, false, 'Gastei 50 no mercado'),
        m(0.1, true, '✅ *Gasto pessoal anotado!*\n• *Valor:* R$ 50,00'),
        m(5, false, 'Meu resumo do mês'),
        m(5.1, true, '💰 *Resumo Financeiro Pessoal*'),
      ])
    ).toEqual([]);
  });

  it('descrição de lançamento estranha', () => {
    expect(descricaoLancamentoSuspeita('Hoje tem gravação no alagado de uma casa, às :30')).toBe(true);
    expect(descricaoLancamentoSuspeita('Agende um pagamento do eletrecista para semana que vem de')).toBe(true);
    expect(descricaoLancamentoSuspeita('E ou 110?')).toBe(true);
    expect(descricaoLancamentoSuspeita('Mercado')).toBe(false);
    expect(descricaoLancamentoSuspeita('Multa de trânsito')).toBe(false);
  });
});
