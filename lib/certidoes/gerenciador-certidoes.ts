/**
 * Consulta da situação fiscal federal (relatório SITFIS) por solicitação do usuário.
 *
 * Só federal: nenhuma SEFAZ está integrada. A certidão estadual é emitida no portal de cada
 * UF (ver portais-estaduais.ts) e anexada pela tela. Não gerar aqui nada que pareça documento
 * de um órgão público.
 */

import db from '../prisma';
import { enviarRelatorioFiscal, type EnvioRelatorio } from './email-relatorio';
import { consultarCertidaoNegativaFederal, apenasDigitos } from '../serpro/integra-contador';
import { VERSAO_CLASSIFICADOR } from './situacao';

export interface ExecucaoCertidaoResult {
  empresaId: string;
  empresaNome: string;
  cnpj: string;
  certidaoId: string;
  situacao: string;
  protocolo?: string;
  mensagem?: string;
  envio?: EnvioRelatorio;
}

/** Consulta a situação federal de uma empresa e grava o resultado. Falha também fica registrada. */
export async function processarCertidaoEmpresa(
  empresaId: string
): Promise<ExecucaoCertidaoResult> {
  const empresa = await db.empresa.findUnique({
    where: { id: empresaId },
    select: { id: true, razaoSocial: true, nomeFantasia: true, cnpj: true, email: true },
  });
  if (!empresa) throw new Error('Empresa não encontrada.');

  const cnpj = apenasDigitos(empresa.cnpj);
  const base = { empresaId, empresaNome: empresa.nomeFantasia || empresa.razaoSocial, cnpj };

  const federal = await consultarCertidaoNegativaFederal(cnpj).catch((err: unknown) => ({
    sucesso: false,
    situacao: 'ERRO' as const,
    mensagem: err instanceof Error ? err.message : 'Falha ao consultar a situação federal.',
    protocolo: undefined,
    pdfBase64: undefined,
  }));
  const registro = await db.certidaoFiscal.create({
    data: {
      empresaId,
      tipo: 'FEDERAL',
      uf: 'BR',
      situacao: federal.situacao,
      protocolo: federal.protocolo,
      emitidoEm: new Date(),
      pdfBase64: federal.pdfBase64,
      observacoes: federal.mensagem?.slice(0, 500),
      pendencias: { classificador: VERSAO_CLASSIFICADOR },
      criadoAutomaticamente: false,
    },
    select: { id: true },
  });
  const resultado = { ...base, certidaoId: registro.id, situacao: federal.situacao,
    protocolo: federal.protocolo, mensagem: federal.mensagem };
  if (!federal.sucesso || federal.situacao === 'ERRO' || federal.situacao === 'PROCESSANDO') return resultado;

  // O endereço e o PDF são da mesma consulta. O navegador não escolhe o destinatário.
  const envio = await enviarRelatorioFiscal({
    destinatario: empresa.email, empresaNome: base.empresaNome, cnpj, pdfBase64: federal.pdfBase64,
  });
  return { ...resultado, envio };
}
