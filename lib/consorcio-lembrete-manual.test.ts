import { PGlite } from '@electric-sql/pglite';
import { vi, it, expect, afterAll } from 'vitest';
import { lembrarBoletoManual } from './consorcio-service';

const banco = new PGlite();
const enviar = vi.fn(async (..._args: unknown[]) => ({ sent: true }));
vi.mock('./prisma', () => ({ default: {
  $executeRawUnsafe: async (sql: string, ...args: unknown[]) => (await banco.query(sql, args)).affectedRows,
} }));
vi.mock('./email-db', () => ({ getEmailDbPool: () => null }));
vi.mock('./baileys-manager', () => ({
  listarSessoesBaileysAtivas: () => ['a','b'].map(id => ({ ownerId: 'consorcio_' + id, connected: true })),
  sendBaileysLiveMessage: (...args: unknown[]) => enviar(...args),
}));
afterAll(async () => { await banco.close(); });

it('confere conta, pagamento, grupo e vencimento e reserva um único envio entre abas', async () => {
  await banco.exec(`
    CREATE TABLE consorcio_boletos(id text, dono_user_id text, cliente_id text, cota_id text, destino_jid text, vencimento text, valor numeric, pago_em timestamp, status_envio text);
    CREATE TABLE consorcio_clientes(id text, dono_user_id text, status text, whatsapp_grupo_jid text);
    CREATE TABLE consorcio_cotas(id text, dono_user_id text, cliente_id text, whatsapp_grupo_jid text);
    CREATE TABLE consorcio_notificacoes_log(id text, dono_user_id text, tipo text, chave text, destino text, detalhes text, unique(dono_user_id,tipo,chave));
    INSERT INTO consorcio_clientes VALUES ('c','a','ativo','222@g.us');
    INSERT INTO consorcio_boletos VALUES ('x','a','c','','111@g.us','2027-01-10',123.45,NULL,'enviado');
  `);
  const pedir = (dono='a', data='2027-01-10') => lembrarBoletoManual(dono,'x','111@g.us',data,123.45);
  expect((await pedir()).ok).toBe(false);
  await banco.exec("UPDATE consorcio_clientes SET whatsapp_grupo_jid='111@g.us'; UPDATE consorcio_boletos SET pago_em=now()");
  expect((await pedir()).ok).toBe(false);
  await banco.exec('UPDATE consorcio_boletos SET pago_em=NULL');
  expect((await pedir('b')).ok).toBe(false);
  expect((await pedir('a','2027-02-30')).ok).toBe(false);
  expect(enviar).not.toHaveBeenCalled();
  const respostas = await Promise.all([pedir(),pedir()]);
  expect(respostas.filter(r=>r.ok)).toHaveLength(1);
  expect(enviar).toHaveBeenCalledTimes(1);
  expect(enviar).toHaveBeenCalledWith('111@g.us',expect.stringContaining('10/01/2027'),{ liberadoConsorcio: true, remetente: { nome: 'Você', sentBy: 'consultor' } },'consorcio_a');
}, 20000);
