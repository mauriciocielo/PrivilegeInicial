// ============================================================
// PRIVILEGE LÉO — PREMIUM DO DIA A DIA
// ============================================================
// 1. Perfil: cidade do cliente e preferência de resposta (áudio/texto)
// 3. "Me avisa quando baixar": alerta de preço com pesquisa diária real
// 5. Boleto / Pix guardado e entregue pronto no dia do vencimento
// 6. Bom dia completo (compromissos, contas, insights, clima e notícias) e fechamento do mês
// 7. Alerta de qualidade para a gestão quando o Léo responde sem IA

import crypto from 'crypto';
import db from './prisma';
import { generateText, stripJsonFences } from './ai-provider';
import { CATEGORIAS_VALIDAS_FATURA, classificarCategoriaFatura } from './financas-pessoais-fatura';
import { avaliarDespesaDedutivelIrpf } from './financas-pessoais-irpf';
import { blocoVersiculo, perguntaVersiculo } from './leo-versiculo';
import { hojeBrasilia } from './nfse/dps';

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

function parseNumeroBr(raw: string): number {
  const s = String(raw || '').trim();
  if (!s) return 0;
  const n = s.includes(',') || /^\d{1,3}(?:\.\d{3})+$/.test(s)
    ? parseFloat(s.replace(/\./g, '').replace(',', '.'))
    : parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

const sufixo8 = (phone: string) => String(phone || '').replace(/\D/g, '').slice(-8);

let tabelasOk = false;
export async function ensureLeoPremiumDiaTables() {
  if (tabelasOk) return;
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cidade TEXT`);
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS preferencia_resposta TEXT`);
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_fechamento_mes TEXT`);
  // Empresa (CNPJ já cadastrado com NFS-e) vinculada pelo consultor para o cliente emitir notas pelo WhatsApp
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS empresa_nfse_id TEXT`);
  // Agenda mais completa: local, detalhes e a pergunta que o Léo está esperando a resposta
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS local TEXT`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS observacoes TEXT`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS aguardando_info TEXT`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS aguardando_desde TIMESTAMP`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS lembretes_enviados TEXT`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS compartilhar_com TEXT DEFAULT 'conjuge'`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS cliente_nome TEXT DEFAULT ''`).catch(() => {});
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_lembretes ADD COLUMN IF NOT EXISTS cliente_phone TEXT DEFAULT ''`).catch(() => {});
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_alertas_preco (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      phone TEXT NOT NULL,
      descricao TEXT NOT NULL,
      cidade TEXT,
      preco_referencia NUMERIC(12,2) NOT NULL DEFAULT 0,
      ultimo_preco NUMERIC(12,2),
      ultima_verificacao TIMESTAMP,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      expira_em TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_codigos_pagamento (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      descricao TEXT NOT NULL,
      tipo TEXT NOT NULL,
      codigo TEXT NOT NULL,
      valor NUMERIC(12,2) NOT NULL DEFAULT 0,
      vencimento TEXT,
      categoria TEXT,
      pago BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_codigos_pagamento ADD COLUMN IF NOT EXISTS categoria TEXT`)
    .catch(() => {});
  tabelasOk = true;
}

// =================================================================
// 1. PERFIL: CIDADE E PREFERÊNCIA DE RESPOSTA
// =================================================================

export interface PerfilLeo {
  nome: string;
  cidade: string;
  preferencia: 'audio' | 'texto' | '';
}

export async function obterPerfilLeo(cleanPhone: string): Promise<PerfilLeo | null> {
  const suf = sufixo8(cleanPhone);
  if (suf.length !== 8) return null;
  await ensureLeoPremiumDiaTables();
  const rows = await db
    .$queryRawUnsafe<Array<{ nome: string; cidade: string | null; uf: string | null; preferencia_resposta: string | null }>>(
      `SELECT nome, cidade, uf, preferencia_resposta FROM financas_pessoais_assinaturas
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
       ORDER BY updated_at DESC LIMIT 1`,
      suf
    )
    .catch(() => []);
  if (!rows[0]) return null;
  const pref = String(rows[0].preferencia_resposta || '');
  const cidBase = String(rows[0].cidade || '').trim();
  const ufBase = String(rows[0].uf || '').trim().toUpperCase();
  const cidadeCompleta =
    cidBase && ufBase && !cidBase.toUpperCase().endsWith(`-${ufBase}`) && !cidBase.toUpperCase().endsWith(` ${ufBase}`)
      ? `${cidBase}-${ufBase}`
      : cidBase;
  return {
    nome: String(rows[0].nome || ''),
    cidade: cidadeCompleta,
    preferencia: pref === 'audio' || pref === 'texto' ? pref : '',
  };
}

const UFS_BRASIL = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]);

function formatarNomeCidadeBr(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((p) => (/^(de|da|do|dos|das|e)$/i.test(p) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
    .join(' ');
}

export function interpretarComandoPerfil(texto: string): { cidade?: string; preferencia?: 'audio' | 'texto' } | null {
  const t = texto.trim();
  const lower = t.toLowerCase();
  const mCidade = t.match(
    /^(?:eu\s+)?(?:(?:moro|vivo|resido|estou\s+morando|estou|fico)\s+(?:em|no|na)|sou\s+d[aeo])\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\s-]{1,40}?)(?:\s*[-–\/,]\s*([A-Za-z]{2})|\s+([A-Za-z]{2}))?[.!]?$|^(?:minha\s+)?cidade\s*(?:[eé]|fica\s+em|:)?\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\s-]{1,40}?)(?:\s*[-–\/,]\s*([A-Za-z]{2})|\s+([A-Za-z]{2}))?[.!]?$/i
  );
  if (mCidade) {
    const nomeRaw = (mCidade[1] || mCidade[4] || '').trim();
    const ufCand = (mCidade[2] || mCidade[3] || mCidade[5] || mCidade[6] || '').toUpperCase();
    const uf = UFS_BRASIL.has(ufCand) ? ufCand : '';
    if (nomeRaw.length >= 2 && !/\d/.test(nomeRaw)) {
      const cidade = formatarNomeCidadeBr(nomeRaw);
      return { cidade: uf ? `${cidade}-${uf}` : cidade };
    }
  }
  // Resposta direta com Cidade + UF explícita (ex.: "Francisco Beltrão PR", "Chapecó-SC", "Curitiba, PR")
  const mCidadeUfDireta = t.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\s-]{1,40}?)(?:\s*[-–\/,]\s*|\s+)([A-Za-z]{2})[.!]?$/);
  if (mCidadeUfDireta && !/\d/.test(t) && !/\b(gastei|paguei|recebi|comprei|transf|boleto|pix|cart[aã]o|agenda|conta|extrato)\b/i.test(lower)) {
    const ufCand = mCidadeUfDireta[2].toUpperCase();
    if (UFS_BRASIL.has(ufCand)) {
      const cidade = formatarNomeCidadeBr(mCidadeUfDireta[1]);
      if (cidade.length >= 2) return { cidade: `${cidade}-${ufCand}` };
    }
  }
  if (/\b(responde|responda|manda|mande|fala|fale)\s+(sempre\s+)?(em|por)\s+[aá]udio\b|\bprefiro\s+[aá]udio\b|\bsempre\s+em\s+[aá]udio\b/.test(lower)) {
    return { preferencia: 'audio' };
  }
  if (/\b(s[oó]\s+(por\s+)?texto|prefiro\s+texto|sem\s+[aá]udio|n[aã]o\s+(precisa\s+)?(mandar|manda|responder\s+em)\s+[aá]udio|para\s+de\s+mandar\s+[aá]udio)\b/.test(lower) && !/\bresumo|bom\s+dia\b/.test(lower)) {
    return { preferencia: 'texto' };
  }
  return null;
}

export async function tratarComandoPerfil(cleanPhone: string, texto: string): Promise<string | null> {
  const cmd = interpretarComandoPerfil(texto);
  if (!cmd) return null;
  await ensureLeoPremiumDiaTables();
  const suf = sufixo8(cleanPhone);
  if (cmd.cidade) {
    const mUf = cmd.cidade.match(/^(.+?)-([A-Z]{2})$/);
    const cidadeNome = mUf ? mUf[1].trim() : cmd.cidade;
    const ufSigla = mUf ? mUf[2] : '';
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET cidade = $1, uf = CASE WHEN $2 <> '' THEN $2 ELSE uf END, updated_at = NOW()
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $3`,
        cidadeNome,
        ufSigla,
        suf
      )
      .catch(async () => {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET cidade = $1, updated_at = NOW()
           WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $2`,
          cmd.cidade,
          suf
        );
      });
    return `📍 Anotado e salvo no perfil: *${cmd.cidade}*. Agora clima, passagens, preços e o bom dia já saem certinhos pra sua cidade.`;
  }
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas SET preferencia_resposta = $1, updated_at = NOW()
     WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $2`,
    cmd.preferencia,
    suf
  );
  return cmd.preferencia === 'audio'
    ? `🎧 Combinado! A partir de agora eu te respondo *em áudio* também (as mensagens longas vão em texto + um áudio curto).`
    : `👍 Combinado! Vou te responder *só por texto*.`;
}

/**
 * A mensagem é o aviso de um compromisso, não um gasto? ("hoje tem gravação no alagado às 14:30",
 * "amanhã tenho reunião às 10h", "dia 15 consulta no dentista 9h"). Precisa de horário ou dia +
 * palavra de agenda, e nenhum sinal de dinheiro (gastei, paguei, R$, reais, pix, cartão...).
 * Caso real: o "14" de "14:30" virou um gasto de R$ 14,00.
 */
// negaGasto, mensagemNaoEhLancamento e removerTrechoNegado moraram aqui; agora em lib/leo-intencao.ts (puro, roda no painel)
export { negaGasto, mensagemNaoEhLancamento, removerTrechoNegado } from './leo-intencao';
import { negaGasto, removerTrechoNegado } from './leo-intencao';


export function pareceCompromissoAgenda(texto: string): boolean {
  // O trecho que nega um gasto ("não teve gasto de 14 reais, mas...") não conta como dinheiro
  const t = removerTrechoNegado(String(texto || '')).toLowerCase();
  const temDinheiro =
    /\b(gastei|gasto|paguei|pagar|comprei|recebi|ganhei|custou|custa|reais|real|conto|pila|pix|cart[aã]o|cr[eé]dito|d[eé]bito|dinheiro|boleto|fatura|parcela)\b|r\$/.test(t);
  if (temDinheiro) return false;
  const temHorario = /\b(?:[àa]s\s+)?\d{1,2}(?::\d{2}|h\d{0,2}|\s*horas?)\b|\b(?:meio[-\s]dia|meia[-\s]noite)\b/.test(t);
  // Fim de palavra com (?![a-zà-ÿ0-9]) e não \b: em JS o \b não vê "ã" como letra ("amanhã" nunca casava)
  const temDia = /\b(hoje|amanh[aã]|depois\s+de\s+amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|dia\s+\d{1,2}|\d{1,2}\/\d{1,2})(?![a-zà-ÿ0-9])/.test(t);
  const temAgenda =
    /\b(tem|tenho|terei|vou\s+ter|vai\s+ter|haver[aá]|teremos|temos|marcad[oa]|agendad[oa]|reuni[aã]o|consulta|grava[cç][aã]o|compromisso|visita|encontro|aula|prova|culto|missa|jogo|evento|entrega|viagem|voo|exame|dentista|m[eé]dico|anivers[aá]rio|festa|almo[cç]o\s+com|jantar\s+com|call|live|treino|academia|cabelo|barbearia|barbeiro|sal[aã]o|manicure|pedicure|terapia|psic[oó]log[oa]|fisioterapia|nutricionista|pilates|veterin[aá]ri[oa])\b/.test(t);
  const compromissoForte = /\b(reuni[aã]o|consulta|grava[cç][aã]o|compromisso|visita|exame|dentista|m[eé]dico|prova|entrega|corte\s+de\s+cabelo|cortar\s+(o\s+)?cabelo|barbearia|barbeiro|manicure|terapia|fisioterapia)\b/;
  return temAgenda && (temHorario || (temDia && compromissoForte.test(t)));
}

// =================================================================
// 3. "ME AVISA QUANDO BAIXAR"
// =================================================================

export function detectarPedidoAlertaPreco(texto: string): boolean {
  return /\b(me\s+)?(avisa|avise|alerta|alerte|monitora|monitore|acompanha|acompanhe)\b.*\b(baixar|cair|abaixar|diminuir|ficar\s+mais\s+barat[oa]|pre[cç]o|promo[cç][aã]o)\b|\bquando\s+(baixar|cair)\s+(o\s+pre[cç]o)?\b/i.test(
    texto
  );
}

/** O que monitorar: "me avisa quando a passagem X baixar de 800" → "passagem X". '' se não disser. */
export function extrairItemAlertaPreco(texto: string): string {
  return texto
    .replace(/\b(me\s+)?(avisa|avise|alerta|alerte|monitora|monitore|acompanha|acompanhe)\b/gi, ' ')
    .replace(/\b(por\s+favor|pfv|l[eé]o)\b/gi, ' ')
    .replace(/\b(quando|se)\s+(o\s+pre[cç]o\s+)?(baixar|cair|abaixar|diminuir|ficar\s+mais\s+barat[oa])\b.*$/i, ' ')
    .replace(/\s+(baixar|cair|abaixar|diminuir|ficar\s+mais\s+barat[oa]|estiver\s+em\s+promo[cç][aã]o)(\s+(de|abaixo\s+de|pra|para)\s+.*)?[.!?]*$/i, ' ')
    .replace(/^\s*(quando|se|o\s+pre[cç]o\s+d[ao]s?|d[ao]s?)\s+/i, '')
    .replace(/^\s*(a|o|as|os)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extrai "PRECO: 1234,56" da resposta da pesquisa. */
export function extrairPrecoPesquisa(texto: string): number {
  const m = String(texto || '').match(/PRE[CÇ]O\s*:\s*(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
  return m ? parseNumeroBr(m[1]) : 0;
}

async function pesquisarMenorPreco(descricao: string, cidade: string): Promise<{ preco: number; resumo: string } | null> {
  const res = await generateText({
    preferred: 'groq',
    webSearch: true,
    maxTokens: 900,
    temperature: 0.2,
    timeoutMs: 45000,
    system: [
      'PESQUISE NA INTERNET o menor preço ATUAL disponível para o item pedido, no Brasil (considere a cidade informada quando fizer sentido).',
      'Responda em português, curto, no formato WhatsApp (*negrito* com um asterisco, sem tabelas):',
      '1 a 3 linhas com a melhor oferta encontrada (onde, condição, data se for passagem) e a fonte.',
      'Na ÚLTIMA linha escreva exatamente: PRECO: <valor em reais com vírgula> (ex.: PRECO: 459,90). Se não encontrar preço confiável, escreva PRECO: 0.',
      'Nunca invente preço. Nas buscas use só termos genéricos (produto/rota/datas), nunca dados pessoais.',
    ].join('\n'),
    prompt: `Item a monitorar: ${descricao}\nCidade do cliente: ${cidade || 'não informada'}`,
  });
  if (!res.text) return null;
  const preco = extrairPrecoPesquisa(res.text);
  const resumo = res.text.replace(/\n?\s*PRE[CÇ]O\s*:.*$/i, '').trim();
  return { preco, resumo };
}

/** Cria o alerta a partir do último pedido de pesquisa do cliente (Concierge ou pergunta livre). */
export async function registrarAlertaPreco(p: {
  ownerKey: string;
  cleanPhone: string;
  texto: string;
  chatId?: string;
  cidade?: string;
}): Promise<string> {
  await ensureLeoPremiumDiaTables();
  // O que monitorar: o próprio pedido ("me avisa quando a passagem Chapecó-SP baixar de 800")
  // ou, se ele só disse "me avisa se baixar", a última pesquisa que ele fez
  let descricao = extrairItemAlertaPreco(p.texto);
  if (descricao.length < 6) {
    const ult = await db
      .$queryRawUnsafe<Array<{ pergunta: string }>>(
        `SELECT pergunta FROM financas_pessoais_concierge_planos WHERE owner_key = $1 AND created_at >= NOW() - INTERVAL '48 hours'
         ORDER BY created_at DESC LIMIT 1`,
        p.ownerKey
      )
      .catch(() => []);
    descricao = ult[0]?.pergunta || '';
  }
  if (descricao.length < 6 && p.chatId) {
    const msgs = await db
      .$queryRawUnsafe<Array<{ text: string }>>(
        `SELECT text FROM whatsapp_messages WHERE chat_id = $1 AND from_me = FALSE AND "timestamp" >= NOW() - INTERVAL '24 hours'
         ORDER BY "timestamp" DESC LIMIT 6`,
        p.chatId
      )
      .catch(() => []);
    descricao = msgs.map((m) => String(m.text || '')).find((t) => t.length >= 12 && !detectarPedidoAlertaPreco(t)) || '';
  }
  if (descricao.length < 6) {
    return `Me diz o que você quer que eu acompanhe, por exemplo: _"Me avisa quando a passagem de Chapecó para São Paulo no dia 15 baixar"_ ou _"Me avisa quando a Air Fryer Mondial baixar de 400"_.`;
  }

  const mLimite = p.texto.match(/\b(?:de|abaixo\s+de|menos\s+de)\s+(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
  const atual = await pesquisarMenorPreco(descricao, p.cidade || '');
  const referencia = mLimite ? parseNumeroBr(mLimite[1]) : atual?.preco || 0;

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_alertas_preco
      (id, owner_key, phone, descricao, cidade, preco_referencia, ultimo_preco, ultima_verificacao, ativo, expira_em, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), TRUE, NOW() + INTERVAL '30 days', NOW())`,
    crypto.randomUUID(),
    p.ownerKey,
    p.cleanPhone.replace(/\D/g, ''),
    descricao.slice(0, 200),
    p.cidade || null,
    referencia,
    atual?.preco || null
  );

  return [
    `🔔 *Combinado! Vou acompanhar:* ${descricao.slice(0, 120)}`,
    atual?.preco
      ? `Hoje o menor preço que achei é *${fmtBRL(atual.preco)}*.${atual.resumo ? `\n${atual.resumo}` : ''}`
      : `Ainda não achei um preço confiável hoje, mas vou pesquisar de novo todo dia.`,
    referencia > 0 ? `\nTe aviso aqui assim que aparecer abaixo de *${fmtBRL(referencia)}*. Acompanho por 30 dias.` : `\nTe aviso aqui quando eu achar um preço melhor. Acompanho por 30 dias.`,
    `_Para parar, mande "parar alertas de preço"._`,
  ].join('\n');
}

export async function pararAlertasPreco(ownerKey: string): Promise<string> {
  await ensureLeoPremiumDiaTables();
  await db.$executeRawUnsafe(`UPDATE financas_pessoais_alertas_preco SET ativo = FALSE WHERE owner_key = $1`, ownerKey);
  return `👍 Pronto, parei de acompanhar os preços pra você.`;
}

/** Rotina diária: pesquisa de novo cada alerta ativo e avisa quando o preço cair. */
export async function verificarAlertasPreco(
  enviar: (telefone: string, texto: string) => Promise<boolean>
): Promise<{ verificados: number; avisados: number }> {
  await ensureLeoPremiumDiaTables();
  await db.$executeRawUnsafe(`UPDATE financas_pessoais_alertas_preco SET ativo = FALSE WHERE ativo = TRUE AND expira_em < NOW()`);
  const alertas = await db.$queryRawUnsafe<
    Array<{ id: string; phone: string; descricao: string; cidade: string | null; preco_referencia: any }>
  >(
    `SELECT id, phone, descricao, cidade, preco_referencia FROM financas_pessoais_alertas_preco
     WHERE ativo = TRUE AND (ultima_verificacao IS NULL OR ultima_verificacao < NOW() - INTERVAL '20 hours')
     ORDER BY created_at ASC LIMIT 40`
  );
  let avisados = 0;
  for (const a of alertas) {
    const atual = await pesquisarMenorPreco(a.descricao, a.cidade || '').catch(() => null);
    const referencia = Number(a.preco_referencia || 0);
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_alertas_preco SET ultima_verificacao = NOW(), ultimo_preco = $1 WHERE id = $2`,
      atual?.preco || null,
      a.id
    );
    if (!atual?.preco) continue;
    // Avisa quando cair pelo menos 3% abaixo da referência (ou quando ainda não havia referência)
    if (referencia <= 0 || atual.preco <= referencia * 0.97) {
      const ok = await enviar(
        a.phone,
        [
          `📉 *Baixou!* ${a.descricao.slice(0, 120)}`,
          referencia > 0
            ? `Agora está *${fmtBRL(atual.preco)}* (antes ${fmtBRL(referencia)}, economia de ${fmtBRL(referencia - atual.preco)}).`
            : `Achei por *${fmtBRL(atual.preco)}*.`,
          atual.resumo,
          `_Continuo acompanhando e te aviso se cair mais. Para parar: "parar alertas de preço"._`,
        ]
          .filter(Boolean)
          .join('\n')
      ).catch(() => false);
      if (ok) {
        avisados++;
        await db.$executeRawUnsafe(`UPDATE financas_pessoais_alertas_preco SET preco_referencia = $1 WHERE id = $2`, atual.preco, a.id);
      }
    }
  }
  return { verificados: alertas.length, avisados };
}

// =================================================================
// 5. BOLETO / PIX PRONTO NO DIA DO VENCIMENTO
// =================================================================

function dvModulo10(num: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    let p = Number(num[i]) * peso;
    if (p > 9) p = Math.floor(p / 10) + (p % 10);
    soma += p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

function dvModulo11Arrecadacao(num: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    soma += Number(num[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const dv = 11 - (soma % 11);
  return dv >= 10 ? 0 : dv;
}

/**
 * Confere os dígitos verificadores da linha digitável. Sem isso, qualquer sequência de 47 dígitos virava
 * boleto: a chave da NFS-e no nome do PDF da Elizabete virou "R$ 61.270.000,11, vence em 2034" (10/12/2026).
 */
export function linhaDigitavelValida(linha: string): boolean {
  const d = String(linha || '').replace(/\D/g, '');
  if (d.length === 47) {
    return (
      dvModulo10(d.slice(0, 9)) === Number(d[9]) &&
      dvModulo10(d.slice(10, 20)) === Number(d[20]) &&
      dvModulo10(d.slice(21, 31)) === Number(d[31])
    );
  }
  if (d.length === 48) {
    if (d[0] !== '8') return false;
    const mod10 = d[2] === '6' || d[2] === '7';
    const mod11 = d[2] === '8' || d[2] === '9';
    if (!mod10 && !mod11) return false;
    for (let b = 0; b < 4; b++) {
      const bloco = d.slice(b * 12, b * 12 + 11);
      const dv = mod10 ? dvModulo10(bloco) : dvModulo11Arrecadacao(bloco);
      if (dv !== Number(d[b * 12 + 11])) return false;
    }
    return true;
  }
  return false;
}

/** Extrai todos os códigos de pagamento (linha digitável 47/48 dígitos e/ou Pix copia e cola). */
export function extrairTodosCodigosPagamento(texto: string): { boleto?: string; pix?: string } {
  const t = String(texto || '');
  const resultado: { boleto?: string; pix?: string } = {};

  // 1) Pix Copia e Cola: tenta em linha única e também juntando quebras de linha (comum em PDFs)
  const pixLinha = t.match(/000201[\x20-\x7E]{40,}?6304[0-9A-Fa-f]{4}/);
  if (pixLinha) {
    resultado.pix = pixLinha[0].trim();
  } else {
    const semQuebras = t.replace(/[\r\n]+/g, '');
    const pixMultilinha = semQuebras.match(/000201[\x20-\x7E]{40,}?6304[0-9A-Fa-f]{4}/);
    if (pixMultilinha) resultado.pix = pixMultilinha[0].trim();
  }

  // 2) Linha digitável de boleto (47/48 dígitos): verifica por linha primeiro para não engolir números da linha seguinte (ex: 001-9)
  for (const linha of t.split(/\r?\n/)) {
    const blocos = linha.match(/\d[\d.\t -]{43,66}\d/g) || [];
    for (const b of blocos) {
      const digitos = b.replace(/\D/g, '');
      if ((digitos.length === 47 || digitos.length === 48) && linhaDigitavelValida(digitos)) {
        resultado.boleto = digitos;
        break;
      }
    }
    if (resultado.boleto) break;
  }
  if (!resultado.boleto) {
    const blocos = t.match(/\d[\d.\s-]{43,66}\d/g) || [];
    for (const b of blocos) {
      const digitos = b.replace(/\D/g, '');
      if ((digitos.length === 47 || digitos.length === 48) && linhaDigitavelValida(digitos)) {
        resultado.boleto = digitos;
        break;
      }
    }
  }

  return resultado;
}

/** Linha digitável de boleto (47/48 dígitos, com ou sem pontos/espaços) ou Pix copia e cola. */
export function extrairCodigoPagamento(texto: string): { tipo: 'boleto' | 'pix'; codigo: string } | null {
  const { boleto, pix } = extrairTodosCodigosPagamento(texto);
  if (boleto) return { tipo: 'boleto', codigo: boleto };
  if (pix) return { tipo: 'pix', codigo: pix };
  return null;
}

/**
 * Vencimento de boleto bancário (linha digitável de 47 dígitos) pelo fator de vencimento.
 * O fator conta dias desde 07/10/1997 e foi reiniciado em 22/02/2025 (volta a 1000).
 * Retorna '' para boletos de concessionária (48 dígitos) ou sem vencimento.
 */
export function vencimentoPorFatorBoleto(linha: string): string {
  const d = String(linha || '').replace(/\D/g, '');
  if (d.length !== 47) return '';
  const fator = Number(d.slice(33, 37));
  if (!fator) return '';
  const dia = 86400000;
  const antigo = Date.UTC(1997, 9, 7) + fator * dia;
  const novo = Date.UTC(2025, 1, 22) + (fator - 1000) * dia;
  // Escolhe a base que dá a data mais próxima de hoje (boleto recente)
  const hoje = Date.now();
  const data = Math.abs(novo - hoje) < Math.abs(antigo - hoje) ? novo : antigo;
  return new Date(data).toISOString().slice(0, 10);
}

export function pedidoGuardarBoleto(texto: string, temMidia: boolean, fileName?: string | null): boolean {
  const t = `${texto || ''} ${fileName || ''}`.toLowerCase();
  if (/\b(golpe|confi[aá]vel|seguro|verdadeiro|falso)\b/.test(t)) return false; // é para o Escudo Anti-Golpe
  if (extrairCodigoPagamento(texto || '')) return true; // linha digitável ou Pix colado diretamente (texto ou legenda)
  return (
    (temMidia && /\b(boleto|pix|c[oó]digo\s+de\s+barras|copia\s+e\s+cola|conta\s+de|parcelamento|vencimento)\b/.test(t)) ||
    /\bguarda(r)?\s+(esse|este|o)\s+(boleto|pix|c[oó]digo)\b/.test(t)
  );
}

/** Extrai valor monetário de boleto/conta (ex.: "Valor: 1300,97", "Valor a Pagar ... 2.293,40", "2.293,4"). */
export function extrairValorDeBoletoTexto(texto: string): number {
  const t = String(texto || '');
  if (!t) return 0;

  // 1) Procura em janelas após rótulos explícitos de valor/total a pagar (pega o maior positivo, evitando 0,00 de juros/multa)
  const candidatos: number[] = [];
  const rxLabel = /\b(?:total\s+a\s+pagar|valor\s+a\s+pagar|valor\s+d[ao]\s+(?:documento|parcela)|valor)\b/gi;
  let ml: RegExpExecArray | null;
  while ((ml = rxLabel.exec(t)) !== null) {
    const janela = t.slice(ml.index, ml.index + 160);
    const rxNum = /((?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2})\b/g;
    let mn: RegExpExecArray | null;
    while ((mn = rxNum.exec(janela)) !== null) {
      const n = parseNumeroBr(mn[1]);
      if (n > 0) candidatos.push(n);
    }
  }
  if (candidatos.length > 0) return Math.max(...candidatos);

  // 2) Fallback: qualquer "R$ X.XXX,XX" ou "R$ XXXX,XX" no texto
  const rxBrl = /R\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2})\b/gi;
  let mb: RegExpExecArray | null;
  while ((mb = rxBrl.exec(t)) !== null) {
    const n = parseNumeroBr(mb[1]);
    if (n > 0) candidatos.push(n);
  }
  return candidatos.length > 0 ? Math.max(...candidatos) : 0;
}

/** Extrai a data de vencimento (YYYY-MM-DD) de texto de boleto/conta, ignorando Data do Documento/Emissão. */
export function extrairVencimentoDeBoletoTexto(texto: string): string {
  const t = String(texto || '');
  if (!t) return '';

  const hoje = new Date();
  const anoAtual = hoje.getUTCFullYear();
  const mesAtual = hoje.getUTCMonth() + 1;

  const normalizarData = (dd: string, mm: string, yyyy?: string): string => {
    const d = Number(dd);
    const m = Number(mm);
    let y = yyyy ? Number(yyyy) : anoAtual;
    if (!yyyy && m < mesAtual - 1) y = anoAtual + 1;
    if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(y)) return '';
    if (d < 1 || d > 31 || m < 1 || m > 12 || y < 2020 || y > 2040) return '';
    return `${String(y).padStart(4, '0')}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  };

  // Identifica datas associadas explicitamente a Data do Documento / Emissão / Processamento para não confundi-las
  const datasEmissao = new Set<string>();
  const rxEmissao = /\b(?:data\s+d[eo]\s+documento|data\s+(?:de\s+)?emiss[aã]o|data\s+c[aá]lculo|processamento|gerado\s+em)\b[\s\S]{0,65}?(\d{2})[\/.-](\d{2})[\/.-](\d{4})/gi;
  let me: RegExpExecArray | null;
  while ((me = rxEmissao.exec(t)) !== null) {
    const iso = normalizarData(me[1], me[2], me[3]);
    if (iso) datasEmissao.add(iso);
  }

  // Procura após rótulos explícitos de vencimento (primeiro DD/MM/AAAA, depois DD/MM)
  const candidatos: string[] = [];
  const candidatosSemAno: string[] = [];
  const rxVenc = /\b(?:data\s+d[eo]\s+)?venc(?:imento)?\b|pague\s+at[eé]|pagar\s+at[eé]|vence\s+em/gi;
  let mv: RegExpExecArray | null;
  while ((mv = rxVenc.exec(t)) !== null) {
    const janela = t.slice(mv.index, mv.index + 140);
    const rxDataFull = /(\d{2})[\/.-](\d{2})[\/.-](\d{4})/g;
    let md: RegExpExecArray | null;
    while ((md = rxDataFull.exec(janela)) !== null) {
      const prefixo = janela.slice(Math.max(0, md.index - 55), md.index);
      if (/\b(?:data\s+d[eo]\s+documento|emiss[aã]o|processamento|gerado\s+em)\b/i.test(prefixo)) continue;
      const iso = normalizarData(md[1], md[2], md[3]);
      if (iso) candidatos.push(iso);
    }
    const rxDataCurta = /\b(\d{2})\/(\d{2})(?![\/.-]\d)/g;
    let mc: RegExpExecArray | null;
    while ((mc = rxDataCurta.exec(janela)) !== null) {
      const prefixo = janela.slice(Math.max(0, mc.index - 55), mc.index);
      if (/\b(?:data\s+d[eo]\s+documento|emiss[aã]o|processamento|gerado\s+em)\b/i.test(prefixo)) continue;
      const iso = normalizarData(mc[1], mc[2]);
      if (iso) candidatosSemAno.push(iso);
    }
  }

  const naoEmissao = candidatos.find((d) => !datasEmissao.has(d));
  return naoEmissao || candidatos[0] || candidatosSemAno.find((d) => !datasEmissao.has(d)) || candidatosSemAno[0] || '';
}

/** Concilia o vencimento priorizando o fator do código de barras (quando válido) ou o rótulo Vencimento do texto/IA. */
export function reconciliarVencimentoBoleto(p: {
  vencimentoFator?: string;
  vencimentoTexto?: string;
  vencimentoIa?: string;
  textoCompleto?: string;
}): string {
  const vf = /^\d{4}-\d{2}-\d{2}$/.test(p.vencimentoFator || '') ? p.vencimentoFator! : '';
  const vt = /^\d{4}-\d{2}-\d{2}$/.test(p.vencimentoTexto || '') ? p.vencimentoTexto! : '';
  const vi = /^\d{4}-\d{2}-\d{2}$/.test(p.vencimentoIa || '') ? p.vencimentoIa! : '';

  if (vf && vt) {
    if (vf === vt) return vf;
    // Se o vencimento do fator aparece no documento como data válida, ele desempata layouts com colunas invertidas
    const ddmmyyyyFator = vf.split('-').reverse().join('/');
    if (!p.textoCompleto || p.textoCompleto.includes(ddmmyyyyFator)) return vf;
    return vt;
  }
  return vt || vf || vi || '';
}

function extrairDescricaoHeuristicaBoleto(p: {
  textoUsuario?: string;
  conteudo?: string;
  recebedorPix?: string;
  fileName?: string | null;
}): string {
  const limpoUsuario = String(p.textoUsuario || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/^📄\s*|^📷\s*/, '')
    .replace(/\[An[aá]lise da imagem[\s\S]*$/i, '')
    .replace(/\b(guarda(r)?|salva(r)?|esse|este|essa|esta|o|a|meu|minha|boleto|pix|c[oó]digo)\b/gi, ' ')
    .replace(/\.(pdf|jpe?g|png)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const conteudo = String(p.conteudo || '');
  // 1) Beneficiário explícito no boleto
  const mBen = conteudo.match(/\bBenefici[aá]rio(?:\s+Conta\s+Benefici[aá]rio)?\s*\n\s*(?:\d{2}\/\d{2}\/\d{4}\s+)?([^\n]{3,80})/i);
  if (mBen) {
    const ben = mBen[1]
      .replace(/\bCNPJ\b[\s\S]*/i, '')
      .replace(/\*{2,}[\d\-\/\s|]*/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (ben.length >= 3 && !/^conta\s+benef/i.test(ben)) return ben.slice(0, 80);
  }
  // 2) Cabeçalho "Sua Fatura da EMPRESA chegou"
  const mFaturaDa = conteudo.match(/sua\s+fatura\s+d[aeo]\s+([A-Za-zÀ-ÿ0-9 ._-]{3,50}?)\s+chegou/i);
  if (mFaturaDa?.[1]) return mFaturaDa[1].trim().slice(0, 80);
  // 3) Nome recebedor do Pix EMV (ex: BELTRAONET_TELECOMUNICACO -> BELTRAONET TELECOMUNICACO)
  if (p.recebedorPix) {
    const pixNome = p.recebedorPix.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (pixNome.length >= 3) return pixNome.slice(0, 80);
  }
  if (limpoUsuario.length >= 3) return limpoUsuario.slice(0, 80);
  const nomeArq = String(p.fileName || '')
    .replace(/\.(pdf|jpe?g|png)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\bboleto\b/gi, '')
    .trim();
  if (nomeArq.length >= 3) return nomeArq.slice(0, 80);
  return '';
}

/** Usa IA + regras determinísticas para entender descrição, categoria e vencimento de um boleto/conta. */
export async function interpretarBoletoComIA(p: {
  ownerKey?: string;
  conteudo: string;
  textoUsuario: string;
  fileName?: string | null;
  vencimentoFator?: string;
  valorDetectado?: number;
  recebedorPix?: string;
}): Promise<{ descricao: string; categoria: string; vencimento: string; valor: number }> {
  const vencimentoTexto = extrairVencimentoDeBoletoTexto(p.conteudo);
  const descHeuristica = extrairDescricaoHeuristicaBoleto({
    textoUsuario: p.textoUsuario,
    conteudo: p.conteudo,
    recebedorPix: p.recebedorPix,
    fileName: p.fileName,
  });

  let descIa = '';
  let catIa = '';
  let vencIa = '';
  let valorIa = 0;

  const trecho = String(p.conteudo || '')
    .replace(/000201[\x20-\x7E]{40,}6304[0-9A-Fa-f]{4}/g, '[PIX_EMV]')
    .trim()
    .slice(0, 4500);

  if (trecho.length >= 25) {
    const prompt = `Analise este boleto ou cobrança brasileira e extraia os campos em JSON.
REGRAS ESTRITAS:
- "descricao": nome curto e claro da conta/empresa (ex: "Internet BELTRÃONET Telecom", "Energia Copel", "Água Sanepar", "Unimed"). NUNCA coloque URL, link ou "boleto.pdf".
- "categoria": escolha EXATAMENTE UMA destas: ${CATEGORIAS_VALIDAS_FATURA.join(', ')}.
  * Internet, fibra, banda larga, provedor, telefonia, telecom, energia/luz, água, gás, condomínio, IPTU/aluguel -> "Contas Fixas" (ou "Moradia" para aluguel/IPTU/condomínio).
  * NUNCA classifique conta de internet/telecom como "Lazer", mesmo que tenha combos/bônus (Skeelo, Wi-Fi, OTT, etc.).
- "vencimento": data de VENCIMENTO no formato YYYY-MM-DD ("Vencimento", "Data de Vencimento", "Pagar até"). NUNCA use "Data do Documento", "Data de Emissão" ou "Processamento"${p.vencimentoFator ? `. O código de barras indica ${p.vencimentoFator}` : ''}.
- "valor": número positivo (ex: 114.99).
Responda SOMENTE JSON válido:
{"descricao":"","categoria":"Contas Fixas","vencimento":"YYYY-MM-DD","valor":0}

Texto do documento:
${trecho}`;
    try {
      const ai = await generateText({
        system: 'Responda estritamente em JSON válido.',
        prompt,
        jsonMode: true,
        temperature: 0.05,
        maxTokens: 320,
        timeoutMs: 12000,
      });
      if (ai.text) {
        const parsed = JSON.parse(stripJsonFences(ai.text));
        const dRaw = String(parsed?.descricao || '').trim();
        if (dRaw && !/^https?:\/\//i.test(dRaw) && !/^boleto(\.pdf)?$/i.test(dRaw)) {
          descIa = dRaw.slice(0, 80);
        }
        const cRaw = String(parsed?.categoria || '').trim();
        if (CATEGORIAS_VALIDAS_FATURA.includes(cRaw)) catIa = cRaw;
        const vRaw = String(parsed?.vencimento || '').trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(vRaw)) vencIa = vRaw;
        const nVal = Math.round(Math.abs(Number(parsed?.valor || 0)) * 100) / 100;
        if (Number.isFinite(nVal) && nVal > 0) valorIa = nVal;
      }
    } catch {
      // Fallback determinístico logo abaixo
    }
  }

  const descricao = descIa || descHeuristica || 'Boleto';
  const catBase = classificarCategoriaFatura(`${descricao} ${descHeuristica} ${p.recebedorPix || ''}`);
  const textoLimpoSemValores = trecho.slice(0, 1400).replace(/\d+[.,]\d{2}\b/g, ' ');
  const catRegra = catBase !== 'Compras' ? catBase : classificarCategoriaFatura(textoLimpoSemValores);

  let categoria =
    catRegra !== 'Compras' && (!catIa || catIa === 'Lazer' || catIa === 'Compras' || catIa === 'Outros')
      ? catRegra
      : catIa || (catRegra !== 'Compras' ? catRegra : 'Contas Fixas');

  if (p.ownerKey) {
    try {
      const { aplicarRegrasPersonalizadasCategoria } = await import('./financas-pessoais-premium');
      const customCat = await aplicarRegrasPersonalizadasCategoria([p.ownerKey], descricao);
      if (customCat) categoria = customCat;
    } catch {
      // silencioso
    }
  }

  const vencimento = reconciliarVencimentoBoleto({
    vencimentoFator: p.vencimentoFator,
    vencimentoTexto,
    vencimentoIa: vencIa,
    textoCompleto: p.conteudo,
  });

  const valor = p.valorDetectado && p.valorDetectado > 0 ? p.valorDetectado : valorIa;
  return { descricao, categoria, vencimento, valor };
}

export const VALOR_BOLETO_MAXIMO_SEM_CONFIRMAR = 100000;

/** Vencimento entre 1 ano atrás e 2 anos à frente (fora disso é leitura errada do código). */
export function vencimentoPlausivel(iso: string, hoje = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return false;
  const t = Date.parse(`${iso}T12:00:00Z`);
  const dia = 86400000;
  return t >= hoje.getTime() - 366 * dia && t <= hoje.getTime() + 731 * dia;
}

export async function guardarCodigoPagamento(p: {
  ownerKey: string;
  cleanPhone?: string;
  texto: string;
  mediaUrl?: string | null;
  fileName?: string | null;
}): Promise<string | null> {
  await ensureLeoPremiumDiaTables();
  let conteudo = p.texto || '';
  if (p.mediaUrl?.startsWith('data:application/pdf')) {
    const { extrairTextoPdfServidor } = await import('./financas-pessoais-fatura');
    conteudo += `\n${await extrairTextoPdfServidor(p.mediaUrl)}`;
  } else if (p.mediaUrl?.startsWith('data:image/')) {
    const { lerImagemComGroq } = await import('./whatsapp-premium-plus');
    const groqKey = (process.env.GROQ_API_KEY || process.env.GROQ_KEY || '').trim();
    const lido = groqKey
      ? await lerImagemComGroq({
          groqKey,
          mediaUrl: p.mediaUrl,
          instrucao:
            'Este é um boleto ou cobrança Pix. Transcreva EXATAMENTE a linha digitável (todos os números) ou o código Pix copia e cola, o beneficiário/empresa, o serviço/descrição, o valor e a data de Vencimento (não confunda com Data do Documento/Emissão). Somente o texto.',
          maxTokens: 700,
        })
      : null;
    conteudo += `\n${lido || ''}`;
  }

  const cods = extrairTodosCodigosPagamento(conteudo);
  const cod = extrairCodigoPagamento(conteudo);
  if (!cod) return null;

  const { decodificarLinhaDigitavelBoleto, decodificarPixCopiaECola } = await import('./financas-pessoais-superpoderes');
  const infoBoleto = cods.boleto ? decodificarLinhaDigitavelBoleto(cods.boleto) : null;
  const infoPix = cods.pix ? decodificarPixCopiaECola(cods.pix) : null;

  let valor = Number(infoBoleto?.valor || 0) || Number(infoPix?.valor || 0) || 0;
  const vencimentoFator = cods.boleto ? vencimentoPorFatorBoleto(cods.boleto) : '';

  if (!valor) {
    valor = extrairValorDeBoletoTexto(conteudo);
  }

  const interpretado = await interpretarBoletoComIA({
    ownerKey: p.ownerKey,
    conteudo,
    textoUsuario: p.texto,
    fileName: p.fileName,
    vencimentoFator,
    valorDetectado: valor,
    recebedorPix: infoPix?.nomeRecebedor || '',
  });

  valor = interpretado.valor || valor;
  // Leitura absurda (valor acima de R$ 100 mil ou vencimento a mais de 2 anos) não entra no controle sem confirmação
  const valorSuspeito = valor > VALOR_BOLETO_MAXIMO_SEM_CONFIRMAR;
  const vencimento = vencimentoPlausivel(interpretado.vencimento) ? interpretado.vencimento : '';
  const descricao = interpretado.descricao;
  const categoria = interpretado.categoria || 'Contas Fixas';

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_codigos_pagamento (id, owner_key, descricao, tipo, codigo, valor, vencimento, categoria, pago, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NOW())`,
    crypto.randomUUID(),
    p.ownerKey,
    descricao,
    cod.tipo,
    cod.codigo,
    valor,
    vencimento || null,
    categoria
  );

  // Também já lança automaticamente no controle (financas_pessoais_lancamentos) como conta a pagar pendente!
  let lancadoNoSistema = false;
  let jaEstavaLancado = false;
  const dataLanc = vencimento || hojeBrasilia();
  if (valor > 0 && !valorSuspeito) {
    const centavos = Math.round(valor * 100);
    const formaPagamento = cod.tipo === 'pix' ? 'PIX' : 'Boleto';
    const dup = await db
      .$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND tipo = 'despesa' AND ROUND(valor * 100) = $2 AND data = $3
         LIMIT 1`,
        p.ownerKey,
        centavos,
        dataLanc
      )
      .catch(() => []);
    if (dup[0]?.id) {
      jaEstavaLancado = true;
    } else {
      const lancId = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', $4, $5, $6, $7, $8, 'pendente', $9, 'boleto_whatsapp', NOW())`,
        lancId,
        p.ownerKey,
        p.cleanPhone || '',
        valor,
        categoria,
        formaPagamento,
        descricao.slice(0, 140),
        dataLanc,
        avaliarDespesaDedutivelIrpf(descricao, categoria).dedutivel
      );
      lancadoNoSistema = true;
      if (vencimento && p.cleanPhone) {
        const { sincronizarEventoLancamentoGoogleAgenda } = await import('./financas-pessoais-assessor');
        await sincronizarEventoLancamentoGoogleAgenda({
          cleanPhone: p.cleanPhone,
          lancamentoId: lancId,
          descricao,
          valor,
          data: vencimento,
          categoria,
          origem: 'boleto_whatsapp',
        }).catch(() => null);
      }
    }
  }

  const vencFmt = vencimento ? vencimento.split('-').reverse().join('/') : '';
  if (valorSuspeito) {
    return [
      `🧾 *${cod.tipo === 'pix' ? 'Pix' : 'Boleto'} guardado: ${descricao}*`,
      `⚠️ Li o valor como *${fmtBRL(valor)}*, mas isso parece errado, então *não lancei* no seu controle.`,
      `Me diga o valor certo assim: _"o valor é 250,00"_.`,
    ].join('\n');
  }
  return [
    `🧾 *${cod.tipo === 'pix' ? 'Pix' : 'Boleto'} guardado${lancadoNoSistema ? ' e lançado no sistema' : ''}: ${descricao}*`,
    valor ? `• *Valor:* ${fmtBRL(valor)}` : '',
    vencFmt ? `• *Vencimento:* ${vencFmt}` : '',
    `• *Categoria:* ${categoria}`,
    lancadoNoSistema ? `• *Status:* Conta a pagar (pendente)` : jaEstavaLancado ? `• *Status:* Já constava no seu controle` : '',
    vencFmt
      ? `No dia ${vencFmt} eu te mando o código pronto pra copiar e pagar. Quando pagar, é só me dizer _"paguei ${descricao.toLowerCase()}"_.`
      : `Não achei a data de vencimento. Me diga, por exemplo: _"vencimento 07/12/2026"_ ou _"vence dia 10"_.`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Atualiza o vencimento do último boleto/Pix salvo nas últimas 24h (ex.: "Vencimento é 07/12/2026" ou "vence dia 10"). */
export async function atualizarVencimentoUltimoBoleto(p: {
  ownerKey: string;
  cleanPhone?: string;
  texto: string;
}): Promise<string | null> {
  const m = p.texto.match(
    /^(?:o\s+)?(?:vencimento|vence)(?:\s+[eé]|\s+dia|\s+em|\s+para|\s*:)?\s+(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?)?[.!]?$/i
  );
  if (!m) return null;

  await ensureLeoPremiumDiaTables();
  const rows = await db.$queryRawUnsafe<
    Array<{ id: string; descricao: string; valor: any; vencimento: string | null; categoria: string | null; tipo: string }>
  >(
    `SELECT id, descricao, valor, vencimento, categoria, tipo
     FROM financas_pessoais_codigos_pagamento
     WHERE owner_key = $1 AND pago = FALSE AND created_at >= NOW() - INTERVAL '24 hours'
     ORDER BY created_at DESC LIMIT 1`,
    p.ownerKey
  );
  if (!rows[0]) return null;

  const hoje = new Date();
  const dd = Number(m[1]);
  const mm = m[2] ? Number(m[2]) : hoje.getUTCMonth() + 1;
  let yyyy = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : hoje.getUTCFullYear();
  if (!m[3] && mm < hoje.getUTCMonth() + 1 - 1) yyyy += 1;
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12 || yyyy < 2020 || yyyy > 2040) return null;

  const novaData = `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  const antigoVenc = rows[0].vencimento;

  await db.$executeRawUnsafe(`UPDATE financas_pessoais_codigos_pagamento SET vencimento = $1 WHERE id = $2`, novaData, rows[0].id);

  // Sincroniza também no lançamento pendente (ou cria se tinha valor > 0 e ainda não havia sido lançado)
  const valor = Math.round(Math.abs(Number(rows[0].valor || 0)) * 100) / 100;
  if (valor > 0) {
    const centavos = Math.round(valor * 100);
    const upd = await db
      .$queryRawUnsafe<Array<{ id: string }>>(
        `UPDATE financas_pessoais_lancamentos
         SET data = $1
         WHERE id = (
           SELECT id FROM financas_pessoais_lancamentos
           WHERE owner_key = $2 AND status = 'pendente' AND ROUND(valor * 100) = $3
             AND (data = $4 OR LOWER(descricao) = LOWER($5))
           ORDER BY created_at DESC LIMIT 1
         )
         RETURNING id`,
        novaData,
        p.ownerKey,
        centavos,
        antigoVenc || novaData,
        rows[0].descricao
      )
      .catch(() => []);

    let lancIdSync = upd[0]?.id || '';
    if (!lancIdSync) {
      lancIdSync = crypto.randomUUID();
      const cat = rows[0].categoria || classificarCategoriaFatura(rows[0].descricao) || 'Contas Fixas';
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', $4, $5, $6, $7, $8, 'pendente', $9, 'boleto_whatsapp', NOW())`,
        lancIdSync,
        p.ownerKey,
        p.cleanPhone || '',
        valor,
        cat,
        rows[0].tipo === 'pix' ? 'PIX' : 'Boleto',
        String(rows[0].descricao || 'Boleto').slice(0, 140),
        novaData,
        avaliarDespesaDedutivelIrpf(String(rows[0].descricao || ''), cat).dedutivel
      );
    }
    if (p.cleanPhone) {
      const { sincronizarEventoLancamentoGoogleAgenda } = await import('./financas-pessoais-assessor');
      await sincronizarEventoLancamentoGoogleAgenda({
        cleanPhone: p.cleanPhone,
        lancamentoId: lancIdSync,
        descricao: String(rows[0].descricao || 'Boleto'),
        valor,
        data: novaData,
        categoria: rows[0].categoria || 'Contas Fixas',
        origem: 'boleto_whatsapp',
      }).catch(() => null);
    }
  }

  const vencFmt = novaData.split('-').reverse().join('/');
  return `✅ Atualizei o vencimento de *${rows[0].descricao}* para *${vencFmt}* (inclusive no seu controle).\nNo dia ${vencFmt} eu te mando o código pronto pra copiar e pagar.`;
}

/** "Lançar boleto" / "lançar fatura de internet": lança o último boleto/Pix pendente como despesa a pagar em financas_pessoais_lancamentos. */
export async function lancarUltimoCodigoPagamento(p: {
  ownerKey: string;
  cleanPhone: string;
  filtro?: string;
}): Promise<string | null> {
  await ensureLeoPremiumDiaTables();
  const rows = await db.$queryRawUnsafe<
    Array<{ id: string; descricao: string; tipo: string; valor: any; vencimento: string | null; categoria: string | null }>
  >(
    `SELECT id, descricao, tipo, valor, vencimento, categoria
     FROM financas_pessoais_codigos_pagamento
     WHERE owner_key = $1 AND pago = FALSE AND created_at >= NOW() - INTERVAL '7 days'
     ORDER BY created_at DESC LIMIT 10`,
    p.ownerKey
  );
  if (rows.length === 0) return null;

  const termo = String(p.filtro || '').toLowerCase().trim();
  const alvo =
    (termo.length >= 3 &&
      rows.find(
        (r) =>
          String(r.descricao || '').toLowerCase().includes(termo) ||
          String(r.categoria || '').toLowerCase().includes(termo) ||
          (termo.includes('internet') && /(internet|telecom|fibra|provedor|beltraonet|claro|vivo|tim)/i.test(String(r.descricao || '')))
      )) ||
    rows[0];

  const valor = Math.round(Math.abs(Number(alvo.valor || 0)) * 100) / 100;
  if (valor <= 0) {
    return `Achei o boleto *${alvo.descricao}*, mas ele está sem valor. Me diga o valor para eu lançar (ex.: _"internet 114,99 vencimento dia 10"_).`;
  }

  const dataLanc = alvo.vencimento && /^\d{4}-\d{2}-\d{2}$/.test(alvo.vencimento) ? alvo.vencimento : hojeBrasilia();
  const categoria = String(alvo.categoria || '').trim() || classificarCategoriaFatura(alvo.descricao) || 'Contas Fixas';
  const formaPagamento = alvo.tipo === 'pix' ? 'PIX' : 'Boleto';
  const centavos = Math.round(valor * 100);

  const dup = await db
    .$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND tipo = 'despesa' AND ROUND(valor * 100) = $2 AND data = $3
       LIMIT 1`,
      p.ownerKey,
      centavos,
      dataLanc
    )
    .catch(() => []);

  if (!dup[0]?.id) {
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_lancamentos
        (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, created_at)
       VALUES ($1, $2, $3, 'despesa', $4, $5, $6, $7, $8, 'pendente', $9, 'boleto_whatsapp', NOW())`,
      crypto.randomUUID(),
      p.ownerKey,
      p.cleanPhone,
      valor,
      categoria,
      formaPagamento,
      String(alvo.descricao || 'Boleto').slice(0, 140),
      dataLanc,
      avaliarDespesaDedutivelIrpf(String(alvo.descricao || ''), categoria).dedutivel
    );
  }

  const vencFmt = dataLanc.split('-').reverse().join('/');
  return [
    dup[0]?.id ? `ℹ️ *Essa conta já estava lançada no seu controle:*` : `✅ *Conta lançada no seu controle!*`,
    `• *Descrição:* ${alvo.descricao}`,
    `• *Categoria:* ${categoria}`,
    `• *Valor:* ${fmtBRL(valor)}`,
    `• *Vencimento:* ${vencFmt} (pendente)`,
    `Quando pagar, é só me dizer _"paguei ${String(alvo.descricao).toLowerCase()}"_.`,
  ].join('\n');
}

export async function listarCodigosPendentes(ownerKey: string): Promise<string | null> {
  await ensureLeoPremiumDiaTables();
  const rows = await db.$queryRawUnsafe<
    Array<{ descricao: string; tipo: string; codigo: string; valor: any; vencimento: string | null; categoria?: string | null }>
  >(
    `SELECT descricao, tipo, codigo, valor, vencimento, categoria FROM financas_pessoais_codigos_pagamento
     WHERE owner_key = $1 AND pago = FALSE ORDER BY vencimento ASC NULLS LAST LIMIT 10`,
    ownerKey
  );
  if (rows.length === 0) return null;
  return rows
    .map(
      (r) =>
        `🧾 *${r.descricao}*${r.categoria ? ` [${r.categoria}]` : ''}${Number(r.valor) ? ` — ${fmtBRL(Number(r.valor))}` : ''}${r.vencimento ? ` (vence ${String(r.vencimento).split('-').reverse().join('/')})` : ''}\n${r.codigo}`
    )
    .join('\n\n');
}

/** "Paguei a internet": marca como pago o código guardado com essa descrição. */
export async function marcarCodigoPago(ownerKey: string, termo: string, valor: number, data: string): Promise<void> {
  if (!termo || termo.length < 3) return;
  await ensureLeoPremiumDiaTables();
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_codigos_pagamento SET pago = TRUE
     WHERE owner_key=$1 AND pago=FALSE AND id=(
       SELECT MIN(id) FROM financas_pessoais_codigos_pagamento
       WHERE owner_key=$1 AND pago=FALSE AND LOWER(TRIM(descricao))=LOWER(TRIM($2))
         AND valor=$3 AND vencimento=$4 HAVING COUNT(*)=1
     )`,
    ownerKey,
    termo,valor,data
  );
}

// =================================================================
// 6. BOM DIA COMPLETO + FECHAMENTO DO MÊS
// =================================================================

const cacheDia = new Map<string, string>();

/** Clima de hoje da cidade (1-2 linhas), com pesquisa real. Cache por cidade no dia. */
export async function climaDeHoje(cidade: string, hojeIso: string): Promise<string> {
  const chave = `clima|${cidade}|${hojeIso}`;
  if (cacheDia.has(chave)) return cacheDia.get(chave)!;
  // Duas tentativas: o modelo menor às vezes desiste na primeira. Só vale resposta com números.
  const tentativas = [
    {
      system:
        'Use a ferramenta de busca para achar a previsão do tempo de HOJE (fontes como Climatempo, Tempo.com, G1 ou INMET). Responda em 1 linha curta em português com: condição do céu, mínima e máxima em °C e chance de chuva. Sem fonte, sem markdown.',
      prompt: `Previsão do tempo de hoje (${hojeIso}) em ${cidade}.`,
    },
    {
      system: 'Pesquise na internet e responda em 1 linha: condição, mínima e máxima em °C e chance de chuva. Sem markdown.',
      prompt: `Qual a previsão do tempo hoje em ${cidade.replace('-', ' ')}?`,
    },
  ];
  // Se as duas falharem (limite por minuto da Groq quando várias buscas vêm seguidas), espera e tenta de novo
  tentativas.push({ ...tentativas[0], esperarAntesMs: 20000 } as any);
  let final = '';
  for (const t of tentativas as Array<{ system: string; prompt: string; esperarAntesMs?: number }>) {
    if (t.esperarAntesMs) await new Promise((r) => setTimeout(r, t.esperarAntesMs));
    const res = await generateText({
      preferred: 'groq',
      webSearch: true,
      maxTokens: 500,
      temperature: 0.2,
      timeoutMs: 40000,
      system: t.system,
      prompt: t.prompt,
    });
    const txt = (res.text || '').replace(/【[^】]*】/g, '').replace(/\*+/g, '').trim();
    const linha = txt.split('\n').map((l) => l.trim()).find((l) => /\d/.test(l) && /°|grau|m[ií]n|m[aá]x/i.test(l)) || '';
    if (linha) {
      final = linha.replace(/^[-•\s]+/, '').slice(0, 220);
      break;
    }
  }
  // Vazio não entra no cache: o próximo cliente da mesma cidade tenta de novo
  if (final) cacheDia.set(chave, final);
  return final;
}

/** 3 notícias do dia (Brasil) + 1 da região, com pesquisa real. Cache por região no dia. */
export async function noticiasDoDia(cidade: string, hojeIso: string): Promise<string[]> {
  const chave = `noticias|${cidade}|${hojeIso}`;
  if (cacheDia.has(chave)) return JSON.parse(cacheDia.get(chave)!);
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    if (tentativa > 0) await new Promise((r) => setTimeout(r, 20000)); // limite por minuto da Groq
    const linhas = await buscarNoticias(cidade, hojeIso);
    if (linhas.length > 0) {
      cacheDia.set(chave, JSON.stringify(linhas));
      return linhas;
    }
  }
  return [];
}

async function buscarNoticias(cidade: string, hojeIso: string): Promise<string[]> {
  const res = await generateText({
    preferred: 'groq',
    webSearch: true,
    maxTokens: 900,
    temperature: 0.2,
    timeoutMs: 45000,
    system: [
      'Pesquise as notícias mais importantes de HOJE.',
      'Responda com EXATAMENTE 4 linhas, cada uma começando com "- ": 3 notícias do Brasil (economia, serviços, utilidade pública) e 1 da região da cidade informada.',
      'Cada linha: manchete curta e neutra (máx. 110 caracteres) + " (fonte)". Sem opinião, sem política partidária, sem markdown.',
      'Se não encontrar notícias de hoje, responda apenas: SEM_DADOS',
    ].join('\n'),
    prompt: `Data: ${hojeIso}. Cidade/região: ${cidade}.`,
  });
  const linhas = (res.text || '')
    .replace(/【[^】]*】/g, '')
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*\d.)]+\s*/, '').replace(/\*+/g, '').trim())
    .filter((l) => l.length > 15 && !/SEM_DADOS/i.test(l))
    .slice(0, 4);
  return linhas;
}

export interface DadosBomDia {
  primeiroNome: string;
  cidade: string;
  /** false quando a cidade é a suposição padrão (o cliente ainda não informou) */
  cidadeInformada: boolean;
  hojeIso: string;
  diaSemana: string;
  compromissos: string[];
  contasHoje: Array<{ descricao: string; valor: number }>;
  contasAmanha: Array<{ descricao: string; valor: number }>;
  codigosHoje: Array<{ descricao: string; codigo: string }>;
  insights: string[];
  clima: string;
  noticias: string[];
  /** Só para quem consentiu (lib/leo-versiculo.ts) */
  versiculo?: { ref: string; texto: string } | null;
  /** Pergunta única, para quem nunca foi perguntado */
  perguntarVersiculo?: boolean;
}

export function montarMensagemBomDia(d: DadosBomDia): string {
  const blocos: string[] = [`☀️ *Bom dia, ${d.primeiroNome}!* Hoje é ${d.diaSemana}, ${d.hojeIso.split('-').reverse().join('/')}.`];
  if (d.compromissos.length > 0) blocos.push('', `📅 *Seus compromissos:*`, ...d.compromissos.map((c) => `• ${c}`));
  const contas = [
    ...d.contasHoje.map((c) => `• *HOJE:* ${c.descricao} — ${fmtBRL(c.valor)}`),
    ...d.contasAmanha.map((c) => `• Amanhã: ${c.descricao} — ${fmtBRL(c.valor)}`),
  ];
  if (contas.length > 0) blocos.push('', `🔔 *Contas:*`, ...contas);
  if (d.contasHoje.length) blocos.push('*Total de hoje: '+fmtBRL(d.contasHoje.reduce((s,c)=>s+c.valor,0))+'*');
  if (d.codigosHoje.length > 0) blocos.push(`_Os códigos para pagar chegam na próxima mensagem._`);
  if (d.insights.length > 0) blocos.push('', `💡 *Seus números:*`, ...d.insights.map((i) => `• ${i}`));
  if (d.clima) blocos.push('', `🌤️ *Tempo em ${d.cidade}:* ${d.clima}`);
  if (d.noticias.length > 0) blocos.push('', `📰 *Notícias do dia:*`, ...d.noticias.slice(0,2).map((n) => `• ${n}`));
  if (d.versiculo) blocos.push('', blocoVersiculo(d.versiculo));
  if (!d.cidadeInformada) {
    blocos.push('', `📍 _Me diga sua cidade ("Moro em Chapecó-SC") que o clima e as pesquisas saem certinhos._`);
  }
  if (!d.versiculo && d.perguntarVersiculo) blocos.push('', perguntaVersiculo());
  blocos.push('', `_Bom dia sem áudio? Mande "resumo sem áudio". Pausar: "Para de mandar resumo matinal"._`);
  return blocos.join('\n');
}

/** Insights do bolso: ontem, ritmo do mês, metas e limite diário. */
export async function calcularInsightsDia(keys: string[], hojeIso: string): Promise<string[]> {
  const mes = hojeIso.slice(0, 7);
  const ontem = new Date(Date.parse(`${hojeIso}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const [lancsMes, metas, limite, perfil, recorrencias] = await Promise.all([
    db
      .$queryRawUnsafe<Array<{ tipo: string; valor: number; categoria: string; data: string; status: string }>>(
        `SELECT tipo, valor, categoria, data, status FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND data LIKE $2
          AND escopo='pf' AND status='pago' AND data <= $3 AND COALESCE(origem,'') NOT LIKE 'transferencia%'`,
        keys,
        `${mes}%`, hojeIso
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ categoria: string; limite_mensal: number }>>(
        `SELECT categoria, limite_mensal FROM financas_pessoais_metas WHERE owner_key = ANY($1::text[])`,
        keys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ limite: any }>>(
        `SELECT limite FROM financas_pessoais_limite_diario WHERE owner_key = ANY($1::text[]) LIMIT 1`,
        keys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ renda_mensal: any; dia_pagamento: any }>>(
        `SELECT renda_mensal, dia_pagamento FROM financas_pessoais_assinaturas WHERE ('phone:' || RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8)) = ANY($1::text[]) LIMIT 1`,
        keys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ descricao: string; valor: number; dia_vencimento: number }>>(
        `SELECT descricao, valor, dia_vencimento FROM financas_pessoais_recorrencias
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa'`,
        keys
      )
      .catch(() => []),
  ]);

  const insights: string[] = [];
  let entrou = 0;
  let saiu = 0;
  let saiuPago = 0;
  let saiuOntem = 0;
  const porCat = new Map<string, number>();
  for (const l of lancsMes) {
    const v = Number(l.valor || 0);
    if (l.tipo === 'receita') entrou += v;
    else {
      saiu += v;
      if (l.status !== 'pendente') saiuPago += v;
      porCat.set(l.categoria, (porCat.get(l.categoria) || 0) + v);
      if (String(l.data) === ontem) saiuOntem += v;
    }
  }
  // Aviso antecipado: contas dos próximos dias chegam antes do salário e o saldo não cobre
  const { alertaSalarioContas } = await import('./leo-plano-semana');
  const alertaSal = alertaSalarioContas({
    hojeIso,
    diaPagamento: Number(perfil[0]?.dia_pagamento || 0),
    rendaMensal: Number(perfil[0]?.renda_mensal || 0),
    entrouMes: entrou,
    saiuPagoMes: saiuPago,
    recorrencias,
  });
  if (alertaSal) insights.push(alertaSal);
  if (saiuOntem > 0) insights.push(`Ontem você gastou *${fmtBRL(saiuOntem)}*.`);
  // Renda cadastrada abaixo de R$ 100 é erro de digitação ("1.621" gravado como 1,62): ignora
  const rendaPerfil = Number(perfil[0]?.renda_mensal || 0);
  const renda = Math.max(entrou, rendaPerfil >= 100 ? rendaPerfil : 0);
  const diaDoMes = Number(hojeIso.slice(8, 10));
  const diasNoMes = new Date(Number(hojeIso.slice(0, 4)), Number(hojeIso.slice(5, 7)), 0).getDate();
  if (renda > 0 && saiu > 0) {
    const pctGasto = Math.round((saiu / renda) * 100);
    const pctMes = Math.round((diaDoMes / diasNoMes) * 100);
    insights.push(
      pctGasto > pctMes + 10
        ? `Já foi *${pctGasto}%* da renda e o mês está em ${pctMes}%: ritmo acima do ideal, segura um pouco.`
        : `Já foi ${pctGasto}% da renda com ${pctMes}% do mês: ritmo sob controle. 👏`
    );
  }
  for (const m of metas) {
    const gasto = porCat.get(m.categoria) || 0;
    const lim = Number(m.limite_mensal || 0);
    if (lim > 0 && gasto / lim >= 0.8) {
      insights.push(`Meta de ${m.categoria}: ${fmtBRL(gasto)} de ${fmtBRL(lim)} (${Math.round((gasto / lim) * 100)}%).`);
    }
  }
  const lim = Number(limite[0]?.limite || 0);
  if (lim > 0) insights.push(`Seu limite para hoje: *${fmtBRL(lim)}*.`);
  return insights.slice(0, 4);
}

/** Fechamento do mês anterior (para o dia 1º): texto, dados do gráfico e roteiro falado. */
export async function montarFechamentoMes(keys: string[], primeiroNome: string, mesAnterior: string) {
  const [y, m] = mesAnterior.split('-').map(Number);
  const mesRetrasado = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`;
  const [atual, anterior, metas] = await Promise.all([
    db
      .$queryRawUnsafe<Array<{ tipo: string; valor: number; categoria: string; descricao: string }>>(
        `SELECT tipo, valor, categoria, descricao FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND data LIKE $2
           AND escopo='pf' AND status='pago' AND valor>0 AND COALESCE(origem,'') NOT LIKE 'transferencia%' AND categoria !~* '^transfer[êe]ncia'`,
        keys,
        `${mesAnterior}%`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ categoria: string; total: number }>>(
        `SELECT categoria, COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND data LIKE $2
           AND escopo='pf' AND status='pago' AND valor>0 AND COALESCE(origem,'') NOT LIKE 'transferencia%' AND categoria !~* '^transfer[êe]ncia' GROUP BY categoria`,
        keys,
        `${mesRetrasado}%`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ categoria: string; limite_mensal: number }>>(
        `SELECT categoria, limite_mensal FROM financas_pessoais_metas WHERE owner_key = ANY($1::text[])`,
        keys
      )
      .catch(() => []),
  ]);
  if (atual.length === 0) return null;

  let entrou = 0;
  let saiu = 0;
  const porCat = new Map<string, number>();
  let maiorGasto = { descricao: '', valor: 0 };
  for (const l of atual) {
    const v = Number(l.valor || 0);
    if (l.tipo === 'receita') entrou += v;
    else {
      saiu += v;
      porCat.set(l.categoria, (porCat.get(l.categoria) || 0) + v);
      if (v > maiorGasto.valor) maiorGasto = { descricao: String(l.descricao || l.categoria), valor: v };
    }
  }
  const antPorCat = new Map(anterior.map((a) => [a.categoria, Number(a.total || 0)]));
  const categorias = Array.from(porCat.entries()).map(([nome, valor]) => ({ nome, valor, mesAnterior: antPorCat.get(nome) }));
  const metasBatidas = metas.filter((mt) => Number(mt.limite_mensal) > 0 && (porCat.get(mt.categoria) || 0) <= Number(mt.limite_mensal));
  const metasEstouradas = metas.filter((mt) => Number(mt.limite_mensal) > 0 && (porCat.get(mt.categoria) || 0) > Number(mt.limite_mensal));
  const nomeMes = new Date(Date.UTC(y, m - 1, 15)).toLocaleString('pt-BR', { month: 'long', timeZone: 'UTC' });
  const titulo = `${nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1)} de ${y}`;
  const saldo = entrou - saiu;
  const topCat = categorias.sort((a, b) => b.valor - a.valor)[0];

  const texto = [
    `📊 *Fechamento de ${titulo}, ${primeiroNome}!*`,
    ``,
    `🟢 Entrou: *${fmtBRL(entrou)}*`,
    `🔴 Saiu: *${fmtBRL(saiu)}*`,
    `💵 Saldo: *${fmtBRL(saldo)}*`,
    maiorGasto.valor > 0 ? `\n🏷️ *Maior gasto:* ${maiorGasto.descricao} (${fmtBRL(maiorGasto.valor)})` : '',
    topCat ? `📌 *Onde mais foi dinheiro:* ${topCat.nome} (${fmtBRL(topCat.valor)})` : '',
    metasBatidas.length ? `🎯 *Metas cumpridas:* ${metasBatidas.map((x) => x.categoria).join(', ')}` : '',
    metasEstouradas.length ? `⚠️ *Metas estouradas:* ${metasEstouradas.map((x) => x.categoria).join(', ')}` : '',
    ``,
    saldo >= 0
      ? `💡 *Dica do mês:* separe ${fmtBRL(Math.round(saldo * 0.3))} (30% da sobra) logo no início do mês — o que fica na conta some.`
      : `💡 *Dica do mês:* comece por ${topCat?.nome || 'seu maior gasto'}: uma meta já ajuda — mande _"Meta de ${topCat?.nome || 'Alimentação'} ${Math.round((topCat?.valor || 500) * 0.85)}"_.`,
  ]
    .filter((l) => l !== '')
    .join('\n');

  const roteiro = [
    `Oi, ${primeiroNome}! Aqui é o Léo com o fechamento de ${nomeMes}.`,
    `Entraram ${fmtBRL(entrou)} e saíram ${fmtBRL(saiu)}, então ${saldo >= 0 ? `sobraram ${fmtBRL(saldo)}` : `faltaram ${fmtBRL(Math.abs(saldo))}`}.`,
    topCat ? `Onde mais foi dinheiro: ${topCat.nome}, com ${fmtBRL(topCat.valor)}.` : '',
    metasBatidas.length ? `Parabéns, você cumpriu a meta de ${metasBatidas.map((x) => x.categoria).join(' e ')}.` : '',
    saldo >= 0 ? `Minha dica: guarda uma parte dessa sobra logo hoje.` : `Vamos virar esse jogo neste mês? Te ajudo com uma meta.`,
    `O gráfico completo está aqui na conversa.`,
  ]
    .filter(Boolean)
    .join(' ');

  return { texto, roteiro, grafico: { titulo, entrou, saiu, categorias } };
}

// =================================================================
// AGENDA MAIS COMPLETA: RESPOSTA ÀS PERGUNTAS DO LÉO (horário / local)
// =================================================================

/** "às 15h" / "15:30" / "3 da tarde" → "15:30". '' se não achar horário. */
export function extrairHorario(texto: string): string {
  const t = texto.toLowerCase();
  const m = t.match(/\b(\d{1,2})\s*(?::|h|hs|horas?)\s*(\d{2})?\b/) || t.match(/\b[àa]s\s+(\d{1,2})\b/);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    if (/\b(da\s+tarde|da\s+noite|pm)\b/.test(t) && h < 12) h += 12;
    if (h <= 23 && min <= 59) return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  const m2 = t.match(/\b(\d{1,2})\s+da\s+(manh[aã]|tarde|noite)(?![a-zà-ÿ])/);
  if (m2) {
    let h = Number(m2[1]);
    if (m2[2] !== 'manhã' && m2[2] !== 'manha' && h < 12) h += 12;
    if (h <= 23) return `${String(h).padStart(2, '0')}:00`;
  }
  if (/\bmeio[-\s]dia\b/.test(t)) return '12:00';
  return '';
}

/**
 * Se o Léo perguntou o horário ou o local de um compromisso (até 30 min atrás), a resposta do cliente
 * completa a agenda. Retorna a resposta ao cliente, ou null se a mensagem não for essa resposta.
 */
export async function tratarComplementoAgenda(ownerKey: string, texto: string): Promise<string | null> {
  const t = texto.trim();
  if (!t || t.length > 200) return null;
  // Outro pedido (gasto, resumo, pergunta, novo lembrete) não é resposta à pergunta da agenda
  // Caso real do Emanuel: "O valor de 14,00 de hoje; tem que cancelar, não ocorreu" virou o local do corte de cabelo
  if (
    /\b(gastei|paguei|comprei|recebi|resumo|quanto|me\s+lembr|agend|meta|limite|fatura|boleto|valor|reais|cancel\w*|apag\w*|exclu\w*|desfa\w*|errad[oa]|n[aã]o\s+(ocorreu|aconteceu|teve|houve|foi))\b|\?|r\$|\b\d+,\d{2}\b/i.test(t)
  ) {
    return null;
  }
  await ensureLeoPremiumDiaTables();
  const rows = await db
    .$queryRawUnsafe<Array<{ id: string; titulo: string; data_hora_iso: string; local: string | null; observacoes: string | null; aguardando_info: string }>>(
      `SELECT id, titulo, data_hora_iso, local, observacoes, aguardando_info FROM financas_pessoais_lembretes
       WHERE owner_key = $1 AND concluido = FALSE AND aguardando_info IS NOT NULL
         AND aguardando_desde >= NOW() - INTERVAL '30 minutes'
       ORDER BY aguardando_desde DESC LIMIT 1`,
      ownerKey
    )
    .catch(() => []);
  const lb = rows[0];
  if (!lb) return null;

  if (/^(ok|okay|beleza|blz|n[aã]o|nao\s+precisa|n[aã]o\s+precisa|s[oó]\s+isso|pular|tudo\s+certo|certo|t[aá]\s+bom|show)[.!]*$/i.test(t)) {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_lembretes SET aguardando_info = NULL WHERE id = $1`, lb.id);
    return `👍 Fechado! *${lb.titulo}* está na agenda e eu te aviso 30, 15, 10 e 5 min antes.`;
  }

  if (lb.aguardando_info === 'horario') {
    const hora = extrairHorario(t);
    if (!hora) return null;
    const novaData = `${String(lb.data_hora_iso).slice(0, 10)}T${hora}`;
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_lembretes SET data_hora_iso = $1, enviado = FALSE, lembretes_enviados = NULL, aguardando_info = $2, aguardando_desde = NOW() WHERE id = $3`,
      novaData,
      lb.local ? null : 'local',
      lb.id
    );
    return [
      `🕐 Certo: *${lb.titulo}* às *${hora}* (${novaData.slice(0, 10).split('-').reverse().join('/')}).`,
      lb.local
        ? `Te aviso aqui 30, 15, 10 e 5 min antes. ⏰`
        : `📍 *E onde vai ser?* Se tiver algo pra levar ou alguém junto, me conta também. _(Se não precisar, responda "ok".)_`,
    ].join('\n');
  }

  // aguardando 'local': guarda o lugar; "levar X" / "com Fulano" vira detalhe
  const detalhe = /\b(levar|lev[ao]|com\s+[A-ZÀ-Ÿa-zà-ÿ]+|junto)\b/i.test(t);
  const local = detalhe && !/\b(rua|av\.?|avenida|bairro|n[ºo°]|centro|sala|pr[eé]dio|escrit[oó]rio|casa|loja|cl[ií]nica|hospital|empresa)\b/i.test(t) ? lb.local : t;
  const observacoes = detalhe ? [lb.observacoes, t].filter(Boolean).join(' · ').slice(0, 240) : lb.observacoes;
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_lembretes SET local = $1, observacoes = $2, aguardando_info = NULL WHERE id = $3`,
    local || null,
    observacoes || null,
    lb.id
  );
  return [
    `📍 Anotado na agenda: *${lb.titulo}*`,
    local ? `• *Onde:* ${local}` : '',
    observacoes ? `• *Detalhes:* ${observacoes}` : '',
    `⏰ Te aviso aqui 30, 15, 10 e 5 min antes.`,
  ]
    .filter(Boolean)
    .join('\n');
}

// =================================================================
// LEMBRETES DA AGENDA NA HORA CERTA (30, 15, 10 e 5 min antes)
// =================================================================

export const ESTAGIOS_LEMBRETE_AGENDA = [30, 15, 10, 5] as const;
export type EstagioLembreteAgenda = (typeof ESTAGIOS_LEMBRETE_AGENDA)[number];

/**
 * Decide qual estágio de lembrete (30, 15, 10 ou 5 min antes) deve ser enviado agora,
 * cobrindo execuções a cada 5 min sem repetir nem enviar estágios já ultrapassados.
 */
export function proximoEstagioLembreteAgenda(
  minutosRestantes: number,
  estagiosEnviadosRaw?: string | null
): EstagioLembreteAgenda | null {
  const jaEnviados = new Set(
    String(estagiosEnviadosRaw || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n))
  );

  let alvo: EstagioLembreteAgenda | null = null;
  if (minutosRestantes <= 7 && minutosRestantes >= -60) alvo = 5;
  else if (minutosRestantes <= 12 && minutosRestantes > 7) alvo = 10;
  else if (minutosRestantes <= 17 && minutosRestantes > 12) alvo = 15;
  else if (minutosRestantes <= 32 && minutosRestantes > 17) alvo = 30;

  if (!alvo || jaEnviados.has(alvo)) return null;
  return alvo;
}

export function atualizarEstagiosLembreteTexto(
  estagiosEnviadosRaw: string | null | undefined,
  estagioDisparado: EstagioLembreteAgenda
): string {
  const set = new Set(
    String(estagiosEnviadosRaw || '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => ESTAGIOS_LEMBRETE_AGENDA.includes(n as EstagioLembreteAgenda))
  );
  for (const e of ESTAGIOS_LEMBRETE_AGENDA) {
    if (e >= estagioDisparado) set.add(e);
  }
  return ESTAGIOS_LEMBRETE_AGENDA.filter((e) => set.has(e)).join(',');
}

/**
 * Envia os lembretes da agenda em 30, 15, 10 e 5 minutos antes do compromisso.
 * Recorrentes são reagendados após o último aviso (5 min).
 */
export async function dispararLembretesAgenda(
  enviar: (telefone: string, texto: string) => Promise<boolean>
): Promise<{ enviados: number }> {
  await ensureLeoPremiumDiaTables();
  const agoraBrt = new Date(Date.now() - 3 * 3600 * 1000);
  const limiteIso = new Date(agoraBrt.getTime() + 32 * 60 * 1000).toISOString().slice(0, 16);
  const pendentes = await db
    .$queryRawUnsafe<
      Array<{
        id: string;
        phone: string;
        titulo: string;
        data_hora_iso: string;
        recorrencia: string;
        local: string | null;
        observacoes: string | null;
        lembretes_enviados: string | null;
        compartilhar_com: string | null;
        cliente_phone: string | null;
      }>
    >(
      `SELECT id, phone, titulo, data_hora_iso, recorrencia, local, observacoes, lembretes_enviados, compartilhar_com, cliente_phone
       FROM financas_pessoais_lembretes
       WHERE concluido = FALSE AND enviado = FALSE AND data_hora_iso <= $1 AND COALESCE(phone, '') <> ''
       ORDER BY data_hora_iso ASC LIMIT 80`,
      limiteIso
    )
    .catch(() => []);

  let enviados = 0;
  for (const lb of pendentes) {
    const quando = Date.parse(`${String(lb.data_hora_iso).slice(0, 16)}:00Z`);
    const minutos = Math.round((quando - agoraBrt.getTime()) / 60000);

    // Passou há mais de 1 hora (servidor fora do ar, por exemplo): não manda lembrete atrasado
    if (minutos < -60) {
      if (['mensal', 'semanal', 'diaria'].includes(String(lb.recorrencia))) {
        const dt = new Date(quando);
        if (lb.recorrencia === 'mensal') dt.setUTCMonth(dt.getUTCMonth() + 1);
        else if (lb.recorrencia === 'semanal') dt.setUTCDate(dt.getUTCDate() + 7);
        else dt.setUTCDate(dt.getUTCDate() + 1);
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_lembretes SET data_hora_iso = $1, enviado = FALSE, lembretes_enviados = NULL WHERE id = $2`,
          dt.toISOString().slice(0, 16),
          lb.id
        );
      } else {
        await db.$executeRawUnsafe(`UPDATE financas_pessoais_lembretes SET enviado = TRUE WHERE id = $1`, lb.id);
      }
      continue;
    }

    const estagio = proximoEstagioLembreteAgenda(minutos, lb.lembretes_enviados);
    if (!estagio) continue;

    const horaFmt = String(lb.data_hora_iso).slice(11, 16);
    const minExibir = Math.max(1, minutos);
    const texto = [
      minutos > 1
        ? `⏰ *Lembrete (${minExibir} min):* ${lb.titulo}\nÀs *${horaFmt}* (daqui a ${minExibir} min).`
        : `⏰ *Lembrete agora:* ${lb.titulo}${horaFmt ? ` (${horaFmt})` : ''}`,
      lb.local ? `📍 ${lb.local}` : '',
      lb.observacoes ? `📝 ${lb.observacoes}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const telefone = String(lb.phone || '').replace(/\D/g, '');
    const ok = await enviar(telefone.length <= 11 ? `55${telefone}` : telefone, texto).catch(() => false);
    if (!ok) continue;

    // Agenda compartilhada (cônjuge e/ou cliente vinculado ao compromisso)
    try {
      const { telefonesAgendaCompartilhada } = await import('./leo-compartilhamento');
      const extras = await telefonesAgendaCompartilhada(telefone, lb.compartilhar_com, lb.cliente_phone);
      for (const dest of extras) {
        const prefixo =
          dest.perfil === 'cliente'
            ? `📅 *Lembrete de compromisso / visita*`
            : `👥 *Agenda compartilhada (cônjuge)*`;
        await enviar(dest.telefone, `${prefixo}\n${texto}`).catch(() => false);
      }
    } catch {
      // sem compartilhamento: segue normal
    }

    enviados++;
    const novosEstagios = atualizarEstagiosLembreteTexto(lb.lembretes_enviados, estagio);

    if (estagio === 5) {
      if (['mensal', 'semanal', 'diaria'].includes(String(lb.recorrencia))) {
        const dt = new Date(quando);
        if (lb.recorrencia === 'mensal') dt.setUTCMonth(dt.getUTCMonth() + 1);
        else if (lb.recorrencia === 'semanal') dt.setUTCDate(dt.getUTCDate() + 7);
        else dt.setUTCDate(dt.getUTCDate() + 1);
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_lembretes SET data_hora_iso = $1, enviado = FALSE, lembretes_enviados = NULL WHERE id = $2`,
          dt.toISOString().slice(0, 16),
          lb.id
        );
      } else {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_lembretes SET enviado = TRUE, lembretes_enviados = $1 WHERE id = $2`,
          novosEstagios,
          lb.id
        );
      }
    } else {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_lembretes SET lembretes_enviados = $1 WHERE id = $2`,
        novosEstagios,
        lb.id
      );
    }
  }
  return { enviados };
}

// =================================================================
// 7. ALERTA DE QUALIDADE PARA A GESTÃO
// =================================================================

/** Se o Léo respondeu sem IA 3+ vezes hoje, avisa a gestão (no máximo 1 vez por dia). */
export async function verificarQualidadeLeo(
  enviar: (telefone: string, texto: string) => Promise<boolean>
): Promise<{ alertou: boolean; semIaHoje: number }> {
  const { resumoSaudeIa } = await import('./ia-monitor');
  const { getEmailDbPool } = await import('./email-db');
  const resumo = await resumoSaudeIa();
  const pool = getEmailDbPool();
  if (!pool) return { alertou: false, semIaHoje: resumo.respostasSemIaHoje };
  const jaAlertou = await pool
    .query(
      `SELECT 1 FROM ia_eventos WHERE tipo = 'alerta_gestao'
       AND created_at >= date_trunc('day', NOW() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo' LIMIT 1`
    )
    .catch(() => ({ rows: [] as any[] }));
  if (!resumo.alerta || resumo.respostasSemIaHoje < 3 || jaAlertou.rows.length > 0) {
    return { alertou: false, semIaHoje: resumo.respostasSemIaHoje };
  }
  const gestao = String(process.env.PRIVILEGE_WHATSAPP_GESTAO || '5546999048990').replace(/\D/g, '');
  const ok = await enviar(
    gestao,
    [
      `⚠️ *Privilege Léo — atenção na IA*`,
      resumo.alerta,
      `Hoje ${resumo.respostasSemIaHoje} resposta(s) saíram sem IA.`,
      `Veja os detalhes no Monitor 24h (quadro "IA do Léo").`,
    ].join('\n')
  ).catch(() => false);
  if (ok) {
    await pool
      .query(`INSERT INTO ia_eventos (servidor, tipo, ok, erro, chaves) VALUES ('rotina', 'alerta_gestao', TRUE, $1, '{}')`, [
        resumo.alerta.slice(0, 500),
      ])
      .catch(() => {});
  }
  return { alertou: ok, semIaHoje: resumo.respostasSemIaHoje };
}
