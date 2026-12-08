import { describe, expect, it } from 'vitest';
import {
  calcularResumoFiscalContador,
  extrairCamposXmlContador,
  type NotaContadorItem,
} from './resumo-contador';

describe('Resumo NFS-e do Contador — Parser XML e Totalizador 5 Blocos', () => {
  it('extrai descontos, deduções e IBS/CBS do XML oficial da NFS-e', () => {
    const xml = `
      <NFSe>
        <valores>
          <vDescIncond>100.50</vDescIncond>
          <vDescCond>25.00</vDescCond>
          <vDR>50.00</vDR>
          <vIBSUF>12.30</vIBSUF>
          <vIBSMun>8.70</vIBSMun>
          <vCBS>15.00</vCBS>
        </valores>
      </NFSe>
    `;
    const r = extrairCamposXmlContador(xml);
    expect(r.vDescIncond).toBe(100.5);
    expect(r.vDescCond).toBe(25);
    expect(r.vDR).toBe(50);
    expect(r.vIBSUF).toBe(12.3);
    expect(r.vIBSMun).toBe(8.7);
    expect(r.vCBS).toBe(15);
    expect(r.ehSubstituida).toBe(false);
  });

  it('totaliza documentos incluindo canceladas/substituídas, mas soma valores fiscais somente das Regulares', () => {
    const base: NotaContadorItem = {
      id: 'n1',
      empresaId: 'e1',
      empresaNome: 'Empresa Teste',
      empresaCnpj: '12.345.678/0001-90',
      papel: 'emitida',
      numero: '15',
      dataEmissao: '2026-11-26',
      createdAt: '2026-11-26T23:15:00Z',
      dataCompetencia: '2026-11-01',
      contraparteDoc: '091.810.249-91',
      contraparteNome: 'Cliente A',
      codigoServico: '01.07',
      discriminacao: 'Consultoria',
      chaveAcesso: 'CHAVE1',
      situacao: 'regular',
      temXml: true,
      vServ: 2000,
      vDescIncond: 100,
      vDescCond: 0,
      vDR: 0,
      vIssqnRetido: 60,
      vRetCP: 0,
      vRetIRRF: 30,
      vRetCSLL: 20,
      vTotalRet: 110,
      vLiq: 1790,
      vIssqn: 60,
      vPis: 13,
      vCofins: 60,
      vIBSUF: 10,
      vIBSMun: 5,
      vCBS: 15,
      vIBSSN: 0,
      vCBSSN: 0,
    };

    const notas: NotaContadorItem[] = [
      base,
      { ...base, id: 'n2', numero: '14', situacao: 'cancelada', vServ: 9999, vLiq: 9999 },
      { ...base, id: 'n3', numero: '13', situacao: 'substituida', vServ: 8888, vLiq: 8888 },
    ];

    const resumo = calcularResumoFiscalContador(notas);
    expect(resumo.documentos).toEqual({ regular: 1, cancelada: 1, substituida: 1, total: 3 });
    expect(resumo.totais.vServ).toBe(2000);
    expect(resumo.totais.vDescIncond).toBe(100);
    expect(resumo.totais.vTotalRet).toBe(110);
    expect(resumo.totais.vLiq).toBe(1790);
    expect(resumo.retencoes.total).toBe(110);
    expect(resumo.impostos.total).toBe(133);
    expect(resumo.ibsCbs.total).toBe(30);
  });
});
