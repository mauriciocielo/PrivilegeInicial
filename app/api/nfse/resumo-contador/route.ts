import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { filtroEmpresasNfse } from '../../../../lib/nfse/escopo';
import { ID_CERT_ESCRITORIO } from '../../../../lib/nfse/servidor';
import { obterEscritorioDoUsuario } from '../../../../lib/nfse/escritorios-terceiros';
import { apenasDigitos } from '../../../../lib/nfse/dps';
import {
  calcularResumoFiscalContador,
  extrairCamposXmlContador,
  type NotaContadorItem,
  type SituacaoNotaContador,
} from '../../../../lib/nfse/resumo-contador';

export const dynamic = 'force-dynamic';

function r2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function normalizarDataYmd(raw: string): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{4}-\d{2}$/.test(s)) return `${s}-01`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return '';
}

/**
 * GET /api/nfse/resumo-contador
 * Visão gerencial/contábil de NFS-e (Emitidas e Tomadas) com filtros completos e totalizador de 5 blocos.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const url = new URL(request.url);
    const empresaIdParam = String(url.searchParams.get('empresaId') || 'todas').trim();
    const tipo = String(url.searchParams.get('tipo') || 'emitidas').trim().toLowerCase(); // emitidas | tomadas | todas
    const baseData = String(url.searchParams.get('baseData') || 'emissao').trim().toLowerCase(); // emissao | competencia
    const dataInicio = normalizarDataYmd(url.searchParams.get('dataInicio') || '');
    const dataFim = normalizarDataYmd(url.searchParams.get('dataFim') || '');
    const situacaoFiltro = String(url.searchParams.get('situacao') || 'todas').trim().toLowerCase(); // todas | regular | cancelada | substituida
    const retencaoFiltro = String(url.searchParams.get('retencao') || 'todas').trim().toLowerCase(); // todas | com_ret | sem_ret
    const busca = String(url.searchParams.get('q') || '').trim().toLowerCase();

    const filtroEmpresas = await filtroEmpresasNfse(auth.session);
    const vinculoTerceiro = await obterEscritorioDoUsuario(auth.session.userId);
    const certId = vinculoTerceiro ? vinculoTerceiro.escritorioId : ID_CERT_ESCRITORIO;

    const [empresasDb, certEscritorio] = await Promise.all([
      db.empresa.findMany({
        where: filtroEmpresas,
        select: {
          id: true,
          razaoSocial: true,
          nomeFantasia: true,
          cnpj: true,
          nfseConfig: {
            select: {
              certValidoAte: true,
              usarProcuracao: true,
            },
          },
        },
        orderBy: { razaoSocial: 'asc' },
      }),
      db.nfseCertificadoEscritorio.findUnique({
        where: { id: certId },
        select: { titular: true, validoAte: true },
      }),
    ]);

    const empresasMap = new Map(empresasDb.map((e) => [e.id, e]));
    const idsPermitidos = empresasDb.map((e) => e.id);

    const idsConsulta =
      empresaIdParam && empresaIdParam !== 'todas' && empresasMap.has(empresaIdParam)
        ? [empresaIdParam]
        : idsPermitidos;

    const notasDb =
      idsConsulta.length > 0
        ? await db.nfsE.findMany({
            where: {
              empresaId: { in: idsConsulta },
              status: { in: ['emitida', 'cancelada', 'substituida'] },
            },
            include: {
              documento: { select: { nfseXml: true, eventoXml: true } },
            },
            orderBy: [{ dataEmissao: 'desc' }, { createdAt: 'desc' }],
            take: 1500,
          })
        : [];

    const itens: NotaContadorItem[] = [];

    for (const n of notasDb) {
      const emp = empresasMap.get(n.empresaId);
      if (!emp) continue;

      const cnpjEmp = apenasDigitos(emp.cnpj);
      const cnpjPrest = apenasDigitos(n.prestadorCnpj);
      const papel: 'emitida' | 'tomada' =
        cnpjEmp && cnpjPrest && cnpjPrest !== cnpjEmp ? 'tomada' : 'emitida';

      if (tipo === 'emitidas' && papel !== 'emitida') continue;
      if (tipo === 'tomadas' && papel !== 'tomada') continue;

      const dataBase = normalizarDataYmd(baseData === 'competencia' ? n.dataCompetencia : n.dataEmissao);
      if (dataInicio && dataBase && dataBase < dataInicio) continue;
      if (dataFim && dataBase && dataBase > dataFim) continue;

      const xmlExtra = extrairCamposXmlContador(n.documento?.nfseXml || '');
      const eventoExtra = extrairCamposXmlContador(n.documento?.eventoXml || '');

      let situacao: SituacaoNotaContador = 'regular';
      if (n.status === 'substituida' || xmlExtra.ehSubstituida || eventoExtra.ehSubstituida) {
        situacao = 'substituida';
      } else if (n.status === 'cancelada') {
        situacao = 'cancelada';
      }

      if (situacaoFiltro !== 'todas' && situacao !== situacaoFiltro) continue;

      const vServ = r2(n.valorServicos);
      const vDR = r2(n.valorDeducoes || xmlExtra.vDR);
      const vIssqnRetido = n.issRetido ? r2(n.valorIss) : 0;
      const vIssqn = r2(n.valorIss);
      const vRetCP = r2(n.valorInss);
      const vRetIRRF = r2(n.valorIr);
      const vRetCSLL = r2(n.valorCsll);
      const vPis = r2(n.valorPis);
      const vCofins = r2(n.valorCofins);
      const vTotalRet = r2(vIssqnRetido + vRetCP + vRetIRRF + vRetCSLL);
      const vLiq = r2(
        n.valorLiquido > 0
          ? n.valorLiquido
          : Math.max(0, vServ - xmlExtra.vDescIncond - xmlExtra.vDescCond - vDR - vTotalRet)
      );

      const temRetOuDesc =
        vTotalRet > 0 || xmlExtra.vDescIncond > 0 || xmlExtra.vDescCond > 0 || vDR > 0;
      if (retencaoFiltro === 'com_ret' && !temRetOuDesc) continue;
      if (retencaoFiltro === 'sem_ret' && temRetOuDesc) continue;

      const contraparteDoc = papel === 'emitida' ? n.tomadorCnpjCpf || '' : n.prestadorCnpj || '';
      const contraparteNome =
        papel === 'emitida' ? n.tomadorRazaoSocial || '' : n.prestadorRazaoSocial || '';

      if (busca) {
        const alvo = [
          n.numero,
          contraparteNome,
          contraparteDoc,
          apenasDigitos(contraparteDoc),
          n.chaveAcesso || '',
          n.discriminacao || '',
          n.codigoServico || '',
          emp.razaoSocial,
        ]
          .join(' ')
          .toLowerCase();
        if (!alvo.includes(busca)) continue;
      }

      itens.push({
        id: n.id,
        empresaId: n.empresaId,
        empresaNome: emp.razaoSocial || emp.nomeFantasia || '',
        empresaCnpj: emp.cnpj || '',
        papel,
        numero: String(n.numero || ''),
        dataEmissao: n.dataEmissao || '',
        createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : '',
        dataCompetencia: n.dataCompetencia || '',
        contraparteDoc,
        contraparteNome,
        codigoServico: n.codigoServico || '',
        discriminacao: n.discriminacao || '',
        chaveAcesso: n.chaveAcesso || '',
        situacao,
        temXml: Boolean(n.documento?.nfseXml),
        vServ,
        vDescIncond: xmlExtra.vDescIncond,
        vDescCond: xmlExtra.vDescCond,
        vDR,
        vIssqnRetido,
        vRetCP,
        vRetIRRF,
        vRetCSLL,
        vTotalRet,
        vLiq,
        vIssqn,
        vPis,
        vCofins,
        vIBSUF: xmlExtra.vIBSUF,
        vIBSMun: xmlExtra.vIBSMun,
        vCBS: xmlExtra.vCBS,
        vIBSSN: xmlExtra.vIBSSN,
        vCBSSN: xmlExtra.vCBSSN,
      });
    }

    const resumo = calcularResumoFiscalContador(itens);

    // Alertas de certificados vencendo nos próximos 35 dias (escritório + certificados próprios A1)
    const agoraMs = Date.now();
    const alertasCertificado: Array<{ nome: string; diasRestantes: number; validoAte: string }> = [];
    if (certEscritorio?.validoAte) {
      const dias = Math.ceil((new Date(certEscritorio.validoAte).getTime() - agoraMs) / (1000 * 60 * 60 * 24));
      if (dias <= 35) {
        alertasCertificado.push({
          nome: `Certificado do Escritório (${certEscritorio.titular})`,
          diasRestantes: dias,
          validoAte: new Date(certEscritorio.validoAte).toISOString(),
        });
      }
    }
    for (const emp of empresasDb) {
      const dt = emp.nfseConfig?.certValidoAte;
      if (dt && emp.nfseConfig?.usarProcuracao === false) {
        const dias = Math.ceil((new Date(dt).getTime() - agoraMs) / (1000 * 60 * 60 * 24));
        if (dias <= 35) {
          alertasCertificado.push({
            nome: emp.razaoSocial || emp.nomeFantasia,
            diasRestantes: dias,
            validoAte: new Date(dt).toISOString(),
          });
        }
      }
    }
    alertasCertificado.sort((a, b) => a.diasRestantes - b.diasRestantes);

    return NextResponse.json({
      ok: true,
      empresas: empresasDb.map((e) => ({
        id: e.id,
        razaoSocial: e.razaoSocial,
        nomeFantasia: e.nomeFantasia,
        cnpj: e.cnpj,
      })),
      notas: itens,
      resumo,
      totalEmpresas: empresasDb.length,
      empresasNoResultado: new Set(itens.map((i) => i.empresaId)).size,
      alertasCertificado,
    });
  } catch (error) {
    console.error('Erro em GET /api/nfse/resumo-contador:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar resumo fiscal de NFS-e.' }, { status: 500 });
  }
}
