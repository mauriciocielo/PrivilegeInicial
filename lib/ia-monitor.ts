// ============================================================
// MONITOR DA IA — registra cada chamada (texto e transcrição de áudio)
// ============================================================
// O bot do WhatsApp roda no Railway e o painel no Vercel: olhar as variáveis de ambiente
// do painel não diz nada sobre o bot. Por isso cada processo grava no banco qual servidor
// fez a chamada, quais chaves de IA ele enxerga e se deu certo. O Monitor 24h lê daqui.

import { getEmailDbPool } from './email-db';

/** 'inicio' = o processo subiu (registra as chaves que ele enxerga, mesmo sem nenhuma conversa). */
/** 'busca': pedido com pesquisa na web; ok=false quando a resposta saiu sem pesquisar (cota, erro). */
export type TipoEventoIa = 'texto' | 'transcricao' | 'inicio' | 'busca';

let tabelaGarantida = false;
let ultimaLimpeza = 0;

function nomeServidor(): string {
  if (process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID || process.env.RAILWAY_SERVICE_ID) return 'railway';
  if (process.env.VERCEL) return 'vercel';
  if (process.env.NETLIFY) return 'netlify';
  return 'local';
}

/** Quais chaves de IA este processo enxerga (só sim/não, nunca o valor). */
export function chavesIaPresentes(): Record<string, boolean> {
  // Confere o formato (prefixo) de cada chave: texto de exemplo como "COLE_SUA_CHAVE" não conta
  const tem = (formato: RegExp, ...nomes: string[]) =>
    nomes.some((n) => formato.test(String(process.env[n] || '').trim().replace(/^["']+|["']+$/g, '')));
  return {
    groq: tem(/^gsk_\w{20,}/, 'GROQ_API_KEY', 'GROQ_KEY', 'NEXT_PUBLIC_GROQ_API_KEY'),
    cerebras: tem(/^csk-\w{20,}/, 'CEREBRAS_API_KEY'),
    gemini: tem(/^AIza[\w-]{20,}/, 'GEMINI_API_KEY', 'NEXT_PUBLIC_GEMINI_API_KEY'),
    claude: tem(/^sk-ant-/, 'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY'),
    openai: tem(/^sk-(?!ant-)/, 'OPENAI_API_KEY'),
    ollama: tem(/^https?:\/\//, 'OLLAMA_BASE_URL'),
    // Voz do Léo nas respostas em áudio e no bom dia
    elevenlabs: tem(
      /^\S{20,}$/,
      'ELEVENLABS_API_KEY',
      'ELEVEN_LABS_API_KEY',
      'ELEVENLABS_KEY',
      'ELEVEN_API_KEY',
      'ELEVENLABS_TOKEN',
      'XI_API_KEY'
    ),
  };
}

async function garantirTabela() {
  const pool = getEmailDbPool();
  if (!pool) return null;
  if (!tabelaGarantida) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ia_eventos (
        id BIGSERIAL PRIMARY KEY,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        servidor TEXT NOT NULL,
        tipo TEXT NOT NULL,
        ok BOOLEAN NOT NULL,
        provedor TEXT,
        modelo TEXT,
        ms INTEGER,
        erro TEXT,
        chaves TEXT
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_ia_eventos_dt ON ia_eventos(created_at DESC)`);
    tabelaGarantida = true;
  }
  return pool;
}

/** Registra uma chamada de IA. Nunca lança erro nem atrasa a resposta ao cliente. */
export function registrarEventoIa(evt: {
  tipo: TipoEventoIa;
  ok: boolean;
  provedor?: string | null;
  modelo?: string | null;
  ms?: number;
  erro?: string | null;
}): void {
  if (process.env.VITEST) return;
  (async () => {
    const pool = await garantirTabela();
    if (!pool) return;
    // Também vale a chave salva na tela de configuração da IA do WhatsApp (usada quando falta no ambiente)
    const chaves = chavesIaPresentes();
    try {
      const cfg = await pool.query(`SELECT api_key, gemini_api_key FROM whatsapp_config WHERE id = 'default' LIMIT 1`);
      const apiKey = String(cfg.rows[0]?.api_key || '').trim();
      if (/^gsk_/.test(apiKey)) chaves.groq = true;
      if (/^csk-/.test(apiKey)) chaves.cerebras = true;
      if (/^AIza/.test(apiKey) || /^AIza/.test(String(cfg.rows[0]?.gemini_api_key || ''))) chaves.gemini = true;
    } catch {
      // tabela opcional
    }
    await pool.query(
      `INSERT INTO ia_eventos (servidor, tipo, ok, provedor, modelo, ms, erro, chaves)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        nomeServidor(),
        evt.tipo,
        evt.ok,
        evt.provedor || null,
        evt.modelo || null,
        Math.round(evt.ms || 0),
        evt.erro ? String(evt.erro).slice(0, 600) : null,
        JSON.stringify(chaves),
      ]
    );
    if (Date.now() - ultimaLimpeza > 6 * 60 * 60 * 1000) {
      ultimaLimpeza = Date.now();
      await pool.query(`DELETE FROM ia_eventos WHERE created_at < NOW() - INTERVAL '15 days'`);
    }
  })().catch(() => {});
}

export interface ResumoServidorIa {
  servidor: string;
  chaves: Record<string, boolean>;
  total: number;
  falhas: number;
  transcricoes: number;
  transcricoesFalhas: number;
  ultimoSucesso: string | null;
  ultimaFalha: string | null;
  ultimoErro: string | null;
  provedores: Record<string, number>;
}

export interface ResumoSaudeIa {
  servidores: ResumoServidorIa[];
  /** Pesquisas na web nas últimas 3h: quantas saíram sem pesquisar e o último erro. */
  busca?: { total: number; falhas: number; ultimoErro: string | null };
  /** Respostas do Léo hoje que saíram como "instabilidade"/"vou chamar a equipe" (IA não respondeu). */
  respostasSemIaHoje: number;
  alerta: string | null;
}

export async function resumoSaudeIa(): Promise<ResumoSaudeIa> {
  const vazio: ResumoSaudeIa = { servidores: [], respostasSemIaHoje: 0, alerta: null };
  const pool = await garantirTabela().catch(() => null);
  if (!pool) return vazio;

  const [agreg, ultimos, provs, semIa, buscas] = await Promise.all([
    pool.query(
      `SELECT servidor,
              COUNT(*) FILTER (WHERE tipo = 'texto')::int AS total,
              COUNT(*) FILTER (WHERE tipo = 'texto' AND NOT ok)::int AS falhas,
              COUNT(*) FILTER (WHERE tipo = 'transcricao')::int AS transcricoes,
              COUNT(*) FILTER (WHERE tipo = 'transcricao' AND NOT ok)::int AS transcricoes_falhas,
              MAX(created_at) FILTER (WHERE ok AND tipo <> 'inicio') AS ultimo_sucesso,
              MAX(created_at) FILTER (WHERE NOT ok AND tipo <> 'inicio') AS ultima_falha
       FROM ia_eventos WHERE created_at >= NOW() - INTERVAL '24 hours'
       GROUP BY servidor ORDER BY servidor`
    ),
    pool.query(
      `SELECT DISTINCT ON (servidor) servidor, chaves,
              (SELECT e2.erro FROM ia_eventos e2 WHERE e2.servidor = e.servidor AND NOT e2.ok
               ORDER BY e2.created_at DESC LIMIT 1) AS ultimo_erro
       FROM ia_eventos e ORDER BY servidor, created_at DESC`
    ),
    pool.query(
      `SELECT servidor, provedor, COUNT(*)::int AS n FROM ia_eventos
       WHERE created_at >= NOW() - INTERVAL '24 hours' AND ok AND tipo = 'texto'
       GROUP BY servidor, provedor`
    ),
    pool
      .query(
        `SELECT COUNT(*)::int AS n FROM whatsapp_messages
         WHERE from_me AND sent_by = 'bot'
           AND "timestamp" >= date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
           AND (text LIKE '%Tive uma instabilidade%' OR text LIKE 'Vou chamar alguém da nossa equipe%')`
      )
      .catch(() => ({ rows: [{ n: 0 }] })),
    pool
      .query(
        `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE NOT ok)::int AS falhas,
                (SELECT erro FROM ia_eventos WHERE tipo = 'busca' AND NOT ok ORDER BY created_at DESC LIMIT 1) AS ultimo_erro
         FROM ia_eventos WHERE tipo = 'busca' AND created_at >= NOW() - INTERVAL '3 hours'`
      )
      .catch(() => ({ rows: [{ total: 0, falhas: 0, ultimo_erro: null }] })),
  ]);
  const busca = {
    total: Number(buscas.rows[0]?.total || 0),
    falhas: Number(buscas.rows[0]?.falhas || 0),
    ultimoErro: buscas.rows[0]?.ultimo_erro ? String(buscas.rows[0].ultimo_erro) : null,
  };

  const porServidor = new Map<string, ResumoServidorIa>();
  for (const u of ultimos.rows) {
    let chaves: Record<string, boolean> = {};
    try {
      chaves = JSON.parse(u.chaves || '{}');
    } catch {
      chaves = {};
    }
    porServidor.set(u.servidor, {
      servidor: u.servidor,
      chaves,
      total: 0,
      falhas: 0,
      transcricoes: 0,
      transcricoesFalhas: 0,
      ultimoSucesso: null,
      ultimaFalha: null,
      ultimoErro: u.ultimo_erro || null,
      provedores: {},
    });
  }
  for (const a of agreg.rows) {
    const s = porServidor.get(a.servidor);
    if (!s) continue;
    s.total = a.total;
    s.falhas = a.falhas;
    s.transcricoes = a.transcricoes;
    s.transcricoesFalhas = a.transcricoes_falhas;
    s.ultimoSucesso = a.ultimo_sucesso ? new Date(a.ultimo_sucesso).toISOString() : null;
    s.ultimaFalha = a.ultima_falha ? new Date(a.ultima_falha).toISOString() : null;
  }
  for (const p of provs.rows) {
    const s = porServidor.get(p.servidor);
    if (s && p.provedor) s.provedores[p.provedor] = p.n;
  }

  const servidores = Array.from(porServidor.values());
  const respostasSemIaHoje = Number(semIa.rows[0]?.n || 0);

  let alerta: string | null = null;
  const railway = servidores.find((s) => s.servidor === 'railway');
  if (railway && !railway.chaves.groq && !railway.chaves.cerebras) {
    alerta = 'O servidor do WhatsApp (Railway) não tem GROQ_API_KEY nem CEREBRAS_API_KEY: o Léo fica sem IA e sem transcrição de áudio.';
  } else if (railway && !railway.chaves.groq) {
    alerta = 'O servidor do WhatsApp (Railway) está sem GROQ_API_KEY: áudios não são transcritos e não há pesquisa na web.';
  } else if (railway && railway.total >= 5 && railway.falhas / railway.total > 0.3) {
    alerta = `A IA do WhatsApp falhou em ${railway.falhas} de ${railway.total} chamadas nas últimas 24h.`;
  } else if (respostasSemIaHoje >= 3) {
    alerta = `${respostasSemIaHoje} respostas do Léo hoje saíram sem IA (instabilidade).`;
  } else if (busca.total >= 3 && busca.falhas / busca.total >= 0.6) {
    const cota = /tokens per day|TPD/i.test(busca.ultimoErro || '');
    alerta = cota
      ? `A cota diária de pesquisa na web da Groq acabou: ${busca.falhas} de ${busca.total} pesquisas nas últimas 3h saíram sem pesquisar (clima, preços e notícias).`
      : `A pesquisa na web falhou em ${busca.falhas} de ${busca.total} pedidos nas últimas 3h.`;
  }

  return { servidores, respostasSemIaHoje, alerta, busca };
}
