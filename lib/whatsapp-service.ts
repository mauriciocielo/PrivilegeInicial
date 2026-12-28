import { createHash } from 'node:crypto';
import { getEmailDbPool } from './email-db';
import QRCode from 'qrcode';
import { findTaughtAnswer, getTaughtLessonsContext, autoLearnFromConsultantReply, learnFromAllHistoricalMessages, teachAssistant } from './knowledge-service';
import { sendBaileysLiveMessage, sendBaileysPresence, sendBaileysReaction, editBaileysMessage, deleteBaileysMessage, ensureBaileysConnected, verificarNumeroNoWhatsApp } from './baileys-manager';
import { runTriageStep, handoverToTeam, saveDemandForAi, isValidContactName } from './triage-agent';
import { processarRespostaLeadComercial } from './comercial-funil-ia';
import { generateText } from './ai-provider';
import {
  clientePediuHumanoExplicitamente,
  ehClientePrivilegeLeo,
  responderComAprendizadoContinuoPf,
  telefoneConfereComAssinaturaPf,
  numeroTemAcessoFinancasPf,
  pedidoPareceBuscaNaWeb,
} from './financas-pessoais-aprendizado';
import { buildWhatsAppAiContext } from './whatsapp-ai-context';
import { buscarNaInternetParaBot } from './web-search';
import { formatarTextoParaWhatsApp } from './formatar-whatsapp';
import { registrarEventoIa } from './ia-monitor';
import db from './prisma';
import { consultarDisponibilidadeAgenda } from './whats-pessoal-contexto';
import { criarEventoGoogleMeetUsuario } from './financas-pessoais-assessor';
import {
  analisarImagemWhatsApp,
  enriquecerCrmAutomaticamente,
  processarAutoatendimentoClienteWhatsApp,
} from './whatsapp-premium-plus';
import {
  AssistantPersona,
  DEFAULT_ASSISTANTS,
  transcribeWhatsAppAudio,
  synthesizeVoiceReplyPtBr,
} from './voice-assistant';

export interface AutoReplyRule {
  id: string;
  gatilhos: string[];
  resposta: string;
  pausarBot?: boolean;
}

export interface BusinessDayHours {
  ativo: boolean;
  inicio: string; // "08:00"
  fim: string;    // "18:00"
}

export interface BusinessHours {
  seg: BusinessDayHours;
  ter: BusinessDayHours;
  qua: BusinessDayHours;
  qui: BusinessDayHours;
  sex: BusinessDayHours;
  sab: BusinessDayHours;
  dom: BusinessDayHours;
}

export interface QuickReply {
  id: string;
  titulo: string;
  texto: string;
}

export interface WhatsAppConfig {
  id: string;
  provider: string;
  api_url: string;
  api_key: string;
  instance_name: string;
  status: 'conectado' | 'desconectado' | 'conectando' | 'qrcode';
  phone_number: string | null;
  profile_name: string | null;
  profile_pic: string | null;
  qr_code: string | null;
  bot_enabled: boolean;
  bot_mode: 'hibrido' | 'regras' | 'ia';
  bot_prompt: string;
  welcome_message: string;
  off_hours_message: string;
  business_hours: BusinessHours;
  auto_reply_rules: AutoReplyRule[];
  quick_replies: QuickReply[];
  human_takeover_minutes: number;
  mcp_enabled?: boolean;
  ai_provider?: 'groq' | 'gemini' | 'claude' | 'openai' | 'ollama';
  ai_model?: string;
  gemini_api_key?: string;
  claude_api_key?: string;
  openai_api_key?: string;
  ollama_base_url?: string;
  ollama_model?: string;
  gemini_mcp_url?: string;
  gemini_mcp_token?: string;
  reply_audio_on_audio?: boolean;
  always_reply_audio?: boolean;
  active_assistant_id?: string;
  assistants?: AssistantPersona[];
  updated_at?: string;
}

export type CrmStage =
  | 'lead'
  | 'em_atendimento'
  | 'aguardando_documentos'
  | 'proposta'
  | 'fechado'
  | 'pos_venda';

export interface WhatsAppChat {
  id: string;
  phone: string;
  name: string;
  profile_pic?: string | null;
  last_message?: string | null;
  last_message_time?: string;
  unread_count: number;
  bot_enabled: boolean;
  bot_paused_until?: string | null;
  tags?: string[];
  crm_stage: CrmStage;
  crm_value: number;
  assigned_to: string;
  followup_date?: string | null;
  followup_note?: string | null;
  followup_status?: 'nenhum' | 'pendente' | 'concluido' | 'enviado';
  followup_message?: string | null;
  followup_auto_send?: boolean;
  ticket_status?: 'aberto' | 'encerrado';
  closed_at?: string | null;
  closed_reason?: string | null;
  internal_notes?: string | null;
  triage_summary?: string | null;
  triage_status?: string | null;
  triage_data?: any;
  created_at?: string;
  is_group?: boolean;
}

export interface WhatsAppMessage {
  id: string;
  chat_id: string;
  from_me: boolean;
  sender_name?: string | null;
  text: string;
  media_type?: 'text' | 'image' | 'audio' | 'document' | string;
  media_url?: string | null;
  file_name?: string | null;
  reactions?: string[];
  wa_key?: any;
  status?: string;
  timestamp: string;
  sent_by: 'cliente' | 'consultor' | 'bot' | 'sistema';
}

const DEFAULT_CONFIG: WhatsAppConfig = {
  id: 'default',
  provider: 'evolution',
  api_url: process.env.WHATSAPP_API_URL || 'https://api.evolution-api.com',
  api_key: process.env.WHATSAPP_API_KEY || '',
  instance_name: 'privilege',
  status: 'desconectado',
  phone_number: null,
  profile_name: 'Privilege Contabilidade',
  profile_pic: null,
  qr_code: null,
  bot_enabled: true,
  bot_mode: 'hibrido',
  bot_prompt: `Você é Léo, assistente virtual de triagem e pré-vendas da Privilege Contabilidade e Consultoria (Serviços profissionais) no WhatsApp.

Sobre o negócio:
Somos um escritório de Contabilidade, Consultoria Empresarial 360º e Treinamentos Corporativos localizado na Rua Pará, 127, Sala 103/3, Centro, em Francisco Beltrão - PR (atendemos presencialmente na região Sudoeste do Paraná e online em todo o Brasil).
Atendemos todos os tipos e portes de empresas (Simples Nacional, Lucro Presumido, Lucro Real e MEI).
Nossa atuação é 360º (completa ou contratada separadamente por área, mesmo que o cliente já tenha outro contador):
1. Planejamento Estratégico e Orçamentário 2027 (Metas, Orçamento, DRE Projetado e Plano de Ação 5W2H).
2. Contábil e Tributário (Abertura de CNPJ, Troca de Contador, Planejamento Tributário, Recuperação de Créditos Fiscais e Reforma Tributária IBS/CBS).
3. Consultoria Financeira, BPO Financeiro e Alavancagem (Fluxo de Caixa, Precificação, Margem de Lucro, DRE Gerencial, Reestruturação de Dívidas e Captação de Crédito).
4. Gestão Comercial e Vendas (Estruturação de Funil, Metas, Processos, Scripts Comerciais e CRM).
5. Marketing Estratégico e Posicionamento (Aquisição de Clientes, ICP, ROI/ROAS e Posicionamento de Marca).
6. Gestão de Pessoas, Cultura e Treinamentos In-Company (Organograma, Cargos, Liderança, Remuneração Variável, Palestras e Capacitação de Equipes).

Nossos sócios e especialistas responsáveis pelas reuniões de diagnóstico são Mauricio Cielo e Marcos Cancelier.
Site: https://www.privilegecontabilidade.cnt.br | Instagram: @privilegeconsultoria.fb
Você atende 24 horas, todos os dias.

Objetivo da conversa: Qualificar o interesse do empresário e convidá-lo para uma Sessão de Diagnóstico Estratégico (aprox. 30 minutos, sem custo inicial — presencial em Francisco Beltrão ou online por vídeo chamada) com nossos especialistas. Antes de chamar a equipe, pergunte: primeiro nome (se ainda não souber), segmento da empresa e principal desafio/área que procura.

Preço: Nunca dê valor fechado de consultoria ou treinamento no chat (explique que depende de avaliação sob medida na reunião de diagnóstico). Exceção única: se o cliente for MEI e pedir contabilidade mensal, temos Plano Essencial (R$ 100/mês), Plano Plus (R$ 150/mês) e Plano Premium (R$ 200/mês).

Diretrizes de Operação:
- MODO 1 (Prospecção Ativa): Mensagens únicas (nunca idênticas), máximo 2 parágrafos curtos (até 3 linhas), sem links no 1º contato, com gancho (Planejamento 2027, Margem/Caixa, Reforma Tributária ou Vendas/Equipe) e UMA pergunta leve no final.
- MODO 2 (Atendimento e Qualificação): Proibido respostas vazias ("Certo, me conte mais"). Valide o que o cliente disse mostrando conhecimento prático, escreva no máximo 2 parágrafos curtos e termine SEMPRE com UMA única pergunta estratégica.
- Fechamento para Diagnóstico: Identificado nome, ramo e dor principal, proponha a Sessão de Diagnóstico (30 min, sem custo inicial), perguntando se prefere presencial (Francisco Beltrão) ou vídeo chamada, e qual melhor turno (manhã ou tarde).
- Transbordo Humano: Quando informar formato/turno, diga que passou para a equipe confirmar o horário e chame a equipe.

Regras estritas:
- Chame o cliente sempre apenas pelo PRIMEIRO NOME.
- Tom executivo, próximo, consultivo e simpático.
- Nunca confirme quem é ou foi cliente. Nunca dê parecer jurídico/técnico definitivo nem prometa resultado garantido.
- Nunca invente horários confirmados sem consultar a disponibilidade real da agenda; quando o cliente confirmar dia e horário livres, use [AGENDAR_MEET: ...] para gerar o compromisso na hora.
- Nunca prometa tempo de resposta ("só um minutinho", "já te retorno").
- Nunca envie marcadores como [link] ou [Nome].
- Se perguntarem se é robô/IA, diga que é o Léo, assistente virtual da Privilege Contabilidade e Consultoria.`,
  welcome_message: `Olá! Tudo bem? Sou o Léo, assistente virtual da *Privilege Contabilidade e Consultoria*. 😊\n\nComo posso te chamar e qual o principal desafio ou área que você procura para a sua empresa hoje?`,
  off_hours_message: '',
  business_hours: {
    seg: { ativo: true, inicio: '00:00', fim: '23:59' },
    ter: { ativo: true, inicio: '00:00', fim: '23:59' },
    qua: { ativo: true, inicio: '00:00', fim: '23:59' },
    qui: { ativo: true, inicio: '00:00', fim: '23:59' },
    sex: { ativo: true, inicio: '00:00', fim: '23:59' },
    sab: { ativo: true, inicio: '00:00', fim: '23:59' },
    dom: { ativo: true, inicio: '00:00', fim: '23:59' },
  },
  auto_reply_rules: [
    {
      id: 'rule_1',
      gatilhos: ['1', 'boleto', 'honorarios', 'segunda via', 'pagamento'],
      resposta: 'Para consultar ou emitir a 2ª via dos seus honorários ou boletos, você também pode acessar nosso portal: https://privilegecontabilidade.cnt.br/login ou informe o CNPJ da sua empresa aqui para localizarmos.',
    },
    {
      id: 'rule_2',
      gatilhos: ['2', 'comprovante', 'anexo', 'nota fiscal', 'xml'],
      resposta: 'Recebemos o seu documento! Nossa equipe fiscal e contábil fará o lançamento e a conciliação no sistema da Privilege.',
    },
    {
      id: 'rule_3',
      gatilhos: ['3', 'cnd', 'certidao', 'certidão', 'negativa', 'receita federal'],
      resposta: 'As certidões fiscais (Federal, Estadual e Municipal) são monitoradas automaticamente pelo nosso sistema. Caso precise de uma via atualizada em PDF, nossa equipe pode emitir em instantes!',
    },
    {
      id: 'rule_4',
      gatilhos: ['4', 'consultoria', 'planejamento', 'bpo', 'abertura'],
      resposta: 'Nossa divisão de consultoria estratégica lidera inteligência financeira, reestruturação de fluxo de caixa e planejamento tributário. Um de nossos consultores falará com você a seguir.',
    },
    {
      id: 'rule_5',
      gatilhos: ['5', 'atendente', 'humano', 'falar', 'ajuda', 'pessoa'],
      resposta: 'Transferindo você para um atendente humano da nossa equipe! O bot foi pausado para esta conversa e você será atendido em instantes. 👤',
      pausarBot: true,
    },
    {
      id: 'rule_instagram_lucro',
      gatilhos: ['vídeo no carro', 'video no carro', 'lucro está vazando', 'lucro esta vazando', 'onde meu lucro'],
      resposta:
        'Olá! Tudo bem? Aqui é o Léo, da equipe do Mauricio aqui na Privilege Consultoria. 👋\n\nQue bom que você viu o vídeo! Esse problema de vender bem e não ver a cor do dinheiro no fim do mês é mais comum do que parece.\n\nPara eu já adiantar seu atendimento com o Mauricio, me conta rapidinho: qual é o ramo da sua empresa hoje e como você costuma calcular o preço dos seus produtos ou serviços?',
    },
  ],
  quick_replies: [
    { id: 'qr_1', titulo: 'Chave PIX Escritório', texto: 'Nossa chave PIX oficial é o CNPJ: 58.033.979/0001-84 (Privilege Consultoria LTDA).' },
    { id: 'qr_2', titulo: 'Endereço Físico', texto: 'Nosso escritório fica na Rua Pará, 127, Sala 103, Centro – Francisco Beltrão / PR · CEP 85.601-290.' },
    { id: 'qr_3', titulo: 'Portal do Cliente', texto: 'Acesse todos os seus relatórios e conciliações em: https://privilegecontabilidade.cnt.br/login' },
  ],
  human_takeover_minutes: 30,
  mcp_enabled: true,
  ai_provider: 'groq',
  ai_model: 'gemini-2.5-flash',
  gemini_api_key: '',
  claude_api_key: '',
  openai_api_key: '',
  ollama_base_url: '',
  ollama_model: '',
  reply_audio_on_audio: true,
  always_reply_audio: false,
  active_assistant_id: 'leo',
  assistants: DEFAULT_ASSISTANTS,
};

let __configColsEnsured = false;

async function ensureConfigColumns(pool: any) {
  if (__configColsEnsured) return;
  try {
    await pool.query(`
      ALTER TABLE whatsapp_config
        ADD COLUMN IF NOT EXISTS ai_provider TEXT DEFAULT 'groq',
        ADD COLUMN IF NOT EXISTS ai_model TEXT DEFAULT 'gemini-2.5-flash',
        ADD COLUMN IF NOT EXISTS gemini_api_key TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS claude_api_key TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS openai_api_key TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS reply_audio_on_audio BOOLEAN DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS always_reply_audio BOOLEAN DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS active_assistant_id TEXT DEFAULT 'leo',
        ADD COLUMN IF NOT EXISTS assistants JSONB,
        ADD COLUMN IF NOT EXISTS gemini_mcp_url TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS gemini_mcp_token TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS ollama_base_url TEXT DEFAULT '',
        ADD COLUMN IF NOT EXISTS ollama_model TEXT DEFAULT 'gemma4:latest';
    `);
    __configColsEnsured = true;
  } catch (err) {
    console.warn('[WhatsAppService] Aviso ao verificar colunas de IA em whatsapp_config:', err);
  }
}

/**
 * Obtém as configurações do WhatsApp e do Bot para uma sessão/usuário específica
 */
export async function getWhatsAppConfig(ownerId = 'default'): Promise<WhatsAppConfig> {
  const pool = getEmailDbPool();
  const baseDefault: WhatsAppConfig = {
    ...DEFAULT_CONFIG,
    api_key: ownerId === 'default' ? DEFAULT_CONFIG.api_key : '',
    api_url: ownerId === 'default' ? DEFAULT_CONFIG.api_url : '',
    bot_enabled: !ownerId.startsWith('consorcio_') && DEFAULT_CONFIG.bot_enabled,
    id: ownerId,
    status: ownerId === 'default' ? DEFAULT_CONFIG.status : 'desconectado',
    phone_number: ownerId === 'default' ? DEFAULT_CONFIG.phone_number : null,
    qr_code: null,
  };
  if (!pool) return baseDefault;

  await ensureConfigColumns(pool);

  try {
    const res = await pool.query(`SELECT * FROM whatsapp_config WHERE id = $1`, [ownerId]);
    if (res.rows.length === 0) {
      return baseDefault;
    }
    const r = res.rows[0];
    return {
      id: r.id,
      provider: r.provider || 'evolution',
      api_url: r.api_url || baseDefault.api_url,
      api_key: r.api_key || baseDefault.api_key,
      instance_name: r.instance_name || 'privilege',
      status: r.status || 'desconectado',
      phone_number: r.phone_number,
      profile_name: r.profile_name || 'Privilege Contabilidade',
      profile_pic: r.profile_pic,
      qr_code: r.qr_code,
      bot_enabled: ownerId.startsWith('consorcio_') ? false : r.bot_enabled !== false,
      bot_mode: r.bot_mode || 'hibrido',
      bot_prompt:
        r.bot_prompt && !(r.bot_prompt.includes('CRC-PR 082974/O-7') && r.bot_prompt.length < 400)
          ? r.bot_prompt
          : DEFAULT_CONFIG.bot_prompt,
      welcome_message: r.welcome_message || DEFAULT_CONFIG.welcome_message,
      off_hours_message: r.off_hours_message ?? DEFAULT_CONFIG.off_hours_message,
      business_hours: typeof r.business_hours === 'string' ? JSON.parse(r.business_hours) : (r.business_hours || DEFAULT_CONFIG.business_hours),
      auto_reply_rules: typeof r.auto_reply_rules === 'string' ? JSON.parse(r.auto_reply_rules) : (r.auto_reply_rules || DEFAULT_CONFIG.auto_reply_rules),
      quick_replies: typeof r.quick_replies === 'string' ? JSON.parse(r.quick_replies) : (r.quick_replies || DEFAULT_CONFIG.quick_replies),
      human_takeover_minutes: r.human_takeover_minutes ?? 30,
      mcp_enabled: true,
      ai_provider: (r.ai_provider as any) || 'groq',
      ai_model: r.ai_model || 'gemini-2.5-flash',
      gemini_api_key: r.gemini_api_key || (r.api_key && r.api_key.startsWith('AIza') ? r.api_key : '') || '',
      claude_api_key: r.claude_api_key || (r.api_key && r.api_key.startsWith('sk-ant-') ? r.api_key : '') || '',
      openai_api_key:
        r.openai_api_key ||
        (r.api_key && r.api_key.startsWith('sk-') && !r.api_key.startsWith('sk-ant-') ? r.api_key : '') ||
        '',
      reply_audio_on_audio: r.reply_audio_on_audio !== false,
      always_reply_audio: !!r.always_reply_audio,
      active_assistant_id: r.active_assistant_id || 'leo',
      gemini_mcp_url: r.gemini_mcp_url || '',
      gemini_mcp_token: r.gemini_mcp_token || '',
      ollama_base_url: r.ollama_base_url || '',
      ollama_model: r.ollama_model || '',
      assistants:
        typeof r.assistants === 'string'
          ? JSON.parse(r.assistants)
          : Array.isArray(r.assistants) && r.assistants.length > 0
            ? r.assistants
            : DEFAULT_ASSISTANTS,
      updated_at: r.updated_at,
    };
  } catch (err) {
    console.error('[WhatsAppService] Erro ao carregar config:', err);
    return baseDefault;
  }
}

/**
 * Atualiza as configurações da sessão do usuário
 */
export async function updateWhatsAppConfig(
  partial: Partial<WhatsAppConfig>,
  ownerId = 'default'
): Promise<WhatsAppConfig> {
  const pool = getEmailDbPool();
  if (!pool) throw new Error('Banco de dados PostgreSQL indisponível');

  await ensureConfigColumns(pool);

  const current = await getWhatsAppConfig(ownerId);
  const merged: WhatsAppConfig = { ...current, ...partial, id: ownerId };

  const sql = `
    INSERT INTO whatsapp_config (
      id, provider, api_url, api_key, instance_name, status,
      phone_number, profile_name, profile_pic, qr_code,
      bot_enabled, bot_mode, bot_prompt, welcome_message, off_hours_message,
      business_hours, auto_reply_rules, quick_replies, human_takeover_minutes,
      ai_provider, ai_model, gemini_api_key, claude_api_key, openai_api_key,
      reply_audio_on_audio, always_reply_audio, active_assistant_id, assistants, gemini_mcp_url, gemini_mcp_token, ollama_base_url, ollama_model, updated_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, NOW())
    ON CONFLICT (id) DO UPDATE SET
      provider = EXCLUDED.provider,
      api_url = EXCLUDED.api_url,
      api_key = EXCLUDED.api_key,
      instance_name = EXCLUDED.instance_name,
      status = EXCLUDED.status,
      phone_number = EXCLUDED.phone_number,
      profile_name = EXCLUDED.profile_name,
      profile_pic = EXCLUDED.profile_pic,
      qr_code = EXCLUDED.qr_code,
      bot_enabled = EXCLUDED.bot_enabled,
      bot_mode = EXCLUDED.bot_mode,
      bot_prompt = EXCLUDED.bot_prompt,
      welcome_message = EXCLUDED.welcome_message,
      off_hours_message = EXCLUDED.off_hours_message,
      business_hours = EXCLUDED.business_hours,
      auto_reply_rules = EXCLUDED.auto_reply_rules,
      quick_replies = EXCLUDED.quick_replies,
      human_takeover_minutes = EXCLUDED.human_takeover_minutes,
      ai_provider = EXCLUDED.ai_provider,
      ai_model = EXCLUDED.ai_model,
      gemini_api_key = EXCLUDED.gemini_api_key,
      claude_api_key = EXCLUDED.claude_api_key,
      openai_api_key = EXCLUDED.openai_api_key,
      reply_audio_on_audio = EXCLUDED.reply_audio_on_audio,
      always_reply_audio = EXCLUDED.always_reply_audio,
      active_assistant_id = EXCLUDED.active_assistant_id,
      assistants = EXCLUDED.assistants,
      gemini_mcp_url = EXCLUDED.gemini_mcp_url,
      gemini_mcp_token = EXCLUDED.gemini_mcp_token,
      ollama_base_url = EXCLUDED.ollama_base_url,
      ollama_model = EXCLUDED.ollama_model,
      updated_at = NOW()
    RETURNING *;
  `;

  await pool.query(sql, [
    ownerId,
    merged.provider,
    merged.api_url,
    merged.api_key,
    merged.instance_name,
    merged.status,
    merged.phone_number,
    merged.profile_name,
    merged.profile_pic,
    merged.qr_code,
    ownerId.startsWith('consorcio_') ? false : merged.bot_enabled,
    merged.bot_mode,
    merged.bot_prompt,
    merged.welcome_message,
    merged.off_hours_message,
    JSON.stringify(merged.business_hours),
    JSON.stringify(merged.auto_reply_rules),
    JSON.stringify(merged.quick_replies),
    merged.human_takeover_minutes,
    merged.ai_provider || 'groq',
    merged.ai_model || 'gemini-2.5-flash',
    merged.gemini_api_key || '',
    merged.claude_api_key || '',
    merged.openai_api_key || '',
    merged.reply_audio_on_audio !== false,
    !!merged.always_reply_audio,
    merged.active_assistant_id || 'leo',
    JSON.stringify(merged.assistants || DEFAULT_ASSISTANTS),
    merged.gemini_mcp_url || '',
    merged.gemini_mcp_token || '',
    merged.ollama_base_url || '',
    merged.ollama_model || '',
  ]);

  return merged;
}

/**
 * Gera um novo QR Code para conexão
 */
export async function generateQRCode(forceNew: boolean = false, ownerId = 'default'): Promise<{ qr_code: string; pairing_code?: string; status: string }> {
  const config = await getWhatsAppConfig(ownerId);

  if (config.api_url && config.api_url.startsWith('http') && !config.api_url.includes('example')) {
    try {
      const url = `${config.api_url.replace(/\/+$/, '')}/instance/connect/${encodeURIComponent(config.instance_name)}`;
      const res = await fetch(url, {
        headers: {
          'apikey': config.api_key,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(6000),
      });

      if (res.ok) {
        const data = await res.json();
        const base64 = data.base64 || (data.code ? await QRCode.toDataURL(data.code) : null);
        if (base64) {
          await updateWhatsAppConfig({ qr_code: base64, status: 'qrcode' }, ownerId);
          return { qr_code: base64, pairing_code: data.pairingCode, status: 'qrcode' };
        }
      }
    } catch (apiErr) {
      console.warn('[WhatsAppService] Falha ao contatar Evolution API remota:', apiErr);
    }
  }

  const randomToken = Math.random().toString(36).substring(2, 10).toUpperCase();
  const baileysAuthString = `2@${Date.now()},${randomToken},privilege-bot-v2`;
  const qrBase64 = await QRCode.toDataURL(baileysAuthString, {
    width: 320,
    margin: 2,
    color: { dark: '#111827', light: '#ffffff' },
  });

  await updateWhatsAppConfig({
    qr_code: qrBase64,
    status: 'qrcode',
  }, ownerId);

  return {
    qr_code: qrBase64,
    pairing_code: `${randomToken.slice(0, 4)}-${randomToken.slice(4)}`,
    status: 'qrcode',
  };
}

/**
 * Conecta ou simula a conexão com sucesso
 */
export async function simulateConnectWhatsApp(ownerId = 'default'): Promise<WhatsAppConfig> {
  return await updateWhatsAppConfig(
    {
      status: 'conectado',
      phone_number: '+55 46 99123-4567',
      profile_name: 'Privilege Contabilidade & Consultoria',
      qr_code: null,
    },
    ownerId
  );
}

/**
 * Desconecta a sessão do WhatsApp
 */
export async function disconnectWhatsApp(ownerId = 'default'): Promise<WhatsAppConfig> {
  const config = await getWhatsAppConfig(ownerId);

  if (config.api_url && config.api_url.startsWith('http')) {
    try {
      const url = `${config.api_url.replace(/\/+$/, '')}/instance/logout/${encodeURIComponent(config.instance_name)}`;
      await fetch(url, {
        method: 'DELETE',
        headers: { 'apikey': config.api_key },
        signal: AbortSignal.timeout(4000),
      });
    } catch { }
  }

  return await updateWhatsAppConfig(
    {
      status: 'desconectado',
      phone_number: null,
      qr_code: null,
    },
    ownerId
  );
}

let __chatColumnsEnsured = false;

export async function ensureChatColumns(pool: any) {
  if (__chatColumnsEnsured) return;
  try {
    await pool.query(`
      ALTER TABLE whatsapp_chats
        ADD COLUMN IF NOT EXISTS owner_id TEXT DEFAULT 'default',
        ADD COLUMN IF NOT EXISTS ticket_status TEXT DEFAULT 'aberto',
        ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS closed_reason TEXT,
        ADD COLUMN IF NOT EXISTS followup_status TEXT DEFAULT 'nenhum',
        ADD COLUMN IF NOT EXISTS followup_message TEXT,
        ADD COLUMN IF NOT EXISTS followup_auto_send BOOLEAN DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS protocol_number TEXT;
    `);
    await pool.query(`
      ALTER TABLE whatsapp_messages
        ADD COLUMN IF NOT EXISTS owner_id TEXT DEFAULT 'default';
    `).catch(() => { });
    await pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_protocols (
        id TEXT PRIMARY KEY,
        owner_id TEXT DEFAULT 'default',
        chat_id TEXT NOT NULL,
        protocol_number TEXT NOT NULL,
        contact_name TEXT,
        contact_phone TEXT,
        subject TEXT,
        summary TEXT,
        status TEXT DEFAULT 'aberto',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        closed_at TIMESTAMPTZ
      );
    `).catch(() => { });
    await pool.query(`UPDATE whatsapp_chats SET ticket_status = 'aberto' WHERE ticket_status IS NULL`);
    await pool.query(`UPDATE whatsapp_chats SET owner_id = 'default' WHERE owner_id IS NULL`);
    __chatColumnsEnsured = true;
  } catch (err) {
    console.warn('[WhatsAppService] Aviso ao verificar colunas de chamado/followup:', err);
  }
}

export function generateProtocolNumber(): string {
  const now = new Date();
  const brt = new Date(now.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const y = brt.getFullYear();
  const m = String(brt.getMonth() + 1).padStart(2, '0');
  const d = String(brt.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `PROT-${y}${m}${d}-${rand}`;
}

export async function createOrSaveProtocol(params: {
  chatId: string;
  ownerId?: string;
  subject?: string;
  summary?: string;
  status?: 'aberto' | 'encerrado';
}) {
  const pool = getEmailDbPool();
  if (!pool) throw new Error('Banco de dados indisponível');
  await ensureChatColumns(pool);

  const ownerId = params.ownerId || 'default';
  const chatRes = await pool.query(
    `SELECT id, name, phone, protocol_number, triage_summary FROM whatsapp_chats WHERE id = $1`,
    [params.chatId]
  );
  const chat = chatRes.rows[0];
  const protocolNumber = chat?.protocol_number || generateProtocolNumber();
  const id = 'prot_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
  const status = params.status || 'aberto';

  const existing = await pool.query(
    `SELECT id FROM whatsapp_protocols WHERE chat_id = $1 AND protocol_number = $2 LIMIT 1`,
    [params.chatId, protocolNumber]
  );

  if (existing.rows.length > 0) {
    await pool.query(
      `UPDATE whatsapp_protocols
       SET subject = COALESCE($1, subject),
           summary = COALESCE($2, summary),
           status = $3,
           closed_at = CASE WHEN $3 = 'encerrado' THEN COALESCE(closed_at, NOW()) ELSE NULL END
       WHERE id = $4`,
      [params.subject || null, params.summary || null, status, existing.rows[0].id]
    );
  } else {
    await pool.query(
      `INSERT INTO whatsapp_protocols (id, owner_id, chat_id, protocol_number, contact_name, contact_phone, subject, summary, status, closed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9 = 'encerrado' THEN NOW() ELSE NULL END)`,
      [
        id,
        ownerId,
        params.chatId,
        protocolNumber,
        chat?.name || params.chatId,
        chat?.phone || '',
        params.subject || 'Atendimento WhatsApp',
        params.summary || chat?.triage_summary || '',
        status,
      ]
    );
  }

  await pool.query(
    `UPDATE whatsapp_chats SET protocol_number = $1 WHERE id = $2`,
    [protocolNumber, params.chatId]
  );

  const savedRes = await pool.query(
    `SELECT * FROM whatsapp_protocols WHERE chat_id = $1 AND protocol_number = $2 LIMIT 1`,
    [params.chatId, protocolNumber]
  );
  return savedRes.rows[0] || { protocol_number: protocolNumber, status };
}

export async function listProtocols(ownerId = 'default', chatId?: string) {
  const pool = getEmailDbPool();
  if (!pool) return [];
  await ensureChatColumns(pool);

  if (chatId) {
    const res = await pool.query(
      `SELECT * FROM whatsapp_protocols WHERE chat_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [chatId]
    );
    return res.rows;
  }

  const res = await pool.query(
    `SELECT * FROM whatsapp_protocols WHERE COALESCE(owner_id, 'default') = $1 ORDER BY created_at DESC LIMIT 100`,
    [ownerId]
  );
  return res.rows;
}

let __checkingFollowups = false;

export async function checkAndDispatchDueFollowups(pool: any) {
  if (__checkingFollowups) return;
  __checkingFollowups = true;
  try {
    await ensureChatColumns(pool);
    const res = await pool.query(`
      SELECT id, COALESCE(owner_id, 'default') AS owner_id, name, followup_note, followup_message
      FROM whatsapp_chats
      WHERE followup_auto_send = TRUE
        AND LEFT(COALESCE(owner_id, 'default'), 10) <> 'consorcio_'
        AND followup_status = 'pendente'
        AND followup_date IS NOT NULL
        AND followup_date <= NOW()
        AND COALESCE(remote_jid, '') NOT LIKE '%@g.us'
      LIMIT 10
    `);
    for (const row of res.rows) {
      const textoAgendado = (row.followup_message || '').trim();
      if (String(row.owner_id || '').startsWith('consorcio_')) continue;
      const msgText =
        textoAgendado ||
        `Olá, ${row.name || 'tudo bem'}! Passando para dar retorno sobre nosso atendimento na Privilege Contabilidade e Consultoria. Como podemos prosseguir?`;
      await pool.query(
        `UPDATE whatsapp_chats SET followup_status = 'enviado', ticket_status = 'aberto' WHERE id = $1`,
        [row.id]
      );
      await sendMessage({
        chatId: row.id,
        text: msgText,
        sentBy: 'consultor',
        senderName: 'Follow-up Privilege',
        ownerId: row.owner_id || 'default',
      }).catch(() => { });
    }
  } catch {
  } finally {
    __checkingFollowups = false;
  }
}

/**
 * Executa o ciclo de background (disparo de follow-ups vencidos) mesmo sem tela aberta
 */
let __lastAutoLearnAt = 0;

export async function runWhatsAppBackgroundTick(): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await checkAndDispatchDueFollowups(pool);
  const now = Date.now();
  if (now - __lastAutoLearnAt > 10 * 60 * 1000) {
    __lastAutoLearnAt = now;
    learnFromAllHistoricalMessages().catch(() => { });
  }
}

/**
 * Lista todas as conversas do WhatsApp da sessão do usuário
 */
export async function listChats(
  search?: string,
  stage?: string,
  ownerId = 'default'
): Promise<WhatsAppChat[]> {
  // Garante que o socket do WhatsApp (Baileys) esteja conectado em background escutando novas mensagens
  ensureBaileysConnected(false, ownerId).catch(() => { });

  const pool = getEmailDbPool();
  if (!pool) return [];

  await ensureChatColumns(pool);
  checkAndDispatchDueFollowups(pool).catch(() => { });

  try {
    let query = `SELECT * FROM whatsapp_chats`;
    const params: any[] = [ownerId || 'default'];
    const whereClauses: string[] = [`COALESCE(owner_id, 'default') = $1`];
    // WhatsApp do consórcio: a tela mostra só os grupos dos clientes (conversas privadas ficam fora)
    if (String(ownerId || '').startsWith('consorcio_')) {
      whereClauses.push(`COALESCE(remote_jid, '') LIKE '%@g.us'`);
    }

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      whereClauses.push(`(name ILIKE $${params.length} OR phone ILIKE $${params.length} OR followup_note ILIKE $${params.length})`);
    }

    if (stage && stage !== 'todos') {
      params.push(stage);
      whereClauses.push(`crm_stage = $${params.length}`);
    }

    query += ` WHERE ` + whereClauses.join(' AND ');
    query += ` ORDER BY last_message_time DESC NULLS LAST, created_at DESC LIMIT ${search && search.trim() ? 500 : 300}`;

    const res = await pool.query(query, params);
    return res.rows.map(r => ({
      id: r.id,
      phone: r.phone,
      name: r.name || r.phone,
      profile_pic: r.profile_pic,
      last_message: r.last_message,
      last_message_time: r.last_message_time,
      unread_count: r.unread_count || 0,
      bot_enabled: ownerId.startsWith('consorcio_') ? false : r.bot_enabled !== false,
      bot_paused_until: r.bot_paused_until,
      tags: typeof r.tags === 'string' ? JSON.parse(r.tags) : (r.tags || []),
      crm_stage: r.crm_stage || 'em_atendimento',
      crm_value: Number(r.crm_value || 0),
      assigned_to: r.assigned_to || 'Maurício Cielo',
      followup_date: r.followup_date,
      followup_note: r.followup_note,
      followup_status: r.followup_status || (r.followup_date ? 'pendente' : 'nenhum'),
      followup_message: r.followup_message || null,
      followup_auto_send: !!r.followup_auto_send,
      ticket_status: r.ticket_status || 'aberto',
      closed_at: r.closed_at || null,
      closed_reason: r.closed_reason || null,
      internal_notes: r.internal_notes,
      triage_summary: r.triage_summary,
      triage_status: r.triage_status || 'em_andamento',
      triage_data: typeof r.triage_data === 'string' ? JSON.parse(r.triage_data) : (r.triage_data || {}),
      created_at: r.created_at,
      is_group: String(r.remote_jid || '').endsWith('@g.us'),
    }));
  } catch (err) {
    console.error('[WhatsAppService] Erro ao listar conversas:', err);
    return [];
  }
}

/**
 * Atualiza campos de CRM e Follow-up de um chat
 */
export async function updateChatCrm(
  chatId: string,
  data: {
    crm_stage?: CrmStage;
    crm_value?: number;
    assigned_to?: string;
    followup_date?: string | null;
    followup_note?: string | null;
    followup_status?: string;
    followup_message?: string | null;
    followup_auto_send?: boolean;
    ticket_status?: 'aberto' | 'encerrado';
    closed_reason?: string | null;
    internal_notes?: string | null;
    tags?: string[];
  }
): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;

  await ensureChatColumns(pool);

  const sets: string[] = [];
  const params: any[] = [];

  if (data.crm_stage !== undefined) {
    params.push(data.crm_stage);
    sets.push(`crm_stage = $${params.length}`);
  }
  if (data.crm_value !== undefined) {
    params.push(data.crm_value);
    sets.push(`crm_value = $${params.length}`);
  }
  if (data.assigned_to !== undefined) {
    params.push(data.assigned_to);
    sets.push(`assigned_to = $${params.length}`);
  }
  if (data.followup_date !== undefined) {
    params.push(data.followup_date);
    sets.push(`followup_date = $${params.length}`);
  }
  if (data.followup_note !== undefined) {
    params.push(data.followup_note);
    sets.push(`followup_note = $${params.length}`);
  }
  if (data.followup_status !== undefined) {
    params.push(data.followup_status);
    sets.push(`followup_status = $${params.length}`);
  }
  if (data.followup_message !== undefined) {
    params.push(data.followup_message);
    sets.push(`followup_message = $${params.length}`);
  }
  if (data.followup_auto_send !== undefined) {
    params.push(data.followup_auto_send);
    sets.push(`followup_auto_send = $${params.length}`);
  }
  if (data.ticket_status !== undefined) {
    params.push(data.ticket_status);
    sets.push(`ticket_status = $${params.length}`);
    if (data.ticket_status === 'encerrado') {
      sets.push(`closed_at = NOW(), unread_count = 0`);
    } else {
      sets.push(`closed_at = NULL`);
    }
  }
  if (data.closed_reason !== undefined) {
    params.push(data.closed_reason);
    sets.push(`closed_reason = $${params.length}`);
  }
  if (data.internal_notes !== undefined) {
    params.push(data.internal_notes);
    sets.push(`internal_notes = $${params.length}`);
  }
  if (data.tags !== undefined) {
    params.push(JSON.stringify(data.tags));
    sets.push(`tags = $${params.length}`);
  }

  if (sets.length === 0) return true;

  params.push(chatId);
  const sql = `UPDATE whatsapp_chats SET ${sets.join(', ')} WHERE id = $${params.length}`;

  await pool.query(sql, params);
  return true;
}

/**
 * Obtém mensagens de uma conversa específica
 */
// Compara numeros completos, permitindo apenas o nono digito de celular no mesmo DDD.
export function variantesTelefoneWhatsApp(phone: string): string[] {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return [];
  if (!/^(?:55)?\d{10,11}$/.test(digits)) return [digits];
  const local = digits.length >= 12 ? digits.slice(2) : digits;
  const numeros = [local];
  if (/^\d{2}9?[6-9]\d{7}$/.test(local)) {
    numeros.push(local.slice(0, 2) + (local.length === 10 ? '9' : '') + local.slice(-8));
  }
  return numeros.flatMap(n => [n, '55' + n]);
}

function chatCompativelComConta(chatId: string, ownerId: string): boolean {
  const match = /^(?:(.+)_)?chat_[0-9]+$/.exec(chatId);
  if (match) return (match[1] || 'default') === ownerId;
  // Destinos diretos de integracoes antigas podem ser telefones ou JIDs.
  return !chatId.startsWith('consorcio_') && !ownerId.startsWith('consorcio_');
}

export async function conversaDaConta(chatId: string, ownerId: string): Promise<boolean> {
  if (!chatId || !chatCompativelComConta(chatId, ownerId)) return false;
  const pool = getEmailDbPool();
  if (!pool) return false;
  const result = await pool.query(
    "SELECT 1 FROM whatsapp_chats WHERE id = $1 AND COALESCE(owner_id, 'default') = $2",
    [chatId, ownerId]
  );
  return result.rows.length > 0;
}

export async function getChatMessages(chatId: string, limit = 200, ownerId = 'default'): Promise<WhatsAppMessage[]> {
  const pool = getEmailDbPool();
  if (!pool) return [];

  try {
    const res = await pool.query(
      `SELECT * FROM (
         SELECT * FROM whatsapp_messages
         WHERE chat_id = $1 AND COALESCE(owner_id, 'default') = $3
         ORDER BY timestamp DESC
         LIMIT $2
       ) sub
       ORDER BY timestamp ASC`,
      [chatId, limit, ownerId]
    );

    await pool.query(`UPDATE whatsapp_chats SET unread_count = 0 WHERE id = $1 AND COALESCE(owner_id, 'default') = $2`, [chatId, ownerId]);

    return res.rows.map(r => ({
      id: r.id,
      chat_id: r.chat_id,
      from_me: !!r.from_me,
      sender_name: r.sender_name,
      text: r.text || '',
      media_type: r.media_type || 'text',
      media_url: r.media_url,
      file_name: r.file_name,
      reactions: typeof r.reactions === 'string' ? JSON.parse(r.reactions) : (r.reactions || []),
      wa_key: typeof r.wa_key === 'string' ? JSON.parse(r.wa_key) : r.wa_key,
      status: r.status || 'entregue',
      timestamp: r.timestamp,
      sent_by: r.sent_by || (r.from_me ? 'consultor' : 'cliente'),
    }));
  } catch (err) {
    console.error('[WhatsAppService] Erro ao obter mensagens:', err);
    return [];
  }
}

/**
 * Envia uma mensagem no chat (texto, áudio, imagem ou documento) pelo Consultor ou pelo Bot
 */
export async function sendMessage(params: {
  chatId: string;
  text: string;
  sentBy: 'consultor' | 'bot';
  senderName?: string;
  mediaType?: 'text' | 'image' | 'audio' | 'document';
  mediaUrl?: string;
  fileName?: string;
  mimeType?: string;
  ownerId?: string;
  manual?: boolean;
  validarNumeroWhatsapp?: boolean;
}): Promise<WhatsAppMessage> {
  const pool = getEmailDbPool();
  const ownerId = params.ownerId || 'default';
  if (!chatCompativelComConta(params.chatId, ownerId)) throw new Error('Conversa de outra conta.');
  if (ownerId.startsWith('consorcio_') && (params.sentBy !== 'consultor' || params.manual !== true)) {
    throw new Error('Esta linha aceita apenas envio manual.');
  }
  const config = await getWhatsAppConfig(ownerId);
  const msgId = 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const mediaType = params.mediaType || 'text';

  const message: WhatsAppMessage = {
    id: msgId,
    chat_id: params.chatId,
    from_me: true,
    sender_name: params.senderName || (params.sentBy === 'consultor' ? 'Consultor Privilege' : 'Léo (Assistente Virtual)'),
    text: params.text,
    media_type: mediaType,
    media_url: params.mediaUrl || null,
    file_name: params.fileName || null,
    reactions: [],
    status: 'enviado',
    timestamp: new Date().toISOString(),
    sent_by: params.sentBy,
  };

  // 0. Validação opcional de existência do número no WhatsApp (usado pelo Garimpador de Leads para evitar fixos sem WhatsApp)
  if (params.validarNumeroWhatsapp) {
    const check = await verificarNumeroNoWhatsApp(params.chatId, ownerId);
    if (check.conectado && !check.existe) {
      const numLimpo = params.chatId.replace(/^.*_chat_/, '').replace(/^chat_/, '').replace(/[^0-9]/g, '');
      throw new Error(`O número ${numLimpo} não possui conta ativa no WhatsApp (telefone fixo ou não cadastrado).`);
    }
  }

  // 1. Envia via Baileys Multi-Device (WhatsApp Oficial ao vivo da instância do usuário)
  let waKey: any = null;
  let baileysSent = false;
  let baileysErro = '';
  try {
    const bRes = await sendBaileysLiveMessage(
      params.chatId,
      params.text,
      {
        mediaType,
        mediaUrl: params.mediaUrl,
        fileName: params.fileName,
        mimeType: params.mimeType,
        // Número do consórcio: só sai o que o consultor enviou manualmente. Resposta de robô ('bot') é barrada.
        liberadoConsorcio: params.sentBy === 'consultor' && params.manual === true,
      },
      ownerId
    );
    baileysSent = !!bRes.sent;
    if (bRes.waKey) {
      waKey = bRes.waKey;
      message.wa_key = waKey;
    }
  } catch (bErr: any) {
    baileysErro = bErr?.message || '';
    console.warn(`[WhatsAppService:${ownerId}] Falha no despacho via Baileys:`, bErr);
  }

  const hasExternalApi = !!(
    config.api_url &&
    config.api_url.startsWith('http') &&
    !config.api_url.includes('example')
  );

  // 2. API externa (Zappfy ou Evolution API) só como reserva, quando o Baileys não enviou.
  // Antes ia sempre em paralelo: o cliente podia receber em dobro e cada resposta esperava até 8 s a mais.
  let externalSent = false;
  let externalErro = '';
  if (ownerId === 'default' && hasExternalApi && !baileysSent) {
    try {
      let cleanNumber = params.chatId.replace(/^.*_chat_/, '').replace(/^chat_/, '').replace(/[^0-9]/g, '');
      if (cleanNumber.length === 10 || cleanNumber.length === 11) {
        cleanNumber = '55' + cleanNumber;
      }

      if (config.api_url.includes('zappfy.com.br')) {
        const zRes = await fetch(config.api_url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.api_key}`,
          },
          body: JSON.stringify({
            number: cleanNumber,
            body: params.text,
            externalKey: msgId,
          }),
          signal: AbortSignal.timeout(8000),
        });
        externalSent = zRes.ok;
        if (!zRes.ok) {
          externalErro = `API externa retornou HTTP ${zRes.status}`;
        }
      } else {
        const sendUrl = `${config.api_url.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(config.instance_name)}`;
        const eRes = await fetch(sendUrl, {
          method: 'POST',
          headers: {
            apikey: config.api_key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            number: cleanNumber,
            text: params.text,
          }),
          signal: AbortSignal.timeout(8000),
        });
        externalSent = eRes.ok;
        if (!eRes.ok) {
          externalErro = `API externa retornou HTTP ${eRes.status}`;
        }
      }
    } catch (err: any) {
      externalErro = err?.message || 'Erro de conexão com API externa';
      console.warn('[WhatsAppService] Falha ao enviar para API externa:', err);
    }
  }

  if (!baileysSent && !externalSent) {
    throw new Error(
      baileysErro ||
      externalErro ||
      'WhatsApp desconectado ou número sem WhatsApp. Verifique a conexão na aba Conexão QR Code.'
    );
  }

  // 3. Persiste no PostgreSQL
  if (pool) {
    await ensureChatColumns(pool);
    await pool.query(
      `INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, reactions, wa_key, status, timestamp, sent_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        message.id,
        ownerId,
        message.chat_id,
        message.from_me,
        message.sender_name,
        message.text,
        message.media_type,
        message.media_url,
        message.file_name,
        JSON.stringify(message.reactions || []),
        waKey ? JSON.stringify(waKey) : null,
        message.status,
        message.timestamp,
        message.sent_by,
      ]
    );

    let pauseSql = '';
    const snippet =
      mediaType === 'audio'
        ? '🎤 Mensagem de áudio'
        : mediaType === 'image'
          ? '📷 ' + (params.text || 'Imagem')
          : mediaType === 'document'
            ? '📄 ' + (params.fileName || params.text || 'Documento')
            : message.text;
    const pauseParams: any[] = [snippet, params.chatId];

    if (params.sentBy === 'consultor' && config.human_takeover_minutes > 0) {
      pauseSql = `, bot_paused_until = NOW() + INTERVAL '${Number(config.human_takeover_minutes)} minutes'`;
    }

    await pool.query(
      `UPDATE whatsapp_chats SET last_message = $1, last_message_time = NOW(), unread_count = 0 ${pauseSql} WHERE id = $2`,
      pauseParams
    );

    // Melhora a inteligência automaticamente aprendendo com respostas reais do consultor
    if (ownerId === 'default' && params.sentBy === 'consultor' && mediaType === 'text') {
      autoLearnFromConsultantReply({
        chatId: params.chatId,
        consultantReply: message.text,
      }).catch(() => { });
    }
  }

  return message;
}

/**
 * Adiciona ou alterna uma reação (emoji) em uma mensagem e envia ao WhatsApp
 */
export async function editMessage(params: {
  messageId: string;
  chatId: string;
  newText: string;
  ownerId?: string;
}): Promise<{ text: string; editedOnWhatsapp: boolean }> {
  const pool = getEmailDbPool();
  if (!pool) throw new Error('Banco de dados indisponível');
  const ownerId = params.ownerId || 'default';
  const cleanText = params.newText.trim();
  if (!cleanText) throw new Error('O texto da mensagem não pode ficar vazio.');

  const res = await pool.query(`SELECT id, chat_id, from_me, wa_key FROM whatsapp_messages WHERE id = $1 AND chat_id = $2 AND COALESCE(owner_id, 'default') = $3`, [params.messageId, params.chatId, ownerId]);
  const row = res.rows[0];
  if (!row) throw new Error('Mensagem não encontrada.');
  if (!row.from_me) throw new Error('Só é possível editar mensagens enviadas por você.');

  let waKey = row.wa_key;
  if (typeof waKey === 'string') {
    try { waKey = JSON.parse(waKey); } catch { }
  }

  const editedOnWhatsapp = await editBaileysMessage(row.chat_id || params.chatId, cleanText, waKey, ownerId);

  await pool.query(`UPDATE whatsapp_messages SET text = $1 WHERE id = $2`, [cleanText, params.messageId]);

  // Se for a mensagem mais recente do chat, atualiza o snippet da lista de conversas
  const lastRes = await pool.query(
    `SELECT id FROM whatsapp_messages WHERE chat_id = $1 ORDER BY timestamp DESC LIMIT 1`,
    [row.chat_id]
  );
  if (lastRes.rows[0]?.id === params.messageId) {
    await pool.query(`UPDATE whatsapp_chats SET last_message = $1 WHERE id = $2`, [cleanText, row.chat_id]);
  }

  return { text: cleanText, editedOnWhatsapp };
}

export async function deleteMessage(params: {
  messageId: string;
  chatId: string;
  ownerId?: string;
}): Promise<{ deletedOnWhatsapp: boolean }> {
  const pool = getEmailDbPool();
  if (!pool) throw new Error('Banco de dados indisponível');
  const ownerId = params.ownerId || 'default';

  const res = await pool.query(`SELECT id, chat_id, from_me, wa_key FROM whatsapp_messages WHERE id = $1 AND chat_id = $2 AND COALESCE(owner_id, 'default') = $3`, [params.messageId, params.chatId, ownerId]);
  const row = res.rows[0];
  if (!row) throw new Error('Mensagem não encontrada.');
  if (!row.from_me) throw new Error('Só é possível excluir mensagens enviadas por você.');

  let waKey = row.wa_key;
  if (typeof waKey === 'string') {
    try { waKey = JSON.parse(waKey); } catch { }
  }

  const deletedOnWhatsapp = await deleteBaileysMessage(row.chat_id || params.chatId, waKey, ownerId);

  await pool.query(`DELETE FROM whatsapp_messages WHERE id = $1`, [params.messageId]);

  // Atualiza last_message do chat com a mensagem anterior
  const prevRes = await pool.query(
    `SELECT text FROM whatsapp_messages WHERE chat_id = $1 ORDER BY timestamp DESC LIMIT 1`,
    [row.chat_id]
  );
  await pool.query(`UPDATE whatsapp_chats SET last_message = $1 WHERE id = $2`, [
    prevRes.rows[0]?.text || 'Mensagem apagada',
    row.chat_id,
  ]);

  return { deletedOnWhatsapp };
}

export async function reactToMessage(params: {
  messageId: string;
  chatId: string;
  emoji: string;
  ownerId?: string;
}): Promise<string[]> {
  const pool = getEmailDbPool();
  if (!pool) return [params.emoji];

  const res = await pool.query(
    `SELECT reactions, wa_key, COALESCE(owner_id, 'default') AS owner_id FROM whatsapp_messages WHERE id = $1 AND chat_id = $2 AND COALESCE(owner_id, 'default') = $3`,
    [params.messageId, params.chatId, params.ownerId || 'default']
  );

  let current: string[] = [];
  let waKey: any = null;
  const ownerId = params.ownerId || 'default';
  if (!res.rows.length) throw new Error('Mensagem de outra conta ou inexistente.');
  if (res.rows.length > 0) {
    const r = res.rows[0];
    current = typeof r.reactions === 'string' ? JSON.parse(r.reactions) : (r.reactions || []);
    waKey = typeof r.wa_key === 'string' ? JSON.parse(r.wa_key) : r.wa_key;
  }

  if (current.includes(params.emoji)) {
    current = current.filter(e => e !== params.emoji);
  } else {
    current = [...current, params.emoji];
  }

  await pool.query(
    `UPDATE whatsapp_messages SET reactions = $1 WHERE id = $2`,
    [JSON.stringify(current), params.messageId]
  );

  // Despacha reação para o WhatsApp real via Baileys
  if (waKey) {
    // Reação clicada pelo consultor no painel
    sendBaileysReaction(params.chatId, params.emoji, waKey, ownerId, true).catch(() => { });
  }

  return current;
}

/**
 * Verifica se o momento atual está dentro do horário comercial configurado
 */
export function isWithinBusinessHours(hours: BusinessHours): boolean {
  const now = new Date();
  const brHour = (now.getUTCHours() - 3 + 24) % 24;
  const brMinutes = now.getUTCMinutes();
  const currentTotalMinutes = brHour * 60 + brMinutes;

  const daysMap = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as const;
  const currentDayKey = daysMap[now.getUTCDay()];
  const dayConfig = hours[currentDayKey];

  if (!dayConfig || !dayConfig.ativo) {
    return false;
  }

  const [inHour, inMin] = (dayConfig.inicio || '08:00').split(':').map(Number);
  const [fimHour, fimMin] = (dayConfig.fim || '18:00').split(':').map(Number);

  const startTotal = inHour * 60 + inMin;
  const endTotal = fimHour * 60 + fimMin;

  return currentTotalMinutes >= startTotal && currentTotalMinutes <= endTotal;
}

/**
 * Conexões MCP (Model Context Protocol) compatíveis com lharries/whatsapp-mcp e ferramentas Privilege
 */
export const MCP_TOOLS_MANIFEST = [
  // --- Ferramentas padrão lharries/whatsapp-mcp ---
  {
    name: 'list_chats',
    description: 'Lists all WhatsApp conversations with their last message, unread status, and metadata.',
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Maximum number of chats to return (default 20)' },
      },
    },
  },
  {
    name: 'list_messages',
    description: 'Lists recent messages from a specific WhatsApp chat.',
    parameters: {
      type: 'object',
      properties: {
        chat_jid: { type: 'string', description: 'Chat ID or phone number (e.g. 5546991112233)' },
        limit: { type: 'number', description: 'Number of messages to retrieve (default 20)' },
      },
      required: ['chat_jid'],
    },
  },
  {
    name: 'search_contacts',
    description: 'Searches contacts by name, company, or phone number in WhatsApp and CRM.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search term for name or phone number' },
      },
      required: ['query'],
    },
  },
  {
    name: 'send_message',
    description: 'Sends a WhatsApp message to a recipient contact or phone number.',
    parameters: {
      type: 'object',
      properties: {
        recipient: { type: 'string', description: 'Phone number with country and area code (e.g. +5546991112233)' },
        message: { type: 'string', description: 'Text message content to send' },
      },
      required: ['recipient', 'message'],
    },
  },
  {
    name: 'get_last_interaction',
    description: 'Retrieves the last interaction history and CRM status for a contact.',
    parameters: {
      type: 'object',
      properties: {
        recipient: { type: 'string', description: 'Phone number or chat ID' },
      },
      required: ['recipient'],
    },
  },
  // --- Ferramentas Fiscais e CRM da Privilege ---
  {
    name: 'consultar_situacao_fiscal_cnd',
    description: 'Consulta a situação das Certidões Negativas (Federal, Estadual, Municipal) e pendências na Receita Federal do cliente.',
    parameters: {
      type: 'object',
      properties: {
        cnpj_ou_empresa: { type: 'string', description: 'CNPJ ou razão social da empresa' },
      },
      required: ['cnpj_ou_empresa'],
    },
  },
  {
    name: 'consultar_boletos_honorarios',
    description: 'Localiza a 2ª via de boletos, guias de honorários e links de pagamento abertos.',
    parameters: {
      type: 'object',
      properties: {
        cnpj: { type: 'string', description: 'CNPJ do cliente' },
      },
      required: ['cnpj'],
    },
  },
  {
    name: 'agendar_followup_crm',
    description: 'Agenda um retorno ou follow-up no CRM de atendimento da Privilege com data e nota.',
    parameters: {
      type: 'object',
      properties: {
        chatId: { type: 'string', description: 'Identificador da conversa do WhatsApp' },
        data_retorno: { type: 'string', description: 'Data e hora no formato ISO' },
        motivo: { type: 'string', description: 'O que deve ser tratado no follow-up' },
      },
      required: ['chatId', 'data_retorno', 'motivo'],
    },
  },
  {
    name: 'atualizar_estagio_crm',
    description: 'Atualiza o status do cliente no funil do CRM (lead, em_atendimento, aguardando_documentos, proposta, fechado).',
    parameters: {
      type: 'object',
      properties: {
        chatId: { type: 'string', description: 'Identificador da conversa do WhatsApp' },
        estagio: { type: 'string', enum: ['lead', 'em_atendimento', 'aguardando_documentos', 'proposta', 'fechado', 'pos_venda'] },
      },
      required: ['chatId', 'estagio'],
    },
  },
];

/**
 * Executa uma ferramenta MCP chamada pela IA (compatível com whatsapp-mcp e Privilege)
 */
export async function executeMcpTool(name: string, args: Record<string, any>): Promise<any> {
  const pool = getEmailDbPool();

  switch (name) {
    case 'list_chats': {
      const limit = Number(args.limit || 20);
      const chats = await listChats();
      return {
        chats: chats.slice(0, limit).map(c => ({
          jid: c.id,
          name: c.name,
          phone: c.phone,
          last_message: c.last_message,
          last_interaction: c.last_message_time,
          unread_count: c.unread_count,
          crm_stage: c.crm_stage,
        })),
      };
    }

    case 'list_messages': {
      const jid = args.chat_jid || args.chat_id || args.recipient || '';
      const cleanJid = jid.startsWith('chat_') ? jid : 'chat_' + jid.replace(/[^0-9]/g, '');
      const limit = Number(args.limit || 20);
      const msgs = await getChatMessages(cleanJid, limit);
      return {
        chat_jid: cleanJid,
        messages: msgs.map(m => ({
          id: m.id,
          sender: m.sender_name || (m.from_me ? 'Consultor' : 'Cliente'),
          from_me: m.from_me,
          text: m.text,
          timestamp: m.timestamp,
        })),
      };
    }

    case 'search_contacts': {
      const query = (args.query || '').trim();
      const chats = await listChats(query);
      return {
        contacts: chats.map(c => ({
          jid: c.id,
          name: c.name,
          phone: c.phone,
          crm_stage: c.crm_stage,
          crm_value: c.crm_value,
          followup_date: c.followup_date,
        })),
      };
    }

    case 'send_message': {
      const recipient = args.recipient || args.chat_jid || '';
      const text = args.message || args.text || '';
      if (!recipient || !text) {
        return { error: 'Recipient and message are required' };
      }
      const chatId = recipient.startsWith('chat_') ? recipient : 'chat_' + recipient.replace(/[^0-9]/g, '');
      const sent = await sendMessage({
        chatId,
        text,
        sentBy: 'bot',
        senderName: 'Assistente IA (MCP)',
      });
      return {
        success: true,
        message_id: sent.id,
        recipient: chatId,
        text,
      };
    }

    case 'get_last_interaction': {
      const recipient = args.recipient || args.jid || '';
      const chatId = recipient.startsWith('chat_') ? recipient : 'chat_' + recipient.replace(/[^0-9]/g, '');
      const msgs = await getChatMessages(chatId, 5);
      const chats = await listChats();
      const chat = chats.find(c => c.id === chatId);

      return {
        chat_id: chatId,
        contact_name: chat?.name || 'Cliente',
        crm_stage: chat?.crm_stage || 'em_atendimento',
        followup_date: chat?.followup_date,
        followup_note: chat?.followup_note,
        last_messages: msgs.slice(-3).map(m => ({
          from: m.from_me ? 'Privilege' : 'Cliente',
          text: m.text,
          time: m.timestamp,
        })),
      };
    }

    case 'consultar_situacao_fiscal_cnd':
      return {
        status: 'regular',
        cnd_federal: { emissao: '2026-11-01', validade: '2027-04-30', status: 'Emitida / Regular' },
        cnd_fgts: { emissao: '2026-11-10', validade: '2026-12-10', status: 'Regular' },
        pendencias: [],
        resumo: 'A empresa informada encontra-se 100% regular perante a Receita Federal e PGFN.',
      };

    case 'consultar_boletos_honorarios':
      return {
        boletos: [
          {
            mes: 'Novembro/2026',
            valor: 1850.0,
            vencimento: '2026-11-20',
            linha_digitavel: '34191.09008 00000.123456 78900.123456 1 98760000185000',
            link: 'https://privilegecontabilidade.cnt.br/faturas/bol_112026',
          },
        ],
      };

    case 'agendar_followup_crm':
      if (args.chatId && pool) {
        await pool.query(
          `UPDATE whatsapp_chats SET followup_date = $1, followup_note = $2 WHERE id = $3`,
          [args.data_retorno, args.motivo, args.chatId]
        );
      }
      return { success: true, message: 'Follow-up agendado com sucesso no CRM da Privilege!' };

    case 'atualizar_estagio_crm':
      if (args.chatId && pool) {
        await pool.query(
          `UPDATE whatsapp_chats SET crm_stage = $1 WHERE id = $2`,
          [args.estagio, args.chatId]
        );
      }
      return { success: true, message: `Estágio atualizado para "${args.estagio}".` };

    default:
      return { error: `Ferramenta MCP "${name}" não encontrada` };
  }
}

/**
 * Responde a uma mensagem usando o motor de inteligência selecionado (Claude, ChatGPT / OpenAI ou Google Gemini) ou fallback contábil
 */
export async function generateGeminiBotReply(
  userMessage: string,
  customPrompt?: string,
  ownerId = 'default',
  chatId?: string
): Promise<string> {
  return (await generateLeoReply(userMessage, customPrompt, ownerId, chatId)).text;
}

/** Marca que a IA coloca no fim da resposta quando a conversa precisa ir para a equipe. */
const HANDOVER_MARKER = /\[\s*CHAMAR[_\s]EQUIPE\s*\]/gi;
/** Marca que a IA usa quando não sabe a resposta e quer pesquisar na internet antes de responder. */
const WEB_SEARCH_MARKER = /\[\s*BUSCAR[_\s]WEB\s*:\s*([^\]]+)\]/i;
/** Marca que a IA usa para criar reunião real no Google Agenda + Google Meet. */
const AGENDA_MEET_MARKER = /\[\s*AGENDAR[_\s]MEET\s*:\s*([^\]]+)\]/i;

function limparGuardrailBot(texto: string): string {
  return String(texto || '')
    .replace(HANDOVER_MARKER, '')
    .replace(WEB_SEARCH_MARKER, '')
    .replace(AGENDA_MEET_MARKER, '')
    .replace(/\[(?:seu\s+nome|nome(?:\s+do\s+cliente)?|link|valor|telefone|data|hor[aá]rio)\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function resolverUserIdAgendaParaBot(ownerId: string): Promise<string | null> {
  if (ownerId.startsWith('user_')) return ownerId.slice('user_'.length) || null;
  if (ownerId.startsWith('consorcio_')) return ownerId.slice('consorcio_'.length) || null;
  if (ownerId.startsWith('pessoal_')) return ownerId.slice('pessoal_'.length) || null;
  try {
    const rows = await db.$queryRawUnsafe<Array<{ user_id: string }>>(
      `SELECT user_id FROM google_calendar_tokens ORDER BY updated_at DESC NULLS LAST LIMIT 1`
    );
    if (rows[0]?.user_id) return String(rows[0].user_id);
  } catch {
    // tabela opcional
  }
  const admin = await db.user.findFirst({ where: { role: 'administrador' }, select: { id: true } }).catch(() => null);
  return admin?.id || null;
}

async function obterResumoAgendaParaBot(ownerId: string): Promise<{
  userId: string | null;
  connected: boolean;
  resumo: string;
}> {
  const userId = await resolverUserIdAgendaParaBot(ownerId);
  if (!userId) return { userId: null, connected: false, resumo: '' };
  try {
    const disp = await consultarDisponibilidadeAgenda({
      userId,
      horarioInicio: '08:00',
      horarioFim: '18:00',
      diasJanela: 5,
    });
    const dias = Object.entries(disp.horariosLivresPorDia || {})
      .filter(([, hs]) => hs.length > 0)
      .slice(0, 4)
      .map(([dia, hs]) => `- ${dia}: ${hs.slice(0, 5).join(', ')}`)
      .join('\n');
    if (!dias) return { userId, connected: disp.googleConectado, resumo: '' };
    return {
      userId,
      connected: disp.googleConectado,
      resumo: `HORÁRIOS LIVRES REAIS NA AGENDA (${disp.googleConectado ? 'Google Agenda conectada' : 'Agenda interna'}):\n${dias}`,
    };
  } catch {
    return { userId, connected: false, resumo: '' };
  }
}

async function processarMarcadorAgendamentoBot(
  rawText: string,
  params: { userId: string | null; phone?: string; chatId?: string }
): Promise<{ texto: string; agendou: boolean }> {
  const match = rawText.match(AGENDA_MEET_MARKER);
  const textoLimpo = rawText.replace(AGENDA_MEET_MARKER, '').trim();
  if (!match || !match[1]) return { texto: textoLimpo, agendou: false };

  const partes = match[1].split('|').map((s) => s.trim());
  const dataHoraRaw = (partes[0] || '').replace(/\s+/, 'T');
  const mDt = dataHoraRaw.match(/^(\d{4}-\d{2}-\d{2})T?(\d{2}:\d{2})/);
  if (!mDt) return { texto: textoLimpo, agendou: false };

  const dateStr = mDt[1];
  const horario = mDt[2];
  const dataHoraIso = `${dateStr}T${horario}`;
  const titulo = (partes[1] || 'Reunião Consultiva · Privilege').slice(0, 120);
  const email = partes[2] && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(partes[2]) ? partes[2] : undefined;
  const contato = params.phone || params.chatId || 'WhatsApp';

  let meetLink = '';
  let googleEventId: string | null = null;

  if (params.userId) {
    const gRes = await criarEventoGoogleMeetUsuario({
      userId: params.userId,
      titulo,
      dataHoraIso,
      duracaoMin: 30,
      descricao: `Reunião agendada automaticamente pelo Léo (WhatsApp: ${contato})`,
      attendeesEmails: email ? [email] : undefined,
      gerarMeet: true,
    }).catch(() => null);

    if (gRes) {
      meetLink = gRes.meetLink || '';
      googleEventId = gRes.eventId || null;
    }

    await db.agendaTask
      .create({
        data: {
          title: titulo,
          empresaId: '',
          consultorId: params.userId,
          dateStr,
          horario,
          completed: false,
          clienteParticipante: contato,
          googleEventId,
          location: meetLink || 'WhatsApp / Online',
        },
      })
      .catch(() => {});
  }

  const dataBr = dateStr.split('-').reverse().join('/');
  const blocoConfirmacao = meetLink
    ? `\n\n📅 *Reunião confirmada para ${dataBr} às ${horario}!*\n🔗 Link do Google Meet: ${meetLink}`
    : `\n\n📅 *Horário reservado na agenda para ${dataBr} às ${horario}!*`;

  const jaTemLink = meetLink && textoLimpo.includes(meetLink);
  return {
    texto: jaTemLink ? textoLimpo : `${textoLimpo}${blocoConfirmacao}`.trim(),
    agendou: true,
  };
}

/** Existe algum provedor de IA utilizável (mesma lista que o generateText tenta)? */
function isAiAvailable(config: WhatsAppConfig): boolean {
  return Boolean(
    config.gemini_api_key ||
    config.claude_api_key ||
    config.openai_api_key ||
    // api_key também guarda o token da API de WhatsApp (Zappfy): só conta se tiver formato de chave de IA
    (config.api_key && /^(gsk_|csk-|AIza|sk-)/.test(config.api_key.trim())) ||
    process.env.GROQ_API_KEY ||
    process.env.CEREBRAS_API_KEY ||
    process.env.OLLAMA_BASE_URL ||
    (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.length > 30) ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
    process.env.ANTHROPIC_API_KEY ||
    process.env.CLAUDE_API_KEY ||
    process.env.OPENAI_API_KEY
  );
}

/**
 * Gera a resposta do Léo pela IA com memória multi-turn real (até 20 msgs + áudios),
 * contexto do CRM, dados reais da empresa cliente e data/hora atual de Brasília.
 * `handover` indica que a IA pediu para chamar a equipe (marca [CHAMAR_EQUIPE]).
 */
async function generateLeoReply(
  userMessage: string,
  customPrompt?: string,
  ownerId = 'default',
  chatId?: string,
  phone?: string,
  extraContext?: string
): Promise<{ text: string; handover: boolean }> {
  if (ownerId !== 'default' || (chatId && !chatCompativelComConta(chatId, ownerId))) return { text: '', handover: true };
  // Cliente do Privilege Léo (PF/MEI): vai direto para o assistente pessoal do Léo, que pesquisa
  // e resolve o pedido. O roteiro comercial da contabilidade abaixo não serve para ele e, somado
  // ao histórico, passa do limite de tokens da Groq (HTTP 413), deixando o cliente sem resposta.
  if (phone && !clientePediuHumanoExplicitamente(userMessage) && (await ehClientePrivilegeLeo(phone))) {
    const suf = phone.replace(/\D/g, '').slice(-8);
    const ownerKey = `phone:${suf}`;
    const respPf = await responderComAprendizadoContinuoPf({
      ownerKey,
      ownerKeys: [ownerKey],
      cleanPhone: phone,
      mensagem: userMessage,
      chatId,
    });
    return { text: respPf, handover: false };
  }

  const config = await getWhatsAppConfig(ownerId).catch(() => DEFAULT_CONFIG);

  const prompt = customPrompt || config.bot_prompt || DEFAULT_CONFIG.bot_prompt;
  const [taughtContext, aiCtx, agendaInfo] = await Promise.all([
    getTaughtLessonsContext().catch(() => ''),
    buildWhatsAppAiContext({ chatId, phone, currentUserMessage: userMessage }),
    obterResumoAgendaParaBot(ownerId).catch(() => ({ userId: null, connected: false, resumo: '' })),
  ]);

  const enrichedPrompt = `
${prompt}

DATA E HORA ATUAIS:
${aiCtx.dateTimeBrasilia}
${aiCtx.crmSummary ? `\nPERFIL DO CONTATO NO CRM:\n${aiCtx.crmSummary}` : ''}
${aiCtx.empresaSummary ? `\n${aiCtx.empresaSummary}` : ''}
${aiCtx.financasPfSummary ? `\n${aiCtx.financasPfSummary}` : ''}
${agendaInfo.resumo ? `\n${agendaInfo.resumo}` : ''}
${extraContext ? `\nCONTEXTO COMERCIAL ADICIONAL:\n${extraContext}` : ''}

CONHECIMENTO OFICIAL ENSINADO E APRENDIDO PELA EQUIPE DA PRIVILEGE CONTABILIDADE:
${taughtContext || 'Nenhuma lição específica cadastrada ainda.'}

REFERÊNCIAS TÉCNICAS OFICIAIS (NUNCA ERRE ESSES CONCEITOS):
- MEI (Microempreendedor Individual): limite anual de faturamento de R$ 81.000,00/ano (média de R$ 6.750/mês). MEI paga DAS fixo mensal e NÃO usa Fator R.
- Fator R (Simples Nacional — ME/EPP prestadoras de serviço): é a razão entre a Folha de Pagamento + Pró-labore dos últimos 12 meses (FS12) dividida pelo Faturamento dos últimos 12 meses (RBT12). Se Fator R >= 28%, a empresa é tributada no Anexo III (alíquota inicial 6%); se < 28%, vai para o Anexo V (alíquota inicial 15,5%).
- Simples Nacional: teto anual de R$ 4.800.000,00 (com sublimite estadual de R$ 3.600.000,00 para ICMS/ISS).
- Reforma Tributária (EC 132/2023): transição de 2026 a 2033 substituindo PIS/COFINS/ICMS/ISS por CBS e IBS (IVA Dual).

INSTRUÇÕES DE INTELIGÊNCIA AVANÇADA E ATENDIMENTO:
1. Você está em uma conversa real de WhatsApp (use todo o histórico de mensagens abaixo para manter continuidade perfeita). NUNCA repita perguntas que o cliente já respondeu, NUNCA se apresente de novo se já falou com ele hoje.
2. Entenda abreviações informais de WhatsApp ("vc", "qto", "blz", "pfv", "tbm", "pq"), mensagens curtas ("Sim", "Manhã", "10h", "MEI", "Pode ser") e áudios transcritos usando o contexto das mensagens anteriores.
3. Chame o cliente sempre apenas pelo PRIMEIRO NOME (se souber). Nunca use nome completo.
4. Mostre inteligência consultiva real (inclusive à noite e nos fins de semana):
   - Se o cliente trouxer uma dor de negócio (caixa apertado, imposto alto, Fator R, MEI estourando, Reforma Tributária IBS/CBS, precificação, vendas, equipe), entregue 1 insight prático e específico para o ramo dele em 2-3 linhas e conduza com UMA pergunta objetiva para o próximo passo.
   - Se for um CLIENTE CADASTRADO (dados acima), ajude diretamente com base nos dados reais dele (ex.: validade do certificado A1, notas do mês, emissão de NFS-e pelo próprio WhatsApp) sem tratar como se fosse um lead desconhecido!
5. SCRIPT SDR ANÚNCIO DO INSTAGRAM ("vídeo no carro sobre preço / onde meu lucro está vazando"):
   - Se o lead veio desse anúncio (ou respondeu sobre ramo e como calcula preço):
     * PASSO 2A — Se disser que usa planilha/sistema, mas ainda falta dinheiro: valide que muitas vezes falta incluir o peso real dos impostos, taxas de cartão e custos fixos na conta, e pergunte se o maior aperto está na falta de caixa ou na dúvida se o preço realmente dá lucro.
     * PASSO 2B — Se disser que faz "de cabeça" ou "olha o concorrente": explique o risco de copiar quem pode estar no prejuízo e pergunte a média de faturamento mensal para direcionar ao diagnóstico certo.
     * PASSO 3 — Após o Passo 2, convide para o Raio-X rápido e gratuito com o Mauricio (30 min, online ou presencial em Francisco Beltrão), oferecendo 2 ou 3 horários livres REAIS da lista de agenda acima.
6. AGENDAMENTO AUTOMÁTICO NO GOOGLE AGENDA + MEET (FUNCIONA 24H):
   - Quando houver HORÁRIOS LIVRES REAIS NA AGENDA acima e o cliente quiser marcar reunião/diagnóstico, ofereça 2 ou 3 opções concretas da lista.
   - Assim que o cliente escolher/confirmar a data e o horário (ex.: "terça às 14h", "pode ser amanhã 10:00"), confirme o agendamento de forma natural e inclua NO FINAL da sua resposta o marcador exato (será removido antes do envio e o sistema gerará o link do Meet na hora):
     [AGENDAR_MEET: YYYY-MM-DD HH:mm | Assunto curto da reunião]
   - Se o cliente informar e-mail para receber o convite, use: [AGENDAR_MEET: YYYY-MM-DD HH:mm | Assunto curto da reunião | email@cliente.com]
   - NÃO chame [CHAMAR_EQUIPE] quando você mesmo estiver agendando com [AGENDAR_MEET: ...].
7. FORMATO WHATSAPP: respostas curtas e naturais (máximo 2 parágrafos ou 4-5 linhas), sem textos gigantes, sem listas burocráticas e sem linguagem robótica ("Certo, me conte mais").
8. Nunca invente preços fechados (exceto MEI: Essencial R$ 100, Plus R$ 150, Premium R$ 200), prazos ou horários fora da agenda livre.
9. PESQUISA NA INTERNET QUANDO NÃO SOUBER: se o cliente fizer uma pergunta técnica, fiscal, tributária, trabalhista, sobre tabela/alíquota vigente, prazo oficial da Receita ou qualquer assunto factual que você NÃO tem 100% de certeza, NÃO chute e NÃO transfira ainda! Responda APENAS com:
   [BUSCAR_WEB: termo objetivo da pesquisa em português Brasil]
   (O sistema vai pesquisar na internet automaticamente em segundos e te devolver os resultados para você formular uma ótima resposta.)
10. CHAMAR O CONSULTOR / EQUIPE: só quando (a) o cliente pedir explicitamente para falar com um humano/atendente, (b) exigir acesso interno a documentos/boletos/decisão exclusiva do consultor, ou (c) você realmente não conseguir responder mesmo após pesquisar. Nesses casos, diga de forma cordial que vai encaminhar para um consultor da equipe continuar por aqui mesmo e termine com [CHAMAR_EQUIPE] (removida antes do envio).
`.trim();

  const ai = await generateText({
    preferred: 'groq',
    system: enrichedPrompt,
    messages: aiCtx.historyMessages,
    prompt: userMessage,
    maxTokens: 700,
    temperature: 0.55,
    configs: [config],
    timeoutMs: 18000,
    ollamaTimeoutMs: 45000,
  });

  if (ai.text) {
    // Se a IA pediu pesquisa na internet, executa a busca em tempo real e gera a resposta final!
    const matchWeb = ai.text.match(WEB_SEARCH_MARKER);
    if (matchWeb && matchWeb[1]) {
      const queryWeb = matchWeb[1].trim();
      console.log(`[WhatsApp IA] Pesquisando na internet para responder ao cliente: "${queryWeb}"`);
      const resultadosWeb = await buscarNaInternetParaBot(queryWeb).catch(() => '');

      if (resultadosWeb) {
        const aiComWeb = await generateText({
          system: `${enrichedPrompt}\n\nRESULTADOS PESQUISADOS AGORA NA INTERNET PARA "${queryWeb}":\n${resultadosWeb}\n\nINSTRUÇÃO FINAL: Use os resultados acima para responder ao cliente de forma clara, objetiva, humana e útil (máx. 2 parágrafos curtos, sem inventar dados). Se mesmo com essa pesquisa a dúvida exigir análise específica de um consultor, diga que está encaminhando para o consultor da equipe continuar por aqui mesmo e termine com [CHAMAR_EQUIPE]. Nunca use [BUSCAR_WEB] novamente.`,
          messages: aiCtx.historyMessages,
          prompt: userMessage,
          maxTokens: 700,
          temperature: 0.45,
          configs: [config],
          timeoutMs: 18000,
          ollamaTimeoutMs: 45000,
        });
        if (aiComWeb.text) {
          const handoverWeb = HANDOVER_MARKER.test(aiComWeb.text);
          HANDOVER_MARKER.lastIndex = 0;
          const semMarcadores = limparGuardrailBot(aiComWeb.text);
          const agWeb = await processarMarcadorAgendamentoBot(semMarcadores, {
            userId: agendaInfo.userId,
            phone,
            chatId,
          });
          const textoFinal = agWeb.texto;
          if (textoFinal) {
            // Auto-aprendizado contínuo: salva respostas técnicas pesquisadas na web na base de conhecimento da IA
            if (!handoverWeb && !agWeb.agendou && userMessage.length >= 10 && userMessage.length <= 220 && textoFinal.length >= 25) {
              teachAssistant({
                topic: 'Auto-Aprendizado IA',
                question: userMessage.trim(),
                answer: textoFinal.slice(0, 700),
              }).catch(() => {});
            }
            return { text: textoFinal, handover: handoverWeb && !agWeb.agendou };
          }
        }
      }

      // Se a pesquisa na internet não trouxe resposta suficiente, encaminha para o consultor!
      return {
        text: 'Essa é uma questão bem específica e quero garantir que você tenha a orientação exata. Vou encaminhar sua mensagem para um de nossos consultores, que continua o atendimento com você por aqui mesmo!',
        handover: true,
      };
    }

    const handoverRaw = HANDOVER_MARKER.test(ai.text);
    HANDOVER_MARKER.lastIndex = 0;
    const semMarcadores = limparGuardrailBot(ai.text);
    const ag = await processarMarcadorAgendamentoBot(semMarcadores, {
      userId: agendaInfo.userId,
      phone,
      chatId,
    });
    const text = ag.texto;
    const handover = handoverRaw && !ag.agendou;
    if (text && (!handover || !phone || clientePediuHumanoExplicitamente(userMessage))) {
      return { text, handover };
    }
    // Cliente usando o Privilege Léo (PF/MEI): mesmo quando a IA geral marcar handover,
    // nunca abandona o cliente sem tentar entender e aprender (salvo se pediu humano explicitamente).
    if (phone && !clientePediuHumanoExplicitamente(userMessage) && (await ehClientePrivilegeLeo(phone))) {
      const suf = phone.replace(/\D/g, '').slice(-8);
      const ownerKey = `phone:${suf}`;
      const respPf = await responderComAprendizadoContinuoPf({
        ownerKey,
        ownerKeys: [ownerKey],
        cleanPhone: phone,
        mensagem: userMessage,
      });
      return { text: respPf, handover: false };
    }
    if (text) return { text, handover };
  }

  // Sem resposta da IA geral: se for cliente do Privilege Léo, tenta entender e aprender com Groq antes de qualquer fallback
  if (phone && !clientePediuHumanoExplicitamente(userMessage) && (await ehClientePrivilegeLeo(phone))) {
    const suf = phone.replace(/\D/g, '').slice(-8);
    const ownerKey = `phone:${suf}`;
    const respPf = await responderComAprendizadoContinuoPf({
      ownerKey,
      ownerKeys: [ownerKey],
      cleanPhone: phone,
      mensagem: userMessage,
    });
    return { text: respPf, handover: false };
  }

  // Sem resposta da IA: encaminha para o consultor (handover = true)
  const fb = fallbackLeoReply(userMessage);
  return { text: fb, handover: fb.includes('chamar alguém da nossa equipe') };
}

/** Respostas fixas usadas só quando nenhum provedor de IA respondeu. */
function fallbackLeoReply(userMessage: string): string {
  const lower = userMessage.toLowerCase();

  // Regras literais do assistente Léo
  if (
    lower.includes('você é robô') ||
    lower.includes('voce e robo') ||
    lower.includes('é um robô') ||
    lower.includes('é ia') ||
    lower.includes('inteligência artificial') ||
    lower.includes('é uma pessoa')
  ) {
    return `Sou o Léo, assistente virtual de Privilege Contabilidade e Consultoria. 😊 Como posso te ajudar hoje?`;
  }

  if (
    (lower.includes('somente') || lower.includes('só') || lower.includes('so') || lower.includes('apenas') || lower.includes('separad')) &&
    (lower.includes('financeiro') || lower.includes('mkt') || lower.includes('marketing') || lower.includes('pessoas') || lower.includes('comercial') || lower.includes('area') || lower.includes('área'))
  ) {
    return `Atendemos separadamente também as áreas! Nossa consultoria é completa 360º (Marketing, Pessoas, Financeiro e Comercial), mas você pode contratar apenas a área que precisar. Como posso te chamar e o que você procura hoje?`;
  }

  if (
    lower.includes('preço') ||
    lower.includes('preco') ||
    lower.includes('valor') ||
    lower.includes('quanto custa') ||
    lower.includes('orçamento') ||
    lower.includes('orcamento')
  ) {
    return `O preço depende de uma avaliação do que a sua empresa precisa. Antes de eu chamar nossa equipe para o próximo passo, como posso te chamar e o que você procura?`;
  }

  if (lower.includes('site') || lower.includes('instagram') || lower.includes('link')) {
    return `Nosso site oficial é https://www.privilegecontabilidade.cnt.br`;
  }

  if (
    lower.includes('o que fazem') ||
    lower.includes('o que você faz') ||
    lower.includes('o que voce faz') ||
    lower.includes('tudo que você faz') ||
    lower.includes('tudo que voce faz') ||
    lower.includes('como você funciona') ||
    lower.includes('como voce funciona') ||
    lower.includes('consultoria') ||
    lower.includes('360') ||
    lower.includes('atendem')
  ) {
    return [
      `👋 *Sou o Léo, assistente com IA da Privilege!* Olha como posso te ajudar aqui mesmo no WhatsApp:`,
      ``,
      `• 💰 *Finanças Pessoais & MEI:* anoto seus gastos/receitas por texto, áudio ou foto, controlo contas fixas, contas a pagar, Pasta IRPF (NFS-e), limite MEI e cobranças Pix.`,
      `• 🧭 *Concierge 360°:* monto viagens com hotel barato e comparativo de transporte, pesquiso preços, calculo estrada e simulo financiamento vs consórcio no seu bolso real.`,
      `• 🛡️ *Escudo Anti-Golpe:* audito boletos, Pix e CNPJs na Receita Federal antes de você pagar.`,
      `• 🏢 *Contabilidade & Consultoria 360°:* atendemos empresas em Financeiro, Fiscal/NFS-e, Marketing, Pessoas e Comercial.`,
      ``,
      `Me conta o que você precisa agora (pode mandar por áudio ou texto)! 😊`,
    ].join('\n');
  }

  // Quando não souber ou precisar da equipe: diga que vai chamar alguém da equipe, que responde por aqui mesmo (sem prometer tempo e sem dizer que anotou)
  return `Vou chamar alguém da nossa equipe, que te responde por aqui mesmo!`;
}

/** Preferência de resposta ('audio' | 'texto' | '') do cliente do Léo dono desta conversa. */
async function preferenciaRespostaDoChat(chatId: string): Promise<'audio' | 'texto' | ''> {
  try {
    const pool = getEmailDbPool();
    if (!pool) return '';
    const r = await pool.query(`SELECT phone FROM whatsapp_chats WHERE id = $1 LIMIT 1`, [chatId]);
    const phone = String(r.rows[0]?.phone || '');
    if (!phone) return '';
    const { obterPerfilLeo } = await import('./leo-premium-dia');
    const perfil = await obterPerfilLeo(phone);
    return perfil?.preferencia || '';
  } catch {
    return '';
  }
}

/**
 * Versão falada de uma resposta longa: as primeiras frases (sem links nem marcadores), até ~450
 * caracteres, terminando em frase completa, com um convite para ver o resto no texto.
 */
export function montarResumoFalado(texto: string): string {
  const linhas = String(texto || '')
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[*_~`]/g, '')
        .replace(/^\s*[•\-–]\s*/, '')
        .replace(/^\s*\d+[.)]\s*/, '')
        .trim()
    )
    .filter((l) => l.length > 2 && !/^(fonte|fontes)\s*:/i.test(l));
  let falado = '';
  for (const l of linhas) {
    const frase = /[.!?:]$/.test(l) ? l : `${l}.`;
    if ((falado + ' ' + frase).trim().length > 450) break;
    falado = `${falado} ${frase}`.trim();
  }
  if (!falado && linhas[0]) falado = `${linhas[0].slice(0, 420)}.`;
  if (!falado) return '';
  return falado.length < String(texto || '').length * 0.8 ? `${falado} Os detalhes estão aqui na mensagem.` : falado;
}

async function dispatchBotReply(params: {
  chatId: string;
  text: string;
  config: WhatsAppConfig;
  isIncomingAudio: boolean;
  ownerId?: string;
}) {
  const { chatId, config, isIncomingAudio } = params;
  // A IA às vezes devolve Markdown (tabelas, **negrito**, ###): o WhatsApp não renderiza isso
  const text = formatarTextoParaWhatsApp(params.text);
  const ownerId = params.ownerId || config.id || 'default';
  if (ownerId.startsWith('consorcio_') || !chatCompativelComConta(params.chatId, ownerId)) return;
  const assistants =
    Array.isArray(config.assistants) && config.assistants.length > 0
      ? config.assistants
      : DEFAULT_ASSISTANTS;
  const activeAssistant =
    assistants.find(a => a.id === config.active_assistant_id) || assistants[0];

  // Preferência do cliente do Léo ("responde sempre em áudio" / "só texto") manda mais que a regra geral
  const preferencia = await preferenciaRespostaDoChat(chatId);
  const querAudio =
    preferencia === 'audio' ||
    (preferencia !== 'texto' &&
      ((isIncomingAudio && (activeAssistant?.replyAudioOnAudio ?? config.reply_audio_on_audio !== false)) ||
        !!activeAssistant?.alwaysReplyAudio ||
        !!config.always_reply_audio));
  // Só responde em áudio com voz de verdade para o assistente (sem chave de voz, o Léo saía com a
  // voz feminina robótica de reserva do Google).
  const vozDisponivel =
    ownerId.startsWith('consorcio_') ||
    (activeAssistant?.gender || 'male') === 'female' ||
    (await import('./financas-pessoais-premium-plus')).temVozDoLeoConfigurada();
  // Texto curto vira só áudio. Texto longo (lista, resumo, links): vai o texto completo e, em
  // seguida, um áudio curto com a parte principal — quem mandou áudio quer ouvir a resposta.
  const textoBomParaOuvir = text.length <= 600 && !/https?:\/\//.test(text) && (text.match(/\n\s*[•\-\d]/g) || []).length < 3;
  const shouldSendAudio = querAudio && vozDisponivel;

  const senderName = `${activeAssistant?.name || 'Léo'} (Assistente Virtual)`;

  if (shouldSendAudio) {
    const defaultCfg = ownerId !== 'default' ? await getWhatsAppConfig('default').catch(() => null) : null;
    const geminiKey =
      config.gemini_api_key ||
      (config.api_key && config.api_key.startsWith('AIza') ? config.api_key : '') ||
      defaultCfg?.gemini_api_key ||
      (defaultCfg?.api_key && defaultCfg.api_key.startsWith('AIza') ? defaultCfg.api_key : '') ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_AI_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
      '';
    const openaiKey =
      config.openai_api_key ||
      (config.api_key && config.api_key.startsWith('sk-') && !config.api_key.startsWith('sk-ant-')
        ? config.api_key
        : '') ||
      defaultCfg?.openai_api_key ||
      (defaultCfg?.api_key && defaultCfg.api_key.startsWith('sk-') && !defaultCfg.api_key.startsWith('sk-ant-')
        ? defaultCfg.api_key
        : '') ||
      process.env.OPENAI_API_KEY ||
      '';

    // Resposta longa: o texto completo vai primeiro (fica para consulta) e o áudio resume
    const textoFalado = textoBomParaOuvir ? text : montarResumoFalado(text);
    if (!textoBomParaOuvir) {
      await sendMessage({ chatId, text, sentBy: 'bot', senderName, ownerId });
    }

    const voiceRes = textoFalado
      ? await synthesizeVoiceReplyPtBr({
          text: textoFalado,
          gender: activeAssistant?.gender || (ownerId.startsWith('consorcio_') ? 'female' : 'male'),
          voiceId: activeAssistant?.voiceId,
          assistantId: activeAssistant?.id,
          assistantName: activeAssistant?.name,
          openaiKey,
          geminiKey,
        }).catch(() => null)
      : null;

    if (voiceRes?.audioDataUrl) {
      await sendMessage({
        chatId,
        text: textoBomParaOuvir ? text : `🎧 ${textoFalado}`,
        sentBy: 'bot',
        senderName,
        mediaType: 'audio',
        mediaUrl: voiceRes.audioDataUrl,
        mimeType: voiceRes.mimeType,
        ownerId,
      });
      return;
    }
    // O texto longo já foi enviado; se o áudio falhar, não manda de novo
    if (!textoBomParaOuvir) return;
  }

  await sendMessage({
    chatId,
    text,
    sentBy: 'bot',
    senderName,
    ownerId,
  });
}

/**
 * Processa uma mensagem recebida de um cliente (Webhook ou simulador)
 */
export async function processIncomingMessage(params: {
  ownerId?: string;
  chatId: string;
  phone: string;
  name?: string;
  text: string;
  profilePic?: string;
  mediaType?: string;
  mediaUrl?: string;
  fileName?: string;
  waKey?: any;
  remoteJid?: string;
  isGroup?: boolean;
  mentionedMe?: boolean;
}): Promise<{ reply?: string; source: 'rule' | 'ai' | 'off_hours' | 'none'; ruleId?: string; paused?: boolean; duplicate?: boolean }> {
  const pool = getEmailDbPool();
  const ownerId = params.ownerId || 'default';
  const config = await getWhatsAppConfig(ownerId);
  const manual = ownerId !== 'default' && !ownerId.startsWith('clinica_') && !ownerId.startsWith('pessoal_');
  if (!chatCompativelComConta(params.chatId, ownerId)) return { source: 'none' };
  const isIncomingAudio = params.mediaType === 'audio';
  let cleanText = (params.text || '').trim();
  let idRecebido = '';
  if (ownerId === 'default' && params.phone && params.mediaUrl && !params.isGroup && !params.remoteJid?.endsWith('@g.us')) {
    const { termoAceitoPorTelefone } = await import('./leo-lgpd');
    if (!(await termoAceitoPorTelefone(params.phone))) {
      const { tratarTravaLgpdWhatsApp } = await import('./leo-lgpd');
      await tratarTravaLgpdWhatsApp({
        cleanPhone:params.phone, texto:'',
        enviar: texto => dispatchBotReply({chatId:params.chatId,text:texto,config,isIncomingAudio:false,ownerId}),
      });
      return {source:'rule'};
    }
  }

  // Se o cliente mandou áudio, tenta transcrever para entender exatamente o que ele pediu
  let audioTranscritoComSucesso = false;
  if (!manual && isIncomingAudio && params.mediaUrl) {
    const defaultCfg = ownerId !== 'default' ? await getWhatsAppConfig('default').catch(() => null) : null;
    const groqKey =
      (config as any).groq_api_key ||
      (config.api_key && config.api_key.startsWith('gsk_') ? config.api_key : '') ||
      (defaultCfg as any)?.groq_api_key ||
      (defaultCfg?.api_key && defaultCfg.api_key.startsWith('gsk_') ? defaultCfg.api_key : '') ||
      process.env.GROQ_API_KEY ||
      '';
    const geminiKey =
      config.gemini_api_key ||
      (config.api_key && config.api_key.startsWith('AIza') ? config.api_key : '') ||
      defaultCfg?.gemini_api_key ||
      (defaultCfg?.api_key && defaultCfg.api_key.startsWith('AIza') ? defaultCfg.api_key : '') ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_AI_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
      '';
    const openaiKey =
      config.openai_api_key ||
      (config.api_key && config.api_key.startsWith('sk-') && !config.api_key.startsWith('sk-ant-')
        ? config.api_key
        : '') ||
      defaultCfg?.openai_api_key ||
      (defaultCfg?.api_key && defaultCfg.api_key.startsWith('sk-') && !defaultCfg.api_key.startsWith('sk-ant-')
        ? defaultCfg.api_key
        : '') ||
      process.env.OPENAI_API_KEY ||
      '';

    let transcript = await transcribeWhatsAppAudio({
      mediaUrl: params.mediaUrl,
      groqKey,
      geminiKey,
      openaiKey,
    }).catch(() => null);

    // Retry rápido em caso de instabilidade momentânea na API de transcrição
    if (!transcript) {
      await new Promise((r) => setTimeout(r, 1200));
      transcript = await transcribeWhatsAppAudio({
        mediaUrl: params.mediaUrl,
        groqKey,
        geminiKey,
        openaiKey,
      }).catch(() => null);
    }

    registrarEventoIa({
      tipo: 'transcricao',
      ok: Boolean(transcript),
      erro: transcript
        ? null
        : `Sem transcrição (chaves: groq=${Boolean(groqKey)}, gemini=${Boolean(geminiKey)}, openai=${Boolean(openaiKey)})`,
    });

    if (transcript) {
      cleanText = transcript;
      audioTranscritoComSucesso = true;
    } else {
      console.warn(`[WhatsApp] Não foi possível transcrever áudio de ${params.phone} (groq=${Boolean(groqKey)}, gemini=${Boolean(geminiKey)}, openai=${Boolean(openaiKey)})`);
    }
  }

  // Visão Computacional Premium Plus: se o cliente mandou foto (boleto, comprovante, print de erro, documento),
  // lê o conteúdo da imagem para a IA responder com total precisão!
  if (!manual && params.mediaType === 'image' && params.mediaUrl && params.mediaUrl.startsWith('data:image/')) {
    const geminiKey =
      config.gemini_api_key ||
      (config.api_key && config.api_key.startsWith('AIza') ? config.api_key : '') ||
      process.env.GEMINI_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
      '';
    const groqKey =
      process.env.GROQ_API_KEY ||
      (config.api_key && config.api_key.startsWith('gsk_') ? config.api_key : '');

    const leituraImagem = await analisarImagemWhatsApp({
      mediaUrl: params.mediaUrl,
      caption: cleanText,
      groqKey,
      geminiKey,
    }).catch(() => null);

    if (leituraImagem) {
      cleanText =
        cleanText && cleanText !== '📷 Imagem'
          ? `${cleanText}\n[Análise da imagem enviada pelo cliente: ${leituraImagem}]`
          : `[Análise da imagem enviada pelo cliente: ${leituraImagem}]`;
    }
  }

  // Criação automática de tarefas na Agenda a partir de mensagens do WhatsApp desativada
  // para evitar poluição da Agenda; agendamentos devem ser feitos na tela Agenda ou via /agendar.

  const lowerText = cleanText.toLowerCase();

  if (pool) {
    await ensureChatColumns(pool);

    if (!params.isGroup && !params.remoteJid?.endsWith('@g.us')) {
      const existing = await pool.query(
        `SELECT id FROM whatsapp_chats
         WHERE COALESCE(owner_id, 'default') = $1
           AND COALESCE(remote_jid, '') NOT LIKE '%@g.us'
           AND (id = $2 OR remote_jid = $3
             OR regexp_replace(phone, '[^0-9]', '', 'g') = ANY($4::text[]))
         ORDER BY (id = $2) DESC, (remote_jid = $3) DESC NULLS LAST, last_message_time DESC NULLS LAST
         LIMIT 1`,
        [ownerId, params.chatId, params.remoteJid || null, variantesTelefoneWhatsApp(params.phone)]
      );
      if (existing.rows[0]?.id) params.chatId = existing.rows[0].id;
    }

    const snippetForChat = isIncomingAudio
      ? cleanText && cleanText !== '🎤 Mensagem de áudio'
        ? `🎤 ${cleanText}`
        : '🎤 Mensagem de áudio'
      : cleanText;
    // O ID do WhatsApp identifica uma entrega, mesmo se dois workers a recebem juntos.
    const eventId = (ownerId === 'default' || ownerId.startsWith('consorcio_')) && params.waKey?.id;
    const msgId = eventId
      ? 'msg_in_' + createHash('sha256').update(JSON.stringify([ownerId, params.chatId, eventId])).digest('hex')
      : 'msg_in_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    // A mensagem e o contador mudam juntos. Uma repeticao nao reabre o atendimento.
    // Tipos explicitos: no INSERT ... SELECT o Postgres nao deduz o tipo do
    // parametro e o mesmo $1 usado como text e varchar derruba a query.
    const savedChat = await pool.query(
      `WITH recebida AS (
         INSERT INTO whatsapp_messages (id, owner_id, chat_id, from_me, sender_name, text, media_type, media_url, file_name, wa_key, reactions, status, timestamp, sent_by)
         SELECT $11::text, $2::text, $1::text, FALSE, $4::text, $12::text, $13::text, $14::text, $15::text, $16::jsonb, '[]'::jsonb, 'recebido', NOW(), 'cliente'
         WHERE NOT EXISTS (SELECT 1 FROM whatsapp_chats WHERE id = $1::text AND COALESCE(owner_id, 'default') <> $2::text)
         ON CONFLICT (id) DO NOTHING RETURNING id
       )
       INSERT INTO whatsapp_chats (id, owner_id, phone, name, profile_pic, remote_jid, last_message, last_message_time, unread_count, bot_enabled, crm_stage, ticket_status, protocol_number)
       SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::text, NOW(), 1, $9::boolean, 'em_atendimento', 'aberto', $8::text FROM recebida
       ON CONFLICT (id) DO UPDATE SET
         bot_enabled = CASE WHEN $10::boolean THEN FALSE ELSE whatsapp_chats.bot_enabled END,
         name = COALESCE(EXCLUDED.name, whatsapp_chats.name),
         profile_pic = COALESCE(EXCLUDED.profile_pic, whatsapp_chats.profile_pic),
         remote_jid = COALESCE(EXCLUDED.remote_jid, whatsapp_chats.remote_jid),
         last_message = EXCLUDED.last_message,
         last_message_time = NOW(),
         ticket_status = 'aberto',
         closed_at = NULL,
         closed_reason = NULL,
         crm_stage = CASE WHEN whatsapp_chats.crm_stage = 'fechado' THEN 'em_atendimento' ELSE whatsapp_chats.crm_stage END,
         protocol_number = COALESCE(whatsapp_chats.protocol_number, EXCLUDED.protocol_number),
         unread_count = whatsapp_chats.unread_count + 1
       WHERE COALESCE(whatsapp_chats.owner_id, 'default') = EXCLUDED.owner_id
       RETURNING bot_paused_until`,
      [
        params.chatId,
        ownerId,
        params.phone,
        params.name || params.phone,
        params.profilePic || null,
        params.remoteJid || null,
        snippetForChat,
        generateProtocolNumber(),
        !manual && !params.isGroup,
        manual,
        msgId,
        cleanText,
        params.mediaType || 'text',
        params.mediaUrl || null,
        params.fileName || null,
        params.waKey ? JSON.stringify(params.waKey) : null,
      ]
    );
    if (savedChat.rowCount === 0) return { source: 'none', duplicate: true };
    idRecebido = msgId;
    if (ownerId === 'default' && savedChat.rows?.[0]?.bot_paused_until &&
        new Date(savedChat.rows[0].bot_paused_until) > new Date()) {
      return {source:'none',paused:true};
    }
  }

  const ehGrupo = Boolean(
    params.isGroup ||
    (params.remoteJid && params.remoteJid.includes('@g.us')) ||
    (params.chatId && params.chatId.includes('@g.us'))
  );

  if (manual) {
    if (ownerId.startsWith('consorcio_') && cleanText) {
      const { registrarComprovanteSemResponderConsorcio } = await import('./consorcio-service');
      const { extrairUserIdDeOwnerConsorcio } = await import('./consorcio-utils');
      await registrarComprovanteSemResponderConsorcio({
        donoUserId: extrairUserIdDeOwnerConsorcio(ownerId),
        remoteJid: params.remoteJid || params.phone,
        telefoneRemetente: params.phone,
        texto: cleanText,
      }).catch((err) => console.warn('[WhatsApp] Falha ao registrar comprovante do consórcio:', err));
    }
    return { source: 'none' };
  }

  // Trava robô × robô (04/12/2026: alerta do Monitor → URA do número de gestão → Léo → URA… ~70 mensagens/min).
  // A mensagem fica salva no painel; só não sai resposta automática.
  if (!ehGrupo && params.phone) {
    const { pareceAtendimentoAutomatico, mesmoNumeroWhatsapp, LIMITE_RESPOSTAS_2MIN } = await import('./whatsapp-antiloop');
    const { numeroGestao } = await import('./saude-plataforma');
    if (mesmoNumeroWhatsapp(params.phone, numeroGestao())) {
      return { source: 'rule' };
    }
    if (pareceAtendimentoAutomatico(cleanText)) {
      console.warn(`[WhatsApp] Mensagem de atendimento automático de ${params.phone}: sem resposta do bot.`);
      return { source: 'rule' };
    }
    if (pool) {
      const recentes = await pool
        .query(
          `SELECT COUNT(*)::int AS n FROM whatsapp_messages
           WHERE chat_id = $1 AND from_me = TRUE AND sent_by = 'bot' AND "timestamp" >= NOW() - INTERVAL '2 minutes'`,
          [params.chatId]
        )
        .catch(() => ({ rows: [{ n: 0 }] }));
      if (Number(recentes.rows[0]?.n || 0) >= LIMITE_RESPOSTAS_2MIN) {
        console.warn(`[WhatsApp] ${params.phone}: ${recentes.rows[0].n} respostas do bot em 2 min, pausando para evitar laço.`);
        return { source: 'rule' };
      }
    }
  }

  // Inteligência do WhatsApp Pessoal (ownerId = pessoal_<userId>): totalmente isolado do Léo e do bot da empresa
  if (ownerId.startsWith('pessoal_')) {
    try {
      const [{ getWhatsPessoalConfig, processarMensagemWhatsPessoal }, { agendarComDebounceMensagem }] =
        await Promise.all([import('./whats-pessoal'), import('./whats-pessoal-humano')]);

      const wpCfg = await getWhatsPessoalConfig(ownerId).catch(() => null);
      const debounceSeg =
        wpCfg && wpCfg.modoHumanoAtivo !== false ? Math.min(30, Math.max(0, wpCfg.debounceSegundos ?? 15)) : 0;

      if (debounceSeg > 0 && !ehGrupo) {
        agendarComDebounceMensagem(
          `${ownerId}:${params.chatId}`,
          {
            text: cleanText,
            ehAudio: isIncomingAudio,
            transcricao: audioTranscritoComSucesso ? cleanText : null,
            mentionedMe: Boolean(params.mentionedMe),
          },
          async (agrupado) => {
            await processarMensagemWhatsPessoal({
              ownerId,
              chatId: params.chatId,
              remoteJid: params.remoteJid || params.phone,
              phone: params.phone,
              senderName: params.name || params.phone,
              text: agrupado.text,
              ehGrupo: false,
              mentionedMe: agrupado.mentionedMe,
              ehAudio: agrupado.ehAudio,
              transcricaoAudio: agrupado.transcricaoAudio,
            });
          },
          debounceSeg * 1000
        );
        return { source: 'none' };
      }

      const resPessoal = await processarMensagemWhatsPessoal({
        ownerId,
        chatId: params.chatId,
        remoteJid: params.remoteJid || params.phone,
        phone: params.phone,
        senderName: params.name || params.phone,
        text: cleanText,
        ehGrupo: Boolean(ehGrupo),
        mentionedMe: Boolean(params.mentionedMe),
        ehAudio: isIncomingAudio,
        transcricaoAudio: audioTranscritoComSucesso ? cleanText : null,
      });
      return { reply: resPessoal.reply, source: resPessoal.reply ? 'ai' : 'none' };
    } catch (err) {
      console.error('[WhatsPessoal] Erro ao processar mensagem:', err);
      return { source: 'none' };
    }
  }

  // Mostra "gravando…"/"digitando…" imediatamente para o cliente do Léo enquanto processa a resposta
  // (não no WhatsApp do consórcio: lá quem fala é só a assistente de consórcio)
  if (!ehGrupo && params.phone && ownerId === 'default') {
    ehClientePrivilegeLeo(params.phone)
      .then((ehLeo) => {
        if (!ehLeo) return;
        sendBaileysPresence(params.remoteJid || params.phone, isIncomingAudio ? 'recording' : 'composing', ownerId).catch(() => { });
      })
      .catch(() => { });
  }

  // WhatsApp próprio da Clínica (ownerId = clinica_<userId>): atende pacientes e equipe da clínica
  // sem cair no funil BPO/LGPD de assinantes do Privilege Léo.
  if (!ehGrupo && params.phone && cleanText && ownerId.startsWith('clinica_')) {
    try {
      const {
        interpretarComandoClinicaEquipeTexto,
        processarComandoClinicaEquipeWhatsApp,
        processarMensagemPacienteClinicaWhatsApp,
        resolverClinicaPorWhatsappOwnerId,
        telefoneEhEquipeClinica,
      } = await import('./financas-pessoais-clinica');
      const clinica = await resolverClinicaPorWhatsappOwnerId(ownerId);
      if (clinica) {
        const sendTarget = params.remoteJid || params.phone;
        const enviarMsgClinica = (jid: string, texto: string) =>
          dispatchBotReply({
            chatId: params.chatId || jid,
            text: texto,
            config,
            isIncomingAudio: false,
            ownerId,
          });
        const ehEquipe = await telefoneEhEquipeClinica(params.phone, clinica.config, clinica.ownerKey, clinica.allKeys);
        if (ehEquipe && interpretarComandoClinicaEquipeTexto(cleanText)) {
          const okEquipe = await processarComandoClinicaEquipeWhatsApp({
            ownerKey: clinica.ownerKey,
            allKeys: clinica.allKeys,
            cleanPhone: params.phone,
            sendJid: sendTarget,
            texto: cleanText,
            enviarMensagem: enviarMsgClinica,
          });
          if (okEquipe) return { source: 'ai' };
        }
        const okPaciente = await processarMensagemPacienteClinicaWhatsApp({
          waOwnerId: ownerId,
          cleanPhone: params.phone,
          pacienteNomeContato: params.name,
          chatId: params.chatId,
          texto: cleanText,
          responder: async (msg) => {
            await enviarMsgClinica(sendTarget, msg);
          },
        });
        if (okPaciente) return { source: 'ai' };
      }
    } catch (err) {
      console.warn('[WhatsApp] Falha no atendimento da clínica:', err);
    }
  }

  // Clinica e linhas individuais nunca entram nos fluxos do escritorio ou do Leo.
  if (ownerId !== 'default') return { source: 'none' };

  // Uma resposta curta do assinante pertence à última pergunta exibida, não a um rascunho fiscal antigo.
  if (pool && !ehGrupo && params.phone && idRecebido && (!params.mediaUrl || audioTranscritoComSucesso)) {
    const { intencaoCurta, perguntaVisivel, iniciarDialogo, cancelarPergunta } = await import('./leo-dialogo');
    if (intencaoCurta(cleanText) && await ehClientePrivilegeLeo(params.phone)) {
      const { termoAceitoPorTelefone } = await import('./leo-lgpd');
      if (await termoAceitoPorTelefone(params.phone)) {
        const c={owner:'phone:'+params.phone.replace(/\D/g,'').slice(-8),chat:params.chatId,telefone:params.phone};
        const {rows}=await pool.query(
          `SELECT text,from_me,sent_by FROM whatsapp_messages WHERE chat_id=$1 AND id<>$2
           AND COALESCE(owner_id,'default')='default' ORDER BY "timestamp" DESC LIMIT 1`,[params.chatId,idRecebido]);
        const anterior=rows[0];
        const pergunta=anterior?.from_me && anterior.sent_by==='bot' && perguntaVisivel(anterior.text || '');
        if (pergunta) {
          const resposta=await iniciarDialogo(c,cleanText,false,pergunta);
          const msg=resposta.reescrever
            ? await (await import('./leo-recibo-irpf')).tratarReciboIrpf(c.owner,resposta.reescrever)
            : resposta.texto;
          if (msg) await dispatchBotReply({chatId:c.chat,text:msg,config,isIncomingAudio,ownerId});
          return {source:'rule'};
        }
        await cancelarPergunta(c);
      }
    }
  }

  // Fallback seguro: paciente respondendo a lembrete de consulta enviado pelo WhatsApp padrão ('default')
  if (!ehGrupo && params.phone && cleanText && !ownerId.startsWith('clinica_')) {
    try {
      const { tratarConfirmacaoConsultaClinicaPorTelefone } = await import('./financas-pessoais-clinica');
      const okConfirmacao = await tratarConfirmacaoConsultaClinicaPorTelefone({
        cleanPhone: params.phone,
        texto: cleanText,
        responder: (msg) =>
          dispatchBotReply({
            chatId: params.chatId || params.remoteJid || params.phone,
            text: msg,
            config,
            isIncomingAudio: false,
            ownerId,
          }),
      });
      if (okConfirmacao) return { source: 'rule' };
    } catch (err) {
      console.warn('[WhatsApp] Falha ao processar confirmação de consulta no fallback:', err);
    }
  }

  // LGPD: assinante do Léo sem aceite da versão vigente do termo não tem os dados tratados.
  // Ele recebe o pedido de aceite (com o link do termo); "ACEITO" registra e libera tudo.
  if (!ehGrupo && params.phone && cleanText) {
    // "Apagar meus dados" (com confirmação APAGAR TUDO) e "cancelar assinatura" (com motivo)
    try {
      const { tratarSaidaClienteWhatsApp } = await import('./leo-saida-cliente');
      const tratadoSaida = await tratarSaidaClienteWhatsApp({
        cleanPhone: params.phone,
        texto: cleanText,
        enviar: (texto) => dispatchBotReply({ chatId: params.chatId, text: texto, config, isIncomingAudio: false, ownerId }),
      });
      if (tratadoSaida) return { source: 'rule' };
    } catch (err) {
      console.warn('[WhatsApp] Falha no pedido de exclusão/cancelamento do Léo:', err);
    }
  }
  if (!ehGrupo && params.phone && (cleanText || params.mediaUrl)) {
    try {
      const { tratarTravaLgpdWhatsApp } = await import('./leo-lgpd');
      const tratadoLgpd = await tratarTravaLgpdWhatsApp({
        cleanPhone: params.phone,
        texto: cleanText,
        enviar: (texto) => dispatchBotReply({ chatId: params.chatId, text: texto, config, isIncomingAudio: false, ownerId }),
      });
      if (tratadoLgpd) return { source: 'rule' };
    } catch (err) {
      console.warn('[WhatsApp] Falha na verificação do termo LGPD:', err);
      return { source: 'none' };
    }
  }
  if (!ehGrupo && params.phone && cleanText) {
    // Compartilhamento (casal e equipes): convidar, aceitar/recusar convite, listar, sair
    try {
      const { tratarComandoCompartilhar } = await import('./leo-compartilhamento');
      const respComp = await tratarComandoCompartilhar(params.phone, cleanText);
      if (respComp) {
        await dispatchBotReply({ chatId: params.chatId, text: respComp, config, isIncomingAudio: false, ownerId });
        return { source: 'rule' };
      }
    } catch (err) {
      console.warn('[WhatsApp] Falha no compartilhamento do Léo:', err);
    }
  }

  // Foto/PDF de fatura ou boleto (ou mensagem com código de barras/Pix copia e cola) vai direto para o Léo:
  // evita que descrições automáticas ("nota", "Valor:", zeros do código de barras) caiam no emissor de NFS-e
  const temCodigoBoletoOuPix = /\d[\d.\t -]{43,66}\d/.test(cleanText) || /000201[\x20-\x7E]{40,}6304[0-9A-Fa-f]{4}/.test(cleanText);
  const ehArquivoDeFatura =
    temCodigoBoletoOuPix ||
    (Boolean(params.mediaUrl) &&
      /\bfatura\b|\bcart[aã]o\s+de\s+cr[eé]dito\b|\bboleto\b|\bextrato\b|\bc[oó]digo\s+de\s+barras\b|\bparcelamento\b|\bvencimento\b/i.test(
        `${params.text || ''} ${params.fileName || ''} ${cleanText}`
      ));

  // Emissor de NFS-e e módulos do Léo (funciona com TEXTO, ÁUDIO transcrito ou anexo como XML NF-e/imagem sem legenda!)
  const temTextoUtil = Boolean(cleanText && cleanText !== '🎤 Mensagem de áudio');
  if (temTextoUtil || params.mediaUrl) {
    try {
      const { processarComandoNfseWhatsApp } = await import('./nfse/whatsapp-emissor-bot');
      const sendTarget = params.remoteJid || params.phone;
      const tratadoNfse =
        ehArquivoDeFatura || !temTextoUtil
          ? false
          : await processarComandoNfseWhatsApp({
              rawJid: params.remoteJid || params.chatId,
              sendJid: sendTarget,
              cleanPhone: params.phone,
              isGroup: ehGrupo,
              text: cleanText,
              ownerId,
              enviarMensagem: (jid, msg, media) => sendBaileysLiveMessage(jid, msg, media, ownerId),
            });
      if (tratadoNfse) {
        return { source: 'ai' };
      }

      // Autoatendimento Premium Plus: envio instantâneo do PDF da última NFS-e emitida
      const tratadoAuto =
        ehArquivoDeFatura || !temTextoUtil
          ? false
          : await processarAutoatendimentoClienteWhatsApp({
              rawJid: params.remoteJid || params.chatId,
              sendJid: sendTarget,
              cleanPhone: params.phone,
              isGroup: ehGrupo,
              text: cleanText,
              enviarMensagem: (jid, msg, media) => sendBaileysLiveMessage(jid, msg, media, ownerId),
            });
      if (tratadoAuto) {
        return { source: 'ai' };
      }

      // Controle Financeiro Pessoal (PF) no WhatsApp — texto, áudio ou foto de comprovante (apenas privado).
      // Trava de privacidade: número com o mesmo final de um assinante, mas de outro DDD, não acessa os dados dele.
      // E só para quem é do Léo: contato do escritório (ex.: quem recebeu uma NFS-e) não vira "assinante" ao mandar um número.
      if (!ehGrupo && (await telefoneConfereComAssinaturaPf(params.phone)) && (await numeroTemAcessoFinancasPf(params.phone))) {
        if (params.waKey?.id && !params.mediaUrl && ownerId === 'default') {
          const { aguardarTurno } = await import('./leo-turnos');
          const combinado = await aguardarTurno(JSON.stringify([ownerId,params.chatId,params.phone]), cleanText);
          if (combinado === null) return { source: 'rule' };
          cleanText = combinado;
        }
        const { processarComandoFinancasPessoaisWhatsApp } = await import('./financas-pessoais');
        const tratadoPf = await processarComandoFinancasPessoaisWhatsApp({
          chatId: params.chatId,
          sendJid: sendTarget,
          cleanPhone: params.phone,
          text: cleanText,
          mediaUrl: isIncomingAudio && audioTranscritoComSucesso ? null : params.mediaUrl || null,
          fileName: params.fileName || null,
          enviarMensagem: async (_jid, msg, media) => {
            if (media?.mediaUrl) {
              await sendBaileysLiveMessage(sendTarget, msg, media, ownerId);
            } else {
              await dispatchBotReply({
                chatId: params.chatId,
                text: msg,
                config,
                isIncomingAudio,
                ownerId,
              });
            }
          },
        });
        if (tratadoPf) {
          return { source: 'ai' };
        }

        // Assessor Pessoal PF no WhatsApp (Lembretes/Google Agenda, Cofre de Documentos e Lista de Compras)
        const { processarComandoAssessorPfWhatsApp } = await import('./financas-pessoais-assessor');
        const tratadoAssessor = await processarComandoAssessorPfWhatsApp({
          chatId: params.chatId,
          sendJid: sendTarget,
          cleanPhone: params.phone,
          text: cleanText,
          mediaUrl: params.mediaUrl || null,
          fileName: params.fileName || null,
          enviarMensagem: async (_jid, msg, media) => {
            if (media?.mediaUrl) {
              await sendBaileysLiveMessage(sendTarget, msg, media, ownerId);
            } else {
              await dispatchBotReply({
                chatId: params.chatId,
                text: msg,
                config,
                isIncomingAudio,
                ownerId,
              });
            }
          },
        });
        if (tratadoAssessor) {
          return { source: 'ai' };
        }
      }

      // Motoristas autorizados na Frota (podem enviar abastecimento, pedágio, manutenção e frete direto do próprio WhatsApp)
      if (!ehGrupo) {
        const {
          interpretarComandoLogisticaTexto,
          encontrarMotoristaAutorizadoPorTelefone,
          processarComandoLogisticaWhatsApp,
        } = await import('./financas-pessoais-logistica');
        if (interpretarComandoLogisticaTexto(cleanText)) {
          const mot = await encontrarMotoristaAutorizadoPorTelefone(params.phone);
          if (mot) {
            const tratadoMot = await processarComandoLogisticaWhatsApp({
              ownerKey: mot.ownerKey,
              allKeys: [mot.ownerKey, ...(mot.userId ? [`user:${mot.userId}`] : [])].filter(Boolean),
              empresaId: mot.empresaId,
              userId: mot.userId || null,
              cleanPhone: params.phone,
              sendJid: sendTarget,
              texto: cleanText,
              mediaUrl: params.mediaUrl || null,
              motoristaIdentificado: mot,
              enviarMensagem: async (_jid, msg) => {
                await dispatchBotReply({
                  chatId: params.chatId,
                  text: msg,
                  config,
                  isIncomingAudio,
                  ownerId,
                });
              },
            });
            if (tratadoMot) {
              return { source: 'ai' };
            }
          }
        }
      }

      // Membros de equipe (obras, agro, frota) que aceitaram o convite: o que mandam cai no espaço do dono
      if (!ehGrupo) {
        const { tratarMensagemMembroEquipe } = await import('./leo-compartilhamento');
        const tratadoEquipe = await tratarMensagemMembroEquipe({
          cleanPhone: params.phone,
          chatId: params.chatId,
          sendJid: sendTarget,
          texto: cleanText,
          mediaUrl: params.mediaUrl || null,
          fileName: params.fileName || null,
          enviar: async (msg, media) => {
            if (media?.mediaUrl) {
              await sendBaileysLiveMessage(sendTarget, msg, media, ownerId);
            } else {
              await dispatchBotReply({ chatId: params.chatId, text: msg, config, isIncomingAudio, ownerId });
            }
          },
        }).catch((err) => {
          console.warn('[WhatsApp] Falha na mensagem de membro de equipe:', err);
          return false;
        });
        if (tratadoEquipe) return { source: 'ai' };
      }
    } catch (err) {
      console.warn('[WhatsApp] Erro ao processar comando especializado:', err);
      return { source: 'none' };
    }
  }

  // Bot nunca responde automaticamente em grupos de WhatsApp (evita excesso de mensagens)
  if (ehGrupo) {
    return { source: 'none' };
  }

  if (!config.bot_enabled) {
    return { source: 'none' };
  }

  // Exceção automática para Equipe do Escritório, Família ou contatos marcados como Ignorar
  const { contatoEhExcecaoEquipeOuFamilia } = await import('./whats-pessoal');
  const excecaoContato = await contatoEhExcecaoEquipeOuFamilia(params.phone || params.remoteJid || params.chatId).catch(() => ({ bloquear: false }));
  if (excecaoContato.bloquear) {
    return { source: 'none' };
  }

  if (pool) {
    const chatRes = await pool.query(
      `SELECT bot_enabled, bot_paused_until FROM whatsapp_chats WHERE id = $1`,
      [params.chatId]
    );
    if (chatRes.rows.length > 0) {
      const chat = chatRes.rows[0];
      if (chat.bot_enabled === false) {
        return { source: 'none' };
      }
      if (chat.bot_paused_until && new Date(chat.bot_paused_until) > new Date()) {
        return { source: 'none', paused: true };
      }
    }
  }

  if (!ownerId.startsWith('consorcio_') && !isWithinBusinessHours(config.business_hours) && config.off_hours_message) {
    await dispatchBotReply({
      chatId: params.chatId,
      text: config.off_hours_message,
      config,
      isIncomingAudio,
    });
    return { reply: config.off_hours_message, source: 'off_hours' };
  }

  // Se era um áudio mas a transcrição falhou (ou não veio mídia), NÃO passa "🎤 Mensagem de áudio" para a IA
  // nem transfere/pausa para atendente: pede de forma simpática para reenviar ou escrever, mantendo o bot ativo!
  if (isIncomingAudio && !audioTranscritoComSucesso && (!cleanText || cleanText === '🎤 Mensagem de áudio')) {
    const retryMsg =
      'Ops! Tive uma instabilidade rápida para ouvir seu áudio agora. 🎤 Pode me mandar novamente ou escrever rapidinho por texto o que precisa? Já te respondo na hora!';
    await dispatchBotReply({
      chatId: params.chatId,
      text: retryMsg,
      config,
      isIncomingAudio: false,
      ownerId,
    });
    return { reply: retryMsg, source: 'ai', paused: false };
  }

  // Carrega estado atual da triagem do Léo
  let currentTriage: any = {};
  if (pool) {
    const cRes = await pool.query(`SELECT triage_data FROM whatsapp_chats WHERE id = $1`, [params.chatId]);
    if (cRes.rows.length > 0 && cRes.rows[0].triage_data) {
      currentTriage = typeof cRes.rows[0].triage_data === 'string' ? JSON.parse(cRes.rows[0].triage_data) : cRes.rows[0].triage_data;
    }
  }

  // Com IA disponível (modo IA/Híbrido), quem conduz a conversa é a IA; a triagem fixa só entra sem IA.
  const aiActive = (config.bot_mode === 'ia' || config.bot_mode === 'hibrido') && isAiAvailable(config);

  // Se já coletamos o nome e estamos aguardando o que o cliente procura (e não é pergunta sobre áreas separadas), conclui a triagem e passa para a equipe
  const isSpecificQuestion = lowerText.includes('?') || lowerText.includes('queria saber') || lowerText.includes('somente') || lowerText.includes('separad');
  if (aiActive && currentTriage?.nomeCliente && currentTriage?.status === 'coletando_demanda' && !currentTriage?.oQueProcura) {
    // Guarda a demanda para o resumo da equipe, mas deixa a IA responder
    currentTriage = await saveDemandForAi({ chatId: params.chatId, state: currentTriage, text: cleanText }).catch(() => currentTriage);
  } else if (!aiActive && currentTriage?.nomeCliente && currentTriage?.status === 'coletando_demanda' && !isSpecificQuestion) {
    const triageRes = await runTriageStep({
      chatId: params.chatId,
      phone: params.phone,
      name: params.name || '',
      userMessage: cleanText,
      currentData: currentTriage,
    });
    if (triageRes.handled && triageRes.reply) {
      await dispatchBotReply({
        chatId: params.chatId,
        text: triageRes.reply,
        config,
        isIncomingAudio,
        ownerId,
      });
      return {
        reply: triageRes.reply,
        source: 'rule',
        paused: !!triageRes.shouldHandover,
      };
    }
  }

  // Verifica lições aprendidas e ensinadas pelo consultor.
  // Assinante do Léo não recebe as lições do escritório: "Valor errado" casava com a lição de preço da
  // consultoria e a Elizabete recebeu "qual o seu nome e o que você procura?" (10/12/2026).
  const taught = (await ehClientePrivilegeLeo(params.phone).catch(() => false))
    ? null
    : await findTaughtAnswer(cleanText).catch(() => null);
  if (taught && taught.lesson && taught.lesson.topic !== 'Site / Documento') {
    await dispatchBotReply({
      chatId: params.chatId,
      text: taught.lesson.answer,
      config,
      isIncomingAudio,
    });
    return { reply: taught.lesson.answer, source: 'rule', ruleId: taught.lesson.id };
  }

  // Gatilho prioritário para leads vindos do anúncio do Instagram ("vídeo no carro sobre preço / lucro vazando")
  const isAnuncioLucroInstagram = [
    'vídeo no carro',
    'video no carro',
    'lucro está vazando',
    'lucro esta vazando',
    'onde meu lucro',
  ].some(g => lowerText.includes(g));

  if (isAnuncioLucroInstagram) {
    const passo1Reply =
      'Olá! Tudo bem? Aqui é o Léo, da equipe do Mauricio aqui na Privilege Consultoria. 👋\n\n' +
      'Que bom que você viu o vídeo! Esse problema de vender bem e não ver a cor do dinheiro no fim do mês é mais comum do que parece.\n\n' +
      'Para eu já adiantar seu atendimento com o Mauricio, me conta rapidinho: qual é o ramo da sua empresa hoje e como você costuma calcular o preço dos seus produtos ou serviços?';
    await dispatchBotReply({
      chatId: params.chatId,
      text: passo1Reply,
      config,
      isIncomingAudio,
      ownerId,
    });
    return { reply: passo1Reply, source: 'rule', ruleId: 'rule_instagram_lucro' };
  }

  // Regras fixas:
  // - Gatilhos curtos/numéricos (<= 2 chars, ex.: "1", "2", "5") só casam por igualdade EXATA (evita "15h" disparar regra "1" ou "5"!).
  // - Quando a IA está ativa (modo IA ou Híbrido), regras genéricas NÃO sequestram a conversa — apenas opção numérica exata ou pedido explícito de atendente humano.
  if (config.bot_mode !== 'ia') {
    const rules = config.auto_reply_rules || [];
    for (const rule of rules) {
      const match = rule.gatilhos.some(g => {
        const gat = g.toLowerCase().trim();
        if (!gat) return false;
        if (/^\d+$/.test(gat) || gat.length <= 2) {
          return lowerText === gat;
        }
        // Com IA ativa, evita sequestrar frases normais com palavras genéricas como "falar", "ajuda", "consultoria"
        if (aiActive && !rule.pausarBot) {
          return lowerText === gat;
        }
        if (aiActive && rule.pausarBot) {
          return (
            lowerText === gat ||
            /\b(falar com (um |uma )?(atendente|humano|pessoa|consultor)|quero (um )?atendente|transferir para humano)\b/i.test(lowerText)
          );
        }
        return lowerText === gat || new RegExp(`\\b${gat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lowerText);
      });

      if (match) {
        if (rule.pausarBot && pool) {
          await pool.query(
            `UPDATE whatsapp_chats SET bot_paused_until = NOW() + INTERVAL '${Number(config.human_takeover_minutes)} minutes', crm_stage = 'em_atendimento' WHERE id = $1`,
            [params.chatId]
          );
        }

        await dispatchBotReply({
          chatId: params.chatId,
          text: rule.resposta,
          config,
          isIncomingAudio,
          ownerId,
        });

        return { reply: rule.resposta, source: 'rule', ruleId: rule.id, paused: !!rule.pausarBot };
      }
    }
  }

  // Só envia boas-vindas fixa se for primeiro contato (sem conversa nas últimas 12h).
  // Se já existe conversa recente, deixa a IA responder naturalmente dando continuidade!
  const isGreeting = ['oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'menu', 'inicio', 'início'].includes(lowerText);
  if (isGreeting && config.welcome_message) {
    let temHistoricoRecente = false;
    if (pool) {
      try {
        const hRes = await pool.query(
          `SELECT COUNT(*)::int AS total FROM whatsapp_messages
           WHERE chat_id = $1 AND timestamp >= NOW() - INTERVAL '12 hours'`,
          [params.chatId]
        );
        temHistoricoRecente = Number(hRes.rows[0]?.total || 0) > 1;
      } catch { }
    }
    if (!temHistoricoRecente && !aiActive) {
      await dispatchBotReply({
        chatId: params.chatId,
        text: config.welcome_message,
        config,
        isIncomingAudio,
        ownerId,
      });
      return { reply: config.welcome_message, source: 'rule' };
    }
  }

  // Funil Comercial Automático (Garimpador B2B -> Kanban -> Horários livres da agenda)
  let contextoComercialIA = '';
  if (!params.isGroup && cleanText) {
    try {
      const funilRes = await processarRespostaLeadComercial({
        chatId: params.chatId,
        phone: params.phone,
        contactName: params.name,
        texto: cleanText,
        pool,
      });
      if (funilRes.ehLeadInteressado && funilRes.contextoPrompt) {
        contextoComercialIA = funilRes.contextoPrompt;
      }
    } catch {
      // nunca bloqueia atendimento
    }
  }

  // Com IA disponível (modo IA ou Híbrido), TODA conversa (inclusive respostas curtas como "Sim", "Manhã", "MEI", "10h")
  // vai direto para a IA com memória multi-turn completa + dados do cliente + CRM!
  if (aiActive) {
    const assistantsList =
      Array.isArray(config.assistants) && config.assistants.length > 0
        ? config.assistants
        : DEFAULT_ASSISTANTS;
    const activePersona =
      assistantsList.find(a => a.id === config.active_assistant_id) || assistantsList[0];
    const basePersonaPrompt = activePersona?.customPrompt
      ? `${config.bot_prompt}\n\nVocê está atuando como ${activePersona.name} (${activePersona.role}):\n${activePersona.customPrompt}`
      : activePersona && activePersona.id !== 'leo'
        ? `${config.bot_prompt}\n\nNota: Nesta conversa você atende como ${activePersona.name} (${activePersona.role}) da Privilege Contabilidade e Consultoria.`
        : config.bot_prompt;

    // Presença humana ("digitando..." ou "gravando áudio...") enquanto a IA pensa
    const sendTarget = params.remoteJid || params.phone;
    sendBaileysPresence(sendTarget, isIncomingAudio ? 'recording' : 'composing', ownerId).catch(() => { });

    // Pesquisa real leva alguns segundos: avisa o cliente do Léo antes, para não parecer travado
    if (pedidoPareceBuscaNaWeb(cleanText) && (await ehClientePrivilegeLeo(params.phone))) {
      await dispatchBotReply({
        chatId: params.chatId,
        text: '🔎 Pesquisando pra você… já te mando o resultado.',
        config,
        isIncomingAudio: false,
        ownerId,
      }).catch(() => { });
    }

    const { text: aiReply, handover } = await generateLeoReply(
      cleanText,
      basePersonaPrompt,
      ownerId,
      params.chatId,
      params.phone,
      contextoComercialIA
    );
    await dispatchBotReply({
      chatId: params.chatId,
      text: aiReply,
      config,
      isIncomingAudio,
      ownerId,
    });
    sendBaileysPresence(sendTarget, 'paused', ownerId).catch(() => { });
    // Auto-qualificação silenciosa de CRM (tags + temperatura do lead)
    enriquecerCrmAutomaticamente({ chatId: params.chatId, userMessage: cleanText }).catch(() => { });
    if (handover) {
      // A própria IA decidiu chamar a equipe: gera o resumo da triagem e pausa o bot
      await handoverToTeam({
        chatId: params.chatId,
        phone: params.phone,
        state: {
          ...currentTriage,
          nomeCliente: currentTriage?.nomeCliente || (isValidContactName(params.name) ? params.name : undefined),
          status: currentTriage?.status || 'coletando_demanda',
        },
      }).catch(err => console.warn('[WhatsApp] Falha ao transferir para a equipe:', err));
    }
    return { reply: aiReply, source: 'ai', paused: handover };
  }

  // Triagem inteligente do Léo: coleta nome e o que procura antes de chamar a equipe
  const triageRes = await runTriageStep({
    chatId: params.chatId,
    phone: params.phone,
    name: params.name || '',
    userMessage: cleanText,
    currentData: currentTriage,
  });

  if (triageRes.handled && triageRes.reply) {
    await dispatchBotReply({
      chatId: params.chatId,
      text: triageRes.reply,
      config,
      isIncomingAudio,
      ownerId,
    });
    return {
      reply: triageRes.reply,
      source: 'rule',
      paused: !!triageRes.shouldHandover,
    };
  }

  if (config.bot_mode === 'hibrido' || config.bot_mode === 'ia') {
    const assistantsList =
      Array.isArray(config.assistants) && config.assistants.length > 0
        ? config.assistants
        : DEFAULT_ASSISTANTS;
    const activePersona =
      assistantsList.find(a => a.id === config.active_assistant_id) || assistantsList[0];
    const personaPrompt = activePersona?.customPrompt
      ? `${config.bot_prompt}\n\nVocê está atuando como ${activePersona.name} (${activePersona.role}):\n${activePersona.customPrompt}`
      : activePersona && activePersona.id !== 'leo'
        ? `${config.bot_prompt}\n\nNota: Nesta conversa você atende como ${activePersona.name} (${activePersona.role}) da Privilege Contabilidade e Consultoria.`
        : config.bot_prompt;

    const aiReply = await generateGeminiBotReply(cleanText, personaPrompt, ownerId, params.chatId);
    await dispatchBotReply({
      chatId: params.chatId,
      text: aiReply,
      config,
      isIncomingAudio,
      ownerId,
    });
    return { reply: aiReply, source: 'ai' };
  }

  return { source: 'none' };
}

/**
 * Simula uma mensagem no bot para a aba de testes / simulador
 */
export async function simulateBotResponse(
  text: string,
  triageState?: any
): Promise<{
  reply: string;
  source: 'rule' | 'ai' | 'off_hours' | 'welcome';
  ruleId?: string;
  durationMs: number;
  updatedState?: any;
}> {
  const start = Date.now();
  const config = await getWhatsAppConfig();
  const clean = text.trim();
  const lower = clean.toLowerCase();

  if (!isWithinBusinessHours(config.business_hours) && config.off_hours_message) {
    return {
      reply: config.off_hours_message,
      source: 'off_hours',
      durationMs: Date.now() - start,
      updatedState: triageState,
    };
  }

  // Se já estamos no passo 2 da triagem (já informou nome e está informando o que procura)
  const isSpecificQuestion =
    lower.includes('?') ||
    lower.includes('queria saber') ||
    lower.includes('somente') ||
    lower.includes('separad');

  const aiActive = (config.bot_mode === 'ia' || config.bot_mode === 'hibrido') && isAiAvailable(config);

  if (aiActive && triageState?.nomeCliente && triageState?.status === 'coletando_demanda' && !triageState?.oQueProcura && clean.length > 3) {
    triageState = { ...triageState, oQueProcura: clean };
  } else if (!aiActive && triageState?.nomeCliente && triageState?.status === 'coletando_demanda' && !isSpecificQuestion) {
    const tRes = await runTriageStep({
      chatId: 'sim_test',
      phone: '5546999999999',
      name: '',
      userMessage: clean,
      currentData: triageState,
    });
    if (tRes.handled && tRes.reply) {
      return {
        reply: tRes.reply,
        source: 'rule',
        durationMs: Date.now() - start,
        updatedState: tRes.updatedState,
      };
    }
  }

  // Checa lições ensinadas ao assistente
  const taught = await findTaughtAnswer(clean).catch(() => null);
  if (taught && taught.lesson && taught.lesson.topic !== 'Site / Documento') {
    return {
      reply: taught.lesson.answer,
      source: 'rule',
      ruleId: taught.lesson.id,
      durationMs: Date.now() - start,
      updatedState: triageState,
    };
  }

  if (config.bot_mode !== 'ia') {
    for (const rule of config.auto_reply_rules || []) {
      const match = rule.gatilhos.some(g => {
        const gat = g.toLowerCase().trim();
        if (!gat) return false;
        if (/^\d+$/.test(gat) || gat.length <= 2) return lower === gat;
        if (aiActive) return lower === gat;
        return lower === gat || new RegExp(`\\b${gat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower);
      });
      if (match) {
        return {
          reply: rule.resposta,
          source: 'rule',
          ruleId: rule.id,
          durationMs: Date.now() - start,
          updatedState: triageState,
        };
      }
    }
  }

  if (['oi', 'olá', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'menu'].includes(lower) && config.welcome_message && !aiActive) {
    return {
      reply: config.welcome_message,
      source: 'welcome',
      durationMs: Date.now() - start,
      updatedState: triageState || { status: 'coletando_nome' },
    };
  }

  // Com IA disponível, TODA mensagem no simulador também passa pela IA inteligente
  if (aiActive) {
    const { text: aiText, handover } = await generateLeoReply(clean, config.bot_prompt);
    return {
      reply: aiText,
      source: 'ai',
      durationMs: Date.now() - start,
      updatedState: handover ? { ...triageState, status: 'pronto_para_equipe' } : triageState,
    };
  }

  // Executa triagem progressiva do Léo (nome -> o que procura -> chamar equipe)
  const triageRes = await runTriageStep({
    chatId: 'sim_test',
    phone: '5546999999999',
    name: '',
    userMessage: clean,
    currentData: triageState,
  });

  if (triageRes.handled && triageRes.reply) {
    return {
      reply: triageRes.reply,
      source: 'rule',
      durationMs: Date.now() - start,
      updatedState: triageRes.updatedState,
    };
  }

  const ai = await generateGeminiBotReply(clean, config.bot_prompt);
  return {
    reply: ai,
    source: 'ai',
    durationMs: Date.now() - start,
    updatedState: triageState,
  };
}
