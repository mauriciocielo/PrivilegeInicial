import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import db from '../../../../../lib/prisma';
import { requireAuth } from '../../../../../lib/api-auth';
import { captureError } from '../../../../../lib/sentry-helper';
import { abrirCredencialEscritorio, ID_CERT_ESCRITORIO } from '../../../../../lib/nfse/servidor';
import {
  idsEmpresasDoEscritorio,
  obterEscritorioDaEmpresa,
  obterEscritorioDoUsuario,
  vincularEmpresaAoEscritorio,
} from '../../../../../lib/nfse/escritorios-terceiros';
import { apenasDigitos, cnpjValido } from '../../../../../lib/nfse/dps';
import { CertificadoInvalidoError, certificadoPertenceAoCnpj } from '../../../../../lib/nfse/assinatura';
import { CofreNaoConfiguradoError } from '../../../../../lib/nfse/cofre';
import { criarTransporteMtls, lerCaixaDfe, SefinIndisponivelError } from '../../../../../lib/nfse/sefin';
import {
  TIPO_EMPRESA_SO_EMISSOR, consultarCnpjPublico, escolherSerie, extrairDadosEmissor, formatarCnpj,
} from '../../../../../lib/nfse/emissor';

/**
 * Traz uma empresa pela procuração: confirma o vínculo no ADN e lê as notas já
 * emitidas para preencher o emissor. A leitura é sempre em produção, onde estão as
 * notas reais; o ambiente de emissão da empresa não muda. Sem procuração confirmada,
 * nada é criado.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const vinculoTerceiro = await obterEscritorioDoUsuario(auth.session.userId);
    const podeImportar = auth.session.role === 'administrador' || (vinculoTerceiro?.ativo && vinculoTerceiro.papel === 'admin_escritorio');
    if (!podeImportar) {
      return NextResponse.json({ error: 'Só um administrador pode adicionar emissores.' }, { status: 403 });
    }
    const escritorioId = vinculoTerceiro ? vinculoTerceiro.escritorioId : ID_CERT_ESCRITORIO;

    const body = await request.json().catch(() => ({}));
    const cnpj = apenasDigitos(typeof body?.cnpj === 'string' ? body.cnpj : '');
    if (!cnpjValido(cnpj)) return NextResponse.json({ error: 'CNPJ inválido.' }, { status: 422 });

    const aberta = await abrirCredencialEscritorio(escritorioId);
    if ('erro' in aberta) return NextResponse.json({ error: aberta.erro }, { status: 422 });

    const ehProprioCertificado = Boolean(aberta.credencial.cnpj && certificadoPertenceAoCnpj(aberta.credencial, cnpj));
    let caixa;
    try {
      caixa = await lerCaixaDfe(criarTransporteMtls('producao', aberta.credencial, 'adn'), cnpj);
    } catch (error) {
      if (!(error instanceof SefinIndisponivelError)) throw error;
      if (ehProprioCertificado) {
        caixa = { status: 'ativa' as const, mensagem: null, tipoConsulta: 'InscricaoCertificado', xmls: [], eventos: [], ultimoNsu: 0, parcial: false };
      } else {
        return NextResponse.json({ cnpj, status: 'indeterminada', mensagem: error.message });
      }
    }
    // Se o CNPJ é o próprio titular do certificado do contador, o acesso é garantido mesmo se o ADN devolver E999/caixa vazia.
    if (ehProprioCertificado && caixa.status !== 'ativa') {
      caixa = { ...caixa, status: 'ativa', mensagem: null, tipoConsulta: caixa.tipoConsulta || 'InscricaoCertificado' };
    }

    const todas = await db.empresa.findMany({ select: { id: true, cnpj: true, razaoSocial: true, nomeFantasia: true, tipo: true, nfseConfig: true } });
    const existente = todas.find(e => apenasDigitos(e.cnpj) === cnpj);

    // Impede que um contador terceiro vincule/assuma qualquer empresa que já pertença
    // à Privilege ('padrao') ou a outro escritório contábil terceiro (isolamento absoluto).
    if (existente && vinculoTerceiro) {
      const escAtual = await obterEscritorioDaEmpresa(existente.id);
      if (escAtual !== vinculoTerceiro.escritorioId) {
        return NextResponse.json(
          { error: 'Este CNPJ já está cadastrado sob outro escritório na plataforma. Somente o administrador pode transferir o vínculo.' },
          { status: 409 }
        );
      }
    }

    // Verifica limite de empresas do plano do contador terceiro (0 = ilimitado)
    if (!existente && vinculoTerceiro && vinculoTerceiro.limiteEmpresas > 0) {
      const atuais = await idsEmpresasDoEscritorio(vinculoTerceiro.escritorioId);
      if (atuais.length >= vinculoTerceiro.limiteEmpresas) {
        return NextResponse.json(
          { error: `Limite de ${vinculoTerceiro.limiteEmpresas} empresas do seu plano atingido.` },
          { status: 422 }
        );
      }
    }
    const verificacao = { procuracaoStatus: caixa.status, procuracaoMensagem: caixa.mensagem, procuracaoVerificadaEm: new Date() };

    if (caixa.status !== 'ativa') {
      if (existente) {
        await db.nfseConfig.upsert({ where: { empresaId: existente.id }, update: verificacao, create: { ...verificacao, empresaId: existente.id } });
      }
      return NextResponse.json({ cnpj, status: caixa.status, mensagem: caixa.mensagem });
    }

    const notas = extrairDadosEmissor(caixa.xmls, cnpj);
    // O cadastro público só entra para o que as notas não responderam.
    const publico = notas.razaoSocial && notas.codigoMunicipio && notas.opSimpNac ? null : await consultarCnpjPublico(cnpj);

    const razaoReal = notas.razaoSocial || publico?.razaoSocial || null;
    const fantasiaReal = notas.nomeFantasia || publico?.nomeFantasia || razaoReal || null;

    if (existente && razaoReal && /^Empresa\s+\d/.test(existente.razaoSocial || '')) {
      await db.empresa.update({
        where: { id: existente.id },
        data: {
          razaoSocial: razaoReal,
          nomeFantasia: fantasiaReal || razaoReal,
          ...(publico?.cidade ? { cidade: publico.cidade } : {}),
          ...(publico?.uf ? { uf: publico.uf } : {}),
          ...(publico?.cep ? { cep: publico.cep } : {}),
        },
      });
    }

    const empresaId = existente?.id ?? (await db.empresa.create({
      data: {
        razaoSocial: razaoReal || `Empresa ${formatarCnpj(cnpj)}`,
        nomeFantasia: fantasiaReal || '',
        cnpj: formatarCnpj(cnpj),
        responsavel: '',
        email: '',
        telefone: '',
        tipo: TIPO_EMPRESA_SO_EMISSOR,
        cidade: publico?.cidade,
        uf: publico?.uf,
        cep: publico?.cep,
      },
      select: { id: true },
    })).id;

    const config = existente?.nfseConfig;
    const jaImportado = !!config?.dadosImportadosEm;
    const servicoPrincipal = notas.servicos[0];
    const municipio = notas.codigoMunicipio || publico?.codigoMunicipio || null;
    const regime = notas.opSimpNac ?? publico?.opSimpNac ?? null;

    const dados: Prisma.NfseConfigUncheckedUpdateInput = {
      ...verificacao,
      dadosImportadosEm: new Date(),
      servicosConhecidos: notas.servicos as unknown as Prisma.InputJsonValue,
    };

    // A partir da primeira importação, o que a pessoa ajustou à mão é preservado:
    // só se preenche o que ainda está vazio.
    const vazio = <T,>(atual: T | null | undefined, novo: T | null) => (atual === null || atual === undefined || atual === '' ? novo ?? undefined : undefined);
    dados.codigoMunicipio = vazio(config?.codigoMunicipio, municipio);
    dados.inscricaoMunicipal = vazio(config?.inscricaoMunicipal, notas.inscricaoMunicipal);
    dados.cTribNacPadrao = vazio(config?.cTribNacPadrao, servicoPrincipal?.cTribNac ?? null);
    dados.cTribMunPadrao = vazio(config?.cTribMunPadrao, servicoPrincipal?.cTribMun ?? null);
    dados.cNbsPadrao = vazio(config?.cNbsPadrao, servicoPrincipal?.cNbs ?? null);
    dados.pTotTribSN = vazio(config?.pTotTribSN, notas.pTotTribSN);
    dados.tpRetPisCofins = vazio(config?.tpRetPisCofins, notas.tpRetPisCofins);

    if (!jaImportado) {
      // Campos com valor padrão no banco: "vazio" não existe, então só a primeira leitura os define.
      if (regime) dados.opSimpNac = regime;
      if (regime && regime !== 3) dados.regApTribSN = null;
      else if (notas.regApTribSN) dados.regApTribSN = notas.regApTribSN;
      if (notas.regEspTrib !== null) dados.regEspTrib = notas.regEspTrib;
      if (notas.piscofinsCst === '00' || notas.piscofinsCst === '08') dados.piscofinsCst = notas.piscofinsCst;
      dados.serie = escolherSerie(notas.seriesUsadas);
    }

    await db.nfseConfig.upsert({
      where: { empresaId },
      update: dados,
      create: { ...(dados as Prisma.NfseConfigUncheckedCreateInput), empresaId },
    });

    if (vinculoTerceiro) {
      await vincularEmpresaAoEscritorio(empresaId, vinculoTerceiro.escritorioId);
    }

    return NextResponse.json({
      cnpj,
      status: 'ativa',
      empresaId,
      tipoConsulta: caixa.tipoConsulta,
      notasEmitidas: notas.notasEmitidas,
      servicos: notas.servicos.length,
      parcial: caixa.parcial,
      usouCadastroPublico: !!publico,
      faltaMunicipio: !(config?.codigoMunicipio || municipio),
    });
  } catch (error) {
    if (error instanceof CertificadoInvalidoError || error instanceof CofreNaoConfiguradoError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    console.error('Erro em POST nfse/emissores/importar:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao importar a empresa.' }, { status: 500 });
  }
}
