import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { catalogoTransferencia, transferirCarteira, type BancoTransferencia } from './consorcio-transferencia';

const db = new PGlite();
const q: BancoTransferencia = async (sql, args) => (await db.query<Record<string,any>>(sql, args)).rows;
const selecao = { origem: 'a', destino: 'b', vendedor: 'v' };
const confirmar = (token: string) => db.transaction(tx => transferirCarteira(
  async (sql, args) => (await tx.query<Record<string,any>>(sql,args)).rows, 'adm', selecao, { token, nomeDestino: 'Destino' }));

beforeAll(async () => {
  await db.exec(`
    CREATE TABLE "User"(id text primary key,name text,role text,"empresaIds" text[],"allowedRoutes" text[]);
    INSERT INTO "User" VALUES ('adm','Admin','administrador','{}','{}'),
      ('a','Consultor A','cliente','{1}','{somente-consorcio}'), ('b','Consultor B','cliente','{2}','{somente-consorcio}');
    CREATE TABLE "Empresa"(id text primary key,"razaoSocial" text);
    INSERT INTO "Empresa" VALUES ('1','Origem'), ('2','Destino');
    CREATE TABLE consorcio_config(dono_user_id text, gestor_user_id text);
    CREATE TABLE consorcio_vendedores(id text primary key, nome text, dono_user_id text);
    INSERT INTO consorcio_vendedores VALUES ('v','Equipe fictícia','a');
    CREATE TABLE consorcio_clientes(id text primary key,dono_user_id text,vendedor_id text,nome text,telefone text,
      cpf_cnpj text default '',data_aniversario date default '1990-12-31',updated_at timestamptz,vendedor_nome text,
      whatsapp_grupo_jid text default 'anterior', whatsapp_grupo_nome text);
    CREATE TABLE consorcio_cotas(id text primary key,cliente_id text,dono_user_id text,vendedor_id text,grupo text,
      cota text,status text,updated_at timestamptz,vendedor_nome text,whatsapp_grupo_jid text,whatsapp_grupo_nome text,administradora_id text);
    CREATE TABLE consorcio_boletos(id text primary key,cliente_id text,cota_id text,dono_user_id text,status_envio text,
      pago_em date,destino_jid text,destino_nome text,lote_id text,wa_msg_id text,lido_por text,pdf_data text);
    CREATE TABLE consorcio_reunioes(id text,cliente_id text,dono_user_id text,status text,updated_at timestamptz,meet_link text,google_event_id text);
    CREATE TABLE whatsapp_outbox(owner_id text,status text);
  `);
}, 30000);
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec(`
    TRUNCATE consorcio_clientes,consorcio_cotas,consorcio_boletos,whatsapp_outbox,consorcio_config;
    INSERT INTO consorcio_clientes(id,dono_user_id,vendedor_id,nome,telefone)
      VALUES ('c','a','v','Ana Teste','11900000001'), ('outro','a','','Nome diferente','');
    INSERT INTO consorcio_cotas(id,cliente_id,dono_user_id,vendedor_id,grupo,cota,status)
      VALUES ('ct','c','a','v','001','002','contemplada');
    INSERT INTO consorcio_boletos(id,cliente_id,cota_id,dono_user_id,status_envio,pago_em,destino_jid)
      VALUES ('bol','c','ct','a','enviado','2026-12-01','antigo@g.us');
  `);
});

it('impede consultor, mesma empresa e destino subordinado', async () => {
  await expect(transferirCarteira(q,'a',selecao)).rejects.toThrow(/administra/);
  await expect(transferirCarteira(q,'adm',{ ...selecao, destino: 'a' })).rejects.toThrow(/independente/);
  await q("INSERT INTO consorcio_config VALUES ('b','a')");
  await expect(transferirCarteira(q,'adm',selecao)).rejects.toThrow(/independente/);
});

it('não libera prévia com duplicidades e fila pendente', async () => {
  await db.exec(`
    INSERT INTO consorcio_clientes(id,dono_user_id,nome,telefone) VALUES ('d','b','Ana Teste','5511900000001');
    INSERT INTO consorcio_cotas(id,dono_user_id,grupo,cota) VALUES ('cd','b','1','2');
    INSERT INTO whatsapp_outbox VALUES ('consorcio_a','pendente');
  `);
  const pre = await transferirCarteira(q,'adm',selecao);
  expect(pre.token).toBeUndefined();
  expect(pre.clientes[0].conflitos).toHaveLength(3);
  expect(pre.bloqueios.some(v => v.includes('disparos'))).toBe(true);
});

it('recusa prévia modificada ou expirada', async () => {
  const pre = await transferirCarteira(q,'adm',selecao);
  await q("UPDATE consorcio_clientes SET nome='Alterado' WHERE id='c'");
  await expect(confirmar(pre.token!)).rejects.toThrow(/Prévia/);
  const nova = await transferirCarteira(q,'adm',selecao);
  await q("UPDATE consorcio_transferencias SET criada_em=NOW()-interval '16 minutes' WHERE id=$1",[nova.token]);
  await expect(confirmar(nova.token!)).rejects.toThrow(/expirada/);
});

it('reverte toda a operação se falhar depois de mover o cliente', async () => {
  const pre = await transferirCarteira(q,'adm',selecao);
  await q("ALTER TABLE consorcio_cotas ADD CONSTRAINT falha CHECK(dono_user_id <> 'b')");
  try {
    await expect(confirmar(pre.token!)).rejects.toThrow(/falha/);
    expect((await q("SELECT dono_user_id FROM consorcio_clientes WHERE id='c'"))[0].dono_user_id).toBe('a');
    expect((await q('SELECT concluida_em FROM consorcio_transferencias WHERE id=$1',[pre.token]))[0].concluida_em).toBeNull();
  } finally { await q('ALTER TABLE consorcio_cotas DROP CONSTRAINT falha'); }
});

it('preserva a baixa e o aniversário, limpa grupos e deixa a outra carteira intacta', async () => {
  const pre = await transferirCarteira(q,'adm',selecao);
  expect(pre).toMatchObject({ pagos: 1, contempladas: 1, aniversarios: 1, cotas: 1 });
  await confirmar(pre.token!);
  expect(await q('SELECT id,dono_user_id,vendedor_id,whatsapp_grupo_jid,data_aniversario::text AS data FROM consorcio_clientes ORDER BY id'))
    .toMatchObject([{ id:'c',dono_user_id:'b',vendedor_id:'',whatsapp_grupo_jid:'',data:'1990-12-31' },{ id:'outro',dono_user_id:'a' }]);
  expect(await q('SELECT dono_user_id,destino_jid,pago_em::text AS pago FROM consorcio_boletos'))
    .toEqual([{dono_user_id:'b',destino_jid:'',pago:'2026-12-01'}]);
  expect((await catalogoTransferencia(q)).historico[0]).toMatchObject({ clientes: 1, cotas: 1, admin: 'Admin' });
  await expect(confirmar(pre.token!)).rejects.toThrow();
});
