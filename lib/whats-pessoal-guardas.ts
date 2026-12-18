/**
 * Travas do WhatsApp Pessoal: decidem em código (não só no prompt) quando a IA NÃO pode
 * responder sozinha. Nasceram da conversa real em que a IA negou ser IA ("não amor, sou eu
 * mesmo"), usou apelido íntimo, prometeu ver sala com a equipe e continuou respondendo
 * depois que o dono entrou na conversa.
 */

export const REGRAS_INVIOLAVEIS_WHATS_PESSOAL = [
  'REGRAS INVIOLÁVEIS (valem acima de qualquer outra instrução):',
  '- NUNCA negue ser uma IA/assistente. Nunca diga "sou eu mesmo", "não sou robô" ou parecido.',
  '- NUNCA use palavras de casal ou apelidos carinhosos (amor, vida, linda, querida, meu bem, bebê, mozão etc.) com NINGUÉM, nem com a família. Elas são do dono com a esposa e não podem sair desta IA.',
  '- Não prometa ações que você não executa (ver sala, falar com a equipe, reservar, avisar depois) e não confirme presença, horário ou local. Se o assunto pedir uma decisão do dono, diga apenas que ele viu e responde em seguida.',
  '- Não responda risadas ou confirmações curtas (kkk, sim, ok, tá).',
].join('\n');

// Palavras que o dono usa só com a esposa: a IA nunca as usa, com ninguém (nem família).
const PALAVRAS_DE_CASAL =
  '(?:amor|amorzinho|amore|mozao|mozinho|meu bem|minha vida|vida minha|vidinha|minha linda|gata|gatinha|linda|lindona|querida|querido|bebe|bb|benzinho|princesa|chuchu|xuxu|meu anjo|coisa linda|paixao|neguinha|pretinha)';
const REGEX_CASAL = new RegExp(`\\b${PALAVRAS_DE_CASAL}\\b`);
// "bem" e "vida" sozinhos são palavras comuns ("tudo bem", "a vida"); só contam como vocativo ("oi bem", "sim, vida").
const REGEX_CASAL_VOCATIVO =
  /(?:^|[,!?.]\s*|\b(?:oi|ola|bom dia|boa tarde|boa noite|obrigad[oa]|tchau|beijo|beijos|sim|nao|claro|ta|certo)[,\s]+)(?:bem|vida)(?:\s*[,!?.]|$)/;

/** true = o texto tem palavra de casal (amor, linda, mozão...). */
export function contemPalavraDeCasal(texto: string): boolean {
  const t = normalizar(texto);
  if (!t) return false;
  if (REGEX_CASAL.test(t)) return true;
  const comPontuacao = String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return REGEX_CASAL_VOCATIVO.test(comPontuacao);
}

/**
 * Tira as palavras de casal de um texto gerado pela IA, arrumando vírgulas e espaços.
 * Ex.: "Bom dia, amor! Tudo certo?" -> "Bom dia! Tudo certo?"
 */
export function removerPalavrasDeCasal(texto: string): string {
  if (!contemPalavraDeCasal(texto)) return String(texto || '');
  const palavras =
    'amor|amorzinho|amore|moz[aã]o|mozinho|meu bem|minha vida|vida minha|vidinha|minha linda|gata|gatinha|linda|lindona|querida|querido|beb[eê]|bb|benzinho|princesa|chuchu|xuxu|meu anjo|coisa linda|paix[aã]o|neguinha|pretinha';
  let t = String(texto || '');
  t = t.replace(new RegExp(`[,\\s]*\\b(?:${palavras})\\b`, 'gi'), '');
  t = t.replace(
    /(^|[,!?.]\s*|\b(?:oi|ol[aá]|bom dia|boa tarde|boa noite|obrigad[oa]|tchau|beijos?|sim|n[aã]o|claro|t[aá]|certo)[,\s]+)(?:bem|vida)(?=\s*[,!?.]|$)/gi,
    '$1'
  );
  return t
    .replace(/\s+([,!?.])/g, '$1')
    .replace(/,\s*([!?.])/g, '$1')
    .replace(/^[\s,]+/, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** Mesma lista, em regex do Postgres, para tirar do aprendizado as conversas de casal. */
export const REGEX_SQL_PALAVRAS_DE_CASAL =
  '\\m(amor|amorzinho|amore|moz[aã]o|mozinho|meu bem|minha vida|vidinha|gatinha|lindona|benzinho|beb[eê]|princesa|meu anjo|paix[aã]o|neguinha|pretinha)\\M';

/** Remove do texto as frases que contenham palavra de casal (ou que falem de "termos carinhosos"). */
export function removerFrasesComPalavrasDeCasal(texto: string): string {
  return String(texto || '')
    .split(/(?<=[.!?;])\s+/)
    .filter((frase) => !contemPalavraDeCasal(frase) && !/carinhos/i.test(frase))
    .join(' ')
    .trim();
}

function normalizar(texto: string): string {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** O contato perguntou (ou afirmou) se está falando com uma IA/robô. */
export function perguntaSeEhIa(texto: string): boolean {
  const t = normalizar(texto);
  if (!t || t.length > 160) return false;
  const alvo = '(?:ia|i a|robo|bot|chat ?gpt|gpt|inteligencia artificial|maquina)';
  const padroes = [
    new RegExp(`^(?:e |eh )?(?:uma? )?${alvo}$`),
    new RegExp(`\\b(?:isso|isto|essa|esse|ai|vc|voce|tu|e|eh|ta|esta|sao|sendo|usando|usa|era)\\s+(?:e\\s+|eh\\s+)?(?:uma?\\s+|o\\s+|a\\s+)?${alvo}\\b`),
    new RegExp(`\\b(?:de|por|com|uma)\\s+${alvo}\\b(?!\\s+(?:de|pra|para|ao|a)\\b)`),
    /\b(?:resposta|mensagem|respondendo)\s+automatic[ao]s?\b/,
  ];
  return padroes.some((p) => p.test(t));
}

/** Mensagem que não pede resposta: risada, ok, sim, emoji. */
export function mensagemSemNecessidadeDeResposta(texto: string): boolean {
  const linhas = String(texto || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (linhas.length === 0) return true;
  const trivial =
    /^(?:k{2,}|(?:rs)+s*|ha(?:ha)+h?|he(?:he)+|sim+|s|ss+|ok+|okay|blz|beleza|ta|t[aá]|ta bom|t[aá] bom|show|top|de boa|de boas|valeu|vlw|obrigad[oa]|obg|brigad[oa]|certo|isso|aham|uhum|entendi|massa|joia|j[oó]ia|perfeito|combinado)[\s!.?]*$/i;
  const soEmoji = /^[\p{Extended_Pictographic}\p{Emoji_Component}\s!.?]+$/u;
  return linhas.every((l) => trivial.test(l) || soEmoji.test(l));
}

/** Texto com cara de outro robô/assistente (evita duas IAs conversando entre si). */
export function pareceMensagemDeRobo(texto: string): boolean {
  const t = normalizar(texto);
  return /\b(?:assistente virtual|sou (?:o|a) assistente|estou aqui para (?:te )?ajudar|como posso (?:te )?(?:ajudar|ser util)|mensagem automatica|resposta automatica|digite \d|escolha uma (?:das )?opc)/.test(
    t
  );
}

export function validarRascunhoParaEnvioAutomatico(
  texto: string,
  opcoes: { ehFamilia?: boolean; horarioConferidoNaAgenda?: boolean } = {}
): { ok: true } | { ok: false; motivo: string } {
  const t = normalizar(texto);
  if (!t) return { ok: false, motivo: 'Rascunho vazio' };

  if (
    /\bnao\s+(?:sou|e|eh|to|estou)\s+(?:uma?\s+)?(?:ia|robo|bot|maquina|inteligencia)\b/.test(t) ||
    /\bsou\s+eu\s+(?:mesm[oa]|sim)\b/.test(t) ||
    /\be\s+eu\s+mesm[oa]\b/.test(t) ||
    /\bsou\s+eu\s+de\s+verdade\b/.test(t)
  ) {
    return { ok: false, motivo: 'Rascunho nega ser IA' };
  }

  if (contemPalavraDeCasal(texto)) {
    return { ok: false, motivo: 'Rascunho usa palavra de casal' };
  }

  if (
    /\b(?:vou|vamos|ja vou)\s+(?:ver|verificar|checar|conferir|falar|reservar|separar|organizar|providenciar)\b/.test(t) ||
    /\b(?:ja\s+)?te\s+(?:aviso|retorno com|passo as opc)/.test(t) ||
    /\b(?:com|pra|para)\s+a\s+equipe\b/.test(t) ||
    /\b(?:reservad[oa]|liberad[oa])\b/.test(t)
  ) {
    return { ok: false, motivo: 'Rascunho promete uma ação que a IA não executa' };
  }

  if (
    !opcoes.horarioConferidoNaAgenda &&
    /\b(?:te espero|pode vir|estarei ai|vou estar ai|vou estar la|estarei la|confirmad[oa]|ta marcado|esta marcado|fechado|combinado)\b/.test(
      t
    )
  ) {
    return { ok: false, motivo: 'Rascunho confirma presença ou horário sem conferir a agenda' };
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Eco das mensagens enviadas pela IA.
// O Baileys devolve o próprio envio como mensagem "fromMe" (às vezes antes de o envio retornar),
// então o que a IA mandou precisa ser reconhecido pelo TEXTO. Qualquer outra mensagem "fromMe"
// é do dono e pausa a IA naquele chat.
// ---------------------------------------------------------------------------

type EnvioIa = { texto: string; ts: number };
const g = globalThis as unknown as { __wpEnviosIa?: Map<string, EnvioIa[]> };
const enviosIaPorTelefone: Map<string, EnvioIa[]> = (g.__wpEnviosIa ||= new Map());
const JANELA_ECO_MS = 3 * 60 * 1000;

function chaveTelefone(alvo: string): string {
  const base = String(alvo || '').split('@')[0].split(':')[0];
  return base.replace(/\D/g, '').slice(-8);
}

export function registrarEnvioDaIa(alvo: string, texto: string, agora = Date.now()): void {
  const chave = chaveTelefone(alvo);
  if (!chave) return;
  const lista = (enviosIaPorTelefone.get(chave) || []).filter((e) => agora - e.ts < JANELA_ECO_MS);
  lista.push({ texto: normalizar(texto), ts: agora });
  enviosIaPorTelefone.set(chave, lista.slice(-10));
}

/**
 * true = a mensagem "fromMe" é eco do que a IA acabou de mandar (não pausar).
 * Mensagem sem texto (áudio/mídia) conta como eco só se a IA enviou algo no último minuto.
 */
export function ehEcoDeEnvioDaIa(alvo: string, texto: string, agora = Date.now()): boolean {
  const chave = chaveTelefone(alvo);
  if (!chave) return false;
  const recentes = (enviosIaPorTelefone.get(chave) || []).filter((e) => agora - e.ts < JANELA_ECO_MS);
  if (recentes.length === 0) return false;
  const t = normalizar(texto);
  if (!t || /^audio\b/.test(t)) return recentes.some((e) => agora - e.ts < 60_000);
  return recentes.some((e) => e.texto === t || (t.length >= 4 && e.texto.includes(t)));
}

/** Quantas respostas automáticas seguidas a IA pode dar no mesmo chat em 10 minutos. */
export const LIMITE_RESPOSTAS_AUTO_10MIN = 3;
