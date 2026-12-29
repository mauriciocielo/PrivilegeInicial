import db from './prisma';
import { compararPeriodos, consolidar, diaNoMes, movimentosPf, proximasContas, reais } from './leo-acompanhamento';
import { gerarPdfResumoMensalPf } from './financas-pessoais-pdf';
import { hojeBrasilia } from './nfse/dps';

// Uma fotografia por mês. Não inventar uma série histórica a partir do saldo de hoje.
export async function registrarPatrimonioMensal(keys: string[], hoje: string) {
  const titular = keys.find(k=>k.startsWith('phone:'));
  if (!titular) return;
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS financas_pessoais_patrimonio_mensal (
    owner_key TEXT NOT NULL, mes TEXT NOT NULL, data TEXT NOT NULL, liquido DOUBLE PRECISION NOT NULL,
    PRIMARY KEY(owner_key, mes))`);
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_patrimonio_mensal (owner_key,mes,data,liquido)
     SELECT $1,$2,$3,SUM(valor_atual)-COALESCE((SELECT SUM(saldo_devedor) FROM financas_pessoais_dividas WHERE owner_key=ANY($4::text[])),0)
     FROM financas_pessoais_patrimonio WHERE owner_key=ANY($4::text[]) HAVING COUNT(*)>0
     ON CONFLICT(owner_key,mes) DO UPDATE SET liquido=EXCLUDED.liquido,data=EXCLUDED.data`,
    titular,hoje.slice(0,7),hoje,keys);
}

export async function relatorioExecutivo(keys: string[], nome: string, ate: string) {
  const mes = ate.slice(0,7);
  const inicio = diaNoMes(ate,1,-1);
  const hoje = hojeBrasilia();
  const fim = new Date(Date.parse(hoje)+7*86400000).toISOString().slice(0,10);
  const [linhas, agenda, bens, historico] = await Promise.all([
    movimentosPf(keys,inicio,ate),
    proximasContas(keys,hoje,fim).catch(()=>null),
    db.$queryRawUnsafe<Array<{custo: number; atual: number; dividas: number}>>(
      `SELECT SUM(valor_aplicado) custo, SUM(valor_atual) atual,
        (SELECT SUM(saldo_devedor) FROM financas_pessoais_dividas WHERE owner_key=ANY($1::text[])) dividas
       FROM financas_pessoais_patrimonio WHERE owner_key=ANY($1::text[])`,keys).catch(()=>[]),
    db.$queryRawUnsafe<Array<{liquido:number;data:string}>>(
      'SELECT liquido,data FROM financas_pessoais_patrimonio_mensal WHERE owner_key=ANY($1::text[]) AND mes<$2 ORDER BY mes DESC LIMIT 1',
      keys, hoje.slice(0,7)).catch(()=>[]),
  ]);
  const {antes,atual,altas,periodo} = compararPeriodos(linhas,ate);
  const resumo = consolidar(linhas.filter(l=>l.data.startsWith(mes)));
  const alta = altas[0];
  const p = bens[0];
  const variacao = Number(p?.atual)-Number(p?.custo);
  const liquido = Number(p?.atual)-Number(p?.dividas || 0);
  const anterior = historico[0];
  const evolucao = anterior ? 'Mudança desde '+anterior.data.split('-').reverse().join('/')+': '+reais(liquido-anterior.liquido)+'.'
    : 'Variação sobre o aplicado: '+reais(variacao)+'.';
  const detalhes = [
    ['Comparação de despesas', antes.pagos.length ?
      reais(antes.saiu)+' no mês anterior e '+reais(atual.saiu)+' no atual ('+periodo+').' : 'Sem histórico suficiente no período anterior.'],
    ['Oportunidade de economia', alta ?
      alta.categoria+' aumentou '+reais(alta.delta)+' ('+alta.percentual+'%). Revise os itens dessa categoria. Voltar ao nível anterior reduziria as saídas nesse valor.' :
      resumo.porCategoria.length ? 'A maior despesa foi em '+resumo.porCategoria[0].categoria+'. Confira na próxima página quais itens se repetem.' : 'Sem despesas pagas neste período.'],
    ['Patrimônio cadastrado na emissão', p?.atual != null ?
      'Ativos '+reais(p.atual)+' | Dívidas '+reais(p.dividas || 0)+' | Líquido '+reais(liquido)+'. '+evolucao :
      'Sem ativos cadastrados para calcular a evolução patrimonial.'],
    ['Compromissos em aberto até '+fim.split('-').reverse().join('/'), agenda ?
      'Saídas '+reais(agenda.filter(c=>c.tipo==='despesa').reduce((s,c)=>s+Number(c.valor),0))+' | Entradas '+reais(agenda.filter(c=>c.tipo==='receita').reduce((s,c)=>s+Number(c.valor),0))+'. Projeção com os registros em aberto desde o início do mês.' :
      'Projeção indisponível.'],
  ];
  return gerarPdfResumoMensalPf({
    mes,...resumo, executivo: { nome, detalhes },
    lancamentos: resumo.pagos.map(l=>({...l,formaPagamento:l.forma_pagamento})),
  });
}
