/**
 * Cliente central de IA (somente servidor).
 *
 * A Groq (cota gratuita, GROQ_API_KEY) é o motor PADRÃO de todo o sistema.
 * Ordem de tentativa:
 *   1. provedor pedido explicitamente na chamada (ex.: seletor do Copilot)
 *   2. Groq — passa para o próximo modelo quando um atinge o limite gratuito
 *   2b. Cerebras (cota gratuita, CEREBRAS_API_KEY) — reserva da Groq, mesma API no padrão OpenAI
 *   3. Ollama, só se houver endereço configurado (OLLAMA_BASE_URL ou banco)
 *   4. provedor salvo na configuração (whatsapp_config.ai_provider)
 *   5. Gemini → Claude → OpenAI
 *
 * Modelos da Groq: GROQ_MODEL (se definido) → openai/gpt-oss-120b → qwen/qwen3.8-27b → openai/gpt-oss-20b.
 *
 * Onde o Ollama é procurado (primeiro que existir):
 *   1. variável OLLAMA_BASE_URL
 *   2. ollama_base_url salvo no banco (em produção, endereços localhost são ignorados,
 *      pois apontariam para o próprio servidor de hospedagem)
 *   3. sem nenhum dos dois, o Ollama é pulado — exceto se pedido explicitamente,
 *      quando usa http://127.0.0.1:11434 (dev) ou http://ollama.railway.internal:11434 (produção)
 *
 * Senha: se OLLAMA_API_KEY existir, vai como "Authorization: Bearer ..." (proxy público
 * do ollama-service). Na rede privada do Railway ela não é necessária.
 *
 * Modelo: OLLAMA_MODEL → ollama_model do banco → 'gemma2:2b'. Se o modelo não existir
 * no servidor Ollama, usa automaticamente o primeiro modelo instalado nele.
 */

import { registrarEventoIa } from './ia-monitor';

export type AiProviderName ='groq' | 'cerebras' | 'ollama' | 'gemini' | 'claude' | 'openai';

export interface AiConfigSource {
  ai_provider?: string | null;
  ai_model?: string | null;
  api_key?: string | null;
  gemini_api_key?: string | null;
  claude_api_key?: string | null;
  openai_api_key?: string | null;
  ollama_base_url?: string | null;
  ollama_model?: string | null;
}

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateTextParams {
  prompt?: string;
  messages?: AiChatMessage[];
  system?: string;
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
  /** Provedor que deve ser tentado primeiro. 'auto' ou vazio = Ollama primeiro. */
  preferred?: AiProviderName | 'auto' | string | null;
  /** Configurações (dono, padrão etc.), em ordem de prioridade. */
  configs?: Array<AiConfigSource | null | undefined>;
  /** Timeout de cada chamada aos provedores em nuvem. */
  timeoutMs?: number;
  /** Timeout da chamada ao Ollama (modelos locais costumam ser mais lentos). */
  ollamaTimeoutMs?: number;
  /**
   * Pesquisa de verdade na internet antes de responder (ferramenta browser_search da Groq,
   * nos modelos openai/gpt-oss-*). Se falhar, segue para os modelos normais sem busca.
   */
  webSearch?: boolean;
}

export interface GenerateTextResult {
  text: string | null;
  provider?: AiProviderName;
  model?: string;
  /** Erros por provedor, já formatados para exibição. */
  error?: string;
}

const PROVIDERS: AiProviderName[] = ['groq', 'cerebras', 'ollama', 'gemini', 'claude', 'openai'];
/** Modelos da Cerebras em ordem de preferência; se nenhum existir na conta, usa os que a API listar. */
const CEREBRAS_MODELS = ['gpt-oss-120b', 'llama-3.3-70b', 'qwen-3-32b', 'llama3.1-8b'];
// llama-3.3-70b-versatile saiu da Groq (404 desde dez/2026)
const GROQ_MODELS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
/** Modelos da Groq que aceitam a ferramenta nativa de pesquisa na internet (browser_search). */
const GROQ_WEB_SEARCH_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
const DEFAULT_OLLAMA_MODEL = 'gemma2:2b';

function first(...values: Array<string | null | undefined>): string {
  for (const v of values) {
    const s = (v || '').trim();
    if (s) return s;
  }
  return '';
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(url);
}

function cleanUrl(url: string): string {
  let u = url.trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) {
    // Endereço digitado sem protocolo: rede privada/local usa http, domínio público usa https.
    const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])|\.railway\.internal(:|$)/i.test(u);
    u = `${local ? 'http' : 'https'}://${u}`;
  }
  return u;
}

export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

/** Recorta o JSON de uma resposta que veio com texto antes ou depois (modelos sem modo JSON). */
function extractJson(raw: string): string {
  const text = stripJsonFences(raw);
  try {
    JSON.parse(text);
    return text;
  } catch {}
  const start = text.search(/[{[]/);
  if (start < 0) return text;
  const close = text[start] === '{' ? '}' : ']';
  const end = text.lastIndexOf(close);
  if (end <= start) return text;
  const candidate = text.slice(start, end + 1);
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    return text;
  }
}

/** O Ollama Cloud (ollama.com) não aceita a opção "format". */
function isOllamaCloud(url: string): boolean {
  return /^https?:\/\/(www\.)?ollama\.com(\/|:|$)/i.test(url);
}

export function resolveOllamaTarget(configs: Array<AiConfigSource | null | undefined> = []): {
  url: string;
  model: string;
  /** true quando o endereço veio de OLLAMA_BASE_URL ou do banco (não do padrão). */
  explicit: boolean;
} {
  const isProd = process.env.NODE_ENV === 'production';
  const fromDb = configs
    .map(c => cleanUrl(c?.ollama_base_url || ''))
    .filter(u => u && !(isProd && isLocalUrl(u)));

  const configured = cleanUrl(process.env.OLLAMA_BASE_URL || '') || fromDb[0] || '';
  const url = configured || (isProd ? 'http://ollama.railway.internal:11434' : 'http://127.0.0.1:11434');

  const model = first(process.env.OLLAMA_MODEL, ...configs.map(c => c?.ollama_model), DEFAULT_OLLAMA_MODEL);
  return { url, model, explicit: !!configured };
}

function cleanKey(v: string | null | undefined): string {
  return (v || '').trim().replace(/^["']+|["']+$/g, '').trim();
}

function resolveKeys(configs: Array<AiConfigSource | null | undefined>) {
  const apiKeys = configs.map(c => cleanKey(c?.api_key));
  return {
    gemini: cleanKey(first(
      ...configs.map(c => c?.gemini_api_key),
      ...apiKeys.map(k => (k.startsWith('AIza') ? k : '')),
      process.env.GEMINI_API_KEY,
      process.env.NEXT_PUBLIC_GEMINI_API_KEY
    )),
    claude: cleanKey(first(
      ...configs.map(c => c?.claude_api_key),
      ...apiKeys.map(k => (k.startsWith('sk-ant-') ? k : '')),
      process.env.ANTHROPIC_API_KEY,
      process.env.CLAUDE_API_KEY
    )),
    openai: cleanKey(first(
      ...configs.map(c => c?.openai_api_key),
      ...apiKeys.map(k => (k.startsWith('sk-') && !k.startsWith('sk-ant-') ? k : '')),
      process.env.OPENAI_API_KEY
    )),
    groq: cleanKey(first(
      process.env.GROQ_API_KEY,
      process.env.GROQ_KEY,
      process.env.NEXT_PUBLIC_GROQ_API_KEY,
      ...apiKeys.map(k => (k.startsWith('gsk_') ? k : ''))
    )),
    cerebras: cleanKey(first(
      process.env.CEREBRAS_API_KEY,
      ...apiKeys.map(k => (k.startsWith('csk-') ? k : ''))
    )),
  };
}

/** Segundos até poder tentar de novo após um 429 da Groq ("Please try again in 6.5s" / Retry-After). 0 se não souber. */
export function segundosParaTentarDeNovo(retryAfter: string | null, mensagem: string): number {
  const cab = Number(retryAfter);
  if (Number.isFinite(cab) && cab > 0) return Math.ceil(cab);
  const m = mensagem.match(/try again in\s+(?:(\d+)m)?\s*([\d.]+)\s*(ms|s)\b/i);
  if (!m) return 0;
  const minutos = Number(m[1] || 0);
  const valor = Number(m[2] || 0);
  const segundos = m[3].toLowerCase() === 'ms' ? valor / 1000 : valor;
  return Math.ceil(minutos * 60 + segundos);
}

/** Chaves de IA salvas na configuração padrão do WhatsApp (cache de 5 min por processo). */
let cacheConfigIaPadrao: { valor: AiConfigSource | null; em: number } | null = null;

async function carregarConfigIaPadrao(): Promise<AiConfigSource | null> {
  if (process.env.VITEST) return null;
  if (cacheConfigIaPadrao && Date.now() - cacheConfigIaPadrao.em < 5 * 60 * 1000) return cacheConfigIaPadrao.valor;
  let valor: AiConfigSource | null = null;
  try {
    const { getEmailDbPool } = await import('./email-db');
    const pool = getEmailDbPool();
    if (pool) {
      const r = await pool.query(
        `SELECT ai_provider, ai_model, api_key, gemini_api_key, claude_api_key, openai_api_key
         FROM whatsapp_config WHERE id = 'default' LIMIT 1`
      );
      valor = r.rows[0] || null;
    }
  } catch {
    valor = null;
  }
  cacheConfigIaPadrao = { valor, em: Date.now() };
  return valor;
}

/** Modelos que existem de fato na conta da Cerebras (cache por processo). */
let cerebrasModelosDisponiveis: string[] | null = null;

async function listarModelosCerebras(key: string): Promise<string[]> {
  if (cerebrasModelosDisponiveis) return cerebrasModelosDisponiveis;
  try {
    const res = await fetch('https://api.cerebras.ai/v1/models', {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    const ids: string[] = Array.isArray(data?.data) ? data.data.map((m: any) => String(m?.id || '')).filter(Boolean) : [];
    if (ids.length > 0) cerebrasModelosDisponiveis = ids;
    return ids;
  } catch {
    return [];
  }
}

function configuredModel(configs: Array<AiConfigSource | null | undefined>, prefix: string): string {
  for (const c of configs) {
    const m = (c?.ai_model || '').trim();
    if (m.startsWith(prefix)) return m;
  }
  return '';
}

/** Senha do proxy público do Ollama (ollama-service/Caddyfile). Vazia na rede privada. */
function ollamaAuthHeaders(): Record<string, string> {
  const key = (process.env.OLLAMA_API_KEY || '').trim();
  return key ? { Authorization: `Bearer ${key}` } : {};
}

/** Modelo do Ollama que realmente existe no servidor (cache por URL). */
const ollamaModelFallback = new Map<string, string>();

async function pickInstalledOllamaModel(url: string): Promise<string | null> {
  try {
    const res = await fetch(`${url}/api/tags`, { headers: ollamaAuthHeaders(), signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = await res.json();
    const name = data?.models?.[0]?.name;
    return typeof name === 'string' && name ? name : null;
  } catch {
    return null;
  }
}

/** Nenhuma chave em lugar nenhum (variáveis de ambiente nem configuração do WhatsApp). */
export const IA_NAO_CONFIGURADA =
  'A IA ainda não está configurada. Cadastre uma chave (Groq, Cerebras, Gemini, Claude ou OpenAI) em WhatsApp → Configurações da IA.';

export async function generateText(params: GenerateTextParams): Promise<GenerateTextResult> {
  const {
    prompt,
    system,
    jsonMode = false,
    maxTokens = 1600,
    temperature = 0.4,
    preferred,
    configs = [],
    timeoutMs = 60000,
    ollamaTimeoutMs = 90000,
    webSearch = false,
  } = params;

  const messages: AiChatMessage[] = [];
  for (const m of params.messages || []) {
    const content = String(m.content || '');
    if (!content.trim()) continue;
    const last = messages[messages.length - 1];
    if (last && last.role === m.role) last.content = `${last.content}\n\n${content}`;
    else messages.push({ role: m.role, content });
  }
  if (prompt && prompt.trim()) {
    const last = messages[messages.length - 1];
    if (last && last.role === 'user') last.content = `${last.content}\n\n${prompt}`;
    else messages.push({ role: 'user', content: prompt });
  }
  while (messages.length > 0 && messages[0].role !== 'user') messages.shift();
  if (messages.length === 0) return { text: null, error: 'Prompt vazio.' };

  const sysText = jsonMode
    ? `${system ? system + '\n\n' : ''}Responda ESTRITAMENTE com JSON válido, sem markdown, sem cercas \`\`\`json e sem texto fora do JSON.`
    : system || undefined;
  // Pedido que precisava de pesquisa, mas este modelo não tem acesso à internet: não pode inventar
  const sysSemBusca = webSearch
    ? `${sysText ? sysText + '\n\n' : ''}ATENÇÃO: nesta resposta você está SEM acesso à internet. Não informe dados de tempo real (clima, preços, voos, horários, cotações, telefones) como se tivesse pesquisado. Diga com sinceridade que não conseguiu pesquisar agora e ajude com o que for possível.`
    : sysText;

  // Chamada sem configuração (assistente do Léo, Concierge, fatura...): sem chave no ambiente,
  // usa as chaves salvas na tela de configuração da IA do WhatsApp (whatsapp_config 'default').
  // Antes só a transcrição de áudio enxergava essa chave e as respostas ficavam sem IA.
  let configsEfetivas = configs;
  if (configs.filter(Boolean).length === 0) {
    const doBanco = await carregarConfigIaPadrao();
    if (doBanco) configsEfetivas = [doBanco];
  }
  const keys = resolveKeys(configsEfetivas);
  const errors: Partial<Record<AiProviderName, string>> = {};
  const finish = (raw: string) => (jsonMode ? extractJson(raw) : raw.trim());

  async function callGroq(): Promise<GenerateTextResult | null> {
    if (!keys.groq) return null;
    const normais = Array.from(new Set([(process.env.GROQ_MODEL || '').trim(), ...GROQ_MODELS].filter(Boolean)));
    // Com busca na web: primeiro os modelos com browser_search; se falharem, os normais sem busca
    const tentativas: Array<{ model: string; busca: boolean }> = [
      ...(webSearch && !jsonMode ? GROQ_WEB_SEARCH_MODELS.map(model => ({ model, busca: true })) : []),
      ...normais.map(model => ({ model, busca: false })),
    ];
    const jaEsperou = new Set<string>();
    for (let i = 0; i < tentativas.length; i++) {
      const { model, busca } = tentativas[i];
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keys.groq}` },
          body: JSON.stringify({
            model,
            // A busca gasta tokens de raciocínio antes do texto final: dá folga para não cortar a resposta
            max_tokens: busca ? Math.max(maxTokens, 2500) : maxTokens,
            temperature,
            ...(model.startsWith('openai/') ? { reasoning_effort: 'low' } : {}),
            ...(busca ? { tools: [{ type: 'browser_search' }] } : {}),
            ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
            messages: [
              ...((busca ? sysText : sysSemBusca) ? [{ role: 'system', content: busca ? sysText : sysSemBusca }] : []),
              ...messages,
            ],
          }),
          signal: AbortSignal.timeout(Math.min(timeoutMs, busca ? 40000 : 25000)),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          const text = finish(String(data?.choices?.[0]?.message?.content || ''));
          if (text) return { text, provider: 'groq', model: busca ? `${model}+busca` : model };
          errors.groq = `${model}: resposta vazia`;
        } else {
          errors.groq = `${model} (${res.status}): ${data?.error?.message || 'erro'}`;
          if (res.status === 401 || res.status === 403) break; // chave inválida
          // Limite por minuto numa busca na web: se a Groq pede para esperar poucos segundos, espera e
          // repete a MESMA busca (cair para um modelo sem busca faria o Léo responder sem pesquisar)
          if (res.status === 429 && busca && !jaEsperou.has(model)) {
            const espera = segundosParaTentarDeNovo(res.headers.get('retry-after'), String(data?.error?.message || ''));
            if (espera > 0 && espera <= 10) {
              jaEsperou.add(model);
              await new Promise(r => setTimeout(r, espera * 1000 + 300));
              i--;
              continue;
            }
          }
          // 429 (limite gratuito), 413 (texto grande demais) ou 5xx: tenta o próximo modelo
        }
      } catch (err: any) {
        errors.groq = `${model}: ${err?.message || 'timeout/rede'}`;
      }
    }
    return null;
  }

  async function callOllama(): Promise<GenerateTextResult | null> {
    const { url, model: requestedModel, explicit } = resolveOllamaTarget(configs);
    if (!explicit && preferred !== 'ollama') return null; // sem Ollama configurado: não espera por um servidor inexistente
    const send = (model: string) =>
      fetch(`${url}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...ollamaAuthHeaders() },
        body: JSON.stringify({
          model,
          stream: false,
          ...(jsonMode && !isOllamaCloud(url) ? { format: 'json' } : {}),
          options: { temperature, num_predict: maxTokens },
          messages: [...(sysSemBusca ? [{ role: 'system', content: sysSemBusca }] : []), ...messages],
        }),
        signal: AbortSignal.timeout(ollamaTimeoutMs),
      });

    let model = ollamaModelFallback.get(`${url}|${requestedModel}`) || requestedModel;
    try {
      let res = await send(model);
      if (res.status === 404) {
        // Modelo pedido não está instalado: usa o que existir no servidor.
        const installed = await pickInstalledOllamaModel(url);
        if (installed && installed !== model) {
          ollamaModelFallback.set(`${url}|${requestedModel}`, installed);
          model = installed;
          res = await send(model);
        }
      }
      if (res.ok) {
        const data = await res.json();
        const text = finish(String(data?.message?.content || ''));
        if (text) return { text, provider: 'ollama', model };
        errors.ollama = `${model}: resposta vazia`;
      } else {
        const body = await res.text().catch(() => '');
        errors.ollama = `${model} (${res.status})${body ? `: ${body.slice(0, 160)}` : ''} em ${url}`;
      }
    } catch (err: any) {
      errors.ollama = `${err?.message || 'inacessível'} em ${url}`;
    }
    return null;
  }

  async function callGemini(): Promise<GenerateTextResult | null> {
    if (!keys.gemini) return null;
    const models = Array.from(new Set([configuredModel(configs, 'gemini-'), 'gemini-2.5-flash'].filter(Boolean)));
    const contents = messages.map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] }));
    for (const model of models) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${keys.gemini}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents,
              ...(sysSemBusca ? { systemInstruction: { parts: [{ text: sysSemBusca }] } } : {}),
              generationConfig: {
                temperature,
                maxOutputTokens: maxTokens,
                ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
              },
            }),
            signal: AbortSignal.timeout(timeoutMs),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          const text = finish(String(data?.candidates?.[0]?.content?.parts?.[0]?.text || ''));
          if (text) return { text, provider: 'gemini', model };
        } else {
          errors.gemini = `${model} (${res.status}): ${data?.error?.message || 'erro'}`;
        }
      } catch (err: any) {
        errors.gemini = err?.message || 'timeout/rede';
      }
    }
    return null;
  }

  async function callClaude(): Promise<GenerateTextResult | null> {
    if (!keys.claude) return null;
    // Os modelos antigos (claude-sonnet-4-20250514, claude-3-5-haiku-latest) foram aposentados.
    const models = Array.from(new Set([configuredModel(configs, 'claude-'), 'claude-opus-5-5'].filter(Boolean)));
    for (const model of models) {
      try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': keys.claude,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            // Os modelos atuais raciocinam antes de responder (thinking sempre ativo) e esse
            // raciocínio conta no limite: com o teto antigo a resposta saía cortada ou vazia.
            // Eles também recusam `temperature` (400); a profundidade vem de `effort`.
            max_tokens: Math.max(maxTokens * 4, 8000),
            output_config: { effort: 'low' },
            ...(sysSemBusca ? { system: sysSemBusca } : {}),
            messages,
          }),
          signal: AbortSignal.timeout(Math.max(timeoutMs, 90000)),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          // O primeiro bloco pode ser de raciocínio (type "thinking"): junta só os blocos de texto.
          const blocos: Array<{ type?: string; text?: string }> = Array.isArray(data?.content) ? data.content : [];
          const text = finish(blocos.filter(b => b?.type === 'text').map(b => b.text || '').join(''));
          if (text) return { text, provider: 'claude', model };
          errors.claude = data?.stop_reason === 'refusal'
            ? `${model}: a IA recusou responder a esta pergunta`
            : `${model}: resposta vazia (${data?.stop_reason || 'sem motivo'})`;
        } else {
          errors.claude = `${model} (${res.status}): ${data?.error?.message || 'erro'}`;
          if (res.status === 401 || res.status === 403) break; // chave inválida: não adianta trocar de modelo
        }
      } catch (err: any) {
        errors.claude = err?.message || 'timeout/rede';
      }
    }
    return null;
  }

  async function callOpenAI(): Promise<GenerateTextResult | null> {
    if (!keys.openai) return null;
    const model = configuredModel(configs, 'gpt-') || 'gpt-4o-mini';
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keys.openai}` },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [...(sysSemBusca ? [{ role: 'system', content: sysSemBusca }] : []), ...messages],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const text = finish(String(data?.choices?.[0]?.message?.content || ''));
        if (text) return { text, provider: 'openai', model };
      } else {
        errors.openai = `${model} (${res.status}): ${data?.error?.message || 'erro'}`;
      }
    } catch (err: any) {
      errors.openai = err?.message || 'timeout/rede';
    }
    return null;
  }

  async function callCerebras(): Promise<GenerateTextResult | null> {
    if (!keys.cerebras) return null;
    const enviar = (model: string) =>
      fetch('https://api.cerebras.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${keys.cerebras}` },
        body: JSON.stringify({
          model,
          max_completion_tokens: maxTokens,
          temperature,
          ...(model.startsWith('gpt-oss') ? { reasoning_effort: 'low' } : {}),
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
          messages: [...(sysSemBusca ? [{ role: 'system', content: sysSemBusca }] : []), ...messages],
        }),
        signal: AbortSignal.timeout(Math.min(timeoutMs, 25000)),
      });

    const tentados = new Set<string>();
    let fila = Array.from(new Set([(process.env.CEREBRAS_MODEL || '').trim(), ...CEREBRAS_MODELS].filter(Boolean)));
    let listouDaApi = false;
    while (fila.length > 0) {
      const model = fila.shift() as string;
      if (tentados.has(model)) continue;
      tentados.add(model);
      try {
        const res = await enviar(model);
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          const text = finish(String(data?.choices?.[0]?.message?.content || ''));
          if (text) return { text, provider: 'cerebras', model };
          errors.cerebras = `${model}: resposta vazia`;
        } else {
          errors.cerebras = `${model} (${res.status}): ${data?.message || data?.error?.message || 'erro'}`;
          if (res.status === 401 || res.status === 403) break; // chave inválida
          // Modelo inexistente na conta: descobre os que existem (uma vez) e tenta eles
          if ((res.status === 404 || res.status === 400) && !listouDaApi) {
            listouDaApi = true;
            fila = [...fila, ...(await listarModelosCerebras(keys.cerebras))];
          }
          // 429 (limite gratuito) ou 5xx: tenta o próximo modelo
        }
      } catch (err: any) {
        errors.cerebras = `${model}: ${err?.message || 'timeout/rede'}`;
      }
    }
    return null;
  }

  const callers: Record<AiProviderName, () => Promise<GenerateTextResult | null>> = {
    groq: callGroq,
    cerebras: callCerebras,
    ollama: callOllama,
    gemini: callGemini,
    claude: callClaude,
    openai: callOpenAI,
  };

  const asProvider = (p: unknown): AiProviderName | null =>
    PROVIDERS.includes(p as AiProviderName) ? (p as AiProviderName) : null;

  const prefValido = asProvider(preferred);
  // Regra global: sempre prioriza Groq primeiro (nunca deixa Gemini furar a fila da Groq).
  const order = Array.from(
    new Set<AiProviderName>(
      [
        'groq',
        'cerebras',
        prefValido && prefValido !== 'gemini' ? prefValido : null,
        'ollama',
        'claude',
        'openai',
      ].filter((p): p is AiProviderName => !!p)
    )
  );

  const inicio = Date.now();
  for (const provider of order) {
    const out = await callers[provider]();
    if (out?.text) {
      registrarEventoIa({ tipo: 'texto', ok: true, provedor: out.provider, modelo: out.model, ms: Date.now() - inicio });
      if (webSearch && !jsonMode) {
        const pesquisou = String(out.model || '').endsWith('+busca');
        registrarEventoIa({ tipo: 'busca', ok: pesquisou, provedor: out.provider, modelo: out.model, erro: pesquisou ? null : errors.groq || 'sem modelo com busca' });
      }
      return out;
    }
  }

  const labels: Record<AiProviderName, string> = { groq: 'Groq', cerebras: 'Cerebras', ollama: 'Ollama', gemini: 'Gemini', claude: 'Claude', openai: 'OpenAI' };
  const error =
    order
      .filter(p => errors[p])
      .map(p => `${labels[p]}: ${errors[p]}`)
      .join(' | ') || IA_NAO_CONFIGURADA;

  console.warn('[AI] Todos os provedores falharam:', error);
  registrarEventoIa({ tipo: 'texto', ok: false, ms: Date.now() - inicio, erro: error });
  return { text: null, error };
}
