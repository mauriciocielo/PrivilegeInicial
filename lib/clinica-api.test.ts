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

const criarEventoGoogleMock = vi.fn();
const obterTokenGoogleMock = vi.fn();
const listarEventosGoogleMock = vi.fn();

vi.mock('./financas-pessoais-assessor', () => ({
  criarEventoGoogleCalendarUsuario: (...args: any[]) => criarEventoGoogleMock(...args),
  obterGoogleCalendarAccessToken: (...args: any[]) => obterTokenGoogleMock(...args),
  listarEventosGoogleCalendarUsuario: (...args: any[]) => listarEventosGoogleMock(...args),
}));

import { DELETE, GET, PATCH, POST } from '../app/api/financas-pessoais/clinica/route';
import { POST as THEO_POST } from '../app/api/financas-pessoais/clinica/theo/route';
import { GET as QRCODE_GET } from '../app/api/whatsapp/qrcode/route';
import { telefoneEhEquipeClinica } from './financas-pessoais-clinica';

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
    criarEventoGoogleMock.mockReset().mockResolvedValue(null);
    obterTokenGoogleMock.mockReset().mockResolvedValue(null);
    listarEventosGoogleMock.mockReset().mockResolvedValue([]);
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

  it('vincula médicos/especialistas, sincroniza consulta com Google Calendar e autoriza médico no WhatsApp', async () => {
    const resProf = await POST(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_profissional',
          nome: 'Dra. Camila Rocha',
          especialidade: 'Ortodontia',
          registroProfissional: 'CRO-PR 8842',
          telefone: '46999334455',
          email: 'camila@clinica.br',
          googleCalendarId: 'camila.rocha@gmail.com',
          corAgenda: '#0f766e',
          duracaoPadraoMin: 50,
          valorPadrao: 280,
        }),
      })
    );
    expect(resProf.status).toBe(200);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO financas_pessoais_clinica_profissionais'),
      expect.any(String),
      'user:u-med',
      'u-med',
      'Dra. Camila Rocha',
      'Ortodontia',
      'CRO-PR 8842',
      '46999334455',
      'camila@clinica.br',
      'camila.rocha@gmail.com',
      '#0f766e',
      50,
      280,
      '1,2,3,4,5',
      '08:00',
      '18:00',
      '12:00',
      '13:00',
      ''
    );

    obterTokenGoogleMock.mockResolvedValue('ya29.mock-token');
    criarEventoGoogleMock.mockResolvedValue('gcal-evt-123');
    queryRawMock
      .mockResolvedValueOnce([{ nome_clinica: 'Clínica Vida' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'prof-camila',
          nome: 'Dra. Camila Rocha',
          especialidade: 'Ortodontia',
          email: 'camila@clinica.br',
          google_calendar_id: 'camila.rocha@gmail.com',
        },
      ]);

    const resCons = await POST(
      new Request('http://localhost/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_consulta',
          pacienteNome: 'Mariana Alves',
          pacienteTelefone: '46999112233',
          profissionalId: 'prof-camila',
          profissional: 'Dra. Camila Rocha',
          procedimento: 'Avaliação Ortodôntica',
          dataHoraIso: '2026-12-12T15:00',
          duracaoMin: 50,
          valor: 280,
          enviarConfirmacaoWhatsapp: false,
          sincronizarGoogle: true,
        }),
      })
    );
    const dataCons = await resCons.json();
    expect(resCons.status).toBe(200);
    expect(dataCons.googleEventId).toBe('gcal-evt-123');
    expect(criarEventoGoogleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u-med',
        duracaoMin: 50,
        calendarId: 'camila.rocha@gmail.com',
        attendeesEmails: ['camila@clinica.br'],
      })
    );

    queryRawMock.mockResolvedValueOnce([{ telefone: '46999334455' }]);
    const autorizada = await telefoneEhEquipeClinica(
      '5546999334455',
      {
        nomeClinica: 'Clínica Vida',
        especialidade: '',
        registroProfissional: '',
        telefoneClinica: '',
        endereco: '',
        horarioFuncionamento: '',
        convenios: '',
        telefonesEquipe: '',
        whatsappOwnerId: 'clinica_u-med',
        antecedenciaLembreteHoras: 24,
        mensagemBoasVindas: '',
      },
      'phone:99001122'
    );
    expect(autorizada).toBe(true);
  });

  it('POST /api/financas-pessoais/clinica/theo auxilia preenchimento em todos os módulos clínicos', async () => {
    queryRawMock.mockResolvedValue([]);

    const resCons = await THEO_POST(
      new Request('http://localhost/api/financas-pessoais/clinica/theo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'consulta',
          texto: 'Mariana Silva 46999887766 amanhã 15:30 com Dra. Camila R$ 280 Unimed',
        }),
      })
    );
    const bodyCons = await resCons.json();
    expect(resCons.status).toBe(200);
    expect(bodyCons.assistente).toBe('Théo');
    expect(bodyCons.campos.pacienteTelefone).toBe('5546999887766');
    expect(bodyCons.campos.profissional).toContain('Camila');
    expect(bodyCons.campos.convenio).toBe('Unimed');

    const resPac = await THEO_POST(
      new Request('http://localhost/api/financas-pessoais/clinica/theo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'paciente',
          texto: 'Ana Paula Ferreira, 46 99876-5432, convenio Unimed, nasc 12/05/1990, alergia a dipirona',
        }),
      })
    );
    const bodyPac = await resPac.json();
    expect(resPac.status).toBe(200);
    expect(bodyPac.campos.nome).toContain('Ana Paula Ferreira');
    expect(bodyPac.campos.telefone).toBe('5546998765432');
    expect(bodyPac.campos.alergias).toContain('dipirona');
    expect(bodyPac.campos.dataNascimento).toBe('1990-05-12');

    const resOrc = await THEO_POST(
      new Request('http://localhost/api/financas-pessoais/clinica/theo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'orcamento',
          texto: '2 sessões fisioterapia 180 cada + avaliação inicial 220 desconto 50',
        }),
      })
    );
    const bodyOrc = await resOrc.json();
    expect(resOrc.status).toBe(200);
    expect(bodyOrc.campos.desconto).toBe('50');
    expect(bodyOrc.campos.itens.length).toBeGreaterThanOrEqual(2);
  });
});
