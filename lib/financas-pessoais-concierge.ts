// ============================================================
// MODO CONCIERGE 360° — FINANÇAS PESSOAIS NO WHATSAPP
// ============================================================
// Transforma o assistente financeiro em um Concierge de Vida & Finanças:
//   1. Planejador de Viagem 360° (Carro vs Ônibus vs Aéreo + Hotel barato + Alimentação + Passeios)
//   2. Caçador de Preço & "Cabe no meu bolso?" (links reais + impacto nas parcelas/sobra)
//   3. Calculadora de Estrada (combustível + pedágios vs passagem)
//   4. Cardápio Econômico & Lista de Mercado (salva direto na Lista de Compras)
//   5. Simulador de Decisões Caras (Financiamento Price vs Consórcio vs À Vista)
//   6. Concierge de Dia a Dia (hotéis, restaurantes, dólar/euro, economia em contas fixas)
// Tudo cruzado com o BOLSO REAL do cliente + Memória de Ações em 1 mensagem
// ("Salva como sonho", "Lança como conta a pagar", "Joga na lista de compras", "Manda em PDF").

import crypto from 'crypto';
import { jsPDF } from 'jspdf';
import db from './prisma';
import { generateText } from './ai-provider';
import { ensureFinancasPremiumTables } from './financas-pessoais-premium';
import { ensureFinancasAssessorTables } from './financas-pessoais-assessor';

export type TipoConcierge =
  | 'viagem'
  | 'estrada'
  | 'compra'
  | 'mercado'
  | 'decisao_cara'
  | 'dia_a_dia';

export type AcaoRapidaConcierge =
  | 'salvar_sonho'
  | 'lancar_contas_pagar'
  | 'salvar_lista_compras'
  | 'gerar_pdf';

export interface ItemPlanoConcierge {
  descricao: string;
  valor: number;
  categoria?: string;
}

export interface PlanoConciergeSalvo {
  id: string;
  ownerKey: string;
  tipo: TipoConcierge;
  titulo: string;
  pergunta: string;
  respostaTexto: string;
  valorTotal: number;
  itens: ItemPlanoConcierge[];
  listaCompras: string[];
  links: Array<{ titulo: string; url: string }>;
  createdAt: string;
}

export interface ContextoBolsoReal {
  mesAtual: string;
  entrouMes: number;
  saiuPagoMes: number;
  aPagarMes: number;
  aPagarProximoMes: number;
  totalFixasMensais: number;
  sobraEstimadaMes: number;
  rendaDeclarada: number;
  fixasResumo: string[];
}

let tabelaConciergeGarantida = false;

export async function ensureConciergeTables() {
  if (tabelaConciergeGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_concierge_planos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      tipo TEXT NOT NULL,
      titulo TEXT NOT NULL,
      pergunta TEXT NOT NULL,
      resposta_texto TEXT NOT NULL,
      valor_total NUMERIC(14,2) NOT NULL DEFAULT 0,
      itens_json TEXT NOT NULL DEFAULT '[]',
      lista_compras_json TEXT NOT NULL DEFAULT '[]',
      links_json TEXT NOT NULL DEFAULT '[]',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_concierge_owner_dt ON financas_pessoais_concierge_planos(owner_key, created_at DESC)`
  );
  tabelaConciergeGarantida = true;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

/**
 * Detecta se a mensagem é uma ação rápida sobre o último plano gerado pelo Concierge
 * (ex.: "Salva como sonho", "Lança como conta a pagar", "Joga na lista de compras", "Manda em PDF").
 */
export function detectarAcaoRapidaConcierge(texto: string): AcaoRapidaConcierge | null {
  const t = texto.trim().toLowerCase();
  if (t.length > 110) return null;

  if (/\b(salva|salvar|cria|criar|adiciona|adicionar|guarda|guardar)\b.*\b(sonho|meta\s+da\s+viagem|objetivo)\b/i.test(t)) {
    return 'salvar_sonho';
  }
  if (
    /\b(lan[cç]a|lan[cç]ar|agenda|agendar|cria|criar)\b.*\b(conta(s)?\s+a\s+pagar|gastos?\s+da\s+viagem|previs[aã]o|parcelas?\s+da\s+viagem|despesas?\s+da\s+viagem)\b/i.test(t)
  ) {
    return 'lancar_contas_pagar';
  }
  if (
    /\b(joga|jogar|salva|salvar|adiciona|adicionar|coloca|colocar)\b.*\b(lista\s+de\s+compras|minha\s+lista)\b/i.test(t)
  ) {
    return 'salvar_lista_compras';
  }
  if (
    /\b(manda|mandar|gera|gerar|envia|enviar|faz|fazer)\b.*\b(pdf|roteiro\s+em\s+pdf|or[cç]amento\s+em\s+pdf)\b/i.test(t) &&
    !/\b(empresa|cont[aá]bil|dossi[eê]|irpf|mensal|extrato)\b/i.test(t)
  ) {
    return 'gerar_pdf';
  }
  return null;
}

/**
 * Detecta se o cliente está pedindo uma pesquisa / planejamento / simulação no Modo Concierge.
 * NUNCA captura lançamentos reais no passado ("Paguei 200 no hotel", "Gastei 150 de gasolina").
 */
export function detectarIntencaoConcierge(texto: string): TipoConcierge | null {
  const t = texto.trim();
  const lower = t.toLowerCase();
  if (t.length < 8) return null;

  // Nunca intercepta lançamentos financeiros já ocorridos nem consultas diretas do caixa
  if (
    /^(paguei|gastei|comprei|recebi|transferi|vendi|tirei|saquei|depositei|lancei|anota\s+a[ií]|lan[cç]a\s+\d)/i.test(
      lower
    )
  ) {
    return null;
  }
  if (/\b(minhas?\s+contas?\s+fixas?|quanto\s+gastei|meu\s+resumo|quem\s+me\s+deve|limite\s+mei|fechar\s+m[eê]s)\b/i.test(lower)) {
    return null;
  }

  // 1. Planejador de Viagem 360° (hotel barato, roteiro, aéreo, ônibus, hospedagem, alimentação)
  if (
    /\b(mont[ae](r)?|planej[ae](r)?|organiz[ae](r)?|faz(er)?|fa[cç]a|cri[ae](r)?|roteiro|or[cç]amento)\b.*\b(viagem|viajar|f[eé]rias|passeio|trip|fim\s+de\s+semana)\b/i.test(lower) ||
    /\b(hotel|pousada|hospedagem|airbnb|hostel)\s+(barat[oa]s?|econ[oô]mic[oa]s?|em\s+conta|perto|em\s+[a-zà-ÿ])/i.test(lower) ||
    /\b(ach[ae](r)?|busc[ae](r)?|busque|pesquis[ae](r)?|procur[ae](r)?)\b.*\b(hotel|pousada|hospedagem|passagem\s+a[eé]rea|passagem\s+de\s+[oô]nibus|voo|viagem)\b/i.test(lower) ||
    /\b(viagem|viajar)\b.*\b(hospedagem|hotel|alimenta[cç][aã]o|combust[ií]vel|a[eé]reo|[oô]nibus|barat[oa])\b/i.test(lower)
  ) {
    return 'viagem';
  }

  // 2. Calculadora de Estrada (combustível + pedágio + km vs passagem)
  if (
    /\b(quanto\s+gasto|quanto\s+custa|calcula(r)?)\b.*\b(gasolina|combust[ií]vel|[aá]lcool|etanol|diesel|ped[aá]gio|ir\s+de\s+carro)\b/i.test(lower) ||
    /\b(ir\s+de\s+carro|viagem\s+de\s+carro)\b.*\b(de\s+.+\s+(pra|para|at[eé])\s+)/i.test(lower)
  ) {
    return 'estrada';
  }

  // 3. Simulador de Decisões Caras (Financiamento vs Consórcio vs À Vista)
  if (
    /\b(compensa|vale\s+a\s+pena|melhor)\b.*\b(financiar|financiamento|cons[oó]rcio|trocar\s+de\s+carro|comprar\s+(um\s+)?(carro|moto|casa|apartamento|im[oó]vel))\b/i.test(lower) ||
    /\b(financiamento\s+(ou|vs|x)\s+cons[oó]rcio|cons[oó]rcio\s+(ou|vs|x)\s+financiamento|simula(r)?\s+(financiamento|cons[oó]rcio))\b/i.test(lower)
  ) {
    return 'decisao_cara';
  }

  // 4. Cardápio Econômico & Compra de Supermercado
  if (
    /\b(card[aá]pio\s+econ[oô]mico|compra\s+do\s+m[eê]s|lista\s+de\s+(mercado|supermercado|compras))\b.*\b(barat[oa]|econ[oô]mic[oa]|at[eé]\s+r?\$?\s*\d|pra\s+\d+\s+pessoa)/i.test(lower) ||
    /\b(monta(r)?|faz(er)?)\b.*\b(card[aá]pio|compra\s+do\s+m[eê]s|lista\s+de\s+mercado)\b/i.test(lower)
  ) {
    return 'mercado';
  }

  // 5. Caçador de Preço & "Cabe no meu bolso?"
  if (
    /\b(menor\s+pre[cç]o|pre[cç]o\s+mais\s+barato|onde\s+comprar\s+mais?\s*barato|pesquisa(r|e)?\s+(o\s+)?pre[cç]o|acha(r)?\s+(um|uma|o)?\s*.+\s+barat[oa])\b/i.test(lower) ||
    /\b(compensa\s+comprar|vale\s+a\s+pena\s+comprar|cabe\s+no\s+meu\s+bolso|consigo\s+comprar|posso\s+comprar)\b/i.test(lower)
  ) {
    return 'compra';
  }

  // 6. Concierge Geral de Pesquisa / Dia a Dia / Economia em Contas
  if (
    /\b(pesquisa(r|e)?\s+(pra\s+mim|sobre|a[ií]|um|uma|o|a|qual|quanto)|procura(r)?\s+pra\s+mim)\b/i.test(lower) ||
    /\b(restaurante\s+(bom\s+e\s+)?barato|farm[aá]cia\s+24h|cota[cç][aã]o\s+do\s+(d[oó]lar|euro)|quanto\s+t[aá]\s+o\s+(d[oó]lar|euro))\b/i.test(lower) ||
    /\b(como\s+(economizar|baixar|reduzir))\b.*\b(conta\s+de\s+(luz|energia|[aá]gua|internet|g[aá]s)|plano\s+de\s+celular|mercado|combust[ií]vel)\b/i.test(lower)
  ) {
    return 'dia_a_dia';
  }

  return null;
}

/**
 * Carrega o raio-X financeiro real do cliente no PostgreSQL para cruzar a pesquisa com o bolso real.
 */
export async function carregarContextoBolsoReal(ownerKeys: string[]): Promise<ContextoBolsoReal> {
  const hoje = new Date();
  const mesAtual = hoje.toISOString().slice(0, 7);
  const proxData = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + 1, 1));
  const proximoMes = `${proxData.getUTCFullYear()}-${String(proxData.getUTCMonth() + 1).padStart(2, '0')}`;

  await ensureFinancasPremiumTables().catch(() => {});

  const [lancsAtual, lancsProx, fixas, perfil] = await Promise.all([
    db
      .$queryRawUnsafe<any[]>(
        `SELECT tipo, valor, status FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND data LIKE $2 AND COALESCE(escopo, 'pf') = 'pf'`,
        ownerKeys,
        `${mesAtual}%`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT valor FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND status = 'pendente' AND data LIKE $2 AND COALESCE(escopo, 'pf') = 'pf'`,
        ownerKeys,
        `${proximoMes}%`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT descricao, valor, dia_vencimento FROM financas_pessoais_recorrencias
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa'
         ORDER BY valor DESC LIMIT 8`,
        ownerKeys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT renda_mensal FROM financas_pessoais_perfil WHERE owner_key = ANY($1::text[]) LIMIT 1`,
        ownerKeys
      )
      .catch(() => []),
  ]);

  let entrouMes = 0;
  let saiuPagoMes = 0;
  let aPagarMes = 0;
  for (const r of lancsAtual) {
    const v = Number(r.valor || 0);
    if (r.tipo === 'receita') entrouMes += v;
    else if (r.status === 'pendente') aPagarMes += v;
    else saiuPagoMes += v;
  }

  const aPagarProximoMes = lancsProx.reduce((acc, r) => acc + Number(r.valor || 0), 0);
  const totalFixasMensais = fixas.reduce((acc, r) => acc + Number(r.valor || 0), 0);
  const rendaDeclarada = Number(perfil[0]?.renda_mensal || 0);
  const baseRenda = Math.max(entrouMes, rendaDeclarada);
  const sobraEstimadaMes = Math.round((baseRenda - saiuPagoMes - aPagarMes) * 100) / 100;

  return {
    mesAtual,
    entrouMes: Math.round(entrouMes * 100) / 100,
    saiuPagoMes: Math.round(saiuPagoMes * 100) / 100,
    aPagarMes: Math.round(aPagarMes * 100) / 100,
    aPagarProximoMes: Math.round(aPagarProximoMes * 100) / 100,
    totalFixasMensais: Math.round(totalFixasMensais * 100) / 100,
    sobraEstimadaMes,
    rendaDeclarada: Math.round(rendaDeclarada * 100) / 100,
    fixasResumo: fixas.map((f) => `${f.descricao}: ${fmtBRL(Number(f.valor || 0))} (dia ${f.dia_vencimento})`),
  };
}

/**
 * Gera links clicáveis reais de busca rápida (Booking, Google Hotels, Google Flights, ClickBus, Google Shopping)
 * para que o cliente já possa abrir ofertas reais em 1 clique no celular.
 */
export function gerarLinksPraticos(tipo: TipoConcierge, pergunta: string): Array<{ titulo: string; url: string }> {
  const q = encodeURIComponent(pergunta.slice(0, 90));
  // {1,28}: aceita siglas de 2 letras ("para sp", "pro rj")
  const mDestino = pergunta.match(/\b(?:pra|para|pro|em|no|na)\s+([A-ZÀ-Ýa-zà-ÿ][A-ZÀ-Ýa-zà-ÿ\s]{1,28})/i);
  const destino = mDestino?.[1]?.replace(/\b(por|com|gastando|barat[oa]|saindo|de|do|da|até|ate)\b.*$/i, '').trim() || '';
  const qDest = encodeURIComponent(destino || pergunta.slice(0, 50));

  if (tipo === 'viagem') {
    return [
      { titulo: `Hotéis baratos (${destino || 'destino'})`, url: `https://www.google.com/travel/hotels?q=${qDest}` },
      { titulo: 'Booking (ordenado por menor preço)', url: `https://www.booking.com/searchresults.pt-br.html?ss=${qDest}&order=price` },
      { titulo: 'Voos no Google Flights', url: `https://www.google.com/travel/flights?q=voos+${qDest}` },
      { titulo: 'Passagens de Ônibus (ClickBus)', url: `https://www.clickbus.com.br/` },
    ];
  }
  if (tipo === 'estrada') {
    return [
      { titulo: 'Rota e pedágios no Google Maps', url: `https://www.google.com/maps/search/${q}` },
      { titulo: 'Passagens de Ônibus (ClickBus)', url: `https://www.clickbus.com.br/` },
    ];
  }
  if (tipo === 'compra') {
    const prod = pergunta
      .replace(/\b(pesquisa(r|e)?|acha(r)?|menor\s+pre[cç]o|pre[cç]o\s+mais\s+barato|onde\s+comprar|vale\s+a\s+pena\s+comprar|compensa\s+comprar|de\s+um|de\s+uma|do|da)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const qp = encodeURIComponent(prod || pergunta.slice(0, 60));
    return [
      { titulo: 'Google Shopping (comparar preços)', url: `https://www.google.com/search?tbm=shop&q=${qp}` },
      { titulo: 'Mercado Livre (menor preço)', url: `https://lista.mercadolivre.com.br/${encodeURIComponent(prod || 'oferta')}_OrderId_PRICE` },
      { titulo: 'Amazon Brasil', url: `https://www.amazon.com.br/s?k=${qp}&s=price-asc-rank` },
    ];
  }
  if (tipo === 'mercado') {
    return [
      { titulo: 'Ofertas de Supermercado (Google)', url: `https://www.google.com/search?q=${q}` },
    ];
  }
  return [{ titulo: 'Ver resultados no Google', url: `https://www.google.com/search?q=${q}` }];
}

/**
 * Tenta pesquisar ao vivo na web usando Gemini com Google Search Grounding (quando GEMINI_API_KEY existir).
 * Retorna o texto + fontes reais encontradas no Google, ou null para cair no fallback de IA padrão.
 */
async function chamarGeminiComGoogleSearch(
  system: string,
  prompt: string
): Promise<{ text: string; fontes: Array<{ titulo: string; url: string }> } | null> {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return null;

  const modelos = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  for (const model of modelos) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 22000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            tools: [{ google_search: {} }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 1600 },
          }),
        }
      );
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const cand = data?.candidates?.[0];
      const text = (cand?.content?.parts || [])
        .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (!text) continue;

      const chunks = cand?.groundingMetadata?.groundingChunks || [];
      const fontes: Array<{ titulo: string; url: string }> = [];
      for (const ch of chunks) {
        if (ch?.web?.uri && fontes.length < 4) {
          fontes.push({
            titulo: String(ch.web.title || 'Fonte Google').slice(0, 60),
            url: String(ch.web.uri),
          });
        }
      }
      return { text, fontes };
    } catch {
      /* tenta próximo modelo ou cai no fallback */
    }
  }
  return null;
}

/**
 * Extrai um bloco JSON opcional do final da resposta da IA (entre <<<META>>> e <<<FIM>>>)
 * para alimentar as ações rápidas ("Salva como sonho", "Lança contas a pagar", "Lista de compras", "PDF").
 */
function extrairMetadadosConcierge(raw: string, tipo: TipoConcierge, pergunta: string): {
  textoLimpo: string;
  titulo: string;
  valorTotal: number;
  itens: ItemPlanoConcierge[];
  listaCompras: string[];
} {
  const m = raw.match(/<<<META>>>([\s\S]*?)<<<FIM>>>/);
  const textoLimpo = raw.replace(/<<<META>>>[\s\S]*?<<<FIM>>>/g, '').trim();
  let titulo = pergunta.slice(0, 65);
  let valorTotal = 0;
  let itens: ItemPlanoConcierge[] = [];
  let listaCompras: string[] = [];

  if (m?.[1]) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (typeof parsed.titulo === 'string' && parsed.titulo.trim()) titulo = parsed.titulo.trim().slice(0, 80);
      if (Number(parsed.valorTotal) > 0) valorTotal = Math.round(Number(parsed.valorTotal) * 100) / 100;
      if (Array.isArray(parsed.itens)) {
        itens = parsed.itens
          .filter((i: any) => i && typeof i.descricao === 'string' && Number(i.valor) > 0)
          .slice(0, 12)
          .map((i: any) => ({
            descricao: String(i.descricao).trim().slice(0, 80),
            valor: Math.round(Number(i.valor) * 100) / 100,
            categoria: typeof i.categoria === 'string' ? i.categoria.trim() : tipo === 'viagem' ? 'Lazer' : 'Outros',
          }));
      }
      if (Array.isArray(parsed.listaCompras)) {
        listaCompras = parsed.listaCompras
          .filter((s: any) => typeof s === 'string' && s.trim())
          .map((s: string) => s.trim().slice(0, 80))
          .slice(0, 25);
      }
    } catch {
      /* mantém fallback */
    }
  }

  if (valorTotal <= 0 && itens.length > 0) {
    valorTotal = Math.round(itens.reduce((a, b) => a + b.valor, 0) * 100) / 100;
  }

  return { textoLimpo, titulo, valorTotal, itens, listaCompras };
}

/**
 * Executa o Modo Concierge completo: pesquisa + cálculo financeiro cruzado com o bolso real + salva memória de ações.
 */
export async function executarConciergeWhatsApp(params: {
  ownerKey: string;
  ownerKeys: string[];
  tipo: TipoConcierge;
  pergunta: string;
  /** Cidade do cliente (perfil); sem ela, assume Francisco Beltrão-PR e avisa. */
  cidade?: string;
}): Promise<{ mensagem: string; plano: PlanoConciergeSalvo }> {
  await ensureConciergeTables();
  const bolso = await carregarContextoBolsoReal(params.ownerKeys);
  const linksPraticos = gerarLinksPraticos(params.tipo, params.pergunta);

  const instrucoesPorTipo: Record<TipoConcierge, string> = {
    viagem:
      'Monte um plano de viagem completo e prático no Brasil/exterior: 1) Comparativo direto de transporte (Carro: km estimado ida/volta + combustível + pedágios vs Ônibus vs Aéreo); 2) 2 a 3 opções de hospedagem econômica com faixa real de diária; 3) Estimativa de alimentação por dia e passeios baratos/gratuitos; 4) Resumo do Orçamento Total estimado; 5) Veredito sincero cruzando com o bolso real do cliente (se cabe à vista ou quanto guardar por mês).',
    estrada:
      'Calcule a distância ida e volta, litros de combustível estimados (use 11 km/L se não informado), custo médio do combustível, estimativa de pedágios, total de carro e compare com passagem de ônibus/avião. Cruzando com o bolso do cliente.',
    compra:
      'Pesquise a faixa real de preço do produto no Brasil, destaque dicas para pagar menos (à vista, cashback, época) e dê um veredito honesto de "Cabe no seu bolso?" comparando com a sobra mensal e contas a pagar reais do cliente.',
    mercado:
      'Monte um plano/cardápio econômico objetivo com lista de compras enxuta, quantidades e valor estimado por grupo (proteínas, feira, mercearia, limpeza) cabendo no orçamento pedido.',
    decisao_cara:
      'Compare matematicamente Financiamento (estime juros médios de mercado ~1,8% a.m. em 48x/60x, parcela e total pago em juros) vs Consórcio (taxa adm ~15-18% total sem juros compostos) vs Juntar à vista investindo. Mostre o impacto na sobra mensal real do cliente e, se fizer sentido economizar juros, mencione que a equipe da Privilege pode simular um consórcio/crédito sob medida.',
    dia_a_dia:
      'Responda de forma prática, atualizada e direta com estimativas de preço/economia reais e, quando aplicável, relacione com as contas fixas e orçamento real do cliente.',
  };

  const agoraBrasilia = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const system = [
    'Você é o Léo, Concierge Financeiro e de Vida no WhatsApp da Privilege.',
    `Agora é ${agoraBrasilia} (horário de Brasília).`,
    'Você FAZ o trabalho pelo cliente: PESQUISE NA INTERNET com a ferramenta de busca e entregue opções concretas e atuais (nome do hotel/companhia/loja, horários, preço encontrado, endereço) com a fonte. Não ensine o caminho e não mande o cliente pesquisar sozinho.',
    'Nunca diga "vou buscar" sem já trazer o resultado. Se não encontrou um dado na busca, diga isso e use estimativa marcada como *estimativa*.',
    params.cidade
      ? `O cliente mora em ${params.cidade}: use como origem/cidade, salvo se ele citar outra. Se faltar data, use a mais provável e diga qual usou.`
      : 'Se faltar a cidade de origem ou datas, use a suposição mais provável, diga qual usou e pergunte no final em 1 linha. Sem pista da origem, considere Francisco Beltrão-PR (região onde atendemos) e avise.',
    'Fale em português do Brasil, de forma calorosa e direta, com emojis e negrito do WhatsApp (*texto*). Sem tabelas, sem ###, sem **.',
    'Seja conciso (máximo ~2200 caracteres na resposta visível) para ficar gostoso de ler no celular.',
    'Preços em moeda estrangeira: converta para reais dizendo a cotação usada.',
    'PRIVACIDADE: nas pesquisas use só termos genéricos (destino, produto, datas). NUNCA coloque nome, telefone, CPF, valores ou outro dado pessoal do cliente no texto da busca.',
    'Ao final da sua resposta, OBRIGATORIAMENTE inclua um bloco JSON estruturado EXATAMENTE neste formato (que o sistema vai remover antes de enviar ao cliente):',
    '<<<META>>>{"titulo":"Titulo curto","valorTotal":1500,"itens":[{"descricao":"Hospedagem","valor":600,"categoria":"Lazer"}],"listaCompras":["Item 1"]}<<<FIM>>>',
  ].join('\n');

  const prompt = [
    `PEDIDO DO CLIENTE: "${params.pergunta}"`,
    `MISSÃO: ${instrucoesPorTipo[params.tipo]}`,
    ``,
    `RAIO-X REAL DO BOLSO DO CLIENTE (${bolso.mesAtual}):`,
    `- Entrou no mês: ${fmtBRL(bolso.entrouMes)} (renda declarada: ${fmtBRL(bolso.rendaDeclarada)})`,
    `- Já pago no mês: ${fmtBRL(bolso.saiuPagoMes)}`,
    `- Contas a pagar neste mês: ${fmtBRL(bolso.aPagarMes)}`,
    `- Contas a pagar no próximo mês: ${fmtBRL(bolso.aPagarProximoMes)}`,
    `- Contas fixas mensais cadastradas (${fmtBRL(bolso.totalFixasMensais)}): ${bolso.fixasResumo.join('; ') || 'nenhuma ainda'}`,
    `- Sobra estimada livre no mês: ${fmtBRL(bolso.sobraEstimadaMes)}`,
  ].join('\n');

  let respostaBruta = '';
  const linksFinais = [...linksPraticos];

  // Sempre usa Groq como motor principal de IA (rápido e gratuito)
  const viaGroq = await generateText({
    preferred: 'groq',
    system,
    prompt,
    maxTokens: 1800,
    temperature: 0.4,
    timeoutMs: 45000,
    ollamaTimeoutMs: 15000,
    webSearch: true,
  });
  if (!viaGroq.text) {
    console.warn(`[Concierge] IA sem resposta (${params.tipo}): ${viaGroq.error || 'sem detalhe'}`);
  }
  respostaBruta =
    viaGroq.text ||
    `⚠️ Tive uma instabilidade e não consegui concluir a pesquisa agora. Me manda o pedido de novo em 1 minutinho que eu trago as opções prontas.`;

  const meta = extrairMetadadosConcierge(respostaBruta, params.tipo, params.pergunta);
  const id = crypto.randomUUID();

  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_concierge_planos
      (id, owner_key, tipo, titulo, pergunta, resposta_texto, valor_total, itens_json, lista_compras_json, links_json, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
    id,
    params.ownerKey,
    params.tipo,
    meta.titulo,
    params.pergunta,
    meta.textoLimpo,
    meta.valorTotal,
    JSON.stringify(meta.itens),
    JSON.stringify(meta.listaCompras),
    JSON.stringify(linksFinais)
  );

  const linksTexto = linksFinais
    .slice(0, 4)
    .map((l) => `🔗 *${l.titulo}:* ${l.url}`)
    .join('\n');

  const acoesRodape = [
    `⚡ *Quer que eu já execute no seu financeiro?* Responda:`,
    meta.valorTotal > 0 ? `• *"Salva como sonho"* (cria a meta de ${fmtBRL(meta.valorTotal)})` : null,
    meta.itens.length > 0 || meta.valorTotal > 0 ? `• *"Lança como conta a pagar"* (agenda no seu caixa)` : null,
    meta.listaCompras.length > 0 ? `• *"Joga na lista de compras"* (${meta.listaCompras.length} itens)` : null,
    `• *"Manda em PDF"* (gera o roteiro/orçamento completo em PDF)`,
  ]
    .filter(Boolean)
    .join('\n');

  // Sem pesquisa concluída não manda links soltos nem oferece "salvar/PDF" de um plano que não existe
  const mensagem = (viaGroq.text
    ? [meta.textoLimpo, linksTexto ? `\n${linksTexto}` : '', `\n${acoesRodape}`]
    : [meta.textoLimpo])
    .filter(Boolean)
    .join('\n');

  const plano: PlanoConciergeSalvo = {
    id,
    ownerKey: params.ownerKey,
    tipo: params.tipo,
    titulo: meta.titulo,
    pergunta: params.pergunta,
    respostaTexto: meta.textoLimpo,
    valorTotal: meta.valorTotal,
    itens: meta.itens,
    listaCompras: meta.listaCompras,
    links: linksFinais,
    createdAt: new Date().toISOString(),
  };

  return { mensagem, plano };
}

/** Busca o último plano salvo no Concierge para o usuário (nos últimos 120 minutos). */
export async function obterUltimoPlanoConcierge(ownerKey: string): Promise<PlanoConciergeSalvo | null> {
  await ensureConciergeTables();
  const rows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_concierge_planos
     WHERE owner_key = $1 AND created_at >= NOW() - INTERVAL '120 minutes'
     ORDER BY created_at DESC LIMIT 1`,
    ownerKey
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: String(r.id),
    ownerKey: String(r.owner_key),
    tipo: (r.tipo as TipoConcierge) || 'dia_a_dia',
    titulo: String(r.titulo || ''),
    pergunta: String(r.pergunta || ''),
    respostaTexto: String(r.resposta_texto || ''),
    valorTotal: Number(r.valor_total || 0),
    itens: JSON.parse(String(r.itens_json || '[]')),
    listaCompras: JSON.parse(String(r.lista_compras_json || '[]')),
    links: JSON.parse(String(r.links_json || '[]')),
    createdAt: String(r.created_at || ''),
  };
}

/** Executa uma ação rápida sobre o último plano do Concierge ("Salva como sonho", "Lança contas a pagar", "Lista de compras", "PDF"). */
export async function executarAcaoRapidaConcierge(params: {
  ownerKey: string;
  cleanPhone: string;
  acao: AcaoRapidaConcierge;
  plano: PlanoConciergeSalvo;
}): Promise<{ texto: string; pdfBase64?: string; pdfNome?: string }> {
  const { ownerKey, cleanPhone, acao, plano } = params;

  if (acao === 'salvar_sonho') {
    await ensureFinancasPremiumTables();
    const valorAlvo = plano.valorTotal > 0 ? plano.valorTotal : 1000;
    const prazo = new Date();
    prazo.setMonth(prazo.getMonth() + 6);
    const prazoIso = prazo.toISOString().slice(0, 10);
    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_sonhos (id, owner_key, nome, valor_alvo, valor_guardado, prazo_data, icone, created_at)
       VALUES ($1, $2, $3, $4, 0, $5, '🎯', NOW())`,
      crypto.randomUUID(),
      ownerKey,
      plano.titulo.slice(0, 80),
      valorAlvo,
      prazoIso
    );
    return {
      texto: `🎯 *Sonho criado com sucesso!*\n• *Objetivo:* ${plano.titulo}\n• *Meta:* ${fmtBRL(valorAlvo)}\n• *Prazo sugerido:* ${prazoIso}\n\n_Você já pode acompanhar o progresso na aba *Metas, Fixas & IA*!_`,
    };
  }

  if (acao === 'lancar_contas_pagar') {
    const prox = new Date();
    prox.setMonth(prox.getMonth() + 1);
    const dataVenc = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, '0')}-10`;
    const itensLancar =
      plano.itens.length > 0
        ? plano.itens
        : [{ descricao: plano.titulo, valor: plano.valorTotal > 0 ? plano.valorTotal : 100, categoria: 'Lazer' }];

    for (const it of itensLancar) {
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, escopo, descricao, data, status, dedutivel_irpf, origem, created_at)
         VALUES ($1, $2, $3, 'despesa', $4, $5, 'PIX', '', 'pf', $6, $7, 'pendente', FALSE, 'whatsapp', NOW())`,
        crypto.randomUUID(),
        ownerKey,
        cleanPhone,
        it.valor,
        it.categoria || 'Lazer',
        it.descricao.slice(0, 140),
        dataVenc
      );
    }
    const soma = itensLancar.reduce((a, b) => a + b.valor, 0);
    return {
      texto: `📅 *${itensLancar.length} conta(s) a pagar agendada(s) para ${dataVenc}!*\n• *Plano:* ${plano.titulo}\n• *Total previsto:* ${fmtBRL(soma)}\n\n_Já aparece no seu painel em *Contas a Pagar (Este mês e Próximo mês)*!_`,
    };
  }

  if (acao === 'salvar_lista_compras') {
    await ensureFinancasAssessorTables();
    const itensLista =
      plano.listaCompras.length > 0
        ? plano.listaCompras
        : plano.itens.map((i) => `${i.descricao} (${fmtBRL(i.valor)})`);
    if (itensLista.length === 0) {
      return { texto: `🛒 Esse plano não tinha itens de lista de compras estruturados. Mande os itens que eu adiciono pra você!` };
    }
    for (const item of itensLista) {
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_compras (id, owner_key, item, comprado, created_at)
         VALUES ($1, $2, $3, FALSE, NOW())`,
        crypto.randomUUID(),
        ownerKey,
        item.slice(0, 100)
      );
    }
    return {
      texto: `🛒 *${itensLista.length} item(ns) adicionado(s) à sua Lista de Compras!*\n${itensLista.slice(0, 8).map((x) => `• ${x}`).join('\n')}${itensLista.length > 8 ? `\n_...e mais ${itensLista.length - 8} item(ns)._` : ''}`,
    };
  }

  // gerar_pdf
  const pdfBase64 = await gerarPdfPlanoConcierge(plano);
  const slug = plano.titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40) || 'Plano_Concierge';
  return {
    texto: `📄 Aqui está o PDF completo do seu plano *${plano.titulo}*!`,
    pdfBase64,
    pdfNome: `${slug}.pdf`,
  };
}

/** Gera um PDF limpo e legível do plano/roteiro/orçamento do Concierge para envio direto no WhatsApp. */
export async function gerarPdfPlanoConcierge(plano: PlanoConciergeSalvo): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const limpar = (s: string) =>
    String(s || '')
      .replace(/\*/g, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E\n]/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .trim();

  // Cabeçalho vinho Privilege
  doc.setFillColor(96, 0, 0);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('PRIVILEGE LEO — CONCIERGE FINANCEIRO & PLANEJAMENTO', 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Gerado em ${new Date().toLocaleDateString('pt-BR')}`, 14, 18);

  let y = 34;
  const checkPage = (alt = 8) => {
    if (y + alt > 282) {
      doc.addPage();
      y = 18;
    }
  };

  doc.setTextColor(96, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const tituloLines = doc.splitTextToSize(limpar(plano.titulo), 182);
  doc.text(tituloLines, 14, y);
  y += tituloLines.length * 6.5 + 2;

  if (plano.valorTotal > 0) {
    doc.setTextColor(21, 128, 61);
    doc.setFontSize(11.5);
    doc.text(`Orcamento Total Estimado: ${fmtBRL(plano.valorTotal)}`, 14, y);
    y += 8;
  }

  doc.setTextColor(35, 35, 35);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  for (const paragrafo of plano.respostaTexto.split('\n')) {
    const clean = limpar(paragrafo);
    if (!clean) {
      y += 3;
      continue;
    }
    const linhas = doc.splitTextToSize(clean, 182);
    checkPage(linhas.length * 5);
    doc.text(linhas, 14, y);
    y += linhas.length * 5 + 1.5;
  }

  if (plano.itens.length > 0) {
    y += 4;
    checkPage(12);
    doc.setTextColor(96, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('Resumo de Custos Previstos:', 14, y);
    y += 6;
    doc.setTextColor(35, 35, 35);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    for (const it of plano.itens) {
      checkPage(6);
      doc.text(limpar(`- ${it.descricao}: ${fmtBRL(it.valor)} (${it.categoria || 'Geral'})`), 14, y);
      y += 5.5;
    }
  }

  if (plano.links.length > 0) {
    y += 4;
    checkPage(12);
    doc.setTextColor(96, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text('Links Uteis para Pesquisa / Reserva:', 14, y);
    y += 6;
    doc.setTextColor(29, 78, 216);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    for (const lk of plano.links.slice(0, 6)) {
      const linhas = doc.splitTextToSize(limpar(`- ${lk.titulo}: ${lk.url}`), 182);
      checkPage(linhas.length * 4.5);
      doc.text(linhas, 14, y);
      y += linhas.length * 4.5 + 1;
    }
  }

  const ab = doc.output('arraybuffer');
  return Buffer.from(ab).toString('base64');
}
