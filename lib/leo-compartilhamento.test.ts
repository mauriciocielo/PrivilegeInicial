import { describe, expect, it, vi, beforeEach } from 'vitest';

const queryRawMock = vi.fn();
const executeRawMock = vi.fn();

vi.mock('./prisma', () => ({
  default: {
    $queryRawUnsafe: (...args: any[]) => queryRawMock(...args),
    $executeRawUnsafe: (...args: any[]) => executeRawMock(...args),
    user: { findUnique: vi.fn() },
  },
}));

import {
  chavesDoParceiro,
  interpretarComandoCompartilhar,
  mensagemConvite,
  mesmoTelefone,
  normalizarTelefoneConvite,
  telefonesAgendaCompartilhada,
} from './leo-compartilhamento';
import {
  calcularTotalOrcamentoAgro,
  montarMensagemOrcamentoAgroWhatsApp,
  normalizarItensOrcamentoAgro,
} from './financas-pessoais-agro-utils';

describe('Compartilhamento: comandos no WhatsApp', () => {
  it('casal: finanças e agenda', () => {
    expect(interpretarComandoCompartilhar('compartilhar finanças e agenda com 46 99999-8888 Ana')).toEqual({
      kind: 'convidar', escopo: 'casal', telefone: '5546999998888', nome: 'Ana',
    });
    expect(interpretarComandoCompartilhar('Compartilhar minha agenda com (46) 99999-8888')).toMatchObject({ kind: 'convidar', escopo: 'casal' });
    expect(interpretarComandoCompartilhar('adicionar minha esposa 46999998888 no compartilhamento')).toMatchObject({ kind: 'convidar', escopo: 'casal' });
  });

  it('equipes de obras, agro e frota', () => {
    expect(interpretarComandoCompartilhar('adicionar 46 99999-7777 João na equipe da obra')).toEqual({
      kind: 'convidar', escopo: 'obras', telefone: '5546999997777', nome: 'João',
    });
    expect(interpretarComandoCompartilhar('compartilhar fazenda com 46 99999-6666 Pedro')).toMatchObject({ kind: 'convidar', escopo: 'agro', nome: 'Pedro' });
    expect(interpretarComandoCompartilhar('compartilhar fazenda com 46 99999-6666 Pedro como peão')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro',
      nome: 'Pedro',
      papel: 'operacional',
    });
    expect(interpretarComandoCompartilhar('compartilhar fazenda com 46 99999-6666 Ana como gestor')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro',
      nome: 'Ana',
      papel: 'gestor',
    });
    expect(interpretarComandoCompartilhar('compartilhar frota com 46 99999-5555 Carla')).toMatchObject({ kind: 'convidar', escopo: 'logistica', nome: 'Carla' });
    expect(interpretarComandoCompartilhar('compartilhar as obras com 4699995555')).toMatchObject({ kind: 'convidar', escopo: 'obras' });
  });

  it('aceitar, recusar, listar, sair e remover', () => {
    expect(interpretarComandoCompartilhar('ACEITO COMPARTILHAR')).toEqual({ kind: 'aceitar' });
    expect(interpretarComandoCompartilhar('aceito o convite')).toEqual({ kind: 'aceitar' });
    expect(interpretarComandoCompartilhar('RECUSO O CONVITE')).toEqual({ kind: 'recusar' });
    expect(interpretarComandoCompartilhar('meus compartilhamentos')).toEqual({ kind: 'listar' });
    expect(interpretarComandoCompartilhar('quem vê meus dados?')).toEqual({ kind: 'listar' });
    expect(interpretarComandoCompartilhar('sair do compartilhamento')).toEqual({ kind: 'sair', escopo: null });
    expect(interpretarComandoCompartilhar('sair da equipe da obra')).toMatchObject({ kind: 'sair', escopo: 'obras' });
    expect(interpretarComandoCompartilhar('parar de compartilhar com 46 99999-8888')).toMatchObject({ kind: 'remover', telefone: '5546999998888' });
    expect(interpretarComandoCompartilhar('remover 46999997777 da equipe da obra')).toMatchObject({ kind: 'remover', escopo: 'obras' });
  });

  it('não confunde com outras mensagens', () => {
    for (const t of [
      'Gastei 50 no mercado',
      'aceito',
      'ACEITO',
      'compartilhar o pdf do resumo',
      'me lembra de ligar pro 46 99999-8888 amanhã',
      'adiciona arroz na lista de mercado',
    ]) {
      expect(interpretarComandoCompartilhar(t), t).toBeNull();
    }
  });
});

describe('Compartilhamento: telefone e segurança', () => {
  it('normaliza com DDD e rejeita número incompleto', () => {
    expect(normalizarTelefoneConvite('(46) 99999-8888')).toBe('5546999998888');
    expect(normalizarTelefoneConvite('5546999998888')).toBe('5546999998888');
    expect(normalizarTelefoneConvite('4632231234')).toBe('554632231234');
    expect(normalizarTelefoneConvite('99999-8888')).toBe('');
  });

  it('mesmo final em DDD diferente NÃO é a mesma pessoa', () => {
    expect(mesmoTelefone('5546999998888', '46999998888')).toBe(true);
    expect(mesmoTelefone('5546999998888', '41999998888')).toBe(false);
    expect(mesmoTelefone('5546999998888', '')).toBe(false);
  });

  it('o convite explica o que é compartilhado e como aceitar', () => {
    const casal = mensagemConvite({ donoNome: 'Maurício Cielo', escopo: 'casal' });
    expect(casal).toContain('Maurício Cielo');
    expect(casal).toContain('ACEITO COMPARTILHAR');
    expect(casal).toMatch(/finanças e a agenda/);
    const obra = mensagemConvite({ donoNome: 'Maurício Cielo', escopo: 'obras' });
    expect(obra).toMatch(/não\* vê as finanças pessoais/);
    expect(obra).toContain('controle de obras');
    const cli = mensagemConvite({ donoNome: 'Maurício Cielo', escopo: 'agenda_cliente' });
    expect(cli).toMatch(/não\* vê finanças/);
    expect(cli).toContain('agenda de visitas e compromissos');
  });
});

describe('Agenda compartilhada (cônjuge & cliente) + Orçamentos Agro', () => {
  beforeEach(() => {
    queryRawMock.mockReset();
    executeRawMock.mockReset().mockResolvedValue(1);
  });

  it('interpreta convites de agenda só para cônjuge, agenda com cliente e orçamentos de obra/agro', () => {
    expect(interpretarComandoCompartilhar('compartilhar só a agenda com 46 99999-8888 Ana')).toMatchObject({
      kind: 'convidar',
      escopo: 'agenda_conjuge',
      telefone: '5546999998888',
      nome: 'Ana',
    });
    expect(interpretarComandoCompartilhar('compartilhar agenda com cliente 46 99999-1111 Marcos')).toMatchObject({
      kind: 'convidar',
      escopo: 'agenda_cliente',
      telefone: '5546999991111',
      nome: 'Marcos',
    });
    expect(interpretarComandoCompartilhar('compartilhar orçamento da obra com 46 99999-2222 Lucas')).toMatchObject({
      kind: 'convidar',
      escopo: 'obras',
      telefone: '5546999992222',
      nome: 'Lucas',
    });
    expect(interpretarComandoCompartilhar('compartilhar orçamento agro com 46 99999-3333 Pedro')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro',
      telefone: '5546999993333',
      nome: 'Pedro',
    });
    expect(interpretarComandoCompartilhar('compartilhar fazenda e finanças com família 46 99999-4444 Gabriel')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro_familia',
      telefone: '5546999994444',
      nome: 'Gabriel',
    });
    expect(interpretarComandoCompartilhar('compartilhar agro com minha esposa 46 99999-8888 Ana')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro_familia',
      telefone: '5546999998888',
      nome: 'Ana',
    });
  });

  it('chavesDoParceiro unifica finanças para casal e agro_familia, mas isola peão agro', async () => {
    queryRawMock
      .mockResolvedValueOnce([
        {
          id: 'c-fam',
          escopo: 'agro_familia',
          dono_owner_key: 'phone:99048990',
          dono_phone: '5546999048990',
          dono_nome: 'Maurício',
          dono_user_id: 'u-dono',
          membro_phone: '5546999445566',
          membro_owner_key: 'phone:99445566',
          membro_nome: 'Gabriel',
          status: 'ativo',
          papel: 'gestor',
        },
        {
          id: 'c-peao',
          escopo: 'agro',
          dono_owner_key: 'phone:99048990',
          dono_phone: '5546999048990',
          dono_nome: 'Maurício',
          dono_user_id: 'u-dono',
          membro_phone: '5546999778899',
          membro_owner_key: 'phone:99778899',
          membro_nome: 'Peão José',
          status: 'ativo',
          papel: 'operacional',
        },
      ])
      .mockResolvedValueOnce([]) // cônjuge vinculado no painel: nenhum
      .mockResolvedValueOnce([{ user_id: 'u-gabriel', phone: '5546999445566' }]);

    const keys = await chavesDoParceiro('5546999048990');
    expect(keys).toContain('phone:99445566');
    expect(keys).toContain('user:u-gabriel');
    // Peão com escopo 'agro' operacional NUNCA entra nas finanças compartilhadas
    expect(keys).not.toContain('phone:99778899');
  });

  it('cônjuge vinculado no painel entra nas finanças dos dois (caso Maurício e Karen)', async () => {
    const linhaKaren = {
      nome: 'Karen',
      phone: '5546991158139',
      user_id: 'u-karen',
      conjuge_nome: 'Maurício',
      conjuge_phone: '5546999016003',
      conjuge_user_id: 'u-mau',
    };
    // Do lado do Maurício: sem compartilhamento pelo WhatsApp, só o vínculo que a Karen fez no painel
    queryRawMock.mockResolvedValueOnce([]).mockResolvedValueOnce([linhaKaren]);
    const doMau = await chavesDoParceiro('5546999016003');
    expect(doMau).toContain('phone:91158139');
    expect(doMau).toContain('user:u-karen');
    // Do lado da Karen
    queryRawMock.mockResolvedValueOnce([]).mockResolvedValueOnce([linhaKaren]);
    const daKaren = await chavesDoParceiro('5546991158139');
    expect(daKaren).toContain('phone:99016003');
    expect(daKaren).toContain('user:u-mau');
    // Mesmo final, outro DDD: não é o Maurício
    queryRawMock.mockResolvedValueOnce([]).mockResolvedValueOnce([linhaKaren]);
    expect(await chavesDoParceiro('5541999016003')).toEqual([]);
  });

  it('telefonesAgendaCompartilhada respeita privado, cônjuge e cliente com DDD', async () => {
    // Privado nunca dispara para terceiros nem consulta compartilhamentos
    expect(await telefonesAgendaCompartilhada('5546999048990', 'privado', '5546999112233')).toEqual([]);

    // Retorna compartilhamento casal para 'conjuge'
    queryRawMock.mockResolvedValue([
      {
        id: '1',
        escopo: 'casal',
        dono_owner_key: 'phone:99048990',
        dono_phone: '5546999048990',
        dono_nome: 'Maurício',
        dono_user_id: 'u1',
        membro_phone: '5546999887766',
        membro_owner_key: 'phone:99887766',
        membro_nome: 'Ana',
        status: 'ativo',
        papel: 'gestor',
      },
    ]);
    const destConjuge = await telefonesAgendaCompartilhada('5546999048990', 'conjuge');
    expect(destConjuge).toEqual([{ telefone: '5546999887766', nome: 'Ana', perfil: 'conjuge' }]);

    // Para 'cliente' com telefone específico, notifica somente o cliente (não mistura cônjuge!)
    queryRawMock.mockResolvedValue([]);
    const destCliente = await telefonesAgendaCompartilhada('5546999048990', 'cliente', '(46) 99911-2233');
    expect(destCliente).toEqual([{ telefone: '5546999112233', nome: '', perfil: 'cliente' }]);
  });

  it('normaliza itens de orçamento de produtos agro e formata WhatsApp', () => {
    const itens = normalizarItensOrcamentoAgro([
      { produto: 'Semente Soja BMX', quantidade: 20, unidade: 'sc', valorUnitario: 480, fornecedor: 'Coasul' },
      { produto: 'Glifosato 480', quantidade: 10, unidade: 'gal', valorUnitario: 310 },
      { produto: '   ', quantidade: 5, valorUnitario: 100 },
    ]);
    expect(itens).toHaveLength(2);
    expect(itens[0].subtotal).toBe(9600);
    expect(itens[1].subtotal).toBe(3100);
    expect(calcularTotalOrcamentoAgro(itens)).toBe(12700);

    const msg = montarMensagemOrcamentoAgroWhatsApp({
      titulo: 'Insumos Plantio 26/27',
      destinatarioNome: 'Fazenda Boa Vista',
      fazendaNome: 'Fazenda Boa Vista',
      safraNome: 'Soja 26/27',
      itens,
      valorTotal: 12700,
      validade: '2026-12-20',
      linkPublico: 'https://exemplo.com/compartilhar/tok123',
    });
    expect(msg).toContain('Insumos Plantio 26/27');
    expect(msg).toContain('Semente Soja BMX');
    expect(msg).toContain('12.700,00');
    expect(msg).toContain('https://exemplo.com/compartilhar/tok123');
  });
});
