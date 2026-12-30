import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import { consultarCnd } from './consulta-cnd';
import { proximaTentativa, executarVencimento } from './agendar-cnd';
import { ROTINA_CND } from './situacao';
import { POST } from '../../app/api/cron/cnd-vencimento/route';

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), updateMany: vi.fn(), processar: vi.fn() }));
vi.mock('../prisma', () => ({
  default: { certidaoConfig: { findMany: mocks.findMany, updateMany: mocks.updateMany } },
}));
vi.mock('./processar-cnd', () => ({ processarCnd: mocks.processar }));
const mock = vi.fn();
const cnpj = '11222333000181';
const plano = { rotina: ROTINA_CND, cnpj, usuarioId: 'teste' };
const pdf = {
  TipoContribuinte: 1,
  ContribuinteCertidao: cnpj,
  TipoCertidao: 1,
  CodigoControle: 'teste',
  DataEmissao: '2025-05-01T10:00:00',
  DataValidade: '2099-01-01',
  DocumentoPdf: Buffer.from('%PDF-1.7 teste').toString('base64'),
};
beforeEach(() => {
  vi.stubEnv('SERPRO_CND_CONSUMER_KEY', 'teste');
  vi.stubEnv('SERPRO_CND_CONSUMER_SECRET', 'teste');
  vi.stubGlobal('fetch', mock);
  mock.mockReset().mockResolvedValueOnce(Response.json({ access_token: 'teste' }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it('aguarda processamento com a chave e solicita o PDF de pessoa jurídica', async () => {
  mock
    .mockResolvedValueOnce(Response.json({ Status: 7, Chave: 'retomar' }))
    .mockResolvedValueOnce(Response.json({ Status: 2, Certidao: pdf }));
  expect(await consultarCnd(cnpj)).toMatchObject({ situacao: 'NEGATIVA', pdfBase64: pdf.DocumentoPdf });
  expect(JSON.parse(mock.mock.calls[2][1].body)).toMatchObject({
    Chave: 'retomar',
    ContribuinteConsulta: cnpj,
    GerarCertidaoPdf: true,
  });
});
it('reconhece positiva com efeitos de negativa', async () => {
  mock.mockResolvedValueOnce(Response.json({ Status: 1, Certidao: { ...pdf, TipoCertidao: 2 } }));
  expect((await consultarCnd(cnpj)).situacao).toBe('POSITIVA_COM_EFEITO_NEGATIVA');
});
it.each([
  { ContribuinteCertidao: '04252011000110' },
  { DocumentoPdf: 'falso' },
  { DataValidade: '2020-01-01' },
  { TipoCertidao: 5 },
])('rejeita retorno inválido %o', async (alteracao) => {
  mock.mockResolvedValueOnce(Response.json({ Status: 2, Certidao: { ...pdf, ...alteracao } }));
  await expect(consultarCnd(cnpj)).rejects.toThrow();
});
it('sem contrato não chama o serviço nem o Integra', async () => {
  vi.stubEnv('SERPRO_CND_CONSUMER_KEY', '');
  await expect(consultarCnd(cnpj)).rejects.toMatchObject({ status: 503 });
  expect(mock).not.toHaveBeenCalled();
});
it('agenda uma vez na janela e só volta depois de vencer', () => {
  const fim = '2027-01-10';
  expect(proximaTentativa(plano, fim, '2027-01-02')).toBeNull();
  const v = proximaTentativa(plano, fim, '2027-01-03')!;
  expect(v.antes).toBe(true);
  expect(proximaTentativa(v, fim, '2027-01-09')).toBeNull();
  const t = proximaTentativa(v, fim, '2027-01-11')!;
  expect(t.depois).toBe(1);
  expect(proximaTentativa(t, fim, '2027-01-11')).toBeNull();
  expect(proximaTentativa({ ...t, depois: 2 }, fim, '2027-01-13')).toBeNull();
  expect(proximaTentativa({ ...plano, rotina: 'antiga' }, fim, '2027-01-11')).toBeNull();
});
it('recusa cron sem autorização', async () => {
  vi.stubEnv('CRON_SECRET', 'teste');
  expect((await POST(new Request('http://teste'))).status).toBe(401);
  expect(mocks.findMany).not.toHaveBeenCalled();
});
it('reserva a empresa e ignora execução concorrente', async () => {
  mocks.findMany.mockResolvedValue([
    {
      id: 'a',
      empresaId: 'e',
      updatedAt: new Date(),
      detalhesUltimaExecucao: plano,
      empresa: { certidoesFiscais: [] },
    },
  ]);
  mocks.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValue({ count: 1 });
  mocks.processar.mockResolvedValue(Response.json({ mantida: true }));
  expect(await executarVencimento()).toEqual({ consultadas: 0 });
  expect(await executarVencimento()).toEqual({ consultadas: 1, sucesso: true });
  expect(mocks.processar).toHaveBeenCalledTimes(1);
});
