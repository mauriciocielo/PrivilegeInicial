import { describe, expect, it } from 'vitest';
import { interpretarRespostaCategoria } from './financas-pessoais';
import { resumoAposGasto } from './financas-pessoais-premium';
import { selecionarGastosRecibo } from './leo-recibo-irpf';

describe('Confirmação de gastos no WhatsApp', () => {
  const dados = { categoria: 'Mercado', valor: 25, limite: 100, gasto: 80, entradas: 1000, saidas: 200 };

  it('diferencia margem, meta atingida e excesso sem arredondar porcentagens', () => {
    expect(resumoAposGasto(dados)).toContain('20,00');
    expect(resumoAposGasto({ ...dados, gasto: 99.99 })).toContain('0,01');
    expect(resumoAposGasto({ ...dados, gasto: 100 })).toContain('atingiu');
    expect(resumoAposGasto({ ...dados, gasto: 105 })).toContain('5,00');
  });

  it('alerta apenas na passagem para o déficit e evita repetir o primeiro gasto', () => {
    const semMeta = { ...dados, limite: 0 };
    expect(resumoAposGasto({ ...semMeta, saidas: 1025 })).toMatch(/superaram.*25,00/);
    expect(resumoAposGasto({ ...semMeta, saidas: 1026 })).not.toMatch(/superaram/);
    expect(resumoAposGasto({ ...semMeta, gasto: 25 })).toBeNull();
  });

  it('preserva comandos e mensagens de conversa durante a classificação de contas', () => {
    for (const texto of ['anexar ao dentista', 'Pasta IRPF', 'meu resumo', 'valor errado', 'bom dia', 'obrigado', 'saldo']) {
      expect(interpretarRespostaCategoria(texto), texto).toBeNull();
    }
    expect(interpretarRespostaCategoria('categoria: Cuidados pessoais')).toBe('Cuidados pessoais');
    expect(interpretarRespostaCategoria('8 conta fixa')).toBe('Contas Fixas');
  });

  it('em recibos, preserva a ambiguidade e compara palavras inteiras', () => {
    const gastos = [{ valor: 78, descricao: 'Clínica Azul' }, { valor: 78, descricao: 'Clínica Verde' }];
    expect(selecionarGastosRecibo(gastos, 'clinica')).toHaveLength(2);
    expect(selecionarGastosRecibo(gastos, '78 reais')).toHaveLength(2);
    expect(selecionarGastosRecibo(gastos, 'azul')).toEqual([gastos[0]]);
    expect(selecionarGastosRecibo(gastos, 'azu')).toHaveLength(0);
  });
});
