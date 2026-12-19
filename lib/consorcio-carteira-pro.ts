import {
  formatarCpfCnpj,
  normalizarTextoConsorcio,
  somenteDigitos,
  type CotaConsorcioItem,
  type StatusCotaConsorcio,
  type TipoBemConsorcio,
} from './consorcio-utils';
import { parseValorBR } from './valor-br';

export interface LinhaImportacaoCarteira {
  clienteNome: string;
  cpfCnpj: string;
  telefone: string;
  email: string;
  administradora: string;
  tipoBem: TipoBemConsorcio;
  grupo: string;
  cota: string;
  apelido: string;
  valorCarta: number;
  valorParcela: number;
  diaVencimento: number;
  diaAssembleia: number;
  parcelasPagas: number;
  prazoTotal: number;
  status: StatusCotaConsorcio;
  comissaoPct: number;
  comissaoParcelas: number;
}

function normalizarTipoBemPlanilha(raw: string): TipoBemConsorcio {
  const t = normalizarTextoConsorcio(raw);
  if (/veic|carro|auto|moto/.test(t)) return 'veiculo';
  if (/pesad|caminh|frota|carreta|onibus/.test(t)) return 'pesados';
  if (/agro|trator|maquin|colheit|rural/.test(t)) return 'agro';
  if (/serv|cirurg|viag|fest|solar/.test(t)) return 'servicos';
  if (/imov|casa|apto|apart|terren|lote|obra/.test(t)) return 'imovel';
  return 'imovel';
}

function normalizarStatusPlanilha(raw: string): StatusCotaConsorcio {
  const t = normalizarTextoConsorcio(raw);
  if (/contemp/.test(t)) return 'contemplada';
  if (/lance/.test(t)) return 'lance_ofertado';
  if (/atras|inadimp/.test(t)) return 'atrasada';
  if (/quit/.test(t)) return 'quitada';
  if (/cancel|exclui|desist/.test(t)) return 'cancelada';
  return 'ativa';
}

function pegarColuna(rowNorm: Record<string, any>, aliases: string[]): string {
  for (const a of aliases) {
    if (rowNorm[a] !== undefined && rowNorm[a] !== null && String(rowNorm[a]).trim() !== '') {
      return String(rowNorm[a]).trim();
    }
  }
  const keys = Object.keys(rowNorm);
  for (const a of aliases) {
    const hit = keys.find((k) => k.includes(a));
    if (hit && rowNorm[hit] !== undefined && rowNorm[hit] !== null && String(rowNorm[hit]).trim() !== '') {
      return String(rowNorm[hit]).trim();
    }
  }
  return '';
}

/**
 * Converte linhas lidas de Excel (.xlsx/.xls) ou CSV em registros estruturados de Cliente + Cota.
 */
export function parsearPlanilhaCarteiraConsorcio(
  linhas: Array<Record<string, any>>,
  administradoraPadrao = ''
): LinhaImportacaoCarteira[] {
  const saida: LinhaImportacaoCarteira[] = [];

  for (const row of Array.isArray(linhas) ? linhas : []) {
    if (!row || typeof row !== 'object') continue;
    const rowNorm: Record<string, any> = {};
    for (const [k, v] of Object.entries(row)) {
      rowNorm[normalizarTextoConsorcio(k)] = v;
    }

    const clienteNome = pegarColuna(rowNorm, [
      'cliente',
      'nome',
      'consorciado',
      'titular',
      'razao social',
      'pagador',
    ]);
    if (!clienteNome || clienteNome.length < 2) continue;

    const cpfRaw = pegarColuna(rowNorm, ['cpf cnpj', 'cpf', 'cnpj', 'documento', 'doc']);
    const cpfCnpj = cpfRaw ? formatarCpfCnpj(cpfRaw) : '';
    const telefone = somenteDigitos(pegarColuna(rowNorm, ['whatsapp', 'telefone', 'celular', 'fone', 'tel']));
    const email = pegarColuna(rowNorm, ['email', 'e mail']).toLowerCase();
    const administradora =
      pegarColuna(rowNorm, ['consorciadora', 'administradora', 'banco', 'operadora']) ||
      administradoraPadrao;
    const tipoBem = normalizarTipoBemPlanilha(
      pegarColuna(rowNorm, ['tipo', 'segmento', 'bem', 'modalidade', 'categoria'])
    );
    const grupo = pegarColuna(rowNorm, ['grupo', 'grp']);
    const cota = pegarColuna(rowNorm, ['cota', 'numero cota', 'num cota']);
    const apelido = pegarColuna(rowNorm, ['apelido', 'objetivo', 'projeto', 'descricao']);
    const valorCarta = Math.max(
      0,
      parseValorBR(pegarColuna(rowNorm, ['valor carta', 'credito', 'carta', 'valor credito', 'valor bem'])) || 0
    );
    const valorParcela = Math.max(
      0,
      parseValorBR(pegarColuna(rowNorm, ['parcela', 'valor parcela', 'mensalidade', 'prestacao'])) || 0
    );
    const diaVenc = Math.min(
      31,
      Math.max(1, Math.trunc(Number(somenteDigitos(pegarColuna(rowNorm, ['dia vencimento', 'vencimento', 'venc']))) || 10))
    );
    const diaAss = Math.min(
      31,
      Math.max(1, Math.trunc(Number(somenteDigitos(pegarColuna(rowNorm, ['dia assembleia', 'assembleia', 'ass']))) || 15))
    );
    const parcelasPagas = Math.max(
      0,
      Math.trunc(Number(somenteDigitos(pegarColuna(rowNorm, ['parcelas pagas', 'pagas', 'qtd pagas']))) || 0)
    );
    const prazoTotal = Math.max(
      1,
      Math.trunc(Number(somenteDigitos(pegarColuna(rowNorm, ['prazo', 'prazo total', 'meses', 'parcelas']))) || 180)
    );
    const status = normalizarStatusPlanilha(pegarColuna(rowNorm, ['status', 'situacao']));
    const comissaoPct = Math.max(
      0,
      Math.min(20, parseValorBR(pegarColuna(rowNorm, ['comissao', 'comissao pct', 'pct comissao'])) || 0)
    );
    const comissaoParcelas = Math.max(
      1,
      Math.min(24, Math.trunc(Number(somenteDigitos(pegarColuna(rowNorm, ['parcelas comissao', 'recebimento comissao']))) || 1))
    );

    saida.push({
      clienteNome,
      cpfCnpj,
      telefone,
      email,
      administradora,
      tipoBem,
      grupo,
      cota,
      apelido,
      valorCarta,
      valorParcela,
      diaVencimento: diaVenc,
      diaAssembleia: diaAss,
      parcelasPagas,
      prazoTotal,
      status,
      comissaoPct,
      comissaoParcelas,
    });
  }

  return saida;
}

export function gerarCsvModeloCarteiraConsorcio(): string {
  const header =
    'Cliente;CPF_CNPJ;WhatsApp;Email;Consorciadora;Segmento;Grupo;Cota;Apelido;Valor_Carta;Parcela;Dia_Vencimento;Dia_Assembleia;Parcelas_Pagas;Prazo_Total;Status;Comissao_Pct';
  const exemplo1 =
    'João Carlos Silva;123.456.789-00;46999887766;joao@email.com;Ademicon;Imovel;1045;088;Apto Praia;400000,00;2450,00;15;20;6;180;Ativa;1,5';
  const exemplo2 =
    'João Carlos Silva;123.456.789-00;46999887766;joao@email.com;Ademicon;Imovel;1045;089;Alavancagem #2;400000,00;2450,00;15;20;2;180;Ativa;1,5';
  return `${header}\n${exemplo1}\n${exemplo2}\n`;
}

export interface ResumoComissaoVendedor {
  vendedorNome: string;
  qtdCotas: number;
  volumeCartas: number;
  comissaoTotal: number;
  comissaoMesAtual: number;
  comissaoRecebida: number;
}

export interface RelatorioComissoesConsorcio {
  comissaoTotalCarteira: number;
  comissaoRecebida: number;
  comissaoAReceber: number;
  previsaoMesAtual: number;
  riscoEstornoValor: number;
  cotasEmRiscoEstorno: number;
  rankingVendedores: ResumoComissaoVendedor[];
}

/**
 * Calcula comissões totais, recebidas, a receber, previsão do mês (para emissão de NFS-e),
 * risco de estorno (< 3 parcelas pagas ou em atraso) e ranking por vendedor.
 */
export function calcularComissoesCarteiraConsorcio(
  cotas: CotaConsorcioItem[],
  comissaoPadraoPct = 1.5
): RelatorioComissoesConsorcio {
  let comissaoTotalCarteira = 0;
  let comissaoRecebida = 0;
  let comissaoAReceber = 0;
  let previsaoMesAtual = 0;
  let riscoEstornoValor = 0;
  let cotasEmRiscoEstorno = 0;

  const porVendedor = new Map<string, ResumoComissaoVendedor>();

  for (const ct of cotas) {
    if (ct.status === 'cancelada') continue;
    const pct = ct.comissaoPct && ct.comissaoPct > 0 ? ct.comissaoPct : comissaoPadraoPct;
    const parcelasCom = Math.max(1, Math.trunc(Number(ct.comissaoParcelas || 1)));
    const valorTotalCom = Math.round(Number(ct.valorCarta || 0) * (pct / 100) * 100) / 100;

    const pagasEfetivas = Math.max(0, Math.trunc(Number(ct.parcelasPagas || 0)));
    const parcelasComPagas = Math.min(parcelasCom, pagasEfetivas);
    const recebidaCota = Math.round((valorTotalCom * (parcelasComPagas / parcelasCom)) * 100) / 100;
    const aReceberCota = Math.max(0, Math.round((valorTotalCom - recebidaCota) * 100) / 100);

    // Se ainda faltam parcelas de comissão e a cota está ativa/contemplada/lance, entra na previsão do mês
    const parcelaMensalCom =
      aReceberCota > 0 && ct.status !== 'atrasada'
        ? Math.min(aReceberCota, Math.round((valorTotalCom / parcelasCom) * 100) / 100)
        : 0;

    // Risco de estorno típico de consórcio: cota em atraso ou com menos de 3 parcelas pagas
    if (ct.status === 'atrasada' || pagasEfetivas < 3) {
      riscoEstornoValor += valorTotalCom;
      cotasEmRiscoEstorno++;
    }

    comissaoTotalCarteira += valorTotalCom;
    comissaoRecebida += recebidaCota;
    comissaoAReceber += aReceberCota;
    previsaoMesAtual += parcelaMensalCom;

    const vendNome = (ct.vendedorNome || 'Consultor Principal').trim();
    const atual = porVendedor.get(vendNome) || {
      vendedorNome: vendNome,
      qtdCotas: 0,
      volumeCartas: 0,
      comissaoTotal: 0,
      comissaoMesAtual: 0,
      comissaoRecebida: 0,
    };
    atual.qtdCotas += 1;
    atual.volumeCartas += Number(ct.valorCarta || 0);
    atual.comissaoTotal = Math.round((atual.comissaoTotal + valorTotalCom) * 100) / 100;
    atual.comissaoMesAtual = Math.round((atual.comissaoMesAtual + parcelaMensalCom) * 100) / 100;
    atual.comissaoRecebida = Math.round((atual.comissaoRecebida + recebidaCota) * 100) / 100;
    porVendedor.set(vendNome, atual);
  }

  const rankingVendedores = Array.from(porVendedor.values()).sort(
    (a, b) => b.volumeCartas - a.volumeCartas
  );

  return {
    comissaoTotalCarteira: Math.round(comissaoTotalCarteira * 100) / 100,
    comissaoRecebida: Math.round(comissaoRecebida * 100) / 100,
    comissaoAReceber: Math.round(comissaoAReceber * 100) / 100,
    previsaoMesAtual: Math.round(previsaoMesAtual * 100) / 100,
    riscoEstornoValor: Math.round(riscoEstornoValor * 100) / 100,
    cotasEmRiscoEstorno,
    rankingVendedores,
  };
}

export interface ResultadoComprovanteConsorcio {
  ehComprovante: boolean;
  /** parcela: pagamento do boleto do mês · lance: comprovante/protocolo de oferta de lance */
  tipo: 'parcela' | 'lance' | '';
  valorDetectado: number;
  grupoDetectado: string;
  cotaDetectada: string;
  /** Só para lance: percentual ofertado (ex.: 25 para 25%) e modalidade */
  percentualLance?: number;
  modalidadeLance?: 'livre' | 'embutido' | 'fixo' | 'fgts' | '';
}

/**
 * Detecta se a mensagem do cliente no grupo/privado do WhatsApp é um comprovante de pagamento
 * de parcela do consórcio (texto, legenda de imagem/PDF ou OCR).
 */
export function detectarComprovantePagamentoConsorcio(
  texto: string
): ResultadoComprovanteConsorcio {
  const t = normalizarTextoConsorcio(texto);
  const nada: ResultadoComprovanteConsorcio = { ehComprovante: false, tipo: '', valorDetectado: 0, grupoDetectado: '', cotaDetectada: '' };
  if (!t || t.length < 4) return nada;

  const sinaisFortes =
    /\b(comprovante|pagamento realizado|pagamento efetuado|pix enviado|transferencia realizada|autenticacao bancaria|paguei o boleto|boleto pago|parcela paga|segue o comprovante|segue comprovante|ja paguei|acabei de pagar)\b/.test(
      t
    );
  // Lance: protocolo/comprovante de oferta de lance (da administradora ou do app), ou o cliente avisando que ofertou
  const sinalLance =
    /\b(oferta de lance|lance (?:registrado|ofertado|efetuado|confirmado|enviado|cadastrado|realizado)|registro (?:de|do) lance|protocolo (?:de|do) lance|(?:ofertei|dei|fiz|registrei|mandei) (?:o |um |meu )?lance)\b/.test(t) ||
    (sinaisFortes && /\blances?\b/.test(t));
  // "quero dar um lance", "como faço o lance?" são perguntas, não comprovante
  const perguntaLance = /\b(quero|queria|posso|como|quanto|qual|vale a pena|devo)\b/.test(t) && !sinaisFortes && !sinalLance;
  const pedidoBoleto = /\b(manda|envia|preciso|quero|cad[eê]|2a via|segunda via)\b/.test(t) && !sinaisFortes && !sinalLance;

  if ((!sinaisFortes && !sinalLance) || pedidoBoleto || perguntaLance) return nada;

  const mGrupoL = t.match(/\bgrupo\s*([a-z]*\d[a-z0-9]*)/);
  const mCotaL = t.match(/\bcota\s*([a-z]*\d[a-z0-9]*)/);
  if (sinalLance) {
    const mPct = String(texto || '').match(/(\d{1,2}(?:[.,]\d{1,4})?)\s*%/);
    const mValL = String(texto || '').match(/r\$\s*([\d.]+,\d{2})/i);
    const modalidadeLance: ResultadoComprovanteConsorcio['modalidadeLance'] = /\bembutido\b/.test(t)
      ? 'embutido'
      : /\bfgts\b/.test(t)
        ? 'fgts'
        : /\bfixo\b/.test(t)
          ? 'fixo'
          : /\blivre\b/.test(t)
            ? 'livre'
            : '';
    return {
      ehComprovante: true,
      tipo: 'lance',
      valorDetectado: mValL ? parseValorBR(mValL[1]) || 0 : 0,
      grupoDetectado: mGrupoL ? mGrupoL[1] : '',
      cotaDetectada: mCotaL ? mCotaL[1] : '',
      percentualLance: mPct ? Number(mPct[1].replace(',', '.')) : 0,
      modalidadeLance,
    };
  }

  let valorDetectado = 0;
  const mVal = String(texto || '').match(/r\$\s*([\d.]+,\d{2})|valor[:\s]*([\d.]+,\d{2})/i);
  if (mVal) {
    valorDetectado = parseValorBR(mVal[1] || mVal[2]) || 0;
  }

  return {
    ehComprovante: true,
    tipo: 'parcela',
    valorDetectado,
    grupoDetectado: mGrupoL ? mGrupoL[1] : '',
    cotaDetectada: mCotaL ? mCotaL[1] : '',
  };
}
