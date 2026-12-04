// ============================================================
// PRIVILEGE LÉO — CLÍNICAS & CONTROLE DE PACIENTES (DB + WHATSAPP)
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import { sendBaileysLiveMessage } from './baileys-manager';
import { encontrarSessaoAdminPorNumero } from './nfse/enviar-whatsapp-nfse';
import { mesmoTelefone, normalizarTelefoneConvite, resolverChavesModuloWeb } from './leo-compartilhamento';
import {
  auxiliarTheoPreenchimentoClinicaLocal,
  calcularResumoClinica,
  calcularTotalOrcamentoClinica,
  formatarMoedaClinica,
  interpretarComandoClinicaEquipeTexto,
  interpretarDadosAgendamentoPacienteTexto,
  interpretarRespostaPacienteClinicaTexto,
  montarMensagemConfirmacaoConsulta,
  normalizarItensOrcamentoClinica,
  normalizarTextoClinica,
  verificarDisponibilidadeESugerirHorarios,
  type ConfigClinicaItem,
  type ConsultaClinicaItem,
  type EvolucaoClinicaItem,
  type ModoTheoClinica,
  type OrcamentoClinicaItem,
  type PacienteClinicaItem,
  type ProfissionalClinicaItem,
  type StatusConsultaClinica,
} from './financas-pessoais-clinica-utils';

export * from './financas-pessoais-clinica-utils';

let tabelasClinicaOk = false;

export async function ensureFinancasClinicaTables() {
  if (tabelasClinicaOk) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_clinica_config (
      owner_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      nome_clinica TEXT NOT NULL DEFAULT 'Minha Clínica',
      especialidade TEXT NOT NULL DEFAULT '',
      registro_profissional TEXT NOT NULL DEFAULT '',
      telefone_clinica TEXT NOT NULL DEFAULT '',
      endereco TEXT NOT NULL DEFAULT '',
      horario_funcionamento TEXT NOT NULL DEFAULT 'Seg a Sex, 08:00 às 18:00',
      convenios TEXT NOT NULL DEFAULT '',
      telefones_equipe TEXT NOT NULL DEFAULT '',
      whatsapp_owner_id TEXT NOT NULL DEFAULT '',
      antecedencia_lembrete_horas INTEGER NOT NULL DEFAULT 24,
      mensagem_boas_vindas TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_clinica_cfg_wa ON financas_pessoais_clinica_config(whatsapp_owner_id)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_clinica_pacientes (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      telefone TEXT NOT NULL DEFAULT '',
      cpf TEXT NOT NULL DEFAULT '',
      data_nascimento TEXT NOT NULL DEFAULT '',
      convenio TEXT NOT NULL DEFAULT '',
      numero_carteirinha TEXT NOT NULL DEFAULT '',
      alergias TEXT NOT NULL DEFAULT '',
      observacoes_clinicas TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_clinica_pac_owner ON financas_pessoais_clinica_pacientes(owner_key, nome ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_clinica_consultas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      paciente_id TEXT NOT NULL DEFAULT '',
      paciente_nome TEXT NOT NULL,
      paciente_telefone TEXT NOT NULL DEFAULT '',
      profissional TEXT NOT NULL DEFAULT '',
      procedimento TEXT NOT NULL DEFAULT 'Consulta',
      data_hora_iso TEXT NOT NULL,
      duracao_min INTEGER NOT NULL DEFAULT 40,
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      convenio TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'agendada',
      pagamento_status TEXT NOT NULL DEFAULT 'pendente',
      lembrete_24h_enviado BOOLEAN NOT NULL DEFAULT FALSE,
      lembrete_2h_enviado BOOLEAN NOT NULL DEFAULT FALSE,
      observacoes TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'painel',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_clinica_cons_owner_dt ON financas_pessoais_clinica_consultas(owner_key, data_hora_iso ASC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_clinica_orcamentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      paciente_id TEXT NOT NULL DEFAULT '',
      paciente_nome TEXT NOT NULL DEFAULT '',
      paciente_telefone TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL,
      profissional TEXT NOT NULL DEFAULT '',
      itens_json TEXT NOT NULL DEFAULT '[]',
      desconto DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      validade TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'rascunho',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_clinica_orc_owner ON financas_pessoais_clinica_orcamentos(owner_key, created_at DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_clinica_evolucoes (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      paciente_id TEXT NOT NULL,
      consulta_id TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      profissional TEXT NOT NULL DEFAULT '',
      queixa_conduta TEXT NOT NULL,
      receita_ou_orientacao TEXT NOT NULL DEFAULT '',
      proximo_retorno TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_clinica_evol_pac ON financas_pessoais_clinica_evolucoes(owner_key, paciente_id, data DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_clinica_profissionais (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      especialidade TEXT NOT NULL DEFAULT '',
      registro_profissional TEXT NOT NULL DEFAULT '',
      telefone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      google_calendar_id TEXT NOT NULL DEFAULT '',
      cor_agenda TEXT NOT NULL DEFAULT '#600000',
      duracao_padrao_min INTEGER NOT NULL DEFAULT 40,
      valor_padrao DOUBLE PRECISION NOT NULL DEFAULT 0,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_clinica_prof_owner ON financas_pessoais_clinica_profissionais(owner_key, nome ASC)`
  );
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_consultas ADD COLUMN IF NOT EXISTS profissional_id TEXT NOT NULL DEFAULT ''`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_consultas ADD COLUMN IF NOT EXISTS google_event_id TEXT NOT NULL DEFAULT ''`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_profissionais ADD COLUMN IF NOT EXISTS dias_atendimento TEXT NOT NULL DEFAULT '1,2,3,4,5'`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_profissionais ADD COLUMN IF NOT EXISTS horario_inicio TEXT NOT NULL DEFAULT '08:00'`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_profissionais ADD COLUMN IF NOT EXISTS horario_fim TEXT NOT NULL DEFAULT '18:00'`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_profissionais ADD COLUMN IF NOT EXISTS almoco_inicio TEXT NOT NULL DEFAULT '12:00'`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_profissionais ADD COLUMN IF NOT EXISTS almoco_fim TEXT NOT NULL DEFAULT '13:00'`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_profissionais ADD COLUMN IF NOT EXISTS datas_bloqueadas TEXT NOT NULL DEFAULT ''`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_clinica_evolucoes ADD COLUMN IF NOT EXISTS lembrete_retorno_enviado BOOLEAN NOT NULL DEFAULT FALSE`)
    .catch(() => {});

  tabelasClinicaOk = true;
}

function hojeBrasiliaClinica(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function clinicWhatsAppOwnerIdForUser(userId?: string | null): string {
  const clean = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return clean ? `clinica_${clean}` : 'default';
}

export async function resolverContextoClinicaWeb(userId: string): Promise<{
  ownerKeyGravacao: string;
  allKeys: string[];
  donoUserId: string;
  whatsappOwnerIdSugerido: string;
}> {
  const { primaryKey, allKeys, phone, compartilhamentos } = await resolverChavesModuloWeb(userId, 'clinica');
  const comoMembro = compartilhamentos.find(
    (c) => c.escopo === 'clinica' && !(phone && mesmoTelefone(c.donoPhone, phone))
  );
  const ownerKeyGravacao = comoMembro?.donoOwnerKey || primaryKey;
  const donoUserId = comoMembro?.donoUserId || userId;
  return {
    ownerKeyGravacao,
    allKeys,
    donoUserId,
    whatsappOwnerIdSugerido: clinicWhatsAppOwnerIdForUser(donoUserId),
  };
}

export async function carregarDadosClinica(allKeys: string[], fallbackUserId?: string) {
  await ensureFinancasClinicaTables();
  const keys = allKeys.length > 0 ? allKeys : ['__none__'];

  const [cfgRows, pacRows, consRows, orcRows, evolRows, profRows] = await Promise.all([
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_clinica_config WHERE owner_key = ANY($1::text[]) ORDER BY updated_at DESC LIMIT 1`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_clinica_pacientes WHERE owner_key = ANY($1::text[]) ORDER BY nome ASC LIMIT 400`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_clinica_consultas WHERE owner_key = ANY($1::text[]) ORDER BY data_hora_iso DESC, created_at DESC LIMIT 300`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_clinica_orcamentos WHERE owner_key = ANY($1::text[]) ORDER BY created_at DESC LIMIT 120`,
      keys
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_clinica_evolucoes WHERE owner_key = ANY($1::text[]) ORDER BY data DESC, created_at DESC LIMIT 300`,
      keys
    ),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_clinica_profissionais WHERE owner_key = ANY($1::text[]) ORDER BY nome ASC LIMIT 120`,
        keys
      )
      .catch(() => []),
  ]);

  const cRow = cfgRows[0];
  const config: ConfigClinicaItem = {
    nomeClinica: String(cRow?.nome_clinica || 'Minha Clínica'),
    especialidade: String(cRow?.especialidade || ''),
    registroProfissional: String(cRow?.registro_profissional || ''),
    telefoneClinica: String(cRow?.telefone_clinica || ''),
    endereco: String(cRow?.endereco || ''),
    horarioFuncionamento: String(cRow?.horario_funcionamento || 'Seg a Sex, 08:00 às 18:00'),
    convenios: String(cRow?.convenios || ''),
    telefonesEquipe: String(cRow?.telefones_equipe || ''),
    whatsappOwnerId: String(cRow?.whatsapp_owner_id || clinicWhatsAppOwnerIdForUser(fallbackUserId)),
    antecedenciaLembreteHoras: Number(cRow?.antecedencia_lembrete_horas || 24),
    mensagemBoasVindas: String(cRow?.mensagem_boas_vindas || ''),
  };

  const pacientes: PacienteClinicaItem[] = pacRows.map((p) => ({
    id: String(p.id),
    nome: String(p.nome || ''),
    telefone: String(p.telefone || ''),
    cpf: String(p.cpf || ''),
    dataNascimento: String(p.data_nascimento || ''),
    convenio: String(p.convenio || ''),
    numeroCarteirinha: String(p.numero_carteirinha || ''),
    alergias: String(p.alergias || ''),
    observacoesClinicas: String(p.observacoes_clinicas || ''),
    status: p.status === 'inativo' ? 'inativo' : 'ativo',
    createdAt: p.created_at ? new Date(p.created_at).toISOString() : '',
  }));

  const consultas: ConsultaClinicaItem[] = consRows.map((c) => ({
    id: String(c.id),
    pacienteId: String(c.paciente_id || ''),
    pacienteNome: String(c.paciente_nome || ''),
    pacienteTelefone: String(c.paciente_telefone || ''),
    profissionalId: String(c.profissional_id || ''),
    profissional: String(c.profissional || ''),
    procedimento: String(c.procedimento || 'Consulta'),
    dataHoraIso: String(c.data_hora_iso || ''),
    duracaoMin: Number(c.duracao_min || 40),
    valor: Number(c.valor || 0),
    convenio: String(c.convenio || ''),
    status: (['agendada', 'confirmada', 'solicitada', 'em_atendimento', 'realizada', 'faltou', 'cancelada', 'remarcar'].includes(
      String(c.status)
    )
      ? c.status
      : 'agendada') as StatusConsultaClinica,
    pagamentoStatus: (['pendente', 'pago', 'convenio'].includes(String(c.pagamento_status))
      ? c.pagamento_status
      : 'pendente') as ConsultaClinicaItem['pagamentoStatus'],
    lembrete24hEnviado: Boolean(c.lembrete_24h_enviado),
    lembrete2hEnviado: Boolean(c.lembrete_2h_enviado),
    googleEventId: String(c.google_event_id || ''),
    observacoes: String(c.observacoes || ''),
    origem: String(c.origem || 'painel'),
  }));

  const orcamentos: OrcamentoClinicaItem[] = orcRows.map((o) => {
    let parsed: any[] = [];
    try {
      const p = JSON.parse(String(o.itens_json || '[]'));
      if (Array.isArray(p)) parsed = p;
    } catch {
      parsed = [];
    }
    const itens = normalizarItensOrcamentoClinica(parsed);
    const desconto = Number(o.desconto || 0);
    return {
      id: String(o.id),
      pacienteId: String(o.paciente_id || ''),
      pacienteNome: String(o.paciente_nome || ''),
      pacienteTelefone: String(o.paciente_telefone || ''),
      titulo: String(o.titulo || ''),
      profissional: String(o.profissional || ''),
      itens,
      desconto,
      valorTotal: Number(o.valor_total || 0) || calcularTotalOrcamentoClinica(itens, desconto),
      validade: String(o.validade || ''),
      observacoes: String(o.observacoes || ''),
      status: (['rascunho', 'enviado', 'aprovado', 'revisao'].includes(String(o.status))
        ? o.status
        : 'rascunho') as OrcamentoClinicaItem['status'],
      createdAt: o.created_at ? new Date(o.created_at).toISOString() : '',
    };
  });

  const evolucoes: EvolucaoClinicaItem[] = evolRows.map((e) => ({
    id: String(e.id),
    pacienteId: String(e.paciente_id || ''),
    consultaId: String(e.consulta_id || ''),
    data: String(e.data || ''),
    profissional: String(e.profissional || ''),
    queixaConduta: String(e.queixa_conduta || ''),
    receitaOuOrientacao: String(e.receita_ou_orientacao || ''),
    proximoRetorno: String(e.proximo_retorno || ''),
    createdAt: e.created_at ? new Date(e.created_at).toISOString() : '',
  }));

  const profissionais: ProfissionalClinicaItem[] = profRows.map((pr) => ({
    id: String(pr.id),
    nome: String(pr.nome || ''),
    especialidade: String(pr.especialidade || ''),
    registroProfissional: String(pr.registro_profissional || ''),
    telefone: String(pr.telefone || ''),
    email: String(pr.email || ''),
    googleCalendarId: String(pr.google_calendar_id || ''),
    corAgenda: String(pr.cor_agenda || '#600000'),
    duracaoPadraoMin: Number(pr.duracao_padrao_min || 40),
    valorPadrao: Number(pr.valor_padrao || 0),
    diasAtendimento: String(pr.dias_atendimento || '1,2,3,4,5'),
    horarioInicio: String(pr.horario_inicio || '08:00'),
    horarioFim: String(pr.horario_fim || '18:00'),
    almocoInicio: String(pr.almoco_inicio || '12:00'),
    almocoFim: String(pr.almoco_fim || '13:00'),
    datasBloqueadas: String(pr.datas_bloqueadas || ''),
    ativo: pr.ativo !== false,
    createdAt: pr.created_at ? new Date(pr.created_at).toISOString() : '',
  }));

  const resumo = calcularResumoClinica({
    pacientes,
    consultas,
    dataHojeIso: hojeBrasiliaClinica(),
  });

  return {
    config,
    resumo,
    pacientes,
    consultas,
    orcamentos,
    evolucoes,
    profissionais,
  };
}

export async function enviarWhatsAppClinica(params: {
  telefone: string;
  mensagem: string;
  whatsappOwnerId?: string | null;
}): Promise<{ enviado: boolean; via: 'clinica' | 'sistema' | 'wa_me'; linkWaMe: string }> {
  const tel = normalizarTelefoneConvite(params.telefone);
  const linkWaMe = tel
    ? `https://wa.me/${tel}?text=${encodeURIComponent(params.mensagem)}`
    : `https://wa.me/?text=${encodeURIComponent(params.mensagem)}`;
  if (!tel) return { enviado: false, via: 'wa_me', linkWaMe };

  // 1. Prioriza o WhatsApp próprio conectado da clínica
  const prefOwner = String(params.whatsappOwnerId || '').trim();
  if (prefOwner && prefOwner !== 'default') {
    const resCli = await sendBaileysLiveMessage(tel, params.mensagem, undefined, prefOwner).catch(() => null);
    if (resCli?.sent) return { enviado: true, via: 'clinica', linkWaMe };
  }

  // 2. Fallback para a sessão conectada padrão do servidor
  const adminOwner = await encontrarSessaoAdminPorNumero().catch(() => null);
  if (adminOwner) {
    const resAdm = await sendBaileysLiveMessage(tel, params.mensagem, undefined, adminOwner).catch(() => null);
    if (resAdm?.sent) return { enviado: true, via: 'sistema', linkWaMe };
  }

  return { enviado: false, via: 'wa_me', linkWaMe };
}

export async function resolverClinicaPorWhatsappOwnerId(waOwnerId: string): Promise<{
  ownerKey: string;
  allKeys: string[];
  donoUserId?: string;
  config: ConfigClinicaItem;
} | null> {
  if (!waOwnerId || waOwnerId === 'default') return null;
  await ensureFinancasClinicaTables();

  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_clinica_config WHERE whatsapp_owner_id = $1 LIMIT 1`,
      waOwnerId
    )
    .catch(() => []);
  let row = rows[0];
  let uidResolvido = row?.user_id ? String(row.user_id) : '';
  let phoneUlt8 = '';

  // Fallback se a clínica conectou via clinica_<userId> / user_<userId> mesmo antes de salvar config explícita
  if (!row && (waOwnerId.startsWith('clinica_') || waOwnerId.startsWith('user_'))) {
    const uidPart = waOwnerId.replace(/^(clinica_|user_)/, '');
    const userRow = db.user?.findUnique
      ? await Promise.resolve(db.user.findUnique({ where: { id: uidPart }, select: { id: true, name: true, phone: true } })).catch(() => null)
      : null;
    if (userRow) {
      uidResolvido = userRow.id;
      phoneUlt8 = String(userRow.phone || '').replace(/\D/g, '').slice(-8);
      const oKey = phoneUlt8.length === 8 ? `phone:${phoneUlt8}` : `user:${userRow.id}`;
      const allKeysTmp = Array.from(new Set([oKey, `user:${userRow.id}`, ...(phoneUlt8.length === 8 ? [`phone:${phoneUlt8}`] : [])]));
      const cfgExist = await Promise.resolve(
        db.$queryRawUnsafe<any[]>(`SELECT * FROM financas_pessoais_clinica_config WHERE owner_key = ANY($1::text[]) LIMIT 1`, allKeysTmp)
      ).catch(() => []);
      row = (Array.isArray(cfgExist) ? cfgExist[0] : null) || {
        owner_key: oKey,
        user_id: userRow.id,
        nome_clinica: userRow.name || 'Clínica',
        whatsapp_owner_id: waOwnerId,
      };
    }
  } else if (row) {
    if (!uidResolvido && (waOwnerId.startsWith('clinica_') || waOwnerId.startsWith('user_'))) {
      uidResolvido = waOwnerId.replace(/^(clinica_|user_)/, '');
    }
    if (uidResolvido && db.user?.findUnique) {
      const userRow = await Promise.resolve(db.user.findUnique({ where: { id: uidResolvido }, select: { phone: true } })).catch(() => null);
      const u8 = String(userRow?.phone || '').replace(/\D/g, '').slice(-8);
      if (u8.length === 8) phoneUlt8 = u8;
    }
  }

  if (!row) return null;
  const oKey = String(row.owner_key);
  const allKeys = Array.from(
    new Set([
      oKey,
      ...(uidResolvido ? [`user:${uidResolvido}`] : []),
      ...(phoneUlt8.length === 8 ? [`phone:${phoneUlt8}`] : []),
    ])
  );
  return {
    ownerKey: oKey,
    allKeys,
    ...(uidResolvido ? { donoUserId: uidResolvido } : {}),
    config: {
      nomeClinica: String(row.nome_clinica || 'Clínica'),
      especialidade: String(row.especialidade || ''),
      registroProfissional: String(row.registro_profissional || ''),
      telefoneClinica: String(row.telefone_clinica || ''),
      endereco: String(row.endereco || ''),
      horarioFuncionamento: String(row.horario_funcionamento || 'Seg a Sex, 08:00 às 18:00'),
      convenios: String(row.convenios || ''),
      telefonesEquipe: String(row.telefones_equipe || ''),
      whatsappOwnerId: String(row.whatsapp_owner_id || waOwnerId),
      antecedenciaLembreteHoras: Number(row.antecedencia_lembrete_horas || 24),
      mensagemBoasVindas: String(row.mensagem_boas_vindas || ''),
    },
  };
}

export async function telefoneEhEquipeClinica(
  cleanPhone: string,
  cfg: ConfigClinicaItem,
  donoOwnerKey: string,
  extraKeys?: string[]
): Promise<boolean> {
  if (!cleanPhone) return false;
  if (donoOwnerKey.startsWith('phone:')) {
    const sufixoDono = donoOwnerKey.slice(6);
    if (cleanPhone.replace(/\D/g, '').slice(-8) === sufixoDono) return true;
  }
  const lista = String(cfg.telefonesEquipe || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (lista.some((tel) => mesmoTelefone(tel, cleanPhone))) return true;

  // Médicos e especialistas cadastrados na clínica também são autorizados automaticamente no WhatsApp
  const keys = extraKeys && extraKeys.length > 0 ? extraKeys : [donoOwnerKey];
  const profRows = await db
    .$queryRawUnsafe<Array<{ telefone: string }>>(
      `SELECT telefone FROM financas_pessoais_clinica_profissionais WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND COALESCE(telefone, '') <> ''`,
      keys
    )
    .catch(() => []);
  return profRows.some((p) => p.telefone && mesmoTelefone(String(p.telefone), cleanPhone));
}

export async function sincronizarConsultaGoogleAgenda(params: {
  consultaId: string;
  userId: string;
  nomeClinica: string;
  pacienteNome: string;
  pacienteTelefone?: string;
  procedimento: string;
  profissional?: string;
  dataHoraIso: string;
  duracaoMin?: number;
  calendarId?: string;
  profissionalEmail?: string;
  observacoes?: string;
}): Promise<string | null> {
  try {
    const { criarEventoGoogleCalendarUsuario } = await import('./financas-pessoais-assessor');
    const titulo = `🩺 ${params.pacienteNome} — ${params.procedimento}${params.profissional ? ` (${params.profissional})` : ''}`;
    const desc = [
      `Clínica: ${params.nomeClinica}`,
      params.profissional ? `Profissional: ${params.profissional}` : '',
      params.pacienteTelefone ? `WhatsApp: ${params.pacienteTelefone}` : '',
      params.observacoes ? `Observações: ${params.observacoes}` : '',
      `Agendado com Théo · Privilege Clínicas`,
    ]
      .filter(Boolean)
      .join('\n');

    const eventId = await criarEventoGoogleCalendarUsuario({
      userId: params.userId,
      titulo,
      dataHoraIso: params.dataHoraIso,
      duracaoMin: params.duracaoMin || 40,
      calendarId: params.calendarId || 'primary',
      attendeesEmails: params.profissionalEmail ? [params.profissionalEmail] : undefined,
      descricao: desc,
      lembreteMinutos: 120,
    });
    if (eventId && params.consultaId) {
      await db
        .$executeRawUnsafe(`UPDATE financas_pessoais_clinica_consultas SET google_event_id = $1 WHERE id = $2`, eventId, params.consultaId)
        .catch(() => {});
    }
    return eventId;
  } catch {
    return null;
  }
}

/**
 * Copiloto Théo (IA auxiliar de Clínicas): estrutura texto livre/áudio transcrito
 * em campos prontos para consulta, cadastro de paciente, evolução clínica ou orçamento.
 */
export async function executarAssistenteTheoPreenchimento(params: {
  modo: ModoTheoClinica;
  texto: string;
  nomeClinica?: string;
  especialidade?: string;
  profissionais?: Array<{ id: string; nome: string; especialidade?: string; valorPadrao?: number; duracaoPadraoMin?: number }>;
}): Promise<{ campos: Record<string, any>; via: 'theo_ia' | 'theo_regras'; resumoTheo: string }> {
  const hojeIso = hojeBrasiliaClinica();
  const profNomes = (params.profissionais || []).map((p) => p.nome).filter(Boolean);
  const local = auxiliarTheoPreenchimentoClinicaLocal({
    modo: params.modo,
    texto: params.texto,
    hojeIso,
    profissionaisNomes: profNomes,
  });

  const listaProfTexto = (params.profissionais || [])
    .map((p) => `${p.nome}${p.especialidade ? ` (${p.especialidade})` : ''}`)
    .join('; ');

  const schemas: Record<ModoTheoClinica, string> = {
    consulta: `{"pacienteNome":"","pacienteTelefone":"","profissional":"","procedimento":"","dataHoraIso":"YYYY-MM-DDTHH:mm","duracaoMin":"40","valor":"","convenio":"Particular","observacoes":""}`,
    paciente: `{"nome":"","telefone":"","cpf":"","dataNascimento":"YYYY-MM-DD","convenio":"Particular","alergias":"","observacoesClinicas":""}`,
    evolucao: `{"queixaConduta":"","receitaOuOrientacao":"","proximoRetorno":"YYYY-MM-DD","profissional":""}`,
    orcamento: `{"titulo":"","profissional":"","desconto":"","observacoes":"","itens":[{"procedimento":"","denteOuRegiao":"","quantidade":"1","valorUnitario":""}]}`,
  };

  try {
    const ai = await generateText({
      temperature: 0.15,
      maxTokens: 600,
      timeoutMs: 12000,
      system: [
        `Você é Théo, o assistente de IA especializado em clínicas médicas, odontológicas e de saúde.`,
        params.nomeClinica ? `Clínica atual: ${params.nomeClinica}.` : '',
        listaProfTexto ? `Médicos/especialistas vinculados: ${listaProfTexto}.` : '',
        `Data de referência (hoje em Brasília): ${hojeIso}.`,
        `Sua função é extrair e organizar os dados do texto abaixo para preencher o formulário no modo "${params.modo}".`,
        `Responda EXCLUSIVAMENTE com um JSON válido seguindo exatamente estas chaves (sem markdown, sem explicações fora do JSON): ${schemas[params.modo]}`,
        params.modo === 'evolucao'
          ? `Organize "queixaConduta" em formato clínico claro (Queixa Principal / Exame & Achados / Conduta) com linguagem médica profissional.`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      prompt: params.texto,
    });

    const rawText = String(ai?.text || '').trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && typeof parsed === 'object') {
        const merged = { ...local, ...parsed };
        if (params.modo === 'orcamento' && (!Array.isArray(parsed.itens) || parsed.itens.length === 0)) {
          merged.itens = local.itens;
        }
        return {
          campos: merged,
          via: 'theo_ia',
          resumoTheo: 'Théo estruturou os campos com IA.',
        };
      }
    }
  } catch {
    // Fallback determinístico logo abaixo
  }

  return {
    campos: local,
    via: 'theo_regras',
    resumoTheo: 'Théo preencheu os campos pelo extrator rápido.',
  };
}

/**
 * Processa comandos da equipe/médico da clínica pelo WhatsApp (do Léo ou da própria clínica):
 * cadastrar paciente, agendar consulta, consultar agenda de hoje/amanhã, dar baixa ou confirmar.
 */
export async function processarComandoClinicaEquipeWhatsApp(params: {
  ownerKey: string;
  allKeys: string[];
  userId?: string | null;
  cleanPhone: string;
  sendJid: string;
  texto: string;
  enviarMensagem: (jid: string, msg: string) => Promise<any>;
}): Promise<boolean> {
  const hojeIso = hojeBrasiliaClinica();
  const cmd = interpretarComandoClinicaEquipeTexto(params.texto, hojeIso);
  if (!cmd) return false;

  await ensureFinancasClinicaTables();

  if (cmd.kind === 'resumo_clinica') {
    const dados = await carregarDadosClinica(params.allKeys, params.userId || undefined);
    const r = dados.resumo;
    await params.enviarMensagem(
      params.sendJid,
      [
        `🩺 *${dados.config.nomeClinica} — Resumo da Clínica*`,
        `• *Pacientes ativos:* ${r.pacientesAtivos}`,
        `• *Consultas hoje:* ${r.consultasHojeTotal} (${r.confirmadasHoje} confirmada(s))`,
        r.solicitacoesPendentes > 0 ? `• *Pendências / Remarcações:* ${r.solicitacoesPendentes}` : '',
        `• *Faturamento realizado no mês:* ${formatarMoedaClinica(r.faturamentoRealizadoMes)}`,
        `• *Previsto no mês:* ${formatarMoedaClinica(r.faturamentoPrevistoMes)}`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'consultar_agenda') {
    const alvoBase = new Date(`${hojeIso}T12:00:00Z`);
    if (cmd.filtroDia === 'amanha') alvoBase.setUTCDate(alvoBase.getUTCDate() + 1);
    const inicio = alvoBase.toISOString().slice(0, 10);
    const fimDate = new Date(alvoBase);
    if (cmd.filtroDia === 'semana') fimDate.setUTCDate(fimDate.getUTCDate() + 7);
    const fim = fimDate.toISOString().slice(0, 10);

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT paciente_nome, procedimento, data_hora_iso, status, profissional
       FROM financas_pessoais_clinica_consultas
       WHERE owner_key = ANY($1::text[])
         AND SUBSTRING(data_hora_iso, 1, 10) BETWEEN $2 AND $3
         AND status <> 'cancelada'
       ORDER BY data_hora_iso ASC LIMIT 20`,
      params.allKeys,
      inicio,
      fim
    );
    const rotulo = cmd.filtroDia === 'amanha' ? 'amanhã' : cmd.filtroDia === 'semana' ? 'próximos 7 dias' : 'hoje';
    if (rows.length === 0) {
      await params.enviarMensagem(params.sendJid, `📅 Nenhuma consulta agendada para *${rotulo}*.`);
      return true;
    }
    const linhas = rows.map(
      (r) =>
        `• *${String(r.data_hora_iso).replace('T', ' às ')}* — ${r.paciente_nome} _(${r.procedimento || 'Consulta'})_ · [${r.status}]`
    );
    await params.enviarMensagem(params.sendJid, `🩺 *Agenda da Clínica (${rotulo}):*\n\n${linhas.join('\n')}`);
    return true;
  }

  if (cmd.kind === 'cadastrar_paciente') {
    const id = crypto.randomUUID();
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_clinica_pacientes
        (id, owner_key, user_id, nome, telefone, convenio, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'ativo', NOW(), NOW())`,
      id,
      params.ownerKey,
      String(params.userId || ''),
      cmd.nome,
      cmd.telefone,
      cmd.convenio
    );
    await params.enviarMensagem(
      params.sendJid,
      [
        `✅ *Paciente cadastrado(a)!*`,
        `• *Nome:* ${cmd.nome}`,
        cmd.telefone ? `• *WhatsApp:* ${cmd.telefone}` : '',
        cmd.convenio ? `• *Convênio:* ${cmd.convenio}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'agendar_consulta') {
    const nomeNorm = normalizarTextoClinica(cmd.nomePaciente);
    const pacs = await db.$queryRawUnsafe<Array<{ id: string; nome: string; telefone: string; convenio: string }>>(
      `SELECT id, nome, telefone, convenio FROM financas_pessoais_clinica_pacientes WHERE owner_key = ANY($1::text[])`,
      params.allKeys
    );
    let pacMatch = pacs.find((p) => normalizarTextoClinica(p.nome).includes(nomeNorm) || nomeNorm.includes(normalizarTextoClinica(p.nome)));
    if (!pacMatch) {
      const novoPacId = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_clinica_pacientes (id, owner_key, user_id, nome, telefone, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'ativo', NOW(), NOW())`,
        novoPacId,
        params.ownerKey,
        String(params.userId || ''),
        cmd.nomePaciente,
        cmd.telefone
      );
      pacMatch = { id: novoPacId, nome: cmd.nomePaciente, telefone: cmd.telefone, convenio: '' };
    }

    const consId = crypto.randomUUID();
    const dataHoraIso = `${cmd.dataIso}T${cmd.hora}`;
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_clinica_consultas
        (id, owner_key, user_id, paciente_id, paciente_nome, paciente_telefone, procedimento, data_hora_iso, valor, convenio, status, origem, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'agendada', 'whatsapp_equipe', NOW(), NOW())`,
      consId,
      params.ownerKey,
      String(params.userId || ''),
      pacMatch.id,
      pacMatch.nome,
      cmd.telefone || pacMatch.telefone,
      cmd.procedimento,
      dataHoraIso,
      cmd.valor,
      pacMatch.convenio || ''
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `📅 *Consulta agendada na clínica!*`,
        `• *Paciente:* ${pacMatch.nome}`,
        `• *Data e hora:* ${cmd.dataIso} às ${cmd.hora}`,
        `• *Procedimento:* ${cmd.procedimento}`,
        cmd.valor > 0 ? `• *Valor:* ${formatarMoedaClinica(cmd.valor)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (cmd.kind === 'atualizar_consulta') {
    const alvoNorm = normalizarTextoClinica(cmd.nomePaciente);
    const candidatas = await db.$queryRawUnsafe<Array<{ id: string; paciente_nome: string; data_hora_iso: string; valor: number }>>(
      `SELECT id, paciente_nome, data_hora_iso, valor
       FROM financas_pessoais_clinica_consultas
       WHERE owner_key = ANY($1::text[]) AND status NOT IN ('cancelada', 'realizada', 'faltou')
       ORDER BY data_hora_iso ASC LIMIT 50`,
      params.allKeys
    );
    const match = candidatas.find((c) => normalizarTextoClinica(c.paciente_nome).includes(alvoNorm));
    if (!match) {
      await params.enviarMensagem(params.sendJid, `Não encontrei consulta em aberto para *${cmd.nomePaciente}*.`);
      return true;
    }

    const novoStatus: StatusConsultaClinica =
      cmd.acao === 'confirmar'
        ? 'confirmada'
        : cmd.acao === 'cancelar'
        ? 'cancelada'
        : cmd.acao === 'faltou'
        ? 'faltou'
        : 'realizada';

    const novoPag = novoStatus === 'realizada' && (cmd.valorPago || match.valor > 0) ? 'pago' : undefined;
    const novoVal = cmd.valorPago && cmd.valorPago > 0 ? cmd.valorPago : match.valor;

    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_clinica_consultas
       SET status = $1, valor = $2 ${novoPag ? `, pagamento_status = '${novoPag}'` : ''}, updated_at = NOW()
       WHERE id = $3`,
      novoStatus,
      novoVal,
      match.id
    );

    await params.enviarMensagem(
      params.sendJid,
      `✅ Consulta de *${match.paciente_nome}* (${match.data_hora_iso.replace('T', ' às ')}) atualizada para *${novoStatus.toUpperCase()}*${
        cmd.valorPago ? ` · Valor: ${formatarMoedaClinica(cmd.valorPago)}` : ''
      }.`
    );
    return true;
  }

  return false;
}

/**
 * Trata mensagens recebidas de PACIENTES no WhatsApp conectado da própria clínica (ownerId = clinica_...).
 * NUNCA expõe finanças pessoais nem dados de outros pacientes (filtra por DDD + 8 últimos dígitos).
 */
export async function processarMensagemPacienteClinicaWhatsApp(params: {
  waOwnerId: string;
  cleanPhone: string;
  pacienteNomeContato?: string;
  chatId?: string;
  texto: string;
  responder: (msg: string) => Promise<void>;
}): Promise<boolean> {
  const clinica = await resolverClinicaPorWhatsappOwnerId(params.waOwnerId);
  if (!clinica) return false;

  if (clinica.donoUserId) {
    try {
      const { resolverStatusAssinaturaClinica } = await import('./financas-pessoais-assinaturas');
      const stAssin = await resolverStatusAssinaturaClinica(clinica.donoUserId);
      if (stAssin?.bloqueado) {
        await params.responder(
          `Olá! O atendimento automático pelo WhatsApp da *${clinica.config.nomeClinica}* está temporariamente pausado. Por favor, entre em contato diretamente com a recepção.`
        );
        return true;
      }
    } catch {
      // fail-safe se módulo assinatura não puder ser checado
    }
  }

  const { ownerKey, allKeys, config } = clinica;
  const intencao = interpretarRespostaPacienteClinicaTexto(params.texto);
  const agoraIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const sufixo = params.cleanPhone.replace(/\D/g, '').slice(-8);

  const consultasTelRaw =
    sufixo.length === 8
      ? await db
          .$queryRawUnsafe<any[]>(
            `SELECT * FROM financas_pessoais_clinica_consultas
             WHERE owner_key = ANY($1::text[])
               AND RIGHT(REGEXP_REPLACE(COALESCE(paciente_telefone, ''), '[^0-9]', '', 'g'), 8) = $2
               AND data_hora_iso >= $3
               AND status NOT IN ('cancelada', 'realizada', 'faltou')
             ORDER BY data_hora_iso ASC LIMIT 10`,
            allKeys,
            sufixo,
            agoraIso.slice(0, 10)
          )
          .catch(() => [])
      : [];

  // Trava DDD: garante que paciente com final igual e DDD diferente nunca vê consulta alheia
  const minhasConsultas = (Array.isArray(consultasTelRaw) ? consultasTelRaw : []).filter(
    (c) => c.paciente_telefone && mesmoTelefone(String(c.paciente_telefone), params.cleanPhone)
  );

  const consultaParaRemarcarPendente = minhasConsultas.find((c) => String(c.status) === 'remarcar');
  const parseRapidoRemarcacao =
    intencao === 'remarcar'
      ? interpretarDadosAgendamentoPacienteTexto({ texto: params.texto, hojeIso: agoraIso.slice(0, 10) })
      : null;

  if (
    intencao === 'confirmar' ||
    intencao === 'cancelar' ||
    (intencao === 'remarcar' && !(parseRapidoRemarcacao?.temDataExplicita && parseRapidoRemarcacao?.temHoraExplicita))
  ) {
    const alvo =
      intencao === 'confirmar'
        ? minhasConsultas.find((c) => ['agendada', 'solicitada', 'remarcar'].includes(String(c.status))) || minhasConsultas[0]
        : minhasConsultas[0];
    if (alvo) {
      const novoStatus: StatusConsultaClinica =
        intencao === 'confirmar' ? 'confirmada' : intencao === 'remarcar' ? 'remarcar' : 'cancelada';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_clinica_consultas SET status = $1, updated_at = NOW() WHERE id = $2`,
        novoStatus,
        String(alvo.id)
      );
      const dtFmt = String(alvo.data_hora_iso).replace('T', ' às ');
      if (intencao === 'confirmar') {
        await params.responder(
          `✅ *Presença confirmada!* Te aguardamos em *${dtFmt}* na *${config.nomeClinica}*.${
            config.endereco ? `\n📍 ${config.endereco}` : ''
          }`
        );
      } else if (intencao === 'remarcar') {
        await params.responder(
          `🔄 Anotamos seu pedido de *remarcação* da consulta de ${dtFmt}. Me diga qual melhor dia e horário você prefere (ex: *"amanhã às 15h"*) que o *Théo* já verifica a agenda e remarca por aqui!`
        );
      } else {
        await params.responder(
          `ℹ️ Consulta de *${dtFmt}* cancelada conforme solicitado. Quando quiser agendar um novo horário na *${config.nomeClinica}*, é só me chamar.`
        );
      }
      return true;
    }
  }

  if (intencao === 'minha_consulta') {
    if (minhasConsultas.length === 0) {
      await params.responder(
        `Olá! Não encontrei consultas futuras agendadas para este número na *${config.nomeClinica}*.\nSe quiser marcar um horário, me diga o dia e horário de preferência!`
      );
    } else {
      const linhas = minhasConsultas.map(
        (c) =>
          `• *${String(c.data_hora_iso).replace('T', ' às ')}* — ${c.procedimento || 'Consulta'}${
            c.profissional ? ` (${c.profissional})` : ''
          } · Status: *${c.status}*`
      );
      await params.responder(`🩺 *Seus próximos atendimentos — ${config.nomeClinica}:*\n\n${linhas.join('\n')}`);
    }
    return true;
  }

  // Busca cadastro do paciente (para reconhecer nome real / convênio antes de agendar)
  const telNorm = normalizarTelefoneConvite(params.cleanPhone);
  let pacMatch: { id?: string; nome?: string; telefone?: string; convenio?: string } | undefined;
  if (sufixo.length === 8) {
    const pacRowsRaw = await Promise.resolve(
      db.$queryRawUnsafe<Array<{ id?: string; nome: string; telefone: string; convenio?: string }>>(
        `SELECT id, nome, telefone, convenio FROM financas_pessoais_clinica_pacientes
         WHERE owner_key = ANY($1::text[])
           AND RIGHT(REGEXP_REPLACE(COALESCE(telefone, ''), '[^0-9]', '', 'g'), 8) = $2
         LIMIT 5`,
        allKeys,
        sufixo
      )
    ).catch(() => []);
    const pacRows = Array.isArray(pacRowsRaw) ? pacRowsRaw : [];
    pacMatch = pacRows.find((p) => p.telefone && mesmoTelefone(String(p.telefone), params.cleanPhone));
  }

  // Médicos/especialistas ativos e histórico recente da conversa para o Théo auxiliar no agendamento
  const [profRowsRaw, histRowsRaw] = await Promise.all([
    Promise.resolve(
      db.$queryRawUnsafe<
        Array<{
          id?: string;
          nome: string;
          especialidade?: string;
          email?: string;
          google_calendar_id?: string;
          duracao_padrao_min?: number;
          valor_padrao?: number;
          dias_atendimento?: string;
          horario_inicio?: string;
          horario_fim?: string;
          almoco_inicio?: string;
          almoco_fim?: string;
          datas_bloqueadas?: string;
        }>
      >(
        `SELECT id, nome, especialidade, email, google_calendar_id, duracao_padrao_min, valor_padrao,
                dias_atendimento, horario_inicio, horario_fim, almoco_inicio, almoco_fim, datas_bloqueadas
         FROM financas_pessoais_clinica_profissionais
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE
         ORDER BY nome ASC LIMIT 20`,
        allKeys
      )
    ).catch(() => []),
    params.chatId
      ? Promise.resolve(
          db.$queryRawUnsafe<Array<{ text: string; from_me: boolean }>>(
            `SELECT text, from_me FROM whatsapp_messages
             WHERE owner_id = $1 AND chat_id = $2
             ORDER BY timestamp DESC LIMIT 8`,
            params.waOwnerId,
            params.chatId
          )
        ).catch(() => [])
      : Promise.resolve([]),
  ]);

  const profRowsIa = Array.isArray(profRowsRaw) ? profRowsRaw : [];
  const histRows = Array.isArray(histRowsRaw) ? histRowsRaw : [];

  const historicoTextos = histRows
    .filter((h) => !h.from_me && h.text && h.text !== params.texto)
    .map((h) => String(h.text))
    .slice(0, 6);

  const profsParaParser = profRowsIa.map((m, idx) => ({
    id: String(m.id || `prof-${idx}`),
    nome: String(m.nome || ''),
    especialidade: String(m.especialidade || ''),
    duracaoPadraoMin: Number(m.duracao_padrao_min || 40),
    valorPadrao: Number(m.valor_padrao || 0),
  }));

  const dadosAg = interpretarDadosAgendamentoPacienteTexto({
    texto: params.texto,
    historicoTextos,
    profissionais: profsParaParser,
    hojeIso: agoraIso.slice(0, 10),
  });

  const alvoRemarcacao =
    intencao === 'remarcar'
      ? consultaParaRemarcarPendente || minhasConsultas[0]
      : dadosAg.temDataExplicita && dadosAg.temHoraExplicita
        ? consultaParaRemarcarPendente
        : undefined;

  const nomeContatoLimpo = String(params.pacienteNomeContato || '').trim();
  const nomeResolvido =
    String(pacMatch?.nome || '').trim() ||
    dadosAg.nomeInformado ||
    nomeContatoLimpo ||
    `Paciente ${telNorm ? telNorm.slice(2) : params.cleanPhone}`;

  const dataBr = `${dadosAg.dataIso.slice(8, 10)}/${dadosAg.dataIso.slice(5, 7)}/${dadosAg.dataIso.slice(0, 4)}`;

  const profMatchedRow = profRowsIa.find(
    (p) =>
      (dadosAg.profissionalId && String(p.id || '') === dadosAg.profissionalId) ||
      (!dadosAg.profissionalId && alvoRemarcacao?.profissional_id && String(p.id || '') === String(alvoRemarcacao.profissional_id))
  );

  let disp: { livre: boolean; diaBloqueado: boolean; motivoBloqueio?: string; horariosSugeridos: string[] } | null = null;
  if (dadosAg.temDataExplicita && (dadosAg.querAgendar || intencao === 'agendar_solicitacao' || Boolean(alvoRemarcacao))) {
    const ocupadosDiaRaw = await Promise.resolve(
      db.$queryRawUnsafe<Array<{ id?: string; data_hora_iso: string; duracao_min?: number; profissional_id?: string; profissional?: string }>>(
        `SELECT id, data_hora_iso, duracao_min, profissional_id, profissional
         FROM financas_pessoais_clinica_consultas
         WHERE owner_key = ANY($1::text[])
           AND SUBSTRING(data_hora_iso, 1, 10) = $2
           AND status NOT IN ('cancelada', 'faltou')
         ORDER BY data_hora_iso ASC LIMIT 60`,
        allKeys,
        dadosAg.dataIso
      )
    ).catch(() => []);
    const ocupadosDia = Array.isArray(ocupadosDiaRaw) ? ocupadosDiaRaw : [];

    disp = verificarDisponibilidadeESugerirHorarios({
      dataIso: dadosAg.dataIso,
      horaAlvo: dadosAg.temHoraExplicita ? dadosAg.hora : undefined,
      duracaoMin: dadosAg.profissionalId ? dadosAg.duracaoMin : Number(alvoRemarcacao?.duracao_min || dadosAg.duracaoMin),
      ocupados: ocupadosDia.map((o) => ({
        id: o.id ? String(o.id) : undefined,
        dataHoraIso: String(o.data_hora_iso || ''),
        duracaoMin: Number(o.duracao_min || 40),
        profissionalId: o.profissional_id ? String(o.profissional_id) : '',
        profissional: o.profissional ? String(o.profissional) : '',
      })),
      profissionalId: dadosAg.profissionalId || (alvoRemarcacao?.profissional_id ? String(alvoRemarcacao.profissional_id) : ''),
      profissionalNome: dadosAg.profissionalNome || (alvoRemarcacao?.profissional ? String(alvoRemarcacao.profissional) : ''),
      horarioFuncionamento: config.horarioFuncionamento,
      diasAtendimento: profMatchedRow?.dias_atendimento,
      horarioInicio: profMatchedRow?.horario_inicio,
      horarioFim: profMatchedRow?.horario_fim,
      almocoInicio: profMatchedRow?.almoco_inicio,
      almocoFim: profMatchedRow?.almoco_fim,
      datasBloqueadas: profMatchedRow?.datas_bloqueadas,
      ignorarConsultaId: alvoRemarcacao ? String(alvoRemarcacao.id) : undefined,
      periodoPreferido: dadosAg.periodo,
    });
  }

  // Agendamento ou Remarcação completa conduzida pelo Théo (dia + hora exatos + disponibilidade confirmada)
  if ((dadosAg.querAgendar || Boolean(alvoRemarcacao)) && dadosAg.temDataExplicita && dadosAg.temHoraExplicita && disp) {
    if (!disp.livre) {
      const motivoExtra = disp.motivoBloqueio ? ` (${disp.motivoBloqueio})` : ` (${config.horarioFuncionamento})`;
      const sugestoesTxt =
        disp.horariosSugeridos.length > 0
          ? `\n\nHorários livres em *${dataBr}*${dadosAg.profissionalNome ? ` com *${dadosAg.profissionalNome}*` : ''}:\n• *${disp.horariosSugeridos.join('* • *')}*`
          : '\n\nSe quiser, me informe outro dia de preferência que já verifico os horários!';
      await params.responder(
        `🩺 Aqui é o *Théo*, da *${config.nomeClinica}*.\nO horário de *${dataBr} às ${dadosAg.hora}* não está disponível${motivoExtra}.${sugestoesTxt}\n\nQual horário você prefere?`
      );
      return true;
    }

    const dataHoraFinal = `${dadosAg.dataIso}T${dadosAg.hora}`;

    // Se havia consulta aguardando remarcação, atualiza a mesma consulta em vez de duplicar
    if (alvoRemarcacao) {
      const remProfId = dadosAg.profissionalId || String(alvoRemarcacao.profissional_id || '');
      const remProfNome = dadosAg.profissionalNome || String(alvoRemarcacao.profissional || '');
      const remProc =
        dadosAg.procedimento && dadosAg.procedimento !== 'Consulta'
          ? dadosAg.procedimento
          : String(alvoRemarcacao.procedimento || 'Consulta');

      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_clinica_consultas
         SET data_hora_iso = $1,
             profissional_id = $2,
             profissional = $3,
             status = 'agendada',
             lembrete_24h_enviado = FALSE,
             lembrete_2h_enviado = FALSE,
             observacoes = $4,
             updated_at = NOW()
         WHERE id = $5`,
        dataHoraFinal,
        remProfId,
        remProfNome,
        `Remarcado com Théo via WhatsApp: "${String(params.texto || '').slice(0, 140)}"`,
        String(alvoRemarcacao.id)
      );

      if (clinica.donoUserId) {
        await sincronizarConsultaGoogleAgenda({
          userId: clinica.donoUserId,
          consultaId: String(alvoRemarcacao.id),
          nomeClinica: config.nomeClinica,
          pacienteNome: String(alvoRemarcacao.paciente_nome || nomeResolvido),
          pacienteTelefone: telNorm || params.cleanPhone,
          procedimento: remProc,
          profissional: remProfNome,
          dataHoraIso: dataHoraFinal,
          duracaoMin: Number(alvoRemarcacao.duracao_min || dadosAg.duracaoMin),
          calendarId: profMatchedRow?.google_calendar_id || 'primary',
          profissionalEmail: profMatchedRow?.email || undefined,
          observacoes: 'Remarcado pelo paciente com auxílio do Théo via WhatsApp',
        }).catch(() => null);
      }

      await params.responder(
        [
          `🔄✅ *Consulta remarcada com sucesso pelo Théo!*`,
          ``,
          `• *Clínica:* ${config.nomeClinica}`,
          `• *Paciente:* ${String(alvoRemarcacao.paciente_nome || nomeResolvido)}`,
          `• *Nova data e hora:* ${dataBr} às *${dadosAg.hora}*`,
          `• *Atendimento:* ${remProc}`,
          remProfNome ? `• *Profissional:* ${remProfNome}` : '',
          config.endereco ? `• *Local:* ${config.endereco}` : '',
          ``,
          `O horário anterior foi liberado automaticamente. Te aguardamos!`,
        ]
          .filter(Boolean)
          .join('\n')
      );
      return true;
    }

    let pacId = pacMatch?.id ? String(pacMatch.id) : '';
    if (!pacId) {
      pacId = crypto.randomUUID();
      await db
        .$executeRawUnsafe(
          `INSERT INTO financas_pessoais_clinica_pacientes
            (id, owner_key, user_id, nome, telefone, convenio, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'Particular', 'ativo', NOW(), NOW())`,
          pacId,
          ownerKey,
          String(clinica.donoUserId || ''),
          nomeResolvido.slice(0, 80),
          telNorm || params.cleanPhone
        )
        .catch(() => {});
    }

    const consultaId = crypto.randomUUID();
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_clinica_consultas
        (id, owner_key, user_id, paciente_id, paciente_nome, paciente_telefone, profissional_id, profissional,
         procedimento, data_hora_iso, duracao_min, valor, convenio, status, observacoes, origem, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'agendada', $14, 'theo_whatsapp', NOW(), NOW())`,
      consultaId,
      ownerKey,
      String(clinica.donoUserId || ''),
      pacId,
      nomeResolvido.slice(0, 80),
      telNorm || params.cleanPhone,
      dadosAg.profissionalId,
      dadosAg.profissionalNome,
      dadosAg.procedimento.slice(0, 100),
      dataHoraFinal,
      dadosAg.duracaoMin,
      dadosAg.valor,
      String(pacMatch?.convenio || 'Particular'),
      `Agendado com Théo via WhatsApp: "${String(params.texto || '').slice(0, 140)}"`
    );

    if (clinica.donoUserId) {
      const profRow = profRowsIa.find((p) => String(p.id || '') === dadosAg.profissionalId);
      await sincronizarConsultaGoogleAgenda({
        userId: clinica.donoUserId,
        consultaId,
        nomeClinica: config.nomeClinica,
        pacienteNome: nomeResolvido,
        pacienteTelefone: telNorm || params.cleanPhone,
        procedimento: dadosAg.procedimento,
        profissional: dadosAg.profissionalNome,
        dataHoraIso: dataHoraFinal,
        duracaoMin: dadosAg.duracaoMin,
        calendarId: profRow?.google_calendar_id || 'primary',
        profissionalEmail: profRow?.email || undefined,
        observacoes: 'Agendado pelo paciente com auxílio do Théo via WhatsApp',
      }).catch(() => null);
    }

    await params.responder(
      [
        `✅ *Agendamento confirmado com sucesso pelo Théo!*`,
        ``,
        `• *Clínica:* ${config.nomeClinica}`,
        `• *Paciente:* ${nomeResolvido}`,
        `• *Data e hora:* ${dataBr} às *${dadosAg.hora}*`,
        `• *Atendimento:* ${dadosAg.procedimento}`,
        dadosAg.profissionalNome ? `• *Profissional:* ${dadosAg.profissionalNome}` : '',
        config.endereco ? `• *Local:* ${config.endereco}` : '',
        ``,
        `Se precisar alterar ou remarcar, é só responder *REMARCAR*. Te aguardamos!`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  const listaMedicosIa = profRowsIa
    .map((m) => `${m.nome}${m.especialidade ? ` (${m.especialidade})` : ''}`)
    .join(', ');

  if (intencao === 'agendar_solicitacao') {
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_clinica_consultas
        (id, owner_key, paciente_nome, paciente_telefone, procedimento, data_hora_iso, status, observacoes, origem, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'Solicitação via WhatsApp', $5, 'solicitada', $6, 'whatsapp_paciente', NOW(), NOW())`,
      crypto.randomUUID(),
      ownerKey,
      nomeResolvido.slice(0, 80),
      telNorm || params.cleanPhone,
      dadosAg.temDataExplicita ? `${dadosAg.dataIso}T${dadosAg.hora}` : agoraIso,
      String(params.texto || '').slice(0, 240)
    );
    const blocoHorarios =
      disp && disp.horariosSugeridos.length > 0
        ? `\n\n🕒 Horários livres em *${dataBr}*: *${disp.horariosSugeridos.join('*, *')}*`
        : '';
    const blocoMedicos = listaMedicosIa ? `\n👩‍⚕️ *Profissionais:* ${listaMedicosIa}` : '';
    await params.responder(
      `📅 Olá${nomeContatoLimpo ? `, *${nomeContatoLimpo}*` : ''}! Sou o *Théo*, da *${config.nomeClinica}*, e já registrei seu interesse em agendar.${blocoHorarios}${blocoMedicos}\n\nPara eu concluir seu agendamento agora mesmo, me responda o *horário desejado* (ex: *"14:30"*)${
        dadosAg.temDataExplicita ? '' : ' e o *dia*'
      } e o *procedimento*! (${config.horarioFuncionamento})`
    );
    return true;
  }

  // Recepcionista IA da Clínica (Théo) no WhatsApp próprio da clínica
  const historicoConversaIa = histRows
    .slice(0, 6)
    .reverse()
    .map((h) => `${h.from_me ? 'Théo' : 'Paciente'}: ${h.text}`)
    .join('\n');

  const contextoClinica = [
    `Você é Théo, assistente virtual de atendimento no WhatsApp da clínica "${config.nomeClinica}".`,
    `Data de hoje em Brasília: ${agoraIso.slice(0, 10)}.`,
    pacMatch?.nome ? `Paciente reconhecido no cadastro: ${pacMatch.nome} (convênio: ${pacMatch.convenio || 'Particular'}).` : '',
    config.especialidade ? `Especialidade(s): ${config.especialidade}.` : '',
    listaMedicosIa ? `Médicos e especialistas disponíveis: ${listaMedicosIa}.` : '',
    config.endereco ? `Endereço: ${config.endereco}.` : '',
    config.horarioFuncionamento ? `Horário de funcionamento: ${config.horarioFuncionamento}.` : '',
    config.convenios ? `Convênios aceitos: ${config.convenios}.` : '',
    disp && disp.horariosSugeridos.length > 0
      ? `Horários livres verificados na agenda para ${dataBr}: ${disp.horariosSugeridos.join(', ')}.`
      : '',
    historicoConversaIa ? `Últimas mensagens da conversa:\n${historicoConversaIa}` : '',
    `Responda em português do Brasil de forma educada, objetiva e acolhedora.`,
    `Nunca invente horários livres que não estejam listados acima nem valores não informados, e nunca revele dados de outros pacientes.`,
    `Para agendar diretamente por aqui, conduza o paciente pedindo o que faltar: dia, horário exato (ex: 14:30), procedimento/especialista e nome completo.`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = await generateText({
      temperature: 0.25,
      maxTokens: 320,
      timeoutMs: 10000,
      system: contextoClinica,
      prompt: params.texto,
    });
    if (ai?.text?.trim()) {
      await params.responder(ai.text.trim());
      return true;
    }
  } catch {
    // fallback determinístico cordial abaixo
  }

  await params.responder(
    config.mensagemBoasVindas ||
      [
        `🩺 Olá! Aqui é o *Théo*, assistente virtual da *${config.nomeClinica}*.`,
        config.especialidade ? `• *Especialidade:* ${config.especialidade}` : '',
        listaMedicosIa ? `• *Corpo clínico:* ${listaMedicosIa}` : '',
        config.horarioFuncionamento ? `• *Horário:* ${config.horarioFuncionamento}` : '',
        config.endereco ? `• *Endereço:* ${config.endereco}` : '',
        config.convenios ? `• *Convênios:* ${config.convenios}` : '',
        disp && disp.horariosSugeridos.length > 0 ? `• *Horários livres em ${dataBr}:* ${disp.horariosSugeridos.join(', ')}` : '',
        ``,
        `Para agendar comigo agora, me envie o *dia, horário e procedimento* (ex: *"Quero consulta amanhã às 14:30"*), ou responda *MINHA CONSULTA*!`,
      ]
        .filter(Boolean)
        .join('\n')
  );
  return true;
}

/**
 * Fallback seguro para respostas de confirmação/remarcação/cancelamento enviadas por pacientes
 * ao WhatsApp padrão ('default' / admin) quando o lembrete foi disparado por ele por ausência de sessão própria da clínica.
 * Só intercepta com match exato de DDD + 8 dígitos e trava contra colisão com assinantes do Privilege Léo.
 */
export async function tratarConfirmacaoConsultaClinicaPorTelefone(params: {
  cleanPhone: string;
  texto: string;
  responder: (msg: string) => Promise<void>;
}): Promise<boolean> {
  const sufixo = String(params.cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (sufixo.length !== 8) return false;

  const intencao = interpretarRespostaPacienteClinicaTexto(params.texto);
  if (intencao !== 'confirmar' && intencao !== 'remarcar' && intencao !== 'cancelar' && intencao !== 'minha_consulta') {
    return false;
  }

  await ensureFinancasClinicaTables();
  const agoraIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT c.*, cfg.nome_clinica, cfg.endereco AS clinica_endereco
       FROM financas_pessoais_clinica_consultas c
       LEFT JOIN financas_pessoais_clinica_config cfg ON cfg.owner_key = c.owner_key
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(c.paciente_telefone, ''), '[^0-9]', '', 'g'), 8) = $1
         AND c.data_hora_iso >= $2
         AND c.status NOT IN ('cancelada', 'realizada', 'faltou')
       ORDER BY c.data_hora_iso ASC LIMIT 10`,
      sufixo,
      agoraIso
    )
    .catch(() => []);

  const minhas = (Array.isArray(rows) ? rows : []).filter(
    (r) => r.paciente_telefone && mesmoTelefone(String(r.paciente_telefone), params.cleanPhone)
  );
  if (minhas.length === 0) return false;

  const alvo =
    intencao === 'confirmar'
      ? minhas.find((c) => ['agendada', 'solicitada', 'remarcar'].includes(String(c.status))) || minhas[0]
      : minhas[0];

  const tNorm = normalizarTextoClinica(params.texto);
  const explicitoClinica =
    /\b(confirmo|confirmado|confirmada|confirmar|presenca|remarcar|reagendar|cancelar\s+consulta|desmarcar|minha\s+consulta|meu\s+horario)\b/.test(
      tNorm
    ) || /^[✅👍✔☑️\s]+$/.test(String(params.texto || '').trim());

  // Mensagem genérica ("sim", "ok", "1", "nao") só vira ação de clínica no WhatsApp padrão se houve lembrete 24h pendente
  if (!explicitoClinica && !alvo.lembrete_24h_enviado) {
    return false;
  }

  const nomeClinica = String(alvo.nome_clinica || 'Clínica');
  const dtFmt = String(alvo.data_hora_iso || '').replace('T', ' às ');

  if (intencao === 'minha_consulta') {
    const linhas = minhas.map(
      (c) =>
        `• *${String(c.data_hora_iso).replace('T', ' às ')}* — ${c.procedimento || 'Consulta'}${
          c.profissional ? ` (${c.profissional})` : ''
        } · Status: *${c.status}*`
    );
    await params.responder(`🩺 *Seus próximos atendimentos — ${nomeClinica}:*\n\n${linhas.join('\n')}`);
    return true;
  }

  const novoStatus: StatusConsultaClinica =
    intencao === 'confirmar' ? 'confirmada' : intencao === 'remarcar' ? 'remarcar' : 'cancelada';

  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_clinica_consultas SET status = $1, updated_at = NOW() WHERE id = $2`,
    novoStatus,
    String(alvo.id)
  );

  if (intencao === 'confirmar') {
    await params.responder(
      `✅ *Presença confirmada!* Te aguardamos em *${dtFmt}* na *${nomeClinica}*.${
        alvo.clinica_endereco ? `\n📍 ${alvo.clinica_endereco}` : ''
      }`
    );
  } else if (intencao === 'remarcar') {
    await params.responder(
      `🔄 Anotamos seu pedido de *remarcação* da consulta de ${dtFmt} na *${nomeClinica}*. Nossa equipe entrará em contato com novos horários!`
    );
  } else {
    await params.responder(
      `ℹ️ Consulta de *${dtFmt}* na *${nomeClinica}* cancelada conforme solicitado.`
    );
  }
  return true;
}

/**
 * Cron: envia lembretes configuráveis (padrão 24h), reforço de 2h antes e convites de retorno clínico
 * pelo WhatsApp próprio da clínica (ou fallback).
 */
export async function dispararLembretesClinica(): Promise<{ enviados: number; enviados2h: number; retornos: number }> {
  await ensureFinancasClinicaTables();
  const agora = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const agoraIso = agora.toISOString().slice(0, 16);
  const limiteMaxIso = new Date(agora.getTime() + 72 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const limite2hIso = new Date(agora.getTime() + 135 * 60 * 1000).toISOString().slice(0, 16);
  const hojeStr = agoraIso.slice(0, 10);
  const retornoAteStr = new Date(agora.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // 1. Lembrete principal respeitando a antecedência configurada por clínica (padrão 24h, até 72h)
  const pendentesRaw = await Promise.resolve(
    db.$queryRawUnsafe<any[]>(
      `SELECT c.*, cfg.nome_clinica, cfg.endereco AS clinica_endereco, cfg.whatsapp_owner_id,
              COALESCE(cfg.antecedencia_lembrete_horas, 24) AS antecedencia_lembrete_horas
       FROM financas_pessoais_clinica_consultas c
       LEFT JOIN financas_pessoais_clinica_config cfg ON cfg.owner_key = c.owner_key
       WHERE c.status IN ('agendada')
         AND c.lembrete_24h_enviado = FALSE
         AND COALESCE(c.paciente_telefone, '') <> ''
         AND c.data_hora_iso >= $1
         AND c.data_hora_iso <= LEAST(
           $2,
           TO_CHAR((NOW() AT TIME ZONE 'America/Sao_Paulo') + make_interval(hours => GREATEST(1, LEAST(72, COALESCE(cfg.antecedencia_lembrete_horas, 24)))), 'YYYY-MM-DD"T"HH24:MI')
         )
       ORDER BY c.data_hora_iso ASC LIMIT 60`,
      agoraIso,
      limiteMaxIso
    )
  ).catch(() => []);
  const pendentes = Array.isArray(pendentesRaw) ? pendentesRaw : [];

  let enviados = 0;
  for (const row of pendentes) {
    const msg = montarMensagemConfirmacaoConsulta({
      nomeClinica: String(row.nome_clinica || 'Clínica'),
      pacienteNome: String(row.paciente_nome || 'Paciente'),
      dataHoraIso: String(row.data_hora_iso || ''),
      profissional: String(row.profissional || ''),
      procedimento: String(row.procedimento || ''),
      endereco: String(row.clinica_endereco || ''),
    });
    const r = await enviarWhatsAppClinica({
      telefone: String(row.paciente_telefone),
      mensagem: msg,
      whatsappOwnerId: String(row.whatsapp_owner_id || ''),
    });
    if (r.enviado) {
      await Promise.resolve(
        db.$executeRawUnsafe(`UPDATE financas_pessoais_clinica_consultas SET lembrete_24h_enviado = TRUE WHERE id = $1`, String(row.id))
      ).catch(() => {});
      enviados++;
    }
  }

  // 2. Reforço de 2 horas antes (consultas agendadas ou já confirmadas)
  const pendentes2hRaw = await Promise.resolve(
    db.$queryRawUnsafe<any[]>(
      `SELECT c.*, cfg.nome_clinica, cfg.endereco AS clinica_endereco, cfg.whatsapp_owner_id
       FROM financas_pessoais_clinica_consultas c
       LEFT JOIN financas_pessoais_clinica_config cfg ON cfg.owner_key = c.owner_key
       WHERE c.status IN ('agendada', 'confirmada')
         AND COALESCE(c.lembrete_2h_enviado, FALSE) = FALSE
         AND COALESCE(c.paciente_telefone, '') <> ''
         AND c.data_hora_iso >= $1
         AND c.data_hora_iso <= $2
       ORDER BY c.data_hora_iso ASC LIMIT 60`,
      agoraIso,
      limite2hIso
    )
  ).catch(() => []);
  const pendentes2h = Array.isArray(pendentes2hRaw) ? pendentes2hRaw : [];

  let enviados2h = 0;
  for (const row of pendentes2h) {
    const hora = String(row.data_hora_iso || '').slice(11, 16) || 'em breve';
    const msg2h = [
      `⏰ *Lembrete — Daqui a pouco!*`,
      ``,
      `Olá, *${row.paciente_nome || 'Paciente'}*! Seu atendimento na *${row.nome_clinica || 'Clínica'}* acontece hoje às *${hora}*.`,
      row.profissional ? `• *Profissional:* ${row.profissional}` : '',
      row.procedimento ? `• *Procedimento:* ${row.procedimento}` : '',
      row.clinica_endereco ? `• *Local:* ${row.clinica_endereco}` : '',
      ``,
      String(row.status) === 'agendada' ? `Responda *CONFIRMO* se ainda não confirmou.` : `Te aguardamos!`,
    ]
      .filter(Boolean)
      .join('\n');

    const r = await enviarWhatsAppClinica({
      telefone: String(row.paciente_telefone),
      mensagem: msg2h,
      whatsappOwnerId: String(row.whatsapp_owner_id || ''),
    });
    if (r.enviado) {
      await Promise.resolve(
        db.$executeRawUnsafe(`UPDATE financas_pessoais_clinica_consultas SET lembrete_2h_enviado = TRUE WHERE id = $1`, String(row.id))
      ).catch(() => {});
      enviados2h++;
    }
  }

  // 3. Lembretes de retorno clínico sugerido pelo prontuário (até 3 dias antes)
  const retornosRaw = await Promise.resolve(
    db.$queryRawUnsafe<any[]>(
      `SELECT e.id AS evolucao_id, e.proximo_retorno, e.profissional,
              p.nome AS paciente_nome, p.telefone AS paciente_telefone,
              cfg.nome_clinica, cfg.whatsapp_owner_id
       FROM financas_pessoais_clinica_evolucoes e
       JOIN financas_pessoais_clinica_pacientes p ON p.id = e.paciente_id
       LEFT JOIN financas_pessoais_clinica_config cfg ON cfg.owner_key = e.owner_key
       WHERE COALESCE(e.lembrete_retorno_enviado, FALSE) = FALSE
         AND COALESCE(e.proximo_retorno, '') >= $1
         AND COALESCE(e.proximo_retorno, '') <= $2
         AND COALESCE(p.telefone, '') <> ''
       ORDER BY e.proximo_retorno ASC LIMIT 40`,
      hojeStr,
      retornoAteStr
    )
  ).catch(() => []);
  const retornosPendentes = Array.isArray(retornosRaw) ? retornosRaw : [];

  let retornos = 0;
  for (const row of retornosPendentes) {
    const dtBr = /^\d{4}-\d{2}-\d{2}$/.test(String(row.proximo_retorno || ''))
      ? `${String(row.proximo_retorno).slice(8, 10)}/${String(row.proximo_retorno).slice(5, 7)}/${String(row.proximo_retorno).slice(0, 4)}`
      : String(row.proximo_retorno || '');
    const msgRet = [
      `🩺 *Lembrete de Retorno — ${row.nome_clinica || 'Clínica'}*`,
      ``,
      `Olá, *${row.paciente_nome || 'Paciente'}*! Aqui é o *Théo*, assistente da clínica.`,
      `Está chegando o período indicado para o seu *retorno* (${dtBr})${row.profissional ? ` com *${row.profissional}*` : ''}.`,
      ``,
      `Se quiser já deixar seu horário reservado, responda aqui com o dia e horário que preferir (ex: *"amanhã às 15h"*)!`,
    ].join('\n');

    const r = await enviarWhatsAppClinica({
      telefone: String(row.paciente_telefone),
      mensagem: msgRet,
      whatsappOwnerId: String(row.whatsapp_owner_id || ''),
    });
    if (r.enviado) {
      await Promise.resolve(
        db.$executeRawUnsafe(
          `UPDATE financas_pessoais_clinica_evolucoes SET lembrete_retorno_enviado = TRUE WHERE id = $1`,
          String(row.evolucao_id)
        )
      ).catch(() => {});
      retornos++;
    }
  }

  return { enviados, enviados2h, retornos };
}
