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
  interpretarDadosAgendamentoPacienteTexto,
  interpretarRespostaPacienteClinicaTexto,
  normalizarItensOrcamentoClinica,
  processarComandoClinicaEquipeWhatsApp,
  processarMensagemPacienteClinicaWhatsApp,
  resolverClinicaPorWhatsappOwnerId,
  tratarConfirmacaoConsultaClinicaPorTelefone,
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

  it('interpreta confirmações flexíveis e trata confirmação pelo WhatsApp fallback com trava de DDD', async () => {
    expect(interpretarRespostaPacienteClinicaTexto('Sim, confirmo presencialmente!')).toBe('confirmar');
    expect(interpretarRespostaPacienteClinicaTexto('Pode confirmar')).toBe('confirmar');
    expect(interpretarRespostaPacienteClinicaTexto('✅')).toBe('confirmar');
    expect(interpretarRespostaPacienteClinicaTexto('Não confirmo minha ida')).toBe('remarcar');

    // Genérico "Sim" sem lembrete 24h enviado não intercepta assinante Léo no fallback
    queryRawMock.mockResolvedValueOnce([
      {
        id: 'cons-sem-lemb',
        paciente_telefone: '5546999112233',
        data_hora_iso: '2099-06-10T10:00',
        status: 'agendada',
        lembrete_24h_enviado: false,
        nome_clinica: 'Clínica Vida',
      },
    ]);
    const respVazio: string[] = [];
    const naoInterceptou = await tratarConfirmacaoConsultaClinicaPorTelefone({
      cleanPhone: '5546999112233',
      texto: 'Sim',
      responder: async (m) => {
        respVazio.push(m);
      },
    });
    expect(naoInterceptou).toBe(false);
    expect(executeRawMock).not.toHaveBeenCalled();

    // DDD diferente com "Confirmo" explícito NÃO altera consulta de outro DDD
    queryRawMock.mockResolvedValueOnce([
      {
        id: 'cons-ddd41',
        paciente_telefone: '5541999112233',
        data_hora_iso: '2099-06-10T10:00',
        status: 'agendada',
        lembrete_24h_enviado: true,
        nome_clinica: 'Clínica Vida',
      },
    ]);
    const outroDdd = await tratarConfirmacaoConsultaClinicaPorTelefone({
      cleanPhone: '5546999112233',
      texto: 'Sim, confirmo presença',
      responder: async (m) => {
        respVazio.push(m);
      },
    });
    expect(outroDdd).toBe(false);
    expect(executeRawMock).not.toHaveBeenCalled();

    // Mesmo DDD confirma e grava status 'confirmada'
    queryRawMock.mockResolvedValueOnce([
      {
        id: 'cons-ok-46',
        paciente_telefone: '5546999112233',
        data_hora_iso: '2099-06-10T10:00',
        status: 'agendada',
        lembrete_24h_enviado: true,
        nome_clinica: 'Clínica Vida',
        clinica_endereco: 'Av. Brasil, 200',
      },
    ]);
    const respOk: string[] = [];
    const confirmou = await tratarConfirmacaoConsultaClinicaPorTelefone({
      cleanPhone: '5546999112233',
      texto: 'Sim, confirmo presença',
      responder: async (m) => {
        respOk.push(m);
      },
    });
    expect(confirmou).toBe(true);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE financas_pessoais_clinica_consultas SET status = $1'),
      'confirmada',
      'cons-ok-46'
    );
    expect(respOk[0]).toContain('Presença confirmada');
  });

  it('Théo auxilia o paciente a agendar pelo WhatsApp validando especialista, disponibilidade e conflito de horário', async () => {
    const parsed = interpretarDadosAgendamentoPacienteTexto({
      texto: 'Quero agendar limpeza dia 20/12 às 15:00 com a Dra. Camila',
      profissionais: [{ id: 'p-camila', nome: 'Dra. Camila', especialidade: 'Odontologia', duracaoPadraoMin: 40, valorPadrao: 250 }],
      hojeIso: '2026-12-04',
    });
    expect(parsed.dataIso).toBe('2026-12-20');
    expect(parsed.hora).toBe('15:00');
    expect(parsed.temHoraExplicita).toBe(true);
    expect(parsed.profissionalId).toBe('p-camila');

    // Caso 1: Horário ocupado às 14:00 -> Théo NÃO agenda em conflito e sugere horários livres
    queryRawMock
      .mockResolvedValueOnce([
        {
          owner_key: 'phone:99048990',
          user_id: 'u-cli-1',
          nome_clinica: 'Clínica Vida',
          whatsapp_owner_id: 'clinica_u-cli-1',
          horario_funcionamento: 'Seg a Sex, 08:00 às 18:00',
        },
      ]) // config
      .mockResolvedValueOnce([]) // minhas consultas futuras
      .mockResolvedValueOnce([{ id: 'pac-1', nome: 'Mariana Costa', telefone: '5546999112233', convenio: 'Unimed' }]) // paciente
      .mockResolvedValueOnce([
        { id: 'prof-1', nome: 'Dra. Camila', especialidade: 'Odontologia', duracao_padrao_min: 40, valor_padrao: 250 },
      ]) // profissionais
      .mockResolvedValueOnce([
        { data_hora_iso: '2026-12-20T14:00', duracao_min: 60, profissional_id: 'prof-1', profissional: 'Dra. Camila' },
      ]); // ocupados no dia

    const respOcupado: string[] = [];
    await processarMensagemPacienteClinicaWhatsApp({
      waOwnerId: 'clinica_u-cli-1',
      cleanPhone: '5546999112233',
      texto: 'Quero agendar avaliação dia 20/12 às 14:00 com a Dra. Camila',
      responder: async (m) => {
        respOcupado.push(m);
      },
    });
    expect(executeRawMock).not.toHaveBeenCalled();
    expect(respOcupado[0]).toContain('não está disponível');
    expect(respOcupado[0]).toContain('Horários livres');

    // Caso 2: Horário livre às 15:30 -> Théo cria consulta real 'agendada'
    queryRawMock
      .mockResolvedValueOnce([
        {
          owner_key: 'phone:99048990',
          user_id: 'u-cli-1',
          nome_clinica: 'Clínica Vida',
          whatsapp_owner_id: 'clinica_u-cli-1',
          horario_funcionamento: 'Seg a Sex, 08:00 às 18:00',
        },
      ]) // config
      .mockResolvedValueOnce([]) // minhas consultas futuras
      .mockResolvedValueOnce([{ id: 'pac-1', nome: 'Mariana Costa', telefone: '5546999112233', convenio: 'Unimed' }]) // paciente
      .mockResolvedValueOnce([
        { id: 'prof-1', nome: 'Dra. Camila', especialidade: 'Odontologia', duracao_padrao_min: 40, valor_padrao: 250 },
      ]) // profissionais
      .mockResolvedValueOnce([]); // nenhum ocupado às 15:30

    const respLivre: string[] = [];
    await processarMensagemPacienteClinicaWhatsApp({
      waOwnerId: 'clinica_u-cli-1',
      cleanPhone: '5546999112233',
      texto: 'Pode marcar dia 20/12 às 15:30 com a Dra. Camila então',
      responder: async (m) => {
        respLivre.push(m);
      },
    });
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO financas_pessoais_clinica_consultas'),
      expect.any(String),
      'phone:99048990',
      'u-cli-1',
      'pac-1',
      'Mariana Costa',
      '5546999112233',
      'prof-1',
      'Dra. Camila',
      expect.stringMatching(/consulta/i),
      expect.stringMatching(/^\d{4}-12-20T15:30$/),
      40,
      250,
      'Unimed',
      expect.stringContaining('Théo')
    );
    expect(respLivre[0]).toContain('Agendamento confirmado com sucesso pelo Théo');
    expect(respLivre[0]).toContain('Dra. Camila');
  });
});
