import { getEmailDbPool } from './email-db';
import { generateText, stripJsonFences } from './ai-provider';
import { getWhatsAppConfig } from './whatsapp-service';
import {
  REGEX_SQL_PALAVRAS_DE_CASAL,
  contemPalavraDeCasal,
  removerFrasesComPalavrasDeCasal,
} from './whats-pessoal-guardas';

export interface PerfilEstiloAprendido {
  resumoEstilo: string;
  saudacoes: string[];
  expressoesTipicas: string[];
  usoEmojis: string;
  tamanhoMedioMensagens: string;
  jeitoComercial: string;
  exemplosReais: Array<{ pergunta: string; respostaDono: string }>;
  instrucoesClonagem: string;
  mensagensAnalisadas: number;
  atualizadoEm: string;
}

/**
 * Tira do perfil tudo o que o dono só usa com a esposa (amor, linda, mozão...): essas palavras
 * nunca podem chegar à IA, para ninguém. Vale para perfis já salvos e para os novos.
 */
export function limparPerfilDePalavrasDeCasal(perfil: PerfilEstiloAprendido): PerfilEstiloAprendido {
  const limparLista = (lista: unknown) =>
    Array.isArray(lista) ? lista.map(String).filter((x) => !contemPalavraDeCasal(x)) : [];
  return {
    ...perfil,
    resumoEstilo: removerFrasesComPalavrasDeCasal(perfil.resumoEstilo),
    saudacoes: limparLista(perfil.saudacoes),
    expressoesTipicas: Array.from(new Set(limparLista(perfil.expressoesTipicas))),
    usoEmojis: removerFrasesComPalavrasDeCasal(perfil.usoEmojis),
    tamanhoMedioMensagens: removerFrasesComPalavrasDeCasal(perfil.tamanhoMedioMensagens),
    jeitoComercial: removerFrasesComPalavrasDeCasal(perfil.jeitoComercial),
    instrucoesClonagem: removerFrasesComPalavrasDeCasal(perfil.instrucoesClonagem),
    exemplosReais: Array.isArray(perfil.exemplosReais)
      ? perfil.exemplosReais.filter(
          (ex) => !contemPalavraDeCasal(ex?.pergunta || '') && !contemPalavraDeCasal(ex?.respostaDono || '')
        )
      : [],
  };
}

const learningDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const manualMsgsCounter = new Map<string, number>();
let tabelaPerfilGarantida = false;

export async function ensurePerfilEstiloTable(): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;
  if (tabelaPerfilGarantida) return true;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_perfil_estilo (
      owner_id TEXT PRIMARY KEY,
      perfil_json JSONB NOT NULL,
      instrucoes_prompt TEXT NOT NULL DEFAULT '',
      mensagens_analisadas INT NOT NULL DEFAULT 0,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  tabelaPerfilGarantida = true;
  return true;
}

export async function getPerfilEstiloAprendido(ownerId: string): Promise<{
  ativo: boolean;
  perfil: PerfilEstiloAprendido | null;
}> {
  const pool = getEmailDbPool();
  if (!pool) return { ativo: true, perfil: null };
  await ensurePerfilEstiloTable();

  const res = await pool.query(
    `SELECT perfil_json, ativo FROM whats_pessoal_perfil_estilo WHERE owner_id = $1 LIMIT 1`,
    [ownerId]
  );
  const row = res.rows[0];
  if (!row) return { ativo: true, perfil: null };
  return {
    ativo: row.ativo !== false,
    perfil: row.perfil_json ? limparPerfilDePalavrasDeCasal(row.perfil_json as PerfilEstiloAprendido) : null,
  };
}

export async function setPerfilEstiloAtivo(ownerId: string, ativo: boolean): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensurePerfilEstiloTable();
  await pool.query(
    `UPDATE whats_pessoal_perfil_estilo SET ativo = $2, updated_at = NOW() WHERE owner_id = $1`,
    [ownerId, ativo]
  );
}

/**
 * Formata o perfil aprendido para injeção direta no prompt da IA (respostas, abordagem comercial e follow-ups).
 */
export function montarBlocoPromptEstiloPessoal(perfil: PerfilEstiloAprendido | null, ativo = true): string {
  if (!perfil || !ativo) return '';

  const linhas: string[] = [
    `DNA DE ESCRITA DO DONO (APRENDIDO DE ${perfil.mensagensAnalisadas} MENSAGENS REAIS ENVIADAS POR ELE NO WHATSAPP — IMITE ESTE ESTILO COM FIDELIDADE):`,
    `• Estilo geral: ${perfil.resumoEstilo}`,
    perfil.saudacoes?.length ? `• Saudações que ele realmente usa: ${perfil.saudacoes.join(', ')}` : '',
    perfil.expressoesTipicas?.length ? `• Expressões/palavras típicas dele: ${perfil.expressoesTipicas.join(', ')}` : '',
    perfil.usoEmojis ? `• Uso de emojis: ${perfil.usoEmojis}` : '',
    perfil.tamanhoMedioMensagens ? `• Tamanho das mensagens: ${perfil.tamanhoMedioMensagens}` : '',
    perfil.jeitoComercial ? `• Jeito de atender/negociar: ${perfil.jeitoComercial}` : '',
    perfil.instrucoesClonagem ? `• Regra de ouro para soar exatamente como ele: ${perfil.instrucoesClonagem}` : '',
    `• REGRA DE ADEQUAÇÃO DE TOM (OBRIGATÓRIA): Nunca use gírias muito íntimas (como "mano", "manooo", "véi", "kkk", "parça", "fala irmão") com clientes, empresas, leads ou desconhecidos — com eles mantenha o jeito direto e leve do dono, mas sempre profissional e respeitoso. Só use gírias descontraídas com contatos de Família ou se a própria pessoa falar assim primeiro.`,
  ].filter(Boolean);

  if (Array.isArray(perfil.exemplosReais) && perfil.exemplosReais.length > 0) {
    linhas.push(`• Exemplos reais de como ele responde no WhatsApp:`);
    for (const ex of perfil.exemplosReais.slice(0, 8)) {
      linhas.push(`  - Contato: "${ex.pergunta}" -> Ele: "${ex.respostaDono}"`);
    }
  }

  return linhas.join('\n');
}

/**
 * Formata o perfil aprendido do consultor de consórcios para manter o atendimento
 * próximo, humano e pessoal, sem perder o profissionalismo consultivo.
 */
export function montarBlocoEstiloConsultorConsorcio(
  perfil: PerfilEstiloAprendido | null,
  ativo = true
): string {
  if (!ativo) return '';

  const baseDiretriz = [
    'JEITO DO CONSULTOR (ATENDIMENTO PESSOAL E PROFISSIONAL):',
    '• Seja próximo, caloroso e humano — chame o cliente pelo primeiro nome quando souber e converse como um consultor de confiança no WhatsApp, nunca como robô ou telemarketing.',
    '• Mantenha sempre o equilíbrio entre proximidade e profissionalismo: evite gírias íntimas ("mano", "véi", "parça", "kkk") e nunca prometa contemplação garantida.',
  ];

  if (!perfil) {
    return baseDiretriz.join('\n');
  }

  const linhas = [
    `JEITO REAL DO CONSULTOR (APRENDIDO CONTINUAMENTE DE ${perfil.mensagensAnalisadas} MENSAGENS REAIS DELE NO WHATSAPP):`,
    `• Estilo de comunicação: ${perfil.resumoEstilo}`,
    perfil.saudacoes?.length ? `• Saudações naturais dele: ${perfil.saudacoes.join(', ')}` : '',
    perfil.expressoesTipicas?.length ? `• Expressões típicas dele (use com naturalidade e moderação): ${perfil.expressoesTipicas.join(', ')}` : '',
    perfil.usoEmojis ? `• Uso de emojis: ${perfil.usoEmojis}` : '',
    perfil.tamanhoMedioMensagens ? `• Tamanho das respostas: ${perfil.tamanhoMedioMensagens}` : '',
    perfil.jeitoComercial ? `• Como ele atende e conduz o cliente: ${perfil.jeitoComercial}` : '',
    perfil.instrucoesClonagem ? `• Adaptação contínua: ${perfil.instrucoesClonagem}` : '',
    '• EQUILÍBRIO OBRIGATÓRIO: Use essa proximidade e o vocabulário natural do consultor para o cliente sentir que está falando com alguém próximo, mas mantenha postura consultiva, clara e profissional em todo momento (sem gírias íntimas excessivas).',
  ].filter(Boolean);

  if (Array.isArray(perfil.exemplosReais) && perfil.exemplosReais.length > 0) {
    linhas.push('• Exemplos reais de como o consultor atende:');
    for (const ex of perfil.exemplosReais.slice(0, 6)) {
      linhas.push(`  - Cliente: "${ex.pergunta}" -> Consultor: "${ex.respostaDono}"`);
    }
  }

  return linhas.join('\n');
}

/**
 * Extração estatística local garantida caso a IA não devolva JSON estrito —
 * garante que o perfil SEMPRE é aprendido a partir das mensagens reais do usuário.
 */
function construirPerfilFallbackLocal(
  enviadas: string[],
  pares: Array<{ pergunta: string; resposta: string }>
): PerfilEstiloAprendido {
  const saudacoesEncontradas = new Set<string>();
  const expressoesEncontradas = new Set<string>();
  let totalChars = 0;
  let msgsComEmoji = 0;

  const saudacoesPossiveis = [
    'bom dia',
    'boa tarde',
    'boa noite',
    'opa',
    'fala',
    'oi',
    'olá',
    'ola',
    'tudo bem',
    'tudo certo',
    'blz',
    'beleza',
    'joia',
  ];
  const expressoesPossiveis = [
    'vc',
    'tbm',
    'blz',
    'show',
    'fechado',
    'combinado',
    'beleza',
    'tranquilo',
    'perfeito',
    'top',
    'valeu',
    'obrigado',
    'obg',
    'bora',
    'tmj',
    'certo',
    'ok',
    'vamos ver',
    'me avisa',
    'te aviso',
  ];

  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

  for (const m of enviadas) {
    totalChars += m.length;
    if (emojiRegex.test(m)) msgsComEmoji++;
    const lower = m.toLowerCase();
    for (const s of saudacoesPossiveis) {
      if (lower.startsWith(s) || lower.includes(` ${s}`)) saudacoesEncontradas.add(s);
    }
    for (const e of expressoesPossiveis) {
      if (new RegExp(`\\b${e}\\b`, 'i').test(lower)) expressoesEncontradas.add(e);
    }
  }

  const mediaChars = Math.round(totalChars / Math.max(1, enviadas.length));
  const pctEmoji = Math.round((msgsComEmoji / Math.max(1, enviadas.length)) * 100);

  return {
    resumoEstilo:
      mediaChars <= 65
        ? 'Escreve de forma bem curta, direta e objetiva no WhatsApp, indo direto ao ponto sem enrolação.'
        : mediaChars <= 140
          ? 'Escreve mensagens equilibradas (2 a 3 linhas), claras, cordiais e naturais de WhatsApp.'
          : 'Costuma dar explicações completas e detalhadas, mantendo tom próximo e consultivo.',
    saudacoes: Array.from(saudacoesEncontradas).slice(0, 6),
    expressoesTipicas: Array.from(expressoesEncontradas).slice(0, 10),
    usoEmojis:
      pctEmoji === 0
        ? 'Quase não usa emojis — prefira texto limpo sem emojis.'
        : pctEmoji <= 25
          ? 'Usa emojis com moderação (apenas ocasionalmente).'
          : 'Usa emojis com frequência para deixar a conversa leve.',
    tamanhoMedioMensagens: `Média de ~${mediaChars} caracteres por mensagem.`,
    jeitoComercial: 'Comunicação direta, prática e acessível, conduzindo a conversa com naturalidade.',
    exemplosReais: pares.slice(0, 6).map((p) => ({
      pergunta: p.pergunta.slice(0, 160),
      respostaDono: p.resposta.slice(0, 220),
    })),
    instrucoesClonagem: `Mantenha respostas próximas de ${mediaChars} caracteres, usando o mesmo vocabulário natural (${Array.from(expressoesEncontradas).slice(0, 5).join(', ') || 'direto e cordial'}) e ${pctEmoji <= 10 ? 'sem exagerar em emojis' : 'com emojis leves'}.`,
    mensagensAnalisadas: enviadas.length,
    atualizadoEm: new Date().toISOString(),
  };
}

/**
 * Faz parse de textos colados pelo usuário ou exportados do WhatsApp (.txt)
 * para reforçar o aprendizado do estilo.
 */
export function extrairMensagensDeTextoColado(textoExtra: string, nomeDono?: string): string[] {
  const linhas = (textoExtra || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const saida: string[] = [];
  const nomeLower = (nomeDono || '').trim().toLowerCase();

  for (const linha of linhas) {
    // Formato exportação WhatsApp: "12/12/2026 14:30 - Cielo: Opa, tudo certo!"
    const mWa = linha.match(/^\d{1,2}\/\d{1,2}\/\d{2,4}[,\s]+\d{1,2}:\d{2}(?::\d{2})?\s*-\s*([^:]+):\s*(.+)$/);
    if (mWa) {
      const autor = mWa[1].trim().toLowerCase();
      const corpo = mWa[2].trim();
      if (corpo.includes('<Mídia oculta>') || corpo.includes('omitted')) continue;
      if (!nomeLower || autor.includes(nomeLower)) {
        saida.push(corpo.slice(0, 320));
      }
      continue;
    }
    // Linha solta colada diretamente como exemplo de fala do dono
    saida.push(linha.slice(0, 320));
  }

  return saida.slice(0, 120);
}

/**
 * Analisa as mensagens reais enviadas pelo dono (from_me = TRUE, excluindo mensagens do bot)
 * + eventuais exemplos colados/exportados para aprender seu perfil, vocabulário, tom e jeito de responder.
 */
export async function aprenderPerfilEstiloDoHistorico(
  ownerId: string,
  opcoes?: { textoExtra?: string; nomeDono?: string }
): Promise<{
  ok: boolean;
  mensagensAnalisadas: number;
  perfil?: PerfilEstiloAprendido;
  motivo?: string;
}> {
  const pool = getEmailDbPool();
  if (!pool) return { ok: false, mensagensAnalisadas: 0, motivo: 'Banco indisponível.' };
  await ensurePerfilEstiloTable();

  const chatPrefix = `${ownerId}_%`;

  // 1. Busca até 150 mensagens reais enviadas pelo próprio usuário (por owner_id OU prefixo chat_id)
  const sentRes = await pool
    .query(
      `SELECT chat_id, text, timestamp
         FROM whatsapp_messages
        WHERE (owner_id = $1 OR chat_id LIKE $2)
          AND from_me = TRUE
          AND COALESCE(sent_by, '') <> 'bot'
          AND text IS NOT NULL
          AND LENGTH(TRIM(text)) >= 3
          AND text NOT LIKE '📷%'
          AND text NOT LIKE '🎤%'
          AND text NOT LIKE '📄%'
          AND text NOT LIKE '🎧%'
          AND chat_id NOT IN (
            SELECT DISTINCT chat_id FROM whatsapp_messages
             WHERE (owner_id = $1 OR chat_id LIKE $2) AND from_me = TRUE AND text ~* $3
          )
        ORDER BY timestamp DESC
        LIMIT 150`,
      [ownerId, chatPrefix, REGEX_SQL_PALAVRAS_DE_CASAL]
    )
    .catch(() => null);

  const enviadasDb = (sentRes?.rows || []).map((r) => String(r.text || '').trim().slice(0, 320));
  const enviadasExtra = opcoes?.textoExtra
    ? extrairMensagensDeTextoColado(opcoes.textoExtra, opcoes.nomeDono)
    : [];

  const enviadas = [...enviadasExtra, ...enviadasDb].filter(Boolean);

  if (enviadas.length < 2) {
    return {
      ok: false,
      mensagensAnalisadas: enviadas.length,
      motivo:
        'Ainda não há mensagens enviadas suficientes sincronizadas no banco (encontradas: ' +
        enviadas.length +
        '). Envie algumas mensagens pelo celular ou cole exemplos de como você conversa abaixo e clique em Aprender.',
    };
  }

  // 2. Monta até 25 pares reais (mensagem recebida -> resposta do dono no mesmo chat)
  const pairsRes = await pool
    .query(
      `WITH ordered AS (
         SELECT chat_id, from_me, sent_by, text, timestamp,
                LAG(text) OVER (PARTITION BY chat_id ORDER BY timestamp ASC) AS prev_text,
                LAG(from_me) OVER (PARTITION BY chat_id ORDER BY timestamp ASC) AS prev_from_me
           FROM whatsapp_messages
          WHERE (owner_id = $1 OR chat_id LIKE $2)
            AND text IS NOT NULL
            AND LENGTH(TRIM(text)) >= 3
       )
       SELECT prev_text, text
         FROM ordered
        WHERE from_me = TRUE
          AND prev_from_me = FALSE
          AND COALESCE(sent_by, '') <> 'bot'
          AND prev_text IS NOT NULL
          AND LENGTH(TRIM(prev_text)) >= 4
          AND LENGTH(TRIM(text)) >= 3
          AND text NOT LIKE '📷%'
          AND text NOT LIKE '🎤%'
          AND chat_id NOT IN (
            SELECT DISTINCT chat_id FROM whatsapp_messages
             WHERE (owner_id = $1 OR chat_id LIKE $2) AND from_me = TRUE AND text ~* $3
          )
        ORDER BY timestamp DESC
        LIMIT 25`,
      [ownerId, chatPrefix, REGEX_SQL_PALAVRAS_DE_CASAL]
    )
    .catch(() => null);

  const pares = (pairsRes?.rows || []).map((r) => ({
    pergunta: String(r.prev_text || '').trim().slice(0, 180),
    resposta: String(r.text || '').trim().slice(0, 220),
  }));

  const [cfgOwner, cfgDefault] = await Promise.all([
    getWhatsAppConfig(ownerId).catch(() => null),
    getWhatsAppConfig('default').catch(() => null),
  ]);

  const amostraEnviadas = enviadas
    .slice(0, 80)
    .map((m, i) => `${i + 1}. "${m}"`)
    .join('\n');

  const amostraPares = pares
    .slice(0, 20)
    .map((p, i) => `${i + 1}. Contato: "${p.pergunta}" -> Dono: "${p.resposta}"`)
    .join('\n');

  const ai = await generateText({
    system: [
      'Você é um especialista em análise linguística e clonagem de estilo de comunicação no WhatsApp.',
      'Analise as mensagens REAIS enviadas pelo dono deste WhatsApp e extraia o "DNA de escrita" dele para que uma IA consiga responder exatamente como ele.',
      'ANONIMIZE nomes de clientes, CPFs, telefones ou valores confidenciais nos exemplos.',
      'NUNCA inclua palavras de casal ou apelidos carinhosos (amor, vida, linda, querida, meu bem, bebê, mozão etc.) em nenhum campo: são do dono com a esposa e a IA não pode usá-las com ninguém.',
      'Retorne APENAS um JSON válido (sem texto antes ou depois) com esta estrutura:',
      '{',
      '  "resumoEstilo": "Descrição clara em 2-3 frases do jeito que ele fala (formalidade, ritmo, cordialidade, objetividade)",',
      '  "saudacoes": ["lista de 3 a 6 saudações reais que ele usa"],',
      '  "expressoesTipicas": ["lista de 4 a 10 expressões, abreviações ou bordões que ele usa"],',
      '  "usoEmojis": "Como ele usa emojis (ex: usa pouco, prefere 👍 e 🙏, ou quase não usa)",',
      '  "tamanhoMedioMensagens": "Ex: Mensagens bem curtas de 1 a 2 linhas, diretas ao ponto",',
      '  "jeitoComercial": "Como ele atende clientes, negocia, tira dúvidas e combina horários",',
      '  "exemplosReais": [ { "pergunta": "Exemplo anonimizado", "respostaDono": "Resposta fiel ao estilo dele" } ],',
      '  "instrucoesClonagem": "Instrução prática e direta em 3-4 frases para a IA escrever exatamente igual a ele"',
      '}',
    ].join('\n'),
    prompt: [
      cfgOwner?.profile_name ? `Nome no perfil WhatsApp: ${cfgOwner.profile_name}` : '',
      `MENSAGENS REAIS ENVIADAS PELO DONO (${enviadas.length} analisadas):\n${amostraEnviadas}`,
      amostraPares ? `\nPARES REAIS DE CONVERSA (CONTATO -> DONO):\n${amostraPares}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    jsonMode: false,
    temperature: 0.25,
    maxTokens: 1300,
    configs: [cfgOwner, cfgDefault],
  }).catch(() => ({ text: null }));

  const raw = ai?.text ? stripJsonFences(ai.text) : '';
  let parsed: any = null;
  if (raw) {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(raw.slice(start, end + 1));
      } catch {
        parsed = null;
      }
    }
  }

  const fallback = construirPerfilFallbackLocal(enviadas, pares);

  const perfil: PerfilEstiloAprendido = parsed?.resumoEstilo
    ? {
        resumoEstilo: String(parsed.resumoEstilo || fallback.resumoEstilo).trim(),
        saudacoes:
          Array.isArray(parsed.saudacoes) && parsed.saudacoes.length > 0
            ? parsed.saudacoes.map(String).slice(0, 8)
            : fallback.saudacoes,
        expressoesTipicas:
          Array.isArray(parsed.expressoesTipicas) && parsed.expressoesTipicas.length > 0
            ? parsed.expressoesTipicas.map(String).slice(0, 12)
            : fallback.expressoesTipicas,
        usoEmojis: String(parsed.usoEmojis || fallback.usoEmojis).trim(),
        tamanhoMedioMensagens: String(parsed.tamanhoMedioMensagens || fallback.tamanhoMedioMensagens).trim(),
        jeitoComercial: String(parsed.jeitoComercial || fallback.jeitoComercial).trim(),
        exemplosReais:
          Array.isArray(parsed.exemplosReais) && parsed.exemplosReais.length > 0
            ? parsed.exemplosReais
                .filter((x: any) => x?.pergunta && x?.respostaDono)
                .slice(0, 8)
                .map((x: any) => ({
                  pergunta: String(x.pergunta).trim().slice(0, 180),
                  respostaDono: String(x.respostaDono).trim().slice(0, 240),
                }))
            : fallback.exemplosReais,
        instrucoesClonagem: String(parsed.instrucoesClonagem || fallback.instrucoesClonagem).trim(),
        mensagensAnalisadas: enviadas.length,
        atualizadoEm: new Date().toISOString(),
      }
    : fallback;

  const perfilLimpo = limparPerfilDePalavrasDeCasal(perfil);
  const instrucoesPrompt = montarBlocoPromptEstiloPessoal(perfilLimpo, true);

  await pool.query(
    `INSERT INTO whats_pessoal_perfil_estilo (owner_id, perfil_json, instrucoes_prompt, mensagens_analisadas, ativo, updated_at)
     VALUES ($1, $2::jsonb, $3, $4, TRUE, NOW())
     ON CONFLICT (owner_id) DO UPDATE SET
       perfil_json = EXCLUDED.perfil_json,
       instrucoes_prompt = EXCLUDED.instrucoes_prompt,
       mensagens_analisadas = EXCLUDED.mensagens_analisadas,
       updated_at = NOW()`,
    [ownerId, JSON.stringify(perfilLimpo), instrucoesPrompt, enviadas.length]
  );

  console.log(
    `[WhatsPessoal:Perfil] Estilo aprendido com sucesso para ${ownerId} (${enviadas.length} mensagens analisadas, ia=${Boolean(parsed?.resumoEstilo)}).`
  );

  return { ok: true, mensagensAnalisadas: enviadas.length, perfil: perfilLimpo };
}

/**
 * Agenda o aprendizado automático com debounce + retry progressivo (10s -> 35s -> 75s)
 * para garantir que o histórico do Baileys tenha terminado de gravar no banco antes de analisar.
 */
export function agendarAprendizadoPerfilAposSync(ownerId: string, tentativa = 0): void {
  if (!ownerId.startsWith('pessoal_') && !ownerId.startsWith('consorcio_')) return;
  const existing = learningDebounceTimers.get(ownerId);
  if (existing) clearTimeout(existing);

  const delays = [10_000, 25_000, 45_000];
  const delay = delays[Math.min(tentativa, delays.length - 1)];

  const timer = setTimeout(async () => {
    learningDebounceTimers.delete(ownerId);
    try {
      const res = await aprenderPerfilEstiloDoHistorico(ownerId);
      if (!res.ok && tentativa < 2) {
        agendarAprendizadoPerfilAposSync(ownerId, tentativa + 1);
      }
    } catch (err) {
      console.warn(`[WhatsPessoal:Perfil] Aviso no aprendizado automático (${ownerId}):`, err);
    }
  }, delay);

  learningDebounceTimers.set(ownerId, timer);
}

/**
 * Chamado quando o usuário envia uma mensagem manual pelo celular na sessão pessoal:
 * aprende logo nas primeiras mensagens ou atualiza o DNA a cada 12 novas mensagens reais.
 */
export function notificarMensagemManualParaAprendizado(ownerId: string): void {
  if (!ownerId.startsWith('pessoal_') && !ownerId.startsWith('consorcio_')) return;
  const count = (manualMsgsCounter.get(ownerId) || 0) + 1;
  manualMsgsCounter.set(ownerId, count);
  if (count === 3 || count % 12 === 0) {
    agendarAprendizadoPerfilAposSync(ownerId, 0);
  }
}
