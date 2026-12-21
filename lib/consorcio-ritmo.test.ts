/**
 * Ritmo anti-banimento único por número de WhatsApp do consórcio.
 * Horários em UTC; Brasília = UTC-3.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  RITMO_CONSORCIO,
  aguardarVezRitmo,
  estadoRitmo,
  fimDoHorarioDeHojeMs,
  horarioPermiteEnvioConsorcio,
  registrarEnvioRitmo,
  tentarReservarVez,
} from './consorcio-ritmo';

const NUM = 'consorcio_u-teste';
const terca10h = new Date('2027-01-05T13:00:00Z'); // terça 10h em Brasília
const meio = () => 0.5;
const mais = (d: Date, ms: number) => new Date(d.getTime() + ms);

beforeEach(() => {
  (globalThis as any).__consorcioRitmoEstado = new Map();
});

describe('Ritmo anti-banimento do número do consórcio', () => {
  it('só de segunda a sábado, das 8h às 19h59 de Brasília', () => {
    expect(horarioPermiteEnvioConsorcio(new Date('2027-01-10T13:00:00Z'))).toBe(false); // domingo
    expect(horarioPermiteEnvioConsorcio(new Date('2027-01-05T10:30:00Z'))).toBe(false); // terça 7h30
    expect(horarioPermiteEnvioConsorcio(new Date('2027-01-05T22:59:00Z'))).toBe(true); // terça 19h59
    expect(horarioPermiteEnvioConsorcio(new Date('2027-01-05T23:00:00Z'))).toBe(false); // terça 20h
    expect(tentarReservarVez(NUM, new Date('2027-01-10T13:00:00Z'))).toMatchObject({ ok: false, motivo: 'horario' });
  });

  it('um envio reserva a vez: o segundo (de outra rotina) espera, e depois vem o intervalo de 15–30 s', () => {
    expect(tentarReservarVez(NUM, terca10h).ok).toBe(true);
    // Comunicado e boletos ao mesmo tempo: o segundo não passa junto
    expect(tentarReservarVez(NUM, mais(terca10h, 1000))).toMatchObject({ ok: false, motivo: 'intervalo' });
    registrarEnvioRitmo(NUM, true, { agora: terca10h, rnd: meio });
    expect(tentarReservarVez(NUM, mais(terca10h, 14000)).ok).toBe(false);
    expect(tentarReservarVez(NUM, mais(terca10h, 22500)).ok).toBe(true);
  });

  it('pausa de 6 a 10 min a cada 35 envios', () => {
    let t = terca10h;
    for (let i = 0; i < RITMO_CONSORCIO.blocoEnvios; i++) {
      expect(tentarReservarVez(NUM, t).ok).toBe(true);
      registrarEnvioRitmo(NUM, true, { agora: t, rnd: meio });
      t = new Date(estadoRitmo(NUM, t).proximoEnvioEm);
    }
    // Depois do 35º envio, a próxima vez é ~8 min depois (meio de 6–10 min)
    expect(t.getTime() - terca10h.getTime()).toBeGreaterThan(34 * 15000 + 6 * 60000 - 1);
  });

  it('teto de 800 envios por dia por número; no dia seguinte zera', () => {
    estadoRitmo(NUM, terca10h).enviadosHoje = RITMO_CONSORCIO.limitePorDia;
    expect(tentarReservarVez(NUM, terca10h)).toMatchObject({ ok: false, motivo: 'limite_dia' });
    expect(tentarReservarVez(NUM, new Date('2027-01-06T13:00:00Z')).ok).toBe(true);
  });

  it('5 falhas seguidas (sinal de bloqueio): o número para 20 min', () => {
    for (let i = 0; i < RITMO_CONSORCIO.falhasParaPausar; i++) registrarEnvioRitmo(NUM, false, { agora: terca10h, rnd: meio });
    expect(tentarReservarVez(NUM, mais(terca10h, 19 * 60000)).ok).toBe(false);
    expect(tentarReservarVez(NUM, mais(terca10h, 20 * 60000 + 1)).ok).toBe(true);
  });

  it('lembrete do dia desiste no fim do horário (não sai no dia seguinte)', async () => {
    estadoRitmo(NUM).enviadosHoje = RITMO_CONSORCIO.limitePorDia; // nunca libera hoje
    const ok = await aguardarVezRitmo(NUM, { ate: Date.now() - 1, dormir: async () => {} });
    expect(ok).toBe(false);
    expect(fimDoHorarioDeHojeMs(terca10h)).toBe(Date.parse('2027-01-05T22:59:59Z'));
  });

  it('números diferentes não dividem o ritmo (cada consultor no seu número)', () => {
    expect(tentarReservarVez(NUM, terca10h).ok).toBe(true);
    expect(tentarReservarVez('consorcio_u-outro', terca10h).ok).toBe(true);
  });
});
