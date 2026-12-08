export type SituacaoNotaContador = 'regular' | 'cancelada' | 'substituida';

export interface NotaContadorItem {
  id: string;
  empresaId: string;
  empresaNome: string;
  empresaCnpj: string;
  papel: 'emitida' | 'tomada';
  numero: string;
  dataEmissao: string; // YYYY-MM-DD ou ISO
  createdAt: string;
  dataCompetencia: string; // YYYY-MM-DD ou YYYY-MM
  contraparteDoc: string;
  contraparteNome: string;
  codigoServico: string;
  discriminacao: string;
  chaveAcesso: string;
  situacao: SituacaoNotaContador;
  temXml: boolean;
  // Valores fiscais
  vServ: number;
  vDescIncond: number;
  vDescCond: number;
  vDR: number; // Deduções e reduções
  vIssqnRetido: number;
  vRetCP: number; // INSS
  vRetIRRF: number;
  vRetCSLL: number;
  vTotalRet: number;
  vLiq: number;
  vIssqn: number;
  vPis: number;
  vCofins: number;
  // Reforma Tributária (IBS/CBS)
  vIBSUF: number;
  vIBSMun: number;
  vCBS: number;
  vIBSSN: number;
  vCBSSN: number;
}

export interface ResumoFiscalContador {
  documentos: {
    regular: number;
    cancelada: number;
    substituida: number;
    total: number;
  };
  totais: {
    vServ: number;
    vDescIncond: number;
    vDescCond: number;
    vDR: number;
    vTotalRet: number;
    vLiq: number;
  };
  retencoes: {
    vIssqnRetido: number;
    vRetCP: number;
    vRetIRRF: number;
    vRetCSLL: number;
    total: number;
  };
  impostos: {
    vIssqn: number;
    vPis: number;
    vCofins: number;
    total: number;
  };
  ibsCbs: {
    vIBSUF: number;
    vIBSMun: number;
    vCBS: number;
    vIBSSN: number;
    vCBSSN: number;
    total: number;
  };
}

function r2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function lerTagXmlNumero(xml: string, tag: string): number {
  if (!xml) return 0;
  const rx = new RegExp(`<${tag}\\b[^>]*>\\s*([0-9]+(?:\\.[0-9]+)?)\\s*</${tag}>`, 'i');
  const m = xml.match(rx);
  if (!m) return 0;
  const v = Number(m[1]);
  return Number.isFinite(v) && v >= 0 ? r2(v) : 0;
}

export function extrairCamposXmlContador(xml?: string | null): {
  vDescIncond: number;
  vDescCond: number;
  vDR: number;
  vIBSUF: number;
  vIBSMun: number;
  vCBS: number;
  vIBSSN: number;
  vCBSSN: number;
  ehSubstituida: boolean;
} {
  const s = String(xml || '');
  if (!s) {
    return {
      vDescIncond: 0,
      vDescCond: 0,
      vDR: 0,
      vIBSUF: 0,
      vIBSMun: 0,
      vCBS: 0,
      vIBSSN: 0,
      vCBSSN: 0,
      ehSubstituida: false,
    };
  }
  return {
    vDescIncond: lerTagXmlNumero(s, 'vDescIncond'),
    vDescCond: lerTagXmlNumero(s, 'vDescCond'),
    vDR: lerTagXmlNumero(s, 'vDR') || lerTagXmlNumero(s, 'vDedRed'),
    vIBSUF: lerTagXmlNumero(s, 'vIBSUF'),
    vIBSMun: lerTagXmlNumero(s, 'vIBSMun'),
    vCBS: lerTagXmlNumero(s, 'vCBS'),
    vIBSSN: lerTagXmlNumero(s, 'vIBSSN'),
    vCBSSN: lerTagXmlNumero(s, 'vCBSSN'),
    ehSubstituida: /<cStat>\s*102\s*<\/cStat>|<chSubstda>|<xMotivo>[^<]*substitu/i.test(s),
  };
}

/**
 * Totaliza os 5 blocos fiscais do Resumo do Contador (considerando apenas notas Regulares
 * nos blocos de valores, retenções, impostos e IBS/CBS, igual ao padrão contábil).
 */
export function calcularResumoFiscalContador(notas: NotaContadorItem[]): ResumoFiscalContador {
  const res: ResumoFiscalContador = {
    documentos: { regular: 0, cancelada: 0, substituida: 0, total: 0 },
    totais: { vServ: 0, vDescIncond: 0, vDescCond: 0, vDR: 0, vTotalRet: 0, vLiq: 0 },
    retencoes: { vIssqnRetido: 0, vRetCP: 0, vRetIRRF: 0, vRetCSLL: 0, total: 0 },
    impostos: { vIssqn: 0, vPis: 0, vCofins: 0, total: 0 },
    ibsCbs: { vIBSUF: 0, vIBSMun: 0, vCBS: 0, vIBSSN: 0, vCBSSN: 0, total: 0 },
  };

  for (const n of notas) {
    res.documentos.total += 1;
    if (n.situacao === 'cancelada') {
      res.documentos.cancelada += 1;
      continue;
    }
    if (n.situacao === 'substituida') {
      res.documentos.substituida += 1;
      continue;
    }

    res.documentos.regular += 1;
    res.totais.vServ = r2(res.totais.vServ + n.vServ);
    res.totais.vDescIncond = r2(res.totais.vDescIncond + n.vDescIncond);
    res.totais.vDescCond = r2(res.totais.vDescCond + n.vDescCond);
    res.totais.vDR = r2(res.totais.vDR + n.vDR);
    res.totais.vTotalRet = r2(res.totais.vTotalRet + n.vTotalRet);
    res.totais.vLiq = r2(res.totais.vLiq + n.vLiq);

    res.retencoes.vIssqnRetido = r2(res.retencoes.vIssqnRetido + n.vIssqnRetido);
    res.retencoes.vRetCP = r2(res.retencoes.vRetCP + n.vRetCP);
    res.retencoes.vRetIRRF = r2(res.retencoes.vRetIRRF + n.vRetIRRF);
    res.retencoes.vRetCSLL = r2(res.retencoes.vRetCSLL + n.vRetCSLL);

    res.impostos.vIssqn = r2(res.impostos.vIssqn + n.vIssqn);
    res.impostos.vPis = r2(res.impostos.vPis + n.vPis);
    res.impostos.vCofins = r2(res.impostos.vCofins + n.vCofins);

    res.ibsCbs.vIBSUF = r2(res.ibsCbs.vIBSUF + n.vIBSUF);
    res.ibsCbs.vIBSMun = r2(res.ibsCbs.vIBSMun + n.vIBSMun);
    res.ibsCbs.vCBS = r2(res.ibsCbs.vCBS + n.vCBS);
    res.ibsCbs.vIBSSN = r2(res.ibsCbs.vIBSSN + n.vIBSSN);
    res.ibsCbs.vCBSSN = r2(res.ibsCbs.vCBSSN + n.vCBSSN);
  }

  res.retencoes.total = r2(
    res.retencoes.vIssqnRetido + res.retencoes.vRetCP + res.retencoes.vRetIRRF + res.retencoes.vRetCSLL
  );
  res.impostos.total = r2(res.impostos.vIssqn + res.impostos.vPis + res.impostos.vCofins);
  res.ibsCbs.total = r2(
    res.ibsCbs.vIBSUF + res.ibsCbs.vIBSMun + res.ibsCbs.vCBS + res.ibsCbs.vIBSSN + res.ibsCbs.vCBSSN
  );

  return res;
}
