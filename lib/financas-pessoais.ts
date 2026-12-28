import { tratarReciboIrpf } from './leo-recibo-irpf';
import { iniciarDialogo, complementarGasto, perguntar } from './leo-dialogo';
import { parcelasDoTurno, cartaoCurto } from './leo-turnos';
import { atenderPedidoPessoal, corrigirConversa, gravarComConferencia } from './leo-atendimento';
// ============================================================
// CONTROLE FINANCEIRO PESSOAL (PF) VIA WHATSAPP + PASTA IRPF
// ============================================================
// Permite a qualquer pessoa física (ou sócio de empresa cliente) registrar
// gastos e receitas por texto, áudio ou foto no WhatsApp, acompanhar metas
// por categoria e separar automaticamente gastos dedutíveis no IRPF.

import crypto from 'crypto';
import db from './prisma';
import { apenasDigitos } from './nfse/dps';
import { generateText, stripJsonFences } from './ai-provider';
import {
  gerarPdfDossieContabilPj,
  gerarPdfOrcamentoOuReciboPj,
  gerarPdfPastaIrpf,
  gerarPdfResumoMensalPf,
} from './financas-pessoais-pdf';
import {
  DIAS_BONUS_INDICADO_PF,
  DIAS_BONUS_INDICADOR_PF,
  obterResumoIndicacoesPorTelefone,
} from './financas-pessoais-assinaturas';
import { registrarInteresseOportunidade } from './oportunidades-privilege';
import { buscarTodosUsuariosPorTelefonePf, buscarUsuariosPorTelefonePf } from './financas-pessoais-aprendizado';
import { hojeBrasilia } from './nfse/dps';
import { extrairNumeroValor } from './valor-br';
import { extrairListaLancamentos } from './leo-lista-lancamentos';
import { interpretarCorrecaoLancamento, pareceExplicacaoDeValor } from './leo-intencao';
import { chavesDoModulo, chavesDoParceiro } from './leo-compartilhamento';
import { parseNumeroFlexivel } from './valor-br';
import {
  cotacaoEmReais,
  detectarValorMoedaEstrangeira,
  formatarValorOriginal,
  linhaLimiteDiarioAposGasto,
  removerTrechoMoeda,
  tratarComandoLimiteDiario,
} from './financas-pessoais-limite-moeda';
import {
  analisarExtratoWhatsApp,
  analisarFaturaWhatsApp,
  detectarPedidoContador,
  lancarFaturaPendente,
  pareceFaturaCartao,
  pesquisarOfertasMaisBaratas,
  registrarPedidoContador,
  tratarComandoViagem,
  tratarPreferenciaAudioMatinal,
  vincularGastoViagem,
} from './financas-pessoais-premium-plus';
import {
  atualizarVencimentoUltimoBoleto,
  detectarPedidoAlertaPreco,
  extrairCodigoPagamento,
  guardarCodigoPagamento,
  lancarUltimoCodigoPagamento,
  listarCodigosPendentes,
  marcarCodigoPago,
  obterPerfilLeo,
  pararAlertasPreco,
  pareceCompromissoAgenda,
  negaGasto,
  removerTrechoNegado,
  mensagemNaoEhLancamento,
  extrairHorario,
  tratarComplementoAgenda,
  pedidoGuardarBoleto,
  registrarAlertaPreco,
  tratarComandoPerfil,
} from './leo-premium-dia';
import { limiteLancamentoSemConfirmar } from './leo-intencao';
import {
  TETO_MEI_2026,
  TETO_MEI_PROXIMO_ANO,
  aplicarRegrasPersonalizadasCategoria,
  detectarContaOuCartaoNoTexto,
  detectarEscopoPfOuPj,
  ensureFinancasPremiumTables,
  extrairOcupacaoOnboardingTexto,
  extrairParcelasRestantesTexto,
  extrairRendaEDiaOnboardingTexto,
  extrairTermoAprendizado,
  gerarDicaTempoRealPosGastoWhatsApp,
  gerarPayloadPixEmvCopiaECola,
  montarMensagemCobrancaCliente,
  obterTetoMeiPorAno,
  parseListaContasFixasTexto,
  salvarMemoriaUsuarioIa,
  sincronizarContasFixasGoogleAgenda,
} from './financas-pessoais-premium';
import {
  calcularVencimentosDivida,
  categoriaPorTipoDivida,
  ensureFinancasWealthTables,
  sincronizarBaixaParcelaDivida,
} from './financas-pessoais-wealth';
import {
  CATEGORIAS_DEDUTIVEIS_IRPF,
  avaliarDespesaDedutivelIrpf,
  montarPedidoDocumentoIrpf,
  pareceDocumentoFiscalParaAnexar,
} from './financas-pessoais-irpf';
import {
  pareceRespostaContasOnboarding,
  pareceRespostaOcupacaoOnboarding,
  pareceRespostaRendaOnboarding,
  perguntaOnboardingPf,
  proximaEtapaOnboardingPf,
  type SituacaoParametrizacaoPf,
} from './financas-pessoais-parametrizacao';
import {
  interpretarComandoObrasTexto,
  processarComandoObrasWhatsApp,
} from './financas-pessoais-obras';
import {
  interpretarComandoLogisticaTexto,
  processarComandoLogisticaWhatsApp,
} from './financas-pessoais-logistica';
import {
  interpretarComandoAgroTexto,
  pareceAnexoOuComandoAgro,
  pareceMensagemAgroLivre,
  processarComandoAgroWhatsApp,
} from './financas-pessoais-agro';
import {
  detectarAcaoRapidaConcierge,
  detectarIntencaoConcierge,
  executarAcaoRapidaConcierge,
  executarConciergeWhatsApp,
  obterUltimoPlanoConcierge,
} from './financas-pessoais-concierge';
import {
  calcularAcertoCasalWhatsApp,
  detectarPedidoAcertoCasal,
  detectarPedidoAntiGolpe,
  detectarPedidoCacadorAssinaturas,
  detectarPedidoInflacaoPessoal,
  executarCacadorAssinaturas,
  executarEscudoAntiGolpe,
  gerarRelatorioInflacaoPessoal,
  registrarItensMercadoEMedirInflacao,
} from './financas-pessoais-superpoderes';
import {
  calcularDiagnostico503020,
  detectarPedidoPlanejamentoWhatsApp,
  formatarFireWhatsApp,
  formatarProjecao12MesesWhatsApp,
  formatarQuitadorDividasWhatsApp,
  formatarRegra503020WhatsApp,
  projetarFluxoCaixa12Meses,
  simularIndependenciaFire,
  simularQuitacaoDividas,
} from './financas-pessoais-planejamento';

export const CATEGORIAS_PF = [
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Cartão de Crédito',
  'Compras',
  'Contas Fixas',
  'Juros',
  'Investimentos',
  'Previdência',
  'Salário / Pró-labore',
  'Renda Extra',
  'Outros',
] as const;

export function ehLancamentoTransferencia(l: { origem?: string | null; categoria?: string | null }): boolean {
  const orig = String(l.origem || '').trim();
  return (
    orig === 'transferencia' ||
    orig.startsWith('transferencia:') ||
    /^transfer[êe]ncia/i.test(String(l.categoria || '').trim())
  );
}

export function extrairGrupoTransferencia(origem?: string | null): string | null {
  const orig = String(origem || '').trim();
  if (!orig.startsWith('transferencia:')) return null;
  const gid = orig.slice('transferencia:'.length).trim();
  return gid || null;
}

export function resolverNomeContaBancaria(raw: string, contasCadastradas: string[] = []): string {
  const limpo = String(raw || '').trim();
  if (!limpo) return '';
  const lower = limpo.toLowerCase();
  const exata = contasCadastradas.find((c) => c.trim().toLowerCase() === lower);
  if (exata) return exata;
  const semPrefixo = lower.replace(/^conta\s+/i, '').trim();
  const parcial = contasCadastradas.find((c) => {
    const cl = c.trim().toLowerCase();
    return semPrefixo.length >= 2 && (cl === `conta ${semPrefixo}` || cl.includes(semPrefixo) || semPrefixo.includes(cl.replace(/^conta\s+/i, '').trim()));
  });
  if (parcial) return parcial;
  return detectarContaOuCartaoNoTexto(limpo) || (/^conta\s+/i.test(limpo) ? limpo : `Conta ${limpo}`);
}

export { CATEGORIAS_DEDUTIVEIS_IRPF };

let tabelasPfGarantidas = false;

export async function ensureFinancasPessoaisTables() {
  if (tabelasPfGarantidas) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_lancamentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      user_id TEXT,
      phone TEXT,
      tipo TEXT NOT NULL DEFAULT 'despesa',
      valor DOUBLE PRECISION NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Outros',
      forma_pagamento TEXT NOT NULL DEFAULT 'PIX',
      descricao TEXT NOT NULL,
      data TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pago',
      dedutivel_irpf BOOLEAN NOT NULL DEFAULT FALSE,
      origem TEXT NOT NULL DEFAULT 'whatsapp',
      comprovante_data TEXT,
      comprovante_nome TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS comprovante_data TEXT`
  );
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS comprovante_nome TEXT`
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
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS google_event_id TEXT`
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_lanc_owner_data ON financas_pessoais_lancamentos(owner_key, data DESC)`
  );
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_metas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      categoria TEXT NOT NULL,
      limite_mensal DOUBLE PRECISION NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(owner_key, categoria)
    )
  `);
  tabelasPfGarantidas = true;
}

export function normalizarOwnerKeyTelefone(phone?: string | null): string {
  const ult8 = apenasDigitos(phone || '').slice(-8);
  return ult8.length === 8 ? `phone:${ult8}` : '';
}

/**
 * Resolve as chaves de busca de um usuário logado na web:
 * une o que ele lançou pela web (user:<id>) e o que lançou pelo WhatsApp (phone:<ult8>).
 */
export async function resolverChavesFinancasUsuario(userId: string): Promise<{
  primaryKey: string;
  allKeys: string[];
  phone: string | null;
}> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, phone: true },
  });
  const phoneKey = normalizarOwnerKeyTelefone(user?.phone);
  const userKey = `user:${userId}`;
  // Se o usuário tem telefone cadastrado, prioriza phone:<ult8> como chave principal para casar 100% com o WhatsApp
  const primaryKey = phoneKey || userKey;
  const keysSet = new Set<string>([primaryKey, userKey, ...(phoneKey ? [phoneKey] : [])]);

  // Se houver cônjuge vinculado com compartilhamento ativo, une as chaves do casal.
  // Lê todas as linhas: antes o LIMIT 1 podia pegar a assinatura do próprio Maurício (sem cônjuge preenchido)
  // em vez da da Karen (que aponta para ele), e o painel dele não mostrava os dados dela (10/12/2026).
  try {
    const vinculos = await db.$queryRawUnsafe<
      Array<{ user_id: string; phone: string; conjuge_user_id: string | null; conjuge_phone: string }>
    >(
      `SELECT user_id, phone, conjuge_user_id, conjuge_phone
       FROM financas_pessoais_assinaturas
       WHERE compartilhar_financas = TRUE
         AND (user_id = $1 OR conjuge_user_id = $1)
         AND (COALESCE(conjuge_user_id, '') <> '' OR COALESCE(conjuge_phone, '') <> '')`,
      userId
    );
    for (const v of vinculos) {
      if (v.user_id) keysSet.add(`user:${v.user_id}`);
      if (v.conjuge_user_id) keysSet.add(`user:${v.conjuge_user_id}`);
      const pkTit = normalizarOwnerKeyTelefone(v.phone);
      const pkConj = normalizarOwnerKeyTelefone(v.conjuge_phone);
      if (pkTit) keysSet.add(pkTit);
      if (pkConj) keysSet.add(pkConj);
    }
  } catch {
    // tabela pode ainda não ter colunas em ambientes antigos — ignora silenciosamente
  }

  // Casal que aceitou compartilhar pelo WhatsApp (lib/leo-compartilhamento.ts)
  if (user?.phone) {
    for (const k of await chavesDoParceiro(user.phone).catch(() => [] as string[])) keysSet.add(k);
  }

  return { primaryKey, allKeys: Array.from(keysSet), phone: user?.phone || null };
}

/**
 * Lê o que o cliente já parametrizou (ocupação, renda, contas/cartões e contas fixas).
 * `keys` são as owner_keys do cliente (phone:<ult8>, user:<id>).
 */
export async function obterSituacaoParametrizacaoPf(params: {
  keys: string[];
  empregoCargo?: string | null;
  rendaMensal?: number | null;
}): Promise<SituacaoParametrizacaoPf> {
  const contar = async (sql: string) => {
    try {
      const rows = await db.$queryRawUnsafe<Array<{ qtd: number }>>(sql, params.keys);
      return Number(rows[0]?.qtd || 0);
    } catch {
      return 0; // tabela ainda não criada neste ambiente
    }
  };
  const [qtdContas, qtdCartoes, qtdContasFixas] = await Promise.all([
    contar(`SELECT COUNT(*)::int AS qtd FROM financas_pessoais_contas_bancarias WHERE owner_key = ANY($1::text[])`),
    contar(`SELECT COUNT(*)::int AS qtd FROM financas_pessoais_cartoes WHERE owner_key = ANY($1::text[])`),
    contar(
      `SELECT COUNT(*)::int AS qtd FROM financas_pessoais_recorrencias
       WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND ativo = TRUE`
    ),
  ]);
  return {
    empregoCargo: String(params.empregoCargo || ''),
    rendaMensal: Number(params.rendaMensal || 0),
    qtdContasOuCartoes: qtdContas + qtdCartoes,
    qtdContasFixas,
  };
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export function inferirCategoria(texto: string, tipo: 'despesa' | 'receita'): string {
  // Remove acentos para que \b funcione perfeitamente em palavras terminadas em vogal acentuada (ex.: "café", "chá", "metrô")
  const t = String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (tipo === 'receita') {
    if (/\b(salario|pro-?labore|holerite|pagamento\s+mensal)\b/i.test(t)) return 'Salário / Pró-labore';
    if (/\b(dividendo|rendimento|jcp|provento|fii|cdb|tesouro)\b/i.test(t)) return 'Investimentos';
    return 'Renda Extra';
  }
  // 1. Nome explícito da categoria tem prioridade máxima
  if (/\b(alimentacao|comida|mercado|supermercado|acougue|padaria|restaurante|lanche|ifood|pizza|almoco|jantar|cafe|cha|hortifruti|feira|bebida)\b/i.test(t)) return 'Alimentação';
  if (/\b(moradia|aluguel|condominio|iptu|energia|luz|agua|gas\s+de\s+cozinha|botijao|\bgas\b|internet|apartamento|casa)\b/i.test(t)) return 'Moradia';
  if (/\b(transporte|gasolina|etanol|diesel|combustivel|posto|abasteci|uber|\b99\b|metro|estacionamento|pedagio|oficina|mecanico|ipva|carro|moto|onibus)\b/i.test(t)) return 'Transporte';
  if (/\b(saude|medic[oa]?|consulta|dentista|clinica|hospital|exame|farmacia|drogaria|remedio|plano\s+de\s+saude|unimed|psicolog[oa]?|fisio|laboratorio)\b/i.test(t)) return 'Saúde';
  if (/\b(educacao|escola|faculdade|universidade|curso|mensalidade\s+escolar|colegio|pos-?grad|ingles|livro|material\s+escolar)\b/i.test(t)) return 'Educação';
  if (/\b(previdencia|pgbl|vgbl)\b/i.test(t)) return 'Previdência';
  if (/\b(lazer|cinema|viagem|hotel|\bbar\b|festa|show|netflix|spotify|disney|passeio|streaming|academia)\b/i.test(t)) return 'Lazer';
  if (/\b(juros|cobranca\s+de\s+juros|\biof\b|encargos|multa\s+por\s+atraso|\bmora\b|cheque\s+especial|rotativo|tarifa\s+bancaria)\b/i.test(t)) return 'Juros';
  if (/\b(contas?\s+fixas?|celular|telefone|vivo|claro|tim)\b/i.test(t)) return 'Contas Fixas';
  if (/\b(fatura|cartao\s+de\s+credito)\b/i.test(t) && !/\bno\s+cartao\b/i.test(t)) return 'Cartão de Crédito';
  if (/\b(investimento|investi|aporte|cdb|tesouro|acoes|fii|poupanca)\b/i.test(t)) return 'Investimentos';
  if (/\b(compras|roupa|sapato|tenis|shopping|amazon|mercado\s+livre|loja|presente)\b/i.test(t)) return 'Compras';
  return 'Outros';
}

export function inferirFormaPagamento(texto: string, padrao = 'PIX'): string {
  const t = texto.toLowerCase();
  if (/\b(credi[aá]rio|carn[eê]|promiss[oó]ria|parcelado\s+na\s+loja)\b/.test(t)) return 'Crediário';
  if (/\b(boleto|guia|darf)\b/.test(t)) return 'Boleto';
  if (/\b(d[eé]bito(\s+autom[aá]tico)?|cart[aã]o\s+de\s+d[eé]bito)\b/.test(t)) return 'Débito';
  if (/\b(dinheiro|esp[eé]cie)\b/.test(t)) return 'Dinheiro';
  if (/\bpix\b/.test(t)) return 'PIX';
  if (/\b(no\s+cr[eé]dito|cart[aã]o\s+de\s+cr[eé]dito|no\s+cart[aã]o|cart[aã]o)\b/.test(t)) return 'Cartão de Crédito';
  if (/\bcr[eé]dito\b/.test(t) && !/^\s*cr[eé]dito\s*[-–—:]/i.test(t)) return 'Cartão de Crédito';
  return padrao;
}

/** Menu numerado de categorias usado nas perguntas do Léo */
export const MENU_CATEGORIAS_LEO = [
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Compras',
  'Contas Fixas',
  'Juros',
  'Outros',
] as const;

const TEXTO_MENU_CATEGORIAS =
  `1️⃣ Alimentação · 2️⃣ Moradia · 3️⃣ Transporte\n` +
  `4️⃣ Saúde · 5️⃣ Educação · 6️⃣ Lazer\n` +
  `7️⃣ Compras · 8️⃣ Contas Fixas · 9️⃣ Juros · 🔟 Outros`;

function semAcentoMinusculo(t: string): string {
  return String(t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Interpreta a resposta à pergunta "Em qual categoria fica X?".
 * Aceita o número do menu, o nome da categoria, "categoria: X" ou uma palavra curta
 * ("mercado" → Alimentação). Categoria personalizada exige "categoria: Beleza".
 */
export function interpretarRespostaCategoria(texto: string): string | null {
  const bruto = String(texto || '').trim().replace(/^categoria[:\s]+/i, '').replace(/[.!]+$/, '').trim();
  if (!bruto) return null;
  if (/^(?:[1-9]|10)$/.test(bruto)) return MENU_CATEGORIAS_LEO[Number(bruto) - 1];
  // "8 conta fixa", "8 - contas fixas", "6) lazer": número do menu com o nome junto (caso Yasmin, 04/12/2026)
  const mNumNome = bruto.match(/^(10|[1-9])\s*[-–.)]?\s+([a-zà-ÿ\s/]{2,30})$/i);
  if (mNumNome) return MENU_CATEGORIAS_LEO[Number(mNumNome[1]) - 1];
  if (/\d/.test(bruto) || bruto.length > 30 || bruto.split(/\s+/).length > 3 || /\?/.test(bruto)) return null;

  const norm = semAcentoMinusculo(bruto);
  const doMenu = CATEGORIAS_PF.find((c) => semAcentoMinusculo(c) === norm);
  if (doMenu) return doMenu;
  const personalizada = /^categoria[:\s]+/i.test(texto.trim());
  // Uma pergunta pendente não deve capturar outro comando nem criar categorias com saudações.
  if (!personalizada && !/^[a-z]+$/.test(norm)) return null;
  if (!personalizada && /^(resumo|extrato|agenda|saldo|ajuda|menu|recibo|irpf|comprovante|anexar|cancelar|desfazer|corrigir|apagar|excluir|paguei|gastei|recebi)$/.test(norm)) return null;
  if (/^(pular|depois|agora\s+nao|nao\s+sei|tanto\s+faz|ok|sim|nao|oi|ola|obrigad[oa])$/.test(norm)) return null;

  const inferida = inferirCategoria(bruto, 'despesa');
  if (inferida !== 'Outros') return inferida;
  if (!personalizada && !/^(beleza|vestuario|assinaturas|presentes|doacoes|esporte|seguros|higiene)$/.test(norm)) return null;
  return bruto.charAt(0).toUpperCase() + bruto.slice(1).toLowerCase();
}

/**
 * Marca a próxima conta fixa em "Outros" (ainda não perguntada) e devolve a pergunta para o WhatsApp.
 * Devolve '' quando não falta classificar nenhuma.
 */
export async function perguntarProximaCategoriaContaFixa(ownerKey: string): Promise<string> {
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_recorrencias SET categoria_aguardando = FALSE WHERE owner_key = $1 AND categoria_aguardando = TRUE`,
    ownerKey
  );
  const pend = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number }>>(
    `SELECT id, descricao, valor FROM financas_pessoais_recorrencias
     WHERE owner_key = $1 AND ativo = TRUE AND tipo = 'despesa' AND categoria = 'Outros' AND categoria_perguntada = FALSE
     ORDER BY dia_vencimento ASC, valor DESC`,
    ownerKey
  );
  if (!pend[0]) return '';
  await db.$executeRawUnsafe(
    `UPDATE financas_pessoais_recorrencias SET categoria_aguardando = TRUE, categoria_perguntada = TRUE WHERE id = $1`,
    pend[0].id
  );
  const faltam = pend.length - 1;
  return [
    `🏷️ *Em qual categoria fica _${pend[0].descricao}_ (${fmtBRL(Number(pend[0].valor || 0))})?*`,
    TEXTO_MENU_CATEGORIAS,
    `_Envie o número ou o nome. Para criar uma categoria, escreva “categoria: Beleza”.${faltam > 0 ? ` Depois dessa faltam ${faltam}.` : ''} Para deixar para depois, responda “pular”._`,
  ].join('\n');
}

export type EdicaoLancamento =
  | { campo: 'valor'; valor: number }
  | { campo: 'forma'; formaPagamento: string }
  | { campo: 'categoria'; categoria: string }
  | { campo: 'descricao'; descricao: string; categoria: string };

/**
 * Entende pedidos de edição do último lançamento:
 * "editar o lançamento para mercado", "corrige o último gasto pra 60", "muda para crédito", "altera a categoria para saúde".
 */
export function interpretarEdicaoUltimoLancamento(texto: string): EdicaoLancamento | null {
  const m = String(texto || '')
    .trim()
    .match(
      /^(?:quero\s+|pode\s+|por\s+favor\s+)?(?:editar|edita|edite|alterar|altera|altere|corrigir|corrige|corrija|mudar|muda|mude|trocar|troca|troque|atualizar|atualiza|atualize)\s+(?:o\s+|a\s+)?(?:[uú]ltim[oa]\s+)?(lan[cç]amento|gasto|despesa|receita|registro|categoria|valor|descri[cç][aã]o|forma\s+de\s+pagamento)?\s*(d[oa]\s+(?:[uú]ltim[oa]\s+)?(?:lan[cç]amento|gasto|despesa|receita))?\s*(?:para|pra|p\/|como)\s+(.+?)[.!]?$/i
    );
  if (!m) return null;
  const citouLancamento = Boolean(m[1] || m[2]);
  const alvo = m[3].trim();
  if (!alvo) return null;

  if (/^(?:r\$\s*)?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?$|^(?:r\$\s*)?\d+(?:[.,]\d{1,2})?(?:\s*reais?)?$/i.test(alvo)) {
    const valor = parseValor(alvo);
    return valor > 0 ? { campo: 'valor', valor } : null;
  }
  if (/^(?:o\s+|a\s+|no\s+|na\s+)?(pix|boleto|dinheiro|d[eé]bito|cr[eé]dito|cart[aã]o(?:\s+de\s+cr[eé]dito)?|credi[aá]rio)$/i.test(alvo)) {
    return { campo: 'forma', formaPagamento: inferirFormaPagamento(alvo) };
  }
  const categoriaExata = CATEGORIAS_PF.find((c) => c.toLowerCase() === alvo.toLowerCase());
  if (categoriaExata) return { campo: 'categoria', categoria: categoriaExata };

  // Texto livre só vale quando a frase fala do lançamento ("editar o lançamento para mercado"),
  // para não confundir com "atualiza para o plano anual" e afins
  if (!citouLancamento) return null;
  const campoCitado = String(m[1] || '').toLowerCase();
  if (campoCitado === 'categoria') {
    const cat = inferirCategoria(alvo, 'despesa');
    return cat !== 'Outros' ? { campo: 'categoria', categoria: cat } : null;
  }
  if (campoCitado === 'valor' || campoCitado.startsWith('forma')) return null;
  const descricao = (alvo.charAt(0).toUpperCase() + alvo.slice(1)).slice(0, 120);
  return { campo: 'descricao', descricao, categoria: inferirCategoria(alvo, 'despesa') };
}

/**
 * Expande abreviações informais do WhatsApp brasileiro ("qto", "hj", "vc", "tbm", "pfv", "obg")
 * preservando links e códigos Pix Copia e Cola intactos.
 */
export function expandirAbreviacoesLeo(texto: string): string {
  const s = String(texto || '').trim();
  if (!s || /000201|https?:\/\//i.test(s)) return s;
  return s
    .replace(/\b(?:qto|qt|qnt)\b/gi, 'quanto')
    .replace(/\bhj\b/gi, 'hoje')
    .replace(/\bvc\b/gi, 'você')
    .replace(/\bvcs\b/gi, 'vocês')
    .replace(/\btbm?\b/gi, 'também')
    .replace(/\bpfvr?\b/gi, 'por favor')
    .replace(/\bobg\b/gi, 'obrigado');
}

/**
 * Resolve referências naturais de data em lançamentos ("ontem", "anteontem", "dia 01/12")
 * retornando a data ISO (YYYY-MM-DD) correta em vez de gravar tudo no dia atual.
 */
export function resolverDataLancamentoTexto(
  texto: string,
  dataHojeIso = hojeBrasilia()
): { dataIso: string; mudouDeHoje: boolean; rotulo: string } {
  const t = String(texto || '').toLowerCase();
  const baseMs = Date.parse(`${dataHojeIso}T12:00:00Z`);

  if (/\b(anteontem|antes\s+de\s+ontem)\b/i.test(t) && Number.isFinite(baseMs)) {
    const iso = new Date(baseMs - 2 * 86400000).toISOString().slice(0, 10);
    return { dataIso: iso, mudouDeHoje: iso !== dataHojeIso, rotulo: 'anteontem' };
  }
  if (/\bontem\b/i.test(t) && Number.isFinite(baseMs)) {
    const iso = new Date(baseMs - 86400000).toISOString().slice(0, 10);
    return { dataIso: iso, mudouDeHoje: iso !== dataHojeIso, rotulo: 'ontem' };
  }

  const mDataBr = t.match(/\b(?:dia|em|no\s+dia)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i);
  if (mDataBr) {
    const dd = Math.min(31, Math.max(1, Number(mDataBr[1])));
    const mm = Math.min(12, Math.max(1, Number(mDataBr[2])));
    const anoBase = Number(dataHojeIso.slice(0, 4));
    let yyyy = mDataBr[3] ? Number(mDataBr[3]) : anoBase;
    if (yyyy < 100) yyyy += 2000;
    const iso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    return { dataIso: iso, mudouDeHoje: iso !== dataHojeIso, rotulo: `${String(dd).padStart(2, '0')}/${String(mm).padStart(2, '0')}/${yyyy}` };
  }

  return { dataIso: dataHojeIso, mudouDeHoje: false, rotulo: 'hoje' };
}

/**
 * Descrição limpa do lançamento: tira o valor e o "R$" ("50,00 combustivel" → "Combustivel"),
 * o verbo do começo ("Gastei 98 no mercado ontem" → "Mercado"), datas naturais ("ontem", "anteontem", "hoje", "dia 01/12")
 * e a forma de pagamento/conta do fim ("no pix", "no crédito", "pela Conta Sicredi").
 * Se só sobrar o valor, devolve vazio (o chamador usa a categoria).
 */
export function limparDescricaoLancamento(texto: string): string {
  const semValor = String(texto || '')
    .replace(/(?:r\$\s*)?(?:\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:reais|real|contos?|pilas?|d[oó]lares|euros))?/i, ' ')
    .replace(/\b(?:dez[aã]o|vint[aã]o|trint[aã]o|quarent[aã]o|cinquent(?:[aã]o|inha)|sessent[aã]o|setent[aã]o|oitent[aã]o|novent[aã]o|cenz[aã]o|duzent[aã]o|trezent[aã]o|quatrocent[aã]o|quinhent[aã]o|mil[aã]o)\b/gi, ' ')
    .replace(/\b(?:antes\s+de\s+ontem|anteontem|ontem|hoje)\b/gi, ' ')
    .replace(/\b(?:dia|em|no\s+dia)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/gi, ' ')
    .replace(/^\s*(?:eu\s+)?(?:gastei|paguei|comprei|torrei|recebi|ganhei|lancei|anota(?:r)?|lan[cç]a(?:r)?)\b\s*/i, '')
    .replace(
      /\s*\b(?:no|na|pelo|pela|via|em|com|de|do|da)\s+(?:pix|cr[eé]dito|d[eé]bito|dinheiro|esp[eé]cie|boleto|cart[aã]o(?:\s+de\s+(?:cr[eé]dito|d[eé]bito))?(?:\s+[a-zà-ÿ0-9]+)?|conta(?:\s+[a-zà-ÿ0-9]+){1,2})\s*$/i,
      ''
    )
    .replace(/^\s*(?:de|no|na|em|com|um|uma|o|a)\s+/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, '')
    .trim()
    .slice(0, 120);
  return semValor ? semValor.charAt(0).toUpperCase() + semValor.slice(1) : '';
}

/**
 * Valor em dinheiro da mensagem (padrão Real). Ver lib/valor-br.ts: "1.000,50" → 1000,50 (nunca 1,50),
 * "US$ 1,000.50", "1,5 mil", "dois mil e quinhentos"; ignora datas, horas, CNPJ, arquivos e quantidades.
 */
export function parseValor(textoOriginal: string): number {
  return extrairNumeroValor(textoOriginal);
}

/** Renda mensal abaixo disso é tratada como leitura errada: o Léo pergunta em vez de gravar. */
export const RENDA_MINIMA_PLAUSIVEL = 300;

export function pedidoConfirmacaoRenda(lida: number): string {
  return [
    `🤔 Só pra eu não gravar errado: entendi *${fmtBRL(lida)}* por mês, o que parece pouco para uma renda mensal.`,
    `Me manda de novo assim, com o valor completo e o dia: _"Ganho 4.500,00 todo dia 5"_.`,
  ].join('\n');
}

export { limiteLancamentoSemConfirmar };

export function pedidoConfirmacaoValorAlto(valor: number, tipo: 'receita' | 'despesa', descricao: string): string {
  const v = String(Math.round(valor * 100) / 100).replace('.', ',');
  return [
    `🤔 *${fmtBRL(valor)}* é um valor bem alto, então ainda *não anotei*, pra não bagunçar seu controle.`,
    `Se estiver certo, mande: _"confirmo ${tipo === 'receita' ? 'recebi' : 'gastei'} ${v} ${String(descricao || '').slice(0, 40)}"_.`,
    `Se foi engano, é só me mandar o valor certo.`,
  ].join('\n');
}

// Último PDF lido (a mesma mensagem passa pela checagem de boleto e pela de anexar nota).
let ultimoTextoPdfNota: { mediaUrl: string; texto: string } | null = null;

/**
 * Texto de dentro de um PDF, só pela camada de texto (sem Vision: é rápido e não gasta cota).
 * Serve para reconhecer uma NFS-e mesmo quando o arquivo se chama "4108403...pdf".
 */
async function textoDoPdfParaNota(mediaUrl?: string | null): Promise<string> {
  const url = String(mediaUrl || '');
  if (!url.startsWith('data:application/pdf')) return '';
  if (ultimoTextoPdfNota?.mediaUrl === url) return ultimoTextoPdfNota.texto;
  const { extrairTextoPdfServidor } = await import('./financas-pessoais-fatura');
  const texto = await extrairTextoPdfServidor(url, { semVision: true }).catch(() => '');
  ultimoTextoPdfNota = { mediaUrl: url, texto };
  return texto;
}

/** Gasto dedutível das últimas 24 h ainda sem nota/recibo (o Léo pediu a NFS-e ao anotar). */
async function temGastoEsperandoNota(ownerKey: string): Promise<boolean> {
  const rows = await db
    .$queryRawUnsafe<Array<{ ok: number }>>(
      `SELECT 1 AS ok FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND dedutivel_irpf = TRUE AND tipo = 'despesa'
         AND comprovante_data IS NULL AND created_at >= NOW() - INTERVAL '24 hours'
       LIMIT 1`,
      ownerKey
    )
    .catch(() => []);
  return Boolean(rows[0]);
}

/**
 * Executa o pedido de correção do cliente sobre o que já está anotado neste mês.
 * Remove pelo valor ("tira 1.499,43 das entradas") ou apaga cópias ("vc somou duas vezes o salário").
 * Na dúvida (valores iguais de tipos diferentes), pergunta em vez de apagar.
 */
async function tratarCorrecaoDeLancamento(ownerKey: string, texto: string): Promise<string | null> {
  const pedido = interpretarCorrecaoLancamento(texto, parseValor(texto));
  if (!pedido) return null;
  await ensureFinancasPessoaisTables();
  const mes = hojeBrasilia().slice(0, 7);
  const rotulo = (tipo: string) => (tipo === 'receita' ? 'entrada' : 'gasto');
  const dataBr = (d: string) => String(d).split('-').reverse().join('/');

  if (pedido.acao === 'remover') {
    const achados = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number; tipo: string; data: string }>>(
      `SELECT id, descricao, valor, tipo, data FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND ABS(valor - $2) < 0.005 AND origem <> 'recorrencia'
         AND LEFT(data::text, 7) = $3 ${pedido.tipo ? 'AND tipo = $4' : ''}
       ORDER BY created_at DESC`,
      ...[ownerKey, pedido.valor, mes, ...(pedido.tipo ? [pedido.tipo] : [])]
    );
    if (!achados.length) {
      return `🔎 Não achei ${pedido.tipo ? `nenhum(a) ${rotulo(pedido.tipo)}` : 'nenhum lançamento'} de *${fmtBRL(pedido.valor)}* neste mês, então *não mudei nada*. Confira no painel (aba *Lançamentos*) ou me diga a descrição.`;
    }
    const tipos = new Set(achados.map((a) => a.tipo));
    if (tipos.size > 1) {
      return `Achei *${fmtBRL(pedido.valor)}* como entrada *e* como gasto neste mês. Qual eu tiro? Responda _"tira ${fmtBRL(pedido.valor)} das entradas"_ ou _"tira ${fmtBRL(pedido.valor)} dos gastos"_.`;
    }
    const alvo = achados[0];
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE id = $1 AND owner_key = $2`, alvo.id, ownerKey);
    const restam = achados.length - 1;
    return (
      `🗑️ *Pronto, tirei* ${rotulo(alvo.tipo) === 'entrada' ? 'a entrada' : 'o gasto'} de *${fmtBRL(Number(alvo.valor))}* de ${dataBr(alvo.data)} (_${String(alvo.descricao).slice(0, 60)}_).` +
      (restam > 0 ? `\nTinha ${achados.length} iguais: ficou *${restam}*. Se era para tirar todos, me mande de novo.` : '')
    );
  }

  // Um mesmo valor pode aparecer em dias diferentes ou em contas pessoais e da empresa.
  const linhas = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number; tipo: string; categoria: string; data: string; escopo: string; forma_pagamento:string; conta_ou_cartao:string; anexo:boolean; created_at: Date }>>(
    `SELECT id, descricao, valor, tipo, categoria, data, escopo, forma_pagamento, conta_ou_cartao,
            comprovante_data IS NOT NULL AS anexo, created_at FROM financas_pessoais_lancamentos
     WHERE owner_key = $1 AND origem='whatsapp' AND valor>0 AND status='pago' AND COALESCE(linha_digitavel,'')=''
       AND LEFT(data::text, 7) = $2 ${pedido.tipo ? 'AND tipo = $3' : ''}
     ORDER BY created_at ASC`,
    ...[ownerKey, mes, ...(pedido.tipo ? [pedido.tipo] : [])]
  );
  const norm = (s: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const termo = pedido.termo ? norm(pedido.termo).replace(/-/g, '') : '';
  const candidatos = termo
    ? linhas.filter((l) => norm(`${l.descricao} ${l.categoria}`).replace(/-/g, '').includes(termo))
    : linhas;
  const grupos = new Map<string, typeof linhas>();
  for (const l of candidatos) {
    const chave = JSON.stringify([l.data,l.escopo,l.tipo,l.forma_pagamento,l.conta_ou_cartao,Number(l.valor).toFixed(2),norm(l.descricao)]);
    grupos.set(chave, [...(grupos.get(chave) || []), l]);
  }
  const copias = [...grupos.values()].filter((g) => g.length > 1).flatMap((g) => g.slice(1));
  if (!copias.length) {
    return `🔎 Conferi ${pedido.termo ? `*${pedido.termo}*` : 'seus lançamentos'} deste mês e *não achei nada lançado em dobro*. Se algum valor estiver errado, me diga qual (ex.: _"tira 1.499,43 das entradas"_).`;
  }
  if (copias.length !== 1 || copias[0].anexo || !/\b(apaga|apague|apagar|remove|remova|remover|exclui|excluir|tira|tirar)\b/i.test(texto))
    return 'Encontrei uma possível repetição. Não apaguei nada. Confira em *meus lançamentos* antes de excluir.';
  const apagados = await db.$executeRawUnsafe(
    'DELETE FROM financas_pessoais_lancamentos WHERE id=$1 AND owner_key=$2 AND comprovante_data IS NULL',
    copias[0].id, ownerKey);
  if (!apagados) return 'O registro mudou. Não apaguei nada.';
  return (
    `🗑️ *Você tem razão, estava em dobro.* Apaguei ${copias.length === 1 ? 'a cópia' : `${copias.length} cópias`}:\n` +
    copias.map((c) => `• ${c.tipo === 'receita' ? '🟢' : '🔴'} ${String(c.descricao).slice(0, 60)}: ${fmtBRL(Number(c.valor))}`).join('\n') +
    `\n\nFicou só um de cada. Mande _"resumo do mês"_ para conferir.`
  );
}

/**
 * Processa comandos de Finanças Pessoais (PF) no WhatsApp:
 * - Lançar gasto/receita por texto, áudio ou foto ("Gastei 85 no mercado no crédito", "Recebi 5000 de pró-labore")
 * - Consultar resumo ("Quanto gastei este mês?", "Meu resumo pessoal", "Onde estou gastando mais?")
 * - Definir meta ("Meta de alimentação 1000")
 * - Desfazer último lançamento ("Apaga o último gasto")
 */
export async function processarComandoFinancasPessoaisWhatsApp(params: {
  chatId?: string;
  sendJid: string;
  cleanPhone: string;
  text: string;
  mediaUrl?: string | null;
  fileName?: string | null;
  enviarMensagem: (
    jid: string,
    texto: string,
    media?: { mediaType?: 'document' | 'image'; mediaUrl?: string; fileName?: string; mimeType?: string }
  ) => Promise<any>;
}): Promise<boolean> {
  const ownerKey = normalizarOwnerKeyTelefone(params.cleanPhone);
  if (!ownerKey) return false;
  const conversa = params.chatId ? {owner:ownerKey,chat:params.chatId,telefone:params.cleanPhone} : null;
  const bruto = params.text.replace(/^\[[^\]]+\]:\s*/, '').trim();
  const dialogo = conversa ? await iniciarDialogo(conversa, bruto, !!params.mediaUrl) : null;
  if (dialogo?.texto) {
    await params.enviarMensagem(params.sendJid,dialogo.texto);
    return true;
  }
  const frase = dialogo?.reescrever || bruto;
  const complemento = conversa && !params.mediaUrl && /^(gastei|comprei|paguei)\b/i.test(frase)
    ? frase.match(/\s+em\s+(?:\d{1,2}|duas|dois|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s*(?:vezes|parcelas|x)[.!]?$/i)
    : null;
  const nParcelas = complemento ? parcelasDoTurno(complemento[0]) : null;
  const limpoBruto = complemento ? frase.slice(0,complemento.index).trim() : frase;
  if (complemento && (!nParcelas || nParcelas<2 || nParcelas>36 || !/\d/.test(limpoBruto) || /\b(?:pix|dinheiro|d[eé]bito)\b/i.test(limpoBruto))) {
    await params.enviarMensagem(params.sendJid,'Confirme o valor total e a quantidade de parcelas no cartão. Ainda não registrei a compra.');
    return true;
  }
  const confirmaOutro = !params.mediaUrl && /^confirmo outro:\s*\S/i.test(limpoBruto);
  const limpo = expandirAbreviacoesLeo(confirmaOutro ? limpoBruto.replace(/^confirmo outro:\s*/i, '') : limpoBruto);
  if (!limpo && !params.mediaUrl) return false;

  // XML NF-e/NFP-e ou anexo Agro enviado sem legenda vai direto para o módulo Agro
  if (!limpo && params.mediaUrl && pareceAnexoOuComandoAgro({ texto: '', mediaUrl: params.mediaUrl, fileName: params.fileName })) {
    const usuariosMatch = await buscarUsuariosPorTelefonePf(params.cleanPhone).catch(() => []);
    const userIds = usuariosMatch.map((u) => u.id);
    const allKeysAgro = Array.from(new Set([ownerKey, ...userIds.map((id) => `user:${id}`)]));
    const { chavesDoModulo } = await import('./leo-compartilhamento');
    const escopoAgro = await chavesDoModulo(params.cleanPhone, 'agro', { ownerKey, allKeys: allKeysAgro, userId: userIds[0] || null });
    const tratadoAgroSemTexto = await processarComandoAgroWhatsApp({
      ownerKey: escopoAgro.ownerKey,
      allKeys: escopoAgro.allKeys,
      chatId: params.chatId,
      userId: escopoAgro.userId,
      cleanPhone: params.cleanPhone,
      sendJid: params.sendJid,
      texto: '',
      formaPagamento: 'PIX',
      mediaUrl: params.mediaUrl || null,
      fileName: params.fileName || null,
      apenasOperacional: escopoAgro.papel === 'operacional',
      enviarMensagem: params.enviarMensagem,
    });
    if (tratadoAgroSemTexto) return true;
  }
  if (!limpo) return false;

  const lower = limpo.toLowerCase();

  if (!params.mediaUrl) {
    const pedido = await atenderPedidoPessoal(params.cleanPhone, limpo);
    if (pedido) {
      await params.enviarMensagem(params.sendJid, pedido.texto, pedido.pdf ? {
        mediaType:'document', fileName:'Privilege_Leo_'+pedido.mes+'.pdf', mimeType:'application/pdf', mediaUrl:pedido.pdf,
      } : undefined);
      return true;
    }
    const ajuste = await corrigirConversa(ownerKey, limpo);
    if (ajuste) {
      await params.enviarMensagem(params.sendJid, ajuste);
      return true;
    }
  }

  // Resolver o anexo antes das regras de categoria ("dentista" também é uma pista de Saúde).
  if (!params.mediaUrl && /^(?:anexar|vincular|novo recibo)\s+/i.test(limpo) && !/\b(?:irpf|imposto de renda)\b/i.test(limpo)) {
    const resposta = await tratarReciboIrpf(ownerKey, limpo, undefined, conversa);
    if (resposta) {
      await params.enviarMensagem(params.sendJid, resposta);
      return true;
    }
  }

  // 0.01 PERGUNTA "O QUE VOCÊ FAZ?" / "COMO FUNCIONA?" / "QUAIS COMANDOS?"
  // Garante resposta completa, encantadora e 100% determinística (nunca cai em "vou chamar a equipe")!
  const pedeOqVoceFaz =
    !/\b(agro|fazenda|sitio|rebanho|gado|leite|safra|plantio|lcdpr|barter)\b/i.test(lower) &&
    /\b((o\s+que|tudo\s+(o\s+)?que)\s+(voc[eê]|vc)\s+(faz|sabe\s+fazer|consegue\s+fazer|pode\s+fazer)|me\s+(fala|conta|mostra|explica)\s+(tudo\s+)?(o\s+que|como)\s+(voc[eê]|vc)\s+(faz|funciona)|como\s+(voc[eê]|vc)\s+funciona|quais\s+(s[aã]o\s+)?(as\s+)?(suas\s+)?fun[cç][oõ]es|quais\s+comandos|o\s+que\s+(eu\s+)?posso\s+(te\s+)?pedir|menu\s+de\s+(ajuda|comandos|fun[cç][oõ]es))\b/i.test(
      lower
    );

  if (pedeOqVoceFaz && !/\b(?:tudo|completo|todos)\b/i.test(lower)) {
    await params.enviarMensagem(params.sendJid, [
      'Posso cuidar dos seus gastos, contas, recibos e compromissos por aqui. Pode escrever ou mandar áudio.',
      '• Para anotar: *gastei 45 no mercado*',
      '• Para conferir: *comparar meses* ou *meus hábitos*',
      '• Para planejar: *saldo 1800 até o salário dia 5*',
      '• Para baixar: *relatório executivo*',
      'Se quiser conhecer os outros recursos, peça *menu completo*.',
    ].join('\n'));
    return true;
  }
  if (pedeOqVoceFaz || lower === 'menu completo') {
    await params.enviarMensagem(
      params.sendJid,
      [
        `👋 *Eu sou o Léo, seu Assistente Financeiro, Fiscal e Concierge 360° no WhatsApp!*`,
        `Você pode falar comigo por *texto, áudio ou foto* — olha tudo que eu faço por você:`,
        ``,
        `💰 *1. Controle de Gastos, Receitas & Contas a Pagar*`,
        `• Anoto gastos e receitas na hora (por conta/cartão): _"Gastei 85 no mercado no pix pela Conta Cresol"_`,
        `• Acompanho contas a pagar e resumo: _"O que falta pagar esse mês?"_ / _"Meu resumo do mês"_`,
        ``,
        `📅 *2. Contas Fixas, Parcelas & Google Agenda*`,
        `• Cadastro todas de uma vez, dou baixa sem duplicar e conto parcelas: _"Minhas contas fixas: aluguel 1200 dia 5, internet 150 dia 10"_`,
        `• Coloco seus vencimentos no Google Agenda com alerta antes de vencer`,
        ``,
        `🧾 *3. Pasta IRPF Automática*`,
        `• Reconheço despesas dedutíveis (saúde, educação, previdência), peço sua NFS-e/recibo, guardo tudo organizado e gero o *PDF do IRPF*`,
        ``,
        `🏢 *4. Modo MEI / Pequeno Empresário (PJ separado do PF)*`,
        `• Separo caixa da empresa e pessoal (_"Tirei 2000 da empresa pra minha conta pessoal"_), controlo _"Quem me deve?"_ com cobrança Pix pronta, gero *Orçamento/Recibo em PDF*, monitoro seu *Limite MEI* e faço o _"Fechar mês da empresa"_`,
        ``,
        `🧭 *5. Concierge 360° (Pesquisa + Bolso Real)*`,
        `• Monto *viagens completas* (hotel barato, alimentação, carro vs ônibus vs aéreo), pesquiso *menor preço*, *gasto de estrada/pedágio*, *compra do mês econômica* e *financiamento vs consórcio* — já cruzando com o seu saldo real!`,
        `• Depois você pode só responder: _"Salva como sonho"_, _"Lança como conta a pagar"_, _"Joga na lista de compras"_ ou _"Manda em PDF"_`,
        ``,
        `🛡️ *6. Superpoderes Extras & Planejamento 360°*`,
        `• *Escudo Anti-Golpe:* _"Léo, esse boleto/Pix é golpe?"_ (audito na Receita Federal antes de você pagar)`,
        `• *Caçador de Assinaturas:* _"Onde posso cortar gastos?"_ (com texto pronto de renegociação)`,
        `• *Modo Casal:* _"Acerto do casal"_ (calcula o Pix exato 50/50 das contas da casa)`,
        `• *Radar de Inflação Pessoal:* compara os preços do seu supermercado mês a mês`,
        `• *Projeção 12m, 50/30/20, Dívidas & FIRE:* _"Projeção 12 meses"_, _"Como está meu 50 30 20?"_, _"Qual dívida pagar primeiro?"_ ou _"Quando alcanço minha independência financeira?"_`,
        `• *Controle de Obras (Construtor):* _"Gastei 850 de areia na obra Casa Silva"_ ou _"Cota 50 sacos de cimento"_`,
        `• *Logística & Frota:* _"Abasteci ABC-1234 150L R$ 940 km 125400"_ ou _"Frete Beltrão → Curitiba R$ 4.800"_`,
        `• *Agro, Plantio, Leite & LCDPR:* _"Comecei o plantio da soja"_, _"Ordenha hoje 680 litros com 28 vacas"_, _"Gastei 18.500 de adubo"_ ou _"Como está meu LCDPR?"_`,
        ``,
        `✨ *Quer testar agora?* Mande um gasto por áudio ou texto, ou peça algo como _"Monta uma viagem de 3 dias pra Gramado com hotel barato"_!`,
      ].join('\n')
    );
    return true;
  }

  // 0.01 Resposta a uma pergunta da agenda ("Que horas é?" / "Onde vai ser?"): completa o compromisso.
  // Vem antes de tudo: "Rua X, 120" ou "às 15h" não podem virar gasto.
  if (!params.mediaUrl) {
    const respAgenda = await tratarComplementoAgenda(ownerKey, limpo).catch(() => null);
    if (respAgenda) {
      await params.enviarMensagem(params.sendJid, respAgenda);
      return true;
    }
  }

  // 0.015 "Cancela" / "apaga" / "não era gasto" logo depois de um lançamento: apaga DE VERDADE o último
  // (caso real do Emanuel: "cancela" caía na IA, que respondia "Lançamento cancelado!" sem apagar nada)
  if (
    !params.mediaUrl &&
    /^(cancela|cancelar|cancele|desfaz|desfazer|desfa[cç]a|apaga|apagar|apague|exclui|excluir|exclua|n[aã]o\s+era\s+(um\s+)?gasto|isso\s+n[aã]o\s+[eé]\s+(um\s+)?gasto|t[aá]\s+errado|est[aá]\s+errado|errou|errado)(\s+(isso|esse|este|a[ií]|esse\s+(gasto|lan[cç]amento|valor)|o\s+que\s+voc[eê]\s+anotou))?\s*([.!,;:].*)?$/i.test(lower)
  ) {
    await ensureFinancasPessoaisTables();
    const recente = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number; tipo: string; data: string }>>(
      `SELECT id, descricao, valor, tipo, data FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND origem = 'whatsapp' AND created_at >= NOW() - INTERVAL '15 minutes'
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey
    );
    if (recente[0]) {
      const apagados = await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE id = $1`, recente[0].id);
      if (Number(apagados) > 0) {
        await params.enviarMensagem(
          params.sendJid,
          `🗑️ *Apagado:* ${recente[0].tipo === 'receita' ? 'receita' : 'gasto'} de *${fmtBRL(Number(recente[0].valor))}* (_${String(recente[0].descricao).slice(0, 80)}_). Não ficou nada registrado.`
        );
        return true;
      }
    }
  }

  // 0.0155 Correção pedida pelo cliente (caso Yasmin, 04/12/2026): "Tira o valor de 1.499,43 das entradas",
  // "vc somou duas vezes o meu salário". Antes isso virava um lançamento NOVO (de 149.943 e de R$ 2).
  if (!params.mediaUrl) {
    const respCorrecao = await tratarCorrecaoDeLancamento(ownerKey, limpo).catch(() => null);
    if (respCorrecao) {
      await params.enviarMensagem(params.sendJid, respCorrecao);
      return true;
    }
  }

  // 0.0156 Resposta à pergunta "Recebi R$ X. O que é esse valor?" (valor solto guardado há até 15 min):
  // "2" → entrada, "3" → renda, "mercado" → gasto no mercado. Outra coisa: descarta e segue normal.
  if (!params.mediaUrl) {
    const vs = await import('./leo-valor-solto');
    if (await vs.temValorPendente(ownerKey).catch(() => false)) {
      const valorPend = await vs.tirarValorPendente(ownerKey).catch(() => 0);
      const frase = valorPend > 0 ? vs.fraseDaRespostaValorSolto(limpo, valorPend) : null;
      if (frase) return processarComandoFinancasPessoaisWhatsApp({ ...params, text: frase });
    }
  }

  // 0.016 "Não teve gasto de 14 reais" / "não gastei nada": nunca vira gasto. Se houver um lançamento
  // recente com esse valor (feito por engano), apaga; o resto da frase (um compromisso) segue para a agenda.
  if (!params.mediaUrl && negaGasto(limpo)) {
    const valorNegado = parseValor(limpo);
    let resposta = `👍 Entendi: não houve gasto, então *não anotei nada*.`;
    if (valorNegado > 0) {
      await ensureFinancasPessoaisTables();
      const iguais = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number; data: string }>>(
        `SELECT id, descricao, valor, data FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND origem = 'whatsapp' AND tipo = 'despesa' AND ABS(valor - $2) < 0.005
           AND created_at >= NOW() - INTERVAL '3 days'
         ORDER BY created_at DESC`,
        ownerKey,
        valorNegado
      );
      if (iguais.length === 1) {
        await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE id = $1`, iguais[0].id);
        resposta = `🗑️ Entendi, esse gasto não aconteceu: *apaguei* o lançamento de *${fmtBRL(Number(iguais[0].valor))}* de ${String(iguais[0].data).split('-').reverse().join('/')} (_${String(iguais[0].descricao).slice(0, 60)}_).`;
      } else if (iguais.length > 1) {
        resposta = `Achei *${iguais.length} lançamentos* de ${fmtBRL(valorNegado)} nos últimos dias e não apaguei nenhum para não errar. Apague o certo no painel (aba *Lançamentos*) ou mande _"apaga o último gasto"_ se for o mais recente.`;
      } else {
        resposta = `👍 Entendi: não houve gasto de ${fmtBRL(valorNegado)}, então *não anotei nada*.`;
      }
    }
    const resto = removerTrechoNegado(limpo);
    if (resto && pareceCompromissoAgenda(resto)) {
      const hora = extrairHorario(resto);
      const jaNaAgenda = hora
        ? await db
            .$queryRawUnsafe<Array<{ titulo: string; data_hora_iso: string }>>(
              `SELECT titulo, data_hora_iso FROM financas_pessoais_lembretes
               WHERE owner_key = $1 AND concluido = FALSE AND data_hora_iso >= $2 AND data_hora_iso LIKE $3
               ORDER BY data_hora_iso ASC LIMIT 1`,
              ownerKey,
              hojeBrasilia(),
              `%T${hora}`
            )
            .catch(() => [])
        : [];
      if (jaNaAgenda[0]) {
        const d = String(jaNaAgenda[0].data_hora_iso);
        resposta += `\n📅 E o *${jaNaAgenda[0].titulo}* de ${d.slice(0, 10).split('-').reverse().join('/')} às ${d.slice(11, 16)} já está na sua agenda.`;
      } else {
        // O compromisso ainda não existe: avisa do gasto e deixa a agenda (assessor) criar o lembrete
        await params.enviarMensagem(params.sendJid, resposta);
        return false;
      }
    }
    await params.enviarMensagem(params.sendJid, resposta);
    return true;
  }

  // 0.02 Limite de gastos diário ("Meu limite diário é 150", "Quanto ainda posso gastar hoje?")
  // Vem antes do lançamento: "limite diário 150" tem número e seria anotado como gasto.
  const respLimite = await tratarComandoLimiteDiario(ownerKey, limpo).catch(() => null);
  if (respLimite) {
    await params.enviarMensagem(params.sendJid, respLimite);
    return true;
  }

  // 0.03 Recursos premium: bom dia em áudio, contador, modo viagem e fatura do cartão
  const respAudio = await tratarPreferenciaAudioMatinal(params.cleanPhone, limpo).catch(() => null);
  if (respAudio) {
    await params.enviarMensagem(params.sendJid, respAudio);
    return true;
  }

  // Versículo do dia e meditação (opcionais, consentimento separado): "VERSÍCULO SIM", "PARAR VERSÍCULOS"
  const { tratarComandoVersiculo } = await import('./leo-versiculo');
  const respVersiculo = await tratarComandoVersiculo(params.cleanPhone, limpo).catch(() => null);
  if (respVersiculo) {
    await params.enviarMensagem(params.sendJid, respVersiculo);
    return true;
  }

  // Perfil: cidade ("Moro em Chapecó-SC") e preferência de resposta ("responde sempre em áudio")
  const respPerfil = await tratarComandoPerfil(params.cleanPhone, limpo).catch(() => null);
  if (respPerfil) {
    await params.enviarMensagem(params.sendJid, respPerfil);
    return true;
  }

  // "Me avisa quando baixar": alerta de preço com pesquisa diária
  if (/\b(parar|pare|cancela|cancelar|desligar)\s+(os\s+)?alertas?\s+de\s+pre[cç]o\b/i.test(limpo)) {
    await params.enviarMensagem(params.sendJid, await pararAlertasPreco(ownerKey));
    return true;
  }
  if (!params.mediaUrl && detectarPedidoAlertaPreco(limpo)) {
    await params.enviarMensagem(params.sendJid, `🔎 Vou ver o preço de hoje e já deixo o alerta ligado…`).catch(() => {});
    const perfilAlerta = await obterPerfilLeo(params.cleanPhone).catch(() => null);
    const respAlerta = await registrarAlertaPreco({
      ownerKey,
      cleanPhone: params.cleanPhone,
      texto: limpo,
      chatId: params.chatId,
      cidade: perfilAlerta?.cidade || '',
    });
    await params.enviarMensagem(params.sendJid, respAlerta);
    return true;
  }

  // Boleto / Pix guardado para pagar no dia ("boleto da internet" com foto/PDF, ou código colado)
  if (
    pedidoGuardarBoleto(limpo, Boolean(params.mediaUrl), params.fileName) ||
    (!params.mediaUrl && /\bguarda/i.test(limpo) && extrairCodigoPagamento(limpo))
  ) {
    const respBoleto = await guardarCodigoPagamento({
      ownerKey,
      cleanPhone: params.cleanPhone,
      texto: limpo,
      mediaUrl: params.mediaUrl,
      fileName: params.fileName,
    }).catch(() => null);
    if (respBoleto) {
      await params.enviarMensagem(params.sendJid, respBoleto);
      return true;
    }
  }
  if (/^(meus\s+boletos|meus\s+c[oó]digos(\s+de\s+pagamento)?|o\s+que\s+tenho\s+(pra|para)\s+pagar\s+com\s+c[oó]digo)[?.!]?$/i.test(limpo)) {
    const lista = await listarCodigosPendentes(ownerKey).catch(() => null);
    await params.enviarMensagem(
      params.sendJid,
      lista ? `🧾 *Boletos e Pix guardados:*\n\n${lista}` : `Você não tem boletos guardados. Mande a *foto ou PDF do boleto* com a legenda _"boleto da internet"_ que eu guardo e te entrego no dia.`
    );
    return true;
  }

  // "Erro no valor" / "não é 61.270.000,11" / "o valor é 250" logo depois de um lançamento ou boleto (caso Elizabete, 10/12/2026)
  if (!params.mediaUrl) {
    const { tratarCorrecaoValor } = await import('./leo-correcao-valor');
    const respCorrecao = await tratarCorrecaoValor({
      ownerKey,
      cleanPhone: params.cleanPhone,
      texto: limpo,
      fmtBRL,
    }).catch((err) => {
      console.warn('[Léo] Falha na correção de valor:', err);
      return null;
    });
    if (respCorrecao) {
      await params.enviarMensagem(params.sendJid, respCorrecao);
      return true;
    }
  }

  if (!params.mediaUrl) {
    const respVencBoleto = await atualizarVencimentoUltimoBoleto({
      ownerKey,
      cleanPhone: params.cleanPhone,
      texto: limpo,
    }).catch(() => null);
    if (respVencBoleto) {
      await params.enviarMensagem(params.sendJid, respVencBoleto);
      return true;
    }
  }

  const pedidoContador = detectarPedidoContador(limpo);
  if (pedidoContador) {
    const donoContador = await buscarUsuariosPorTelefonePf(params.cleanPhone);
    const keysContador = donoContador[0]?.id ? [ownerKey, `user:${donoContador[0].id}`] : [ownerKey];
    const resp = await registrarPedidoContador({
      ownerKey,
      ownerKeys: keysContador,
      cleanPhone: params.cleanPhone,
      tipo: pedidoContador,
    });
    await params.enviarMensagem(params.sendJid, resp);
    return true;
  }

  // Modo viagem vem antes do Concierge: "modo viagem para Gramado" não é pedido de roteiro
  const respViagem = await tratarComandoViagem(ownerKey, limpo).catch(() => null);
  if (respViagem) {
    await params.enviarMensagem(params.sendJid, respViagem);
    return true;
  }

  const mLancarDoc = limpo.match(
    /^(?:pode\s+|sim,?\s*)?lan[cç]a(?:r)?\s+(?:a\s+|o\s+|essa\s+|esta\s+|esse\s+|este\s+|as\s+|os\s+)?(?:minha\s+|meu\s+|meus\s+)?(fatura|boleto|conta|extrato|movimenta[cç][oõ]es)(?:\s+(?:d[aeo]|do|da)\s+(.+?))?[.!]?$/i
  );
  if (mLancarDoc) {
    const tipoDoc = mLancarDoc[1].toLowerCase();
    const filtroDoc = (mLancarDoc[2] || '').trim();
    const prefereBoleto = tipoDoc === 'boleto' || tipoDoc === 'conta' || (tipoDoc !== 'extrato' && filtroDoc.length >= 3);
    const respLanc = prefereBoleto
      ? (await lancarUltimoCodigoPagamento({ ownerKey, cleanPhone: params.cleanPhone, filtro: filtroDoc })) ||
        (await lancarFaturaPendente({ ownerKey, cleanPhone: params.cleanPhone }))
      : (await lancarFaturaPendente({ ownerKey, cleanPhone: params.cleanPhone })) ||
        (await lancarUltimoCodigoPagamento({ ownerKey, cleanPhone: params.cleanPhone }));
    await params.enviarMensagem(
      params.sendJid,
      respLanc ||
        `Não tenho nenhuma fatura ou boleto recente aguardando. Me manda o *PDF ou a foto* que eu leio e já separo vencimento e categoria.`
    );
    return true;
  }

  // Fatura do cartão ou extrato bancário por PDF/foto (inclui PDFs escaneados em imagem via Vision AI)
  if (params.mediaUrl) {
    const citaFatura = pareceFaturaCartao(limpo, params.fileName);
    const citaExtrato = /\bextrato\b/i.test(`${limpo} ${params.fileName || ''}`);
    const ehPdf = params.mediaUrl.startsWith('data:application/pdf');
    const donoDoc = citaFatura || citaExtrato || ehPdf ? await buscarUsuariosPorTelefonePf(params.cleanPhone) : [];
    const keysDoc = donoDoc[0]?.id ? [ownerKey, `user:${donoDoc[0].id}`] : [ownerKey];

    if ((citaFatura || ehPdf) && !citaExtrato) {
      if (citaFatura) {
        await params.enviarMensagem(params.sendJid, `💳 Lendo sua fatura… em alguns segundos te mando o raio-X.`).catch(() => {});
      }
      const respFatura = await analisarFaturaWhatsApp({
        ownerKey,
        ownerKeys: keysDoc,
        mediaUrl: params.mediaUrl,
        fileName: params.fileName,
        texto: limpo,
        exigirPalavraFatura: !citaFatura,
      }).catch((err) => {
        console.warn('[Léo] Falha ao ler fatura:', err);
        return null;
      });
      if (respFatura) {
        await params.enviarMensagem(params.sendJid, respFatura);
        return true;
      }
    }

    if ((ehPdf || citaExtrato) && !detectarPedidoAntiGolpe(limpo)) {
      if (citaExtrato) {
        await params.enviarMensagem(params.sendJid, `📊 Lendo seu extrato… em alguns segundos te mando o resumo.`).catch(() => {});
      }
      const respExtrato = await analisarExtratoWhatsApp({
        ownerKey,
        ownerKeys: keysDoc,
        mediaUrl: params.mediaUrl,
        fileName: params.fileName,
        texto: limpo,
      }).catch((err) => {
        console.warn('[Léo] Falha ao ler extrato:', err);
        return null;
      });
      if (respExtrato) {
        await params.enviarMensagem(params.sendJid, respExtrato);
        return true;
      }
    }

    if (
      ehPdf &&
      !detectarPedidoAntiGolpe(limpo) &&
      !pareceDocumentoFiscalParaAnexar({
        texto: limpo,
        mediaUrl: params.mediaUrl,
        aguardandoNota: await temGastoEsperandoNota(ownerKey),
        textoPdf: await textoDoPdfParaNota(params.mediaUrl),
      })
    ) {
      const respBoletoPdf = await guardarCodigoPagamento({
        ownerKey,
        cleanPhone: params.cleanPhone,
        texto: limpo,
        mediaUrl: params.mediaUrl,
        fileName: params.fileName,
      }).catch(() => null);
      if (respBoletoPdf) {
        await params.enviarMensagem(params.sendJid, respBoletoPdf);
        return true;
      }
    }
  }

  // =========================================================================
  // 0.00 ENTREVISTA GUIADA CONVERSACIONAL DE BOAS-VINDAS NO WHATSAPP!
  // Preenche Emprego/Ocupação, Salário/Pró-labore (já criando a receita fixa mensal)
  // e Contas Correntes / Cartões em 3 perguntas naturais sem precisar abrir formulário!
  // =========================================================================
  const sufixoOnb = apenasDigitos(params.cleanPhone).slice(-8);
  const pedeReiniciarOnboarding =
    /\b(configurar\s+(meu\s+)?perfil|preencher\s+(meu\s+)?cadastro|fazer\s+onboarding|atualizar\s+meus?\s+dados\s+iniciais)\b/i.test(
      lower
    );

  if ( pedeReiniciarOnboarding && sufixoOnb.length === 8 ) {
    await ensureFinancasPremiumTables();
    await db
      .$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET onboarding_etapa = 1, updated_at = NOW()
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1`,
        sufixoOnb
      )
      .catch(() => {});
    await params.enviarMensagem(
      params.sendJid,
      [
        `✨ *Vamos configurar seu perfil financeiro rapidinho por aqui!*`,
        ``,
        `👉 *Pergunta 1 de 3:* Hoje você trabalha como *CLT*, é *Empresário/MEI*, *Autônomo* ou *Servidor/Aposentado*? E qual é a sua profissão ou empresa?`,
        `_(Ex.: "Sou CLT, analista na Cresol" ou "Sou empresário MEI, tenho uma loja")_`,
      ].join('\n')
    );
    return true;
  }

  // Atualização direta de salário ou emprego a qualquer momento fora do onboarding ("Meu salário é 5500 todo dia 5", "Trabalho como analista na Sicredi")
  const mSalarioDireto = limpo.match(
    /^(?:meu\s+sal[aá]rio|minha\s+renda|meu\s+pr[oó]-?labore)\s+[eé]\s+(?:de\s+)?(?:r\$\s*)?(\d[\d.,]*\s*(?:mil|k)?)(?:.*?(?<![a-zà-ÿ])dia\s+(\d{1,2}))?/i
  );
  if (mSalarioDireto && sufixoOnb.length === 8) {
    const infoRenda = extrairRendaEDiaOnboardingTexto(limpo);
    if (infoRenda.rendaMensal > 0 && infoRenda.rendaMensal < RENDA_MINIMA_PLAUSIVEL) {
      await params.enviarMensagem(params.sendJid, pedidoConfirmacaoRenda(infoRenda.rendaMensal));
      return true;
    }
    if (infoRenda.rendaMensal > 0) {
      await ensureFinancasPremiumTables();
      await db
        .$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas
           SET renda_mensal = $1, dia_pagamento = $2, updated_at = NOW()
           WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $3`,
          infoRenda.rendaMensal,
          infoRenda.diaPagamento,
          sufixoOnb
        )
        .catch(() => {});

      const dupSal = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_recorrencias
         WHERE owner_key = $1 AND tipo = 'receita' AND categoria = 'Salário / Pró-labore' AND ativo = TRUE LIMIT 1`,
        ownerKey
      );
      if (dupSal[0]?.id) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_recorrencias SET valor = $1, dia_vencimento = $2 WHERE id = $3`,
          infoRenda.rendaMensal,
          infoRenda.diaPagamento,
          dupSal[0].id
        );
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_recorrencias
            (id, owner_key, tipo, descricao, valor, categoria, forma_pagamento, dia_vencimento, ativo, created_at)
           VALUES ($1, $2, 'receita', 'Salário / Pró-labore Mensal', $3, 'Salário / Pró-labore', 'PIX', $4, TRUE, NOW())`,
          crypto.randomUUID(),
          ownerKey,
          infoRenda.rendaMensal,
          infoRenda.diaPagamento
        );
      }

      // Se o cliente respondeu dentro da etapa 2 do onboarding ("Meu pró-labore é 5.500 todo dia 5"), avança automaticamente para a etapa 3!
      let blocoProxEtapa = '';
      try {
        const stOnb = await db.$queryRawUnsafe<Array<{ id: string; onboarding_etapa: number }>>(
          `SELECT id, COALESCE(onboarding_etapa, 0)::int AS onboarding_etapa
           FROM financas_pessoais_assinaturas
           WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
          sufixoOnb
        );
        if (stOnb[0] && Number(stOnb[0].onboarding_etapa) === 2) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 3, updated_at = NOW() WHERE id = $1`,
            stOnb[0].id
          );
          blocoProxEtapa = `\n\n${perguntaOnboardingPf(3)}`;
        }
      } catch {
        // silencioso
      }

      await params.enviarMensagem(
        params.sendJid,
        `💰 *Renda principal atualizada no seu perfil!*\n• *Valor:* ${fmtBRL(infoRenda.rendaMensal)}/mês\n• *Dia do recebimento:* Todo dia ${String(infoRenda.diaPagamento).padStart(2, '0')}\n• Já deixei programado como receita fixa mensal para calcular sua sobra e Score de Saúde automaticamente!${blocoProxEtapa}`
      );
      return true;
    }
  }

  // Resposta à pergunta "Em qual categoria fica <conta fixa>?" — classifica uma por vez até não sobrar nenhuma em "Outros"
  if (limpo.length <= 40 && !params.mediaUrl) {
    let aguardando: Array<{ id: string; descricao: string; valor: number }> = [];
    try {
      await ensureFinancasPremiumTables();
      aguardando = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number }>>(
        `SELECT r.id, r.descricao, r.valor FROM financas_pessoais_recorrencias r
         WHERE r.owner_key = $1 AND r.categoria_aguardando = TRUE AND r.ativo = TRUE
           -- Um gasto lançado agora em "Outros" tem a pergunta mais recente: a resposta é dele
           AND NOT EXISTS (
             SELECT 1 FROM financas_pessoais_lancamentos l
             WHERE l.owner_key = $1 AND l.categoria = 'Outros' AND l.tipo = 'despesa'
               AND l.created_at >= NOW() - INTERVAL '10 minutes'
           )
         LIMIT 1`,
        ownerKey
      );
    } catch {
      // coluna ainda não criada neste ambiente
    }
    const contaAguardando = aguardando[0];
    if (contaAguardando) {
      if (/^(pular|depois|agora\s+n[aã]o)$/i.test(lower)) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_recorrencias SET categoria_aguardando = FALSE WHERE owner_key = $1`,
          ownerKey
        );
        await params.enviarMensagem(
          params.sendJid,
          `Tudo bem! As contas que ficaram em *Outros* você pode ajustar depois no painel, na aba *Metas, Contas Fixas & IA*.`
        );
        return true;
      }

      const novaCat = interpretarRespostaCategoria(limpo);
      if (novaCat) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_recorrencias SET categoria = $1, categoria_aguardando = FALSE WHERE id = $2`,
          novaCat,
          contaAguardando.id
        );
        // Corrige também os lançamentos já gerados desta conta fixa que estavam em "Outros"
        const avCat = avaliarDespesaDedutivelIrpf(String(contaAguardando.descricao || ''), novaCat);
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_lancamentos SET categoria = $1, dedutivel_irpf = $2
           WHERE owner_key = $3 AND origem = 'recorrencia' AND categoria = 'Outros' AND LOWER(descricao) = LOWER($4)`,
          novaCat,
          avCat.dedutivel,
          ownerKey,
          String(contaAguardando.descricao || '')
        );

        // Aprende para as próximas vezes (mesma regra usada na reclassificação de gastos)
        if (novaCat !== 'Outros') {
          const termo = extrairTermoAprendizado(String(contaAguardando.descricao || ''));
          if (termo && termo.length >= 3) {
            const jaTem = await db.$queryRawUnsafe<Array<{ id: string }>>(
              `SELECT id FROM financas_pessoais_regras_cat WHERE owner_key = $1 AND LOWER(termo) = LOWER($2) LIMIT 1`,
              ownerKey,
              termo
            );
            if (jaTem.length === 0) {
              await db.$executeRawUnsafe(
                `INSERT INTO financas_pessoais_regras_cat (id, owner_key, termo, categoria, created_at) VALUES ($1, $2, $3, $4, NOW())`,
                crypto.randomUUID(),
                ownerKey,
                termo,
                novaCat
              );
            }
          }
        }

        const proxima = await perguntarProximaCategoriaContaFixa(ownerKey);
        await params.enviarMensagem(
          params.sendJid,
          [
            `✅ *${contaAguardando.descricao}* agora está em *${novaCat}*.`,
            avCat.dedutivel ? montarPedidoDocumentoIrpf(avCat, String(contaAguardando.descricao || '')) : '',
            proxima ||
              `🎉 *Pronto! Todas as suas contas fixas estão com categoria.* Assim seu resumo do mês mostra direitinho para onde vai o dinheiro.`,
          ]
            .filter(Boolean)
            .join('\n\n')
        );
        return true;
      }
    }
  }

  // Editar o último lançamento ("editar o lançamento para mercado", "corrige o valor para 60", "muda para crédito")
  const edicao = interpretarEdicaoUltimoLancamento(limpo);
  if (edicao) {
    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasPremiumTables()]);
    const ult = await db.$queryRawUnsafe<
      Array<{ id: string; tipo: string; valor: number; categoria: string; forma_pagamento: string; descricao: string; escopo: string }>
    >(
      `SELECT id, tipo, valor, categoria, forma_pagamento, descricao, COALESCE(escopo, 'pf') AS escopo
       FROM financas_pessoais_lancamentos
       WHERE owner_key = $1
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey
    );
    const l = ult[0];
    if (!l) {
      await params.enviarMensagem(params.sendJid, `Não encontrei nenhum lançamento seu para editar ainda. 🙂`);
      return true;
    }

    let novaDescricao = String(l.descricao || '');
    let novaCategoria = String(l.categoria || 'Outros');
    let novoValor = Number(l.valor || 0);
    let novaForma = String(l.forma_pagamento || 'PIX');
    if (edicao.campo === 'valor') novoValor = edicao.valor;
    if (edicao.campo === 'forma') novaForma = edicao.formaPagamento;
    if (edicao.campo === 'categoria') novaCategoria = edicao.categoria;
    if (edicao.campo === 'descricao') {
      novaDescricao = edicao.descricao;
      // Só troca a categoria quando o novo texto indica uma ("mercado" → Alimentação)
      if (edicao.categoria !== 'Outros' && l.tipo === 'despesa') novaCategoria = edicao.categoria;
    }

    const avEd = avaliarDespesaDedutivelIrpf(novaDescricao, novaCategoria);
    const dedutivelEd = l.tipo === 'despesa' && String(l.escopo) !== 'pj' && avEd.dedutivel;
    await db.$executeRawUnsafe(
      `UPDATE financas_pessoais_lancamentos
       SET descricao = $1, categoria = $2, valor = $3, forma_pagamento = $4, dedutivel_irpf = $5
       WHERE id = $6`,
      novaDescricao,
      novaCategoria,
      novoValor,
      novaForma,
      dedutivelEd,
      l.id
    );

    const mudou = (antes: string, depois: string) => (antes !== depois ? `~${antes}~ → *${depois}*` : depois);
    await params.enviarMensagem(
      params.sendJid,
      [
        `✏️ *Lançamento atualizado!*`,
        `• *Descrição:* ${mudou(String(l.descricao || ''), novaDescricao)}`,
        `• *Categoria:* ${mudou(String(l.categoria || ''), novaCategoria)}`,
        `• *Valor:* ${mudou(fmtBRL(Number(l.valor || 0)), fmtBRL(novoValor))}`,
        `• *Forma:* ${mudou(String(l.forma_pagamento || ''), novaForma)}`,
        dedutivelEd ? `\n${montarPedidoDocumentoIrpf(avEd, novaDescricao)}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  if (sufixoOnb.length === 8) {
    try {
      const onbRows = await db.$queryRawUnsafe<
        Array<{
          id: string;
          nome: string;
          onboarding_etapa: number;
          user_id: string | null;
          emprego_cargo: string | null;
          renda_mensal: number | null;
        }>
      >(
        `SELECT id, nome, COALESCE(onboarding_etapa, 0)::int AS onboarding_etapa,
                user_id, emprego_cargo, renda_mensal
         FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
         LIMIT 1`,
        sufixoOnb
      );
      const etapaAtual = Number(onbRows[0]?.onboarding_etapa || 0);
      const primeiroNome = String(onbRows[0]?.nome || '').trim().split(/\s+/)[0] || 'Cliente';

      if (etapaAtual >= 1 && etapaAtual <= 3) {
        // Permite pular a entrevista a qualquer momento
        if (/^(pular|depois|agora\s+n[aã]o|cancelar)$/i.test(lower)) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 4, updated_at = NOW() WHERE id = $1`,
            onbRows[0].id
          );
          await params.enviarMensagem(
            params.sendJid,
            `Sem problemas, *${primeiroNome}*! Quando quiser configurar depois, é só mandar *"Configurar meu perfil"*. Já pode me mandar seus gastos, contas fixas ou áudios normalmente! 🚀`
          );
          return true;
        }

        // Cadastro em 1 mensagem ("Sou MEI, ganho 6 mil dia 5, uso Sicredi e Nubank"): começa pela
        // ocupação, então é resposta da entrevista mesmo tendo números e vírgulas como uma lista de contas
        const respostaCompletaEtapa1 =
          etapaAtual === 1 &&
          /^\s*(eu\s+)?(sou|trabalho|atuo|tenho\s+(uma\s+)?(empresa|loja|mei)|clt|mei|empres[aá]ri[oa]|aut[oô]nom[oa]|servidor[a]?|aposentad[oa])\b/i.test(lower);
        const pareceComandoDireto =
          /\b(gastei|paguei|comprei|resumo|minhas?\s+contas?\s+fixas|o\s+que\s+falta\s+pagar|indique\s+e\s+ganhe|gera\s+um\s+or[cç]amento|quem\s+me\s+deve)\b/i.test(
            lower
          ) ||
          (!respostaCompletaEtapa1 && parseListaContasFixasTexto(limpo).itens.length >= 2) ||
          // Mídia (foto/PDF) ou um gasto com valor ("Almoço 45 no pix") não é resposta de ocupação/contas
          Boolean(params.mediaUrl) ||
          // Só conta como resposta o que parece de fato ocupação (etapa 1) ou bancos/cartões (etapa 3)
          (etapaAtual === 1 && !respostaCompletaEtapa1 && !pareceRespostaOcupacaoOnboarding(limpo)) ||
          (etapaAtual === 2 && !pareceRespostaRendaOnboarding(limpo)) ||
          (etapaAtual === 3 && !pareceRespostaContasOnboarding(limpo));

        // Próxima pergunta da entrevista, pulando o que o cliente já cadastrou
        const keysOnb = [ownerKey, ...(onbRows[0].user_id ? [`user:${onbRows[0].user_id}`] : [])];
        const calcularProximaEtapa = async (
          aposEtapa: number,
          atualizado: { empregoCargo?: string; rendaMensal?: number }
        ) => {
          const situacao = await obterSituacaoParametrizacaoPf({
            keys: keysOnb,
            empregoCargo: atualizado.empregoCargo ?? onbRows[0].emprego_cargo,
            rendaMensal: atualizado.rendaMensal ?? onbRows[0].renda_mensal,
          });
          return proximaEtapaOnboardingPf(situacao, aposEtapa);
        };

        if (!pareceComandoDireto) {
          // ETAPA 1: Ocupação / Emprego / Empresa
          if (etapaAtual === 1) {
            const ocup = extrairOcupacaoOnboardingTexto(limpo);
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_assinaturas
               SET emprego_tipo = $1,
                   emprego_cargo = $2,
                   emprego_empresa = $3,
                   nome_empresa_pj = CASE WHEN $1 = 'pj_socio' THEN $3 ELSE nome_empresa_pj END,
                   updated_at = NOW()
               WHERE id = $4`,
              ocup.empregoTipo,
              ocup.empregoCargo,
              ocup.empregoEmpresa,
              onbRows[0].id
            );
            const proxEtapa1 = await calcularProximaEtapa(1, { empregoCargo: ocup.empregoCargo });
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_assinaturas SET onboarding_etapa = $1 WHERE id = $2`,
              proxEtapa1,
              onbRows[0].id
            );
            await salvarMemoriaUsuarioIa(
              ownerKey,
              'ocupacao',
              `Trabalha como ${ocup.tipoLabel} (${ocup.empregoCargo})`
            ).catch(() => {});

            // Cadastro em 1 mensagem: se a mesma resposta já trouxe renda e/ou bancos, aproveita tudo
            // agora (sem fazer o cliente repetir) e responde uma vez só com o perfil completo
            if (proxEtapa1 < 4) {
              const coletadas: string[] = [];
              const silencioso = {
                ...params,
                enviarMensagem: async (_jid: string, texto: string) => {
                  coletadas.push(texto);
                },
              };
              for (let passo = 0; passo < 2; passo++) {
                const agora = await db.$queryRawUnsafe<Array<{ etapa: number }>>(
                  `SELECT COALESCE(onboarding_etapa, 0)::int AS etapa FROM financas_pessoais_assinaturas WHERE id = $1`,
                  onbRows[0].id
                );
                const etapaAgora = Number(agora[0]?.etapa || 0);
                const respondeEssa =
                  (etapaAgora === 2 && pareceRespostaRendaOnboarding(limpo)) ||
                  (etapaAgora === 3 && pareceRespostaContasOnboarding(limpo));
                if (!respondeEssa) break;
                await processarComandoFinancasPessoaisWhatsApp(silencioso);
              }
              if (coletadas.length > 0) {
                await params.enviarMensagem(
                  params.sendJid,
                  [`✅ *Show, ${primeiroNome}!* Perfil: *${ocup.tipoLabel}* (${ocup.empregoCargo}).`, '', coletadas[coletadas.length - 1]].join('\n')
                );
                return true;
              }
            }

            await params.enviarMensagem(
              params.sendJid,
              [
                `✅ *Show, ${primeiroNome}!* Já salvei no seu perfil: *${ocup.tipoLabel}* (${ocup.empregoCargo}).`,
                ocup.empregoTipo === 'pj_socio'
                  ? `🏢 _Como você tem empresa/MEI, já ativei também o Modo Pequeno Empresário para você separar gastos PF e PJ aqui na conversa!_`
                  : '',
                ``,
                proxEtapa1 < 4
                  ? perguntaOnboardingPf(proxEtapa1)
                  : `🎉 *Pronto, seu perfil está completo!* Pode me mandar seus gastos por texto, áudio ou foto.`,
              ]
                .filter(Boolean)
                .join('\n')
            );
            return true;
          }

          // ETAPA 2: Salário / Renda Mensal + Dia do Pagamento (já cria a Receita Fixa Mensal!)
          if (etapaAtual === 2) {
            const infoRenda = extrairRendaEDiaOnboardingTexto(limpo);
            // Trava de bom senso: renda abaixo de R$ 300 é quase sempre leitura errada (Elizabete: 8.173 virou 173)
            if (infoRenda.rendaMensal > 0 && infoRenda.rendaMensal < RENDA_MINIMA_PLAUSIVEL) {
              await params.enviarMensagem(params.sendJid, pedidoConfirmacaoRenda(infoRenda.rendaMensal));
              return true;
            }
            if (infoRenda.rendaMensal > 0) {
              await ensureFinancasPremiumTables();
              await db.$executeRawUnsafe(
                `UPDATE financas_pessoais_assinaturas
                 SET renda_mensal = $1, dia_pagamento = $2, updated_at = NOW()
                 WHERE id = $3`,
                infoRenda.rendaMensal,
                infoRenda.diaPagamento,
                onbRows[0].id
              );

              // Atualiza a receita fixa se já existir (o cron pode reabrir esta pergunta) para não duplicar
              const salExistente = await db.$queryRawUnsafe<Array<{ id: string }>>(
                `SELECT id FROM financas_pessoais_recorrencias
                 WHERE owner_key = $1 AND tipo = 'receita' AND categoria = 'Salário / Pró-labore' AND ativo = TRUE LIMIT 1`,
                ownerKey
              );
              if (salExistente[0]?.id) {
                await db.$executeRawUnsafe(
                  `UPDATE financas_pessoais_recorrencias SET valor = $1, dia_vencimento = $2 WHERE id = $3`,
                  infoRenda.rendaMensal,
                  infoRenda.diaPagamento,
                  salExistente[0].id
                );
              } else {
                await db.$executeRawUnsafe(
                  `INSERT INTO financas_pessoais_recorrencias
                    (id, owner_key, tipo, descricao, valor, categoria, forma_pagamento, dia_vencimento, ativo, created_at)
                   VALUES ($1, $2, 'receita', 'Salário / Pró-labore Mensal', $3, 'Salário / Pró-labore', 'PIX', $4, TRUE, NOW())`,
                  crypto.randomUUID(),
                  ownerKey,
                  infoRenda.rendaMensal,
                  infoRenda.diaPagamento
                );
              }

              const proxEtapa2 = await calcularProximaEtapa(2, { rendaMensal: infoRenda.rendaMensal });
              await db.$executeRawUnsafe(
                `UPDATE financas_pessoais_assinaturas SET onboarding_etapa = $1 WHERE id = $2`,
                proxEtapa2,
                onbRows[0].id
              );

              await params.enviarMensagem(
                params.sendJid,
                [
                  `💰 *Perfeito!* Renda de *${fmtBRL(infoRenda.rendaMensal)}* cadastrada para todo *dia ${String(infoRenda.diaPagamento).padStart(2, '0')}* (já criei sua receita recorrente automática para projetar sua sobra todo mês!).`,
                  ``,
                  proxEtapa2 < 4
                    ? perguntaOnboardingPf(proxEtapa2)
                    : `🎉 *Pronto, seu perfil está completo!* Pode me mandar seus gastos por texto, áudio ou foto.`,
                ].join('\n')
              );
              return true;
            }
          }

          // ETAPA 3: Contas Correntes e Cartões de Crédito que o cliente usa
          if (etapaAtual === 3) {
            await Promise.all([ensureFinancasPremiumTables(), ensureFinancasWealthTables()]);
            const bancosEncontrados = Array.from(
              limpo.matchAll(
                /\b(cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|banco\s+do\s+brasil|inter|c6(?:\s+bank)?|btg|xp|mercado\s*pago|picpay|unicred|viacredi|ailos)\b/gi
              )
            );

            const cadastrados: string[] = [];
            for (const m of bancosEncontrados) {
              const nomeB = m[1];
              // Verifica se antes do nome do banco veio a palavra "cartão"
              const idx = m.index || 0;
              const prefixo = limpo.slice(Math.max(0, idx - 18), idx).toLowerCase();
              const ehCartao = /cart[aã]o|cr[eé]dito/.test(prefixo);
              // "Sicredi PF" e "Sicredi PJ" são contas diferentes: mantém o PF/PJ que vier logo depois do banco
              const sufixoTexto = limpo.slice(idx + nomeB.length, idx + nomeB.length + 16).toLowerCase();
              const escopoConta = /^\s*(?:-\s*)?(?:pj\b|pessoa\s+jur[ií]dica|empresa\b|da\s+empresa|cnpj\b|mei\b)/.test(sufixoTexto)
                ? 'PJ'
                : /^\s*(?:-\s*)?(?:pf\b|pessoa\s+f[ií]sica|pessoal\b|cpf\b)/.test(sufixoTexto)
                  ? 'PF'
                  : '';
              const labelBase = detectarContaOuCartaoNoTexto(ehCartao ? `Cartão ${nomeB}` : `Conta ${nomeB}`);
              const labelNorm = labelBase && escopoConta ? `${labelBase} ${escopoConta}` : labelBase;
              if (!labelNorm || cadastrados.includes(labelNorm)) continue;

              if (ehCartao) {
                await db.$executeRawUnsafe(
                  `INSERT INTO financas_pessoais_cartoes
                    (id, owner_key, nome, banco, limite_total, dia_fechamento, dia_vencimento, cor, created_at)
                   VALUES ($1, $2, $3, $4, 0, 3, 10, '#600000', NOW())`,
                  crypto.randomUUID(),
                  ownerKey,
                  labelNorm,
                  labelNorm.replace(/^Cart[aã]o\s+/i, '').replace(/\s+P[FJ]$/, '')
                );
              } else {
                await db.$executeRawUnsafe(
                  `INSERT INTO financas_pessoais_contas_bancarias
                    (id, owner_key, nome, banco, tipo, saldo_inicial, cor, created_at)
                   VALUES ($1, $2, $3, $4, 'corrente', 0, '#600000', NOW())`,
                  crypto.randomUUID(),
                  ownerKey,
                  labelNorm,
                  labelNorm.replace(/^Conta\s+/i, '').replace(/\s+P[FJ]$/, '')
                );
              }
              cadastrados.push(labelNorm);
            }

            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_assinaturas SET onboarding_etapa = 4, updated_at = NOW() WHERE id = $1`,
              onbRows[0].id
            );

            await params.enviarMensagem(
              params.sendJid,
              [
                `🎉 *Seu perfil financeiro está 100% configurado, ${primeiroNome}!*`,
                ...(cadastrados.length > 0
                  ? [`🏦 *Contas & Cartões ativados:* ${cadastrados.map((c) => `*${c}*`).join(', ')}`]
                  : []),
                ``,
                `🚀 *Agora é só conversar comigo normalmente por texto, áudio ou foto:*`,
                `• 📋 *Mandar suas contas fixas de uma vez:* _"Moto - 370 boleto 8x, Internet - 99 pix, todos com vencimento dia 10"_`,
                `• 💸 *Anotar gastos:* _"Almoço 45 no pix pela ${cadastrados[0] || 'Conta Cresol'}"_`,
                `• 📄 *Foto de Boleto ou Recibo Médico (IRPF):* me envie a foto que eu agendo e te mando o código de barras copia e cola!`,
                ``,
                `Se quiser já deixar suas *contas fixas do mês* organizadas por ordem de vencimento, pode me mandar a lista delas agora mesmo! 👇`,
              ].join('\n')
            );
            return true;
          }
        }
      }
    } catch {
      // segue fluxo normal se a coluna ainda estiver sendo criada
    }
  }

  // 0.0 Programa Indique e Ganhe direto no WhatsApp!
  const pedeIndique =
    /\b(indique\s+e\s+ganhe|quero\s+indicar|como\s+indicar|indicar\s+(um\s+)?amig|link\s+de\s+indica[cç][aã]o|c[oó]digo\s+de\s+indica[cç][aã]o|minhas?\s+indica[cç][oõ]es|meu\s+link\s+(pra|para)\s+indicar|ganhar\s+(1\s+)?m[eê]s\s+gr[aá]tis)\b/i.test(
      lower
    );

  if (pedeIndique) {
    const info = await obterResumoIndicacoesPorTelefone(params.cleanPhone);
    if (!info.encontrado || !info.linkIndicacao) {
      const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');
      await params.enviarMensagem(
        params.sendJid,
        [
          `🎁 *Programa Indique e Ganhe — Privilege Léo*`,
``,
          `Ainda não encontrei sua conta vinculada a este WhatsApp.`,
          `Crie sua conta grátis em ${baseUrl}/financas-pessoais e volte aqui digitando *"Indique e ganhe"* para receber seu link exclusivo!`,
        ].join('\n')
      );
      return true;
    }

    const totalDiasAmigo = 7 + DIAS_BONUS_INDICADO_PF;
    await params.enviarMensagem(
      params.sendJid,
      [
        `🎁 *Programa Indique e Ganhe — Privilege Léo*`,
``,
        `🔗 *Seu link exclusivo:* ${info.linkIndicacao}`,
        `🏷️ *Seu código:* ${info.codigoIndicacao}`,
        ``,
        `📊 *Seu placar:*`,
        `• Amigos indicados: *${info.totalIndicados}*`,
        `• Assinaturas ativadas: *${info.totalConvertidos}*`,
        `• Dias grátis ganhos: *+${info.diasGanhos} dias*`,
        ``,
        `💡 *Como funciona:* seu amigo ganha *${totalDiasAmigo} dias grátis* para testar e, quando assinar, você ganha *+${DIAS_BONUS_INDICADOR_PF} dias grátis* automaticamente (sem limite)!`,
        ``,
        `👇 *Encaminhe a mensagem abaixo direto para seus amigos:*`,
      ].join('\n')
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `Oi! Estou usando o *Privilege Léo* pelo WhatsApp para anotar gastos por áudio e foto, controlar cartões, agenda e recibos do IRPF com IA.`,
        ``,
        `Se você entrar pelo meu link, ganha *${totalDiasAmigo} dias grátis* para testar sem cartão:`,
        info.linkIndicacao,
      ].join('\n')
    );
    return true;
  }

  // 0.05 Interesse em Capital de Giro ou Consórcio de Alavancagem Patrimonial (avisa o 46 99980-0010 na hora!)
  const pedeCapitalGiro =
    /\b(simular\s+capital\s+de\s+giro|quero\s+capital\s+de\s+giro|preciso\s+de\s+capital\s+de\s+giro|cr[eé]dito\s+privilege|trocar\s+d[ií]vida\s+cara)\b/i.test(
      lower
    );
  const pedeConsorcio =
    /\b(simular\s+cons[oó]rcio|quero\s+(fazer\s+)?(um\s+)?cons[oó]rcio|cons[oó]rcio\s+(de\s+)?alavancagem|cons[oó]rcio\s+privilege|alavancar\s+(meu\s+)?patrim[oô]nio)\b/i.test(
      lower
    );

  if (pedeCapitalGiro || pedeConsorcio) {
    await ensureFinancasPessoaisTables();
    const tipoOport = pedeConsorcio ? 'consorcio' : 'capital_giro';
    const mesAtual = new Date().toISOString().slice(0, 7);
    const [rowsMes, uRows] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT tipo, valor FROM financas_pessoais_lancamentos WHERE owner_key = $1 AND data LIKE $2`,
        ownerKey,
        `${mesAtual}%`
      ),
      buscarUsuariosPorTelefonePf(params.cleanPhone).then((u) =>
        u[0]?.id
          ? db.$queryRawUnsafe<Array<{ id: string; name: string; email: string }>>(
              `SELECT id, name, email FROM "User" WHERE id = $1 LIMIT 1`,
              u[0].id
            )
          : []
      ),
    ]);
    let entrou = 0;
    let saiu = 0;
    for (const r of rowsMes) {
      if (r.tipo === 'receita') entrou += Number(r.valor || 0);
      else saiu += Number(r.valor || 0);
    }
    const valorMencionado = (() => {
      const m = limpo.match(/(?:r\$\s*)?(\d[\d.,]*)\s*(mil|k)?/i);
      if (!m) return 0;
      const base = parseValor(m[1]);
      return m[2] ? base * 1000 : base;
    })();

    const resLead = await registrarInteresseOportunidade({
      userId: uRows[0]?.id || '',
      origem: 'pf_whatsapp',
      tipo: tipoOport,
      nome: uRows[0]?.name || 'Cliente WhatsApp',
      email: uRows[0]?.email || '',
      phone: params.cleanPhone,
      valorInteresse: valorMencionado,
      modalidade: tipoOport === 'consorcio' ? 'Consórcio de Alavancagem Patrimonial' : 'Capital de Giro / Crédito',
      motivoGatilho: `Pedido direto no WhatsApp: "${limpo.slice(0, 90)}"`,
      contextoResumo: `Mês ${mesAtual}: Entrou ${fmtBRL(entrou)}, Saiu ${fmtBRL(saiu)}, Saldo ${fmtBRL(entrou - saiu)}`,
    });

    await params.enviarMensagem(
      params.sendJid,
      [
        tipoOport === 'consorcio'
          ? `🏛️ *Simulação de Consórcio Estratégico — Privilege*`
          : `💼 *Simulação de Capital de Giro / Crédito — Privilege*`,
        ``,
        `✅ Recebi seu pedido e já avisei o nosso especialista comercial agora mesmo!`,
        `Em breve ele entra em contato com uma simulação sob medida para você.`,
        ``,
        `Se preferir adiantar a conversa agora, clique aqui: ${resLead.whatsappUrl}`,
      ].join('\n')
    );
    return true;
  }

  // 0.08 Open Finance Brasil no WhatsApp ("Quanto tenho de saldo no banco?", "Limite do cartão", "Conectar banco", "Atualiza meu Nubank")
  const pedeSaldoBanco =
    /\b(saldo\s+(no|do)\s+banco|quanto\s+tenho\s+no\s+banco|saldo\s+banc[aá]rio|quanto\s+tenho\s+de\s+limite|limite\s+do\s+cart[aã]o)\b/i.test(
      lower
    );
  const pedeConectarBanco =
    /\b(como\s+conecto\s+(meu\s+)?banco|conectar\s+(meu\s+)?banco|open\s*finance|sincronizar\s+(meu\s+)?banco|atualiza\s+(meu\s+)?(banco|nubank|ita[uú]|bradesco|inter|sicoob|sicredi|caixa|santander))\b/i.test(
      lower
    );

  if (pedeSaldoBanco || pedeConectarBanco) {
    // Open Finance disponível exclusivamente para consultores / administradores
    // Confere o DDD: um número de outra região com o mesmo final não pode ver saldos bancários
    const donosTel = await buscarTodosUsuariosPorTelefonePf(params.cleanPhone);
    const idsTel = donosTel.map((u) => u.id);
    const consultorRows =
      idsTel.length > 0
        ? await db.$queryRawUnsafe<Array<{ role: string }>>(
            `SELECT role FROM "User"
             WHERE id = ANY($1::text[]) AND LOWER(COALESCE(role, '')) IN ('consultor', 'admin', 'administrador')
             LIMIT 1`,
            idsTel
          )
        : [];
    if (consultorRows.length === 0) {
      return false;
    }

    const { dispararAtualizacaoItemPluggy, obterSaldosOpenFinancePorTelefone } = await import('./open-finance-pluggy');
    const ofInfo = await obterSaldosOpenFinancePorTelefone(params.cleanPhone);
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');

    if (!ofInfo.conectado) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🏦 *Open Finance Brasil — Privilege Léo*`,
          ``,
          `Você ainda não conectou nenhum banco pelo Open Finance.`,
          `Para conectar com segurança (sem informar sua senha bancária):`,
          `1️⃣ Acesse ${baseUrl}/cliente/financas-pessoais`,
          `2️⃣ Clique no botão *🏦 Open Finance* no topo`,
          `3️⃣ Escolha seu banco (Nubank, Itaú, Bradesco, Sicoob, Inter, Caixa, BB, etc.) e autorize no app do banco!`,
          ``,
          `Depois disso, seus saldos, extratos, cartões e investimentos sincronizam automaticamente aqui!`,
        ].join('\n')
      );
      return true;
    }

    if (/\b(atualiza|sincroniz)\b/i.test(lower)) {
      for (const conn of ofInfo.conexoes) {
        await dispararAtualizacaoItemPluggy(conn.itemId).catch(() => {});
      }
    }

    const linhasContas = ofInfo.contas.map((c) =>
      c.tipo === 'CREDIT'
        ? `• 💳 *${c.instituicao} — ${c.nome}:* Fatura ${fmtBRL(Math.abs(c.saldo))} · Limite disp. ${fmtBRL(c.limiteDisponivel)}`
        : `• 🏦 *${c.instituicao} — ${c.nome}:* ${fmtBRL(c.saldo)}`
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `🏦 *Open Finance Brasil — Seus Bancos Conectados*`,
        ``,
        `💰 *Saldo consolidado em conta:* ${fmtBRL(ofInfo.saldoTotalBancos)}`,
        ...(linhasContas.length > 0 ? ['', ...linhasContas] : []),
        '',
        /\b(atualiza|sincroniz)\b/i.test(lower)
          ? `🔄 _Atualização solicitada agora nos seus bancos conectados!_`
          : `_Dica: mande "Atualiza meu banco" ou gerencie suas conexões em ${baseUrl}/cliente/financas-pessoais._`,
      ].join('\n')
    );
    return true;
  }

  // 0.09 Ensinar Categoria ("Guincho é sempre Manutenção do Carro" / "Sempre que vier Michelle coloca em Lavanderia")
  const mEnsinarCat =
    limpo.match(/^(.{2,45}?)\s+[eé]\s+sempre\s+(?:categoria\s+)?([a-zA-ZÀ-ÿ\s/]{3,35})$/i) ||
    limpo.match(/^sempre\s+que\s+(?:vier|tiver|for)\s+(.{2,45}?)\s+(?:coloca|p[oõ]e|categoriza|muda)\s+(?:em|para|pra)\s+([a-zA-ZÀ-ÿ\s/]{3,35})$/i);
  if (mEnsinarCat) {
    const termo = mEnsinarCat[1].trim().replace(/^["']|["']$/g, '').toLowerCase();
    const catEnsinada = mEnsinarCat[2].trim().replace(/[.!?]+$/, '');
    if (termo.length >= 2 && catEnsinada.length >= 3) {
      await ensureFinancasPremiumTables();
      await db.$executeRawUnsafe(
        `WITH anterior AS (
           UPDATE financas_pessoais_regras_cat SET categoria=$4,created_at=NOW()
           WHERE owner_key=$2 AND LOWER(termo)=LOWER($3) RETURNING id
         ) INSERT INTO financas_pessoais_regras_cat (id, owner_key, termo, categoria, created_at)
         SELECT $1,$2,$3,$4,NOW() WHERE NOT EXISTS(SELECT 1 FROM anterior)`,
        crypto.randomUUID(),
        ownerKey,
        termo,
        catEnsinada
      );
      await params.enviarMensagem(
        params.sendJid,
        `🧠 *Regra aprendida!* A partir de agora, sempre que aparecer *"${termo}"* nos seus gastos ou extratos, vou classificar automaticamente em *${catEnsinada}*!`
      );
      return true;
    }
  }

  // 0.10A0 Colocar vencimentos das Contas Fixas, Dívidas e Boletos no Google Agenda pelo WhatsApp!
  if (
    /\b(google\s*agenda|google\s*calendar|agenda\s+do\s+google)\b/i.test(lower) &&
    /\b(contas?\s+fixas?|vencimentos?|recorrentes?|d[ií]vidas?|parcelas?|boletos?|contas?\s+a\s+pagar)\b/i.test(lower)
  ) {
    await ensureFinancasPremiumTables();
    const {
      resolverUsuarioGoogleCalendarPorTelefone,
      sincronizarLancamentosPendentesGoogleAgenda,
    } = await import('./financas-pessoais-assessor');
    const gcalUser = await resolverUsuarioGoogleCalendarPorTelefone(params.cleanPhone);
    const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://privilegecontabilidade.cnt.br').replace(/\/$/, '');

    if (!gcalUser.userId) {
      await params.enviarMensagem(
        params.sendJid,
        `📅 Para sincronizar seus vencimentos no *Google Agenda*, conecte sua conta em ${baseUrl}/cliente/financas-pessoais (aba *Agenda, Cofre & Lista*).`
      );
      return true;
    }

    const keysSync = [ownerKey, `user:${gcalUser.userId}`];
    const [resSync, resPend] = await Promise.all([
      sincronizarContasFixasGoogleAgenda({
        userId: gcalUser.userId,
        allKeys: keysSync,
      }),
      sincronizarLancamentosPendentesGoogleAgenda({
        userId: gcalUser.userId,
        cleanPhone: params.cleanPhone,
        allKeys: keysSync,
        limit: 12,
      }),
    ]);

    if (!resSync.conectado) {
      await params.enviarMensagem(
        params.sendJid,
        `📅 Seu *Google Agenda* ainda não está conectado!\n\nPara conectar em 1 clique:\n1️⃣ Acesse ${baseUrl}/cliente/financas-pessoais\n2️⃣ Abra a aba *Agenda, Cofre & Lista*\n3️⃣ Clique em *Conectar meu Google Agenda*\n\nDepois volte aqui e mande *"Coloca minhas contas fixas no Google Agenda"*!`
      );
      return true;
    }

    const totalPend = resPend.sincronizadosAgora;
    if (resSync.totalFixas === 0 && totalPend === 0) {
      await params.enviarMensagem(
        params.sendJid,
        `📅 Seu Google Agenda está conectado, mas você ainda não tem contas fixas ou parcelas pendentes para sincronizar!\n\nMande agora: _"Minhas contas fixas: aluguel 1200 dia 5, internet 150 dia 10"_ e depois eu coloco todas lá!`
      );
      return true;
    }

    const totalNovos = resSync.sincronizadasAgora + totalPend;
    await params.enviarMensagem(
      params.sendJid,
      totalNovos > 0
        ? `📅 *Pronto! Sincronizado no seu Google Agenda:*\n• Contas fixas adicionadas: *${resSync.sincronizadasAgora}*\n• Boletos/parcelas de dívidas adicionados: *${totalPend}*\n_(Com lembrete 1 dia antes e 30, 15, 10 e 5 min antes de cada vencimento ✅)_`
        : `📅 Todas as suas *${resSync.totalFixas} conta(s) fixa(s)* e parcelas pendentes já estão sincronizadas no seu Google Agenda! ✅`
    );
    return true;
  }

  // 0.10A Consultar Contas Fixas / Recorrentes ordenadas por dia de vencimento
  const pedeListarFixas =
    /\b(quais\s+(s[aã]o\s+)?(as\s+)?(minhas\s+)?contas?\s+(fixas?|recorrentes?)|listar\s+contas?\s+(fixas?|recorrentes?)|minhas\s+contas?\s+(fixas?|recorrentes?)|ver\s+(minhas\s+)?contas?\s+(fixas?|recorrentes?)|quais\s+contas?\s+vencem|calend[aá]rio\s+de\s+contas?)\b/i.test(
      lower
    ) &&
    !/\d{2,}/.test(lower) &&
    !/^(?:remov[ea]r?|exclu[ia]r?|apag[ae]r?|tir[ae]r?|cancel[ae]r?|mud[ae]r?|alter[ae]r?|troc[ae]r?)\b/i.test(lower);

  if (pedeListarFixas) {
    await ensureFinancasPremiumTables();
    // Busca tanto pelo ownerKey do WhatsApp quanto pelo user_id vinculado ao telefone
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    const uMatch =
      sufixoTel.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const keysBusca = uMatch[0]?.id ? [ownerKey, `user:${uMatch[0].id}`] : [ownerKey];

    const recs = await db.$queryRawUnsafe<any[]>(
      `SELECT descricao, valor, dia_vencimento, categoria, tipo, forma_pagamento, conta_ou_cartao, parcelas_restantes
       FROM financas_pessoais_recorrencias
       WHERE owner_key = ANY($1::text[]) AND ativo = TRUE
       ORDER BY dia_vencimento ASC, valor DESC`,
      keysBusca
    );

    if (recs.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `📋 *Suas Contas Fixas*`,
          ``,
          `Você ainda não tem nenhuma conta fixa cadastrada!`,
          ``,
          `💡 *Você pode mandar TODAS de uma vez aqui mesmo* (por texto ou áudio) e eu já organizo em ordem de vencimento:`,
          `_"Minhas contas fixas: aluguel 1200 dia 5, internet 150 dia 10, luz 180 dia 12, academia 89,90 dia 20"_`,
        ].join('\n')
      );
      return true;
    }

    const diaHoje = new Date(Date.now() - 3 * 60 * 60 * 1000).getUTCDate();
    const despesasFixas = recs.filter((r) => r.tipo !== 'receita');
    const receitasFixas = recs.filter((r) => r.tipo === 'receita');
    const totalDespFixas = despesasFixas.reduce((a, r) => a + Number(r.valor || 0), 0);
    const totalRecFixas = receitasFixas.reduce((a, r) => a + Number(r.valor || 0), 0);

    const linhasDesp = despesasFixas.map((r) => {
      const d = Number(r.dia_vencimento || 1);
      const statusIco = d < diaHoje ? '✅' : d === diaHoje ? '🔔 *HOJE*' : '⏳';
      const fpTxt = r.forma_pagamento ? `${r.forma_pagamento}` : 'PIX';
      const contaTxt = r.conta_ou_cartao ? ` · ${r.conta_ou_cartao}` : '';
      const parcTxt = Number(r.parcelas_restantes || 0) > 0 ? ` · faltam ${r.parcelas_restantes}x` : '';
      return `• *Dia ${String(d).padStart(2, '0')}* ${statusIco} — ${r.descricao}: *${fmtBRL(Number(r.valor))}* _(${fpTxt}${contaTxt}${parcTxt} · ${r.categoria})_`;
    });
    const linhasRec = receitasFixas.map(
      (r) => `• *Dia ${String(Number(r.dia_vencimento || 1)).padStart(2, '0')}* 🟢 — ${r.descricao}: *+${fmtBRL(Number(r.valor))}*`
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `📋 *Suas Contas Fixas (ordenadas por vencimento):*`,
        ...(linhasDesp.length > 0 ? ['', ...linhasDesp, '', `💸 *Total de contas fixas/mês:* ${fmtBRL(totalDespFixas)}`] : []),
        ...(linhasRec.length > 0 ? ['', `💰 *Receitas fixas:*`, ...linhasRec, `🟢 *Total receitas fixas/mês:* ${fmtBRL(totalRecFixas)}`] : []),
        '',
        `_Dica: para adicionar mais contas, mande "Minhas contas fixas: conta 1 valor dia X, conta 2 valor dia Y"._`,
      ].join('\n')
    );
    return true;
  }

  // 0.10A2 Consultar "O que falta pagar esse mês?" / "Quais contas estão pendentes?" / "O que vence essa semana?"
  const pedeFaltaPagar =
    /\b(o\s+que\s+falta\s+pagar|quais\s+contas?\s+(est[aã]o\s+)?pendentes?|contas?\s+(a\s+pagar|pendentes?)|o\s+que\s+vence\s+(essa\s+semana|esse\s+m[eê]s|este\s+m[eê]s|hoje|amanh[aã])|boletos?\s+pendentes?|falta\s+pagar\s+quanto)\b/i.test(
      lower
    ) && !/\d{2,}/.test(lower);

  if (pedeFaltaPagar) {
    await ensureFinancasPremiumTables();
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    const uMatch =
      sufixoTel.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const keysBusca = uMatch[0]?.id ? [ownerKey, `user:${uMatch[0].id}`] : [ownerKey];
    const mesAtual = new Date().toISOString().slice(0, 7);

    const [lancsPend, recsNaoLanc] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT descricao, valor, data, forma_pagamento, conta_ou_cartao, linha_digitavel
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND status = 'pendente' AND data LIKE $2
         ORDER BY data ASC`,
        keysBusca,
        `${mesAtual}%`
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT descricao, valor, dia_vencimento, forma_pagamento, conta_ou_cartao, parcelas_restantes
         FROM financas_pessoais_recorrencias
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa' AND ultimo_mes_lancado <> $2
         ORDER BY dia_vencimento ASC`,
        keysBusca,
        mesAtual
      ),
    ]);

    const itensPendentes: Array<{
      dia: number;
      descricao: string;
      valor: number;
      detalhe: string;
    }> = [];

    for (const l of lancsPend) {
      const dia = Number(String(l.data || '').slice(8, 10)) || 10;
      const fp = String(l.forma_pagamento || 'A definir');
      const cc = l.conta_ou_cartao ? ` · ${l.conta_ou_cartao}` : '';
      itensPendentes.push({
        dia,
        descricao: String(l.descricao || 'Conta'),
        valor: Number(l.valor || 0),
        detalhe: `${fp}${cc}`,
      });
    }

    for (const r of recsNaoLanc) {
      const jaNaLista = itensPendentes.some(
        (p) => p.descricao.toLowerCase() === String(r.descricao || '').toLowerCase()
      );
      if (jaNaLista) continue;
      const dia = Number(r.dia_vencimento || 10);
      const fp = String(r.forma_pagamento || 'A definir');
      const cc = r.conta_ou_cartao ? ` · ${r.conta_ou_cartao}` : '';
      const pr = Number(r.parcelas_restantes || 0) > 0 ? ` · faltam ${r.parcelas_restantes}x` : '';
      itensPendentes.push({
        dia,
        descricao: String(r.descricao || 'Conta Fixa'),
        valor: Number(r.valor || 0),
        detalhe: `${fp}${cc}${pr}`,
      });
    }

    itensPendentes.sort((a, b) => a.dia - b.dia);

    if (itensPendentes.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        `🎉 *Tudo em dia em ${mesAtual}!* Você não tem nenhuma conta pendente para pagar neste mês.`
      );
      return true;
    }

    const totalPend = itensPendentes.reduce((acc, it) => acc + it.valor, 0);
    const linhas = itensPendentes.map(
      (it) => `• *Dia ${String(it.dia).padStart(2, '0')}* ⏳ — ${it.descricao}: *${fmtBRL(it.valor)}* _(${it.detalhe})_`
    );

    await params.enviarMensagem(
      params.sendJid,
      [
        `⏳ *O que falta pagar em ${mesAtual} (${itensPendentes.length} conta${itensPendentes.length === 1 ? '' : 's'}):*`,
        '',
        ...linhas,
        '',
        `💸 *Total pendente:* ${fmtBRL(totalPend)}`,
        `_Dica: quando pagar alguma, é só me mandar ex.: *"Paguei a ${itensPendentes[0].descricao} no pix pela Conta Cresol"* que eu dou baixa na hora sem duplicar!_`,
      ].join('\n')
    );
    return true;
  }

  // 0.10A3 Editar ou Excluir Conta Fixa pelo WhatsApp ("Muda o valor da internet fixa para 99", "Muda o vencimento da academia para dia 15", "Remove a Netflix das minhas contas fixas")
  const mExcluirFixa = limpo.match(
    /^(?:remov[ea]r?|exclu[ia]r?|apag[ae]r?|tir[ae]r?|cancel[ae]r?)\s+(?:a\s+|o\s+)?(.{2,45}?)\s+(?:das?\s+)?(?:minhas?\s+)?contas?\s+(?:fixas?|recorrentes?)$/i
  );
  if (mExcluirFixa) {
    await ensureFinancasPremiumTables();
    const alvo = mExcluirFixa[1].trim();
    const achadas = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number }>>(
      `SELECT id, descricao, valor FROM financas_pessoais_recorrencias
       WHERE owner_key = $1 AND ativo = TRUE AND LOWER(descricao) LIKE $2 LIMIT 1`,
      ownerKey,
      `%${alvo.toLowerCase()}%`
    );
    if (!achadas[0]) {
      await params.enviarMensagem(
        params.sendJid,
        `Não encontrei nenhuma conta fixa ativa com o nome *"${alvo}"*. Mande *"Minhas contas fixas"* para ver a lista.`
      );
      return true;
    }
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_recorrencias WHERE id = $1`, achadas[0].id);
    await params.enviarMensagem(
      params.sendJid,
      `🗑️ Conta fixa removida: *${achadas[0].descricao}* (${fmtBRL(Number(achadas[0].valor))}/mês).`
    );
    return true;
  }

  const mMudarVencFixa = limpo.match(
    /^(?:muda|altera|passa|troca)\s+(?:o\s+)?(?:dia\s+d[eo]\s+)?vencimento\s+(?:da\s+|do\s+|de\s+)?(.{2,45}?)\s+(?:para|pra|pro)\s+(?:o\s+)?dia\s+(\d{1,2})\b/i
  );
  if (mMudarVencFixa) {
    await ensureFinancasPremiumTables();
    const alvo = mMudarVencFixa[1].replace(/\s+fix[ao]$/i, '').trim();
    const novoDia = Math.min(31, Math.max(1, Number(mMudarVencFixa[2]) || 10));
    const achadas = await db.$queryRawUnsafe<Array<{ id: string; descricao: string }>>(
      `SELECT id, descricao FROM financas_pessoais_recorrencias
       WHERE owner_key = $1 AND ativo = TRUE AND LOWER(descricao) LIKE $2 LIMIT 1`,
      ownerKey,
      `%${alvo.toLowerCase()}%`
    );
    if (achadas[0]) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_recorrencias SET dia_vencimento = $1 WHERE id = $2`,
        novoDia,
        achadas[0].id
      );
      await params.enviarMensagem(
        params.sendJid,
        `📅 *Vencimento atualizado!* A conta fixa *${achadas[0].descricao}* agora vence todo *dia ${String(novoDia).padStart(2, '0')}*.`
      );
      return true;
    }
  }

  const mMudarValFixa = limpo.match(
    /^(?:muda|altera|atualiza|troca)\s+(?:o\s+)?valor\s+(?:da\s+|do\s+|de\s+)?(.{2,45}?)\s+(?:para|pra)\s+(?:r\$\s*)?(\d[\d.,]*)/i
  );
  if (mMudarValFixa) {
    await ensureFinancasPremiumTables();
    const alvo = mMudarValFixa[1].replace(/\s+fix[ao]$/i, '').trim();
    const novoVal = parseValor(mMudarValFixa[2]);
    if (novoVal > 0) {
      const achadas = await db.$queryRawUnsafe<Array<{ id: string; descricao: string; valor: number }>>(
        `SELECT id, descricao, valor FROM financas_pessoais_recorrencias
         WHERE owner_key = $1 AND ativo = TRUE AND LOWER(descricao) LIKE $2 LIMIT 1`,
        ownerKey,
        `%${alvo.toLowerCase()}%`
      );
      if (achadas[0]) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_recorrencias SET valor = $1 WHERE id = $2`,
          novoVal,
          achadas[0].id
        );
        await params.enviarMensagem(
          params.sendJid,
          `✏️ *Valor da conta fixa atualizado!*\n• *Conta:* ${achadas[0].descricao}\n• *De:* ${fmtBRL(Number(achadas[0].valor))} → *Para:* ${fmtBRL(novoVal)}`
        );
        return true;
      }
    }
  }

  // 0.10A4 Múltiplas Contas Correntes ("Conta Cresol, Conta Sicredi") e Cartões ("Cartão Bradesco, Cartão Itaú"):
  // Cadastrar contas/cartões, transferir entre contas e consultar saldos por conta e gastos por cartão!
  const mTransferenciaContas = limpo.match(
    /\b(?:transfer[ií]|transfer[êe]ncia(?:\s+de)?|passei|mandei|pix(?:\s+de)?)\s+(?:r\$\s*)?(\d[\d.,]*)\s+(?:da|do|de)\s+(?:a\s+|o\s+)?((?:conta\s+)?[a-zA-ZÀ-ÿ0-9\s]{2,28}?)\s+(?:para|pra|pro)\s+(?:a\s+|o\s+)?((?:conta\s+)?[a-zA-ZÀ-ÿ0-9\s]{2,28})/i
  );
  if (mTransferenciaContas) {
    const valTransf = parseValor(mTransferenciaContas[1]);
    await ensureFinancasPremiumTables();
    const contasRows = await db
      .$queryRawUnsafe<Array<{ nome: string }>>(
        `SELECT nome FROM financas_pessoais_contas_bancarias WHERE owner_key = $1`,
        ownerKey
      )
      .catch(() => []);
    const nomesContas = contasRows.map((c) => String(c.nome || '').trim()).filter(Boolean);
    const origConta = resolverNomeContaBancaria(mTransferenciaContas[2], nomesContas);
    const destConta = resolverNomeContaBancaria(mTransferenciaContas[3], nomesContas);
    if (valTransf > 0 && origConta && destConta && origConta.toLowerCase() !== destConta.toLowerCase()) {
      const hoje = hojeBrasilia();
      const origemTransf = `transferencia:${crypto.randomUUID()}`;
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', $4, 'Transferência entre Contas', 'Transferência', $5, $6, $7, 'pago', FALSE, $8, NOW())`,
        crypto.randomUUID(),
        ownerKey,
        params.cleanPhone,
        valTransf,
        origConta,
        `Transferência para ${destConta}`,
        hoje,
        origemTransf
      );
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'receita', $4, 'Transferência entre Contas', 'Transferência', $5, $6, $7, 'pago', FALSE, $8, NOW())`,
        crypto.randomUUID(),
        ownerKey,
        params.cleanPhone,
        valTransf,
        destConta,
        `Transferência vinda de ${origConta}`,
        hoje,
        origemTransf
      );
      await params.enviarMensagem(
        params.sendJid,
        `🔄 *Transferência entre contas registrada!*\n• *Valor:* ${fmtBRL(valTransf)}\n• *Saiu de:* ${origConta}\n• *Entrou em:* ${destConta}\n• *Status:* Já aparece nos lançamentos e nos saldos das contas.`
      );
      return true;
    }
  }

  // Cadastrar uma ou mais Contas Correntes ou Cartões ("Minhas contas: Conta Cresol, Conta Sicredi", "Cadastra Conta Cresol com 1500 de saldo", "Meus cartões: Cartão Bradesco, Cartão Itaú")
  const ehCadastroContasOuCartoes =
    /\b(?:cadastra(?:r)?|cria(?:r)?|adiciona(?:r)?|minhas?\s+contas?\s+(?:correntes?|banc[aá]rias?)\s*[:sã]|meus?\s+cart[oõ]es?\s*[:sã]|tenho\s+(?:a\s+)?conta\s+(?:cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|inter)|tenho\s+(?:o\s+)?cart[aã]o\s+(?:cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|inter))/i.test(
      lower
    ) ||
    (/(?:,\s*|\s+e\s+)(?:conta|cart[aã]o)\s+(?:cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|inter)/i.test(
      lower
    ) &&
      !/\b(gastei|paguei|comprei|recebi)\b/i.test(lower));

  if (ehCadastroContasOuCartoes) {
    await Promise.all([ensureFinancasPremiumTables(), ensureFinancasWealthTables()]);
    const matchesContas = Array.from(
      limpo.matchAll(
        /\bconta(?:\s+corrente|\s+poupan[cç]a)?\s+(?:da\s+|do\s+)?(cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|banco\s+do\s+brasil|inter|c6(?:\s+bank)?|btg|xp|mercado\s*pago|picpay|unicred|viacredi|ailos|[a-zA-ZÀ-ÿ0-9]{3,18})(?:\s+(?:com\s+)?(?:saldo\s+(?:de\s+)?)?(?:r\$\s*)?(\d[\d.,]*))?/gi
      )
    );
    const matchesCartoes = Array.from(
      limpo.matchAll(
        /\bcart[aã]o(?:\s+de\s+cr[eé]dito)?\s+(?:da\s+|do\s+)?(cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|banco\s+do\s+brasil|inter|c6(?:\s+bank)?|btg|xp|mercado\s*pago|picpay|unicred|viacredi|ailos|[a-zA-ZÀ-ÿ0-9]{3,18})(?:\s+(?:limite\s+(?:de\s+)?)?(?:r\$\s*)?(\d[\d.,]*))?(?:\s+(?:vence\s+)?dia\s+(\d{1,2}))?/gi
      )
    );

    const contasCriadas: string[] = [];
    const cartoesCriados: string[] = [];

    for (const mc of matchesContas) {
      const nomeNormalizado = detectarContaOuCartaoNoTexto(`Conta ${mc[1]}`) || `Conta ${mc[1].trim()}`;
      const saldoIni = mc[2] ? parseValor(mc[2]) : 0;
      const jaExiste = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_contas_bancarias WHERE owner_key = $1 AND LOWER(nome) = LOWER($2) LIMIT 1`,
        ownerKey,
        nomeNormalizado
      );
      if (jaExiste[0]?.id) {
        if (mc[2]) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_contas_bancarias SET saldo_inicial = $1 WHERE id = $2`,
            saldoIni,
            jaExiste[0].id
          );
        }
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_contas_bancarias
            (id, owner_key, nome, banco, tipo, saldo_inicial, cor, created_at)
           VALUES ($1, $2, $3, $4, 'corrente', $5, '#600000', NOW())`,
          crypto.randomUUID(),
          ownerKey,
          nomeNormalizado,
          nomeNormalizado.replace(/^Conta\s+/i, ''),
          saldoIni
        );
      }
      contasCriadas.push(saldoIni > 0 ? `*${nomeNormalizado}* (Saldo inicial: ${fmtBRL(saldoIni)})` : `*${nomeNormalizado}*`);
    }

    for (const mca of matchesCartoes) {
      const nomeCartao = detectarContaOuCartaoNoTexto(`Cartão ${mca[1]}`) || `Cartão ${mca[1].trim()}`;
      const limite = mca[2] ? parseValor(mca[2]) : 0;
      const diaVenc = mca[3] ? Math.min(31, Math.max(1, Number(mca[3]) || 10)) : 10;
      const jaExiste = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_cartoes WHERE owner_key = $1 AND LOWER(nome) = LOWER($2) LIMIT 1`,
        ownerKey,
        nomeCartao
      );
      if (jaExiste[0]?.id) {
        if (limite > 0 || mca[3]) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_cartoes SET limite_total = CASE WHEN $1 > 0 THEN $1 ELSE limite_total END, dia_vencimento = $2 WHERE id = $3`,
            limite,
            diaVenc,
            jaExiste[0].id
          );
        }
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_cartoes
            (id, owner_key, nome, banco, limite_total, dia_fechamento, dia_vencimento, cor, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, '#600000', NOW())`,
          crypto.randomUUID(),
          ownerKey,
          nomeCartao,
          nomeCartao.replace(/^Cart[aã]o\s+/i, ''),
          limite,
          Math.max(1, diaVenc - 7),
          diaVenc
        );
      }
      cartoesCriados.push(
        limite > 0 ? `*${nomeCartao}* (Limite ${fmtBRL(limite)} · Vence dia ${diaVenc})` : `*${nomeCartao}*`
      );
    }

    if (contasCriadas.length > 0 || cartoesCriados.length > 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🏦 *Contas e Cartões cadastrados com sucesso!*`,
          ...(contasCriadas.length > 0 ? ['', `💰 *Contas Correntes:*`, ...contasCriadas.map((c) => `• ${c}`)] : []),
          ...(cartoesCriados.length > 0 ? ['', `💳 *Cartões:*`, ...cartoesCriados.map((c) => `• ${c}`)] : []),
          '',
          `💡 _Agora basta citar a conta ou cartão ao lançar (ex.: "Paguei 150 de luz pela Conta Cresol", "Recebi 2500 na Conta Sicredi" ou "Mercado 280 no Cartão Bradesco")!_`,
        ].join('\n')
      );
      return true;
    }
  }

  // Consultar saldos das Contas Correntes e gastos por Cartão ("Quanto tenho em cada conta?", "Minhas contas correntes", "Meus cartões", "Saldo da Conta Cresol")
  const pedeConsultarContasOuCartoes =
    /\b(quanto\s+tenho\s+em\s+cada\s+conta|minhas?\s+contas?\s+(correntes?|banc[aá]rias?)|saldo\s+das?\s+(minhas?\s+)?contas?|saldo\s+da\s+conta\s+[a-zA-ZÀ-ÿ]+|meus?\s+cart[oõ]es|gastos?\s+por\s+(conta|cart[aã]o)|fatura\s+do\s+cart[aã]o)\b/i.test(
      lower
    );

  if (pedeConsultarContasOuCartoes) {
    await Promise.all([ensureFinancasPremiumTables(), ensureFinancasWealthTables()]);
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    const uMatch =
      sufixoTel.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const keysBusca = uMatch[0]?.id ? [ownerKey, `user:${uMatch[0].id}`] : [ownerKey];
    const mesAtual = new Date().toISOString().slice(0, 7);

    const [contasRaw, cartoesRaw, movTotalRaw, movMesRaw] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_contas_bancarias WHERE owner_key = ANY($1::text[]) ORDER BY created_at ASC`,
        keysBusca
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_cartoes WHERE owner_key = ANY($1::text[]) ORDER BY created_at ASC`,
        keysBusca
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT conta_ou_cartao, tipo, COALESCE(SUM(valor), 0) AS total
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND status = 'pago' AND conta_ou_cartao <> ''
         GROUP BY conta_ou_cartao, tipo`,
        keysBusca
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT conta_ou_cartao, tipo, COALESCE(SUM(valor), 0) AS total
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND data LIKE $2 AND conta_ou_cartao <> ''
         GROUP BY conta_ou_cartao, tipo`,
        keysBusca,
        `${mesAtual}%`
      ),
    ]);

    const linhasContas: string[] = [];
    for (const c of contasRaw) {
      const nomeC = String(c.nome || '').trim();
      const saldoIni = Number(c.saldo_inicial || 0);
      let ent = 0;
      let sai = 0;
      for (const m of movTotalRaw) {
        if (String(m.conta_ou_cartao || '').toLowerCase() === nomeC.toLowerCase()) {
          if (m.tipo === 'receita') ent += Number(m.total || 0);
          else sai += Number(m.total || 0);
        }
      }
      linhasContas.push(`• 🏦 *${nomeC}:* Saldo *${fmtBRL(saldoIni + ent - sai)}* _(Entrou ${fmtBRL(ent)} · Saiu ${fmtBRL(sai)})_`);
    }

    const linhasCartoes: string[] = [];
    for (const ca of cartoesRaw) {
      const nomeCa = String(ca.nome || '').trim();
      let gastoMes = 0;
      for (const m of movMesRaw) {
        if (String(m.conta_ou_cartao || '').toLowerCase() === nomeCa.toLowerCase() && m.tipo === 'despesa') {
          gastoMes += Number(m.total || 0);
        }
      }
      const lim = Number(ca.limite_total || 0);
      linhasCartoes.push(
        `• 💳 *${nomeCa}:* Gasto em ${mesAtual}: *${fmtBRL(gastoMes)}*${lim > 0 ? ` _(Limite disp.: ${fmtBRL(Math.max(0, lim - gastoMes))})_` : ''} · Vence dia ${ca.dia_vencimento}`
      );
    }

    for (const m of movMesRaw) {
      const cc = String(m.conta_ou_cartao || '').trim();
      if (!cc) continue;
      const jaListado =
        contasRaw.some((c) => String(c.nome).toLowerCase() === cc.toLowerCase()) ||
        cartoesRaw.some((c) => String(c.nome).toLowerCase() === cc.toLowerCase());
      if (!jaListado && m.tipo === 'despesa') {
        if (/^cart[aã]o/i.test(cc)) {
          linhasCartoes.push(`• 💳 *${cc}:* Gasto em ${mesAtual}: *${fmtBRL(Number(m.total || 0))}*`);
        } else {
          linhasContas.push(`• 🏦 *${cc}:* Movimentado em ${mesAtual}: *${fmtBRL(Number(m.total || 0))}*`);
        }
      }
    }

    if (linhasContas.length === 0 && linhasCartoes.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🏦 *Suas Contas Correntes & Cartões*`,
          ``,
          `Você ainda não cadastrou suas contas ou cartões!`,
          `Pode mandar todas de uma vez aqui mesmo:`,
          `• _"Minhas contas: Conta Cresol com 2500, Conta Sicredi com 1800"_`,
          `• _"Meus cartões: Cartão Bradesco limite 5000 dia 10, Cartão Itaú limite 4000 dia 15"_`,
        ].join('\n')
      );
      return true;
    }

    await params.enviarMensagem(
      params.sendJid,
      [
        `🏦 *Resumo por Conta Corrente e Cartão (${mesAtual}):*`,
        ...(linhasContas.length > 0 ? ['', `💰 *Contas Correntes:*`, ...linhasContas] : []),
        ...(linhasCartoes.length > 0 ? ['', `💳 *Cartões de Crédito:*`, ...linhasCartoes] : []),
        '',
        `_Dica: para cadastrar mais contas ou transferir, mande ex.: "Cadastra Conta Sicoob com 1000" ou "Transferi 500 da Conta Sicredi pra Conta Cresol"._`,
      ].join('\n')
    );
    return true;
  }

  // =====================================================================
  // 0.10A5 PACOTE PEQUENO EMPRESÁRIO (PJ / MEI NO MESMO WHATSAPP!)
  // - Retirada de Sócio / Pró-labore automática (Saída PJ -> Entrada PF)
  // - "Quem me deve?" / Contas a Receber + Mensagem de Cobrança pronta
  // - Orçamento / Recibo em PDF timbrado em 10 segundos
  // - "Quanto minha empresa lucrou esse mês?" / Resumo da Empresa (PJ)
  // =====================================================================

  // A) Retirada de Sócio / Pró-labore ("Tirei 3000 da empresa pra minha conta pessoal", "Retirada de sócio de 2500 da Conta Sicredi PJ pra Conta Cresol")
  const mRetiradaSocio = limpo.match(
    /\b(?:tirei|retirei|transferi|passei|paguei\s+meu\s+pr[oó]-?labore\s+de|retirada\s+de\s+s[oó]cio\s+de)\s*(?:r\$\s*)?(\d[\d.,]*)\s*(?:da\s+empresa|do\s+caixa\s+da\s+empresa|do\s+pj|da\s+conta\s+pj)/i
  );
  if (mRetiradaSocio) {
    const valRet = parseValor(mRetiradaSocio[1]);
    if (valRet > 0) {
      await ensureFinancasPremiumTables();
      const hoje = hojeBrasilia();
      const contaDet = detectarContaOuCartaoNoTexto(limpo);
      // 1) Saída no Caixa da Empresa (PJ)
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, escopo, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', $4, 'Salário / Pró-labore', 'PIX', $5, 'pj', 'Retirada de Sócio / Pró-labore para PF', $6, 'pago', FALSE, 'whatsapp', NOW())`,
        crypto.randomUUID(),
        ownerKey,
        params.cleanPhone,
        valRet,
        contaDet,
        hoje
      );
      // 2) Entrada nas Finanças Pessoais (PF)
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, escopo, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'receita', $4, 'Salário / Pró-labore', 'PIX', $5, 'pf', 'Pró-labore / Retirada vinda da Empresa (PJ)', $6, 'pago', FALSE, 'whatsapp', NOW())`,
        crypto.randomUUID(),
        ownerKey,
        params.cleanPhone,
        valRet,
        contaDet,
        hoje
      );

      await params.enviarMensagem(
        params.sendJid,
        [
          `🔀 *Retirada de Sócio (PJ → PF) registrada sem misturar os caixas!*`,
          `• *Valor:* ${fmtBRL(valRet)}${contaDet ? ` (${contaDet})` : ''}`,
          `• 🏢 *Na Empresa (PJ):* Saída lançada como Pró-labore / Retirada`,
          `• 👤 *No Pessoal (PF):* Entrada lançada na sua renda pessoal`,
          ``,
          `_Sua contabilidade e seu caixa empresarial continuam 100% separados!_`,
        ].join('\n')
      );
      return true;
    }
  }

  // B) Cadastrar "Quem me deve" / Venda a Prazo ("Vendi 850 pro Marcos pra receber dia 15", "O cliente Carlos me deve 1500 pro dia 20 referente a manutenção")
  const mVendaPrazo =
    limpo.match(
      /\b(?:vendi|fiz\s+um\s+servi[cç]o\s+de)\s+(?:r\$\s*)?(\d[\d.,]*)\s+(?:pro|para\s+o|pra|para\s+a|para)\s+([a-zA-ZÀ-ÿ\s]{2,35}?)\s+(?:pra\s+receber|para\s+receber|vencimento|pro|para\s+o)?\s*(?:no\s+)?dia\s+(\d{1,2})(.*)$/i
    ) ||
    limpo.match(
      /\b(?:o\s+cliente\s+|a\s+cliente\s+)?([a-zA-ZÀ-ÿ\s]{2,35}?)\s+me\s+deve\s+(?:r\$\s*)?(\d[\d.,]*)(?:.*?(?<![a-zà-ÿ])dia\s+(\d{1,2}))?(.*)$/i
    );

  if (mVendaPrazo) {
    await ensureFinancasPremiumTables();
    const ehFormatoDeve = /me\s+deve/i.test(limpo);
    const clienteNome = (ehFormatoDeve ? mVendaPrazo[1] : mVendaPrazo[2])
      .replace(/^(?:o|a|cliente)\s+/i, '')
      .trim()
      .slice(0, 60);
    const valorRec = parseValor(ehFormatoDeve ? mVendaPrazo[2] : mVendaPrazo[1]);
    const diaVenc = Math.min(31, Math.max(1, Number(mVendaPrazo[3]) || new Date().getDate() + 7));
    const restoDesc = String(mVendaPrazo[4] || '')
      .replace(/^\s*(?:referente\s+a|de|do|da|-)\s*/i, '')
      .trim();
    const descRec = restoDesc.length >= 2 ? restoDesc.slice(0, 80) : 'Venda / Serviço prestado';

    if (clienteNome.length >= 2 && valorRec > 0) {
      const agora = new Date();
      const mesAtual = agora.toISOString().slice(0, 7);
      const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
      const dataVenc = `${mesAtual}-${String(Math.min(ultimoDia, diaVenc)).padStart(2, '0')}`;
      const contaDet = detectarContaOuCartaoNoTexto(limpo);

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_recebiveis_pj
          (id, owner_key, cliente_nome, descricao, valor, data_vencimento, status, forma_pagamento, conta_ou_cartao, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'pendente', 'PIX', $7, NOW(), NOW())`,
        crypto.randomUUID(),
        ownerKey,
        clienteNome,
        descRec,
        valorRec,
        dataVenc,
        contaDet
      );

      const msgCobranca = montarMensagemCobrancaCliente({
        clienteNome,
        valor: valorRec,
        descricao: descRec,
        dataVencimento: dataVenc,
      });

      await params.enviarMensagem(
        params.sendJid,
        [
          `🤝 *Conta a Receber (Empresa PJ) anotada!*`,
          `• *Cliente:* ${clienteNome}`,
          `• *Valor a receber:* ${fmtBRL(valorRec)}`,
          `• *Vencimento:* ${dataVenc.split('-').reverse().join('/')}`,
          `• *Referente a:* ${descRec}`,
          ``,
          `👇 *Mensagem de cobrança pronta (basta encaminhar para o cliente no vencimento):*`,
        ].join('\n')
      );
      await params.enviarMensagem(params.sendJid, msgCobranca);
      return true;
    }
  }

  // C) Dar baixa em Cliente que pagou ("O Marcos me pagou", "O cliente Carlos me pagou na Conta Cresol", "Recebi do Marcos")
  const mClientePagou = limpo.match(
    /^(?:o\s+cliente\s+|a\s+cliente\s+|o\s+|a\s+)?([a-zA-ZÀ-ÿ\s]{2,35}?)\s+me\s+pagou(.*)$/i
  );
  if (mClientePagou) {
    await ensureFinancasPremiumTables();
    const clienteAlvo = mClientePagou[1].trim();
    const recPend = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_recebiveis_pj
       WHERE owner_key = $1 AND status = 'pendente' AND LOWER(cliente_nome) LIKE $2
       ORDER BY data_vencimento ASC LIMIT 1`,
      ownerKey,
      `%${clienteAlvo.toLowerCase()}%`
    );
    if (recPend[0]) {
      const r = recPend[0];
      const contaDet = detectarContaOuCartaoNoTexto(limpo) || String(r.conta_ou_cartao || '');
      const fpDet = inferirFormaPagamento(limpo, String(r.forma_pagamento || 'PIX'));
      const valPago = parseValor(mClientePagou[2] || '') || Number(r.valor || 0);
      const hoje = hojeBrasilia();

      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_recebiveis_pj SET status = 'recebido', conta_ou_cartao = $1, updated_at = NOW() WHERE id = $2`,
        contaDet,
        r.id
      );

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, escopo, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'receita', $4, 'Renda Extra', $5, $6, 'pj', $7, $8, 'pago', FALSE, 'whatsapp', NOW())`,
        crypto.randomUUID(),
        ownerKey,
        params.cleanPhone,
        valPago,
        fpDet,
        contaDet,
        `Recebido de ${r.cliente_nome} — ${r.descricao}`,
        hoje
      );

      await params.enviarMensagem(
        params.sendJid,
        `🟢 *Recebimento de cliente confirmado no Caixa da Empresa (PJ)!*\n• *Cliente:* ${r.cliente_nome}\n• *Valor recebido:* ${fmtBRL(valPago)} (${fpDet}${contaDet ? ` · ${contaDet}` : ''})\n• *Status:* Quitado ✅`
      );
      return true;
    }
  }

  // D) Consultar "Quem me deve?" / "Quem tem pra me pagar?" / "Contas a receber"
  const pedeQuemMeDeve =
    /\b(quem\s+me\s+deve|quem\s+tem\s+(pra|para)\s+me\s+pagar|quem\s+est[aá]\s+atrasado\s+comigo|contas?\s+a\s+receber|clientes?\s+pendentes?|o\s+que\s+tenho\s+(pra|para)\s+receber)\b/i.test(
      lower
    );

  if (pedeQuemMeDeve) {
    await ensureFinancasPremiumTables();
    const pendentes = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_recebiveis_pj
       WHERE owner_key = $1 AND status = 'pendente'
       ORDER BY data_vencimento ASC`,
      ownerKey
    );

    if (pendentes.length === 0) {
      await params.enviarMensagem(
        params.sendJid,
        [
          `🤝 *Contas a Receber de Clientes (PJ)*`,
          ``,
          `Você não tem nenhum cliente pendente de pagamento no momento!`,
          `💡 _Para anotar uma venda a prazo, mande ex.: "Vendi 850 pro Marcos pra receber dia 15" ou "Carlos me deve 1200 dia 20"._`,
        ].join('\n')
      );
      return true;
    }

    const hojeIso = hojeBrasilia();
    const totalReceber = pendentes.reduce((a, r) => a + Number(r.valor || 0), 0);
    const linhas = pendentes.map((r) => {
      const venc = String(r.data_vencimento || '');
      const atrasado = venc < hojeIso;
      const ico = atrasado ? '🚨 *ATRASADO*' : venc === hojeIso ? '🔔 *VENCE HOJE*' : '⏳';
      return `• ${ico} (${venc.split('-').reverse().join('/')}) — *${r.cliente_nome}*: *${fmtBRL(Number(r.valor))}* _(${r.descricao})_`;
    });

    await params.enviarMensagem(
      params.sendJid,
      [
        `🤝 *Quem tem para te pagar (${pendentes.length} cliente${pendentes.length === 1 ? '' : 's'}):*`,
        '',
        ...linhas,
        '',
        `💰 *Total a receber:* ${fmtBRL(totalReceber)}`,
        `_Dica: quando o cliente pagar, mande *"O ${pendentes[0].cliente_nome} me pagou na Conta Cresol"* que eu dou baixa e somo no caixa da empresa!_`,
      ].join('\n')
    );
    return true;
  }

  // E) Gerar Orçamento ou Recibo Comercial em PDF pelo WhatsApp em 10 segundos!
  // Ex.: "Gera um orçamento para Maria Silva de instalação elétrica no valor de 1450"
  // Ex.: "Gera um recibo de 600 reais para Pedro referente a manutenção"
  const pedeOrcamentoOuRecibo =
    /\b(?:gera(?:r)?|faz(?:er)?|cria(?:r)?|emite|emitir|me\s+manda)\s+(?:um\s+)?(or[cç]amento|recibo)\b/i.test(lower);

  if (pedeOrcamentoOuRecibo) {
    const tipoDoc: 'orcamento' | 'recibo' = /\brecibo\b/i.test(lower) ? 'recibo' : 'orcamento';
    let clienteNome = 'Cliente';
    let descricaoServico = 'Prestação de serviços';
    let valorDoc = parseValor(limpo);

    // Tenta extrair via IA rápida ou regex determinística
    try {
      const aiDoc = await generateText({
        jsonMode: true,
        maxTokens: 220,
        temperature: 0.1,
        timeoutMs: 9000,
        system:
          `Extraia os dados para gerar um ${tipoDoc} em JSON:\n` +
          `{"clienteNome": "Nome do cliente", "descricaoServico": "descrição clara do serviço ou produto", "valor": numero_float, "validadeDias": 7}`,
        prompt: limpo,
      });
      if (aiDoc.text) {
        const parsed = JSON.parse(stripJsonFences(aiDoc.text));
        if (parsed?.clienteNome) clienteNome = String(parsed.clienteNome).trim();
        if (parsed?.descricaoServico) descricaoServico = String(parsed.descricaoServico).trim();
        if (Number(parsed?.valor) > 0) valorDoc = Math.round(Number(parsed.valor) * 100) / 100;
      }
    } catch {
      const mPara = limpo.match(/\b(?:para|pro|pra)\s+([a-zA-ZÀ-ÿ\s]{2,35}?)(?:\s+de\s+|\s+referente\s+a\s+|\s+no\s+valor)/i);
      if (mPara) clienteNome = mPara[1].trim();
      const mRef = limpo.match(/\b(?:referente\s+a|de)\s+([a-zA-ZÀ-ÿ0-9\s]{3,60}?)(?:\s+no\s+valor|\s+de\s+r\$|$)/i);
      if (mRef) descricaoServico = mRef[1].trim();
    }

    if (valorDoc <= 0) {
      await params.enviarMensagem(
        params.sendJid,
        `🧾 Para eu gerar o *${tipoDoc === 'recibo' ? 'Recibo' : 'Orçamento'} em PDF*, me diga o nome do cliente, o serviço e o valor!\nExemplo: _"Gera um ${tipoDoc} para Maria Silva de instalação elétrica no valor de 1450"_`
      );
      return true;
    }

    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    const assinRow =
      sufixoTel.length === 8
        ? await db.$queryRawUnsafe<
            Array<{ nome: string; cpf: string; nome_empresa_pj: string; cnpj_empresa_pj: string; chave_pix_empresa: string }>
          >(
            `SELECT nome, cpf, nome_empresa_pj, cnpj_empresa_pj, chave_pix_empresa FROM financas_pessoais_assinaturas
             WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
            sufixoTel
          ).catch(() => [])
        : [];
    const emitenteNome = assinRow[0]?.nome_empresa_pj || assinRow[0]?.nome || 'Prestador de Serviços';
    const emitenteDoc = assinRow[0]?.cnpj_empresa_pj || assinRow[0]?.cpf || '';
    const chavePixEmp = String(assinRow[0]?.chave_pix_empresa || '').trim();

    const pdfUrl = gerarPdfOrcamentoOuReciboPj({
      tipoDoc,
      emitenteNome,
      emitenteDocumento: emitenteDoc,
      emitenteTelefone: params.cleanPhone,
      clienteNome,
      descricaoServico,
      valor: valorDoc,
      formaPagamento: chavePixEmp ? `PIX (Chave: ${chavePixEmp})` : 'PIX / A combinar',
    });

    const nomeArquivo = `${tipoDoc === 'recibo' ? 'Recibo' : 'Orcamento'}_${clienteNome.replace(/\s+/g, '_')}.pdf`;
    await params.enviarMensagem(
      params.sendJid,
      `🧾 Aqui está o *${tipoDoc === 'recibo' ? 'Recibo de Pagamento' : 'Orçamento Comercial'} em PDF* para *${clienteNome}* (${fmtBRL(valorDoc)}) — pronto para encaminhar!`,
      {
        mediaType: 'document',
        mediaUrl: pdfUrl,
        fileName: nomeArquivo,
        mimeType: 'application/pdf',
      }
    );

    if (chavePixEmp && tipoDoc === 'orcamento') {
      const payloadEmv = gerarPayloadPixEmvCopiaECola({
        chavePix: chavePixEmp,
        beneficiarioNome: emitenteNome,
        valor: valorDoc,
      });
      if (payloadEmv) {
        await params.enviarMensagem(
          params.sendJid,
          `👇 *Pix Copia e Cola de ${fmtBRL(valorDoc)} (basta encaminhar junto com o PDF para ${clienteNome} pagar na hora):*`
        );
        await params.enviarMensagem(params.sendJid, payloadEmv);
      }
    }
    return true;
  }

  // E.2) Configurar Chave PIX da Empresa ("Minha chave pix da empresa é 46999999999")
  const mChavePixEmp = limpo.match(
    /\b(?:minha\s+)?chave\s+pix\s+(?:da\s+empresa|do\s+mei|pj)\s+[eé:]\s*([^\s,]{4,80})/i
  );
  if (mChavePixEmp) {
    await ensureFinancasPremiumTables();
    const novaChave = mChavePixEmp[1].trim();
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    if (sufixoTel.length === 8) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET chave_pix_empresa = $1, updated_at = NOW()
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $2`,
        novaChave,
        sufixoTel
      );
    }
    await params.enviarMensagem(
      params.sendJid,
      `🔑 *Chave PIX da Empresa cadastrada:* \`${novaChave}\`\n\nAgora sempre que você gerar um orçamento ou cobrança de cliente por aqui, já vou gerar o *código Pix Copia e Cola oficial com o valor exato* pronto para você encaminhar!`
    );
    return true;
  }

  // E.3) Termômetro do Limite MEI (2026: R$ 81.000/ano + Próximo Ano Super MEI: R$ 144.913,41/ano ajustado!)
  const pedeLimiteMei =
    /\b(limite\s+(do\s+)?mei|teto\s+(do\s+)?mei|term[oô]metro\s+(do\s+)?mei|como\s+est[aá]\s+meu\s+mei|quanto\s+falta\s+pro\s+limite\s+do\s+mei|estourei\s+o\s+mei|super\s+mei)\b/i.test(
      lower
    );

  if (pedeLimiteMei) {
    await ensureFinancasPremiumTables();
    const anoNum = new Date().getFullYear();
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    const [fatRows, assinRows] = await Promise.all([
      db.$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COALESCE(SUM(valor), 0)::float AS total
         FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND escopo = 'pj' AND tipo = 'receita' AND data LIKE $2`,
        ownerKey,
        `${anoNum}%`
      ),
      sufixoTel.length === 8
        ? db.$queryRawUnsafe<Array<{ id: string; user_id: string; nome: string; email: string; teto_mei_anual: number }>>(
            `SELECT id, user_id, nome, email, teto_mei_anual FROM financas_pessoais_assinaturas
             WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
            sufixoTel
          )
        : Promise.resolve([]),
    ]);

    // Permite ajustar o teto se o usuário informou um valor na frase ("Ajusta meu teto MEI para 144913")
    const valNovoTeto = /\b(ajusta|muda|define|configura)\b/i.test(lower) ? parseValor(limpo) : 0;
    let tetoPersonalizado = Number(assinRows[0]?.teto_mei_anual || 0);
    if (valNovoTeto >= 50000 && assinRows[0]?.id) {
      tetoPersonalizado = valNovoTeto;
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas SET teto_mei_anual = $1, updated_at = NOW() WHERE id = $2`,
        tetoPersonalizado,
        assinRows[0].id
      );
    }

    const infoTeto = obterTetoMeiPorAno(anoNum, tetoPersonalizado);
    const faturadoAno = Number(fatRows[0]?.total || 0);
    const pctAtual = Math.round((faturadoAno / infoTeto.tetoAnual) * 100);
    const restanteAtual = Math.max(0, infoTeto.tetoAnual - faturadoAno);
    const pctProxAno = Math.round((faturadoAno / TETO_MEI_PROXIMO_ANO) * 100);

    // Gatilho comercial automático para a Contabilidade Privilege se atingir >= 75% do teto!
    let msgDesenquadramento = '';
    if (pctAtual >= 75) {
      const lead = await registrarInteresseOportunidade({
        userId: assinRows[0]?.user_id || '',
        origem: 'pf_whatsapp',
        tipo: 'capital_giro',
        nome: assinRows[0]?.nome || 'Empresário MEI',
        email: assinRows[0]?.email || '',
        phone: params.cleanPhone,
        valorInteresse: faturadoAno,
        modalidade: 'Planejamento Tributário: Migração MEI → Simples Nacional (ME)',
        motivoGatilho: `Termômetro MEI atingiu ${pctAtual}% (${fmtBRL(faturadoAno)} de ${fmtBRL(infoTeto.tetoAnual)})`,
        contextoResumo: `Faturamento PJ acumulado em ${anoNum}: ${fmtBRL(faturadoAno)} (${pctAtual}% do teto)`,
      }).catch(() => null);

      msgDesenquadramento = [
        ``,
        `🚨 *Alerta Tributário Privilege:* você já atingiu *${pctAtual}%* do teto anual!`,
        `Para não sofrer desenquadramento retroativo com multa da Receita Federal, nossa equipe contábil já foi avisada para simular sua transição segura para *Microempresa (ME)* ou enquadramento no *Super MEI*.`,
        ...(lead?.whatsappUrl ? [`👉 Falar agora com o contador especialista: ${lead.whatsappUrl}`] : []),
      ].join('\n');
    }

    await params.enviarMensagem(
      params.sendJid,
      [
        `📊 *Termômetro do Limite MEI (${anoNum} + Próximo Ano Ajustado)*`,
        ``,
        `🟢 *Faturamento PJ acumulado em ${anoNum}:* *${fmtBRL(faturadoAno)}*`,
        ``,
        `📌 *1. Teto Vigente (${anoNum} — ${fmtBRL(infoTeto.tetoAnual)}/ano):*`,
        `• Utilizado: *${pctAtual}%* (Média máx.: ${fmtBRL(infoTeto.mediaMensalMaxima)}/mês)`,
        `• Margem restante em ${anoNum}: *${fmtBRL(restanteAtual)}*`,
        ``,
        `🚀 *2. Teto Próximo Ano Ajustado (Super MEI ${anoNum + 1} — ${fmtBRL(TETO_MEI_PROXIMO_ANO)}/ano):*`,
        `• Equivalente a *${fmtBRL(TETO_MEI_PROXIMO_ANO / 12)}/mês* (${pctProxAno}% no novo teto)`,
        `• Margem no novo teto: *${fmtBRL(Math.max(0, TETO_MEI_PROXIMO_ANO - faturadoAno))}*`,
        msgDesenquadramento,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  // E.4) Fechamento Mensal Automático para o Contador ("Fechar mês da empresa", "Dossiê contábil", "Relatório pro contador")
  const pedeFechamentoContador =
    /\b(fechar\s+(o\s+)?m[eê]s\s+da\s+empresa|dossi[eê]\s+cont[aá]bil|relat[oó]rio\s+(pro|para\s+o)\s+contador|enviar\s+(pro|para\s+o)\s+contador|fechamento\s+cont[aá]bil\s+pj)\b/i.test(
      lower
    );

  if (pedeFechamentoContador) {
    await ensureFinancasPremiumTables();
    const agora = new Date();
    const mesAtual = agora.toISOString().slice(0, 7);
    const anoAtual = agora.getFullYear();
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);

    const [lancsPjMes, fatAnoRows, recPendRows, assinRows] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT data, tipo, categoria, forma_pagamento, conta_ou_cartao, descricao, valor
         FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND escopo = 'pj' AND data LIKE $2
         ORDER BY data ASC`,
        ownerKey,
        `${mesAtual}%`
      ),
      db.$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT COALESCE(SUM(valor), 0)::float AS total
         FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND escopo = 'pj' AND tipo = 'receita' AND data LIKE $2`,
        ownerKey,
        `${anoAtual}%`
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT cliente_nome, descricao, data_vencimento, valor
         FROM financas_pessoais_recebiveis_pj
         WHERE owner_key = $1 AND status = 'pendente'
         ORDER BY data_vencimento ASC`,
        ownerKey
      ),
      sufixoTel.length === 8
        ? db.$queryRawUnsafe<Array<{ nome: string; cpf: string; nome_empresa_pj: string; cnpj_empresa_pj: string; teto_mei_anual: number }>>(
            `SELECT nome, cpf, nome_empresa_pj, cnpj_empresa_pj, teto_mei_anual FROM financas_pessoais_assinaturas
             WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
            sufixoTel
          )
        : Promise.resolve([]),
    ]);

    let fatMes = 0;
    let despMes = 0;
    let retSocio = 0;
    for (const l of lancsPjMes) {
      const v = Number(l.valor || 0);
      if (l.tipo === 'receita') fatMes += v;
      else if (/retirada\s+de\s+s[oó]cio|pr[oó]-?labore/i.test(String(l.descricao || ''))) retSocio += v;
      else despMes += v;
    }

    const infoTeto = obterTetoMeiPorAno(anoAtual, Number(assinRows[0]?.teto_mei_anual || 0));
    const empNome = assinRows[0]?.nome_empresa_pj || assinRows[0]?.nome || 'Empresa / MEI';
    const empCnpj = assinRows[0]?.cnpj_empresa_pj || assinRows[0]?.cpf || '';

    const pdfDossie = gerarPdfDossieContabilPj({
      mes: mesAtual,
      empresaNome: empNome,
      cnpj: empCnpj,
      faturamentoMes: fatMes,
      despesasPjMes: despMes,
      lucroOperacional: fatMes - despMes,
      retiradasSocio: retSocio,
      faturamentoAcumuladoAno: Number(fatAnoRows[0]?.total || 0),
      tetoMeiAno: infoTeto.tetoAnual,
      tetoMeiProximoAno: TETO_MEI_PROXIMO_ANO,
      lancamentosPj: lancsPjMes.map((l) => ({
        data: String(l.data || ''),
        tipo: String(l.tipo || 'despesa'),
        categoria: String(l.categoria || ''),
        formaPagamento: String(l.forma_pagamento || 'PIX'),
        contaOuCartao: String(l.conta_ou_cartao || ''),
        descricao: String(l.descricao || ''),
        valor: Number(l.valor || 0),
      })),
      recebiveisPendentes: recPendRows.map((r) => ({
        clienteNome: String(r.cliente_nome || ''),
        descricao: String(r.descricao || ''),
        dataVencimento: String(r.data_vencimento || ''),
        valor: Number(r.valor || 0),
      })),
    });

    await params.enviarMensagem(
      params.sendJid,
      `📑 Aqui está o seu *Dossiê Contábil Mensal PJ/MEI (${mesAtual})* em PDF — com faturamento, despesas separadas das pessoais, pró-labore e termômetro do teto MEI (${anoAtual} e ${anoAtual + 1}) pronto para a contabilidade!`,
      {
        mediaType: 'document',
        mediaUrl: pdfDossie,
        fileName: `Dossie_Contabil_PJ_${mesAtual}.pdf`,
        mimeType: 'application/pdf',
      }
    );
    return true;
  }

  // E.5) Resposta de Pesquisa de NPS no WhatsApp ("Nota 10", "Dou 10", "Nota 9")
  const mRespostaNps = limpo.match(/^(?:nota\s+|dou\s+(?:nota\s+)?)?(10|[0-9])(?:\s*!\s*|\s*)$/i);
  if (mRespostaNps) {
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    if (sufixoTel.length === 8) {
      await ensureFinancasPremiumTables();
      const npsPend = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
           AND nps_perguntado_em IS NOT NULL
           AND nps_nota IS NULL
         LIMIT 1`,
        sufixoTel
      );
      if (npsPend[0]) {
        const nota = Number(mRespostaNps[1]);
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET nps_nota = $1, updated_at = NOW() WHERE id = $2`,
          nota,
          npsPend[0].id
        );
        if (nota >= 9) {
          const infoInd = await obterResumoIndicacoesPorTelefone(params.cleanPhone);
          await params.enviarMensagem(
            params.sendJid,
            [
              `🤩 *Muito obrigado pela nota ${nota}!* Ficamos felizes demais em saber que o Léo está facilitando sua rotina financeira!`,
              ``,
              `🎁 *Aproveite seu entusiasmo para ganhar meses grátis:*`,
              `Cada amigo que entrar pelo seu link ganha *14 dias grátis* e, quando assinar, você ganha *+30 dias grátis* na sua assinatura:`,
              infoInd.linkIndicacao || 'Responda *"Indique e ganhe"* para pegar seu link!',
            ].join('\n')
          );
        } else {
          await params.enviarMensagem(
            params.sendJid,
            `🙏 *Obrigado pela sua avaliação (nota ${nota})!* Se tiver qualquer sugestão do que podemos melhorar para chegar na nota 10, pode me escrever por aqui que nosso time de produto lê todas!`
          );
        }
        return true;
      }
    }
  }

  // F) Consultar "Quanto minha empresa lucrou esse mês?" / "Resumo da empresa" / "Caixa da empresa"
  const pedeResumoEmpresa =
    /\b(resumo\s+da\s+empresa|caixa\s+da\s+empresa|quanto\s+(minha\s+)?empresa\s+lucrou|lucro\s+da\s+empresa|quanto\s+sobrou\s+na\s+empresa|fechamento\s+da\s+empresa|faturamento\s+da\s+empresa|resumo\s+pj)\b/i.test(
      lower
    );

  if (pedeResumoEmpresa) {
    await ensureFinancasPremiumTables();
    const mesAtual = new Date().toISOString().slice(0, 7);
    const [lancsPj, recPendPj] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT tipo, valor, status, categoria, descricao FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND escopo = 'pj' AND data LIKE $2`,
        ownerKey,
        `${mesAtual}%`
      ),
      db.$queryRawUnsafe<Array<{ total: number; qtd: number }>>(
        `SELECT COALESCE(SUM(valor), 0)::float AS total, COUNT(*)::int AS qtd
         FROM financas_pessoais_recebiveis_pj
         WHERE owner_key = $1 AND status = 'pendente'`,
        ownerKey
      ),
    ]);

    let faturamentoRecebido = 0;
    let despesasEmpresaPagas = 0;
    let despesasEmpresaPendentes = 0;
    let retiradasSocio = 0;

    for (const l of lancsPj) {
      const v = Number(l.valor || 0);
      if (l.tipo === 'receita') {
        faturamentoRecebido += v;
      } else {
        if (/retirada\s+de\s+s[oó]cio|pr[oó]-?labore/i.test(String(l.descricao || ''))) {
          retiradasSocio += v;
        } else if (l.status === 'pendente') {
          despesasEmpresaPendentes += v;
        } else {
          despesasEmpresaPagas += v;
        }
      }
    }

    const lucroOperacional = faturamentoRecebido - despesasEmpresaPagas;
    const saldoCaixaPj = lucroOperacional - retiradasSocio;
    const faltaReceber = Number(recPendPj[0]?.total || 0);
    const qtdClientesPend = Number(recPendPj[0]?.qtd || 0);

    const alertaRetirada =
      retiradasSocio > lucroOperacional && lucroOperacional >= 0
        ? `\n🚨 *Alerta Consultivo:* você retirou para a pessoa física (${fmtBRL(retiradasSocio)}) mais do que o lucro operacional da empresa (${fmtBRL(lucroOperacional)}). Cuidado para não descapitalizar o giro do negócio!`
        : '';

    await params.enviarMensagem(
      params.sendJid,
      [
        `🏢 *Resumo Financeiro da Empresa (PJ/MEI — ${mesAtual})*`,
        ``,
        `🟢 *Faturamento recebido:* ${fmtBRL(faturamentoRecebido)}`,
        `🔴 *Custos/Despesas da empresa:* ${fmtBRL(despesasEmpresaPagas)}${despesasEmpresaPendentes > 0 ? ` _(+$${fmtBRL(despesasEmpresaPendentes)} a vencer)_` : ''}`,
        `📈 *Lucro Operacional da Empresa:* *${fmtBRL(lucroOperacional)}*`,
        `🔀 *Retiradas de Sócio / Pró-labore (PJ → PF):* ${fmtBRL(retiradasSocio)}`,
        `💰 *Saldo Líquido Retido na Empresa:* *${fmtBRL(saldoCaixaPj)}*`,
        ...(faltaReceber > 0
          ? [`🤝 *Falta receber de clientes:* ${fmtBRL(faltaReceber)} (${qtdClientesPend} cliente${qtdClientesPend === 1 ? '' : 's'})`]
          : []),
        alertaRetirada,
        ``,
        `_Dica: para lançar no caixa da empresa, comece com *"PJ:"* ou diga *"na empresa"* (ex.: "PJ: paguei 450 de fornecedor pela Conta Sicredi")._`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  // 0.10B Cadastrar VÁRIAS / TODAS as Contas Fixas de uma só vez no WhatsApp e ordenar por vencimento!
  const parsedListaDet = parseListaContasFixasTexto(limpo);
  const mencionaContasFixasComValores =
    (parsedListaDet.temIndicadorVencimentoOuFixa && /\d/.test(lower)) ||
    (parsedListaDet.itens.length >= 2 && parsedListaDet.diaPadrao !== null);

  if (mencionaContasFixasComValores) {
    try {
      let validos: Array<{
        descricao: string;
        valor: number;
        diaVencimento: number;
        tipo: 'despesa' | 'receita';
        categoria: string;
        formaPagamento: string;
        contaOuCartao: string;
        parcelasRestantes: number;
      }> = [];

      // 1. Primeiro usa o parser determinístico (instantâneo e 100% preciso em listas "Item - Valor [boleto/pix/crediário] [Conta Cresol] [8x]")
      if (parsedListaDet.itens.length >= 1) {
        validos = parsedListaDet.itens.map((it) => ({
          descricao: it.descricao.slice(0, 90),
          valor: it.valor,
          diaVencimento: it.diaVencimento,
          tipo: 'despesa',
          categoria: inferirCategoria(it.descricao, 'despesa'),
          formaPagamento: it.formaPagamento,
          contaOuCartao: it.contaOuCartao,
          parcelasRestantes: it.parcelasRestantes,
        }));
      }

      // 2. Se o parser determinístico não pegou (ex.: texto corrido de áudio), usa IA JSON!
      if (validos.length === 0) {
        const ai = await generateText({
          jsonMode: true,
          maxTokens: 700,
          temperature: 0.1,
          timeoutMs: 12000,
          system:
            `Extraia TODAS as contas a pagar ou contas fixas da mensagem em JSON no formato: ` +
            `{"itens": [{"descricao": "nome curto", "valor": numero_float, "diaVencimento": inteiro_1_a_31, "tipo": "despesa"|"receita", "formaPagamento": "Boleto"|"PIX"|"Crediário"|"Cartão de Crédito"|"Débito"|"Dinheiro"|"A definir", "contaOuCartao": "Conta Cresol"|"Conta Sicredi"|"Cartão Bradesco"|"", "parcelasRestantes": inteiro_0_ou_mais, "categoria": uma de [${CATEGORIAS_PF.join(', ')}]}]}. ` +
            `Se houver um dia de vencimento geral (ex.: "todos pro dia 10"), aplique a todos os itens. Se não informar forma de pagamento, use "A definir" (NÃO assuma Cartão de Crédito sem o cliente pedir). Retorne {"itens": []} se não houver itens com valor > 0.`,
          prompt: limpo,
        });

        const parsed = ai.text ? JSON.parse(stripJsonFences(ai.text)) : null;
        const itens: any[] = Array.isArray(parsed?.itens) ? parsed.itens : [];
        validos = itens
          .map((it) => ({
            descricao: String(it?.descricao || '').trim().slice(0, 90),
            valor: Math.round((Number(it?.valor) || 0) * 100) / 100,
            diaVencimento: Math.min(31, Math.max(1, Math.round(Number(it?.diaVencimento) || parsedListaDet.diaPadrao || 10))),
            tipo: (it?.tipo === 'receita' ? 'receita' : 'despesa') as 'despesa' | 'receita',
            formaPagamento: String(it?.formaPagamento || 'A definir').trim(),
            contaOuCartao: String(it?.contaOuCartao || detectarContaOuCartaoNoTexto(String(it?.descricao || ''))).trim(),
            parcelasRestantes: Math.max(0, Math.min(240, Math.round(Number(it?.parcelasRestantes) || 0))),
            categoria:
              String(it?.categoria || '').trim() ||
              inferirCategoria(String(it?.descricao || ''), it?.tipo === 'receita' ? 'receita' : 'despesa'),
          }))
          .filter((it) => it.descricao.length >= 2 && it.valor > 0);
      }

      // "161,00 contas fixas" / "8 conta fixa" não são contas: a descrição é só o nome do grupo (caso Yasmin)
      const antesDoFiltro = validos.length;
      validos = validos.filter(
        (it) => !/^(?:minhas?\s+)?(?:contas?|despesas?|gastos?)?\s*(?:fixas?|mensais|recorrentes?)?$/i.test(it.descricao.trim())
      );
      if (antesDoFiltro > 0 && validos.length === 0) {
        await params.enviarMensagem(
          params.sendJid,
          `📋 Não cadastrei nada porque faltou o *nome da conta*. Me mande assim: _"Aluguel - 161 dia 10"_ (uma conta por linha, pode mandar várias de uma vez).`
        );
        return true;
      }
      // Sem "dia X" na mensagem, o vencimento de uma conta que já existe NÃO muda (a IA chutava dia 1)
      const diaExplicito = /(?<![a-zà-ÿ])dia\s+\d{1,2}\b/i.test(limpo) || parsedListaDet.diaPadrao !== null;
      if (!diaExplicito) {
        for (const it of validos) {
          const atual = await db
            .$queryRawUnsafe<Array<{ dia_vencimento: number }>>(
              `SELECT dia_vencimento FROM financas_pessoais_recorrencias
               WHERE owner_key = $1 AND LOWER(descricao) = LOWER($2) AND ativo = TRUE LIMIT 1`,
              ownerKey,
              it.descricao
            )
            .catch(() => []);
          it.diaVencimento = Number(atual[0]?.dia_vencimento) || 10;
        }
      }

      if (validos.length > 0) {
        await ensureFinancasPremiumTables();

        // Modo A: Contas a Pagar avulsas deste mês (status = 'pendente', não repete nos próximos meses)
        if (parsedListaDet.modo === 'pagar_avulso') {
          const agora = new Date();
          const mesAtual = agora.toISOString().slice(0, 7);
          const ultimoDiaMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();

          const ordenados = [...validos].sort((a, b) => a.diaVencimento - b.diaVencimento);
          for (const it of ordenados) {
            const dia = Math.min(ultimoDiaMes, Math.max(1, it.diaVencimento));
            const dataVenc = `${mesAtual}-${String(dia).padStart(2, '0')}`;
            await db.$executeRawUnsafe(
              `INSERT INTO financas_pessoais_lancamentos
                (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pendente', FALSE, 'whatsapp', NOW())`,
              crypto.randomUUID(),
              ownerKey,
              params.cleanPhone,
              it.tipo,
              it.valor,
              it.categoria,
              it.formaPagamento,
              it.contaOuCartao,
              it.descricao,
              dataVenc
            );
          }

          const totalPagar = ordenados.reduce((a, r) => a + r.valor, 0);
          const linhasPagar = ordenados.map((r) => {
            const ccTxt = r.contaOuCartao ? ` · ${r.contaOuCartao}` : '';
            return `• *Dia ${String(r.diaVencimento).padStart(2, '0')}* ⏳ — ${r.descricao}: *${fmtBRL(r.valor)}* _(${r.formaPagamento}${ccTxt})_`;
          });
          const avisoSemValor =
            parsedListaDet.semValor.length > 0
              ? `\n⚠️ *Ficou sem valor:* ${parsedListaDet.semValor.join(', ')}.`
              : '';

          await params.enviarMensagem(
            params.sendJid,
            [
              `📋 *${ordenados.length} conta(s) a pagar anotada(s) em ordem de vencimento (${mesAtual}):*`,
              '',
              ...linhasPagar,
              '',
              `💸 *Total a pagar:* ${fmtBRL(totalPagar)}`,
              avisoSemValor,
              `_Status: pendente (não descontado ainda). Quando pagar, é só avisar (ex.: "Paguei a ${ordenados[0].descricao}") ou dar baixa no painel!_`,
            ]
              .filter(Boolean)
              .join('\n')
          );
          return true;
        }

        // Modo B: Contas Fixas recorrentes todo mês (com forma de pagamento, conta/cartão e parcelas restantes por item)
        for (const it of validos) {
          // Usa o que o Léo já aprendeu com este cliente antes de deixar em "Outros"
          if (it.categoria === 'Outros' && it.tipo === 'despesa') {
            const aprendida = await aplicarRegrasPersonalizadasCategoria([ownerKey], it.descricao).catch(() => null);
            if (aprendida) it.categoria = aprendida;
          }
          const dup = await db.$queryRawUnsafe<Array<{ id: string }>>(
            `SELECT id FROM financas_pessoais_recorrencias
             WHERE owner_key = $1 AND LOWER(descricao) = LOWER($2) AND ativo = TRUE LIMIT 1`,
            ownerKey,
            it.descricao
          );
          if (dup[0]?.id) {
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_recorrencias
               SET valor = $1, dia_vencimento = $2,
                   categoria = CASE WHEN $3 = 'Outros' THEN categoria ELSE $3 END,
                   tipo = $4, forma_pagamento = $5,
                   conta_ou_cartao = CASE WHEN $6 <> '' THEN $6 ELSE conta_ou_cartao END,
                   parcelas_totais = CASE WHEN $7 > 0 THEN $7 ELSE parcelas_totais END,
                   parcelas_restantes = CASE WHEN $7 > 0 THEN $7 ELSE parcelas_restantes END
               WHERE id = $8`,
              it.valor,
              it.diaVencimento,
              it.categoria,
              it.tipo,
              it.formaPagamento,
              it.contaOuCartao,
              it.parcelasRestantes,
              dup[0].id
            );
          } else {
            await db.$executeRawUnsafe(
              `INSERT INTO financas_pessoais_recorrencias
                (id, owner_key, tipo, descricao, valor, categoria, forma_pagamento, conta_ou_cartao, parcelas_totais, parcelas_restantes, dia_vencimento, ativo, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE, NOW())`,
              crypto.randomUUID(),
              ownerKey,
              it.tipo,
              it.descricao,
              it.valor,
              it.categoria,
              it.formaPagamento,
              it.contaOuCartao,
              it.parcelasRestantes,
              it.parcelasRestantes,
              it.diaVencimento
            );
          }
        }

        // Busca TODAS as contas fixas ordenadas por dia de vencimento para devolver o calendário completo!
        const todas = await db.$queryRawUnsafe<any[]>(
          `SELECT descricao, valor, dia_vencimento, categoria, tipo, forma_pagamento, conta_ou_cartao, parcelas_restantes
           FROM financas_pessoais_recorrencias
           WHERE owner_key = $1 AND ativo = TRUE
           ORDER BY dia_vencimento ASC, valor DESC`,
          ownerKey
        );
        const totalDesp = todas
          .filter((r) => r.tipo !== 'receita')
          .reduce((a, r) => a + Number(r.valor || 0), 0);

        const listaOrdenada = todas.map((r) => {
          const ccTxt = r.conta_ou_cartao ? ` · ${r.conta_ou_cartao}` : '';
          const prTxt = Number(r.parcelas_restantes || 0) > 0 ? ` · faltam ${r.parcelas_restantes}x` : '';
          return `• *Dia ${String(Number(r.dia_vencimento)).padStart(2, '0')}* — ${r.descricao}: *${fmtBRL(Number(r.valor))}* _(${r.forma_pagamento || 'A definir'}${ccTxt}${prTxt} · ${r.categoria})_`;
        });

        const avisoSemValor =
          parsedListaDet.semValor.length > 0
            ? `\n⚠️ *Ficou sem valor:* ${parsedListaDet.semValor.join(', ')}. Me mande o valor (ex.: _"Todo dia ${parsedListaDet.diaPadrao || 10} tem 150 de ${parsedListaDet.semValor[0]}"_) que eu já incluo também!`
            : '';

        await params.enviarMensagem(
          params.sendJid,
          [
            `✅ *${validos.length} conta(s) fixa(s) salva(s) e organizada(s) por vencimento!*`,
            '',
            ...listaOrdenada,
            '',
            `💸 *Total mensal de contas fixas:* ${fmtBRL(totalDesp)}`,
            avisoSemValor,
            `🔔 _Vou lançar automaticamente todo mês e te avisar antes de cada vencimento! Se quiser colocar todas no Google Agenda, responda *"Coloca minhas contas fixas no Google Agenda"*._`,
          ]
            .filter(Boolean)
            .join('\n')
        );

        // Contas que ficaram em "Outros": pergunta a categoria de uma por vez
        const perguntaCategoria = await perguntarProximaCategoriaContaFixa(ownerKey).catch(() => '');
        if (perguntaCategoria) {
          await params.enviarMensagem(params.sendJid, perguntaCategoria);
        }
        return true;
      }
    } catch {
      // segue para regex unitária abaixo
    }
  }

  // 0.10C Cadastrar Conta Fixa / Recorrência unitária ("Todo dia 5 tem 1200 de aluguel" / "Todo mês dia 10 pago 150 de internet")
  const mRec = limpo.match(
    /\b(?:todo\s+m[eê]s\s+dia|todo\s+dia)\s+(\d{1,2})\s+(?:tem|pago|paga|vence|recebo|entra)?\s*(?:r\$\s*)?(\d[\d.,]*)\s+(?:de\s+|do\s+|da\s+)?(.{2,60})/i
  );
  if (mRec) {
    const diaVenc = Math.min(31, Math.max(1, Number(mRec[1]) || 5));
    const valorRec = parseValor(mRec[2]);
    const descRec = mRec[3].trim().replace(/[.!?]+$/, '');
    if (valorRec > 0 && descRec.length >= 2) {
      await ensureFinancasPremiumTables();
      const ehRec = /\b(recebo|entra|sal[aá]rio|pr[oó]-?labore)\b/i.test(lower);
      const catRec = ehRec ? 'Salário / Pró-labore' : inferirCategoria(descRec, 'despesa');
      const fpRec = inferirFormaPagamento(limpo, 'PIX');
      const ccRec = detectarContaOuCartaoNoTexto(limpo);
      const parcRec = extrairParcelasRestantesTexto(limpo);
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_recorrencias
          (id, owner_key, tipo, descricao, valor, categoria, forma_pagamento, conta_ou_cartao, parcelas_totais, parcelas_restantes, dia_vencimento, ativo, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE, NOW())`,
        crypto.randomUUID(),
        ownerKey,
        ehRec ? 'receita' : 'despesa',
        descRec.slice(0, 90),
        valorRec,
        catRec,
        fpRec,
        ccRec,
        parcRec,
        parcRec,
        diaVenc
      );
      await params.enviarMensagem(
        params.sendJid,
        [
          `🔁 *${ehRec ? 'Receita' : 'Conta'} fixa cadastrada!*`,
          `• *Descrição:* ${descRec}`,
          `• *Valor:* ${fmtBRL(valorRec)} (${fpRec}${ccRec ? ` · ${ccRec}` : ''})`,
          `• *Todo dia:* ${diaVenc}`,
          ...(parcRec > 0 ? [`• *Prazo:* ${parcRec} parcela(s) restante(s)`] : []),
          `• *Categoria:* ${catRec}`,
          ``,
          `Vou lançar automaticamente todo mês e te lembrar antes de vencer!`,
        ].join('\n')
      );
      return true;
    }
  }

  // 0.11 Comparativo Mês a Mês ("Compara meu gasto desse mês com o mês passado")
  if (/\b(compara|comparativo|diferen[cç]a)\b/i.test(lower) && /\b(m[eê]s\s+passado|m[eê]s\s+anterior|mensal|gastos?)\b/i.test(lower)) {
    await ensureFinancasPessoaisTables();
    const agora = new Date();
    const mesAtual = agora.toISOString().slice(0, 7);
    const dAnt = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
    const mesAnterior = `${dAnt.getFullYear()}-${String(dAnt.getMonth() + 1).padStart(2, '0')}`;

    const [atualRows, antRows] = await Promise.all([
      db.$queryRawUnsafe<Array<{ categoria: string; valor: number }>>(
        `SELECT categoria, valor FROM financas_pessoais_lancamentos WHERE owner_key = $1 AND tipo = 'despesa' AND data LIKE $2`,
        ownerKey,
        `${mesAtual}%`
      ),
      db.$queryRawUnsafe<Array<{ categoria: string; valor: number }>>(
        `SELECT categoria, valor FROM financas_pessoais_lancamentos WHERE owner_key = $1 AND tipo = 'despesa' AND data LIKE $2`,
        ownerKey,
        `${mesAnterior}%`
      ),
    ]);

    const totalAtual = atualRows.reduce((a, r) => a + Number(r.valor || 0), 0);
    const totalAnt = antRows.reduce((a, r) => a + Number(r.valor || 0), 0);
    const diff = totalAtual - totalAnt;
    const pct = totalAnt > 0 ? Math.round((diff / totalAnt) * 100) : 0;

    const catAtual = new Map<string, number>();
    const catAnt = new Map<string, number>();
    for (const r of atualRows) catAtual.set(r.categoria, (catAtual.get(r.categoria) || 0) + Number(r.valor || 0));
    for (const r of antRows) catAnt.set(r.categoria, (catAnt.get(r.categoria) || 0) + Number(r.valor || 0));

    const todasCats = Array.from(new Set([...catAtual.keys(), ...catAnt.keys()]))
      .map((c) => ({ c, a: catAtual.get(c) || 0, b: catAnt.get(c) || 0, d: (catAtual.get(c) || 0) - (catAnt.get(c) || 0) }))
      .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
      .slice(0, 4);

    await params.enviarMensagem(
      params.sendJid,
      [
        `📊 *Comparativo Mensal (${mesAtual} vs ${mesAnterior})*`,
        ``,
        `• *Este mês:* ${fmtBRL(totalAtual)}`,
        `• *Mês passado:* ${fmtBRL(totalAnt)}`,
        `• *Variação:* ${diff >= 0 ? '📈 +' : '📉 '}${fmtBRL(diff)}${totalAnt > 0 ? ` (${pct >= 0 ? '+' : ''}${pct}%)` : ''}`,
        ...(todasCats.length > 0
          ? [
              '',
              '*Principais variações por categoria:*',
              ...todasCats.map((x) => `• *${x.c}:* ${fmtBRL(x.a)} (${x.d >= 0 ? '+' : ''}${fmtBRL(x.d)})`),
            ]
          : []),
      ].join('\n')
    );
    return true;
  }

  // 0.12 Configurar Resumo Matinal no WhatsApp ("Manda o resumo do dia às 8h" / "Para de mandar resumo diário")
  if (/\b(resumo\s+(do\s+dia|di[aá]rio|matinal))\b/i.test(lower) && /\b(para|desativa|desliga|manda|ativa|[aà]s\s+\d{1,2})\b/i.test(lower)) {
    await ensureFinancasPremiumTables();
    const desativar = /\b(para|desativa|desliga|n[aã]o\s+mand)\b/i.test(lower);
    const mHora = lower.match(/[aà]s\s+(\d{1,2})/);
    const hora = mHora ? Math.min(11, Math.max(5, Number(mHora[1]) || 7)) : 7;
    const sufixo = apenasDigitos(params.cleanPhone).slice(-8);
    if (sufixo.length === 8) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET resumo_matinal_ativo = $1, resumo_matinal_hora = $2, updated_at = NOW()
         WHERE RIGHT(REGEXP_REPLACE(phone, '[^0-9]', '', 'g'), 8) = $3`,
        !desativar,
        hora,
        sufixo
      );
    }
    await params.enviarMensagem(
      params.sendJid,
      desativar
        ? `🔕 *Resumo matinal pausado!* Quando quiser reativar, é só me pedir *"Ativa o resumo do dia às 7h"*.`
        : `☀️ *Resumo matinal configurado!* Todo dia por volta das *${hora}h* vou te mandar sua agenda do dia, contas que vencem e saldo do mês.`
    );
    return true;
  }

  // 0.13 Memória & Preferências Pessoais da IA ("Me chama de Rê", "Lembra que eu fecho o mês no dia 5", "Minha meta de receita é 15 mil")
  const mChama = limpo.match(/\b(?:me\s+chama|pode\s+me\s+chamar)\s+de\s+([a-zA-ZÀ-ÿ\s]{2,25})/i);
  if (mChama) {
    const apelido = mChama[1].trim().replace(/[.!?]+$/, '');
    await salvarMemoriaUsuarioIa(ownerKey, 'apelido', `Prefere ser chamado(a) de ${apelido}`);
    await params.enviarMensagem(
      params.sendJid,
      `🧠 *Combinado, ${apelido}!* Já gravei na minha memória — vou te chamar assim em todas as nossas conversas!`
    );
    return true;
  }

  const mLembraPref = limpo.match(/\b(?:lembra\s+que|anota\s+que|minha\s+meta\s+de\s+receita)\s+(.{5,180})/i);
  if (mLembraPref && !/\b(pagar|ligar|enviar|consulta|reuni[aã]o|dentista|rem[eé]dio)\b/i.test(lower)) {
    const fato = limpo.trim().slice(0, 180);
    await salvarMemoriaUsuarioIa(ownerKey, 'preferencia', fato);
    await params.enviarMensagem(
      params.sendJid,
      `🧠 *Anotado na minha memória permanente!* Vou considerar isso nas próximas análises e respostas: _"${fato}"_`
    );
    return true;
  }

  // 0.14B SUPERPODERES FORA DA CAIXA (antes dos módulos verticais para evitar colisões como "boleto da cooperativa é golpe?" ou "itens do mercado: café"):
  // Escudo Anti-Golpe | Caçador de Assinaturas | Acerto do Casal | Radar de Inflação Pessoal
  if (detectarPedidoAntiGolpe(limpo)) {
    const respAntiGolpe = await executarEscudoAntiGolpe(limpo);
    await params.enviarMensagem(params.sendJid, respAntiGolpe);
    return true;
  }

  if (detectarPedidoCacadorAssinaturas(limpo)) {
    await ensureFinancasPessoaisTables();
    const sufixoSp = apenasDigitos(params.cleanPhone).slice(-8);
    const uSp =
      sufixoSp.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const keysSp = uSp[0]?.id ? [ownerKey, `user:${uSp[0].id}`] : [ownerKey];
    const respAssin = await executarCacadorAssinaturas(keysSp);
    await params.enviarMensagem(params.sendJid, respAssin);

    // Caçador de economia: além de listar, pesquisa na internet planos mais baratos para as contas fixas
    await params
      .enviarMensagem(params.sendJid, `🔎 Agora vou pesquisar ofertas mais baratas para as suas contas fixas… já te mando.`)
      .catch(() => {});
    const perfilSp = await obterPerfilLeo(params.cleanPhone).catch(() => null);
    const ofertas = await pesquisarOfertasMaisBaratas(keysSp, perfilSp?.cidade || undefined).catch(() => null);
    await params.enviarMensagem(
      params.sendJid,
      ofertas ||
        `Não achei contas fixas de internet, celular, seguro ou streaming cadastradas para pesquisar. Me mande por exemplo _"Minhas contas fixas: internet Vivo 150 dia 10, celular Claro 80 dia 15"_ que eu procuro planos mais baratos.`
    );
    return true;
  }

  if (detectarPedidoAcertoCasal(limpo)) {
    await ensureFinancasPessoaisTables();
    const sufixoCasal = apenasDigitos(params.cleanPhone).slice(-8);
    const uCasal =
      sufixoCasal.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const keysCasal = uCasal[0]?.id ? [ownerKey, `user:${uCasal[0].id}`] : [ownerKey];
    const respCasal = await calcularAcertoCasalWhatsApp({ ownerKeys: keysCasal });
    await params.enviarMensagem(params.sendJid, respCasal);
    return true;
  }

  if (detectarPedidoInflacaoPessoal(limpo)) {
    await ensureFinancasPessoaisTables();
    const sufixoInf = apenasDigitos(params.cleanPhone).slice(-8);
    const uInf =
      sufixoInf.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const keysInf = uInf[0]?.id ? [ownerKey, `user:${uInf[0].id}`] : [ownerKey];
    const respInf = await gerarRelatorioInflacaoPessoal(keysInf);
    await params.enviarMensagem(params.sendJid, respInf);
    return true;
  }

  // Registro rápido de itens do supermercado para o Radar de Inflação Pessoal ("Itens do mercado: café 24,50, arroz 28,90")
  const mItensMercado = limpo.match(/^itens\s+do\s+(?:mercado|supermercado|cupom)\s*:\s*(.+)$/i);
  if (mItensMercado?.[1]) {
    const partes = mItensMercado[1]
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const itensParsed: Array<{ nome: string; preco: number }> = [];
    for (const p of partes) {
      const m = p.match(/^(.+?)\s+(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)$/i);
      if (m) {
        const preco = parseNumeroFlexivel(m[2]);
        if (preco > 0) itensParsed.push({ nome: m[1].trim(), preco });
      }
    }
    if (itensParsed.length > 0) {
      const alertas = await registrarItensMercadoEMedirInflacao({ ownerKey, itens: itensParsed });
      const msgAlertas =
        alertas.length > 0
          ? `\n\n🚨 *Alerta de Inflação Pessoal:*\n${alertas
              .map(
                (a) =>
                  `${a.variacaoPct > 0 ? '📈' : '📉'} *${a.produto}:* ${fmtBRL(a.precoAnterior)} → *${fmtBRL(a.precoAtual)}* (${a.variacaoPct >= 0 ? '+' : ''}${a.variacaoPct}%)`
              )
              .join('\n')}`
          : `\n\n_Na próxima compra desses itens, eu comparo os preços e te aviso exatamente o que subiu!_`;
      await params.enviarMensagem(
        params.sendJid,
        `🛒 *${itensParsed.length} item(ns) registrado(s) no seu Radar de Inflação Pessoal!*${msgAlertas}`
      );
      return true;
    }
  }

  // 0.14C PLANEJAMENTO 360° NO WHATSAPP: Projeção 12m | Regra 50/30/20 | Quitador de Dívidas | FIRE
  const pedidoPlan = detectarPedidoPlanejamentoWhatsApp(limpo);
  if (pedidoPlan) {
    await ensureFinancasPessoaisTables();
    const sufixoPl = apenasDigitos(params.cleanPhone).slice(-8);
    const uPl = sufixoPl.length === 8 ? await buscarUsuariosPorTelefonePf(params.cleanPhone) : [];
    const keysPl = uPl[0]?.id ? [ownerKey, `user:${uPl[0].id}`] : [ownerKey];
    const mesAtualPl = hojeBrasilia().slice(0, 7);
    const inicio3mPl = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);

    const [contasPl, movsPl, recPl, lancsPl, dividasPl, patrPl, perfilPl] = await Promise.all([
      db.$queryRawUnsafe<any[]>(`SELECT nome, saldo_inicial FROM financas_pessoais_contas_bancarias WHERE owner_key = ANY($1::text[])`, keysPl).catch(() => []),
      db.$queryRawUnsafe<any[]>(
        `SELECT conta_ou_cartao, tipo, COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND status = 'pago' AND conta_ou_cartao <> '' GROUP BY conta_ou_cartao, tipo`,
        keysPl
      ).catch(() => []),
      db.$queryRawUnsafe<any[]>(`SELECT tipo, valor, descricao, categoria, dia_vencimento FROM financas_pessoais_recorrencias WHERE owner_key = ANY($1::text[]) AND ativo = TRUE`, keysPl).catch(() => []),
      db.$queryRawUnsafe<any[]>(`SELECT tipo, valor, categoria, descricao, data, status, COALESCE(escopo, 'pf') AS escopo FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND data >= $2 ORDER BY data ASC`, keysPl, inicio3mPl).catch(() => []),
      db.$queryRawUnsafe<any[]>(`SELECT id, credor, tipo, saldo_devedor, taxa_juros_mensal, valor_parcela, parcelas_restantes FROM financas_pessoais_dividas WHERE owner_key = ANY($1::text[]) AND saldo_devedor > 0`, keysPl).catch(() => []),
      db.$queryRawUnsafe<any[]>(`SELECT valor_atual FROM financas_pessoais_patrimonio WHERE owner_key = ANY($1::text[])`, keysPl).catch(() => []),
      db.$queryRawUnsafe<any[]>(`SELECT renda_mensal FROM financas_pessoais_perfil WHERE owner_key = ANY($1::text[]) LIMIT 1`, keysPl).catch(() => []),
    ]);

    let saldoContasPl = 0;
    for (const c of contasPl) {
      const nl = String(c.nome || '').trim().toLowerCase();
      let mv = 0;
      for (const m of movsPl) {
        if (String(m.conta_ou_cartao || '').trim().toLowerCase() === nl) {
          mv += m.tipo === 'receita' ? Number(m.total || 0) : -Number(m.total || 0);
        }
      }
      saldoContasPl += Number(c.saldo_inicial || 0) + mv;
    }

    const pfPl = lancsPl.filter((l) => String(l.escopo || 'pf') === 'pf');
    const mesListaPl = pfPl.filter((l) => String(l.data || '').startsWith(mesAtualPl));
    const recMesPl = mesListaPl.filter((l) => l.tipo === 'receita').reduce((a, l) => a + Number(l.valor || 0), 0);
    const despMesPl = mesListaPl.filter((l) => l.tipo === 'despesa').map((l) => ({
      categoria: String(l.categoria || 'Outros'),
      valor: Number(l.valor || 0),
      descricao: String(l.descricao || ''),
    }));
    const despMesTotPl = despMesPl.reduce((a, d) => a + d.valor, 0);
    if (contasPl.length === 0) saldoContasPl = Math.round((recMesPl - despMesTotPl) * 100) / 100;

    const recsNorm = recPl.map((r) => ({
      tipo: (r.tipo === 'receita' ? 'receita' : 'despesa') as 'receita' | 'despesa',
      valor: Number(r.valor || 0),
      descricao: String(r.descricao || ''),
      categoria: String(r.categoria || ''),
      diaVencimento: Number(r.dia_vencimento || 5),
    }));
    const divsNorm = dividasPl.map((d) => ({
      id: String(d.id),
      credor: String(d.credor || 'Dívida'),
      tipo: String(d.tipo || 'emprestimo'),
      saldoDevedor: Number(d.saldo_devedor || 0),
      taxaJurosMensal: Number(d.taxa_juros_mensal || 0),
      valorParcela: Number(d.valor_parcela || 0),
      parcelasRestantes: Number(d.parcelas_restantes || 1),
    }));

    let respostaPl = '';
    if (pedidoPlan === 'projecao_12m') {
      const proj = projetarFluxoCaixa12Meses({
        saldoInicial: saldoContasPl,
        mesBase: mesAtualPl,
        recorrencias: recsNorm,
        lancamentosFuturos: pfPl.filter((l) => String(l.data || '') >= `${mesAtualPl}-01`),
        dividas: divsNorm,
        mediaReceitaFallback: Math.round((pfPl.filter((l) => l.tipo === 'receita').reduce((a, l) => a + Number(l.valor || 0), 0) / 3) * 100) / 100,
        mediaDespesaFallback: Math.round((pfPl.filter((l) => l.tipo === 'despesa').reduce((a, l) => a + Number(l.valor || 0), 0) / 3) * 100) / 100,
      });
      respostaPl = formatarProjecao12MesesWhatsApp(proj);
    } else if (pedidoPlan === 'regra_50_30_20') {
      const rendaBase = Math.max(
        recMesPl,
        Number(perfilPl[0]?.renda_mensal || 0),
        recsNorm.filter((r) => r.tipo === 'receita').reduce((a, r) => a + r.valor, 0)
      );
      respostaPl = formatarRegra503020WhatsApp(calcularDiagnostico503020({ rendaMensal: rendaBase, despesas: despMesPl }));
    } else if (pedidoPlan === 'quitador_dividas') {
      respostaPl = formatarQuitadorDividasWhatsApp(simularQuitacaoDividas({ dividas: divsNorm, mesBase: mesAtualPl }));
    } else {
      const patInv = patrPl.reduce((a, p) => a + Math.max(0, Number(p.valor_atual || 0)), 0);
      const rendaBase = Math.max(recMesPl, Number(perfilPl[0]?.renda_mensal || 0));
      const gastoAlvo = Math.max(2500, despMesTotPl || 4500);
      respostaPl = formatarFireWhatsApp(
        simularIndependenciaFire({
          patrimonioInvestido: patInv,
          gastoMensalAlvo: gastoAlvo,
          aporteMensal: Math.max(500, rendaBase - gastoAlvo),
        })
      );
    }

    await params.enviarMensagem(params.sendJid, respostaPl);
    return true;
  }

  // 0.13B Controle de Obras (Construtor): gastos na obra, diárias, fornecedores e cotações por WhatsApp
  if (!params.mediaUrl && interpretarComandoObrasTexto(limpo)) {
    const usuariosMatch = await buscarUsuariosPorTelefonePf(params.cleanPhone).catch(() => []);
    const userIds = usuariosMatch.map((u) => u.id);
    const allKeysObra = Array.from(new Set([ownerKey, ...userIds.map((id) => `user:${id}`)]));
    // Membro da equipe de obras de alguém: trabalha no espaço do dono (lib/leo-compartilhamento.ts)
    const escopoObra = await chavesDoModulo(params.cleanPhone, 'obras', { ownerKey, allKeys: allKeysObra, userId: userIds[0] || null });
    const tratadoObra = await processarComandoObrasWhatsApp({
      ownerKey: escopoObra.ownerKey,
      allKeys: escopoObra.allKeys,
      userId: escopoObra.userId,
      cleanPhone: params.cleanPhone,
      sendJid: params.sendJid,
      texto: limpo,
      formaPagamento: inferirFormaPagamento(limpo),
      contaOuCartao: detectarContaOuCartaoNoTexto(limpo) || '',
      enviarMensagem: params.enviarMensagem,
    });
    if (tratadoObra) return true;
  }

  // 0.13C Controle Logístico & Frota (abastecimento com km/L, pedágio, manutenção, frete e CNH)
  if (interpretarComandoLogisticaTexto(limpo)) {
    const usuariosMatch = await buscarUsuariosPorTelefonePf(params.cleanPhone).catch(() => []);
    const userIds = usuariosMatch.map((u) => u.id);
    const allKeysLog = Array.from(new Set([ownerKey, ...userIds.map((id) => `user:${id}`)]));
    let empresaIdsCliente: string[] = [];
    if (userIds[0]) {
      const uInfo = await db.user
        .findUnique({ where: { id: userIds[0] }, select: { role: true, empresaIds: true } })
        .catch(() => null);
      if (uInfo?.role === 'cliente' && Array.isArray(uInfo.empresaIds)) {
        empresaIdsCliente = uInfo.empresaIds;
      }
    }
    // Gestor que participa da frota de alguém: trabalha na frota do dono
    const escopoLog = await chavesDoModulo(params.cleanPhone, 'logistica', { ownerKey, allKeys: allKeysLog, userId: userIds[0] || null });
    const tratadoLog = await processarComandoLogisticaWhatsApp({
      ownerKey: escopoLog.ownerKey,
      allKeys: escopoLog.allKeys,
      empresaIdsCliente: escopoLog.membroDe ? [] : empresaIdsCliente,
      userId: escopoLog.userId,
      cleanPhone: params.cleanPhone,
      sendJid: params.sendJid,
      texto: limpo,
      mediaUrl: params.mediaUrl || null,
      enviarMensagem: params.enviarMensagem,
    });
    if (tratadoLog) return true;
  }

  // 0.13D Controle Financeiro Agro & LCDPR (safras, custeio, vendas, XML NF-e, extrato leite, GTA/balança OCR, fallback IA e crédito rural)
  if (
    pareceAnexoOuComandoAgro({ texto: limpo, mediaUrl: params.mediaUrl, fileName: params.fileName }) ||
    interpretarComandoAgroTexto(limpo) ||
    pareceMensagemAgroLivre(limpo)
  ) {
    const usuariosMatch = await buscarUsuariosPorTelefonePf(params.cleanPhone).catch(() => []);
    const userIds = usuariosMatch.map((u) => u.id);
    const allKeysAgro = Array.from(new Set([ownerKey, ...userIds.map((id) => `user:${id}`)]));
    // Membro da equipe da fazenda de alguém: trabalha no espaço do dono
    const escopoAgro = await chavesDoModulo(params.cleanPhone, 'agro', { ownerKey, allKeys: allKeysAgro, userId: userIds[0] || null });
    const tratadoAgro = await processarComandoAgroWhatsApp({
      ownerKey: escopoAgro.ownerKey,
      allKeys: escopoAgro.allKeys,
      chatId: params.chatId,
      userId: escopoAgro.userId,
      cleanPhone: params.cleanPhone,
      sendJid: params.sendJid,
      texto: limpo,
      formaPagamento: inferirFormaPagamento(limpo),
      mediaUrl: params.mediaUrl || null,
      fileName: params.fileName || null,
      apenasOperacional: escopoAgro.papel === 'operacional',
      enviarMensagem: params.enviarMensagem,
    });
    if (tratadoAgro) return true;
  }

  // 0.13c Módulo Clínicas & Pacientes (equipe/profissional mandando direto para o Léo)
  {
    const {
      interpretarComandoClinicaEquipeTexto,
      processarComandoClinicaEquipeWhatsApp,
    } = await import('./financas-pessoais-clinica');
    if (interpretarComandoClinicaEquipeTexto(limpo)) {
      const usuariosMatch = await buscarUsuariosPorTelefonePf(params.cleanPhone).catch(() => []);
      const userIds = usuariosMatch.map((u) => u.id);
      const allKeysClinica = Array.from(new Set([ownerKey, ...userIds.map((id) => `user:${id}`)]));
      const escopoClinica = await chavesDoModulo(params.cleanPhone, 'clinica', {
        ownerKey,
        allKeys: allKeysClinica,
        userId: userIds[0] || null,
      });
      const tratadoClinica = await processarComandoClinicaEquipeWhatsApp({
        ownerKey: escopoClinica.ownerKey,
        allKeys: escopoClinica.allKeys,
        userId: escopoClinica.userId,
        cleanPhone: params.cleanPhone,
        sendJid: params.sendJid,
        texto: limpo,
        enviarMensagem: params.enviarMensagem,
      });
      if (tratadoClinica) return true;
    }
  }

  // 0.14 Consulta de Orçamento / Gasto por Categoria, Gastos do Dia ou Resumo Rápido
  const pedeGastoDia = /\b(quanto\s+(?:eu\s+)?gastei\s+(?:hoje|ontem)|gastos?\s+de\s+(?:hoje|ontem)|resumo\s+de\s+(?:hoje|ontem))\b/i.test(
    lower
  );
  const pedeQuantoSobrouMes =
    /\b(quanto\s+sobrou\s+(pra|para)\s+fechar\s+o\s+m[eê]s|quanto\s+sobrou\s+esse\s+m[eê]s|saldo\s+do\s+m[eê]s)\b/i.test(lower) ||
    // "resumo" fica de fora: "meu resumo do mês" é o resumo completo (gráfico e casal), não o fechamento curto.
    /^(?:meu\s+)?(?:saldo|extrato|fechamento)(?:\s+d[eo]\s+m[eê]s)?[?!.]*$/i.test(lower);
  const mCatConsulta = lower.match(
    /\b(?:quanto\s+sobrou\s+(?:do\s+or[cç]amento\s+de|da\s+meta\s+de|de)|quanto\s+(?:eu\s+)?gastei\s+(?:de|em|com|no|na)|quanto\s+foi\s+(?:de|em|com))\s+([a-zA-ZÀ-ÿ\s]{3,35})/i
  );

  if (pedeGastoDia) {
    await ensureFinancasPessoaisTables();
    const hojeStr = hojeBrasilia();
    const alvoData = /\bontem\b/i.test(lower)
      ? new Date(Date.parse(`${hojeStr}T12:00:00Z`) - 86400000).toISOString().slice(0, 10)
      : hojeStr;
    const rotuloDia = /\bontem\b/i.test(lower) ? 'ontem' : 'hoje';
    const rowsDia = await db
      .$queryRawUnsafe<Array<{ descricao: string; categoria: string; valor: number }>>(
        `SELECT descricao, categoria, valor FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND tipo = 'despesa' AND data = $2
         ORDER BY created_at DESC LIMIT 15`,
        ownerKey,
        alvoData
      )
      .catch(() => []);
    const totalDia = rowsDia.reduce((acc, r) => acc + Number(r.valor || 0), 0);
    const linesDia = [
      `📊 *Gastos de ${rotuloDia} (${alvoData.split('-').reverse().join('/')}):*`,
      `• *Total:* ${fmtBRL(totalDia)} (${rowsDia.length} lançamento${rowsDia.length === 1 ? '' : 's'})`,
      ...rowsDia.slice(0, 5).map((r) => `• ${r.descricao || r.categoria}: *${fmtBRL(Number(r.valor || 0))}*`),
    ];
    await params.enviarMensagem(params.sendJid, linesDia.join('\n'));
    return true;
  }

  if (pedeQuantoSobrouMes || mCatConsulta) {
    await ensureFinancasPessoaisTables();
    const mesAtual = new Date().toISOString().slice(0, 7);

    if (mCatConsulta && !pedeQuantoSobrouMes) {
      const termoCat = mCatConsulta[1]
        .trim()
        .replace(/[?!.]+$/, '')
        .replace(/\s+(?:hoje|ontem|anteontem|(?:esse|este|no)\s+m[eê]s).*$/i, '')
        .trim();
      const catAlvo =
        CATEGORIAS_PF.find((c) => c.toLowerCase() === termoCat.toLowerCase()) ||
        inferirCategoria(termoCat, 'despesa');

      const [gastosCat, metaCat] = await Promise.all([
        db.$queryRawUnsafe<Array<{ total: number; qtd: number }>>(
          `SELECT COALESCE(SUM(valor), 0)::float AS total, COUNT(*)::int AS qtd
           FROM financas_pessoais_lancamentos
           WHERE owner_key = $1 AND tipo = 'despesa' AND data LIKE $2
             AND (LOWER(categoria) = LOWER($3) OR LOWER(descricao) LIKE $4)`,
          ownerKey,
          `${mesAtual}%`,
          catAlvo,
          `%${termoCat.toLowerCase()}%`
        ),
        db.$queryRawUnsafe<Array<{ limite_mensal: number }>>(
          `SELECT limite_mensal FROM financas_pessoais_metas
           WHERE owner_key = $1 AND LOWER(categoria) = LOWER($2) LIMIT 1`,
          ownerKey,
          catAlvo
        ),
      ]);

      const totalGasto = Number(gastosCat[0]?.total || 0);
      const qtd = Number(gastosCat[0]?.qtd || 0);
      const limite = Number(metaCat[0]?.limite_mensal || 0);

      const linhas = [
        `📊 *${catAlvo} em ${mesAtual}:*`,
        `• *Total gasto:* ${fmtBRL(totalGasto)} (${qtd} lançamento${qtd === 1 ? '' : 's'})`,
      ];
      if (limite > 0) {
        const sobrou = limite - totalGasto;
        const pct = Math.round((totalGasto / limite) * 100);
        linhas.push(`• *Orçamento mensal:* ${fmtBRL(limite)} (${pct}% usado)`);
        linhas.push(
          sobrou >= 0
            ? `• 🟢 *Ainda sobra:* ${fmtBRL(sobrou)}`
            : `• 🚨 *Estourou em:* ${fmtBRL(Math.abs(sobrou))}`
        );
      } else {
        linhas.push(`_Dica: defina um orçamento mandando "Meta de ${catAlvo} 800"._`);
      }

      await params.enviarMensagem(params.sendJid, linhas.join('\n'));
      return true;
    }

    if (pedeQuantoSobrouMes) {
      const rowsMes = await db.$queryRawUnsafe<Array<{ tipo: string; total: number }>>(
        `SELECT tipo, COALESCE(SUM(valor), 0)::float AS total
         FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND data LIKE $2 GROUP BY tipo`,
        ownerKey,
        `${mesAtual}%`
      );
      let ent = 0;
      let sai = 0;
      for (const r of rowsMes) {
        if (r.tipo === 'receita') ent += Number(r.total || 0);
        else sai += Number(r.total || 0);
      }
      const saldo = ent - sai;
      await params.enviarMensagem(
        params.sendJid,
        `💵 *Fechamento parcial de ${mesAtual}:*\n• 🟢 Entrou: ${fmtBRL(ent)}\n• 🔴 Saiu: ${fmtBRL(sai)}\n• ${saldo >= 0 ? '✅ *Sobrou:*' : '🚨 *Saldo negativo:*'} *${fmtBRL(saldo)}*`
      );
      return true;
    }
  }

  // 0.15 MODO CONCIERGE 360° (Pesquisa Web ao vivo + Bolso Real + Ações em 1 mensagem!)
  // Ações rápidas sobre o último plano ("Salva como sonho", "Lança como conta a pagar", "Joga na lista de compras", "Manda em PDF")
  const acaoConcierge = detectarAcaoRapidaConcierge(limpo);
  if (acaoConcierge) {
    const ultimoPlano = await obterUltimoPlanoConcierge(ownerKey);
    if (ultimoPlano) {
      await ensureFinancasPessoaisTables();
      const resAcao = await executarAcaoRapidaConcierge({
        ownerKey,
        cleanPhone: params.cleanPhone,
        acao: acaoConcierge,
        plano: ultimoPlano,
      });
      if (resAcao.pdfBase64 && resAcao.pdfNome) {
        await params.enviarMensagem(params.sendJid, resAcao.texto, {
          mediaType: 'document',
          mediaUrl: `data:application/pdf;base64,${resAcao.pdfBase64}`,
          fileName: resAcao.pdfNome,
          mimeType: 'application/pdf',
        });
      } else {
        await params.enviarMensagem(params.sendJid, resAcao.texto);
      }
      return true;
    }
  }

  // Pesquisa & Planejamento Inteligente (Viagem 360°, Hotel barato, Estrada/Combustível, Menor Preço, Cardápio, Financiamento vs Consórcio, Dia a Dia)
  const tipoConcierge = detectarIntencaoConcierge(limpo);
  if (tipoConcierge) {
    await ensureFinancasPessoaisTables();
    const sufixoConc = apenasDigitos(params.cleanPhone).slice(-8);
    const uConc =
      sufixoConc.length === 8
        ? await buscarUsuariosPorTelefonePf(params.cleanPhone)
        : [];
    const ownerKeysConc = uConc[0]?.id ? [ownerKey, `user:${uConc[0].id}`] : [ownerKey];

    // A pesquisa real leva de 10 a 30 s: avisa na hora para o cliente não achar que travou
    await params
      .enviarMensagem(params.sendJid, `🔎 Pesquisando as melhores opções pra você… já te mando tudo pronto.`)
      .catch(() => {});

    const perfilConc = await obterPerfilLeo(params.cleanPhone).catch(() => null);
    const { mensagem } = await executarConciergeWhatsApp({
      ownerKey,
      ownerKeys: ownerKeysConc,
      tipo: tipoConcierge,
      pergunta: limpo,
      cidade: perfilConc?.cidade || '',
    });
    await params.enviarMensagem(params.sendJid, mensagem);
    return true;
  }

  // 0. Relatório Mensal ou Pasta IRPF em PDF direto no WhatsApp!
  if (
    /\bpdf\b/i.test(lower) &&
    /\b(gastos?|relat[oó]rio|resumo|extrato|m[eê]s|irpf|imposto\s+de\s+renda|pasta\s+irpf|dedut[ií]ve)/i.test(lower) &&
    !/\b(nfs-?e|nota\s+fiscal)\b/i.test(lower)
  ) {
    await ensureFinancasPessoaisTables();
    const hoje = hojeBrasilia();
    const mesAtual = hoje.slice(0, 7);
    const anoAtual = hoje.slice(0, 4);

    if (/\b(irpf|imposto\s+de\s+renda|dedut[ií]ve)\b/i.test(lower)) {
      const irpfRows = await db.$queryRawUnsafe<any[]>(
        `SELECT data, categoria, descricao, valor, (comprovante_data IS NOT NULL) AS tem_comp
         FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND dedutivel_irpf = TRUE AND data LIKE $2
         ORDER BY data DESC`,
        ownerKey,
        `${anoAtual}%`
      );
      const pdfUrl = gerarPdfPastaIrpf({
        ano: anoAtual,
        itens: irpfRows.map((r) => ({
          data: String(r.data || ''),
          categoria: String(r.categoria || ''),
          descricao: String(r.descricao || ''),
          valor: Number(r.valor || 0),
          temComprovante: Boolean(r.tem_comp),
        })),
      });
      await params.enviarMensagem(
        params.sendJid,
        `📋 Segue o PDF da sua *Pasta IRPF (${anoAtual})* com ${irpfRows.length} item(ns) dedutível(is)!`,
        {
          mediaType: 'document',
          mediaUrl: pdfUrl,
          fileName: `Pasta_IRPF_${anoAtual}.pdf`,
          mimeType: 'application/pdf',
        }
      );
      return true;
    }

    const rows = await db.$queryRawUnsafe<any[]>(
      `SELECT data, tipo, categoria, forma_pagamento, descricao, valor
       FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND data LIKE $2
       ORDER BY data DESC`,
      ownerKey,
      `${mesAtual}%`
    );
    let entrou = 0;
    let saiu = 0;
    const catMap = new Map<string, number>();
    for (const r of rows) {
      const v = Number(r.valor || 0);
      if (r.tipo === 'receita') entrou += v;
      else {
        saiu += v;
        catMap.set(r.categoria, (catMap.get(r.categoria) || 0) + v);
      }
    }
    const porCategoria = Array.from(catMap.entries())
      .map(([categoria, total]) => ({ categoria, total }))
      .sort((a, b) => b.total - a.total);
    const pdfUrl = gerarPdfResumoMensalPf({
      mes: mesAtual,
      entrou,
      saiu,
      saldo: entrou - saiu,
      porCategoria,
      lancamentos: rows.map((r) => ({
        data: String(r.data || ''),
        tipo: String(r.tipo || 'despesa'),
        categoria: String(r.categoria || 'Outros'),
        formaPagamento: String(r.forma_pagamento || 'PIX'),
        descricao: String(r.descricao || ''),
        valor: Number(r.valor || 0),
      })),
    });
    await params.enviarMensagem(
      params.sendJid,
      `📊 Segue o *Relatório Mensal em PDF (${mesAtual})* com todos os seus lançamentos!`,
      {
        mediaType: 'document',
        mediaUrl: pdfUrl,
        fileName: `Relatorio_Financas_${mesAtual}.pdf`,
        mimeType: 'application/pdf',
      }
    );
    return true;
  }

  // 1. Consulta de Resumo Pessoal do Mês
  const pedeResumo =
    /\b(quanto\s+(eu\s+)?gastei|meu\s+resumo\s+(financeiro|pessoal)|resumo\s+do\s+m[eê]s|meus\s+gastos|onde\s+(eu\s+)?(estou|t[oô])\s+gastando|saldo\s+pessoal|minhas\s+finan[cç]as)\b/i.test(
      lower
    );
  if (pedeResumo) {
    await ensureFinancasPessoaisTables();
    const mesAtual = hojeBrasilia().slice(0, 7);
    const anoAtual = mesAtual.slice(0, 4);
    // Casal que compartilha finanças: o resumo mostra os dois (o IRPF continua individual)
    const chavesCasal = await chavesDoParceiro(params.cleanPhone).catch(() => [] as string[]);
    const keysResumo = [ownerKey, ...chavesCasal];
    const [rowsMes, rowsIrpf] = await Promise.all([
      db.$queryRawUnsafe<any[]>(
        `SELECT tipo, categoria, valor FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND data LIKE $2`,
        keysResumo,
        `${mesAtual}%`
      ),
      db.$queryRawUnsafe<any[]>(
        `SELECT COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND dedutivel_irpf = TRUE AND data LIKE $2`,
        ownerKey,
        `${anoAtual}%`
      ),
    ]);

    let entrou = 0;
    let saiu = 0;
    const porCat = new Map<string, number>();
    for (const r of rowsMes) {
      const v = Number(r.valor || 0);
      if (r.tipo === 'receita') entrou += v;
      else {
        saiu += v;
        const c = String(r.categoria || 'Outros');
        porCat.set(c, (porCat.get(c) || 0) + v);
      }
    }
    const topCats = Array.from(porCat.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const totalIrpf = Number(rowsIrpf[0]?.total || 0);

    const saldoMes = entrou - saiu;
    const dicaConsultiva =
      saldoMes < 0
        ? `💼 _Caixa apertado neste mês? A Privilege estrutura linhas de Capital de Giro e troca de dívidas caras com juros menores. Responda *"Quero simular capital de giro"* para receber uma proposta._`
        : saldoMes >= 600
        ? `🏛️ _Parabéns pela sobra de ${fmtBRL(saldoMes)}! Quer transformar parte disso em patrimônio com *Consórcio Estratégico* sem juros de financiamento? Responda *"Quero simular consórcio"*._`
        : `_Dica: mande "Gastei 85 no mercado" ou "Meta de alimentação 1000" a qualquer hora._`;

    await params.enviarMensagem(
      params.sendJid,
      [
        chavesCasal.length ? `💰 *Resumo Financeiro do Casal (${mesAtual})*` : `💰 *Resumo Financeiro Pessoal (${mesAtual})*`,
        ...(chavesCasal.length ? ['_Soma os lançamentos de vocês dois._'] : []),
        '',
        `🟢 *Entrou:* ${fmtBRL(entrou)}`,
        `🔴 *Saiu:* ${fmtBRL(saiu)}`,
        `💵 *Saldo do mês:* ${fmtBRL(saldoMes)}`,
        ...(topCats.length > 0
          ? ['', `📊 *Maiores gastos:*`, ...topCats.map(([c, v]) => `• ${c}: ${fmtBRL(v)}`)]
          : ['', '_Nenhum lançamento pessoal registrado neste mês ainda._']),
        ...(totalIrpf > 0 ? ['', `📋 *Dedutíveis IRPF (${anoAtual}):* ${fmtBRL(totalIrpf)}`] : []),
        '',
        dicaConsultiva,
      ].join('\n')
    );

    // Gráfico do mês em imagem, comparando cada categoria com o mês anterior
    if (porCat.size > 0) {
      try {
        const [yy, mm] = mesAtual.split('-').map(Number);
        const mesAnt = `${mm === 1 ? yy - 1 : yy}-${String(mm === 1 ? 12 : mm - 1).padStart(2, '0')}`;
        const ant = await db.$queryRawUnsafe<Array<{ categoria: string; total: number }>>(
          `SELECT categoria, COALESCE(SUM(valor), 0)::float AS total FROM financas_pessoais_lancamentos
           WHERE owner_key = $1 AND tipo = 'despesa' AND data LIKE $2 GROUP BY categoria`,
          ownerKey,
          `${mesAnt}%`
        );
        const antMap = new Map(ant.map((a) => [a.categoria, Number(a.total || 0)]));
        const { gerarGraficoMesPng } = await import('./leo-grafico');
        const nomeMes = new Date(Date.UTC(yy, mm - 1, 15)).toLocaleString('pt-BR', { month: 'long', timeZone: 'UTC' });
        const png = await gerarGraficoMesPng({
          titulo: `${nomeMes.charAt(0).toUpperCase() + nomeMes.slice(1)} de ${yy}`,
          entrou,
          saiu,
          categorias: Array.from(porCat.entries()).map(([nome, valor]) => ({ nome, valor, mesAnterior: antMap.get(nome) })),
        });
        if (png) {
          await params.enviarMensagem(params.sendJid, '📊 Seu mês em um gráfico', {
            mediaType: 'image',
            mediaUrl: png,
            mimeType: 'image/png',
          });
        }
      } catch (err) {
        console.warn('[Léo] Falha ao gerar o gráfico do mês:', err);
      }
    }
    return true;
  }

  // 2. Definir Meta Mensal ("Meta de alimentação 1000" / "Limite de lazer 500")
  const mMeta = limpo.match(/^(?:meta|limite)\s+(?:de\s+|para\s+)?([a-zA-ZÀ-ÿ\s]{3,28}?)\s+(?:de\s+|r\$\s*)?(\d[\d.,]*)/i);
  if (mMeta) {
    const valorMeta = parseValor(mMeta[2]);
    if (valorMeta > 0) {
      await ensureFinancasPessoaisTables();
      const cat = inferirCategoria(mMeta[1], 'despesa');
      const catFinal = cat !== 'Outros' ? cat : mMeta[1].trim().replace(/^\w/, (c) => c.toUpperCase());
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_metas (id, owner_key, categoria, limite_mensal, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (owner_key, categoria) DO UPDATE SET limite_mensal = EXCLUDED.limite_mensal, updated_at = NOW()`,
        crypto.randomUUID(),
        ownerKey,
        catFinal,
        Math.round(valorMeta * 100) / 100
      );
      await params.enviarMensagem(
        params.sendJid,
        `🎯 *Meta definida!* Limite mensal de *${catFinal}*: *${fmtBRL(valorMeta)}*. Vou te avisar conforme você for lançando seus gastos!`
      );
      return true;
    }
  }

  // 3. Desfazer último lançamento ("Apaga o último gasto" / "Desfazer último lançamento")
  if (/^(?:apag[ae]r?|exclu[ia]r?|desfaz(?:er)?|cancel[ae]r?)\s+(?:o\s+)?[uú]ltim[oa]\s+(?:gasto|lan[cç]amento|despesa|receita)/i.test(lower)) {
    await ensureFinancasPessoaisTables();
    const ult = await db.$queryRawUnsafe<any[]>(
      `SELECT id, descricao, valor FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 ORDER BY created_at DESC LIMIT 1`,
      ownerKey
    );
    if (!ult[0]) {
      await params.enviarMensagem(params.sendJid, 'Não encontrei nenhum lançamento pessoal recente para apagar.');
      return true;
    }
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE id = $1`, ult[0].id);
    await params.enviarMensagem(
      params.sendJid,
      `🗑️ Lançamento apagado: *${ult[0].descricao}* (${fmtBRL(Number(ult[0].valor))}).`
    );
    return true;
  }

  // 3.2 Corrigir valor do último lançamento ("corrige o último, o valor é 92" / "o almoço foi 45, não 54")
  if (/(?:corrig[ei]r?|alter[ae]r?|mud[ae]r?)\s+(?:o\s+)?[uú]ltimo/i.test(lower)) {
    const valCorrigido = parseValor(limpo);
    if (valCorrigido > 0) {
      await ensureFinancasPessoaisTables();
      const ult = await db.$queryRawUnsafe<any[]>(
        `SELECT id, descricao, valor FROM financas_pessoais_lancamentos WHERE owner_key = $1 ORDER BY created_at DESC LIMIT 1`,
        ownerKey
      );
      if (ult[0]) {
        await db.$executeRawUnsafe(`UPDATE financas_pessoais_lancamentos SET valor = $1 WHERE id = $2`, valCorrigido, ult[0].id);
        await params.enviarMensagem(
          params.sendJid,
          `✏️ *Último lançamento corrigido!*\n• *Descrição:* ${ult[0].descricao}\n• *De:* ${fmtBRL(Number(ult[0].valor))} → *Para:* ${fmtBRL(valCorrigido)}`
        );
        return true;
      }
    }
  }

  // 3.3 Maiores gastos do mês ("quais foram meus 3 maiores gastos do mês?")
  if (/(?:maiores?\s+gastos?|top\s+\d*\s*gastos?)/i.test(lower)) {
    await ensureFinancasPessoaisTables();
    const mesAtual = new Date().toISOString().slice(0, 7);
    const tops = await db.$queryRawUnsafe<any[]>(
      `SELECT descricao, categoria, valor, data FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND tipo = 'despesa' AND data LIKE $2
       ORDER BY valor DESC LIMIT 5`,
      ownerKey,
      `${mesAtual}%`
    );
    if (tops.length === 0) {
      await params.enviarMensagem(params.sendJid, `Você ainda não registrou despesas em ${mesAtual}.`);
      return true;
    }
    const lista = tops
      .map((t, i) => `${i + 1}. *${t.descricao}* (${t.categoria}) — *${fmtBRL(Number(t.valor))}*`)
      .join('\n');
    await params.enviarMensagem(params.sendJid, `🏆 *Seus maiores gastos em ${mesAtual}:*\n\n${lista}`);
    return true;
  }

  if (!params.mediaUrl && /\d/.test(limpo) && !/^anexar\b/i.test(limpo)) {
    const resposta = await tratarReciboIrpf(ownerKey, limpo, undefined, conversa);
    if (resposta) {
      await params.enviarMensagem(params.sendJid, resposta);
      return true;
    }
  }

  // 3.35 Só um valor ("8.173,00", "R$ 50"), fora do cadastro: pergunta o que é em vez de virar gasto sem
  // descrição. 1 a 10 ficam para as respostas de menu (categoria) logo abaixo.
  if (!params.mediaUrl) {
    const vs = await import('./leo-valor-solto');
    const valorSolto = vs.ehNumeroDeMenu(limpo) ? 0 : vs.valorSoltoDaMensagem(limpo);
    if (valorSolto > 0) {
      await vs.guardarValorPendente(ownerKey, valorSolto).catch(() => {});
      await params.enviarMensagem(params.sendJid, vs.perguntaValorSolto(fmtBRL(valorSolto)));
      return true;
    }
  }

  // 3.4 Responder categoria de um lançamento recém-anotado que ficou sem categoria ("1" / "Alimentação" / "Pets")
  // Mesmo menu mostrado ao cliente (TEXTO_MENU_CATEGORIAS: 9 = Juros, 10 = Outros). Antes esta lista era a
  // antiga (9 = Outros) e só aceitava 1 a 9: "10" virava um gasto de R$ 10 (caso Falkoski, 04/12/2026).
  const MENU_CATEGORIAS_RAPIDAS = MENU_CATEGORIAS_LEO;
  const ehRespostaCategoria =
    /^(?:10|[1-9])$/.test(lower) ||
    /^(?:10|[1-9])\s*[-–.)]?\s+[a-zà-ÿ\s/]{2,30}$/i.test(lower) ||
    MENU_CATEGORIAS_RAPIDAS.some((c) => c.toLowerCase() === lower) ||
    /^categoria[:\s]+(.+)$/i.test(lower);

  if (ehRespostaCategoria) {
    await ensureFinancasPessoaisTables();
    const pendCat = await db.$queryRawUnsafe<any[]>(
      `SELECT id, descricao, valor, tipo, COALESCE(escopo, 'pf') AS escopo,
              (comprovante_data IS NOT NULL) AS tem_comprovante
       FROM financas_pessoais_lancamentos
       WHERE owner_key = $1 AND categoria = 'Outros' AND tipo = 'despesa'
         AND created_at >= NOW() - INTERVAL '10 minutes'
       ORDER BY created_at DESC LIMIT 1`,
      ownerKey
    );
    if (pendCat[0]) {
      let novaCat = '';
      const mNum = lower.match(/^(10|[1-9])(?![\d.,])/);
      if (mNum) {
        novaCat = MENU_CATEGORIAS_RAPIDAS[Number(mNum[1]) - 1] || 'Outros';
      } else {
        const mCat = limpo.match(/^categoria[:\s]+(.+)$/i);
        const rawCat = (mCat ? mCat[1] : limpo).trim();
        const encontrada = MENU_CATEGORIAS_RAPIDAS.find((c) => c.toLowerCase() === rawCat.toLowerCase());
        novaCat = encontrada || rawCat.charAt(0).toUpperCase() + rawCat.slice(1).slice(0, 35);
      }
      const avaliacaoCat = avaliarDespesaDedutivelIrpf(String(pendCat[0].descricao || ''), novaCat);
      const ehIrpf = avaliacaoCat.dedutivel && String(pendCat[0].escopo) !== 'pj';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_lancamentos SET categoria = $1, dedutivel_irpf = $2 WHERE id = $3`,
        novaCat,
        ehIrpf,
        pendCat[0].id
      );

      // Auto-aprendizado permanente: grava a palavra-chave principal da descrição -> novaCat!
      let linhaAprendizado = '';
      if (novaCat !== 'Outros') {
        const termoAprendido = extrairTermoAprendizado(String(pendCat[0].descricao || ''));
        if (termoAprendido && termoAprendido.length >= 3) {
          await ensureFinancasPremiumTables();
          const jaTemRegra = await db.$queryRawUnsafe<Array<{ id: string }>>(
            `SELECT id FROM financas_pessoais_regras_cat WHERE owner_key = $1 AND LOWER(termo) = LOWER($2) LIMIT 1`,
            ownerKey,
            termoAprendido
          );
          if (jaTemRegra.length === 0) {
            await db.$executeRawUnsafe(
              `INSERT INTO financas_pessoais_regras_cat (id, owner_key, termo, categoria, created_at)
               VALUES ($1, $2, $3, $4, NOW())`,
              crypto.randomUUID(),
              ownerKey,
              termoAprendido,
              novaCat
            );
          }
          linhaAprendizado = `\n🧠 *Aprendi!* Da próxima vez que aparecer *"${termoAprendido}"*, já vou classificar automaticamente em *${novaCat}*!`;
        }
      }

      await params.enviarMensagem(
        params.sendJid,
        [
          `✅ *Categoria atualizada!*\n• *Lançamento:* ${pendCat[0].descricao} (${fmtBRL(Number(pendCat[0].valor))})\n• *Nova categoria:* *${novaCat}*`,
          ehIrpf
            ? pendCat[0].tem_comprovante
              ? '📋 Marcado também na *Pasta IRPF* (com o documento que você já enviou)!'
              : montarPedidoDocumentoIrpf(avaliacaoCat, String(pendCat[0].descricao || ''))
            : avaliacaoCat.motivoNaoDedutivel
              ? `ℹ️ ${avaliacaoCat.motivoNaoDedutivel}`
              : '',
        ]
          .filter(Boolean)
          .join('\n') + linhaAprendizado
      );
      return true;
    }
  }

  // Uma opção sem menu ativo não autoriza criar ou alterar um lançamento.
  if (!params.mediaUrl && /^(?:10|[1-9])$/.test(lower)) {
    await params.enviarMensagem(params.sendJid, 'Não encontrei um menu aberto para essa opção. Se for um gasto, envie o valor e a descrição, por exemplo “gastei R$ 5 na padaria”.');
    return true;
  }

  const anexoFiscal = params.mediaUrl && pareceDocumentoFiscalParaAnexar({
    texto: limpo,
    mediaUrl: params.mediaUrl,
    aguardandoNota: params.mediaUrl.startsWith('data:application/pdf') && (await temGastoEsperandoNota(ownerKey)),
    textoPdf: await textoDoPdfParaNota(params.mediaUrl),
  });

  const pedidoGuardarIrpf =
    /(?:guardar|salvar|arquivar|colocar|anexar|mandar|enviar|lan[cç]ar|pasta)\s+(?:para\s+(?:o\s+)?|no\s+|na\s+pasta\s+d[eo]\s+|pro\s+)?(?:irpf|imposto\s+de\s+renda)/i.test(lower) ||
    /^(?:para\s+(?:o\s+)?)?(?:irpf|imposto\s+de\s+renda)$/i.test(lower) ||
    Boolean(params.mediaUrl && /\b(irpf|imposto\s+de\s+renda)\b/i.test(lower));

  if (pedidoGuardarIrpf || anexoFiscal) {
    let midiaFinal = params.mediaUrl || null;
    let nomeFinal = params.fileName || null;

    // Se o usuário mandou o PDF/foto na mensagem anterior e depois escreveu "Guardar para IRPF"
    if (!midiaFinal && params.chatId) {
      try {
        const msgAnt = await db.$queryRawUnsafe<Array<{ media_url: string | null; text: string | null; media_type: string | null }>>(
          `SELECT media_url, text, media_type
           FROM whatsapp_messages
           WHERE chat_id = $1
             AND from_me = FALSE
             AND media_type IN ('document', 'image')
             AND media_url IS NOT NULL
             AND "timestamp" >= NOW() - INTERVAL '15 minutes'
           ORDER BY "timestamp" DESC
           LIMIT 1`,
          params.chatId
        );
        if (msgAnt[0]?.media_url) {
          midiaFinal = String(msgAnt[0].media_url);
          const txtAnt = String(msgAnt[0].text || '').replace(/^📄\s*/, '').trim();
          if (txtAnt && txtAnt.length <= 120) nomeFinal = txtAnt;
        }
      } catch {
        // ignora se consulta falhar
      }
    }

    if (midiaFinal) {
      await ensureFinancasPessoaisTables();
      const hoje = hojeBrasilia();
      // Números do nome do arquivo e do texto extraído não são valores declarados.
      const legenda = limpo.split('[Análise da imagem')[0].trim();
      const valorInformado = legenda === nomeFinal || legenda.startsWith('📄') ? ''
        : legenda.replace(/^(?:guardar |salvar )?(?:pasta )?irpf\s*/i, '').trim();
      const catInferida = inferirCategoria(`${limpo} ${nomeFinal || ''}`, 'despesa');
      const categoriaIrpf = CATEGORIAS_DEDUTIVEIS_IRPF.has(catInferida) ? catInferida : 'Saúde';
      const comprovanteData =
        midiaFinal.startsWith('data:') && midiaFinal.length <= 4 * 1024 * 1024 ? midiaFinal : null;
      const comprovanteNome =
        nomeFinal ||
        (midiaFinal.startsWith('data:application/pdf') ? `Documento_IRPF_${hoje}.pdf` : `Comprovante_IRPF_${hoje}.jpg`);
      if (!comprovanteData) {
        await params.enviarMensagem(params.sendJid, 'Não consegui guardar o arquivo. Envie uma foto ou PDF menor que 3 MB.');
        return true;
      }
      const resposta = await tratarReciboIrpf(ownerKey, valorInformado, {
        dados: comprovanteData, nome: comprovanteNome, categoria: categoriaIrpf, telefone: params.cleanPhone,
        leitura: comprovanteData.startsWith('data:application/pdf') ? await textoDoPdfParaNota(comprovanteData)
          : limpo.split('[Análise da imagem enviada pelo cliente:')[1] || '',
      }, conversa);
      await params.enviarMensagem(params.sendJid, resposta!);
      return true;
    } else {
      await params.enviarMensagem(
        params.sendJid,
        `📋 Para guardar na sua *Pasta IRPF*, envie o *PDF ou foto* do recibo/nota fiscal aqui (pode mandar o arquivo e depois escrever *"Guardar para IRPF"*).`
      );
      return true;
    }
  }

  // 4. Lançamento de Gasto ou Receita Pessoal por Texto, Áudio ou Foto!
  // Verifica se o número pertence a um assinante PF cadastrado (para ser ainda mais permissivo com linguagem natural)
  let ehAssinantePf = false;
  try {
    const ult8 = apenasDigitos(params.cleanPhone).slice(-8);
    if (ult8.length === 8) {
      const assin = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
            OR RIGHT(REGEXP_REPLACE(COALESCE(conjuge_phone, ''), '[^0-9]', '', 'g'), 8) = $1
         LIMIT 1`,
        ult8
      );
      ehAssinantePf = Boolean(assin[0]);
    }
  } catch {
    // ignora se tabela ainda não existir
  }

  const gatilhoGasto = /\b(gastei|gasto|paguei|pagar|comprei|compra|abasteci|almocei|jantei|despesa|lan[cç]a(?:r)?|anota(?:r)?|registra(?:r)?|coloca(?:r)?|passei\s+no\s+cart[aã]o|no\s+pix|no\s+cr[eé]dito|no\s+d[eé]bito|irpf|recibo|nota\s+m[eé]dica|dentista|escola|faculdade|plano\s+de\s+sa[uú]de|mercado|supermercado|farm[aá]cia|posto|gasolina|almo[cç]o|jantar|uber|ifood|padaria)\b/i;
  const gatilhoReceita = /\b(recebi|recebimento|entrou\s+(?:r\$|\d)|ganhei|sal[aá]rio|pr[oó]-?labore|freela|dividendo|rendimento|receita\s+pessoal|lan[cç]a(?:r)?\s+receita)\b/i;
  const temValorNaFrase =
    /(?:r\$\s*\d|\b\d+(?:[.,]\d{1,2})?\s*(?:reais|real|contos?|pilas?)\b)/i.test(lower) ||
    parseValor(limpo) > 0;
  const ehFotoComprovante = lower.includes('[análise da imagem enviada pelo cliente:') && /\b(pix|cupom|nota\s+fiscal|comprovante|pagamento|total|r\$|recibo|consulta|m[eé]dic|dentista|escola)\b/i.test(lower);
  const ehDocIrpf = Boolean(params.mediaUrl && /\b(irpf|imposto\s+de\s+renda|recibo|sa[uú]de|m[eé]dic|dentista|escola|faculdade|previd[eê]ncia)\b/i.test(lower));

  // Resposta calorosa e instantânea do Léo para saudações/agradecimentos curtos de assinantes sem ação pendente
  if (
    ehAssinantePf &&
    !params.mediaUrl &&
    !temValorNaFrase &&
    !/\?/.test(limpo)
  ) {
    const normSaud = semAcentoMinusculo(limpo).replace(/[!.,]+/g, '').trim();
    if (/^(?:muito\s+)?(?:obrigad[oa]|valeu|agradec[oa]|show(?:\s+de\s+bola)?|top|perfeito|maravilha)(?:\s+leo)?$/.test(normSaud)) {
      await params.enviarMensagem(
        params.sendJid,
        `Por nada! Qualquer gasto que quiser anotar, dúvida de saldo ou boleto pra conferir, é só mandar por aqui.`
      );
      return true;
    }
    if (/^(?:oi+|ola|ei|bom\s+dia|boa\s+tarde|boa\s+noite|tudo\s+bem|como\s+vai)(?:\s+leo)?$/.test(normSaud)) {
      await params.enviarMensagem(
        params.sendJid,
        `Olá! Tudo ótimo por aqui. Pode mandar um gasto por texto/áudio, pedir seu *"resumo"* ou consultar _"Projeção 12 meses"_ quando quiser.`
      );
      return true;
    }
  }

  // Aviso de compromisso ("hoje tem gravação às 14:30") vai para a agenda (assessor), nunca vira gasto
  if (!params.mediaUrl && pareceCompromissoAgenda(limpo)) {
    return false;
  }

  // Pergunta, pedido, correção, resumo ou nome de arquivo com número não é gasto (vai para a IA/assessor)
  if (!ehFotoComprovante && !ehDocIrpf && mensagemNaoEhLancamento(limpo)) {
    return false;
  }

  const podeSerLancamentoNatural = ehAssinantePf && (/\d/.test(lower) || temValorNaFrase);

  if (!gatilhoGasto.test(lower) && !gatilhoReceita.test(lower) && !temValorNaFrase && !ehFotoComprovante && !ehDocIrpf && !podeSerLancamentoNatural) {
    return false;
  }

  // Não confundir com pedido de emissão de NFS-e
  if (/\b(emitir|emite|tirar|fazer)\s+(uma\s+)?(nfse|nfs-e|nota\s+fiscal)\b/i.test(lower)) {
    return false;
  }

  // 4.0A Dar baixa em Conta Pendente ou Conta Fixa pelo WhatsApp sem duplicar! ("Paguei a Moto", "Já paguei a internet no pix pela Conta Cresol", "Dei baixa no álbum")
  const mDarBaixa = limpo.match(
    /^(?:j[aá]\s+paguei|paguei|dei\s+baixa(?:\s+em|\s+na|\s+no)?|quitei)\s+(?:a\s+|o\s+|minha\s+|meu\s+|a\s+conta\s+d[aeo]\s+|o\s+boleto\s+d[aeo]\s+)?([a-zA-ZÀ-ÿ0-9\s]{2,45}?)(?:\s+(?:no|na|via|pelo|pela|com|em)\s+(?:pix|boleto|d[eé]bito|cart[aã]o|credi[aá]rio|dinheiro|conta\s+[a-zA-ZÀ-ÿ0-9]+|cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|inter).*)?$/i
  );
  if (mDarBaixa && !/\b(hoje:\s*\d|\d+\s*x\s*de)\b/i.test(lower)) {
    const termoAlvo = mDarBaixa[1]
      .replace(/\b(?:antes\s+de\s+ontem|anteontem|ontem|hoje)\b/gi, ' ')
      .replace(/\b(?:no|na|via|pelo|pela|com)\s+(?:pix|boleto|d[eé]bito|cart[aã]o|credi[aá]rio|dinheiro).*$/i, '')
      .replace(/(?:r\$\s*)?\d+(?:[.,]\d{1,2})?/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (termoAlvo.length >= 2) {
      await ensureFinancasPremiumTables();
      const mesAtual = new Date().toISOString().slice(0, 7);
      const hoje = hojeBrasilia();
      const contaDetectada = detectarContaOuCartaoNoTexto(limpo);
      const fpDetectada = inferirFormaPagamento(limpo, '');

      // 1) Procura lançamento pendente neste mês (ou próxima parcela em aberto) com essa descrição
      const pendRows = await db.$queryRawUnsafe<any[]>(
        `SELECT id, descricao, valor, categoria, forma_pagamento, conta_ou_cartao, origem, data
         FROM financas_pessoais_lancamentos
         WHERE owner_key = $1 AND tipo = 'despesa' AND status = 'pendente'
           AND LOWER(descricao) LIKE $3
         ORDER BY CASE WHEN data LIKE $2 THEN 0 ELSE 1 END ASC, data ASC
         LIMIT 1`,
        ownerKey,
        `${mesAtual}%`,
        `%${termoAlvo.toLowerCase()}%`
      );

      // 2) Procura conta fixa ativa correspondente (para atualizar ultimo_mes_lancado e decrementar parcelas_restantes)
      const recRows = await db.$queryRawUnsafe<any[]>(
        `SELECT id, descricao, valor, categoria, forma_pagamento, conta_ou_cartao, parcelas_restantes, ultimo_mes_lancado
         FROM financas_pessoais_recorrencias
         WHERE owner_key = $1 AND ativo = TRUE AND tipo = 'despesa' AND LOWER(descricao) LIKE $2
         LIMIT 1`,
        ownerKey,
        `%${termoAlvo.toLowerCase()}%`
      );

      if (pendRows[0] || recRows[0]) {
        const valorInf = parseValor(limpo);
        let descFinal = '';
        let valorFinal = 0;
        let fpFinal = '';
        let ccFinal = '';
        let msgParcela = '';

        if (pendRows[0]) {
          descFinal = String(pendRows[0].descricao);
          valorFinal = valorInf > 0 ? valorInf : Number(pendRows[0].valor || 0);
          fpFinal = fpDetectada || String(pendRows[0].forma_pagamento || 'PIX');
          ccFinal = contaDetectada || String(pendRows[0].conta_ou_cartao || '');

          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_lancamentos
             SET status = 'pago', valor = $1, forma_pagamento = $2, conta_ou_cartao = $3,
                 dedutivel_irpf = (dedutivel_irpf OR $5)
             WHERE id = $4`,
            valorFinal,
            fpFinal,
            ccFinal,
            pendRows[0].id,
            avaliarDespesaDedutivelIrpf(descFinal, String(pendRows[0].categoria || '')).dedutivel
          );

          const divAtualizada = await sincronizarBaixaParcelaDivida({
            origem: pendRows[0].origem,
            statusAnterior: 'pendente',
            statusNovo: 'pago',
            valorPago: valorFinal,
            allKeys: [ownerKey],
          }).catch(() => null);
          if (divAtualizada) {
            msgParcela =
              divAtualizada.novasParcelasRestantes === 0
                ? `\n🎉 *PARABÉNS! Dívida ${divAtualizada.credor} quitada!* Saldo restante: *${fmtBRL(divAtualizada.novoSaldoDevedor)}*.`
                : `\n🏦 *Dívida atualizada (${divAtualizada.credor}):* faltam *${divAtualizada.novasParcelasRestantes} parcela(s)* · saldo restante *${fmtBRL(divAtualizada.novoSaldoDevedor)}*.`;
          }
        }

        if (recRows[0]) {
          const r = recRows[0];
          if (!descFinal) {
            descFinal = String(r.descricao);
            valorFinal = valorInf > 0 ? valorInf : Number(r.valor || 0);
            fpFinal = fpDetectada || String(r.forma_pagamento || 'PIX');
            ccFinal = contaDetectada || String(r.conta_ou_cartao || '');

            await db.$executeRawUnsafe(
              `INSERT INTO financas_pessoais_lancamentos
                (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
               VALUES ($1, $2, $3, 'despesa', $4, $5, $6, $7, $8, $9, 'pago', $10, 'recorrencia', NOW())`,
              crypto.randomUUID(),
              ownerKey,
              params.cleanPhone,
              valorFinal,
              String(r.categoria || 'Contas Fixas'),
              fpFinal,
              ccFinal,
              descFinal,
              hoje,
              avaliarDespesaDedutivelIrpf(descFinal, String(r.categoria || '')).dedutivel
            );
          }

          const restAtual = Number(r.parcelas_restantes || 0);
          if (restAtual > 0) {
            const novoRest = Math.max(0, restAtual - 1);
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_recorrencias
               SET ultimo_mes_lancado = $1, parcelas_restantes = $2, ativo = $3
               WHERE id = $4`,
              mesAtual,
              novoRest,
              novoRest > 0,
              r.id
            );
            msgParcela =
              novoRest === 0
                ? `\n🎉 *PARABÉNS! Essa foi a última parcela de ${descFinal}!* A partir do mês que vem sobram *+${fmtBRL(valorFinal)}/mês* no seu orçamento!`
                : `\n⏳ *Prazo atualizado:* faltam *${novoRest} parcela(s)* para quitar!`;
          } else {
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_recorrencias SET ultimo_mes_lancado = $1 WHERE id = $2`,
              mesAtual,
              r.id
            );
          }
        }

        if (pendRows[0]) await marcarCodigoPago(ownerKey, descFinal, valorFinal, pendRows[0].data).catch(() => {});
        const catBaixa = String(recRows[0]?.categoria || pendRows[0]?.categoria || '');
        const avBaixa = avaliarDespesaDedutivelIrpf(descFinal, catBaixa);
        await params.enviarMensagem(
          params.sendJid,
          [
            `✅ *Baixa confirmada (sem duplicar)!*`,
            `• *Conta:* ${descFinal}`,
            `• *Valor pago:* ${fmtBRL(valorFinal)} (${fpFinal}${ccFinal ? ` · ${ccFinal}` : ''})`,
            `• *Status em ${mesAtual}:* Pago ✅`,
            msgParcela,
            avBaixa.dedutivel ? `\n${montarPedidoDocumentoIrpf(avBaixa, descFinal)}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        );
        return true;
      }
    }
  }

  // 4.0B Foto ou PDF de Boleto no WhatsApp → Extrai Vencimento + Código de Barras "Copia e Cola"
  const temDigitosBoleto = /\b\d{5}[.\s]?\d{5}\s+\d{5}[.\s]?\d{6}\s+\d{5}[.\s]?\d{6}\s+\d\s+\d{14}\b|\b\d{44,48}\b/.test(
    limpo.replace(/[.\-\s]/g, (m) => (m === '.' ? '' : m))
  );
  const ehFotoOuPdfBoleto =
    (lower.includes('[análise da imagem enviada pelo cliente:') || Boolean(params.mediaUrl)) &&
    (/\b(boleto|linha\s+digit[aá]vel|c[oó]digo\s+de\s+barras|benefici[aá]rio|cedente|nosso\s+n[uú]mero|vencimento)\b/i.test(
      lower
    ) ||
      temDigitosBoleto);

  if (ehFotoOuPdfBoleto && !/\b(comprovante\s+de\s+pagamento|pagamento\s+realizado)\b/i.test(lower)) {
    try {
      const hoje = hojeBrasilia();
      const aiBol = await generateText({
        jsonMode: true,
        maxTokens: 320,
        temperature: 0.1,
        timeoutMs: 11000,
        system:
          `Extraia os dados do boleto bancário em JSON:\n` +
          `{"ehBoleto": true/false, "descricao": "nome do beneficiário ou conta até 60 chars", "valor": numero_float, "vencimento": "YYYY-MM-DD", "linhaDigitavel": "apenas números ou linha formatada do código de barras se visível", "categoria": uma de [${CATEGORIAS_PF.join(', ')}]}.\n` +
          `Data de hoje para referência: ${hoje}.`,
        prompt: limpo,
      });

      if (aiBol.text) {
        const parsedBol = JSON.parse(stripJsonFences(aiBol.text));
        const valBol = Math.round((Number(parsedBol?.valor) || 0) * 100) / 100;
        if (parsedBol?.ehBoleto && valBol > 0) {
          await ensureFinancasPremiumTables();
          const descBol = String(parsedBol.descricao || 'Boleto a pagar').trim().slice(0, 90);
          const vencBol = /^\d{4}-\d{2}-\d{2}$/.test(String(parsedBol.vencimento || ''))
            ? String(parsedBol.vencimento)
            : hoje;
          const catBol = String(parsedBol.categoria || inferirCategoria(descBol, 'despesa'));
          const linhaDig = String(parsedBol.linhaDigitavel || '').trim();
          const ccBol = detectarContaOuCartaoNoTexto(limpo);
          const avBol = avaliarDespesaDedutivelIrpf(`${descBol} ${limpo}`, catBol);
          const irpfBol = avBol.dedutivel && detectarEscopoPfOuPj(limpo) === 'pf';

          const bolId = crypto.randomUUID();
          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_lancamentos
              (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, linha_digitavel, descricao, data, status, dedutivel_irpf, origem, created_at)
             VALUES ($1, $2, $3, 'despesa', $4, $5, 'Boleto', $6, $7, $8, $9, 'pendente', $10, 'whatsapp', NOW())`,
            bolId,
            ownerKey,
            params.cleanPhone,
            valBol,
            catBol,
            ccBol,
            linhaDig,
            descBol,
            vencBol,
            irpfBol
          );
          if (parsedBol?.vencimento) {
            const { sincronizarEventoLancamentoGoogleAgenda } = await import('./financas-pessoais-assessor');
            await sincronizarEventoLancamentoGoogleAgenda({
              cleanPhone: params.cleanPhone,
              lancamentoId: bolId,
              descricao: descBol,
              valor: valBol,
              data: vencBol,
              categoria: catBol,
              origem: 'boleto_whatsapp',
            }).catch(() => null);
          }

          await params.enviarMensagem(
            params.sendJid,
            [
              `📄 *Boleto identificado e agendado!*`,
              `• *Beneficiário:* ${descBol}`,
              `• *Valor:* ${fmtBRL(valBol)}`,
              `• *Vencimento:* ${vencBol.split('-').reverse().join('/')}`,
              `• *Status:* Pendente ⏳ _(vou te lembrar no vencimento!)_`,
              ...(irpfBol
                ? [
                    '',
                    `📋 *Dedutível no IRPF!* Depois de pagar, me envie ${avBol.documentoDescricao} que eu anexo na sua Pasta IRPF.`,
                  ]
                : []),
              ...(linhaDig ? ['', `👇 *Código de barras (copia e cola) na mensagem abaixo:*`] : []),
            ].join('\n')
          );

          if (linhaDig) {
            await params.enviarMensagem(params.sendJid, linhaDig);
          }
          return true;
        }
      }
    } catch {
      // segue para fluxo normal
    }
  }

  // 4.0C Lançar Dívida / Empréstimo / Financiamento (salva em financas_pessoais_dividas e gera Contas a Pagar pendentes no vencimento)
  if (/\b(d[ií]vida|empr[eé]stimo|consignado|financiamento)\b/i.test(lower) && /\d/.test(limpo) && !/\b(gastei|paguei|quitei|amortizei)\b/i.test(lower)) {
    const mParcDiv = limpo.match(/\b(\d{1,3})\s*(?:x|vezes|parcelas?)\s*(?:de\s*)?(?:r\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:[.,]\d{1,2})?)\b/i);
    const valParcelaDiv = mParcDiv ? parseValor(mParcDiv[2]) : 0;
    const qtdParcDiv = mParcDiv ? Math.min(48, Math.max(1, Number(mParcDiv[1]))) : 1;
    const valTotalMatch = limpo.match(/(?:d[ií]vida|empr[eé]stimo|consignado|financiamento)\s+(?:d[eo]\s+)?(?:r\$\s*)?((?:\d{1,3}(?:\.\d{3})+|\d+)(?:[.,]\d{1,2})?)/i);
    const saldoDiv = valTotalMatch ? parseValor(valTotalMatch[1]) : valParcelaDiv * qtdParcDiv;
    const valorParcelaEfetivo = valParcelaDiv > 0 ? valParcelaDiv : qtdParcDiv === 1 ? saldoDiv : 0;

    if (saldoDiv > 0 && valorParcelaEfetivo > 0) {
      await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasWealthTables()]);
      const mVencFull = limpo.match(/\b(\d{2})\/(\d{2})(?:\/(\d{4}))?\b/);
      const mDia = limpo.match(/\b(?:venc(?:imento)?(?:\s+(?:dia|em))?|todo\s+dia|dia)\s+(\d{1,2})\b/i);
      let primeiroVenc = '';
      let diaVenc = mDia ? Math.min(31, Math.max(1, Number(mDia[1]))) : 10;
      if (mVencFull) {
        const dd = mVencFull[1];
        const mm = mVencFull[2];
        const yyyy = mVencFull[3] || String(new Date().getUTCFullYear());
        primeiroVenc = `${yyyy}-${mm}-${dd}`;
        diaVenc = Number(dd) || diaVenc;
      }

      const tipoDiv = /im[oó]vel|habitac|casa/i.test(lower)
        ? 'financiamento_imovel'
        : /ve[ií]cul|carro|moto/i.test(lower)
          ? 'financiamento_veiculo'
          : /consignado/i.test(lower)
            ? 'consignado'
            : /cart[aã]o|rotativo/i.test(lower)
              ? 'rotativo_cartao'
              : 'emprestimo';

      const mCredor = limpo.match(/\b(?:d[ao]|no|na|banco|credor)\s+([A-Za-zÀ-ÿ0-9\s-]{2,35}?)(?=\s+(?:de|em|com|\d|venc|todo|parcela)|[,.]|$)/i);
      const credor = (mCredor?.[1] || '').trim().slice(0, 60) || 'Dívida / Empréstimo';
      const divId = crypto.randomUUID();

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_dividas
          (id, owner_key, credor, tipo, saldo_devedor, taxa_juros_mensal, valor_parcela, parcelas_restantes, dia_vencimento, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 0, $6, $7, $8, NOW(), NOW())`,
        divId,
        ownerKey,
        credor,
        tipoDiv,
        saldoDiv,
        valorParcelaEfetivo,
        qtdParcDiv,
        diaVenc
      );

      const datas = calcularVencimentosDivida({
        primeiroVencimento: primeiroVenc || undefined,
        diaVencimento: diaVenc,
        parcelasRestantes: qtdParcDiv,
      });
      const catDiv = categoriaPorTipoDivida(tipoDiv);
      const { sincronizarLancamentosPendentesGoogleAgenda } = await import('./financas-pessoais-assessor');
      for (let i = 0; i < datas.length; i++) {
        const descParc = qtdParcDiv > 1 ? `${credor} (${i + 1}/${qtdParcDiv})`.slice(0, 140) : credor;
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_lancamentos
            (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
           VALUES ($1, $2, $3, 'despesa', $4, $5, 'Boleto', '', $6, $7, 'pendente', FALSE, $8, NOW())`,
          crypto.randomUUID(),
          ownerKey,
          params.cleanPhone,
          valorParcelaEfetivo,
          catDiv,
          descParc,
          datas[i],
          `divida:${divId}`
        );
      }
      await sincronizarLancamentosPendentesGoogleAgenda({
        cleanPhone: params.cleanPhone,
        allKeys: [ownerKey],
        limit: 12,
      }).catch(() => null);

      const primFmt = datas[0] ? datas[0].split('-').reverse().join('/') : `dia ${diaVenc}`;
      await params.enviarMensagem(
        params.sendJid,
        `🏦 *Dívida cadastrada e lançada no Contas a Pagar!*\n• *Credor:* ${credor}\n• *Saldo devedor:* ${fmtBRL(saldoDiv)}\n• *Parcelas:* ${qtdParcDiv}x de ${fmtBRL(valorParcelaEfetivo)} (${catDiv})\n• *1º Vencimento no Contas a Pagar:* ${primFmt} ⏳`
      );
      return true;
    }
  }

  // 4.1 Compra Parcelada ("Comprei uma cadeira em 6x de 95" / "TV 10x de 250 no Cartão Bradesco")
  const mParc = limpo.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\s*(?:de\s*)?(?:r\$\s*)?(\d{1,4}(?:[.,]\d{1,2})?)\b/i);
  if (mParc) {
    const qtdParcelas = Math.min(36, Math.max(2, Number(mParc[1])));
    const valParcela = parseNumeroFlexivel(mParc[2]) || 0;
    if (valParcela > 0) {
      await ensureFinancasPremiumTables();
      const catParc = inferirCategoria(limpo, 'despesa');
      const ccParc = detectarContaOuCartaoNoTexto(limpo);
      const fpParc = inferirFormaPagamento(limpo, 'Cartão de Crédito');
      const descBase = limpo
        .replace(/\b(?:comprei|gastei|paguei|passei)\b/gi, '')
        .replace(/\b\d{1,2}\s*(?:x|vezes|parcelas?)\s*(?:de\s*)?(?:r\$\s*)?\d{1,4}(?:[.,]\d{1,2})?\b/gi, '')
        .replace(/\bno\s+cart[aã]o(?:\s+de\s+cr[eé]dito)?\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80) || 'Compra parcelada';
      const avParc = avaliarDespesaDedutivelIrpf(limpo, catParc);
      const irpfParc = avParc.dedutivel && detectarEscopoPfOuPj(limpo) === 'pf';
      const baseDate = new Date();
      for (let i = 0; i < qtdParcelas; i++) {
        const dt = new Date(baseDate.getFullYear(), baseDate.getMonth() + i, Math.min(28, baseDate.getDate()));
        const dataParc = dt.toISOString().slice(0, 10);
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_lancamentos
            (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
           VALUES ($1, $2, $3, 'despesa', $4, $5, $6, $7, $8, $9, $10, $11, 'whatsapp', NOW())`,
          crypto.randomUUID(),
          ownerKey,
          params.cleanPhone,
          Math.round(valParcela * 100) / 100,
          catParc,
          fpParc,
          ccParc,
          `${descBase} (${i + 1}/${qtdParcelas})`,
          dataParc,
          i === 0 ? 'pago' : 'pendente',
          irpfParc
        );
      }
      await params.enviarMensagem(
        params.sendJid,
        `💳 *Compra parcelada lançada em ${qtdParcelas}x!*\n• *Item:* ${descBase}\n• *Parcela:* ${qtdParcelas}x de *${fmtBRL(valParcela)}* (Total: ${fmtBRL(valParcela * qtdParcelas)})\n• *Forma:* ${fpParc}${ccParc ? ` (${ccParc})` : ''}\n• *Categoria:* ${catParc}\n• Já projetado automaticamente nos próximos ${qtdParcelas} meses!` +
          (irpfParc ? `\n\n${montarPedidoDocumentoIrpf(avParc, descBase)}` : '')
      );
      return true;
    }
  }

  // 4.2 Múltiplos gastos na mesma mensagem ("Paguei hoje: 50 mercado, 30 farmácia e 20 de uber")
  // Primeiro o leitor de listas sem IA (uma linha por item, "Item - valor", "50 mercado, 30 farmácia"):
  // a lista do cliente é anotada mesmo com a IA fora do ar ou sem cota. A IA fica para texto corrido.
  const listaDet = ehFotoComprovante ? null : extrairListaLancamentos(limpo);

  // Explicação de valor já anotado ("161,00 foi pra contas", "240,00 que foi pra caixinha"): não lança de novo
  if (!ehFotoComprovante && pareceExplicacaoDeValor(limpo)) {
    const valoresCitados = listaDet ? listaDet.itens.map((i) => i.valor) : [parseValor(limpo)].filter((v) => v > 0);
    if (valoresCitados.length > 0) {
      await ensureFinancasPessoaisTables();
      const existentes = await db
        .$queryRawUnsafe<Array<{ descricao: string; valor: number; tipo: string }>>(
          `SELECT descricao, valor, tipo FROM financas_pessoais_lancamentos
           WHERE owner_key = $1 AND origem <> 'recorrencia' AND created_at >= NOW() - INTERVAL '2 days'
           ORDER BY created_at DESC`,
          ownerKey
        )
        .catch(() => []);
      const achados = valoresCitados.map((v) => existentes.find((e) => Math.abs(Number(e.valor) - v) < 0.005));
      if (achados.every(Boolean)) {
        await params.enviarMensagem(
          params.sendJid,
          `👍 Esses valores *já estão anotados*, então não lancei de novo:\n` +
            achados.map((e) => `• ${e!.tipo === 'receita' ? '🟢' : '🔴'} ${String(e!.descricao).slice(0, 60)}: ${fmtBRL(Number(e!.valor))}`).join('\n') +
            `\n\n_Se for um lançamento novo, mande com o que aconteceu (ex.: "gastei 161 nas contas"). Para tirar um valor: "tira 161 das entradas"._`
        );
        return true;
      }
    }
  }

  const numerosEncontrados = limpo.match(/\b\d+(?:[.,]\d{1,2})?\b/g) || [];
  if (listaDet || (numerosEncontrados.length >= 2 && (limpo.includes(',') || /\be\b/i.test(limpo) || /\n/.test(limpo)) && !ehFotoComprovante)) {
    // Depois de gravar o 1º item, nunca cai no lançamento único: antes, uma falha no envio da
    // confirmação gravava a mensagem inteira de novo como um gasto só (caso Yasmin, 04/12/2026)
    let gravouMulti = 0;
    try {
      let itensMulti: any[] = [];
      if (listaDet) {
        for (const it of listaDet.itens) {
          const aprendida =
            it.tipo === 'despesa' ? await aplicarRegrasPersonalizadasCategoria([ownerKey], it.trecho).catch(() => null) : null;
          itensMulti.push({
            tipo: it.tipo,
            valor: it.valor,
            categoria: aprendida || inferirCategoria(it.descricao || it.trecho, it.tipo),
            formaPagamento: inferirFormaPagamento(it.trecho),
            descricao: it.descricao,
          });
        }
      } else {
        const aiMulti = await generateText({
          jsonMode: true,
          maxTokens: 450,
          temperature: 0.1,
          timeoutMs: 12000,
          system:
            `Se a mensagem listar 2 ou mais gastos/receitas separados, extraia todos em JSON:\n` +
            `{"multiplos": true, "itens": [{"tipo": "despesa"|"receita", "valor": 50.0, "categoria": uma de [${CATEGORIAS_PF.join(', ')}], "formaPagamento": "PIX"|"Cartão de Crédito"|"Débito"|"Dinheiro"|"Boleto", "descricao": "Mercado"}]}\n` +
            `Se for apenas 1 lançamento único, retorne {"multiplos": false}.`,
          prompt: limpo,
        });
        const parsedMulti = aiMulti.text ? JSON.parse(stripJsonFences(aiMulti.text)) : null;
        if (parsedMulti?.multiplos && Array.isArray(parsedMulti.itens)) itensMulti = parsedMulti.itens;
      }
      {
        if (itensMulti.length >= 2) {
          await ensureFinancasPessoaisTables();
          // "Gastos de ontem:" vale para a lista toda
          const hojeMulti = resolverDataLancamentoTexto(limpo).dataIso;
          const resumoLinhas: string[] = [];
          const pedidosNotaMulti: string[] = [];
          const repetidos: string[] = [];
          const escopoLista = detectarEscopoPfOuPj(limpo);
          let totalMulti = 0;
          let totalReceitasMulti = 0;
          for (const it of itensMulti.slice(0, 30)) {
            const vIt = Math.round(Math.abs(Number(it?.valor || 0)) * 100) / 100;
            if (!Number.isFinite(vIt) || vIt <= 0) continue;
            const tIt: 'despesa' | 'receita' = it?.tipo === 'receita' ? 'receita' : 'despesa';
            const cIt = String(it?.categoria || inferirCategoria(String(it?.descricao || ''), tIt));
            const fpIt = String(it?.formaPagamento || inferirFormaPagamento(limpo));
            const dIt = String(it?.descricao || cIt).trim().slice(0, 100);
            const avIt = avaliarDespesaDedutivelIrpf(dIt, cIt);
            const irpfIt = tIt === 'despesa' && avIt.dedutivel && detectarEscopoPfOuPj(limpo) === 'pf';
            if (vIt > limiteLancamentoSemConfirmar(0)) {
              repetidos.push(dIt+' · valor alto, envie separadamente');
              continue;
            }
            const resultado = await gravarComConferencia(
              { owner:ownerKey, tipo:tIt, valor:vIt, descricao:dIt, data:hojeMulti, escopo:escopoLista, confirmar:confirmaOutro },
              `INSERT INTO financas_pessoais_lancamentos
                (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, created_at, escopo)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pago', $10, 'whatsapp', NOW(), $11)`,
              crypto.randomUUID(),
              ownerKey,
              params.cleanPhone,
              tIt,
              vIt,
              cIt,
              fpIt,
              dIt,
              hojeMulti,
              irpfIt, escopoLista
            );
            if (resultado !== 'gravado') {
              repetidos.push(dIt+' · '+fmtBRL(vIt)+' ('+resultado+')');
              continue;
            }
            if (irpfIt) pedidosNotaMulti.push(`• *${dIt}:* ${avIt.documentoDescricao}`);
            gravouMulti++;
            if (tIt === 'receita') totalReceitasMulti += vIt;
            else totalMulti += vIt;
            resumoLinhas.push(`• ${tIt === 'receita' ? '🟢' : '🔴'} *${dIt}:* ${fmtBRL(vIt)} (${cIt})${irpfIt ? ' · IRPF' : ''}`);
          }
          if (repetidos.length) {
            await params.enviarMensagem(params.sendJid, 'Não incluí estes itens. Confira antes de repetir:\n'+repetidos.join('\n')).catch(() => null);
            if (!resumoLinhas.length) return true;
          }
          if (resumoLinhas.length > 0) {
            const semValorMulti = listaDet?.semValor || [];
            const totais = [
              totalMulti > 0 ? `💸 *Gastos:* ${fmtBRL(totalMulti)}` : '',
              totalReceitasMulti > 0 ? `💰 *Receitas:* ${fmtBRL(totalReceitasMulti)}` : '',
            ].filter(Boolean);
            const dataRotulo = hojeMulti !== hojeBrasilia() ? ` _(data: ${hojeMulti.split('-').reverse().join('/')})_` : '';
            const textoMulti =
              `✅ *${resumoLinhas.length === 1 ? '1 lançamento anotado' : `${resumoLinhas.length} lançamentos anotados de uma vez`}!*${dataRotulo}\n\n${resumoLinhas.join('\n')}\n\n${totais.join('\n')}` +
              (semValorMulti.length > 0
                ? `\n\n⚠️ *Ficou sem valor:* ${semValorMulti.join(', ')}. Me manda o valor (ex.: _"${semValorMulti[0]} 50"_) que eu anoto.`
                : '') +
              (pedidosNotaMulti.length > 0
                ? `\n\n📋 *Dedutíveis no IRPF:* para garantir a dedução, me envie (PDF ou foto, um por vez):\n${pedidosNotaMulti.join('\n')}`
                : '');
            try {
              await params.enviarMensagem(params.sendJid, textoMulti);
            } catch {
              await new Promise((r) => setTimeout(r, 1500));
              await params.enviarMensagem(params.sendJid, textoMulti).catch(() => null);
            }
            return true;
          }
        }
      }
    } catch {
      if (gravouMulti > 0) {
        await params
          .enviarMensagem(params.sendJid, `✅ Anotei *${gravouMulti}* lançamento(s) da sua lista. Confira no resumo e me avise se faltou algum.`)
          .catch(() => null);
        return true;
      }
      // nada gravado: segue para lançamento único
    }
  }

  let tipo: 'despesa' | 'receita' = gatilhoReceita.test(lower) && !gatilhoGasto.test(lower) ? 'receita' : 'despesa';
  let valor = parseValor(limpo);
  const categoriaPorRegra = await aplicarRegrasPersonalizadasCategoria([ownerKey], limpo).catch(() => null);
  let categoria = categoriaPorRegra || inferirCategoria(limpo, tipo);
  let formaPagamento = inferirFormaPagamento(limpo);
  let descricao = limparDescricaoLancamento(
    limpo.replace(/\[Análise da imagem enviada pelo cliente:[\s\S]*$/i, '')
  );

  // Gasto em moeda estrangeira ("Gastei 40 dólares no free shop"): converte pela cotação do dia
  let linhaMoeda = '';
  const valorEstrangeiro = ehFotoComprovante ? null : detectarValorMoedaEstrangeira(limpo);
  if (valorEstrangeiro) {
    const cotacao = await cotacaoEmReais(valorEstrangeiro.moeda);
    const original = formatarValorOriginal(valorEstrangeiro.moeda, valorEstrangeiro.valor);
    if (!cotacao) {
      await params.enviarMensagem(
        params.sendJid,
        `💱 Não consegui a cotação de *${original}* agora. Me manda o valor em reais (ex.: _"Gastei 215 no free shop"_) que eu anoto na hora.`
      );
      return true;
    }
    valor = Math.round(valorEstrangeiro.valor * cotacao * 100) / 100;
    const descSemMoeda = limparDescricaoLancamento(removerTrechoMoeda(limpo, valorEstrangeiro.trecho));
    descricao = `${descSemMoeda || categoria} (${original})`.slice(0, 120);
    // Peso, guarani etc. valem frações de centavo: mostra a cotação com casas suficientes
    const casasCotacao = cotacao >= 1 ? 2 : cotacao >= 0.01 ? 4 : 6;
    const cotacaoFmt = `R$ ${cotacao.toLocaleString('pt-BR', { minimumFractionDigits: casasCotacao, maximumFractionDigits: casasCotacao })}`;
    linhaMoeda = `• *Original:* ${original} × ${cotacaoFmt} (cotação de hoje)`;
  }

  // Usa IA rápida para extrair com perfeição em áudios/fotos ou valores por extenso
  if (valor <= 0 || ehFotoComprovante) {
    try {
      const ai = await generateText({
        jsonMode: true,
        maxTokens: 200,
        temperature: 0.1,
        timeoutMs: 9000,
        system:
          `Extraia um lançamento financeiro pessoal em JSON: ` +
          `{"ehLancamento": true/false, "tipo": "despesa"|"receita", "valor": numero_float, "categoria": uma de [${CATEGORIAS_PF.join(', ')}], "formaPagamento": "PIX"|"Cartão de Crédito"|"Débito"|"Dinheiro"|"Boleto", "descricao": "descrição curta até 60 chars"}. ` +
          `Se não houver valor numérico claro, retorne {"ehLancamento": false}.`,
        prompt: limpo,
      });
      if (ai.text) {
        const parsed = JSON.parse(ai.text);
        if (!parsed?.ehLancamento || !(Number(parsed.valor) > 0)) return false;
        tipo = parsed.tipo === 'receita' ? 'receita' : 'despesa';
        valor = Math.round(Number(parsed.valor) * 100) / 100;
        if (parsed.categoria) categoria = String(parsed.categoria);
        if (parsed.formaPagamento) formaPagamento = String(parsed.formaPagamento);
        if (parsed.descricao) descricao = String(parsed.descricao).slice(0, 120);
      }
    } catch {
      if (valor <= 0) return false;
    }
  }

  if (valor <= 0) return false;
  if (!descricao) descricao = `${categoria} (${formaPagamento})`;

  // Trava de bom senso: valor fora da realidade do cliente não entra sem confirmação explícita
  // (caso Elizabete, 10/12/2026: "Não é 61.270.000,11" virou gasto de R$ 61 milhões)
  if (!/^confirm[oa]/i.test(limpo)) {
    const rendaRows = await db
      .$queryRawUnsafe<Array<{ renda: any }>>(
        `SELECT renda_mensal AS renda FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
        apenasDigitos(params.cleanPhone).slice(-8)
      )
      .catch(() => [] as Array<{ renda: any }>);
    const limiteValor = limiteLancamentoSemConfirmar(Number(rendaRows?.[0]?.renda || 0));
    if (valor > limiteValor) {
      await params.enviarMensagem(params.sendJid, pedidoConfirmacaoValorAlto(valor, tipo, descricao));
      return true;
    }
  }
  descricao = descricao.replace(/^confirm[oa]\s+/i, '').trim() || descricao;

  await ensureFinancasPremiumTables();
  let escopoLanc = detectarEscopoPfOuPj(limpo);
  // Usa as contas/cartões cadastrados para reconhecer o nome completo ("Conta Sicredi PJ")
  const [contasCad, cartoesCad] = await Promise.all([
    db
      .$queryRawUnsafe<Array<{ nome: string }>>(`SELECT nome FROM financas_pessoais_contas_bancarias WHERE owner_key = $1`, ownerKey)
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ nome: string }>>(`SELECT nome FROM financas_pessoais_cartoes WHERE owner_key = $1`, ownerKey)
      .catch(() => []),
  ]);
  const contaOuCartao = detectarContaOuCartaoNoTexto(
    limpo,
    contasCad.map((c) => String(c.nome || '')),
    cartoesCad.map((c) => String(c.nome || ''))
  );
  // Pago pela conta/cartão da empresa ("Conta Sicredi PJ") vai para o caixa PJ
  if (/\sPJ$/i.test(contaOuCartao)) escopoLanc = 'pj';
  if (/^cart[aã]o\s+/i.test(contaOuCartao) && formaPagamento === 'PIX' && !/\bpix\b/i.test(lower)) {
    formaPagamento = 'Cartão de Crédito';
  }
  const hoje = hojeBrasilia();
  const dataResolvida = resolverDataLancamentoTexto(limpo, hoje);
  const dataLancamento = dataResolvida.dataIso;
  const mesAtual = dataLancamento.slice(0, 7);
  const avaliacaoIrpf = avaliarDespesaDedutivelIrpf(`${limpo} ${descricao}`, categoria);
  // Documento enviado com "irpf"/"recibo" na legenda conta como dedutível, salvo quando a regra diz que não é
  const dedutivelIrpf =
    escopoLanc === 'pf' &&
    tipo === 'despesa' &&
    (avaliacaoIrpf.dedutivel || (ehDocIrpf && !avaliacaoIrpf.motivoNaoDedutivel));
  const comprovanteData =
    params.mediaUrl && params.mediaUrl.startsWith('data:') && params.mediaUrl.length <= 4 * 1024 * 1024
      ? params.mediaUrl
      : null;
  const comprovanteNome = comprovanteData
    ? params.fileName || (comprovanteData.startsWith('data:application/pdf') ? `Documento_IRPF_${hoje}.pdf` : `Comprovante_${hoje}.jpg`)
    : null;

  const idLancamento = crypto.randomUUID();
  const resultadoRegistro = await gravarComConferencia(
    { owner:ownerKey, tipo, valor, descricao, data:dataLancamento, escopo:escopoLanc, confirmar:confirmaOutro },
    `INSERT INTO financas_pessoais_lancamentos
      (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, escopo, descricao, data, status, dedutivel_irpf, origem, comprovante_data, comprovante_nome, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'pago', $12, 'whatsapp', $13, $14, NOW())`,
    idLancamento,
    ownerKey,
    params.cleanPhone,
    tipo,
    valor,
    categoria,
    formaPagamento,
    contaOuCartao,
    escopoLanc,
    descricao,
    dataLancamento,
    dedutivelIrpf,
    comprovanteData,
    comprovanteNome
  );

  if (resultadoRegistro !== 'gravado') {
    await params.enviarMensagem(params.sendJid, [
      'Já encontrei *'+descricao+' · '+fmtBRL(valor)+'*. Não lancei de novo.',
      resultadoRegistro === 'pendente' ? 'Há uma conta em aberto. Confira em *minhas contas* antes de dar baixa.' : '',
      params.mediaUrl ? 'Se é o comprovante, envie *Pasta IRPF*.' :
        'Se foi outra movimentação, envie *confirmo outro: '+limpo+'*.',
    ].filter(Boolean).join('\n'));
    return true;
  }

  if (conversa && tipo === 'despesa' && !comprovanteData) {
    if (nParcelas) {
      const banco = limpo.split(/\s+/).find(palavra=>cartaoCurto.test(palavra));
      const texto = await complementarGasto(conversa,idLancamento,banco || '',nParcelas);
      if (texto) {
        await params.enviarMensagem(params.sendJid,texto);
        return true;
      }
    }
    await perguntar(conversa,{tipo:'gasto',id:idLancamento});
  }
  const linhaIrpf = dedutivelIrpf
    ? comprovanteData
      ? `\n📋 *Pasta IRPF:* Documento fiscal salvo (${comprovanteNome}) e pronto para download!`
      : `\n${montarPedidoDocumentoIrpf(
          avaliacaoIrpf.dedutivel
            ? avaliacaoIrpf
            : avaliarDespesaDedutivelIrpf(descricao, 'Saúde'),
          descricao
        )}`
    : escopoLanc === 'pf' && tipo === 'despesa' && avaliacaoIrpf.motivoNaoDedutivel
      ? `\nℹ️ ${avaliacaoIrpf.motivoNaoDedutivel}`
      : '';

  const linhaPedirCategoria =
    tipo === 'despesa' && categoria === 'Outros'
      ? `\n\n❓ *Não identifiquei a categoria.* Responda o número ou o nome para classificar:\n${TEXTO_MENU_CATEGORIAS}`
      : '';

  // Entrevista de boas-vindas pendente: retoma a pergunta que falta junto com a confirmação do gasto
  let linhaOnboardingPendente = '';
  try {
    const sufOnbPend = apenasDigitos(params.cleanPhone).slice(-8);
    if (sufOnbPend.length === 8) {
      const etapaPend = await db.$queryRawUnsafe<Array<{ etapa: number }>>(
        `SELECT COALESCE(onboarding_etapa, 0)::int AS etapa FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
        sufOnbPend
      );
      const etapaNum = Number(etapaPend[0]?.etapa || 0);
      if (etapaNum >= 1 && etapaNum <= 3) {
        linhaOnboardingPendente = [
          ``,
          `📝 *Pra eu te ajudar melhor, falta completar seu perfil:*`,
          perguntaOnboardingPf(etapaNum),
          `_(Se preferir deixar para depois, responda "pular".)_`,
        ].join('\n');
      }
    }
  } catch {
    // coluna pode não existir em ambientes antigos
  }

  const gastoPessoal = tipo === 'despesa' && escopoLanc === 'pf';
  const pedeDocumento = Boolean(dedutivelIrpf && !comprovanteData);
  const temPergunta = Boolean(linhaPedirCategoria || pedeDocumento || linhaOnboardingPendente);
  const [linhaLimiteDiario, linhaViagem, dica] = await Promise.all([
    gastoPessoal && !dataResolvida.mudouDeHoje ? linhaLimiteDiarioAposGasto(ownerKey) : '',
    gastoPessoal ? vincularGastoViagem(ownerKey, idLancamento).catch(() => '') : '',
    gastoPessoal && !temPergunta && categoria !== 'Outros' && mesAtual === hoje.slice(0, 7)
      ? gerarDicaTempoRealPosGastoWhatsApp({ ownerKey, categoria, valorGasto: valor, mes: mesAtual }).catch(() => null)
      : null,
  ]);
  const titulo = tipo === 'receita'
    ? escopoLanc === 'pj' ? 'Receita da Empresa (PJ) anotada' : 'Receita pessoal anotada'
    : escopoLanc === 'pj' ? 'Despesa da Empresa (PJ) anotada' : 'Gasto pessoal anotado';
  const pagamento = formaPagamento === 'PIX' && !/\bpix\b/i.test(limpo) ? 'PIX (padrão)' : formaPagamento;
  const detalhes = [categoria, pagamento, contaOuCartao,
    dataResolvida.mudouDeHoje ? `Data: ${dataLancamento.split('-').reverse().join('/')} (${dataResolvida.rotulo})` : '',
  ].filter(Boolean).join(' · ');
  await params.enviarMensagem(
    params.sendJid,
    [
      `✅ *${titulo}* · *${fmtBRL(valor)}*`,
      descricao,
      detalhes,
      linhaMoeda,
      linhaViagem,
      linhaLimiteDiario || (dialogo?.estilo === 'curto' ? '' : dica),
      linhaIrpf,
      linhaPedirCategoria || (pedeDocumento ? '' : linhaOnboardingPendente),
      dialogo?.estilo === 'detalhado' && !temPergunta && gastoPessoal
        ? 'Esse valor entrou no total de despesas pessoais. Se precisar ajustar, diga “foi no cartão” ou “não era '+valor+', era …”.' : '',
    ].filter(Boolean).join('\n')
  );

  // Não abrir outra pergunta enquanto o cliente tiver uma resposta pendente.
  if (temPergunta) return true;

  // Pesquisa automática de NPS ao completar 15 lançamentos pelo WhatsApp (apenas 1 vez por usuário!)
  try {
    const sufixoTel = apenasDigitos(params.cleanPhone).slice(-8);
    if (sufixoTel.length === 8) {
      const [qtdRows, assinNps] = await Promise.all([
        db.$queryRawUnsafe<Array<{ qtd: number }>>(
          `SELECT COUNT(*)::int AS qtd FROM financas_pessoais_lancamentos WHERE owner_key = $1`,
          ownerKey
        ),
        db.$queryRawUnsafe<Array<{ id: string; nps_perguntado_em: any }>>(
          `SELECT id, nps_perguntado_em FROM financas_pessoais_assinaturas
           WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
          sufixoTel
        ),
      ]);
      if (Number(qtdRows[0]?.qtd || 0) >= 15 && assinNps[0] && !assinNps[0].nps_perguntado_em) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET nps_perguntado_em = NOW() WHERE id = $1`,
          assinNps[0].id
        );
        await params.enviarMensagem(
          params.sendJid,
          `⭐ *Pergunta rápida (leva 2 segundos):* você já fez 15 lançamentos comigo! De *0 a 10*, o quanto o *Privilege Léo* está facilitando sua organização financeira? _(Responda apenas a nota, ex.: 10)_`
        );
      }
    }
  } catch {
    // não interrompe o fluxo principal
  }

  return true;
}
