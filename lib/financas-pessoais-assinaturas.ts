// ============================================================
// ASSINATURAS E CADASTRO DE CLIENTES PF (FINANÇAS PESSOAIS)
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { hashPassword } from './auth-hash';
import { apenasDigitos } from './nfse/dps';
import { encontrarSessaoAdminPorNumero } from './nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from './baileys-manager';
import { hojeBrasilia } from './nfse/dps';
import { ehSomenteClinica } from './rotas-modulos';

let tabelaAssinaturasGarantida = false;

export const PRECO_MENSAL_PF = 39.9;
export const PRECO_ANUAL_MENSAL_PF = 29.9;
export const PRECO_ANUAL_TOTAL_PF = 358.8; // 12 x R$ 29,90

export const PRECO_MENSAL_CLINICA = 149.9;
export const PRECO_ANUAL_MENSAL_CLINICA = 119.9;
export const PRECO_ANUAL_TOTAL_CLINICA = 1438.8; // 12 x R$ 119,90

export const DIAS_BONUS_INDICADO_PF = 7; // +7 dias grátis extras (total 14 dias)
export const DIAS_BONUS_INDICADOR_PF = 30; // +30 dias grátis (1 mês) quando o amigo assinar

export const PLANOS_PF: Record<
  string,
  { id: string; nome: string; valorMensal: number; dias: number; statusInicial: 'trial' | 'ativo' }
> = {
  trial_7d: { id: 'trial_7d', nome: 'Teste Grátis (7 dias)', valorMensal: 0, dias: 7, statusInicial: 'trial' },
  mensal: { id: 'mensal', nome: 'Mensal PF', valorMensal: PRECO_MENSAL_PF, dias: 30, statusInicial: 'ativo' },
  anual: { id: 'anual', nome: 'Anual PF', valorMensal: PRECO_ANUAL_MENSAL_PF, dias: 365, statusInicial: 'ativo' },
  clinica_mensal: { id: 'clinica_mensal', nome: 'Clínicas Mensal', valorMensal: PRECO_MENSAL_CLINICA, dias: 30, statusInicial: 'ativo' },
  clinica_anual: { id: 'clinica_anual', nome: 'Clínicas Anual', valorMensal: PRECO_ANUAL_MENSAL_CLINICA, dias: 365, statusInicial: 'ativo' },
  cortesia: { id: 'cortesia', nome: 'Cortesia / VIP', valorMensal: 0, dias: 365, statusInicial: 'ativo' },
};

export async function ensureFinancasAssinaturasTable() {
  if (tabelaAssinaturasGarantida) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_assinaturas (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      plano TEXT NOT NULL DEFAULT 'trial_7d',
      valor_mensal DOUBLE PRECISION NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'trial',
      valido_ate TEXT NOT NULL,
      origem TEXT NOT NULL DEFAULT 'painel',
      gateway TEXT NOT NULL DEFAULT '',
      external_id TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_assin_user ON financas_pessoais_assinaturas(user_id)`
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_assin_email ON financas_pessoais_assinaturas(email)`
  );

  // Colunas de cupom/valor de renovação (idempotente)
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cupom_codigo TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS valor_renovacao DOUBLE PRECISION NOT NULL DEFAULT 29.9`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS boas_vindas_enviadas_em TIMESTAMP`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_lembrete_data TEXT NOT NULL DEFAULT ''`
  );
  // Dados pessoais, endereço, emprego e compartilhamento com cônjuge (idempotente)
  const colunasExtras = [
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cpf TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cep TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS endereco TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cidade TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS uf TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS emprego_empresa TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS emprego_cargo TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS emprego_tipo TEXT NOT NULL DEFAULT 'clt'`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS renda_mensal DOUBLE PRECISION NOT NULL DEFAULT 0`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS dia_pagamento INTEGER NOT NULL DEFAULT 5`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS titular_assinatura_id TEXT`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS conjuge_user_id TEXT`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS conjuge_nome TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS conjuge_email TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS conjuge_phone TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS compartilhar_financas BOOLEAN NOT NULL DEFAULT TRUE`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultima_cobranca_pix_data TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS codigo_indicacao TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS indicado_por_user_id TEXT`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS indicado_por_codigo TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS onboarding_etapa INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_pedido_dados_data TEXT NOT NULL DEFAULT ''`,
  ];
  for (const sql of colunasExtras) {
    await db.$executeRawUnsafe(sql);
  }

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_indicacoes (
      id TEXT PRIMARY KEY,
      indicador_user_id TEXT NOT NULL,
      indicador_codigo TEXT NOT NULL,
      indicado_user_id TEXT NOT NULL UNIQUE,
      indicado_nome TEXT NOT NULL DEFAULT '',
      indicado_email TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'cadastrado',
      dias_bonus_indicado INTEGER NOT NULL DEFAULT 7,
      dias_bonus_indicador INTEGER NOT NULL DEFAULT 30,
      recompensa_creditada_em TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_indic_indicador ON financas_pessoais_indicacoes(indicador_user_id)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_cupons (
      id TEXT PRIMARY KEY,
      codigo TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'percentual',
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      dias_trial_extra INTEGER NOT NULL DEFAULT 0,
      limite_usos INTEGER,
      usos_atuais INTEGER NOT NULL DEFAULT 0,
      valido_ate TEXT,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  // Em qual plano o cupom vale: 'anual' (padrão dos cupons antigos), 'mensal' ou 'ambos'
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_cupons ADD COLUMN IF NOT EXISTS aplica_em TEXT NOT NULL DEFAULT 'anual'`
  );
  // Mensalidade com desconto de cupom (0 = sem desconto, cobra PRECO_MENSAL_PF)
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS valor_mensal_cupom DOUBLE PRECISION NOT NULL DEFAULT 0`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS modulo TEXT NOT NULL DEFAULT 'pf'`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS valor_anual_custom DOUBLE PRECISION NOT NULL DEFAULT 0`
  );

  tabelaAssinaturasGarantida = true;
}

export type AplicaEmCupom = 'anual' | 'mensal' | 'ambos';

export function normalizarAplicaEmCupom(v: unknown): AplicaEmCupom {
  return v === 'mensal' || v === 'ambos' ? v : 'anual';
}

/**
 * Desconto de um cupom sobre um valor. Percentual vale sobre o valor; fixo é abatido de cada cobrança.
 * Função pura (usada pela validação e pelos testes).
 */
export function aplicarDescontoCupom(valorBase: number, tipo: 'percentual' | 'fixo', valorCfg: number) {
  const cfg = Math.max(0, Number(valorCfg || 0));
  const bruto = tipo === 'percentual' ? valorBase * (Math.min(100, cfg) / 100) : cfg;
  const desconto = Math.round(Math.min(valorBase, bruto) * 100) / 100;
  return { desconto, valorFinal: Math.max(0, Math.round((valorBase - desconto) * 100) / 100) };
}

/**
 * Preço que este assinante paga em cada plano, já com o cupom que ele usou no cadastro.
 * Única fonte do preço para Pix Sicoob, InfinitePay, renovação automática e painel.
 */
export function precosAssinaturaPf(reg?: {
  cupom_codigo?: string | null;
  valor_renovacao?: number | string | null;
  valor_mensal_cupom?: number | string | null;
} | null): { valorMensal: number; valorAnual: number } {
  const temCupom = Boolean(String(reg?.cupom_codigo || '').trim());
  const vr = Number(reg?.valor_renovacao || 0);
  const vm = Number(reg?.valor_mensal_cupom || 0);
  return {
    valorAnual: temCupom && vr > 0 && vr < PRECO_ANUAL_TOTAL_PF ? Math.round(vr * 100) / 100 : PRECO_ANUAL_TOTAL_PF,
    valorMensal: temCupom && vm > 0 && vm < PRECO_MENSAL_PF ? Math.round(vm * 100) / 100 : PRECO_MENSAL_PF,
  };
}

/**
 * Valores de assinatura do módulo Clínicas (padrão R$ 149,90/mês ou R$ 1.438,80/ano,
 * aceitando preço personalizado cadastrado para a clínica em valor_renovacao / valor_anual_custom).
 */
export function precosAssinaturaClinica(reg?: {
  modulo?: string | null;
  valor_renovacao?: number | string | null;
  valor_anual_custom?: number | string | null;
} | null): { valorMensal: number; valorAnual: number; personalizado: boolean } {
  const vr = Number(reg?.valor_renovacao || 0);
  const vac = Number(reg?.valor_anual_custom || 0);
  const usarCustomMensal = vr > 0 && (String(reg?.modulo || '') === 'clinica' || vr !== PRECO_ANUAL_MENSAL_PF);
  const valorMensal = usarCustomMensal ? Math.round(vr * 100) / 100 : PRECO_MENSAL_CLINICA;
  const valorAnual =
    vac > 0
      ? Math.round(vac * 100) / 100
      : usarCustomMensal && Math.abs(valorMensal - PRECO_MENSAL_CLINICA) > 0.01
        ? Math.round(valorMensal * 12 * 0.8 * 100) / 100
        : PRECO_ANUAL_TOTAL_CLINICA;
  return {
    valorMensal,
    valorAnual,
    personalizado: Math.abs(valorMensal - PRECO_MENSAL_CLINICA) > 0.01 || Math.abs(valorAnual - PRECO_ANUAL_TOTAL_CLINICA) > 0.01,
  };
}

export interface StatusAssinaturaClinica {
  isento: boolean;
  bloqueado: boolean;
  status: string;
  plano: string;
  validoAte: string;
  diasRestantes: number;
  valorMensal: number;
  valorAnual: number;
  personalizado: boolean;
}

/**
 * Resolve o status de assinatura do dono de uma Clínica (`somente-clinica`).
 * Administradores / consultores internos são isentos; usuários `somente-clinica` recebem
 * 7 dias de teste grátis ao primeiro acesso (se ainda não houver registro) e passam a
 * exigir pagamento via Pix Sicoob ou Cartão InfinitePay ao vencer.
 */
export async function resolverStatusAssinaturaClinica(donoUserId?: string | null): Promise<StatusAssinaturaClinica> {
  if (!donoUserId || !db.user?.findUnique) {
    return {
      isento: true,
      bloqueado: false,
      status: 'cortesia',
      plano: 'cortesia',
      validoAte: '',
      diasRestantes: 365,
      valorMensal: PRECO_MENSAL_CLINICA,
      valorAnual: PRECO_ANUAL_TOTAL_CLINICA,
      personalizado: false,
    };
  }

  const user = await Promise.resolve(
    db.user.findUnique({ where: { id: donoUserId }, select: { id: true, name: true, email: true, phone: true, role: true, allowedRoutes: true } })
  ).catch(() => null);

  if (!user || user.role === 'administrador' || !ehSomenteClinica(user.allowedRoutes)) {
    return {
      isento: true,
      bloqueado: false,
      status: 'cortesia',
      plano: 'cortesia',
      validoAte: '',
      diasRestantes: 365,
      valorMensal: PRECO_MENSAL_CLINICA,
      valorAnual: PRECO_ANUAL_TOTAL_CLINICA,
      personalizado: false,
    };
  }

  await ensureFinancasAssinaturasTable();
  const rowsRaw = await Promise.resolve(
    db.$queryRawUnsafe<any[]>(
      `SELECT id, status, plano, valido_ate, modulo, valor_renovacao, valor_anual_custom
       FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
      user.id
    )
  ).catch(() => []);
  let row = Array.isArray(rowsRaw) ? rowsRaw[0] : null;

  if (!row) {
    const validoAteTrial = calcularDataValidade(7);
    const idNovo = crypto.randomUUID();
    await Promise.resolve(
      db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_assinaturas
          (id, user_id, nome, email, phone, plano, valor_mensal, status, valido_ate, origem, modulo, valor_renovacao, valor_anual_custom, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'trial_7d', 0, 'trial', $6, 'clinica_auto', 'clinica', $7, $8, NOW(), NOW())`,
        idNovo,
        user.id,
        user.name || 'Clínica',
        String(user.email || '').toLowerCase(),
        String(user.phone || ''),
        validoAteTrial,
        PRECO_MENSAL_CLINICA,
        PRECO_ANUAL_TOTAL_CLINICA
      )
    ).catch(() => {});
    row = {
      id: idNovo,
      status: 'trial',
      plano: 'trial_7d',
      valido_ate: validoAteTrial,
      modulo: 'clinica',
      valor_renovacao: PRECO_MENSAL_CLINICA,
      valor_anual_custom: PRECO_ANUAL_TOTAL_CLINICA,
    };
  }

  const st = String(row.status || 'trial');
  const rawValido = row.valido_ate;
  const validoAte =
    rawValido instanceof Date
      ? rawValido.toISOString().slice(0, 10)
      : String(rawValido || '').trim().slice(0, 10);
  const hojeStr = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const hojeMs = Date.parse(`${hojeStr}T12:00:00Z`);
  const validMs = /^\d{4}-\d{2}-\d{2}$/.test(validoAte) ? Date.parse(`${validoAte}T12:00:00Z`) : hojeMs;
  const diasRestantes = Number.isFinite(validMs) ? Math.ceil((validMs - hojeMs) / (24 * 60 * 60 * 1000)) : 0;
  const expirado = (st === 'trial' || st === 'ativo') && (!validoAte || diasRestantes < 0);
  const statusEfetivo = st === 'suspenso' || st === 'cancelado' ? st : expirado ? 'expirado' : st;
  const { valorMensal, valorAnual, personalizado } = precosAssinaturaClinica(row);

  return {
    isento: false,
    bloqueado: ['expirado', 'suspenso', 'cancelado'].includes(statusEfetivo),
    status: statusEfetivo,
    plano: String(row.plano || 'trial_7d'),
    validoAte,
    diasRestantes,
    valorMensal,
    valorAnual,
    personalizado,
  };
}

export async function validarCupomPf(codigoRaw: string, valorBase = PRECO_ANUAL_TOTAL_PF): Promise<{
  valido: boolean;
  apenasAnual: boolean;
  aplicaEm?: AplicaEmCupom;
  valorMensalOriginal?: number;
  descontoMensal?: number;
  valorMensalFinal?: number;
  erro?: string;
  codigo?: string;
  tipo?: 'percentual' | 'fixo';
  valorDescontoConfig?: number;
  valorOriginal: number;
  desconto: number;
  valorFinal: number;
  valorMensalEquivalente: number;
  diasTrialExtra: number;
}> {
  await ensureFinancasAssinaturasTable();
  const codigo = String(codigoRaw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!codigo) {
    return {
      valido: false,
      apenasAnual: true,
      erro: 'Informe um código de cupom.',
      valorOriginal: valorBase,
      desconto: 0,
      valorFinal: valorBase,
      valorMensalEquivalente: Math.round((valorBase / 12) * 100) / 100,
      diasTrialExtra: 0,
    };
  }

  const rows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_cupons WHERE codigo = $1 LIMIT 1`,
    codigo
  );
  const c = rows[0];
  if (!c || !c.ativo) {
    return {
      valido: false,
      apenasAnual: true,
      erro: 'Cupom inválido ou inativo.',
      valorOriginal: valorBase,
      desconto: 0,
      valorFinal: valorBase,
      valorMensalEquivalente: Math.round((valorBase / 12) * 100) / 100,
      diasTrialExtra: 0,
    };
  }

  const hoje = hojeBrasilia();
  if (c.valido_ate && String(c.valido_ate) < hoje) {
    return {
      valido: false,
      apenasAnual: true,
      erro: 'Este cupom já expirou.',
      valorOriginal: valorBase,
      desconto: 0,
      valorFinal: valorBase,
      valorMensalEquivalente: Math.round((valorBase / 12) * 100) / 100,
      diasTrialExtra: 0,
    };
  }
  if (c.limite_usos !== null && c.limite_usos !== undefined && Number(c.usos_atuais || 0) >= Number(c.limite_usos)) {
    return {
      valido: false,
      apenasAnual: true,
      erro: 'Este cupom atingiu o limite de usos.',
      valorOriginal: valorBase,
      desconto: 0,
      valorFinal: valorBase,
      valorMensalEquivalente: Math.round((valorBase / 12) * 100) / 100,
      diasTrialExtra: 0,
    };
  }

  const tipo: 'percentual' | 'fixo' = c.tipo === 'fixo' ? 'fixo' : 'percentual';
  const valCfg = Math.max(0, Number(c.valor || 0));
  const aplicaEm = normalizarAplicaEmCupom(c.aplica_em);
  const valeAnual = aplicaEm !== 'mensal';
  const valeMensal = aplicaEm !== 'anual';

  const anual = valeAnual ? aplicarDescontoCupom(valorBase, tipo, valCfg) : { desconto: 0, valorFinal: valorBase };
  const mensal = valeMensal
    ? aplicarDescontoCupom(PRECO_MENSAL_PF, tipo, valCfg)
    : { desconto: 0, valorFinal: PRECO_MENSAL_PF };
  const diasTrialExtra = Math.max(0, Number(c.dias_trial_extra || 0));

  return {
    valido: true,
    apenasAnual: aplicaEm === 'anual',
    aplicaEm,
    codigo,
    tipo,
    valorDescontoConfig: valCfg,
    valorOriginal: valorBase,
    desconto: anual.desconto,
    valorFinal: anual.valorFinal,
    valorMensalEquivalente: Math.round((anual.valorFinal / 12) * 100) / 100,
    valorMensalOriginal: PRECO_MENSAL_PF,
    descontoMensal: mensal.desconto,
    valorMensalFinal: mensal.valorFinal,
    diasTrialExtra,
  };
}

export async function consumirCupomPf(codigo: string) {
  if (!codigo) return;
  await ensureFinancasAssinaturasTable();
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_cupons SET usos_atuais = usos_atuais + 1 WHERE codigo = $1`,
    codigo.trim().toUpperCase()
  );
}

export function normalizarTelefoneBr(tel: string): string {
  const dig = apenasDigitos(tel || '');
  if (!dig) return '';
  if (dig.startsWith('55') && dig.length >= 12) return dig;
  if (dig.length === 10 || dig.length === 11) return `55${dig}`;
  return dig;
}

export function calcularDataValidade(dias: number, base?: Date): string {
  const d = base ? new Date(base.getTime()) : new Date();
  d.setDate(d.getDate() + Math.max(1, dias));
  return d.toISOString().slice(0, 10);
}

export async function enviarBoasVindasPfWhatsApp(params: {
  nome: string;
  email: string;
  senhaPlana?: string | null;
  phone: string;
  planoNome: string;
  validoAte: string;
  appUrl?: string;
  /** Conta criada com "Continuar com Google": não tem senha para mostrar */
  loginGoogle?: boolean;
  modulo?: 'pf' | 'clinica';
}): Promise<boolean> {
  const phoneNorm = normalizarTelefoneBr(params.phone);
  if (!phoneNorm || phoneNorm.length < 10) return false;

  try {
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) return false;

    const baseUrl = (
      params.appUrl ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'https://privilegecontabilidade.cnt.br'
    ).replace(/\/$/, '');

    const primeiroNome = params.nome.trim().split(/\s+/)[0] || 'Cliente';
    const blocoSenha = params.loginGoogle
      ? `🔑 Para entrar, use o botão *"Continuar com Google"*.\n`
      : params.senhaPlana
        ? `🔑 *Senha:* ${params.senhaPlana}\n`
        : `🔑 Use a senha que você cadastrou no acesso.\n`;

    if (params.modulo === 'clinica' || /cl[ií]nica/i.test(params.planoNome)) {
      const textoClinica = [
        `🩺 *Assinatura Privilege Clínicas Ativada, ${primeiroNome}!*`,
        ``,
        `Seu módulo de **Clínicas, Agenda com Théo (IA no WhatsApp) e Emissão de NFS-e** está liberado (${params.planoNome} · válido até ${params.validoAte}).`,
        `🌐 *Painel:* ${baseUrl}/login`,
        `📧 *E-mail:* ${params.email}`,
        blocoSenha.trimEnd(),
      ].join('\n');
      const resCl = await sendBaileysLiveMessage(phoneNorm, textoClinica, undefined, ownerId);
      return Boolean(resCl?.sent);
    }

    // LGPD: sem o aceite do termo (cadastro pelo painel ou pelo Google), o 1º passo é pedir o aceite;
    // com aceite (cadastro web com a caixa marcada), já vai direto para o cadastro em 1 mensagem
    const { termoAceitoPorTelefone, urlTermoLeo } = await import('./leo-lgpd');
    const { perguntaOnboardingCompletaPf } = await import('./financas-pessoais-parametrizacao');
    const jaAceitou = await termoAceitoPorTelefone(phoneNorm).catch(() => false);

    const texto = [
      `🎉 *Bem-vindo(a) ao Privilege Léo, ${primeiroNome}!*`,
      `Aqui é o *Léo*, seu assessor financeiro no WhatsApp, com Inteligência Artificial.`,
      ``,
      `Seu acesso já está liberado (${params.planoNome} · válido até ${params.validoAte}):`,
      `🌐 *Painel:* ${baseUrl}/login`,
      `📧 *E-mail:* ${params.email}`,
      blocoSenha.trimEnd(),
      ``,
      ...(jaAceitou
        ? [perguntaOnboardingCompletaPf()]
        : [
            `🔐 *Antes de começar, sua privacidade:* eu guardo seus gastos, contas e compromissos, transcrevo seus áudios e leio suas fotos usando serviços de IA (alguns fora do Brasil). Seus dados nunca são vendidos e você pode pedir para apagar tudo quando quiser.`,
            `📄 *Termo de Uso e Privacidade:* ${urlTermoLeo()}`,
            ``,
            `👉 Responda *ACEITO* para começar — aí eu configuro tudo com você em 1 mensagem.`,
          ]),
    ].join('\n');

    const resWa = await sendBaileysLiveMessage(phoneNorm, texto, undefined, ownerId);
    if (resWa?.sent) {
      const sufixo = apenasDigitos(phoneNorm).slice(-8);
      if (sufixo.length === 8) {
        await db
          .$executeRawUnsafe(
            `UPDATE financas_pessoais_assinaturas
             SET onboarding_etapa = 1, updated_at = NOW()
             WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
               AND COALESCE(onboarding_etapa, 0) = 0`,
            sufixo
          )
          .catch(() => {});
      }
    }
    return Boolean(resWa?.sent);
  } catch (err) {
    console.warn('Falha ao enviar boas-vindas PF no WhatsApp:', err);
    return false;
  }
}

export async function criarOuAtivarAssinantePf(params: {
  nome: string;
  email: string;
  phone: string;
  senha?: string;
  plano?: string;
  valorMensal?: number;
  diasValidade?: number;
  status?: 'trial' | 'ativo' | 'suspenso' | 'cancelado';
  origem?: string;
  gateway?: string;
  externalId?: string;
  cupomCodigo?: string;
  valorRenovacao?: number;
  valorAnualCustom?: number;
  modulo?: 'pf' | 'clinica';
  preservarRotasExistentes?: boolean;
  /** Mensalidade com desconto do cupom (só quando o cupom vale no mensal) */
  valorMensalCupom?: number;
  cpf?: string;
  cep?: string;
  endereco?: string;
  cidade?: string;
  uf?: string;
  empregoEmpresa?: string;
  empregoCargo?: string;
  empregoTipo?: string;
  rendaMensal?: number;
  diaPagamento?: number;
  enviarWhatsapp?: boolean;
  appUrl?: string;
  /** Aceite do Termo/Privacidade marcado no cadastro (registrado antes das boas-vindas, com IP e navegador) */
  aceiteTermo?: { ip?: string | null; userAgent?: string | null } | null;
}) {
  await ensureFinancasAssinaturasTable();

  const nome = String(params.nome || '').trim();
  const email = String(params.email || '').trim().toLowerCase();
  const phone = normalizarTelefoneBr(params.phone || '');
  const planoKey = params.plano && PLANOS_PF[params.plano] ? params.plano : 'trial_7d';
  const spec = PLANOS_PF[planoKey];
  const ehClinica = params.modulo === 'clinica' || planoKey.startsWith('clinica_');
  const valorMensal =
    typeof params.valorMensal === 'number' && Number.isFinite(params.valorMensal)
      ? params.valorMensal
      : spec.valorMensal;
  const dias = typeof params.diasValidade === 'number' ? params.diasValidade : spec.dias;
  const status = params.status || spec.statusInicial;
  const validoAte = calcularDataValidade(dias);

  // 1. Cria ou atualiza User
  let user = await db.user.findFirst({ where: { email } });
  let senhaGerada: string | null = null;
  let usuarioNovo = false;

  if (!user) {
    usuarioNovo = true;
    const senhaFinal = (params.senha || '').trim() || String(Math.floor(100000 + Math.random() * 900000));
    senhaGerada = senhaFinal;
    user = await db.user.create({
      data: {
        name: nome,
        email,
        password: hashPassword(senhaFinal),
        role: 'cliente',
        empresaIds: [],
        allowedRoutes: ehClinica
          ? ['somente-clinica', '/cliente/clinica', '/cliente/whatsapp', '/cliente/nfse']
          : ['/cliente/dashboard3', '/cliente/financas-pessoais'],
        phone: phone || null,
      },
    });
  } else {
    const rotas = Array.isArray(user.allowedRoutes) ? [...user.allowedRoutes] : [];
    const naoAlterarRotas = Boolean(params.preservarRotasExistentes || ehClinica || ehSomenteClinica(rotas));
    if (!naoAlterarRotas) {
      if (!rotas.includes('/cliente/dashboard3')) {
        rotas.push('/cliente/dashboard3');
      }
      if (!rotas.includes('/cliente/financas-pessoais')) {
        rotas.push('/cliente/financas-pessoais');
      }
    }
    const updateData: any = {
      ...(naoAlterarRotas ? {} : { allowedRoutes: rotas }),
      ...(phone ? { phone } : {}),
    };
    if (params.senha && params.senha.trim().length >= 6) {
      updateData.password = hashPassword(params.senha.trim());
      senhaGerada = params.senha.trim();
    }
    user = await db.user.update({
      where: { id: user.id },
      data: updateData,
    });
  }

  // 2. Cria ou atualiza assinatura PF / Clínica
  const existentes = await db.$queryRawUnsafe<Array<{ id: string; modulo?: string }>>(
    `SELECT id, modulo FROM financas_pessoais_assinaturas WHERE user_id = $1 OR email = $2 LIMIT 1`,
    user.id,
    email
  );

  let assinaturaId = existentes[0]?.id;
  const moduloFinal: 'pf' | 'clinica' =
    ehClinica || existentes[0]?.modulo === 'clinica' || ehSomenteClinica(user.allowedRoutes) ? 'clinica' : 'pf';
  const cupomCodigo = String(params.cupomCodigo || '').trim().toUpperCase();
  const valorRenovacao =
    typeof params.valorRenovacao === 'number' && Number.isFinite(params.valorRenovacao)
      ? Math.max(0, params.valorRenovacao)
      : moduloFinal === 'clinica'
        ? PRECO_MENSAL_CLINICA
        : PLANOS_PF.mensal.valorMensal;
  const valorAnualCustom =
    typeof params.valorAnualCustom === 'number' && Number.isFinite(params.valorAnualCustom)
      ? Math.max(0, Math.round(params.valorAnualCustom * 100) / 100)
      : -1;
  const valorMensalCupom =
    typeof params.valorMensalCupom === 'number' && Number.isFinite(params.valorMensalCupom)
      ? Math.max(0, Math.round(params.valorMensalCupom * 100) / 100)
      : 0;

  if (assinaturaId) {
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_assinaturas
       SET nome = $1, phone = $2, plano = $3, valor_mensal = $4, status = $5, valido_ate = $6,
           gateway = COALESCE(NULLIF($7, ''), gateway),
           external_id = COALESCE(NULLIF($8, ''), external_id),
           cupom_codigo = COALESCE(NULLIF($9, ''), cupom_codigo),
           valor_renovacao = CASE WHEN $10 >= 0 THEN $10 ELSE valor_renovacao END,
           cpf = COALESCE(NULLIF($11, ''), cpf),
           cep = COALESCE(NULLIF($12, ''), cep),
           endereco = COALESCE(NULLIF($13, ''), endereco),
           cidade = COALESCE(NULLIF($14, ''), cidade),
           uf = COALESCE(NULLIF($15, ''), uf),
           emprego_empresa = COALESCE(NULLIF($16, ''), emprego_empresa),
           emprego_cargo = COALESCE(NULLIF($17, ''), emprego_cargo),
           emprego_tipo = COALESCE(NULLIF($18, ''), emprego_tipo),
           renda_mensal = CASE WHEN $19 > 0 THEN $19 ELSE renda_mensal END,
           dia_pagamento = CASE WHEN $20 > 0 THEN $20 ELSE dia_pagamento END,
           valor_mensal_cupom = CASE WHEN $22 >= 0 THEN $22 ELSE valor_mensal_cupom END,
           modulo = COALESCE(NULLIF($23, ''), modulo),
           valor_anual_custom = CASE WHEN $24 >= 0 THEN $24 ELSE valor_anual_custom END,
           updated_at = NOW()
       WHERE id = $21`,
      nome || user.name,
      phone || user.phone || '',
      planoKey,
      valorMensal,
      status,
      validoAte,
      params.gateway || '',
      params.externalId || '',
      cupomCodigo,
      typeof params.valorRenovacao === 'number' ? valorRenovacao : -1,
      String(params.cpf || '').trim(),
      String(params.cep || '').trim(),
      String(params.endereco || '').trim(),
      String(params.cidade || '').trim(),
      String(params.uf || '').trim().toUpperCase().slice(0, 2),
      String(params.empregoEmpresa || '').trim(),
      String(params.empregoCargo || '').trim(),
      String(params.empregoTipo || '').trim(),
      Number(params.rendaMensal || 0),
      Number(params.diaPagamento || 0),
      assinaturaId,
      typeof params.valorMensalCupom === 'number' ? valorMensalCupom : -1,
      moduloFinal,
      valorAnualCustom
    );
  } else {
    assinaturaId = crypto.randomUUID();
    const codigoIndicacaoNovo = gerarCodigoIndicacaoBase(nome || user.name || email);
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_assinaturas
        (id, user_id, nome, email, phone, plano, valor_mensal, status, valido_ate, origem, gateway, external_id, cupom_codigo, valor_renovacao,
         cpf, cep, endereco, cidade, uf, emprego_empresa, emprego_cargo, emprego_tipo, renda_mensal, dia_pagamento, codigo_indicacao,
         valor_mensal_cupom, modulo, valor_anual_custom, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, NOW(), NOW())`,
      assinaturaId,
      user.id,
      nome || user.name,
      email,
      phone || user.phone || '',
      planoKey,
      valorMensal,
      status,
      validoAte,
      params.origem || 'painel',
      params.gateway || '',
      params.externalId || '',
      cupomCodigo,
      valorRenovacao,
      String(params.cpf || '').trim(),
      String(params.cep || '').trim(),
      String(params.endereco || '').trim(),
      String(params.cidade || '').trim(),
      String(params.uf || '').trim().toUpperCase().slice(0, 2),
      String(params.empregoEmpresa || '').trim(),
      String(params.empregoCargo || '').trim(),
      String(params.empregoTipo || 'clt').trim(),
      Math.max(0, Number(params.rendaMensal || 0)),
      Math.min(31, Math.max(1, Number(params.diaPagamento || 5))),
      codigoIndicacaoNovo,
      valorMensalCupom,
      moduloFinal,
      valorAnualCustom > 0 ? valorAnualCustom : 0
    );
  }

  // Se ativou um plano pago (mensal ou anual), credita automaticamente +30 dias grátis para quem indicou (se houver)
  if (status === 'ativo' && (planoKey === 'mensal' || planoKey === 'anual')) {
    await processarRecompensaIndicacaoAoPagar(user.id).catch((err) => {
      console.warn('Falha ao processar recompensa Indique e Ganhe:', err);
    });
  }

  // Aceite do termo feito no cadastro web: registra antes das boas-vindas (que então já pulam o pedido de aceite)
  if (params.aceiteTermo && moduloFinal !== 'clinica') {
    const { registrarAceiteTermo } = await import('./leo-lgpd');
    await registrarAceiteTermo({
      canal: 'cadastro_web',
      userId: user.id,
      phone: phone || user.phone || '',
      ip: params.aceiteTermo.ip,
      userAgent: params.aceiteTermo.userAgent,
    }).catch((err) => console.warn('Falha ao registrar aceite do termo no cadastro:', err));
  }

  let whatsappEnviado = false;
  if (params.enviarWhatsapp !== false && (phone || user.phone)) {
    whatsappEnviado = await enviarBoasVindasPfWhatsApp({
      nome: nome || user.name,
      email,
      senhaPlana: senhaGerada,
      phone: phone || user.phone || '',
      planoNome: spec.nome,
      validoAte,
      appUrl: params.appUrl,
      loginGoogle: String(params.origem || '').startsWith('google'),
      modulo: moduloFinal,
    });
    if (whatsappEnviado) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas SET boas_vindas_enviadas_em = NOW() WHERE id = $1`,
        assinaturaId
      );
    }
  }

  return {
    assinaturaId,
    user,
    usuarioNovo,
    senhaGerada,
    plano: planoKey,
    status,
    validoAte,
    whatsappEnviado,
  };
}

// ============================================================
// PROGRAMA INDIQUE E GANHE (PF)
// ============================================================

function gerarCodigoIndicacaoBase(nomeOuEmail: string): string {
  const limpo = String(nomeOuEmail || 'PRIV')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
  const prefixo = (limpo.slice(0, 5) || 'PRIV').padEnd(4, 'X');
  const sufixo = crypto.randomBytes(2).toString('hex').toUpperCase().slice(0, 4);
  return `${prefixo}${sufixo}`;
}

export async function garantirCodigoIndicacaoUsuario(userId: string): Promise<string> {
  await ensureFinancasAssinaturasTable();
  const rows = await db.$queryRawUnsafe<Array<{ id: string; nome: string; email: string; codigo_indicacao: string }>>(
    `SELECT id, nome, email, codigo_indicacao FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
    userId
  );

  if (rows[0]?.codigo_indicacao) {
    return String(rows[0].codigo_indicacao).trim().toUpperCase();
  }

  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  const baseNome = rows[0]?.nome || user?.name || user?.email || 'PRIV';

  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const candidato = gerarCodigoIndicacaoBase(baseNome);
    const dup = await db.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financas_pessoais_assinaturas WHERE codigo_indicacao = $1 LIMIT 1`,
      candidato
    );
    if (dup.length === 0) {
      if (rows[0]?.id) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET codigo_indicacao = $1, updated_at = NOW() WHERE id = $2`,
          candidato,
          rows[0].id
        );
      }
      return candidato;
    }
  }

  const fallback = `PF${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  if (rows[0]?.id) {
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_assinaturas SET codigo_indicacao = $1, updated_at = NOW() WHERE id = $2`,
      fallback,
      rows[0].id
    );
  }
  return fallback;
}

export async function validarCodigoIndicacaoPf(codigoRaw: string): Promise<{
  valido: boolean;
  codigo?: string;
  indicadorUserId?: string;
  indicadorNome?: string;
  indicadorEmail?: string;
  diasBonusIndicado: number;
  diasBonusIndicador: number;
}> {
  await ensureFinancasAssinaturasTable();
  const codigo = String(codigoRaw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!codigo || codigo.length < 4) {
    return { valido: false, diasBonusIndicado: 0, diasBonusIndicador: 0 };
  }

  const rows = await db.$queryRawUnsafe<Array<{ user_id: string; nome: string; email: string; codigo_indicacao: string }>>(
    `SELECT user_id, nome, email, codigo_indicacao FROM financas_pessoais_assinaturas WHERE UPPER(codigo_indicacao) = $1 LIMIT 1`,
    codigo
  );
  if (!rows[0]) {
    return { valido: false, diasBonusIndicado: 0, diasBonusIndicador: 0 };
  }

  const primeiroNome = String(rows[0].nome || '').trim().split(/\s+/)[0] || 'Um amigo';
  return {
    valido: true,
    codigo: String(rows[0].codigo_indicacao).toUpperCase(),
    indicadorUserId: String(rows[0].user_id),
    indicadorNome: primeiroNome,
    indicadorEmail: String(rows[0].email || '').toLowerCase(),
    diasBonusIndicado: DIAS_BONUS_INDICADO_PF,
    diasBonusIndicador: DIAS_BONUS_INDICADOR_PF,
  };
}

export async function registrarIndicacaoPf(params: {
  indicadorUserId: string;
  indicadorCodigo: string;
  indicadoUserId: string;
  indicadoNome: string;
  indicadoEmail: string;
}) {
  await ensureFinancasAssinaturasTable();
  if (!params.indicadorUserId || !params.indicadoUserId || params.indicadorUserId === params.indicadoUserId) {
    return;
  }

  const id = crypto.randomUUID();
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_indicacoes
      (id, indicador_user_id, indicador_codigo, indicado_user_id, indicado_nome, indicado_email, status, dias_bonus_indicado, dias_bonus_indicador, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'cadastrado', $7, $8, NOW())
     ON CONFLICT (indicado_user_id) DO NOTHING`,
    id,
    params.indicadorUserId,
    params.indicadorCodigo.toUpperCase(),
    params.indicadoUserId,
    params.indicadoNome,
    params.indicadoEmail.toLowerCase(),
    DIAS_BONUS_INDICADO_PF,
    DIAS_BONUS_INDICADOR_PF
  );

  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas
     SET indicado_por_user_id = $1, indicado_por_codigo = $2, updated_at = NOW()
     WHERE user_id = $3 AND (indicado_por_user_id IS NULL OR indicado_por_user_id = '')`,
    params.indicadorUserId,
    params.indicadorCodigo.toUpperCase(),
    params.indicadoUserId
  );
}

export async function processarRecompensaIndicacaoAoPagar(indicadoUserId: string): Promise<{
  creditado: boolean;
  indicadorUserId?: string;
  novaValidade?: string;
}> {
  await ensureFinancasAssinaturasTable();

  const indRows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_indicacoes WHERE indicado_user_id = $1 AND status = 'cadastrado' LIMIT 1`,
    indicadoUserId
  );
  const ind = indRows[0];
  if (!ind) return { creditado: false };

  const diasBonus = Math.max(1, Number(ind.dias_bonus_indicador || DIAS_BONUS_INDICADOR_PF));
  const indicadorUserId = String(ind.indicador_user_id);

  // Marca como convertido atomicamente (evita crédito duplicado em chamadas simultâneas)
  const atualizados = await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_indicacoes
     SET status = 'convertido', recompensa_creditada_em = NOW()
     WHERE id = $1 AND status = 'cadastrado'`,
    ind.id
  );
  if (!atualizados) return { creditado: false };

  const assinIndicadorRows = await db.$queryRawUnsafe<any[]>(
    `SELECT id, nome, phone, valido_ate, status FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
    indicadorUserId
  );
  const assinIndicador = assinIndicadorRows[0];
  if (!assinIndicador) return { creditado: false };

  const hojeIso = hojeBrasilia();
  const validadeAtual = String(assinIndicador.valido_ate || '');
  const baseDate = validadeAtual && validadeAtual > hojeIso ? new Date(`${validadeAtual}T12:00:00Z`) : new Date();
  const novaValidade = calcularDataValidade(diasBonus, baseDate);

  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas
     SET valido_ate = $1,
         status = CASE WHEN status IN ('expirado', 'suspenso', 'trial') THEN 'ativo' ELSE status END,
         updated_at = NOW()
     WHERE id = $2`,
    novaValidade,
    assinIndicador.id
  );

  // Notifica quem indicou no WhatsApp
  const phoneNorm = normalizarTelefoneBr(String(assinIndicador.phone || ''));
  if (phoneNorm.length >= 10) {
    try {
      const ownerId = await encontrarSessaoAdminPorNumero();
      if (ownerId) {
        const nomeIndicado = String(ind.indicado_nome || 'Seu amigo').trim().split(/\s+/)[0];
        const [ano, mes, dia] = novaValidade.split('-');
        const msg = [
          `🎉 *Parabéns! Você ganhou +${diasBonus} dias grátis!*`,
          ``,
          `*${nomeIndicado}* assinou o *Privilege Léo* usando o seu link de indicação.`,
          `✅ Sua assinatura foi estendida automaticamente até *${dia}/${mes}/${ano}*!`,
          ``,
          `Continue indicando amigos pelo seu link no painel — cada amigo que assinar garante mais *1 mês grátis* para você! 🚀`,
        ].join('\n');
        await sendBaileysLiveMessage(phoneNorm, msg, undefined, ownerId).catch(() => { });
      }
    } catch {
      // não interrompe o crédito
    }
  }

  return { creditado: true, indicadorUserId, novaValidade };
}

export async function obterResumoIndicacoesPorTelefone(cleanPhone: string): Promise<{
  encontrado: boolean;
  nome?: string;
  codigoIndicacao?: string;
  linkIndicacao?: string;
  totalIndicados: number;
  totalConvertidos: number;
  diasGanhos: number;
}> {
  await ensureFinancasAssinaturasTable();
  const dig = apenasDigitos(cleanPhone || '');
  const sufixo = dig.slice(-8);
  if (sufixo.length < 8) {
    return { encontrado: false, totalIndicados: 0, totalConvertidos: 0, diasGanhos: 0 };
  }

  const rows = await db.$queryRawUnsafe<Array<{ user_id: string; nome: string }>>(
    `SELECT user_id, nome FROM financas_pessoais_assinaturas
     WHERE RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 8) = $1
     ORDER BY updated_at DESC
     LIMIT 1`,
    sufixo
  );

  let userId = rows[0]?.user_id;
  let nome = rows[0]?.nome || '';

  if (!userId) {
    // Mesmo final de 8 dígitos E mesmo DDD, para não mostrar o link/placar de outra pessoa
    const { buscarUsuariosPorTelefonePf } = await import('./financas-pessoais-aprendizado');
    const dono = await buscarUsuariosPorTelefonePf(cleanPhone);
    const uRows = dono[0]?.id
      ? await db.$queryRawUnsafe<Array<{ id: string; name: string }>>(
          `SELECT id, name FROM "User" WHERE id = $1 LIMIT 1`,
          dono[0].id
        )
      : [];
    if (!uRows[0]) {
      return { encontrado: false, totalIndicados: 0, totalConvertidos: 0, diasGanhos: 0 };
    }
    userId = uRows[0].id;
    nome = uRows[0].name || '';
  }

  const codigoIndicacao = await garantirCodigoIndicacaoUsuario(userId);
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');
  const linkIndicacao = `${baseUrl}/financas-pessoais?ref=${encodeURIComponent(codigoIndicacao)}`;

  const indRows = await db.$queryRawUnsafe<Array<{ status: string; dias_bonus_indicador: number }>>(
    `SELECT status, dias_bonus_indicador FROM financas_pessoais_indicacoes WHERE indicador_user_id = $1`,
    userId
  );

  const totalIndicados = indRows.length;
  const totalConvertidos = indRows.filter((r) => r.status === 'convertido').length;
  const diasGanhos = indRows
    .filter((r) => r.status === 'convertido')
    .reduce((acc, r) => acc + Number(r.dias_bonus_indicador || DIAS_BONUS_INDICADOR_PF), 0);

  return {
    encontrado: true,
    nome,
    codigoIndicacao,
    linkIndicacao,
    totalIndicados,
    totalConvertidos,
    diasGanhos,
  };
}

/**
 * Régua Automática de Retenção e Conversão de Trial (Padrão Startup SaaS):
 * - D+3 (faltando 4 dias para acabar o trial): envia dica prática de ativação ("Aha! Moment") se o usuário tiver poucos lançamentos.
 * - D+6 / Véspera do vencimento (faltando 1 ou 0 dias): envia balanço do que a IA já organizou + link direto de assinatura (R$ 39,90/mês ou R$ 29,90/mês no Anual).
 */
export async function processarReguaAutomaticaConversaoTrialPf(): Promise<{
  verificados: number;
  enviadosD3: number;
  enviadosVespera: number;
}> {
  await ensureFinancasAssinaturasTable();
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_nudge_trial_dia INTEGER NOT NULL DEFAULT 0`
  );

  const ownerId = await encontrarSessaoAdminPorNumero();
  if (!ownerId) {
    return { verificados: 0, enviadosD3: 0, enviadosVespera: 0 };
  }

  const trials = await db.$queryRawUnsafe<any[]>(
    `SELECT id, user_id, nome, phone, valido_ate, ultimo_nudge_trial_dia
     FROM financas_pessoais_assinaturas
     WHERE status = 'trial' AND COALESCE(phone, '') <> ''`
  );

  const hojeMs = Date.parse(`${hojeBrasilia()}T12:00:00Z`);
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');
  let enviadosD3 = 0;
  let enviadosVespera = 0;

  for (const t of trials) {
    const validMs = t.valido_ate ? Date.parse(`${t.valido_ate}T12:00:00Z`) : hojeMs;
    const diasRestantes = Math.ceil((validMs - hojeMs) / (24 * 60 * 60 * 1000));
    const ultimoNudge = Number(t.ultimo_nudge_trial_dia || 0);
    const phoneNorm = normalizarTelefoneBr(String(t.phone || ''));
    if (phoneNorm.length < 10) continue;
    const primeiroNome = String(t.nome || '').trim().split(/\s+/)[0] || 'Cliente';

    // Nudge 1: Meio do Trial (faltam 3 ou 4 dias) e ainda não recebeu nudge
    if ((diasRestantes === 3 || diasRestantes === 4) && ultimoNudge < 3) {
      const msgD3 = [
        `Oi, *${primeiroNome}*! Tudo bem? Aqui é o *Léo*, seu assistente financeiro da Privilege. 🤖`,
        ``,
        `Passando para te dar *3 atalhos rápidos* para aproveitar ao máximo seu teste grátis aqui no WhatsApp:`,
        `1️⃣ *Mande suas contas fixas de uma vez:* _"Moto - 370 boleto, Internet - 99 pix Conta Cresol, todos dia 10"_`,
        `2️⃣ *Separe suas contas e cartões:* _"Minhas contas: Conta Cresol, Conta Sicredi e Cartão Bradesco"_`,
        `3️⃣ *Tem empresa / MEI?* Comece com *"PJ:"* ou mande _"Vendi 800 pro Marcos pra receber dia 15"_ ou _"Gera um orçamento para Maria de 1200"_!`,
        ``,
        `Qualquer dúvida, é só me mandar um áudio agora mesmo! 🎤`,
      ].join('\n');

      const resWa = await sendBaileysLiveMessage(phoneNorm, msgD3, undefined, ownerId).catch(() => null);
      if (resWa?.sent) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET ultimo_nudge_trial_dia = 3, updated_at = NOW() WHERE id = $1`,
          t.id
        );
        enviadosD3++;
      }
    }

    // Nudge 2: Véspera / Último dia do Trial (faltam 0 ou 1 dia)
    if ((diasRestantes === 1 || diasRestantes === 0) && ultimoNudge < 6) {
      const msgVespera = [
        `⏳ *${primeiroNome}, seu período de teste grátis do Privilege Léo encerra ${diasRestantes === 0 ? 'HOJE' : 'AMANHÃ'}!*`,
        ``,
        `Para continuar anotando gastos por áudio e foto, controlando suas Contas Correntes (Cresol, Sicredi...), Cartões, Google Agenda e Caixa da Empresa sem interrupção:`,
        ``,
        `🔥 *Plano Anual (25% OFF):* apenas *R$ 29,90/mês* (R$ 358,80/ano no Pix ou Cartão)`,
        `💳 *Plano Mensal:* R$ 39,90/mês`,
        ``,
        `👉 *Ative em 1 clique no painel (Pix Sicoob ou Cartão InfinitePay):*`,
        `${baseUrl}/cliente/financas-pessoais`,
        ``,
        `🎁 _Ou responda *"Indique e ganhe"* aqui para convidar amigos e ganhar +30 dias grátis por cada amigo que assinar!_`,
      ].join('\n');

      const resWa = await sendBaileysLiveMessage(phoneNorm, msgVespera, undefined, ownerId).catch(() => null);
      if (resWa?.sent) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET ultimo_nudge_trial_dia = 6, updated_at = NOW() WHERE id = $1`,
          t.id
        );
        enviadosVespera++;
      }
    }
  }

  return { verificados: trials.length, enviadosD3, enviadosVespera };
}
