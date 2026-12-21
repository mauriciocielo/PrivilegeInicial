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

export type TipoOfertaConsorcio = 'carta' | 'promocao';

export interface OfertaConsorcioItem {
  id: string;
  tipo: TipoOfertaConsorcio;
  segmento: string;
  administradora: string;
  titulo: string;
  valorCarta: number;
  prazoMeses: number;
  parcelaNormal: number;
  parcelaReduzida: number;
  taxaAdmPct: number;
  observacoes: string;
  imagemUrl?: string;
  ativo: boolean;
  createdAt: string;
}

export function formatarCatalogoOfertasParaIa(ofertas: OfertaConsorcioItem[]): string {
  const ativas = (ofertas || []).filter((o) => o.ativo);
  if (ativas.length === 0) return '';

  const fmt = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

  const cartas = ativas.filter((o) => o.tipo === 'carta').slice(0, 30);
  const promos = ativas.filter((o) => o.tipo === 'promocao').slice(0, 15);
  const blocos: string[] = [];

  if (cartas.length > 0) {
    const linhasCartas = cartas.map((c) => {
      const partes = [
        `[${c.segmento.toUpperCase()}]`,
        c.administradora ? `${c.administradora}` : '',
        c.titulo ? `(${c.titulo})` : '',
        c.valorCarta > 0 ? `Carta ${fmt(c.valorCarta)}` : '',
        c.prazoMeses > 0 ? `em ${c.prazoMeses}x` : '',
        c.parcelaNormal > 0 ? `Parcela: ${fmt(c.parcelaNormal)}` : '',
        c.parcelaReduzida > 0 ? `Meia-Parcela: ${fmt(c.parcelaReduzida)}` : '',
        c.taxaAdmPct > 0 ? `Taxa Adm: ${c.taxaAdmPct}%` : '',
        c.observacoes ? `— ${c.observacoes}` : '',
        c.imagemUrl ? `[TEM_IMAGEM: ${c.id}]` : '',
      ].filter(Boolean);
      return `• ${partes.join(' · ')}`;
    });
    blocos.push(`CARTAS BÁSICAS CADASTRADAS PELO CONSULTOR (USE ESTES VALORES REAIS):\n${linhasCartas.join('\n')}`);
  }

  if (promos.length > 0) {
    const linhasPromos = promos.map((p) => {
      const partes = [
        `[${p.segmento.toUpperCase()}]`,
        p.administradora ? p.administradora : '',
        p.titulo,
        p.valorCarta > 0 ? `Carta ${fmt(p.valorCarta)}` : '',
        p.parcelaReduzida > 0 ? `Parcela reduzida ${fmt(p.parcelaReduzida)}` : p.parcelaNormal > 0 ? `Parcela ${fmt(p.parcelaNormal)}` : '',
        p.observacoes ? `— ${p.observacoes}` : '',
        p.imagemUrl ? `[TEM_IMAGEM: ${p.id}]` : '',
      ].filter(Boolean);
      return `• ${partes.join(' · ')}`;
    });
    blocos.push(`PROMOÇÕES E CAMPANHAS ATIVAS DO CONSULTOR:\n${linhasPromos.join('\n')}`);
  }

  if (ativas.some((o) => Boolean(o.imagemUrl))) {
    blocos.push('Quando apresentar uma carta/promoção que possui [TEM_IMAGEM: id], inclua [ENVIAR_IMAGEM_OFERTA: id] no fim da resposta para enviar a imagem dela ao cliente.');
  }

  return blocos.join('\n\n');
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

5. ECOSSISTEMA COMPLETO ADEMICON (BASE OFICIAL ademicon.com.br):
   - POSICIONAMENTO E SOLIDEZ: Maior administradora independente de consórcios do Brasil em créditos ativos, com mais de 35 anos de história, autorizada e fiscalizada pelo Banco Central do Brasil (BACEN). Também opera o modelo Consortium as a Service (CaaS) gerenciando consórcios de grandes marcas parceiras.
   - CONSÓRCIO DE IMÓVEIS ADEMICON: Compra de casas, apartamentos, terrenos, chácaras, imóveis rurais, salas/imóveis comerciais, construção, reforma e quitação de financiamentos imobiliários (interveniente quitante). Permite uso de FGTS conforme regras da Caixa/BACEN. Reajuste anual tipicamente pelo INCC (mantém poder de compra).
   - CONSÓRCIO DE VEÍCULOS ADEMICON: Carros novos e seminovos/usados (compactos, SUVs, sedans, esportivos), motos, caminhões, ônibus, frotas empresariais e implementos/máquinas agrícolas — sem juros e sem entrada, com poder de compra à vista. Reajuste anual tipicamente pelo IPCA ou referência contratual.
   - CONSÓRCIO DE SERVIÇOS ADEMICON: Planejamento sem juros para reformas, viagens/intercâmbios, festas (casamento, formatura), procedimentos estéticos/cirurgias plásticas, cursos de especialização e soluções como energia solar.
   - ESTRATÉGIAS PATRIMONIAIS ADEMICON:
     * Aposentadoria Imobiliária: construir patrimônio via consórcio de imóveis para gerar renda passiva vitalícia com aluguéis, reduzindo dependência do INSS (o aluguel pós-contemplação ajuda a pagar parcelas restantes e escalar novos imóveis).
     * Investimento e Alavancagem Patrimonial: compra programada sem juros, negociação à vista com desconto, diversificação de imóveis/terrenos e valorização patrimonial.
   - SOLUÇÕES DE CRÉDITO COMPLEMENTARES ADEMICON:
     * Home Equity (Crédito com Garantia de Imóvel): utiliza imóvel próprio quitado (ou saldo baixo), residencial ou comercial, em alienação fiduciária sem precisar vender (mantém posse, uso e aluguel); recurso de uso livre (capital de giro, expansão de negócios, quitação de dívidas caras, investimentos). Prazos de até 240 meses e taxas a partir de ~1,09% a.m. + IPCA (sujeito à análise de crédito e avaliação do imóvel).
     * Cota Equity: solução rápida para quem já tem cota ativa NÃO contemplada (imóveis ou serviços) na Ademicon, usando a própria cota como garantia, com prazos estendidos e taxas a partir de ~1,99% a.m. (simulação exata pelo app/consultor).
   - MODALIDADES DE LANCE E PLANOS ADEMICON:
     * Sorteio mensal (Loteria Federal), Lance Livre (maior percentual vence), Lance Fixo (percentual definido no grupo, com desempate pela aproximação da Loteria Federal), Lance Embutido (usa parte da própria carta como lance, ex.: carta 100k com 30k embutido = 70k líquidos), Lance Limitado e Lance Fidelidade (diferencial Ademicon que premia pontualidade e permanência em grupos elegíveis).
     * O valor do lance só é cobrado/descontado se a proposta for vencedora na assembleia.
     * Meia-Parcela / Parcela Reduzida: disponível em grupos/condições específicas para dar fôlego financeiro inicial até a contemplação (ideal para quem ainda paga aluguel; sempre confirmar no regulamento/aditivo do grupo).
   - REGRAS DE FATURAMENTO, GARANTIAS, TAXAS E TRANSFERÊNCIA:
     * Taxa de Administração (remuneração da Ademicon diluída nas parcelas) + Fundo de Reserva (poupança coletiva de segurança para cobrir inadimplências/imprevistos do grupo — eventual sobra ao final do grupo é devolvida proporcionalmente aos participantes adimplentes).
     * Pós-contemplação / Faturamento: após aprovação cadastral, a Ademicon paga diretamente ao vendedor/fornecedor. Imóveis exigem certidões negativas, avaliação de engenharia e registro da alienação fiduciária em cartório. Veículos novos exigem NF/proposta; usados exigem vistoria cautelar e CRV/CRLV.
     * Garantias: o próprio bem adquirido fica alienado fiduciariamente até a quitação; avalistas/fiadores podem ser exigidos conforme análise de risco e saldo devedor.
     * Transferência de Cota: é permitida a cessão/transferência de cotas ativas mediante análise cadastral prévia do novo titular e taxa administrativa prevista em regulamento.

6. BOAS PRÁTICAS DE COMPLIANCE (OBRIGATÓRIO):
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
    categoria: 'consorciadora',
    titulo: 'Ademicon: Quem somos, Solidez e Diferenciais (35+ anos)',
    conteudo:
      'A Ademicon é a maior administradora independente de consórcios do Brasil em créditos ativos, com mais de 35 anos de atuação e fiscalização do Banco Central (BACEN). Atua em Imóveis, Veículos (leves, pesados e agro) e Serviços, além de Home Equity e Cota Equity, sempre com consultoria especializada, sem juros e sem entrada.',
  },
  {
    categoria: 'consorciadora',
    titulo: 'Ademicon: Aposentadoria Imobiliária e Alavancagem com Aluguel',
    conteudo:
      'Estratégia oficial Ademicon para construir renda passiva vitalícia: o cliente contrata consórcio de imóveis sem juros, contempla por sorteio ou lance, compra o imóvel à vista com poder de negociação e usa a renda do aluguel para ajudar a pagar as parcelas restantes e multiplicar o patrimônio.',
  },
  {
    categoria: 'consorciadora',
    titulo: 'Ademicon Crédito: Home Equity e Cota Equity',
    conteudo:
      'Para clientes que já têm imóvel quitado (residencial ou comercial), o Home Equity Ademicon libera recurso de uso livre (expansão de empresa, quitação de dívidas caras, investimentos) sem precisar vender o imóvel, com prazos longos e juros menores que linhas tradicionais. Também existe o Cota Equity usando cotas ativas de consórcio como garantia.',
  },
  {
    categoria: 'lances',
    titulo: 'Manual de Lances Ademicon (Livre, Fixo, Embutido, Fidelidade e FGTS)',
    conteudo:
      'Na Ademicon existem várias estratégias de contemplação além do sorteio pela Loteria Federal: Lance Livre (maior percentual vence), Lance Fixo (percentual definido no grupo, com desempate pela Loteria Federal), Lance Embutido (usa parte da própria carta), Lance Fidelidade (premia pontualidade e permanência em grupos elegíveis) e uso de FGTS em imóveis. O lance só é pago/descontado se contemplado.',
  },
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
  {
    categoria: 'faq',
    titulo: 'Faturamento, Garantias e Transferência de Cota Ademicon',
    conteudo:
      'Após a contemplação e análise cadastral, a Ademicon paga diretamente ao vendedor/fornecedor (alienação fiduciária do imóvel ou veículo; usados passam por vistoria cautelar e imóveis por avaliação de engenharia). É possível transferir cota ativa mediante aprovação cadastral e taxa prevista em contrato. Sobras do Fundo de Reserva são devolvidas proporcionalmente ao final do grupo.',
  },
];
