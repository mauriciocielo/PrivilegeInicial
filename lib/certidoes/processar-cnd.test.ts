import { beforeEach, expect, it, vi } from 'vitest';
import { processarCnd } from './processar-cnd';
const m = vi.hoisted(() => ({ findUnique: vi.fn(), create: vi.fn(), consultar: vi.fn(), email: vi.fn() }));
vi.mock('../prisma', () => ({
  default: { empresa: { findUnique: m.findUnique }, certidaoFiscal: { create: m.create } },
}));
vi.mock('./consulta-cnd', () => ({ consultarCnd: m.consultar, ErroCnd: class extends Error {} }));
vi.mock('./email-relatorio', () => ({ enviarRelatorioFiscal: m.email }));
const cnpj = '11222333000181';
const empresa = { cnpj, email: 'empresa@example.org', razaoSocial: 'Exemplo' };
beforeEach(() => {
  vi.clearAllMocks();
  m.findUnique.mockResolvedValue(empresa);
  m.consultar.mockResolvedValue({
    titular: cnpj,
    validoAte: new Date('2027-04-01T12:00:00Z'),
    situacao: 'NEGATIVA',
    pdfBase64: 'pdf',
  });
  m.create.mockResolvedValue({ id: 'novo' });
  m.email.mockResolvedValue({ status: 'enviado' });
});
it('não duplica a certidão vigente nem seu e-mail', async () => {
  const res = await processarCnd('e', 'u', { cnpj, validade: '2027-04-01' });
  expect(await res.json()).toEqual({ mantida: true });
  expect(m.create).not.toHaveBeenCalled();
  expect(m.email).not.toHaveBeenCalled();
});
it('salva a renovação na empresa certa e envia o PDF ao endereço cadastrado', async () => {
  const res = await processarCnd('e', 'u', { cnpj, validade: '2027-01-01' });
  expect(res.ok).toBe(true);
  expect(m.create.mock.calls[0][0].data).toMatchObject({
    empresaId: 'e',
    tipo: 'FEDERAL',
    criadoAutomaticamente: true,
    pendencias: { origem: 'serpro_consulta_cnd' },
  });
  expect(m.email).toHaveBeenCalledWith(
    expect.objectContaining({ cnpj, destinatario: empresa.email, pdfBase64: 'pdf', documento: 'CND' }),
  );
});
it('bloqueia o envio se o destinatário mudar', async () => {
  m.findUnique
    .mockResolvedValueOnce(empresa)
    .mockResolvedValueOnce({ ...empresa, email: 'outra@example.org' });
  expect((await processarCnd('e', 'u')).status).toBe(409);
  expect(m.create).not.toHaveBeenCalled();
  expect(m.email).not.toHaveBeenCalled();
});
it('recusa empresa diferente antes de acionar o Serpro', async () => {
  expect((await processarCnd('e', 'u', { cnpj: '04252011000110', validade: '' })).status).toBe(409);
  expect(m.consultar).not.toHaveBeenCalled();
});
