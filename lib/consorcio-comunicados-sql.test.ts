// PostgreSQL em memoria por padrao. CONSORCIO_SQL_TESTE=1 seleciona o teste externo com rollback.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));
vi.mock('./baileys-manager', () => ({ sendBaileysLiveMessage: vi.fn() }));
vi.mock('./consorcio-service', () => ({}));

const ativo = process.env.CONSORCIO_SQL_TESTE === '1';

describe('Fila de comunicados: SQL no Postgres (tabelas temporárias)', { timeout: 60_000 }, () => {
  let client: any;
  let repo: import('./consorcio-comunicados').RepositorioComunicados;

  beforeAll(async () => {
    if (ativo) {
      const dotenv = await import('dotenv');
      dotenv.config({ path: '.env', quiet: true } as any);
      const { Client } = await import('pg');
      client = new Client({ connectionString: process.env.DATABASE_URL, ssl: /railway|rlwy/.test(String(process.env.DATABASE_URL)) ? { rejectUnauthorized: false } : undefined });
      await client.connect();
    } else {
      const { PGlite } = await import('@electric-sql/pglite');
      const db = new PGlite();
      client = {
        async query(sql: string, args?: unknown[]) {
          const r = await db.query(sql, args);
          return { ...r, rowCount: r.affectedRows ?? r.rows.length };
        },
        end: () => db.close(),
      };
    }
    await client.query('BEGIN');
    await client.query('SET LOCAL search_path = pg_temp');
    await client.query(`CREATE TEMP TABLE consorcio_comunicados (
      id TEXT PRIMARY KEY, dono_user_id TEXT NOT NULL, texto TEXT NOT NULL DEFAULT '', anexo_nome TEXT NOT NULL DEFAULT '',
      anexo_tipo TEXT NOT NULL DEFAULT '', total INTEGER NOT NULL DEFAULT 0, enviados INTEGER NOT NULL DEFAULT 0,
      erros INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'enviando', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      concluido_em TIMESTAMPTZ, tipo TEXT NOT NULL DEFAULT 'comunicado', espera TEXT NOT NULL DEFAULT '', anexo_data TEXT NOT NULL DEFAULT ''
    )`);
    await client.query(`CREATE TEMP TABLE consorcio_comunicados_itens (
      id TEXT PRIMARY KEY, comunicado_id TEXT NOT NULL, ordem INTEGER NOT NULL, jid TEXT NOT NULL, texto TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'fila', enviado_em TIMESTAMPTZ, UNIQUE (comunicado_id, jid)
    )`);
    const { repositorioComunicadosSql } = await import('./consorcio-comunicados');
    repo = repositorioComunicadosSql({
      executar: async (sql, ...args) => (await client.query(sql, args)).rowCount ?? 0,
      consultar: async (sql, ...args) => (await client.query(sql, args)).rows,
    });
  }, 30000);

  afterAll(async () => {
    if (!client) return;
    await client.query('ROLLBACK').catch(() => {});
    await client.end().catch(() => {});
  });

  it('cria, enfileira (com grupo repetido e mais de um lote), envia, retoma e cancela', async () => {
    const itens = Array.from({ length: 450 }, (_, i) => ({ jid: `g${i}@g.us`, texto: `Olá ${i}` }));
    itens.push({ jid: 'g0@g.us', texto: 'repetido' });
    await repo.criar({ id: 'com_t1', donoUserId: 'u-teste', texto: 'x', anexoData: 'data:image/jpeg;base64,AAA', anexoNome: 'a.jpg', anexoTipo: 'image', total: 450, tipo: 'comunicado' });
    expect(await repo.donoTemEnvioPendente('u-teste')).toBe(true);
    expect(await repo.pendentes()).toEqual([]);
    await repo.inserirItens('com_t1', itens);
    await repo.ativar('com_t1');
    expect(await repo.pendentes()).toEqual(['com_t1']);
    expect((await client.query(`SELECT COUNT(*)::int n FROM consorcio_comunicados_itens`)).rows[0].n).toBe(450);

    const cab = await repo.carregar('com_t1');
    expect(cab).toMatchObject({ donoUserId: 'u-teste', status: 'enviando', anexoTipo: 'image', anexoData: 'data:image/jpeg;base64,AAA' });
    expect(await repo.statusAtual('com_t1')).toBe('enviando');

    const p1 = await repo.proximoItem('com_t1');
    expect(p1).toEqual({ id: 'com_t1_0', jid: 'g0@g.us', texto: 'Olá 0' });
    expect(await repo.reservarItem(p1!.id)).toBe(true);
    expect(await repo.reservarItem(p1!.id)).toBe(false);
    await repo.concluirItem(p1!.id, true);

    // Queda no meio do 2º: fica "enviando" e vira erro na retomada
    const p2 = await repo.proximoItem('com_t1');
    expect(p2!.jid).toBe('g1@g.us');
    await repo.reservarItem(p2!.id);
    await repo.encerrarIncertos('com_t1');
    expect((await repo.proximoItem('com_t1'))!.jid).toBe('g2@g.us');

    await repo.atualizarContadores('com_t1');
    await repo.marcarEspera('com_t1', 'whatsapp');
    let row = (await client.query(`SELECT enviados, erros, espera FROM consorcio_comunicados WHERE id = 'com_t1'`)).rows[0];
    expect(row).toEqual({ enviados: 1, erros: 1, espera: 'whatsapp' });

    expect(await repo.cancelar('u-outro', 'com_t1')).toBe(false);
    expect(await repo.cancelar('u-teste', 'com_t1')).toBe(true);
    expect(await repo.proximoItem('com_t1')).toBeNull();
    expect(await repo.donoTemEnvioPendente('u-teste')).toBe(false);
    row = (await client.query(`SELECT status, anexo_data FROM consorcio_comunicados WHERE id = 'com_t1'`)).rows[0];
    expect(row).toEqual({ status: 'cancelado', anexo_data: '' });
    // Cancelado não volta a "concluido"
    await repo.finalizar('com_t1', 'concluido');
    expect(await repo.statusAtual('com_t1')).toBe('cancelado');
  });

  it('finaliza limpando o anexo; preparando antigo vira interrompido', async () => {
    await repo.criar({ id: 'com_t2', donoUserId: 'u-teste2', texto: 'x', anexoData: 'data:application/pdf;base64,AAA', anexoNome: 'a.pdf', anexoTipo: 'document', total: 1, tipo: 'assembleia' });
    await repo.inserirItens('com_t2', [{ jid: 'z@g.us', texto: '' }]);
    await repo.ativar('com_t2');
    const it2 = await repo.proximoItem('com_t2');
    await repo.reservarItem(it2!.id);
    await repo.concluirItem(it2!.id, false);
    await repo.atualizarContadores('com_t2');
    await repo.finalizar('com_t2', 'concluido');
    const row = (await client.query(`SELECT status, anexo_data, erros, concluido_em IS NOT NULL AS fim FROM consorcio_comunicados WHERE id = 'com_t2'`)).rows[0];
    expect(row).toEqual({ status: 'concluido', anexo_data: '', erros: 1, fim: true });
    // Assembleia não bloqueia comunicado
    expect(await repo.donoTemEnvioPendente('u-teste2')).toBe(false);

    await repo.criar({ id: 'com_t3', donoUserId: 'u-teste3', texto: 'x', anexoData: '', anexoNome: '', anexoTipo: '', total: 0, tipo: 'comunicado' });
    await client.query(`UPDATE consorcio_comunicados SET created_at = NOW() - INTERVAL '1 hour' WHERE id = 'com_t3'`);
    expect(await repo.donoTemEnvioPendente('u-teste3')).toBe(false);
    await repo.limparPreparandoAntigos();
    expect(await repo.statusAtual('com_t3')).toBe('interrompido');
  });

  it('SQL das rodadas (lembretes e avisos retomados)', async () => {
    await client.query(`CREATE TEMP TABLE consorcio_rodadas (
      chave TEXT PRIMARY KEY, dia TEXT NOT NULL, tarefa TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'rodando',
      tentativas INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), concluido_em TIMESTAMPTZ)`);
    const inserir = (retomada: boolean) =>
      client.query(
        `INSERT INTO consorcio_rodadas (chave, dia, tarefa, status) VALUES ($1, $2, $3, 'rodando')
         ON CONFLICT (chave) DO UPDATE SET status = 'rodando', concluido_em = NULL,
           tentativas = consorcio_rodadas.tentativas + ${retomada ? 1 : 0}`,
        ['2026-12-21|rotina', '2026-12-21', 'rotina']
      );
    await inserir(false);
    await inserir(true);
    await client.query(`INSERT INTO consorcio_rodadas (chave, dia, tarefa) VALUES ('2026-12-20|vencimento:manha', '2026-12-20', 'vencimento:manha')`);
    await client.query(
      `UPDATE consorcio_rodadas SET status = 'abandonada', concluido_em = NOW()
        WHERE status = 'rodando' AND (dia <> $1 OR tentativas >= 5)`,
      ['2026-12-21']
    );
    const rows = (await client.query(`SELECT tarefa, status, tentativas FROM consorcio_rodadas ORDER BY chave`)).rows;
    expect(rows).toEqual([
      { tarefa: 'vencimento:manha', status: 'abandonada', tentativas: 1 },
      { tarefa: 'rotina', status: 'rodando', tentativas: 2 },
    ]);
  });
});
