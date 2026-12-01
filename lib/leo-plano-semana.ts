// ============================================================
// PRIVILEGE LÉO — PLANO DA SEMANA (DOMINGO), SALÁRIO x CONTAS E META SUGERIDA
// ============================================================
// Domingo de manhã, junto do bom dia: o que vence e o que está na agenda nos próximos 7 dias,
// quanto dá para gastar por dia até o fim do mês, aviso se o salário chega depois das contas
// e uma meta sugerida a partir do próprio histórico do cliente.

import db from './prisma';

const fmtBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function somarDias(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);
}
function diasNoMes(iso: string): number {
  return new Date(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), 0)).getUTCDate();
}
function rotuloDia(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return `${DIAS_CURTOS[d.getUTCDay()]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Data em que uma conta de "dia X" vence no mês da data informada (dia 31 vira o último dia do mês). */
export function vencimentoNoMes(diaVencimento: number, refIso: string): string {
  const dia = Math.min(diasNoMes(refIso), Math.max(1, Math.round(diaVencimento)));
  return `${refIso.slice(0, 7)}-${String(dia).padStart(2, '0')}`;
}

/** Próximo dia de pagamento (hoje conta) a partir de hoje. */
export function proximoPagamento(diaPagamento: number, hojeIso: string): string {
  const esteMes = vencimentoNoMes(diaPagamento, hojeIso);
  if (esteMes >= hojeIso) return esteMes;
  const proxMesRef = somarDias(`${hojeIso.slice(0, 7)}-01`, 32);
  return vencimentoNoMes(diaPagamento, proxMesRef);
}

/** Contas fixas (dia de vencimento) que caem entre duas datas, inclusive. */
export function contasNoPeriodo(
  recorrencias: Array<{ descricao: string; valor: number; dia_vencimento: number }>,
  deIso: string,
  ateIso: string
): Array<{ descricao: string; valor: number; data: string }> {
  const out: Array<{ descricao: string; valor: number; data: string }> = [];
  for (let d = deIso; d <= ateIso; d = somarDias(d, 1)) {
    for (const r of recorrencias) {
      if (vencimentoNoMes(Number(r.dia_vencimento || 0), d) === d) {
        out.push({ descricao: r.descricao, valor: Number(r.valor || 0), data: d });
      }
    }
  }
  return out;
}

/**
 * Meta sugerida: a categoria variável em que a pessoa mais gasta, com 10% a menos que a média
 * dos meses fechados (mínimo 2 meses e média de R$ 100). Categorias com meta já definida ficam de fora.
 */
export function sugerirMeta(
  gastosPorMes: Array<{ mes: string; categoria: string; total: number }>,
  categoriasComMeta: string[]
): { categoria: string; media: number; sugerida: number } | null {
  const fixas = /^(contas?\s+fixas?|moradia|aluguel|financiamento|impostos?|transfer[eê]ncias?|investimentos?)$/i;
  const comMeta = new Set(categoriasComMeta.map((c) => c.toLowerCase()));
  const meses = new Set(gastosPorMes.map((g) => g.mes));
  if (meses.size < 2) return null;
  const porCat = new Map<string, number>();
  for (const g of gastosPorMes) {
    if (fixas.test(g.categoria.trim()) || comMeta.has(g.categoria.toLowerCase())) continue;
    porCat.set(g.categoria, (porCat.get(g.categoria) || 0) + Number(g.total || 0));
  }
  const top = Array.from(porCat.entries()).sort((a, b) => b[1] - a[1])[0];
  if (!top) return null;
  const media = top[1] / meses.size;
  if (media < 100) return null;
  return { categoria: top[0], media, sugerida: Math.max(10, Math.round((media * 0.9) / 10) * 10) };
}

export interface DadosPlanoSemana {
  primeiroNome: string;
  hojeIso: string;
  contas: Array<{ descricao: string; valor: number; data: string }>;
  compromissos: Array<{ titulo: string; data_hora_iso: string }>;
  /** Quanto ainda dá para gastar no mês (renda ou entradas menos o que já saiu e está agendado). */
  disponivelMes: number | null;
  /** Salário: próxima data e contas que vencem antes dela. */
  salario: { data: string; contasAntes: number; qtdContasAntes: number; falta: number | null } | null;
  metaSugerida: { categoria: string; media: number; sugerida: number } | null;
}

export function montarTextoPlanoSemana(d: DadosPlanoSemana): string {
  const fim = somarDias(d.hojeIso, 7);
  const blocos: string[] = [`🗓️ *Seu plano da semana, ${d.primeiroNome}* (${rotuloDia(somarDias(d.hojeIso, 1))} a ${rotuloDia(fim)})`];

  if (d.contas.length > 0) {
    const total = d.contas.reduce((s, c) => s + c.valor, 0);
    blocos.push('', `🔔 *Vence na semana (${fmtBRL(total)}):*`, ...d.contas.map((c) => `• ${rotuloDia(c.data)}: ${c.descricao} — ${fmtBRL(c.valor)}`));
  } else {
    blocos.push('', `🔔 Nenhuma conta fixa vence esta semana.`);
  }

  if (d.compromissos.length > 0) {
    blocos.push(
      '',
      `📅 *Agenda:*`,
      ...d.compromissos.slice(0, 8).map((c) => {
        const h = String(c.data_hora_iso).slice(11, 16);
        return `• ${rotuloDia(String(c.data_hora_iso).slice(0, 10))}${h && h !== '00:00' ? ` às ${h}` : ''}: ${c.titulo}`;
      })
    );
  }

  if (d.disponivelMes !== null) {
    const diasRestantes = diasNoMes(d.hojeIso) - Number(d.hojeIso.slice(8, 10)) + 1;
    if (d.disponivelMes > 0) {
      const porDia = d.disponivelMes / diasRestantes;
      blocos.push(
        '',
        `💰 *Para fechar o mês no azul:* até *${fmtBRL(porDia)} por dia* (${fmtBRL(porDia * Math.min(7, diasRestantes))} na semana).`
      );
    } else {
      blocos.push('', `⚠️ *Atenção:* o mês já está ${fmtBRL(Math.abs(d.disponivelMes))} no vermelho, contando as contas agendadas. Esta semana, só o essencial.`);
    }
  }

  if (d.salario && d.salario.qtdContasAntes > 0) {
    const dias = Math.round((Date.parse(`${d.salario.data}T12:00:00Z`) - Date.parse(`${d.hojeIso}T12:00:00Z`)) / 86400000);
    blocos.push(
      '',
      `💼 *Salário x contas:* seu pagamento cai ${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`} (${rotuloDia(d.salario.data)}). Antes disso vencem ${d.salario.qtdContasAntes} conta(s), ${fmtBRL(d.salario.contasAntes)}.` +
        (d.salario.falta && d.salario.falta > 0 ? ` Pelo que está lançado, *faltam ${fmtBRL(d.salario.falta)}*: vale segurar os gastos ou negociar a data.` : '')
    );
  }

  if (d.metaSugerida) {
    blocos.push(
      '',
      `🎯 *Meta sugerida:* ${d.metaSugerida.categoria} em *${fmtBRL(d.metaSugerida.sugerida)}/mês* (sua média é ${fmtBRL(d.metaSugerida.media)}).`,
      `Para ativar, responda: _"Meta de ${d.metaSugerida.categoria} ${d.metaSugerida.sugerida}"_`
    );
  }

  blocos.push('', `Boa semana! Qualquer gasto, me manda por texto ou áudio. 💪`);
  return blocos.join('\n');
}

/** Junta os dados do cliente e devolve o texto do plano da semana. */
export async function montarPlanoDaSemana(p: {
  keys: string[];
  primeiroNome: string;
  hojeIso: string;
  rendaMensal: number;
  diaPagamento: number;
}): Promise<string> {
  const fim = somarDias(p.hojeIso, 7);
  const mes = p.hojeIso.slice(0, 7);
  const tresMesesAtras = `${somarDias(`${mes}-01`, -85).slice(0, 7)}-01`;
  const [recorrencias, codigos, agenda, lancsMes, historico, metas] = await Promise.all([
    db
      .$queryRawUnsafe<Array<{ descricao: string; valor: number; dia_vencimento: number }>>(
        `SELECT descricao, valor, dia_vencimento FROM financas_pessoais_recorrencias
         WHERE owner_key = ANY($1::text[]) AND ativo = TRUE AND tipo = 'despesa'`,
        p.keys
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ descricao: string; valor: any; vencimento: string }>>(
        `SELECT descricao, valor, vencimento FROM financas_pessoais_codigos_pagamento
         WHERE owner_key = ANY($1::text[]) AND pago = FALSE AND vencimento > $2 AND vencimento <= $3`,
        p.keys,
        p.hojeIso,
        fim
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ titulo: string; data_hora_iso: string }>>(
        `SELECT titulo, data_hora_iso FROM financas_pessoais_lembretes
         WHERE owner_key = ANY($1::text[]) AND concluido = FALSE AND data_hora_iso > $2 AND data_hora_iso <= $3
         ORDER BY data_hora_iso ASC LIMIT 10`,
        p.keys,
        `${p.hojeIso}T23:59`,
        `${fim}T23:59`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ tipo: string; valor: number; status: string }>>(
        `SELECT tipo, valor, status FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND data LIKE $2`,
        p.keys,
        `${mes}%`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ mes: string; categoria: string; total: number }>>(
        `SELECT LEFT(data, 7) AS mes, categoria, COALESCE(SUM(valor), 0)::float AS total
         FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND tipo = 'despesa' AND data >= $2 AND data < $3
         GROUP BY 1, 2`,
        p.keys,
        tresMesesAtras,
        `${mes}-01`
      )
      .catch(() => []),
    db
      .$queryRawUnsafe<Array<{ categoria: string }>>(`SELECT categoria FROM financas_pessoais_metas WHERE owner_key = ANY($1::text[])`, p.keys)
      .catch(() => []),
  ]);

  const contas = [
    ...contasNoPeriodo(recorrencias, somarDias(p.hojeIso, 1), fim),
    ...codigos.map((c) => ({ descricao: c.descricao, valor: Number(c.valor || 0), data: String(c.vencimento).slice(0, 10) })),
  ].sort((a, b) => a.data.localeCompare(b.data));

  let entrou = 0;
  let saiu = 0;
  let saiuPago = 0;
  for (const l of lancsMes) {
    const v = Number(l.valor || 0);
    if (l.tipo === 'receita') entrou += v;
    else {
      saiu += v;
      if (l.status !== 'pendente') saiuPago += v;
    }
  }
  const base = Math.max(entrou, p.rendaMensal || 0);
  const disponivelMes = base > 0 ? base - saiu : null;

  let salario: DadosPlanoSemana['salario'] = null;
  if (p.rendaMensal > 0 && p.diaPagamento >= 1 && p.diaPagamento <= 31) {
    const dataSal = proximoPagamento(p.diaPagamento, p.hojeIso);
    const antes = contasNoPeriodo(recorrencias, p.hojeIso, somarDias(dataSal, -1));
    const totalAntes = antes.reduce((s, c) => s + c.valor, 0);
    // "Falta" só com entradas lançadas de verdade: sem elas não dá para saber o saldo
    const saldoReal = entrou > 0 ? entrou - saiuPago : null;
    salario = {
      data: dataSal,
      contasAntes: totalAntes,
      qtdContasAntes: antes.length,
      falta: saldoReal !== null && totalAntes > saldoReal ? totalAntes - saldoReal : null,
    };
  }

  return montarTextoPlanoSemana({
    primeiroNome: p.primeiroNome,
    hojeIso: p.hojeIso,
    contas,
    compromissos: agenda,
    disponivelMes,
    salario,
    metaSugerida: sugerirMeta(historico, metas.map((m) => m.categoria)),
  });
}

/**
 * Aviso antecipado para o bom dia: contas que vencem nos próximos 3 dias, antes do salário,
 * maiores que o saldo lançado. null quando não há risco ou faltam dados.
 */
export function alertaSalarioContas(p: {
  hojeIso: string;
  diaPagamento: number;
  rendaMensal: number;
  entrouMes: number;
  saiuPagoMes: number;
  recorrencias: Array<{ descricao: string; valor: number; dia_vencimento: number }>;
}): string | null {
  if (!(p.rendaMensal > 0) || !(p.entrouMes > 0) || p.diaPagamento < 1 || p.diaPagamento > 31) return null;
  const dataSal = proximoPagamento(p.diaPagamento, p.hojeIso);
  const ate = [somarDias(p.hojeIso, 3), somarDias(dataSal, -1)].sort()[0];
  if (ate < p.hojeIso) return null;
  const contas = contasNoPeriodo(p.recorrencias, p.hojeIso, ate);
  const total = contas.reduce((s, c) => s + c.valor, 0);
  const saldo = p.entrouMes - p.saiuPagoMes;
  if (total <= 0 || total <= saldo) return null;
  return `⚠️ Até ${rotuloDia(ate)} vencem ${fmtBRL(total)} em contas e o salário só cai ${rotuloDia(dataSal)}. Pelo lançado, faltam *${fmtBRL(total - Math.max(0, saldo))}*.`;
}
