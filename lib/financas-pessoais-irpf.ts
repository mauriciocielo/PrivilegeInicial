// ============================================================
// REGRAS DE DEDUÇÃO DO IRPF + PEDIDO DE NFS-e / NF-e
// ============================================================
// Funções puras (sem banco) usadas pelo WhatsApp, pelas contas fixas e pelos testes.
// Base: deduções permitidas na declaração de ajuste anual da pessoa física
// (despesas médicas, instrução e previdência complementar PGBL / oficial).

export const CATEGORIAS_DEDUTIVEIS_IRPF = new Set(['Saúde', 'Educação', 'Previdência']);

export interface AvaliacaoIrpf {
  /** A despesa entra na Pasta IRPF */
  dedutivel: boolean;
  /** Documento fiscal que a IA deve pedir ao cliente */
  documento: 'NFS-e' | 'NF-e' | 'Informe' | '';
  /** Frase pronta para a mensagem do WhatsApp */
  documentoDescricao: string;
  /** Explicação curta quando a categoria parece dedutível mas o item não é */
  motivoNaoDedutivel: string;
}

const NAO_DEDUTIVEL: AvaliacaoIrpf = {
  dedutivel: false,
  documento: '',
  documentoDescricao: '',
  motivoNaoDedutivel: '',
};

function semAcento(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Diz se a despesa é dedutível no IRPF e qual documento fiscal pedir.
 * - Saúde: consultas, dentista, psicólogo, fisioterapia, exames, hospital, plano de saúde → NFS-e ou recibo;
 *   próteses e aparelhos ortopédicos → NF-e com receita médica. Farmácia, remédio, óculos e academia não deduzem.
 * - Educação: escola, creche, faculdade, pós, ensino técnico → NFS-e. Idiomas, cursos livres,
 *   material escolar, livros, uniforme e transporte escolar não deduzem.
 * - Previdência: PGBL e INSS (carnê/GPS) deduzem → informe de rendimentos. VGBL não deduz.
 */
export function avaliarDespesaDedutivelIrpf(texto: string, categoria: string): AvaliacaoIrpf {
  const t = semAcento(texto);
  const cat = String(categoria || '');

  if (cat === 'Saúde') {
    if (/\b(protese|ortopedic|cadeira\s+de\s+rodas|marca-?passo|aparelho\s+auditivo|implante)/.test(t)) {
      return {
        dedutivel: true,
        documento: 'NF-e',
        documentoDescricao:
          'a *NF-e* (nota fiscal do produto) junto com a *receita/prescrição médica*',
        motivoNaoDedutivel: '',
      };
    }
    // Inclui as redes como aparecem na fatura do cartão (DROGASIL, RAIA, PACHECO, PANVEL...)
    if (
      /\b(farmacia|drogaria|drogasil|droga\s*raia|raia\s*drogasil|pague\s*menos|drogarias?\s+pacheco|panvel|nissei|remedio|medicament|vitamina|suplement)/.test(t) &&
      !/\bhospital\b/.test(t)
    ) {
      return {
        ...NAO_DEDUTIVEL,
        motivoNaoDedutivel:
          'Farmácia e remédios não são dedutíveis no IRPF (só quando cobrados na conta do hospital).',
      };
    }
    if (/\b(oculos|lentes?\s+de\s+contato|otica)\b/.test(t)) {
      return { ...NAO_DEDUTIVEL, motivoNaoDedutivel: 'Óculos e lentes não são dedutíveis no IRPF.' };
    }
    if (/\b(academia|personal|pilates\s+de\s+academia|estetica|botox)\b/.test(t)) {
      return {
        ...NAO_DEDUTIVEL,
        motivoNaoDedutivel: 'Academia e procedimentos estéticos não são dedutíveis no IRPF.',
      };
    }
    if (/\b(plano\s+de\s+saude|unimed|amil|bradesco\s+saude|sulamerica|hapvida|notredame|odonto(?:prev)?)\b/.test(t)) {
      return {
        dedutivel: true,
        documento: 'NFS-e',
        documentoDescricao:
          'o *boleto pago* ou a *NFS-e* do plano (no começo do ano a operadora também manda o informe anual)',
        motivoNaoDedutivel: '',
      };
    }
    return {
      dedutivel: true,
      documento: 'NFS-e',
      documentoDescricao:
        'a *NFS-e* (nota fiscal de serviço) ou o *recibo* com nome, CPF/CNPJ e registro do profissional',
      motivoNaoDedutivel: '',
    };
  }

  if (cat === 'Educação') {
    if (
      /\b(ingles|espanhol|idioma|cursos?\s+livres?|cursos?\s+online|udemy|alura|material\s+escolar|livros?\b|uniforme|transporte\s+escolar|van\s+escolar|cantina)/.test(
        t
      )
    ) {
      return {
        ...NAO_DEDUTIVEL,
        motivoNaoDedutivel:
          'Idiomas, cursos livres, material escolar, livros, uniforme e transporte escolar não são dedutíveis no IRPF (só escola, creche, faculdade, pós e ensino técnico).',
      };
    }
    return {
      dedutivel: true,
      documento: 'NFS-e',
      documentoDescricao: 'a *NFS-e* (nota fiscal de serviço) ou o *recibo* da instituição de ensino com CNPJ',
      motivoNaoDedutivel: '',
    };
  }

  if (cat === 'Previdência') {
    if (/\bvgbl\b/.test(t)) {
      return {
        ...NAO_DEDUTIVEL,
        motivoNaoDedutivel: 'Previdência VGBL não é dedutível no IRPF (só PGBL e INSS).',
      };
    }
    return {
      dedutivel: true,
      documento: 'Informe',
      documentoDescricao: 'o *comprovante de pagamento* (PGBL ou carnê/GPS do INSS) — o informe anual também serve',
      motivoNaoDedutivel: '',
    };
  }

  return NAO_DEDUTIVEL;
}

/** Linha da mensagem do WhatsApp que pede o documento fiscal da despesa dedutível. */
export function montarPedidoDocumentoIrpf(avaliacao: AvaliacaoIrpf, descricao?: string): string {
  if (!avaliacao.dedutivel) return '';
  const alvo = descricao ? ` de *${descricao}*` : '';
  return [
    `📋 *Despesa dedutível no IRPF!* Já marquei na sua *Pasta IRPF*.`,
    `📎 Para garantir a dedução, me envie aqui ${avaliacao.documentoDescricao}${alvo} (PDF ou foto). Eu anexo automaticamente a este lançamento.`,
  ].join('\n');
}

/**
 * Diz se a mídia recebida parece documento fiscal (nota, recibo) e não boleto a pagar.
 * `texto` é a legenda/nome do arquivo ou a análise da imagem.
 */
/**
 * O texto de dentro do PDF é de uma nota fiscal (NFS-e/DANFSe, NF-e/DANFE ou recibo de serviço)?
 * Boleto também traz CNPJ e valor, então exige marca própria de nota e recusa quando há linha
 * digitável sem nenhuma marca de nota.
 */
export function textoPareceNotaFiscal(textoPdf?: string | null): boolean {
  const t = semAcento(String(textoPdf || '')).toLowerCase();
  if (t.length < 20) return false;
  const marcasNota = [
    /\bdanfs-?e\b/,
    /\bdanfe\b/,
    /nota fiscal (de servicos?|eletronica|de servico eletronica)/,
    /\bnfs-?e\b/,
    /chave de acesso/,
    /prestador d[eo]s? servicos?/,
    /tomador d[eo]s? servicos?/,
    /\brecibo\b.{0,40}\b(consulta|sessao|atendimento|servico|honorario)/,
  ].filter((r) => r.test(t)).length;
  const marcasBoleto = /(linha digitavel|nosso numero|beneficiario|\bcedente\b|pagavel (em|preferencialmente)|ficha de compensacao)/.test(t);
  if (marcasBoleto) return marcasNota >= 2;
  return marcasNota >= 1;
}

export function pareceDocumentoFiscalParaAnexar(params: {
  texto: string;
  mediaUrl?: string | null;
  /** Há gasto dedutível das últimas 24 h esperando a nota (o Léo acabou de pedir). */
  aguardandoNota?: boolean;
  /** Texto extraído de dentro do PDF (quando houver): o nome do arquivo nem sempre diz que é nota. */
  textoPdf?: string | null;
}): boolean {
  const mediaUrl = String(params.mediaUrl || '');
  if (!mediaUrl.startsWith('data:image/') && !mediaUrl.startsWith('data:application/pdf')) return false;
  // O conteúdo do PDF é de nota fiscal: vale mais que a legenda ou o nome do arquivo.
  if (mediaUrl.startsWith('data:application/pdf') && textoPareceNotaFiscal(params.textoPdf)) return true;
  const t = semAcento(params.texto);
  const pistaFiscal = /\b(nota|nfs-?e|nf-?e|danfe|recibo)/.test(t);
  if (/\b(boleto|linha\s+digitavel|codigo\s+de\s+barras|nosso\s+numero|cedente)/.test(t) && !pistaFiscal) {
    return false;
  }
  // O Léo pediu a NFS-e/recibo e chegou um PDF sem cara de boleto: é a nota. A Elizabete mandou a nota
  // "4108403...pdf" logo depois do pedido e ela virou boleto de R$ 61 milhões (10/12/2026).
  if (params.aguardandoNota && mediaUrl.startsWith('data:application/pdf')) return true;
  // Pista de serviço dedutível (na legenda ou na leitura da imagem) ou pedido explícito de IRPF
  if (
    /\b(irpf|imposto\s+de\s+renda|consulta|medic|dentist|odonto|psicolog|psiquiatr|fisioterap|fonoaudiolog|terapeut|hospital|clinica|laboratorio|exame|plano\s+de\s+saude|unimed|escola|faculdade|universidade|colegio|creche|pgbl|previdencia|protese|ortopedic)/.test(
      t
    )
  ) {
    return true;
  }
  // PDF: só temos o nome do arquivo, então "NFSe_123.pdf" / "recibo.pdf" bastam.
  // Foto: "nota fiscal" sozinho pode ser cupom de mercado, então não anexa.
  // Sem pista nenhuma (ex.: "documento.pdf") também não anexa: pode ser boleto ou outro arquivo.
  return mediaUrl.startsWith('data:application/pdf') && pistaFiscal;
}
