export const tiposConsorcio = ['imovel', 'veiculo', 'pesados', 'servicos', 'agro', 'outro'] as const;
export type TipoBemConsorcio = typeof tiposConsorcio[number];

export type StatusClienteConsorcio = 'ativo' | 'contemplado' | 'inadimplente' | 'inativo';

export type StatusCotaConsorcio =
  | 'ativa'
  | 'contemplada'
  | 'lance_ofertado'
  | 'atrasada'
  | 'quitada'
  | 'cancelada';

export type PapelUsuarioConsorcio = 'vendedor' | 'gestor';

export interface ConfigConsorcioItem {
  nomeAssessoria: string;
  consultorNome?: string;
  razaoSocialConsultor?: string;
  consorciadoraNome: string;
  papelUsuario: PapelUsuarioConsorcio;
  gestorUserId: string;
  gestorNome?: string;
  administradoras: string;
  telefoneAssessor: string;
  nomeAssistente: string;
  tomVozZoe?: string;
  regrasOuroZoe?: string;
  horarioAtendimento: string;
  telefonesEquipe: string;
  mensagemPadraoBoleto: string;
  responderGruposAuto: boolean;
  zoeAgendarMeetAuto?: boolean;
  resumoMatinalAtivo?: boolean;
  avisoAssembleiaAuto?: boolean;
  diasAntesAssembleia?: number;
  /** Lembrete do boleto na véspera, no dia de manhã e no dia às 17h (só se ainda não pago). */
  avisoVencimentoAuto?: boolean;
  /** Cores personalizadas do painel (hex, ex.: #1e3a8a e #d97706). */
  corPrimaria?: string;
  corSecundaria?: string;
  /** Modo ausente / em reunião + mensagens editáveis de indisponibilidade. */
  modoAusente?: boolean;
  mensagemAusencia?: string;
  mensagemIaIndisponivel?: string;
  /** Modo Copiloto: IA gera rascunho no estilo do consultor para aprovação antes de enviar. */
  modoCopiloto?: boolean;
  /** Responder em áudio curto quando o cliente enviar mensagem de voz. */
  responderAudioComAudio?: boolean;
  /** Ativa/desativa respostas automáticas da IA para leads/clientes no privado (sem remover o painel). */
  responderPrivadoAuto?: boolean;
}

export interface ResumoVendedorEquipe {
  userId: string;
  nome: string;
  email: string;
  totalClientes: number;
  totalCotasAtivas: number;
  totalContempladas: number;
  volumeCartas: number;
  boletosEnviadosMes: number;
  /** Acompanhamento do gestor (mês atual) */
  whatsappConectado?: boolean;
  boletosEntreguesMes?: number;
  boletosVistosMes?: number;
  boletosPagosMes?: number;
  boletosNaFila?: number;
  boletosErroMes?: number;
  ultimoEnvio?: string;
  telefoneConsultorCadastrado?: boolean;
}

export interface VendedorConsorcioItem {
  id: string;
  nome: string;
  telefone: string;
  email: string;
  comissaoPct: number;
  ativo: boolean;
  createdAt: string;
}

export interface AdministradoraConsorcioItem {
  id: string;
  nome: string;
  cnpj: string;
  contato: string;
  diaAssembleiaPadrao: number;
  ativo: boolean;
  createdAt: string;
}

export interface ClienteConsorcioItem {
  aniversario?: string;
  tipoAniversario?: 'empresa' | 'pessoa';
  felicitadoAno?: number;
  proprio?: boolean;
  id: string;
  nome: string;
  cpfCnpj: string;
  telefone: string;
  email: string;
  vendedorId: string;
  vendedorNome: string;
  whatsappGrupoJid: string;
  whatsappGrupoNome: string;
  status: StatusClienteConsorcio;
  observacoes: string;
  createdAt: string;
  /** Usuário dono da carteira (na visão do gestor, a lista traz clientes da equipe). */
  donoUserId?: string;
}

export interface CotaConsorcioItem {
  id: string;
  clienteId: string;
  clienteNome: string;
  vendedorId: string;
  vendedorNome: string;
  administradoraId: string;
  administradora: string;
  tipoBem: TipoBemConsorcio;
  grupo: string;
  cota: string;
  apelido?: string;
  whatsappGrupoJid?: string;
  whatsappGrupoNome?: string;
  valorCarta: number;
  valorParcela: number;
  diaVencimento: number;
  diaAssembleia: number;
  parcelasPagas: number;
  prazoTotal: number;
  comissaoPct?: number;
  comissaoParcelas?: number;
  status: StatusCotaConsorcio;
  observacoes: string;
  createdAt: string;
}

export interface BoletoConsorcioItem {
  id: string;
  clienteId: string;
  clienteNome: string;
  cotaId: string;
  grupo: string;
  cota: string;
  arquivoNome: string;
  pagadorExtraido: string;
  cpfCnpjExtraido: string;
  valor: number;
  vencimento: string;
  linhaDigitavel: string;
  pixCopiaCola: string;
  destinoJid: string;
  destinoNome: string;
  /** fila: aguardando o disparo em lote · pendente: fila do WhatsApp · cancelado: tirado da fila */
  statusEnvio: 'fila' | 'pendente' | 'enviado' | 'erro' | 'cancelado';
  erroEnvio: string;
  enviadoEm: string;
  /** Quando o cliente mandou o comprovante desta parcela (vazio = não pago). */
  pagoEm?: string;
  loteId?: string;
  /** Confirmação do WhatsApp: entregue no aparelho / visto (lidoPor = números que viram, no grupo). */
  entregueEm?: string;
  lidoEm?: string;
  lidoPor?: string;
  createdAt: string;
}

export type StatusReuniaoLeadConsorcio = 'agendada' | 'confirmada' | 'realizada' | 'cancelada';

export interface ReuniaoLeadConsorcioItem {
  id: string;
  clienteId: string;
  leadNome: string;
  leadTelefone: string;
  leadEmail: string;
  titulo: string;
  tipoBemInteresse: TipoBemConsorcio;
  valorCartaInteresse: number;
  dataHoraIso: string;
  duracaoMin: number;
  status: StatusReuniaoLeadConsorcio;
  meetLink: string;
  googleEventId: string;
  observacoes: string;
  createdAt: string;
}

export interface ResumoConsorcio {
  totalClientes: number;
  totalCotasAtivas: number;
  totalContempladas: number;
  carteiraTotalCartas: number;
  carteiraParcelasMensal: number;
  boletosEnviadosMes: number;
  boletosPendentes: number;
  clientesSemGrupo: number;
  proximasAssembleias: number;
}

export interface DadosBoletoExtraido {
  pagador: string;
  cpfCnpj: string;
  grupo: string;
  cota: string;
  valor: number;
  vencimento: string;
  linhaDigitavel: string;
  pixCopiaCola: string;
}

export interface ResultadoMatchBoleto {
  clienteId: string;
  clienteNome: string;
  cotaId: string;
  cotaApelido?: string;
  grupo: string;
  cota: string;
  destinoJid: string;
  destinoNome: string;
  confianca: 'alta' | 'media' | 'nenhuma';
  motivoMatch: string;
}

export interface AlertaCotasFaltantesCliente {
  clienteId: string;
  clienteNome: string;
  totalAtivas: number;
  importadasNoLote: number;
  cotasFaltantes: CotaConsorcioItem[];
}

export const MENSAGEM_PADRAO_BOLETO_CONSORCIO =
  'Olá, {cliente}! Segue o boleto do seu consórcio{grupo_cota}.\n\n' +
  'Valor: {valor}\n' +
  'Vencimento: {vencimento}' +
  '{linha_digitavel_bloco}' +
  '{pix_bloco}\n\n' +
  'Qualquer dúvida sobre assembleia ou lance, é só responder por aqui!';

export function normalizarTextoConsorcio(v: string): string {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function somenteDigitos(v: string): string {
  return String(v || '').replace(/\D/g, '');
}

/**
 * Alguns bancos (ex.: Caixa) imprimem o CPF na máscara de CNPJ, com zeros na frente:
 * "00.006.074/9539-10" é o CPF 060.749.539-10. Devolve o documento como ele é de verdade.
 */
export function normalizarDocumentoBoleto(v: string): string {
  const d = somenteDigitos(v);
  if (d.length === 14 && d.startsWith('000') && !/^0+$/.test(d)) return d.slice(3);
  return d;
}

/**
 * Namespace unificado da sessão Baileys/WhatsApp do assessor de consórcios,
 * compartilhado entre a Central de Conversas (/cliente/whatsapp e /consultor/whatsapp)
 * e os disparos de boletos, rotina matinal e avisos de assembleia.
 */
export function ownerIdWhatsAppConsorcio(userId: string): string {
  const clean = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `consorcio_${clean}`;
}

export function extrairUserIdDeOwnerConsorcio(ownerId: string): string {
  const raw = String(ownerId || '').trim();
  if (raw.startsWith('consorcio_')) return raw.slice('consorcio_'.length);
  if (raw.startsWith('user_')) return raw.slice('user_'.length);
  return raw;
}

/**
 * Assinatura das mensagens que saem nos grupos (lembretes de boleto e de assembleia).
 * Desde 21/12/2026 não há assistente virtual no consórcio: a mensagem sai em nome da equipe do consultor.
 * Ex.: "equipe do consultor Carlos Mendes (Ademicon)" → "Aqui é a equipe do consultor Carlos Mendes (Ademicon)".
 */
export function assinaturaAssistenteConsorcio(config: {
  nomeAssistente?: string;
  consultorNome?: string;
  consorciadoraNome?: string;
  nomeAssessoria?: string;
}): string {
  const consultor = (config.consultorNome || '').trim();
  const consorciadora = (config.consorciadoraNome || '').trim();
  if (consultor) {
    return `equipe do consultor ${consultor}${consorciadora ? ` (${consorciadora})` : ''}`;
  }
  const assessoria = (config.nomeAssessoria || 'sua assessoria de consórcios').trim();
  return `equipe ${assessoria}${consorciadora && !assessoria.toLowerCase().includes(consorciadora.toLowerCase()) ? ` (${consorciadora})` : ''}`;
}

export function normalizarCodigoCota(v: string): string {
  const limpo = String(v || '')
    .trim()
    .replace(/^0+/, '');
  return limpo || String(v || '').trim();
}

export function formatarCpfCnpj(v: string): string {
  const d = somenteDigitos(v);
  if (d.length === 11) {
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }
  if (d.length === 14) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  }
  return v.trim();
}

function parseValorMonetarioTexto(raw: string): number {
  const limpo = String(raw || '')
    .replace(/[^\d.,]/g, '')
    .trim();
  if (!limpo) return 0;
  if (limpo.includes(',')) {
    const n = Number(limpo.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }
  const n = Number(limpo);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

function parseDataBrParaIso(raw: string): string {
  const m = String(raw || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return '';
  const [, dd, mm, yyyy] = m;
  const dia = Number(dd);
  const mes = Number(mm);
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return '';
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Extrai informações de um boleto de consórcio a partir do texto do PDF e do nome do arquivo.
 * Prioriza o CPF/CNPJ próximo ao bloco de Pagador/Sacado/Consorciado para não confundir com o CNPJ do banco/administradora.
 */
export function extrairDadosBoletoConsorcio(
  textoPdf: string,
  arquivoNome = ''
): DadosBoletoExtraido {
  const texto = String(textoPdf || '');
  const linhas = texto
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // 1) Linha digitável (47 ou 48 dígitos)
  let linhaDigitavel = '';
  const matchLinha =
    texto.match(/\d{5}\.\d{5}\s+\d{5}\.\d{6}\s+\d{5}\.\d{6}\s+\d\s+\d{14}/) ||
    texto.match(/\d{11,12}[\s-]\d\s+\d{11,12}[\s-]\d\s+\d{11,12}[\s-]\d\s+\d{11,12}[\s-]\d/) ||
    texto.match(/(?<!\d)\d{47,48}(?!\d)/);
  if (matchLinha) {
    linhaDigitavel = matchLinha[0].replace(/\s+/g, ' ').trim();
  }

  // 2) Pix Copia e Cola (EMV)
  let pixCopiaCola = '';
  const matchPix = texto.match(/000201[0-9A-Za-z@.\-_:/+*=\s]{40,320}6304[0-9A-Fa-f]{4}/);
  if (matchPix) {
    pixCopiaCola = matchPix[0].replace(/\s+/g, '').trim();
  }

  // 3) Vencimento
  let vencimento = '';
  const matchVenc =
    texto.match(/(?:data\s+de\s+)?vencimento[:\s\-]*([0-3]\d\/[0-1]\d\/20\d{2})/i) ||
    texto.match(/venc\.?[:\s\-]*([0-3]\d\/[0-1]\d\/20\d{2})/i);
  if (matchVenc) {
    vencimento = parseDataBrParaIso(matchVenc[1]);
  }
  if (!vencimento) {
    for (let i = 0; i < linhas.length; i++) {
      if (/vencimento/i.test(linhas[i])) {
        const naLinha = linhas[i].match(/([0-3]\d\/[0-1]\d\/20\d{2})/);
        if (naLinha) {
          vencimento = parseDataBrParaIso(naLinha[1]);
          break;
        }
        // Layout de banco: a data pode estar 1 a 3 linhas abaixo do rótulo (ex.: Caixa)
        const naProx = [linhas[i + 1], linhas[i + 2], linhas[i + 3]]
          .map((l) => (l || '').match(/([0-3]\d\/[0-1]\d\/20\d{2})/))
          .find(Boolean);
        if (naProx) {
          vencimento = parseDataBrParaIso(naProx[1]);
          break;
        }
      }
    }
  }

  if (!vencimento) {
    const permitido = texto.match(/pagamento\s+permitido\s+at[eé]\s+([0-3]\d\/[0-1]\d\/20\d{2})/i);
    if (permitido) vencimento = parseDataBrParaIso(permitido[1]);
  }

  // 4) Valor
  let valor = 0;
  const regexValores = [
    /(?:\(=\)\s*)?valor\s+cobrado[:\sR$]*([\d.]+,\d{2})/i,
    /(?:\(=\)\s*)?valor\s+do\s+documento[:\sR$]*([\d.]+,\d{2})/i,
    /valor\s+a\s+pagar[:\sR$]*([\d.]+,\d{2})/i,
    /valor\s+da\s+parcela[:\sR$]*([\d.]+,\d{2})/i,
  ];
  for (const rx of regexValores) {
    const m = texto.match(rx);
    if (m) {
      valor = parseValorMonetarioTexto(m[1]);
      if (valor > 0) break;
    }
  }
  if (valor <= 0) {
    for (let i = 0; i < linhas.length; i++) {
      if (/valor\s+(?:do\s+documento|cobrado|parcela)/i.test(linhas[i])) {
        const cand = (linhas[i] + ' ' + (linhas[i + 1] || '')).match(/R?\$?\s*([\d.]+,\d{2})/);
        if (cand) {
          valor = parseValorMonetarioTexto(cand[1]);
          if (valor > 0) break;
        }
      }
    }
  }

  // 5) Grupo e Cota
  let grupo = '';
  let cota = '';
  // O código do grupo sempre tem número: "Grupo de consórcio" ou o cabeçalho "Grupo Cota" não são grupo.
  const matchGrupoCotaJunto =
    texto.match(/grupo\s*\/\s*cota[:\s\-]*([A-Z0-9]*\d[A-Z0-9]*)\s*[\/\-]\s*(\d{1,6})/i) ||
    arquivoNome.match(/G(\d{2,6})[_\-\s]*C(\d{1,5})/i);
  if (matchGrupoCotaJunto) {
    grupo = matchGrupoCotaJunto[1].trim();
    cota = matchGrupoCotaJunto[2].trim();
  } else {
    const mG = texto.match(/\bgrupo[:\s\-]+([A-Z0-9]*\d[A-Z0-9]*)\b/i);
    const mC = texto.match(/\bcota[:\s\-]+(\d{1,6})\b/i);
    if (mG) grupo = mG[1].trim();
    if (mC) cota = mC[1].trim();
  }
  if (!grupo || !cota) {
    // Layout de banco: cabeçalho "Grupo  Cota  R  D" e os números na linha de baixo
    for (let i = 0; i < linhas.length - 1; i++) {
      if (!/^grupo\s+cota\b/i.test(linhas[i])) continue;
      const valores = linhas[i + 1].match(/^([A-Z0-9]*\d[A-Z0-9]*)\s+(\d{1,6})\b/i);
      if (valores) {
        grupo = grupo || valores[1];
        cota = cota || valores[2];
      }
      break;
    }
  }

  // 6) Pagador e CPF/CNPJ (foco no bloco Pagador/Sacado/Consorciado)
  let pagador = '';
  let cpfCnpj = '';

  const regexDoc = /\b(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/g;

  // Linhas que nunca são o nome do pagador (cabeçalhos e dados da administradora)
  const naoEhNome = /^(benefici[aá]rio|cedente|sacador|avalista|cpf|cnpj|endere|cep|banco|ag[eê]ncia|local|data|vencimento|valor|nosso|n[uú]mero|c[oó]digo|recibo|autentica|pix|qr ?code|pague)/i;
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    // "Recibo do Pagador" é o título do canhoto; "Código do cliente" é um número
    if (/recibo\s+do\s+pagador|c[oó]digo\s+do\s+cliente/i.test(linha)) continue;
    if (/\b(pagador|sacado|consorciado|cliente)\b/i.test(linha) && !/benefici[aá]rio|cedente/i.test(linha)) {
      const bloco = [linha, linhas[i + 1] || '', linhas[i + 2] || ''].join(' ');
      const docMatch = bloco.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/) ||
        bloco.match(/(?:cpf|cnpj)[^\d]{0,8}(\d{11}|\d{14})(?!\d)/i);
      if (docMatch && !cpfCnpj) {
        cpfCnpj = normalizarDocumentoBoleto(docMatch[1]);
      }

      const inlineNome = linha.match(/(?:pagador|sacado|consorciado|cliente)\s*[:\-]\s*(.+)$/i);
      // Sem nome na própria linha: a primeira das 2 linhas de baixo que tenha nome seguido do CPF/CNPJ
      // (ex.: Caixa põe "PIX COPIA E COLA" entre o rótulo e o nome)
      const linhaComDoc = [linhas[i + 1], linhas[i + 2]].find((l) =>
        /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s.&'-]{3,}\s+(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/.test(l || '')
      );
      const inlineValido = inlineNome && /[A-Za-zÀ-ÿ]{2,}/.test(inlineNome[1].replace(/\b(?:cpf|cnpj)\b.*$/i, ''));
      let candidato = inlineValido ? inlineNome![1] : linhaComDoc || linhas[i + 1] || '';
      candidato = candidato
        .replace(/\b(?:cpf|cnpj)\b.*$/i, '')
        .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b.*$/, '')
        .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b.*$/, '')
        .replace(/[\s\-–—|:]+$/, '')
        .trim();

      const palavrasValidas = candidato.match(/[A-Za-zÀ-ÿ]{2,}/g) || [];
      const temNome = palavrasValidas.length >= 2 || (palavrasValidas.length === 1 && candidato.length >= 4);
      if (candidato.length >= 4 && temNome && !naoEhNome.test(candidato) && !pagador) {
        pagador = candidato;
      }
      if (pagador && cpfCnpj) break;
    }
  }

  // Fallback CPF/CNPJ: se houver múltiplos documentos no boleto, o último costuma ser o Pagador (o primeiro é o Beneficiário)
  if (!cpfCnpj) {
    const todosDocs = Array.from(texto.matchAll(regexDoc))
      .map((m) => normalizarDocumentoBoleto(m[1]))
      .filter((d) => !/^0+$/.test(d)); // "00.000.000/0000-00" (sem sacador) não é documento
    if (todosDocs.length > 0) {
      cpfCnpj = todosDocs[todosDocs.length - 1];
    }
  }

  // Fallback nome pelo nome do arquivo se o PDF não trouxe Pagador legível
  if (!pagador && arquivoNome) {
    const base = arquivoNome
      .replace(/\.pdf$/i, '')
      .replace(/\b(boleto|consorcio|parcela|fatura|cota|grupo|g\d+|c\d+|\d{2,4})\b/gi, ' ')
      .replace(/[_\-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (base.length >= 4) pagador = base;
  }

  return {
    pagador,
    cpfCnpj,
    grupo,
    cota,
    valor,
    vencimento,
    linhaDigitavel,
    pixCopiaCola,
  };
}

/**
 * Identifica a qual cliente (e grupo de WhatsApp) um boleto pertence.
 * Ordem de prioridade:
 * 1) CPF/CNPJ exato (confiança alta)
 * 2) Grupo + Cota exatos (confiança alta)
 * 3) Similaridade de nome do pagador ou nome do arquivo (alta se >= 0.78, média se >= 0.5)
 */
export function identificarClienteDoBoleto(
  dados: DadosBoletoExtraido,
  clientes: ClienteConsorcioItem[],
  cotas: CotaConsorcioItem[],
  arquivoNome = '',
  textoPdf = ''
): ResultadoMatchBoleto {
  const vazio: ResultadoMatchBoleto = {
    clienteId: '',
    clienteNome: '',
    cotaId: '',
    grupo: dados.grupo,
    cota: dados.cota,
    destinoJid: '',
    destinoNome: '',
    confianca: 'nenhuma',
    motivoMatch: 'Não identificado automaticamente — selecione o cliente',
  };

  const montarResultado = (
    cli: ClienteConsorcioItem,
    confianca: 'alta' | 'media',
    motivoMatch: string,
    cotaForcada?: CotaConsorcioItem
  ): ResultadoMatchBoleto => {
    const cotaMatch =
      cotaForcada ||
      cotas.find(
        (ct) =>
          ct.clienteId === cli.id &&
          dados.grupo &&
          dados.cota &&
          normalizarCodigoCota(ct.grupo) === normalizarCodigoCota(dados.grupo) &&
          normalizarCodigoCota(ct.cota) === normalizarCodigoCota(dados.cota)
      ) ||
      cotas.find((ct) => ct.clienteId === cli.id && ct.status !== 'cancelada');
    return {
      clienteId: cli.id,
      clienteNome: cli.nome,
      cotaId: cotaMatch?.id || '',
      cotaApelido: cotaMatch?.apelido || '',
      grupo: dados.grupo || cotaMatch?.grupo || '',
      cota: dados.cota || cotaMatch?.cota || '',
      destinoJid: cotaMatch?.whatsappGrupoJid || cli.whatsappGrupoJid || '',
      destinoNome: cotaMatch?.whatsappGrupoJid
        ? cotaMatch.whatsappGrupoNome || cotaMatch.whatsappGrupoJid
        : cli.whatsappGrupoNome || '',
      confianca,
      motivoMatch,
    };
  };

  const docAlvo = normalizarDocumentoBoleto(dados.cpfCnpj);
  if (docAlvo.length === 11 || docAlvo.length === 14) {
    // CPF cadastrado sem o zero da frente (planilha que virou número) também confere
    const cli = clientes.find((c) => {
      const d = normalizarDocumentoBoleto(c.cpfCnpj);
      return d === docAlvo || (d.length >= 9 && d.length < docAlvo.length && d.padStart(docAlvo.length, '0') === docAlvo);
    });
    if (cli) {
      return montarResultado(cli, 'alta', `CPF/CNPJ conferido (${formatarCpfCnpj(docAlvo)})`);
    }
  }

  // 1b) Varredura direta dos CPFs/CNPJs cadastrados no texto do PDF
  // Cobre CPF/CNPJ sem pontuação, com espaços/quebras de linha, ou CPF preenchido com zeros à esquerda (14 dígitos).
  if (textoPdf) {
    const textoSemPontuacao = textoPdf.replace(/[.\-/]/g, '');
    const textoCompacto = textoPdf.replace(/[\s.\-/]+/g, '');
    for (const cli of clientes) {
      const docCli = somenteDigitos(cli.cpfCnpj);
      if (docCli.length !== 11 && docCli.length !== 14) continue;
      const rx =
        docCli.length === 11
          ? new RegExp(`(?:(?<!\\d)|(?<!\\d)0{1,3})${docCli}(?!\\d)`)
          : new RegExp(`(?<!\\d)${docCli}(?!\\d)`);
      if (rx.test(textoSemPontuacao) || rx.test(textoCompacto)) {
        return montarResultado(cli, 'alta', `CPF/CNPJ encontrado no boleto (${formatarCpfCnpj(docCli)})`);
      }
    }
  }

  // 2) Grupo + Cota
  if (dados.grupo && dados.cota) {
    const gNorm = normalizarCodigoCota(dados.grupo);
    const cNorm = normalizarCodigoCota(dados.cota);
    const cotaHit = cotas.find(
      (ct) => normalizarCodigoCota(ct.grupo) === gNorm && normalizarCodigoCota(ct.cota) === cNorm
    );
    if (cotaHit) {
      const cli = clientes.find((c) => c.id === cotaHit.clienteId);
      if (cli) {
        return {
          ...montarResultado(cli, 'alta', `Grupo ${cotaHit.grupo} · Cota ${cotaHit.cota}`, cotaHit),
          grupo: cotaHit.grupo,
          cota: cotaHit.cota,
        };
      }
    }
  }

  // 3) Similaridade de nome (pagador extraído ou nome do arquivo)
  const fontes = [normalizarTextoConsorcio(dados.pagador), normalizarTextoConsorcio(arquivoNome.replace(/\.pdf$/i, ''))].filter(Boolean);
  let melhorScore = 0;
  let melhorCli: ClienteConsorcioItem | null = null;

  for (const cli of clientes) {
    const nomeNorm = normalizarTextoConsorcio(cli.nome);
    if (!nomeNorm) continue;
    const tokensCli = nomeNorm.split(' ').filter((t) => t.length >= 2);
    if (tokensCli.length === 0) continue;

    for (const fonte of fontes) {
      if (fonte === nomeNorm || fonte.includes(nomeNorm) || nomeNorm.includes(fonte)) {
        if (fonte.length >= 5 || fonte === nomeNorm) {
          melhorScore = 1;
          melhorCli = cli;
          break;
        }
      }
      const tokensFonte = new Set(fonte.split(' ').filter((t) => t.length >= 2));
      const acertos = tokensCli.filter((t) => tokensFonte.has(t)).length;
      const ratio = acertos / tokensCli.length;
      if (tokensCli.length === 1 && tokensCli[0].length >= 4 && acertos === 1 && 0.6 > melhorScore) {
        melhorScore = 0.6;
        melhorCli = cli;
      } else if (acertos >= 2 && ratio > melhorScore) {
        melhorScore = ratio;
        melhorCli = cli;
      }
    }
    if (melhorScore >= 1) break;
  }

  if (melhorCli && melhorScore >= 0.5) {
    return montarResultado(
      melhorCli,
      melhorScore >= 0.78 ? 'alta' : 'media',
      melhorScore >= 0.78 ? `Nome identificado (${melhorCli.nome})` : `Nome parecido — confirmar (${melhorCli.nome})`
    );
  }

  // 4) Fallback no texto completo do PDF quando o layout do banco separou o rótulo Pagador do nome
  // ou quando o PDF veio com palavras coladas sem espaço (ex.: "ELSACASTILHO").
  if (textoPdf) {
    const textoNorm = normalizarTextoConsorcio(textoPdf);
    const textoSemEspaco = textoNorm.replace(/\s+/g, '');
    const tokensTexto = new Set(textoNorm.split(' ').filter((t) => t.length >= 2));
    for (const cli of clientes) {
      const nomeNorm = normalizarTextoConsorcio(cli.nome);
      if (!nomeNorm || nomeNorm.length < 4) continue;
      const nomeSemEspaco = nomeNorm.replace(/\s+/g, '');
      const tokensCli = nomeNorm.split(' ').filter((t) => t.length >= 3);
      if (tokensCli.length >= 2 && (textoNorm.includes(nomeNorm) || (nomeSemEspaco.length >= 7 && textoSemEspaco.includes(nomeSemEspaco)))) {
        return montarResultado(cli, 'alta', `Nome encontrado no boleto (${cli.nome})`);
      }
      if (tokensCli.length >= 2 && tokensCli.every((t) => tokensTexto.has(t))) {
        return montarResultado(cli, 'media', `Nome encontrado no boleto — confirmar (${cli.nome})`);
      }
      if (tokensCli.length === 1 && tokensCli[0].length >= 4 && (tokensTexto.has(tokensCli[0]) || textoSemEspaco.includes(tokensCli[0]))) {
        return montarResultado(cli, 'media', `Nome parecido no boleto — confirmar (${cli.nome})`);
      }
    }
  }

  return vazio;
}

/**
 * Para clientes presentes na fila de importação de boletos, verifica se existem
 * outras cotas ativas que ainda não foram importadas neste lote.
 */
export function detectarCotasFaltantesNoLote(
  itensLote: Array<{ clienteId: string; cotaId?: string; grupo?: string; cota?: string }>,
  clientes: ClienteConsorcioItem[],
  cotas: CotaConsorcioItem[]
): AlertaCotasFaltantesCliente[] {
  const clientesNoLote = Array.from(new Set(itensLote.map((i) => i.clienteId).filter(Boolean)));
  const alertas: AlertaCotasFaltantesCliente[] = [];

  for (const cliId of clientesNoLote) {
    const cotasAtivasCli = cotas.filter(
      (ct) => ct.clienteId === cliId && ct.status !== 'cancelada' && ct.status !== 'quitada'
    );
    if (cotasAtivasCli.length <= 1) continue;

    const itensCli = itensLote.filter((i) => i.clienteId === cliId);
    const idsPresentes = new Set(itensCli.map((i) => i.cotaId).filter(Boolean));
    const chavesPresentes = new Set(
      itensCli
        .filter((i) => i.grupo && i.cota)
        .map((i) => `${normalizarCodigoCota(i.grupo!)}:${normalizarCodigoCota(i.cota!)}`)
    );

    const faltantes = cotasAtivasCli.filter((ct) => {
      if (idsPresentes.has(ct.id)) return false;
      const chave = `${normalizarCodigoCota(ct.grupo)}:${normalizarCodigoCota(ct.cota)}`;
      if (chavesPresentes.has(chave)) return false;
      return true;
    });

    if (faltantes.length > 0) {
      const cli = clientes.find((c) => c.id === cliId);
      alertas.push({
        clienteId: cliId,
        clienteNome: cli?.nome || cotasAtivasCli[0]?.clienteNome || 'Cliente',
        totalAtivas: cotasAtivasCli.length,
        importadasNoLote: cotasAtivasCli.length - faltantes.length,
        cotasFaltantes: faltantes,
      });
    }
  }

  return alertas;
}

export function montarMensagemBoletoConsorcio(params: {
  template?: string;
  clienteNome: string;
  valor: number;
  vencimento: string;
  grupo?: string;
  cota?: string;
  apelido?: string;
  linhaDigitavel?: string;
  pixCopiaCola?: string;
}): string {
  const tpl = (params.template || '').trim() || MENSAGEM_PADRAO_BOLETO_CONSORCIO;
  const valorFmt =
    params.valor > 0
      ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(params.valor)
      : 'conforme PDF anexo';
  const vencFmt =
    params.vencimento && /^\d{4}-\d{2}-\d{2}$/.test(params.vencimento)
      ? params.vencimento.split('-').reverse().join('/')
      : params.vencimento || 'conforme PDF anexo';
  const sufApelido = params.apelido ? ` — ${params.apelido}` : '';
  const grupoCota =
    params.grupo && params.cota
      ? ` (Grupo ${params.grupo} · Cota ${params.cota}${sufApelido})`
      : params.grupo
        ? ` (Grupo ${params.grupo}${sufApelido})`
        : params.apelido
          ? ` (${params.apelido})`
          : '';
  const linhaBloco = params.linhaDigitavel
    ? `\n\nLinha digitável:\n${params.linhaDigitavel}`
    : '';
  const pixBloco = params.pixCopiaCola
    ? `\n\nPix Copia e Cola:\n${params.pixCopiaCola}`
    : '';

  return tpl
    .replace(/\{cliente\}/gi, params.clienteNome || 'cliente')
    .replace(/\{valor\}/gi, valorFmt)
    .replace(/\{vencimento\}/gi, vencFmt)
    .replace(/\{grupo\}/gi, params.grupo || '')
    .replace(/\{cota\}/gi, params.cota || '')
    .replace(/\{grupo_cota\}/gi, grupoCota)
    .replace(/\{linha_digitavel\}/gi, params.linhaDigitavel || '')
    .replace(/\{linha_digitavel_bloco\}/gi, linhaBloco)
    .replace(/\{pix\}/gi, params.pixCopiaCola || '')
    .replace(/\{pix_bloco\}/gi, pixBloco)
    .trim();
}

// ─── Aviso de vencimento do boleto ──────────────────────────────────────────

/** véspera (9h do dia anterior), dia (9h do vencimento) e dia_17h (último lembrete no dia). */
export type EtapaAvisoVencimento = 'vespera' | 'dia' | 'dia_17h';

export interface BoletoParaAviso {
  id: string;
  clienteId: string;
  clienteNome: string;
  grupo: string;
  cota: string;
  apelido?: string;
  valor: number;
  vencimento: string;
  linhaDigitavel: string;
  pixCopiaCola: string;
  destinoJid: string;
  statusEnvio: string;
  pagoEm?: string | null;
}

function somarDiasIso(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoaIso(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Feriados nacionais em que os bancos não abrem (fixos + Carnaval, Sexta-feira Santa e Corpus Christi). */
export function ehFeriadoBancarioNacional(iso: string): boolean {
  const ano = Number(iso.slice(0, 4));
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
  if (fixos.includes(iso.slice(5))) return true;
  const p = pascoaIso(ano);
  return [somarDiasIso(p, -48), somarDiasIso(p, -47), somarDiasIso(p, -2), somarDiasIso(p, 60)].includes(iso);
}

export function ehDiaUtilBancario(iso: string): boolean {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !ehFeriadoBancarioNacional(iso);
}

/** Boleto que vence em dia não útil pode ser pago no próximo dia útil sem multa. */
export function dataLimitePagamentoBoleto(vencimentoIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimentoIso)) return vencimentoIso;
  let d = vencimentoIso;
  for (let i = 0; i < 10 && !ehDiaUtilBancario(d); i++) d = somarDiasIso(d, 1);
  return d;
}

const NOME_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const nomeDia = (iso: string) => NOME_DIA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const isoParaBr = (iso: string) => iso.split('-').reverse().join('/');

/**
 * Boletos que recebem o aviso desta etapa, agrupados por destino (1 mensagem por grupo/cliente).
 * Só entram boletos que foram de fato enviados ao cliente e que ainda não têm comprovante.
 */
export function selecionarBoletosParaAvisoVencimento(
  boletos: BoletoParaAviso[],
  hojeIso: string,
  etapa: EtapaAvisoVencimento
): Array<{ destinoJid: string; clienteNome: string; boletos: BoletoParaAviso[] }> {
  // Véspera: o dia antes do vencimento impresso. No dia: o último dia para pagar sem multa
  // (se vence em fim de semana/feriado, o próximo dia útil).
  const amanha = somarDiasIso(hojeIso, 1);
  const porDestino = new Map<string, { destinoJid: string; clienteNome: string; boletos: BoletoParaAviso[] }>();
  const vistos = new Set<string>();
  for (const b of boletos) {
    if (b.statusEnvio !== 'enviado' || b.pagoEm) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.vencimento)) continue;
    const ehDoDia = etapa === 'vespera' ? b.vencimento === amanha && dataLimitePagamentoBoleto(b.vencimento) !== hojeIso : dataLimitePagamentoBoleto(b.vencimento) === hojeIso;
    if (!ehDoDia) continue;
    const destino = String(b.destinoJid || '').trim();
    if (!destino) continue;
    // O mesmo boleto enviado duas vezes (ex.: reenvio) só é lembrado uma vez
    const chave = somenteDigitos(b.linhaDigitavel) || `${b.grupo}:${b.cota}:${b.vencimento}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const g = porDestino.get(destino) || { destinoJid: destino, clienteNome: b.clienteNome, boletos: [] };
    g.boletos.push(b);
    porDestino.set(destino, g);
  }
  return Array.from(porDestino.values());
}

export function montarMensagemAvisoVencimento(params: {
  etapa: EtapaAvisoVencimento;
  clienteNome: string;
  boletos: BoletoParaAviso[];
  assinatura: string;
}): string {
  const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
  const nome = String(params.clienteNome || '').trim().split(/\s+/)[0] || 'tudo bem';
  const varios = params.boletos.length > 1;
  const venc = params.boletos[0]?.vencimento || '';
  const limite = dataLimitePagamentoBoleto(venc);
  const dataBr = isoParaBr(venc);
  const oBoleto = varios ? 'os boletos do seu consórcio' : 'o boleto do seu consórcio';
  const vence = varios ? 'vencem' : 'vence';
  const naoUtil = limite !== venc; // vence em fim de semana ou feriado

  let abertura: string;
  if (params.etapa === 'vespera') {
    abertura =
      `Oi, ${nome}! Aqui é a ${params.assinatura}. Passando para lembrar que ${oBoleto} ${vence} *amanhã* (${nomeDia(venc)}, ${dataBr}).` +
      (naoUtil ? ` Como é dia sem expediente bancário, dá para pagar até ${nomeDia(limite)} (${isoParaBr(limite)}) sem multa.` : '');
  } else if (params.etapa === 'dia') {
    abertura = naoUtil
      ? `Oi, ${nome}! Aqui é a ${params.assinatura}. ${varios ? 'Os boletos do seu consórcio venceram' : 'O boleto do seu consórcio venceu'} em ${dataBr} (${nomeDia(venc)}, sem expediente bancário) e ${varios ? 'podem' : 'pode'} ser pago${varios ? 's' : ''} *hoje* sem multa.`
      : `Oi, ${nome}! Aqui é a ${params.assinatura}. Passando para lembrar que ${oBoleto} ${vence} *hoje* (${dataBr}).`;
  } else {
    abertura = naoUtil
      ? `Oi, ${nome}! Último lembrete do dia: hoje é o último dia para pagar ${oBoleto} (venc. ${dataBr}) sem multa. Ainda dá tempo pelo app do banco.`
      : `Oi, ${nome}! Último lembrete do dia: ${oBoleto} ${vence} *hoje* (${dataBr}). Ainda dá tempo de pagar pelo app do banco.`;
  }

  const blocos = params.boletos.map((b) => {
    const titulo =
      b.grupo && b.cota ? `Grupo ${b.grupo} · Cota ${b.cota}${b.apelido ? ` (${b.apelido})` : ''}` : b.apelido || 'Parcela do consórcio';
    const linhas = [`*${titulo}*${b.valor > 0 ? ` — ${fmt(b.valor)}` : ''}`];
    if (b.pixCopiaCola) linhas.push(`Pix Copia e Cola:\n${b.pixCopiaCola}`);
    else if (b.linhaDigitavel) linhas.push(`Linha digitável:\n${b.linhaDigitavel}`);
    return linhas.join('\n');
  });

  return (
    `${abertura}\n\n${blocos.join('\n\n')}\n\n` +
    `Se já pagou, é só mandar o comprovante aqui que eu dou baixa e paro os lembretes.`
  );
}

export function textoLembreteManual(vencimento: string, valor: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento)) return '';
  const data = new Date(vencimento + 'T12:00:00Z');
  if (!Number.isFinite(data.getTime()) || !data.toISOString().startsWith(vencimento)) return '';
  const quantia = valor > 0 ? ' de ' + valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
  return 'Olá! Passando para lembrar do boleto do consórcio' + quantia + ', com vencimento em *' +
    vencimento.split('-').reverse().join('/') + '*.\n\nSe já realizou o pagamento, desconsidere esta mensagem. Qualquer dúvida, estou à disposição!';
}

export function destinosResultadoAssembleia(painel: { clientes: ClienteConsorcioItem[]; cotas: CotaConsorcioItem[] }, filtroRaw: string, tipo: TipoBemConsorcio | '' = '') {
  const filtroJid = filtroRaw.endsWith('@g.us') ? filtroRaw : '';
  const grupoFiltroNorm = normalizarCodigoCota(filtroRaw);
  const grupoFiltroTxt = normalizarTextoConsorcio(filtroRaw);
  const destinosMap = new Map<
    string,
    { nomeCliente: string; cotas: Set<string>; grupos: Set<string> }
  >();

  for (const cota of painel.cotas) {
    if (tipo && cota.tipoBem !== tipo) continue;
    if (cota.status === 'cancelada' || cota.status === 'quitada') continue;
    const cli = painel.clientes.find((c) => c.id === cota.clienteId);
    if (!cli || cli.status === 'inativo') continue;
    const jid = String(cota.whatsappGrupoJid || cli?.whatsappGrupoJid || '').trim();
    if (filtroRaw) {
      const bateJid = Boolean(filtroJid && jid === filtroJid);
      const bateNumero = Boolean(grupoFiltroNorm && normalizarCodigoCota(cota.grupo) === grupoFiltroNorm);
      const nomeGrupo = normalizarTextoConsorcio(cota.whatsappGrupoNome || cli?.whatsappGrupoNome || '');
      const nomeCli = normalizarTextoConsorcio(cli?.nome || '');
      const bateNome = Boolean(grupoFiltroTxt && (nomeGrupo.includes(grupoFiltroTxt) || nomeCli.includes(grupoFiltroTxt)));
      if (!bateJid && !bateNumero && !bateNome) continue;
    }
    if (jid.endsWith('@g.us')) {
      const atual = destinosMap.get(jid) || {
        nomeCliente: cli?.nome || cota.whatsappGrupoNome || cli?.whatsappGrupoNome || '',
        cotas: new Set<string>(),
        grupos: new Set<string>(),
      };
      if (!atual.nomeCliente && cli?.nome) atual.nomeCliente = cli.nome;
      if (cota.cota) atual.cotas.add(cota.cota);
      if (cota.grupo) atual.grupos.add(cota.grupo);
      destinosMap.set(jid, atual);
    }
  }

  if (!tipo) for (const cli of painel.clientes) {
    if (cli.status === 'inativo') continue;
    const jid = String(cli.whatsappGrupoJid || '').trim();
    if (!jid.endsWith('@g.us') || destinosMap.has(jid)) continue;
    if (filtroRaw) {
      const bateJid = Boolean(filtroJid && jid === filtroJid);
      const nomeGrupo = normalizarTextoConsorcio(cli.whatsappGrupoNome || '');
      const nomeCli = normalizarTextoConsorcio(cli.nome || '');
      const bateNome = Boolean(grupoFiltroTxt && (nomeGrupo.includes(grupoFiltroTxt) || nomeCli.includes(grupoFiltroTxt)));
      if (!bateJid && !bateNome) continue;
    }
    destinosMap.set(jid, {
      nomeCliente: cli.nome || cli.whatsappGrupoNome || '',
      cotas: new Set<string>(),
      grupos: new Set<string>(),
    });
  }

  return Array.from(destinosMap.entries());
}
