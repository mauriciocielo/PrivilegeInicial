import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import db from '../../../../../lib/prisma';
import { requireAuth } from '../../../../../lib/api-auth';
import { captureError } from '../../../../../lib/sentry-helper';
import {
  idsEmpresasDoEscritorio,
  obterEscritorioDaEmpresa,
  obterEscritorioDoUsuario,
  vincularEmpresaAoEscritorio,
} from '../../../../../lib/nfse/escritorios-terceiros';
import { apenasDigitos, cnpjValido } from '../../../../../lib/nfse/dps';
import { CertificadoInvalidoError, lerCertificadoA1 } from '../../../../../lib/nfse/assinatura';
import { CofreNaoConfiguradoError, cifrar } from '../../../../../lib/nfse/cofre';
import { criarTransporteMtls, lerCaixaDfe } from '../../../../../lib/nfse/sefin';
import {
  TIPO_EMPRESA_SO_EMISSOR,
  consultarCnpjPublico,
  escolherSerie,
  extrairDadosEmissor,
  formatarCnpj,
} from '../../../../../lib/nfse/emissor';

const TAMANHO_MAX_PFX = 2 * 1024 * 1024; // 2 MB

/**
 * POST /api/nfse/emissores/importar-certificado
 * Importação rápida em lote: o contador envia o arquivo .pfx/.p12 + senha de um cliente
 * sem precisar cadastrar a empresa antes. O sistema lê o CNPJ e titular do certificado,
 * consulta dados cadastrais na Receita Federal, cria/atualiza a empresa automaticamente,
 * salva o certificado cifrado no cofre (AES-256-GCM) e vincula ao escritório do contador.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const vinculoTerceiro = await obterEscritorioDoUsuario(auth.session.userId);
    const podeImportar =
      auth.session.role === 'administrador' ||
      (vinculoTerceiro?.ativo && vinculoTerceiro.papel === 'admin_escritorio');
    if (!podeImportar) {
      return NextResponse.json(
        { error: 'Só um administrador do escritório pode importar certificados em lote.' },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const pfxBase64 = typeof body?.pfxBase64 === 'string' ? body.pfxBase64 : '';
    const senha = typeof body?.senha === 'string' ? body.senha : '';
    const nomeArquivo =
      typeof body?.nomeArquivo === 'string' && body.nomeArquivo.trim()
        ? body.nomeArquivo.trim().slice(0, 150)
        : 'certificado.pfx';

    if (!pfxBase64) {
      return NextResponse.json({ error: 'Arquivo .pfx/.p12 ausente.' }, { status: 422 });
    }

    const pfx = Buffer.from(pfxBase64, 'base64');
    if (pfx.length === 0 || pfx.length > TAMANHO_MAX_PFX) {
      return NextResponse.json({ error: 'Arquivo de certificado inválido ou maior que 2 MB.' }, { status: 422 });
    }

    const credencial = lerCertificadoA1(pfx, senha);
    if (credencial.validoAte.getTime() < Date.now()) {
      return NextResponse.json(
        { error: `Certificado vencido em ${credencial.validoAte.toLocaleDateString('pt-BR')}.` },
        { status: 422 }
      );
    }

    const cnpj = apenasDigitos(credencial.cnpj || '');
    if (!cnpjValido(cnpj)) {
      return NextResponse.json(
        { error: 'Este certificado não possui um CNPJ válido (envie um e-CNPJ A1 de empresa).' },
        { status: 422 }
      );
    }

    const todas = await db.empresa.findMany({
      select: { id: true, cnpj: true, razaoSocial: true, nomeFantasia: true, tipo: true, nfseConfig: true },
    });
    const existente = todas.find((e) => apenasDigitos(e.cnpj) === cnpj);

    // Isolamento multi-tenant entre escritórios parceiros
    if (existente && vinculoTerceiro) {
      const escAtual = await obterEscritorioDaEmpresa(existente.id);
      if (escAtual !== vinculoTerceiro.escritorioId) {
        return NextResponse.json(
          { error: `O CNPJ ${formatarCnpj(cnpj)} já está vinculado a outro escritório na plataforma.` },
          { status: 409 }
        );
      }
    }

    // Limite do plano do contador terceiro (0 = ilimitado)
    if (!existente && vinculoTerceiro && vinculoTerceiro.limiteEmpresas > 0) {
      const atuais = await idsEmpresasDoEscritorio(vinculoTerceiro.escritorioId);
      if (atuais.length >= vinculoTerceiro.limiteEmpresas) {
        return NextResponse.json(
          { error: `Limite de ${vinculoTerceiro.limiteEmpresas} empresas do seu plano atingido.` },
          { status: 422 }
        );
      }
    }

    // Busca dados cadastrais oficiais na Receita Federal + leitura opcional de notas no ADN
    const [publico, notasAdn] = await Promise.all([
      consultarCnpjPublico(cnpj).catch(() => null),
      lerCaixaDfe(criarTransporteMtls('producao', credencial, 'adn'), cnpj)
        .then((caixa) => (caixa.status === 'ativa' && caixa.xmls.length > 0 ? extrairDadosEmissor(caixa.xmls, cnpj) : null))
        .catch(() => null),
    ]);

    const titularLimpo = credencial.titular.replace(/:\d{11,14}\s*$/, '').trim();
    const razaoReal = notasAdn?.razaoSocial || publico?.razaoSocial || titularLimpo || `Empresa ${formatarCnpj(cnpj)}`;
    const fantasiaReal = notasAdn?.nomeFantasia || publico?.nomeFantasia || razaoReal;

    let empresaId: string;
    let criada = false;

    if (existente) {
      empresaId = existente.id;
      if (razaoReal && /^Empresa\s+\d/.test(existente.razaoSocial || '')) {
        await db.empresa.update({
          where: { id: existente.id },
          data: {
            razaoSocial: razaoReal,
            nomeFantasia: fantasiaReal,
            ...(publico?.cidade ? { cidade: publico.cidade } : {}),
            ...(publico?.uf ? { uf: publico.uf } : {}),
            ...(publico?.cep ? { cep: publico.cep } : {}),
          },
        });
      }
    } else {
      criada = true;
      const nova = await db.empresa.create({
        data: {
          razaoSocial: razaoReal,
          nomeFantasia: fantasiaReal,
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
      });
      empresaId = nova.id;
    }

    // Cifra o .pfx e a senha no cofre isolado por empresaId
    const certPfxCifrado = cifrar(pfx, empresaId);
    const certSenhaCifrada = cifrar(Buffer.from(senha, 'utf8'), empresaId);

    const config = existente?.nfseConfig;
    const jaImportado = !!config?.dadosImportadosEm;
    const servicoPrincipal = notasAdn?.servicos?.[0];
    const municipio = notasAdn?.codigoMunicipio || publico?.codigoMunicipio || null;
    const regime = notasAdn?.opSimpNac ?? publico?.opSimpNac ?? null;
    const vazio = <T,>(atual: T | null | undefined, novo: T | null | undefined) =>
      atual === null || atual === undefined || atual === '' ? (novo ?? undefined) : undefined;

    const dadosConfig: Prisma.NfseConfigUncheckedUpdateInput = {
      usarProcuracao: false,
      certPfxCifrado,
      certSenhaCifrada,
      certNomeArquivo: nomeArquivo,
      certTitular: credencial.titular,
      certCnpj: cnpj,
      certValidoAte: credencial.validoAte,
      dadosImportadosEm: new Date(),
      ...(notasAdn?.servicos?.length
        ? { servicosConhecidos: notasAdn.servicos as unknown as Prisma.InputJsonValue }
        : {}),
      codigoMunicipio: vazio(config?.codigoMunicipio, municipio),
      inscricaoMunicipal: vazio(config?.inscricaoMunicipal, notasAdn?.inscricaoMunicipal),
      cTribNacPadrao: vazio(config?.cTribNacPadrao, servicoPrincipal?.cTribNac),
      cTribMunPadrao: vazio(config?.cTribMunPadrao, servicoPrincipal?.cTribMun),
      cNbsPadrao: vazio(config?.cNbsPadrao, servicoPrincipal?.cNbs),
      pTotTribSN: vazio(config?.pTotTribSN, notasAdn?.pTotTribSN),
      tpRetPisCofins: vazio(config?.tpRetPisCofins, notasAdn?.tpRetPisCofins),
    };

    if (!jaImportado) {
      if (regime) dadosConfig.opSimpNac = regime;
      if (regime && regime !== 3) dadosConfig.regApTribSN = null;
      else if (notasAdn?.regApTribSN) dadosConfig.regApTribSN = notasAdn.regApTribSN;
      if (notasAdn?.regEspTrib !== null && notasAdn?.regEspTrib !== undefined) {
        dadosConfig.regEspTrib = notasAdn.regEspTrib;
      }
      if (notasAdn?.piscofinsCst === '00' || notasAdn?.piscofinsCst === '08') {
        dadosConfig.piscofinsCst = notasAdn.piscofinsCst;
      }
      if (notasAdn?.seriesUsadas?.length) {
        dadosConfig.serie = escolherSerie(notasAdn.seriesUsadas);
      }
    }

    await db.nfseConfig.upsert({
      where: { empresaId },
      update: dadosConfig,
      create: { ...(dadosConfig as Prisma.NfseConfigUncheckedCreateInput), empresaId },
    });

    // Já deixa pronto também no monitor de NF-e Destinadas com o certificado próprio
    await db.nfeDistribuicao.upsert({
      where: { empresaId },
      update: { certOrigem: 'propria', proximaConsultaEm: null },
      create: { empresaId, ativo: true, certOrigem: 'propria' },
    });

    if (vinculoTerceiro) {
      await vincularEmpresaAoEscritorio(empresaId, vinculoTerceiro.escritorioId);
    }

    return NextResponse.json({
      ok: true,
      criada,
      empresaId,
      cnpj: formatarCnpj(cnpj),
      razaoSocial: razaoReal,
      titular: credencial.titular,
      validoAte: credencial.validoAte.toISOString(),
      codigoMunicipio: config?.codigoMunicipio || municipio || null,
      notasLidas: notasAdn?.notasEmitidas || 0,
      servicos: notasAdn?.servicos?.length || 0,
    });
  } catch (error) {
    if (error instanceof CertificadoInvalidoError || error instanceof CofreNaoConfiguradoError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    console.error('Erro em POST /api/nfse/emissores/importar-certificado:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao importar o certificado.' }, { status: 500 });
  }
}
