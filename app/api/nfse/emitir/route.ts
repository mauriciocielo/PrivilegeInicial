import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { abrirCredencial, acessoEmissaoNegado, configFiscal, resumirErros } from '../../../../lib/nfse/servidor';
import { assinarXml, CertificadoInvalidoError } from '../../../../lib/nfse/assinatura';
import { CofreNaoConfiguradoError } from '../../../../lib/nfse/cofre';
import {
  alertasEmissao, apenasDigitos, exigeAliquotaNaDps, hojeBrasilia, idDps, leiauteDoAmbiente, montarDps, NOME_CONSUMIDOR_NAO_IDENTIFICADO, validarEmissao, versaoApiDoLeiaute,
  type AmbienteNfse, type DadosDps,
} from '../../../../lib/nfse/dps';
import { criarTransporteMtls, emitirNfse, SefinIndisponivelError } from '../../../../lib/nfse/sefin';
import { totalRetidoFederal } from '../../../../lib/nfse/retencao';
import { estimarValoresNota } from '../../../../lib/nfse/lote';
import { consultarTributosIbpt } from '../../../../lib/nfse/ibpt';
import { sincronizarNotasAdn } from '../../../../lib/nfse/sincronizar-adn';
import { enviarEmailNfseEmitida } from '../../../../lib/nfse/enviar-email-nfse';
import { enviarNfsePorWhatsAppAoEmissor } from '../../../../lib/nfse/enviar-whatsapp-nfse';
import { registrarEntregaNfse } from '../../../../lib/nfse/entregas-db';
import { registrarAuditoriaEscritorio } from '../../../../lib/escritorio-recursos';
import { ehSomenteClinica } from '../../../../lib/rotas-modulos';
import { clinicWhatsAppOwnerIdForUser } from '../../../../lib/financas-pessoais-clinica';

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const textoOuNull = (v: unknown) => texto(v) || null;

/** Reserva o próximo nDPS do ambiente de forma atômica: duas emissões simultâneas nunca recebem o mesmo número. */
async function reservarNDps(empresaId: string, ambiente: AmbienteNfse, cnpjPrestador?: string): Promise<string> {
  const campo = ambiente === 'producao' ? 'proximoNDpsProducao' : 'proximoNDpsHomologacao';

  if (ambiente === 'producao') {
    // Busca o maior número já emitido (NFS-e e DPS) na base oficial para garantir sequência correta
    const notasEmitidas = await db.nfsE.findMany({
      where: {
        empresaId,
        status: { not: 'rascunho' },
        ...(cnpjPrestador ? {
          OR: [
            { prestadorCnpj: cnpjPrestador },
            { prestadorCnpj: apenasDigitos(cnpjPrestador) },
          ],
        } : {}),
      },
      select: { numero: true, nDps: true },
    });

    // Ignora numerações municipais longas (ex: 2026000000100) que excedem INT4 do PostgreSQL
    const MAX_NDPS_INT4 = 2_000_000_000;
    let maxEmitido = 0;
    for (const nota of notasEmitidas) {
      const num = parseInt(nota.numero || '0', 10);
      if (!isNaN(num) && num > maxEmitido && num <= MAX_NDPS_INT4) maxEmitido = num;
      const dps = parseInt(nota.nDps || '0', 10);
      if (!isNaN(dps) && dps > maxEmitido && dps <= MAX_NDPS_INT4) maxEmitido = dps;
    }

    const cfgAtual = await db.nfseConfig.findUnique({ where: { empresaId }, select: { proximoNDpsProducao: true } });
    if (cfgAtual && (cfgAtual.proximoNDpsProducao || 1) <= maxEmitido) {
      await db.nfseConfig.update({
        where: { empresaId },
        data: { proximoNDpsProducao: maxEmitido + 1 },
      });
    }
  }

  const config = await db.nfseConfig.update({
    where: { empresaId },
    data: { [campo]: { increment: 1 } },
    select: { [campo]: true },
  });
  return String((config as Record<string, number>)[campo] - 1);
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const empresaId = texto(body?.empresaId);
    const n = (body?.nota || {}) as Record<string, unknown>;
    const notaId = texto(n.id);
    if (!empresaId || !notaId) return NextResponse.json({ error: 'Dados da nota incompletos.' }, { status: 400 });
    const negado = await acessoEmissaoNegado(auth.session, empresaId);
    if (negado) return negado;

    const [empresa, config, existente] = await Promise.all([
      db.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true, razaoSocial: true, uf: true } }),
      db.nfseConfig.findUnique({ where: { empresaId } }),
      db.nfsE.findUnique({ where: { id: notaId } }),
    ]);
    if (!empresa) return NextResponse.json({ error: 'Empresa não encontrada.' }, { status: 404 });
    if (!config) return NextResponse.json({ error: 'Configure o Emissor Nacional antes de transmitir.' }, { status: 422 });
    if (existente && existente.empresaId !== empresaId) return NextResponse.json({ error: 'Nota de outra empresa.' }, { status: 403 });
    if (existente?.chaveAcesso) return NextResponse.json({ error: 'Esta nota já foi autorizada pelo Sefin.' }, { status: 409 });
    if (existente?.status === 'cancelada') return NextResponse.json({ error: 'Esta nota está cancelada.' }, { status: 409 });

    const semTomador = n.semTomador === true;
    if (semTomador && !config.permitirSemTomador) {
      return NextResponse.json({ error: 'Esta empresa não está liberada para emitir sem tomador. Peça ao administrador.' }, { status: 403 });
    }

    const ambiente = config.ambiente as AmbienteNfse;
    // Um rascunho já transmitido mantém a série e o nDPS: é o que garante a
    // recuperação da nota, sem duplicar, se a resposta anterior tiver se perdido.
    const mesmoAmbiente = existente?.ambiente === ambiente && !!existente?.nDps;
    const serie = mesmoAmbiente ? existente!.serie : config.serie;

    const valorServicos = Math.round(Number(n.valorServicos) * 100) / 100;
    const valorDeducoes = Math.max(0, Math.round((Number(n.valorDeducoes) || 0) * 100) / 100);
    const aliquotaIss = Number(n.aliquotaIss) || 0;
    const issRetido = n.issRetido === true;
    if (valorDeducoes > valorServicos) {
      return NextResponse.json({ error: 'A dedução não pode ser maior que o valor do serviço.' }, { status: 400 });
    }
    const retido = (v: unknown) => Math.max(0, Math.round((Number(v) || 0) * 100) / 100);
    const retencao = { irrf: retido(n.valorIr), pis: retido(n.valorPis), cofins: retido(n.valorCofins), csll: retido(n.valorCsll), cp: retido(n.valorInss) };
    let cTribNac = apenasDigitos(texto(n.codigoServico));
    let cTribMun = textoOuNull(n.cTribMun);
    // Se o código nacional não foi preenchido mas o municipal veio com 6 dígitos, ele é o código nacional!
    if (!cTribNac && cTribMun && apenasDigitos(cTribMun).length === 6) {
      cTribNac = apenasDigitos(cTribMun);
      cTribMun = null;
    }
    // Se cTribMun for idêntico ao nacional ou tiver 6 dígitos, omite para evitar erro E1235 (TCCodTribMun)
    if (cTribMun && (cTribMun === cTribNac || apenasDigitos(cTribMun).length > 3)) {
      cTribMun = null;
    }

    const dados: DadosDps = {
      ambiente,
      serie,
      nDps: '1',
      dataCompetencia: texto(n.dataCompetencia),
      descricao: texto(n.discriminacao),
      valorServicos,
      valorDeducoes,
      cTribNac,
      cTribMun,
      cNbs: textoOuNull(n.cNbs),
      municipioPrestacao: texto(n.municipioPrestacao) || config.codigoMunicipio || '',
      issRetido,
      aliquotaIss,
      retencao,
      // Sem tomador, nada do que o navegador mandou nesses campos vai para a nota.
      semTomador,
      tomadorDocumento: semTomador ? '' : apenasDigitos(texto(n.tomadorCnpjCpf)),
      tomadorNome: semTomador ? NOME_CONSUMIDOR_NAO_IDENTIFICADO : texto(n.tomadorRazaoSocial),
      tomadorInscricaoMunicipal: semTomador ? null : textoOuNull(n.tomadorInscricaoMunicipal),
      tomadorEmail: semTomador ? null : textoOuNull(n.tomadorEmail),
      tomadorCodigoMunicipio: semTomador ? null : textoOuNull(n.tomadorCodigoMunicipio),
      tomadorCep: semTomador ? null : textoOuNull(n.tomadorCep),
      tomadorLogradouro: semTomador ? null : textoOuNull(n.tomadorEndereco),
      tomadorNumero: semTomador ? null : textoOuNull(n.tomadorNumero),
      tomadorBairro: semTomador ? null : textoOuNull(n.tomadorBairro),
      obra: {
        cObra: textoOuNull(n.obraCodigo),
        inscImobFisc: textoOuNull(n.obraInscImobFisc),
        cep: textoOuNull(n.obraCep),
        logradouro: textoOuNull(n.obraLogradouro),
        numero: textoOuNull(n.obraNumero),
        complemento: textoOuNull(n.obraComplemento),
        bairro: textoOuNull(n.obraBairro),
      },
      substituicao: body?.substituicao?.chaveSubstituida
        ? {
            chaveSubstituida: texto(body.substituicao.chaveSubstituida),
            codigoMotivo: texto(body.substituicao.codigoMotivo) || '01',
            motivo: textoOuNull(body.substituicao.motivo),
          }
        : null,
      ajusteIbsCbs:
        body?.ajusteIbsCbs && (body.ajusteIbsCbs.finNFSe === '1' || body.ajusteIbsCbs.finNFSe === '2')
          ? {
              finNFSe: body.ajusteIbsCbs.finNFSe as '1' | '2',
              refNFSe: textoOuNull(body.ajusteIbsCbs.refNFSe),
              tpNota: textoOuNull(body.ajusteIbsCbs.tpNota),
              vIBS: Number(body.ajusteIbsCbs.vIBS) || 0,
              vCBS: Number(body.ajusteIbsCbs.vCBS) || 0,
            }
          : null,
      // Compra governamental (LC 214/2025, art. 370): o ente vai na DPS e a Sefin aplica o redutor.
      tpEnteGov: ['1', '2', '3', '4'].includes(texto(body?.tpEnteGov)) ? (texto(body.tpEnteGov) as '1' | '2' | '3' | '4') : null,
      tpOper: ['1', '2', '3', '4', '5'].includes(texto(body?.tpOper)) ? (texto(body.tpOper) as '1' | '2' | '3' | '4' | '5') : null,
    };

    // A alíquota do Simples muda com o faturamento: a digitada na nota vale para esta emissão.
    const aliquotaDaNota = Number(body?.pTotTribSN);
    const usaAliquotaDaNota = config.opSimpNac === 3 && body?.pTotTribSN != null && aliquotaDaNota > 0 && aliquotaDaNota <= 100;
    let configParaEmissao = usaAliquotaDaNota ? { ...config, pTotTribSN: aliquotaDaNota } : config;

    // Para Não Optante do Simples (Lucro Presumido / Real), se os tributos aproximados
    // (Federal / Estadual / Municipal) não estiverem cadastrados, busca automaticamente no IBPT.
    if (
      configParaEmissao.opSimpNac === 1 &&
      configParaEmissao.pTotTribFed == null &&
      configParaEmissao.pTotTribEst == null &&
      configParaEmissao.pTotTribMun == null
    ) {
      const ibpt = await consultarTributosIbpt({
        cnpj: empresa.cnpj,
        codigoServico: dados.cTribNac,
        uf: empresa.uf,
        aliquotaIss: dados.aliquotaIss,
        descricao: dados.descricao,
      });
      configParaEmissao = {
        ...configParaEmissao,
        pTotTribFed: ibpt.pTotTribFed,
        pTotTribEst: ibpt.pTotTribEst,
        pTotTribMun: ibpt.pTotTribMun,
      };
    }

    // Sobrescrita opcional de IBS/CBS informada diretamente na tela de emissão (NT 007 / NT 009)
    const ibsNota = body?.ibsCbs;
    if (ibsNota && typeof ibsNota === 'object') {
      const cIndOpNota = apenasDigitos(ibsNota.cIndOp || '').slice(0, 6);
      const cClassNota = apenasDigitos(ibsNota.cClassTrib || '').slice(0, 6);
      const cstNota = apenasDigitos(ibsNota.cst || '').slice(0, 3) || (cClassNota.length === 6 ? cClassNota.slice(0, 3) : '');
      const indFinalNota = ibsNota.indFinal === '1' || ibsNota.indFinal === '0' ? ibsNota.indFinal : configParaEmissao.ibsCbsIndFinal;
      if (cIndOpNota.length === 6 && cstNota.length === 3 && cClassNota.length === 6) {
        configParaEmissao = {
          ...configParaEmissao,
          ibsCbsCIndOp: cIndOpNota,
          ibsCbsCst: cstNota,
          ibsCbsCClassTrib: cClassNota,
          ibsCbsIndFinal: indFinalNota || '0',
        };
      }
    }

    // Reforma Tributária (LC 214/2025):
    // - 2026: Regime Regular (opSimpNac === 1) com NBS
    // - A partir de 01/2027: também obrigatório para Simples Nacional (opSimpNac === 3)
    // Se o grupo IBS/CBS não tiver sido preenchido manualmente, aplica o padrão integral
    // (CST 000 / cClassTrib 000001 / cIndOp 100301) para conformidade com o Portal Nacional.
    const competenciaEmissao = String(dados.dataCompetencia || '').slice(0, 7);
    const exigeIbsCbsNoRegime =
      configParaEmissao.opSimpNac === 1 ||
      (configParaEmissao.opSimpNac === 3 && competenciaEmissao >= '2027-01') ||
      !!dados.ajusteIbsCbs;
    if (
      exigeIbsCbsNoRegime &&
      (apenasDigitos(dados.cNbs).length > 0 || !!dados.ajusteIbsCbs) &&
      !configParaEmissao.ibsCbsCIndOp &&
      !configParaEmissao.ibsCbsCst &&
      !configParaEmissao.ibsCbsCClassTrib
    ) {
      configParaEmissao = {
        ...configParaEmissao,
        ibsCbsCIndOp: '100301',
        ibsCbsCst: '000',
        ibsCbsCClassTrib: '000001',
        ibsCbsIndFinal: configParaEmissao.ibsCbsIndFinal || '0',
      };
    }

    const cfg = configFiscal(configParaEmissao, empresa.cnpj);
    const problemas = validarEmissao(cfg, dados);
    if (problemas.length > 0) return NextResponse.json({ error: problemas.join(' '), problemas }, { status: 422 });

    const aberta = await abrirCredencial(config);
    if ('erro' in aberta) return NextResponse.json({ error: aberta.erro }, { status: 422 });
    const { credencial } = aberta;

    const clienteId = textoOuNull(n.clienteId);
    const clienteValido = clienteId ? await db.cliente.findFirst({ where: { id: clienteId, empresaId }, select: { id: true } }) : null;

    // Se estiver em produção e o contador estiver em 1 (ou não houver notas no banco),
    // tenta verificar as notas no ADN caso haja procuração/certificado para descobrir se já há notas emitidas no portal oficial
    if (ambiente === 'producao' && (!existente || !existente.nDps)) {
      const temNotasNoBanco = await db.nfsE.count({
        where: {
          empresaId,
          status: { in: ['emitida', 'cancelada'] },
          OR: [{ prestadorCnpj: empresa.cnpj }, { prestadorCnpj: apenasDigitos(empresa.cnpj) }],
        },
      });
      if (temNotasNoBanco === 0 && (config.proximoNDpsProducao || 1) <= 1) {
        try {
          await sincronizarNotasAdn(empresaId, { meses: 12, reiniciar: true });
        } catch (e) {
          console.warn('Tentativa de sincronização inicial do ADN antes da emissão:', e);
        }
      }
    }

    const nDpsInicial = mesmoAmbiente ? existente!.nDps! : await reservarNDps(empresaId, ambiente, empresa.cnpj);

    // Prestador vem do cadastro, nunca do navegador. Os valores são estimativa até o retorno do Sefin.
    const estimado = estimarValoresNota(valorServicos, aliquotaIss, issRetido, totalRetidoFederal(retencao), valorDeducoes);
    const camposNota = {
      numero: texto(n.numero) || nDpsInicial,
      serie,
      status: 'rascunho',
      prestadorCnpj: empresa.cnpj,
      prestadorRazaoSocial: empresa.razaoSocial,
      prestadorInscricaoMunicipal: config.inscricaoMunicipal,
      clienteId: semTomador ? null : clienteValido?.id ?? null,
      tomadorCnpjCpf: semTomador ? '' : texto(n.tomadorCnpjCpf),
      tomadorRazaoSocial: dados.tomadorNome,
      tomadorEmail: dados.tomadorEmail,
      tomadorEndereco: dados.tomadorLogradouro,
      tomadorCidade: semTomador ? null : textoOuNull(n.tomadorCidade),
      tomadorUf: semTomador ? null : textoOuNull(n.tomadorUf),
      tomadorCep: dados.tomadorCep,
      tomadorInscricaoMunicipal: dados.tomadorInscricaoMunicipal,
      tomadorCodigoMunicipio: dados.tomadorCodigoMunicipio,
      tomadorNumero: dados.tomadorNumero,
      tomadorBairro: dados.tomadorBairro,
      dataEmissao: hojeBrasilia(),
      dataCompetencia: dados.dataCompetencia,
      codigoServico: dados.cTribNac,
      cTribMun: dados.cTribMun,
      cNbs: dados.cNbs,
      discriminacao: dados.descricao,
      municipioPrestacao: dados.municipioPrestacao,
      valorServicos,
      valorDeducoes,
      valorPis: retencao.pis,
      valorCofins: retencao.cofins,
      valorInss: retencao.cp,
      valorIr: retencao.irrf,
      valorCsll: retencao.csll,
      issRetido,
      valorIss: estimado.valorIss,
      aliquotaIss,
      valorBaseCalculo: estimado.valorBaseCalculo,
      valorLiquido: estimado.valorLiquido,
      ambiente,
      nDps: nDpsInicial,
      idDps: idDps(cfg, serie, nDpsInicial),
      ultimoErro: null,
      gerarContaReceber: n.gerarContaReceber === true,
      portadorId: textoOuNull(n.portadorId),
      planoContaId: textoOuNull(n.planoContaId),
      vencimento: textoOuNull(n.vencimento),
    };

    // O número fica gravado ANTES do envio: sem isso, uma falha de rede faria o
    // reenvio usar outro nDPS e emitir a nota em duplicidade.
    await db.nfsE.upsert({
      where: { id: notaId },
      update: camposNota,
      create: { ...camposNota, id: notaId, empresaId },
    });

    const versaoApi = versaoApiDoLeiaute(leiauteDoAmbiente(ambiente, cfg.leiaute));
    const resultado = await emitirNfse(criarTransporteMtls(ambiente, credencial, 'sefin', versaoApi), {
      nDps: nDpsInicial,
      retomada: mesmoAmbiente,
      valorServicos,
      tomadorDocumento: dados.tomadorDocumento,
      idDoNumero: nDps => idDps(cfg, serie, nDps),
      gerarDps: (nDps, opcoes) => {
        const { id, xml } = montarDps(opcoes?.semImPrestador ? { ...cfg, inscricaoMunicipal: null } : cfg, { ...dados, nDps });
        return { id, xmlAssinado: assinarXml(xml, 'infDPS', id, credencial) };
      },
      proximoNumero: async () => {
        const nDps = await reservarNDps(empresaId, ambiente, empresa.cnpj);
        await db.nfsE.update({ where: { id: notaId }, data: { nDps, idDps: idDps(cfg, serie, nDps) } });
        return nDps;
      },
    });

    if (!resultado.ok) {
      const ultimoErro = resumirErros(resultado.erros, resultado.mensagem, config.usarProcuracao);
      await db.nfsE.update({ where: { id: notaId }, data: { ultimoErro } });
      return NextResponse.json({
        error: ultimoErro,
        erros: resultado.erros,
        nota: { ambiente, serie, nDps: resultado.nDps, idDps: resultado.idDps, ultimoErro, prestadorCnpj: empresa.cnpj },
      }, { status: 422 });
    }

    const v = resultado.valores;
    const autorizada = await db.nfsE.update({
      where: { id: notaId },
      data: {
        status: 'emitida',
        numero: v.numeroNfse || camposNota.numero,
        nDps: resultado.nDps,
        idDps: resultado.idDps,
        chaveAcesso: resultado.chaveAcesso,
        valorIss: v.valorIss ?? camposNota.valorIss,
        aliquotaIss: v.aliquotaIss ?? aliquotaIss,
        valorBaseCalculo: v.valorBaseCalculo ?? estimado.valorBaseCalculo,
        valorLiquido: v.valorLiquido ?? camposNota.valorLiquido,
        ultimoErro: null,
        documento: {
          upsert: {
            create: { nfseXml: resultado.nfseXml, dpsXml: resultado.dpsXml },
            update: { nfseXml: resultado.nfseXml, ...(resultado.dpsXml ? { dpsXml: resultado.dpsXml } : {}) },
          },
        },
      },
    });

    if (ambiente === 'producao') {
      const numOficial = parseInt(autorizada.numero || '0', 10);
      const dpsOficial = parseInt(resultado.nDps || '0', 10);
      const proximoAposEmissao = Math.max(numOficial + 1, dpsOficial + 1);
      const cfgAtual = await db.nfseConfig.findUnique({ where: { empresaId }, select: { proximoNDpsProducao: true } });
      if (cfgAtual && (cfgAtual.proximoNDpsProducao || 1) < proximoAposEmissao) {
        await db.nfseConfig.update({ where: { empresaId }, data: { proximoNDpsProducao: proximoAposEmissao } });
      }
    }

    await registrarAuditoriaEscritorio({
      userId: auth.session.userId,
      acao: 'nfse_emitida',
      empresaId,
      empresaNome: autorizada.prestadorRazaoSocial,
      detalhes: `Emitiu NFS-e nº ${autorizada.numero || 'SN'} para ${dados.tomadorNome} (R$ ${Number(autorizada.valorLiquido || 0).toFixed(2)})`,
    });

    const emailEnviado = await enviarEmailNfseEmitida({
      empresaId,
      numero: autorizada.numero || '',
      dataEmissao: autorizada.dataEmissao,
      prestadorNome: autorizada.prestadorRazaoSocial,
      tomadorNome: dados.tomadorNome,
      tomadorDocumento: dados.tomadorDocumento,
      tomadorEmail: dados.tomadorEmail,
      valorLiquido: autorizada.valorLiquido,
      nfseXml: resultado.nfseXml,
      ambiente,
    });

    const querWhatsappEmissor = body?.enviarWhatsappEmissor === true;
    const whatsappEmissor = texto(body?.whatsappEmissor);
    const whatsappEnviado = querWhatsappEmissor && whatsappEmissor
      ? await enviarNfsePorWhatsAppAoEmissor({
        telefoneDestino: whatsappEmissor,
        numero: autorizada.numero || '',
        dataEmissao: autorizada.dataEmissao,
        prestadorNome: autorizada.prestadorRazaoSocial,
        tomadorNome: dados.tomadorNome,
        valorLiquido: autorizada.valorLiquido,
        nfseXml: resultado.nfseXml,
        ambiente,
      })
      : { enviado: false };

    // Envio direto ao WhatsApp do cliente/tomador informado na nota via (46) 99980-0010
    // (funciona para todos: Privilege, contadores terceiros e clientes externos)
    const tomadorWhatsapp = texto(body?.tomadorWhatsapp) || texto(n.tomadorTelefone);
    const digTomador = apenasDigitos(tomadorWhatsapp);
    const digEmissor = apenasDigitos(whatsappEmissor);
    const mesmoNumeroJaEnviado = Boolean(whatsappEnviado.enviado && digEmissor && digTomador.slice(-8) === digEmissor.slice(-8));
    const uRowClinica = auth.session.userId
      ? await Promise.resolve(db.user.findUnique({ where: { id: auth.session.userId }, select: { allowedRoutes: true } })).catch(() => null)
      : null;
    const whatsappOwnerIdClinica = ehSomenteClinica(uRowClinica?.allowedRoutes)
      ? clinicWhatsAppOwnerIdForUser(auth.session.userId)
      : undefined;

    const whatsappTomadorEnviado = digTomador.length >= 10 && !mesmoNumeroJaEnviado
      ? await enviarNfsePorWhatsAppAoEmissor({
        empresaId,
        telefoneDestino: tomadorWhatsapp,
        numero: autorizada.numero || '',
        dataEmissao: autorizada.dataEmissao,
        prestadorNome: autorizada.prestadorRazaoSocial,
        tomadorNome: dados.tomadorNome,
        valorLiquido: autorizada.valorLiquido,
        nfseXml: resultado.nfseXml,
        ambiente,
        whatsappOwnerIdPreferencial: whatsappOwnerIdClinica,
      })
      : { enviado: false };

    // Se esta emissão substituiu uma NFS-e anterior, marca a substituída como cancelada
    if (dados.substituicao?.chaveSubstituida) {
      await db.nfsE.updateMany({
        where: { empresaId, chaveAcesso: dados.substituicao.chaveSubstituida },
        data: { status: 'cancelada' },
      }).catch(() => {});
    }

    // Registra histórico de entrega (e-mail / WhatsApp) para exibição no painel
    await registrarEntregaNfse({
      nfseId: autorizada.id,
      empresaId,
      emailEnviado: Boolean(emailEnviado?.enviado),
      whatsappEnviado: Boolean(whatsappTomadorEnviado?.enviado || whatsappEnviado?.enviado),
      whatsappDestino: whatsappTomadorEnviado?.enviado
        ? tomadorWhatsapp
        : (whatsappEnviado?.enviado ? whatsappEmissor : null),
    });

    return NextResponse.json({
      recuperada: resultado.recuperada,
      alertas: [...alertasEmissao(cfg, dados), ...resultado.alertas],
      aliquotaNaDps: exigeAliquotaNaDps(cfg, issRetido),
      emailEnviado,
      whatsappEnviado,
      whatsappTomadorEnviado,
      nota: {
        status: autorizada.status,
        numero: autorizada.numero,
        serie: autorizada.serie,
        ambiente,
        nDps: autorizada.nDps,
        idDps: autorizada.idDps,
        chaveAcesso: autorizada.chaveAcesso,
        dataEmissao: autorizada.dataEmissao,
        prestadorCnpj: autorizada.prestadorCnpj,
        prestadorRazaoSocial: autorizada.prestadorRazaoSocial,
        prestadorInscricaoMunicipal: autorizada.prestadorInscricaoMunicipal,
        valorIss: autorizada.valorIss,
        aliquotaIss: autorizada.aliquotaIss,
        valorBaseCalculo: autorizada.valorBaseCalculo,
        valorLiquido: autorizada.valorLiquido,
        ultimoErro: null,
      },
    });
  } catch (error) {
    if (error instanceof SefinIndisponivelError) {
      return NextResponse.json({
        error: `${error.message} Não foi possível confirmar a emissão. Transmita de novo: o sistema consulta o Sefin antes e não duplica a nota.`,
        incerto: true,
      }, { status: 503 });
    }
    if (error instanceof CertificadoInvalidoError || error instanceof CofreNaoConfiguradoError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    console.error('Erro em POST nfse/emitir:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao transmitir a nota.', incerto: true }, { status: 500 });
  }
}
