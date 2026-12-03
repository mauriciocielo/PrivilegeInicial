import { describe, expect, it } from 'vitest';
import {
  calcularConsumoVeiculo,
  calcularResumoFrota,
  encontrarVeiculoPorTexto,
  formatarPlacaExibicao,
  interpretarComandoLogisticaTexto,
  normalizarPlaca,
  telefonesIguaisComDdd,
} from './financas-pessoais-logistica-utils';

describe('Controle Logístico & Frota — utilitários e comandos WhatsApp', () => {
  it('normaliza placa Mercosul e antiga e confere telefone com DDD', () => {
    expect(normalizarPlaca('abc-1234')).toBe('ABC1234');
    expect(formatarPlacaExibicao('abc1234')).toBe('ABC-1234');
    expect(formatarPlacaExibicao('abc1d23')).toBe('ABC1D23');

    expect(telefonesIguaisComDdd('5546999800010', '(46) 99980-0010')).toBe(true);
    expect(telefonesIguaisComDdd('5546999800010', '5511999800010')).toBe(false);
  });

  it('calcula consumo km/L e resumo completo da frota com alerta de CNH e orçamento', () => {
    const gastos = [
      { id: 'g1', veiculoId: 'v1', data: '2026-12-01', categoria: 'Combustível', kmAtual: 100000, litros: 100, valorTotal: 600, descricao: 'Posto 1' },
      { id: 'g2', veiculoId: 'v1', data: '2026-12-02', categoria: 'Combustível', kmAtual: 100500, litros: 200, valorTotal: 1200, descricao: 'Posto 2' },
      { id: 'g3', veiculoId: 'v1', data: '2026-12-02', categoria: 'Manutenção', kmAtual: 100500, litros: 0, valorTotal: 500, descricao: 'Freios' },
    ];
    const cons = calcularConsumoVeiculo(gastos);
    expect(cons.kmRodados).toBe(500);
    // Exclui litros do abastecimento inicial (100L no km 100000) -> 500 km / 200 L = 2.5 km/L
    expect(cons.consumoMedioKmPorLitro).toBe(2.5);
    expect(cons.totalGastos).toBe(2300);

    const resumo = calcularResumoFrota({
      veiculos: [{ id: 'v1', placa: 'ABC-1234', modelo: 'Scania R450', status: 'ativo' }],
      motoristas: [
        { id: 'm1', nome: 'João', cnh: '123', vencimentoCnh: '2026-12-15', telefone: '46999998888' },
      ],
      gastos,
      receitas: [{ id: 'r1', veiculoId: 'v1', data: '2026-12-02', valor: 4800, descricao: 'Frete' }],
      orcamentos: [{ id: 'o1', veiculoId: 'v1', mes: '2026-12', limiteGasto: 2500 }],
      referenciaIso: '2026-12-03',
    });

    expect(resumo.totalReceitas).toBe(4800);
    expect(resumo.saldoLiquido).toBe(2500);
    expect(resumo.cnhsAlerta.length).toBe(1);
    expect(resumo.cnhsAlerta[0].diasRestantes).toBe(12);
    expect(resumo.porVeiculo[0].alertaOrcamento).toBe(true);
    expect(resumo.porVeiculo[0].pctOrcamento).toBe(92);
  });

  it('encontra veículo por placa ou modelo no texto', () => {
    const veiculos = [
      { id: '1', placa: 'ABC-1234', modelo: 'Scania R450', status: 'ativo' },
      { id: '2', placa: 'XYZ1D23', modelo: 'Volvo FH 540', status: 'ativo' },
    ];
    expect(encontrarVeiculoPorTexto('Abasteci abc1234 120L', veiculos)?.id).toBe('1');
    expect(encontrarVeiculoPorTexto('Manutenção no Volvo FH', veiculos)?.id).toBe('2');
  });

  it('interpreta comandos de logística via WhatsApp e evita falso-positivos', () => {
    const cadV = interpretarComandoLogisticaTexto('Cadastrar veículo placa ABC-1234 Scania R450 2022');
    expect(cadV).toEqual({
      kind: 'cadastrar_veiculo',
      placa: 'ABC-1234',
      modelo: 'Scania R450',
      ano: 2022,
    });

    const cadM = interpretarComandoLogisticaTexto(
      'Cadastrar motorista João Silva 46999998888 CNH 123456 vencimento 2027-05-10'
    );
    expect(cadM).toEqual({
      kind: 'cadastrar_motorista',
      nome: 'João Silva',
      telefone: '46999998888',
      cnh: '123456',
      vencimentoCnh: '2027-05-10',
    });

    const abast = interpretarComandoLogisticaTexto('Abasteci placa ABC-1234 180L diesel R$ 1.120 km 248500');
    expect(abast).toEqual({
      kind: 'abastecimento',
      valor: 1120,
      litros: 180,
      km: 248500,
      texto: 'Abasteci placa ABC-1234 180L diesel R$ 1.120 km 248500',
    });

    const frete = interpretarComandoLogisticaTexto('Frete Beltrão → Curitiba placa ABC-1234 R$ 4.800');
    expect(frete?.kind).toBe('frete_receita');
    if (frete?.kind === 'frete_receita') {
      expect(frete.valor).toBe(4800);
      expect(frete.origemRota).toBe('Beltrão');
      expect(frete.destinoRota).toBe('Curitiba');
    }

    const manut = interpretarComandoLogisticaTexto('Paguei 480 de manutenção freios placa ABC-1234');
    expect(manut?.kind).toBe('despesa_frota');
    if (manut?.kind === 'despesa_frota') {
      expect(manut.valor).toBe(480);
      expect(manut.categoria).toBe('Manutenção');
    }

    const res = interpretarComandoLogisticaTexto('CNH vencendo dos motoristas');
    expect(res?.kind).toBe('resumo_frota');

    // Não pode confundir gasto pessoal de Uber/mercado nem agro/obras
    expect(interpretarComandoLogisticaTexto('Gastei 85 no mercado')).toBeNull();
    expect(interpretarComandoLogisticaTexto('Gastei 18.500 de adubo na safra soja')).toBeNull();
    expect(interpretarComandoLogisticaTexto('Gastei 850 de areia na obra Alpha')).toBeNull();
  });
});
