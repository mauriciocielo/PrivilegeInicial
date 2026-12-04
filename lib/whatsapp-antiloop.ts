// ============================================================
// TRAVA CONTRA CONVERSA ROBÔ × ROBÔ NO WHATSAPP
// ============================================================
// Caso real (04/12/2026): o alerta do Monitor foi para o número de gestão, cujo atendimento
// automático respondeu com um menu ("1 - Departamento Contábil, 2 - Fiscal…"); o Léo respondeu o menu,
// o menu respondeu "Não entendi sua resposta" e os dois ficaram trocando ~70 mensagens em 1 minuto.

/** Mensagem típica de URA / atendimento automático de outra empresa. */
export function pareceAtendimentoAutomatico(texto: string): boolean {
  const t = String(texto || '').toLowerCase();
  if (!t.trim()) return false;
  const frasesDeRobo =
    /(escolha\s+(a|uma)\s+op[cç][aã]o|digite\s+(o|apenas\s+o|somente\s+o)\s+n[uú]mero|op[cç][aã]o\s+v[aá]lida|n[aã]o\s+entendi\s+sua\s+resposta|vamos\s+tentar\s+novamente|para\s+iniciarmos\s+seu\s+atendimento|menu\s+principal|mensagem\s+autom[aá]tica|resposta\s+autom[aá]tica|este\s+n[uú]mero\s+n[aã]o\s+recebe|n[aã]o\s+respond(a|emos)\s+(esta|essa|a\s+esta)|fora\s+do\s+(nosso\s+)?hor[aá]rio\s+de\s+atendimento|em\s+breve\s+um\s+de\s+nossos\s+atendentes)/;
  if (frasesDeRobo.test(t)) return true;
  // Menu numerado: 3+ linhas "1 - X", "2) Y", "3. Z" em sequência e SEM outro número na linha
  // (lista de gastos numerada, "1 - Mercado 50", tem valor e não entra aqui)
  const itens = t.split(/\r?\n/).map((l) => l.trim().match(/^(\d{1,2})\s*[-–).:]\s*([^\d]+)$/)).filter(Boolean) as RegExpMatchArray[];
  if (itens.length >= 3) {
    const nums = itens.map((m) => Number(m[1]));
    if (nums.every((n, i) => i === 0 || n === nums[i - 1] + 1) && nums[0] <= 1) return true;
  }
  return false;
}

/** Os dois números são o mesmo (compara os 8 últimos dígitos e, se os dois tiverem, o DDD). */
export function mesmoNumeroWhatsapp(a: string, b: string): boolean {
  const da = String(a || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  const db = String(b || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  if (da.length < 8 || db.length < 8 || da.slice(-8) !== db.slice(-8)) return false;
  const dddA = da.length >= 10 ? da.slice(0, 2) : '';
  const dddB = db.length >= 10 ? db.slice(0, 2) : '';
  return !dddA || !dddB || dddA === dddB;
}

/** Freio geral: o Léo já mandou respostas demais nesta conversa nos últimos 2 minutos. */
export const LIMITE_RESPOSTAS_2MIN = 8;
