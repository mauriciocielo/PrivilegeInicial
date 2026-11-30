import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { resolverChavesFinancasUsuario } from '../../../../lib/financas-pessoais';
import { ensureFinancasWealthTables } from '../../../../lib/financas-pessoais-wealth';
import {
  calcularScoreSaudeEPrevisao,
  ensureFinancasPremiumTables,
  gerarSugestoesTempoReal,
  materializarRecorrenciasDoMes,
  sincronizarContasFixasGoogleAgenda,
} from '../../../../lib/financas-pessoais-premium';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([ensureFinancasPremiumTables(), ensureFinancasWealthTables()]);
    const url = new URL(request.url);
    const mesParam = (url.searchParams.get('mes') || '').trim();
    const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : new Date().toISOString().slice(0, 7);

    const { primaryKey, allKeys, phone } = await resolverChavesFinancasUsuario(auth.session.userId);

    // Materializa recorrências do mês atual automaticamente (idempotente)
    if (mes === new Date().toISOString().slice(0, 7)) {
      await materializarRecorrenciasDoMes({
        ownerKey: primaryKey,
        allKeys,
        userId: auth.session.userId,
        phone,
        mes,
      }).catch(() => {});
    }

    const [lancsMes, metasRaw, recsRaw, sonhosRaw, regrasRaw, patRaw, divRaw, assinRaw, contasRaw, movContasRaw] =
      await Promise.all([
        db.$queryRawUnsafe<any[]>(
          `SELECT tipo, valor, categoria, status, conta_ou_cartao FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND data LIKE $2`,
          allKeys,
          `${mes}%`
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT categoria, limite_mensal FROM financas_pessoais_metas WHERE owner_key = ANY($1::text[])`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_recorrencias WHERE owner_key = ANY($1::text[]) ORDER BY dia_vencimento ASC`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_sonhos WHERE owner_key = ANY($1::text[]) ORDER BY created_at DESC`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_regras_cat WHERE owner_key = ANY($1::text[]) ORDER BY created_at DESC`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT valor_atual FROM financas_pessoais_patrimonio WHERE owner_key = ANY($1::text[]) AND classe <> 'day_trade'`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT saldo_devedor FROM financas_pessoais_dividas WHERE owner_key = ANY($1::text[])`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT resumo_matinal_ativo, resumo_matinal_hora FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
          auth.session.userId
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT * FROM financas_pessoais_contas_bancarias WHERE owner_key = ANY($1::text[]) ORDER BY created_at ASC`,
          allKeys
        ),
        db.$queryRawUnsafe<any[]>(
          `SELECT conta_ou_cartao, tipo, COALESCE(SUM(valor), 0) AS total
           FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND status = 'pago' AND conta_ou_cartao <> ''
           GROUP BY conta_ou_cartao, tipo`,
          allKeys
        ),
      ]);

    let entrou = 0;
    let saiu = 0;
    const catMap = new Map<string, number>();
    const pendentesLanc: Array<{ tipo: string; valor: number }> = [];

    for (const l of lancsMes) {
      const v = Number(l.valor || 0);
      if (l.status === 'pendente') {
        pendentesLanc.push({ tipo: String(l.tipo), valor: v });
      }
      if (l.tipo === 'receita') entrou += v;
      else {
        saiu += v;
        const c = String(l.categoria || 'Outros');
        catMap.set(c, (catMap.get(c) || 0) + v);
      }
    }

    // Recorrências ativas ainda não lançadas no mês entram na previsão de fim de mês
    const recsPendentes = [
      ...pendentesLanc,
      ...recsRaw
        .filter((r) => r.ativo && String(r.ultimo_mes_lancado || '') !== mes)
        .map((r) => ({ tipo: String(r.tipo || 'despesa'), valor: Number(r.valor || 0) })),
    ];

    const porCategoria = Array.from(catMap.entries())
      .map(([categoria, total]) => ({ categoria, total: Math.round(total * 100) / 100 }))
      .sort((a, b) => b.total - a.total);

    const metas = metasRaw.map((m) => {
      const cat = String(m.categoria);
      const limite = Number(m.limite_mensal || 0);
      const gasto = Math.round((catMap.get(cat) || 0) * 100) / 100;
      const pct = limite > 0 ? Math.round((gasto / limite) * 100) : 0;
      return { categoria: cat, limiteMensal: limite, gastoAtual: gasto, percentual: pct };
    });

    const totalAtivos = patRaw.reduce((a, p) => a + Number(p.valor_atual || 0), 0);
    const totalDividas = divRaw.reduce((a, d) => a + Number(d.saldo_devedor || 0), 0);
    const metasEstouradas = metas.filter((m) => m.percentual >= 100).length;

    const scoreInfo = calcularScoreSaudeEPrevisao({
      entrou,
      saiu,
      totalAtivos,
      totalDividas,
      metasEstouradas,
      recorrenciasPendentes: recsPendentes,
    });

    const sonhos = sonhosRaw.map((s) => {
      const alvo = Number(s.valor_alvo || 0);
      const atual = Number(s.valor_atual || 0);
      const pct = alvo > 0 ? Math.min(100, Math.round((atual / alvo) * 100)) : 0;
      let aporteMensalNecessario = 0;
      if (s.prazo_data && alvo > atual) {
        const mesesRest = Math.max(
          1,
          Math.ceil((Date.parse(`${s.prazo_data}T12:00:00Z`) - Date.now()) / (30 * 24 * 60 * 60 * 1000))
        );
        aporteMensalNecessario = Math.round(((alvo - atual) / mesesRest) * 100) / 100;
      }
      return {
        id: String(s.id),
        titulo: String(s.titulo),
        emoji: String(s.emoji || '🎯'),
        valorAlvo: alvo,
        valorAtual: atual,
        percentual: pct,
        prazoData: String(s.prazo_data || ''),
        aporteMensalNecessario,
      };
    });

    const sugestoesTempoReal = gerarSugestoesTempoReal({
      mes,
      entrou,
      saiu,
      porCategoria,
      metas,
      scoreInfo,
      sonhos,
      totalAtivos,
      totalDividas,
    });

    const contasBancarias = contasRaw.map((c) => {
      const nomeConta = String(c.nome || '').trim();
      const lowerNome = nomeConta.toLowerCase();
      const saldoInicial = Number(c.saldo_inicial || 0);
      let entradasConta = 0;
      let saidasConta = 0;
      for (const m of movContasRaw) {
        const mc = String(m.conta_ou_cartao || '').trim().toLowerCase();
        if (mc === lowerNome) {
          if (m.tipo === 'receita') entradasConta += Number(m.total || 0);
          else saidasConta += Number(m.total || 0);
        }
      }
      const saldoAtual = Math.round((saldoInicial + entradasConta - saidasConta) * 100) / 100;
      return {
        id: String(c.id),
        nome: nomeConta,
        banco: String(c.banco || ''),
        tipo: String(c.tipo || 'corrente'),
        saldoInicial,
        saldoAtual,
        cor: String(c.cor || '#600000'),
      };
    });

    return NextResponse.json({
      mes,
      scoreInfo,
      sugestoesTempoReal,
      contasBancarias,
      recorrencias: recsRaw.map((r) => ({
        id: String(r.id),
        tipo: r.tipo === 'receita' ? 'receita' : 'despesa',
        descricao: String(r.descricao),
        valor: Number(r.valor || 0),
        categoria: String(r.categoria || 'Contas Fixas'),
        formaPagamento: String(r.forma_pagamento || 'PIX'),
        contaOuCartao: String(r.conta_ou_cartao || ''),
        parcelasTotais: Number(r.parcelas_totais || 0),
        parcelasRestantes: Number(r.parcelas_restantes || 0),
        diaVencimento: Number(r.dia_vencimento || 5),
        ativo: Boolean(r.ativo),
        ultimoMesLancado: String(r.ultimo_mes_lancado || ''),
        noGoogleAgenda: Boolean(r.google_event_id),
      })),
      sonhos,
      regras: regrasRaw.map((r) => ({
        id: String(r.id),
        termo: String(r.termo),
        categoria: String(r.categoria),
      })),
      resumoMatinal: {
        ativo: assinRaw[0] ? assinRaw[0].resumo_matinal_ativo !== false : true,
        hora: Number(assinRaw[0]?.resumo_matinal_hora || 7),
      },
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/premium:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar recursos premium.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPremiumTables();
    const { primaryKey, allKeys, phone } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '');

    if (acao === 'conta_bancaria') {
      const rawNome = String(body?.nome || '').trim().slice(0, 60);
      const banco = String(body?.banco || '').trim().slice(0, 40);
      const tipo = ['corrente', 'poupanca', 'carteira'].includes(String(body?.tipo)) ? String(body.tipo) : 'corrente';
      const saldoInicial = Math.round((Number(body?.saldoInicial) || 0) * 100) / 100;
      const cor = String(body?.cor || '#600000').slice(0, 16);

      if (!rawNome) {
        return NextResponse.json({ error: 'Informe o nome da conta (ex.: Conta Cresol, Conta Sicredi).' }, { status: 400 });
      }

      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_contas_bancarias
          (id, owner_key, user_id, nome, banco, tipo, saldo_inicial, cor, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        rawNome,
        banco || rawNome.replace(/^conta\s+/i, ''),
        tipo,
        saldoInicial,
        cor
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'recorrencia') {
      const descricao = String(body?.descricao || '').trim().slice(0, 100);
      const valor = Math.round((Number(body?.valor) || 0) * 100) / 100;
      const tipo = body?.tipo === 'receita' ? 'receita' : 'despesa';
      const categoria = String(body?.categoria || (tipo === 'receita' ? 'Salário / Pró-labore' : 'Contas Fixas')).trim();
      const formaPagamento = String(body?.formaPagamento || 'PIX').trim();
      const contaOuCartao = String(body?.contaOuCartao || '').trim().slice(0, 60);
      const parcelasRestantes = Math.max(0, Math.min(240, Math.floor(Number(body?.parcelasRestantes) || 0)));
      const diaVencimento = Math.min(31, Math.max(1, Number(body?.diaVencimento) || 5));

      if (!descricao || valor <= 0) {
        return NextResponse.json({ error: 'Informe descrição e valor maior que zero.' }, { status: 400 });
      }

      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_recorrencias
          (id, owner_key, user_id, tipo, descricao, valor, categoria, forma_pagamento, conta_ou_cartao, parcelas_totais, parcelas_restantes, dia_vencimento, ativo, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE, NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        tipo,
        descricao,
        valor,
        categoria,
        formaPagamento,
        contaOuCartao,
        parcelasRestantes,
        parcelasRestantes,
        diaVencimento
      );

      if (body?.lancarMesAtual) {
        await materializarRecorrenciasDoMes({
          ownerKey: primaryKey,
          allKeys,
          userId: auth.session.userId,
          phone,
          mes: new Date().toISOString().slice(0, 7),
        });
      }

      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'sonho') {
      const titulo = String(body?.titulo || '').trim().slice(0, 80);
      const valorAlvo = Math.round((Number(body?.valorAlvo) || 0) * 100) / 100;
      const valorAtual = Math.max(0, Math.round((Number(body?.valorAtual) || 0) * 100) / 100);
      const prazoData = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.prazoData || '')) ? String(body.prazoData) : '';
      const emoji = String(body?.emoji || '🎯').slice(0, 6);

      if (!titulo || valorAlvo <= 0) {
        return NextResponse.json({ error: 'Informe o nome da meta e o valor alvo.' }, { status: 400 });
      }

      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_sonhos
          (id, owner_key, user_id, titulo, emoji, valor_alvo, valor_atual, prazo_data, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        titulo,
        emoji,
        valorAlvo,
        valorAtual,
        prazoData
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'aportar_sonho') {
      const id = String(body?.id || '').trim();
      const valorAporte = Math.round((Number(body?.valor) || 0) * 100) / 100;
      if (!id || valorAporte <= 0) {
        return NextResponse.json({ error: 'Informe um valor de aporte válido.' }, { status: 400 });
      }
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_sonhos SET valor_atual = valor_atual + $1, updated_at = NOW()
         WHERE id = $2 AND owner_key = ANY($3::text[])`,
        valorAporte,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    if (acao === 'regra') {
      const termo = String(body?.termo || '').trim().toLowerCase().slice(0, 60);
      const categoria = String(body?.categoria || '').trim().slice(0, 40);
      if (termo.length < 2 || !categoria) {
        return NextResponse.json({ error: 'Informe uma palavra-chave (mín. 2 letras) e a categoria.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_regras_cat (id, owner_key, termo, categoria, created_at)
         VALUES ($1, $2, $3, $4, NOW())`,
        id,
        primaryKey,
        termo,
        categoria
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'sincronizar_google_agenda') {
      const resSync = await sincronizarContasFixasGoogleAgenda({
        userId: auth.session.userId,
        allKeys,
      });
      return NextResponse.json({ ok: true, ...resSync });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/premium:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar item.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPremiumTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '');

    if (acao === 'resumo_matinal') {
      const ativo = Boolean(body?.ativo);
      const hora = Math.min(11, Math.max(5, Number(body?.hora) || 7));
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas
         SET resumo_matinal_ativo = $1, resumo_matinal_hora = $2, updated_at = NOW()
         WHERE user_id = $3`,
        ativo,
        hora,
        auth.session.userId
      );
      return NextResponse.json({ ok: true, ativo, hora });
    }

    if (acao === 'toggle_recorrencia' && body?.id) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_recorrencias SET ativo = NOT ativo WHERE id = $1 AND owner_key = ANY($2::text[])`,
        String(body.id),
        allKeys
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação PATCH inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/premium:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar configuração.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasPremiumTables();
    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const tipo = (url.searchParams.get('tipo') || '').trim();
    const id = (url.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    if (tipo === 'recorrencia') {
      await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_recorrencias WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys
      );
    } else if (tipo === 'sonho') {
      await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_sonhos WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys
      );
    } else if (tipo === 'regra') {
      await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_regras_cat WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys
      );
    } else if (tipo === 'conta_bancaria') {
      await db.$executeRawUnsafe(
        `DELETE FROM financas_pessoais_contas_bancarias WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys
      );
    } else {
      return NextResponse.json({ error: 'Tipo inválido.' }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/premium:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao excluir item.' }, { status: 500 });
  }
}
