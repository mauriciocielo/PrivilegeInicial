// ============================================================
// VALOR SOLTO NO WHATSAPP ("8.173,00", "R$ 50", "1.200")
// ============================================================
// Um número sozinho não diz se é gasto, entrada ou a renda do mês. Antes o Léo anotava como gasto
// sem descrição em "Outros". Agora pergunta o que é e usa a resposta seguinte para lançar certo.
// (No cadastro, na pergunta da renda, o valor solto continua sendo a renda: ver parametrização.)

import db from './prisma';
import { parseNumeroFlexivel } from './valor-br';

/** Valor da mensagem quando ela é SÓ um valor; 0 se tiver mais coisa. */
export function valorSoltoDaMensagem(texto: string): number {
  const t = String(texto || '').trim();
  const m = t.match(/^(?:r\$\s*)?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(mil|k|reais|real|conto?s?)?\s*[.!]?$/i);
  if (!m) return 0;
  let v = parseNumeroFlexivel(m[1]);
  if (m[2] && /^(mil|k)$/i.test(m[2])) v *= 1000;
  return Math.round(v * 100) / 100;
}

/** 1 a 10 inteiro é resposta de menu (categoria, nota), não valor para perguntar. */
export function ehNumeroDeMenu(texto: string): boolean {
  return /^\s*(?:10|[1-9])\s*$/.test(String(texto || ''));
}

export function perguntaValorSolto(valorFmt: string): string {
  return [
    `💬 Recebi *${valorFmt}*. O que é esse valor?`,
    `1️⃣ Gasto · 2️⃣ Entrada (recebi) · 3️⃣ Minha renda mensal`,
    `_Ou me diga do seu jeito, ex.: "mercado", "recebi do cliente" ou "salário dia 30"._`,
  ].join('\n');
}

/**
 * Transforma a resposta à pergunta em uma frase que o Léo já sabe lançar.
 * "1" → "gastei 8173", "2" → "recebi 8173", "3" / "salário dia 30" → "meu salário é 8173 ...",
 * "mercado" → "gastei 8173 mercado", "recebi do cliente" → "recebi 8173 do cliente". null = não é resposta.
 */
export function fraseDaRespostaValorSolto(resposta: string, valor: number): string | null {
  const r = String(resposta || '').trim();
  const v = String(valor).replace('.', ',');
  if (!r || r.length > 80 || /\?$/.test(r)) return null;
  if (/^1\s*[-–.)]?\s*(gasto)?$/i.test(r) || /^gasto$/i.test(r)) return `gastei ${v}`;
  if (/^2\s*[-–.)]?\s*(entrada)?$/i.test(r) || /^(entrada|receita|recebi)$/i.test(r)) return `recebi ${v}`;
  const diaRenda = r.match(/(?<![a-zà-ÿ])dia\s+(\d{1,2})/i);
  if (/^3\s*[-–.)]?/.test(r) || /(?<![a-zà-ÿ])(minha\s+)?(renda|sal[aá]rio|pr[oó]-?labore)(?![a-zà-ÿ])/i.test(r)) {
    return `meu salário é ${v}${diaRenda ? ` dia ${diaRenda[1]}` : ''}`;
  }
  // Outro número sozinho não é resposta (o cliente mandou outro valor)
  if (/^\s*(?:r\$\s*)?[\d.,]+\s*$/.test(r)) return null;
  const temVerboEntrada = /(?<![a-zà-ÿ])(recebi|recebido|ganhei|entrou|entrada|vendi|venda|me\s+pagou|me\s+pagaram)(?![a-zà-ÿ])/i.test(r);
  const semVerbo = r.replace(/^(?:eu\s+)?(?:gastei|paguei|comprei|recebi|ganhei)\s+/i, '');
  return temVerboEntrada ? `recebi ${v} ${semVerbo.replace(/^(?:recebi|ganhei|entrou)\s*/i, '')}`.trim() : `gastei ${v} ${semVerbo}`.trim();
}

// ---------- pendência (o valor fica guardado 15 minutos esperando a resposta) ----------
let tabelaOk = false;
async function ensureTabela() {
  if (tabelaOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS leo_valor_pendente (
      owner_key TEXT PRIMARY KEY,
      valor DOUBLE PRECISION NOT NULL,
      criado_em TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  tabelaOk = true;
}

export async function guardarValorPendente(ownerKey: string, valor: number): Promise<void> {
  await ensureTabela();
  await db.$executeRawUnsafe(
    `INSERT INTO leo_valor_pendente (owner_key, valor, criado_em) VALUES ($1, $2, NOW())
     ON CONFLICT (owner_key) DO UPDATE SET valor = EXCLUDED.valor, criado_em = NOW()`,
    ownerKey,
    valor
  );
}

/** Lê e apaga a pendência (só vale por 15 minutos). */
export async function tirarValorPendente(ownerKey: string): Promise<number> {
  await ensureTabela();
  const rows = await db.$queryRawUnsafe<Array<{ valor: number }>>(
    `DELETE FROM leo_valor_pendente WHERE owner_key = $1 AND criado_em >= NOW() - INTERVAL '15 minutes' RETURNING valor`,
    ownerKey
  );
  await db.$executeRawUnsafe(`DELETE FROM leo_valor_pendente WHERE owner_key = $1`, ownerKey).catch(() => {});
  return Number(rows[0]?.valor || 0);
}

export async function temValorPendente(ownerKey: string): Promise<boolean> {
  await ensureTabela();
  const rows = await db.$queryRawUnsafe<Array<{ ok: number }>>(
    `SELECT 1 AS ok FROM leo_valor_pendente WHERE owner_key = $1 AND criado_em >= NOW() - INTERVAL '15 minutes'`,
    ownerKey
  );
  return Boolean(rows[0]);
}
