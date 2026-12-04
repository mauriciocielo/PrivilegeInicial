import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryRawMock = vi.fn();
const executeRawMock = vi.fn();
const userFindUniqueMock = vi.fn();
const requireAuthMock = vi.fn();
const sendBaileysMock = vi.fn();
const adminSessionMock = vi.fn();
const getWhatsAppConfigMock = vi.fn();
const getLiveBaileysQRMock = vi.fn();
const peekBaileysSessionStatusMock = vi.fn();
const ensureBaileysConnectedMock = vi.fn();
const compartilhamentosAtivosMock = vi.fn();

vi.mock('./prisma', () => ({
  default: {
    $queryRawUnsafe: (...args: any[]) => queryRawMock(...args),
    $executeRawUnsafe: (...args: any[]) => executeRawMock(...args),
    user: {
      findUnique: (...args: any[]) => userFindUniqueMock(...args),
    },
  },
}));

vi.mock('./api-auth', () => ({
  requireAuth: (...args: any[]) => requireAuthMock(...args),
}));

vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: (...args: any[]) => sendBaileysMock(...args),
  getLiveBaileysQR: (...args: any[]) => getLiveBaileysQRMock(...args),
  peekBaileysSessionStatus: (...args: any[]) => peekBaileysSessionStatusMock(...args),
  startBaileysSocket: vi.fn().mockResolvedValue(undefined),
  disconnectBaileysSocket: vi.fn().mockResolvedValue(undefined),
  ensureBaileysConnected: (...args: any[]) => ensureBaileysConnectedMock(...args),
}));

vi.mock('./nfse/enviar-whatsapp-nfse', () => ({
  encontrarSessaoAdminPorNumero: (...args: any[]) => adminSessionMock(...args),
}));

vi.mock('./whatsapp-service', () => ({
  getWhatsAppConfig: (...args: any[]) => getWhatsAppConfigMock(...args),
  simulateConnectWhatsApp: vi.fn(),
}));

vi.mock('./leo-compartilhamento', async () => {
  const actual = await vi.importActual<typeof import('./leo-compartilhamento')>('./leo-compartilhamento');
  return {
    ...actual,
    resolverChavesModuloWeb: async (userId: string) => {
      const comps = (await compartilhamentosAtivosMock(userId)) || [];
      return {
        primaryKey: `user:${userId}`,
        ownKeys: [`user:${userId}`],
        allKeys: Array.from(new Set([`user:${userId}`, ...comps.map((c: any) => c.donoOwnerKey)])),
        clientAgendaKeys: [],
        phone: '5546999001122',
        compartilhamentos: comps,
      };
    },
  };
});

import { DELETE, GET, PATCH, POST } from '../app/api/financas-pessoais/clinica/route';
import { GET as QRCODE_GET } from '../app/api/whatsapp/qrcode/route';

describe('API /api/financas-pessoais/clinica & WhatsApp da Clínica', () => {
  beforeEach(() => {
    queryRawMock.mockReset().mockResolvedValue([]);
    executeRawMock.mockReset().mockResolvedValue(1);
    userFindUniqueMock.mockReset().mockResolvedValue({ id: 'u-med', phone: '5546999001122' });
    requireAuthMock.mockReset().mockResolvedValue({
      session: { userId: 'u-med', role: 'cliente', email: 'med@clinica.br' },
    });
    sendBaileysMock.mockReset();
    adminSessionMock.mockReset().mockResolvedValue(null);
    getWhatsAppConfigMock.mockReset().mockResolvedValue({
      id: 'clinica_u-med',
      status: 'desconectado',
      phone_number: null,
      profile_name: 'Clínica',
      qr_code: null,
    });
    getLiveBaileysQRMock.mockReset();
    peekBaileysSessionStatusMock.mockReset().mockReturnValue({ status: 'desconectado', qr_code: null });
    ensureBaileysConnectedMock.mockReset().mockResolvedValue(null);
    compartilhamentosAtivosMock.mockReset().mockResolvedValue([]);
  });

  it('valida entradas inválidas no POST, PATCH e DELETE sem quebrar', async () => {
    const resPac = await POST(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'criar_paciente', nome: '' }),
      })
    );
    expect(resPac.status).toBe(400);

    const resCons = await POST(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'criar_consulta', pacienteNome: 'Ana', dataHoraIso: 'data-invalida' }),
      })
    );
    expect(resCons.status).toBe(400);

    const resDel = await DELETE(new Request('http://localhost/api/financas-pessoais/clinica?entidade=invalida&id=1', { method: 'DELETE' }));
    expect(resDel.status).toBe(400);

    const resPatch = await PATCH(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entidade: 'paciente', id: 'p1', nome: '' }),
      })
    );
    expect(resPatch.status).toBe(400);
  });

  it('membro da equipe (Recepção) grava registros no espaço do dono da clínica e sugere WhatsApp do dono', async () => {
    requireAuthMock.mockResolvedValue({
      session: { userId: 'u-recep', role: 'cliente', email: 'recep@clinica.br' },
    });
    compartilhamentosAtivosMock.mockResolvedValue([
      {
        id: 'comp-1',
        escopo: 'clinica',
        donoOwnerKey: 'phone:99048990',
        donoPhone: '5546999048990',
        donoNome: 'Dra. Carla',
        donoUserId: 'u-dono-clinica',
        membroPhone: '5546999001122',
        membroOwnerKey: 'phone:99001122',
        membroNome: 'Recepção Júlia',
        status: 'ativo',
        papel: 'gestor',
      },
    ]);

    const resGet = await GET(new Request('http://localhost/api/financas-pessoais/clinica'));
    const bodyGet = await resGet.json();
    expect(resGet.status).toBe(200);
    expect(bodyGet.whatsappOwnerIdSugerido).toBe('clinica_u-dono-clinica');

    const resPost = await POST(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_paciente',
          nome: 'Paciente da Recepção',
          telefone: '46999112233',
          convenio: 'Unimed',
        }),
      })
    );
    expect(resPost.status).toBe(200);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO financas_pessoais_clinica_pacientes'),
      expect.any(String),
      'phone:99048990',
      'u-recep',
      'Paciente da Recepção',
      '46999112233',
      '',
      '',
      'Unimed',
      '',
      '',
      ''
    );
  });

  it('cria consulta com confirmação WhatsApp da clínica e permite remarcar/baixar via PATCH', async () => {
    queryRawMock
      .mockResolvedValueOnce([{ nome_clinica: 'Clínica Prime', whatsapp_owner_id: 'clinica_u-med', endereco: 'Av. Brasil, 200' }])
      .mockResolvedValue([])
      .mockResolvedValue([])
      .mockResolvedValue([])
      .mockResolvedValue([]);
    sendBaileysMock.mockResolvedValueOnce({ sent: true });

    const resCreate = await POST(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_consulta',
          pacienteNome: 'Carlos Mendes',
          pacienteTelefone: '46999112233',
          procedimento: 'Avaliação Odontológica',
          dataHoraIso: '2026-12-10T14:30',
          valor: 1500,
          enviarConfirmacaoWhatsapp: true,
        }),
      })
    );
    const dataCreate = await resCreate.json();
    expect(resCreate.status).toBe(200);
    expect(dataCreate.envioConfirmacao.enviado).toBe(true);
    expect(dataCreate.envioConfirmacao.via).toBe('clinica');
    expect(sendBaileysMock).toHaveBeenCalledWith(
      '5546999112233',
      expect.stringContaining('Clínica Prime'),
      undefined,
      'clinica_u-med'
    );

    const resPatch = await PATCH(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entidade: 'consulta',
          id: dataCreate.id,
          dataHoraIso: '2026-12-11T16:00',
          status: 'realizada',
          pagamentoStatus: 'pago',
        }),
      })
    );
    expect(resPatch.status).toBe(200);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE financas_pessoais_clinica_consultas SET'),
      dataCreate.id,
      expect.any(Array),
      'realizada',
      'pago',
      '2026-12-11T16:00'
    );
  });

  it('GET /api/whatsapp/qrcode?ownerId=clinica&statusOnly=1 NÃO chama getLiveBaileysQR nem trava 8s e resolve dono compartilhado para equipe', async () => {
    const req = new NextRequest('http://localhost/api/whatsapp/qrcode?ownerId=clinica&statusOnly=1');
    const res = await QRCODE_GET(req);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.ownerId).toBe('clinica_u-med');
    expect(body.status).toBe('desconectado');
    expect(getLiveBaileysQRMock).not.toHaveBeenCalled();

    requireAuthMock.mockResolvedValue({
      session: { userId: 'u-recep', role: 'cliente', email: 'recep@clinica.br' },
    });
    compartilhamentosAtivosMock.mockResolvedValue([
      {
        id: 'comp-1',
        escopo: 'clinica',
        donoOwnerKey: 'phone:99048990',
        donoPhone: '5546999048990',
        donoNome: 'Dra. Carla',
        donoUserId: 'u-dono-clinica',
        membroPhone: '5546999001122',
        membroOwnerKey: 'phone:99001122',
        membroNome: 'Recepção Júlia',
        status: 'ativo',
        papel: 'gestor',
      },
    ]);
    const resRecep = await QRCODE_GET(new NextRequest('http://localhost/api/whatsapp/qrcode?ownerId=clinica&statusOnly=1'));
    const bodyRecep = await resRecep.json();
    expect(resRecep.status).toBe(200);
    expect(bodyRecep.ownerId).toBe('clinica_u-dono-clinica');
  });
});
