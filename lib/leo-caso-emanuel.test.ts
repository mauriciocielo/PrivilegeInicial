// Casos reais da conversa do Emanuel em 01/12/2026 (noite), que viraram erro em produção.
import { describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));

import { negaGasto, pareceCompromissoAgenda, removerTrechoNegado, tratarComplementoAgenda } from './leo-premium-dia';
import { iaAnunciaAcaoQueNaoFez } from './financas-pessoais-aprendizado';
import { hojeBrasilia } from './nfse/dps';

describe('Caso Emanuel: "não teve gasto" não vira gasto', () => {
  const frase = 'Não teve gasto de 14 reais, mas amanhã haverá corte de cabelo na barbearia às 11:15. Porque uma coisa não tem nada a ver com a outra';

  it('reconhece que o gasto foi negado', () => {
    expect(negaGasto(frase)).toBe(true);
    expect(negaGasto('O valor de 14,00 de hoje; tem que cancelar, não ocorreu')).toBe(true);
    expect(negaGasto('não gastei nada hoje')).toBe(false); // sem valor nem gasto citado: não há o que apagar
    expect(negaGasto('isso não foi gasto')).toBe(true);
    expect(negaGasto('Gastei 14 reais no café')).toBe(false);
    expect(negaGasto('não esquece de pagar a luz de 200 reais')).toBe(false);
  });

  it('o resto da frase é um compromisso da agenda', () => {
    expect(removerTrechoNegado(frase)).toMatch(/^amanhã haverá corte de cabelo/i);
    expect(pareceCompromissoAgenda(frase)).toBe(true);
  });

  it('corte de cabelo e barbearia são compromisso', () => {
    expect(pareceCompromissoAgenda('Grava na agenda amanhã, às 11:15 cortar cabelo')).toBe(true);
    expect(pareceCompromissoAgenda('amanhã tenho barbearia às 9h')).toBe(true);
    expect(pareceCompromissoAgenda('paguei 40 reais no corte de cabelo')).toBe(false);
  });
});

describe('Caso Emanuel: pedido sobre valor não vira "local" do compromisso', () => {
  it('não completa a agenda com uma frase sobre dinheiro/cancelamento', async () => {
    for (const t of ['O valor de 14,00 de hoje; tem que cancelar, não ocorreu', 'cancela', 'apaga aquele de 14 reais', 'isso está errado']) {
      expect(await tratarComplementoAgenda('phone:00000000', t), t).toBeNull();
    }
  });
});

describe('Caso Emanuel: a IA não pode dizer que fez o que não fez', () => {
  it('pega os anúncios falsos que saíram para o cliente', () => {
    expect(iaAnunciaAcaoQueNaoFez('✅ *Lançamento cancelado!*\n• *Descrição:* “Hoje tem gravação”')).toBe(true);
    expect(iaAnunciaAcaoQueNaoFez('✅ *Registro cancelado!*\nO lançamento de R$ 14,00 de hoje foi removido da sua agenda e do seu controle financeiro.')).toBe(true);
    expect(iaAnunciaAcaoQueNaoFez('Pronto, já apaguei o gasto.')).toBe(true);
  });

  it('não bloqueia respostas normais', () => {
    expect(iaAnunciaAcaoQueNaoFez('Hoje em Chapecó a máxima é 29 °C, com chance de chuva à tarde.')).toBe(false);
    expect(iaAnunciaAcaoQueNaoFez('Para cancelar um lançamento, mande "apaga o último gasto".')).toBe(false);
    expect(iaAnunciaAcaoQueNaoFez('Você gastou R$ 320 com mercado este mês.')).toBe(false);
  });
});

describe('Caso Emanuel: data do lançamento à noite', () => {
  it('21h12 de 01/12 em Brasília ainda é 01/12 (o servidor em UTC já estava em 02/12)', () => {
    expect(hojeBrasilia(new Date('2026-12-02T00:12:29Z'))).toBe('2026-12-01');
    expect(hojeBrasilia(new Date('2026-12-02T03:00:00Z'))).toBe('2026-12-02');
  });
});
