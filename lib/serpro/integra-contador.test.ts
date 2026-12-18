import { describe, it, expect } from 'vitest';
import { calcularAliquotaNominalSimples } from './integra-contador';

describe('calcularAliquotaNominalSimples (pTotTribSN)', () => {
  it('retorna 6% na Faixa 1 do Anexo III quando RBT12 <= 180.000', () => {
    const res = calcularAliquotaNominalSimples({ rbt12: 150000, aliquotaEfetiva: 6.0 });
    expect(res).toEqual({ aliquotaNominal: 6.0, anexo: 'Anexo III', faixa: 1 });
  });

  it('retorna 11.2% na Faixa 2 do Anexo III em vez da alíquota efetiva (7.79%)', () => {
    // RBT12 = 274.206,50 -> efetiva = (274206.50 * 11.2% - 9360) / 274206.50 = 7.786%
    const res = calcularAliquotaNominalSimples({ rbt12: 274206.5, aliquotaEfetiva: 7.79 });
    expect(res).toEqual({ aliquotaNominal: 11.2, anexo: 'Anexo III', faixa: 2 });
  });

  it('retorna 13.5% na Faixa 3 do Anexo III para RBT12 = 500.000', () => {
    // efetiva = (500000 * 13.5% - 17640) / 500000 = 9.972%
    const res = calcularAliquotaNominalSimples({ rbt12: 500000, aliquotaEfetiva: 9.97 });
    expect(res).toEqual({ aliquotaNominal: 13.5, anexo: 'Anexo III', faixa: 3 });
  });

  it('identifica Anexo IV explícito no texto do PGDAS-D', () => {
    const res = calcularAliquotaNominalSimples({
      rbt12: 250000,
      aliquotaEfetiva: 5.76,
      textoPdf: 'Prestação de Serviços sujeitos ao Anexo IV da LC 123/2006',
    });
    expect(res).toEqual({ aliquotaNominal: 9.0, anexo: 'Anexo IV', faixa: 2 });
  });

  it('infere Anexo V pela alíquota efetiva quando o texto não menciona o anexo', () => {
    // RBT12 = 250.000 no Anexo V Faixa 2: nominal 18.0%, PD 4.500 -> efetiva 16.2%
    const res = calcularAliquotaNominalSimples({
      rbt12: 250000,
      aliquotaEfetiva: 16.2,
    });
    expect(res).toEqual({ aliquotaNominal: 18.0, anexo: 'Anexo V', faixa: 2 });
  });
});
