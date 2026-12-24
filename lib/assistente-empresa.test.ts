import { describe, expect, it } from 'vitest';
import {
  fontesCitadas, instrucaoDoAssistente, montarPacoteFinanceiro, restaurarNomes, separarGraficos, textoDoPacote,
  type LancamentoBase,
} from './assistente-empresa';

const planos = [
  { id: 'rv', codigo: '1.01', descricao: 'Vendas', tipo: 'receita' },
  { id: 'dev', codigo: '1.09', descricao: '( - ) Devoluções', tipo: 'receita' },
  { id: 'alu', codigo: '2.01', descricao: 'Aluguel', tipo: 'despesa' },
  { id: 'fol', codigo: '2.02', descricao: 'Folha', tipo: 'despesa' },
  { id: 'tr', codigo: '9.01', descricao: 'Transferência', tipo: 'transferencia' },
];
const L = (data: string, valor: number, tipo: 'receita' | 'despesa', planoContaId: string, status: 'previsto' | 'realizado' = 'realizado', extra: Partial<LancamentoBase> = {}): LancamentoBase =>
  ({ data, valor, tipo, planoContaId, status, ...extra });

const lancamentos: LancamentoBase[] = [
  L('2026-11-05', 10000, 'receita', 'rv'),
  L('2026-11-10', 3000, 'despesa', 'alu'),
  L('2026-11-20', 2000, 'despesa', 'fol'),
  L('2026-12-03', 8000.10, 'receita', 'rv'),
  L('2026-12-04', 100, 'receita', 'dev'),
  L('2026-12-05', 3000, 'despesa', 'alu'),
  L('2026-12-15', 4500, 'despesa', 'fol'),
  L('2026-12-16', 999, 'despesa', 'tr'),
  L('2026-12-16', 999, 'receita', 'transf'),
  L('2026-12-28', 2500, 'receita', 'rv', 'previsto'),
  L('2026-12-30', 1200, 'despesa', 'alu', 'previsto'),
  L('2026-12-01', 700, 'receita', 'rv', 'previsto', { clienteId: 'c1' }),
  L('2026-11-15', 300, 'receita', 'rv', 'previsto', { clienteId: 'c1' }),
  L('2026-12-10', 1500, 'receita', 'rv', 'previsto', { descricao: 'Mensalidade Beta' }),
  L('2026-12-02', 400, 'despesa', 'alu', 'previsto'),
];
const clientes = [{ id: 'c1', nome: 'Comércio Fictício Alfa Ltda', nomeFantasia: 'Alfa Fictícia' }];

describe('pacote financeiro do assistente', () => {
  const { pacote, apelidos } = montarPacoteFinanceiro({
    lancamentos, planos, clientes, hoje: '2026-12-23', caixa: [{ nome: 'Banco Teste', saldo: 1234.567 }],
  });

  it('resultado mensal sem transferências e com a conta redutora descontada', () => {
    const dez = pacote.meses.at(-1)!;
    const nov = pacote.meses.at(-2)!;
    expect(pacote.meses).toHaveLength(6);
    expect(nov).toMatchObject({ mes: '2026-11', receitas: 10000, despesas: 5000, resultado: 5000, margem: 50 });
    expect(dez).toMatchObject({ mes: '2026-12', receitas: 7900.1, despesas: 7500, resultado: 400.1 });
    expect(dez.margem).toBe(5.1);
  });

  it('projeção do mês e quanto falta entrar para não fechar no prejuízo', () => {
    expect(pacote.projecao).toEqual({
      receitasRealizadas: 7900.1, despesasRealizadas: 7500,
      receitasPrevistas: 2500, despesasPrevistas: 1200,
      resultadoProjetado: 1700.1, faltaReceberParaPositivo: 799.9,
    });
  });

  it('despesas que mais variaram primeiro', () => {
    expect(pacote.despesasPorConta[0]).toEqual({ conta: '2.02 Folha', atual: 4500, anterior: 2000, variacao: 2500 });
    expect(pacote.despesasPorConta[1]).toMatchObject({ conta: '2.01 Aluguel', variacao: 0 });
  });

  it('inadimplência agrupa por cliente, usa apelidos e conta os dias de atraso', () => {
    expect(pacote.inadimplencia).toMatchObject({ total: 2500, titulos: 3 });
    expect(pacote.inadimplencia.devedores).toEqual([
      { apelido: 'Cliente A', valor: 1500, titulos: 1, diasAtraso: 13 },
      { apelido: 'Cliente B', valor: 1000, titulos: 2, diasAtraso: 38 },
    ]);
    expect(apelidos).toEqual({ 'Cliente A': 'Mensalidade Beta', 'Cliente B': 'Alfa Fictícia' });
    expect(pacote.aPagarVencido).toEqual({ total: 400, titulos: 1 });
    expect(pacote.caixa.total).toBe(1234.57);
  });

  it('o texto enviado à IA não leva nome de cliente', () => {
    const texto = textoDoPacote(pacote);
    expect(texto).not.toContain('Alfa');
    expect(texto).not.toContain('Beta');
    expect(texto).toContain('Cliente A');
    for (const f of ['[F1]', '[F2]', '[F3]', '[F4]', '[F5]', '[F6]']) expect(texto).toContain(f);
    expect(instrucaoDoAssistente(texto)).toContain('nunca invente');
  });

  it('sem lançamentos, avisa em vez de mandar zeros', () => {
    const vazio = montarPacoteFinanceiro({ lancamentos: [], planos, hoje: '2026-12-23' }).pacote;
    expect(vazio.semDados).toBe(true);
    expect(textoDoPacote(vazio)).toMatch(/não tem lançamentos/);
  });

  it('virada de ano: o mês anterior a janeiro é dezembro', () => {
    const p = montarPacoteFinanceiro({ lancamentos: [L('2026-12-10', 100, 'despesa', 'alu'), L('2027-01-10', 300, 'despesa', 'alu')], planos, hoje: '2027-01-15' }).pacote;
    expect(p.meses.map(m => m.mes).slice(-2)).toEqual(['2026-12', '2027-01']);
    expect(p.despesasPorConta[0]).toMatchObject({ atual: 300, anterior: 100, variacao: 200 });
  });
});

describe('resposta da IA', () => {
  it('restaura o nome real só na tela, sem trocar "Cliente AB" por "Cliente A"', () => {
    const ap = { 'Cliente A': 'Alfa', 'Cliente AB': 'Gama' };
    expect(restaurarNomes('Cobrar Cliente A e Cliente AB.', ap)).toBe('Cobrar Alfa e Gama.');
  });

  it('lista as fontes citadas', () => {
    expect(fontesCitadas('R$ 1 [F3], R$ 2 [F1] e de novo [F3]; [F9] não existe')).toEqual(['F1', 'F3']);
  });

  it('aceita só gráficos conhecidos e no máximo um', () => {
    const t = separarGraficos('Veja:\n[[grafico:despesas]]\nE mais\n[[grafico:resultado]]\n[[grafico:hack]]');
    expect(t.filter(x => x.tipo === 'grafico')).toEqual([{ tipo: 'grafico', grafico: 'despesas' }]);
    expect(t.map(x => x.tipo)).toEqual(['texto', 'grafico', 'texto']);
  });
});
