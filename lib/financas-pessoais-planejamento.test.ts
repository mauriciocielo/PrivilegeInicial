import { describe, expect, it } from 'vitest';
import {
  calcularDiagnostico503020,
  detectarPedidoPlanejamentoWhatsApp,
  formatarFireWhatsApp,
  formatarProjecao12MesesWhatsApp,
  formatarQuitadorDividasWhatsApp,
  formatarRegra503020WhatsApp,
  projetarFluxoCaixa12Meses,
  simularIndependenciaFire,
  simularQuitacaoDividas,
} from './financas-pessoais-planejamento';
import { auditarCodigoAntiGolpeEstruturado } from './financas-pessoais-superpoderes';

describe('financas-pessoais-planejamento', () => {
  it('projeta fluxo de caixa de 12 meses combinando recorrências, pendentes futuros e término de dívidas', () => {
    const res = projetarFluxoCaixa12Meses({
      saldoInicial: 5000,
      mesBase: '2026-06',
      recorrencias: [
        { tipo: 'receita', valor: 10000, descricao: 'Pró-labore' },
        { tipo: 'despesa', valor: 4500, descricao: 'Aluguel e fixas' },
      ],
      lancamentosFuturos: [
        { tipo: 'despesa', valor: 2000, data: '2026-08-15', status: 'pendente', descricao: 'IPVA / Revisão' },
      ],
      dividas: [
        {
          id: 'd1',
          credor: 'Financiamento Carro',
          saldoDevedor: 3000,
          taxaJurosMensal: 1.5,
          valorParcela: 1000,
          parcelasRestantes: 3, // só impacta meses 0, 1 e 2
        },
      ],
    });

    expect(res.meses).toHaveLength(12);
    expect(res.meses[0].mes).toBe('2026-06');
    expect(res.meses[0].parcelasDividas).toBe(1000);
    expect(res.meses[0].saldoMes).toBe(4500);
    expect(res.meses[0].saldoAcumulado).toBe(9500);

    // Mês 2 (Agosto/26) tem parcela 3 de 3 + lançamento futuro de 2000
    expect(res.meses[2].mes).toBe('2026-08');
    expect(res.meses[2].despesasAgendadas).toBe(2000);
    expect(res.meses[2].parcelasDividas).toBe(1000);
    expect(res.meses[2].saldoMes).toBe(2500);

    // Mês 3 (Setembro/26) dívida encerrada -> parcelasDividas === 0
    expect(res.meses[3].parcelasDividas).toBe(0);
    expect(res.meses[3].saldoMes).toBe(5500);
    expect(res.mesesNegativos).toBe(0);
  });

  it('calcula diagnóstico 50/30/20 identificando excesso em desejos e subalocação em liberdade', () => {
    const res = calcularDiagnostico503020({
      rendaMensal: 10000,
      despesas: [
        { categoria: 'Moradia / Aluguel', valor: 3000 },
        { categoria: 'Supermercado', valor: 1500 },
        { categoria: 'Restaurantes', valor: 2200 },
        { categoria: 'Lazer', valor: 1800 },
        { categoria: 'Investimentos', valor: 500 },
      ],
    });

    expect(res.buckets[0].chave).toBe('necessidades');
    expect(res.buckets[0].pctRenda).toBe(45);
    expect(res.buckets[0].status).toBe('saudavel');

    expect(res.buckets[1].chave).toBe('desejos');
    expect(res.buckets[1].pctRenda).toBe(40); // acima da meta de 30%
    expect(res.buckets[1].status).toBe('atencao');

    expect(res.buckets[2].chave).toBe('investimentos');
    expect(res.buckets[2].pctRenda).toBe(5);
    expect(res.buckets[2].status).toBe('critico');
    expect(res.recomendacoes.length).toBeGreaterThan(0);
  });

  it('compara Avalanche vs Bola de Neve comprovando menor juros no Avalanche e economia com aporte extra', () => {
    const res = simularQuitacaoDividas({
      dividas: [
        { id: '1', credor: 'Cartão Rotativo', saldoDevedor: 4000, taxaJurosMensal: 12.0, valorParcela: 600 },
        { id: '2', credor: 'Empréstimo Pequeno', saldoDevedor: 1500, taxaJurosMensal: 1.5, valorParcela: 250 },
        { id: '3', credor: 'Veículo', saldoDevedor: 15000, taxaJurosMensal: 1.8, valorParcela: 800 },
      ],
      aporteExtraMensal: 500,
      mesBase: '2026-06',
    });

    expect(res.avalanche.primeiraPrioridade?.credor).toBe('Cartão Rotativo');
    expect(res.bolaDeNeve.primeiraPrioridade?.credor).toBe('Empréstimo Pequeno');
    expect(res.avalanche.jurosTotais).toBeLessThanOrEqual(res.bolaDeNeve.jurosTotais);
    expect(res.avalanche.jurosEconomizadosVsMinimo).toBeGreaterThan(0);
    expect(res.avalanche.mesesAntecipadosVsMinimo).toBeGreaterThan(0);
  });

  it('calcula número FIRE, progresso e prazo de anos corretamente', () => {
    const res = simularIndependenciaFire({
      patrimonioInvestido: 250000,
      gastoMensalAlvo: 5000,
      aporteMensal: 3000,
      taxaJurosRealAnual: 0.06,
      taxaRetiradaSeguraAnual: 0.04,
      anoAtual: 2026,
    });

    expect(res.numeroLiberdade).toBe(1500000);
    expect(res.progressoPct).toBeCloseTo(16.7, 1);
    expect(res.mesesParaFire).not.toBeNull();
    expect(res.anosParaFire).toBeGreaterThan(10);
    expect(res.anoEstimado).toBeGreaterThan(2036);
    expect(res.projecaoAnual.length).toBeGreaterThan(10);
  });

  it('detecta corretamente comandos naturais de planejamento no WhatsApp', () => {
    expect(detectarPedidoPlanejamentoWhatsApp('Como está meu 50 30 20 este mês?')).toBe('regra_50_30_20');
    expect(detectarPedidoPlanejamentoWhatsApp('Me mostra minha projeção de 12 meses')).toBe('projecao_12m');
    expect(detectarPedidoPlanejamentoWhatsApp('Qual dívida pagar primeiro?')).toBe('quitador_dividas');
    expect(detectarPedidoPlanejamentoWhatsApp('Quando eu alcanço minha independência financeira?')).toBe('fire');
    expect(detectarPedidoPlanejamentoWhatsApp('Gastei 50 no mercado')).toBeNull();
  });

  it('formata relatórios WhatsApp sem campos vazios e audita Pix Copia e Cola / Boleto no Escudo Anti-Golpe', async () => {
    const proj = projetarFluxoCaixa12Meses({
      saldoInicial: 2000,
      mesBase: '2026-06',
      recorrencias: [{ tipo: 'receita', valor: 6000, descricao: 'Salário' }],
      lancamentosFuturos: [],
    });
    expect(formatarProjecao12MesesWhatsApp(proj)).toContain('PROJEÇÃO DE FLUXO DE CAIXA');

    const reg = calcularDiagnostico503020({ rendaMensal: 6000, despesas: [{ categoria: 'Moradia', valor: 2000 }] });
    expect(formatarRegra503020WhatsApp(reg)).toContain('DIAGNÓSTICO 50 / 30 / 20');

    const sim = simularQuitacaoDividas({ dividas: [], mesBase: '2026-06' });
    expect(formatarQuitadorDividasWhatsApp(sim)).toContain('não tem dívidas');

    const fire = simularIndependenciaFire({ patrimonioInvestido: 100000, gastoMensalAlvo: 4000, aporteMensal: 2000 });
    expect(formatarFireWhatsApp(fire)).toContain('NÚMERO'.replace('NÚMERO', 'Número da Liberdade'));

    // Boleto de conta digital (260 Nubank) dispara alerta amarelo preventivo sem chamadas externas
    const resBoleto = await auditarCodigoAntiGolpeEstruturado('26090500000000000000000000000000000000000012500');
    expect(resBoleto.tipo).toBe('boleto');
    expect(resBoleto.risco).toBe('medio');
    expect(resBoleto.boleto?.valor).toBe(125);
  });
});
