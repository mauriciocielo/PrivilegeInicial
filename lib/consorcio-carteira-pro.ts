import {
  formatarCpfCnpj,
  normalizarCodigoCota,
  type ClienteConsorcioItem,
  normalizarTextoConsorcio,
  somenteDigitos,
  type CotaConsorcioItem,
  type StatusCotaConsorcio,
  type TipoBemConsorcio,
} from './consorcio-utils';
import { parseValorBR } from './valor-br';

export function creditosParaCompletar(
  linhas: LinhaImportacaoCarteira[], cotas: CotaConsorcioItem[], clientes: ClienteConsorcioItem[],
) {
  const titulares = new Map(clientes.filter(c => c.proprio).map(c => [c.id, c]));
  const chave = (grupo: string, cota: string) => JSON.stringify([normalizarCodigoCota(grupo), normalizarCodigoCota(cota)]);
  const unicas = new Map<string, CotaConsorcioItem | null>();
  for (const ct of cotas) {
    if (!titulares.has(ct.clienteId)) continue;
    const k = chave(ct.grupo, ct.cota);
    unicas.set(k, unicas.has(k) ? null : ct);
  }
  const repetidas = new Set<string>();
  const vistos = new Set<string>();
  const itens = [];
  for (const linha of linhas) {
    if (!linha?.grupo || !linha.cota) continue;
    const k = chave(String(linha.grupo), String(linha.cota));
    if (vistos.has(k)) repetidas.add(k);
    vistos.add(k);
    const ct = unicas.get(k);
    if (!ct || ct.valorCarta !== 0 || ['cancelada','quitada'].includes(ct.status)) continue;
    const titular = titulares.get(ct.clienteId)!;
    const nome = normalizarTextoConsorcio(linha.clienteNome);
    if (!nome || nome !== normalizarTextoConsorcio(titular.nome)) continue;
    if (linha.cpfCnpj && titular.cpfCnpj && somenteDigitos(linha.cpfCnpj) !== somenteDigitos(titular.cpfCnpj)) continue;
    if (linha.administradora && ct.administradora && normalizarTextoConsorcio(linha.administradora) !== normalizarTextoConsorcio(ct.administradora)) continue;
    const valor = linha.valorCarta;
    if (!Number.isFinite(valor) || valor < 0.01 || valor >= 1e12 || Math.abs(valor - Number(valor.toFixed(2))) > 1e-6) continue;
    itens.push({ id: ct.id, cliente: ct.clienteId, grupo: ct.grupo, cota: ct.cota, valor });
  }
  return itens.filter(i => !repetidas.has(chave(i.grupo, i.cota)));
}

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
  /** Nome do grupo do WhatsApp do cliente, quando a planilha traz (vinculado pelo nome no painel). */
  grupoWhatsappNome?: string;
  /** JID do grupo já resolvido no painel (casado pelo nome com os grupos do WhatsApp conectado). */
  grupoWhatsappJid?: string;
  /** Linha da planilha (1 = cabeçalho), para o consultor achar o erro no Excel. */
  linhaPlanilha?: number;
  /** Alertas da linha: CPF inválido, telefone sem DDD etc. Não impedem a importação. */
  avisos?: string[];
}

const ALIASES_NOME_CLIENTE = ['cliente', 'nome', 'consorciado', 'titular', 'razao social', 'pagador'];

/** CPF (dígitos verificadores) ou CNPJ. */
export function documentoCpfCnpjValido(valor: string): boolean {
  const v = somenteDigitos(valor);
  const calc = (base: string, pesos: number[], mod10: boolean) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * pesos[i];
    if (mod10) {
      const r = (soma * 10) % 11;
      return r === 10 ? 0 : r;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  if (v.length === 11) {
    if (/^(\d)\1{10}$/.test(v)) return false;
    const d1 = calc(v.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2], true);
    const d2 = calc(v.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2], true);
    return d1 === Number(v[9]) && d2 === Number(v[10]);
  }
  if (v.length === 14) {
    if (/^(\d)\1{13}$/.test(v)) return false;
    const d1 = calc(v.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], false);
    const d2 = calc(v.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], false);
    return d1 === Number(v[12]) && d2 === Number(v[13]);
  }
  return false;
}

/**
 * O Excel guarda CPF como número e corta o zero da frente (060.749.539-10 vira 6074953910).
 * Repõe os zeros: 9-10 dígitos → CPF; 12-13 dígitos → CNPJ.
 */
export function corrigirDocumentoPlanilha(raw: string): string {
  let d = somenteDigitos(String(raw || '').replace(/[.,]0+$/, ''));
  if (d.length >= 9 && d.length <= 10) d = d.padStart(11, '0');
  else if (d.length >= 12 && d.length <= 13) d = d.padStart(14, '0');
  return d;
}

/** Telefone para WhatsApp: tira o 0 de operadora/DDD e o 55 repetido. Devolve só dígitos. */
export function normalizarTelefonePlanilha(raw: string): string {
  let d = somenteDigitos(String(raw || '').replace(/[.,]0+$/, ''));
  if (!d) return '';
  if (d.startsWith('0055')) d = d.slice(2);
  if (d.length >= 11 && d.length <= 12 && d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length >= 12 && d.startsWith('55')) return d;
  return d;
}

/**
 * Planilha exportada do sistema da administradora costuma ter título, filtros e linhas em branco
 * antes do cabeçalho. Acha a linha de cabeçalho (a que tem a coluna do nome do cliente) e devolve
 * as linhas seguintes como objetos { coluna: valor }, com o número da linha original.
 */
export function linhasDaMatrizPlanilha(matriz: any[][]): Array<Record<string, any>> {
  const linhas = Array.isArray(matriz) ? matriz : [];
  let idxCab = -1;
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const cels = (linhas[i] || []).map((c) => normalizarTextoConsorcio(String(c ?? '')));
    const temNome = cels.some((c) => ALIASES_NOME_CLIENTE.some((a) => c === a || c.startsWith(`${a} `)));
    const preenchidas = cels.filter(Boolean).length;
    if (temNome && preenchidas >= 2) {
      idxCab = i;
      break;
    }
  }
  if (idxCab < 0) return [];
  const cab = (linhas[idxCab] || []).map((c, i) => String(c ?? '').trim() || `coluna_${i + 1}`);
  const saida: Array<Record<string, any>> = [];
  for (let i = idxCab + 1; i < linhas.length; i++) {
    const row = linhas[i] || [];
    if (!row.some((c) => String(c ?? '').trim() !== '')) continue;
    const obj: Record<string, any> = { __linha: i + 1 };
    cab.forEach((h, j) => {
      obj[h] = row[j] ?? '';
    });
    saida.push(obj);
  }
  return saida;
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

/** Valor da célula sem passar por texto: número do Excel continua número (2450.5 não vira 24505). */
function pegarColunaBruta(rowNorm: Record<string, any>, aliases: string[], excluir?: RegExp): unknown {
  for (const a of aliases) {
    const v = rowNorm[a];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  const keys = Object.keys(rowNorm);
  for (const a of aliases) {
    const hit = keys.find((k) => k.includes(a) && !(excluir && excluir.test(k)));
    if (hit && rowNorm[hit] !== undefined && rowNorm[hit] !== null && String(rowNorm[hit]).trim() !== '') return rowNorm[hit];
  }
  return '';
}

/**
 * Dia do mês vindo da planilha: "15", 15, "15/01/2027", data do Excel (número de série) ou Date.
 */
export function diaDoMesPlanilha(raw: unknown, padrao: number): number {
  let dia = 0;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) dia = raw.getDate();
  else if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw >= 1 && raw <= 31) dia = Math.trunc(raw);
    else if (raw > 59) dia = new Date(Math.round((raw - 25569) * 86400000)).getUTCDate();
  } else {
    const t = String(raw ?? '').trim();
    const m = t.match(/^(\d{1,2})[/.-]\d{1,2}(?:[/.-]\d{2,4})?$/) || t.match(/(?:^|\D)(\d{1,2})(?:\D|$)/);
    if (m) dia = Number(m[1]);
  }
  return dia >= 1 && dia <= 31 ? dia : padrao;
}

function pegarColuna(rowNorm: Record<string, any>, aliases: string[], excluir?: RegExp): string {
  for (const a of aliases) {
    if (rowNorm[a] !== undefined && rowNorm[a] !== null && String(rowNorm[a]).trim() !== '') {
      return String(rowNorm[a]).trim();
    }
  }
  const keys = Object.keys(rowNorm);
  for (const a of aliases) {
    const hit = keys.find((k) => k.includes(a) && !(excluir && excluir.test(k)));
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

    const clienteNome = pegarColuna(
      rowNorm,
      ALIASES_NOME_CLIENTE,
      /grupo|vendedor|consultor|administradora|consorciadora|whats|banco|bem\b/
    ).replace(/\s+/g, ' ');
    if (!clienteNome || clienteNome.length < 2) continue;
    // Linha de total/rodapé do relatório da administradora
    if (/^(total|subtotal|soma|quantidade)\b/i.test(normalizarTextoConsorcio(clienteNome))) continue;

    const avisos: string[] = [];
    const cpfRaw = pegarColuna(rowNorm, ['cpf cnpj', 'cpf', 'cnpj', 'documento', 'doc']);
    const cpfDig = cpfRaw ? corrigirDocumentoPlanilha(cpfRaw) : '';
    const cpfCnpj = cpfDig ? formatarCpfCnpj(cpfDig) : '';
    if (!cpfDig) avisos.push('Sem CPF/CNPJ: o boleto só vai ser reconhecido pelo nome');
    else if (!documentoCpfCnpjValido(cpfDig)) avisos.push('CPF/CNPJ com dígito inválido, confira');
    const telefone = normalizarTelefonePlanilha(
      pegarColuna(rowNorm, ['whatsapp', 'telefone', 'celular', 'fone', 'tel'], /grupo/)
    );
    if (telefone && (telefone.length < 10 || telefone.length > 13)) avisos.push('Telefone sem DDD ou incompleto');
    const grupoWhatsappNome = pegarColuna(rowNorm, [
      'grupo whatsapp',
      'grupo do whatsapp',
      'grupo wa',
      'grupo zap',
      'nome do grupo',
    ]);
    const email = pegarColuna(rowNorm, ['email', 'e mail']).toLowerCase();
    const administradora =
      pegarColuna(rowNorm, ['consorciadora', 'administradora', 'banco', 'operadora']) ||
      administradoraPadrao;
    const tipoBem = normalizarTipoBemPlanilha(
      pegarColuna(rowNorm, ['tipo', 'segmento', 'bem', 'modalidade', 'categoria'])
    );
    const grupo = pegarColuna(rowNorm, ['grupo', 'grp'], /whats|\bwa\b|zap|nome do grupo/);
    const cota = pegarColuna(rowNorm, ['cota', 'numero cota', 'num cota']);
    const apelido = pegarColuna(rowNorm, ['apelido', 'objetivo', 'projeto', 'descricao']);
    const valorCarta = Math.max(
      0,
      parseValorBR(pegarColunaBruta(rowNorm, ['credito atualizado', 'valor do credito atualizado', 'valor da carta atualizado', 'valor carta', 'credito', 'carta', 'valor credito', 'valor bem'], /lance|parcela|saldo|taxa|percentual|numero|codigo/)) || 0
    );
    const valorParcela = Math.max(
      0,
      parseValorBR(
        pegarColunaBruta(rowNorm, ['parcela', 'valor parcela', 'mensalidade', 'prestacao'], /pagas|prazo|comissao|qtd|quant|total/)
      ) || 0
    );
    const diaVenc = diaDoMesPlanilha(pegarColunaBruta(rowNorm, ['dia vencimento', 'vencimento', 'venc']), 10);
    const diaAss = diaDoMesPlanilha(pegarColunaBruta(rowNorm, ['dia assembleia', 'assembleia']), 15);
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
      Math.min(20, parseValorBR(pegarColunaBruta(rowNorm, ['comissao', 'comissao pct', 'pct comissao'], /parcelas|recebimento/)) || 0)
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
      grupoWhatsappNome: grupoWhatsappNome || undefined,
      linhaPlanilha: Number(row.__linha) || undefined,
      avisos,
    });
  }

  return saida;
}

export function gerarCsvModeloCarteiraConsorcio(): string {
  const header =
    'Cliente;CPF_CNPJ;WhatsApp;Email;Consorciadora;Segmento;Grupo;Cota;Apelido;Valor_Carta;Parcela;Dia_Vencimento;Dia_Assembleia;Parcelas_Pagas;Prazo_Total;Status;Comissao_Pct;Grupo_WhatsApp';
  const exemplo1 =
    'João Carlos Silva;123.456.789-00;46999887766;joao@email.com;Ademicon;Imovel;1045;088;Apto Praia;400000,00;2450,00;15;20;6;180;Ativa;1,5;Consórcio João Silva';
  const exemplo2 =
    'João Carlos Silva;123.456.789-00;46999887766;joao@email.com;Ademicon;Imovel;1045;089;Alavancagem #2;400000,00;2450,00;15;20;2;180;Ativa;1,5;Consórcio João Silva';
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

export interface ItemComissaoCota {
  cotaId: string;
  clienteNome: string;
  vendedorNome: string;
  grupo: string;
  cota: string;
  valorCarta: number;
  pct: number;
  modalidadeLabel: string;
  totalParcelasComissao: number;
  parcelasComissaoPagas: number;
  parcelasClientePagas: number;
  aguardandoCarencia1a: boolean;
  comissaoTotal: number;
  comissaoRecebida: number;
  comissaoAReceber: number;
  proximaParcelaComissao: number;
}

export interface RelatorioComissoesConsorcio {
  comissaoTotalCarteira: number;
  comissaoRecebida: number;
  comissaoAReceber: number;
  previsaoMesAtual: number;
  riscoEstornoValor: number;
  cotasEmRiscoEstorno: number;
  rankingVendedores: ResumoComissaoVendedor[];
  itensPorCota: ItemComissaoCota[];
}

/**
 * Calcula comissões totais, recebidas, a receber, previsão do mês (para emissão de NFS-e),
 * risco de estorno (< 3 parcelas pagas ou em atraso) e ranking por vendedor.
 *
 * Regras suportadas via `comissaoParcelas`:
 * - `1`: À vista (100% liberada no 1º pagamento do cliente)
 * - `13`: Padrão Consórcio 13 meses (1º pagamento é carência; do 2º ao 13º libera 1/12 por pagamento)
 * - Outro N (2..24): Parcelada em N vezes a partir do 1º pagamento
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
  const itensPorCota: ItemComissaoCota[] = [];

  for (const ct of cotas) {
    if (ct.status === 'cancelada') continue;
    const pct = ct.comissaoPct && ct.comissaoPct > 0 ? ct.comissaoPct : comissaoPadraoPct;
    const configParcelas = Math.max(1, Math.trunc(Number(ct.comissaoParcelas || 1)));
    const ehRegra13 = configParcelas === 13;
    const totalParcelasComissao = ehRegra13 ? 12 : configParcelas;
    const valorTotalCom = Math.round(Number(ct.valorCarta || 0) * (pct / 100) * 100) / 100;

    const pagasEfetivas = Math.max(0, Math.trunc(Number(ct.parcelasPagas || 0)));
    const parcelasComPagas = ehRegra13
      ? Math.min(12, Math.max(0, pagasEfetivas - 1))
      : Math.min(totalParcelasComissao, pagasEfetivas);
    const aguardandoCarencia1a = ehRegra13 && pagasEfetivas === 0;

    const recebidaCota = Math.round((valorTotalCom * (parcelasComPagas / totalParcelasComissao)) * 100) / 100;
    const aReceberCota = Math.max(0, Math.round((valorTotalCom - recebidaCota) * 100) / 100);

    // Se ainda faltam parcelas de comissão e a cota está ativa/contemplada/lance, entra na previsão do mês
    // Na regra 13m, se o cliente ainda não pagou nem a 1ª parcela (carência), o próximo pagamento ainda não gera comissão.
    const parcelaMensalCom =
      aReceberCota > 0 && ct.status !== 'atrasada' && !aguardandoCarencia1a
        ? Math.min(aReceberCota, Math.round((valorTotalCom / totalParcelasComissao) * 100) / 100)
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

    itensPorCota.push({
      cotaId: ct.id,
      clienteNome: ct.clienteNome || 'Cliente',
      vendedorNome: vendNome,
      grupo: ct.grupo,
      cota: ct.cota,
      valorCarta: Number(ct.valorCarta || 0),
      pct,
      modalidadeLabel: ehRegra13
        ? '13m (12x após 1ª)'
        : configParcelas === 1
          ? 'À vista (1x)'
          : `${configParcelas}x diretas`,
      totalParcelasComissao,
      parcelasComissaoPagas: parcelasComPagas,
      parcelasClientePagas: pagasEfetivas,
      aguardandoCarencia1a,
      comissaoTotal: valorTotalCom,
      comissaoRecebida: recebidaCota,
      comissaoAReceber: aReceberCota,
      proximaParcelaComissao: parcelaMensalCom,
    });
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
    itensPorCota,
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

const PALAVRAS_GENERICAS_GRUPO = new Set([
  'consorcio', 'consorcios', 'grupo', 'cota', 'cotas', 'ademicon', 'cliente', 'clientes', 'imovel', 'veiculo',
  'de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'familia', 'atendimento', 'carta', 'cartas',
]);

function tokensNomeGrupo(v: string): string[] {
  return normalizarTextoConsorcio(v)
    .split(' ')
    .filter((t) => t.length >= 2 && !PALAVRAS_GENERICAS_GRUPO.has(t) && !/^\d+$/.test(t));
}

/**
 * Acha o grupo do WhatsApp de um cliente pelo nome.
 * - nomeGrupoPlanilha: nome do grupo escrito na planilha (casa exato ou quase exato);
 * - senão, o grupo cujo nome contém o nome e o sobrenome do cliente (ex.: "Consórcio Maria Souza").
 * Só devolve quando há UM candidato claro: na dúvida não vincula (boleto em grupo errado é pior que nenhum).
 */
export function sugerirGrupoWhatsappCliente(
  clienteNome: string,
  grupos: Array<{ jid: string; nome: string }>,
  nomeGrupoPlanilha = ''
): { jid: string; nome: string } | null {
  const lista = (grupos || []).filter((g) => g?.jid && g?.nome);
  if (lista.length === 0) return null;

  const alvo = normalizarTextoConsorcio(nomeGrupoPlanilha);
  if (alvo) {
    const exatos = lista.filter((g) => normalizarTextoConsorcio(g.nome) === alvo);
    if (exatos.length === 1) return exatos[0];
    const contem = lista.filter((g) => {
      const n = normalizarTextoConsorcio(g.nome);
      return n.includes(alvo) || (n.length >= 6 && alvo.includes(n));
    });
    if (contem.length === 1) return contem[0];
  }

  const tokensCliente = tokensNomeGrupo(clienteNome);
  if (tokensCliente.length === 0) return null;
  const primeiro = tokensCliente[0];
  const sobrenomes = tokensCliente.slice(1);
  const candidatos = lista.filter((g) => {
    const tg = new Set(tokensNomeGrupo(g.nome));
    if (!tg.has(primeiro)) return false;
    // Nome único no cliente ("Karen"): só aceita se o grupo também só tiver esse nome
    if (sobrenomes.length === 0) return tg.size === 1;
    return sobrenomes.some((s) => tg.has(s));
  });
  if (candidatos.length === 1) return candidatos[0];
  if (candidatos.length > 1) {
    // Desempata pelo grupo que tem mais partes do nome do cliente
    const pont = candidatos
      .map((g) => {
        const tg = new Set(tokensNomeGrupo(g.nome));
        return { g, n: tokensCliente.filter((t) => tg.has(t)).length };
      })
      .sort((a, b) => b.n - a.n);
    if (pont[0].n > pont[1].n) return pont[0].g;
  }
  return null;
}
