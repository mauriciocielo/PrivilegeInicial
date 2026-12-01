// ============================================================
// MOTOR DE CONVERSA INTELIGENTE & APRENDIZADO CONTÍNUO — PRIVILEGE LÉO
// ============================================================
// Garante que, para clientes do Privilege Léo (PF & MEI), quando uma mensagem
// não corresponder a um comando fixo nem a um lançamento direto:
//   1. A IA (sempre Groq) NUNCA joga para a equipe humana à toa;
//   2. Responde tentando entender e ajudar com base no bolso real do cliente;
//   3. Aprende continuamente gravando a nova intenção/lição em
//      `financas_pessoais_aprendizados` e reutilizando os aprendizados futuros.

import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import { carregarContextoBolsoReal } from './financas-pessoais-concierge';

let tabelaAprendizadoGarantida = false;

export async function ensureAprendizadoPfTable() {
  if (tabelaAprendizadoGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_aprendizados (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      mensagem_cliente TEXT NOT NULL,
      resposta_ia TEXT NOT NULL,
      intencao_detectada TEXT NOT NULL DEFAULT 'conversa_geral',
      licao_aprendida TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_aprendizados_owner_dt ON financas_pessoais_aprendizados(owner_key, created_at DESC)`
  );
  tabelaAprendizadoGarantida = true;
}

/** Retorna true apenas se o cliente pediu explicitamente falar com uma pessoa/atendente humano. */
export function clientePediuHumanoExplicitamente(texto: string): boolean {
  const lower = texto.trim().toLowerCase();
  return /\b(falar\s+com\s+(um\s+)?(humano|atendente|pessoa|algu[eé]m|consultor|marcos|equipe)|chama\s+(um\s+)?(atendente|humano|algu[eé]m)|quero\s+atendimento\s+humano|suporte\s+humano)\b/i.test(
    lower
  );
}

/** Verifica se o telefone pertence a um cliente/assinante ativo ou em trial do Privilege Léo (PF). */
export async function ehClientePrivilegeLeo(cleanPhone: string): Promise<boolean> {
  const sufixo = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (sufixo.length !== 8) return false;
  try {
    const rows = await db.$queryRawUnsafe<Array<{ ok: number }>>(
      `SELECT 1 AS ok FROM financas_pessoais_assinaturas
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
       LIMIT 1`,
      sufixo
    );
    if (rows[0]) return true;

    const lancs = await db.$queryRawUnsafe<Array<{ ok: number }>>(
      `SELECT 1 AS ok FROM financas_pessoais_lancamentos
       WHERE owner_key = $1
       LIMIT 1`,
      `phone:${sufixo}`
    );
    return Boolean(lancs[0]);
  } catch {
    return false;
  }
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

export function extrairAprendizadoDaResposta(raw: string): {
  respostaLimpa: string;
  intencao: string;
  licao: string;
} {
  const m = raw.match(/<<<APRENDIZADO>>>([\s\S]*?)<<<FIM>>>/);
  const respostaLimpa = raw.replace(/<<<APRENDIZADO>>>[\s\S]*?<<<FIM>>>/g, '').trim();
  let intencao = 'conversa_geral';
  let licao = '';
  if (m?.[1]) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (typeof parsed.intencao === 'string' && parsed.intencao.trim()) {
        intencao = parsed.intencao.trim().slice(0, 60);
      }
      if (typeof parsed.licao === 'string' && parsed.licao.trim()) {
        licao = parsed.licao.trim().slice(0, 240);
      }
    } catch {
      /* mantém padrão */
    }
  }
  return { respostaLimpa, intencao, licao };
}

/**
 * Responde qualquer mensagem aberta de um cliente do Privilege Léo usando Groq,
 * tentando sempre entender, ajudar e registrar um aprendizado contínuo no banco.
 */
export async function responderComAprendizadoContinuoPf(params: {
  ownerKey: string;
  ownerKeys: string[];
  cleanPhone: string;
  mensagem: string;
}): Promise<string> {
  await ensureAprendizadoPfTable();

  const [bolso, aprendizadosRecentes] = await Promise.all([
    carregarContextoBolsoReal(params.ownerKeys),
    db
      .$queryRawUnsafe<Array<{ intencao_detectada: string; licao_aprendida: string }>>(
        `SELECT intencao_detectada, licao_aprendida
         FROM financas_pessoais_aprendizados
         WHERE owner_key = $1 AND licao_aprendida <> ''
         ORDER BY created_at DESC LIMIT 8`,
        params.ownerKey
      )
      .catch(() => []),
  ]);

  const memoriaAprendizados =
    aprendizadosRecentes.length > 0
      ? aprendizadosRecentes
          .map((a) => `- [${a.intencao_detectada}] ${a.licao_aprendida}`)
          .join('\n')
      : 'Nenhum aprendizado anterior ainda.';

  const system = [
    'Você é o Léo, assistente financeiro, fiscal e concierge pessoal do Privilege Léo no WhatsApp.',
    'REGRA DE OURO: NUNCA diga "vou chamar alguém da equipe" a menos que o cliente peça explicitamente para falar com um humano.',
    'Sempre tente entender o que o cliente precisa, ajude de forma prática e calorosa em português do Brasil (curto e fácil de ler no WhatsApp).',
    'Se a mensagem estiver incompleta ou ambígua, responda de forma útil e faça 1 pergunta curta oferecendo caminhos claros (ex.: lançar um gasto/conta a pagar, montar uma viagem/pesquisa, consultar resumo/IRPF/MEI ou conferir se um boleto/Pix é golpe).',
    'Ao final da resposta, OBRIGATORIAMENTE inclua um bloco JSON que será removido antes de enviar ao cliente, registrando o que você aprendeu sobre o cliente ou sobre esse tipo de pedido para melhorar sempre:',
    '<<<APRENDIZADO>>>{"intencao":"nome_curto_da_intencao","licao":"O que aprendi sobre este cliente ou pedido para atender melhor nas proximas vezes"}<<<FIM>>>',
  ].join('\n');

  const prompt = [
    `MENSAGEM DO CLIENTE: "${params.mensagem}"`,
    ``,
    `CONTEXTO FINANCEIRO REAL DO CLIENTE (${bolso.mesAtual}):`,
    `- Entrou no mês: ${fmtBRL(bolso.entrouMes)} | Já pago: ${fmtBRL(bolso.saiuPagoMes)}`,
    `- Contas a pagar neste mês: ${fmtBRL(bolso.aPagarMes)} | Próximo mês: ${fmtBRL(bolso.aPagarProximoMes)}`,
    `- Sobra livre estimada: ${fmtBRL(bolso.sobraEstimadaMes)}`,
    ``,
    `APRENDIZADOS ANTERIORES COM ESTE CLIENTE:`,
    memoriaAprendizados,
  ].join('\n');

  const res = await generateText({
    preferred: 'groq',
    system,
    prompt,
    maxTokens: 700,
    temperature: 0.45,
    timeoutMs: 18000,
  });

  const bruto = (res.text || '').trim();
  const { respostaLimpa, intencao, licao } = extrairAprendizadoDaResposta(bruto);

  const respostaFinal =
    respostaLimpa ||
    [
      `😊 Quero te ajudar direitinho com isso! Me conta só um pouco mais do que você precisa agora:`,
      `• 💰 *Lançar um gasto/receita ou conta a pagar*`,
      `• 📊 *Ver seu resumo, contas fixas, Pasta IRPF ou MEI*`,
      `• 🧭 *Pesquisar uma viagem, hotel barato, preço ou simulação*`,
      `• 🛡️ *Conferir se um boleto ou Pix é seguro*`,
      ``,
      `_Pode responder do seu jeito por texto ou áudio que eu já resolvo pra você!_`,
    ].join('\n');

  await db
    .$executeRawUnsafe(
      `INSERT INTO financas_pessoais_aprendizados
        (id, owner_key, phone, mensagem_cliente, resposta_ia, intencao_detectada, licao_aprendida, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      params.cleanPhone,
      params.mensagem.slice(0, 500),
      respostaFinal.slice(0, 1500),
      intencao,
      licao || `Cliente perguntou: "${params.mensagem.slice(0, 120)}"`
    )
    .catch(() => {});

  return respostaFinal;
}
