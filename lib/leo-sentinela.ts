// ============================================================
// PRIVILEGE LÉO — SENTINELA DE CONVERSAS (aprende com cada erro)
// ============================================================
// A cada 30 min (rotina "qualidade" do servidor do WhatsApp) lê as conversas novas de todos os
// clientes do Léo e procura sinais de erro:
//  • o cliente corrigindo o Léo logo depois de uma resposta ("não", "errado", "cancela", "não pedi isso")
//  • resposta proibida (instabilidade, "vou chamar a equipe", markdown quebrado)
//  • gasto anotado a partir de pergunta, pedido, negação ou compromisso
//  • lançamento com descrição estranha (frase inteira, horário cortado)
//  • o cliente repetindo a mesma mensagem (o Léo não resolveu da primeira vez)
// Cada sinal vira um registro em leo_anomalias (uma vez só) e um aviso à gestão. No painel, o caso
// pode ser marcado como resolvido depois de virar teste no banco de perguntas reais.

import crypto from 'crypto';
import { VERSAO_TERMO_LEO } from './leo-termo-versao';
import db from './prisma';
import { garantirColunaModulo, SO_ASSINATURA_LEO } from './assinatura-modulo';
import { mensagemNaoEhLancamento, negaGasto, pareceCompromissoAgenda } from './leo-premium-dia';
import { limiteLancamentoSemConfirmar } from './leo-intencao';

export type TipoAnomalia =
  | 'possivel_duplicidade'
  | 'documento_pendente'
  | 'sem_resposta'
  | 'insatisfacao'
  | 'resposta_incompativel'
  | 'correcao_cliente'
  | 'resposta_proibida'
  | 'gasto_suspeito'
  | 'lancamento_suspeito'
  | 'repeticao'
  | 'valor_absurdo'
  | 'data_suspeita';

/**
 * Lançamento com valor ou data fora da realidade, de qualquer origem (WhatsApp, boleto, extrato, fatura).
 * Casos de 10/12/2026: boleto de R$ 61 milhões (Elizabete) e extrato de dezembro gravado em janeiro (Maurício).
 */
export function problemaNoLancamento(
  l: { valor: number; data: string; origem: string; created_at: Date },
  rendaMensal: number
): 'valor_absurdo' | 'data_suspeita' | null {
  if (Number(l.valor) > limiteLancamentoSemConfirmar(rendaMensal)) return 'valor_absurdo';
  if (/^(extrato|fatura_cartao|transferencia|whatsapp|web)$/.test(String(l.origem || '')) && /^\d{4}-\d{2}-\d{2}$/.test(l.data || '')) {
    const dias = (Date.parse(`${l.data}T12:00:00Z`) - new Date(l.created_at).getTime()) / 86400000;
    // Extrato/transferência importados: movimento de mais de 75 dias antes ou do futuro
    if ((l.origem === 'extrato' || l.origem === 'transferencia') && (dias < -75 || dias > 1.5)) return 'data_suspeita';
    // Fatura: entra no vencimento (até ~40 dias à frente) ou na data da compra (pode ser antiga, se parcelada)
    if (l.origem === 'fatura_cartao' && dias > 45) return 'data_suspeita';
    // Lançamento avulso com data a mais de 1 ano de distância
    if (Math.abs(dias) > 366) return 'data_suspeita';
  }
  return null;
}

export interface MsgConversa {
  fromMe: boolean;
  texto: string;
  em: Date;
}

export interface Anomalia {
  tipo: TipoAnomalia;
  /** Mensagem do cliente que originou (ou a resposta problemática) */
  cliente: string;
  leo: string;
  em: Date;
}

const RESPOSTA_PROIBIDA = /tive uma instabilidade|vou chamar algu[eé]m da (nossa )?equipe|motor de ia oscilou|n[aã]o consigo enviar [aá]udio|\*\*|【|^\s*\|.*\|\s*$/im;
const CORRECAO = /^(n[aã]o|nao)[.!]*$|^n[aã]o\s+(?:[eé]|foi|era)\s+(?:r\$\s*)?\d|\b(errad[oa]|errou|erro\s+n[oa]|valor\s+absurdo|n[aã]o\s+(era|é|e)\s+(isso|pra|para|um)|n[aã]o\s+pedi|n[aã]o\s+foi\s+isso|n[aã]o\s+entendeu|j[aá]\s+falei|de\s+novo|denovo|cancela\s+isso|apaga\s+isso|n[aã]o\s+[eé]\s+(isso|para|pra)|n[aã]o\s+ocorreu|n[aã]o\s+teve)\b/i;
const GASTO_ANOTADO = /gasto pessoal anotado|receita pessoal anotada|gasto (pj|da empresa) anotado/i;

/** Sinais de erro numa sequência de mensagens (função pura, testada). */
export function detectarAnomaliasConversa(msgs: MsgConversa[], agora?: Date): Anomalia[] {
  const out: Anomalia[] = [];
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.fromMe) {
      if (RESPOSTA_PROIBIDA.test(m.texto)) {
        const anterior = [...msgs.slice(0, i)].reverse().find((x) => !x.fromMe);
        out.push({ tipo: 'resposta_proibida', cliente: anterior?.texto || '', leo: m.texto, em: m.em });
      }
      if (GASTO_ANOTADO.test(m.texto)) {
        const pedido = [...msgs.slice(0, i)].reverse().find((x) => !x.fromMe);
        if (pedido && (mensagemNaoEhLancamento(pedido.texto) || negaGasto(pedido.texto) || pareceCompromissoAgenda(pedido.texto))) {
          out.push({ tipo: 'gasto_suspeito', cliente: pedido.texto, leo: m.texto, em: m.em });
        }
      }
      const pedido = msgs[i-1];
      if (pedido && !pedido.fromMe && /\b(?:saldo|resumo|gasto|recibo|boleto|pagamento|irpf)\b/i.test(pedido.texto)
          && /ramo da sua empresa|qual (?:é )?o seu nome e o que|agendar uma reuni[aã]o comercial/i.test(m.texto)) {
        out.push({ tipo:'resposta_incompativel', cliente:pedido.texto, leo:m.texto, em:m.em });
      }
      continue;
    }
    // Cliente corrigindo o Léo até 5 min depois de uma resposta
    const respostaAnterior = [...msgs.slice(0, i)].reverse().find((x) => x.fromMe);
    if (/\b(?:insatisfeit[oa]|p[eé]ssimo atendimento|n[aã]o funciona|errou de novo|sempre erra|n[aã]o resolveu|j[aá] reclamei)\b/i.test(m.texto))
      out.push({tipo:'insatisfacao',cliente:m.texto,leo:respostaAnterior?.texto || '',em:m.em});
    if (agora && i === msgs.length-1 && agora.getTime()-m.em.getTime() >= 15*60000 &&
        /\?|\b(?:gastei|recebi|paguei|ajuda|saldo|resumo|anexar|corrigir|me mostre|preciso)\b/i.test(m.texto))
      out.push({tipo:'sem_resposta',cliente:m.texto,leo:'Pedido sem retorno há pelo menos 15 minutos.',em:m.em});
    if (respostaAnterior && m.em.getTime() - respostaAnterior.em.getTime() <= 5 * 60 * 1000 && CORRECAO.test(m.texto.trim())) {
      out.push({ tipo: 'correcao_cliente', cliente: m.texto, leo: respostaAnterior.texto, em: m.em });
    }
    // Mesma mensagem repetida em até 15 min
    const repetida = msgs
      .slice(0, i)
      .find((x) => !x.fromMe && x.texto.trim().length >= 8 && x.texto.trim() === m.texto.trim() && m.em.getTime() - x.em.getTime() <= 15 * 60 * 1000);
    if (repetida) {
      out.push({ tipo: 'repeticao', cliente: m.texto, leo: respostaAnterior?.texto || '', em: m.em });
    }
  }
  return out;
}

/** Descrição de lançamento que mostra que a frase do cliente foi lida errado. */
export function descricaoLancamentoSuspeita(descricao: string): boolean {
  const d = String(descricao || '');
  return (
    d.length > 70 ||
    /\b(às|as)\s*:\d|\s,\s|\bde\s*$|\bé\s*$/i.test(d) ||
    mensagemNaoEhLancamento(d) ||
    negaGasto(d) ||
    pareceCompromissoAgenda(d)
  );
}

let tabelaOk = false;
export async function ensureSentinelaTable() {
  if (tabelaOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS leo_anomalias (
      id TEXT PRIMARY KEY,
      chave TEXT UNIQUE NOT NULL,
      tipo TEXT NOT NULL,
      cliente_nome TEXT NOT NULL DEFAULT '',
      phone_final TEXT NOT NULL DEFAULT '',
      mensagem_cliente TEXT NOT NULL DEFAULT '',
      resposta_leo TEXT NOT NULL DEFAULT '',
      ocorreu_em TIMESTAMP NOT NULL,
      resolvido BOOLEAN NOT NULL DEFAULT FALSE,
      observacao TEXT,
      avisado BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  tabelaOk = true;
}

const ROTULO: Record<TipoAnomalia, string> = {
  possivel_duplicidade: 'Conferir lançamentos repetidos',
  documento_pendente: 'Comprovante sem valor associado',
  sem_resposta: 'Pedido sem retorno',
  insatisfacao: 'Cliente relatou dificuldade',
  resposta_incompativel: 'Atendimento comercial em conversa financeira',
  correcao_cliente: 'Cliente corrigiu o Léo',
  resposta_proibida: 'Resposta que não pode sair',
  gasto_suspeito: 'Gasto anotado sem ser gasto',
  lancamento_suspeito: 'Lançamento com descrição estranha',
  repeticao: 'Cliente repetiu a mensagem',
  valor_absurdo: 'Lançamento com valor fora da realidade',
  data_suspeita: 'Lançamento com data fora do lugar',
};

/**
 * Lê as conversas dos últimos `minutos` de todos os clientes do Léo, grava as anomalias novas e
 * avisa a gestão (uma mensagem com todas). Nunca manda nada para o cliente.
 */
export async function verificarConversasLeo(
  enviar: (telefone: string, texto: string) => Promise<boolean>,
  // 12h: a rotina roda das 8h às 22h; a janela longa cobre a madrugada (cada caso só entra uma vez)
  minutos = 720
): Promise<{ analisados: number; novas: number; avisou: boolean }> {
  await ensureSentinelaTable();
  await garantirColunaModulo();
  const clientes = await db.$queryRawUnsafe<Array<{ nome: string; suf: string; phone: string }>>(
    `SELECT DISTINCT ON (RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 8)) nome, phone,
            RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 8) AS suf
     FROM financas_pessoais_assinaturas
     WHERE COALESCE(phone, '') <> '' AND dados_excluidos_em IS NULL
       AND termo_versao_aceita = $1 AND ${SO_ASSINATURA_LEO}`,
    VERSAO_TERMO_LEO
  );
  const { telefoneConfereComAssinaturaPf } = await import('./financas-pessoais-aprendizado');

  const novas: Array<Anomalia & { nome: string; suf: string }> = [];
  let analisados = 0;
  for (const c of clientes) {
    if (!/^\d{8}$/.test(c.suf)) continue;
    const numero = c.phone.replace(/\D/g, '');
    if (numero.length < 10 || !(await telefoneConfereComAssinaturaPf(numero))) continue;
    const nacional = numero.length > 11 ? numero.replace(/^55/, '') : numero;
    const msgs = await db
      .$queryRawUnsafe<Array<{ from_me: boolean; text: string | null; ts: Date }>>(
        `SELECT m.from_me, m.text, m."timestamp" AS ts FROM whatsapp_messages m JOIN whatsapp_chats ch ON ch.id = m.chat_id
         WHERE COALESCE(ch.owner_id, 'default') = 'default' AND COALESCE(m.owner_id, 'default') = 'default'
           AND REGEXP_REPLACE(COALESCE(ch.phone, ''), '[^0-9]', '', 'g') = ANY($1::text[])
           AND m."timestamp" >= NOW() - ($2::int * INTERVAL '1 minute')
         ORDER BY m."timestamp" DESC LIMIT 200`,
        [nacional, `55${nacional}`],
        minutos + 10
      )
      .catch(() => []);
    msgs.reverse();
    analisados++;
    const limite = Date.now() - minutos * 60 * 1000;
    const anomalias = detectarAnomaliasConversa(
      msgs.map((m) => ({ fromMe: Boolean(m.from_me), texto: String(m.text || ''), em: new Date(m.ts) })), new Date()
    ).filter((a) => a.em.getTime() >= limite);

    // Lançamentos novos: descrição estranha (WhatsApp) e valor/data fora da realidade (qualquer origem)
    const lancs = await db
      .$queryRawUnsafe<Array<{ descricao: string; valor: number; data: string; origem: string; created_at: Date; repetido: boolean; pendente: boolean }>>(
        `SELECT descricao, valor, data, COALESCE(origem, '') AS origem, created_at,
           (valor=0 AND comprovante_data IS NOT NULL AND dedutivel_irpf AND created_at < LOCALTIMESTAMP-INTERVAL '30 minutes') pendente,
           (valor>0 AND origem='whatsapp' AND EXISTS (
             SELECT 1 FROM financas_pessoais_lancamentos a WHERE a.owner_key=l.owner_key AND a.id<>l.id
             AND a.escopo=l.escopo AND a.data=l.data AND a.tipo=l.tipo AND a.valor=l.valor
             AND LOWER(TRIM(a.descricao))=LOWER(TRIM(l.descricao)) AND a.created_at<l.created_at
           )) repetido
         FROM financas_pessoais_lancamentos l
         WHERE owner_key = $1 AND created_at >= NOW() - ($2::int * INTERVAL '1 minute')
           AND COALESCE(origem, '') NOT LIKE 'divida:%'`,
        `phone:${c.suf}`,
        minutos
      )
      .catch(() => []);
    const renda = Number(
      (
        await db
          .$queryRawUnsafe<Array<{ renda: any }>>(
            `SELECT renda_mensal AS renda FROM financas_pessoais_assinaturas
             WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
            c.suf
          )
          .catch(() => [] as Array<{ renda: any }>)
      )?.[0]?.renda || 0
    );
    let datasForaDoLugar = 0;
    for (const l of lancs) {
      const leo = `Lançamento de R$ ${Number(l.valor).toFixed(2)} em ${l.data} (${l.origem || 'sem origem'})`;
      if (l.pendente || l.repetido) {
        anomalias.push({
          tipo: l.pendente ? 'documento_pendente' : 'possivel_duplicidade',
          cliente: l.pendente ? 'Documento na Pasta IRPF' : 'Dois registros com mesma data, descrição, tipo e valor',
          leo: 'Conferir no painel antes de alterar.', em: new Date(l.created_at),
        });
      }
      if (l.origem === 'whatsapp' && descricaoLancamentoSuspeita(l.descricao)) {
        anomalias.push({ tipo: 'lancamento_suspeito', cliente: l.descricao, leo, em: new Date(l.created_at) });
      }
      const problema = problemaNoLancamento(l, renda);
      // Datas fora do lugar costumam vir em lote (um extrato inteiro): avisa no máximo 3 por cliente
      if (problema === 'data_suspeita' && ++datasForaDoLugar > 3) continue;
      if (problema) anomalias.push({ tipo: problema, cliente: l.descricao, leo, em: new Date(l.created_at) });
    }

    for (const a of anomalias) {
      const chave = crypto.createHash('sha1').update(`${c.suf}|${a.tipo}|${a.em.toISOString()}|${a.cliente}`).digest('hex');
      const inserido = await db.$executeRawUnsafe(
        `INSERT INTO leo_anomalias (id, chave, tipo, cliente_nome, phone_final, mensagem_cliente, resposta_leo, ocorreu_em, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW()) ON CONFLICT (chave) DO NOTHING`,
        crypto.randomUUID(),
        chave,
        a.tipo,
        String(c.nome || ''),
        c.suf,
        a.cliente.slice(0, 1000),
        a.leo.slice(0, 1500),
        a.em
      );
      if (Number(inserido) > 0) novas.push({ ...a, nome: c.nome, suf: c.suf });
    }
  }

  let avisou = false;
  if (novas.length) {
    const gestao = String(process.env.PRIVILEGE_WHATSAPP_GESTAO || '5546999048990').replace(/\D/g, '');
    const linhas = novas.slice(0, 8).map((a) => {
      const hora = a.em.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
      return `• *${ROTULO[a.tipo]}* — ${String(a.nome).split(/\s+/)[0]} (${hora})\n   Cliente: _${a.cliente.replace(/\s+/g, ' ').slice(0, 120)}_\n   Léo: _${a.leo.replace(/[*_]/g, '').replace(/\s+/g, ' ').slice(0, 120)}_`;
    });
    avisou = await enviar(
      gestao,
      [
        `🔍 *Sentinela do Léo — ${novas.length} possível(is) erro(s) nas conversas*`,
        ``,
        ...linhas,
        novas.length > 8 ? `\n…e mais ${novas.length - 8}.` : '',
        ``,
        `Lista completa em Assinantes PF → Erros encontrados nas conversas.`,
      ]
        .filter(Boolean)
        .join('\n')
    ).catch(() => false);
  }
  return { analisados, novas: novas.length, avisou };
}
