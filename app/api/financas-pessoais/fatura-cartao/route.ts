import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  CATEGORIAS_DEDUTIVEIS_IRPF,
  ensureFinancasPessoaisTables,
  resolverChavesFinancasUsuario,
} from '../../../../lib/financas-pessoais';
import { ensureFinancasWealthTables } from '../../../../lib/financas-pessoais-wealth';
import {
  CATEGORIAS_VALIDAS_FATURA,
  REGEX_ASSINATURAS_FATURA,
  dataLancamentoItemFatura,
  descricaoItemFatura,
  diffDiasFatura,
  extrairItensFatura,
  extrairVencimentoFatura,
} from '../../../../lib/financas-pessoais-fatura';

export const dynamic = 'force-dynamic';

// Leitura da fatura compartilhada com o WhatsApp (lib/financas-pessoais-fatura.ts)
const CATEGORIAS_VALIDAS = CATEGORIAS_VALIDAS_FATURA;
const REGEX_ASSINATURAS = REGEX_ASSINATURAS_FATURA;
const diffDias = diffDiasFatura;
/**
 * POST /api/financas-pessoais/fatura-cartao
 * - modo: 'analisar' -> lê PDF da fatura com IA, confere quais compras já estão lançadas e detecta assinaturas recorrentes.
 * - modo: 'confirmar' -> lança as compras faltantes no Cartão de Crédito e cadastra as assinaturas marcadas.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPessoaisTables(), ensureFinancasWealthTables()]);
    const { primaryKey, allKeys, phone } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const modo = String(body?.modo || 'analisar');

    if (modo === 'confirmar') {
      const itens = Array.isArray(body?.itens) ? body.itens : [];
      const cartaoId = body?.cartaoId ? String(body.cartaoId).trim() : null;
      const cartaoNome = String(body?.cartaoNome || '').trim();
      const vencimentoFatura = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.vencimentoFatura || ''))
        ? String(body.vencimentoFatura)
        : '';

      let lancados = 0;
      let assinaturasCriadas = 0;

      const assinExistentes = await db.$queryRawUnsafe<Array<{ nome: string }>>(
        `SELECT nome FROM financas_pessoais_assinaturas_cartao WHERE owner_key = ANY($1::text[])`,
        allKeys
      );
      const nomesAssinSet = new Set(assinExistentes.map((a) => String(a.nome || '').toLowerCase().trim()));

      for (const raw of itens) {
        const valor = Math.round(Math.abs(Number(raw?.valor || 0)) * 100) / 100;
        const data = /^\d{4}-\d{2}-\d{2}$/.test(String(raw?.data || ''))
          ? String(raw.data)
          : new Date().toISOString().slice(0, 10);
        const descricaoBase = String(raw?.descricao || 'Compra no cartão').trim().slice(0, 120);
        const parcela = String(raw?.parcela || '').trim();
        const categoria = CATEGORIAS_VALIDAS.includes(String(raw?.categoria)) ? String(raw.categoria) : 'Compras';
        const dedutivel = Boolean(raw?.dedutivelIrpf || CATEGORIAS_DEDUTIVEIS_IRPF.has(categoria));

        if (valor <= 0) continue;

        if (raw?.lancar) {
          // A compra entra no vencimento da fatura (mês em que o dinheiro sai) e fica ligada ao cartão;
          // a data da compra vai na descrição. Antes entrava na data da compra e sumia do mês da fatura.
          const descFinal = descricaoItemFatura({ descricao: descricaoBase, parcela, cartaoNome, dataCompra: data, vencimentoFatura });
          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_lancamentos
              (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, conta_ou_cartao, descricao, data, status, dedutivel_irpf, origem, created_at)
             VALUES ($1, $2, $3, $4, 'despesa', $5, $6, 'Cartão de Crédito', $7, $8, $9, 'pago', $10, 'fatura_cartao', NOW())`,
            crypto.randomUUID(),
            primaryKey,
            auth.session.userId,
            phone,
            valor,
            categoria,
            cartaoNome,
            descFinal,
            dataLancamentoItemFatura(data, vencimentoFatura),
            dedutivel
          );
          lancados++;
        }

        if (raw?.salvarAssinatura) {
          const chaveNome = descricaoBase.toLowerCase();
          if (!nomesAssinSet.has(chaveNome)) {
            nomesAssinSet.add(chaveNome);
            const diaCobr = Math.min(31, Math.max(1, Number(data.slice(8, 10)) || 10));
            await db.$executeRawUnsafe(
              `INSERT INTO financas_pessoais_assinaturas_cartao
                (id, owner_key, cartao_id, cartao_nome, nome, categoria, valor_mensal, dia_cobranca, ativa, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE, NOW())`,
              crypto.randomUUID(),
              primaryKey,
              cartaoId,
              cartaoNome,
              descricaoBase,
              categoria,
              valor,
              diaCobr
            );
            assinaturasCriadas++;
          }
        }
      }

      return NextResponse.json({ ok: true, lancados, assinaturasCriadas });
    }

    // MODO ANALISAR
    const conteudo = String(body?.conteudo || '');
    const nomeArquivo = String(body?.nomeArquivo || 'fatura.pdf');
    const cartaoId = body?.cartaoId ? String(body.cartaoId).trim() : '';
    const cartaoNome = String(body?.cartaoNome || '').trim();

    const brutos = await extrairItensFatura(conteudo);

    if (brutos.length === 0) {
      return NextResponse.json(
        { error: 'Nenhuma compra foi encontrada neste PDF de fatura. Verifique se o PDF possui texto selecionável.' },
        { status: 400 }
      );
    }

    const [lancsExistentes, assinExistentes] = await Promise.all([
      db.$queryRawUnsafe<Array<{ data: string; valor: number; descricao: string; categoria: string }>>(
        `SELECT data, valor, descricao, categoria
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa'
         ORDER BY data DESC
         LIMIT 1500`,
        allKeys
      ),
      db.$queryRawUnsafe<Array<{ nome: string; valor_mensal: number }>>(
        `SELECT nome, valor_mensal FROM financas_pessoais_assinaturas_cartao WHERE owner_key = ANY($1::text[])`,
        allKeys
      ),
    ]);

    const vencimentoFatura = extrairVencimentoFatura(conteudo);
    const itens = brutos.map((b, idx) => {
      const centavos = Math.round(b.valor * 100);
      // Já lançado: pela data da compra ou pelo vencimento (onde a fatura importada fica agora)
      const matchLanc = lancsExistentes.find(
        (l) =>
          Math.round(Number(l.valor || 0) * 100) === centavos &&
          (diffDias(l.data, b.data) <= 3 || (vencimentoFatura !== '' && l.data === vencimentoFatura))
      );
      const jaLancado = Boolean(matchLanc);
      const assinMatch = assinExistentes.find(
        (a) =>
          b.descricao.toLowerCase().includes(String(a.nome || '').toLowerCase().slice(0, 6)) &&
          String(a.nome || '').trim().length >= 3
      );
      const jaEhAssinatura = Boolean(assinMatch);
      const diferencaAssinatura =
        assinMatch && Number(assinMatch.valor_mensal || 0) > 0 && b.valor > Number(assinMatch.valor_mensal) + 0.5
          ? Math.round((b.valor - Number(assinMatch.valor_mensal)) * 100) / 100
          : 0;

      return {
        idx,
        data: b.data,
        descricao: b.descricao,
        valor: b.valor,
        parcela: b.parcela || '',
        categoria: matchLanc?.categoria || b.categoria || 'Compras',
        dedutivelIrpf: Boolean(b.dedutivelIrpf),
        jaLancado,
        motivoMatch: matchLanc
          ? `Conferido com lançamento de ${matchLanc.data}: ${matchLanc.descricao.slice(0, 35)}`
          : diferencaAssinatura > 0
          ? `⚠️ Assinatura aumentou +R$ ${diferencaAssinatura.toFixed(2).replace('.', ',')} (era R$ ${Number(assinMatch!.valor_mensal).toFixed(2).replace('.', ',')})`
          : null,
        lancar: !jaLancado,
        pareceAssinatura: Boolean(b.pareceAssinatura) || jaEhAssinatura,
        jaEhAssinatura,
        salvarAssinatura: Boolean(b.pareceAssinatura) && !jaEhAssinatura,
      };
    });

    const totalFatura = Math.round(itens.reduce((a, i) => a + i.valor, 0) * 100) / 100;
    const totalConferido = Math.round(itens.filter((i) => i.jaLancado).reduce((a, i) => a + i.valor, 0) * 100) / 100;
    const totalFaltando = Math.round((totalFatura - totalConferido) * 100) / 100;

    return NextResponse.json({
      ok: true,
      nomeArquivo,
      cartaoId,
      cartaoNome,
      vencimentoFatura,
      resumo: {
        totalItens: itens.length,
        conferidos: itens.filter((i) => i.jaLancado).length,
        faltando: itens.filter((i) => !i.jaLancado).length,
        assinaturasDetectadas: itens.filter((i) => i.pareceAssinatura).length,
        totalFatura,
        totalConferido,
        totalFaltando,
      },
      itens,
    });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/fatura-cartao:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao analisar fatura do cartão.' }, { status: 500 });
  }
}
