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

export function perguntaOnboardingPf(etapa: number): string {
  if (etapa === 1) {
    return [
      `👉 Hoje você trabalha como *CLT*, é *Empresário/MEI*, *Autônomo* ou *Servidor/Aposentado*? E qual é a sua profissão ou empresa?`,
      `_(Ex.: "Sou CLT, analista na Cresol" ou "Sou empresário MEI, tenho uma loja")_`,
    ].join('\n');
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
