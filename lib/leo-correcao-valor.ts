// ============================================================
// CORREÇÃO DO VALOR LOGO DEPOIS DE UM LANÇAMENTO OU BOLETO
// ============================================================
// Caso Elizabete (10/12/2026): o Léo leu um PDF como boleto de R$ 61.270.000,11. Ela respondeu
// "Erro no valor" (a IA pediu o valor, mas não guardou o pedido), depois "Não é 61.270.000,11"
// (virou OUTRO gasto de R$ 61 milhões) e "Valor errado" (caiu numa resposta de vendas).
// Agora essas frases corrigem o último lançamento/boleto dos últimos 30 minutos.

import crypto from 'crypto';
import db from './prisma';
import { parseNumeroFlexivel } from './valor-br';

const NUM = String.raw`(?:r\$\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;

function lerValor(s: string | undefined): number {
  if (!s) return 0;
  const v = parseNumeroFlexivel(s);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0;
}

export type PedidoCorrecaoValor = { novoValor: number; valorNegado: number };

/**
 * Reconhece uma reclamação/correção de valor. null = não é correção.
 * novoValor 0 = o cliente disse que está errado mas não disse o certo.
 * valorNegado = valor citado em "não é X" (para conferir se é mesmo o último lançamento).
 */
export function interpretarCorrecaoValor(texto: string): PedidoCorrecaoValor | null {
  const t = String(texto || '')
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, '');
  if (!t || t.length > 90 || /\?$/.test(t)) return null;

  // "o valor é 250" / "valor certo 250,00" / "valor correto: R$ 250"
  const mCerto = t.match(new RegExp(String.raw`^(?:o\s+)?valor\s+(?:(?:certo|correto)\s*)?(?:[eé]|:|=)?\s*(?:de\s+)?${NUM}$`));
  if (mCerto && /\b(?:certo|correto)\b|[eé]\s|:|=/.test(t)) return { novoValor: lerValor(mCerto[1]), valorNegado: 0 };

  // "não é 61.270.000,11" / "não é 61.270.000,11, é 250" / "não é esse valor"
  const mNao = t.match(new RegExp(String.raw`^n[aã]o\s+(?:[eé]|foi)\s+${NUM}(?:\s*,?\s*(?:e\s+sim|[eé]|foi)\s+${NUM})?$`));
  if (mNao) return { novoValor: lerValor(mNao[2]), valorNegado: lerValor(mNao[1]) };

  if (
    /^(?:(?:tem|teve|deu)\s+)?(?:um\s+)?erro\s+no\s+valor$/.test(t) ||
    /^(?:o\s+)?valor\s+(?:est[aá]\s+|t[aá]\s+)?(?:errado|incorreto)$/.test(t) ||
    /^(?:o\s+)?valor\s+n[aã]o\s+(?:[eé]\s+esse|est[aá]\s+certo|t[aá]\s+certo|bate)$/.test(t) ||
    /^n[aã]o\s+[eé]\s+(?:esse|este)\s+valor$/.test(t) ||
    /^valor\s+absurdo$/.test(t)
  ) {
    return { novoValor: 0, valorNegado: 0 };
  }
  return null;
}

// ---------- pendência: o Léo perguntou o valor certo e espera a resposta (15 minutos) ----------
let tabelaOk = false;
async function ensureTabela() {
  if (tabelaOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS leo_correcao_valor_pendente (
      owner_key TEXT PRIMARY KEY,
      criado_em TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  tabelaOk = true;
}

async function marcarPendente(ownerKey: string) {
  await ensureTabela();
  await db.$executeRawUnsafe(
    `INSERT INTO leo_correcao_valor_pendente (owner_key, criado_em) VALUES ($1, NOW())
     ON CONFLICT (owner_key) DO UPDATE SET criado_em = NOW()`,
    ownerKey
  );
}

async function tirarPendente(ownerKey: string): Promise<boolean> {
  await ensureTabela();
  const rows = await db.$queryRawUnsafe<Array<{ ok: number }>>(
    `DELETE FROM leo_correcao_valor_pendente WHERE owner_key = $1 AND criado_em >= NOW() - INTERVAL '15 minutes' RETURNING 1 AS ok`,
    ownerKey
  );
  await db.$executeRawUnsafe(`DELETE FROM leo_correcao_valor_pendente WHERE owner_key = $1`, ownerKey).catch(() => {});
  return Boolean(rows[0]);
}

type Alvo =
  | { tipo: 'lancamento'; id: string; descricao: string; valor: number }
  | { tipo: 'boleto'; id: string; descricao: string; valor: number; vencimento: string | null; categoria: string | null; forma: string };

/** Último lançamento ou boleto guardado nos últimos 30 minutos (o mais recente dos dois). */
async function buscarAlvo(ownerKey: string): Promise<Alvo | null> {
  const lanc = await db
    .$queryRawUnsafe<Array<{ id: string; descricao: string; valor: any; created_at: Date }>>(
      `SELECT id, descricao, valor, created_at FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND created_at >= NOW() - INTERVAL '30 minutes'
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey
    )
    .catch(() => []);
  const bol = await db
    .$queryRawUnsafe<Array<{ id: string; descricao: string; valor: any; vencimento: string | null; categoria: string | null; tipo: string; created_at: Date }>>(
      `SELECT id, descricao, valor, vencimento, categoria, tipo, created_at FROM financas_pessoais_codigos_pagamento
       WHERE owner_key = $1 AND pago = FALSE AND created_at >= NOW() - INTERVAL '30 minutes'
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey
    )
    .catch(() => []);
  const l = lanc[0];
  const b = bol[0];
  // O boleto também gera um lançamento no mesmo instante: só vale como "boleto" se for o mais recente
  if (b && (!l || new Date(b.created_at).getTime() >= new Date(l.created_at).getTime() - 5000)) {
    return {
      tipo: 'boleto',
      id: b.id,
      descricao: String(b.descricao || 'Boleto'),
      valor: Number(b.valor || 0),
      vencimento: b.vencimento,
      categoria: b.categoria,
      forma: b.tipo === 'pix' ? 'PIX' : 'Boleto',
    };
  }
  if (l) return { tipo: 'lancamento', id: l.id, descricao: String(l.descricao || ''), valor: Number(l.valor || 0) };
  return null;
}

async function aplicarNovoValor(p: {
  ownerKey: string;
  cleanPhone: string;
  alvo: Alvo;
  novoValor: number;
  fmtBRL: (n: number) => string;
}): Promise<string> {
  const { alvo, novoValor } = p;
  if (alvo.tipo === 'lancamento') {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_lancamentos SET valor = $1 WHERE id = $2`, novoValor, alvo.id);
  } else {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_codigos_pagamento SET valor = $1 WHERE id = $2`, novoValor, alvo.id);
    // Lançamento que o boleto gerou (mesma descrição, últimos 30 min); se o valor era suspeito e nada foi lançado, lança agora
    const upd = await db
      .$queryRawUnsafe<Array<{ id: string }>>(
        `UPDATE financas_pessoais_lancamentos SET valor = $1
         WHERE id = (
           SELECT id FROM financas_pessoais_lancamentos
           WHERE owner_key = $2 AND origem = 'boleto_whatsapp' AND LOWER(descricao) = LOWER($3)
             AND created_at >= NOW() - INTERVAL '30 minutes'
           ORDER BY created_at DESC LIMIT 1
         ) RETURNING id`,
        novoValor,
        p.ownerKey,
        alvo.descricao.slice(0, 140)
      )
      .catch(() => []);
    if (!upd[0]) {
      const { hojeBrasilia } = await import('./nfse/dps');
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', $4, $5, $6, $7, $8, 'pendente', 'boleto_whatsapp', NOW())`,
        crypto.randomUUID(),
        p.ownerKey,
        p.cleanPhone || '',
        novoValor,
        alvo.categoria || 'Contas Fixas',
        alvo.forma,
        alvo.descricao.slice(0, 140),
        alvo.vencimento || hojeBrasilia()
      );
    }
  }
  return [
    `✏️ *Valor corrigido!*`,
    `• *${alvo.descricao}*`,
    `• *De:* ${p.fmtBRL(alvo.valor)} → *Para:* ${p.fmtBRL(novoValor)}`,
  ].join('\n');
}

/**
 * Trata "erro no valor", "valor errado", "não é X", "o valor é Y" e, depois da pergunta, o valor sozinho.
 * Retorna a resposta a mandar, ou null se a mensagem não for sobre isso.
 */
export async function tratarCorrecaoValor(p: {
  ownerKey: string;
  cleanPhone: string;
  texto: string;
  fmtBRL: (n: number) => string;
}): Promise<string | null> {
  const pedido = interpretarCorrecaoValor(p.texto);

  if (!pedido) {
    // Resposta à pergunta "qual o valor certo?": só um valor
    const m = String(p.texto || '').trim().match(new RegExp(String.raw`^${NUM}\s*(?:reais)?[.!]?$`, 'i'));
    if (!m) return null;
    if (!(await tirarPendente(p.ownerKey).catch(() => false))) return null;
    const alvo = await buscarAlvo(p.ownerKey);
    const novo = lerValor(m[1]);
    if (!alvo || !novo) return null;
    return aplicarNovoValor({ ...p, alvo, novoValor: novo });
  }

  const alvo = await buscarAlvo(p.ownerKey);
  if (!alvo) return null;
  // "não é 50" quando o último lançamento não é de 50: não é sobre ele
  if (pedido.valorNegado && Math.abs(pedido.valorNegado - alvo.valor) >= 0.01) return null;

  if (pedido.novoValor > 0) {
    await tirarPendente(p.ownerKey).catch(() => false);
    return aplicarNovoValor({ ...p, alvo, novoValor: pedido.novoValor });
  }

  await marcarPendente(p.ownerKey);
  return [
    `🤔 Entendi, o valor de *${alvo.descricao}* (${p.fmtBRL(alvo.valor)}) está errado.`,
    `Qual é o valor certo? Pode mandar só o número, ex.: _250,00_`,
  ].join('\n');
}
