import { describe, expect, it } from 'vitest';
import { installmentDate, periodAnalysis, weeklyPayments } from './portal-finance';
import { readPreferences, recordVisit, shortcuts } from './portal-preferences';

describe('Resumo do portal', () => {
  it('conta sete dias de São Paulo, excluindo receitas, realizados e transferências', () => {
    const base = { data: '2026-12-31', valor: 12.39, tipo: 'despesa', status: 'previsto', planoContaId: 'a' };
    const payments = weeklyPayments([
      base, { ...base, data: '2027-01-06', valor: 10.01 }, { ...base, data: '2027-01-07' },
      { ...base, data: '2026-12-30' }, { ...base, tipo: 'receita' }, { ...base, status: 'realizado' },
      { ...base, planoContaId: 'transf' }, { ...base, planoContaId: 'b' },
    ], [{ id: 'b', tipo: 'transferencia' }], new Date('2027-01-01T01:00:00Z'));
    expect(payments).toEqual({ qtd: 2, valor: 22.4 });
  });
  it('separa a variação de receitas da variação de despesas', () => {
    expect(periodAnalysis({ receitas: 200, despesas: 150 }, { receitas: 180, despesas: 170 }))
      .toEqual({ result: 50, revenueChange: 20, expenseChange: -20, change: 40, margin: 25 });
  });
  it('não apresenta margem fictícia quando a receita é zero', () => {
    const zero = { receitas: 0, despesas: 0 };
    expect(periodAnalysis(zero, zero).margin).toBeNull();
  });
  it.each([
    ['2026-01-31', 1, '2026-02-28'], ['2024-01-31', 1, '2024-02-29'],
    ['2026-01-31', 2, '2026-03-31'], ['2026-12-30', 1, '2027-01-30'],
  ] as const)('mantém a competência de %s + %i', (date, offset, expected) => {
    expect(installmentDate(date, offset)).toBe(expected);
  });
});

describe('Atalhos', () => {
  it('restaura preferências inválidas sem quebrar a navegação', () => {
    expect(readPreferences('{')).toEqual(readPreferences(null));
  });
  it('não grava identificadores, parâmetros de consulta ou outro portal', () => {
    let state = readPreferences(null);
    for (const path of ['/cliente/agenda','/consultor/agenda','/cliente/agenda?id=1','/cliente/pessoa/1']) {
      state = recordVisit(state, path, 'cliente');
    }
    expect(state.recent).toEqual(['/cliente/agenda']);
  });
  it('oculta atalhos revogados, mantém ordem e elimina duplicações', () => {
    const menu = [{ href: '/cliente/dashboard' }, { href: '/cliente/agenda' }];
    expect(shortcuts(menu, ['/cliente/agenda','/cliente/privado','/cliente/dashboard','/cliente/agenda']))
      .toEqual([menu[1], menu[0]]);
  });
});
