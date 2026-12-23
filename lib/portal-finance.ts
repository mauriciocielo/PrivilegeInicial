export interface PeriodTotals { receitas: number; despesas: number }

export function weeklyPayments(
  entries: { data: string; status: string; tipo: string; valor: number; planoContaId: string }[],
  plans: { id: string; tipo: string }[],
  now = new Date(),
) {
  const start = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
  const until = new Date(Date.parse(start + 'T00:00:00Z') + 7 * 86400000).toISOString().slice(0, 10);
  const transfers = new Set(['transf', ...plans.filter(p => p.tipo === 'transferencia').map(p => p.id)]);
  let cents = 0;
  let qtd = 0;
  for (const entry of entries) {
    if (entry.status !== 'previsto' || entry.tipo !== 'despesa' || transfers.has(entry.planoContaId)) continue;
    if (entry.data < start || entry.data >= until) continue;
    cents += Math.round(entry.valor * 100);
    qtd++;
  }
  return { qtd, valor: cents / 100 };
}

export function periodAnalysis(current: PeriodTotals, previous: PeriodTotals) {
  const cents = (value: number) => Math.round(value * 100);
  const result = cents(current.receitas) - cents(current.despesas);
  const revenueChange = cents(current.receitas) - cents(previous.receitas);
  const expenseChange = cents(current.despesas) - cents(previous.despesas);
  return {
    result: result / 100,
    revenueChange: revenueChange / 100,
    expenseChange: expenseChange / 100,
    change: (revenueChange - expenseChange) / 100,
    margin: current.receitas > 0 ? result / current.receitas : null,
  };
}

export function installmentDate(date: string, offset: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + offset, Math.min(day, last))).toISOString().slice(0, 10);
}
