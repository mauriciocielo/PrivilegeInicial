import { expect, it } from 'vitest';
import { agendaMensal, cadastrosPorMes, proximasNaSemana, semBaixaVencido } from './consorcio-painel';
import { destinosResultadoAssembleia, type CotaConsorcioItem, type ClienteConsorcioItem } from './consorcio-utils';

function cota(diaAssembleia: number, status: CotaConsorcioItem['status'] = 'ativa') {
  return { clienteId: 'a', diaAssembleia, status, grupo: '0025', cota: '04', createdAt: '2027-01-01T01:00:00Z' } as CotaConsorcioItem;
}

it('conta sete dias incluindo hoje e a virada de ano', () => {
  expect(proximasNaSemana([cota(29), cota(4), cota(5), cota(2, 'cancelada'), cota(1, 'quitada')], '2026-12-29')).toBe(2);
});

it('ajusta o dia 31 para o último dia de fevereiro', () => {
  expect(agendaMensal([cota(31)], '2028-02')[28]).toHaveLength(1);
  expect(agendaMensal([cota(31)], '2027-02')[27]).toHaveLength(1);
});

it('usa o mês de cadastro no fuso de São Paulo e o status atual', () => {
  const meses = cadastrosPorMes([cota(1), cota(2, 'contemplada')], '2027-01');
  expect(meses).toHaveLength(6);
  expect(meses[4]).toEqual({ mes: '2026-12', total: 2, contempladas: 1 });
  expect(meses[5].total).toBe(0);
});

it('respeita o próximo dia útil, a baixa e o cancelamento', () => {
  const b = { vencimento: '2027-01-10', statusEnvio: 'enviado' as const };
  expect(semBaixaVencido(b, '2027-01-11')).toBe(false);
  expect(semBaixaVencido(b, '2027-01-12')).toBe(true);
  expect(semBaixaVencido({ ...b, pagoEm: '2027-01-09' }, '2027-01-12')).toBe(false);
  expect(semBaixaVencido({ ...b, statusEnvio: 'cancelado' }, '2027-01-12')).toBe(false);
});

it('a prévia de assembleia filtra por grupo e reúne cotas do mesmo destino', () => {
  const clientes = [{ id: 'a', nome: 'Pessoa fictícia', whatsappGrupoJid: '123@g.us' }] as ClienteConsorcioItem[];
  const painel = { clientes, cotas: [cota(1), cota(2)] };
  expect(destinosResultadoAssembleia(painel, '0025')).toHaveLength(1);
  expect(destinosResultadoAssembleia(painel, '9999')).toHaveLength(0);
});

it('combina o tipo com o grupo e exclui outras cotas do mesmo cliente da legenda', () => {
  const clientes = [{ id: 'a', nome: 'Teste', whatsappGrupoJid: '123@g.us' }] as ClienteConsorcioItem[];
  const cotas: CotaConsorcioItem[] = [
    { ...cota(1), tipoBem: 'imovel' },
    { ...cota(2), tipoBem: 'veiculo', grupo: '0026', cota: '05' },
    { ...cota(3, 'quitada'), tipoBem: 'veiculo', cota: '06' },
  ];
  const destinos = destinosResultadoAssembleia({ clientes, cotas }, '', 'veiculo');
  expect(destinos).toHaveLength(1);
  expect([...destinos[0][1].cotas]).toEqual(['05']);
  expect(destinosResultadoAssembleia({ clientes, cotas }, '0025', 'veiculo')).toEqual([]);
  expect(destinosResultadoAssembleia({ clientes, cotas }, 'Teste', 'agro')).toEqual([]);
});
