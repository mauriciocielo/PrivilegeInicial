import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  empresa: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  nfseConfig: { upsert: vi.fn() },
  nfeDistribuicao: { upsert: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  sessao: { userId: 'contador_g20', email: 'g20@esc.com', role: 'consultor', empresaIds: [] as string[] },
  vinculo: {
    escritorioId: 'esc_g20',
    papel: 'admin_escritorio' as const,
    nomeEscritorio: 'G20 Assessoria',
    ativo: true,
    limiteEmpresas: 0,
  },
  escAtualEmpresa: 'esc_g20',
  vincular: vi.fn(),
  lerCertificadoA1: vi.fn(),
  consultarCnpjPublico: vi.fn(),
  lerCaixaDfe: vi.fn(),
}));

vi.mock('../../../../../lib/prisma', () => ({ default: db }));
vi.mock('../../../../../lib/sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('../../../../../lib/api-auth', () => ({ requireAuth: () => ({ session: mocks.sessao }) }));
vi.mock('../../../../../lib/nfse/escritorios-terceiros', () => ({
  obterEscritorioDoUsuario: () => Promise.resolve(mocks.vinculo),
  obterEscritorioDaEmpresa: () => Promise.resolve(mocks.escAtualEmpresa),
  idsEmpresasDoEscritorio: () => Promise.resolve([]),
  vincularEmpresaAoEscritorio: mocks.vincular,
}));
vi.mock('../../../../../lib/nfse/assinatura', async () => {
  const real = await vi.importActual<typeof import('../../../../../lib/nfse/assinatura')>('../../../../../lib/nfse/assinatura');
  return {
    ...real,
    lerCertificadoA1: mocks.lerCertificadoA1,
  };
});
vi.mock('../../../../../lib/nfse/sefin', () => ({
  criarTransporteMtls: vi.fn(() => ({})),
  lerCaixaDfe: mocks.lerCaixaDfe,
}));
vi.mock('../../../../../lib/nfse/emissor', async () => {
  const real = await vi.importActual<typeof import('../../../../../lib/nfse/emissor')>('../../../../../lib/nfse/emissor');
  return {
    ...real,
    consultarCnpjPublico: mocks.consultarCnpjPublico,
  };
});

import { POST } from './route';

const CNPJ_CLIENTE = '11222333000181';

describe('POST /api/nfse/emissores/importar-certificado', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.escAtualEmpresa = 'esc_g20';
    db.empresa.findMany.mockResolvedValue([]);
    db.empresa.create.mockResolvedValue({ id: 'emp_auto_1' });
    db.nfseConfig.upsert.mockResolvedValue({});
    db.nfeDistribuicao.upsert.mockResolvedValue({});
    mocks.lerCertificadoA1.mockReturnValue({
      chavePem: 'KEY',
      certificadosPem: 'CERT',
      certificadoB64: 'B64',
      titular: `CLIENTE TESTE LTDA:${CNPJ_CLIENTE}`,
      cnpj: CNPJ_CLIENTE,
      documento: CNPJ_CLIENTE,
      validoAte: new Date(Date.now() + 30 * 86400000),
    });
    mocks.consultarCnpjPublico.mockResolvedValue({
      razaoSocial: 'CLIENTE TESTE LTDA',
      nomeFantasia: 'CLIENTE TESTE',
      codigoMunicipio: '4106902',
      opSimpNac: 3,
      cidade: 'Curitiba',
      uf: 'PR',
      cep: '80000000',
    });
    mocks.lerCaixaDfe.mockResolvedValue({ status: 'ativa', xmls: [], eventos: [], ultimoNsu: 0, parcial: false });
  });

  it('cadastra empresa automaticamente, salva certificado cifrado e vincula ao contador parceiro', async () => {
    const req = new Request('http://localhost/api/nfse/emissores/importar-certificado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pfxBase64: Buffer.from('fake-pfx-bytes').toString('base64'),
        senha: '123',
        nomeArquivo: 'cliente_teste.pfx',
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.criada).toBe(true);
    expect(data.empresaId).toBe('emp_auto_1');
    expect(data.cnpj).toBe('11.222.333/0001-81');
    expect(db.empresa.create).toHaveBeenCalledTimes(1);
    expect(db.nfseConfig.upsert).toHaveBeenCalledTimes(1);
    expect(db.nfeDistribuicao.upsert).toHaveBeenCalledTimes(1);
    expect(mocks.vincular).toHaveBeenCalledWith('emp_auto_1', 'esc_g20');
  });

  it('bloqueia com 409 se o CNPJ do certificado pertencer a outro escritório', async () => {
    db.empresa.findMany.mockResolvedValue([
      { id: 'emp_outro', cnpj: '11.222.333/0001-81', razaoSocial: 'Outra', nomeFantasia: '', tipo: 'emissor_nfse', nfseConfig: null },
    ]);
    mocks.escAtualEmpresa = 'padrao';

    const req = new Request('http://localhost/api/nfse/emissores/importar-certificado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pfxBase64: Buffer.from('fake-pfx-bytes').toString('base64'),
        senha: '123',
        nomeArquivo: 'cliente_outro.pfx',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    expect(db.nfseConfig.upsert).not.toHaveBeenCalled();
  });

  it('rejeita certificado vencido com 422', async () => {
    mocks.lerCertificadoA1.mockReturnValue({
      chavePem: 'KEY',
      certificadosPem: 'CERT',
      certificadoB64: 'B64',
      titular: `CLIENTE VENCIDO:${CNPJ_CLIENTE}`,
      cnpj: CNPJ_CLIENTE,
      documento: CNPJ_CLIENTE,
      validoAte: new Date(Date.now() - 86400000),
    });

    const req = new Request('http://localhost/api/nfse/emissores/importar-certificado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pfxBase64: Buffer.from('fake-pfx-bytes').toString('base64'),
        senha: '123',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(422);
  });
});
