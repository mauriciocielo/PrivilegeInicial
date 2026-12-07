export type CategoriaConhecimentoZoe =
  | 'consorciadora'
  | 'tabelas_grupos'
  | 'objecoes'
  | 'lances'
  | 'scripts'
  | 'faq';

export interface ConhecimentoZoeItem {
  id: string;
  categoria: CategoriaConhecimentoZoe;
  titulo: string;
  conteudo: string;
  ativo: boolean;
  createdAt: string;
}

export const CATEGORIAS_CONHECIMENTO_ZOE: Array<{ id: CategoriaConhecimentoZoe; label: string }> = [
  { id: 'consorciadora', label: 'Regras da Consorciadora' },
  { id: 'tabelas_grupos', label: 'Tabelas & Grupos' },
  { id: 'lances', label: 'Estratégia de Lances' },
  { id: 'objecoes', label: 'Quebra de Objeções' },
  { id: 'scripts', label: 'Scripts Comerciais' },
  { id: 'faq', label: 'FAQ de Clientes' },
];

/**
 * Inteligência base de mercado brasileiro de consórcios (Lei 11.795/2008 · BACEN)
 * sempre ativa na Zoe, somada aos ensinamentos personalizados do assessor/gestor.
 */
export const INTELIGENCIA_NATIVA_CONSORCIOS = `
BASE TÉCNICA DE INTELIGÊNCIA EM CONSÓRCIOS (BRASIL · LEI 11.795/2008 · BANCO CENTRAL):
1. FUNCIONAMENTO E SEGURANÇA:
   - Consórcio é autofinanciamento em grupo regulado e fiscalizado pelo Banco Central do Brasil (BACEN).
   - Não possui juros compostos; cobra taxa de administração diluída no prazo, fundo de reserva (devolvido proporcionalmente ao final do grupo se não usado) e eventual seguro prestamista.
   - A carta contemplada fica aplicada em renda fixa rendendo juros diariamente até o faturamento do bem.

2. MODALIDADES DE CONTEMPLAÇÃO E LANCES:
   - Sorteio mensal (pela Loteria Federal) — todos os adimplentes concorrem igualmente.
   - Lance Livre: vence o maior percentual ofertado sobre o valor da carta de crédito (ou sobre o saldo devedor, conforme regulamento da consorciadora).
   - Lance Fixo: percentual pré-definido (comumente 25%, 30%, 40% ou 50%) sorteado entre os que ofertam aquele percentual.
   - Lance Embutido: utiliza parte da própria carta de crédito (geralmente 20% a 30%) como lance, reduzindo o crédito líquido liberado sem exigir desembolso imediato do bolso.
   - Uso de FGTS (Imóveis): permitido para ofertar lance, complementar a carta ou amortizar/quitar saldo devedor de imóvel residencial urbano (observando regras vigentes da Caixa/BACEN).

3. CORREÇÃO ANUAL E COMPARATIVO COM FINANCIAMENTO:
   - Cartas de Imóveis geralmente reajustam anualmente pelo INCC (ou IPCA/IGP-M conforme contrato), mantendo o poder de compra do bem.
   - Cartas de Veículos e Pesados geralmente reajustam pelo IPCA ou tabela FIPE do bem de referência.
   - Comparado a financiamento bancário (juros compostos de 10% a 18%+ a.a.), o consórcio costuma gerar economia de 35% a 60% no custo total pago ao final do prazo, além de entregar poder de compra à vista após a contemplação.

4. PÓS-CONTEMPLAÇÃO E USOS ESTRATÉGICOS:
   - Possível comprar imóvel novo/usado, terreno, construir, reformar ou quitar financiamento imobiliário próprio (interveniente quitante).
   - Após contemplar, há análise cadastral/de crédito e constituição de garantia (alienação fiduciária do bem).
   - Estratégias patrimoniais comuns: alavancagem patrimonial com renda de aluguel pagando a parcela pós-contemplação, troca programada de frota/maquinário agro e planejamento sucessório.

5. BOAS PRÁTICAS DE COMPLIANCE (OBRIGATÓRIO):
   - NUNCA prometer data exata ou garantia de contemplação em assembleia específica (é vedado pelas normas do BACEN).
   - Sempre falar em "estratégia baseada em médias históricas de lance do grupo" e convidar o lead para uma simulação ou conversa rápida no Google Meet com o assessor.
`.trim();

/**
 * Playbook pronto de ensinamentos editáveis que o assessor pode importar em 1 clique
 * na tela "Ensinar a Zoe" e adaptar às regras da sua consorciadora.
 */
export const PLAYBOOK_INICIAL_ZOE: Array<{
  categoria: CategoriaConhecimentoZoe;
  titulo: string;
  conteudo: string;
}> = [
  {
    categoria: 'objecoes',
    titulo: 'Objeção: "Consórcio demora muito para contemplar"',
    conteudo:
      'Explicar que existem 3 caminhos mensais: sorteio, lance fixo e lance livre (inclusive usando lance embutido ou FGTS em imóveis). Mostrar que, com planejamento do grupo certo e histórico de lances, o cliente não depende só da sorte e ainda economiza dezenas de milhares de reais em juros comparado ao financiamento.',
  },
  {
    categoria: 'objecoes',
    titulo: 'Objeção: "Prefiro financiar porque pego o bem na hora"',
    conteudo:
      'Validar a urgência do cliente e comparar o custo total: no financiamento o cliente paga até 2x ou 3x o valor do bem em juros compostos. Perguntar se ele precisa do bem hoje ou se consegue planejar em 3 a 12 meses — e sugerir uma simulação rápida no Google Meet comparando parcela e custo final lado a lado.',
  },
  {
    categoria: 'lances',
    titulo: 'Estratégia de Lance Embutido + Recurso Próprio',
    conteudo:
      'Quando o cliente quer acelerar a contemplação sem descapitalizar, simular uma carta maior usando o lance embutido (20% a 30% da própria carta) somado a um percentual menor de recurso próprio ou FGTS, mantendo o crédito líquido alvo intacto.',
  },
  {
    categoria: 'faq',
    titulo: 'Uso do FGTS em Consórcio de Imóveis',
    conteudo:
      'O FGTS pode ser usado para ofertar lance, complementar a carta contemplada ou amortizar parcelas/saldo devedor em consórcio de imóvel residencial urbano, desde que o consorciado cumpra as regras da Caixa (mínimo 3 anos sob regime FGTS, não possuir outro imóvel residencial na mesma cidade).',
  },
  {
    categoria: 'scripts',
    titulo: 'Convite para Reunião de Diagnóstico no Google Meet',
    conteudo:
      'Sempre que um lead demonstrar interesse em valores, parcelas ou prazos, oferecer uma conversa rápida de 15 minutos pelo Google Meet para mostrar na tela o comparativo real de grupos, histórico de lances e melhor estratégia para o objetivo dele.',
  },
];
