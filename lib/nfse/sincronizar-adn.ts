// ============================================================
// NFS-e NACIONAL — leitura das notas emitidas e tomadas no ADN
// ============================================================
// Usada pela tela (botão "Buscar notas do portal") e pelo envio diário ao
// setor fiscal. Só lê: cada chamada avança algumas páginas a partir do último
// NSU e avisa se ainda há mais. Nota já existente é mantida; só o
// cancelamento é atualizado. Não gera conta a receber.

import type { Prisma } from '@prisma/client';
import db from '../prisma';
import { abrirCredencial } from './servidor';
import { apenasDigitos, hojeBrasilia, leiauteDoAmbiente, versaoApiDoLeiaute } from './dps';
import { criarTransporteMtls, lerCaixaDfe } from './sefin';
import { eventoCancelaNota, extrairDadosEmissor, lerNotaAdn, mesclarServicos, type ServicoConhecido } from './emissor';
import { registrarLogFiscal } from '../nfe/logger';

export const MESES_PERMITIDOS = [1, 3, 6, 12];

function primeiroDiaDoPeriodo(meses: number): string {
  const [ano, mes] = hojeBrasilia().split('-').map(Number);
  const inicio = new Date(Date.UTC(ano, mes - 1 - meses, 1));
  return inicio.toISOString().slice(0, 10);
}

export type ResultadoSincronizacaoAdn =
  | {
      ok: true;
      idsAlterados: string[];
      criadas: number;
      criadasEmitidas: number;
      criadasTomadas: number;
      foraDoPeriodo: number;
      servicos: ServicoConhecido[];
      temMais: boolean;
      ultimoNumeroEmitido?: number;
      proximoNDpsProducao?: number;
    }
  | { ok: false; status: number; error: string };

export async function sincronizarNotasAdn(
  empresaId: string,
  opcoes: { meses?: number; reiniciar?: boolean } = {},
): Promise<ResultadoSincronizacaoAdn> {
  const meses = MESES_PERMITIDOS.includes(Number(opcoes.meses)) ? Number(opcoes.meses) : 3;

  const empresa = await db.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true, razaoSocial: true, nfseConfig: true } });
  if (!empresa) return { ok: false, status: 404, error: 'Empresa não encontrada.' };
  const config = empresa.nfseConfig ?? await db.nfseConfig.create({ data: { empresaId } });

  const aberta = await abrirCredencial(config);
  if ('erro' in aberta) return { ok: false, status: 422, error: aberta.erro };

  const cnpj = apenasDigitos(empresa.cnpj);
  // Período maior que o já coberto: as notas antigas foram puladas, então relê do início.
  const continuar = !!config.adnUltimoNsu && (config.adnMesesImportados ?? 0) >= meses && opcoes.reiniciar !== true;
  const nsuInicial = continuar ? Number(config.adnUltimoNsu) : 0;

  const versaoApi = versaoApiDoLeiaute(leiauteDoAmbiente('producao', config.leiaute));
  const caixa = await lerCaixaDfe(criarTransporteMtls('producao', aberta.credencial, 'adn', versaoApi), cnpj, undefined, nsuInicial);
  if (caixa.status === 'sem_procuracao') {
    return { ok: false, status: 422, error: `O certificado não tem procuração desta empresa. ${caixa.mensagem || ''}`.trim() };
  }
  if (caixa.status !== 'ativa') {
    return { ok: false, status: 503, error: `Não foi possível ler as notas agora. ${caixa.mensagem || ''}`.trim() };
  }

  const corte = primeiroDiaDoPeriodo(meses);
  const clientes = await db.cliente.findMany({ where: { empresaId }, select: { id: true, cpfCnpj: true } });
  const clientePorDoc = new Map(clientes.map(c => [apenasDigitos(c.cpfCnpj), c.id]));

  const idsAlterados: string[] = [];
  let foraDoPeriodo = 0;
  let criadas = 0;
  let criadasEmitidas = 0;
  let criadasTomadas = 0;
  // O XML do evento fica guardado: o DANFSe distingue "CANCELADA" de "SUBSTITUÍDA" por ele.
  const eventoPorChave = new Map(caixa.eventos.filter(e => eventoCancelaNota(e.xml)).map(e => [e.chave, e.xml]));
  const cancelamentos = new Set(eventoPorChave.keys());

  for (const xml of caixa.xmls) {
    const nota = lerNotaAdn(xml, cnpj);
    // Traz tanto as notas emitidas (prestador) quanto os serviços tomados (tomador).
    if (!nota) continue;
    if (nota.dataEmissao < corte) { foraDoPeriodo++; continue; }

    const existente = await db.nfsE.findUnique({ where: { chaveAcesso: nota.chaveAcesso }, select: { id: true, empresaId: true } });
    if (existente) {
      if (existente.empresaId === empresaId) idsAlterados.push(existente.id);
      continue;
    }

    const id = `nfse_${nota.chaveAcesso}`;
    const ehTomada = nota.papel === 'tomado';
    await db.nfsE.create({
      data: {
        id,
        empresaId,
        numero: nota.numero,
        serie: nota.serie,
        status: cancelamentos.has(nota.chaveAcesso) ? 'cancelada' : 'emitida',
        prestadorCnpj: ehTomada ? (nota.prestadorDocumento || '') : empresa.cnpj,
        prestadorRazaoSocial: nota.prestadorRazaoSocial || (ehTomada ? 'Prestador não informado' : empresa.razaoSocial),
        prestadorInscricaoMunicipal: nota.prestadorInscricaoMunicipal,
        clienteId: ehTomada ? null : (clientePorDoc.get(nota.tomadorDocumento) ?? null),
        tomadorCnpjCpf: ehTomada ? empresa.cnpj : nota.tomadorDocumento,
        tomadorRazaoSocial: nota.tomadorRazaoSocial || (ehTomada ? empresa.razaoSocial : ''),
        tomadorEmail: nota.tomadorEmail,
        tomadorEndereco: nota.tomadorEndereco,
        tomadorCep: nota.tomadorCep,
        tomadorInscricaoMunicipal: nota.tomadorInscricaoMunicipal,
        tomadorCodigoMunicipio: nota.tomadorCodigoMunicipio,
        tomadorNumero: nota.tomadorNumero,
        tomadorBairro: nota.tomadorBairro,
        dataEmissao: nota.dataEmissao,
        dataCompetencia: nota.dataCompetencia,
        codigoServico: nota.codigoServico,
        cTribMun: nota.cTribMun,
        cNbs: nota.cNbs,
        discriminacao: nota.discriminacao,
        municipioPrestacao: nota.municipioPrestacao,
        valorServicos: nota.valorServicos,
        valorDeducoes: 0,
        valorPis: nota.valorPis,
        valorCofins: nota.valorCofins,
        valorInss: nota.valorInss,
        valorIr: nota.valorIr,
        valorCsll: nota.valorCsll,
        issRetido: nota.issRetido,
        valorIss: nota.valorIss,
        aliquotaIss: nota.aliquotaIss,
        valorBaseCalculo: nota.valorBaseCalculo,
        valorLiquido: nota.valorLiquido,
        ambiente: nota.ambiente,
        nDps: nota.nDps,
        idDps: nota.idDps,
        chaveAcesso: nota.chaveAcesso,
        documento: { create: { nfseXml: xml, eventoXml: eventoPorChave.get(nota.chaveAcesso) ?? null } },
      },
    });
    idsAlterados.push(id);
    criadas++;
    if (ehTomada) criadasTomadas++;
    else criadasEmitidas++;
  }

  // O cancelamento pode chegar em leitura posterior à da nota.
  if (cancelamentos.size > 0) {
    const afetadas = await db.nfsE.findMany({
      where: { empresaId, chaveAcesso: { in: [...cancelamentos] }, status: { not: 'cancelada' } },
      select: { id: true, chaveAcesso: true },
    });
    for (const nota of afetadas) {
      await db.nfsE.update({
        where: { id: nota.id },
        data: {
          status: 'cancelada',
          cancelamentoEmAnalise: false,
          documento: { update: { eventoXml: eventoPorChave.get(nota.chaveAcesso!) } },
        },
      });
      idsAlterados.push(nota.id);
    }
  }

  // Serviços só somam em leitura nova: reler do início recomeça a contagem.
  const atuais = continuar ? ((config.servicosConhecidos as unknown as ServicoConhecido[] | null) || []) : [];
  const servicos = mesclarServicos(atuais, extrairDadosEmissor(caixa.xmls, cnpj).servicos);

  // Calcula o maior número emitido na base oficial (NFS-e e DPS) para dar sequência correta
  const notasEmitidas = await db.nfsE.findMany({
    where: {
      empresaId,
      status: { not: 'rascunho' },
      OR: [
        { prestadorCnpj: empresa.cnpj },
        { prestadorCnpj: apenasDigitos(empresa.cnpj) },
      ],
    },
    select: { numero: true, nDps: true },
  });

  // Ignora numerações municipais longas (ex: 2026000000100) que excedem INT4 do PostgreSQL
  const MAX_NDPS_INT4 = 2_000_000_000;
  let maiorNumeroEmitido = 0;
  for (const n of notasEmitidas) {
    const num = parseInt(n.numero || '0', 10);
    if (!isNaN(num) && num > maiorNumeroEmitido && num <= MAX_NDPS_INT4) maiorNumeroEmitido = num;
    const dps = parseInt(n.nDps || '0', 10);
    if (!isNaN(dps) && dps > maiorNumeroEmitido && dps <= MAX_NDPS_INT4) maiorNumeroEmitido = dps;
  }

  const proximoNDpsProducao = Math.min(MAX_NDPS_INT4, Math.max(config.proximoNDpsProducao || 1, maiorNumeroEmitido + 1));

  await db.nfseConfig.update({
    where: { empresaId },
    data: {
      adnUltimoNsu: String(caixa.ultimoNsu),
      adnMesesImportados: Math.max(meses, continuar ? (config.adnMesesImportados ?? 0) : 0),
      servicosConhecidos: servicos as unknown as Prisma.InputJsonValue,
      proximoNDpsProducao,
    },
  });

  return {
    ok: true,
    idsAlterados,
    criadas,
    criadasEmitidas,
    criadasTomadas,
    foraDoPeriodo,
    servicos,
    temMais: caixa.parcial,
    ultimoNumeroEmitido: maiorNumeroEmitido,
    proximoNDpsProducao,
  };
}

/**
 * Consulta a base oficial (ADN/Sefin) e o banco para obter o último número emitido
 * e sincronizar o próximo número de DPS na base de produção.
 */
export async function sincronizarSequenciaOficial(
  empresaId: string,
  forcarConsultaAdn = false,
): Promise<{
  ok: boolean;
  ultimoNumeroEmitido: number;
  proximoNDpsProducao: number;
  ambiente: string;
  serie: string;
  mensagem: string;
}> {
  const empresa = await db.empresa.findUnique({
    where: { id: empresaId },
    select: { cnpj: true, razaoSocial: true, nfseConfig: true },
  });
  if (!empresa) throw new Error('Empresa não encontrada.');

  const config = empresa.nfseConfig ?? await db.nfseConfig.create({ data: { empresaId } });

  // Se solicitado ou se o contador estiver no início (1) e sem notas no banco, tenta buscar do portal
  if (forcarConsultaAdn || ((config.proximoNDpsProducao || 1) <= 1 && !config.adnUltimoNsu)) {
    try {
      await sincronizarNotasAdn(empresaId, { meses: 12, reiniciar: true });
    } catch (e) {
      console.warn('Erro ao consultar ADN durante sincronização de sequência:', e);
    }
  }

  // Recalcula com base nas notas emitidas
  const notasEmitidas = await db.nfsE.findMany({
    where: {
      empresaId,
      status: { not: 'rascunho' },
      OR: [
        { prestadorCnpj: empresa.cnpj },
        { prestadorCnpj: apenasDigitos(empresa.cnpj) },
      ],
    },
    select: { numero: true, nDps: true },
  });

  // Mesmo teto da sincronização: numeração municipal longa (ex.: 2026000000082) não cabe
  // no contador (INT4) e fazia o botão "sincronizar sequência" dar erro.
  const MAX_NDPS_INT4 = 2_000_000_000;
  let maiorNumero = 0;
  for (const n of notasEmitidas) {
    const num = parseInt(n.numero || '0', 10);
    if (!isNaN(num) && num > maiorNumero && num <= MAX_NDPS_INT4) maiorNumero = num;
    const dps = parseInt(n.nDps || '0', 10);
    if (!isNaN(dps) && dps > maiorNumero && dps <= MAX_NDPS_INT4) maiorNumero = dps;
  }

  const proximo = Math.min(MAX_NDPS_INT4, Math.max(config.proximoNDpsProducao || 1, maiorNumero + 1));

  if ((config.proximoNDpsProducao || 1) < proximo) {
    await db.nfseConfig.update({
      where: { empresaId },
      data: { proximoNDpsProducao: proximo },
    });
  }

  return {
    ok: true,
    ultimoNumeroEmitido: maiorNumero,
    proximoNDpsProducao: proximo,
    ambiente: config.ambiente,
    serie: config.serie,
    mensagem: maiorNumero > 0
      ? `Último número oficial identificado: ${maiorNumero}. Próxima nota na sequência: ${proximo}.`
      : `Nenhuma nota anterior encontrada na base oficial. Sequência iniciará no número ${proximo}.`,
  };
}

export interface ResultadoLoteNfse {
  consultadas: number;
  novas: number;
  novasEmitidas: number;
  novasTomadas: number;
  falhas: number;
  detalhes: { empresaId: string; razaoSocial: string; novas: number; erro?: string }[];
}

/**
 * Executa uma rodada automática do monitor de NFS-e (ADN Nacional) para empresas aptas.
 * Lê a caixa postal DF-e das empresas e persiste novas notas emitidas (prestadas)
 * e tomadas (destinadas) automaticamente no banco de dados.
 */
export async function sincronizarLoteNfseAdn(
  limiteEmpresas = 30,
  tempoMaximoMs = 25_000,
): Promise<ResultadoLoteNfse> {
  const inicio = Date.now();
  const limite = () => Date.now() - inicio > tempoMaximoMs;

  // Busca configurações aptas (procuração ativa ou certificado próprio válido)
  const configs = await db.nfseConfig.findMany({
    where: {
      OR: [
        { usarProcuracao: true, OR: [{ procuracaoStatus: null }, { procuracaoStatus: { not: 'sem_procuracao' } }] },
        { certValidoAte: { gt: new Date() } },
        { certPfxCifrado: { not: null } },
      ],
    },
    include: {
      empresa: { select: { id: true, razaoSocial: true, cnpj: true } },
    },
    take: limiteEmpresas,
    orderBy: { updatedAt: 'asc' }, // Prioriza as menos recentemente sincronizadas
  });

  const res: ResultadoLoteNfse = {
    consultadas: 0,
    novas: 0,
    novasEmitidas: 0,
    novasTomadas: 0,
    falhas: 0,
    detalhes: [],
  };

  for (let i = 0; i < configs.length; i++) {
    const cfg = configs[i];
    if (limite()) break;
    if (i > 0) await new Promise(r => setTimeout(r, 900)); // respeita taxa do ADN (HTTP 429)
    try {
      const sync = await sincronizarNotasAdn(cfg.empresaId, { meses: 3 });
      if (sync.ok) {
        res.consultadas++;
        res.novas += sync.criadas;
        res.novasEmitidas += sync.criadasEmitidas;
        res.novasTomadas += sync.criadasTomadas;
        res.detalhes.push({
          empresaId: cfg.empresaId,
          razaoSocial: cfg.empresa.razaoSocial,
          novas: sync.criadas,
        });
        if (sync.criadas > 0) {
          await registrarLogFiscal({
            empresaId: cfg.empresaId,
            tipo: 'nfse',
            status: 'sucesso',
            mensagem: `ADN Nacional: ${sync.criadas} nova(s) NFS-e (${sync.criadasEmitidas} emitidas, ${sync.criadasTomadas} tomadas).`,
            novas: sync.criadas,
          });
        }
      } else {
        res.falhas++;
        res.detalhes.push({
          empresaId: cfg.empresaId,
          razaoSocial: cfg.empresa.razaoSocial,
          novas: 0,
          erro: sync.error,
        });
        await registrarLogFiscal({
          empresaId: cfg.empresaId,
          tipo: 'nfse',
          status: 'erro',
          mensagem: `ADN Nacional: ${sync.error}`,
        });
      }
    } catch (e: any) {
      res.falhas++;
      const erroMsg = e?.message || 'Erro inesperado na sincronização ADN';
      res.detalhes.push({
        empresaId: cfg.empresaId,
        razaoSocial: cfg.empresa.razaoSocial,
        novas: 0,
        erro: erroMsg,
      });
      await registrarLogFiscal({
        empresaId: cfg.empresaId,
        tipo: 'nfse',
        status: 'erro',
        mensagem: `ADN Nacional: ${erroMsg}`,
      });
    }
  }

  return res;
}

const INTERVALO_AUTO_NFSE_MS = 15 * 60 * 1000; // roda rodadas rotativas a cada 15 min
let ultimoCicloNfseMs = 0;
let cicloNfseEmAndamento = false;

/**
 * Chamado pelo daemon 24h (a cada 30s). A cada 15 minutos dispara em segundo plano
 * uma rodada rotativa de leitura do ADN Nacional (12 empresas por ciclo, priorizando
 * as menos recentemente sincronizadas), mantendo todas as notas de serviço sempre em dia.
 */
export function processarSincronizacaoNfse24h(): { iniciado: boolean; emAndamento: boolean } {
  const agora = Date.now();
  if (cicloNfseEmAndamento) return { iniciado: false, emAndamento: true };
  if (agora - ultimoCicloNfseMs < INTERVALO_AUTO_NFSE_MS) return { iniciado: false, emAndamento: false };

  cicloNfseEmAndamento = true;
  ultimoCicloNfseMs = agora;

  sincronizarLoteNfseAdn(12, 55_000)
    .then((r) => {
      if (r.novas > 0 || r.falhas > 0) {
        console.log(
          `[nfse-auto-24h] Consultadas: ${r.consultadas} | Novas: ${r.novas} (${r.novasEmitidas} emitidas, ${r.novasTomadas} tomadas) | Falhas: ${r.falhas}`
        );
      }
    })
    .catch((err) => {
      console.error('[nfse-auto-24h] Erro no ciclo automático:', err);
    })
    .finally(() => {
      cicloNfseEmAndamento = false;
    });

  return { iniciado: true, emAndamento: true };
}



