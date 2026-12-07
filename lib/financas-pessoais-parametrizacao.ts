// ============================================================
// DADOS INICIAIS / PARAMETRIZAÇÃO DO CLIENTE PF
// ============================================================
// Funções puras que dizem o que falta no perfil do cliente (ocupação, renda,
// contas/cartões e contas fixas) e montam a pergunta do WhatsApp.
// Usadas pela entrevista de boas-vindas e pelo lembrete diário do cron.

export type DadoInicialPf = 'ocupacao' | 'renda' | 'contas' | 'contas_fixas';

export interface SituacaoParametrizacaoPf {
  empregoCargo: string;
  rendaMensal: number;
  qtdContasOuCartoes: number;
  qtdContasFixas: number;
}

/** Etapa da entrevista de boas-vindas que coleta cada dado (contas fixas não tem etapa). */
export const ETAPA_ONBOARDING_POR_DADO: Record<DadoInicialPf, number> = {
  ocupacao: 1,
  renda: 2,
  contas: 3,
  contas_fixas: 0,
};

export function listarDadosIniciaisFaltantesPf(s: SituacaoParametrizacaoPf): DadoInicialPf[] {
  const faltantes: DadoInicialPf[] = [];
  if (!String(s.empregoCargo || '').trim()) faltantes.push('ocupacao');
  if (!(Number(s.rendaMensal) > 0)) faltantes.push('renda');
  if (!(Number(s.qtdContasOuCartoes) > 0)) faltantes.push('contas');
  if (!(Number(s.qtdContasFixas) > 0)) faltantes.push('contas_fixas');
  return faltantes;
}

/**
 * Próxima etapa da entrevista depois de responder `aposEtapa`, pulando o que já está preenchido.
 * Retorna 4 quando não falta mais nada da entrevista.
 */
export function proximaEtapaOnboardingPf(s: SituacaoParametrizacaoPf, aposEtapa: number): number {
  const faltantes = listarDadosIniciaisFaltantesPf(s);
  for (const dado of ['ocupacao', 'renda', 'contas'] as const) {
    const etapa = ETAPA_ONBOARDING_POR_DADO[dado];
    if (etapa > aposEtapa && faltantes.includes(dado)) return etapa;
  }
  return 4;
}

/**
 * Cadastro em 1 mensagem só (texto ou áudio): ocupação + renda + bancos de uma vez.
 * Antes eram 3 perguntas e quase todo cliente parava na segunda.
 */
export function perguntaOnboardingCompletaPf(): string {
  return [
    `✨ *Pra eu já deixar tudo pronto, me conta em 1 mensagem (ou 1 áudio curtinho):*`,
    `1️⃣ O que você faz (CLT, empresário/MEI, autônomo, servidor/aposentado)`,
    `2️⃣ Quanto ganha por mês e em que dia costuma receber`,
    `3️⃣ Quais bancos e cartões você usa`,
    ``,
    `_Ex.: "Sou MEI, tenho uma loja, ganho uns 6 mil por mês dia 5, uso Sicredi, Nubank e cartão Itaú"_ 🎤`,
    `_(Se preferir configurar depois, responda "pular".)_`,
  ].join('\n');
}

export function perguntaOnboardingPf(etapa: number): string {
  if (etapa === 1) {
    return perguntaOnboardingCompletaPf();
  }
  if (etapa === 2) {
    return [
      `👉 Qual é a sua *renda mensal média* (salário ou pró-labore) e em qual *dia do mês* você costuma receber?`,
      `_(Ex.: "Ganho 4.500 todo dia 5" ou "Meu pró-labore é 6 mil dia 10")_`,
    ].join('\n');
  }
  if (etapa === 3) {
    return [
      `👉 Quais *Contas Correntes* e *Cartões de Crédito* você mais usa no dia a dia?`,
      `_(Ex.: "Uso Conta Cresol, Conta Sicredi e Cartão Bradesco" ou "Conta Nubank e Cartão Itaú")_`,
    ].join('\n');
  }
  return '';
}

/** Pedido para o Léo fazer algo (editar, apagar, consultar): nunca é resposta da entrevista. */
const PEDIDO_OU_PERGUNTA =
  /(\?|\b(editar|edita|alterar|altera|corrigir|corrige|mudar|muda|trocar|troca|apagar|apaga|excluir|exclui|desfazer|cancelar|lan[cç]ar|lan[cç]amento|anotar|registrar|quanto|qual|quais|como|onde|quando|resumo|relat[oó]rio|extrato|saldo|meta|boleto|fatura|ajuda|oi|ol[aá]|bom\s+dia|boa\s+tarde|boa\s+noite|obrigad[oa]|ok|beleza|valeu|me|manda|mande|envia|envie|mostra|mostre|quero|preciso|pode|faz|fa[cç]a|monta|monte|pesquisa|pesquise|busca|busque|acha|ache|[aá]udio|viagem|clima|tempo|teste|testando)\b)/i;

/**
 * Diz se a mensagem é resposta à pergunta de ocupação ("Sou CLT, analista na Cresol").
 * Sem isso, qualquer mensagem (ex.: "editar o lançamento para mercado") virava a profissão do cliente.
 */
export function pareceRespostaOcupacaoOnboarding(texto: string): boolean {
  const t = String(texto || '').trim();
  if (!t || /\d/.test(t)) return false;
  if (
    /\b(sou|trabalho|atuo|clt|carteira\s+assinada|mei|empres[aá]ri[oa]|s[oó]ci[oa]|dono|dona|pj|aut[oô]nom[oa]|liberal|freela|freelancer|prestador[a]?|servidor[a]?|concursad[oa]|funcion[aá]ri[oa]|aposentad[oa]|pensionista|desempregad[oa]|estudante|do\s+lar|profiss[aã]o|cargo|empresa|loja|com[eé]rcio)\b/i.test(
      t
    )
  ) {
    return true;
  }
  if (PEDIDO_OU_PERGUNTA.test(t)) return false;
  // Resposta curta só com a profissão ("Professora", "Analista financeiro")
  return t.split(/\s+/).length <= 4;
}

/** Diz se a mensagem é resposta à pergunta de renda ("Ganho 4.500 todo dia 5", "6 mil", "4500"). */
export function pareceRespostaRendaOnboarding(texto: string): boolean {
  const t = String(texto || '').trim();
  if (!/\d/.test(t)) return false;
  if (/^(?:r\$\s*)?[\d.,]+(?:\s*(?:mil|k|reais))?$/i.test(t)) return true;
  // Resposta em linhas ("Servidora pública estadual\n8.173,00\nSicoob caixa e BB"): uma linha só com o valor
  if (t.split(/\r?\n/).some((l) => /^\s*(?:r\$\s*)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?(?:\s*(?:mil|k|reais))?\s*$/i.test(l) && /\d{3}/.test(l))) {
    return true;
  }
  if (PEDIDO_OU_PERGUNTA.test(t)) return false;
  // Não confundir venda a prazo ("Vendi 850 pro Marcos pra receber dia 20") ou compra/despesa com resposta de salário
  if (/\b(vendi|me\s+deve|me\s+pagou|transferi|tirei\s+.*da\s+empresa|fornecedor|boleto|credi[aá]rio)\b/i.test(t)) {
    return false;
  }
  if (/\b(ganho|recebo|sal[aá]rio|renda|pr[oó]-?labore|mil|k|dia\s+\d{1,2}|por\s+m[eê]s|mensal|m[eê]dia)\b/i.test(t)) return true;
  // Caso real do João: "3000 varia os dias, mas dentre a primeira sexta do mês" (valor no começo + quando recebe)
  return (
    /^\s*(r\$\s*)?\d{3,}([.,]\d+)?\b/i.test(t) &&
    /\b(varia|vari[aá]vel|sexta|segunda|ter[cç]a|quarta|quinta|quinzena|semana|in[ií]cio|come[cç]o|fim|final|todo\s+m[eê]s|do\s+m[eê]s)\b/i.test(t)
  );
}

/** Diz se a mensagem é resposta à pergunta de contas e cartões ("Conta Nubank e Cartão Itaú", "Não uso cartão"). */
export function pareceRespostaContasOnboarding(texto: string): boolean {
  const t = String(texto || '').trim();
  if (!t) return false;
  if (
    /\b(cresol|sicredi|sicoob|bradesco|ita[uú]|nubank|santander|caixa|bb|banco\s+do\s+brasil|inter|c6|btg|xp|mercado\s*pago|picpay|unicred|viacredi|ailos)\b/i.test(
      t
    )
  ) {
    return true;
  }
  return /\b(n[aã]o\s+(uso|tenho)|nenhum[a]?|s[oó]\s+dinheiro)\b/i.test(t);
}

const ROTULO_DADO: Record<DadoInicialPf, string> = {
  ocupacao: 'sua ocupação',
  renda: 'sua renda e o dia do recebimento',
  contas: 'suas contas e cartões',
  contas_fixas: 'suas contas fixas do mês',
};

/**
 * Monta o bloco que pede os dados faltantes. Pergunta um dado por vez
 * (o primeiro da entrevista que faltar) e devolve a etapa da entrevista a ativar,
 * para que a próxima resposta do cliente seja gravada no perfil.
 */
export function montarPedidoDadosFaltantesPf(faltantes: DadoInicialPf[]): {
  texto: string;
  etapaOnboarding: number;
} {
  if (faltantes.length === 0) return { texto: '', etapaOnboarding: 0 };

  const primeiroDaEntrevista = faltantes.find((d) => ETAPA_ONBOARDING_POR_DADO[d] > 0);
  const lista = faltantes.map((d) => ROTULO_DADO[d]);
  const listaTexto =
    lista.length === 1 ? lista[0] : `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;

  const linhas = [`🧩 *Seu perfil ainda está incompleto:* falta cadastrar ${listaTexto}.`];

  if (primeiroDaEntrevista) {
    const etapa = ETAPA_ONBOARDING_POR_DADO[primeiroDaEntrevista];
    linhas.push(perguntaOnboardingPf(etapa));
    linhas.push(`_(Se preferir deixar para depois, responda "pular".)_`);
    return { texto: linhas.join('\n'), etapaOnboarding: etapa };
  }

  linhas.push(
    `👉 Me mande a lista das suas *contas fixas* com valor e vencimento que eu organizo e te lembro de cada uma:`,
    `_(Ex.: "Aluguel - 1200 pix, Internet - 99 pix, Escola - 850 boleto, todos com vencimento dia 10")_`
  );
  return { texto: linhas.join('\n'), etapaOnboarding: 0 };
}
