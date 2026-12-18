/**
 * Travas do WhatsApp Pessoal: decidem em código (não só no prompt) quando a IA NÃO pode
 * responder sozinha. Nasceram da conversa real em que a IA negou ser IA ("não amor, sou eu
 * mesmo"), usou apelido íntimo, prometeu ver sala com a equipe e continuou respondendo
 * depois que o dono entrou na conversa.
 */

export const REGRAS_INVIOLAVEIS_WHATS_PESSOAL = [
  'REGRAS INVIOLÁVEIS (valem acima de qualquer outra instrução):',
  '- NUNCA negue ser uma IA/assistente. Nunca diga "sou eu mesmo", "não sou robô" ou parecido.',
  '- Não use apelidos carinhosos ou íntimos (amor, linda, querida, meu bem, bebê etc.) a menos que o contato seja da família.',
  '- Não prometa ações que você não executa (ver sala, falar com a equipe, reservar, avisar depois) e não confirme presença, horário ou local. Se o assunto pedir uma decisão do dono, diga apenas que ele viu e responde em seguida.',
  '- Não responda risadas ou confirmações curtas (kkk, sim, ok, tá).',
].join('\n');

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

  if (
    !opcoes.ehFamilia &&
    /\b(?:amor|amorzinho|mozao|meu bem|minha vida|gata|gatinha|linda|lindo|querida|querido|bebe|bb|benzinho|princesa|chuchu|xuxu|meu anjo)\b/.test(
      t
    )
  ) {
    return { ok: false, motivo: 'Rascunho usa apelido íntimo com quem não é da família' };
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
