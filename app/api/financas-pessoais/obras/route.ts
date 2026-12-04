import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { ensureFinancasPessoaisTables } from '../../../../lib/financas-pessoais';
import { resolverChavesModuloWeb } from '../../../../lib/leo-compartilhamento';
import {
  carregarDadosObras,
  criarEtapasPadraoParaObra,
  ensureFinancasObrasTables,
  enviarMensagemFornecedorWhatsApp,
  gerarLinkWaMe,
  montarMensagemCotacaoFornecedor,
  montarMensagemPedidoCompraFornecedor,
  obterNomeConstrutor,
  registrarGastoObraELancamento,
} from '../../../../lib/financas-pessoais-obras';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasObrasTables()]);
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'obras');
    const [dados, construtorNome] = await Promise.all([
      carregarDadosObras(allKeys),
      obterNomeConstrutor({ userId: auth.session.userId, allKeys }),
    ]);

    return NextResponse.json({
      ok: true,
      construtorNome,
      ...dados,
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/obras:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar controle de obras.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasObrasTables()]);
    const { primaryKey, allKeys, phone } = await resolverChavesModuloWeb(auth.session.userId, 'obras');
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'criar_obra') {
      const nome = String(body?.nome || '').trim().slice(0, 100);
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome da obra (ex.: Residencial Silva).' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_obras
          (id, owner_key, user_id, nome, cliente_nome, endereco, status, orcamento_previsto, data_inicio, previsao_entrega, progresso_pct, observacoes, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        nome,
        String(body?.clienteNome || '').trim().slice(0, 90),
        String(body?.endereco || '').trim().slice(0, 160),
        ['orcamento', 'em_andamento', 'pausada', 'concluida'].includes(String(body?.status))
          ? String(body.status)
          : 'em_andamento',
        Math.max(0, Number(body?.orcamentoPrevisto || 0)),
        String(body?.dataInicio || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(body?.previsaoEntrega || '').slice(0, 10),
        Math.min(100, Math.max(0, Math.trunc(Number(body?.progressoPct || 0)))),
        String(body?.observacoes || '').trim().slice(0, 300)
      );

      if (body?.criarEtapasPadrao !== false) {
        await criarEtapasPadraoParaObra({
          ownerKey: primaryKey,
          obraId: id,
          nomes: Array.isArray(body?.etapasIniciais) ? body.etapasIniciais : undefined,
        });
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'criar_etapa') {
      const obraId = String(body?.obraId || '').trim();
      const nome = String(body?.nome || '').trim().slice(0, 60);
      if (!obraId || !nome) {
        return NextResponse.json({ error: 'Informe obra e nome da etapa.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_obras_etapas
          (id, owner_key, obra_id, nome, ordem, orcamento_previsto, status, progresso_pct, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'pendente', 0, NOW())`,
        id,
        primaryKey,
        obraId,
        nome,
        Number(body?.ordem || 99),
        Math.max(0, Number(body?.orcamentoPrevisto || 0))
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'lancar_gasto_obra') {
      const obraId = String(body?.obraId || '').trim();
      const descricao = String(body?.descricao || '').trim().slice(0, 140);
      const valor = Math.round((Number(body?.valor) || 0) * 100) / 100;
      if (!obraId || !descricao || valor <= 0) {
        return NextResponse.json({ error: 'Selecione a obra e informe descrição e valor maior que zero.' }, { status: 400 });
      }
      const obras = await db.$queryRawUnsafe<Array<{ id: string; nome: string }>>(
        `SELECT id, nome FROM financas_pessoais_obras WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        obraId,
        allKeys
      );
      if (!obras[0]) {
        return NextResponse.json({ error: 'Obra não encontrada.' }, { status: 404 });
      }
      const etapaId = String(body?.etapaId || '').trim();
      let etapaNome = '';
      if (etapaId) {
        const etRows = await db.$queryRawUnsafe<Array<{ nome: string }>>(
          `SELECT nome FROM financas_pessoais_obras_etapas WHERE id = $1 AND obra_id = $2 LIMIT 1`,
          etapaId,
          obraId
        );
        etapaNome = etRows[0]?.nome || '';
      }
      const tipo = ['material', 'mao_de_obra', 'servico', 'equipamento', 'taxa'].includes(String(body?.tipo))
        ? (String(body.tipo) as 'material' | 'mao_de_obra' | 'servico' | 'equipamento' | 'taxa')
        : 'material';
      const data = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.data || ''))
        ? String(body.data)
        : new Date().toISOString().slice(0, 10);

      const resGasto = await registrarGastoObraELancamento({
        ownerKey: primaryKey,
        userId: auth.session.userId,
        phone,
        obraId: obras[0].id,
        obraNome: obras[0].nome,
        etapaId: etapaId || null,
        etapaNome: etapaNome || null,
        fornecedorId: body?.fornecedorId ? String(body.fornecedorId).trim() : null,
        tipo,
        descricao,
        valor,
        data,
        formaPagamento: String(body?.formaPagamento || 'PIX'),
        contaOuCartao: String(body?.contaOuCartao || ''),
        status: body?.status === 'pendente' ? 'pendente' : 'pago',
      });

      return NextResponse.json({ ok: true, ...resGasto });
    }

    if (acao === 'criar_fornecedor') {
      const nome = String(body?.nome || '').trim().slice(0, 90);
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome do fornecedor.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_fornecedores
          (id, owner_key, user_id, nome, categoria, telefone, cidade, contato_nome, observacoes, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        nome,
        String(body?.categoria || 'Material Básico').trim().slice(0, 60),
        String(body?.telefone || '').trim().slice(0, 30),
        String(body?.cidade || '').trim().slice(0, 60),
        String(body?.contatoNome || '').trim().slice(0, 60),
        String(body?.observacoes || '').trim().slice(0, 250)
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'criar_cotacao') {
      const titulo = String(body?.titulo || '').trim().slice(0, 120);
      const itensTexto = String(body?.itensTexto || '').trim().slice(0, 2000);
      const fornecedorIds = Array.isArray(body?.fornecedorIds)
        ? body.fornecedorIds.map((x: any) => String(x).trim()).filter(Boolean)
        : [];
      if (!titulo || !itensTexto) {
        return NextResponse.json({ error: 'Informe o título e a lista de itens para cotação.' }, { status: 400 });
      }
      if (fornecedorIds.length === 0) {
        return NextResponse.json({ error: 'Selecione ao menos 1 fornecedor para cotar.' }, { status: 400 });
      }

      const obraId = String(body?.obraId || '').trim();
      const etapaId = String(body?.etapaId || '').trim();
      const categoria = String(body?.categoria || 'Material Básico').trim().slice(0, 60);
      const prazoDesejado = String(body?.prazoDesejado || '').trim().slice(0, 80);

      const [forns, obraRows, construtorNome] = await Promise.all([
        db.$queryRawUnsafe<Array<{ id: string; nome: string; telefone: string }>>(
          `SELECT id, nome, telefone FROM financas_pessoais_fornecedores
           WHERE id = ANY($1::text[]) AND owner_key = ANY($2::text[])`,
          fornecedorIds,
          allKeys
        ),
        obraId
          ? db.$queryRawUnsafe<Array<{ id: string; nome: string; endereco: string }>>(
              `SELECT id, nome, endereco FROM financas_pessoais_obras WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
              obraId,
              allKeys
            )
          : Promise.resolve([]),
        obterNomeConstrutor({ userId: auth.session.userId, allKeys }),
      ]);

      const cotacaoId = crypto.randomUUID();
      const valorOrcamentoCliente = Math.max(0, Number(body?.valorOrcamentoCliente || 0));
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_cotacoes
          (id, owner_key, user_id, obra_id, etapa_id, titulo, categoria, itens_texto, prazo_desejado, valor_orcamento_cliente, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'enviada', NOW(), NOW())`,
        cotacaoId,
        primaryKey,
        auth.session.userId,
        obraId,
        etapaId,
        titulo,
        categoria,
        itensTexto,
        prazoDesejado,
        valorOrcamentoCliente
      );

      const enviarAgora = Boolean(body?.enviarAgora);
      const resultadosEnvio: Array<{
        propostaId: string;
        fornecedorId: string;
        fornecedorNome: string;
        enviado: boolean;
        via: string;
        linkWaMe: string;
        motivo?: string;
      }> = [];

      for (const f of forns) {
        const propId = crypto.randomUUID();
        const msg = montarMensagemCotacaoFornecedor({
          fornecedorNome: f.nome,
          construtorNome,
          obraNome: obraRows[0]?.nome,
          endereco: obraRows[0]?.endereco,
          itensTexto,
          prazoDesejado,
        });
        const linkWaMe = gerarLinkWaMe(f.telefone, msg);

        let statusProp = 'pendente';
        let via = 'manual';
        let enviadoBaileys = false;
        let motivo: string | undefined;

        if (enviarAgora && f.telefone) {
          const rEnv = await enviarMensagemFornecedorWhatsApp({
            telefoneFornecedor: f.telefone,
            mensagem: msg,
          });
          enviadoBaileys = rEnv.enviado;
          if (rEnv.enviado) {
            statusProp = 'enviada';
            via = 'baileys';
          } else {
            motivo = rEnv.motivo;
          }
        }

        await db.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_cotacoes_propostas
            (id, owner_key, cotacao_id, fornecedor_id, fornecedor_nome, fornecedor_telefone, status, enviado_via, enviado_em, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, ${enviadoBaileys ? 'NOW()' : 'NULL'}, NOW())`,
          propId,
          primaryKey,
          cotacaoId,
          f.id,
          f.nome,
          f.telefone,
          statusProp,
          via
        );

        resultadosEnvio.push({
          propostaId: propId,
          fornecedorId: f.id,
          fornecedorNome: f.nome,
          enviado: enviadoBaileys,
          via,
          linkWaMe,
          motivo,
        });
      }

      return NextResponse.json({
        ok: true,
        id: cotacaoId,
        enviadosWhatsapp: resultadosEnvio.filter((r) => r.enviado).length,
        resultadosEnvio,
      });
    }

    if (acao === 'disparar_cotacao_whatsapp') {
      const cotacaoId = String(body?.cotacaoId || '').trim();
      const propostaId = String(body?.propostaId || '').trim();
      if (!cotacaoId) {
        return NextResponse.json({ error: 'ID da cotação obrigatório.' }, { status: 400 });
      }
      const cotRows = await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_cotacoes WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        cotacaoId,
        allKeys
      );
      const cot = cotRows[0];
      if (!cot) return NextResponse.json({ error: 'Cotação não encontrada.' }, { status: 404 });

      const [props, obraRows, construtorNome] = await Promise.all([
        db.$queryRawUnsafe<any[]>(
          propostaId
            ? `SELECT * FROM financas_pessoais_cotacoes_propostas WHERE id = $1 AND cotacao_id = $2`
            : `SELECT * FROM financas_pessoais_cotacoes_propostas WHERE cotacao_id = $1`,
          ...(propostaId ? [propostaId, cotacaoId] : [cotacaoId])
        ),
        cot.obra_id
          ? db.$queryRawUnsafe<Array<{ nome: string; endereco: string }>>(
              `SELECT nome, endereco FROM financas_pessoais_obras WHERE id = $1 LIMIT 1`,
              cot.obra_id
            )
          : Promise.resolve([]),
        obterNomeConstrutor({ userId: auth.session.userId, allKeys }),
      ]);

      const modoEnvio = String(body?.modo || 'sistema'); // 'sistema' | 'link'
      const saidas: Array<{
        propostaId: string;
        fornecedorNome: string;
        enviado: boolean;
        linkWaMe: string;
        mensagem: string;
        motivo?: string;
      }> = [];

      for (const p of props) {
        const msg = montarMensagemCotacaoFornecedor({
          fornecedorNome: String(p.fornecedor_nome || ''),
          construtorNome,
          obraNome: obraRows[0]?.nome,
          endereco: obraRows[0]?.endereco,
          itensTexto: String(cot.itens_texto || ''),
          prazoDesejado: String(cot.prazo_desejado || ''),
        });
        const linkWaMe = gerarLinkWaMe(String(p.fornecedor_telefone || ''), msg);

        if (modoEnvio === 'link') {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_cotacoes_propostas
             SET status = CASE WHEN status = 'pendente' THEN 'enviada' ELSE status END,
                 enviado_via = 'wa_me',
                 enviado_em = COALESCE(enviado_em, NOW())
             WHERE id = $1`,
            p.id
          );
          saidas.push({
            propostaId: String(p.id),
            fornecedorNome: String(p.fornecedor_nome),
            enviado: true,
            linkWaMe,
            mensagem: msg,
          });
        } else {
          const rEnv = await enviarMensagemFornecedorWhatsApp({
            telefoneFornecedor: String(p.fornecedor_telefone || ''),
            mensagem: msg,
          });
          if (rEnv.enviado) {
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_cotacoes_propostas
               SET status = CASE WHEN status = 'pendente' THEN 'enviada' ELSE status END,
                   enviado_via = 'baileys',
                   enviado_em = NOW()
               WHERE id = $1`,
              p.id
            );
          }
          saidas.push({
            propostaId: String(p.id),
            fornecedorNome: String(p.fornecedor_nome),
            enviado: rEnv.enviado,
            linkWaMe: rEnv.linkWaMe || linkWaMe,
            mensagem: msg,
            motivo: rEnv.motivo,
          });
        }
      }

      return NextResponse.json({
        ok: true,
        enviados: saidas.filter((s) => s.enviado).length,
        saidas,
      });
    }

    if (acao === 'registrar_proposta') {
      const propostaId = String(body?.propostaId || '').trim();
      const valorTotal = Math.round((Number(body?.valorTotal) || 0) * 100) / 100;
      if (!propostaId || valorTotal <= 0) {
        return NextResponse.json({ error: 'Informe a proposta e o valor total recebido.' }, { status: 400 });
      }
      const pRows = await db.$queryRawUnsafe<Array<{ cotacao_id: string }>>(
        `SELECT cotacao_id FROM financas_pessoais_cotacoes_propostas WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        propostaId,
        allKeys
      );
      if (!pRows[0]) return NextResponse.json({ error: 'Proposta não encontrada.' }, { status: 404 });

      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes_propostas
         SET valor_total = $1, prazo_entrega = $2, condicao_pagamento = $3, observacao = $4, status = 'respondida', respondido_em = NOW()
         WHERE id = $5 AND owner_key = ANY($6::text[])`,
        valorTotal,
        String(body?.prazoEntrega || '').trim().slice(0, 60),
        String(body?.condicaoPagamento || '').trim().slice(0, 80),
        String(body?.observacao || '').trim().slice(0, 200),
        propostaId,
        allKeys
      );
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes SET status = CASE WHEN status = 'aprovada' THEN 'aprovada' ELSE 'em_analise' END, updated_at = NOW() WHERE id = $1`,
        pRows[0].cotacao_id
      );
      return NextResponse.json({ ok: true });
    }

    if (acao === 'aprovar_compra') {
      const cotacaoId = String(body?.cotacaoId || '').trim();
      const propostaId = String(body?.propostaId || '').trim();
      if (!cotacaoId || !propostaId) {
        return NextResponse.json({ error: 'Cotação e proposta vencedora obrigatórias.' }, { status: 400 });
      }

      const [cotRows, propRows] = await Promise.all([
        db.$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_cotacoes WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
          cotacaoId,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_cotacoes_propostas WHERE id = $1 AND cotacao_id = $2 LIMIT 1`,
          propostaId,
          cotacaoId
        ),
      ]);
      const cot = cotRows[0];
      const prop = propRows[0];
      if (!cot || !prop) {
        return NextResponse.json({ error: 'Cotação ou proposta não encontrada.' }, { status: 404 });
      }

      const valorAprovado = Math.round(
        Math.max(0, Number(body?.valorAprovado ?? prop.valor_total ?? 0)) * 100
      ) / 100;
      if (valorAprovado <= 0) {
        return NextResponse.json({ error: 'Informe um valor válido antes de aprovar a compra.' }, { status: 400 });
      }

      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes_propostas SET status = 'aprovada', valor_total = $1 WHERE id = $2`,
        valorAprovado,
        propostaId
      );
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes_propostas SET status = 'recusada' WHERE cotacao_id = $1 AND id <> $2`,
        cotacaoId,
        propostaId
      );
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes
         SET status = 'aprovada', fornecedor_aprovado_id = $1, valor_aprovado = $2, updated_at = NOW()
         WHERE id = $3`,
        String(prop.fornecedor_id || ''),
        valorAprovado,
        cotacaoId
      );

      let gastoCriado: { gastoId: string; lancamentoId: string } | null = null;
      const obraAlvoId = String(body?.obraId || cot.obra_id || '').trim();
      const obraRows = obraAlvoId
        ? await db.$queryRawUnsafe<Array<{ id: string; nome: string; endereco: string }>>(
            `SELECT id, nome, endereco FROM financas_pessoais_obras WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
            obraAlvoId,
            allKeys
          )
        : [];

      if (body?.lancarFinanceiro !== false && obraRows[0]) {
        const dataCompra = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.dataPagamento || ''))
          ? String(body.dataPagamento)
          : new Date().toISOString().slice(0, 10);
        gastoCriado = await registrarGastoObraELancamento({
          ownerKey: primaryKey,
          userId: auth.session.userId,
          phone,
          obraId: obraRows[0].id,
          obraNome: obraRows[0].nome,
          etapaId: cot.etapa_id || null,
          fornecedorId: prop.fornecedor_id || null,
          cotacaoId,
          tipo: 'material',
          descricao: `${cot.titulo} (${prop.fornecedor_nome})`,
          valor: valorAprovado,
          data: dataCompra,
          formaPagamento: String(body?.formaPagamento || 'PIX'),
          contaOuCartao: String(body?.contaOuCartao || ''),
          status: body?.statusPagamento === 'pendente' ? 'pendente' : 'pago',
          origem: `obra:${obraRows[0].id}`,
        });
      }

      const construtorNome = await obterNomeConstrutor({ userId: auth.session.userId, allKeys });
      const msgPedido = montarMensagemPedidoCompraFornecedor({
        fornecedorNome: String(prop.fornecedor_nome || ''),
        construtorNome,
        obraNome: obraRows[0]?.nome,
        endereco: obraRows[0]?.endereco,
        itensTexto: String(cot.itens_texto || ''),
        valorAprovado,
        condicaoPagamento: String(body?.condicaoPagamento || prop.condicao_pagamento || ''),
      });
      const linkWaMe = gerarLinkWaMe(String(prop.fornecedor_telefone || ''), msgPedido);
      let pedidoEnviadoViaSistema = false;
      let motivoEnvio: string | undefined;

      if (body?.enviarPedidoWhatsapp && prop.fornecedor_telefone) {
        const resPedido = await enviarMensagemFornecedorWhatsApp({
          telefoneFornecedor: String(prop.fornecedor_telefone),
          mensagem: msgPedido,
        });
        pedidoEnviadoViaSistema = resPedido.enviado;
        motivoEnvio = resPedido.motivo;
      }

      return NextResponse.json({
        ok: true,
        valorAprovado,
        gastoCriado,
        linkWaMe,
        pedidoEnviadoViaSistema,
        motivoEnvio,
      });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/obras:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao processar operação de obra.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasObrasTables()]);
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'obras');
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'definir_orcamento_cliente' && body?.id) {
      const valorCliente = Math.round(Math.max(0, Number(body?.valorOrcamentoCliente || 0)) * 100) / 100;
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_cotacoes SET valor_orcamento_cliente = $1, updated_at = NOW() WHERE id = $2 AND owner_key = ANY($3::text[])`,
        valorCliente,
        String(body.id),
        allKeys
      );
      return NextResponse.json({ ok: true, valorOrcamentoCliente: valorCliente });
    }

    if (acao === 'editar_obra' && body?.id) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_obras
         SET nome = COALESCE(NULLIF($1, ''), nome),
             cliente_nome = $2,
             endereco = $3,
             status = $4,
             orcamento_previsto = $5,
             data_inicio = $6,
             previsao_entrega = $7,
             progresso_pct = $8,
             observacoes = $9,
             updated_at = NOW()
         WHERE id = $10 AND owner_key = ANY($11::text[])`,
        String(body?.nome || '').trim().slice(0, 100),
        String(body?.clienteNome || '').trim().slice(0, 90),
        String(body?.endereco || '').trim().slice(0, 160),
        ['orcamento', 'em_andamento', 'pausada', 'concluida'].includes(String(body?.status))
          ? String(body.status)
          : 'em_andamento',
        Math.max(0, Number(body?.orcamentoPrevisto || 0)),
        String(body?.dataInicio || '').slice(0, 10),
        String(body?.previsaoEntrega || '').slice(0, 10),
        Math.min(100, Math.max(0, Math.trunc(Number(body?.progressoPct || 0)))),
        String(body?.observacoes || '').trim().slice(0, 300),
        String(body.id),
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (acao === 'editar_etapa' && body?.id) {
      const pct = Math.min(100, Math.max(0, Math.trunc(Number(body?.progressoPct ?? 0))));
      const status = ['pendente', 'em_andamento', 'concluida'].includes(String(body?.status))
        ? String(body.status)
        : pct >= 100
        ? 'concluida'
        : pct > 0
        ? 'em_andamento'
        : 'pendente';

      const updated = await db.$queryRawUnsafe<Array<{ obra_id: string }>>(
        `UPDATE financas_pessoais_obras_etapas
         SET nome = COALESCE(NULLIF($1, ''), nome),
             orcamento_previsto = $2,
             status = $3,
             progresso_pct = $4
         WHERE id = $5 AND owner_key = ANY($6::text[])
         RETURNING obra_id`,
        String(body?.nome || '').trim().slice(0, 60),
        Math.max(0, Number(body?.orcamentoPrevisto || 0)),
        status,
        status === 'concluida' ? 100 : pct,
        String(body.id),
        allKeys
      );

      if (updated[0]?.obra_id) {
        const etapas = await db.$queryRawUnsafe<Array<{ progresso_pct: number }>>(
          `SELECT progresso_pct FROM financas_pessoais_obras_etapas WHERE obra_id = $1`,
          updated[0].obra_id
        );
        if (etapas.length > 0) {
          const media = Math.round(etapas.reduce((a, e) => a + Number(e.progresso_pct || 0), 0) / etapas.length);
          await db
            .$executeRawUnsafe(
              `UPDATE financas_pessoais_obras SET progresso_pct = $1, updated_at = NOW() WHERE id = $2`,
              media,
              updated[0].obra_id
            )
            .catch(() => {});
        }
      }
      return NextResponse.json({ ok: true });
    }

    if (acao === 'editar_fornecedor' && body?.id) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_fornecedores
         SET nome = COALESCE(NULLIF($1, ''), nome),
             categoria = $2,
             telefone = $3,
             cidade = $4,
             contato_nome = $5,
             observacoes = $6,
             updated_at = NOW()
         WHERE id = $7 AND owner_key = ANY($8::text[])`,
        String(body?.nome || '').trim().slice(0, 90),
        String(body?.categoria || 'Material Básico').trim().slice(0, 60),
        String(body?.telefone || '').trim().slice(0, 30),
        String(body?.cidade || '').trim().slice(0, 60),
        String(body?.contatoNome || '').trim().slice(0, 60),
        String(body?.observacoes || '').trim().slice(0, 250),
        String(body.id),
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (acao === 'alternar_status_gasto' && body?.id) {
      const rows = await db.$queryRawUnsafe<Array<{ id: string; status: string; lancamento_id: string }>>(
        `SELECT id, status, lancamento_id FROM financas_pessoais_obras_gastos WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        String(body.id),
        allKeys
      );
      if (!rows[0]) return NextResponse.json({ error: 'Gasto da obra não encontrado.' }, { status: 404 });
      const novoStatus = rows[0].status === 'pago' ? 'pendente' : 'pago';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_obras_gastos SET status = $1 WHERE id = $2`,
        novoStatus,
        rows[0].id
      );
      if (rows[0].lancamento_id) {
        await db
          .$executeRawUnsafe(
            `UPDATE financas_pessoais_lancamentos SET status = $1 WHERE id = $2 AND owner_key = ANY($3::text[])`,
            novoStatus,
            rows[0].lancamento_id,
            allKeys
          )
          .catch(() => {});
      }
      return NextResponse.json({ ok: true, status: novoStatus });
    }

    return NextResponse.json({ error: 'Ação PATCH inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/obras:', error);
    return NextResponse.json({ error: 'Erro ao atualizar registro.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasObrasTables()]);
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'obras');
    const url = new URL(request.url);
    const tipo = (url.searchParams.get('tipo') || '').trim();
    const id = (url.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    if (tipo === 'obra') {
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras_etapas WHERE obra_id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras_gastos WHERE obra_id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE origem = $1 AND owner_key = ANY($2::text[])`, `obra:${id}`, allKeys).catch(() => {});
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      return NextResponse.json({ ok: true });
    }
    if (tipo === 'etapa') {
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras_etapas WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      return NextResponse.json({ ok: true });
    }
    if (tipo === 'fornecedor') {
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_fornecedores WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      return NextResponse.json({ ok: true });
    }
    if (tipo === 'cotacao') {
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_cotacoes_propostas WHERE cotacao_id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_cotacoes WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      return NextResponse.json({ ok: true });
    }
    if (tipo === 'gasto') {
      const rows = await db.$queryRawUnsafe<Array<{ lancamento_id: string }>>(
        `SELECT lancamento_id FROM financas_pessoais_obras_gastos WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        id,
        allKeys
      );
      await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_obras_gastos WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
      if (rows[0]?.lancamento_id) {
        await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE id = $1 AND owner_key = ANY($2::text[])`, rows[0].lancamento_id, allKeys).catch(() => {});
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Tipo inválido.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/obras:', error);
    return NextResponse.json({ error: 'Erro ao excluir registro.' }, { status: 500 });
  }
}
