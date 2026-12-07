// ============================================================
// MOTOR PREMIUM FINANÇAS PESSOAIS (PF)
// Score de Saúde (0-100), Previsão de Fim de Mês, Contas Fixas,
// Metas de Sonhos (Caixinhas), Regras da IA e Sugestões em Tempo Real
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { parseNumeroFlexivel } from './valor-br';
import { ensureFinancasPessoaisTables } from './financas-pessoais';
import { ensureFinancasAssinaturasTable } from './financas-pessoais-assinaturas';
import {
  criarEventoGoogleCalendarUsuario,
  ensureFinancasAssessorTables,
  obterGoogleCalendarAccessToken,
} from './financas-pessoais-assessor';
import { avaliarDespesaDedutivelIrpf } from './financas-pessoais-irpf';
import { hojeBrasilia } from './nfse/dps';

let tabelasPremiumGarantidas = false;

export async function ensureFinancasPremiumTables() {
  if (tabelasPremiumGarantidas) return;
  await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasAssinaturasTable()]);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_recorrencias (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL DEFAULT 'despesa',
      descricao TEXT NOT NULL,
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      categoria TEXT NOT NULL DEFAULT 'Contas Fixas',
      forma_pagamento TEXT NOT NULL DEFAULT 'PIX',
      dia_vencimento INTEGER NOT NULL DEFAULT 5,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      ultimo_mes_lancado TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_rec_owner ON financas_pessoais_recorrencias(owner_key)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_sonhos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '🎯',
      valor_alvo DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_atual DOUBLE PRECISION NOT NULL DEFAULT 0,
      prazo_data TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_sonhos_owner ON financas_pessoais_sonhos(owner_key)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_regras_cat (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      termo TEXT NOT NULL,
      categoria TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_regras_owner ON financas_pessoais_regras_cat(owner_key)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_memoria_ia (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      chave TEXT NOT NULL DEFAULT 'preferencia',
      conteudo TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_mem_owner ON financas_pessoais_memoria_ia(owner_key)`
  );

  // Preferências de Resumo Matinal no WhatsApp e vínculo Google Agenda das contas fixas
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS google_event_id TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS conta_ou_cartao TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS parcelas_totais INTEGER NOT NULL DEFAULT 0`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS parcelas_restantes INTEGER NOT NULL DEFAULT 0`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'pf'`
  );
  // Pergunta de categoria das contas fixas em "Outros": qual está esperando resposta e quais já foram perguntadas
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS categoria_aguardando BOOLEAN NOT NULL DEFAULT FALSE`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_recorrencias ADD COLUMN IF NOT EXISTS categoria_perguntada BOOLEAN NOT NULL DEFAULT FALSE`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS conta_ou_cartao TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS linha_digitavel TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS escopo TEXT NOT NULL DEFAULT 'pf'`
  );
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_recebiveis_pj (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      cliente_nome TEXT NOT NULL,
      cliente_telefone TEXT NOT NULL DEFAULT '',
      descricao TEXT NOT NULL DEFAULT 'Venda / Serviço',
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      data_vencimento TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pendente',
      forma_pagamento TEXT NOT NULL DEFAULT 'PIX',
      conta_ou_cartao TEXT NOT NULL DEFAULT '',
      chave_pix_cobranca TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_rec_pj_owner ON financas_pessoais_recebiveis_pj(owner_key, data_vencimento)`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_nudge_trial_dia INTEGER NOT NULL DEFAULT 0`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS chave_pix_empresa TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS nome_empresa_pj TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cnpj_empresa_pj TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS teto_mei_anual DOUBLE PRECISION NOT NULL DEFAULT 0`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS nps_nota INTEGER`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS nps_perguntado_em TIMESTAMP`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS utm_source TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS utm_medium TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS utm_campaign TEXT NOT NULL DEFAULT ''`
  );
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_contas_bancarias (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      banco TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL DEFAULT 'corrente',
      saldo_inicial DOUBLE PRECISION NOT NULL DEFAULT 0,
      cor TEXT NOT NULL DEFAULT '#600000',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_contas_owner ON financas_pessoais_contas_bancarias(owner_key)`
  );
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_conciliacoes (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      conta_nome TEXT NOT NULL DEFAULT '',
      nome_arquivo TEXT NOT NULL DEFAULT '',
      total_lidas INTEGER NOT NULL DEFAULT 0,
      novos_importados INTEGER NOT NULL DEFAULT 0,
      baixados_pendentes INTEGER NOT NULL DEFAULT 0,
      total_creditos DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_debitos DOUBLE PRECISION NOT NULL DEFAULT 0,
      saldo_conta_apos DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_conc_owner ON financas_pessoais_conciliacoes(owner_key, created_at DESC)`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS resumo_matinal_ativo BOOLEAN NOT NULL DEFAULT TRUE`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS resumo_matinal_hora INTEGER NOT NULL DEFAULT 7`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_resumo_matinal_data TEXT NOT NULL DEFAULT ''`
  );

  tabelasPremiumGarantidas = true;
}

const BANCOS_CONHECIDOS: Array<{ regex: RegExp; label: string }> = [
  { regex: /(?:^|\s|[/(\-])cresol(?=$|\s|[.,;:!?)])/i, label: 'Cresol' },
  { regex: /(?:^|\s|[/(\-])sicredi(?=$|\s|[.,;:!?)])/i, label: 'Sicredi' },
  { regex: /(?:^|\s|[/(\-])sicoob(?=$|\s|[.,;:!?)])/i, label: 'Sicoob' },
  { regex: /(?:^|\s|[/(\-])bradesco(?=$|\s|[.,;:!?)])/i, label: 'Bradesco' },
  { regex: /(?:^|\s|[/(\-])ita[uú](?=$|\s|[.,;:!?)])/i, label: 'Itaú' },
  { regex: /(?:^|\s|[/(\-])(?:nubank|roxinho)(?=$|\s|[.,;:!?)])/i, label: 'Nubank' },
  { regex: /(?:^|\s|[/(\-])santander(?=$|\s|[.,;:!?)])/i, label: 'Santander' },
  { regex: /(?:^|\s|[/(\-])(?:caixa|cef)(?=$|\s|[.,;:!?)])/i, label: 'Caixa' },
  { regex: /(?:^|\s|[/(\-])(?:banco\s+do\s+brasil|bb)(?=$|\s|[.,;:!?)])/i, label: 'Banco do Brasil' },
  { regex: /(?:^|\s|[/(\-])inter(?=$|\s|[.,;:!?)])/i, label: 'Inter' },
  { regex: /(?:^|\s|[/(\-])c6(?:\s+bank)?(?=$|\s|[.,;:!?)])/i, label: 'C6 Bank' },
  { regex: /(?:^|\s|[/(\-])btg(?=$|\s|[.,;:!?)])/i, label: 'BTG' },
  { regex: /(?:^|\s|[/(\-])xp(?=$|\s|[.,;:!?)])/i, label: 'XP' },
  { regex: /(?:^|\s|[/(\-])mercado\s*pago(?=$|\s|[.,;:!?)])/i, label: 'Mercado Pago' },
  { regex: /(?:^|\s|[/(\-])picpay(?=$|\s|[.,;:!?)])/i, label: 'PicPay' },
  { regex: /(?:^|\s|[/(\-])unicred(?=$|\s|[.,;:!?)])/i, label: 'Unicred' },
  { regex: /(?:^|\s|[/(\-])(?:viacredi|ailos)(?=$|\s|[.,;:!?)])/i, label: 'Ailos/Viacredi' },
];

/**
 * Detecta menção a Conta Corrente ou Cartão específico na frase:
 * Ex.: "Conta Cresol", "Conta Sicredi", "Cartão Bradesco", "Cartão Itaú", "no Bradesco", "pela Cresol"
 */
export function detectarContaOuCartaoNoTexto(
  texto: string,
  contasCadastradas: string[] = [],
  cartoesCadastrados: string[] = []
): string {
  const raw = String(texto || '').trim();
  if (!raw) return '';
  const lower = raw.toLowerCase();

  // 1) Verifica se cita exatamente alguma conta ou cartão já cadastrado pelo usuário
  // Nome mais longo primeiro: "Conta Sicredi PJ" tem prioridade sobre "Conta Sicredi"
  const cadastradosPorTamanho = [...contasCadastradas, ...cartoesCadastrados].sort(
    (a, b) => String(b || '').length - String(a || '').length
  );
  for (const nome of cadastradosPorTamanho) {
    const n = String(nome || '').trim();
    if (n.length >= 3 && lower.includes(n.toLowerCase())) {
      return n;
    }
  }

  // 2) Padrão explícito "Conta <Nome>" ou "Cartão <Nome>" (sem \b final pois \b falha em letras acentuadas como "Itaú")
  const mContaExp = raw.match(
    /(?:^|\s)(?:conta(?:\s+corrente|\s+poupan[cç]a)?)\s+(?:da\s+|do\s+)?(cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|banco\s+do\s+brasil|inter|c6(?:\s+bank)?|btg|xp|mercado\s*pago|picpay|unicred|viacredi|ailos|[a-zA-ZÀ-ÿ0-9]{3,18})(?=$|\s|[.,;:!?)])/i
  );
  if (mContaExp) {
    const bancoRaw = mContaExp[1].trim();
    const bConhecido = BANCOS_CONHECIDOS.find((b) => b.regex.test(bancoRaw));
    const nomeBanco = bConhecido ? bConhecido.label : bancoRaw.charAt(0).toUpperCase() + bancoRaw.slice(1).toLowerCase();
    return `Conta ${nomeBanco}`;
  }

  const mCartaoExp = raw.match(
    /(?:^|\s)(?:cart[aã]o(?:\s+de\s+cr[eé]dito|\s+de\s+d[eé]bito)?)\s+(?:da\s+|do\s+)?(cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|banco\s+do\s+brasil|inter|c6(?:\s+bank)?|btg|xp|mercado\s*pago|picpay|unicred|viacredi|ailos)(?=$|\s|[.,;:!?)])/i
  );
  if (mCartaoExp) {
    const bancoRaw = mCartaoExp[1].trim();
    const bConhecido = BANCOS_CONHECIDOS.find((b) => b.regex.test(bancoRaw));
    const nomeBanco = bConhecido ? bConhecido.label : bancoRaw.charAt(0).toUpperCase() + bancoRaw.slice(1).toLowerCase();
    return `Cartão ${nomeBanco}`;
  }

  // 3) Menção direta a uma instituição conhecida (ex.: "no Itaú", "pela Cresol", "no Sicredi", "no Bradesco")
  for (const b of BANCOS_CONHECIDOS) {
    if (b.regex.test(raw)) {
      const ehCartao = /(?:^|\s)(?:cart[aã]o|cr[eé]dito|fatura|parcelad[oa])(?=$|\s|[.,;:!?)])/i.test(raw);
      return ehCartao ? `Cartão ${b.label}` : `Conta ${b.label}`;
    }
  }

  return '';
}

/**
 * Detecta se a mensagem do usuário refere-se ao caixa da Empresa (PJ/MEI) ou ao caixa Pessoal (PF).
 * Ex.: "PJ: paguei 450 de fornecedor", "Vendi 1200 pro João", "Despesa da empresa 380 DAS" -> 'pj'
 */
export function detectarEscopoPfOuPj(texto: string): 'pf' | 'pj' {
  const t = String(texto || '').toLowerCase();
  if (/^\s*(?:pj|empresa|mei|loja|escrit[oó]rio)\s*[:\-–—]/i.test(t)) return 'pj';
  if (
    /\b(?:da\s+empresa|na\s+empresa|pela\s+empresa|caixa\s+da\s+empresa|conta\s+pj|pix\s+pj|cart[aã]o\s+pj|fornecedor|mercadoria|estoque|das\s+mei|imposto\s+da\s+empresa|aluguel\s+da\s+sala|aluguel\s+da\s+loja|contador|contabilidade|nota\s+fiscal|faturamento)\b/i.test(
      t
    )
  ) {
    return 'pj';
  }
  return 'pf';
}

export function montarMensagemCobrancaCliente(params: {
  clienteNome: string;
  valor: number;
  descricao: string;
  dataVencimento: string;
  empresaNome?: string;
  chavePix?: string;
}): string {
  const [ano, mes, dia] = String(params.dataVencimento || '').split('-');
  const dataBr = dia && mes && ano ? `${dia}/${mes}/${ano}` : params.dataVencimento;
  const hojeIso = hojeBrasilia();
  const atrasado = params.dataVencimento < hojeIso;
  const assinatura = params.empresaNome ? `\n\nAtenciosamente,\n*${params.empresaNome}*` : '';
  const blocoPix = params.chavePix
    ? `\n\n🔑 *Chave PIX para pagamento:* ${params.chavePix}\n_(Se já tiver efetuado o pagamento, por favor desconsidere e me envie o comprovante por aqui!)_`
    : `\n\n_(Se precisar da chave PIX ou boleto atualizado, é só me avisar por aqui!)_`;

  return [
    `Olá, *${params.clienteNome}*! Tudo bem? 😊`,
    ``,
    atrasado
      ? `Passando para lembrar do pagamento referente a *${params.descricao}*, no valor de *${fmtBRL(params.valor)}*, com vencimento em *${dataBr}*.`
      : `Passando para lembrar que o pagamento referente a *${params.descricao}*, no valor de *${fmtBRL(params.valor)}*, vence em *${dataBr}*.`,
    blocoPix,
    assinatura,
  ]
    .filter(Boolean)
    .join('');
}

/**
 * Teto Anual do MEI:
 * - 2026: R$ 81.000,00 (LC 123/2006 atual — R$ 6.750/mês)
 * - 2027 em diante (Novo Teto / Super MEI — PLP 108 / Reforma do MEI): R$ 144.913,41 (padrão ajustável pelo usuário ou para R$ 130.000 / R$ 140.000 / R$ 251.600 Caminhoneiro)
 */
export const TETO_MEI_2026 = 81000;
export const TETO_MEI_PROXIMO_ANO = 144913.41;

export function obterTetoMeiPorAno(ano: number, tetoPersonalizado = 0): {
  ano: number;
  tetoAnual: number;
  mediaMensalMaxima: number;
  tetoProximoAno: number;
  regraLabel: string;
} {
  if (tetoPersonalizado > 0) {
    return {
      ano,
      tetoAnual: tetoPersonalizado,
      mediaMensalMaxima: Math.round((tetoPersonalizado / 12) * 100) / 100,
      tetoProximoAno: TETO_MEI_PROXIMO_ANO,
      regraLabel: `Teto configurado (${fmtBRL(tetoPersonalizado)}/ano)`,
    };
  }
  const tetoAnual = ano >= 2027 ? TETO_MEI_PROXIMO_ANO : TETO_MEI_2026;
  return {
    ano,
    tetoAnual,
    mediaMensalMaxima: Math.round((tetoAnual / 12) * 100) / 100,
    tetoProximoAno: TETO_MEI_PROXIMO_ANO,
    regraLabel:
      ano >= 2027
        ? `Novo Teto Super MEI ${ano} (${fmtBRL(TETO_MEI_PROXIMO_ANO)}/ano)`
        : `Teto MEI ${ano} (${fmtBRL(TETO_MEI_2026)}/ano · Próximo ano ${ano + 1} ajustado: ${fmtBRL(TETO_MEI_PROXIMO_ANO)}/ano)`,
  };
}

/**
 * Gera código Pix "Copia e Cola" oficial (Padrão EMV QRCPS-MPM do Banco Central do Brasil + CRC16-CCITT)
 * para qualquer chave Pix informada pelo pequeno empresário!
 */
export function gerarPayloadPixEmvCopiaECola(params: {
  chavePix: string;
  beneficiarioNome: string;
  cidade?: string;
  valor?: number;
  txid?: string;
}): string {
  const chave = String(params.chavePix || '').trim();
  if (!chave) return '';

  const limparEmv = (s: string, max: number) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .slice(0, max)
      .toUpperCase();

  const campo = (id: string, val: string) => `${id}${String(val.length).padStart(2, '0')}${val}`;

  const gui = campo('00', 'br.gov.bcb.pix');
  const keyField = campo('01', chave);
  const merchantAccountInfo = campo('26', `${gui}${keyField}`);

  const nomeLimpo = limparEmv(params.beneficiarioNome || 'EMPRESA', 25) || 'EMPRESA';
  const cidadeLimpa = limparEmv(params.cidade || 'BRASIL', 15) || 'BRASIL';
  const txidLimpo = limparEmv(params.txid || 'PRIVILEGE', 25).replace(/\s+/g, '') || '***';

  const valorStr = params.valor && params.valor > 0 ? campo('54', params.valor.toFixed(2)) : '';
  const addData = campo('62', campo('05', txidLimpo));

  const payloadSemCrc =
    campo('00', '01') +
    merchantAccountInfo +
    campo('52', '0000') +
    campo('53', '986') +
    valorStr +
    campo('58', 'BR') +
    campo('59', nomeLimpo) +
    campo('60', cidadeLimpa) +
    addData +
    '6304';

  // Cálculo CRC16-CCITT (0x1021, init 0xFFFF)
  let crc = 0xffff;
  for (let i = 0; i < payloadSemCrc.length; i++) {
    crc ^= payloadSemCrc.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  const crcHex = crc.toString(16).toUpperCase().padStart(4, '0');
  return `${payloadSemCrc}${crcHex}`;
}

/**
 * Extrai Emprego / Ocupação / Empresa da resposta natural do cliente no WhatsApp:
 * Ex.: "Sou CLT, analista financeiro na Cresol", "Sou empresário MEI, tenho uma loja", "Sou médico autônomo"
 */
export function extrairOcupacaoOnboardingTexto(texto: string): {
  empregoTipo: 'clt' | 'pj_socio' | 'autonomo' | 'servidor' | 'aposentado';
  tipoLabel: string;
  empregoCargo: string;
  empregoEmpresa: string;
} {
  const raw = String(texto || '').trim();
  const lower = raw.toLowerCase();

  let empregoTipo: 'clt' | 'pj_socio' | 'autonomo' | 'servidor' | 'aposentado' = 'clt';
  let tipoLabel = 'CLT (Carteira Assinada)';

  if (/\b(mei|empres[aá]ri[oa]|s[oó]ci[oa]|dono|minha\s+empresa|tenho\s+(uma\s+)?(empresa|loja|oficina|cl[ií]nica|escrit[oó]rio)|pj)\b/i.test(lower)) {
    empregoTipo = 'pj_socio';
    tipoLabel = 'Empresário / MEI (PJ)';
  } else if (/\b(aut[oô]nom[oa]|liberal|freela|freelancer|conta\s+pr[oó]pria|prestador)\b/i.test(lower)) {
    empregoTipo = 'autonomo';
    tipoLabel = 'Autônomo / Profissional Liberal';
  } else if (/(?<![a-zà-ÿ])(servidor[a]?|servidores|concursad[oa]|funcion[aá]ri[oa]\s+p[uú]blic[oa]|prefeitura|estado|professor[a]?\s+(?:estadual|municipal|federal)|militar|policial)(?![a-zà-ÿ])/i.test(lower)) {
    // "servidora" também (antes só "servidor": a Elizabete, servidora estadual, virou CLT em 06/12/2026)
    empregoTipo = 'servidor';
    tipoLabel = 'Servidor Público';
  } else if (/\b(aposentad[oa]|pensionista|inss)\b/i.test(lower)) {
    empregoTipo = 'aposentado';
    tipoLabel = 'Aposentado / Pensionista';
  }

  let empregoEmpresa = '';
  const mEmp = raw.match(/\b(?:na|no|em|empresa)\s+([A-ZÀ-Ÿa-zà-ÿ0-9][A-ZÀ-Ÿa-zà-ÿ0-9\s.&-]{2,40})$/i);
  if (mEmp) {
    empregoEmpresa = mEmp[1].trim().replace(/[.!?]+$/, '');
  }

  // Resposta completa numa mensagem ("Servidora pública estadual\n8.173,00\nSicoob e BB"): a profissão é
  // só a primeira parte, antes do valor, da vírgula ou da quebra de linha
  const primeiraParte = raw.split(/\r?\n|[,;]|\s(?:ganho|recebo|renda|sal[aá]rio)\b|\s(?:r\$\s*)?\d/i)[0] || raw;
  const limpoCargo = primeiraParte
    .replace(/^(?:eu\s+)?(?:sou|trabalho\s+como|atuo\s+como)\s+/i, '')
    .replace(/\b(?:clt|carteira\s+assinada|aut[oô]nom[oa]|mei|empres[aá]ri[oa]|pj)\b[,.\s]*/gi, '')
    .trim()
    .slice(0, 70);

  return {
    empregoTipo,
    tipoLabel,
    empregoCargo: limpoCargo || tipoLabel,
    empregoEmpresa: empregoEmpresa || limpoCargo || tipoLabel,
  };
}

/**
 * Extrai Renda Mensal (Salário / Pró-labore) e Dia do Recebimento da resposta natural do cliente:
 * Ex.: "Ganho 4500 todo dia 5", "Recebo 6 mil no dia 10", "Meu pró-labore é 8.000 dia 1"
 */
export function extrairRendaEDiaOnboardingTexto(texto: string): {
  rendaMensal: number;
  diaPagamento: number;
} {
  const raw = String(texto || '').trim();
  const lower = raw.toLowerCase();

  let diaPagamento = 5;
  // (?<![a-zà-ÿ]) e não \b: em JS o "é" não é letra para \b, e "média 8.173" virava "dia 8" (caso Elizabete, 06/12/2026)
  const mDia = lower.match(/(?<![a-zà-ÿ])dia\s+(\d{1,2})\b/i);
  if (mDia) {
    diaPagamento = Math.min(31, Math.max(1, Number(mDia[1]) || 5));
  } else if (/\bquinto\s+dia\s+[uú]til\b/i.test(lower)) {
    diaPagamento = 5;
  }

  // Remove "dia X" para não confundir o número do dia com o valor do salário
  const semDia = lower.replace(/(?<![a-zà-ÿ])dia\s+\d{1,2}\b/gi, ' ');
  const mMil = semDia.match(/(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(mil|\bk\b)/i);
  if (mMil) {
    const base = parseFloat(mMil[1].replace(',', '.')) || 0;
    return { rendaMensal: Math.round(base * 1000 * 100) / 100, diaPagamento };
  }

  const mVal = semDia.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{3,6}(?:[.,]\d{1,2})?)/i);
  if (mVal) {
    const vRaw = mVal[1];
    const val =
      vRaw.includes(',') || /\.\d{3}/.test(vRaw)
        ? parseFloat(vRaw.replace(/\./g, '').replace(',', '.')) || 0
        : parseFloat(vRaw) || 0;
    return { rendaMensal: Math.round(val * 100) / 100, diaPagamento };
  }

  return { rendaMensal: 0, diaPagamento };
}

export function extrairParcelasRestantesTexto(texto: string): number {
  const t = String(texto || '').toLowerCase();
  const mFaltam = t.match(/\b(?:faltam?|restam?)\s*(\d{1,3})\s*(?:x|parcelas?|vezes|meses)?\b/i);
  if (mFaltam) return Math.min(240, Math.max(0, Number(mFaltam[1]) || 0));

  const mFracao = t.match(/\b(\d{1,3})\s*\/\s*(\d{1,3})\b/);
  if (mFracao) {
    const atual = Number(mFracao[1]) || 1;
    const total = Number(mFracao[2]) || 0;
    if (total >= atual && total <= 240) return Math.max(1, total - atual + 1);
  }

  const mVezes = t.match(/\b(\d{1,3})\s*(?:x|parcelas?|vezes)\b/i);
  if (mVezes) return Math.min(240, Math.max(0, Number(mVezes[1]) || 0));

  return 0;
}

function detectarFormaPagamentoLinha(linha: string, padrao: string): string {
  const t = linha.toLowerCase();
  if (/\b(credi[aá]rio|carn[eê]|promiss[oó]ria)\b/.test(t)) return 'Crediário';
  if (/\b(boleto|guia|darf)\b/.test(t)) return 'Boleto';
  if (/\b(d[eé]bito(\s+autom[aá]tico)?)\b/.test(t)) return 'Débito';
  if (/\b(dinheiro|esp[eé]cie)\b/.test(t)) return 'Dinheiro';
  if (/\bpix\b/.test(t)) return 'PIX';
  if (/\b(no\s+cr[eé]dito|cart[aã]o(\s+de\s+cr[eé]dito)?)\b/.test(t)) return 'Cartão de Crédito';
  return padrao;
}

/**
 * Parser determinístico para listas de contas fixas ou contas a pagar em múltiplas linhas.
 * Suporta formatos como:
 *   "Moto - 370 boleto 8x\nPenteadeira - 476 crediário Cartão Bradesco\nInternet - 50 pix Conta Cresol\nTodos com vencimentos pra dia 10"
 *   "Contas pra pagar esse mês:\nLuz - 180 boleto dia 12\nInternet - 99 pix dia 15"
 */
export function parseListaContasFixasTexto(texto: string): {
  temIndicadorVencimentoOuFixa: boolean;
  modo: 'fixa' | 'pagar_avulso';
  diaPadrao: number | null;
  itens: Array<{
    descricao: string;
    valor: number;
    diaVencimento: number;
    formaPagamento: string;
    contaOuCartao: string;
    parcelasRestantes: number;
  }>;
  semValor: string[];
} {
  const lower = texto.toLowerCase();
  const ehExplicitamenteFixa =
    /\b(contas?\s+(fixas?|recorrentes?|mensais)|fixas?\s*:|despesas?\s+fixas?|todo\s+(m[eê]s\s+)?dia)\b/i.test(lower);
  const ehContasAPagar =
    /\b(contas?\s+(a|pra|para)\s+pagar|preciso\s+pagar|boletos?\s+(a|pra|para)\s+pagar|pagar\s+(esse|este)\s+m[eê]s)\b/i.test(
      lower
    );
  const temIndicadorVencimentoOuFixa =
    ehExplicitamenteFixa ||
    ehContasAPagar ||
    /\b(contas?\s+do\s+m[eê]s|vencimentos?|vence\s+(no\s+)?dia)\b/i.test(lower);

  const modo: 'fixa' | 'pagar_avulso' = ehContasAPagar && !ehExplicitamenteFixa ? 'pagar_avulso' : 'fixa';

  // Detecta dia padrão global ("Todos com vencimentos pra dia 10", "tudo dia 5", "vencimento dia 10")
  const mDiaGlobal = lower.match(
    /\b(?:todos?\s+(?:com\s+)?vencimentos?\s+(?:pra|para|no|em)?\s*dia|vencimentos?\s+(?:pra|para|no|em)?\s*dia|tudo\s+(?:pra|para|no)?\s*dia)\s+(\d{1,2})\b/i
  );
  const diaPadrao = mDiaGlobal ? Math.min(31, Math.max(1, Number(mDiaGlobal[1]) || 10)) : null;

  // Detecta forma de pagamento global se escrita em linha geral ("tudo no boleto", "tudo no pix")
  const mFormaGlobal = lower.match(/\btud[oa]s?\s+(?:no|em|via|por)\s+(boleto|pix|credi[aá]rio|cart[aã]o|d[eé]bito|dinheiro)\b/i);
  const formaGlobal = mFormaGlobal ? detectarFormaPagamentoLinha(mFormaGlobal[1], 'A definir') : 'A definir';

  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const itens: Array<{
    descricao: string;
    valor: number;
    diaVencimento: number;
    formaPagamento: string;
    contaOuCartao: string;
    parcelasRestantes: number;
  }> = [];
  const semValor: string[] = [];

  for (const linha of linhas) {
    // Pula linha que é apenas cabeçalho/instrução global
    if (
      /^(?:todos?\s+(?:com\s+)?vencimentos?|minhas?\s+contas?|contas?\s+(?:fixas?|a\s+pagar|pra\s+pagar|para\s+pagar)|despesas?\s+fixas?|preciso\s+pagar|boletos?\s+(?:a|pra|para)\s+pagar)/i.test(
        linha
      ) &&
      !/-\s*\d/.test(linha)
    ) {
      continue;
    }

    // Formato "Descrição - Valor [boleto/pix/crediário/cartão] [Conta Cresol / Cartão Itaú] [8x] [dia X]"
    const mTraco = linha.match(/^([a-zA-ZÀ-ÿ0-9\s/().]{2,50}?)\s*[-–—:]\s*(?:r\$\s*)?(\d[\d.,]*)(.*)$/i);
    if (mTraco) {
      const desc = mTraco[1].trim();
      const rawVal = mTraco[2];
      const resto = mTraco[3] || '';
      const mDiaLinha = resto.match(/(?<![a-zà-ÿ])dia\s+(\d{1,2})\b/i);
      const val = parseNumeroFlexivel(rawVal.replace(/[.,]+$/, '')); // "1.200" é 1200, não 1,20
      const dia = mDiaLinha ? Math.min(31, Math.max(1, Number(mDiaLinha[1]))) : diaPadrao || 10;
      const contaOuCartao = detectarContaOuCartaoNoTexto(`${desc} ${resto}`);
      let formaPagamento = detectarFormaPagamentoLinha(`${desc} ${resto}`, formaGlobal);
      if (formaPagamento === 'A definir' && /^cart[aã]o\s+/i.test(contaOuCartao)) {
        formaPagamento = 'Cartão de Crédito';
      }
      const parcelasRestantes = extrairParcelasRestantesTexto(resto);
      if (desc.length >= 2 && Number.isFinite(val) && val > 0) {
        itens.push({
          descricao: desc,
          valor: Math.round(val * 100) / 100,
          diaVencimento: dia,
          formaPagamento,
          contaOuCartao,
          parcelasRestantes,
        });
        continue;
      }
    }

    // Formato "Descrição -" sem valor preenchido (ex.: "Seguro de vida -")
    const mSemVal = linha.match(/^([a-zA-ZÀ-ÿ0-9\s/().]{2,50}?)\s*[-–—:]\s*$/);
    if (mSemVal) {
      const desc = mSemVal[1].trim();
      if (desc.length >= 2 && !/^minhas?\s+contas?/i.test(desc)) {
        semValor.push(desc);
      }
      continue;
    }

    // Formato "Descrição 1200 [boleto/pix/crediário] dia 5" (sem traço)
    const mEspaco = linha.match(/^([a-zA-ZÀ-ÿ\s]{2,40}?)\s+(?:r\$\s*)?(\d[\d.,]*)(.*?)(?<![a-zà-ÿ])dia\s+(\d{1,2})\b(.*)$/i);
    if (mEspaco) {
      const desc = mEspaco[1].trim();
      const rawVal = mEspaco[2];
      const resto = `${mEspaco[3] || ''} ${mEspaco[5] || ''}`;
      const val = parseNumeroFlexivel(rawVal.replace(/[.,]+$/, ''));
      const dia = Math.min(31, Math.max(1, Number(mEspaco[4])));
      const contaOuCartao = detectarContaOuCartaoNoTexto(`${desc} ${resto}`);
      let formaPagamento = detectarFormaPagamentoLinha(`${desc} ${resto}`, formaGlobal);
      if (formaPagamento === 'A definir' && /^cart[aã]o\s+/i.test(contaOuCartao)) {
        formaPagamento = 'Cartão de Crédito';
      }
      const parcelasRestantes = extrairParcelasRestantesTexto(resto);
      if (desc.length >= 2 && Number.isFinite(val) && val > 0) {
        itens.push({
          descricao: desc,
          valor: Math.round(val * 100) / 100,
          diaVencimento: dia,
          formaPagamento,
          contaOuCartao,
          parcelasRestantes,
        });
        continue;
      }
    }

    // Formato "Moto 370,00" (sem traço e sem dia), só numa mensagem que fala de contas fixas
    if (temIndicadorVencimentoOuFixa) {
      const mSimples = linha.match(/^([a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ\s]{1,38}?)\s+(?:r\$\s*)?(\d[\d.,]*)\s*([a-zA-ZÀ-ÿ\s]*)$/i);
      if (mSimples && !/^(contas?|despesas?|minhas?)\s*(fixas?)?$/i.test(mSimples[1].trim())) {
        const desc = mSimples[1].trim();
        const val = parseNumeroFlexivel(mSimples[2].replace(/[.,]+$/, ''));
        if (desc.length >= 2 && val > 0) {
          itens.push({
            descricao: desc,
            valor: Math.round(val * 100) / 100,
            diaVencimento: diaPadrao || 10,
            formaPagamento: detectarFormaPagamentoLinha(`${desc} ${mSimples[3] || ''}`, formaGlobal),
            contaOuCartao: detectarContaOuCartaoNoTexto(`${desc} ${mSimples[3] || ''}`),
            parcelasRestantes: 0,
          });
        }
      }
    }
  }

  return { temIndicadorVencimentoOuFixa, modo, diaPadrao, itens, semValor };
}

/**
 * Extrai a palavra-chave principal de uma descrição de gasto para a IA aprender automaticamente.
 * Ex.: "Paguei 80 pra Michelle no pix" -> "michelle"
 */
export function extrairTermoAprendizado(descricao: string): string | null {
  const STOPWORDS = new Set([
    'gastei', 'paguei', 'comprei', 'passei', 'mandei', 'fiz', 'deu', 'foi', 'no', 'na', 'nos', 'nas',
    'do', 'da', 'dos', 'das', 'de', 'em', 'para', 'pra', 'pro', 'com', 'sem', 'um', 'uma', 'uns', 'umas',
    'reais', 'real', 'pix', 'cartao', 'cartão', 'credito', 'crédito', 'debito', 'débito', 'dinheiro',
    'boleto', 'hoje', 'ontem', 'agora', 'aqui', 'valor', 'conta', 'pagamento', 'compra', 'gasto',
  ]);
  const tokens = String(descricao || '')
    .toLowerCase()
    .replace(/r\$\s*[\d.,]+/gi, ' ')
    .replace(/[^a-zà-ÿ\s]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  if (tokens.length === 0) return null;
  return tokens.slice(0, 2).join(' ').slice(0, 45);
}

/**
 * Grava um fato ou preferência pessoal do cliente para a IA lembrar em todas as conversas futuras.
 */
export async function salvarMemoriaUsuarioIa(ownerKey: string, chave: string, conteudo: string) {
  await ensureFinancasPremiumTables();
  const cLimpo = String(conteudo || '').trim().slice(0, 220);
  if (!cLimpo) return;
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_memoria_ia (id, owner_key, chave, conteudo, created_at)
     VALUES ($1, $2, $3, $4, NOW())`,
    crypto.randomUUID(),
    ownerKey,
    String(chave || 'preferencia').slice(0, 40),
    cLimpo
  );
}

/**
 * Verifica se o usuário ensinou alguma regra personalizada de categorização
 * (ex.: "guincho" -> "Manutenção do Carro", "michelle" -> "Lavanderia").
 */
export async function aplicarRegrasPersonalizadasCategoria(
  ownerKeys: string[],
  texto: string
): Promise<string | null> {
  if (!ownerKeys.length || !texto) return null;
  await ensureFinancasPremiumTables();
  const rows = await db.$queryRawUnsafe<Array<{ termo: string; categoria: string }>>(
    `SELECT termo, categoria FROM financas_pessoais_regras_cat
     WHERE owner_key = ANY($1::text[])
     ORDER BY LENGTH(termo) DESC`,
    ownerKeys
  );
  const lower = texto.toLowerCase();
  for (const r of rows) {
    const t = String(r.termo || '').trim().toLowerCase();
    if (t.length >= 2 && lower.includes(t)) {
      return String(r.categoria);
    }
  }
  return null;
}

/**
 * Materializa automaticamente as contas fixas / receitas recorrentes do mês (idempotente).
 */
export async function materializarRecorrenciasDoMes(params: {
  ownerKey: string;
  allKeys: string[];
  userId: string;
  phone?: string | null;
  mes: string;
}): Promise<number> {
  await ensureFinancasPremiumTables();
  const recs = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_recorrencias
     WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND ultimo_mes_lancado <> $2`,
    params.allKeys,
    params.mes
  );
  if (recs.length === 0) return 0;

  let criados = 0;
  const [ano, mesNum] = params.mes.split('-').map(Number);
  const ultimoDiaMes = new Date(ano, mesNum, 0).getDate();

  for (const r of recs) {
    const dia = Math.min(ultimoDiaMes, Math.max(1, Number(r.dia_vencimento || 5)));
    const dataLanc = `${params.mes}-${String(dia).padStart(2, '0')}`;
    const hoje = hojeBrasilia();
    const status = dataLanc <= hoje ? 'pago' : 'pendente';

    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_lancamentos
        (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'recorrencia', NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      params.userId,
      params.phone || null,
      r.tipo === 'receita' ? 'receita' : 'despesa',
      Number(r.valor || 0),
      String(r.categoria || 'Contas Fixas'),
      String(r.forma_pagamento || 'PIX'),
      String(r.conta_ou_cartao || ''),
      String(r.descricao || 'Conta Fixa'),
      dataLanc,
      status,
      r.tipo !== 'receita' &&
        String(r.escopo || 'pf') !== 'pj' &&
        avaliarDespesaDedutivelIrpf(String(r.descricao || ''), String(r.categoria || '')).dedutivel
    );

    const restAtual = Number(r.parcelas_restantes || 0);
    if (restAtual > 0) {
      const novoRest = Math.max(0, restAtual - 1);
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_recorrencias
         SET ultimo_mes_lancado = $1, parcelas_restantes = $2, ativo = $3
         WHERE id = $4`,
        params.mes,
        novoRest,
        novoRest > 0,
        r.id
      );
    } else {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_recorrencias SET ultimo_mes_lancado = $1 WHERE id = $2`,
        params.mes,
        r.id
      );
    }
    criados++;
  }

  return criados;
}

export interface ScoreSaudeResult {
  score: number;
  nivel: 'Excelente' | 'Saudável' | 'Atenção' | 'Crítico';
  cor: string;
  taxaPoupancaPct: number;
  previsaoFimMes: number;
  despesasFixasPendentes: number;
  receitasFixasPendentes: number;
}

export function calcularScoreSaudeEPrevisao(params: {
  entrou: number;
  saiu: number;
  totalAtivos: number;
  totalDividas: number;
  metasEstouradas: number;
  recorrenciasPendentes: Array<{ tipo: string; valor: number }>;
}): ScoreSaudeResult {
  const saldoAtual = params.entrou - params.saiu;
  const receitasFixasPendentes = params.recorrenciasPendentes
    .filter((r) => r.tipo === 'receita')
    .reduce((acc, r) => acc + Number(r.valor || 0), 0);
  const despesasFixasPendentes = params.recorrenciasPendentes
    .filter((r) => r.tipo !== 'receita')
    .reduce((acc, r) => acc + Number(r.valor || 0), 0);

  const previsaoFimMes = Math.round((saldoAtual + receitasFixasPendentes - despesasFixasPendentes) * 100) / 100;
  const taxaPoupancaPct =
    params.entrou > 0 ? Math.round(((params.entrou - params.saiu) / params.entrou) * 100) : 0;

  let score = 55;
  // 1. Taxa de poupança (+/- 25 pts)
  if (params.entrou > 0) {
    if (taxaPoupancaPct >= 25) score += 25;
    else if (taxaPoupancaPct >= 15) score += 18;
    else if (taxaPoupancaPct >= 5) score += 10;
    else if (taxaPoupancaPct < 0) score -= 22;
  } else if (params.saiu > 0) {
    score -= 10;
  }

  // 2. Relação Patrimônio x Dívidas (+/- 20 pts)
  if (params.totalAtivos > 0 && params.totalDividas === 0) {
    score += 15;
  } else if (params.totalAtivos > params.totalDividas * 2) {
    score += 10;
  } else if (params.totalDividas > params.totalAtivos && params.totalDividas > 0) {
    score -= 15;
  }

  // 3. Metas estouradas (-5 pts cada, máx -15)
  score -= Math.min(15, params.metasEstouradas * 5);

  // 4. Previsão de fim de mês negativa
  if (previsaoFimMes < 0) score -= 10;
  else if (previsaoFimMes >= 500) score += 5;

  score = Math.max(10, Math.min(100, Math.round(score)));

  const nivel: ScoreSaudeResult['nivel'] =
    score >= 80 ? 'Excelente' : score >= 60 ? 'Saudável' : score >= 40 ? 'Atenção' : 'Crítico';
  const cor =
    score >= 80 ? '#15803d' : score >= 60 ? '#0284c7' : score >= 40 ? '#b45309' : '#b91c1c';

  return {
    score,
    nivel,
    cor,
    taxaPoupancaPct,
    previsaoFimMes,
    despesasFixasPendentes: Math.round(despesasFixasPendentes * 100) / 100,
    receitasFixasPendentes: Math.round(receitasFixasPendentes * 100) / 100,
  };
}

export interface SugestaoTempoReal {
  id: string;
  severidade: 'alerta' | 'dica' | 'oportunidade' | 'sucesso';
  titulo: string;
  mensagem: string;
  acaoSugerida?: string;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

/**
 * Motor de IA Ativa em Tempo Real:
 * Analisa gastos, ritmo diário, metas, contas fixas, sonhos e patrimônio para entregar
 * recomendações práticas imediatas no painel e no WhatsApp.
 */
export function gerarSugestoesTempoReal(params: {
  mes: string;
  entrou: number;
  saiu: number;
  porCategoria: Array<{ categoria: string; total: number }>;
  metas: Array<{ categoria: string; limiteMensal: number; gastoAtual: number; percentual: number }>;
  scoreInfo: ScoreSaudeResult;
  sonhos: Array<{ titulo: string; valorAlvo: number; valorAtual: number; prazoData: string }>;
  totalAtivos: number;
  totalDividas: number;
}): SugestaoTempoReal[] {
  const sugestoes: SugestaoTempoReal[] = [];
  const hoje = new Date();
  const [ano, mesNum] = params.mes.split('-').map(Number);
  const diasNoMes = new Date(ano, mesNum, 0).getDate();
  const diaAtual = params.mes === hoje.toISOString().slice(0, 7) ? hoje.getDate() : diasNoMes;
  const diasRestantes = Math.max(1, diasNoMes - diaAtual);

  // 1. Alerta de metas críticas (>= 80%) com cálculo de limite diário
  for (const m of params.metas) {
    if (m.percentual >= 100) {
      sugestoes.push({
        id: `meta-estourada-${m.categoria}`,
        severidade: 'alerta',
        titulo: `Meta de ${m.categoria} ultrapassada (${m.percentual}%)`,
        mensagem: `Você já gastou ${fmtBRL(m.gastoAtual)} de ${fmtBRL(m.limiteMensal)}. Evite novos gastos nessa categoria nos próximos ${diasRestantes} dia(s) para não comprometer o fechamento do mês.`,
      });
    } else if (m.percentual >= 80) {
      const sobra = Math.max(0, m.limiteMensal - m.gastoAtual);
      const limiteDia = sobra / diasRestantes;
      sugestoes.push({
        id: `meta-quase-${m.categoria}`,
        severidade: 'alerta',
        titulo: `${m.categoria} já atingiu ${m.percentual}% da meta`,
        mensagem: `Restam ${fmtBRL(sobra)} para os próximos ${diasRestantes} dias — mantenha o teto de ${fmtBRL(limiteDia)}/dia para fechar dentro do orçamento.`,
      });
    }
  }

  // 2. Previsão de fechamento negativa
  if (params.scoreInfo.previsaoFimMes < 0) {
    sugestoes.push({
      id: 'previsao-negativa',
      severidade: 'alerta',
      titulo: `Atenção: projeção de fechamento em ${fmtBRL(params.scoreInfo.previsaoFimMes)}`,
      mensagem: `Somando suas contas fixas pendentes (${fmtBRL(params.scoreInfo.despesasFixasPendentes)}), o mês tende a fechar no vermelho. Revise os gastos de ${params.porCategoria[0]?.categoria || 'maior peso'} ou avalie reestruturação de crédito com a Privilege.`,
    });
  }

  // 3. Concentração excessiva em uma única categoria (> 40% das despesas)
  if (params.saiu > 200 && params.porCategoria[0]) {
    const top = params.porCategoria[0];
    const pctTop = Math.round((top.total / params.saiu) * 100);
    if (pctTop >= 42) {
      sugestoes.push({
        id: `concentracao-${top.categoria}`,
        severidade: 'dica',
        titulo: `${top.categoria} concentra ${pctTop}% dos seus gastos`,
        mensagem: `Somente em ${top.categoria} foram ${fmtBRL(top.total)} neste mês. Reduzir 15% nessa categoria libera ${fmtBRL(top.total * 0.15)} extras todo mês.`,
      });
    }
  }

  // 4. Oportunidade de aporte em Sonhos / Caixinhas ou Alavancagem Patrimonial
  if (params.scoreInfo.previsaoFimMes >= 400) {
    const sonhoPendente = params.sonhos.find((s) => s.valorAtual < s.valorAlvo);
    if (sonhoPendente) {
      const falta = Math.max(0, sonhoPendente.valorAlvo - sonhoPendente.valorAtual);
      const aporteSugerido = Math.min(falta, Math.round(params.scoreInfo.previsaoFimMes * 0.35));
      sugestoes.push({
        id: `aporte-sonho-${sonhoPendente.titulo}`,
        severidade: 'oportunidade',
        titulo: `Acelere sua meta "${sonhoPendente.titulo}"`,
        mensagem: `Com sua sobra projetada de ${fmtBRL(params.scoreInfo.previsaoFimMes)}, você pode aportar ${fmtBRL(aporteSugerido)} agora e reduzir o tempo até bater ${fmtBRL(sonhoPendente.valorAlvo)}.`,
      });
    } else if (params.scoreInfo.previsaoFimMes >= 600) {
      sugestoes.push({
        id: 'sobra-investir',
        severidade: 'sucesso',
        titulo: `Sobra projetada de ${fmtBRL(params.scoreInfo.previsaoFimMes)} no mês!`,
        mensagem: `Excelente ritmo! Destine pelo menos ${fmtBRL(params.scoreInfo.previsaoFimMes * 0.3)} para sua Reserva de Emergência, investimentos ou um Consórcio de Alavancagem Patrimonial.`,
      });
    }
  }

  // 5. Alerta de ausência de reserva se há renda mas zero ativos
  if (params.entrou > 0 && params.totalAtivos === 0 && sugestoes.length < 4) {
    sugestoes.push({
      id: 'criar-reserva',
      severidade: 'dica',
      titulo: 'Monte sua Reserva de Emergência (6 meses de custo)',
      mensagem: `Seu custo mensal atual está em ${fmtBRL(params.saiu)}. Crie uma meta de Reserva na aba "Metas, Fixas & IA" para acompanhar seu progresso automaticamente.`,
    });
  }

  return sugestoes.slice(0, 4);
}

/**
 * Dica proativa instantânea enviada no WhatsApp logo após o cliente anotar um gasto!
 */
export async function gerarDicaTempoRealPosGastoWhatsApp(params: {
  ownerKey: string;
  categoria: string;
  valorGasto: number;
  mes: string;
}): Promise<string | null> {
  await ensureFinancasPremiumTables();

  const [metaRows, gastoCatRows, mesTotalRows] = await Promise.all([
    db.$queryRawUnsafe<Array<{ limite_mensal: number }>>(
      `SELECT limite_mensal FROM financas_pessoais_metas WHERE owner_key = $1 AND LOWER(categoria) = LOWER($2) LIMIT 1`,
      params.ownerKey,
      params.categoria
    ),
    db.$queryRawUnsafe<Array<{ total: number }>>(
      `SELECT COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND tipo = 'despesa' AND LOWER(categoria) = LOWER($2) AND data LIKE $3`,
      params.ownerKey,
      params.categoria,
      `${params.mes}%`
    ),
    db.$queryRawUnsafe<Array<{ tipo: string; total: number }>>(
      `SELECT tipo, COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND data LIKE $2 GROUP BY tipo`,
      params.ownerKey,
      `${params.mes}%`
    ),
  ]);

  const gastoCat = Number(gastoCatRows[0]?.total || 0);
  const limite = Number(metaRows[0]?.limite_mensal || 0);

  if (limite > 0) {
    const pct = Math.round((gastoCat / limite) * 100);
    const hoje = new Date();
    const [ano, m] = params.mes.split('-').map(Number);
    const diasRestantes = Math.max(1, new Date(ano, m, 0).getDate() - hoje.getDate());

    if (pct >= 100) {
      return `⚡ *IA Ativa:* sua meta de *${params.categoria}* (${fmtBRL(limite)}) passou para *${pct}%* (${fmtBRL(gastoCat)}). Recomendo segurar novos gastos nessa categoria até virar o mês.`;
    }
    if (pct >= 80) {
      const sobra = Math.max(0, limite - gastoCat);
      return `⚡ *IA Ativa:* você já usou *${pct}%* da meta de *${params.categoria}*. Restam ${fmtBRL(sobra)} (~${fmtBRL(sobra / diasRestantes)}/dia pelos próximos ${diasRestantes} dias).`;
    }
  }

  let entrou = 0;
  let saiu = 0;
  for (const r of mesTotalRows) {
    if (r.tipo === 'receita') entrou += Number(r.total || 0);
    else saiu += Number(r.total || 0);
  }

  if (entrou > 0 && saiu > entrou) {
    return `⚡ *IA Ativa:* suas despesas do mês (${fmtBRL(saiu)}) passaram suas receitas (${fmtBRL(entrou)}). Quer revisar onde cortar? Mande *"Resumo do mês"*.`;
  }

  if (params.valorGasto >= 350 && !['Moradia', 'Contas Fixas', 'Saúde', 'Educação'].includes(params.categoria)) {
    return `💡 *IA Ativa:* gasto relevante em *${params.categoria}* (total no mês: ${fmtBRL(gastoCat)}). Se quiser controlar esse item, mande *"Meta de ${params.categoria} 500"*.`;
  }

  return null;
}

/**
 * Sincroniza todas as contas fixas ativas do usuário no Google Agenda como eventos recorrentes mensais
 * (`RRULE:FREQ=MONTHLY;BYMONTHDAY=X`) com lembrete 1 dia antes e 30 min antes.
 */
export async function sincronizarContasFixasGoogleAgenda(params: {
  userId: string;
  allKeys: string[];
}): Promise<{
  conectado: boolean;
  totalFixas: number;
  sincronizadasAgora: number;
  jaSincronizadas: number;
}> {
  await Promise.all([ensureFinancasPremiumTables(), ensureFinancasAssessorTables()]);
  const token = await obterGoogleCalendarAccessToken(params.userId);
  if (!token) {
    return { conectado: false, totalFixas: 0, sincronizadasAgora: 0, jaSincronizadas: 0 };
  }

  const recs = await db.$queryRawUnsafe<any[]>(
    `SELECT id, tipo, descricao, valor, categoria, dia_vencimento, google_event_id
     FROM financas_pessoais_recorrencias
     WHERE owner_key = ANY($1::text[]) AND ativo = TRUE
     ORDER BY dia_vencimento ASC`,
    params.allKeys
  );

  let sincronizadasAgora = 0;
  let jaSincronizadas = 0;

  const agora = new Date();
  const anoAtual = agora.getFullYear();
  const mesAtualIdx = agora.getMonth(); // 0..11
  const diaHoje = agora.getDate();

  for (const r of recs) {
    if (r.google_event_id && String(r.google_event_id).trim()) {
      jaSincronizadas++;
      continue;
    }

    const diaAlvo = Math.min(28, Math.max(1, Number(r.dia_vencimento || 5)));
    // Se o dia já passou neste mês, agenda a primeira ocorrência no próximo mês
    const dAlvo =
      diaAlvo >= diaHoje
        ? new Date(anoAtual, mesAtualIdx, diaAlvo)
        : new Date(anoAtual, mesAtualIdx + 1, diaAlvo);
    const dataIso = `${dAlvo.getFullYear()}-${String(dAlvo.getMonth() + 1).padStart(2, '0')}-${String(
      dAlvo.getDate()
    ).padStart(2, '0')}T09:00`;

    const prefixo = r.tipo === 'receita' ? '💰 Receber' : '💸 Vencimento';
    const titulo = `${prefixo}: ${r.descricao} (${fmtBRL(Number(r.valor || 0))})`;
    const desc = `Conta fixa (${r.categoria}) gerenciada pelo Privilege Léo. Todo dia ${r.dia_vencimento}.`;

    const eventId = await criarEventoGoogleCalendarUsuario({
      userId: params.userId,
      titulo,
      dataHoraIso: dataIso,
      descricao: desc,
      recurrence: [`RRULE:FREQ=MONTHLY;BYMONTHDAY=${diaAlvo}`],
      lembreteMinutos: 1440, // 1 dia antes + 30 min antes
    });

    if (eventId) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_recorrencias SET google_event_id = $1 WHERE id = $2`,
        eventId,
        r.id
      );
      sincronizadasAgora++;
    }
  }

  return {
    conectado: true,
    totalFixas: recs.length,
    sincronizadasAgora,
    jaSincronizadas,
  };
}
