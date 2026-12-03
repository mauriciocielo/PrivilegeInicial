// ============================================================
// SUPERPODERES FORA DA CAIXA — PRIVILEGE LÉO (PF & MEI)
// ============================================================
// 1. Escudo Anti-Golpe (Boleto, Pix Copia e Cola e CNPJ ao vivo na Receita Federal)
// 2. Caçador de Assinaturas Esquecidas & Textos Prontos de Renegociação
// 3. Modo Casal / Sócios com Acerto Justo Automático (50/50 e Proporcional)
// 4. Radar de Inflação Pessoal (comparativo de preços de supermercado mês a mês)

import crypto from 'crypto';
import db from './prisma';
import { hojeBrasilia } from './nfse/dps';

let tabelasSuperpoderesGarantidas = false;

export async function ensureSuperpoderesTables() {
  if (tabelasSuperpoderesGarantidas) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_itens_mercado (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      produto_norm TEXT NOT NULL,
      produto_nome TEXT NOT NULL,
      preco_unitario NUMERIC(14,2) NOT NULL,
      local TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      mes TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_itens_mercado_owner ON financas_pessoais_itens_mercado(owner_key, produto_norm, data DESC)`
  );
  // Colunas opcionais para Modo Casal na tabela de lançamentos
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS compartilhado BOOLEAN NOT NULL DEFAULT FALSE`)
    .catch(() => {});
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS pago_por TEXT NOT NULL DEFAULT ''`)
    .catch(() => {});
  tabelasSuperpoderesGarantidas = true;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

// ============================================================================
// 1. ESCUDO ANTI-GOLPE (BOLETO, PIX COPIA E COLA E CNPJ NA RECEITA FEDERAL)
// ============================================================================

const BANCOS_CONHECIDOS: Record<string, string> = {
  '001': 'Banco do Brasil',
  '033': 'Santander',
  '104': 'Caixa Econômica Federal',
  '237': 'Bradesco',
  '260': 'Nubank (Nu Pagamentos)',
  '341': 'Itaú Unibanco',
  '748': 'Sicredi',
  '756': 'Sicoob',
  '077': 'Banco Inter',
  '290': 'PagSeguro (PagBank)',
  '323': 'Mercado Pago',
  '380': 'PicPay',
  '403': 'Cora',
  '133': 'Cresol',
};

export interface AnalisePixEmv {
  nomeRecebedor: string;
  cidade: string;
  valor: number | null;
  chavePix: string;
  cnpjDetectado: string | null;
}

/** Decodifica campos principais de um Pix Copia e Cola (padrão EMV BR Code). */
export function decodificarPixCopiaECola(payload: string): AnalisePixEmv | null {
  const idxInicio = payload.indexOf('000201');
  if (idxInicio < 0) return null;
  const limpo = payload.slice(idxInicio).replace(/[\r\n]+/g, '').trim();
  if (!limpo.startsWith('000201')) return null;

  const lerCampos = (str: string): Record<string, string> => {
    const mapa: Record<string, string> = {};
    let idx = 0;
    while (idx + 4 <= str.length) {
      const id = str.slice(idx, idx + 2);
      const tam = parseInt(str.slice(idx + 2, idx + 4), 10);
      if (Number.isNaN(tam) || tam < 0 || idx + 4 + tam > str.length) break;
      mapa[id] = str.slice(idx + 4, idx + 4 + tam);
      idx += 4 + tam;
    }
    return mapa;
  };

  const raiz = lerCampos(limpo);
  const sub26 = raiz['26'] ? lerCampos(raiz['26']) : {};
  const chavePix = sub26['01'] || sub26['25'] || '';
  const nomeRecebedor = raiz['59'] || '';
  const cidade = raiz['60'] || '';
  const valor = raiz['54'] ? parseFloat(raiz['54']) : null;
  const digChave = chavePix.replace(/\D/g, '');
  const cnpjDetectado = digChave.length === 14 ? digChave : null;

  if (!nomeRecebedor && !chavePix) return null;
  return {
    nomeRecebedor,
    cidade,
    valor: valor !== null && !Number.isNaN(valor) ? valor : null,
    chavePix,
    cnpjDetectado,
  };
}

export interface AnaliseBoleto {
  bancoCodigo: string;
  bancoNome: string;
  valor: number | null;
  linhaDigitavel: string;
}

/** Decodifica código de banco e valor de uma linha digitável de boleto bancário (47 dígitos). */
export function decodificarLinhaDigitavelBoleto(texto: string): AnaliseBoleto | null {
  const digitos = texto.replace(/\D/g, '');
  const m47 = digitos.match(/\d{47,48}/);
  if (!m47) return null;
  const linha = m47[0];
  if (linha.length === 47) {
    const bancoCodigo = linha.slice(0, 3);
    const valorCentavos = parseInt(linha.slice(37, 47), 10);
    const valor = Number.isFinite(valorCentavos) && valorCentavos > 0 ? valorCentavos / 100 : null;
    return {
      bancoCodigo,
      bancoNome: BANCOS_CONHECIDOS[bancoCodigo] || `Banco código ${bancoCodigo}`,
      valor,
      linhaDigitavel: linha,
    };
  }
  return {
    bancoCodigo: 'CON',
    bancoNome: 'Boleto de Concessionária / Tributo (Arrecadação)',
    valor: null,
    linhaDigitavel: linha,
  };
}

export function detectarPedidoAntiGolpe(texto: string): boolean {
  const lower = texto.toLowerCase();
  return (
    /\b([eé]\s+golpe|golpe\??|fraude|suspeit[oa]|confi[aá]vel|verdadeir[oa]|falso|falsa|posso\s+pagar\s+esse|verifica(r)?\s+(esse|este)\s+(boleto|pix|cnpj|link)|confere\s+(esse|este)\s+(boleto|pix|cnpj)|escudo\s+anti-?golpe)\b/i.test(
      lower
    ) || /000201.{20,}/.test(texto) && /\b(golpe|confere|verifica|seguro|suspeit)\b/i.test(lower)
  );
}

/** Consulta CNPJ na BrasilAPI para auditoria do Escudo Anti-Golpe. */
async function consultarCnpjAntiGolpe(cnpj14: string): Promise<{
  razaoSocial: string;
  nomeFantasia: string;
  situacao: string;
  dataAbertura: string;
  diasDeVida: number | null;
  uf: string;
  municipio: string;
  cnaePrincipal: string;
} | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj14}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const d = await res.json().catch(() => null);
    if (!d) return null;
    const dataAbertura = String(d.data_inicio_atividade || '');
    let diasDeVida: number | null = null;
    if (/^\d{4}-\d{2}-\d{2}/.test(dataAbertura)) {
      const ms = Date.now() - Date.parse(`${dataAbertura.slice(0, 10)}T12:00:00Z`);
      diasDeVida = Math.floor(ms / (24 * 60 * 60 * 1000));
    }
    return {
      razaoSocial: String(d.razao_social || ''),
      nomeFantasia: String(d.nome_fantasia || ''),
      situacao: String(d.descricao_situacao_cadastral || ''),
      dataAbertura,
      diasDeVida,
      uf: String(d.uf || ''),
      municipio: String(d.municipio || ''),
      cnaePrincipal: String(d.cnae_fiscal_descricao || ''),
    };
  } catch {
    return null;
  }
}

export interface AuditoriaAntiGolpeResultado {
  risco: 'alto' | 'medio' | 'baixo' | 'vazio';
  resumoRisco: string;
  tipo: 'pix' | 'boleto' | 'cnpj' | 'indefinido';
  pix: AnalisePixEmv | null;
  boleto: AnaliseBoleto | null;
  cnpjInfo: {
    cnpjFormatado: string;
    razaoSocial: string;
    nomeFantasia: string;
    situacao: string;
    dataAbertura: string;
    diasDeVida: number | null;
    uf: string;
    municipio: string;
    cnaePrincipal: string;
  } | null;
  detalhes: string[];
  alertas: string[];
  relatorioTexto: string;
}

export async function auditarCodigoAntiGolpeEstruturado(texto: string): Promise<AuditoriaAntiGolpeResultado> {
  const pix = decodificarPixCopiaECola(texto);
  const boleto = !pix ? decodificarLinhaDigitavelBoleto(texto) : null;
  const mCnpj = texto.match(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/);
  const cnpj = pix?.cnpjDetectado || (mCnpj ? mCnpj[0].replace(/\D/g, '') : null);

  const alertas: string[] = [];
  const detalhes: string[] = [];
  let cnpjInfo: AuditoriaAntiGolpeResultado['cnpjInfo'] = null;

  if (pix) {
    detalhes.push(`Tipo: Pix Copia e Cola (EMV)`);
    if (pix.nomeRecebedor) detalhes.push(`Recebedor no Pix: ${pix.nomeRecebedor}${pix.cidade ? ` (${pix.cidade})` : ''}`);
    if (pix.valor !== null) detalhes.push(`Valor embutido: ${fmtBRL(pix.valor)}`);
    if (pix.chavePix) detalhes.push(`Chave: ${pix.chavePix}`);
    if (!pix.cnpjDetectado && pix.chavePix && !pix.chavePix.includes('@') && pix.chavePix.length > 25) {
      alertas.push('Chave aleatória/dinâmica sem CNPJ explícito: confirme o nome do beneficiário na tela do seu banco antes de digitar a senha.');
    }
  }

  if (boleto) {
    detalhes.push(`Tipo: Boleto Bancário`);
    detalhes.push(`Banco emissor: ${boleto.bancoNome} (${boleto.bancoCodigo})`);
    if (boleto.valor !== null) detalhes.push(`Valor no código de barras: ${fmtBRL(boleto.valor)}`);
    if (['290', '323', '380', '260'].includes(boleto.bancoCodigo)) {
      alertas.push(
        `O boleto foi gerado por conta de pagamento (${boleto.bancoNome}). Golpistas costumam usar boletos de depósito de contas digitais fingindo ser concessionária/banco tradicional — confira o Beneficiário Final antes de pagar!`
      );
    }
  }

  if (cnpj && cnpj.length === 14) {
    const info = await consultarCnpjAntiGolpe(cnpj);
    if (info) {
      const cnpjFormatado = cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
      cnpjInfo = { cnpjFormatado, ...info };
      detalhes.push(`CNPJ na Receita: ${cnpjFormatado}`);
      detalhes.push(`Razão Social: ${info.razaoSocial}${info.nomeFantasia ? ` (${info.nomeFantasia})` : ''}`);
      detalhes.push(`Situação Cadastral: ${info.situacao || 'Não informada'}`);
      if (info.dataAbertura) {
        detalhes.push(`Abertura: ${info.dataAbertura}${info.diasDeVida !== null ? ` (${info.diasDeVida} dias)` : ''}`);
      }
      if (info.municipio || info.uf) detalhes.push(`Local: ${info.municipio}/${info.uf}`);
      if (info.cnaePrincipal) detalhes.push(`Atividade: ${info.cnaePrincipal}`);

      if (info.situacao && !/ativa/i.test(info.situacao)) {
        alertas.push(`CNPJ com situação "${info.situacao}" na Receita Federal! Alto risco de fraude.`);
      }
      if (info.diasDeVida !== null && info.diasDeVida < 90) {
        alertas.push(`Empresa recém-aberta (${info.diasDeVida} dias). Golpes de boleto/loja falsa usam CNPJs novos.`);
      }
    } else {
      alertas.push('Não consegui validar esse CNPJ na Receita Federal agora. Desconfie se não reconhecer o remetente.');
    }
  }

  const tipo: AuditoriaAntiGolpeResultado['tipo'] = pix
    ? 'pix'
    : boleto
      ? 'boleto'
      : cnpjInfo || cnpj
        ? 'cnpj'
        : 'indefinido';

  if (detalhes.length === 0) {
    const vazioTexto = [
      `🛡️ *Escudo Anti-Golpe do Léo ativado!*`,
      `Para eu auditar se é golpe antes de você pagar, me mande aqui:`,
      `• O *código Pix Copia e Cola*, ou`,
      `• A *linha digitável do boleto* (47 números), ou`,
      `• O *CNPJ* de quem está te cobrando.`,
      ``,
      `_Eu consulto a Receita Federal na hora e te aviso se há sinal de fraude!_`,
    ].join('\n');
    return {
      risco: 'vazio',
      resumoRisco: 'Cole um código Pix Copia e Cola, linha digitável de boleto (47 dígitos) ou CNPJ.',
      tipo,
      pix,
      boleto,
      cnpjInfo,
      detalhes,
      alertas,
      relatorioTexto: vazioTexto,
    };
  }

  const temSituacaoCritica = alertas.some((a) => /Alto risco de fraude/i.test(a));
  const risco: AuditoriaAntiGolpeResultado['risco'] = temSituacaoCritica
    ? 'alto'
    : alertas.length > 0
      ? 'medio'
      : 'baixo';

  const resumoRisco =
    risco === 'alto'
      ? 'RISCO ALTO — NÃO PAGUE ANTES DE CONFIRMAR!'
      : risco === 'medio'
        ? 'ATENÇÃO — CONFIRA OS DADOS ANTES DE PAGAR'
        : 'SEM SINAIS ÓBVIOS DE FRAUDE (confira o nome na tela do banco)';

  const emojiRisco = risco === 'alto' ? '🔴' : risco === 'medio' ? '🟡' : '🟢';
  const relatorioTexto = [
    `🛡️ *ESCUDO ANTI-GOLPE — ANÁLISE DO LÉO*`,
    `${emojiRisco} *${resumoRisco}*`,
    ``,
    ...detalhes.map((d) => {
      const sep = d.indexOf(':');
      return sep > 0 ? `• *${d.slice(0, sep + 1)}*${d.slice(sep + 1)}` : `• ${d}`;
    }),
    alertas.length > 0 ? `\n⚠️ *Pontos de Atenção:*\n${alertas.map((a) => `• ${a}`).join('\n')}` : '',
    ``,
    `✅ _Regra de ouro: nunca pague sem confirmar se o *Beneficiário Final* exibido no app do seu banco bate exatamente com quem você contratou._`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    risco,
    resumoRisco,
    tipo,
    pix,
    boleto,
    cnpjInfo,
    detalhes,
    alertas,
    relatorioTexto,
  };
}

export async function executarEscudoAntiGolpe(texto: string): Promise<string> {
  const res = await auditarCodigoAntiGolpeEstruturado(texto);
  return res.relatorioTexto;
}

// ============================================================================
// 2. CAÇADOR DE ASSINATURAS ESQUECIDAS & RENEGOCIAÇÃO PRONTA
// ============================================================================

export function detectarPedidoCacadorAssinaturas(texto: string): boolean {
  const lower = texto.toLowerCase();
  return /\b(assinaturas?\s+esquecidas?|ca[cç]a(r|dor)\s+(assinaturas?|tarifas?|de\s+economia)|quais\s+assinaturas\s+(eu\s+)?pago|onde\s+(posso|d[aá]\s+pra)\s+(cortar|economizar)|renegocia(r|ção)|texto\s+(pra|para)\s+(renegociar|cancelar)|tarifas?\s+banc[aá]rias?|economizar\s+nas?\s+(minhas\s+)?contas?(\s+fixas?)?|plano\s+mais\s+barato|internet\s+mais\s+barata|reduzir\s+(as\s+)?(minhas\s+)?contas?)\b/i.test(
    lower
  );
}

const PADROES_ASSINATURA =
  /\b(netflix|spotify|amazon|prime|disney|hbo|max|globoplay|paramount|apple|icloud|google\s*one|youtube|canva|chatgpt|academia|smart\s*fit|tarifa|anuidade|cesta\s+de\s+servi[cç]os|pacote\s+de\s+servi[cç]os|seguro\s+cart[aã]o|clube|internet|vivo|claro|tim|oi|sky)\b/i;

export async function executarCacadorAssinaturas(ownerKeys: string[]): Promise<string> {
  const [lancs, fixas] = await Promise.all([
    db
      .$queryRawUnsafe<any[]>(
        `SELECT descricao, valor, categoria, data FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND created_at >= NOW() - INTERVAL '90 days'
         ORDER BY data DESC LIMIT 300`,
        ownerKeys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT descricao, valor, dia_vencimento FROM financas_pessoais_recorrencias
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa'`,
        ownerKeys
      )
      .catch(() => []),
  ]);

  const achados = new Map<string, { nome: string; valor: number; vezes: number; tipo: 'tarifa' | 'assinatura' | 'plano' }>();

  for (const r of [...fixas, ...lancs]) {
    const desc = String(r.descricao || '').trim();
    const val = Number(r.valor || 0);
    if (!desc || val <= 0 || !PADROES_ASSINATURA.test(desc)) continue;
    // "NETFLIX.COM" (fatura) e "Netflix" (conta fixa) são a mesma assinatura
    const chave = desc
      .toLowerCase()
      .replace(/\s+\(\d+\/\d+\)$/, '')
      .replace(/\.(com|net)(\.br)?\b/g, '')
      .replace(/[^a-zà-ÿ0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 32);
    const tipo: 'tarifa' | 'assinatura' | 'plano' = /\b(tarifa|anuidade|cesta|pacote|seguro)\b/i.test(desc)
      ? 'tarifa'
      : /\b(internet|vivo|claro|tim|oi|sky)\b/i.test(desc)
        ? 'plano'
        : 'assinatura';
    const cur = achados.get(chave);
    if (cur) {
      cur.vezes++;
      cur.valor = Math.max(cur.valor, val);
    } else {
      achados.set(chave, { nome: desc, valor: val, vezes: 1, tipo });
    }
  }

  const lista = Array.from(achados.values()).sort((a, b) => b.valor - a.valor);
  if (lista.length === 0) {
    return [
      `💸 *Caçador de Assinaturas & Tarifas do Léo*`,
      `Ainda não detectei tarifas bancárias ou assinaturas recorrentes nos seus últimos 90 dias.`,
      ``,
      `💡 *Dica:* importe seu extrato ou fatura do cartão no painel web (1 clique) que eu encontro cobranças esquecidas e já escrevo o texto pronto pra você cancelar/renegociar!`,
    ].join('\n');
  }

  const totalMensal = lista.reduce((acc, i) => acc + i.valor, 0);
  const economiaAlvo = Math.round(totalMensal * 0.25 * 100) / 100;
  const temTarifa = lista.some((i) => i.tipo === 'tarifa');
  const primeiroPlano = lista.find((i) => i.tipo === 'plano');

  const linhas = [
    `💸 *CAÇADOR DE ASSINATURAS & TARIFAS DO LÉO*`,
    `Encontrei *${lista.length} cobrança(s) recorrente(s)* somando *${fmtBRL(totalMensal)}/mês* (*${fmtBRL(totalMensal * 12)}/ano*):`,
    ``,
    ...lista.slice(0, 10).map((i) => {
      const tag = i.tipo === 'tarifa' ? '🚨 Tarifa/Anuidade' : i.tipo === 'plano' ? '📡 Plano/Internet' : '🔁 Assinatura';
      return `• ${tag}: *${i.nome}* — ${fmtBRL(i.valor)}/mês`;
    }),
    ``,
    `🎯 *Potencial de economia:* cortando/renegociando 25%, você economiza cerca de *${fmtBRL(economiaAlvo)}/mês* (*${fmtBRL(economiaAlvo * 12)}/ano*)!`,
  ];

  if (temTarifa) {
    linhas.push(
      ``,
      `📋 *Texto pronto para copiar e mandar no chat do Banco (isenção de tarifa):*`,
      `_"Olá! Gostaria de migrar minha conta para o Pacote de Serviços Essenciais (gratuito pela Resolução CMN 3.919) e solicitar o estorno/isenção da tarifa/anuidade cobrada. Caso não seja possível, vou avaliar a portabilidade para outro banco."_`
    );
  }
  if (primeiroPlano) {
    linhas.push(
      ``,
      `📋 *Texto pronto para renegociar ${primeiroPlano.nome} (${fmtBRL(primeiroPlano.valor)}):*`,
      `_"Olá! Sou cliente fiel e hoje pago ${fmtBRL(primeiroPlano.valor)}/mês. Recebi proposta da concorrência por um valor bem menor. Vocês conseguem aplicar um desconto de retenção de 20% a 30% para eu continuar com vocês?"_`
    );
  }

  return linhas.join('\n');
}

// ============================================================================
// 3. MODO CASAL / SÓCIOS — ACERTO JUSTO AUTOMÁTICO (50/50 E PROPORCIONAL)
// ============================================================================

export function detectarGastoCompartilhadoTexto(texto: string): boolean {
  return /\b(nosso|nossa|da\s+casa|do\s+casal|dividid[oa]|compartilhad[oa]|meio\s+a\s+meio)\b/i.test(texto);
}

export function detectarPedidoAcertoCasal(texto: string): boolean {
  const lower = texto.toLowerCase();
  return /\b(acerto\s+do\s+casal|fechar\s+contas?\s+do\s+casal|dividir\s+contas?\s+(da\s+casa|do\s+casal)|quanto\s+cada\s+um\s+pagou|acerto\s+(50\/50|proporcional))\b/i.test(
    lower
  );
}

export async function calcularAcertoCasalWhatsApp(params: {
  ownerKeys: string[];
  mes?: string;
}): Promise<string> {
  await ensureSuperpoderesTables();
  const mes = params.mes || new Date().toISOString().slice(0, 7);

  const [perfilRows, lancs] = await Promise.all([
    db
      .$queryRawUnsafe<any[]>(
        `SELECT nome_preferido, renda_mensal, conjuge_nome, conjuge_telefone FROM financas_pessoais_perfil
         WHERE owner_key = ANY($1::text[]) LIMIT 1`,
        params.ownerKeys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<any[]>(
        `SELECT valor, descricao, pago_por, phone, compartilhado FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND data LIKE $2 AND COALESCE(escopo, 'pf') = 'pf'`,
        params.ownerKeys,
        `${mes}%`
      )
      .catch(() => []),
  ]);

  const compartilhados = lancs.filter((l) => l.compartilhado || detectarGastoCompartilhadoTexto(String(l.descricao || '')));
  if (compartilhados.length === 0) {
    return [
      `💑 *Modo Casal / Sócios — Acerto Justo (${mes})*`,
      `Ainda não há gastos marcados como compartilhados neste mês.`,
      ``,
      `💡 *Como usar:* basta mandar no WhatsApp com a palavra *"nosso"* ou *"da casa"*, por exemplo:`,
      `• _"Paguei 320 de mercado nosso"_`,
      `• _"Aluguel 1800 da casa"_`,
      ``,
      `No fim do mês, mande *"Acerto do casal"* que eu calculo o Pix exato para empatar 50/50!`,
    ].join('\n');
  }

  const nomeA = String(perfilRows[0]?.nome_preferido || 'Pessoa 1');
  const nomeB = String(perfilRows[0]?.conjuge_nome || 'Cônjuge / Parceiro(a)');
  const foneB = String(perfilRows[0]?.conjuge_telefone || '').replace(/\D/g, '').slice(-8);

  let totalA = 0;
  let totalB = 0;
  for (const l of compartilhados) {
    const val = Number(l.valor || 0);
    const pagador = String(l.pago_por || l.phone || '').replace(/\D/g, '').slice(-8);
    if (foneB && pagador && pagador === foneB) totalB += val;
    else totalA += val;
  }

  const totalGeral = Math.round((totalA + totalB) * 100) / 100;
  const metade = Math.round((totalGeral / 2) * 100) / 100;
  const diferenca = Math.round(Math.abs(totalA - metade) * 100) / 100;

  let linhaAcerto = `✅ *Vocês empataram!* Ninguém precisa transferir nada.`;
  if (diferenca >= 0.05) {
    const quemPaga = totalA < metade ? nomeA : nomeB;
    const quemRecebe = totalA < metade ? nomeB : nomeA;
    linhaAcerto = `💸 *Acerto 50/50:* *${quemPaga}* faz 1 Pix de *${fmtBRL(diferenca)}* para *${quemRecebe}* e fica tudo zerado!`;
  }

  return [
    `💑 *ACERTO DO CASAL — ${mes}*`,
    `• *Gastos da casa/casal:* ${compartilhados.length} item(ns) · Total *${fmtBRL(totalGeral)}*`,
    `• 👤 *${nomeA} pagou:* ${fmtBRL(totalA)}`,
    `• 👤 *${nomeB} pagou:* ${fmtBRL(totalB)}`,
    `• ⚖️ *Cota justa (50/50):* ${fmtBRL(metade)} cada`,
    ``,
    linhaAcerto,
  ].join('\n');
}

// ============================================================================
// 4. RADAR DE INFLAÇÃO PESSOAL (PREÇOS DE SUPERMERCADO MÊS A MÊS)
// ============================================================================

export function detectarPedidoInflacaoPessoal(texto: string): boolean {
  const lower = texto.toLowerCase();
  return /\b(infla[cç][aã]o\s+pessoal|radar\s+de\s+infla[cç][aã]o|quanto\s+subiu\s+o\s+mercado|comparar\s+pre[cç]os?\s+do\s+mercado|produtos?\s+que\s+mais\s+subiram)\b/i.test(
    lower
  );
}

/** Normaliza nome de produto de supermercado para comparação entre meses ("Café 500g" -> "cafe"). */
export function normalizarNomeProdutoMercado(nome: string): string {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:kg|g|ml|l|un|pct|cx)\b/gi, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

/** Registra itens de um cupom/compra de mercado e retorna alertas de variação de preço frente à última compra. */
export async function registrarItensMercadoEMedirInflacao(params: {
  ownerKey: string;
  itens: Array<{ nome: string; preco: number }>;
  local?: string;
  data?: string;
}): Promise<Array<{ produto: string; precoAnterior: number; precoAtual: number; variacaoPct: number }>> {
  await ensureSuperpoderesTables();
  const data = params.data || hojeBrasilia();
  const mes = data.slice(0, 7);
  const alertas: Array<{ produto: string; precoAnterior: number; precoAtual: number; variacaoPct: number }> = [];

  for (const it of params.itens) {
    const preco = Math.round((Number(it.preco) || 0) * 100) / 100;
    const norm = normalizarNomeProdutoMercado(it.nome);
    if (!norm || preco <= 0) continue;

    const anterior = await db
      .$queryRawUnsafe<Array<{ preco_unitario: number }>>(
        `SELECT preco_unitario FROM financas_pessoais_itens_mercado
         WHERE owner_key = $1 AND produto_norm = $2 AND data < $3
         ORDER BY data DESC LIMIT 1`,
        params.ownerKey,
        norm,
        data
      )
      .catch(() => []);

    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_itens_mercado (id, owner_key, produto_norm, produto_nome, preco_unitario, local, data, mes, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      norm,
      it.nome.trim().slice(0, 80),
      preco,
      (params.local || '').trim().slice(0, 60),
      data,
      mes
    );

    if (anterior[0]) {
      const precoAnt = Number(anterior[0].preco_unitario || 0);
      if (precoAnt > 0) {
        const variacaoPct = Math.round(((preco - precoAnt) / precoAnt) * 1000) / 10;
        if (Math.abs(variacaoPct) >= 5) {
          alertas.push({ produto: it.nome.trim(), precoAnterior: precoAnt, precoAtual: preco, variacaoPct });
        }
      }
    }
  }
  return alertas;
}

export async function gerarRelatorioInflacaoPessoal(ownerKeys: string[]): Promise<string> {
  await ensureSuperpoderesTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT produto_norm, produto_nome, preco_unitario, data FROM financas_pessoais_itens_mercado
       WHERE owner_key = ANY($1::text[])
       ORDER BY produto_norm ASC, data DESC`,
      ownerKeys
    )
    .catch(() => []);

  const porProduto = new Map<string, Array<{ nome: string; preco: number; data: string }>>();
  for (const r of rows) {
    const k = String(r.produto_norm);
    const arr = porProduto.get(k) || [];
    arr.push({ nome: String(r.produto_nome), preco: Number(r.preco_unitario || 0), data: String(r.data) });
    porProduto.set(k, arr);
  }

  const comparativos: Array<{ nome: string; atual: number; anterior: number; pct: number }> = [];
  for (const arr of porProduto.values()) {
    if (arr.length < 2) continue;
    const atual = arr[0];
    const anterior = arr[1];
    if (anterior.preco > 0) {
      const pct = Math.round(((atual.preco - anterior.preco) / anterior.preco) * 1000) / 10;
      comparativos.push({ nome: atual.nome, atual: atual.preco, anterior: anterior.preco, pct });
    }
  }

  if (comparativos.length === 0) {
    return [
      `🛒 *Radar de Inflação Pessoal*`,
      `Ainda preciso de pelo menos 2 compras do mesmo item em datas diferentes para medir sua inflação pessoal.`,
      ``,
      `💡 *Como alimentar:* mande a foto do cupom fiscal do supermercado ou digite: _"Itens do mercado: café 24,50, arroz 28,90, leite 5,80"_.`,
    ].join('\n');
  }

  comparativos.sort((a, b) => b.pct - a.pct);
  const media = Math.round((comparativos.reduce((a, b) => a + b.pct, 0) / comparativos.length) * 10) / 10;

  return [
    `🛒 *RADAR DE INFLAÇÃO PESSOAL*`,
    `Variação média da sua cesta: *${media >= 0 ? '+' : ''}${media}%* (${comparativos.length} produtos comparados)`,
    ``,
    ...comparativos.slice(0, 8).map((c) => {
      const icone = c.pct > 0 ? '📈' : '📉';
      return `${icone} *${c.nome}:* ${fmtBRL(c.anterior)} → *${fmtBRL(c.atual)}* (${c.pct >= 0 ? '+' : ''}${c.pct}%)`;
    }),
  ].join('\n');
}
