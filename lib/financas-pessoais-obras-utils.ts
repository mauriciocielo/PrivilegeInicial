// ============================================================
// FUNÇÕES PURAS DO CONTROLE DE OBRAS & COTAÇÕES (BROWSER + SERVER)
// ============================================================

import { extrairNumeroValor } from './valor-br';
import { mensagemNaoEhLancamento } from './leo-intencao';

export const CATEGORIAS_FORNECEDOR_OBRA = [
  'Material Básico',
  'Cimento / Areia / Brita',
  'Ferro / Aço',
  'Elétrica',
  'Hidráulica',
  'Madeira / Telhado',
  'Acabamento / Piso',
  'Tintas / Pintura',
  'Ferragens / Ferramentas',
  'Locação de Equipamentos',
  'Mão de Obra / Empreiteiro',
  'Outros',
] as const;

export const ETAPAS_PADRAO_OBRA = [
  'Projeto & Licenças',
  'Fundação',
  'Estrutura / Alvenaria',
  'Cobertura / Telhado',
  'Elétrica',
  'Hidráulica',
  'Reboco & Contrapiso',
  'Acabamento & Piso',
  'Pintura',
  'Mão de Obra / Gerais',
] as const;

export function normalizarTextoObra(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatarTelefoneWhatsApp(telefone: string): string {
  const digits = String(telefone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function gerarLinkWaMe(telefone: string, mensagem: string): string {
  const num = formatarTelefoneWhatsApp(telefone);
  if (!num) return '';
  return `https://wa.me/${num}?text=${encodeURIComponent(mensagem)}`;
}

export function formatarMoedaBr(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(valor) || 0);
}

export function montarMensagemCotacaoFornecedor(params: {
  fornecedorNome?: string;
  construtorNome?: string;
  obraNome?: string;
  endereco?: string;
  itensTexto: string;
  prazoDesejado?: string;
  observacoes?: string;
}): string {
  const saudacao = params.fornecedorNome ? `Olá, *${params.fornecedorNome}*!` : 'Olá!';
  const quem = params.construtorNome ? `Aqui é *${params.construtorNome}*` : 'Tudo bem?';
  const linhas = [
    `${saudacao} ${quem}${params.obraNome ? ` — estou precisando de *cotação de materiais* para a obra *${params.obraNome}*` : ' — gostaria de solicitar um *orçamento / cotação*'}:`,
    '',
    '📋 *Itens para cotar:*',
    params.itensTexto.trim(),
  ];
  if (params.endereco) linhas.push('', `📍 *Local de entrega:* ${params.endereco}`);
  if (params.prazoDesejado) linhas.push(`⏱️ *Previsão / Prazo desejado:* ${params.prazoDesejado}`);
  if (params.observacoes) linhas.push(`📝 *Obs.:* ${params.observacoes}`);
  linhas.push(
    '',
    'Poderia me passar por favor:',
    '1️⃣ *Valor total* (ou por item)',
    '2️⃣ *Prazo de entrega*',
    '3️⃣ *Condição de pagamento* (à vista/Pix ou prazo)',
    '',
    'Muito obrigado!'
  );
  return linhas.join('\n');
}

export function montarMensagemPedidoCompraFornecedor(params: {
  fornecedorNome?: string;
  construtorNome?: string;
  obraNome?: string;
  endereco?: string;
  itensTexto: string;
  valorAprovado: number;
  condicaoPagamento?: string;
}): string {
  const saudacao = params.fornecedorNome ? `Olá, *${params.fornecedorNome}*!` : 'Olá!';
  const linhas = [
    `${saudacao}${params.construtorNome ? ` Aqui é *${params.construtorNome}*.` : ''}`,
    `✅ *Pedido de Compra Aprovado!*${params.obraNome ? ` (Obra: *${params.obraNome}*)` : ''}`,
    '',
    '📦 *Itens do pedido:*',
    params.itensTexto.trim(),
    '',
    `💰 *Valor fechado:* ${formatarMoedaBr(params.valorAprovado)}`,
  ];
  if (params.condicaoPagamento) linhas.push(`💳 *Pagamento combinado:* ${params.condicaoPagamento}`);
  if (params.endereco) linhas.push(`📍 *Entregar em:* ${params.endereco}`);
  linhas.push('', 'Por favor confirme o recebimento do pedido e o horário previsto de entrega. Obrigado!');
  return linhas.join('\n');
}

export interface PropostaCotacaoComparavel {
  id: string;
  fornecedorId?: string | null;
  fornecedorNome: string;
  fornecedorTelefone: string;
  status: string;
  valorTotal: number;
  prazoEntrega?: string;
  condicaoPagamento?: string;
}

export function compararPropostasCotacao<T extends PropostaCotacaoComparavel>(
  propostas: T[]
): {
  propostasOrdenadas: Array<T & { ehMelhorPreco: boolean; diferencaParaMelhor: number }>;
  melhorPropostaId: string | null;
  menorValor: number;
  maiorValor: number;
  mediaValores: number;
  economiaVsMedia: number;
  economiaVsMaior: number;
} {
  const comValor = propostas.filter((p) => Number(p.valorTotal || 0) > 0);
  if (comValor.length === 0) {
    return {
      propostasOrdenadas: propostas.map((p) => ({
        ...p,
        ehMelhorPreco: false,
        diferencaParaMelhor: 0,
      })),
      melhorPropostaId: null,
      menorValor: 0,
      maiorValor: 0,
      mediaValores: 0,
      economiaVsMedia: 0,
      economiaVsMaior: 0,
    };
  }

  const ordenadasComValor = [...comValor].sort((a, b) => Number(a.valorTotal) - Number(b.valorTotal));
  const melhor = ordenadasComValor[0];
  const menorValor = Math.round(Number(melhor.valorTotal) * 100) / 100;
  const maiorValor = Math.round(Number(ordenadasComValor[ordenadasComValor.length - 1].valorTotal) * 100) / 100;
  const soma = comValor.reduce((acc, p) => acc + Number(p.valorTotal), 0);
  const mediaValores = Math.round((soma / comValor.length) * 100) / 100;
  const economiaVsMedia = Math.max(0, Math.round((mediaValores - menorValor) * 100) / 100);
  const economiaVsMaior = Math.max(0, Math.round((maiorValor - menorValor) * 100) / 100);

  const semValor = propostas.filter((p) => !(Number(p.valorTotal || 0) > 0));
  const combinadas = [...ordenadasComValor, ...semValor].map((p) => {
    const v = Number(p.valorTotal || 0);
    return {
      ...p,
      ehMelhorPreco: p.id === melhor.id,
      diferencaParaMelhor: v > 0 ? Math.round((v - menorValor) * 100) / 100 : 0,
    };
  });

  return {
    propostasOrdenadas: combinadas,
    melhorPropostaId: melhor.id,
    menorValor,
    maiorValor,
    mediaValores,
    economiaVsMedia,
    economiaVsMaior,
  };
}

export function calcularResumoObra(params: {
  orcamentoPrevisto: number;
  gastos: Array<{ valor: number; status: string; tipo: string; etapaId?: string | null }>;
  etapas?: Array<{ id: string; nome: string; orcamentoPrevisto: number; status: string; progressoPct: number }>;
}): {
  totalGasto: number;
  totalPago: number;
  totalPendente: number;
  totalMaterial: number;
  totalMaoDeObra: number;
  saldoOrcamento: number;
  percentualConsumido: number;
  estourouOrcamento: boolean;
  alertaOrcamento: boolean;
  progressoMedioEtapas: number;
  gastoPorEtapa: Record<string, number>;
} {
  let totalPago = 0;
  let totalPendente = 0;
  let totalMaterial = 0;
  let totalMaoDeObra = 0;
  const gastoPorEtapa: Record<string, number> = {};

  for (const g of params.gastos) {
    const v = Math.max(0, Number(g.valor || 0));
    if (g.status === 'pendente') totalPendente += v;
    else totalPago += v;

    if (g.tipo === 'mao_de_obra') totalMaoDeObra += v;
    else totalMaterial += v;

    if (g.etapaId) {
      gastoPorEtapa[g.etapaId] = Math.round(((gastoPorEtapa[g.etapaId] || 0) + v) * 100) / 100;
    }
  }

  const totalGasto = Math.round((totalPago + totalPendente) * 100) / 100;
  const previsto = Math.max(0, Number(params.orcamentoPrevisto || 0));
  const saldoOrcamento = Math.round((previsto - totalGasto) * 100) / 100;
  const percentualConsumido = previsto > 0 ? Math.round((totalGasto / previsto) * 1000) / 10 : 0;
  const estourouOrcamento = previsto > 0 && totalGasto > previsto;
  const alertaOrcamento = previsto > 0 && percentualConsumido >= 85;

  const etapas = params.etapas || [];
  const progressoMedioEtapas =
    etapas.length > 0
      ? Math.round(etapas.reduce((acc, e) => acc + Math.min(100, Math.max(0, Number(e.progressoPct || 0))), 0) / etapas.length)
      : 0;

  return {
    totalGasto,
    totalPago: Math.round(totalPago * 100) / 100,
    totalPendente: Math.round(totalPendente * 100) / 100,
    totalMaterial: Math.round(totalMaterial * 100) / 100,
    totalMaoDeObra: Math.round(totalMaoDeObra * 100) / 100,
    saldoOrcamento,
    percentualConsumido,
    estourouOrcamento,
    alertaOrcamento,
    progressoMedioEtapas,
    gastoPorEtapa,
  };
}

export function encontrarObraPorTexto<T extends { id: string; nome: string; status?: string }>(
  texto: string,
  obras: T[]
): T | null {
  if (!obras || obras.length === 0) return null;
  const tNorm = normalizarTextoObra(texto);
  if (!tNorm) return null;

  let melhor: { obra: T; score: number } | null = null;
  for (const o of obras) {
    const oNorm = normalizarTextoObra(o.nome);
    if (!oNorm) continue;
    let score = 0;
    if (tNorm.includes(oNorm)) {
      score = 100 + oNorm.length;
    } else {
      const tokensObra = oNorm
        .split(' ')
        .filter((w) => w.length >= 3 && !['obra', 'casa', 'residencial', 'predio', 'construcao'].includes(w));
      const hits = tokensObra.filter((tok) => tNorm.includes(tok));
      if (hits.length > 0) {
        score = hits.length * 20 + (o.status === 'em_andamento' ? 5 : 0);
      }
    }
    if (score > 0 && (!melhor || score > melhor.score)) {
      melhor = { obra: o, score };
    }
  }
  return melhor ? melhor.obra : null;
}

export function inferirEtapaETipoGastoObra(texto: string): {
  tipo: 'material' | 'mao_de_obra' | 'servico' | 'equipamento' | 'taxa';
  etapaSugerida: string;
  categoriaFornecedorSugerida: string;
} {
  const t = normalizarTextoObra(texto);
  if (
    /\b(diaria|pedreiro|servente|ajudante|eletricista|encanador|pintor|carpinteiro|azulejista|empreiteiro|mao de obra|folha|quinzena|mestre)\b/.test(
      t
    )
  ) {
    return {
      tipo: 'mao_de_obra',
      etapaSugerida: 'Mão de Obra',
      categoriaFornecedorSugerida: 'Mão de Obra / Empreiteiro',
    };
  }
  if (/\b(betoneira|andaime|aluguel|locacao|retroescavadeira|caminhao|munck|cacamba)\b/.test(t)) {
    return {
      tipo: 'equipamento',
      etapaSugerida: 'Fundação',
      categoriaFornecedorSugerida: 'Locação de Equipamentos',
    };
  }
  if (/\b(fio|cabo|disjuntor|quadro|tomada|interruptor|lampada|luminaria|eletroduto)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Elétrica',
      categoriaFornecedorSugerida: 'Elétrica',
    };
  }
  if (/\b(cano|tubo|pvc|conexao|registro|caixa d agua|caixa dagua|esgoto|torneira|hidraulica)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Hidráulica',
      categoriaFornecedorSugerida: 'Hidráulica',
    };
  }
  if (/\b(tinta|massa corrida|selador|textura|rolo|pincel|verniz|pintura)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Pintura',
      categoriaFornecedorSugerida: 'Tintas / Pintura',
    };
  }
  if (/\b(piso|porcelanato|ceramica|argamassa|rejunte|azulejo|rodape|marmore|granito)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Acabamento',
      categoriaFornecedorSugerida: 'Acabamento / Piso',
    };
  }
  if (/\b(madeira|caibro|ripa|viga|telha|calha|rufo|forro|cobertura)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Cobertura',
      categoriaFornecedorSugerida: 'Madeira / Telhado',
    };
  }
  if (/\b(ferro|aco|vergalhao|malha|trelica|arame|estaca|sapata|concreto|usinado|broca)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Fundação',
      categoriaFornecedorSugerida: 'Ferro / Aço',
    };
  }
  if (/\b(cimento|areia|brita|pedrisco|tijolo|bloco|cal|argila)\b/.test(t)) {
    return {
      tipo: 'material',
      etapaSugerida: 'Estrutura / Alvenaria',
      categoriaFornecedorSugerida: 'Cimento / Areia / Brita',
    };
  }
  if (/\b(alvara|art|rrt|projeto|taxa|crea|cau|inss obra|habite)\b/.test(t)) {
    return {
      tipo: 'taxa',
      etapaSugerida: 'Projeto & Licenças',
      categoriaFornecedorSugerida: 'Outros',
    };
  }
  return {
    tipo: 'material',
    etapaSugerida: 'Estrutura / Alvenaria',
    categoriaFornecedorSugerida: 'Material Básico',
  };
}

export type IntencaoObraWhatsApp =
  | { kind: 'resumo_obra'; texto: string }
  | { kind: 'cadastrar_fornecedor'; nome: string; telefone: string; categoria: string }
  | { kind: 'pedir_cotacao'; itensTexto: string; categoria: string }
  | { kind: 'gasto_obra'; valor: number; descricao: string }
  | null;

export function interpretarComandoObrasTexto(texto: string): IntencaoObraWhatsApp {
  const limpo = String(texto || '').trim();
  const lower = limpo.toLowerCase();
  if (!limpo) return null;

  // 1. Cadastrar fornecedor de obra ("Cadastrar fornecedor Construlândia 46999998888 de cimento")
  const mForn = limpo.match(
    /^(?:cadastra(?:r)?|salva(?:r)?|adiciona(?:r)?|novo)\s+fornecedor(?:\s+d[aeo]\s+obra)?[:\s-]+(.+)$/i
  );
  if (mForn) {
    const corpo = mForn[1].trim();
    const digitsMatch = corpo.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})/);
    const tel = digitsMatch ? digitsMatch[0].replace(/\D/g, '') : '';
    const semTel = (digitsMatch ? corpo.replace(digitsMatch[0], ' ') : corpo)
      .replace(/\b(?:whats(?:app)?|fone|tel(?:efone)?|cel(?:ular)?)\b[:\s-]*/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const { categoriaFornecedorSugerida } = inferirEtapaETipoGastoObra(semTel);
    const nomeForn = semTel
      .replace(/\b(?:de|da|do|ramo|categoria)\s+(?:material\s+b[aá]sico|cimento|areia|ferro|el[eé]trica|hidr[aá]ulica|madeira|tintas?|acabamento|m[aã]o\s+de\s+obra).*$/i, '')
      .trim()
      .slice(0, 80);
    if (nomeForn.length >= 2) {
      return {
        kind: 'cadastrar_fornecedor',
        nome: nomeForn,
        telefone: tel,
        categoria: categoriaFornecedorSugerida,
      };
    }
  }

  // 2. Pedir cotação ("Cota 50 sacos de cimento e 5m de areia pra obra Casa Silva")
  // Exclui cotações agro, viagem, câmbio e frete para não haver colisão cross-domain
  if (
    /\b(?:cota[cç][aã]o|cot[ae]r?|pe[cç]a\s+or[cç]amento|pedir\s+(?:or[cç]amento|cota[cç][aã]o)|manda(?:r)?\s+cota[cç][aã]o|enviar\s+cota[cç][aã]o)\b/i.test(
      lower
    ) &&
    !/\b(viage[mn]|passagem|voo|hotel|d[oó]lar|euro|moeda|soja|milho|trigo|caf[eé]|feij[aã]o|boi(?:\s+gordo)?|arroba|leite|fertilizante|ureia|adubo|frete|diesel|seguro|financiamento|cons[oó]rcio)\b/i.test(
      lower
    )
  ) {
    const itens = limpo
      .replace(
        /^(?:l[eé]o[,:\s]*)?(?:por\s+favor\s+)?(?:faz\s+uma\s+|me\s+)?(?:manda(?:r)?\s+cota[cç][aã]o|enviar\s+cota[cç][aã]o|pedir\s+(?:or[cç]amento|cota[cç][aã]o)|pe[cç]a\s+or[cç]amento|cota[cç][aã]o|cot[ae]r?)(?:\s+d[aeo])?\s*/i,
        ''
      )
      .replace(/\b(?:nos|aos|para\s+os|pros)\s+fornecedores(?:\s+d[aeo]\s+[a-zA-ZÀ-ÿ\s]{2,25})?\b/gi, '')
      .trim();
    if (itens.length >= 3) {
      const { categoriaFornecedorSugerida } = inferirEtapaETipoGastoObra(limpo);
      return {
        kind: 'pedir_cotacao',
        itensTexto: itens.slice(0, 800),
        categoria: categoriaFornecedorSugerida,
      };
    }
  }

  // 3. Gasto ou diária de obra ("Gastei 850 de areia na Obra Casa Silva" / "Paguei 250 diária do pedreiro" / "40 sacos de cimento por 1.320")
  // Nunca captura "mão de obra" em contexto rural/fazenda/safra
  const ehMaoDeObraRural =
    /\bm[aã]o\s+de\s+obra\b/i.test(lower) &&
    /\b(rural|fazenda|s[ií]tio|ch[aá]cara|safra|lavoura|plantio|colheita|gado|leite|lcdpr|agro)\b/i.test(lower);
  const citaObra = /\b(?:n[ao]|d[ao]|pra|para(?:\s+a)?)\s+obra\b|(?<!m[aã]o\s+de\s+)\bobra\s+[a-zA-ZÀ-ÿ0-9]{2,}/i.test(lower);
  const itemExclusivoConstrucao =
    /\b(di[aá]ria\s+(?:d[aeo]\s+)?(?:pedreiro|servente|eletricista|encanador|pintor|azulejista|gesseiro)|sacos?\s+de\s+cimento|m[³3]?\s+de\s+(?:areia|brita)|betoneira)\b/i.test(
      lower
    );
  const temSinalGasto =
    /\b(?:gastei|paguei|comprei|di[aá]ria|lan[cç][ae]r?|anot[ae]r?|material|cimento|areia|brita|ferro|tijolo|pedreiro|servente|eletricista|encanador|pintor|azulejista|gesseiro|betoneira|pix)\b|r\$/i.test(
      lower
    );
  if (
    !ehMaoDeObraRural &&
    (citaObra || itemExclusivoConstrucao) &&
    temSinalGasto &&
    // Pergunta ("quanto custa...?") e negação ("não paguei 500 ainda") não viram gasto
    !mensagemNaoEhLancamento(limpo) &&
    !/\b(d[ií]vida|empr[eé]stimo|financiamento|transfer[ií]|meu\s+saldo|or[cç]amento\s+previsto|cadastra(?:r)?\s+obra|nova\s+obra)\b/i.test(
      lower
    )
  ) {
    // Leitor único: "1.000,50", "2 mil", "10 metros de fio por 320" (320, não 10)
    const val = extrairNumeroValor(limpo);
    {
      if (Number.isFinite(val) && val > 0) {
        return {
          kind: 'gasto_obra',
          valor: Math.round(val * 100) / 100,
          descricao: limpo.slice(0, 140),
        };
      }
    }
  }

  // 4. Consulta de resumo / status da(s) obra(s) — aceita números no nome da obra ("Casa 2", "Obra 2026")
  const tNormObra = normalizarTextoObra(limpo);
  if (
    /\b(obras?|construcoes?)\b/.test(tNormObra) &&
    !/\bmao\s+de\s+obra\b/.test(tNormObra) &&
    /\b(resumo|status|como\s+(?:ta|esta|andam?)|quanto\s+(?:ja\s+)?gastei|gastos?|orcamento|minhas?\s+obras?|andamento)\b/.test(
      tNormObra
    ) &&
    !/\b(gastei|paguei|comprei|di[aá]ria)\s+(?:de\s+|r\$\s*)?\d+/i.test(lower) &&
    !/\br\$\s*\d+/i.test(lower)
  ) {
    return { kind: 'resumo_obra', texto: limpo };
  }

  return null;
}
