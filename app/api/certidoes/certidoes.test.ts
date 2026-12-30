import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  empresa: { findMany: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
  certidaoFiscal: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
  certidaoConfig: { findFirst: vi.fn(), upsert: vi.fn() },
  user: { findUnique: vi.fn() },
}));
const sessao = vi.hoisted(() => ({ atual: null as null | { userId: string; email: string; role: string; empresaIds: string[] } }));
const federal = vi.hoisted(() => ({ consultar: vi.fn() }));
const enviar = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: enviar }) } }));

vi.mock('../../../lib/prisma', () => ({ default: db }));
vi.mock('../../../lib/sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('../../../lib/session', () => ({ getSessionFromRequest: () => sessao.atual }));
vi.mock('../../../lib/serpro/integra-contador', () => ({
  consultarCertidaoNegativaFederal: federal.consultar,
  apenasDigitos: (v: string) => (v || '').replace(/\D/g, ''),
}));

import { GET as listar } from './route';
import { POST as consultar } from './consultar/route';
import { GET as baixar } from './[id]/download/route';
import { GET as lerConfig, POST as salvarConfig } from './config/route';
import { GET as cron, POST as cronPost } from '../cron/certidoes-mensal/route';

const CONSULTOR = { userId: 'u1', email: 'c@x.com', role: 'consultor', empresaIds: ['e1'] };
const ADMIN = { userId: 'a', email: 'a@x.com', role: 'administrador', empresaIds: [] };
const CNPJ = '11.222.333/0001-81';

const pedirConsulta = (empresaId?: string) => consultar(new Request('http://x', { method: 'POST', body: JSON.stringify({ empresaId, todas: true }) }));
const download = (id = 'c1') => baixar(new Request('http://x'), { params: Promise.resolve({ id }) });

beforeEach(() => {
  sessao.atual = CONSULTOR;
  vi.unstubAllEnvs();
  vi.stubEnv('SMTP_HOST', 'smtp.example.org');
  vi.stubEnv('SMTP_USER', 'teste@example.org');
  vi.stubEnv('SMTP_PASS', 'teste');
  enviar.mockReset().mockResolvedValue({ accepted: ['empresa@example.org'] });
  db.user.findUnique.mockReset().mockResolvedValue({ allowedRoutes: [] });
  db.empresa.findMany.mockReset().mockResolvedValue([{ id: 'e1', razaoSocial: 'E', nomeFantasia: '', cnpj: CNPJ, uf: 'PR', cidade: 'C' }]);
  db.empresa.findUnique.mockReset().mockResolvedValue({ id: 'e1', razaoSocial: 'E', nomeFantasia: '', cnpj: CNPJ });
  db.empresa.findFirst.mockReset().mockResolvedValue(null);
  db.certidaoFiscal.findMany.mockReset().mockResolvedValue([]);
  db.certidaoFiscal.findUnique.mockReset();
  db.certidaoFiscal.create.mockReset().mockResolvedValue({ id: 'novo' });
  db.certidaoConfig.findFirst.mockReset().mockResolvedValue(null);
  federal.consultar.mockReset().mockResolvedValue({ sucesso: true, situacao: 'NEGATIVA', mensagem: 'ok', pdfBase64: 'QQ==' });
});

describe('lista', () => {
  it('exige login e fecha para o cliente', async () => {
    sessao.atual = null;
    expect((await listar(new Request('http://x'))).status).toBe(401);
    sessao.atual = { ...CONSULTOR, role: 'cliente' };
    expect((await listar(new Request('http://x'))).status).toBe(403);
  });

  it('pedir outra empresa pela URL não abre a carteira de ninguém', async () => {
    await listar(new Request('http://x?empresaId=e9'));
    const where = db.empresa.findMany.mock.calls[0][0].where;
    expect(where.AND).toEqual([{ id: { in: ['e1'] } }, { id: 'e9' }]);
  });

  it('só traz registros federais: os estaduais antigos não vieram de consulta real', async () => {
    await listar(new Request('http://x'));
    expect(db.certidaoFiscal.findMany.mock.calls[0][0].where.tipo).toBe('FEDERAL');
  });

  it('um "sem pendências" antigo aparece como conferência, não como regular', async () => {
    db.certidaoFiscal.findMany.mockResolvedValue([{ id: 'c', empresaId: 'e1', situacao: 'NEGATIVA', pendencias: null, createdAt: new Date() }]);
    const dados = await (await listar(new Request('http://x'))).json();
    expect(dados.empresas[0].categoria).toBe('atencao');
    expect(dados.metricas).toMatchObject({ sem_pendencias: 0, atencao: 1 });
  });
});

describe('consulta', () => {
  const pdfBase64 = Buffer.from('%PDF-1.7\nTeste').toString('base64');
  it('usa o cadastro da empresa autorizada e envia o PDF só depois de gravá-lo', async () => {
    db.empresa.findUnique.mockResolvedValue({ id: 'e1', razaoSocial: 'Teste', cnpj: CNPJ, email: 'empresa@example.org' });
    federal.consultar.mockResolvedValue({ sucesso: true, situacao: 'POSITIVA', pdfBase64 });
    const r = await consultar(new Request('http://x', {
      method: 'POST', body: JSON.stringify({ empresaId: 'e1', email: 'outra@example.org' }),
    }));
    expect((await r.json()).resultado.envio.status).toBe('enviado');
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][0].to.address).toBe('empresa@example.org');
    expect(db.certidaoFiscal.create.mock.invocationCallOrder[0]).toBeLessThan(enviar.mock.invocationCallOrder[0]);
  });

  it('preserva o resultado fiscal se o e-mail falhar sem repetir a consulta', async () => {
    db.empresa.findUnique.mockResolvedValue({ id: 'e1', razaoSocial: 'Teste', cnpj: CNPJ, email: 'empresa@example.org' });
    federal.consultar.mockResolvedValue({ sucesso: true, situacao: 'NEGATIVA', pdfBase64 });
    enviar.mockRejectedValueOnce(new Error('falha SMTP'));
    const res = await pedirConsulta('e1');
    expect((await res.json()).resultado).toMatchObject({ situacao: 'NEGATIVA', envio: { status: 'falha' } });
    expect(db.certidaoFiscal.create).toHaveBeenCalledTimes(1);
    expect(federal.consultar).toHaveBeenCalledTimes(1);
  });

  it.each(['PROCESSANDO', 'ERRO'])('não envia relatório em estado %s', async situacao => {
    db.empresa.findUnique.mockResolvedValue({ id: 'e1', razaoSocial: 'Teste', cnpj: CNPJ, email: 'empresa@example.org' });
    federal.consultar.mockResolvedValue({ sucesso: true, situacao, pdfBase64 });
    await pedirConsulta('e1');
    expect(enviar).not.toHaveBeenCalled();
  });
  it('recusa empresa fora da carteira e nem chega ao SERPRO', async () => {
    expect((await pedirConsulta('e9')).status).toBe(403);
    expect(federal.consultar).not.toHaveBeenCalled();
  });

  it('cliente não dispara consulta', async () => {
    sessao.atual = { ...CONSULTOR, role: 'cliente' };
    expect((await pedirConsulta('e1')).status).toBe(403);
  });

  it('o pedido em lote foi retirado: sem empresa, nada é consultado', async () => {
    expect((await pedirConsulta()).status).toBe(400);
    expect(federal.consultar).not.toHaveBeenCalled();
  });

  it('grava só o registro federal, com a versão do classificador', async () => {
    const res = await pedirConsulta('e1');
    expect((await res.json()).resultado).toMatchObject({ certidaoId: 'novo', situacao: 'NEGATIVA' });
    expect(db.certidaoFiscal.create).toHaveBeenCalledTimes(1);
    expect(db.certidaoFiscal.create.mock.calls[0][0].data).toMatchObject({ tipo: 'FEDERAL', pendencias: { classificador: 2 } });
  });

  it('falha do SERPRO fica registrada como erro, nunca como regular', async () => {
    federal.consultar.mockRejectedValue(new Error('fora do ar'));
    const res = await pedirConsulta('e1');
    expect((await res.json()).resultado).toMatchObject({ situacao: 'ERRO', mensagem: 'fora do ar' });
    expect(db.certidaoFiscal.create.mock.calls[0][0].data.situacao).toBe('ERRO');
  });
});

describe('download', () => {
  const registro = (over = {}) => ({ id: 'c1abcdefgh', empresaId: 'e1', tipo: 'FEDERAL', pdfBase64: 'QQ==', empresa: { cnpj: CNPJ }, ...over });

  it('recusa empresa fora da carteira', async () => {
    db.certidaoFiscal.findUnique.mockResolvedValue(registro({ empresaId: 'e9' }));
    expect((await download()).status).toBe(403);
  });

  it('não entrega o PDF estadual gerado pelo sistema', async () => {
    db.certidaoFiscal.findUnique.mockResolvedValue(registro({ tipo: 'ESTADUAL' }));
    const res = await download();
    expect(res.status).toBe(410);
    expect((await res.json()).error).toMatch(/SEFAZ/);
  });

  it('entrega o relatório sem cache compartilhado', async () => {
    db.certidaoFiscal.findUnique.mockResolvedValue(registro());
    const res = await download();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });
});

describe('consultas somente manuais', () => {
  it('ignora configurações antigas ao carregar o histórico', async () => {
    db.certidaoConfig.findFirst.mockResolvedValue({ ativo: true });
    expect((await listar(new Request('http://x'))).status).toBe(200);
    expect(db.certidaoConfig.findFirst).not.toHaveBeenCalled();
    expect(federal.consultar).not.toHaveBeenCalled();
  });

  it('recusa o agendador e a reativação até com segredo correto, administrador e execução forçada', async () => {
    vi.stubEnv('CRON_SECRET', 'teste');
    for (const usuario of [null, CONSULTOR, ADMIN]) {
      sessao.atual = usuario;
      for (const rota of [cron, cronPost, lerConfig, salvarConfig]) {
        const req = new Request('http://x/?forcar=true', { headers: { authorization: 'Bearer teste' } });
        expect((await rota(req)).status).toBe(410);
      }
    }
    expect(db.empresa.findMany).not.toHaveBeenCalled();
    expect(db.certidaoConfig.upsert).not.toHaveBeenCalled();
    expect(federal.consultar).not.toHaveBeenCalled();
  });
});
