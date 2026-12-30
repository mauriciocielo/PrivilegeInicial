import { cnpjValido, hojeBrasilia } from '../nfse/dps';
import { TAMANHO_MAX_PDF } from './situacao';

const gateway = 'https://gateway.apiserpro.serpro.gov.br';
export class ErroCnd extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}

async function post(path: string, authorization: string, body: string, signal: AbortSignal) {
  const res = await fetch(gateway + path, {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: {
      Authorization: authorization,
      Accept: 'application/json',
      'Content-Type': path === '/token' ? 'application/x-www-form-urlencoded' : 'application/json',
    },
    body,
  });
  if (!res.ok) {
    if ([401, 403].includes(res.status))
      throw new ErroCnd('Verifique o contrato e as credenciais do serviço Consulta CND do Serpro.', 503);
    if (res.status === 429)
      throw new ErroCnd('Limite de consultas do Serpro atingido. Tente mais tarde.', 429);
    throw new ErroCnd('Serpro indisponível ou solicitação recusada.');
  }
  return res.json();
}

export async function consultarCnd(cnpj: string) {
  if (!cnpjValido(cnpj)) throw new ErroCnd('Confira o CNPJ da empresa.', 422);
  const key = process.env.SERPRO_CND_CONSUMER_KEY?.trim();
  const secret = process.env.SERPRO_CND_CONSUMER_SECRET?.trim();
  if (!key || !secret)
    throw new ErroCnd(
      'Configure as credenciais da API Consulta CND do Serpro para usar a busca automática.',
      503,
    );
  const signal = AbortSignal.timeout(22000);
  const basic = Buffer.from(key + ':' + secret).toString('base64');
  const token = await post('/token', 'Basic ' + basic, 'grant_type=client_credentials', signal);
  if (!token?.access_token) throw new ErroCnd('Serpro não autorizou a consulta.', 503);
  const pedido = {
    TipoContribuinte: 1,
    ContribuinteConsulta: cnpj,
    CodigoIdentificacao: '9001',
    GerarCertidaoPdf: true,
  };
  let chave: string | undefined;
  for (let i = 0; i < 4; i++) {
    const data = await post(
      '/consulta-cnd/v1/certidao',
      'Bearer ' + token.access_token,
      JSON.stringify({ ...pedido, Chave: chave }),
      signal,
    );
    const status = Number(data?.Status);
    if (status === 7 && typeof data.Chave === 'string' && data.Chave) {
      chave = data.Chave;
      continue;
    }
    if (status === 3 || status === 4)
      throw new ErroCnd(
        status === 4
          ? 'Emissão impedida pela situação cadastral.'
          : 'Certidão não emitida. Verifique a situação fiscal no e-CAC.',
        422,
      );
    if (![1, 2].includes(status)) throw new ErroCnd('O Serpro não concluiu a análise da certidão.');
    const c = data.Certidao;
    const doc = String(c?.ContribuinteCertidao || '');
    if (
      Number(c?.TipoContribuinte) !== 1 ||
      !/^\d{14}$/.test(doc) ||
      !cnpjValido(doc) ||
      doc.slice(0, 8) !== cnpj.slice(0, 8)
    ) {
      throw new ErroCnd('O titular da certidão não confere com a empresa.');
    }
    const tipo = Number(c.TipoCertidao);
    const validade = String(c.DataValidade);
    const validoAte = new Date(validade + 'T12:00:00Z');
    const emitidoEm = new Date(
      String(c.DataEmissao).replace(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?)$/, '$1-03:00'),
    );
    const pdf = Buffer.from(typeof c.DocumentoPdf === 'string' ? c.DocumentoPdf : '', 'base64');
    if (
      ![1, 2].includes(tipo) ||
      !Number.isFinite(+emitidoEm) ||
      !Number.isFinite(+validoAte) ||
      validoAte.toISOString().slice(0, 10) !== validade ||
      validade < hojeBrasilia() ||
      emitidoEm > new Date() ||
      !c.CodigoControle ||
      pdf.length > TAMANHO_MAX_PDF ||
      pdf.subarray(0, 5).toString() !== '%PDF-'
    ) {
      throw new ErroCnd('PDF, validade ou dados da certidão inválidos.');
    }
    return {
      situacao: tipo === 1 ? 'NEGATIVA' : 'POSITIVA_COM_EFEITO_NEGATIVA',
      emitidoEm,
      validoAte,
      codigoAutenticidade: String(c.CodigoControle),
      pdfBase64: pdf.toString('base64'),
      titular: doc,
    };
  }
  throw new ErroCnd('A consulta continua em processamento no Serpro. Tente mais tarde.', 504);
}
