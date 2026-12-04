import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryRawMock = vi.fn();
const executeRawMock = vi.fn();
const userFindUniqueMock = vi.fn();
const sendBaileysMock = vi.fn();
const adminSessionMock = vi.fn();
const generateTextMock = vi.fn();

vi.mock('./prisma', () => ({
  default: {
    $queryRawUnsafe: (...args: any[]) => queryRawMock(...args),
    $executeRawUnsafe: (...args: any[]) => executeRawMock(...args),
    user: {
      findUnique: (...args: any[]) => userFindUniqueMock(...args),
    },
  },
}));

vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: (...args: any[]) => sendBaileysMock(...args),
}));

vi.mock('./nfse/enviar-whatsapp-nfse', () => ({
  encontrarSessaoAdminPorNumero: (...args: any[]) => adminSessionMock(...args),
}));

vi.mock('./ai-provider', () => ({
  generateText: (...args: any[]) => generateTextMock(...args),
}));

import {
  calcularResumoClinica,
  calcularTotalOrcamentoClinica,
  dispararLembretesClinica,
  interpretarComandoClinicaEquipeTexto,
  interpretarRespostaPacienteClinicaTexto,
  normalizarItensOrcamentoClinica,
  processarComandoClinicaEquipeWhatsApp,
  processarMensagemPacienteClinicaWhatsApp,
  resolverClinicaPorWhatsappOwnerId,
} from './financas-pessoais-clinica';

describe('Módulo Clínicas & Pacientes (Privilege Léo + WhatsApp da Clínica)', () => {
  beforeEach(() => {
    queryRawMock.mockReset();
    executeRawMock.mockReset().mockResolvedValue(1);
    userFindUniqueMock.mockReset();
    sendBaileysMock.mockReset();
    adminSessionMock.mockReset();
    generateTextMock.mockReset();
  });

  it('interpreta comandos NLP de equipe clínica e respostas de pacientes', () => {
    const cad = interpretarComandoClinicaEquipeTexto('cadastrar paciente Maria Fernanda 46999998888 Unimed');
    expect(cad).toEqual({
      kind: 'cadastrar_paciente',
      nome: 'Maria Fernanda',
      telefone: '5546999998888',
      convenio: 'Unimed',
    });

    const ag = interpretarComandoClinicaEquipeTexto(
      'agendar consulta Joao Pedro 46988887777 amanha 14:30 avaliacao 250',
      '2026-12-04'
    );
    expect(ag?.kind).toBe('agendar_consulta');
    if (ag?.kind === 'agendar_consulta') {
      expect(ag.dataIso).toBe('2026-12-05');
      expect(ag.hora).toBe('14:30');
      expect(ag.valor).toBe(250);
    }

    expect(interpretarComandoClinicaEquipeTexto('consultas de hoje')?.kind).toBe('consultar_agenda');
    expect(interpretarComandoClinicaEquipeTexto('resumo da clinica')?.kind).toBe('resumo_clinica');
    expect(interpretarRespostaPacienteClinicaTexto('CONFIRMO')).toBe('confirmar');
    expect(interpretarRespostaPacienteClinicaTexto('Preciso remarcar para semana que vem')).toBe('remarcar');
    expect(interpretarRespostaPacienteClinicaTexto('minha consulta')).toBe('minha_consulta');
    expect(interpretarRespostaPacienteClinicaTexto('quero agendar uma avaliação')).toBe('agendar_solicitacao');
  });

  it('calcula orçamento de tratamento com desconto e resumo da clínica', () => {
    const itens = normalizarItensOrcamentoClinica([
      { procedimento: 'Limpeza', sessoes: 2, valorUnitario: 180 },
      { procedimento: 'Clareamento', sessoes: 1, valorUnitario: 640 },
    ]);
    expect(calcularTotalOrcamentoClinica(itens, 100)).toBe(900);

    const resumo = calcularResumoClinica({
      dataHojeIso: '2026-12-04',
      pacientes: [
        {
          id: 'p1',
          nome: 'Ana',
          telefone: '5546999112233',
          cpf: '',
          dataNascimento: '',
          convenio: 'Particular',
          numeroCarteirinha: '',
          alergias: '',
          observacoesClinicas: '',
          status: 'ativo',
          createdAt: '',
        },
      ],
      consultas: [
        {
          id: 'c1',
          pacienteId: 'p1',
          pacienteNome: 'Ana',
          pacienteTelefone: '5546999112233',
          profissional: 'Dr. João',
          procedimento: 'Consulta',
          dataHoraIso: '2026-12-04T10:00',
          duracaoMin: 40,
          valor: 300,
          convenio: 'Particular',
          status: 'confirmada',
          pagamentoStatus: 'pago',
          lembrete24hEnviado: true,
          lembrete2hEnviado: false,
          observacoes: '',
          origem: 'painel',
        },
      ],
    });
    expect(resumo.pacientesAtivos).toBe(1);
    expect(resumo.consultasHojeTotal).toBe(1);
    expect(resumo.confirmadasHoje).toBe(1);
    expect(resumo.faturamentoRealizadoMes).toBe(300);
  });

  it('isola consultas por DDD completo (mesmos 8 dígitos de outro DDD NÃO confirma nem vê consulta)', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          owner_key: 'phone:99048990',
          user_id: 'u-cli-1',
          nome_clinica: 'Clínica Vida',
          whatsapp_owner_id: 'clinica_u-cli-1',
          endereco: 'Av. Central, 100',
          horario_funcionamento: 'Seg a Sex 08h-18h',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'cons-ddd46',
          paciente_nome: 'Paciente DDD46',
          paciente_telefone: '5546999112233',
          procedimento: 'Retorno',
          profissional: 'Dra. Carla',
          data_hora_iso: '2099-05-10T15:00',
          status: 'agendada',
        },
      ]);

    const respostas: string[] = [];
    const ok = await processarMensagemPacienteClinicaWhatsApp({
      waOwnerId: 'clinica_u-cli-1',
      cleanPhone: '5541999112233', // DDD 41 diferente!
      texto: 'minha consulta',
      responder: async (m) => {
        respostas.push(m);
      },
    });

    expect(ok).toBe(true);
    expect(respostas[0]).toContain('Não encontrei consultas futuras');
    expect(executeRawMock).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE financas_pessoais_clinica_consultas'), expect.anything());
  });

  it('confirma presença quando o DDD e os 8 últimos dígitos conferem no WhatsApp próprio da clínica', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          owner_key: 'phone:99048990',
          user_id: 'u-cli-1',
          nome_clinica: 'Clínica Vida',
          whatsapp_owner_id: 'clinica_u-cli-1',
          endereco: 'Av. Central, 100',
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'cons-ddd46',
          paciente_nome: 'Paciente DDD46',
          paciente_telefone: '5546999112233',
          procedimento: 'Retorno',
          profissional: 'Dra. Carla',
          data_hora_iso: '2099-05-10T15:00',
          status: 'agendada',
        },
      ]);

    const respostas: string[] = [];
    const ok = await processarMensagemPacienteClinicaWhatsApp({
      waOwnerId: 'clinica_u-cli-1',
      cleanPhone: '5546999112233',
      texto: 'CONFIRMO',
      responder: async (m) => {
        respostas.push(m);
      },
    });

    expect(ok).toBe(true);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE financas_pessoais_clinica_consultas SET status = $1'),
      'confirmada',
      'cons-ddd46'
    );
    expect(respostas[0]).toContain('Presença confirmada');
    expect(respostas[0]).toContain('Clínica Vida');
  });

  it('resolve clínica por ownerId clinica_<userId> mesmo antes de salvar config e dispara lembrete pelo WhatsApp da clínica', async () => {
    queryRawMock.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    userFindUniqueMock.mockResolvedValueOnce({ id: 'u-99', name: 'Instituto Saúde', phone: '5546999048990' });

    const resolvido = await resolverClinicaPorWhatsappOwnerId('clinica_u-99');
    expect(resolvido?.ownerKey).toBe('phone:999048990'.slice(-8) ? 'phone:99048990' : '');
    expect(resolvido?.config.whatsappOwnerId).toBe('clinica_u-99');

    queryRawMock.mockResolvedValueOnce([
      {
        id: 'cons-lemb-1',
        paciente_nome: 'Carlos Alberto',
        paciente_telefone: '5546999223344',
        data_hora_iso: '2099-05-10T09:00',
        profissional: 'Dr. Lucas',
        procedimento: 'Consulta',
        nome_clinica: 'Instituto Saúde',
        clinica_endereco: 'Rua Paraná, 50',
        whatsapp_owner_id: 'clinica_u-99',
      },
    ]);
    sendBaileysMock.mockResolvedValueOnce({ sent: true });

    const disp = await dispararLembretesClinica();
    expect(disp.enviados).toBe(1);
    expect(sendBaileysMock).toHaveBeenCalledWith(
      '5546999223344',
      expect.stringContaining('Instituto Saúde'),
      undefined,
      'clinica_u-99'
    );

    const enviadas: string[] = [];
    const tratouEquipe = await processarComandoClinicaEquipeWhatsApp({
      ownerKey: 'phone:99048990',
      allKeys: ['phone:99048990'],
      cleanPhone: '5546999048990',
      sendJid: '5546999048990',
      texto: 'cadastrar paciente Lucas Lima 46999554433 Unimed',
      enviarMensagem: async (_jid, msg) => {
        enviadas.push(msg);
      },
    });
    expect(tratouEquipe).toBe(true);
    expect(enviadas[0]).toContain('Paciente cadastrado');
  });

  it('ao receber QUERO AGENDAR de paciente já cadastrado, resolve nome real do cadastro (com checagem de DDD)', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          owner_key: 'phone:99048990',
          user_id: 'u-cli-1',
          nome_clinica: 'Clínica Vida',
          whatsapp_owner_id: 'clinica_u-cli-1',
          horario_funcionamento: 'Seg a Sex 08:00-18:00',
        },
      ])
      .mockResolvedValueOnce([]) // consultas futuras
      .mockResolvedValueOnce([
        { nome: 'Paciente Outro DDD', telefone: '5541999112233' },
        { nome: 'Fernanda Souza', telefone: '5546999112233' },
      ]);

    const respostas: string[] = [];
    const ok = await processarMensagemPacienteClinicaWhatsApp({
      waOwnerId: 'clinica_u-cli-1',
      cleanPhone: '5546999112233',
      texto: 'Quero agendar consulta para amanhã de manhã',
      responder: async (m) => {
        respostas.push(m);
      },
    });

    expect(ok).toBe(true);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO financas_pessoais_clinica_consultas'),
      expect.any(String),
      'phone:99048990',
      'Fernanda Souza',
      '5546999112233',
      expect.any(String),
      expect.stringContaining('Quero agendar')
    );
  });
});
