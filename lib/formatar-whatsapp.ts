/**
 * Converte o Markdown que as IAs costumam devolver (tabelas, **negrito**, ### títulos, citações【1†L5】)
 * para o formato que o WhatsApp entende (*negrito*, _itálico_, linhas com •).
 * Textos que já estão no padrão do WhatsApp passam sem mudança.
 */
export function formatarTextoParaWhatsApp(texto: string): string {
  if (!texto) return texto;

  const linhas = texto
    // Marcas de citação da busca na web: 【1†L5-L18】 / 【2】
    .replace(/【[^】]*】/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .split(/\r?\n/);

  const saida: string[] = [];
  let cabecalhoTabela: string[] | null = null;

  for (const linhaOriginal of linhas) {
    const linha = linhaOriginal.trimEnd();
    const ehLinhaTabela = /^\s*\|.*\|\s*$/.test(linha);

    if (ehLinhaTabela) {
      const celulas = linha
        .trim()
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim().replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1'));
      // Linha separadora |---|:---:|
      if (celulas.every((c) => /^:?-{2,}:?$/.test(c) || c === '')) continue;
      if (!cabecalhoTabela) {
        cabecalhoTabela = celulas;
        continue;
      }
      const partes = celulas
        .map((c, i) => {
          if (!c) return '';
          const titulo = cabecalhoTabela?.[i];
          return i === 0 || !titulo ? c : `${titulo}: ${c}`;
        })
        .filter(Boolean);
      saida.push(`• ${partes.join(' · ')}`);
      continue;
    }
    cabecalhoTabela = null;

    // Linhas horizontais "---" / "***"
    if (/^\s*([-*_])\1{2,}\s*$/.test(linha)) continue;

    // Títulos "### Texto" viram negrito
    const titulo = linha.match(/^\s*#{1,6}\s+(.*)$/);
    if (titulo) {
      const t = titulo[1].replace(/\*+/g, '').trim();
      saida.push(t ? `*${t}*` : '');
      continue;
    }

    let convertida = linha
      // Citação "> texto" vira texto normal
      .replace(/^\s*>\s?/, '')
      // Listas "- item" / "* item" viram "• item"
      .replace(/^(\s*)[-*]\s+(?=\S)/, '$1• ')
      // **negrito** / __negrito__ → *negrito*
      .replace(/\*\*(.+?)\*\*/g, '*$1*')
      .replace(/__(.+?)__/g, '*$1*');

    // Negrito dentro de negrito ("*Previsão para *Francisco Beltrão* – hoje*") quebra no WhatsApp:
    // o 2º asterisco vem depois de espaço (abre de novo sem ter fechado) → vira um negrito só
    const aninhado = convertida.match(/^(\s*)\*([^*]*\s)\*(.*)\*\s*$/);
    if (aninhado) {
      convertida = `${aninhado[1]}*${`${aninhado[2]}${aninhado[3]}`.replace(/\*/g, '').trim()}*`;
    }
    saida.push(convertida);
  }

  return saida
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}
