/**
 * Lê um valor digitado no formato brasileiro.
 * "2.290,70" → 2290.7 · "8.000" → 8000 · "1.234.567" → 1234567 · "99,90" → 99.9 · "8.15" → 8.15 · "R$ 50" → 50
 * Antes, as telas usavam parseFloat(x.replace(',', '.')): "2.290,70" virava 2,29 e "8.000" virava 8.
 */
export function parseValorBR(entrada: unknown): number {
  if (typeof entrada === 'number') return Number.isFinite(entrada) ? entrada : 0;
  let t = String(entrada ?? '').trim().replace(/[R$\s ]/g, '');
  if (!t) return 0;
  const negativo = /^-/.test(t);
  t = t.replace(/^[-+]/, '');
  if (t.includes(',')) {
    t = t.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '');
  }
  const n = parseFloat(t);
  if (!Number.isFinite(n)) return 0;
  return negativo ? -n : n;
}
