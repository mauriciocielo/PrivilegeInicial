export const simulacoes = [
  [
    "Ponto de equilíbrio",
    "Custos e despesas fixos (R$)|Margem de contribuição (%)",
    "Receita mínima",
    "Fixos divididos pela margem em decimal. Supõe mix de vendas constante e margem positiva até 100%.",
  ],
  [
    "Margem de contribuição",
    "Vendas (R$)|Custos e despesas variáveis (R$)",
    "Margem em %",
    "Vendas menos gastos variáveis, divididos pelas vendas positivas, em percentual. Ainda é preciso cobrir os gastos fixos.",
  ],
  [
    "Formação de preço",
    "Custo unitário (R$)|Taxas e impostos (%)|Margem desejada (%)",
    "Preço unitário",
    "Custo dividido por 1 menos taxas e margem em decimais. A soma precisa ser menor que 100%. Inclua o rateio de fixos no custo.",
  ],
  [
    "Lucratividade",
    "Receita líquida (R$)|Lucro líquido (R$)",
    "Lucratividade em %",
    "Lucro líquido dividido pela receita líquida positiva, em percentual. Use o mesmo período. Um prejuízo deve ser negativo.",
  ],
  [
    "Necessidade de capital de giro",
    "Estoques (R$)|Valores a receber (R$)|Fornecedores a pagar (R$)",
    "Necessidade estimada",
    "Estoques mais recebíveis menos fornecedores em uma data. Exclui outros saldos operacionais.",
  ],
  [
    "Diagnóstico de saúde financeira",
    "Ativo circulante (R$)|Passivo circulante (R$)",
    "Liquidez corrente",
    "Ativo circulante dividido pelo passivo circulante positivo. Abaixo de 1, os ativos de curto prazo não cobrem essas obrigações. O índice não avalia vencimentos, qualidade dos ativos nem rentabilidade.",
  ],
  [
    "Fluxo de caixa",
    "Saldo inicial (R$)|Entradas (R$)|Saídas (R$)",
    "Saldo projetado",
    "Saldo inicial mais entradas menos saídas previstas para um período. Desconsidere vendas ainda sem recebimento previsto nesse intervalo.",
  ],
];
export function calcular(i: number, v: number[]) {
  if (
    v.length !== simulacoes[i][1].split("|").length ||
    v.some(
      (x, j) =>
        !Number.isFinite(x) ||
        (x < 0 && !((i === 3 && j === 1) || (i === 6 && j === 0))),
    )
  )
    return null;
  const [a, b, c] = v;
  const n = [
    b <= 100 ? (a * 100) / b : NaN,
    ((a - b) * 100) / a,
    b + c < 100 ? (a * 100) / (100 - b - c) : NaN,
    (b * 100) / a,
    a + b - c,
    a / b,
    a + b - c,
  ][i];
  return Number.isFinite(n) ? n : null;
}
