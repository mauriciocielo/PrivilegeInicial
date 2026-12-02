// ============================================================
// LGPD NO SISTEMA (empresas, escritórios parceiros, consultores)
// ============================================================
// 1. Aceite registrado dos Termos de Uso e da Política de Privacidade (versão, data, IP, navegador).
//    Trocar VERSAO_TERMO_SISTEMA pede novo aceite a todos. O texto jurídico (/termos e /privacidade)
//    precisa de revisão de advogado, inclusive o papel de operador da Privilege para os escritórios.
// 2. Exportação de todos os dados de uma empresa (portabilidade, art. 18), sem segredos.
// 3. Registro de quem exportou ou acessou dados em massa (sistema_log_dados).
// Os clientes só do Privilege Léo têm termo próprio (lib/leo-lgpd.ts) e ficam fora daqui.

import crypto from 'crypto';
import db from './prisma';

export const VERSAO_TERMO_SISTEMA = '2026-12-01';

let tabelasOk = false;
export async function ensureLgpdSistemaTables() {
  if (tabelasOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS sistema_aceites_termo (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      versao TEXT NOT NULL,
      papel TEXT NOT NULL DEFAULT '',
      ip TEXT,
      user_agent TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_sis_aceite_user ON sistema_aceites_termo(user_id, versao)`);
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS sistema_log_dados (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL DEFAULT '',
      empresa_id TEXT,
      acao TEXT NOT NULL,
      detalhes TEXT NOT NULL DEFAULT '',
      ip TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_sis_log_emp ON sistema_log_dados(empresa_id, created_at DESC)`);
  tabelasOk = true;
}

/** Quem precisa aceitar o termo do sistema: todo mundo, menos o cliente que só usa o Léo (sem empresas). */
export function precisaTermoDoSistema(sessao: { role: string; empresaIds?: string[] }): boolean {
  return !(sessao.role === 'cliente' && (sessao.empresaIds || []).length === 0);
}

export async function aceitouTermoSistema(userId: string): Promise<boolean> {
  await ensureLgpdSistemaTables();
  const r = await db.$queryRawUnsafe<Array<{ n: number }>>(
    `SELECT COUNT(*)::int AS n FROM sistema_aceites_termo WHERE user_id = $1 AND versao = $2`,
    userId,
    VERSAO_TERMO_SISTEMA
  );
  return Number(r[0]?.n || 0) > 0;
}

export async function registrarAceiteTermoSistema(p: { userId: string; papel: string; ip?: string | null; userAgent?: string | null }) {
  await ensureLgpdSistemaTables();
  if (await aceitouTermoSistema(p.userId)) return;
  await db.$executeRawUnsafe(
    `INSERT INTO sistema_aceites_termo (id, user_id, versao, papel, ip, user_agent, created_at) VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
    crypto.randomUUID(),
    p.userId,
    VERSAO_TERMO_SISTEMA,
    p.papel,
    p.ip ? String(p.ip).slice(0, 80) : null,
    p.userAgent ? String(p.userAgent).slice(0, 300) : null
  );
}

export async function registrarLogDados(p: { userId: string; userEmail?: string; empresaId?: string | null; acao: string; detalhes?: string; ip?: string | null }) {
  await ensureLgpdSistemaTables();
  await db.$executeRawUnsafe(
    `INSERT INTO sistema_log_dados (id, user_id, user_email, empresa_id, acao, detalhes, ip, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
    crypto.randomUUID(),
    p.userId,
    p.userEmail || '',
    p.empresaId || null,
    p.acao,
    String(p.detalhes || '').slice(0, 1000),
    p.ip ? String(p.ip).slice(0, 80) : null
  );
}

/** Colunas que nunca saem numa exportação: senhas, certificados, chaves e tokens. */
export function colunaSecreta(nome: string): boolean {
  return /senha|password|secret|token|api_?key|pfx|certificado_?(data|base64|arquivo|conteudo)|cert_?(data|pfx|senha|base64)|private|chave_?privada|two_?factor|backup_?codes/i.test(
    nome
  );
}

const nomeSeguro = (n: string) => /^[A-Za-z0-9_]+$/.test(n);
const LIMITE_LINHAS_POR_TABELA = 20000;

/**
 * Todos os dados de uma empresa, de todas as tabelas com coluna "empresaId"/"empresa_id",
 * sem colunas secretas. Inclui o cadastro da empresa.
 */
export async function exportarDadosEmpresa(empresaId: string): Promise<{
  geradoEm: string;
  empresaId: string;
  tabelas: Record<string, { linhas: number; truncado: boolean; dados: any[] }>;
  removidoPorSeguranca: string[];
}> {
  const colunas = await db.$queryRawUnsafe<Array<{ table_name: string; column_name: string }>>(
    `SELECT table_name, column_name FROM information_schema.columns
     WHERE table_schema = current_schema()`
  );
  const porTabela = new Map<string, string[]>();
  for (const c of colunas) {
    const arr = porTabela.get(c.table_name) || [];
    arr.push(c.column_name);
    porTabela.set(c.table_name, arr);
  }

  const tabelas: Record<string, { linhas: number; truncado: boolean; dados: any[] }> = {};
  const removidas = new Set<string>();
  const consultar = async (tabela: string, colunaFiltro: string) => {
    const cols = (porTabela.get(tabela) || []).filter(nomeSeguro);
    const visiveis = cols.filter((c) => {
      if (colunaSecreta(c)) {
        removidas.add(`${tabela}.${c}`);
        return false;
      }
      return true;
    });
    if (!visiveis.length || !nomeSeguro(tabela) || !nomeSeguro(colunaFiltro)) return;
    const rows = await db
      .$queryRawUnsafe<any[]>(
        `SELECT ${visiveis.map((c) => `"${c}"`).join(', ')} FROM "${tabela}" WHERE "${colunaFiltro}"::text = $1 LIMIT ${LIMITE_LINHAS_POR_TABELA + 1}`,
        empresaId
      )
      .catch(() => [] as any[]);
    if (rows.length) {
      tabelas[tabela] = {
        linhas: Math.min(rows.length, LIMITE_LINHAS_POR_TABELA),
        truncado: rows.length > LIMITE_LINHAS_POR_TABELA,
        dados: rows.slice(0, LIMITE_LINHAS_POR_TABELA),
      };
    }
  };

  if (porTabela.has('Empresa')) await consultar('Empresa', 'id');
  for (const [tabela, cols] of porTabela) {
    const filtro = cols.find((c) => c === 'empresaId' || c === 'empresa_id');
    if (filtro) await consultar(tabela, filtro);
  }

  return {
    geradoEm: new Date().toISOString(),
    empresaId,
    tabelas,
    removidoPorSeguranca: Array.from(removidas).sort(),
  };
}
