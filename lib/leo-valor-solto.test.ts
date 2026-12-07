import { describe, expect, it, vi } from 'vitest';
vi.mock('./prisma', () => ({ default: {} }));
import { ehNumeroDeMenu, fraseDaRespostaValorSolto, valorSoltoDaMensagem } from './leo-valor-solto';
import { pareceRespostaRendaOnboarding } from './financas-pessoais-parametrizacao';
import { extrairRendaEDiaOnboardingTexto } from './financas-pessoais-premium';

describe('Valor solto ("8.173,00")', () => {
  it('reconhece a mensagem que é só um valor, no formato brasileiro', () => {
    expect(valorSoltoDaMensagem('8.173,00')).toBe(8173);
    expect(valorSoltoDaMensagem('R$ 8.173,00')).toBe(8173);
    expect(valorSoltoDaMensagem('8173')).toBe(8173);
    expect(valorSoltoDaMensagem('1.499,43')).toBe(1499.43);
    expect(valorSoltoDaMensagem('8,5 mil')).toBe(8500);
    expect(valorSoltoDaMensagem('50 reais')).toBe(50);
    expect(valorSoltoDaMensagem('gastei 50 no mercado')).toBe(0);
    expect(valorSoltoDaMensagem('Renda média 8.173,00 dia 30')).toBe(0);
  });
  it('1 a 10 é resposta de menu', () => {
    expect(ehNumeroDeMenu('8')).toBe(true);
    expect(ehNumeroDeMenu('10')).toBe(true);
    expect(ehNumeroDeMenu('11')).toBe(false);
    expect(ehNumeroDeMenu('8.173,00')).toBe(false);
  });
  it('a resposta vira a frase certa', () => {
    expect(fraseDaRespostaValorSolto('1', 8173)).toBe('gastei 8173');
    expect(fraseDaRespostaValorSolto('2', 8173)).toBe('recebi 8173');
    expect(fraseDaRespostaValorSolto('3', 8173)).toBe('meu salário é 8173');
    expect(fraseDaRespostaValorSolto('salário dia 30', 8173)).toBe('meu salário é 8173 dia 30');
    expect(fraseDaRespostaValorSolto('mercado', 1499.43)).toBe('gastei 1499,43 mercado');
    expect(fraseDaRespostaValorSolto('recebi do cliente João', 300)).toBe('recebi 300 do cliente João');
    expect(fraseDaRespostaValorSolto('50', 8173)).toBeNull();
    expect(fraseDaRespostaValorSolto('o que é isso?', 8173)).toBeNull();
  });
  it('no cadastro, na pergunta da renda, "8.173,00" sozinho é a renda', () => {
    expect(pareceRespostaRendaOnboarding('8.173,00')).toBe(true);
    expect(extrairRendaEDiaOnboardingTexto('8.173,00').rendaMensal).toBe(8173);
    expect(extrairRendaEDiaOnboardingTexto('r$ 8.173,00').rendaMensal).toBe(8173);
  });
});
