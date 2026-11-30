import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  empresa: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  nfseConfig: { upsert: vi.fn() },
}));

const mocks = vi.hoisted(() => ({
  sessao: { userId: 'contador_1', email: 'c@parceiro.com', role: 'consultor', empresaIds: [] as string[] },
  vinculo: {
    escritorioId: 'esc_parceiro_1',
    papel: 'admin_escritorio' as const,
    nomeEscritorio: 'Contabilidade Parceira',
    ativo: true,
    limiteEmpresas: 0, // 0 = ilimitado
  },
  atuais: [] as string[],
  vincular: vi.fn(),
  abrirCredencial: vi.fn(),
  lerCaixaDfe: vi.fn(),
  consultarCnpjPublico: vi.fn(),
}));

vi.mock('../../../../../lib/prisma', () => ({ default: db }));
vi.mock('../../../../../lib/sentry-helper', () => ({ captureError: vi.fn() }));
vi.mock('../../../../../lib/api-auth', () => ({ requireAuth: () => ({ session: mocks.sessao }) }));
vi.mock('../../../../../lib/nfse/escritorios-terceiros', () => ({
  obterEscritorioDoUsuario: () => Promise.resolve(mocks.vinculo),
  obterEscritorioDaEmpresa: () => Promise.resolve('esc_parceiro_1'),
  idsEmpresasDoEscritorio: () => Promise.resolve(mocks.atuais),
  vincularEmpresaAoEscritorio: mocks.vincular,
}));
vi.mock('../../../../../lib/nfse/servidor', () => ({
  ID_CERT_ESCRITORIO: 'padrao',
  abrirCredencialEscritorio: mocks.abrirCredencial,
}));
vi.mock('../../../../../lib/nfse/sefin', () => ({
  criarTransporteMtls: vi.fn(() => ({})),
  lerCaixaDfe: mocks.lerCaixaDfe,
  SefinIndisponivelError: class SefinIndisponivelError extends Error {},
}));
vi.mock('../../../../../lib/nfse/emissor', async () => {
  const real = await vi.importActual<typeof import('../../../../../lib/nfse/emissor')>('../../../../../lib/nfse/emissor');
  return {
    ...real,
    consultarCnpjPublico: mocks.consultarCnpjPublico,
  };
});

import { POST } from './route';

const CNPJ_VALIDO = '11222333000181';

describe('POST /api/nfse/emissores/importar (Contador Parceiro)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.vinculo = {
      escritorioId: 'esc_parceiro_1',
      papel: 'admin_escritorio',
      nomeEscritorio: 'Contabilidade Parceira',
      ativo: true,
      limiteEmpresas: 0,
    };
    mocks.atuais = [];
    db.empresa.findMany.mockResolvedValue([]);
    db.empresa.create.mockResolvedValue({ id: 'emp_nova_1' });
    db.nfseConfig.upsert.mockResolvedValue({});
    mocks.abrirCredencial.mockResolvedValue({ credencial: { titular: 'PARCEIRO', validoAte: new Date(Date.now() + 86400000) } });
    mocks.lerCaixaDfe.mockResolvedValue({
      status: 'ativa',
      mensagem: null,
      tipoConsulta: 'adn',
      xmls: [],
      parcial: false,
    });
    mocks.consultarCnpjPublico.mockResolvedValue({
      razaoSocial: 'Cliente Parceiro LTDA',
      nomeFantasia: 'Cliente Parceiro',
      codigoMunicipio: '4106902',
      opSimpNac: 3,
      cidade: 'Curitiba',
      uf: 'PR',
      cep: '80000000',
    });
  });

  it('permite importar empresa por procuração quando limiteEmpresas é 0 (ilimitado)', async () => {
    const req = new Request('http://localhost/api/nfse/emissores/importar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cnpj: CNPJ_VALIDO }),
    });
    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.status).toBe('ativa');
    expect(data.empresaId).toBe('emp_nova_1');
    expect(mocks.abrirCredencial).toHaveBeenCalledWith('esc_parceiro_1');
    expect(mocks.vincular).toHaveBeenCalledWith('emp_nova_1', 'esc_parceiro_1');
  });

  it('bloqueia quando limiteEmpresas > 0 e o limite já foi atingido', async () => {
    mocks.vinculo.limiteEmpresas = 2;
    mocks.atuais = ['emp_1', 'emp_2'];

    const req = new Request('http://localhost/api/nfse/emissores/importar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cnpj: CNPJ_VALIDO }),
    });
    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(422);
    expect(data.error).toContain('Limite de 2 empresas');
    expect(db.empresa.create).not.toHaveBeenCalled();
  });
});
