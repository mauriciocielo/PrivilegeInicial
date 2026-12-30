import db from '../prisma';
import { consultarCnd, ErroCnd } from './consulta-cnd';
import { enviarRelatorioFiscal } from './email-relatorio';
import { ORIGEM_CND } from './situacao';

const ativos = new Set<string>();
const erro = (error: string, status: number) => Response.json({ error }, { status });

export async function processarCnd(
  empresaId: string,
  usuarioId: string,
  agendada?: { cnpj: string; validade: string },
) {
  if (ativos.has(empresaId)) return erro('Já existe uma consulta em andamento.', 409);
  ativos.add(empresaId);
  try {
    const empresa = await db.empresa.findUnique({
      where: { id: empresaId },
      select: { razaoSocial: true, cnpj: true, email: true },
    });
    if (!empresa) return erro('Empresa não encontrada.', 404);
    const cnpj = empresa.cnpj.replace(/\D/g, '');
    if (agendada && agendada.cnpj !== cnpj) return erro('Cadastro alterado.', 409);
    const { titular, ...dados } = await consultarCnd(cnpj);
    const atual = await db.empresa.findUnique({
      where: { id: empresaId },
      select: { cnpj: true, email: true },
    });
    if (!atual || atual.cnpj !== empresa.cnpj || atual.email !== empresa.email)
      return erro('Cadastro alterado durante a consulta. Confira a empresa.', 409);
    if (agendada?.validade && dados.validoAte.toISOString().slice(0, 10) <= agendada.validade)
      return Response.json({ mantida: true });
    const registro = await db.certidaoFiscal.create({
      data: {
        empresaId,
        criadoAutomaticamente: !!agendada,
        tipo: 'FEDERAL',
        uf: 'BR',
        ...dados,
        observacoes: 'Certidão obtida pela API Consulta CND do Serpro.',
        pendencias: { origem: ORIGEM_CND, usuarioId, titular },
      },
      select: { id: true },
    });
    const envio = await enviarRelatorioFiscal({
      documento: 'CND',
      empresaNome: empresa.razaoSocial,
      cnpj,
      destinatario: empresa.email,
      pdfBase64: dados.pdfBase64,
    });
    return Response.json({
      sucesso: true,
      resultado: { certidaoId: registro.id, situacao: dados.situacao, validoAte: dados.validoAte, envio },
    });
  } catch (e) {
    if (e instanceof ErroCnd) return erro(e.message, e.status);
    return erro('Não foi possível concluir a consulta da CND. Confira o histórico antes de repetir.', 502);
  } finally {
    ativos.delete(empresaId);
  }
}
