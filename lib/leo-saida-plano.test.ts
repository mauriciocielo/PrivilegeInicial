import { describe, expect, it } from 'vitest';
import {
  classificarMotivoCancelamento,
  desisteDoCancelamento,
  ehConfirmacaoExclusao,
  mensagemPedidoConfirmacaoExclusao,
  pareceRespostaDeMotivo,
  pedeCancelamento,
  pedeExclusaoDeDados,
} from './leo-saida-cliente';
import {
  alertaSalarioContas,
  contasNoPeriodo,
  montarTextoPlanoSemana,
  proximoPagamento,
  sugerirMeta,
  vencimentoNoMes,
} from './leo-plano-semana';
import { descreverPrazo, montarAvisoPedidoConcluido, prazoSlaPedidoContador } from './financas-pessoais-premium-plus';

/** O formatador de moeda usa espaço não separável depois do "R$". */
const semNbsp = (s: string) => s.replace(/ /g, ' ');

describe('Fila do contador: prazo (SLA)', () => {
  it('DAS pedido na sexta vence na segunda às 18h (fim de semana não conta)', () => {
    const prazo = prazoSlaPedidoContador('das_mei', new Date('2026-12-04T13:00:00Z')); // sex 10h BRT
    expect(prazo.toISOString()).toBe('2026-12-07T21:00:00.000Z');
    expect(descreverPrazo(prazo)).toBe('segunda (07/12), até as 18h');
  });

  it('revisão de IRPF tem 2 dias úteis', () => {
    expect(prazoSlaPedidoContador('revisao_irpf', new Date('2026-12-01T15:00:00Z')).toISOString()).toBe('2026-12-03T21:00:00.000Z');
    // pedido de sexta à noite (BRT) ainda conta como sexta
    expect(prazoSlaPedidoContador('revisao_irpf', new Date('2026-12-05T01:00:00Z')).toISOString()).toBe('2026-12-08T21:00:00.000Z');
  });

  it('aviso de concluído leva o recado do contador', () => {
    const msg = montarAvisoPedidoConcluido({ nome: 'Ana Souza', tipo: 'das_mei', observacao: 'Guia enviada, vence dia 20.' });
    expect(msg).toContain('Ana');
    expect(msg).toContain('emissão do DAS-MEI');
    expect(msg).toContain('Guia enviada');
    expect(montarAvisoPedidoConcluido({ nome: 'Ana', tipo: 'revisao_irpf' })).not.toContain('Recado');
  });
});

describe('Apagar meus dados pelo WhatsApp', () => {
  it('reconhece o pedido', () => {
    for (const t of [
      'apagar meus dados',
      'Quero excluir todos os meus dados',
      'exclua minha conta',
      'Deleta meu cadastro',
      'apaga tudo que você sabe sobre mim',
      'exclusão dos meus dados',
    ]) {
      expect(pedeExclusaoDeDados(t), t).toBe(true);
    }
  });

  it('não confunde com apagar um lançamento ou lembrete', () => {
    for (const t of ['apagar o último lançamento', 'exclui o lembrete do dentista', 'apaga o gasto de 50', 'meus dados estão certos?', 'remover a meta de lazer']) {
      expect(pedeExclusaoDeDados(t), t).toBe(false);
    }
  });

  it('só "APAGAR TUDO" confirma', () => {
    expect(ehConfirmacaoExclusao('APAGAR TUDO')).toBe(true);
    expect(ehConfirmacaoExclusao('apagar tudo!')).toBe(true);
    expect(ehConfirmacaoExclusao('sim')).toBe(false);
    expect(ehConfirmacaoExclusao('não quero apagar tudo')).toBe(false);
  });

  it('a confirmação explica o que sai, o que fica e como baixar a cópia', () => {
    const msg = mensagemPedidoConfirmacaoExclusao('Ana');
    expect(msg).toContain('APAGAR TUDO');
    expect(msg).toContain('Baixar Meus Dados');
    expect(msg).toMatch(/aceitou o termo/);
  });
});

describe('Cancelamento com motivo', () => {
  it('reconhece o pedido de cancelar a assinatura', () => {
    for (const t of ['quero cancelar minha assinatura', 'Cancela o Léo', 'cancelar o plano', 'não quero mais o serviço', 'encerrar minha assinatura']) {
      expect(pedeCancelamento(t), t).toBe(true);
    }
  });

  it('não confunde com cancelar lembrete, nota ou compra', () => {
    for (const t of [
      'cancelar o lembrete',
      'cancela a nota',
      'cancelei a compra do mercado',
      'cancelar a assinatura da Netflix',
      'quero cancelar o plano da Vivo',
      'como cancelo meu plano de celular?',
    ]) {
      expect(pedeCancelamento(t), t).toBe(false);
    }
    expect(pedeCancelamento('quero cancelar a assinatura do Léo')).toBe(true);
  });

  it('classifica o motivo por número ou texto', () => {
    expect(classificarMotivoCancelamento('1').codigo).toBe('preco');
    expect(classificarMotivoCancelamento('2 - sem tempo').codigo).toBe('sem_uso');
    expect(classificarMotivoCancelamento('achei caro').codigo).toBe('preco');
    expect(classificarMotivoCancelamento('deu erro várias vezes').codigo).toBe('problema');
    expect(classificarMotivoCancelamento('vou mudar de país').codigo).toBe('outro');
  });

  it('um gasto não vira motivo de cancelamento', () => {
    expect(pareceRespostaDeMotivo('gastei 50 no mercado')).toBe(false);
    expect(pareceRespostaDeMotivo('quanto gastei esse mês?')).toBe(false);
    expect(pareceRespostaDeMotivo('3')).toBe(true);
    expect(pareceRespostaDeMotivo('achei caro pagar 39,90')).toBe(true);
    expect(pareceRespostaDeMotivo('não tenho tempo de usar')).toBe(true);
  });

  it('entende quando a pessoa desiste de cancelar', () => {
    expect(desisteDoCancelamento('desisti')).toBe(true);
    expect(desisteDoCancelamento('não quero mais cancelar')).toBe(true);
    expect(desisteDoCancelamento('vou continuar')).toBe(true);
    expect(desisteDoCancelamento('1')).toBe(false);
  });
});

describe('Plano da semana', () => {
  it('dia 31 vira o último dia do mês e o salário rola para o mês seguinte', () => {
    expect(vencimentoNoMes(31, '2026-02-10')).toBe('2026-02-28');
    expect(proximoPagamento(5, '2026-12-06')).toBe('2027-01-05');
    expect(proximoPagamento(5, '2026-12-05')).toBe('2026-12-05');
    expect(proximoPagamento(31, '2027-02-27')).toBe('2027-02-28');
  });

  it('lista as contas que caem no período, atravessando a virada do mês', () => {
    const recs = [
      { descricao: 'Luz', valor: 180, dia_vencimento: 10 },
      { descricao: 'Internet', valor: 99.9, dia_vencimento: 2 },
      { descricao: 'Aluguel', valor: 1500, dia_vencimento: 31 },
    ];
    const contas = contasNoPeriodo(recs, '2026-12-28', '2027-01-03');
    expect(contas.map((c) => `${c.data} ${c.descricao}`)).toEqual(['2026-12-31 Aluguel', '2027-01-02 Internet']);
  });

  it('sugere meta na maior categoria variável, 10% abaixo da média', () => {
    const meta = sugerirMeta(
      [
        { mes: '2026-09', categoria: 'Alimentação', total: 900 },
        { mes: '2026-10', categoria: 'Alimentação', total: 1100 },
        { mes: '2026-10', categoria: 'Moradia', total: 3000 },
        { mes: '2026-11', categoria: 'Lazer', total: 300 },
      ],
      []
    );
    expect(meta).toEqual({ categoria: 'Alimentação', media: 2000 / 3, sugerida: 600 });
    expect(sugerirMeta([{ mes: '2026-11', categoria: 'Lazer', total: 900 }], [])).toBeNull();
    expect(
      sugerirMeta(
        [
          { mes: '2026-10', categoria: 'Alimentação', total: 900 },
          { mes: '2026-11', categoria: 'Alimentação', total: 900 },
        ],
        ['alimentação']
      )
    ).toBeNull();
  });

  it('monta o texto com contas, agenda, gasto por dia, salário e meta', () => {
    const txt = semNbsp(montarTextoPlanoSemana({
      primeiroNome: 'Ana',
      hojeIso: '2026-12-06',
      contas: [{ descricao: 'Luz', valor: 180, data: '2026-12-10' }],
      compromissos: [{ titulo: 'Dentista', data_hora_iso: '2026-12-08T14:30' }],
      disponivelMes: 2600,
      salario: { data: '2027-01-05', contasAntes: 1680, qtdContasAntes: 2, falta: 300 },
      metaSugerida: { categoria: 'Alimentação', media: 700, sugerida: 630 },
    }));
    expect(txt).toContain('plano da semana, Ana');
    expect(txt).toContain('qui 10/12: Luz');
    expect(txt).toContain('ter 08/12 às 14:30: Dentista');
    expect(txt).toContain('R$ 100,00 por dia'); // 2600 / 26 dias restantes
    expect(txt).toContain('faltam R$ 300,00');
    expect(txt).toContain('Meta de Alimentação 630');
  });

  it('aviso de salário x contas só quando o saldo lançado não cobre', () => {
    const recs = [{ descricao: 'Aluguel', valor: 1500, dia_vencimento: 3 }];
    const base = { hojeIso: '2026-12-01', diaPagamento: 5, rendaMensal: 4000, recorrencias: recs };
    expect(semNbsp(alertaSalarioContas({ ...base, entrouMes: 1000, saiuPagoMes: 200 }) || '')).toContain('faltam *R$ 700,00*');
    expect(alertaSalarioContas({ ...base, entrouMes: 3000, saiuPagoMes: 200 })).toBeNull();
    // sem entradas lançadas não dá para saber o saldo: não alarma
    expect(alertaSalarioContas({ ...base, entrouMes: 0, saiuPagoMes: 0 })).toBeNull();
  });
});
