import { describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));

import {
  CONFIG_PADRAO,
  mesParaResumir,
  normalizarConfig,
  textoCertificado,
  textoContasAmanha,
  textoResumoMensal,
} from './avisos-automaticos';

const semNbsp = (s: string) => s.replace(/ /g, ' ');

describe('Avisos automáticos: configuração', () => {
  it('começa desligado, em modo piloto e só por WhatsApp', () => {
    expect(CONFIG_PADRAO.ativo).toBe(false);
    expect(CONFIG_PADRAO.modo).toBe('piloto');
    expect(CONFIG_PADRAO.canal).toBe('whatsapp');
    expect(normalizarConfig(undefined).ativo).toBe(false);
  });

  it('descarta valores inválidos vindos da tela', () => {
    const c = normalizarConfig({ ativo: 'sim', canal: 'sms', modo: 'tudo', diaResumo: 40, destinatario: 'x', avisos: { certificado: false, inventado: true } });
    expect(c.ativo).toBe(false); // só true de verdade liga
    expect(c.canal).toBe('whatsapp');
    expect(c.modo).toBe('piloto');
    expect(c.diaResumo).toBe(5);
    expect(c.destinatario).toBe('empresa');
    expect(c.avisos.certificado).toBe(false);
    expect(c.avisos.resumoMensal).toBe(true);
    expect((c.avisos as any).inventado).toBeUndefined();
  });

  it('o resumo sai no dia escolhido e fala do mês anterior (virada de ano incluída)', () => {
    expect(mesParaResumir('2026-12-05', 5)).toBe('2026-11');
    expect(mesParaResumir('2027-01-05', 5)).toBe('2026-12');
    expect(mesParaResumir('2026-12-04', 5)).toBeNull();
  });
});

describe('Avisos automáticos: textos', () => {
  it('resumo do mês com variação', () => {
    const t = semNbsp(textoResumoMensal({ empresa: 'Padaria X', mes: '2026-11', receita: 72300, despesa: 53880, resultadoAnterior: 16446 }));
    expect(t).toContain('Relatório de novembro de 2026 — Padaria X');
    expect(t).toContain('R$ 18.420,00');
    expect(t).toContain('+12% sobre o mês anterior');
  });

  it('resumo sem mês anterior não inventa variação', () => {
    expect(textoResumoMensal({ empresa: 'X', mes: '2026-11', receita: 100, despesa: 50, resultadoAnterior: null })).not.toMatch(/sobre o mês anterior/);
  });

  it('certificado e contas de amanhã', () => {
    expect(textoCertificado({ empresa: 'Padaria X', dias: 15, validoAte: '2026-12-20' })).toContain('vence em 15 dia(s)* (20/12/2026)');
    const contas = semNbsp(textoContasAmanha({ empresa: 'Padaria X', contas: [{ descricao: 'Aluguel', valor: 4500 }, { descricao: 'Luz', valor: 320 }] }));
    expect(contas).toContain('2 conta(s) a pagar vencem amanhã*, total de *R$ 4.820,00*');
    expect(contas).toContain('• Luz: R$ 320,00');
  });
});
