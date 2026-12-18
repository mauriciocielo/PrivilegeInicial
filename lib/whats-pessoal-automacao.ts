import db from './prisma';
import { getEmailDbPool } from './email-db';
import { generateText, stripJsonFences } from './ai-provider';
import { getWhatsAppConfig } from './whatsapp-service';
import { ensureBaileysConnected } from './baileys-manager';
import { getTodayBrtDateStr } from './whatsapp-agenda';
import {
  calcularIntervaloSeguroMs,
  ensureWhatsPessoalComercialTable,
  normalizarTelefoneBr,
  personalizarMensagemAbordagem,
  verificarCooldownRateLimitComercial,
} from './whats-pessoal-comercial';
import {
  enviarRespostaWhatsPessoal,
  estaNoHorarioComercial,
  getWhatsPessoalConfig,
} from './whats-pessoal';
import { getPerfilEstiloAprendido, montarBlocoPromptEstiloPessoal } from './whats-pessoal-perfil';

export type TipoBlacklist = 'telefone' | 'empresa' | 'cnpj';

export interface ItemBlacklistWhatsPessoal {
  id: string;
  ownerId: string;
  tipo: TipoBlacklist;
  valor: string;
  motivo: string;
  origem: 'manual' | 'opt_out';
  createdAt: string;
}

export interface WhatsPessoalAutomacaoConfig {
  ownerId: string;
  pesquisaAtiva: boolean;
  cidades: string;
  segmentos: string;
  limiteDiario: number;
  msgsPorMinuto: number;
  templateAbordagem: string;
  personalizarIa: boolean;
  enviarAudio: boolean;
  followupAtivo: boolean;
  followupDias: number[]; // ex: [2, 5, 10]
  resumoDiarioAtivo: boolean;
  resumoDiarioHora: string; // HH:MM
  resumoDiarioTelefone: string;
  pausaManualHoras: number;
  ultimaPesquisaData: string | null;
  ultimoResumoData: string | null;
}

export const DEFAULT_TEMPLATE_ABORDAGEM =
  'Oi {{nome}}, tudo bem? Tenho ajudado empresários da região — inclusive do segmento da {{empresa}} — a proteger margem com a Reforma Tributária e organizar caixa/crédito pagando menos juros. Faz sentido trocarmos uma ideia rápida de 15 min essa semana?';

let tabelasAutomacaoGarantidas = false;

export function defaultAutomacaoConfig(ownerId: string): WhatsPessoalAutomacaoConfig {
  return {
    ownerId,
    pesquisaAtiva: false,
    cidades: 'Pato Branco PR, Francisco Beltrão PR',
    segmentos: 'Indústria, Clínica médica, Construtora, Transportadora, Comércio atacadista',
    limiteDiario: 20,
    msgsPorMinuto: 2,
    templateAbordagem: DEFAULT_TEMPLATE_ABORDAGEM,
    personalizarIa: true,
    enviarAudio: false,
    followupAtivo: true,
    followupDias: [2, 5, 10],
    resumoDiarioAtivo: true,
    resumoDiarioHora: '18:30',
    resumoDiarioTelefone: '',
    pausaManualHoras: 24,
    ultimaPesquisaData: null,
    ultimoResumoData: null,
  };
}

export async function ensureWhatsPessoalAutomacaoTables(): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;
  if (tabelasAutomacaoGarantidas) return true;

  await ensureWhatsPessoalComercialTable();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_blacklist (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'telefone',
      valor TEXT NOT NULL,
      motivo TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'manual',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (owner_id, tipo, valor)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_pesquisa_config (
      owner_id TEXT PRIMARY KEY,
      pesquisa_ativa BOOLEAN NOT NULL DEFAULT FALSE,
      cidades TEXT NOT NULL DEFAULT '',
      segmentos TEXT NOT NULL DEFAULT '',
      limite_diario INT NOT NULL DEFAULT 20,
      msgs_por_minuto INT NOT NULL DEFAULT 2,
      template_abordagem TEXT NOT NULL DEFAULT '',
      personalizar_ia BOOLEAN NOT NULL DEFAULT TRUE,
      enviar_audio BOOLEAN NOT NULL DEFAULT FALSE,
      followup_ativo BOOLEAN NOT NULL DEFAULT TRUE,
      followup_dias JSONB NOT NULL DEFAULT '[2,5,10]'::jsonb,
      resumo_diario_ativo BOOLEAN NOT NULL DEFAULT TRUE,
      resumo_diario_hora TEXT NOT NULL DEFAULT '18:30',
      resumo_diario_telefone TEXT NOT NULL DEFAULT '',
      pausa_manual_horas INT NOT NULL DEFAULT 24,
      ultima_pesquisa_data TEXT,
      ultimo_resumo_data TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS whats_pessoal_pausas_manuais (
      owner_id TEXT NOT NULL,
      chat_id TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      pausado_ate TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (owner_id, chat_id)
    );
  `);

  await pool
    .query(
      `ALTER TABLE whats_pessoal_prospeccao
         ADD COLUMN IF NOT EXISTS followup_etapa INT NOT NULL DEFAULT 0,
         ADD COLUMN IF NOT EXISTS proximo_followup_em TIMESTAMPTZ,
         ADD COLUMN IF NOT EXISTS origem TEXT NOT NULL DEFAULT 'manual'`
    )
    .catch(() => {});

  tabelasAutomacaoGarantidas = true;
  return true;
}

export async function getAutomacaoConfig(ownerId: string): Promise<WhatsPessoalAutomacaoConfig> {
  const def = defaultAutomacaoConfig(ownerId);
  const pool = getEmailDbPool();
  if (!pool) return def;
  await ensureWhatsPessoalAutomacaoTables();

  const res = await pool.query(`SELECT * FROM whats_pessoal_pesquisa_config WHERE owner_id = $1`, [ownerId]);
  const r = res.rows[0];
  if (!r) return def;

  return {
    ownerId,
    pesquisaAtiva: Boolean(r.pesquisa_ativa),
    cidades: String(r.cidades || def.cidades),
    segmentos: String(r.segmentos || def.segmentos),
    limiteDiario: Math.min(50, Math.max(5, Number(r.limite_diario || 20))),
    msgsPorMinuto: Math.min(6, Math.max(1, Number(r.msgs_por_minuto || 2))),
    templateAbordagem: String(r.template_abordagem || def.templateAbordagem),
    personalizarIa: r.personalizar_ia !== false,
    enviarAudio: Boolean(r.enviar_audio),
    followupAtivo: r.followup_ativo !== false,
    followupDias: Array.isArray(r.followup_dias) && r.followup_dias.length > 0 ? r.followup_dias.map(Number) : [2, 5, 10],
    resumoDiarioAtivo: r.resumo_diario_ativo !== false,
    resumoDiarioHora: String(r.resumo_diario_hora || '18:30'),
    resumoDiarioTelefone: String(r.resumo_diario_telefone || ''),
    pausaManualHoras: Math.min(168, Math.max(1, Number(r.pausa_manual_horas || 24))),
    ultimaPesquisaData: r.ultima_pesquisa_data || null,
    ultimoResumoData: r.ultimo_resumo_data || null,
  };
}

export async function saveAutomacaoConfig(
  ownerId: string,
  partial: Partial<WhatsPessoalAutomacaoConfig>
): Promise<WhatsPessoalAutomacaoConfig> {
  const atual = await getAutomacaoConfig(ownerId);
  const next: WhatsPessoalAutomacaoConfig = {
    ...atual,
    ...partial,
    ownerId,
    limiteDiario: Math.min(50, Math.max(5, Number(partial.limiteDiario ?? atual.limiteDiario))),
    msgsPorMinuto: Math.min(6, Math.max(1, Number(partial.msgsPorMinuto ?? atual.msgsPorMinuto))),
    pausaManualHoras: Math.min(168, Math.max(1, Number(partial.pausaManualHoras ?? atual.pausaManualHoras))),
    templateAbordagem: (partial.templateAbordagem ?? atual.templateAbordagem).trim() || DEFAULT_TEMPLATE_ABORDAGEM,
  };

  const pool = getEmailDbPool();
  if (!pool) return next;
  await ensureWhatsPessoalAutomacaoTables();

  await pool.query(
    `INSERT INTO whats_pessoal_pesquisa_config (
       owner_id, pesquisa_ativa, cidades, segmentos, limite_diario, msgs_por_minuto,
       template_abordagem, personalizar_ia, enviar_audio, followup_ativo, followup_dias,
       resumo_diario_ativo, resumo_diario_hora, resumo_diario_telefone, pausa_manual_horas,
       ultima_pesquisa_data, ultimo_resumo_data, updated_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17,NOW())
     ON CONFLICT (owner_id) DO UPDATE SET
       pesquisa_ativa = EXCLUDED.pesquisa_ativa,
       cidades = EXCLUDED.cidades,
       segmentos = EXCLUDED.segmentos,
       limite_diario = EXCLUDED.limite_diario,
       msgs_por_minuto = EXCLUDED.msgs_por_minuto,
       template_abordagem = EXCLUDED.template_abordagem,
       personalizar_ia = EXCLUDED.personalizar_ia,
       enviar_audio = EXCLUDED.enviar_audio,
       followup_ativo = EXCLUDED.followup_ativo,
       followup_dias = EXCLUDED.followup_dias,
       resumo_diario_ativo = EXCLUDED.resumo_diario_ativo,
       resumo_diario_hora = EXCLUDED.resumo_diario_hora,
       resumo_diario_telefone = EXCLUDED.resumo_diario_telefone,
       pausa_manual_horas = EXCLUDED.pausa_manual_horas,
       ultima_pesquisa_data = EXCLUDED.ultima_pesquisa_data,
       ultimo_resumo_data = EXCLUDED.ultimo_resumo_data,
       updated_at = NOW()`,
    [
      next.ownerId,
      next.pesquisaAtiva,
      next.cidades,
      next.segmentos,
      next.limiteDiario,
      next.msgsPorMinuto,
      next.templateAbordagem,
      next.personalizarIa,
      next.enviarAudio,
      next.followupAtivo,
      JSON.stringify(next.followupDias),
      next.resumoDiarioAtivo,
      next.resumoDiarioHora,
      next.resumoDiarioTelefone,
      next.pausaManualHoras,
      next.ultimaPesquisaData,
      next.ultimoResumoData,
    ]
  );

  return next;
}

// ─── BLACKLIST ("NÃO CHAMAR") ────────────────────────────────────────────────

function normalizarValorBlacklist(tipo: TipoBlacklist, valor: string): string {
  const clean = (valor || '').trim();
  if (tipo === 'telefone') return normalizarTelefoneBr(clean);
  if (tipo === 'cnpj') return clean.replace(/\D/g, '');
  return clean
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export async function listarBlacklist(ownerId: string): Promise<ItemBlacklistWhatsPessoal[]> {
  const pool = getEmailDbPool();
  if (!pool) return [];
  await ensureWhatsPessoalAutomacaoTables();

  const res = await pool.query(
    `SELECT * FROM whats_pessoal_blacklist WHERE owner_id = $1 ORDER BY created_at DESC LIMIT 300`,
    [ownerId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    ownerId: r.owner_id,
    tipo: (r.tipo || 'telefone') as TipoBlacklist,
    valor: r.valor,
    motivo: r.motivo || '',
    origem: (r.origem === 'opt_out' ? 'opt_out' : 'manual') as 'manual' | 'opt_out',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
  }));
}

export async function adicionarBlacklist(
  ownerId: string,
  input: { tipo: TipoBlacklist; valor: string; motivo?: string; origem?: 'manual' | 'opt_out' }
): Promise<ItemBlacklistWhatsPessoal | null> {
  const norm = normalizarValorBlacklist(input.tipo, input.valor);
  if (!norm) return null;
  const id = `wpbl_${ownerId}_${input.tipo}_${norm}`.slice(0, 120);
  const motivo = (input.motivo || '').trim().slice(0, 180);
  const origem = input.origem === 'opt_out' ? 'opt_out' : 'manual';

  const pool = getEmailDbPool();
  if (pool) {
    await ensureWhatsPessoalAutomacaoTables();
    await pool.query(
      `INSERT INTO whats_pessoal_blacklist (id, owner_id, tipo, valor, motivo, origem, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,NOW())
       ON CONFLICT (owner_id, tipo, valor) DO UPDATE SET
         motivo = COALESCE(NULLIF(EXCLUDED.motivo, ''), whats_pessoal_blacklist.motivo),
         origem = EXCLUDED.origem`,
      [id, ownerId, input.tipo, norm, motivo, origem]
    );

    // Se bloqueou um telefone, pausa/cancela automaticamente qualquer lead pendente na prospecção
    if (input.tipo === 'telefone' && norm.length >= 8) {
      await pool
        .query(
          `UPDATE whats_pessoal_prospeccao
              SET status = 'pausado', proximo_followup_em = NULL, erro = 'Na lista Não Chamar'
            WHERE owner_id = $1 AND RIGHT(telefone, 8) = $2`,
          [ownerId, norm.slice(-8)]
        )
        .catch(() => {});
    }
  }

  return { id, ownerId, tipo: input.tipo, valor: norm, motivo, origem, createdAt: new Date().toISOString() };
}

export async function removerBlacklist(ownerId: string, id: string): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureWhatsPessoalAutomacaoTables();
  await pool.query(`DELETE FROM whats_pessoal_blacklist WHERE owner_id = $1 AND id = $2`, [ownerId, id]);
}

/**
 * Verifica se um possível lead está proibido de ser chamado:
 * 1) Lista explícita "Não Chamar" (telefone, empresa ou CNPJ),
 * 2) Já é cliente ativo cadastrado no sistema (Empresa),
 * 3) Já tem conversa recente no WhatsApp pessoal.
 */
export async function estaBloqueadoParaProspeccao(
  ownerId: string,
  candidato: { telefone?: string; empresa?: string; cnpj?: string }
): Promise<{ bloqueado: boolean; motivo?: string }> {
  const telNorm = normalizarTelefoneBr(candidato.telefone || '');
  const telTail8 = telNorm.slice(-8);
  const empNorm = normalizarValorBlacklist('empresa', candidato.empresa || '');
  const cnpjNorm = normalizarValorBlacklist('cnpj', candidato.cnpj || '');

  const blacklist = await listarBlacklist(ownerId);
  for (const b of blacklist) {
    if (b.tipo === 'telefone' && telTail8.length === 8 && b.valor.endsWith(telTail8)) {
      return { bloqueado: true, motivo: `Telefone na lista Não Chamar (${b.motivo || b.origem})` };
    }
    if (b.tipo === 'cnpj' && cnpjNorm && b.valor === cnpjNorm) {
      return { bloqueado: true, motivo: 'CNPJ na lista Não Chamar' };
    }
    if (b.tipo === 'empresa' && empNorm && b.valor.length >= 3 && empNorm.includes(b.valor)) {
      return { bloqueado: true, motivo: `Empresa "${b.valor}" na lista Não Chamar` };
    }
  }

  // Nunca prospectar empresas que já são clientes cadastradas no sistema
  try {
    const empresasAtivas = await db.empresa.findMany({
      select: { nomeFantasia: true, razaoSocial: true, telefone: true, cnpj: true },
    });
    for (const e of empresasAtivas) {
      const eTel = normalizarTelefoneBr(e.telefone || '');
      if (telTail8.length === 8 && eTel.endsWith(telTail8)) {
        return { bloqueado: true, motivo: `Já é cliente cadastrado (${e.nomeFantasia || e.razaoSocial})` };
      }
      const eCnpj = (e.cnpj || '').replace(/\D/g, '');
      if (cnpjNorm && eCnpj && eCnpj === cnpjNorm) {
        return { bloqueado: true, motivo: `CNPJ já é cliente cadastrado (${e.nomeFantasia || e.razaoSocial})` };
      }
      const eNome = normalizarValorBlacklist('empresa', e.nomeFantasia || e.razaoSocial || '');
      if (empNorm && eNome.length >= 4 && (empNorm.includes(eNome) || eNome.includes(empNorm))) {
        return { bloqueado: true, motivo: `Já é cliente cadastrado (${e.nomeFantasia || e.razaoSocial})` };
      }
    }
  } catch {
    // silencioso
  }

  return { bloqueado: false };
}

// ─── OPT-OUT & PASSAGEM DE BASTÃO SILENCIOSA ─────────────────────────────────

const OPT_OUT_REGEX =
  /\b(n[aã]o\s+tenho\s+interesse|sem\s+interesse|n[aã]o\s+quero|pare\s+de\s+(mandar|enviar|chamar)|n[aã]o\s+me\s+(mande|chame|envie)\s+mais|remova\s+meu\s+n[uú]mero|tirar\s+meu\s+n[uú]mero|descadastrar|sair\s+da\s+lista|n[aã]o\s+autorizo|pode\s+parar)\b/i;

export function detectarOptOut(texto: string): boolean {
  return OPT_OUT_REGEX.test((texto || '').trim());
}

export async function registrarPausaManualChat(ownerId: string, chatId: string, phone: string): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  await ensureWhatsPessoalAutomacaoTables();
  const cfg = await getAutomacaoConfig(ownerId).catch(() => defaultAutomacaoConfig(ownerId));
  const horas = cfg.pausaManualHoras || 24;

  await pool
    .query(
      `INSERT INTO whats_pessoal_pausas_manuais (owner_id, chat_id, phone, pausado_ate, updated_at)
       VALUES ($1, $2, $3, NOW() + ($4 || ' hours')::interval, NOW())
       ON CONFLICT (owner_id, chat_id) DO UPDATE SET
         pausado_ate = NOW() + ($4 || ' hours')::interval,
         updated_at = NOW()`,
      [ownerId, chatId, phone, String(horas)]
    )
    .catch(() => {});

  // Cancela follow-ups pendentes para esse telefone (você assumiu a conversa)
  const tail8 = (phone || '').replace(/\D/g, '').slice(-8);
  if (tail8.length === 8) {
    await pool
      .query(
        `UPDATE whats_pessoal_prospeccao
            SET proximo_followup_em = NULL, ultima_interacao_em = NOW()
          WHERE owner_id = $1 AND RIGHT(telefone, 8) = $2`,
        [ownerId, tail8]
      )
      .catch(() => {});
  }
}

export async function chatEstaEmPausaManual(ownerId: string, chatId: string): Promise<boolean> {
  const pool = getEmailDbPool();
  if (!pool) return false;
  await ensureWhatsPessoalAutomacaoTables();
  const res = await pool
    .query(
      `SELECT pausado_ate FROM whats_pessoal_pausas_manuais
        WHERE owner_id = $1 AND chat_id = $2 AND pausado_ate > NOW()
        LIMIT 1`,
      [ownerId, chatId]
    )
    .catch(() => null);
  return Boolean(res?.rows?.length);
}

// ─── VALIDAÇÃO DE NÚMERO NO WHATSAPP (ANTI-BAN) ──────────────────────────────

export async function validarNumeroNoWhatsApp(
  ownerId: string,
  telefone: string
): Promise<{ valido: boolean; motivo?: string }> {
  const tel = normalizarTelefoneBr(telefone);
  if (tel.length < 12) return { valido: false, motivo: 'Número inválido' };

  try {
    const sock = await ensureBaileysConnected(false, ownerId).catch(() => null);
    if (!sock || typeof sock.onWhatsApp !== 'function') {
      // Se sessão estiver em modo fila/serverless, não bloqueia o envio
      return { valido: true };
    }
    const check = await sock.onWhatsApp(`${tel}@s.whatsapp.net`).catch(() => null);
    if (Array.isArray(check) && check.length > 0) {
      const exists = Boolean(check[0]?.exists);
      return exists ? { valido: true } : { valido: false, motivo: 'Número não possui conta no WhatsApp' };
    }
    return { valido: true };
  } catch {
    return { valido: true };
  }
}

// ─── PESQUISA DIÁRIA DE LEADS B2B ────────────────────────────────────────────

export async function executarPesquisaDiariaLeads(
  ownerId: string,
  forcar = false
): Promise<{
  ok: boolean;
  encontrados: number;
  adicionados: number;
  bloqueados: number;
  jaRodouHoje?: boolean;
  mensagem?: string;
}> {
  const cfg = await getAutomacaoConfig(ownerId);
  const hoje = getTodayBrtDateStr();
  if (!forcar && cfg.ultimaPesquisaData === hoje) {
    return { ok: true, encontrados: 0, adicionados: 0, bloqueados: 0, jaRodouHoje: true };
  }

  const cidades = cfg.cidades.trim() || 'Pato Branco PR';
  const segmentos = cfg.segmentos.trim() || 'Indústria, Comércio, Serviços';
  const metaQtd = Math.min(25, Math.max(5, cfg.limiteDiario));

  const [cfgOwner, cfgDefault] = await Promise.all([
    getWhatsAppConfig(ownerId).catch(() => null),
    getWhatsAppConfig('default').catch(() => null),
  ]);

  const ai = await generateText({
    system: [
      'Você é um pesquisador comercial B2B no Brasil.',
      'Use a busca na internet para encontrar empresas REAIS e públicas com telefone celular/WhatsApp divulgado em sites, Instagram, Google ou diretórios públicos.',
      'NUNCA invente telefones fictícios (como 99999-0000). Só inclua empresas cujo telefone real apareceu na pesquisa.',
      'Retorne APENAS um JSON válido no formato:',
      '{ "leads": [ { "nome": "Nome do responsável ou da empresa", "empresa": "Nome da empresa", "telefone": "5546999998888", "segmento": "Segmento", "cnpj": "" } ] }',
    ].join('\n'),
    prompt: `Pesquise até ${metaQtd} empresas reais nas cidades [${cidades}] nos segmentos [${segmentos}] que tenham WhatsApp/celular comercial público divulgado.`,
    webSearch: true,
    temperature: 0.25,
    maxTokens: 1600,
    configs: [cfgOwner, cfgDefault],
  }).catch(() => ({ text: null }));

  const raw = ai?.text ? stripJsonFences(ai.text) : '';
  let candidatos: Array<{ nome?: string; empresa?: string; telefone?: string; segmento?: string; cnpj?: string }> = [];
  if (raw) {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(raw.slice(start, end + 1));
        if (Array.isArray(parsed?.leads)) candidatos = parsed.leads;
      } catch {
        // silencioso
      }
    }
  }

  const pool = getEmailDbPool();
  let adicionados = 0;
  let bloqueados = 0;

  if (pool) {
    await ensureWhatsPessoalAutomacaoTables();
    for (const c of candidatos) {
      const tel = normalizarTelefoneBr(c.telefone || '');
      // Exige celular BR (13 dígitos com 9 ou 12 dígitos) e bloqueia padrões obviamente falsos
      if (tel.length < 12 || /(\d)\1{6,}/.test(tel)) continue;

      const check = await estaBloqueadoParaProspeccao(ownerId, {
        telefone: tel,
        empresa: c.empresa || c.nome,
        cnpj: c.cnpj,
      });
      if (check.bloqueado) {
        bloqueados++;
        continue;
      }

      const id = `wpc_${ownerId}_${tel}`.slice(0, 120);
      const nome = String(c.nome || c.empresa || `Contato ${tel.slice(-4)}`).trim().slice(0, 120);
      const empresa = String(c.empresa || '').trim().slice(0, 120);
      const segmento = String(c.segmento || '').trim().slice(0, 80);

      const ins = await pool.query(
        `INSERT INTO whats_pessoal_prospeccao (id, owner_id, nome, telefone, empresa, segmento, status, origem, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,'fila','pesquisa_diaria',NOW())
         ON CONFLICT (owner_id, telefone) DO NOTHING`,
        [id, ownerId, nome, tel, empresa, segmento]
      );
      if ((ins.rowCount || 0) > 0) adicionados++;
    }
  }

  await saveAutomacaoConfig(ownerId, { ultimaPesquisaData: hoje });

  return {
    ok: true,
    encontrados: candidatos.length,
    adicionados,
    bloqueados,
    mensagem:
      adicionados > 0
        ? `${adicionados} novo(s) lead(s) adicionado(s) à fila (${bloqueados} filtrado(s) por Blacklist/clientes ativos).`
        : `Pesquisa concluída (${candidatos.length} encontrado(s), ${bloqueados} bloqueado(s)/já na lista).`,
  };
}

// ─── FOLLOW-UP AUTOMÁTICO (D+2, D+5, D+10) ──────────────────────────────────

export async function agendarProximoFollowupLead(
  ownerId: string,
  leadId: string,
  etapaAtual: number
): Promise<void> {
  const pool = getEmailDbPool();
  if (!pool) return;
  const cfg = await getAutomacaoConfig(ownerId);
  if (!cfg.followupAtivo || etapaAtual >= cfg.followupDias.length) {
    await pool.query(
      `UPDATE whats_pessoal_prospeccao SET proximo_followup_em = NULL WHERE owner_id = $1 AND id = $2`,
      [ownerId, leadId]
    );
    return;
  }
  const dias = Math.max(1, Number(cfg.followupDias[etapaAtual] || 3));
  await pool.query(
    `UPDATE whats_pessoal_prospeccao
        SET proximo_followup_em = NOW() + ($3 || ' days')::interval
      WHERE owner_id = $1 AND id = $2`,
    [ownerId, leadId, String(dias)]
  );
}

export async function dispararProximoFollowupPendente(ownerId: string): Promise<{
  enviado: boolean;
  leadNome?: string;
  etapa?: number;
  motivo?: string;
}> {
  const cfg = await getAutomacaoConfig(ownerId);
  if (!cfg.followupAtivo) return { enviado: false, motivo: 'Follow-up desativado' };

  const rate = await verificarCooldownRateLimitComercial(ownerId, cfg.msgsPorMinuto);
  if (!rate.liberado) {
    return { enviado: false, motivo: `Rate-limit: aguardar ${rate.aguardarSegundos}s` };
  }

  const pool = getEmailDbPool();
  if (!pool) return { enviado: false, motivo: 'Banco indisponível' };
  await ensureWhatsPessoalAutomacaoTables();

  const res = await pool.query(
    `SELECT * FROM whats_pessoal_prospeccao
      WHERE owner_id = $1
        AND status = 'enviado'
        AND proximo_followup_em IS NOT NULL
        AND proximo_followup_em <= NOW()
      ORDER BY proximo_followup_em ASC
      LIMIT 1`,
    [ownerId]
  );
  const lead = res.rows[0];
  if (!lead) return { enviado: false, motivo: 'Nenhum follow-up vencido agora' };

  const checkBloq = await estaBloqueadoParaProspeccao(ownerId, {
    telefone: lead.telefone,
    empresa: lead.empresa,
  });
  if (checkBloq.bloqueado) {
    await pool.query(
      `UPDATE whats_pessoal_prospeccao SET status = 'pausado', proximo_followup_em = NULL WHERE id = $1`,
      [lead.id]
    );
    return { enviado: false, motivo: checkBloq.motivo };
  }

  const etapaAtual = Number(lead.followup_etapa || 0);
  const proximaEtapa = etapaAtual + 1;
  const ehUltima = proximaEtapa >= cfg.followupDias.length;

  const [cfgOwner, cfgDefault, wpCfg, estiloAprendido] = await Promise.all([
    getWhatsAppConfig(ownerId).catch(() => null),
    getWhatsAppConfig('default').catch(() => null),
    getWhatsPessoalConfig(ownerId),
    getPerfilEstiloAprendido(ownerId).catch(() => ({ ativo: false, perfil: null })),
  ]);
  const blocoEstilo = montarBlocoPromptEstiloPessoal(estiloAprendido.perfil, estiloAprendido.ativo);

  const estiloEtapa =
    proximaEtapa === 1
      ? 'Toque curto e humano de empresário para empresário (2 linhas). Reconheça a correria da rotina e pergunte de forma leve se faz sentido 15 min essa semana. Sem cobrança.'
      : ehUltima
        ? 'Mensagem final de encerramento elegante ("breakup message" de alta conversão, 2-3 linhas): diga com leveza que não quer tomar o tempo nem insistir, então vai encerrar por aqui, mas deixa a porta aberta caso queira revisar caixa, impostos ou crédito mais pra frente.'
        : 'Follow-up de alto valor (2-3 linhas): traga um gancho concreto e atual (ex.: preparação do caixa/preço para a Reforma Tributária IBS/CBS ou troca de dívida cara por crédito/consórcio planejado) e feche com pergunta leve de baixo atrito.';

  const ai = await generateText({
    system: [
      `Você é um consultor empresarial sênior fazendo follow-up comercial no WhatsApp (tom leve, seguro, humano, zero cara de telemarketing). ${estiloEtapa}`,
      blocoEstilo ? `\n${blocoEstilo}` : '',
      'Retorne APENAS o texto final da mensagem.',
    ]
      .filter(Boolean)
      .join('\n'),
    prompt: `Lead: ${lead.nome}${lead.empresa ? ` (${lead.empresa})` : ''}\nConsultor: ${wpCfg.nomeDono || 'Consultor Empresarial'}\nMensagem inicial anterior: ${lead.mensagem_enviada || 'Abordagem de consultoria'}`,
    temperature: 0.65,
    maxTokens: 220,
    configs: [cfgOwner, cfgDefault],
  }).catch(() => ({ text: null }));

  const primeiroNome = String(lead.nome || '').trim().split(/\s+/)[0] || '';
  const textoFollowup =
    ai?.text?.trim() ||
    (ehUltima
      ? `Oi ${primeiroNome}, não quero tomar seu tempo nem ser insistente, então vou encerrar por aqui. Se mais pra frente quiser olhar caixa, impostos ou crédito com calma, é só me chamar!`
      : proximaEtapa === 1
        ? `Oi ${primeiroNome}, sei que a rotina é corrida — só subindo aqui pra não se perder. Faz sentido trocarmos uma ideia rápida de 15 min essa semana?`
        : `Oi ${primeiroNome}, tudo bem? Tenho visto muita empresa perdendo margem na virada da Reforma Tributária e em juros de giro. Se quiser, te mostro em 15 min o que já estamos aplicando por aqui.`);

  const sendRes = await enviarRespostaWhatsPessoal({
    ownerId,
    target: lead.telefone,
    texto: textoFollowup,
    comoAudio: false,
  });

  if (sendRes.sent || sendRes.queued) {
    await pool.query(
      `UPDATE whats_pessoal_prospeccao
          SET followup_etapa = $2,
              enviado_em = NOW(),
              ultima_interacao_em = NOW()
        WHERE id = $1`,
      [lead.id, proximaEtapa]
    );
    await agendarProximoFollowupLead(ownerId, lead.id, proximaEtapa);
    return { enviado: true, leadNome: lead.nome, etapa: proximaEtapa };
  }

  return { enviado: false, motivo: sendRes.error || 'Falha no envio do follow-up' };
}

// ─── BRIEFING EXECUTIVO DIÁRIO ───────────────────────────────────────────────

export async function enviarBriefingDiarioWhatsPessoal(
  ownerId: string,
  forcar = false
): Promise<{ enviado: boolean; texto: string; motivo?: string }> {
  const cfg = await getAutomacaoConfig(ownerId);
  const wpCfg = await getWhatsPessoalConfig(ownerId);
  const hoje = getTodayBrtDateStr();

  if (!forcar && cfg.ultimoResumoData === hoje) {
    return { enviado: false, texto: '', motivo: 'Briefing já enviado hoje' };
  }

  const pool = getEmailDbPool();
  if (!pool) return { enviado: false, texto: '', motivo: 'Banco indisponível' };
  await ensureWhatsPessoalAutomacaoTables();

  const [prospRes, triagemRes] = await Promise.all([
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE origem = 'pesquisa_diaria' AND created_at >= CURRENT_DATE)::int AS pesquisados_hoje,
         COUNT(*) FILTER (WHERE enviado_em >= CURRENT_DATE)::int AS abordados_hoje,
         COUNT(*) FILTER (WHERE status IN ('respondeu', 'qualificado', 'agendado') AND ultima_interacao_em >= CURRENT_DATE)::int AS responderam_hoje,
         COUNT(*) FILTER (WHERE status = 'agendado' AND ultima_interacao_em >= CURRENT_DATE)::int AS agendados_hoje,
         COUNT(*) FILTER (WHERE status = 'fila')::int AS na_fila
       FROM whats_pessoal_prospeccao
       WHERE owner_id = $1`,
      [ownerId]
    ),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'pendente')::int AS pendentes,
         COUNT(*) FILTER (WHERE status = 'pendente' AND urgencia IN ('alta', 'urgente'))::int AS urgentes,
         COUNT(*) FILTER (WHERE status = 'enviado_auto' AND created_at >= CURRENT_DATE)::int AS auto_hoje
       FROM whats_pessoal_triagem
       WHERE owner_id = $1`,
      [ownerId]
    ),
  ]);

  const p = prospRes.rows[0] || {};
  const t = triagemRes.rows[0] || {};

  const texto = [
    `📊 *Briefing Diário · Whats Pessoal (${hoje})*`,
    `• *Prospecção hoje:* ${p.pesquisados_hoje || 0} novos pesquisados · ${p.abordados_hoje || 0} chamados · ${p.na_fila || 0} na fila`,
    `• *Retorno comercial:* ${p.responderam_hoje || 0} responderam · ${p.agendados_hoje || 0} reunião(ões) agendada(s)`,
    `• *Secretária IA hoje:* ${t.auto_hoje || 0} respondidas no automático`,
    `• *Aguardando seu OK:* ${t.pendentes || 0} conversa(s) (${t.urgentes || 0} urgente/alta)`,
  ].join('\n');

  const destino = normalizarTelefoneBr(
    cfg.resumoDiarioTelefone || wpCfg.notificarUrgenciaTelefone || ''
  );
  if (destino.length < 12) {
    return {
      enviado: false,
      texto,
      motivo: 'Configure o telefone para receber o Briefing Diário na aba Comercial.',
    };
  }

  const sendRes = await enviarRespostaWhatsPessoal({
    ownerId,
    target: destino,
    texto,
    comoAudio: false,
  });

  if (sendRes.sent || sendRes.queued) {
    await saveAutomacaoConfig(ownerId, { ultimoResumoData: hoje });
    return { enviado: true, texto };
  }
  return { enviado: false, texto, motivo: sendRes.error || 'Falha ao enviar briefing' };
}

// ─── ORQUESTRADOR DO CRON DIÁRIO ─────────────────────────────────────────────

export async function executarCicloAutomacaoWhatsPessoal(ownerIdFiltro?: string) {
  const pool = getEmailDbPool();
  if (!pool) return { ok: false, processados: 0 };
  await ensureWhatsPessoalAutomacaoTables();

  const rows = ownerIdFiltro
    ? [{ owner_id: ownerIdFiltro }]
    : (
        await pool.query(
          `SELECT owner_id FROM whats_pessoal_pesquisa_config
            WHERE pesquisa_ativa = TRUE OR followup_ativo = TRUE OR resumo_diario_ativo = TRUE`
        )
      ).rows;

  const relatorio: Array<Record<string, any>> = [];
  const agora = new Date();
  const brt = new Date(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  const hmAtual = `${String(brt.getHours()).padStart(2, '0')}:${String(brt.getMinutes()).padStart(2, '0')}`;

  for (const row of rows) {
    const ownerId = row.owner_id;
    const wpCfg = await getWhatsPessoalConfig(ownerId);
    const autoCfg = await getAutomacaoConfig(ownerId);
    const noHorario = estaNoHorarioComercial(wpCfg, agora);
    const itemLog: Record<string, any> = { ownerId, noHorario };

    // 1. Pesquisa diária de novos leads (1x por dia, em horário comercial)
    if (autoCfg.pesquisaAtiva && noHorario) {
      itemLog.pesquisa = await executarPesquisaDiariaLeads(ownerId, false);
    }

    // 2. Disparo automático respeitando teto diário e limite/min (1 contato por ciclo do cron)
    if (autoCfg.pesquisaAtiva && noHorario) {
      const hojeCountRes = await pool.query(
        `SELECT COUNT(*)::int AS total FROM whats_pessoal_prospeccao
          WHERE owner_id = $1 AND enviado_em >= CURRENT_DATE`,
        [ownerId]
      );
      const enviadosHoje = Number(hojeCountRes.rows[0]?.total || 0);
      const rate = await verificarCooldownRateLimitComercial(ownerId, autoCfg.msgsPorMinuto);

      if (enviadosHoje < autoCfg.limiteDiario && rate.liberado) {
        const nextLeadRes = await pool.query(
          `SELECT * FROM whats_pessoal_prospeccao
            WHERE owner_id = $1 AND status = 'fila'
            ORDER BY created_at ASC
            LIMIT 1`,
          [ownerId]
        );
        const lead = nextLeadRes.rows[0];
        if (lead) {
          const checkBloq = await estaBloqueadoParaProspeccao(ownerId, {
            telefone: lead.telefone,
            empresa: lead.empresa,
          });
          if (checkBloq.bloqueado) {
            await pool.query(
              `UPDATE whats_pessoal_prospeccao SET status = 'pausado', erro = $2 WHERE id = $1`,
              [lead.id, checkBloq.motivo || 'Bloqueado']
            );
          } else {
            const checkWa = await validarNumeroNoWhatsApp(ownerId, lead.telefone);
            if (!checkWa.valido) {
              await pool.query(
                `UPDATE whats_pessoal_prospeccao SET status = 'erro', erro = $2 WHERE id = $1`,
                [lead.id, checkWa.motivo || 'Sem WhatsApp']
              );
            } else {
              const msg = await personalizarMensagemAbordagem({
                ownerId,
                template: autoCfg.templateAbordagem,
                lead: { nome: lead.nome || '', empresa: lead.empresa || '', segmento: lead.segmento || '' },
                personalizarComIa: autoCfg.personalizarIa,
                nomeDono: wpCfg.nomeDono,
              });
              const sent = await enviarRespostaWhatsPessoal({
                ownerId,
                target: lead.telefone,
                texto: msg,
                comoAudio: autoCfg.enviarAudio,
              });
              if (sent.sent || sent.queued) {
                await pool.query(
                  `UPDATE whats_pessoal_prospeccao
                      SET status = 'enviado',
                          mensagem_enviada = $2,
                          enviar_como_audio = $3,
                          enviado_em = NOW(),
                          ultima_interacao_em = NOW()
                    WHERE id = $1`,
                  [lead.id, msg, sent.enviadoComoAudio]
                );
                await agendarProximoFollowupLead(ownerId, lead.id, 0);
                itemLog.disparo = { ok: true, lead: lead.nome };
              }
            }
          }
        }
      }
    }

    // 3. Follow-ups vencidos (D+2, D+5, D+10) em horário comercial
    if (autoCfg.followupAtivo && noHorario) {
      itemLog.followup = await dispararProximoFollowupPendente(ownerId);
    }

    // 4. Briefing executivo diário no horário configurado
    if (autoCfg.resumoDiarioAtivo && hmAtual >= (autoCfg.resumoDiarioHora || '18:30')) {
      itemLog.briefing = await enviarBriefingDiarioWhatsPessoal(ownerId, false);
    }

    relatorio.push(itemLog);
  }

  return { ok: true, processados: relatorio.length, relatorio };
}

export { calcularIntervaloSeguroMs };
