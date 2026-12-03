import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensureFinancasPessoaisTables,
  resolverChavesFinancasUsuario,
} from '../../../../lib/financas-pessoais';
import { ensureFinancasPremiumTables } from '../../../../lib/financas-pessoais-premium';
import { ensureFinancasWealthTables } from '../../../../lib/financas-pessoais-wealth';
import { ensurePremiumPlusTables } from '../../../../lib/financas-pessoais-premium-plus';
import {
  auditarCodigoAntiGolpeEstruturado,
  detectarGastoCompartilhadoTexto,
  ensureSuperpoderesTables,
  registrarItensMercadoEMedirInflacao,
} from '../../../../lib/financas-pessoais-superpoderes';

export const dynamic = 'force-dynamic';

const PADROES_ASSINATURA =
  /\b(netflix|spotify|amazon|prime|disney|hbo|max|globoplay|paramount|apple|icloud|google\s*one|youtube|canva|chatgpt|academia|smart\s*fit|tarifa|anuidade|cesta\s+de\s+servi[cç]os|pacote\s+de\s+servi[cç]os|seguro\s+cart[aã]o|clube|internet|vivo|claro|tim|oi|sky)\b/i;

function hojeIso(): string {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * GET /api/financas-pessoais/superpoderes?mes=YYYY-MM
 * Retorna Caçador de Assinaturas, Radar de Inflação Pessoal, Acerto Justo do Casal e Modo Viagem.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([
      ensureFinancasPessoaisTables(),
      ensureFinancasPremiumTables(),
      ensureFinancasWealthTables(),
      ensurePremiumPlusTables(),
      ensureSuperpoderesTables(),
    ]);

    const { allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const url = new URL(request.url);
    const mesParam = (url.searchParams.get('mes') || '').trim();
    const mes = /^\d{4}-\d{2}$/.test(mesParam) ? mesParam : new Date().toISOString().slice(0, 7);

    const [
      recorrenciasRaw,
      assinCartaoRaw,
      lancs90dRaw,
      itensMercadoRaw,
      perfilRaw,
      lancsMesDespesaRaw,
      viagensRaw,
      pedidosContadorRaw,
    ] = await Promise.all([
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, descricao, valor, dia_vencimento FROM financas_pessoais_recorrencias
           WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa'`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, nome, valor_mensal, dia_cobranca, categoria FROM financas_pessoais_assinaturas_cartao
           WHERE owner_key = ANY($1::text[]) AND ativa = TRUE`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, descricao, valor, categoria, data FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND created_at >= NOW() - INTERVAL '90 days'
           ORDER BY data DESC LIMIT 350`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, produto_norm, produto_nome, preco_unitario, local, data
           FROM financas_pessoais_itens_mercado
           WHERE owner_key = ANY($1::text[])
           ORDER BY data DESC, created_at DESC LIMIT 400`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT nome_preferido, renda_mensal, conjuge_nome, conjuge_telefone
           FROM financas_pessoais_perfil
           WHERE owner_key = ANY($1::text[]) LIMIT 1`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, valor, descricao, categoria, data, pago_por, phone, compartilhado
           FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND data LIKE $2 AND COALESCE(escopo, 'pf') = 'pf'
           ORDER BY data DESC, created_at DESC`,
          allKeys,
          `${mes}%`
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, destino, orcamento, inicio, fim, ativa
           FROM financas_pessoais_viagens
           WHERE owner_key = ANY($1::text[])
           ORDER BY ativa DESC, created_at DESC LIMIT 20`,
          allKeys
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(
          `SELECT id, tipo, resumo, status, prazo_em, responsavel, created_at
           FROM financas_pessoais_pedidos_contador
           WHERE owner_key = ANY($1::text[])
           ORDER BY created_at DESC LIMIT 10`,
          allKeys
        )
        .catch(() => []),
    ]);

    // 1. Caçador de Assinaturas & Tarifas
    const mapaAssin = new Map<
      string,
      {
        nome: string;
        valor: number;
        tipo: 'tarifa' | 'assinatura' | 'plano';
        origem: string;
        vezes: number;
        scriptRenegociacao: string;
      }
    >();

    const registrarAssinatura = (desc: string, valor: number, origem: string, forcar = false) => {
      if (!desc || valor <= 0) return;
      if (!forcar && !PADROES_ASSINATURA.test(desc)) return;
      const chave = desc
        .toLowerCase()
        .replace(/\s+\(\d+\/\d+\)$/, '')
        .replace(/\.(com|net)(\.br)?\b/g, '')
        .replace(/[^a-zà-ÿ0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 32);
      const tipo: 'tarifa' | 'assinatura' | 'plano' = /\b(tarifa|anuidade|cesta|pacote|seguro)\b/i.test(desc)
        ? 'tarifa'
        : /\b(internet|vivo|claro|tim|oi|sky)\b/i.test(desc)
          ? 'plano'
          : 'assinatura';
      const scriptRenegociacao =
        tipo === 'tarifa'
          ? 'Olá! Gostaria de migrar minha conta para o Pacote de Serviços Essenciais (gratuito pela Resolução CMN 3.919) e solicitar o estorno/isenção da tarifa ou anuidade cobrada.'
          : tipo === 'plano'
            ? `Olá! Pago R$ ${valor.toFixed(2)}/mês no plano ${desc} e recebi oferta menor da concorrência. Conseguem aplicar um desconto de retenção de 25% para eu continuar?`
            : `Olá! Gostaria de verificar opções de plano anual com desconto ou solicitar o cancelamento da assinatura ${desc} antes da próxima renovação.`;

      const atual = mapaAssin.get(chave);
      if (atual) {
        atual.vezes++;
        atual.valor = Math.max(atual.valor, valor);
      } else {
        mapaAssin.set(chave, {
          nome: desc,
          valor: Math.round(valor * 100) / 100,
          tipo,
          origem,
          vezes: 1,
          scriptRenegociacao,
        });
      }
    };

    for (const a of assinCartaoRaw) {
      registrarAssinatura(String(a.nome || '').trim(), Number(a.valor_mensal || 0), 'Cartão', true);
    }
    for (const r of recorrenciasRaw) {
      registrarAssinatura(String(r.descricao || '').trim(), Number(r.valor || 0), 'Conta Fixa', false);
    }
    for (const l of lancs90dRaw) {
      registrarAssinatura(String(l.descricao || '').trim(), Number(l.valor || 0), 'Extrato 90d', false);
    }

    const listaAssinaturas = Array.from(mapaAssin.values()).sort((a, b) => b.valor - a.valor);
    const totalAssinaturasMensal = Math.round(listaAssinaturas.reduce((acc, i) => acc + i.valor, 0) * 100) / 100;

    // 2. Radar de Inflação Pessoal
    const porProduto = new Map<string, Array<{ nome: string; preco: number; data: string; local: string }>>();
    for (const r of itensMercadoRaw) {
      const k = String(r.produto_norm || '');
      if (!k) continue;
      const arr = porProduto.get(k) || [];
      arr.push({
        nome: String(r.produto_nome || ''),
        preco: Number(r.preco_unitario || 0),
        data: String(r.data || ''),
        local: String(r.local || ''),
      });
      porProduto.set(k, arr);
    }

    const comparativos: Array<{
      produto: string;
      precoAtual: number;
      precoAnterior: number;
      dataAtual: string;
      dataAnterior: string;
      localAtual: string;
      variacaoPct: number;
    }> = [];
    for (const arr of porProduto.values()) {
      if (arr.length < 2) continue;
      const atual = arr[0];
      const anterior = arr[1];
      if (anterior.preco > 0) {
        const variacaoPct = Math.round(((atual.preco - anterior.preco) / anterior.preco) * 1000) / 10;
        comparativos.push({
          produto: atual.nome,
          precoAtual: atual.preco,
          precoAnterior: anterior.preco,
          dataAtual: atual.data,
          dataAnterior: anterior.data,
          localAtual: atual.local,
          variacaoPct,
        });
      }
    }
    comparativos.sort((a, b) => b.variacaoPct - a.variacaoPct);
    const mediaVariacaoPct =
      comparativos.length > 0
        ? Math.round((comparativos.reduce((acc, c) => acc + c.variacaoPct, 0) / comparativos.length) * 10) / 10
        : 0;

    // 3. Acerto Justo Casal / Sócios
    const nomeA = String(perfilRaw[0]?.nome_preferido || 'Titular');
    const nomeB = String(perfilRaw[0]?.conjuge_nome || 'Cônjuge / Parceiro(a)');
    const foneB = String(perfilRaw[0]?.conjuge_telefone || '').replace(/\D/g, '').slice(-8);

    const lancsMesLista = lancsMesDespesaRaw.map((l) => {
      const compartilhadoExplicito = Boolean(l.compartilhado);
      const compartilhadoTexto = detectarGastoCompartilhadoTexto(String(l.descricao || ''));
      const pagador8 = String(l.pago_por || l.phone || '').replace(/\D/g, '').slice(-8);
      const pagador: 'A' | 'B' = foneB && pagador8 && pagador8 === foneB ? 'B' : 'A';
      return {
        id: String(l.id),
        data: String(l.data || ''),
        descricao: String(l.descricao || ''),
        categoria: String(l.categoria || ''),
        valor: Number(l.valor || 0),
        compartilhado: compartilhadoExplicito || compartilhadoTexto,
        pagador,
        pagadorNome: pagador === 'B' ? nomeB : nomeA,
      };
    });

    const itensCompartilhados = lancsMesLista.filter((l) => l.compartilhado);
    const totalA = Math.round(
      itensCompartilhados.filter((i) => i.pagador === 'A').reduce((acc, i) => acc + i.valor, 0) * 100
    ) / 100;
    const totalB = Math.round(
      itensCompartilhados.filter((i) => i.pagador === 'B').reduce((acc, i) => acc + i.valor, 0) * 100
    ) / 100;
    const totalCasal = Math.round((totalA + totalB) * 100) / 100;
    const cota5050 = Math.round((totalCasal / 2) * 100) / 100;
    const diferenca5050 = Math.round(Math.abs(totalA - cota5050) * 100) / 100;

    // 4. Modo Viagem 360° (com totais por viagem)
    const viagemIds = viagensRaw.map((v) => String(v.id));
    const gastosViagemRaw =
      viagemIds.length > 0
        ? await db
            .$queryRawUnsafe<any[]>(
              `SELECT viagem_id, categoria, COALESCE(SUM(valor), 0)::float AS total, COUNT(*)::int AS qtd
               FROM financas_pessoais_lancamentos
               WHERE owner_key = ANY($1::text[]) AND viagem_id = ANY($2::text[]) AND tipo = 'despesa'
               GROUP BY viagem_id, categoria`,
              allKeys,
              viagemIds
            )
            .catch(() => [])
        : [];

    const viagens = viagensRaw.map((v) => {
      const vid = String(v.id);
      const cats = gastosViagemRaw
        .filter((g) => String(g.viagem_id) === vid)
        .map((g) => ({ categoria: String(g.categoria || 'Outros'), total: Number(g.total || 0), qtd: Number(g.qtd || 0) }))
        .sort((a, b) => b.total - a.total);
      const totalGasto = Math.round(cats.reduce((acc, c) => acc + c.total, 0) * 100) / 100;
      const orcamento = Number(v.orcamento || 0);
      return {
        id: vid,
        destino: String(v.destino || 'Viagem'),
        orcamento,
        inicio: String(v.inicio || ''),
        fim: v.fim ? String(v.fim) : null,
        ativa: Boolean(v.ativa),
        totalGasto,
        pctOrcamento: orcamento > 0 ? Math.round((totalGasto / orcamento) * 100) : 0,
        categorias: cats,
      };
    });

    return NextResponse.json({
      mes,
      assinaturas: {
        itens: listaAssinaturas,
        totalMensal: totalAssinaturasMensal,
        totalAnual: Math.round(totalAssinaturasMensal * 12 * 100) / 100,
        economiaAlvoMensal: Math.round(totalAssinaturasMensal * 0.25 * 100) / 100,
      },
      inflacaoPessoal: {
        mediaVariacaoPct,
        totalRegistros: itensMercadoRaw.length,
        comparativos,
        itensRecentes: itensMercadoRaw.slice(0, 20).map((r) => ({
          id: String(r.id),
          nome: String(r.produto_nome || ''),
          preco: Number(r.preco_unitario || 0),
          local: String(r.local || ''),
          data: String(r.data || ''),
        })),
      },
      acertoCasal: {
        mes,
        nomeA,
        nomeB,
        totalA,
        totalB,
        totalGeral: totalCasal,
        cotaJusta5050: cota5050,
        diferencaPix: diferenca5050,
        quemPaga: diferenca5050 >= 0.05 ? (totalA < cota5050 ? nomeA : nomeB) : null,
        quemRecebe: diferenca5050 >= 0.05 ? (totalA < cota5050 ? nomeB : nomeA) : null,
        itensCompartilhados,
        despesasMesParaMarcar: lancsMesLista.slice(0, 15),
      },
      viagens: {
        ativa: viagens.find((v) => v.ativa) || null,
        historico: viagens.filter((v) => !v.ativa),
      },
      pedidosContador: pedidosContadorRaw.map((p) => ({
        id: String(p.id),
        tipo: String(p.tipo || ''),
        resumo: String(p.resumo || ''),
        status: String(p.status || 'novo'),
        responsavel: String(p.responsavel || ''),
        createdAt: p.created_at,
      })),
    });
  } catch (err) {
    captureError(err);
    return NextResponse.json({ error: 'Erro ao carregar Central de Superpoderes do Léo.' }, { status: 500 });
  }
}

/**
 * POST /api/financas-pessoais/superpoderes
 * Ações: auditar_antigolpe | registrar_itens_mercado | toggle_compartilhado | iniciar_viagem | encerrar_viagem
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await Promise.all([
      ensureFinancasPessoaisTables(),
      ensurePremiumPlusTables(),
      ensureSuperpoderesTables(),
    ]);

    const { primaryKey, allKeys } = await resolverChavesFinancasUsuario(auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const acao = String(body.acao || '').trim();

    if (acao === 'auditar_antigolpe') {
      const codigo = String(body.codigo || '').trim();
      if (!codigo) {
        return NextResponse.json({ error: 'Cole o código Pix, linha digitável do boleto ou CNPJ.' }, { status: 400 });
      }
      const resultado = await auditarCodigoAntiGolpeEstruturado(codigo);
      return NextResponse.json({ ok: true, resultado });
    }

    if (acao === 'registrar_itens_mercado') {
      const itens = Array.isArray(body.itens)
        ? body.itens
            .map((i: any) => ({ nome: String(i?.nome || '').trim(), preco: Number(i?.preco || 0) }))
            .filter((i: { nome: string; preco: number }) => i.nome && i.preco > 0)
        : [];
      if (itens.length === 0) {
        return NextResponse.json({ error: 'Informe ao menos um produto com preço válido.' }, { status: 400 });
      }
      const alertas = await registrarItensMercadoEMedirInflacao({
        ownerKey: primaryKey,
        itens,
        local: String(body.local || '').trim(),
        data: /^\d{4}-\d{2}-\d{2}$/.test(String(body.data || '')) ? String(body.data) : hojeIso(),
      });
      return NextResponse.json({ ok: true, registrados: itens.length, alertas });
    }

    if (acao === 'toggle_compartilhado') {
      const id = String(body.lancamentoId || '').trim();
      const compartilhado = Boolean(body.compartilhado);
      if (!id) return NextResponse.json({ error: 'ID do lançamento é obrigatório.' }, { status: 400 });
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_lancamentos SET compartilhado = $1
         WHERE id = $2 AND owner_key = ANY($3::text[])`,
        compartilhado,
        id,
        allKeys
      );
      return NextResponse.json({ ok: true, id, compartilhado });
    }

    if (acao === 'iniciar_viagem') {
      const destino = String(body.destino || '').trim().slice(0, 80);
      const orcamento = Math.max(0, Number(body.orcamento || 0));
      if (!destino) return NextResponse.json({ error: 'Informe o destino da viagem.' }, { status: 400 });

      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_viagens SET ativa = FALSE, fim = $1
         WHERE owner_key = ANY($2::text[]) AND ativa = TRUE`,
        hojeIso(),
        allKeys
      );
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_viagens (id, owner_key, destino, orcamento, inicio, ativa, created_at)
         VALUES ($1, $2, $3, $4, $5, TRUE, NOW())`,
        id,
        primaryKey,
        destino,
        orcamento,
        hojeIso()
      );
      return NextResponse.json({ ok: true, id, destino, orcamento });
    }

    if (acao === 'encerrar_viagem') {
      const viagemId = String(body.viagemId || '').trim();
      if (viagemId) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_viagens SET ativa = FALSE, fim = $1
           WHERE id = $2 AND owner_key = ANY($3::text[])`,
          hojeIso(),
          viagemId,
          allKeys
        );
      } else {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_viagens SET ativa = FALSE, fim = $1
           WHERE owner_key = ANY($2::text[]) AND ativa = TRUE`,
          hojeIso(),
          allKeys
        );
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err) {
    captureError(err);
    return NextResponse.json({ error: 'Erro ao executar superpoder do Léo.' }, { status: 500 });
  }
}
