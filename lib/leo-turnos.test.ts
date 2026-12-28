import {expect, it, vi} from 'vitest';
import {aguardarTurno, dividirCentavos, juntarTurno} from './leo-turnos';
import {interpretarEstilo,intencaoCurta,proximaSexta} from './leo-dialogo';
import {sugerirValorRecibo} from './leo-recibo-irpf';
it('não trata CPF, nome de arquivo ou valores discordantes como total do recibo',()=>{
  expect(sugerirValorRecibo('Recibo 12345678900.pdf 30/10/2026')).toBeNull();
  expect(sugerirValorRecibo('Valor dos serviços: R$ 1.735,42')).toBe(1735.42);
  expect(sugerirValorRecibo('Total pago 130,00 Valor dos serviços 190,00')).toBeNull();
  expect(sugerirValorRecibo('Valor total 32.000.000,00')).toBeNull();
});

it('combina uma compra e mantém separadas duas despesas e duas pessoas',async()=>{
  vi.useFakeTimers();
  try {
    const inicio=aguardarTurno('a','Fui ao mercado');
    const outra=aguardarTurno('b','Gastei 35 na padaria');
    for(const t of ['Gastei 350','No crédito','Nubank','Em duas vezes']) expect(await aguardarTurno('a',t)).toBeNull();
    const mais=aguardarTurno('b','Gastei 28 no café');
    await vi.advanceTimersByTimeAsync(2200);
    expect(await inicio).toBe('Gastei 350 no mercado no crédito Nubank em 2 vezes');
    expect(await outra).toBe('Gastei 35 na padaria');
    expect(await mais).toBe('Gastei 28 no café');
  } finally {vi.useRealTimers();}
});
it('não mistura comandos, valores ou pagamentos incompatíveis',()=>{
  for(const t of ['sim','não','200','meu saldo','paguei 50','quero cancelar','apagar meus dados'])
    expect(juntarTurno(['Gastei 350',t])).toBeNull();
  expect(juntarTurno(['Gastei 50 no pix','em duas vezes'])).toBeNull();
});
it('mantém o valor total em centavos e recusa parcelas impossíveis',()=>{
  expect(dividirCentavos(100,3)).toEqual([33.34,33.33,33.33]);
  expect(dividirCentavos(0.01,2)).toEqual([]);
  expect(dividirCentavos(300,37)).toEqual([]);
});
it('interpreta só confirmações inequívocas e calcula a próxima sexta',()=>{
  for (const s of ['esse mesmo','Isso mesmo!','pode sim']) expect(intencaoCurta(s)).toBe('sim');
  for (const s of ['sim, mas não esse','não era isso','e se eu disser sim?']) expect(intencaoCurta(s)).toBeNull();
  expect(interpretarEstilo('Prefiro respostas curtas')).toBe('curto');
  expect(proximaSexta('2026-12-28')).toBe('2027-01-01T09:00');
});
