// ============================================================
// PRIVILEGE LÉO — RECURSOS PREMIUM
// ============================================================
// 1. Bom dia do Léo em áudio (roteiro curto falado, junto com o resumo matinal)
// 2. Contador por trás da IA (revisão do IRPF pela equipe + DAS do MEI)
// 3. Caçador de economia com pesquisa real de planos mais baratos
// 4. Modo viagem (gastos agrupados por viagem, com orçamento)
// 5. Fatura do cartão por PDF ou foto direto no WhatsApp

import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import {
  classificarCategoriaFatura,
  dataLancamentoItemFatura,
  descricaoItemFatura,
  diffDiasFatura,
  extrairItensFatura,
  extrairTextoPdfServidor,
  extrairVencimentoFatura,
  transcreverFotoFatura,
  type ItemFaturaBruto,
} from './financas-pessoais-fatura';
import { extrairTransacoesPdfComIA } from './financas-pessoais-extrato';
import { avaliarDespesaDedutivelIrpf } from './financas-pessoais-irpf';
import { parseTextoExtratoPdfPf } from './financas-pessoais-wealth';
import { extrairCodigoPagamento } from './leo-premium-dia';
import { adicionarDiasUteis, descreverPrazo } from './sla';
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

const NUM = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';

let tabelasGarantidas = false;

export async function ensurePremiumPlusTables() {
  if (tabelasGarantidas) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_viagens (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      destino TEXT NOT NULL,
      orcamento NUMERIC(12,2) NOT NULL DEFAULT 0,
      inicio TEXT NOT NULL,
      fim TEXT,
      ativa BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_viagens_owner ON financas_pessoais_viagens(owner_key, ativa)`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS viagem_id TEXT`
  );
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_fatura_pendente (
      owner_key TEXT PRIMARY KEY,
      itens_json TEXT NOT NULL,
      cartao_nome TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_pedidos_contador (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL,
      resumo TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'novo',
      notificado BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  // Fila do contador: prazo prometido (SLA), observação da equipe e conclusão avisada ao cliente
  for (const col of [
    'prazo_em TIMESTAMP',
    "observacao TEXT NOT NULL DEFAULT ''",
    'atualizado_em TIMESTAMP',
    'concluido_em TIMESTAMP',
    'responsavel TEXT',
    'cliente_avisado BOOLEAN NOT NULL DEFAULT FALSE',
    'atraso_avisado BOOLEAN NOT NULL DEFAULT FALSE',
  ]) {
    await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_pedidos_contador ADD COLUMN IF NOT EXISTS ${col}`);
  }
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS resumo_matinal_audio BOOLEAN DEFAULT TRUE`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS ultimo_aviso_das_data TEXT`
  );
  tabelasGarantidas = true;
}

/** Número do escritório contábil que recebe os pedidos (mesmo dos avisos de certificado). */
function numeroEquipeContabil(): string {
  return String(process.env.PRIVILEGE_WHATSAPP_CONTABIL || '554630351018').replace(/\D/g, '');
}

async function avisarEquipeContabil(texto: string): Promise<boolean> {
  try {
    const { encontrarSessaoAdminPorNumero } = await import('./nfse/enviar-whatsapp-nfse');
    const { sendBaileysLiveMessage } = await import('./baileys-manager');
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) return false;
    const res = await sendBaileysLiveMessage(numeroEquipeContabil(), texto, undefined, ownerId);
    return Boolean(res?.sent);
  } catch (err) {
    console.warn('[Léo] Falha ao avisar a equipe contábil:', err);
    return false;
  }
}

async function dadosAssinante(cleanPhone: string): Promise<{ nome: string; email: string; emprego: string } | null> {
  const suf = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (suf.length !== 8) return null;
  const rows = await db
    .$queryRawUnsafe<Array<{ nome: string; email: string; emprego_cargo: string | null }>>(
      `SELECT nome, email, emprego_cargo FROM financas_pessoais_assinaturas
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
       ORDER BY updated_at DESC LIMIT 1`,
      suf
    )
    .catch(() => []);
  if (!rows[0]) return null;
  return { nome: String(rows[0].nome || ''), email: String(rows[0].email || ''), emprego: String(rows[0].emprego_cargo || '') };
}

// =================================================================
// 1. BOM DIA DO LÉO EM ÁUDIO
// =================================================================

/** Há um motor de voz masculina configurado? (sem ele, o Léo sairia com a voz feminina padrão do Google) */
export function temVozDoLeoConfigurada(): boolean {
  // Confere o formato da chave, não só o tamanho: um texto de exemplo ("COLE_SUA_CHAVE...") não é chave
  const env = (k: string) => String(process.env[k] || '').trim().replace(/^["']+|["']+$/g, '');
  return (
    ['ELEVENLABS_API_KEY', 'ELEVEN_LABS_API_KEY', 'ELEVENLABS_KEY', 'ELEVEN_API_KEY', 'ELEVENLABS_TOKEN', 'XI_API_KEY'].some(
      (k) => env(k).length > 20
    ) ||
    /^sk-(?!ant-)/.test(env('OPENAI_API_KEY')) ||
    ['GEMINI_API_KEY', 'GOOGLE_AI_API_KEY', 'NEXT_PUBLIC_GEMINI_API_KEY'].some((k) => /^AIza/.test(env(k)))
  );
}

/** Roteiro falado (~30 s) do bom dia: só o essencial, em frases curtas. */
export function montarRoteiroAudioMatinal(p: {
  primeiroNome: string;
  saldoMes: number;
  saiuMes: number;
  contasHoje: Array<{ descricao: string; valor: number }>;
  contasAmanha: number;
  compromissosHoje: string[];
  limiteDiario?: number;
  /** "Parcialmente nublado, mínima de 18 e máxima de 29 °C" */
  clima?: string;
  /** Uma manchete do dia, curta */
  manchete?: string;
}): string {
  const partes: string[] = [`Bom dia, ${p.primeiroNome}! Aqui é o Léo.`];
  if (p.clima) partes.push(`O tempo hoje: ${p.clima.replace(/[.\s]+$/, '')}.`);
  if (p.contasHoje.length > 0) {
    const nomes = p.contasHoje.slice(0, 3).map((c) => `${c.descricao}, de ${fmtBRL(c.valor)}`);
    partes.push(`Hoje vence ${nomes.join(' e ')}. Não esquece.`);
  } else {
    partes.push('Nenhuma conta vence hoje.');
  }
  if (p.contasAmanha > 0) partes.push(`Amanhã ${p.contasAmanha === 1 ? 'vence mais uma conta' : `vencem mais ${p.contasAmanha} contas`}.`);
  partes.push(
    p.saldoMes >= 0
      ? `No mês, você está com ${fmtBRL(p.saldoMes)} de saldo, e já saíram ${fmtBRL(p.saiuMes)}.`
      : `Atenção: no mês, você está ${fmtBRL(Math.abs(p.saldoMes))} no negativo. Vamos segurar os gastos hoje?`
  );
  if (p.limiteDiario && p.limiteDiario > 0) partes.push(`Seu limite pra hoje é ${fmtBRL(p.limiteDiario)}.`);
  if (p.compromissosHoje.length > 0) {
    partes.push(
      `Na agenda: ${p.compromissosHoje.slice(0, 2).join(', ')}${p.compromissosHoje.length > 2 ? ', e mais coisas' : ''}.`
    );
  }
  if (p.manchete) partes.push(`E uma notícia de hoje: ${p.manchete.replace(/\s*\([^)]*\)\s*$/, '').replace(/[.\s]+$/, '')}.`);
  partes.push('Qualquer gasto, é só me mandar um áudio. Bom dia!');
  return partes.join(' ');
}

/** Áudio do Léo (data URL) ou null quando não há voz masculina configurada. */
export async function gerarAudioDoLeo(texto: string): Promise<{ audioDataUrl: string; mimeType: string } | null> {
  if (!temVozDoLeoConfigurada()) return null;
  const { synthesizeVoiceReplyPtBr } = await import('./voice-assistant');
  return synthesizeVoiceReplyPtBr({ text: texto, gender: 'male', assistantId: 'leo', assistantName: 'Léo' }).catch(() => null);
}

/** "Resumo sem áudio" / "resumo com áudio". Retorna a resposta, ou null se não for esse comando. */
export async function tratarPreferenciaAudioMatinal(cleanPhone: string, texto: string): Promise<string | null> {
  const t = texto.toLowerCase();
  const desligar = /\b(resumo|bom\s+dia)\s+(matinal\s+)?sem\s+[aá]udio\b|\b(para|parar|pare)\s+de\s+mandar\s+[aá]udio\s+(no|do)\s+(resumo|bom\s+dia)\b/.test(t);
  const ligar = /\b(resumo|bom\s+dia)\s+(matinal\s+)?com\s+[aá]udio\b|\bquero\s+(o\s+)?(resumo|bom\s+dia)\s+em\s+[aá]udio\b/.test(t);
  if (!desligar && !ligar) return null;
  await ensurePremiumPlusTables();
  const suf = cleanPhone.replace(/\D/g, '').slice(-8);
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_assinaturas SET resumo_matinal_audio = $1
     WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $2`,
    ligar,
    suf
  );
  return ligar
    ? `🎧 Combinado! Seu *bom dia* vai chegar também em *áudio*, na minha voz, todo dia às 7h.`
    : `👍 Combinado! O *bom dia* continua chegando só por *texto*.`;
}

// =================================================================
// 2. CONTADOR POR TRÁS DA IA
// =================================================================

/** Valores do DAS-MEI 2026 (salário mínimo R$ 1.621,00: INSS 5% = R$ 81,05 + ICMS R$ 1 / ISS R$ 5). */
export const DAS_MEI_2026 = {
  comercioIndustria: 82.05,
  servicos: 86.05,
  comercioServicos: 87.05,
  diaVencimento: 20,
};

export function montarLembreteDasMei(primeiroNome: string, diasParaVencer: number): string {
  // Sem asterisco aqui: a linha inteira já vai em negrito (negrito dentro de negrito quebra no WhatsApp)
  const quando = diasParaVencer <= 0 ? 'HOJE' : diasParaVencer === 1 ? 'AMANHÃ' : `em ${diasParaVencer} dias`;
  return [
    `🏢 *${primeiroNome}, o DAS do seu MEI vence ${quando} (dia ${DAS_MEI_2026.diaVencimento}).*`,
    ``,
    `Valores de 2026:`,
    `• Comércio/Indústria: *${fmtBRL(DAS_MEI_2026.comercioIndustria)}*`,
    `• Serviços: *${fmtBRL(DAS_MEI_2026.servicos)}*`,
    `• Comércio e Serviços: *${fmtBRL(DAS_MEI_2026.comercioServicos)}*`,
    ``,
    `👉 Quer que a *equipe da Privilege* emita a guia pra você? Responda *"emitir meu DAS"* que um contador te manda o boleto/Pix aqui mesmo.`,
    `_Atrasar gera multa e juros e pode tirar seus benefícios do INSS._`,
  ].join('\n');
}

export function detectarPedidoContador(texto: string): 'revisao_irpf' | 'das_mei' | null {
  const t = texto.toLowerCase();
  if (/\b(emit(e|ir|a)|gera(r)?|manda(r)?|preciso\s+d[oa])\s+(o\s+|a\s+)?(meu\s+|minha\s+)?(das|guia\s+do\s+mei|boleto\s+do\s+mei)\b/.test(t)) {
    return 'das_mei';
  }
  if (
    /\b(contador|contadora|equipe|voc[eê]s)\b.*\b(revis|confer|olh|analis|fa[zç]|declar)\w*\b.*\b(irpf|imposto\s+de\s+renda|declara[cç][aã]o)\b/.test(t) ||
    /\b(revis(ar|e|ão)|conferir|fazer|entregar)\s+(a\s+)?(minha\s+)?(declara[cç][aã]o|irpf|imposto\s+de\s+renda)\b/.test(t) ||
    /\bquero\s+declarar\s+(meu\s+)?(irpf|imposto\s+de\s+renda)\b/.test(t)
  ) {
    return 'revisao_irpf';
  }
  return null;
}

/** Dias úteis prometidos por tipo de pedido. */
export const SLA_DIAS_UTEIS_CONTADOR: Record<string, number> = { das_mei: 1, revisao_irpf: 2 };

/** Prazo do pedido: N dias úteis depois da abertura, às 18h de Brasília (padrão de lib/sla). */
export function prazoSlaPedidoContador(tipo: string, criadoEm: Date): Date {
  return adicionarDiasUteis(criadoEm, SLA_DIAS_UTEIS_CONTADOR[tipo] ?? 2);
}

export { descreverPrazo };

const NOME_TIPO_PEDIDO: Record<string, string> = { das_mei: 'emissão do DAS-MEI', revisao_irpf: 'revisão do Imposto de Renda' };

/** Mensagem ao cliente quando o contador conclui o pedido no painel. */
export function montarAvisoPedidoConcluido(p: { nome: string; tipo: string; observacao?: string }): string {
  const primeiroNome = String(p.nome || '').trim().split(/\s+/)[0] || 'Cliente';
  const obs = String(p.observacao || '').trim();
  return [
    `✅ *${primeiroNome}, seu pedido de ${NOME_TIPO_PEDIDO[p.tipo] || 'atendimento contábil'} foi concluído pela equipe da Privilege!*`,
    obs ? `\n📝 *Recado do contador:* ${obs}` : '',
    `\nQualquer dúvida, é só me chamar aqui. 👍`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** Avisa a equipe (uma vez por pedido) quando um pedido passa do prazo prometido ao cliente. */
export async function avisarPedidosContadorAtrasados(): Promise<number> {
  await ensurePremiumPlusTables();
  const atrasados = await db.$queryRawUnsafe<Array<{ id: string; nome: string; phone: string; tipo: string; prazo_em: Date }>>(
    `SELECT id, nome, phone, tipo, prazo_em FROM financas_pessoais_pedidos_contador
     WHERE status IN ('novo', 'em_andamento') AND prazo_em IS NOT NULL AND prazo_em < NOW() AND atraso_avisado = FALSE
     ORDER BY prazo_em ASC LIMIT 20`
  );
  if (atrasados.length === 0) return 0;
  const ok = await avisarEquipeContabil(
    [
      `⏰ *Privilege Léo — ${atrasados.length} pedido(s) do contador fora do prazo*`,
      ...atrasados.map((a) => `• ${NOME_TIPO_PEDIDO[a.tipo] || a.tipo} — ${a.nome} (${a.phone}), prazo era ${descreverPrazo(new Date(a.prazo_em))}`),
      ``,
      `Conclua em Assinantes PF → Fila do contador (o cliente é avisado na hora).`,
    ].join('\n')
  );
  if (ok) {
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_pedidos_contador SET atraso_avisado = TRUE WHERE id = ANY($1::text[])`,
      atrasados.map((a) => a.id)
    );
  }
  return ok ? atrasados.length : 0;
}

export async function registrarPedidoContador(p: {
  ownerKeys: string[];
  ownerKey: string;
  cleanPhone: string;
  tipo: 'revisao_irpf' | 'das_mei';
}): Promise<string> {
  await ensurePremiumPlusTables();
  const ass = await dadosAssinante(p.cleanPhone);
  const nome = ass?.nome || 'Cliente Privilege Léo';
  const primeiroNome = nome.trim().split(/\s+/)[0] || 'Cliente';
  const telefoneFmt = p.cleanPhone.replace(/\D/g, '');

  // Pedido já aberto nas últimas 24h: não duplica nem avisa a equipe de novo
  const jaAberto = await db.$queryRawUnsafe<Array<{ id: string }>>(
    `SELECT id FROM financas_pessoais_pedidos_contador
     WHERE owner_key = $1 AND tipo = $2 AND status IN ('novo', 'em_andamento') LIMIT 1`,
    p.ownerKey,
    p.tipo
  );
  if (jaAberto[0]) {
    return `✅ Seu pedido já está com a equipe, *${primeiroNome}*. Um contador da Privilege te chama aqui mesmo em breve.`;
  }
  const prazo = prazoSlaPedidoContador(p.tipo, new Date());
  const linhaPrazo = `⏱️ *Prazo:* ${descreverPrazo(prazo)}. Eu te aviso aqui quando ficar pronto.`;

  let resumo = '';
  let respostaCliente = '';
  if (p.tipo === 'revisao_irpf') {
    const ano = new Date().getFullYear();
    const linhas = await db
      .$queryRawUnsafe<Array<{ categoria: string; total: number; qtd: number; com_doc: number }>>(
        `SELECT categoria, COALESCE(SUM(valor), 0)::float AS total, COUNT(*)::int AS qtd,
                COUNT(*) FILTER (WHERE comprovante_data IS NOT NULL)::int AS com_doc
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND dedutivel_irpf = TRUE AND tipo = 'despesa' AND data LIKE $2
         GROUP BY categoria ORDER BY total DESC`,
        p.ownerKeys,
        `${ano}%`
      )
      .catch(() => []);
    const totalDed = linhas.reduce((a, l) => a + Number(l.total || 0), 0);
    const semDoc = linhas.reduce((a, l) => a + (Number(l.qtd || 0) - Number(l.com_doc || 0)), 0);
    resumo = linhas.length
      ? `Dedutíveis ${ano}: ${linhas.map((l) => `${l.categoria} ${fmtBRL(Number(l.total))} (${l.qtd} lanç., ${l.com_doc} c/ doc)`).join('; ')}. Total ${fmtBRL(totalDed)}.`
      : `Sem despesas dedutíveis lançadas em ${ano} ainda.`;
    respostaCliente = [
      `🧾 *Pedido enviado para o contador, ${primeiroNome}!*`,
      `Um contador da Privilege vai revisar sua Pasta IRPF e te chamar aqui mesmo.`,
      ``,
      linhas.length
        ? `📋 *O que ele vai receber:* ${fmtBRL(totalDed)} em despesas dedutíveis de ${ano}${semDoc > 0 ? `, com *${semDoc}* sem documento anexado` : ', todas com documento'}.`
        : `📋 Ainda não há despesas dedutíveis lançadas este ano. Pode ir me mandando recibos de saúde e educação que eu organizo.`,
      semDoc > 0 ? `💡 Já adianta: me mande as notas/recibos que faltam (foto ou PDF) que eu anexo.` : '',
      ``,
      linhaPrazo,
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    const emprego = ass?.emprego || '';
    resumo = `Emitir DAS-MEI do mês (vencimento dia ${DAS_MEI_2026.diaVencimento}). Perfil: ${emprego || 'não informado'}.`;
    respostaCliente = [
      `🏢 *Pedido do DAS enviado, ${primeiroNome}!*`,
      `Um contador da Privilege emite sua guia e te manda o boleto/Pix aqui mesmo.`,
      `_Se ainda não passou o seu CNPJ para a equipe, já pode mandar aqui._`,
      ``,
      linhaPrazo,
    ].join('\n');
  }

  const id = crypto.randomUUID();
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_pedidos_contador (id, owner_key, phone, nome, tipo, resumo, status, prazo_em, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'novo', $7, NOW())`,
    id,
    p.ownerKey,
    telefoneFmt,
    nome,
    p.tipo,
    resumo.slice(0, 1500),
    prazo
  );

  // Ao escritório vão só nome, telefone e o resumo deste cliente
  const notificado = await avisarEquipeContabil(
    [
      p.tipo === 'revisao_irpf' ? `🧾 *Privilege Léo — revisão de IRPF solicitada*` : `🏢 *Privilege Léo — emitir DAS-MEI*`,
      `• *Cliente:* ${nome}`,
      `• *WhatsApp:* ${telefoneFmt}`,
      `• *Resumo:* ${resumo}`,
      `• *Prazo prometido:* ${descreverPrazo(prazo)}`,
      ``,
      `Acompanhe e conclua em Assinantes PF → Fila do contador (o cliente é avisado ao concluir).`,
    ].join('\n')
  );
  if (notificado) {
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_pedidos_contador SET notificado = TRUE WHERE id = $1`, id);
  }
  return respostaCliente;
}

// =================================================================
// 3. CAÇADOR DE ECONOMIA COM PESQUISA REAL
// =================================================================

const CONTAS_NEGOCIAVEIS =
  /\b(internet|fibra|wi-?fi|banda\s+larga|vivo|claro|tim|oi|celular|telefone|plano\s+de\s+sa[uú]de|unimed|seguro|netflix|spotify|disney|hbo|max|globoplay|prime|amazon|youtube|deezer|paramount|academia|smart\s*fit|sky|tv\s+a\s+cabo|streaming)\b/i;

/** Pesquisa na internet ofertas mais baratas para as contas fixas negociáveis do cliente. null se não houver. */
export async function pesquisarOfertasMaisBaratas(ownerKeys: string[], cidade = 'Francisco Beltrão-PR'): Promise<string | null> {
  const [fixas, assinCartao] = await Promise.all([
    db
      .$queryRawUnsafe<Array<{ descricao: string; valor: number }>>(
        `SELECT descricao, valor FROM financas_pessoais_recorrencias
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa'`,
        ownerKeys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ nome: string; valor_mensal: number }>>(
        `SELECT nome, valor_mensal FROM financas_pessoais_assinaturas_cartao WHERE owner_key = ANY($1::text[]) AND ativa = TRUE`,
        ownerKeys
      )
      .catch(() => []),
  ]);

  const contas = new Map<string, number>();
  for (const f of fixas) {
    const d = String(f.descricao || '').trim();
    if (d && Number(f.valor) > 0 && CONTAS_NEGOCIAVEIS.test(d)) contas.set(d, Number(f.valor));
  }
  for (const a of assinCartao) {
    const d = String(a.nome || '').trim();
    if (d && Number(a.valor_mensal) > 0 && !contas.has(d)) contas.set(d, Number(a.valor_mensal));
  }
  const lista = Array.from(contas.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (lista.length === 0) return null;

  const res = await generateText({
    preferred: 'groq',
    webSearch: true,
    maxTokens: 1400,
    temperature: 0.3,
    timeoutMs: 45000,
    system: [
      'Você é o Léo, assistente financeiro no WhatsApp. PESQUISE NA INTERNET ofertas ATUAIS e reais.',
      'Para cada conta do cliente, traga 1 ou 2 alternativas mais baratas disponíveis na cidade dele (operadora/empresa, plano, preço mensal e a fonte) e a economia por ano.',
      'Se não achar oferta mais barata para uma conta, diga isso em 1 linha; nunca invente preço.',
      'No fim, um texto curto de retenção para o cliente mandar para a empresa atual pedindo desconto.',
      'PRIVACIDADE: nas buscas use só o tipo de serviço e a cidade; nunca o nome do cliente ou outros dados pessoais.',
      'Formato WhatsApp: *negrito* com um asterisco, listas com •, sem tabelas. Máximo ~1800 caracteres.',
    ].join('\n'),
    prompt: [
      `Cidade do cliente: ${cidade}.`,
      `Contas fixas que ele paga hoje:`,
      ...lista.map(([d, v]) => `- ${d}: ${fmtBRL(v)}/mês`),
    ].join('\n'),
  });
  return res.text ? `🔎 *Pesquisei agora ofertas mais baratas pra você:*\n\n${res.text}` : null;
}

// =================================================================
// 4. MODO VIAGEM
// =================================================================

export type ComandoViagem =
  | { acao: 'iniciar'; destino: string; orcamento: number }
  | { acao: 'encerrar' }
  | { acao: 'resumo' };

export function interpretarComandoViagem(texto: string): ComandoViagem | null {
  const t = texto.trim();
  const lower = t.toLowerCase();
  if (
    /\b(encerr|termin|finaliz)\w*\s+(a\s+|o\s+|minha\s+)?(modo\s+)?viagem\b|\bfim\s+d[ao]\s+(modo\s+)?viagem\b|\bvoltei\s+d[ae]\s+viagem\b|\b(desativ|deslig)\w*\s+(o\s+)?modo\s+viagem\b/.test(lower)
  ) {
    return { acao: 'encerrar' };
  }
  if (/\b(resumo|balan[cç]o|como\s+est[aá])\s+(d[ao]\s+|da\s+minha\s+|a\s+)?viagem\b|\bquanto\s+(j[aá]\s+)?gastei\s+na\s+viagem\b/.test(lower)) {
    return { acao: 'resumo' };
  }
  if (/\b(ativ\w*|lig\w*|inici\w*|come[cç]\w*|entr\w*\s+n[oa])\s+(o\s+|uma\s+|a\s+)?(modo\s+)?viagem\b|\bmodo\s+viagem\b|\b(estou|t[oô])\s+viajando\b/.test(lower)) {
    const mDest = t.match(/\b(?:para|pra|pro|em|no|na)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'\s-]{1,30}?)(?=\s+(?:com|or[cç]amento|budget|limite|at[eé]|por|de\s+\d)\b|[,.!?]|$)/i);
    const destinoBruto = (mDest?.[1] || '').trim();
    const destino = destinoBruto && !/^(viagem|modo)$/i.test(destinoBruto) ? destinoBruto.replace(/\s+/g, ' ') : '';
    const mOrc =
      lower.match(new RegExp(`(?:or[cç]amento|budget|limite|teto)\\s*(?:de|é|:)?\\s*(?:r\\$\\s*)?${NUM}\\s*(mil|k)?`, 'i')) ||
      lower.match(new RegExp(`\\bcom\\s+(?:r\\$\\s*)?${NUM}\\s*(mil|k)?(?:\\s*reais)?`, 'i'));
    let orcamento = mOrc ? parseNumeroBr(mOrc[1]) : 0;
    if (mOrc?.[2]) orcamento *= 1000;
    return { acao: 'iniciar', destino: destino ? destino.charAt(0).toUpperCase() + destino.slice(1) : 'Viagem', orcamento };
  }
  return null;
}

export async function obterViagemAtiva(
  ownerKey: string
): Promise<{ id: string; destino: string; orcamento: number; inicio: string } | null> {
  await ensurePremiumPlusTables();
  const rows = await db.$queryRawUnsafe<Array<{ id: string; destino: string; orcamento: any; inicio: string }>>(
    `SELECT id, destino, orcamento, inicio FROM financas_pessoais_viagens
     WHERE owner_key = $1 AND ativa = TRUE ORDER BY created_at DESC LIMIT 1`,
    ownerKey
  );
  const v = rows[0];
  return v ? { id: v.id, destino: v.destino, orcamento: Number(v.orcamento || 0), inicio: v.inicio } : null;
}

async function totaisViagem(viagemId: string) {
  const rows = await db.$queryRawUnsafe<Array<{ categoria: string; total: number; qtd: number }>>(
    `SELECT categoria, COALESCE(SUM(valor), 0)::float AS total, COUNT(*)::int AS qtd
     FROM financas_pessoais_lancamentos WHERE viagem_id = $1 AND tipo = 'despesa'
     GROUP BY categoria ORDER BY total DESC`,
    viagemId
  );
  const total = rows.reduce((a, r) => a + Number(r.total || 0), 0);
  return { rows, total };
}

function diasDesde(inicio: string): number {
  const ini = Date.parse(`${inicio}T12:00:00Z`);
  const hoje = Date.parse(`${hojeBrasilia()}T12:00:00Z`);
  return Number.isFinite(ini) ? Math.max(1, Math.round((hoje - ini) / 86400000) + 1) : 1;
}

export async function tratarComandoViagem(ownerKey: string, texto: string): Promise<string | null> {
  const cmd = interpretarComandoViagem(texto);
  if (!cmd) return null;
  await ensurePremiumPlusTables();
  const ativa = await obterViagemAtiva(ownerKey);

  if (cmd.acao === 'iniciar') {
    if (ativa) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_viagens SET destino = $1, orcamento = CASE WHEN $2 > 0 THEN $2 ELSE orcamento END WHERE id = $3`,
        cmd.destino !== 'Viagem' ? cmd.destino : ativa.destino,
        cmd.orcamento,
        ativa.id
      );
      return `✈️ O *modo viagem* já estava ligado (${cmd.destino !== 'Viagem' ? cmd.destino : ativa.destino}). Atualizei os dados. Pode mandar os gastos normalmente!`;
    }
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_viagens (id, owner_key, destino, orcamento, inicio, ativa, created_at)
       VALUES ($1, $2, $3, $4, $5, TRUE, NOW())`,
      crypto.randomUUID(),
      ownerKey,
      cmd.destino,
      cmd.orcamento,
      hojeBrasilia()
    );
    return [
      `✈️ *Modo viagem ligado: ${cmd.destino}!*${cmd.orcamento > 0 ? ` Orçamento: *${fmtBRL(cmd.orcamento)}*.` : ''}`,
      `A partir de agora, cada gasto que você me mandar entra na conta da viagem${cmd.orcamento > 0 ? ' e eu te mostro quanto ainda sobra' : ''}.`,
      `💱 Pode mandar em outra moeda também: _"Gastei 40 dólares no jantar"_.`,
      cmd.orcamento > 0 ? '' : `_Quer um orçamento? Mande "orçamento da viagem 5000"._`,
      `Quando voltar, mande *"encerrar viagem"* que eu te mando o fechamento completo.`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (!ativa) {
    return `Você não está com nenhuma viagem ativa. Para começar, mande por exemplo: _"Modo viagem para Buenos Aires com orçamento de 6000"_.`;
  }

  const { rows, total } = await totaisViagem(ativa.id);
  const dias = diasDesde(ativa.inicio);
  const linhas = [
    cmd.acao === 'encerrar' ? `🏁 *Fechamento da viagem: ${ativa.destino}*` : `✈️ *Resumo da viagem: ${ativa.destino}*`,
    `• *Total gasto:* ${fmtBRL(total)} em ${dias} dia(s) (média ${fmtBRL(total / dias)}/dia)`,
    ativa.orcamento > 0
      ? total > ativa.orcamento
        ? `• 🚨 *Passou do orçamento* de ${fmtBRL(ativa.orcamento)} em ${fmtBRL(total - ativa.orcamento)}`
        : `• *Orçamento:* ${fmtBRL(ativa.orcamento)} — sobram *${fmtBRL(ativa.orcamento - total)}* (${Math.round((total / ativa.orcamento) * 100)}% usado)`
      : '',
    rows.length ? `\n*Por categoria:*\n${rows.map((r) => `• ${r.categoria}: ${fmtBRL(Number(r.total))} (${r.qtd})`).join('\n')}` : '',
  ];
  if (cmd.acao === 'encerrar') {
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_viagens SET ativa = FALSE, fim = $1 WHERE id = $2`,
      hojeBrasilia(),
      ativa.id
    );
    linhas.push(``, `Modo viagem desligado. Bem-vindo de volta! 🏠 Os gastos continuam no seu resumo do mês normalmente.`);
  }
  return linhas.filter(Boolean).join('\n');
}

/** Liga o lançamento à viagem ativa e devolve a linha para a confirmação ('' se não há viagem). */
export async function vincularGastoViagem(ownerKey: string, lancamentoId: string): Promise<string> {
  try {
    const v = await obterViagemAtiva(ownerKey);
    if (!v) return '';
    await db.$executeRawUnsafe(`UPDATE financas_pessoais_lancamentos SET viagem_id = $1 WHERE id = $2`, v.id, lancamentoId);
    const { total } = await totaisViagem(v.id);
    if (v.orcamento > 0) {
      const pct = Math.round((total / v.orcamento) * 100);
      return total > v.orcamento
        ? `✈️🚨 *Viagem ${v.destino}:* ${fmtBRL(total)} — passou ${fmtBRL(total - v.orcamento)} do orçamento.`
        : `✈️ *Viagem ${v.destino}:* ${fmtBRL(total)} de ${fmtBRL(v.orcamento)} (${pct}%) — sobram ${fmtBRL(v.orcamento - total)}.`;
    }
    return `✈️ *Viagem ${v.destino}:* ${fmtBRL(total)} gastos até agora.`;
  } catch {
    return '';
  }
}

// =================================================================
// 5. FATURA DO CARTÃO NO WHATSAPP
// =================================================================

export function pareceFaturaCartao(texto: string, fileName?: string | null): boolean {
  const combinado = `${texto} ${fileName || ''}`;
  if (/\bboleto\b/i.test(combinado) && !/\bcart[aã]o\b/i.test(combinado)) return false;
  return /\bfatura\b|\bcart[aã]o\s+de\s+cr[eé]dito\b/i.test(combinado);
}

/** Distingue um boleto/conta avulsa (ex.: internet, luz, água) de uma fatura de cartão com várias compras. */
export function pareceDocumentoBoleto(
  conteudo: string,
  textoUsuario?: string | null,
  fileName?: string | null
): boolean {
  const texto = String(conteudo || '');
  if (!texto && !/\bboleto\b/i.test(`${textoUsuario || ''} ${fileName || ''}`)) return false;
  if (
    /\b(cart[aã]o\s+de\s+cr[eé]dito|limite\s+(dispon[ií]vel|total|de\s+cr[eé]dito)|pagamento\s+m[ií]nimo|cr[eé]dito\s+rotativo|encargos\s+rotativos|melhor\s+dia\s+(?:de|para)\s+compra)\b/i.test(
      texto
    )
  ) {
    return false;
  }
  const temCodigo = Boolean(extrairCodigoPagamento(texto));
  if (!temCodigo) return false;
  const sinalBoletoNoTexto =
    /\b(benefici[aá]rio|cedente|nosso\s+n[uú]mero|data\s+do\s+documento|pagador|sacado|linha\s+digit[aá]vel|c[oó]digo\s+de\s+barras|c[oó]digo\s+pix)\b/i.test(
      texto
    );
  const sinalNoNome = /\bboleto\b/i.test(`${textoUsuario || ''} ${fileName || ''}`);
  return sinalBoletoNoTexto || sinalNoNome;
}

interface ItemFaturaAnalisado extends ItemFaturaBruto {
  jaLancado: boolean;
  jaEhAssinatura: boolean;
  aumentoAssinatura: number;
  tipo?: 'despesa' | 'receita';
  formaPagamento?: string;
  origem?: string;
  /** Vencimento da fatura (YYYY-MM-DD): a compra entra no controle nessa data */
  vencimentoFatura?: string;
}

/** Reconhece um extrato bancário (com movimentações de entrada/saída, saldo anterior, etc.). */
export function pareceExtratoBancario(
  conteudo: string,
  textoUsuario?: string | null,
  fileName?: string | null
): boolean {
  const combinado = `${textoUsuario || ''} ${fileName || ''} ${conteudo || ''}`;
  if (pareceDocumentoBoleto(conteudo, textoUsuario, fileName)) return false;
  if (
    /\b(cart[aã]o\s+de\s+cr[eé]dito|limite\s+(dispon[ií]vel|total|de\s+cr[eé]dito)|pagamento\s+m[ií]nimo|cr[eé]dito\s+rotativo)\b/i.test(
      conteudo || ''
    )
  ) {
    return false;
  }
  return /\b(extrato(?:\s+banc[aá]rio|\s+por\s+per[ií]odo|\s+de\s+conta)?|per[ií]odo\s+dos\s+lan[cç]amentos|saldo\s+anterior|saldo\s+(?:do\s+)?dia|movimenta[cç][aã]o\s+banc[aá]ria)\b/i.test(
    combinado
  );
}

/** Lê extrato bancário (PDF texto, PDF em imagem escaneada ou foto) via WhatsApp e prepara para "lançar extrato". */
export async function analisarExtratoWhatsApp(p: {
  ownerKey: string;
  ownerKeys: string[];
  mediaUrl: string;
  fileName?: string | null;
  texto: string;
}): Promise<string | null> {
  const ehPdf = p.mediaUrl.startsWith('data:application/pdf');
  const ehImagem = p.mediaUrl.startsWith('data:image/');
  if (!ehPdf && !ehImagem) return null;

  let conteudo = '';
  if (ehPdf) {
    conteudo = await extrairTextoPdfServidor(p.mediaUrl);
  } else {
    const { lerImagemComVision } = await import('./whatsapp-premium-plus');
    conteudo =
      (await lerImagemComVision({
        mediaUrl: p.mediaUrl,
        instrucao:
          'Se isto for um extrato bancário, transcreva todas as linhas de movimentação (data, descrição, valor, D/C ou entrada/saída) e o cabeçalho. Caso contrário, transcreva o texto visível.',
        maxTokens: 2500,
        timeoutMs: 28000,
      })) || '';
  }

  if (!conteudo || conteudo.length < 20) return null;
  if (!pareceExtratoBancario(conteudo, p.texto, p.fileName)) return null;

  let brutos = await extrairTransacoesPdfComIA(conteudo);
  if (brutos.length === 0) brutos = parseTextoExtratoPdfPf(conteudo);
  if (brutos.length === 0) {
    return `📊 Reconheci o documento como um *extrato bancário*, mas não consegui identificar linhas de movimentação válidas. Se preferir, envie pelo painel em *Importar Extrato* ou mande uma imagem mais nítida.`;
  }

  await ensurePremiumPlusTables();
  const lancs = await db
    .$queryRawUnsafe<Array<{ data: string; valor: number; tipo: string }>>(
      `SELECT data, valor, tipo FROM financas_pessoais_lancamentos
       WHERE owner_key = ANY($1::text[]) ORDER BY data DESC LIMIT 1500`,
      p.ownerKeys
    )
    .catch(() => []);

  const itens: ItemFaturaAnalisado[] = brutos.map((tr) => {
    const centavos = Math.round(tr.valor * 100);
    const jaLancado = lancs.some(
      (l) => l.tipo === tr.tipo && Math.round(Number(l.valor || 0) * 100) === centavos && diffDiasFatura(l.data, tr.data) <= 2
    );
    let categoria = 'Renda Extra';
    if (tr.tipo === 'receita') {
      categoria = /(sal[aá]rio|pr[oó]-?labore|folha)/i.test(tr.descricao)
        ? 'Salário / Pró-labore'
        : /(rendimento|dividendo|jcp|cdb|tesouro|fii|poupanca|poupan[cç]a)/i.test(tr.descricao)
          ? 'Investimentos'
          : 'Renda Extra';
    } else {
      categoria = classificarCategoriaFatura(tr.descricao);
    }
    const dedutivelIrpf = tr.tipo === 'despesa' && avaliarDespesaDedutivelIrpf(tr.descricao, categoria).dedutivel;
    return {
      data: tr.data,
      descricao: tr.descricao,
      valor: tr.valor,
      parcela: '',
      categoria,
      pareceAssinatura: false,
      dedutivelIrpf,
      jaLancado,
      jaEhAssinatura: false,
      aumentoAssinatura: 0,
      tipo: tr.tipo,
      formaPagamento: /pix/i.test(tr.descricao) ? 'PIX' : 'Transferência / Extrato',
      origem: 'extrato_whatsapp',
    };
  });

  const receitas = itens.filter((i) => i.tipo === 'receita');
  const despesas = itens.filter((i) => i.tipo !== 'receita');
  const totalEntradas = receitas.reduce((a, i) => a + i.valor, 0);
  const totalSaidas = despesas.reduce((a, i) => a + i.valor, 0);
  const faltam = itens.filter((i) => !i.jaLancado);

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_fatura_pendente (owner_key, itens_json, cartao_nome, created_at)
     VALUES ($1, $2, '__extrato__', NOW())
     ON CONFLICT (owner_key) DO UPDATE SET itens_json = EXCLUDED.itens_json, cartao_nome = '__extrato__', created_at = NOW()`,
    p.ownerKey,
    JSON.stringify(faltam.map((i) => ({ ...i, lancar: true })))
  );

  return [
    `📊 *Li seu extrato bancário: ${itens.length} movimentação(ões)*`,
    receitas.length > 0 ? `• *Entradas (${receitas.length}):* ${fmtBRL(totalEntradas)}` : '',
    despesas.length > 0 ? `• *Saídas (${despesas.length}):* ${fmtBRL(totalSaidas)}` : '',
    `✅ Já anotados comigo: *${itens.length - faltam.length}*`,
    faltam.length > 0 ? `🆕 Faltam anotar: *${faltam.length}*` : `🎉 Todas as movimentações já estavam lançadas!`,
    faltam.length > 0
      ? `\n*Principais lançamentos novos:*\n${faltam
          .slice(0, 6)
          .map((i) => `• ${i.tipo === 'receita' ? '➕' : '➖'} ${i.data.split('-').reverse().join('/')} · ${i.descricao} (${fmtBRL(i.valor)}) [${i.categoria}]`)
          .join('\n')}`
      : '',
    faltam.length > 0 ? `\n👉 Responda *"lançar extrato"* que eu registro essas ${faltam.length} movimentações no seu controle.` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Lê a fatura (PDF ou foto) e responde com o raio-X. Guarda as compras para o "lançar fatura".
 * Retorna null quando o arquivo não é uma fatura legível (o fluxo normal segue).
 */
export async function analisarFaturaWhatsApp(p: {
  ownerKey: string;
  ownerKeys: string[];
  mediaUrl: string;
  fileName?: string | null;
  texto: string;
  exigirPalavraFatura: boolean;
}): Promise<string | null> {
  const ehPdf = p.mediaUrl.startsWith('data:application/pdf');
  const ehImagem = p.mediaUrl.startsWith('data:image/');
  if (!ehPdf && !ehImagem) return null;

  let conteudo = ehPdf ? await extrairTextoPdfServidor(p.mediaUrl) : '';
  if (ehPdf && pareceDocumentoBoleto(conteudo, p.texto, p.fileName)) return null;
  // PDF sem a palavra "fatura" na legenda: só segue se o próprio PDF parecer uma fatura de cartão
  if (p.exigirPalavraFatura) {
    if (!ehPdf) return null;
    if (!/fatura/i.test(conteudo) || !/(vencimento|cart[aã]o|limite)/i.test(conteudo)) return null;
  }
  if (ehImagem) {
    conteudo = await transcreverFotoFatura(p.mediaUrl);
    if (pareceDocumentoBoleto(conteudo, p.texto, p.fileName)) return null;
  }
  if (!conteudo || conteudo.length < 20) {
    return `💳 Recebi a fatura, mas não consegui ler o conteúdo${ehPdf ? ' (o PDF parece ser uma imagem escaneada)' : ''}. Pode mandar o *PDF original do app do banco* ou uma foto mais nítida?`;
  }

  const brutos = await extrairItensFatura(conteudo);
  if (brutos.length === 0) {
    return `💳 Li o arquivo, mas não encontrei compras nele. Se for uma fatura, mande o *PDF original do app do banco* que eu leio tudo.`;
  }

  await ensurePremiumPlusTables();
  const [lancs, assinaturas] = await Promise.all([
    db
      .$queryRawUnsafe<Array<{ data: string; valor: number }>>(
        `SELECT data, valor FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' ORDER BY data DESC LIMIT 1500`,
        p.ownerKeys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ nome: string; valor_mensal: number }>>(
        `SELECT nome, valor_mensal FROM financas_pessoais_assinaturas_cartao WHERE owner_key = ANY($1::text[])`,
        p.ownerKeys
      )
      .catch(() => []),
  ]);

  const vencimentoFatura = extrairVencimentoFatura(conteudo);
  const itens: ItemFaturaAnalisado[] = brutos.map((b) => {
    const centavos = Math.round(b.valor * 100);
    // Já lançado: pela data da compra ou pelo vencimento (é lá que a fatura importada fica agora)
    const jaLancado = lancs.some(
      (l) =>
        Math.round(Number(l.valor || 0) * 100) === centavos &&
        (diffDiasFatura(l.data, b.data) <= 3 || (vencimentoFatura !== '' && l.data === vencimentoFatura))
    );
    const assin = assinaturas.find(
      (a) => String(a.nome || '').trim().length >= 3 && b.descricao.toLowerCase().includes(String(a.nome).toLowerCase().slice(0, 6))
    );
    const aumento =
      assin && Number(assin.valor_mensal) > 0 && b.valor > Number(assin.valor_mensal) + 0.5
        ? Math.round((b.valor - Number(assin.valor_mensal)) * 100) / 100
        : 0;
    return { ...b, jaLancado, jaEhAssinatura: Boolean(assin), aumentoAssinatura: aumento, vencimentoFatura };
  });

  const total = itens.reduce((a, i) => a + i.valor, 0);
  const faltam = itens.filter((i) => !i.jaLancado);
  const valorFaltam = faltam.reduce((a, i) => a + i.valor, 0);
  const assinaturasDetectadas = itens.filter((i) => i.pareceAssinatura);
  const aumentos = itens.filter((i) => i.aumentoAssinatura > 0);
  const dedutiveis = itens.filter((i) => i.dedutivelIrpf);
  const parcelados = itens.filter((i) => i.parcela);
  const cats = new Map<string, number>();
  for (const i of itens) cats.set(i.categoria || 'Compras', (cats.get(i.categoria || 'Compras') || 0) + i.valor);
  const topCats = Array.from(cats.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_fatura_pendente (owner_key, itens_json, cartao_nome, created_at)
     VALUES ($1, $2, '', NOW())
     ON CONFLICT (owner_key) DO UPDATE SET itens_json = EXCLUDED.itens_json, created_at = NOW()`,
    p.ownerKey,
    JSON.stringify(faltam.concat(assinaturasDetectadas.filter((a) => a.jaLancado)).map((i) => ({ ...i, lancar: !i.jaLancado })))
  );

  return [
    `💳 *Li sua fatura: ${itens.length} lançamento(s), total ${fmtBRL(total)}*`,
    ``,
    `*Onde foi o dinheiro:*`,
    ...topCats.map(([c, v]) => `• ${c}: ${fmtBRL(v)} (${Math.round((v / total) * 100)}%)`),
    ``,
    `✅ Já anotados comigo: *${itens.length - faltam.length}*`,
    faltam.length > 0 ? `🆕 Faltam anotar: *${faltam.length}* (${fmtBRL(valorFaltam)})` : `🎉 Todas as compras já estavam anotadas!`,
    assinaturasDetectadas.length > 0
      ? `\n🔁 *Assinaturas na fatura (${fmtBRL(assinaturasDetectadas.reduce((a, i) => a + i.valor, 0))}/mês):*\n${assinaturasDetectadas
          .slice(0, 8)
          .map((i) => `• ${i.descricao}: ${fmtBRL(i.valor)}${i.aumentoAssinatura > 0 ? ` ⚠️ *aumentou ${fmtBRL(i.aumentoAssinatura)}*` : ''}`)
          .join('\n')}`
      : '',
    aumentos.length > 0 ? `_Mande "onde posso economizar" que eu pesquiso planos mais baratos._` : '',
    parcelados.length > 0 ? `\n📆 *Parcelados:* ${parcelados.map((i) => `${i.descricao} (${i.parcela})`).slice(0, 5).join(', ')}` : '',
    dedutiveis.length > 0 ? `\n🧾 *Dedutíveis no IRPF:* ${dedutiveis.map((i) => i.descricao).slice(0, 5).join(', ')}` : '',
    faltam.length > 0
      ? `\n👉 Responda *"lançar fatura"* que eu anoto as ${faltam.length} compras que faltam${assinaturasDetectadas.length ? ' e guardo as assinaturas' : ''}.`
      : '',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** "Lançar fatura": grava as compras pendentes da última fatura lida (até 48h). */
export async function lancarFaturaPendente(p: { ownerKey: string; cleanPhone: string }): Promise<string | null> {
  await ensurePremiumPlusTables();
  const rows = await db.$queryRawUnsafe<Array<{ itens_json: string; cartao_nome: string }>>(
    `SELECT itens_json, COALESCE(cartao_nome, '') AS cartao_nome FROM financas_pessoais_fatura_pendente
     WHERE owner_key = $1 AND created_at >= NOW() - INTERVAL '48 hours'`,
    p.ownerKey
  );
  if (!rows[0]) return null;
  const ehExtrato = rows[0].cartao_nome === '__extrato__';
  let itens: Array<ItemFaturaAnalisado & { lancar: boolean }> = [];
  try {
    itens = JSON.parse(rows[0].itens_json || '[]');
  } catch {
    itens = [];
  }

  const assinExistentes = await db
    .$queryRawUnsafe<Array<{ nome: string }>>(
      `SELECT nome FROM financas_pessoais_assinaturas_cartao WHERE owner_key = $1`,
      p.ownerKey
    )
    .catch(() => []);
  const nomesAssin = new Set(assinExistentes.map((a) => String(a.nome || '').toLowerCase().trim()));

  let lancados = 0;
  let valorLancado = 0;
  let assinaturasSalvas = 0;
  for (const i of itens) {
    if (i.lancar) {
      const tipoLanc: 'despesa' | 'receita' = i.tipo === 'receita' ? 'receita' : 'despesa';
      const formaPag = i.formaPagamento || (ehExtrato ? 'Transferência / Extrato' : 'Cartão de Crédito');
      const origemLanc = i.origem || (ehExtrato ? 'extrato_whatsapp' : 'fatura_cartao');
      // Fatura: a compra entra no vencimento da fatura (mês em que o dinheiro sai); extrato fica na data do movimento
      const vencFat = ehExtrato ? '' : String(i.vencimentoFatura || '');
      const desc = descricaoItemFatura({ descricao: i.descricao, parcela: i.parcela, dataCompra: i.data, vencimentoFatura: vencFat });
      const dataLanc = dataLancamentoItemFatura(i.data, vencFat);
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pago', $10, $11, NOW())`,
        crypto.randomUUID(),
        p.ownerKey,
        p.cleanPhone,
        tipoLanc,
        i.valor,
        i.categoria || (tipoLanc === 'receita' ? 'Renda Extra' : 'Compras'),
        formaPag,
        desc,
        dataLanc,
        tipoLanc === 'despesa' && Boolean(i.dedutivelIrpf),
        origemLanc
      );
      lancados++;
      valorLancado += i.valor;
    }
    if (i.pareceAssinatura && !i.jaEhAssinatura && !nomesAssin.has(i.descricao.toLowerCase().trim())) {
      nomesAssin.add(i.descricao.toLowerCase().trim());
      await db
        .$executeRawUnsafe(
          `INSERT INTO financas_pessoais_assinaturas_cartao
            (id, owner_key, cartao_id, cartao_nome, nome, categoria, valor_mensal, dia_cobranca, ativa, created_at)
           VALUES ($1, $2, NULL, '', $3, $4, $5, $6, TRUE, NOW())`,
          crypto.randomUUID(),
          p.ownerKey,
          i.descricao,
          i.categoria || 'Lazer',
          i.valor,
          Math.min(31, Math.max(1, Number(String(i.data).slice(8, 10)) || 10))
        )
        .catch(() => {});
      assinaturasSalvas++;
    }
  }
  await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_fatura_pendente WHERE owner_key = $1`, p.ownerKey);

  return [
    ehExtrato ? `✅ *Extrato lançado!*` : `✅ *Fatura lançada!*`,
    ehExtrato
      ? `• ${lancados} movimentação(ões) anotada(s) no seu controle (${fmtBRL(valorLancado)})`
      : `• ${lancados} compra(s) anotada(s) no Cartão de Crédito (${fmtBRL(valorLancado)})`,
    assinaturasSalvas > 0 ? `• ${assinaturasSalvas} assinatura(s) guardada(s) para eu acompanhar aumentos` : '',
    `Seu resumo do mês já está atualizado. 📊`,
  ]
    .filter(Boolean)
    .join('\n');
}
