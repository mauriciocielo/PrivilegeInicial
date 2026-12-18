import { getEmailDbPool } from './email-db';
import { generateText, stripJsonFences } from './ai-provider';
import { getWhatsAppConfig } from './whatsapp-service';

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

const learningDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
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
    perfil: row.perfil_json as PerfilEstiloAprendido,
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
  ].filter(Boolean);

  if (Array.isArray(perfil.exemplosReais) && perfil.exemplosReais.length > 0) {
    linhas.push(`• Exemplos reais de como ele responde no WhatsApp:`);
    for (const ex of perfil.exemplosReais.slice(0, 6)) {
      linhas.push(`  - Contato: "${ex.pergunta}" -> Ele: "${ex.respostaDono}"`);
    }
  }

  return linhas.join('\n');
}

/**
 * Analisa as mensagens reais enviadas pelo dono (from_me = TRUE, excluindo mensagens do bot)
 * e pares reais de conversa para aprender seu perfil, vocabulário, tom e jeito de responder.
 */
export async function aprenderPerfilEstiloDoHistorico(ownerId: string): Promise<{
  ok: boolean;
  mensagensAnalisadas: number;
  perfil?: PerfilEstiloAprendido;
  motivo?: string;
}> {
  const pool = getEmailDbPool();
  if (!pool) return { ok: false, mensagensAnalisadas: 0, motivo: 'Banco indisponível.' };
  await ensurePerfilEstiloTable();

  // 1. Busca até 120 mensagens reais enviadas pelo próprio usuário (excluindo bot/mídias vazias)
  const sentRes = await pool
    .query(
      `SELECT chat_id, text, timestamp
         FROM whatsapp_messages
        WHERE owner_id = $1
          AND from_me = TRUE
          AND COALESCE(sent_by, '') <> 'bot'
          AND text IS NOT NULL
          AND LENGTH(TRIM(text)) >= 4
          AND text NOT LIKE '📷%'
          AND text NOT LIKE '🎤%'
          AND text NOT LIKE '📄%'
          AND text NOT LIKE '🎧%'
        ORDER BY timestamp DESC
        LIMIT 120`,
      [ownerId]
    )
    .catch(() => null);

  const enviadas = (sentRes?.rows || []).map((r) => ({
    chatId: String(r.chat_id),
    text: String(r.text || '').trim().slice(0, 320),
    ts: r.timestamp,
  }));

  if (enviadas.length < 3) {
    return {
      ok: false,
      mensagensAnalisadas: enviadas.length,
      motivo:
        'Ainda há poucas mensagens enviadas sincronizadas (mínimo 3). Aguarde o histórico do WhatsApp terminar de sincronizar ou envie algumas mensagens pelo celular e clique em Reaprender.',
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
          WHERE owner_id = $1
            AND text IS NOT NULL
            AND LENGTH(TRIM(text)) >= 3
       )
       SELECT prev_text, text
         FROM ordered
        WHERE from_me = TRUE
          AND prev_from_me = FALSE
          AND COALESCE(sent_by, '') <> 'bot'
          AND prev_text IS NOT NULL
          AND LENGTH(TRIM(prev_text)) >= 5
          AND LENGTH(TRIM(text)) >= 4
          AND text NOT LIKE '📷%'
          AND text NOT LIKE '🎤%'
        ORDER BY timestamp DESC
        LIMIT 25`,
      [ownerId]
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
    .slice(0, 75)
    .map((m, i) => `${i + 1}. "${m.text}"`)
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
      'Retorne APENAS um JSON válido com esta estrutura exata:',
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
    jsonMode: true,
    temperature: 0.25,
    maxTokens: 1200,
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

  if (!parsed || !parsed.resumoEstilo) {
    return {
      ok: false,
      mensagensAnalisadas: enviadas.length,
      motivo: 'A IA não conseguiu extrair o perfil neste momento. Tente novamente em instantes.',
    };
  }

  const perfil: PerfilEstiloAprendido = {
    resumoEstilo: String(parsed.resumoEstilo || '').trim(),
    saudacoes: Array.isArray(parsed.saudacoes) ? parsed.saudacoes.map(String).slice(0, 8) : [],
    expressoesTipicas: Array.isArray(parsed.expressoesTipicas)
      ? parsed.expressoesTipicas.map(String).slice(0, 12)
      : [],
    usoEmojis: String(parsed.usoEmojis || '').trim(),
    tamanhoMedioMensagens: String(parsed.tamanhoMedioMensagens || '').trim(),
    jeitoComercial: String(parsed.jeitoComercial || '').trim(),
    exemplosReais: Array.isArray(parsed.exemplosReais)
      ? parsed.exemplosReais
          .filter((x: any) => x?.pergunta && x?.respostaDono)
          .slice(0, 8)
          .map((x: any) => ({
            pergunta: String(x.pergunta).trim().slice(0, 180),
            respostaDono: String(x.respostaDono).trim().slice(0, 240),
          }))
      : [],
    instrucoesClonagem: String(parsed.instrucoesClonagem || '').trim(),
    mensagensAnalisadas: enviadas.length,
    atualizadoEm: new Date().toISOString(),
  };

  const instrucoesPrompt = montarBlocoPromptEstiloPessoal(perfil, true);

  await pool.query(
    `INSERT INTO whats_pessoal_perfil_estilo (owner_id, perfil_json, instrucoes_prompt, mensagens_analisadas, ativo, updated_at)
     VALUES ($1, $2::jsonb, $3, $4, TRUE, NOW())
     ON CONFLICT (owner_id) DO UPDATE SET
       perfil_json = EXCLUDED.perfil_json,
       instrucoes_prompt = EXCLUDED.instrucoes_prompt,
       mensagens_analisadas = EXCLUDED.mensagens_analisadas,
       updated_at = NOW()`,
    [ownerId, JSON.stringify(perfil), instrucoesPrompt, enviadas.length]
  );

  console.log(
    `[WhatsPessoal:Perfil] Estilo aprendido com sucesso para ${ownerId} (${enviadas.length} mensagens analisadas).`
  );

  return { ok: true, mensagensAnalisadas: enviadas.length, perfil };
}

/**
 * Agenda o aprendizado automático com debounce (12s) após o Baileys sincronizar o histórico
 * quando o usuário conecta o WhatsApp pessoal, evitando rodar múltiplas vezes durante o sync inicial.
 */
export function agendarAprendizadoPerfilAposSync(ownerId: string): void {
  if (!ownerId.startsWith('pessoal_')) return;
  const existing = learningDebounceTimers.get(ownerId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    learningDebounceTimers.delete(ownerId);
    aprenderPerfilEstiloDoHistorico(ownerId).catch((err) => {
      console.warn(`[WhatsPessoal:Perfil] Aviso no aprendizado automático (${ownerId}):`, err);
    });
  }, 12_000);

  learningDebounceTimers.set(ownerId, timer);
}
