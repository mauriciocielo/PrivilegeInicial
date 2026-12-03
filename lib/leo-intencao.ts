// ============================================================
// INTENÇÃO DA MENSAGEM — funções puras (navegador e servidor)
// ============================================================
// "Isso é um lançamento ou não?" Usado pelo Léo e pelos módulos de Obras, Agro e Logística.
// Sem dependências (nada de banco), para poder rodar também no painel.

/**
 * A pessoa está dizendo que um gasto NÃO aconteceu ("não teve gasto de 14 reais", "não gastei nada",
 * "isso não foi gasto"). Caso real do Emanuel: a frase virou um gasto de R$ 14.
 */
export function negaGasto(texto: string): boolean {
  const t = String(texto || '').toLowerCase();
  return (
    /\bn[aã]o\s+(teve|tive|houve|h[aá]|fiz|gastei|paguei|comprei|ocorreu|aconteceu|existe|existiu)\b[^.!?]{0,40}\b(gasto|pagamento|compra|despesa|valor|lan[cç]amento|reais|r\$|\d)/.test(t) ||
    /\bn[aã]o\s+(foi|era|[eé])\s+(um\s+)?(gasto|despesa|pagamento|compra|lan[cç]amento)\b/.test(t) ||
    /\b(gasto|valor|lan[cç]amento|pagamento)\b[^.!?]{0,40}\bn[aã]o\s+(ocorreu|aconteceu|existiu|houve|teve)\b/.test(t)
  );
}

/**
 * A mensagem tem número mas NÃO é um gasto/receita para anotar: pergunta, pedido, correção, resumo,
 * nome de arquivo, resposta de cadastro. Antes, para assinante do Léo, qualquer número virava gasto.
 * Casos reais (01-02/12/2026): "E 220 ou 110?", "Esse mês eu só gastei 5,00", "Eu quero que você
 * apague os gastos de 14,00", "agende um pagamento do eletricista de 150 reais", "o valor é 2.293,4",
 * "3000 varia os dias", "📄 Comprovante_2026-12-01_144101.pdf", "Agende um teste hoje às 14hr".
 */
export function mensagemNaoEhLancamento(texto: string): boolean {
  const semArquivo = String(texto || '')
    .replace(/📄\s*\S+\.(pdf|jpe?g|png|webp|heic|docx?|xlsx?|csv|txt|ofx)\b/gi, ' ')
    .replace(/\[An[aá]lise da imagem[\s\S]*$/i, ' ')
    .trim();
  if (!semArquivo) return true;
  const t = semArquivo.toLowerCase();
  if (/\?\s*$/.test(t)) return true;
  if (/^(qual|quais|quanto|quantos|quantas|quando|como|onde|por\s*que|porque|ser[aá]|e\s+(se|o|a|os|as|\d)|tem\s+como|d[aá]\s+pra|pode|posso|consegue|voc[eê]\s+(pode|consegue|sabe))(?![a-zà-ÿ])/.test(t)) return true;
  if (/^(apag|exclu|delet|remov|cancel|desfa|edit|alter|mud[ae]|corrig|troc|agend|marc|lembr|me\s+lembr|me\s+avis|avis[ae]|quero\s+que|preciso\s+que|gostaria\s+que|fa[cç]a|faz\s+(um|uma|o|a)|mostr|list[ae]|veja|monta|monte|planej|pesquis|busc|procur|envi[ae]|me\s+(envi|mostr|mand|diz|fal[ae]|pass[ae]|d[aáê])|manda\s+(o|a|um|uma|em|pra|para))/.test(t)) return true;
  if (/\b(quero\s+que\s+voc[eê]|voc[eê]\s+(pode|poderia|consegue)|apague|exclua|cancele|delete)\b/.test(t)) return true;
  if (negaGasto(t)) return true;
  if (/\b(s[oó]|somente|apenas)\s+(gastei|tive|teve|tenho|tem)\b|\bn[aã]o\s+teve\s+mais\b|\b(n?o\s+)?m[eê]s\s+todo\b/.test(t)) return true;
  if (/^(o\s+)?valor\s+(é|e|era|foi|correto|certo)(?![a-zà-ÿ])/.test(t)) return true;
  if (/\bvaria(m)?\s+(os\s+)?dias?\b/.test(t)) return true;
  return false;
}

/** Tira da frase o trecho que nega o gasto, para o resto ("mas amanhã tenho corte às 11:15") ser lido sozinho. */
export function removerTrechoNegado(texto: string): string {
  return String(texto || '')
    .replace(/\bn[aã]o\s+(teve|tive|houve|h[aá]|fiz|gastei|paguei|comprei|ocorreu|aconteceu|foi|era)\b[^.!?;]*?(?=,?\s*\b(mas|por[eé]m|s[oó]\s+que|e\s+sim)\b|[.!?;]|$)/gi, ' ')
    .replace(/\b(o\s+)?(gasto|valor|lan[cç]amento|pagamento)\b[^.!?;]*?\bn[aã]o\s+(ocorreu|aconteceu|existiu|houve|teve)\b/gi, ' ')
    .replace(/^\s*[,;]?\s*(mas|por[eé]m|s[oó]\s+que)\b/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
