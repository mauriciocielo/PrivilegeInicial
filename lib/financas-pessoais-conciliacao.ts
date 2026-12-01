// ============================================================
// FUNÇÕES PURAS DE CONCILIAÇÃO BANCÁRIA & SALDO DE EXTRATO PF
// ============================================================
// Compartilhadas entre APIs do servidor, Painel Web e testes unitários
// (sem imports de Prisma/servidor para uso seguro em Client Components).

/** Calcula os totais e saldo projetado da conta bancária para uma prévia de conciliação de extrato. */
export function calcularResumoConciliacaoBancaria(params: {
  saldoAtualConta: number;
  itens: Array<{
    selecionado: boolean;
    tipo: 'receita' | 'despesa';
    valor: number;
    acaoConciliacao?: 'novo' | 'baixar_pendente' | 'ignorar';
  }>;
}): {
  qtdSelecionados: number;
  qtdNovos: number;
  qtdBaixarPendentes: number;
  totalCreditos: number;
  totalDebitos: number;
  resultadoLiquido: number;
  saldoProjetado: number;
} {
  let qtdSelecionados = 0;
  let qtdNovos = 0;
  let qtdBaixarPendentes = 0;
  let totalCreditos = 0;
  let totalDebitos = 0;

  for (const it of params.itens) {
    if (!it.selecionado) continue;
    const v = Math.max(0, Number(it.valor) || 0);
    qtdSelecionados++;
    if (it.acaoConciliacao === 'baixar_pendente') qtdBaixarPendentes++;
    else qtdNovos++;
    if (it.tipo === 'receita') totalCreditos += v;
    else totalDebitos += v;
  }

  const creditosArr = Math.round(totalCreditos * 100) / 100;
  const debitosArr = Math.round(totalDebitos * 100) / 100;
  const resultadoLiquido = Math.round((creditosArr - debitosArr) * 100) / 100;
  const saldoAtual = Number(params.saldoAtualConta) || 0;
  const saldoProjetado = Math.round((saldoAtual + resultadoLiquido) * 100) / 100;

  return {
    qtdSelecionados,
    qtdNovos,
    qtdBaixarPendentes,
    totalCreditos: creditosArr,
    totalDebitos: debitosArr,
    resultadoLiquido,
    saldoProjetado,
  };
}

/** Calcula o saldo acumulado linha a linha do extrato bancário a partir de um saldo inicial do período. */
export function calcularSaldoAcumuladoExtrato<
  T extends { id: string; data: string; tipo: 'receita' | 'despesa'; valor: number; status: string }
>(lancamentos: T[], saldoInicioPeriodo: number): Map<string, number | null> {
  const mapa = new Map<string, number | null>();
  const ordenadosAsc = [...lancamentos].sort((a, b) => a.data.localeCompare(b.data));
  let saldoCorrente = Math.round((Number(saldoInicioPeriodo) || 0) * 100) / 100;

  for (const l of ordenadosAsc) {
    if (l.status !== 'pago') {
      mapa.set(l.id, null);
      continue;
    }
    const v = Math.abs(Number(l.valor) || 0);
    saldoCorrente = Math.round((saldoCorrente + (l.tipo === 'receita' ? v : -v)) * 100) / 100;
    mapa.set(l.id, saldoCorrente);
  }

  return mapa;
}
