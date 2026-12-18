import { getEmailDbPool } from './email-db';
import { sendBaileysPresence } from './baileys-manager';

export type GrauProximidade = 'formal' | 'cordial' | 'proximo';

export interface MemoriaContatoWhatsPessoal {
  ownerId: string;
  phone: string;
  nome: string;
  grauProximidade: GrauProximidade;
  ultimoAssunto: string;
  resumoRelacao: string;
  interacoes: number;
  updatedAt: string;
}

let tabelaMemoriaGarantida = false;

export async function ensureMemoriaContatoTable(): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;
  if (tabelaMemoriaGarantida) return true;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_memoria_contato (
      owner_id TEXT NOT NULL,
      phone TEXT NOT NULL,
      nome TEXT NOT NULL DEFAULT '',
      grau_proximidade TEXT NOT NULL DEFAULT 'cordial',
      ultimo_assunto TEXT NOT NULL DEFAULT '',
      resumo_relacao TEXT NOT NULL DEFAULT '',
      interacoes INT NOT NULL DEFAULT 1,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (owner_id, phone)
    );
  `);

  tabelaMemoriaGarantida = true;
  return true;
}

function chaveTelefoneMemoria(phone: string): string {
  const dig = (phone || '').replace(/\D/g, '');
  return dig.length >= 10 ? dig.slice(-11) : dig;
}

export async function obterMemoriaContato(
  ownerId: string,
  phone: string
): Promise<MemoriaContatoWhatsPessoal | null> {
  const pool = getEmailDbPool();
  const key = chaveTelefoneMemoria(phone);
  if (!pool || !key) return null;
  await ensureMemoriaContatoTable();

  const res = await pool
    .query(`SELECT * FROM whats_pessoal_memoria_contato WHERE owner_id = $1 AND phone = $2 LIMIT 1`, [
      ownerId,
      key,
    ])
    .catch(() => null);
  const r = res?.rows?.[0];
  if (!r) return null;
  return {
    ownerId: r.owner_id,
    phone: r.phone,
    nome: r.nome || '',
    grauProximidade: (['formal', 'cordial', 'proximo'].includes(r.grau_proximidade)
      ? r.grau_proximidade
      : 'cordial') as GrauProximidade,
    ultimoAssunto: r.ultimo_assunto || '',
    resumoRelacao: r.resumo_relacao || '',
    interacoes: Number(r.interacoes || 1),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function atualizarMemoriaContato(
  ownerId: string,
  phone: string,
  input: {
    nome?: string;
    ultimoAssunto?: string;
    resumoRelacao?: string;
    grauProximidade?: GrauProximidade;
  }
): Promise<void> {
  const pool = getEmailDbPool();
  const key = chaveTelefoneMemoria(phone);
  if (!pool || !key) return;
  await ensureMemoriaContatoTable();

  await pool
    .query(
      `INSERT INTO whats_pessoal_memoria_contato
         (owner_id, phone, nome, grau_proximidade, ultimo_assunto, resumo_relacao, interacoes, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, NOW())
       ON CONFLICT (owner_id, phone) DO UPDATE SET
         nome = COALESCE(NULLIF(EXCLUDED.nome, ''), whats_pessoal_memoria_contato.nome),
         grau_proximidade = COALESCE(NULLIF(EXCLUDED.grau_proximidade, ''), whats_pessoal_memoria_contato.grau_proximidade),
         ultimo_assunto = COALESCE(NULLIF(EXCLUDED.ultimo_assunto, ''), whats_pessoal_memoria_contato.ultimo_assunto),
         resumo_relacao = COALESCE(NULLIF(EXCLUDED.resumo_relacao, ''), whats_pessoal_memoria_contato.resumo_relacao),
         interacoes = whats_pessoal_memoria_contato.interacoes + 1,
         updated_at = NOW()`,
      [
        ownerId,
        key,
        (input.nome || '').trim().slice(0, 100),
        input.grauProximidade || 'cordial',
        (input.ultimoAssunto || '').trim().slice(0, 220),
        (input.resumoRelacao || '').trim().slice(0, 280),
      ]
    )
    .catch(() => {});
}

// ─── FILTRO ANTI-PROPAGANDA / ANTI-BOT / ANTI-OTP ────────────────────────────

const PROMO_OU_BOT_TEXTO_REGEX =
  /(c[oó]digo\s+de\s+verifica[cç][aã]o|seu\s+c[oó]digo\s+(?:[eé]|de\s+acesso)|n[aã]o\s+compartilhe\s+este\s+c[oó]digo|mensagem\s+autom[aá]tica|atendimento\s+autom[aá]tico|n[aã]o\s+responda\s+(?:a\s+)?esta\s+mensagem|digite\s+[0-9]\s+para|escolha\s+uma\s+op[cç][aã]o|selecione\s+uma\s+op[cç][aã]o|cupom\s+de\s+desconto|use\s+o\s+cupom|resgate\s+(?:seu|o)\s+cupom|frete\s+gr[aá]tis|[uú]ltimas\s+unidades|s[oó]\s+hoje|compre\s+agora|aproveite\s+a\s+oferta|oferta\s+rel[aâ]mpago|promo[cç][aã]o\s+imperd[ií]vel|de\s+~?r\$\s*[\d.,]+\s*por\s*\*?r\$|link\s+na\s+bio|clique\s+no\s+link\s+para\s+comprar)/i;

const REMETENTE_PROMO_REGEX =
  /\b(supermercado|hipermercado|atacarejo|promo[sc]?|ofertas?|cupom|cupons|descontos?|drogaria|farm[aá]cia|pizzaria|hamburgueria|delivery|correios|shopee|mercado\s*livre|amazon|magalu)\b/i;

/**
 * Identifica mensagens promocionais, broadcasts de loja/supermercado, códigos OTP
 * e menus automáticos de outros bots para a IA NUNCA responder.
 */
export function ehMensagemPromocionalOuBot(params: {
  text: string;
  senderName?: string;
}): boolean {
  const txt = (params.text || '').trim();
  const sender = (params.senderName || '').trim();
  if (!txt) return false;

  if (PROMO_OU_BOT_TEXTO_REGEX.test(txt)) return true;

  // Se o remetente é claramente loja/supermercado/promo e a mensagem tem cara de anúncio ou imagem sem pergunta
  if (sender && REMETENTE_PROMO_REGEX.test(sender)) {
    const pareceAnuncio =
      /(r\$\s*\d|%|oferta|promo|churrasco|encarte|tabloide|pre[cç]o|leve\s+j[aá]|📷\s*imagem|n[aã]o\s+se\s+trata\s+de)/i.test(
        txt
      );
    if (pareceAnuncio) return true;
  }

  return false;
}

// ─── FILTRO ANTI-"CARA DE IA" ────────────────────────────────────────────────

export function humanizarTextoWhatsApp(texto: string): string {
  let out = (texto || '').trim();
  if (!out) return '';

  // Remove travessões longos típicos de IA
  out = out.replace(/\s*[—–]\s*/g, ', ');

  // Remove negrito markdown duplo (**texto**) para parecer digitação normal
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '$1');

  // Remove aberturas robóticas de IA
  out = out.replace(
    /^(Com certeza!|Claro!|Excelente pergunta!|Ótima pergunta!|Entendido!|Perfeitamente!)\s+/i,
    ''
  );

  // Remove encerramentos engessados de IA
  out = out.replace(
    /\s*(Fico à disposição para quaisquer esclarecimentos\.?|Estou à inteira disposição para ajudar no que precisar\.?|Qualquer dúvida, não hesite em entrar em contato\.?)\s*$/i,
    ''
  );

  // Evita vírgula dupla gerada pela troca de travessão
  out = out.replace(/,\s*,/g, ',').replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

// ─── QUEBRA NATURAL EM BALÕES CURTOS (2 A 3 MENSAGENS) ───────────────────────

export function quebrarEmBaloesNaturais(texto: string, maxBaloes = 3): string[] {
  const limpo = (texto || '').trim();
  if (!limpo) return [];

  // Mensagem curta vai num único balão
  if (limpo.length <= 115 && !limpo.includes('\n\n')) {
    return [limpo];
  }

  // Primeiro respeita parágrafos explícitos
  const paragrafos = limpo
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragrafos.length >= 2 && paragrafos.length <= maxBaloes) {
    return paragrafos;
  }

  // Divide por frases (. ! ?) sem quebrar abreviações ou números (ex: R$ 1.500,00 ou 10:30)
  const frases = limpo
    .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])/)
    .map((f) => f.trim())
    .filter(Boolean);

  if (frases.length <= 1) return [limpo];

  // Agrupa frases em 2 ou 3 balões equilibrados
  const alvo = Math.min(maxBaloes, frases.length === 2 ? 2 : limpo.length > 260 ? 3 : 2);
  const porBalao = Math.ceil(frases.length / alvo);
  const baloes: string[] = [];

  for (let i = 0; i < frases.length; i += porBalao) {
    const pedaco = frases.slice(i, i + porBalao).join(' ').trim();
    if (pedaco) baloes.push(pedaco);
  }

  return baloes.length > 0 ? baloes : [limpo];
}

// ─── RITMO HUMANO REAL (TEMPO DE LEITURA + "DIGITANDO..." / "GRAVANDO...") ─────

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function randomBetween(min: number, max: number): number {
  return Math.round(min + Math.random() * (max - min));
}

export async function simularRitmoHumanoAntesDeEnviar(params: {
  ownerId: string;
  target: string;
  texto: string;
  comoAudio: boolean;
  primeiroBalao?: boolean;
}): Promise<void> {
  // Tempo de leitura apenas antes do 1º balão (2.2s a 4.2s)
  if (params.primeiroBalao !== false) {
    await sleep(randomBetween(2200, 4200));
  }

  const presence = params.comoAudio ? 'recording' : 'composing';
  await sendBaileysPresence(params.target, presence, params.ownerId).catch(() => {});

  // Tempo proporcional ao tamanho do texto (~35ms por caractere, limitado entre 2.0s e 7.0s)
  const baseMs = Math.min(7000, Math.max(2000, params.texto.length * 36));
  const jittered = Math.round(baseMs * (0.85 + Math.random() * 0.3));
  await sleep(jittered);
}

export async function finalizarPresencaHumana(ownerId: string, target: string): Promise<void> {
  await sendBaileysPresence(target, 'paused', ownerId).catch(() => {});
}

// ─── DEBOUNCE DE MENSAGENS PICADAS (AGRUPA MENSAGENS SEGUIDAS DO CONTATO) ────

interface DebounceBucket {
  mensagens: string[];
  ehAudio: boolean;
  transcricoes: string[];
  mentionedMe: boolean;
  startedAt: number;
  timer: ReturnType<typeof setTimeout>;
}

const debounceBuckets = new Map<string, DebounceBucket>();

/**
 * Agrupa mensagens picadas do mesmo contato enviadas dentro de `delayMs` (padrão 6.5s, máx. 18s)
 * para a IA responder uma única vez de forma natural.
 */
export function agendarComDebounceMensagem(
  key: string,
  item: { text: string; ehAudio: boolean; transcricao?: string | null; mentionedMe?: boolean },
  onFlush: (agrupado: {
    text: string;
    ehAudio: boolean;
    transcricaoAudio: string | null;
    mentionedMe: boolean;
  }) => Promise<void>,
  delayMs = 6500
): void {
  const existing = debounceBuckets.get(key);
  const now = Date.now();

  if (existing) {
    clearTimeout(existing.timer);
    if (item.text.trim()) existing.mensagens.push(item.text.trim());
    if (item.ehAudio) existing.ehAudio = true;
    if (item.transcricao) existing.transcricoes.push(item.transcricao);
    if (item.mentionedMe) existing.mentionedMe = true;

    const elapsed = now - existing.startedAt;
    const restante = elapsed >= 18_000 ? 300 : delayMs;

    existing.timer = setTimeout(() => {
      debounceBuckets.delete(key);
      onFlush({
        text: existing.mensagens.join('\n'),
        ehAudio: existing.ehAudio,
        transcricaoAudio: existing.transcricoes.length ? existing.transcricoes.join('\n') : null,
        mentionedMe: existing.mentionedMe,
      }).catch((err) => console.error('[WhatsPessoal:Debounce] Erro no flush:', err));
    }, restante);
    return;
  }

  const bucket: DebounceBucket = {
    mensagens: item.text.trim() ? [item.text.trim()] : [],
    ehAudio: item.ehAudio,
    transcricoes: item.transcricao ? [item.transcricao] : [],
    mentionedMe: Boolean(item.mentionedMe),
    startedAt: now,
    timer: setTimeout(() => {
      debounceBuckets.delete(key);
      onFlush({
        text: bucket.mensagens.join('\n'),
        ehAudio: bucket.ehAudio,
        transcricaoAudio: bucket.transcricoes.length ? bucket.transcricoes.join('\n') : null,
        mentionedMe: bucket.mentionedMe,
      }).catch((err) => console.error('[WhatsPessoal:Debounce] Erro no flush:', err));
    }, delayMs),
  };

  debounceBuckets.set(key, bucket);
}
