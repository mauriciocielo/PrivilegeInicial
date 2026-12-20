// ============================================================
// FATURA DO CARTÃO — leitura por IA (painel web e WhatsApp)
// ============================================================
// O painel envia o texto já extraído do PDF pelo navegador. No WhatsApp chega o arquivo
// (PDF ou foto): aqui o texto é extraído no servidor (pdfjs) ou lido da foto (visão da Groq).

import { generateText, stripJsonFences } from './ai-provider';
import { avaliarDespesaDedutivelIrpf } from './financas-pessoais-irpf';
import { parseTextoExtratoPdfPf } from './financas-pessoais-wealth';

export const CATEGORIAS_VALIDAS_FATURA = [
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
  'Outros',
];

export const REGEX_ASSINATURAS_FATURA =
  /(netflix|spotify|disney|hbo|max\.com|prime\s*video|amazon\s*prime|apple\.com|icloud|google\s*one|youtube|chatgpt|openai|claude|canva|adobe|microsoft|office\s*365|gympass|wellhub|smart\s*fit|academia|globoplay|deezer|paramount|uber\s*one|ifood\s*club|meli\+|mercado\s*livre|tim\s|vivo\s|claro\s|seguro|assinatura)/i;

export function diffDiasFatura(d1: string, d2: string): number {
  const t1 = Date.parse(`${d1}T12:00:00Z`);
  const t2 = Date.parse(`${d2}T12:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 999;
  return Math.abs(Math.round((t1 - t2) / (24 * 60 * 60 * 1000)));
}

export function classificarCategoriaFatura(desc: string): string {
  const t = desc.toLowerCase();
  if (/(\bjuros\b|cobran[cç]a\s+de\s+juros|\biof\b|encargos|multa\s+por\s+atraso|\bmora\b|cheque\s+especial|rotativo|tarifa\s+banc[aá]ria)/i.test(t)) return 'Juros';
  if (/(financiamento\s+habitacional|habita[cç][aã]o|casa\s+pr[oó]pria|presta[cç][aã]o\s+imobili[aá]ria|hipoteca)/i.test(t)) return 'Moradia';
  if (/(parcelamento\s+(?:de\s+|do\s+)?cart[aã]o|fatura\s+(?:de\s+|do\s+)?cart[aã]o|cart[aã]o\s+caixa)/i.test(t)) return 'Cartão de Crédito';
  if (/(mercado|supermercado|a[cç]ougue|padaria|restaurante|ifood|lanche|pizza|caf[eé]|bar\b)/i.test(t)) return 'Alimentação';
  if (/(posto|combust[ií]vel|gasolina|uber|99\s*(?:\*|app|pop|t[aá]xi)|cabify|estacionamento|ped[aá]gio)/i.test(t)) return 'Transporte';
  if (/(farm[aá]cia|drogaria|drogasil|m[eé]dic|dentista|cl[ií]nica|hospital|unimed|laborat[oó]rio)/i.test(t)) return 'Saúde';
  if (/(escola|col[eé]gio|faculdade|curso|udemy|alura)/i.test(t)) return 'Educação';
  if (
    /(internet|fibra|banda\s*larga|telecom|provedor|telefonia|celular|beltraonet|unifique|algar|claro\b|vivo\b|tim\b|oi\b|sky\b|energia|copel|celesc|cemig|enel|\bluz\b|[aá]gua|sanepar|sabesp|condom[ií]nio|aluguel|\bg[aá]s\b|iptu)/i.test(
      t
    )
  ) {
    return 'Contas Fixas';
  }
  if (REGEX_ASSINATURAS_FATURA.test(t) || /(cinema|hotel|viagem|ingresso)/i.test(t)) return 'Lazer';
  return 'Compras';
}

export interface ItemFaturaBruto {
  data: string;
  descricao: string;
  valor: number;
  parcela?: string;
  categoria?: string;
  pareceAssinatura?: boolean;
  dedutivelIrpf?: boolean;
}

async function extrairFaturaPdfComIA(textoPdf: string): Promise<ItemFaturaBruto[]> {
  const limpo = (textoPdf || '').trim();
  if (limpo.length < 20) return [];

  const anoAtual = new Date().getFullYear();
  const trecho = limpo.slice(0, 26000);
  const prompt = `Você é um auditor de faturas de cartão de crédito brasileiras (PDF convertido em texto: Nubank, Itaú, Inter, Sicoob, Bradesco, Santander, C6, BB, XP, BTG).
Extraia TODAS as compras, parcelas e assinaturas cobradas nesta fatura.
REGRAS:
- IGNORE "Pagamento recebido", "Pagamento da fatura anterior", "Saldo anterior", "Total da fatura", "Limite disponível", "Encargos/resumo geral".
- Se a data na linha for apenas DD/MM ou "12 NOV", converta para YYYY-MM-DD usando o ano da fatura (ou ${anoAtual}).
- Se o documento trouxer "Vencimento" e "Data do Documento" / "Data de Emissão", NUNCA use a "Data do Documento" como se fosse o vencimento.
- valor deve ser número positivo (ex: 49.9).
- parcela: se houver indicação como "02/10" ou "Parcela 3/6", preencha "2/10"; senão "".
- categoria deve ser uma destas: ${CATEGORIAS_VALIDAS_FATURA.join(', ')}. Provedores de internet, telecom, fibra, energia, água, gás e condomínio são "Contas Fixas" (NUNCA "Lazer").
- pareceAssinatura: true se for assinatura recorrente mensal (Netflix, Spotify, Apple/iCloud, Google, Amazon Prime, ChatGPT, Academia, Telefonia, Seguro, etc.).
- dedutivelIrpf: true apenas para médico/dentista/clínica/hospital/laboratório/plano de saúde ou escola/faculdade (farmácia NÃO).
- Responda APENAS JSON válido:
{"itens":[{"data":"2026-11-10","descricao":"NETFLIX.COM","valor":55.9,"parcela":"","categoria":"Lazer","pareceAssinatura":true,"dedutivelIrpf":false}]}

Texto da fatura em PDF:
${trecho}`;

  try {
    const ai = await generateText({
      system: 'Responda estritamente em JSON válido.',
      prompt,
      jsonMode: true,
      temperature: 0.05,
      maxTokens: 3500,
      timeoutMs: 24000,
    });
    if (!ai.text) return [];
    const parsed = JSON.parse(stripJsonFences(ai.text));
    const arr = Array.isArray(parsed?.itens) ? parsed.itens : [];
    const out: ItemFaturaBruto[] = [];
    for (const it of arr) {
      const dataStr = String(it?.data || '').trim();
      const val = Math.round(Math.abs(Number(it?.valor || 0)) * 100) / 100;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dataStr) || !Number.isFinite(val) || val <= 0) continue;
      const desc = String(it?.descricao || 'Compra no cartão').trim().slice(0, 120);
      const catRegra = classificarCategoriaFatura(desc);
      const catIa = CATEGORIAS_VALIDAS_FATURA.includes(String(it?.categoria)) ? String(it.categoria) : '';
      const cat =
        catRegra !== 'Compras' && (!catIa || catIa === 'Lazer' || catIa === 'Compras' || catIa === 'Outros')
          ? catRegra
          : catIa || catRegra;
      out.push({
        data: dataStr,
        descricao: desc,
        valor: val,
        parcela: String(it?.parcela || '').trim().slice(0, 16),
        categoria: cat,
        pareceAssinatura: Boolean(it?.pareceAssinatura) || REGEX_ASSINATURAS_FATURA.test(desc),
        // Mesma regra do resto do Léo (ex.: farmácia é Saúde, mas não deduz no IRPF)
        dedutivelIrpf: avaliarDespesaDedutivelIrpf(desc, cat).dedutivel,
      });
    }
    return out;
  } catch (err) {
    console.warn('Extração IA de fatura PDF falhou (usando fallback):', err);
    return [];
  }
}

/**
 * Vencimento da fatura no texto do PDF ("Vencimento: 10/12/2026", "Data de vencimento 10/12/2026",
 * "Vence em 10/12/2026"). '' se não achar.
 */
export function extrairVencimentoFatura(texto: string): string {
  const t = String(texto || '');
  const m = t.match(
    /(?:data\s+(?:de\s+|do\s+)?vencimento|vencimento(?:\s+da\s+fatura)?|vence\s+em|pagar\s+at[eé])\s*[:\-]?\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})/i
  );
  if (!m) return '';
  const dd = Number(m[1]);
  const mm = Number(m[2]);
  const yyyy = Number(m[3].length === 2 ? `20${m[3]}` : m[3]);
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12 || yyyy < 2020 || yyyy > 2040) return '';
  return `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/**
 * Data em que a compra entra no controle: o vencimento da fatura (é quando o dinheiro sai), como nos apps
 * de finanças. Sem vencimento, fica a data da compra. Caso Maurício (10/12/2026): a fatura que vence em
 * dezembro entrou com as datas das compras (30/10 a 11/11) e "não apareceu" no mês.
 */
export function dataLancamentoItemFatura(dataCompra: string, vencimentoFatura: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(vencimentoFatura || '') ? vencimentoFatura : dataCompra;
}

/** Descrição com cartão e data da compra original quando o lançamento vai para o vencimento. */
export function descricaoItemFatura(p: {
  descricao: string;
  parcela?: string;
  cartaoNome?: string;
  dataCompra: string;
  vencimentoFatura: string;
}): string {
  const compra =
    p.vencimentoFatura && p.dataCompra && p.dataCompra !== p.vencimentoFatura
      ? ` (compra ${p.dataCompra.slice(8, 10)}/${p.dataCompra.slice(5, 7)})`
      : '';
  return `${p.descricao}${p.parcela ? ` (${p.parcela})` : ''}${compra}${p.cartaoNome ? ` · ${p.cartaoNome}` : ''}`.slice(0, 140);
}

/** Itens da fatura a partir do texto (IA; se falhar, leitor de extrato por linhas). */
export async function extrairItensFatura(texto: string): Promise<ItemFaturaBruto[]> {
  const brutos = await extrairFaturaPdfComIA(texto);
  if (brutos.length > 0) return brutos;
  return parseTextoExtratoPdfPf(texto)
    .filter((t) => t.tipo === 'despesa')
    .map((t) => {
      const categoria = classificarCategoriaFatura(t.descricao);
      return {
        data: t.data,
        descricao: t.descricao,
        valor: t.valor,
        parcela: '',
        categoria,
        pareceAssinatura: REGEX_ASSINATURAS_FATURA.test(t.descricao),
        dedutivelIrpf: avaliarDespesaDedutivelIrpf(t.descricao, categoria).dedutivel,
      };
    });
}

/** Converte imagens embutidas de páginas de PDF escaneado/imagem em data URLs JPEG no servidor (sem canvas nativo). */
export async function extrairImagensPdfServidor(dataUrl: string, maxPages = 3): Promise<string[]> {
  try {
    const b64 = dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : dataUrl;
    const data = new Uint8Array(Buffer.from(b64, 'base64'));
    const pdfjs: any = await import(/* webpackIgnore: true */ 'pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
    const { Jimp } = await import('jimp');

    const imagens: string[] = [];
    const totalPaginas = Math.min(doc.numPages, maxPages);

    for (let p = 1; p <= totalPaginas; p++) {
      const pagina = await doc.getPage(p);
      const ops = await pagina.getOperatorList();
      const candidatos: Array<{ width: number; height: number; kind: number; data: Uint8Array | Uint8ClampedArray }> = [];

      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        if (fn !== pdfjs.OPS.paintImageXObject && fn !== pdfjs.OPS.paintInlineImageXObject) continue;
        const arg = ops.argsArray[i]?.[0];
        let imgObj: any = null;
        if (fn === pdfjs.OPS.paintInlineImageXObject && arg && typeof arg === 'object') {
          imgObj = arg;
        } else if (typeof arg === 'string') {
          imgObj = await new Promise((resolve) => {
            const timer = setTimeout(() => resolve(null), 2000);
            try {
              pagina.objs.get(arg, (res: any) => {
                clearTimeout(timer);
                resolve(res);
              });
            } catch {
              clearTimeout(timer);
              resolve(null);
            }
          });
        }
        if (imgObj?.width >= 200 && imgObj?.height >= 200 && imgObj?.data?.length) {
          candidatos.push(imgObj);
        }
      }

      if (candidatos.length === 0) continue;
      candidatos.sort((a, b) => b.width * b.height - a.width * a.height);
      const img = candidatos[0];
      const { width, height, kind, data: raw } = img;
      const rgba = Buffer.alloc(width * height * 4);

      if (kind === 3 && raw.length >= width * height * 4) {
        Buffer.from(raw.buffer, raw.byteOffset, width * height * 4).copy(rgba);
      } else if (kind === 2 && raw.length >= width * height * 3) {
        for (let s = 0, d = 0; d < rgba.length && s + 2 < raw.length; s += 3, d += 4) {
          rgba[d] = raw[s];
          rgba[d + 1] = raw[s + 1];
          rgba[d + 2] = raw[s + 2];
          rgba[d + 3] = 255;
        }
      } else if (raw.length >= width * height) {
        for (let s = 0, d = 0; s < width * height && d < rgba.length; s++, d += 4) {
          const v = raw[s];
          rgba[d] = v;
          rgba[d + 1] = v;
          rgba[d + 2] = v;
          rgba[d + 3] = 255;
        }
      } else {
        const rowBytes = Math.ceil(width / 8);
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const byte = raw[y * rowBytes + (x >> 3)] || 0;
            const v = byte & (0x80 >> (x & 7)) ? 255 : 0;
            const d = (y * width + x) * 4;
            rgba[d] = v;
            rgba[d + 1] = v;
            rgba[d + 2] = v;
            rgba[d + 3] = 255;
          }
        }
      }

      const jimg = new Jimp({ data: rgba, width, height });
      if (width > 1400) jimg.resize({ w: 1400 });
      const jpegBuf = await jimg.getBuffer('image/jpeg', { quality: 82 });
      imagens.push(`data:image/jpeg;base64,${jpegBuf.toString('base64')}`);
    }

    return imagens;
  } catch (err) {
    console.warn('[PDF Imagem] Falha ao extrair imagem do PDF:', err);
    return [];
  }
}

function extrairTextoPdfPuroZlib(buf: Buffer): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const zlib = require('zlib') as typeof import('zlib');
    const pdfStr = buf.toString('binary');
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match: RegExpExecArray | null;
    let allText = '';
    while ((match = streamRegex.exec(pdfStr)) !== null) {
      try {
        allText += '\n' + zlib.inflateSync(Buffer.from(match[1], 'binary')).toString('latin1');
      } catch {
        // stream não comprimido com deflate
      }
    }
    const out: string[] = [];
    const tjRegex = /\(([^()]*)\)\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = tjRegex.exec(allText)) !== null) {
      const t = m[1].replace(/\\\(/g, '(').replace(/\\\)/g, ')').replace(/\\\\/g, '\\').trim();
      if (t) out.push(t);
    }
    return out.join('\n').trim();
  } catch {
    return '';
  }
}

/** Texto de um PDF recebido como data URL (base64), extraído no servidor. Faz fallback para Vision quando o PDF for imagem escaneada. */
export async function extrairTextoPdfServidor(dataUrl: string, opcoes?: { semVision?: boolean }): Promise<string> {
  const b64 = dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : dataUrl;
  const buf = Buffer.from(b64, 'base64');
  let texto = '';
  try {
    const data = new Uint8Array(buf);
    const pdfjs: any = await import(/* webpackIgnore: true */ 'pdfjs-dist/legacy/build/pdf.mjs');
    if (pdfjs?.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) {
      const path = await import('path');
      const { pathToFileURL } = await import('url');
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
        path.join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
      ).href;
    }
    const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false, disableWorker: true }).promise;
    const paginas: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const pagina = await doc.getPage(i);
      const conteudo = await pagina.getTextContent();
      // Agrupa por linha (coordenada y) para manter "data descrição valor" juntos
      const linhas = new Map<number, string[]>();
      for (const item of conteudo.items as any[]) {
        const y = Math.round(Number(item?.transform?.[5] || 0));
        if (!linhas.has(y)) linhas.set(y, []);
        linhas.get(y)!.push(String(item?.str || ''));
      }
      paginas.push(
        Array.from(linhas.entries())
          .sort((a, b) => b[0] - a[0])
          .map(([, partes]) => partes.join(' ').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join('\n')
      );
    }
    texto = paginas.join('\n').trim();
  } catch (err) {
    console.warn('[Fatura] Falha ao extrair texto com pdfjs, tentando fallback zlib:', err);
  }

  if (texto.length < 20) {
    const textoZlib = extrairTextoPdfPuroZlib(buf);
    if (textoZlib.length > texto.length) texto = textoZlib;
  }

  if (texto.length >= 20 || opcoes?.semVision) return texto;

  try {
    // PDF sem texto selecionável (imagem escaneada / print de app bancário): extrai imagem e lê com Vision AI
    const imagens = await extrairImagensPdfServidor(dataUrl, 3);
    if (imagens.length === 0) return texto;
    const { lerImagemComVision } = await import('./whatsapp-premium-plus');
    const ocrPaginas: string[] = [];
    for (const imgUrl of imagens) {
      const ocr = await lerImagemComVision({
        mediaUrl: imgUrl,
        instrucao:
          'Este é um documento financeiro em PDF (extrato bancário, fatura, boleto ou comprovante). Transcreva TODO o texto visível exatamente como aparece, linha por linha, mantendo datas, descrições, valores, vencimentos e códigos numéricos. Somente o texto, sem comentários.',
        maxTokens: 2500,
        timeoutMs: 28000,
      });
      if (ocr) ocrPaginas.push(ocr);
    }
    return ocrPaginas.join('\n').trim() || texto;
  } catch (err) {
    console.warn('[Fatura] Falha no fallback Vision do PDF:', err);
    return texto;
  }
}

/** Transcreve as linhas de uma foto de fatura com a visão da Groq. '' se não conseguir. */
export async function transcreverFotoFatura(dataUrl: string): Promise<string> {
  const groqKey = (process.env.GROQ_API_KEY || process.env.GROQ_KEY || '').trim();
  if (!groqKey) return '';
  const { lerImagemComGroq } = await import('./whatsapp-premium-plus');
  const texto = await lerImagemComGroq({
    groqKey,
    mediaUrl: dataUrl,
    instrucao:
      'Esta é uma fatura de cartão de crédito. Transcreva TODAS as linhas de compras (data, descrição, parcela se houver, valor), uma por linha, e o mês/ano da fatura. Somente o texto, sem comentários.',
    maxTokens: 2500,
    timeoutMs: 30000,
  });
  return texto || '';
}
