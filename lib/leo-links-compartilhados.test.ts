import { beforeEach, describe, expect, it, vi } from 'vitest';

const queryRawMock = vi.fn();
const executeRawMock = vi.fn();

vi.mock('./prisma', () => ({
  default: {
    $queryRawUnsafe: (...args: any[]) => queryRawMock(...args),
    $executeRawUnsafe: (...args: any[]) => executeRawMock(...args),
  },
}));

import {
  carregarDadosPublicosDoLink,
  montarMensagemWhatsAppLinkCompartilhado,
  registrarRespostaPublicaLink,
} from './leo-links-compartilhados';

describe('Links públicos de compartilhamento (Agenda & Orçamentos Obras/Agro)', () => {
  beforeEach(() => {
    queryRawMock.mockReset();
    executeRawMock.mockReset().mockResolvedValue(1);
  });

  it('agenda para CLIENTE filtra estritamente eventos de cliente (nunca vaza privado/cônjuge)', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'lnk-1',
          token: 'tok-cli',
          tipo: 'agenda',
          recurso_id: 'agenda',
          owner_key: 'phone:99048990',
          user_id: 'u-1',
          dono_nome: 'Eng. Carlos',
          titulo: 'Visitas na Obra',
          alvo_tipo: 'cliente',
          destinatario_nome: 'Marcos Silva',
          destinatario_telefone: '5546999112233',
          permite_aprovar: false,
          aprovado_status: 'pendente',
          visualizacoes: 0,
          ativo: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'l-priv',
          titulo: 'Consulta médica particular',
          data_hora_iso: '2099-01-10T09:00',
          recorrencia: 'nenhuma',
          local: '',
          observacoes: '',
          compartilhar_com: 'privado',
          cliente_phone: '',
        },
        {
          id: 'l-conj',
          titulo: 'Jantar aniversário esposa',
          data_hora_iso: '2099-01-11T20:00',
          recorrencia: 'nenhuma',
          local: '',
          observacoes: '',
          compartilhar_com: 'conjuge',
          cliente_phone: '',
        },
        {
          id: 'l-outro-cli',
          titulo: 'Reunião outro cliente',
          data_hora_iso: '2099-01-12T10:00',
          recorrencia: 'nenhuma',
          local: '',
          observacoes: '',
          compartilhar_com: 'cliente',
          cliente_phone: '5541999887766', // DDD/telefone diferente!
        },
        {
          id: 'l-ok-cli',
          titulo: 'Vistoria fundação Casa Verde',
          data_hora_iso: '2099-01-13T14:00',
          recorrencia: 'nenhuma',
          local: 'Rua das Flores, 100',
          observacoes: 'Levar planta baixa',
          compartilhar_com: 'cliente',
          cliente_phone: '5546999112233',
        },
      ]);

    const res = await carregarDadosPublicosDoLink('tok-cli');
    expect(res).not.toBeNull();
    expect(res?.agenda?.compromissos).toHaveLength(1);
    expect(res?.agenda?.compromissos[0].id).toBe('l-ok-cli');
    expect(res?.agenda?.compromissos[0].titulo).toBe('Vistoria fundação Casa Verde');
  });

  it('orçamento de produto AGRO retorna itens corretos e permite aprovação do cliente', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'lnk-agro',
          token: 'tok-agro',
          tipo: 'orcamento_agro',
          recurso_id: 'orc-1',
          owner_key: 'phone:99048990',
          user_id: 'u-1',
          dono_nome: 'Fazenda Esperança',
          titulo: 'Orçamento Insumos Milho',
          alvo_tipo: 'cliente',
          destinatario_nome: 'João Produtor',
          destinatario_telefone: '5546999223344',
          permite_aprovar: true,
          aprovado_status: 'pendente',
          visualizacoes: 1,
          ativo: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'orc-1',
          propriedade_id: 'prop-1',
          safra_id: 'saf-1',
          titulo: 'Orçamento Insumos Milho',
          categoria: 'Insumos',
          destinatario_nome: 'João Produtor',
          validade: '2026-12-30',
          observacoes: 'Entrega na fazenda',
          status: 'enviado',
          valor_total: 4200,
          itens_json: JSON.stringify([
            { produto: 'Ureia 45%', categoria: 'Fertilizantes', quantidade: 10, unidade: 'sc', valorUnitario: 420, subtotal: 4200, fornecedor: 'Coasul' },
          ]),
        },
      ])
      .mockResolvedValueOnce([{ nome: 'Fazenda Esperança' }])
      .mockResolvedValueOnce([{ nome: 'Milho Safrinha 2027' }]);

    const dados = await carregarDadosPublicosDoLink('tok-agro');
    expect(dados?.orcamentoAgro?.orcamento.titulo).toBe('Orçamento Insumos Milho');
    expect(dados?.orcamentoAgro?.orcamento.valorTotal).toBe(4200);
    expect(dados?.orcamentoAgro?.orcamento.itens[0].produto).toBe('Ureia 45%');

    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'lnk-agro',
          tipo: 'orcamento_agro',
          recurso_id: 'orc-1',
          owner_key: 'user:u-1',
          titulo: 'Orçamento Insumos Milho',
          destinatario_nome: 'João Produtor',
          permite_aprovar: true,
        },
      ]);
    const resp = await registrarRespostaPublicaLink('tok-agro', {
      status: 'aprovado',
      nome: 'João Produtor',
      observacao: 'Pode fechar o pedido.',
    });
    expect(resp.ok).toBe(true);
    expect(executeRawMock).toHaveBeenCalled();
  });

  it('formata mensagem WhatsApp para orçamento de obra e agro com link', () => {
    const msgObra = montarMensagemWhatsAppLinkCompartilhado({
      tipo: 'orcamento_obra',
      donoNome: 'Construtora Silva',
      destinatarioNome: 'Mariana',
      titulo: 'Pisos e Revestimentos Cozinha',
      url: 'https://app.test/compartilhar/abc',
      valorTotal: 8450,
    });
    expect(msgObra).toContain('Orçamento de Produtos da Obra');
    expect(msgObra).toContain('8.450,00');
    expect(msgObra).toContain('https://app.test/compartilhar/abc');
  });

  it('orçamento Agro para CÔNJUGE/FAMÍLIA inclui resumo financeiro quando autorizado', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'lnk-fam',
          token: 'tok-fam',
          tipo: 'orcamento_agro',
          recurso_id: 'orc-fam',
          owner_key: 'phone:99048990',
          user_id: 'u-1',
          dono_nome: 'Família Cielo',
          titulo: 'Insumos Safra 26/27',
          alvo_tipo: 'conjuge',
          destinatario_nome: 'Ana',
          destinatario_telefone: '5546999887766',
          permite_aprovar: true,
          incluir_financas: true,
          aprovado_status: 'pendente',
          visualizacoes: 0,
          ativo: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'orc-fam',
          propriedade_id: '',
          safra_id: '',
          titulo: 'Insumos Safra 26/27',
          categoria: 'Insumos',
          destinatario_nome: 'Ana',
          validade: '',
          observacoes: '',
          status: 'enviado',
          valor_total: 15000,
          itens_json: JSON.stringify([
            { produto: 'Adubo NPK', categoria: 'Insumos', quantidade: 50, unidade: 'sc', valorUnitario: 300, subtotal: 15000, fornecedor: '' },
          ]),
        },
      ])
      .mockResolvedValueOnce([
        { tipo: 'receita', total: 85000 },
        { tipo: 'despesa', total: 32000 },
      ])
      .mockResolvedValueOnce([
        { tipo: 'receita', total: 18000 },
        { tipo: 'despesa', total: 6400 },
      ]);

    const dados = await carregarDadosPublicosDoLink('tok-fam');
    expect(dados?.orcamentoAgro?.resumoFinanceiro?.receitasAgro).toBe(85000);
    expect(dados?.orcamentoAgro?.resumoFinanceiro?.despesasAgro).toBe(32000);
    expect(dados?.orcamentoAgro?.resumoFinanceiro?.resultadoAgro).toBe(53000);
    expect(dados?.orcamentoAgro?.resumoFinanceiro?.saldoFamiliaMes).toBe(11600);
  });

  it('orçamento de tratamento CLÍNICA retorna procedimentos e atualiza status ao aprovar', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'lnk-cli-orc',
          token: 'tok-cli-orc',
          tipo: 'orcamento_clinica',
          recurso_id: 'orc-cli-1',
          owner_key: 'phone:99048990',
          user_id: 'u-1',
          dono_nome: 'Clínica Vida',
          titulo: 'Plano Odontológico',
          alvo_tipo: 'cliente',
          destinatario_nome: 'João Silva',
          destinatario_telefone: '5546999112233',
          permite_aprovar: true,
          incluir_financas: false,
          aprovado_status: 'pendente',
          visualizacoes: 0,
          ativo: true,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'orc-cli-1',
          titulo: 'Plano Odontológico',
          paciente_nome: 'João Silva',
          profissional: 'Dra. Marina',
          validade: '2026-12-30',
          observacoes: 'Parcelamento em 3x',
          status: 'enviado',
          desconto: 100,
          valor_total: 900,
          itens_json: JSON.stringify([
            { procedimento: 'Limpeza', sessoes: 2, valorUnitario: 180, subtotal: 360, observacao: 'Geral' },
            { procedimento: 'Clareamento', sessoes: 1, valorUnitario: 640, subtotal: 640, observacao: 'Superior/Inferior' },
          ]),
        },
      ])
      .mockResolvedValueOnce([{ nome_clinica: 'Clínica Vida Odonto' }]);

    const dados = await carregarDadosPublicosDoLink('tok-cli-orc');
    expect(dados?.orcamentoClinica?.orcamento.clinicaNome).toBe('Clínica Vida Odonto');
    expect(dados?.orcamentoClinica?.orcamento.valorTotal).toBe(900);
    expect(dados?.orcamentoClinica?.orcamento.itens).toHaveLength(2);

    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'lnk-cli-orc',
          token: 'tok-cli-orc',
          tipo: 'orcamento_clinica',
          recurso_id: 'orc-cli-1',
          owner_key: 'user:u-1',
          titulo: 'Plano Odontológico',
          destinatario_nome: 'João Silva',
          permite_aprovar: true,
        },
      ]);

    const resp = await registrarRespostaPublicaLink('tok-cli-orc', {
      status: 'aprovado',
      nome: 'João Silva',
    });
    expect(resp.ok).toBe(true);
    expect(executeRawMock).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE financas_pessoais_clinica_orcamentos'),
      'aprovado',
      'orc-cli-1'
    );
  });
});
