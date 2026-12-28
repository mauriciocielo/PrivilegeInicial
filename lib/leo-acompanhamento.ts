import db from './prisma';
import { hojeBrasilia } from './nfse/dps';
import { valorSoltoDaMensagem } from './leo-valor-solto';

export const reais = (v: number) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const br = (iso: string) => iso.split('-').reverse().join('/');
const soma = (itens: {valor: number}[]) => itens.reduce((s, x) => s + Math.round(Number(x.valor) * 100), 0) / 100;
export function diaNoMes(mes: string, dia: number, deslocamento = 0) {
  const [ano, m] = mes.split('-').map(Number);
  const fim = new Date(Date.UTC(ano, m + deslocamento, 0));
  fim.setUTCDate(Math.min(fim.getUTCDate(), dia));
  return fim.toISOString().slice(0, 10);
}
export function proximoPagamento(hoje: string, dia: number) {
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return null;
  const data = diaNoMes(hoje, dia);
  return data > hoje ? data : diaNoMes(hoje, dia, 1);
}

type Movimento = {
  data: string; descricao: string; categoria: string; tipo: string; valor: number; status: string;
  forma_pagamento: string; semDocumento: boolean; semValor: boolean;
};
export async function movimentosPf(keys: string[], inicio: string, fim: string) {
  return db.$queryRawUnsafe<Movimento[]>(
    `SELECT data,descricao,categoria,tipo,valor,status,forma_pagamento,
       (dedutivel_irpf AND comprovante_data IS NULL AND valor>0) AS "semDocumento",
       (dedutivel_irpf AND comprovante_data IS NOT NULL AND valor=0) AS "semValor"
     FROM financas_pessoais_lancamentos
     WHERE owner_key=ANY($1::text[]) AND escopo='pf' AND data BETWEEN $2 AND $3
       AND COALESCE(origem,'') NOT LIKE 'transferencia%' AND categoria !~* '^transfer[êe]ncia'
     ORDER BY data DESC, created_at DESC`, keys, inicio, fim
  );
}

export function consolidar(linhas: Movimento[]) {
  const pagos = linhas.filter(l => l.status === 'pago' && Number(l.valor) > 0);
  const despesas = pagos.filter(l => l.tipo === 'despesa');
  const entrou = soma(pagos.filter(l => l.tipo === 'receita'));
  const saiu = soma(despesas);
  const cat = new Map<string, number>();
  for (const l of despesas) cat.set(l.categoria, (cat.get(l.categoria) || 0) + Math.round(l.valor * 100));
  const porCategoria = Array.from(cat, ([categoria,v]) => ({ categoria, total: v/100 })).sort((a,b) => b.total-a.total);
  return { entrou, saiu, saldo: entrou-saiu, porCategoria, pagos };
}

export function compararPeriodos(linhas: Movimento[], ate: string) {
  const mes = ate.slice(0,7);
  const dia = Number(ate.slice(-2));
  const fechamento = diaNoMes(mes,31) === ate;
  const anterior = diaNoMes(mes, fechamento ? 31 : dia, -1);
  const corte = fechamento ? ate : diaNoMes(mes, Number(anterior.slice(-2)));
  const atual = consolidar(linhas.filter(l => l.data.startsWith(mes) && l.data <= corte));
  const antes = consolidar(linhas.filter(l => l.data.slice(0,7) === anterior.slice(0,7) && l.data <= anterior));
  const altas = atual.porCategoria.map(c => {
    const base = antes.porCategoria.find(a => a.categoria === c.categoria)?.total || 0;
    const delta = Math.round((c.total-base)*100)/100;
    return { ...c, delta, percentual: base ? Math.round(delta/base*100) : 0 };
  }).filter(c => c.delta > 0 && c.percentual > 0).sort((a,b) => b.delta-a.delta);
  const periodo = fechamento ? 'em relação ao mês anterior' : 'até o dia ' + corte.slice(-2) + ' de cada mês';
  return { antes, atual, altas, periodo, corte, anterior };
}

export async function proximasContas(keys: string[], hoje: string, fim: string) {
  const lancados = await movimentosPf(keys, hoje.slice(0,7)+'-01', diaNoMes(fim,31));
  const pendentes = lancados.filter(l => l.status === 'pendente' && l.data <= fim);
  const fixas = await db.$queryRawUnsafe<Array<{tipo: string; descricao: string; dia_vencimento: number; valor: number; ultimo_mes_lancado: string}>>(
    `SELECT tipo,descricao,dia_vencimento,valor,ultimo_mes_lancado FROM financas_pessoais_recorrencias
     WHERE owner_key=ANY($1::text[]) AND ativo AND escopo='pf' AND valor>0`, keys);
  const contas = pendentes.map(({tipo,descricao,data,valor}) => ({tipo,descricao,data,valor}));
  for (const mes of new Set([hoje.slice(0,7), fim.slice(0,7)])) {
    for (const f of fixas) {
      const data = diaNoMes(mes, Number(f.dia_vencimento) || 1);
      if (data < hoje || data > fim || f.ultimo_mes_lancado === mes) continue;
      if (!lancados.some(l => l.data.startsWith(mes) && l.descricao === f.descricao && l.tipo === f.tipo))
        contas.push({ tipo:f.tipo, descricao:f.descricao, data, valor:f.valor });
    }
  }
  return contas.sort((a,b) => a.data.localeCompare(b.data));
}

export async function acompanhamento(keys: string[], texto: string, diaPagamento: number) {
  const hoje = hojeBrasilia();
  if (/^(?:onde (?:meus gastos aumentaram|gastei mais)|comparar meses|comparativo do m[eê]s|o que aumentou)[?!.]*$/i.test(texto)) {
    const linhas = await movimentosPf(keys, diaNoMes(hoje,1,-1), hoje);
    const { antes, atual, altas, periodo } = compararPeriodos(linhas, hoje);
    if (!antes.pagos.length) return 'Ainda não tenho registros no mesmo período do mês passado para comparar.';
    return ['*Despesas pessoais pagas* · ' + periodo,
      'Mês anterior ' + reais(antes.saiu) + ' → atual ' + reais(atual.saiu),
      ...altas.slice(0,3).map(a => a.categoria + ' aumentou ' + reais(a.delta) + ' (' + a.percentual + '%).'),
      altas.length ? 'Para conferir os itens, peça *meus lançamentos*.' : 'Nenhuma alta nas categorias com gastos nos dois períodos.',
    ].join('\n');
  }
  const dia = Number(texto.match(/(?:sal[aá]rio|pagamento|recebo)\s+(?:no )?dia\s+(\d{1,2})/i)?.[1] || diaPagamento);
  const data = proximoPagamento(hoje,dia);
  const saldo = texto.match(/(?:saldo(?: atual| de hoje)?|tenho)\s*(?:de |[ée] |: ?)?(r\$\s*)?([\d.,]*\d)/i);
  if (!data || !saldo) return 'Para calcular, informe o saldo disponível agora e o dia do pagamento. Exemplo: *saldo 1800 até o salário dia 5*.';
  const base = valorSoltoDaMensagem(saldo[2]);
  if (!base && !/^0(?:[,.]00)?$/.test(saldo[2])) return 'Não consegui ler o saldo. Use, por exemplo, *saldo 1250,50 até o salário dia 5*.';
  const fim = new Date(Date.parse(data)-86400000).toISOString().slice(0,10);
  const contas = await proximasContas(keys,hoje,fim);
  const despesas = contas.filter(c=>c.tipo==='despesa');
  const receitas = contas.filter(c=>c.tipo==='receita' && c.data >= hoje && !/sal[aá]rio/i.test(c.descricao));
  const previsto = base + soma(receitas) - soma(despesas);
  return ['*Até ' + br(fim) + '* · antes do pagamento de ' + br(data),
    'Saldo informado: ' + reais(base), 'Entradas previstas: ' + reais(soma(receitas)),
    'Contas em aberto: ' + reais(soma(despesas)),
    ...despesas.slice(0,4).map(c=>'• '+br(c.data)+' · '+c.descricao+' · '+reais(c.valor)),
    despesas.length>4 ? 'Mais '+(despesas.length-4)+' contas incluídas no total.' : '',
    previsto < 0 ? '*Faltariam '+reais(-previsto)+'* para cobrir essas contas.' : '*Saldo estimado: '+reais(previsto)+'*',
    'Considerei as pendências cadastradas desde o início do mês, sem o próximo salário ou novos gastos.',
  ].filter(Boolean).join('\n');
}

export async function destaquesDia(keys: string[], hoje: string, diaPagamento: number) {
  const linhas = await movimentosPf(keys,diaNoMes(hoje,1,-1),hoje);
  const {altas, periodo} = compararPeriodos(linhas,hoje);
  const avisos: string[] = [];
  const amanha = new Date(Date.parse(hoje)+86400000).toISOString().slice(0,10);
  if (proximoPagamento(hoje,diaPagamento) === amanha) avisos.push('Seu pagamento está previsto para amanhã.');
  const docs = linhas.filter(l => l.semDocumento || l.semValor).length;
  const dia = Number(hoje.slice(-2));
  if (docs && dia % 7 === 0) avisos.push('Pasta IRPF: '+docs+' registro(s) sem valor ou comprovante nos últimos dois meses.');
  const alta = altas[0];
  if (alta && alta.percentual >= 15 && alta.delta >= 50 && [10,20,28].includes(dia))
    avisos.push(alta.categoria+' subiu '+alta.percentual+'% ('+reais(alta.delta)+' a mais, '+periodo+'). Mande *comparar meses* para ver os detalhes.');
  return avisos;
}
