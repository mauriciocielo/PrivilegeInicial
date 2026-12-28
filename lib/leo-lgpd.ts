// ============================================================
// PRIVILEGE LÉO — TERMO DE USO E PRIVACIDADE (LGPD) COM ACEITE OBRIGATÓRIO
// ============================================================
// O cliente precisa aceitar a versão vigente do termo antes de o Léo tratar os dados dele
// (gastos, áudios, fotos, agenda). O aceite fica registrado com versão, data, canal, IP e
// navegador (web) para comprovação. Ao mudar o termo, troque VERSAO_TERMO_LEO: todos aceitam de novo.

import crypto from 'crypto';
import db from './prisma';
import { VERSAO_TERMO_LEO } from './leo-termo-versao';
import { garantirColunaModulo, SO_ASSINATURA_LEO } from './assinatura-modulo';

export { VERSAO_TERMO_LEO };

export function urlTermoLeo(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');
  return `${base}/financas-pessoais/termos`;
}

let tabelaOk = false;
export async function ensureAceitesLgpdTable() {
  if (tabelaOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_aceites (
      id TEXT PRIMARY KEY,
      assinatura_id TEXT,
      user_id TEXT,
      phone TEXT,
      versao TEXT NOT NULL,
      canal TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      texto_resposta TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS termo_versao_aceita TEXT`);
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS termo_aceito_em TIMESTAMP`);
  await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS termo_pedido_em TIMESTAMP`);
  tabelaOk = true;
}

const sufixo8 = (p: string) => String(p || '').replace(/\D/g, '').slice(-8);

/** "Aceito", "Li e aceito", "Concordo"... (também "aceito o termo"). */
export function ehRespostaDeAceite(texto: string): boolean {
  return /^\s*(sim[,\s]+)?(eu\s+)?(li\s+e\s+)?(aceito|concordo|de\s+acordo|aceite|t[oô]\s+de\s+acordo)(\s+(o|os|com\s+o|com\s+os)\s+(termo|termos)(\s+de\s+uso)?)?(\s+e\s+(a\s+)?pol[ií]tica(\s+de\s+privacidade)?)?\s*[.!👍✅]*\s*$/i.test(
    texto
  );
}

export function pedeTermoOuPrivacidade(texto: string): boolean {
  return /\b(termo|termos|privacidade|lgpd|pol[ií]tica\s+de\s+privacidade|meus\s+dados|seus\s+dados)\b/i.test(texto);
}

interface AssinaturaTermo {
  id: string;
  user_id: string | null;
  nome: string;
  phone: string | null;
  termo_versao_aceita: string | null;
  termo_pedido_em: Date | null;
  onboarding_etapa: number;
}

async function assinaturaPorTelefone(cleanPhone: string): Promise<AssinaturaTermo | null> {
  const suf = sufixo8(cleanPhone);
  if (suf.length !== 8) return null;
  const { telefoneConfereComAssinaturaPf } = await import('./financas-pessoais-aprendizado');
  if (!(await telefoneConfereComAssinaturaPf(cleanPhone))) throw new Error('Telefone não verificável');
  await ensureAceitesLgpdTable();
  await garantirColunaModulo();
  // Dono de clínica não é assinante do Léo: não recebe o pedido de aceite do termo do Léo
  const rows = await db.$queryRawUnsafe<AssinaturaTermo[]>(
    `SELECT id, user_id, nome, phone, termo_versao_aceita, termo_pedido_em, COALESCE(onboarding_etapa, 0)::int AS onboarding_etapa
     FROM financas_pessoais_assinaturas
     WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 AND ${SO_ASSINATURA_LEO}
     ORDER BY updated_at DESC LIMIT 1`,
    suf
  );
  return rows[0] || null;
}

/** O cliente (pelo WhatsApp) já aceitou a versão vigente? Quem não é assinante do Léo retorna true. */
export async function termoAceitoPorTelefone(cleanPhone: string): Promise<boolean> {
  try {
    const a = await assinaturaPorTelefone(cleanPhone);
    return !a || a.termo_versao_aceita === VERSAO_TERMO_LEO;
  } catch {
    return false;
  }
}

export async function termoAceitoPorUsuario(userId: string): Promise<{ assinante: boolean; aceito: boolean }> {
  await ensureAceitesLgpdTable();
  await garantirColunaModulo();
  const rows = await db.$queryRawUnsafe<Array<{ termo_versao_aceita: string | null }>>(
    `SELECT termo_versao_aceita FROM financas_pessoais_assinaturas WHERE user_id = $1 AND ${SO_ASSINATURA_LEO} ORDER BY updated_at DESC LIMIT 1`,
    userId
  );
  if (!rows[0]) return { assinante: false, aceito: true };
  return { assinante: true, aceito: rows[0].termo_versao_aceita === VERSAO_TERMO_LEO };
}

/** Grava o aceite (histórico + versão na assinatura). */
export async function registrarAceiteTermo(p: {
  canal: 'whatsapp' | 'web' | 'cadastro_web' | 'painel_admin';
  userId?: string | null;
  phone?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  textoResposta?: string | null;
}): Promise<boolean> {
  await ensureAceitesLgpdTable();
  let assinatura: { id: string; user_id: string | null; phone: string | null } | undefined;
  if (p.userId) {
    const r = await db.$queryRawUnsafe<Array<{ id: string; user_id: string | null; phone: string | null }>>(
      `SELECT id, user_id, phone FROM financas_pessoais_assinaturas WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 1`,
      p.userId
    );
    assinatura = r[0];
  }
  if (!assinatura && p.phone) {
    const a = await assinaturaPorTelefone(p.phone);
    if (a) assinatura = { id: a.id, user_id: a.user_id, phone: a.phone };
  }
  if (!assinatura) return false;

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_aceites (id, assinatura_id, user_id, phone, versao, canal, ip, user_agent, texto_resposta, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
    crypto.randomUUID(),
    assinatura.id,
    assinatura.user_id || p.userId || null,
    String(p.phone || assinatura.phone || '').replace(/\D/g, '') || null,
    VERSAO_TERMO_LEO,
    p.canal,
    p.ip ? String(p.ip).slice(0, 80) : null,
    p.userAgent ? String(p.userAgent).slice(0, 300) : null,
    p.textoResposta ? String(p.textoResposta).slice(0, 200) : null
  );
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas SET termo_versao_aceita = $1, termo_aceito_em = NOW(), updated_at = NOW() WHERE id = $2`,
    VERSAO_TERMO_LEO,
    assinatura.id
  );
  return true;
}

export function mensagemPedidoAceite(primeiroNome: string): string {
  return [
    `🔐 *${primeiroNome}, antes de começarmos: sua privacidade.*`,
    ``,
    `Para eu cuidar das suas finanças pelo WhatsApp, eu guardo seus gastos, contas e compromissos, transcrevo seus áudios e leio fotos e PDFs que você me manda. Para isso uso serviços de inteligência artificial e de voz, alguns com servidores fora do Brasil. Seus dados *nunca* são vendidos nem usados para propaganda, e você pode pedir para ver, corrigir ou apagar tudo quando quiser.`,
    ``,
    `📄 *Termo de Uso e Política de Privacidade:* ${urlTermoLeo()}`,
    ``,
    `👉 Para continuar, responda *ACEITO*.`,
  ].join('\n');
}

/**
 * Trava LGPD no WhatsApp: enquanto o assinante do Léo não aceitar a versão vigente do termo,
 * nada dele é processado. Retorna true quando a mensagem foi tratada aqui (aceite, pedido do termo
 * ou bloqueio); false quando o cliente já aceitou ou não é assinante (segue o fluxo normal).
 */
export async function tratarTravaLgpdWhatsApp(p: {
  cleanPhone: string;
  texto: string;
  enviar: (texto: string) => Promise<any>;
}): Promise<boolean> {
  let a: AssinaturaTermo | null;
  try {
    a = await assinaturaPorTelefone(p.cleanPhone);
  } catch {
    return true;
  }
  if (!a) return false;
  const primeiroNome = String(a.nome || '').trim().split(/\s+/)[0] || 'Cliente';

  if (a.termo_versao_aceita === VERSAO_TERMO_LEO) {
    // Já aceitou: "termo"/"privacidade"/"meus dados" mostra o link e os direitos dele
    if (pedeTermoOuPrivacidade(p.texto) && p.texto.length <= 80) {
      await p.enviar(
        [
          `🔐 *Seus dados e seus direitos (LGPD)*`,
          `📄 Termo de Uso e Política de Privacidade: ${urlTermoLeo()}`,
          `Você pode pedir a qualquer momento para *ver, corrigir, levar (portabilidade) ou apagar* seus dados: no painel, aba *Perfil*, ou pelo e-mail contato@privilegecontabilidade.cnt.br.`,
          `🗑️ Para apagar tudo por aqui mesmo, mande *"apagar meus dados"*.`,
        ].join('\n')
      );
      return true;
    }
    return false;
  }

  if (ehRespostaDeAceite(p.texto)) {
    await registrarAceiteTermo({ canal: 'whatsapp', phone: p.cleanPhone, textoResposta: p.texto });
    const { perguntaOnboardingCompletaPf } = await import('./financas-pessoais-parametrizacao');
    await p.enviar(
      [
        `✅ *Obrigado, ${primeiroNome}! Aceite registrado.* Seus dados ficam protegidos e só servem para te ajudar.`,
        a.onboarding_etapa >= 1 && a.onboarding_etapa <= 3
          ? `\n${perguntaOnboardingCompletaPf()}`
          : `\nPode me mandar seus gastos por texto, áudio ou foto. 🚀`,
      ].join('\n')
    );
    return true;
  }

  // Não aceitou ainda: pede o aceite (lembrete curto se já pediu há pouco)
  const pediuRecente = a.termo_pedido_em && Date.now() - new Date(a.termo_pedido_em).getTime() < 10 * 60 * 1000;
  await p.enviar(
    pediuRecente
      ? `🔐 Para eu poder te ajudar, preciso só do seu aceite do termo: ${urlTermoLeo()}\nResponda *ACEITO* para continuar.`
      : mensagemPedidoAceite(primeiroNome)
  );
  await db.$executeRawUnsafe(`UPDATE financas_pessoais_assinaturas SET termo_pedido_em = NOW() WHERE id = $1`, a.id);
  return true;
}
