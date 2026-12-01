// ============================================================
// PRAZOS DE ATENDIMENTO (SLA) — padrão único do sistema
// ============================================================
// Dias úteis = segunda a sexta (feriados ainda não contam). Expediente até 18h de Brasília.
// Usado na fila do contador do Léo e nos chamados de suporte.

const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const BRT_MS = 3 * 60 * 60 * 1000;

const ehDiaUtil = (brt: Date) => brt.getUTCDay() !== 0 && brt.getUTCDay() !== 6;

/** N dias úteis depois da data, às 18h de Brasília. */
export function adicionarDiasUteis(criadoEm: Date, dias: number): Date {
  const brt = new Date(criadoEm.getTime() - BRT_MS);
  let restantes = dias;
  while (restantes > 0) {
    brt.setUTCDate(brt.getUTCDate() + 1);
    if (ehDiaUtil(brt)) restantes--;
  }
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), 21, 0, 0));
}

/**
 * Prazo de um chamado de suporte pela prioridade:
 * - urgente: no mesmo dia útil até 18h (aberto até 14h); depois disso, até 12h do próximo dia útil
 * - normal: 1 dia útil, até 18h
 */
export function prazoChamado(prioridade: string, criadoEm: Date): Date {
  if (prioridade !== 'urgente') return adicionarDiasUteis(criadoEm, 1);
  const brt = new Date(criadoEm.getTime() - BRT_MS);
  if (ehDiaUtil(brt) && brt.getUTCHours() < 14) {
    return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate(), 21, 0, 0));
  }
  const prox = adicionarDiasUteis(criadoEm, 1);
  return new Date(prox.getTime() - 6 * 60 * 60 * 1000); // 12h em vez de 18h
}

/** "quinta (03/12), até as 18h" */
export function descreverPrazo(prazo: Date): string {
  const brt = new Date(prazo.getTime() - BRT_MS);
  const dd = String(brt.getUTCDate()).padStart(2, '0');
  const mm = String(brt.getUTCMonth() + 1).padStart(2, '0');
  const hh = brt.getUTCHours();
  return `${DIAS_SEMANA[brt.getUTCDay()]} (${dd}/${mm}), até as ${hh}h`;
}
