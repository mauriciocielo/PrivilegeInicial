// ============================================================
// OPEN FINANCE BRASIL — INTEGRAÇÃO PLUGGY (PF & PJ / BPO)
// ============================================================
// Autenticação Pluggy REST API v1, geração de Connect Token,
// sincronização de Contas, Saldos, Extratos (com deduplicação),
// Cartões de Crédito, Investimentos e comandos WhatsApp.

import crypto from 'crypto';
import db from './prisma';
import {
  CATEGORIAS_DEDUTIVEIS_IRPF,
  ensureFinancasPessoaisTables,
  inferirCategoria,
  normalizarOwnerKeyTelefone,
  resolverChavesFinancasUsuario,
} from './financas-pessoais';
import { ensureFinancasWealthTables } from './financas-pessoais-wealth';
import { apenasDigitos } from './nfse/dps';

const PLUGGY_BASE_URL = (process.env.PLUGGY_API_URL || 'https://api.pluggy.ai').replace(/\/$/, '');

let cachedApiKey: { key: string; expiresAt: number } | null = null;
let tabelasOpenFinanceGarantidas = false;

function getPluggyCredentials() {
  return {
    clientId: (process.env.PLUGGY_CLIENT_ID || process.env.CLIENT_ID || '').trim(),
    clientSecret: (process.env.PLUGGY_CLIENT_SECRET || process.env.CLIENT_SECRET || '').trim(),
  };
}

export function isPluggyConfigured(): boolean {
  const { clientId, clientSecret } = getPluggyCredentials();
  return Boolean(clientId && clientSecret);
}

export async function ensureOpenFinanceTables() {
  if (tabelasOpenFinanceGarantidas) return;
  await ensureFinancasPessoaisTables();

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS open_finance_conexoes (
      id TEXT PRIMARY KEY,
      item_id TEXT UNIQUE NOT NULL,
      user_id TEXT NOT NULL,
      owner_key TEXT NOT NULL,
      escopo TEXT NOT NULL DEFAULT 'pf',
      empresa_id TEXT NOT NULL DEFAULT '',
      instituicao_nome TEXT NOT NULL DEFAULT 'Banco',
      instituicao_logo TEXT NOT NULL DEFAULT '',
      connector_id INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'UPDATED',
      ultimo_sync_em TIMESTAMP,
      consentimento_expira_em TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_of_conexoes_user ON open_finance_conexoes(user_id)`
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_of_conexoes_owner ON open_finance_conexoes(owner_key)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS open_finance_contas (
      id TEXT PRIMARY KEY,
      account_id TEXT UNIQUE NOT NULL,
      item_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      owner_key TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'BANK',
      subtipo TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL DEFAULT 'Conta',
      numero TEXT NOT NULL DEFAULT '',
      moeda TEXT NOT NULL DEFAULT 'BRL',
      saldo DOUBLE PRECISION NOT NULL DEFAULT 0,
      limite_credito DOUBLE PRECISION NOT NULL DEFAULT 0,
      limite_disponivel DOUBLE PRECISION NOT NULL DEFAULT 0,
      fatura_fechamento TEXT NOT NULL DEFAULT '',
      fatura_vencimento TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_of_contas_item ON open_finance_contas(item_id)`
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_of_contas_owner ON open_finance_contas(owner_key)`
  );

  // Coluna external_id nos lançamentos PF para deduplicação exata do Open Finance
  await db.$executeRawUnsafe(
    `ALTER TABLE financas_pessoais_lancamentos ADD COLUMN IF NOT EXISTS external_id TEXT`
  );
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_lanc_ext ON financas_pessoais_lancamentos(owner_key, external_id)`
  );

  tabelasOpenFinanceGarantidas = true;
}

export async function getPluggyApiKey(): Promise<string> {
  const now = Date.now();
  if (cachedApiKey && cachedApiKey.expiresAt > now) {
    return cachedApiKey.key;
  }

  const { clientId, clientSecret } = getPluggyCredentials();
  if (!clientId || !clientSecret) {
    throw new Error('Open Finance (Pluggy) ainda não está configurado no servidor (PLUGGY_CLIENT_ID / PLUGGY_CLIENT_SECRET).');
  }

  const res = await fetch(`${PLUGGY_BASE_URL}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, clientSecret }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Falha ao autenticar no Pluggy (HTTP ${res.status}): ${errTxt.slice(0, 200)}`);
  }

  const data = await res.json();
  const apiKey = String(data?.apiKey || '');
  if (!apiKey) throw new Error('Pluggy não retornou apiKey válida.');

  cachedApiKey = { key: apiKey, expiresAt: now + 90 * 60 * 1000 };
  return apiKey;
}

async function pluggyFetch<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const apiKey = await getPluggyApiKey();
  const res = await fetch(`${PLUGGY_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey,
      ...(init.headers || {}),
    },
    signal: init.signal || AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`Erro Pluggy ${path} (HTTP ${res.status}): ${errTxt.slice(0, 220)}`);
  }

  if (res.status === 204) return {} as T;
  return (await res.json()) as T;
}

export async function criarConnectTokenPluggy(params: {
  clientUserId: string;
  webhookUrl?: string;
  itemId?: string;
}): Promise<{ accessToken: string }> {
  const options: Record<string, any> = {
    clientUserId: params.clientUserId,
    avoidDuplicates: true,
  };
  if (params.webhookUrl && params.webhookUrl.startsWith('https://')) {
    options.webhookUrl = params.webhookUrl;
  }

  const body: Record<string, any> = { options };
  if (params.itemId) body.itemId = params.itemId;

  const data = await pluggyFetch<{ accessToken: string }>('/connect_token', {
    method: 'POST',
    body: JSON.stringify(body),
  });

  if (!data?.accessToken) {
    throw new Error('Pluggy não retornou accessToken para o Connect Widget.');
  }
  return { accessToken: data.accessToken };
}

export async function dispararAtualizacaoItemPluggy(itemId: string) {
  return pluggyFetch(`/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify({}),
  });
}

export async function removerItemPluggy(itemId: string) {
  return pluggyFetch(`/items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

/**
 * Sincroniza completamente um item Pluggy (banco conectado):
 * 1. Metadados do banco (`open_finance_conexoes`)
 * 2. Contas, saldos e limites de cartão (`open_finance_contas`)
 * 3. Lançamentos dos últimos 60 dias em `financas_pessoais_lancamentos` (com deduplicação exata!)
 * 4. Cartões de crédito e investimentos em `financas_pessoais_cartoes` / `financas_pessoais_patrimonio`
 */
export async function sincronizarItemOpenFinance(params: {
  itemId: string;
  userId: string;
  ownerKey?: string;
  escopo?: 'pf' | 'pj';
  empresaId?: string;
  diasExtrato?: number;
}): Promise<{
  instituicao: string;
  status: string;
  contasSincronizadas: number;
  lancamentosNovos: number;
  investimentosNovos: number;
}> {
  await Promise.all([ensureOpenFinanceTables(), ensureFinancasWealthTables()]);

  const itemId = String(params.itemId || '').trim();
  if (!itemId) throw new Error('itemId obrigatório.');

  const resolvedKeys = await resolverChavesFinancasUsuario(params.userId);
  const ownerKey = params.ownerKey || resolvedKeys.primaryKey;
  const escopo = params.escopo === 'pj' ? 'pj' : 'pf';
  const empresaId = String(params.empresaId || '');
  const dias = Math.min(180, Math.max(7, params.diasExtrato || 60));

  // 1. Busca detalhes do Item no Pluggy
  const item = await pluggyFetch<any>(`/items/${encodeURIComponent(itemId)}`);
  const instituicao = String(item?.connector?.name || 'Banco Conectado');
  const instituicaoLogo = String(item?.connector?.imageUrl || '');
  const connectorId = Number(item?.connector?.id || 0);
  const status = String(item?.status || 'UPDATED');
  const expiraEm = item?.consentExpiresAt ? String(item.consentExpiresAt).slice(0, 10) : '';

  const connId = crypto.randomUUID();
  await db.$executeRawUnsafe(
    `INSERT INTO open_finance_conexoes
      (id, item_id, user_id, owner_key, escopo, empresa_id, instituicao_nome, instituicao_logo, connector_id, status, ultimo_sync_em, consentimento_expira_em, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), $11, NOW(), NOW())
     ON CONFLICT (item_id) DO UPDATE SET
       instituicao_nome = EXCLUDED.instituicao_nome,
       instituicao_logo = EXCLUDED.instituicao_logo,
       status = EXCLUDED.status,
       ultimo_sync_em = NOW(),
       consentimento_expira_em = COALESCE(NULLIF(EXCLUDED.consentimento_expira_em, ''), open_finance_conexoes.consentimento_expira_em),
       updated_at = NOW()`,
    connId,
    itemId,
    params.userId,
    ownerKey,
    escopo,
    empresaId,
    instituicao,
    instituicaoLogo,
    connectorId,
    status,
    expiraEm
  );

  // 2. Busca Contas & Cartões do Item
  const accountsRes = await pluggyFetch<{ results?: any[] }>(`/accounts?itemId=${encodeURIComponent(itemId)}`);
  const accounts = Array.isArray(accountsRes?.results) ? accountsRes.results : [];

  const fromDate = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const toDate = new Date().toISOString().slice(0, 10);

  let lancamentosNovos = 0;

  for (const acc of accounts) {
    const accountId = String(acc.id || '');
    if (!accountId) continue;

    const tipoAcc = String(acc.type || 'BANK').toUpperCase();
    const subtipoAcc = String(acc.subtype || '');
    const nomeAcc = String(acc.name || instituicao);
    const numeroAcc = String(acc.number || '');
    const moedaAcc = String(acc.currencyCode || 'BRL');
    const saldoAcc = Number(acc.balance || 0);
    const limiteCred = Number(acc.creditData?.creditLimit || 0);
    const limiteDisp = Number(acc.creditData?.availableCreditLimit || 0);
    const fatFech = acc.creditData?.balanceCloseDate ? String(acc.creditData.balanceCloseDate).slice(0, 10) : '';
    const fatVenc = acc.creditData?.balanceDueDate ? String(acc.creditData.balanceDueDate).slice(0, 10) : '';

    await db.$executeRawUnsafe(
      `INSERT INTO open_finance_contas
        (id, account_id, item_id, user_id, owner_key, tipo, subtipo, nome, numero, moeda, saldo, limite_credito, limite_disponivel, fatura_fechamento, fatura_vencimento, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
       ON CONFLICT (account_id) DO UPDATE SET
         nome = EXCLUDED.nome,
         saldo = EXCLUDED.saldo,
         limite_credito = EXCLUDED.limite_credito,
         limite_disponivel = EXCLUDED.limite_disponivel,
         fatura_fechamento = EXCLUDED.fatura_fechamento,
         fatura_vencimento = EXCLUDED.fatura_vencimento,
         updated_at = NOW()`,
      crypto.randomUUID(),
      accountId,
      itemId,
      params.userId,
      ownerKey,
      tipoAcc,
      subtipoAcc,
      nomeAcc,
      numeroAcc,
      moedaAcc,
      saldoAcc,
      limiteCred,
      limiteDisp,
      fatFech,
      fatVenc
    );

    // Se for cartão de crédito PF e ainda não estiver cadastrado na aba Cartões, cadastra automaticamente
    if (escopo === 'pf' && tipoAcc === 'CREDIT' && limiteCred > 0) {
      const jaTemCartao = await db.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_cartoes WHERE owner_key = ANY($1::text[]) AND LOWER(nome) = LOWER($2) LIMIT 1`,
        resolvedKeys.allKeys,
        nomeAcc
      );
      if (jaTemCartao.length === 0) {
        const diaFech = fatFech ? Math.min(31, Math.max(1, Number(fatFech.slice(8, 10)) || 10)) : 10;
        const diaVenc = fatVenc ? Math.min(31, Math.max(1, Number(fatVenc.slice(8, 10)) || 17)) : 17;
        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_cartoes (id, owner_key, nome, banco, limite_total, dia_fechamento, dia_vencimento, cor, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, '#600000', NOW())`,
          crypto.randomUUID(),
          ownerKey,
          nomeAcc.slice(0, 60),
          instituicao.slice(0, 40),
          limiteCred,
          diaFech,
          diaVenc
        );
      }
    }

    // 3. Sincroniza Transações da conta (apenas PF lança em financas_pessoais_lancamentos)
    if (escopo === 'pf') {
      try {
        const txRes = await pluggyFetch<{ results?: any[] }>(
          `/transactions?accountId=${encodeURIComponent(accountId)}&from=${fromDate}&to=${toDate}&pageSize=200`
        );
        const txs = Array.isArray(txRes?.results) ? txRes.results : [];

        for (const tx of txs) {
          const txId = String(tx.id || '');
          const rawAmount = Number(tx.amount || 0);
          if (!txId || !rawAmount) continue;

          const dataTx = tx.date ? String(tx.date).slice(0, 10) : toDate;
          const descricaoTx = String(tx.description || tx.descriptionRaw || 'Movimentação Open Finance')
            .trim()
            .slice(0, 140);
          const txType = String(tx.type || '').toUpperCase();
          const ehReceita =
            tipoAcc === 'CREDIT' ? rawAmount < 0 : txType === 'CREDIT' || (!txType && rawAmount > 0);
          const valorAbs = Math.round(Math.abs(rawAmount) * 100) / 100;
          if (valorAbs <= 0) continue;

          // Deduplicação dupla: 1) mesmo external_id do Pluggy OU 2) mesmo owner + data + valor (evita duplicar gasto já mandado no WhatsApp!)
          const dup = await db.$queryRawUnsafe<Array<{ id: string }>>(
            `SELECT id FROM financas_pessoais_lancamentos
             WHERE owner_key = ANY($1::text[])
               AND (external_id = $2 OR (data = $3 AND ABS(valor - $4) < 0.02 AND tipo = $5))
             LIMIT 1`,
            resolvedKeys.allKeys,
            `pluggy:${txId}`,
            dataTx,
            valorAbs,
            ehReceita ? 'receita' : 'despesa'
          );
          if (dup.length > 0) continue;

          const categoria = ehReceita
            ? inferirCategoria(descricaoTx, 'receita')
            : inferirCategoria(`${descricaoTx} ${String(tx.category || '')}`, 'despesa');
          const formaPagamento =
            tipoAcc === 'CREDIT'
              ? 'Crédito'
              : /\bpix\b/i.test(descricaoTx)
              ? 'PIX'
              : /\bboleto\b/i.test(descricaoTx)
              ? 'Boleto'
              : 'Débito';
          const dedutivelIrpf = !ehReceita && CATEGORIAS_DEDUTIVEIS_IRPF.has(categoria);

          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_lancamentos
              (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, external_id, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pago', $11, 'open_finance', $12, NOW())`,
            crypto.randomUUID(),
            ownerKey,
            params.userId,
            resolvedKeys.phone,
            ehReceita ? 'receita' : 'despesa',
            valorAbs,
            categoria,
            formaPagamento,
            descricaoTx,
            dataTx,
            dedutivelIrpf,
            `pluggy:${txId}`
          );
          lancamentosNovos++;
        }
      } catch (err) {
        console.warn(`[OpenFinance] Aviso ao sincronizar transações da conta ${accountId}:`, err);
      }
    }
  }

  // 4. Sincroniza Investimentos (se houver, no PF)
  let investimentosNovos = 0;
  if (escopo === 'pf') {
    try {
      const invRes = await pluggyFetch<{ results?: any[] }>(`/investments?itemId=${encodeURIComponent(itemId)}`);
      const invs = Array.isArray(invRes?.results) ? invRes.results : [];
      for (const inv of invs) {
        const nomeInv = String(inv.name || inv.code || 'Investimento').trim().slice(0, 80);
        const valorAtual = Number(inv.balance || 0);
        const valorAplicado = Number(inv.amountOriginal || inv.amount || valorAtual);
        if (valorAtual <= 0 && valorAplicado <= 0) continue;

        const tipoInv = String(inv.type || '').toUpperCase();
        const classe =
          tipoInv.includes('EQUITY') || tipoInv.includes('ETF') || tipoInv.includes('STOCK')
            ? 'bolsa'
            : tipoInv.includes('MUTUAL_FUND') || tipoInv.includes('FUND')
            ? 'fundos'
            : 'renda_fixa';

        const jaExiste = await db.$queryRawUnsafe<Array<{ id: string }>>(
          `SELECT id FROM financas_pessoais_patrimonio WHERE owner_key = ANY($1::text[]) AND LOWER(nome) = LOWER($2) LIMIT 1`,
          resolvedKeys.allKeys,
          nomeInv
        );
        if (jaExiste.length > 0) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_patrimonio SET valor_atual = $1, updated_at = NOW() WHERE id = $2`,
            valorAtual,
            jaExiste[0].id
          );
        } else {
          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_patrimonio
              (id, owner_key, classe, nome, instituicao, quantidade, valor_aplicado, valor_atual, taxa_ou_detalhe, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, 1, $6, $7, $8, NOW(), NOW())`,
            crypto.randomUUID(),
            ownerKey,
            classe,
            nomeInv,
            instituicao.slice(0, 50),
            valorAplicado,
            valorAtual,
            inv.annualRate ? `${inv.annualRate}% a.a. (Open Finance)` : 'Open Finance'
          );
          investimentosNovos++;
        }
      }
    } catch {
      // Nem todo banco retorna investimentos
    }
  }

  return {
    instituicao,
    status,
    contasSincronizadas: accounts.length,
    lancamentosNovos,
    investimentosNovos,
  };
}

/**
 * Consulta saldos bancários e limites de cartão sincronizados via Open Finance para responder no WhatsApp!
 */
export async function obterSaldosOpenFinancePorTelefone(cleanPhone: string): Promise<{
  conectado: boolean;
  conexoes: Array<{ itemId: string; instituicao: string; status: string; ultimoSync: string }>;
  contas: Array<{
    instituicao: string;
    tipo: string;
    nome: string;
    saldo: number;
    limiteCredito: number;
    limiteDisponivel: number;
  }>;
  saldoTotalBancos: number;
}> {
  await ensureOpenFinanceTables();
  const ownerKey = normalizarOwnerKeyTelefone(cleanPhone);
  const sufixo = apenasDigitos(cleanPhone || '').slice(-8);

  const connRows = await db.$queryRawUnsafe<any[]>(
    `SELECT c.item_id, c.instituicao_nome, c.status, c.ultimo_sync_em
     FROM open_finance_conexoes c
     LEFT JOIN "User" u ON u.id = c.user_id
     WHERE c.owner_key = $1
        OR ($2 <> '' AND RIGHT(REGEXP_REPLACE(COALESCE(u.phone, ''), '[^0-9]', '', 'g'), 8) = $2)
     ORDER BY c.updated_at DESC`,
    ownerKey,
    sufixo
  );

  if (connRows.length === 0) {
    return { conectado: false, conexoes: [], contas: [], saldoTotalBancos: 0 };
  }

  const itemIds = connRows.map((c) => String(c.item_id));
  const instMap = new Map<string, string>(connRows.map((c) => [String(c.item_id), String(c.instituicao_nome)]));

  const accRows = await db.$queryRawUnsafe<any[]>(
    `SELECT item_id, tipo, nome, saldo, limite_credito, limite_disponivel
     FROM open_finance_contas
     WHERE item_id = ANY($1::text[])
     ORDER BY tipo ASC, saldo DESC`,
    itemIds
  );

  const contas = accRows.map((a) => ({
    instituicao: instMap.get(String(a.item_id)) || 'Banco',
    tipo: String(a.tipo || 'BANK'),
    nome: String(a.nome || 'Conta'),
    saldo: Number(a.saldo || 0),
    limiteCredito: Number(a.limite_credito || 0),
    limiteDisponivel: Number(a.limite_disponivel || 0),
  }));

  const saldoTotalBancos = contas
    .filter((c) => c.tipo === 'BANK')
    .reduce((acc, c) => acc + c.saldo, 0);

  return {
    conectado: true,
    conexoes: connRows.map((c) => ({
      itemId: String(c.item_id),
      instituicao: String(c.instituicao_nome),
      status: String(c.status),
      ultimoSync: c.ultimo_sync_em ? new Date(c.ultimo_sync_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '',
    })),
    contas,
    saldoTotalBancos: Math.round(saldoTotalBancos * 100) / 100,
  };
}
