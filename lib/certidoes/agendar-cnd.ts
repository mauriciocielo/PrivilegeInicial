import db from '../prisma';
import { hojeBrasilia, cnpjValido } from '../nfse/dps';
import { ORIGEM_ANEXO, ORIGEM_CND, ROTINA_CND } from './situacao';
import { processarCnd } from './processar-cnd';

type Plano = {
  rotina: string;
  usuarioId: string;
  cnpj: string;
  validade?: string;
  antes?: boolean;
  depois?: number;
  dia?: string;
};
export async function configurarCnd(empresaId: string, usuarioId: string, ativo: boolean) {
  if (!ativo) {
    await db.certidaoConfig.updateMany({
      where: { empresaId, detalhesUltimaExecucao: { path: ['rotina'], equals: ROTINA_CND } },
      data: { ativo: false },
    });
    return Response.json({ sucesso: true });
  }
  const empresa = await db.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true } });
  const cnpj = empresa?.cnpj.replace(/\D/g, '') || '';
  if (!cnpjValido(cnpj)) return Response.json({ error: 'CNPJ inválido.' }, { status: 422 });
  const data = {
    ativo: true,
    executarUltimoDia: false,
    consultarEstadual: false,
    consultarFederal: true,
    notificarEmail: true,
    ultimaExecucaoEm: null,
    statusUltimaExecucao: 'Aguardando consulta',
    detalhesUltimaExecucao: { rotina: ROTINA_CND, cnpj, usuarioId },
  };
  await db.certidaoConfig.upsert({ where: { empresaId }, create: { empresaId, ...data }, update: data });
  return Response.json({ sucesso: true });
}

export function proximaTentativa(plano: Plano, validade: string, hoje: string) {
  if (plano.rotina !== ROTINA_CND || !plano.usuarioId || !plano.cnpj || plano.dia === hoje) return null;
  const dias = validade ? (Date.parse(validade) - Date.parse(hoje)) / 86400000 : -1;
  if (dias > 7) return null;
  const mesmo = plano.validade === validade;
  const antes = mesmo && !!plano.antes;
  const depois = mesmo ? plano.depois || 0 : 0;
  if (dias >= 0 ? antes : depois >= 2) return null;
  return { ...plano, validade, dia: hoje, antes: antes || dias >= 0, depois: depois + (dias < 0 ? 1 : 0) };
}

export async function executarVencimento() {
  const hoje = hojeBrasilia();
  const agendadas = await db.certidaoConfig.findMany({
    where: {
      ativo: true,
      empresaId: { not: null },
      detalhesUltimaExecucao: { path: ['rotina'], equals: ROTINA_CND },
    },
    orderBy: { ultimaExecucaoEm: { sort: 'asc', nulls: 'first' } },
    select: {
      id: true,
      empresaId: true,
      updatedAt: true,
      detalhesUltimaExecucao: true,
      empresa: {
        select: {
          certidoesFiscais: {
            where: {
              tipo: 'FEDERAL',
              OR: [ORIGEM_ANEXO, ORIGEM_CND].map((origem) => ({
                pendencias: { path: ['origem'], equals: origem },
              })),
            },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { validoAte: true },
          },
        },
      },
    },
  });
  for (const cfg of agendadas) {
    if (!cfg.empresaId || !cfg.empresa) continue;
    const validade = cfg.empresa.certidoesFiscais[0]?.validoAte?.toISOString().slice(0, 10) || '';
    const plano = proximaTentativa(cfg.detalhesUltimaExecucao as unknown as Plano, validade, hoje);
    if (!plano) continue;
    const agora = new Date();
    const lock = await db.certidaoConfig.updateMany({
      where: { id: cfg.id, ativo: true, updatedAt: cfg.updatedAt },
      data: {
        ultimaExecucaoEm: agora,
        detalhesUltimaExecucao: plano,
        statusUltimaExecucao: 'Consultando CND',
      },
    });
    if (!lock.count) continue;
    const res = await processarCnd(cfg.empresaId, plano.usuarioId, { cnpj: plano.cnpj, validade });
    const dados = await res.json();
    const status = !res.ok
      ? dados.error
      : dados.mantida
        ? 'Certidão mantida. Nova consulta após o vencimento.'
        : dados.resultado.envio.status === 'enviado'
          ? 'CND salva e aceita pelo servidor de e-mail'
          : 'CND salva. Confira o envio por e-mail.';
    await db.certidaoConfig.updateMany({
      where: { id: cfg.id, ultimaExecucaoEm: agora },
      data: { statusUltimaExecucao: status },
    });
    return { consultadas: 1, sucesso: res.ok };
  }
  return { consultadas: 0 };
}
