import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { ensureFinancasPessoaisTables } from '../../../../lib/financas-pessoais';
import { resolverChavesModuloWeb } from '../../../../lib/leo-compartilhamento';
import {
  ETAPAS_PADRAO_PECUARIA_LEITE,
  cadastrarAnimalRebanho,
  calcularTotalOrcamentoAgro,
  carregarDadosAgro,
  consultarClimaPulverizacaoFazenda,
  criarEtapasPadraoParaSafra,
  darBaixaAnimalRebanho,
  ehAtividadeLeite,
  ensureFinancasAgroTables,
  gerarArquivoLcdprTxt,
  gerarCsvLcdprAgro,
  gerarCsvRebanhoAgro,
  gerarDossieZipContadorAgro,
  inferirCategoriaELcdprAgro,
  lerExtratoLaticinioPorImagem,
  moverArrendamentoParaCarneLeao,
  normalizarItensOrcamentoAgro,
  parseXmlNfeAgro,
  registrarCreditoRural,
  registrarEventoRebanho,
  registrarLancamentoAgroELancamentoPf,
  registrarPassoPlantio,
  registrarPesagemAnimal,
  registrarPrenhezAnimal,
  registrarProducaoLeite,
} from '../../../../lib/financas-pessoais-agro';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasAgroTables()]);
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'agro');
    const url = new URL(request.url);
    const acao = String(url.searchParams.get('acao') || '').trim();
    const anoFiscal = String(url.searchParams.get('ano') || new Date().getFullYear()).slice(0, 4);

    if (acao === 'foto_diario') {
      const id = String(url.searchParams.get('id') || '').trim();
      if (!id) return NextResponse.json({ error: 'ID inválido.' }, { status: 400 });
      const rows = await db.$queryRawUnsafe<Array<{ foto_data: string | null; foto_nome: string | null }>>(
        `SELECT foto_data, foto_nome FROM financas_pessoais_agro_diario WHERE id = $1 AND owner_key = ANY($2) LIMIT 1`,
        id,
        allKeys
      );
      if (!rows[0]?.foto_data) return NextResponse.json({ error: 'Foto não encontrada.' }, { status: 404 });
      return NextResponse.json({ ok: true, fotoData: rows[0].foto_data, fotoNome: rows[0].foto_nome || 'campo.jpg' });
    }

    if (acao === 'clima_pulverizacao') {
      const dados = await carregarDadosAgro(allKeys, anoFiscal);
      const prop = dados.propriedades[0];
      const municipio = String(url.searchParams.get('municipio') || prop?.municipio || 'Francisco Beltrao').trim();
      const uf = String(url.searchParams.get('uf') || prop?.uf || 'PR').trim();
      const clima = await consultarClimaPulverizacaoFazenda({ municipio, uf });
      return NextResponse.json({ ok: true, clima });
    }

    if (acao === 'exportar_rebanho_csv') {
      const dados = await carregarDadosAgro(allKeys, anoFiscal);
      const csv = gerarCsvRebanhoAgro(dados.animais);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="Inventario_Rebanho_${anoFiscal}.csv"`,
        },
      });
    }

    if (acao === 'exportar_dossie_zip') {
      const dossie = await gerarDossieZipContadorAgro({ allKeys, anoFiscal });
      return new NextResponse(new Uint8Array(dossie.buffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': `attachment; filename="${dossie.nomeArquivo}"`,
        },
      });
    }

    if (acao === 'exportar_lcdpr_txt') {
      const dados = await carregarDadosAgro(allKeys, anoFiscal);
      const lcdprTxt = gerarArquivoLcdprTxt({
        configFiscal: dados.configFiscal,
        propriedades: dados.propriedades,
        contasBancarias: dados.contasBancarias,
        lancamentos: dados.lancamentos,
        anoFiscal,
      });
      return new NextResponse(lcdprTxt.conteudoTxt, {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="${lcdprTxt.nomeArquivo}"`,
        },
      });
    }

    if (acao === 'exportar_lcdpr') {
      const dados = await carregarDadosAgro(allKeys, anoFiscal);
      const csv = gerarCsvLcdprAgro({
        lancamentos: dados.lancamentos,
        safras: dados.safras,
        propriedades: dados.propriedades,
        anoFiscal,
      });

      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="LCDPR_Agro_${anoFiscal}.csv"`,
        },
      });
    }

    const dados = await carregarDadosAgro(allKeys, anoFiscal);
    return NextResponse.json({ ok: true, ...dados });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/agro:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar módulo Agro & LCDPR.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasAgroTables()]);
    const { primaryKey, allKeys, phone } = await resolverChavesModuloWeb(auth.session.userId, 'agro');
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'criar_propriedade') {
      const nome = String(body?.nome || '').trim().slice(0, 100);
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome da fazenda ou propriedade.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      const participacaoPct = Math.min(100, Math.max(1, Number(body?.participacaoPct ?? 100) || 100));
      const tipoContrato = ['propria', 'parceria', 'arrendamento', 'comodato'].includes(String(body?.tipoContrato))
        ? String(body.tipoContrato)
        : 'propria';
      const regimeFunrural = ['pf_comercializacao_1_5', 'folha_pagamento', 'exportacao_imune'].includes(
        String(body?.regimeFunrural)
      )
        ? String(body.regimeFunrural)
        : 'pf_comercializacao_1_5';
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_propriedades
          (id, owner_key, user_id, nome, municipio, uf, area_total_ha, inscricao_estadual, nirf_cib, tipo_exploracao, participacao_pct, tipo_contrato, regime_funrural, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        nome,
        String(body?.municipio || '').trim().slice(0, 60),
        String(body?.uf || 'PR').trim().toUpperCase().slice(0, 2),
        Math.max(0, Number(body?.areaTotalHa || 0)),
        String(body?.inscricaoEstadual || '').trim().slice(0, 30),
        String(body?.nirfCib || '').trim().slice(0, 30),
        String(body?.tipoExploracao || 'agricultura').trim().slice(0, 30),
        participacaoPct,
        tipoContrato,
        regimeFunrural
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'criar_safra') {
      const nome = String(body?.nome || '').trim().slice(0, 90);
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome da safra ou lote (ex.: Soja 2026/27).' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_safras
          (id, owner_key, user_id, propriedade_id, nome, cultura_ou_atividade, talhao_ou_lote, area_ha, orcamento_custeio, meta_produtividade_sacas_ha, status, data_inicio, previsao_colheita, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ativa', $11, $12, NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.propriedadeId || '').trim(),
        nome,
        String(body?.culturaOuAtividade || 'Soja').trim().slice(0, 60),
        String(body?.talhaoOuLote || '').trim().slice(0, 60),
        Math.max(0, Number(body?.areaHa || 0)),
        Math.max(0, Number(body?.orcamentoCusteio || 0)),
        Math.max(0, Number(body?.metaProdutividadeSacasHa || 0)),
        String(body?.dataInicio || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(body?.previsaoColheita || '').slice(0, 10)
      );
      if (body?.criarEtapasPadrao !== false) {
        await criarEtapasPadraoParaSafra({
          ownerKey: primaryKey,
          safraId: id,
          culturaOuAtividade: String(body?.culturaOuAtividade || 'Soja').trim().slice(0, 60),
        });
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'gerar_etapas_plantio') {
      const safraId = String(body?.safraId || '').trim();
      if (!safraId) return NextResponse.json({ error: 'Informe a safra.' }, { status: 400 });
      const criadas = await criarEtapasPadraoParaSafra({
        ownerKey: primaryKey,
        safraId,
        nomes: body?.tipoCiclo === 'pecuaria_leite' ? [...ETAPAS_PADRAO_PECUARIA_LEITE] : undefined,
      });
      return NextResponse.json({ ok: true, criadas });
    }

    if (acao === 'registrar_leite') {
      const tipoRegistro = ['ordenha', 'entrega', 'qualidade'].includes(String(body?.tipoRegistro))
        ? (String(body.tipoRegistro) as 'ordenha' | 'entrega' | 'qualidade')
        : 'ordenha';
      const litros = Math.max(0, Number(body?.litros || 0));
      const ccs = Math.max(0, Math.trunc(Number(body?.ccs || 0)));
      const cbt = Math.max(0, Math.trunc(Number(body?.cbt || 0)));
      if (tipoRegistro !== 'qualidade' && litros <= 0) {
        return NextResponse.json({ error: 'Informe o volume em litros.' }, { status: 400 });
      }
      if (tipoRegistro === 'qualidade' && ccs <= 0 && cbt <= 0) {
        return NextResponse.json({ error: 'Informe CCS e/ou CBT da análise do leite.' }, { status: 400 });
      }
      const res = await registrarProducaoLeite({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        propriedadeId: String(body?.propriedadeId || '').trim(),
        safraId: String(body?.safraId || '').trim(),
        safraNome: String(body?.safraNome || 'Produção de Leite').trim(),
        data: String(body?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        periodo: ['dia', 'manha', 'tarde', 'fechamento'].includes(String(body?.periodo))
          ? (String(body.periodo) as 'dia' | 'manha' | 'tarde' | 'fechamento')
          : 'dia',
        tipoRegistro,
        litros,
        vacasLactacao: Math.max(0, Math.trunc(Number(body?.vacasLactacao || 0))),
        precoLitro: Math.max(0, Number(body?.precoLitro || 0)),
        valorVenda: Math.max(0, Number(body?.valorVenda || 0)),
        laticinio: String(body?.laticinio || '').trim(),
        ccs,
        cbt,
        gorduraPct: Math.max(0, Number(body?.gorduraPct || 0)),
        proteinaPct: Math.max(0, Number(body?.proteinaPct || 0)),
        observacao: String(body?.observacao || '').trim(),
        origem: 'painel_leite',
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'registrar_passo_plantio') {
      const safraId = String(body?.safraId || '').trim();
      const descricao = String(body?.descricao || '').trim().slice(0, 260);
      if (!safraId || !descricao) {
        return NextResponse.json({ error: 'Informe a safra e o relato/observação do campo.' }, { status: 400 });
      }
      const res = await registrarPassoPlantio({
        ownerKey: primaryKey,
        allKeys,
        userId: auth.session.userId,
        safraId,
        etapaId: body?.etapaId ? String(body.etapaId) : undefined,
        etapaSugerida: body?.etapaSugerida ? String(body.etapaSugerida) : undefined,
        novoStatus: ['pendente', 'em_andamento', 'concluida'].includes(String(body?.novoStatus))
          ? (String(body.novoStatus) as 'pendente' | 'em_andamento' | 'concluida')
          : undefined,
        progressoPct: body?.progressoPct !== undefined && body?.progressoPct !== '' ? Number(body.progressoPct) : undefined,
        data: String(body?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        descricao,
        areaAplicadaHa: Number(body?.areaAplicadaHa || 0),
        produtoOuCultivar: String(body?.produtoOuCultivar || '').trim(),
        fotoData: typeof body?.fotoData === 'string' ? body.fotoData : null,
        fotoNome: typeof body?.fotoNome === 'string' ? body.fotoNome : null,
        origem: 'painel_plantio',
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'lancar_agro') {
      const tipo = body?.tipo === 'receita' ? 'receita' : 'despesa';
      const descricao = String(body?.descricao || '').trim().slice(0, 140);
      const valorTotal = Math.max(0, Number(body?.valorTotal || 0));
      if (!descricao || valorTotal <= 0) {
        return NextResponse.json({ error: 'Informe descrição e valor maior que zero.' }, { status: 400 });
      }
      const inferido = inferirCategoriaELcdprAgro(descricao, tipo);
      const safraId = String(body?.safraId || '').trim();
      let safraNome = '';
      if (safraId) {
        const sRows = await db.$queryRawUnsafe<Array<{ nome: string }>>(
          `SELECT nome FROM financas_pessoais_agro_safras WHERE id = $1 AND owner_key = ANY($2) LIMIT 1`,
          safraId,
          allKeys
        );
        safraNome = sRows[0]?.nome || '';
      }

      const res = await registrarLancamentoAgroELancamentoPf({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        propriedadeId: String(body?.propriedadeId || '').trim(),
        safraId,
        safraNome,
        tipo,
        categoria: String(body?.categoria || inferido.categoria).trim(),
        classificacaoLcdpr: String(body?.classificacaoLcdpr || inferido.classificacaoLcdpr).trim(),
        tipoDocFiscal: String(body?.tipoDocFiscal || 'NF-e').trim().slice(0, 30),
        numeroDoc: String(body?.numeroDoc || '').trim().slice(0, 30),
        cpfCnpjContraparte: String(body?.cpfCnpjContraparte || '').trim().slice(0, 20),
        quantidade: Math.max(0, Number(body?.quantidade || 0)),
        unidade: String(body?.unidade || '').trim().slice(0, 15),
        valorUnitario: Math.max(0, Number(body?.valorUnitario || 0)),
        valorTotal,
        data: String(body?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        descricao,
        formaPagamento: String(body?.formaPagamento || 'PIX').trim(),
        status: body?.status === 'pendente' ? 'pendente' : 'pago',
        dedutivelLcdpr: body?.dedutivelLcdpr !== false,
        contaBancariaId: String(body?.contaBancariaId || '').trim(),
        modalidadeVenda: (['pj_subrogacao', 'pf_direto', 'exportacao'].includes(String(body?.modalidadeVenda))
          ? String(body.modalidadeVenda)
          : 'pj_subrogacao') as 'pj_subrogacao' | 'pf_direto' | 'exportacao',
        chaveNfe: String(body?.chaveNfe || '').replace(/\D/g, '').slice(0, 44),
        origem: 'painel_agro',
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'movimentar_estoque') {
      const nomeItem = String(body?.nomeItem || '').trim().slice(0, 80);
      const quantidade = Number(body?.quantidade || 0);
      const operacao = body?.operacao === 'saida' ? 'saida' : 'entrada';
      if (!nomeItem || quantidade <= 0) {
        return NextResponse.json({ error: 'Informe item e quantidade.' }, { status: 400 });
      }
      const existingId = String(body?.estoqueId || '').trim();
      if (existingId) {
        const rows = await db.$queryRawUnsafe<Array<{ id: string; quantidade_atual: number }>>(
          `SELECT id, quantidade_atual FROM financas_pessoais_agro_estoque WHERE id = $1 AND owner_key = ANY($2) LIMIT 1`,
          existingId,
          allKeys
        );
        if (!rows[0]) return NextResponse.json({ error: 'Item de estoque não encontrado.' }, { status: 404 });
        const novaQtd = Math.max(
          0,
          Math.round((Number(rows[0].quantidade_atual || 0) + (operacao === 'saida' ? -quantidade : quantidade)) * 100) / 100
        );
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_agro_estoque SET quantidade_atual = $2, updated_at = NOW() WHERE id = $1`,
          existingId,
          novaQtd
        );
        return NextResponse.json({ ok: true, id: existingId, quantidadeAtual: novaQtd });
      }

      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_estoque
          (id, owner_key, user_id, propriedade_id, nome_item, grupo, unidade, quantidade_atual, custo_medio_unitario, estoque_minimo, updated_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.propriedadeId || '').trim(),
        nomeItem,
        ['insumo', 'grao', 'pecuaria'].includes(String(body?.grupo)) ? String(body.grupo) : 'insumo',
        String(body?.unidade || 'sc').trim().slice(0, 15),
        operacao === 'saida' ? 0 : quantidade,
        Math.max(0, Number(body?.custoMedioUnitario || 0)),
        Math.max(0, Number(body?.estoqueMinimo || 0))
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'criar_barter') {
      const contraparte = String(body?.contraparte || '').trim().slice(0, 80);
      const produtoRecebido = String(body?.produtoRecebido || '').trim().slice(0, 120);
      const sacasComprometidas = Math.max(0, Number(body?.sacasComprometidas || 0));
      if (!contraparte || !produtoRecebido || sacasComprometidas <= 0) {
        return NextResponse.json({ error: 'Informe contraparte, insumo/produto e sacas comprometidas.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_barter
          (id, owner_key, user_id, safra_id, contraparte, produto_recebido, valor_referencia_insumo, commodity_entrega, sacas_comprometidas, sacas_entregues, preco_referencia_saca, data_vencimento, status, observacoes, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10, $11, 'aberto', $12, NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.safraId || '').trim(),
        contraparte,
        produtoRecebido,
        Math.max(0, Number(body?.valorReferenciaInsumo || 0)),
        String(body?.commodityEntrega || 'Soja').trim().slice(0, 30),
        sacasComprometidas,
        Math.max(0, Number(body?.precoReferenciaSaca || 0)),
        String(body?.dataVencimento || '').slice(0, 10),
        String(body?.observacoes || '').trim().slice(0, 250)
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'registrar_entrega_barter') {
      const id = String(body?.barterId || '').trim();
      const sacasEntreguesAdd = Math.max(0, Number(body?.sacasEntregues || 0));
      if (!id || sacasEntreguesAdd <= 0) {
        return NextResponse.json({ error: 'Informe contrato e quantidade de sacas entregues.' }, { status: 400 });
      }
      const rows = await db.$queryRawUnsafe<Array<{ id: string; sacas_comprometidas: number; sacas_entregues: number }>>(
        `SELECT id, sacas_comprometidas, sacas_entregues FROM financas_pessoais_agro_barter WHERE id = $1 AND owner_key = ANY($2) LIMIT 1`,
        id,
        allKeys
      );
      if (!rows[0]) return NextResponse.json({ error: 'Contrato barter não encontrado.' }, { status: 404 });
      const novoTotal = Math.round((Number(rows[0].sacas_entregues || 0) + sacasEntreguesAdd) * 100) / 100;
      const novoStatus = novoTotal >= Number(rows[0].sacas_comprometidas || 0) ? 'quitado' : 'parcial';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_barter SET sacas_entregues = $2, status = $3 WHERE id = $1`,
        id,
        novoTotal,
        novoStatus
      );
      return NextResponse.json({ ok: true, sacasEntregues: novoTotal, status: novoStatus });
    }

    if (acao === 'importar_xml_nfe') {
      const xmlText = String(body?.xmlText || '').trim();
      const nfe = parseXmlNfeAgro(xmlText);
      if (!nfe || !nfe.valido || nfe.valorTotal <= 0) {
        return NextResponse.json({ error: 'XML NF-e/NFP-e inválido ou sem valor total.' }, { status: 400 });
      }
      const tipo = body?.tipo === 'receita' || body?.tipo === 'despesa' ? body.tipo : nfe.tipoSugerido;
      const inf = inferirCategoriaELcdprAgro(`${nfe.itensResumo} ${nfe.nomeEmitente}`, tipo);
      const safraId = String(body?.safraId || '').trim();
      const res = await registrarLancamentoAgroELancamentoPf({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        propriedadeId: String(body?.propriedadeId || '').trim(),
        safraId,
        tipo,
        categoria: inf.categoria,
        classificacaoLcdpr: inf.classificacaoLcdpr,
        tipoDocFiscal: 'NF-e XML',
        numeroDoc: nfe.numeroDoc,
        cpfCnpjContraparte: nfe.cpfCnpjContraparte,
        chaveNfe: nfe.chaveNfe,
        contaBancariaId: String(body?.contaBancariaId || '').trim(),
        quantidade: nfe.quantidade,
        unidade: nfe.unidade,
        valorUnitario: nfe.quantidade > 0 ? Math.round((nfe.valorTotal / nfe.quantidade) * 100) / 100 : 0,
        valorTotal: nfe.valorTotal,
        data: nfe.dataEmissao,
        descricao: `${nfe.itensResumo}${nfe.nomeEmitente ? ` · ${nfe.nomeEmitente}` : ''}`.slice(0, 140),
        status: 'pago',
        dedutivelLcdpr: inf.dedutivelLcdpr,
        origem: 'xml_nfe_agro',
      });
      return NextResponse.json({ ok: true, ...res, nfe });
    }

    if (acao === 'criar_conta_bancaria') {
      const bancoNome = String(body?.bancoNome || '').trim().slice(0, 60);
      const numeroConta = String(body?.numeroConta || '').trim().slice(0, 30);
      if (!bancoNome || !numeroConta) {
        return NextResponse.json({ error: 'Informe nome do banco e número da conta rural.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_contas
          (id, owner_key, user_id, propriedade_id, banco_codigo, banco_nome, agencia, numero_conta, tipo_conta, titular_cpf_cnpj, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.propriedadeId || '').trim(),
        String(body?.bancoCodigo || '001').trim().slice(0, 6),
        bancoNome,
        String(body?.agencia || '').trim().slice(0, 12),
        numeroConta,
        ['corrente', 'poupanca', 'rural'].includes(String(body?.tipoConta)) ? String(body.tipoConta) : 'rural',
        String(body?.titularCpfCnpj || '').replace(/\D/g, '').slice(0, 14)
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'salvar_config_fiscal') {
      const cpfDeclarante = String(body?.cpfDeclarante || '').replace(/\D/g, '').slice(0, 11);
      const nomeDeclarante = String(body?.nomeDeclarante || '').trim().slice(0, 80);
      const prejuizoAcumuladoAnterior = Math.max(0, Number(body?.prejuizoAcumuladoAnterior || 0));
      const regimeFunruralPadrao = ['pf_comercializacao_1_5', 'folha_pagamento', 'exportacao_imune'].includes(
        String(body?.regimeFunruralPadrao)
      )
        ? String(body.regimeFunruralPadrao)
        : 'pf_comercializacao_1_5';
      const emailContador = String(body?.emailContador || '').trim().slice(0, 100);
      const whatsappContador = String(body?.whatsappContador || '').replace(/\D/g, '').slice(0, 20);
      const envioMensalAutomatico = Boolean(body?.envioMensalAutomatico);
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_config
          (owner_key, user_id, cpf_declarante, nome_declarante, prejuizo_acumulado_anterior, regime_funrural_padrao, email_contador, whatsapp_contador, envio_mensal_automatico, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
         ON CONFLICT (owner_key) DO UPDATE SET
           cpf_declarante = EXCLUDED.cpf_declarante,
           nome_declarante = EXCLUDED.nome_declarante,
           prejuizo_acumulado_anterior = EXCLUDED.prejuizo_acumulado_anterior,
           regime_funrural_padrao = EXCLUDED.regime_funrural_padrao,
           email_contador = EXCLUDED.email_contador,
           whatsapp_contador = EXCLUDED.whatsapp_contador,
           envio_mensal_automatico = EXCLUDED.envio_mensal_automatico,
           updated_at = NOW()`,
        primaryKey,
        auth.session.userId,
        cpfDeclarante,
        nomeDeclarante,
        prejuizoAcumuladoAnterior,
        regimeFunruralPadrao,
        emailContador,
        whatsappContador,
        envioMensalAutomatico
      );
      return NextResponse.json({ ok: true });
    }

    if (acao === 'registrar_evento_rebanho') {
      const identificacaoAnimal = String(body?.identificacaoAnimal || '').trim().slice(0, 80);
      if (!identificacaoAnimal) {
        return NextResponse.json({ error: 'Informe a identificação do animal ou lote.' }, { status: 400 });
      }
      const res = await registrarEventoRebanho({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        propriedadeId: String(body?.propriedadeId || '').trim(),
        safraId: String(body?.safraId || '').trim(),
        identificacaoAnimal,
        tipoEvento: ['antibiotico_carencia', 'secagem', 'iatf_cio', 'parto_previsto', 'vacinacao', 'gta_movimentacao'].includes(
          String(body?.tipoEvento)
        )
          ? (String(body.tipoEvento) as any)
          : 'antibiotico_carencia',
        dataEvento: String(body?.dataEvento || '').slice(0, 10) || undefined,
        diasCarencia: Math.max(0, Math.trunc(Number(body?.diasCarencia || 0))),
        dataLiberacao: String(body?.dataLiberacao || '').slice(0, 10) || undefined,
        numeroGta: String(body?.numeroGta || '').trim().slice(0, 30),
        observacao: String(body?.observacao || '').trim(),
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'mover_arrendamento_carne_leao') {
      const res = await moverArrendamentoParaCarneLeao(allKeys);
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'ler_extrato_laticinio_imagem') {
      const mediaUrl = String(body?.mediaUrl || '').trim();
      if (!mediaUrl.startsWith('data:image/')) {
        return NextResponse.json({ error: 'Envie uma imagem válida (JPG/PNG) do extrato do laticínio.' }, { status: 400 });
      }
      const extrato = await lerExtratoLaticinioPorImagem(mediaUrl);
      if (!extrato || !extrato.ehExtratoLaticinio || extrato.litrosTotais <= 0) {
        return NextResponse.json(
          { error: 'Não foi possível identificar volume/dados do leite nesta imagem.' },
          { status: 422 }
        );
      }
      const dados = await carregarDadosAgro(allKeys);
      const loteLeite =
        dados.safras.find((s) => ehAtividadeLeite(s.culturaOuAtividade)) || dados.safras[0] || null;
      await registrarProducaoLeite({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        propriedadeId: String(body?.propriedadeId || loteLeite?.propriedadeId || dados.propriedades[0]?.id || ''),
        safraId: String(body?.safraId || loteLeite?.id || ''),
        safraNome: loteLeite?.nome || 'Produção de Leite',
        data: extrato.dataEntrega,
        tipoRegistro: 'entrega',
        litros: extrato.litrosTotais,
        precoLitro: extrato.precoMedioLitro,
        valorVenda:
          extrato.valorBruto || Math.round(extrato.litrosTotais * extrato.precoMedioLitro * 100) / 100,
        laticinio: extrato.laticinio || 'Laticínio',
        ccs: extrato.ccs,
        cbt: extrato.cbt,
        gorduraPct: extrato.gorduraPct,
        proteinaPct: extrato.proteinaPct,
        observacao: `Extrato Laticínio OCR${extrato.funruralRetido > 0 ? ` · Funrural R$ ${extrato.funruralRetido.toFixed(2)}` : ''}`,
        comprovanteData: mediaUrl,
        comprovanteNome: String(body?.fileName || 'Extrato_Laticinio.jpg'),
        origem: 'painel_extrato_leite',
      });
      if (extrato.ccs > 0 || extrato.cbt > 0) {
        await registrarProducaoLeite({
          ownerKey: primaryKey,
          userId: auth.session.userId,
          phone,
          propriedadeId: String(body?.propriedadeId || loteLeite?.propriedadeId || dados.propriedades[0]?.id || ''),
          safraId: String(body?.safraId || loteLeite?.id || ''),
          data: extrato.dataEntrega,
          tipoRegistro: 'qualidade',
          ccs: extrato.ccs,
          cbt: extrato.cbt,
          gorduraPct: extrato.gorduraPct,
          proteinaPct: extrato.proteinaPct,
          observacao: `Análise do extrato (${extrato.laticinio || 'Laticínio'})`,
          origem: 'painel_extrato_leite',
        });
      }
      return NextResponse.json({ ok: true, extrato });
    }

    if (acao === 'criar_credito_rural') {
      const banco = String(body?.banco || '').trim().slice(0, 60);
      const linhaCredito = String(body?.linhaCredito || 'Custeio Rural').trim().slice(0, 60);
      const valorPrincipal = Math.max(0, Number(body?.valorPrincipal || 0));
      if (!banco || valorPrincipal <= 0) {
        return NextResponse.json({ error: 'Informe banco/cooperativa e valor contratado.' }, { status: 400 });
      }
      const res = await registrarCreditoRural({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        propriedadeId: String(body?.propriedadeId || '').trim(),
        safraId: String(body?.safraId || '').trim(),
        banco,
        linhaCredito,
        numeroCedula: String(body?.numeroCedula || '').trim(),
        finalidade: ['custeio', 'investimento', 'comercializacao'].includes(String(body?.finalidade))
          ? (String(body.finalidade) as any)
          : 'custeio',
        valorPrincipal,
        taxaJurosAa: Math.max(0, Number(body?.taxaJurosAa || 0)),
        parcelasTotal: Math.max(1, Math.trunc(Number(body?.parcelasTotal || 1))),
        dataLiberacao: String(body?.dataLiberacao || '').slice(0, 10) || undefined,
        dataVencimento: String(body?.dataVencimento || '').slice(0, 10) || undefined,
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'cadastrar_animal') {
      const nome = String(body?.nome || '').trim().slice(0, 80);
      const brinco = String(body?.brinco || '').trim().slice(0, 30);
      if (!nome && !brinco) {
        return NextResponse.json({ error: 'Informe nome ou número do brinco/lote.' }, { status: 400 });
      }
      const res = await cadastrarAnimalRebanho({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        propriedadeId: String(body?.propriedadeId || '').trim(),
        safraId: String(body?.safraId || '').trim(),
        brinco,
        nome: nome || `Brinco ${brinco}`,
        especie: String(body?.especie || 'bovino_leite').trim(),
        categoria: String(body?.categoria || 'vaca_lactacao').trim(),
        raca: String(body?.raca || '').trim(),
        sexo: body?.sexo === 'M' ? 'M' : 'F',
        quantidadeCabecas: Math.max(1, Math.trunc(Number(body?.quantidadeCabecas || 1))),
        dataNascimento: String(body?.dataNascimento || '').slice(0, 10),
        pesoAtualKg: Math.max(0, Number(body?.pesoAtualKg || 0)),
        paiOuTouro: String(body?.paiOuTouro || '').trim(),
        maeBrinco: String(body?.maeBrinco || '').trim(),
        sisbov: String(body?.sisbov || '').trim(),
        pastoOuLote: String(body?.pastoOuLote || '').trim(),
        valorAquisicao: Math.max(0, Number(body?.valorAquisicao || 0)),
        observacoes: String(body?.observacoes || '').trim(),
        registrarCusteioLcdpr: Boolean(body?.registrarCusteioLcdpr),
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'registrar_pesagem') {
      const pesoKg = Math.max(0, Number(body?.pesoKg || 0));
      if (pesoKg <= 0) {
        return NextResponse.json({ error: 'Informe o peso em kg maior que zero.' }, { status: 400 });
      }
      const res = await registrarPesagemAnimal({
        ownerKey: primaryKey,
        allKeys,
        userId: auth.session.userId,
        animalId: String(body?.animalId || '').trim(),
        identificacao: String(body?.identificacao || '').trim(),
        dataPesagem: String(body?.dataPesagem || '').slice(0, 10) || undefined,
        pesoKg,
        quantidadeCabecas: Math.max(1, Math.trunc(Number(body?.quantidadeCabecas || 1))),
        observacao: String(body?.observacao || '').trim(),
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'registrar_prenhez') {
      const identificacao = String(body?.identificacao || '').trim();
      if (!identificacao && !body?.animalId) {
        return NextResponse.json({ error: 'Selecione a vaca/matriz ou informe o brinco.' }, { status: 400 });
      }
      const res = await registrarPrenhezAnimal({
        ownerKey: primaryKey,
        allKeys,
        userId: auth.session.userId,
        animalId: String(body?.animalId || '').trim() || undefined,
        identificacao,
        dataCobertura: String(body?.dataCobertura || new Date().toISOString().slice(0, 10)).slice(0, 10),
        paiOuTouro: String(body?.paiOuTouro || '').trim(),
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'dar_baixa_animal') {
      const res = await darBaixaAnimalRebanho({
        ownerKey: primaryKey,
        allKeys,
        userId: auth.session.userId,
        phone,
        animalId: String(body?.animalId || '').trim() || undefined,
        identificacao: String(body?.identificacao || 'Rebanho').trim(),
        situacao: ['vendido', 'abatido', 'morto', 'transferido'].includes(String(body?.situacao))
          ? (String(body.situacao) as any)
          : 'vendido',
        quantidadeBaixa: Math.max(1, Math.trunc(Number(body?.quantidadeBaixa || 1))),
        valorVenda: Math.max(0, Number(body?.valorVenda || 0)),
        numeroGta: String(body?.numeroGta || '').trim(),
        observacao: String(body?.observacao || '').trim(),
      });
      return NextResponse.json({ ok: true, ...res });
    }

    if (acao === 'criar_orcamento_agro') {
      const titulo = String(body?.titulo || '').trim().slice(0, 120);
      const itens = normalizarItensOrcamentoAgro(body?.itens);
      if (!titulo || itens.length === 0) {
        return NextResponse.json({ error: 'Informe o título e ao menos 1 produto no orçamento.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      const valorTotal = calcularTotalOrcamentoAgro(itens);
      const alvoTipo = ['cliente', 'conjuge', 'equipe'].includes(String(body?.alvoTipo)) ? String(body.alvoTipo) : 'cliente';

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_agro_orcamentos
          (id, owner_key, user_id, propriedade_id, safra_id, titulo, categoria, destinatario_nome, destinatario_telefone, alvo_tipo, itens_json, valor_total, validade, observacoes, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'rascunho', NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.propriedadeId || '').trim(),
        String(body?.safraId || '').trim(),
        titulo,
        String(body?.categoria || 'Insumos').trim().slice(0, 60),
        String(body?.destinatarioNome || '').trim().slice(0, 80),
        String(body?.destinatarioTelefone || '').trim().slice(0, 30),
        alvoTipo,
        JSON.stringify(itens),
        valorTotal,
        String(body?.validade || '').trim().slice(0, 20),
        String(body?.observacoes || '').trim().slice(0, 300)
      );

      return NextResponse.json({ ok: true, id, valorTotal });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/agro:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar dados Agro.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAgroTables();
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'agro');
    const body = await request.json().catch(() => ({}));
    const tipo = String(body?.tipo || '').trim();
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    if (tipo === 'alternar_status_lancamento') {
      const novoStatus = body?.status === 'pendente' ? 'pendente' : 'pago';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_lancamentos SET status = $1 WHERE id = $2 AND owner_key = ANY($3)`,
        novoStatus,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'alternar_dedutivel_lcdpr') {
      const dedutivel = Boolean(body?.dedutivelLcdpr);
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_lancamentos SET dedutivel_lcdpr = $1 WHERE id = $2 AND owner_key = ANY($3)`,
        dedutivel,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'safra_status') {
      const novoStatus = ['ativa', 'colhida', 'encerrada'].includes(String(body?.status)) ? String(body.status) : 'ativa';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_safras SET status = $1, updated_at = NOW() WHERE id = $2 AND owner_key = ANY($3)`,
        novoStatus,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'editar_etapa_plantio') {
      const novoStatus = ['pendente', 'em_andamento', 'concluida'].includes(String(body?.status))
        ? String(body.status)
        : 'em_andamento';
      const pct =
        novoStatus === 'concluida'
          ? 100
          : novoStatus === 'pendente'
          ? 0
          : Math.min(100, Math.max(0, Math.round(Number(body?.progressoPct ?? 50))));
      const hoje = new Date().toISOString().slice(0, 10);
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_etapas
         SET status = $1,
             progresso_pct = $2,
             data_inicio = CASE WHEN $1 <> 'pendente' AND data_inicio = '' THEN $3 ELSE data_inicio END,
             data_conclusao = CASE WHEN $1 = 'concluida' AND data_conclusao = '' THEN $3 ELSE CASE WHEN $1 <> 'concluida' THEN '' ELSE data_conclusao END END,
             observacao = COALESCE(NULLIF($4, ''), observacao),
             updated_at = NOW()
         WHERE id = $5 AND owner_key = ANY($6)`,
        novoStatus,
        pct,
        hoje,
        String(body?.observacao || '').slice(0, 200),
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'alternar_status_rebanho') {
      const novoStatus = body?.status === 'concluido' ? 'concluido' : 'ativo';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_rebanho_eventos SET status = $1 WHERE id = $2 AND owner_key = ANY($3)`,
        novoStatus,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'alternar_status_credito') {
      const novoStatus = body?.status === 'quitado' ? 'quitado' : 'ativo';
      const parcelasPagas = Number(body?.parcelasPagas ?? 0);
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_credito
         SET status = $1,
             parcelas_pagas = CASE WHEN $1 = 'quitado' THEN parcelas_total ELSE GREATEST(0, $2) END
         WHERE id = $3 AND owner_key = ANY($4)`,
        novoStatus,
        parcelasPagas,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'editar_situacao_animal') {
      const novaSit = ['ativo', 'secagem', 'vendido', 'abatido', 'morto', 'transferido'].includes(String(body?.situacao))
        ? String(body.situacao)
        : 'ativo';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_animais
         SET situacao = $1, data_situacao = $2, updated_at = NOW()
         WHERE id = $3 AND owner_key = ANY($4)`,
        novaSit,
        new Date().toISOString().slice(0, 10),
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (tipo === 'atualizar_status_orcamento_agro') {
      const novoStatus = ['rascunho', 'enviado', 'aprovado', 'revisao'].includes(String(body?.status))
        ? String(body.status)
        : 'enviado';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_agro_orcamentos SET status = $1, updated_at = NOW() WHERE id = $2 AND owner_key = ANY($3)`,
        novoStatus,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Tipo de atualização inválido.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/agro:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar registro Agro.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasAgroTables();
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'agro');
    const url = new URL(request.url);
    const tipo = String(url.searchParams.get('tipo') || '').trim();
    const id = String(url.searchParams.get('id') || '').trim();

    const tabelasPermitidas: Record<string, string> = {
      propriedade: 'financas_pessoais_agro_propriedades',
      safra: 'financas_pessoais_agro_safras',
      lancamento: 'financas_pessoais_agro_lancamentos',
      estoque: 'financas_pessoais_agro_estoque',
      barter: 'financas_pessoais_agro_barter',
      etapa: 'financas_pessoais_agro_etapas',
      diario: 'financas_pessoais_agro_diario',
      leite: 'financas_pessoais_agro_leite',
      conta: 'financas_pessoais_agro_contas',
      evento_rebanho: 'financas_pessoais_agro_rebanho_eventos',
      credito: 'financas_pessoais_agro_credito',
      animal: 'financas_pessoais_agro_animais',
      pesagem: 'financas_pessoais_agro_pesagens',
      orcamento_agro: 'financas_pessoais_agro_orcamentos',
    };
    const tabela = tabelasPermitidas[tipo];
    if (!tabela || !id) {
      return NextResponse.json({ error: 'Informe tipo e id válidos.' }, { status: 400 });
    }

    await db.$executeRawUnsafe(`DELETE FROM ${tabela} WHERE id = $1 AND owner_key = ANY($2)`, id, allKeys);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/agro:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao excluir registro Agro.' }, { status: 500 });
  }
}
