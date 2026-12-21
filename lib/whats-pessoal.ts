import { getEmailDbPool } from './email-db';
import { getWhatsAppConfig } from './whatsapp-service';
import { sendBaileysLiveMessage } from './baileys-manager';
import { getTodayBrtDateStr } from './whatsapp-agenda';
import { generateText, stripJsonFences } from './ai-provider';
import { synthesizeVoiceReplyPtBr } from './voice-assistant';
import { findTaughtAnswer, getKnowledgeList } from './knowledge-service';
import {
  buscarLeadComercialPorTelefone,
  marcarLeadRespondeu,
} from './whats-pessoal-comercial';
import {
  getPerfilEstiloAprendido,
  montarBlocoPromptEstiloPessoal,
} from './whats-pessoal-perfil';
import {
  atualizarMemoriaContato,
  ehMensagemPromocionalOuBot,
  finalizarPresencaHumana,
  humanizarTextoWhatsApp,
  obterMemoriaContato,
  quebrarEmBaloesNaturais,
  simularRitmoHumanoAntesDeEnviar,
} from './whats-pessoal-humano';
import {
  CONHECIMENTO_CONSULTOR_EMPRESARIAL,
  consultarDisponibilidadeAgenda,
  extractUserIdFromPersonalOwnerId,
  montarContextoFinanceiroEmpresa,
  precisaBuscaWebAtualidades,
  precisaConsultarAgenda,
  resolverEmpresaDoContato,
  validarSlotNaAgenda,
} from './whats-pessoal-contexto';
import {
  LIMITE_RESPOSTAS_AUTO_10MIN,
  REGRAS_INVIOLAVEIS_WHATS_PESSOAL,
  mensagemSemNecessidadeDeResposta,
  pareceMensagemDeRobo,
  perguntaSeEhIa,
  registrarEnvioDaIa,
  removerPalavrasDeCasal,
  validarRascunhoParaEnvioAutomatico,
} from './whats-pessoal-guardas';

export type ModoWhatsPessoal = 'hibrido' | 'copiloto' | 'ausente';
export type ModoGrupoPadrao = 'monitorar_mencao' | 'responder_mencao' | 'ignorar';
export type ModoAudioResposta = 'nunca' | 'espelhar' | 'sempre';
export type AcaoRegraWhatsPessoal =
  | 'auto'
  | 'rascunho'
  | 'ignorar'
  | 'responder_mencao'
  | 'monitorar_mencao'
  | 'equipe_escritorio'
  | 'equipe_rascunho'
  | 'familia_auto'
  | 'familia_rascunho';
export type UrgenciaTriagem = 'baixa' | 'media' | 'alta' | 'urgente';
export type CategoriaTriagem =
  | 'compromisso'
  | 'financeiro'
  | 'trabalho'
  | 'pessoal'
  | 'duvida'
  | 'outro';
export type StatusTriagem =
  | 'pendente'
  | 'enviado_auto'
  | 'aprovado_manual'
  | 'ignorado'
  | 'respondido_manual';

export interface WhatsPessoalConfig {
  ownerId: string;
  ativo: boolean;
  modo: ModoWhatsPessoal;
  nomeDono: string;
  personaPrompt: string;
  assinaturaIa: string;
  horarioInicio: string; // HH:MM
  horarioFim: string; // HH:MM
  diasSemana: number[]; // 0=Dom .. 6=Sab
  responderForaHorario: boolean;
  gruposModoPadrao: ModoGrupoPadrao;
  palavrasMencao: string; // separadas por vírgula
  notificarUrgenciaTelefone: string;
  resumoDiarioHora: string;
  responderAudioModo: ModoAudioResposta;
  usarBaseSistema: boolean;
  comercialAtivo: boolean;
  comercialPrompt: string;
  equipePrompt: string;
  familiaPrompt: string;
  modoHumanoAtivo: boolean;
  debounceSegundos: number;
  voiceIdClonado: string;
}

export interface WhatsPessoalRegra {
  id: string;
  ownerId: string;
  alvoJid: string; // dígitos do telefone ou JID @g.us
  nomeAlvo: string;
  ehGrupo: boolean;
  acao: AcaoRegraWhatsPessoal;
  instrucaoExtra: string;
  empresaId?: string | null;
  updatedAt?: string;
}

export interface CompromissoSugerido {
  titulo: string;
  data?: string; // YYYY-MM-DD
  horario?: string; // HH:MM
  local?: string;
  disponivel?: boolean;
  conflito?: string;
  horariosLivres?: string[];
}

export interface WhatsPessoalTriagem {
  id: string;
  ownerId: string;
  chatId: string;
  remoteJid: string;
  phone: string;
  senderName: string;
  ehGrupo: boolean;
  mencionouVoce: boolean;
  mensagemOriginal: string;
  ehAudio: boolean;
  transcricaoAudio: string | null;
  resumo: string;
  urgencia: UrgenciaTriagem;
  categoria: CategoriaTriagem;
  rascunhoResposta: string;
  respostaEnviada: string | null;
  status: StatusTriagem;
  compromissoSugerido: CompromissoSugerido | null;
  compromissoCriadoId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnaliseIaWhatsPessoal {
  resumo: string;
  urgencia: UrgenciaTriagem;
  categoria: CategoriaTriagem;
  rascunhoResposta: string;
  compromisso: CompromissoSugerido | null;
  fontesUsadas?: {
    googleAgenda: boolean;
    buscaWeb: boolean;
    dadosEmpresa?: string | null;
    baseSistema?: boolean;
    leadComercial?: boolean;
  };
}

export const DEFAULT_COMERCIAL_PROMPT = [
  'PLAYBOOK COMERCIAL CONSULTIVO (ATUE COMO UM EXCELENTE CLOSER B2B — DE EMPRESÁRIO PARA EMPRESÁRIO):',
  '- Tom humano de WhatsApp: mensagens curtas (2 a 4 linhas), diretas, confiantes e sem formalidade engessada ("Prezado", "Venho por meio desta" são proibidos).',
  '- Nunca despeje um catálogo de serviços de uma vez. Conduza a conversa fazendo 1 pergunta inteligente por vez para entender o momento da empresa (caixa, margem, carga tributária, Reforma Tributária 2026/2027, crédito/financiamento ou consórcio).',
  '- Gere valor antes de pedir: dê 1 insight prático e rápido que mostre autoridade real em finanças, contabilidade e negócios.',
  '- Contorno elegante de objeções:',
  '  • "Já tenho contador": valorize o contador e diferencie rotina fiscal de consultoria financeira/tributária estratégica e gestão de caixa — mostramos onde está sobrando imposto ou vazando margem.',
  '  • "Estou sem tempo": proponha uma call super objetiva de 15 minutos ou enviar um áudio curto de 1 minuto com 2 pontos práticos.',
  '  • "Qual o valor?": explique que o formato é sob medida conforme o porte da empresa e sugira 15 min de diagnóstico rápido para ver se o ganho já paga o investimento.',
  '- Fechamento ativo (sem ser invasivo): quando sentir abertura, consulte os horários livres da agenda e ofereça SEMPRE 2 opções fechadas (ex.: "Fica melhor amanhã às 10h ou quinta às 15h?"). Nunca termine com "qualquer coisa me chama".',
].join('\n');

export const DEFAULT_EQUIPE_PROMPT = [
  'TRATAMENTO INTERNO — EQUIPE DO ESCRITÓRIO:',
  '- Esta pessoa/grupo faz parte da nossa própria equipe do escritório. NUNCA use tom de vendas, discurso comercial ou formalidade de atendimento a cliente.',
  '- Fale como sócio/gestor falando com o time no WhatsApp: direto ao ponto, próximo, ágil, colaborativo e objetivo (1 a 3 linhas).',
  '- Foque em destravar demandas operacionais (notas, boletos, fechamento, prazos de clientes, reuniões internas), alinhar prioridades e confirmar o que precisa de aprovação.',
  '- Se for decisão sensível (aprovação financeira, exceção para cliente ou mudança de prazo), diga que vai validar e retornar rapidinho.',
].join('\n');

export const DEFAULT_FAMILIA_PROMPT = [
  'TRATAMENTO FAMILIAR / PESSOAL PRÓXIMO:',
  '- Esta pessoa ou grupo é da sua família. NUNCA use tom comercial, corporativo, formal ou fale de vendas/consultoria.',
  '- Responda de forma 100% natural, leve, simples e próxima (1 a 2 linhas curtas, como falando com a família no WhatsApp), SEM apelidos carinhosos ou palavras de casal (amor, vida, linda, querida, meu bem etc.).',
  '- Nunca invente compromissos pessoais nem prometa horários sem confirmação; se for assunto importante ou decisão de família, diga que já viu e retorna/liga assim que sair da correria.',
].join('\n');

export const DEFAULT_PERSONA =
  'Você responde como eu mesmo: um Consultor Empresarial, Financeiro, Contábil e Tributário experiente, com forte perfil comercial consultivo. Fale de forma natural, segura, próxima e objetiva (como um empresário conversando no WhatsApp — frases curtas, sem parecer robô nem telemarketing). Domine investimentos, empréstimos, consórcios, contabilidade, fiscal, Reforma Tributária (IBS/CBS) e atualidades trabalhistas (como escala 5x2). Quando houver agenda ou dados do sistema do cliente no contexto, use-os com precisão e conduza para o próximo passo claro.';

const lastAutoReplyByChat = new Map<string, number>();
let tablesEnsured = false;

export function chatTeveRespostaIaRecente(chatId: string, janelaMs = 45_000): boolean {
  const ts = lastAutoReplyByChat.get(chatId) || 0;
  return ts > 0 && Date.now() - ts < janelaMs;
}

export function defaultWhatsPessoalConfig(ownerId: string): WhatsPessoalConfig {
  return {
    ownerId,
    ativo: true,
    modo: 'hibrido',
    nomeDono: '',
    personaPrompt: DEFAULT_PERSONA,
    assinaturaIa: '',
    horarioInicio: '08:00',
    horarioFim: '18:30',
    diasSemana: [1, 2, 3, 4, 5],
    responderForaHorario: true,
    gruposModoPadrao: 'monitorar_mencao',
    palavrasMencao: '',
    notificarUrgenciaTelefone: '',
    resumoDiarioHora: '19:00',
    responderAudioModo: 'espelhar',
    usarBaseSistema: true,
    comercialAtivo: true,
    comercialPrompt: DEFAULT_COMERCIAL_PROMPT,
    equipePrompt: DEFAULT_EQUIPE_PROMPT,
    familiaPrompt: DEFAULT_FAMILIA_PROMPT,
    modoHumanoAtivo: true,
    debounceSegundos: 15,
    voiceIdClonado: '',
  };
}

let criacaoTabelasEmAndamento: Promise<boolean> | null = null;

/**
 * Cria as tabelas uma vez só. Antes, duas requisições simultâneas (a tela abre várias de uma vez)
 * rodavam CREATE TABLE juntas e uma delas caía com "duplicate key ... pg_type_typname_nsp_index" (erro 500).
 */
export function ensureWhatsPessoalTables(): Promise<boolean> {
  if (tablesEnsured) return Promise.resolve(true);
  if (!criacaoTabelasEmAndamento) {
    criacaoTabelasEmAndamento = criarTabelasWhatsPessoal()
      .catch((err: any) => {
        // Outro processo criou a mesma tabela no mesmo instante: agora ela existe, basta repetir.
        if (err?.code === '23505') return criarTabelasWhatsPessoal();
        throw err;
      })
      .finally(() => {
        criacaoTabelasEmAndamento = null;
      });
  }
  return criacaoTabelasEmAndamento;
}

async function criarTabelasWhatsPessoal(): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;
  if (tablesEnsured) return true;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_config (
      owner_id TEXT PRIMARY KEY,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      modo TEXT NOT NULL DEFAULT 'hibrido',
      nome_dono TEXT NOT NULL DEFAULT '',
      persona_prompt TEXT NOT NULL DEFAULT '',
      assinatura_ia TEXT NOT NULL DEFAULT '',
      horario_inicio TEXT NOT NULL DEFAULT '08:00',
      horario_fim TEXT NOT NULL DEFAULT '18:30',
      dias_semana JSONB NOT NULL DEFAULT '[1,2,3,4,5]'::jsonb,
      responder_fora_horario BOOLEAN NOT NULL DEFAULT TRUE,
      grupos_modo_padrao TEXT NOT NULL DEFAULT 'monitorar_mencao',
      palavras_mencao TEXT NOT NULL DEFAULT '',
      notificar_urgencia_telefone TEXT NOT NULL DEFAULT '',
      resumo_diario_hora TEXT NOT NULL DEFAULT '19:00',
      responder_audio_modo TEXT NOT NULL DEFAULT 'espelhar',
      usar_base_sistema BOOLEAN NOT NULL DEFAULT TRUE,
      comercial_ativo BOOLEAN NOT NULL DEFAULT TRUE,
      comercial_prompt TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool
    .query(
      `ALTER TABLE whats_pessoal_config
         ADD COLUMN IF NOT EXISTS responder_audio_modo TEXT NOT NULL DEFAULT 'espelhar',
         ADD COLUMN IF NOT EXISTS usar_base_sistema BOOLEAN NOT NULL DEFAULT TRUE,
         ADD COLUMN IF NOT EXISTS comercial_ativo BOOLEAN NOT NULL DEFAULT TRUE,
         ADD COLUMN IF NOT EXISTS comercial_prompt TEXT NOT NULL DEFAULT '',
         ADD COLUMN IF NOT EXISTS equipe_prompt TEXT NOT NULL DEFAULT '',
         ADD COLUMN IF NOT EXISTS familia_prompt TEXT NOT NULL DEFAULT '',
         ADD COLUMN IF NOT EXISTS modo_humano_ativo BOOLEAN NOT NULL DEFAULT TRUE,
         ADD COLUMN IF NOT EXISTS debounce_segundos INT NOT NULL DEFAULT 15,
         ADD COLUMN IF NOT EXISTS voice_id_clonado TEXT NOT NULL DEFAULT ''`
    )
    .catch(() => {});

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_regras (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      alvo_jid TEXT NOT NULL,
      nome_alvo TEXT NOT NULL DEFAULT '',
      eh_grupo BOOLEAN NOT NULL DEFAULT FALSE,
      acao TEXT NOT NULL DEFAULT 'rascunho',
      instrucao_extra TEXT NOT NULL DEFAULT '',
      empresa_id TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (owner_id, alvo_jid)
    );
  `);

  await pool
    .query(`ALTER TABLE whats_pessoal_regras ADD COLUMN IF NOT EXISTS empresa_id TEXT`)
    .catch(() => {});

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_triagem (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      remote_jid TEXT NOT NULL,
      phone TEXT NOT NULL,
      sender_name TEXT NOT NULL DEFAULT '',
      eh_grupo BOOLEAN NOT NULL DEFAULT FALSE,
      mencionou_voce BOOLEAN NOT NULL DEFAULT FALSE,
      mensagem_original TEXT NOT NULL DEFAULT '',
      eh_audio BOOLEAN NOT NULL DEFAULT FALSE,
      transcricao_audio TEXT,
      resumo TEXT NOT NULL DEFAULT '',
      urgencia TEXT NOT NULL DEFAULT 'media',
      categoria TEXT NOT NULL DEFAULT 'outro',
      rascunho_resposta TEXT NOT NULL DEFAULT '',
      resposta_enviada TEXT,
      status TEXT NOT NULL DEFAULT 'pendente',
      compromisso_sugerido JSONB,
      compromisso_criado_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool
    .query(
      `CREATE INDEX IF NOT EXISTS idx_whats_pessoal_triagem_owner_created
       ON whats_pessoal_triagem (owner_id, created_at DESC)`
    )
    .catch(() => {});

  tablesEnsured = true;
  return true;
}

/**
 * Verifica se um contato/telefone foi classificado como Equipe do Escritório,
 * Família ou Ignorar no Whats Pessoal (ou marcado com tags equivalentes no WhatsApp).
 * Usado por Léo e Zoe para não enviar atendimento comercial/robótico para equipe ou família.
 */
export async function contatoEhExcecaoEquipeOuFamilia(
  telefoneOuJid?: string | null
): Promise<{ bloquear: boolean; motivo?: string }> {
  const raw = String(telefoneOuJid || '').trim();
  if (!raw || raw.endsWith('@g.us')) return { bloquear: false };
  const digitos = raw.replace(/@.*/, '').replace(/\D/g, '');
  const tel8 = digitos.slice(-8);
  if (tel8.length < 8) return { bloquear: false };

  const pool = getEmailDbPool();
  if (!pool) return { bloquear: false };

  try {
    const regraRes = await pool.query(
      `SELECT acao
         FROM whats_pessoal_regras
        WHERE eh_grupo = FALSE
          AND acao IN ('ignorar', 'equipe_escritorio', 'equipe_rascunho', 'familia_auto', 'familia_rascunho')
          AND REGEXP_REPLACE(SPLIT_PART(alvo_jid, '@', 1), '[^0-9]', '', 'g') LIKE '%' || $1
        LIMIT 1`,
      [tel8]
    );
    if (regraRes.rows?.[0]?.acao) {
      return { bloquear: true, motivo: String(regraRes.rows[0].acao) };
    }
  } catch {
    // tabela opcional
  }

  try {
    const chatRes = await pool.query(
      `SELECT tags
         FROM whatsapp_chats
        WHERE remote_jid NOT LIKE '%@g.us'
          AND REGEXP_REPLACE(SPLIT_PART(remote_jid, '@', 1), '[^0-9]', '', 'g') LIKE '%' || $1
          AND (
            tags::text ILIKE '%equipe%'
            OR tags::text ILIKE '%familia%'
            OR tags::text ILIKE '%nao_responder%'
          )
        LIMIT 1`,
      [tel8]
    );
    if (chatRes.rows?.length > 0) {
      return { bloquear: true, motivo: 'tag_equipe_familia' };
    }
  } catch {
    // silencioso
  }

  return { bloquear: false };
}

export async function getWhatsPessoalConfig(ownerId: string): Promise<WhatsPessoalConfig> {
  const def = defaultWhatsPessoalConfig(ownerId);
  const pool = getEmailDbPool();
  if (!pool) return def;
  await ensureWhatsPessoalTables();

  const res = await pool.query(`SELECT * FROM whats_pessoal_config WHERE owner_id = $1`, [ownerId]);
  const row = res.rows[0];
  if (!row) return def;

  return {
    ownerId,
    ativo: row.ativo !== false,
    modo: (['hibrido', 'copiloto', 'ausente'].includes(row.modo) ? row.modo : 'hibrido') as ModoWhatsPessoal,
    nomeDono: String(row.nome_dono || ''),
    personaPrompt: String(row.persona_prompt || DEFAULT_PERSONA),
    assinaturaIa: String(row.assinatura_ia || ''),
    horarioInicio: String(row.horario_inicio || '08:00'),
    horarioFim: String(row.horario_fim || '18:30'),
    diasSemana: Array.isArray(row.dias_semana) ? row.dias_semana.map(Number) : [1, 2, 3, 4, 5],
    responderForaHorario: row.responder_fora_horario !== false,
    gruposModoPadrao: (['monitorar_mencao', 'responder_mencao', 'ignorar'].includes(row.grupos_modo_padrao)
      ? row.grupos_modo_padrao
      : 'monitorar_mencao') as ModoGrupoPadrao,
    palavrasMencao: String(row.palavras_mencao || ''),
    notificarUrgenciaTelefone: String(row.notificar_urgencia_telefone || ''),
    resumoDiarioHora: String(row.resumo_diario_hora || '19:00'),
    responderAudioModo: (['nunca', 'espelhar', 'sempre'].includes(row.responder_audio_modo)
      ? row.responder_audio_modo
      : 'espelhar') as ModoAudioResposta,
    usarBaseSistema: row.usar_base_sistema !== false,
    comercialAtivo: row.comercial_ativo !== false,
    comercialPrompt: String(row.comercial_prompt || DEFAULT_COMERCIAL_PROMPT),
    equipePrompt: String(row.equipe_prompt || DEFAULT_EQUIPE_PROMPT),
    familiaPrompt: String(row.familia_prompt || DEFAULT_FAMILIA_PROMPT),
    modoHumanoAtivo: row.modo_humano_ativo !== false,
    debounceSegundos: Math.min(30, Math.max(0, Number(row.debounce_segundos ?? 15))),
    voiceIdClonado: String(row.voice_id_clonado || ''),
  };
}

export async function saveWhatsPessoalConfig(
  ownerId: string,
  partial: Partial<WhatsPessoalConfig>
): Promise<WhatsPessoalConfig> {
  const atual = await getWhatsPessoalConfig(ownerId);
  const next: WhatsPessoalConfig = {
    ...atual,
    ...partial,
    ownerId,
    personaPrompt: (partial.personaPrompt ?? atual.personaPrompt).trim() || DEFAULT_PERSONA,
  };

  const pool = getEmailDbPool();
  if (!pool) return next;
  await ensureWhatsPessoalTables();

  await pool.query(
    `INSERT INTO whats_pessoal_config (
       owner_id, ativo, modo, nome_dono, persona_prompt, assinatura_ia,
       horario_inicio, horario_fim, dias_semana, responder_fora_horario,
       grupos_modo_padrao, palavras_mencao, notificar_urgencia_telefone,
       resumo_diario_hora, responder_audio_modo, usar_base_sistema,
       comercial_ativo, comercial_prompt, equipe_prompt, familia_prompt, modo_humano_ativo, debounce_segundos,
       voice_id_clonado, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW())
     ON CONFLICT (owner_id) DO UPDATE SET
       ativo = EXCLUDED.ativo,
       modo = EXCLUDED.modo,
       nome_dono = EXCLUDED.nome_dono,
       persona_prompt = EXCLUDED.persona_prompt,
       assinatura_ia = EXCLUDED.assinatura_ia,
       horario_inicio = EXCLUDED.horario_inicio,
       horario_fim = EXCLUDED.horario_fim,
       dias_semana = EXCLUDED.dias_semana,
       responder_fora_horario = EXCLUDED.responder_fora_horario,
       grupos_modo_padrao = EXCLUDED.grupos_modo_padrao,
       palavras_mencao = EXCLUDED.palavras_mencao,
       notificar_urgencia_telefone = EXCLUDED.notificar_urgencia_telefone,
       resumo_diario_hora = EXCLUDED.resumo_diario_hora,
       responder_audio_modo = EXCLUDED.responder_audio_modo,
       usar_base_sistema = EXCLUDED.usar_base_sistema,
       comercial_ativo = EXCLUDED.comercial_ativo,
       comercial_prompt = EXCLUDED.comercial_prompt,
       equipe_prompt = EXCLUDED.equipe_prompt,
       familia_prompt = EXCLUDED.familia_prompt,
       modo_humano_ativo = EXCLUDED.modo_humano_ativo,
       debounce_segundos = EXCLUDED.debounce_segundos,
       voice_id_clonado = EXCLUDED.voice_id_clonado,
       updated_at = NOW()`,
    [
      next.ownerId,
      next.ativo,
      next.modo,
      next.nomeDono,
      next.personaPrompt,
      next.assinaturaIa,
      next.horarioInicio,
      next.horarioFim,
      JSON.stringify(next.diasSemana),
      next.responderForaHorario,
      next.gruposModoPadrao,
      next.palavrasMencao,
      next.notificarUrgenciaTelefone,
      next.resumoDiarioHora,
      next.responderAudioModo,
      next.usarBaseSistema,
      next.comercialAtivo,
      next.comercialPrompt,
      next.equipePrompt,
      next.familiaPrompt,
      next.modoHumanoAtivo,
      Math.min(30, Math.max(0, Number(next.debounceSegundos ?? 15))),
      (next.voiceIdClonado || '').trim(),
    ]
  );

  return next;
}

export function normalizarAlvoRegra(alvo: string, ehGrupo: boolean): string {
  const clean = (alvo || '').trim();
  if (ehGrupo || clean.endsWith('@g.us')) return clean;
  return clean.replace(/\D/g, '');
}

export async function listarRegrasWhatsPessoal(ownerId: string): Promise<WhatsPessoalRegra[]> {
  const pool = getEmailDbPool();
  if (!pool) return [];
  await ensureWhatsPessoalTables();

  const res = await pool.query(
    `SELECT * FROM whats_pessoal_regras WHERE owner_id = $1 ORDER BY eh_grupo ASC, nome_alvo ASC, updated_at DESC`,
    [ownerId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    alvoJid: r.alvo_jid,
    nomeAlvo: r.nome_alvo || r.alvo_jid,
    ehGrupo: Boolean(r.eh_grupo),
    acao: r.acao as AcaoRegraWhatsPessoal,
    instrucaoExtra: r.instrucao_extra || '',
    empresaId: r.empresa_id || null,
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
  }));
}

export async function salvarRegraWhatsPessoal(
  ownerId: string,
  input: {
    alvoJid: string;
    nomeAlvo?: string;
    ehGrupo?: boolean;
    acao: AcaoRegraWhatsPessoal;
    instrucaoExtra?: string;
    empresaId?: string | null;
  }
): Promise<WhatsPessoalRegra> {
  const ehGrupo = Boolean(input.ehGrupo || input.alvoJid.endsWith('@g.us'));
  const alvoNorm = normalizarAlvoRegra(input.alvoJid, ehGrupo);
  const id = `wp_regra_${ownerId}_${alvoNorm}`.slice(0, 120);
  const nomeAlvo = (input.nomeAlvo || alvoNorm).trim();
  const instrucaoExtra = (input.instrucaoExtra || '').trim();
  const empresaId = input.empresaId ? String(input.empresaId).trim() : null;

  const pool = getEmailDbPool();
  if (pool) {
    await ensureWhatsPessoalTables();
    await pool.query(
      `INSERT INTO whats_pessoal_regras (id, owner_id, alvo_jid, nome_alvo, eh_grupo, acao, instrucao_extra, empresa_id, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
       ON CONFLICT (owner_id, alvo_jid) DO UPDATE SET
         nome_alvo = EXCLUDED.nome_alvo,
         eh_grupo = EXCLUDED.eh_grupo,
         acao = EXCLUDED.acao,
         instrucao_extra = EXCLUDED.instrucao_extra,
         empresa_id = EXCLUDED.empresa_id,
         updated_at = NOW()`,
      [id, ownerId, alvoNorm, nomeAlvo, ehGrupo, input.acao, instrucaoExtra, empresaId]
    );
  }

  return {
    id,
    ownerId,
    alvoJid: alvoNorm,
    nomeAlvo,
    ehGrupo,
    acao: input.acao,
    instrucaoExtra,
    empresaId,
  };
}

export async function removerRegraWhatsPessoal(ownerId: string, id: string): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureWhatsPessoalTables();
  await pool.query(`DELETE FROM whats_pessoal_regras WHERE owner_id = $1 AND id = $2`, [ownerId, id]);
}

function encontrarRegraParaAlvo(
  regras: WhatsPessoalRegra[],
  remoteJid: string,
  phone: string,
  ehGrupo: boolean
): WhatsPessoalRegra | null {
  if (ehGrupo) {
    return regras.find((r) => r.ehGrupo && r.alvoJid === remoteJid) || null;
  }
  const dig = phone.replace(/\D/g, '');
  const tail8 = dig.slice(-8);
  return (
    regras.find((r) => {
      if (r.ehGrupo) return false;
      const rDig = r.alvoJid.replace(/\D/g, '');
      if (!rDig) return false;
      return rDig === dig || (tail8.length === 8 && rDig.endsWith(tail8));
    }) || null
  );
}

export function estaNoHorarioComercial(cfg: WhatsPessoalConfig, agora = new Date()): boolean {
  const brt = new Date(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const dia = brt.getDay();
  if (Array.isArray(cfg.diasSemana) && cfg.diasSemana.length > 0 && !cfg.diasSemana.includes(dia)) {
    return false;
  }
  const [hIni = 8, mIni = 0] = (cfg.horarioInicio || '08:00').split(':').map(Number);
  const [hFim = 18, mFim = 30] = (cfg.horarioFim || '18:30').split(':').map(Number);
  const minutosAgora = brt.getHours() * 60 + brt.getMinutes();
  const inicio = hIni * 60 + mIni;
  const fim = hFim * 60 + mFim;
  return minutosAgora >= inicio && minutosAgora <= fim;
}

export function detectarMencaoNoTexto(texto: string, cfg: WhatsPessoalConfig): boolean {
  const termos: string[] = [];
  if (cfg.nomeDono.trim()) termos.push(cfg.nomeDono.trim());
  if (cfg.palavrasMencao.trim()) {
    for (const p of cfg.palavrasMencao.split(',')) {
      const t = p.trim();
      if (t.length >= 2) termos.push(t);
    }
  }
  if (termos.length === 0) return false;
  const norm = texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return termos.some((t) => {
    const clean = t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return clean.length >= 2 && norm.includes(clean);
  });
}

function parseJsonSeguro(raw: string): any | null {
  const cleaned = stripJsonFences(raw);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * Envia uma resposta no WhatsApp Pessoal em texto ou áudio (usando a mesma voz/TTS já configurada no sistema).
 */
export async function enviarRespostaWhatsPessoal(params: {
  ownerId: string;
  target: string;
  texto: string;
  comoAudio?: boolean;
  modoHumano?: boolean;
  voiceId?: string;
  /** Envio digitado pelo dono no painel: não é eco da IA, então deve pausar a IA no chat. */
  envioManual?: boolean;
}): Promise<{ sent: boolean; queued?: boolean; enviadoComoAudio: boolean; error?: string }> {
  // Texto gerado pela IA nunca sai com palavra de casal (amor, linda...). O que o dono digita sai como está.
  const bruto = (params.envioManual ? params.texto || '' : removerPalavrasDeCasal(params.texto || '')).trim();
  const textoLimpo = params.modoHumano ? humanizarTextoWhatsApp(bruto) : bruto;
  if (!textoLimpo) return { sent: false, enviadoComoAudio: false, error: 'Texto vazio' };
  // Registra ANTES de enviar: o eco "fromMe" do Baileys pode chegar antes de o envio retornar.
  if (!params.envioManual) registrarEnvioDaIa(params.target, textoLimpo);
  const remetente = params.envioManual ? { nome: 'Você', sentBy: 'consultor' as const } : undefined;

  if (params.comoAudio) {
    try {
      const [cfgOwner, cfgDefault, wpCfg] = await Promise.all([
        getWhatsAppConfig(params.ownerId).catch(() => null),
        getWhatsAppConfig('default').catch(() => null),
        params.voiceId ? Promise.resolve(null) : getWhatsPessoalConfig(params.ownerId).catch(() => null),
      ]);
      const openaiKey =
        cfgOwner?.openai_api_key ||
        (cfgOwner?.api_key?.startsWith('sk-') && !cfgOwner.api_key.startsWith('sk-ant-')
          ? cfgOwner.api_key
          : '') ||
        cfgDefault?.openai_api_key ||
        (cfgDefault?.api_key?.startsWith('sk-') && !cfgDefault.api_key.startsWith('sk-ant-')
          ? cfgDefault.api_key
          : '') ||
        process.env.OPENAI_API_KEY ||
        '';
      const geminiKey =
        cfgOwner?.gemini_api_key ||
        (cfgOwner?.api_key?.startsWith('AIza') ? cfgOwner.api_key : '') ||
        cfgDefault?.gemini_api_key ||
        (cfgDefault?.api_key?.startsWith('AIza') ? cfgDefault.api_key : '') ||
        process.env.GEMINI_API_KEY ||
        process.env.GOOGLE_AI_API_KEY ||
        '';

      // Remove formatação markdown/assinatura para fala mais natural
      const textoFalado = textoLimpo
        .replace(/[*_~`]+/g, '')
        .replace(/\n+/g, '. ')
        .slice(0, 750);

      if (params.modoHumano) {
        await simularRitmoHumanoAntesDeEnviar({
          ownerId: params.ownerId,
          target: params.target,
          texto: textoFalado,
          comoAudio: true,
          primeiroBalao: true,
        });
      }

      const voiceRes = await synthesizeVoiceReplyPtBr({
        text: textoFalado,
        gender: 'male',
        voiceId: (params.voiceId || wpCfg?.voiceIdClonado || '').trim() || undefined,
        openaiKey,
        geminiKey,
      }).catch(() => null);

      if (voiceRes?.audioDataUrl) {
        const sendRes = await sendBaileysLiveMessage(
          params.target,
          textoLimpo,
          {
            mediaType: 'audio',
            mediaUrl: voiceRes.audioDataUrl,
            mimeType: voiceRes.mimeType,
            remetente,
          },
          params.ownerId
        );
        if (params.modoHumano) await finalizarPresencaHumana(params.ownerId, params.target);
        if (sendRes?.sent || sendRes?.queued) {
          return { sent: true, queued: Boolean(sendRes.queued), enviadoComoAudio: true };
        }
      }
    } catch (err) {
      console.warn('[WhatsPessoal] Fallback para texto após aviso no TTS:', err);
    }
  }

  // Modo humano: quebra em 2-3 balões curtos com ritmo real de leitura + "digitando..."
  if (params.modoHumano) {
    const baloes = quebrarEmBaloesNaturais(textoLimpo, 3);
    let algumEnviado = false;
    let algumEnfileirado = false;
    let ultimoErro: string | undefined;

    for (let i = 0; i < baloes.length; i++) {
      const balao = baloes[i];
      if (!params.envioManual) registrarEnvioDaIa(params.target, balao);
      await simularRitmoHumanoAntesDeEnviar({
        ownerId: params.ownerId,
        target: params.target,
        texto: balao,
        comoAudio: false,
        primeiroBalao: i === 0,
      });
      const r = await sendBaileysLiveMessage(
        params.target,
        balao,
        { mediaType: 'text' },
        params.ownerId
      );
      if (r?.sent) algumEnviado = true;
      if (r?.queued) algumEnfileirado = true;
      if (!r?.sent && !r?.queued && r?.error) ultimoErro = r.error;
    }
    await finalizarPresencaHumana(params.ownerId, params.target);
    return {
      sent: algumEnviado || algumEnfileirado,
      queued: algumEnfileirado,
      enviadoComoAudio: false,
      error: ultimoErro,
    };
  }

  const sendRes = await sendBaileysLiveMessage(
    params.target,
    textoLimpo,
    { mediaType: 'text', remetente },
    params.ownerId
  );
  return {
    sent: Boolean(sendRes?.sent || sendRes?.queued),
    queued: Boolean(sendRes?.queued),
    enviadoComoAudio: false,
    error: sendRes?.error,
  };
}

export async function analisarMensagemWhatsPessoal(params: {
  ownerId: string;
  config: WhatsPessoalConfig;
  senderName: string;
  ehGrupo: boolean;
  mensagem: string;
  ehAudio: boolean;
  historicoRecente?: string;
  instrucaoExtra?: string;
  empresaId?: string | null;
  empresaNome?: string | null;
  leadComercialContexto?: string | null;
  memoriaContatoTexto?: string | null;
  ehEquipeEscritorio?: boolean;
  ehFamilia?: boolean;
}): Promise<AnaliseIaWhatsPessoal> {
  const hoje = getTodayBrtDateStr();
  const userId = extractUserIdFromPersonalOwnerId(params.ownerId);

  const [cfgOwner, cfgDefault] = await Promise.all([
    getWhatsAppConfig(params.ownerId).catch(() => null),
    params.ownerId !== 'default' ? getWhatsAppConfig('default').catch(() => null) : Promise.resolve(null),
  ]);

  // 1. Consulta disponibilidade real na Agenda (Google Agenda + Sistema) quando a mensagem menciona agenda/horário ou é lead comercial
  const deveConsultarAgenda =
    precisaConsultarAgenda(params.mensagem) || Boolean(params.leadComercialContexto);
  const dispAgenda = deveConsultarAgenda
    ? await consultarDisponibilidadeAgenda({
        userId,
        horarioInicio: params.config.horarioInicio,
        horarioFim: params.config.horarioFim,
        diasSemana: params.config.diasSemana,
        diasJanela: 5,
      }).catch(() => null)
    : null;

  // 2. Consulta segura dos dados lançados no sistema se o contato for um cliente da consultoria vinculado
  const contextoEmpresa = params.empresaId
    ? await montarContextoFinanceiroEmpresa(params.empresaId, params.mensagem).catch(() => null)
    : null;

  // 3. Reaproveita a Base de Conhecimento já ensinada à IA no sistema (whatsapp_knowledge_base)
  let contextoBaseSistema = '';
  if (params.config.usarBaseSistema !== false) {
    try {
      const [matchExato, recentes] = await Promise.all([
        findTaughtAnswer(params.mensagem).catch(() => null),
        getKnowledgeList().catch(() => []),
      ]);
      const blocos: string[] = [];
      const lessonExata = matchExato?.lesson;
      if (lessonExata?.answer) {
        blocos.push(`• [${lessonExata.topic || 'Sistema'}] ${lessonExata.question} => ${lessonExata.answer}`);
      }
      if (Array.isArray(recentes) && recentes.length > 0) {
        for (const l of recentes.slice(0, 8)) {
          if (lessonExata && l.id === lessonExata.id) continue;
          blocos.push(`• [${l.topic || 'Geral'}] ${String(l.question || '').slice(0, 120)} => ${String(l.answer || '').slice(0, 220)}`);
        }
      }
      if (blocos.length > 0) {
        contextoBaseSistema = `BASE DE CONHECIMENTO JÁ ENSINADA NO SISTEMA:\n${blocos.join('\n')}`;
      }
    } catch {
      // silencioso
    }
  }

  // 4. Carrega o DNA de escrita aprendido das mensagens reais do dono no WhatsApp
  const estiloAprendido = await getPerfilEstiloAprendido(params.ownerId).catch(() => ({ ativo: false, perfil: null }));
  const blocoEstiloPessoal = montarBlocoPromptEstiloPessoal(estiloAprendido.perfil, estiloAprendido.ativo);

  // 5. Ativa pesquisa na web em tempo real quando a mensagem pedir notícias, taxas atuais, Reforma Tributária, Escala 5x2 etc.
  const usarBuscaWeb = precisaBuscaWebAtualidades(params.mensagem);

  const systemPrompt = [
    params.config.personaPrompt || DEFAULT_PERSONA,
    blocoEstiloPessoal ? `\n${blocoEstiloPessoal}` : '',
    params.ehFamilia
      ? `\n${params.config.familiaPrompt || DEFAULT_FAMILIA_PROMPT}`
      : params.ehEquipeEscritorio
        ? `\n${params.config.equipePrompt || DEFAULT_EQUIPE_PROMPT}`
        : [
            CONHECIMENTO_CONSULTOR_EMPRESARIAL,
            params.config.comercialAtivo
              ? `\nDIRETRIZ COMERCIAL:\n${params.config.comercialPrompt || DEFAULT_COMERCIAL_PROMPT}`
              : '',
            params.leadComercialContexto
              ? `\nCONTEXTO DO LEAD DE PROSPECÇÃO COMERCIAL:\n${params.leadComercialContexto}`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
    params.memoriaContatoTexto ? `\nMEMÓRIA INDIVIDUAL DESTE CONTATO:\n${params.memoriaContatoTexto}` : '',
    contextoBaseSistema ? `\n${contextoBaseSistema}` : '',
    params.config.nomeDono ? `Nome do consultor/dono do WhatsApp: ${params.config.nomeDono}.` : '',
    params.instrucaoExtra ? `Instrução específica para este contato/grupo: ${params.instrucaoExtra}` : '',
    `Data de hoje (BRT): ${hoje}.`,
    dispAgenda ? `\n${dispAgenda.resumoTextoParaIa}` : '',
    contextoEmpresa ? `\n${contextoEmpresa}` : '',
    `\n${REGRAS_INVIOLAVEIS_WHATS_PESSOAL}`,
    `\nRetorne APENAS um JSON válido com esta estrutura exata:`,
    `{`,
    `  "resumo": "Resumo curto em 1 ou 2 frases do que a pessoa quer",`,
    `  "urgencia": "baixa" | "media" | "alta" | "urgente",`,
    `  "categoria": "compromisso" | "financeiro" | "trabalho" | "pessoal" | "duvida" | "outro",`,
    `  "rascunhoResposta": "Resposta natural, segura e objetiva para WhatsApp (sem assinatura, sem aspas extras). Se houver conflito de agenda, já sugira 2 ou 3 horários livres reais listados acima.",`,
    `  "compromisso": null OU { "titulo": "Título objetivo", "data": "YYYY-MM-DD", "horario": "HH:MM", "local": "opcional" }`,
    `}`,
    `Preencha "compromisso" SOMENTE se a mensagem pedir claramente uma reunião, ligação, encontro, prazo ou lembrete com ação futura.`,
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `Canal: ${params.ehGrupo ? 'Grupo de WhatsApp (você foi mencionado)' : 'Conversa privada (1 a 1)'}`,
    `Remetente: ${params.senderName}`,
    params.ehAudio ? `(Mensagem originalmente enviada em áudio e transcrita)` : '',
    params.historicoRecente ? `Histórico recente:\n${params.historicoRecente}` : '',
    `Nova mensagem recebida:\n"${params.mensagem}"`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const aiRes = await generateText({
    system: systemPrompt,
    prompt: userPrompt,
    jsonMode: !usarBuscaWeb, // Quando browser_search está ativo na Groq, jsonMode pode ser restrito; parseJsonSeguro trata ambos
    webSearch: usarBuscaWeb,
    temperature: 0.35,
    maxTokens: 900,
    configs: [cfgOwner, cfgDefault],
  }).catch(() => ({ text: null }));

  const rawText = aiRes?.text || '';
  const parsed = rawText ? parseJsonSeguro(rawText) : null;
  const urgenciasValidas: UrgenciaTriagem[] = ['baixa', 'media', 'alta', 'urgente'];
  const categoriasValidas: CategoriaTriagem[] = [
    'compromisso',
    'financeiro',
    'trabalho',
    'pessoal',
    'duvida',
    'outro',
  ];

  const urgencia: UrgenciaTriagem = urgenciasValidas.includes(parsed?.urgencia)
    ? parsed.urgencia
    : 'media';
  const categoria: CategoriaTriagem = categoriasValidas.includes(parsed?.categoria)
    ? parsed.categoria
    : 'outro';

  let compromisso: CompromissoSugerido | null = null;
  if (parsed?.compromisso && typeof parsed.compromisso === 'object' && parsed.compromisso.titulo) {
    const dataComp =
      typeof parsed.compromisso.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.compromisso.data)
        ? parsed.compromisso.data
        : undefined;
    const horaComp =
      typeof parsed.compromisso.horario === 'string' && /^\d{2}:\d{2}$/.test(parsed.compromisso.horario)
        ? parsed.compromisso.horario
        : undefined;
    const validacao = dispAgenda ? validarSlotNaAgenda(dispAgenda, dataComp, horaComp) : null;

    compromisso = {
      titulo: String(parsed.compromisso.titulo).trim().slice(0, 140),
      data: dataComp,
      horario: horaComp,
      local: typeof parsed.compromisso.local === 'string' ? parsed.compromisso.local.trim().slice(0, 80) : undefined,
      disponivel: validacao ? validacao.disponivel : undefined,
      conflito: validacao?.conflito,
      horariosLivres: validacao?.horariosLivres,
    };
  }

  return {
    resumo:
      typeof parsed?.resumo === 'string' && parsed.resumo.trim()
        ? parsed.resumo.trim()
        : `${params.senderName} enviou: "${params.mensagem.slice(0, 140)}"`,
    urgencia,
    categoria,
    rascunhoResposta:
      typeof parsed?.rascunhoResposta === 'string' && parsed.rascunhoResposta.trim()
        ? removerPalavrasDeCasal(parsed.rascunhoResposta.trim())
        : 'Oi! Recebi sua mensagem aqui, já vou ver com calma e te retorno em breve.',
    compromisso,
    fontesUsadas: {
      googleAgenda: Boolean(dispAgenda?.googleConectado),
      buscaWeb: usarBuscaWeb,
      dadosEmpresa: contextoEmpresa ? params.empresaNome || params.empresaId || 'Empresa vinculada' : null,
      baseSistema: Boolean(contextoBaseSistema),
      leadComercial: Boolean(params.leadComercialContexto),
    },
  };
}

export function decidirSeRespondeAutomatico(params: {
  config: WhatsPessoalConfig;
  regra: WhatsPessoalRegra | null;
  ehGrupo: boolean;
  mencionouVoce: boolean;
}): { responderAuto: boolean; motivo: string } {
  const { config, regra, ehGrupo, mencionouVoce } = params;

  if (!config.ativo) {
    return { responderAuto: false, motivo: 'Inteligência pausada' };
  }
  if (regra?.acao === 'ignorar') {
    return { responderAuto: false, motivo: 'Contato/grupo ignorado por regra' };
  }

  if (ehGrupo) {
    if (!mencionouVoce) {
      return { responderAuto: false, motivo: 'Grupo sem menção a você' };
    }
    if (regra?.acao === 'responder_mencao' || regra?.acao === 'equipe_escritorio' || regra?.acao === 'familia_auto') {
      return {
        responderAuto: config.modo !== 'copiloto',
        motivo:
          regra.acao === 'familia_auto'
            ? 'Grupo da Família: responder no tom familiar'
            : regra.acao === 'equipe_escritorio'
              ? 'Grupo da Equipe do Escritório: responder no tom interno'
              : 'Regra do grupo: responder quando mencionado',
      };
    }
    if (
      regra?.acao === 'monitorar_mencao' ||
      regra?.acao === 'rascunho' ||
      regra?.acao === 'equipe_rascunho' ||
      regra?.acao === 'familia_rascunho'
    ) {
      return { responderAuto: false, motivo: 'Regra do grupo: apenas monitorar e resumir' };
    }
    if (config.gruposModoPadrao === 'responder_mencao' && config.modo !== 'copiloto') {
      return { responderAuto: true, motivo: 'Padrão de grupos: responder quando mencionado' };
    }
    return { responderAuto: false, motivo: 'Padrão de grupos: monitorar e resumir menção' };
  }

  // Conversa privada (1 a 1)
  if (config.modo === 'copiloto') {
    return { responderAuto: false, motivo: 'Modo Copiloto (sempre aguarda aprovação)' };
  }
  if (regra?.acao === 'rascunho' || regra?.acao === 'equipe_rascunho' || regra?.acao === 'familia_rascunho') {
    return {
      responderAuto: false,
      motivo:
        regra.acao === 'familia_rascunho'
          ? 'Família: rascunhar resposta no tom familiar'
          : regra.acao === 'equipe_rascunho'
            ? 'Equipe do Escritório: rascunhar resposta no tom interno'
            : 'Regra do contato: apenas resumir e rascunhar',
    };
  }
  if (regra?.acao === 'auto' || regra?.acao === 'equipe_escritorio' || regra?.acao === 'familia_auto') {
    return {
      responderAuto: true,
      motivo:
        regra.acao === 'familia_auto'
          ? 'Família: resposta automática no tom familiar'
          : regra.acao === 'equipe_escritorio'
            ? 'Equipe do Escritório: resposta automática no tom interno'
            : 'Regra do contato: resposta automática liberada',
    };
  }
  if (config.modo === 'ausente') {
    return { responderAuto: true, motivo: 'Modo Ausente ativo' };
  }
  // Modo Híbrido: contato sem marcação nunca recebe resposta automática, nem fora do horário.
  // (Antes respondia a qualquer pessoa à noite e no fim de semana, inclusive amigos e família não marcados.)
  // Fora do horário respondem sozinhos só os contatos marcados como Auto/Equipe/Família-auto (acima) e os leads da prospecção.
  return {
    responderAuto: false,
    motivo: estaNoHorarioComercial(config)
      ? 'Dentro do horário comercial (aguardando sua aprovação)'
      : 'Fora do horário: contato sem marcação fica como rascunho para sua aprovação',
  };
}

// Números de WhatsApp do próprio escritório (linhas que não são o pessoal): a IA do pessoal não conversa com eles.
let cacheNumerosProprios: { ts: number; finais: Set<string> } | null = null;
async function ehNumeroProprio(phone: string): Promise<boolean> {
  const final = String(phone || '').replace(/\D/g, '').slice(-8);
  if (final.length < 8) return false;
  if (!cacheNumerosProprios || Date.now() - cacheNumerosProprios.ts > 10 * 60 * 1000) {
    const pool = getEmailDbPool();
    const res = pool
      ? await pool
          .query(`SELECT phone_number FROM whatsapp_config WHERE id NOT LIKE 'pessoal%' AND phone_number IS NOT NULL`)
          .catch(() => null)
      : null;
    const finais = new Set<string>();
    for (const r of res?.rows || []) {
      const d = String(r.phone_number || '').replace(/\D/g, '').slice(-8);
      if (d.length === 8) finais.add(d);
    }
    cacheNumerosProprios = { ts: Date.now(), finais };
  }
  return cacheNumerosProprios.finais.has(final);
}

export async function processarMensagemWhatsPessoal(params: {
  ownerId: string;
  chatId: string;
  remoteJid: string;
  phone: string;
  senderName: string;
  text: string;
  ehGrupo: boolean;
  mentionedMe?: boolean;
  ehAudio: boolean;
  transcricaoAudio?: string | null;
}): Promise<{ reply?: string; triagemId?: string; skipped?: boolean }> {
  const config = await getWhatsPessoalConfig(params.ownerId);
  if (!config.ativo) return { skipped: true };

  const cleanText = (params.text || '').trim();
  if (!cleanText || cleanText.length < 2) return { skipped: true };

  const regras = await listarRegrasWhatsPessoal(params.ownerId);
  const regra = encontrarRegraParaAlvo(regras, params.remoteJid, params.phone, params.ehGrupo);
  if (regra?.acao === 'ignorar') return { skipped: true };

  // Blindagem Anti-Spam / Anti-Bot: ignora ofertas, supermercados, cupons, códigos OTP e bots automáticos
  // (a menos que o dono tenha criado uma regra explícita para esse contato)
  if (!regra && ehMensagemPromocionalOuBot({ text: cleanText, senderName: params.senderName })) {
    return { skipped: true };
  }

  // Motivo pelo qual a IA NÃO pode responder sozinha (a mensagem vai para a triagem, para o dono).
  let bloqueioAuto: string | null = null;
  let contatoPerguntouSeEhIa = false;

  // Detecção automática de Opt-Out ("não tenho interesse", "pare de mandar"):
  // adiciona na lista Não Chamar, cancela follow-ups e pede desculpas educadamente uma única vez.
  if (!params.ehGrupo) {
    const {
      adicionarBlacklist,
      chatEstaEmPausaManual,
      detectarOptOut,
    } = await import('./whats-pessoal-automacao');

    if (detectarOptOut(cleanText)) {
      await adicionarBlacklist(params.ownerId, {
        tipo: 'telefone',
        valor: params.phone,
        motivo: `Opt-out automático: "${cleanText.slice(0, 80)}"`,
        origem: 'opt_out',
      }).catch(() => {});
      const despedida =
        'Peço desculpas pelo incômodo! Já removi seu número da nossa lista agora mesmo e não enviaremos mais mensagens. Tenha um ótimo dia!';
      await enviarRespostaWhatsPessoal({
        ownerId: params.ownerId,
        target: params.remoteJid || params.phone,
        texto: despedida,
        comoAudio: false,
      }).catch(() => {});
      return { reply: despedida };
    }

    // Passagem de bastão silenciosa: se você respondeu manualmente pelo celular nas últimas X horas,
    // a IA NÃO responde por cima de você (apenas registra na triagem se quiser ver).
    if (await chatEstaEmPausaManual(params.ownerId, params.chatId)) {
      return { skipped: true };
    }

    // Risada, "sim", "ok", emoji: não pede resposta (a IA respondia cada "kkk").
    if (mensagemSemNecessidadeDeResposta(cleanText)) {
      return { skipped: true };
    }

    // Perguntou se é IA: a IA nunca responde isso sozinha (já negou ser IA). Pausa o chat e passa para o dono.
    if (perguntaSeEhIa(cleanText)) {
      contatoPerguntouSeEhIa = true;
      bloqueioAuto = 'Contato perguntou se é IA';
      const { registrarPausaManualChat } = await import('./whats-pessoal-automacao');
      await registrarPausaManualChat(params.ownerId, params.chatId, params.phone).catch(() => {});
    }

    // Duas IAs conversando: número da própria empresa ou mensagem com cara de robô.
    if (!bloqueioAuto && (await ehNumeroProprio(params.phone))) {
      bloqueioAuto = 'Número do próprio escritório';
    }
    if (!bloqueioAuto && pareceMensagemDeRobo(cleanText)) {
      bloqueioAuto = 'Mensagem parece de outro robô';
    }

    // Limite de respostas automáticas seguidas no mesmo chat.
    if (!bloqueioAuto) {
      const poolLimite = getEmailDbPool();
      const recentes = poolLimite
        ? await poolLimite
            .query(
              `SELECT COUNT(*)::int AS n FROM whats_pessoal_triagem
                WHERE owner_id = $1 AND chat_id = $2 AND status = 'enviado_auto'
                  AND created_at >= NOW() - INTERVAL '10 minutes'`,
              [params.ownerId, params.chatId]
            )
            .catch(() => null)
        : null;
      if (Number(recentes?.rows?.[0]?.n || 0) >= LIMITE_RESPOSTAS_AUTO_10MIN) {
        bloqueioAuto = 'Limite de respostas automáticas seguidas';
      }
    }
  }

  const mencionouVoce = params.ehGrupo
    ? Boolean(params.mentionedMe) || detectarMencaoNoTexto(cleanText, config)
    : false;

  if (params.ehGrupo) {
    if (!mencionouVoce) return { skipped: true };
    if (!regra && config.gruposModoPadrao === 'ignorar') return { skipped: true };
  }

  // Cooldown simples contra flood no mesmo chat (10s)
  const lastTs = lastAutoReplyByChat.get(params.chatId) || 0;
  const emCooldown = Date.now() - lastTs < 10_000;

  // Carrega histórico recente (últimas 6 mensagens)
  let historicoRecente = '';
  const pool = getEmailDbPool();
  if (pool) {
    const histRes = await pool
      .query(
        `SELECT from_me, sender_name, text
           FROM whatsapp_messages
          WHERE chat_id = $1
          ORDER BY timestamp DESC
          LIMIT 6`,
        [params.chatId]
      )
      .catch(() => null);
    if (histRes?.rows?.length) {
      historicoRecente = histRes.rows
        .reverse()
        .map((r) => `${r.from_me ? 'Você' : r.sender_name || params.senderName}: ${String(r.text || '').slice(0, 220)}`)
        .join('\n');
    }
  }

  const [empresaVinculada, leadComercial, memoriaContato] = await Promise.all([
    resolverEmpresaDoContato({
      regraEmpresaId: regra?.empresaId,
      remoteJid: params.remoteJid,
      phone: params.phone,
      ehGrupo: params.ehGrupo,
    }),
    !params.ehGrupo ? buscarLeadComercialPorTelefone(params.ownerId, params.phone) : Promise.resolve(null),
    !params.ehGrupo ? obterMemoriaContato(params.ownerId, params.phone) : Promise.resolve(null),
  ]);

  const memoriaContatoTexto = memoriaContato
    ? `Contato conhecido (${memoriaContato.interacoes} interações anteriores · proximidade: ${memoriaContato.grauProximidade}). Último assunto: ${memoriaContato.ultimoAssunto || 'N/A'}. ${memoriaContato.resumoRelacao ? `Relação: ${memoriaContato.resumoRelacao}` : ''}`
    : null;

  const leadComercialContexto = leadComercial
    ? `Lead prospectado: ${leadComercial.nome}${leadComercial.empresa ? ` (${leadComercial.empresa})` : ''}${leadComercial.segmento ? ` · Segmento: ${leadComercial.segmento}` : ''}. Abordagem inicial enviada: "${leadComercial.mensagemEnviada || 'Prospecção comercial'}". Conduza o atendimento comercial com naturalidade para qualificar e agendar uma reunião.`
    : null;

  const ehEquipeEscritorio =
    regra?.acao === 'equipe_escritorio' || regra?.acao === 'equipe_rascunho';
  const ehFamilia =
    regra?.acao === 'familia_auto' || regra?.acao === 'familia_rascunho';

  const analise = await analisarMensagemWhatsPessoal({
    ownerId: params.ownerId,
    config,
    senderName: params.senderName,
    ehGrupo: params.ehGrupo,
    mensagem: cleanText,
    ehAudio: params.ehAudio,
    historicoRecente,
    instrucaoExtra: regra?.instrucaoExtra,
    empresaId: ehFamilia ? null : empresaVinculada?.id || null,
    empresaNome: ehFamilia ? null : empresaVinculada?.nome || null,
    leadComercialContexto: ehEquipeEscritorio || ehFamilia ? null : leadComercialContexto,
    memoriaContatoTexto,
    ehEquipeEscritorio,
    ehFamilia,
  });

  if (!params.ehGrupo) {
    atualizarMemoriaContato(params.ownerId, params.phone, {
      nome: params.senderName,
      ultimoAssunto: analise.resumo,
      grauProximidade: empresaVinculada ? 'proximo' : leadComercial ? 'cordial' : undefined,
    }).catch(() => {});
  }

  if (contatoPerguntouSeEhIa) {
    analise.urgencia = 'alta';
    analise.resumo = `⚠️ Perguntou se está falando com uma IA. A IA foi pausada neste chat: responda você. ${analise.resumo}`;
  }

  if (leadComercial) {
    marcarLeadRespondeu(params.ownerId, leadComercial.id, Boolean(analise.compromisso)).catch(() => {});
  }

  const decisao = decidirSeRespondeAutomatico({
    config,
    regra,
    ehGrupo: params.ehGrupo,
    mencionouVoce,
  });

  // Se for lead comercial que respondeu à prospecção e o comercial automático estiver ligado (exceto modo somente Copiloto ou regra 'rascunho'), responde automaticamente!
  const responderPorComercial =
    Boolean(leadComercial) &&
    config.comercialAtivo &&
    config.modo !== 'copiloto' &&
    regra?.acao !== 'rascunho';

  let status: StatusTriagem = 'pendente';
  let respostaEnviada: string | null = null;

  if (!bloqueioAuto && analise.rascunhoResposta) {
    const validacao = validarRascunhoParaEnvioAutomatico(analise.rascunhoResposta, {
      ehFamilia,
      horarioConferidoNaAgenda: analise.compromisso?.disponivel === true,
    });
    if (!validacao.ok) bloqueioAuto = validacao.motivo;
  }
  if (bloqueioAuto && (decisao.responderAuto || responderPorComercial)) {
    console.log(`[WhatsPessoal] ${params.chatId}: resposta automática bloqueada (${bloqueioAuto}).`);
  }

  if (
    (decisao.responderAuto || responderPorComercial) &&
    !bloqueioAuto &&
    !emCooldown &&
    analise.rascunhoResposta
  ) {
    const textoFinal = config.assinaturaIa.trim()
      ? `${analise.rascunhoResposta}\n\n_${config.assinaturaIa.trim()}_`
      : analise.rascunhoResposta;

    const deveEnviarComoAudio =
      config.responderAudioModo === 'sempre' ||
      (config.responderAudioModo === 'espelhar' && params.ehAudio);

    // Marca o timestamp ANTES de enviar para o eco `fromMe` do Baileys nunca acionar pausa manual de 24h
    lastAutoReplyByChat.set(params.chatId, Date.now());

    const sendRes = await enviarRespostaWhatsPessoal({
      ownerId: params.ownerId,
      target: params.remoteJid || params.phone,
      texto: textoFinal,
      comoAudio: deveEnviarComoAudio,
      modoHumano: config.modoHumanoAtivo !== false,
      voiceId: config.voiceIdClonado || undefined,
    }).catch(() => null);

    if (sendRes?.sent || sendRes?.queued) {
      status = 'enviado_auto';
      respostaEnviada = sendRes.enviadoComoAudio ? `🎧 [Áudio] ${textoFinal}` : textoFinal;
      lastAutoReplyByChat.set(params.chatId, Date.now());
    }
  }

  const triagemId = `wpt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  if (pool) {
    await ensureWhatsPessoalTables();
    await pool.query(
      `INSERT INTO whats_pessoal_triagem (
         id, owner_id, chat_id, remote_jid, phone, sender_name, eh_grupo, mencionou_voce,
         mensagem_original, eh_audio, transcricao_audio, resumo, urgencia, categoria,
         rascunho_resposta, resposta_enviada, status, compromisso_sugerido, created_at, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,NOW(),NOW())`,
      [
        triagemId,
        params.ownerId,
        params.chatId,
        params.remoteJid,
        params.phone,
        params.senderName,
        params.ehGrupo,
        mencionouVoce,
        cleanText.slice(0, 4000),
        params.ehAudio,
        params.transcricaoAudio || null,
        analise.resumo,
        analise.urgencia,
        analise.categoria,
        analise.rascunhoResposta,
        respostaEnviada,
        status,
        analise.compromisso ? JSON.stringify(analise.compromisso) : null,
      ]
    );
  }

  // Alerta de urgência para telefone configurado (se diferente do remetente)
  const telAlerta = config.notificarUrgenciaTelefone.replace(/\D/g, '');
  if (
    analise.urgencia === 'urgente' &&
    telAlerta.length >= 10 &&
    !params.phone.replace(/\D/g, '').endsWith(telAlerta.slice(-8))
  ) {
    const alertaMsg = [
      `🚨 *Mensagem URGENTE no seu Whats Pessoal*`,
      `• *De:* ${params.senderName}${params.ehGrupo ? ' (Grupo)' : ''}`,
      `• *Resumo:* ${analise.resumo}`,
      status === 'enviado_auto'
        ? `• *Status:* Secretária já respondeu automaticamente.`
        : `• *Status:* Aguardando sua aprovação no painel.`,
    ].join('\n');
    sendBaileysLiveMessage(telAlerta, alertaMsg, { mediaType: 'text' }, params.ownerId).catch(() => {});
  }

  return { reply: respostaEnviada || undefined, triagemId };
}

export async function listarTriagensWhatsPessoal(
  ownerId: string,
  filtroStatus?: string,
  limit = 60
): Promise<WhatsPessoalTriagem[]> {
  const pool = getEmailDbPool();
  if (!pool) return [];
  await ensureWhatsPessoalTables();

  const whereStatus =
    filtroStatus && filtroStatus !== 'todos' ? `AND status = $2` : '';
  const values =
    filtroStatus && filtroStatus !== 'todos' ? [ownerId, filtroStatus, limit] : [ownerId, limit];
  const limitParam = filtroStatus && filtroStatus !== 'todos' ? '$3' : '$2';

  const res = await pool.query(
    `SELECT * FROM whats_pessoal_triagem
      WHERE owner_id = $1 ${whereStatus}
      ORDER BY created_at DESC
      LIMIT ${limitParam}`,
    values
  );

  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    chatId: r.chat_id,
    remoteJid: r.remote_jid,
    phone: r.phone,
    senderName: r.sender_name || r.phone,
    ehGrupo: Boolean(r.eh_grupo),
    mencionouVoce: Boolean(r.mencionou_voce),
    mensagemOriginal: r.mensagem_original || '',
    ehAudio: Boolean(r.eh_audio),
    transcricaoAudio: r.transcricao_audio || null,
    resumo: r.resumo || '',
    urgencia: (r.urgencia || 'media') as UrgenciaTriagem,
    categoria: (r.categoria || 'outro') as CategoriaTriagem,
    rascunhoResposta: r.rascunho_resposta || '',
    respostaEnviada: r.resposta_enviada || null,
    status: (r.status || 'pendente') as StatusTriagem,
    compromissoSugerido: r.compromisso_sugerido || null,
    compromissoCriadoId: r.compromisso_criado_id || null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  }));
}

export async function obterStatsWhatsPessoal(ownerId: string) {
  const pool = getEmailDbPool();
  if (!pool) {
    return { pendentes: 0, urgentes: 0, respondidasAutoHoje: 0, compromissosPendentes: 0 };
  }
  await ensureWhatsPessoalTables();
  const res = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'pendente')::int AS pendentes,
       COUNT(*) FILTER (WHERE status = 'pendente' AND urgencia IN ('alta', 'urgente'))::int AS urgentes,
       COUNT(*) FILTER (WHERE status = 'enviado_auto' AND created_at >= CURRENT_DATE)::int AS respondidas_auto_hoje,
       COUNT(*) FILTER (WHERE compromisso_sugerido IS NOT NULL AND compromisso_criado_id IS NULL)::int AS compromissos_pendentes
     FROM whats_pessoal_triagem
     WHERE owner_id = $1`,
    [ownerId]
  );
  const r = res.rows[0] || {};
  return {
    pendentes: Number(r.pendentes || 0),
    urgentes: Number(r.urgentes || 0),
    respondidasAutoHoje: Number(r.respondidas_auto_hoje || 0),
    compromissosPendentes: Number(r.compromissos_pendentes || 0),
  };
}
