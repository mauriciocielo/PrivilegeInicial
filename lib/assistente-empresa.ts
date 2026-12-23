// Assistente de IA para empresas: os números saem daqui, calculados com os dados
// que o portal já carregou para o usuário. A IA só interpreta e cita a fonte [F1]..[F6].
// Nomes de clientes vão para a IA como apelidos ("Cliente A") e voltam na tela.
// O nome da empresa não é enviado.

export interface LancamentoBase {
  data: string; valor: number; tipo: 'receita' | 'despesa'; status: 'previsto' | 'realizado';
  planoContaId: string; descricao?: string; clienteId?: string; portadorId?: string;
}
export interface PlanoBase { id: string; codigo: string; descricao: string; tipo: string }
export interface ClienteBase { id: string; nome: string; nomeFantasia?: string }
export interface CaixaBase { nome: string; saldo: number }

export interface MesResumo { mes: string; receitas: number; despesas: number; resultado: number; margem: number | null }
export interface ContaVariacao { conta: string; atual: number; anterior: number; variacao: number }
export interface Devedor { apelido: string; valor: number; titulos: number; diasAtraso: number }

export interface PacoteFinanceiro {
  hoje: string;
  mesAtual: string;
  meses: MesResumo[];
  projecao: {
    receitasRealizadas: number; despesasRealizadas: number;
    receitasPrevistas: number; despesasPrevistas: number;
    resultadoProjetado: number; faltaReceberParaPositivo: number;
  };
  despesasPorConta: ContaVariacao[];
  receitasPorConta: ContaVariacao[];
  inadimplencia: { total: number; titulos: number; devedores: Devedor[] };
  aPagarVencido: { total: number; titulos: number };
  caixa: { total: number; contas: CaixaBase[] };
  semDados: boolean;
}

export const FONTES: Record<string, string> = {
  F1: 'Resultado mês a mês (lançamentos realizados, sem transferências)',
  F2: 'Projeção do mês atual (realizado + previsto até o fim do mês)',
  F3: 'Despesas por conta do plano (mês atual × mês anterior)',
  F4: 'Receitas por conta do plano (mês atual × mês anterior)',
  F5: 'Inadimplência (receitas previstas com vencimento já passado)',
  F6: 'Saldo atual por conta/caixa (portadores)',
};

export const GRAFICOS = ['resultado', 'despesas', 'inadimplencia'] as const;
export type Grafico = typeof GRAFICOS[number];

const c = (v: number) => Math.round(v * 100);
const r = (cents: number) => cents / 100;

export function hojeSaoPaulo(agora = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(agora);
}

function mesesAte(mesAtual: string, quantidade: number): string[] {
  const [a, m] = mesAtual.split('-').map(Number);
  return Array.from({ length: quantidade }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 1 - (quantidade - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

function fimDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

function letra(i: number): string {
  let s = '';
  i++;
  while (i > 0) { const k = (i - 1) % 26; s = String.fromCharCode(65 + k) + s; i = Math.floor((i - 1) / 26); }
  return s;
}

export function montarPacoteFinanceiro(params: {
  lancamentos: LancamentoBase[];
  planos: PlanoBase[];
  clientes?: ClienteBase[];
  caixa?: CaixaBase[];
  hoje?: string;
  meses?: number;
}): { pacote: PacoteFinanceiro; apelidos: Record<string, string> } {
  const hoje = params.hoje || hojeSaoPaulo();
  const mesAtual = hoje.slice(0, 7);
  const planoPorId = new Map(params.planos.map(p => [p.id, p]));
  const transferencia = (l: LancamentoBase) => l.planoContaId === 'transf' || planoPorId.get(l.planoContaId)?.tipo === 'transferencia';
  const redutora = (l: LancamentoBase) => (planoPorId.get(l.planoContaId)?.descricao || '').trim().startsWith('( - )');
  // Receita em conta redutora "( - )" diminui a receita, como no resumo mensal do sistema.
  const sinal = (l: LancamentoBase) => (l.tipo === 'receita' && redutora(l) ? -1 : 1);
  const validos = params.lancamentos.filter(l => l && typeof l.data === 'string' && Number.isFinite(l.valor) && !transferencia(l));

  const meses = mesesAte(mesAtual, params.meses ?? 6).map(mes => {
    let rec = 0, desp = 0;
    for (const l of validos) {
      if (l.status !== 'realizado' || !l.data.startsWith(mes)) continue;
      if (l.tipo === 'receita') rec += sinal(l) * c(l.valor); else desp += c(l.valor);
    }
    return { mes, receitas: r(rec), despesas: r(desp), resultado: r(rec - desp), margem: rec > 0 ? Math.round(((rec - desp) / rec) * 1000) / 10 : null };
  });

  const fim = fimDoMes(mesAtual);
  let recReal = 0, despReal = 0, recPrev = 0, despPrev = 0;
  for (const l of validos) {
    if (!l.data.startsWith(mesAtual)) continue;
    const v = sinal(l) * c(l.valor);
    if (l.status === 'realizado') { if (l.tipo === 'receita') recReal += v; else despReal += v; }
    else if (l.data >= hoje && l.data <= fim) { if (l.tipo === 'receita') recPrev += v; else despPrev += v; }
  }
  const projetado = recReal + recPrev - despReal - despPrev;

  const mesAnterior = mesesAte(mesAtual, 2)[0];
  const porConta = (tipo: 'receita' | 'despesa') => {
    const mapa = new Map<string, { atual: number; anterior: number }>();
    for (const l of validos) {
      if (l.status !== 'realizado' || l.tipo !== tipo) continue;
      const mes = l.data.slice(0, 7);
      if (mes !== mesAtual && mes !== mesAnterior) continue;
      const p = planoPorId.get(l.planoContaId);
      const nome = p ? `${p.codigo} ${p.descricao}`.trim() : 'Sem plano de contas';
      const item = mapa.get(nome) || { atual: 0, anterior: 0 };
      if (mes === mesAtual) item.atual += sinal(l) * c(l.valor); else item.anterior += sinal(l) * c(l.valor);
      mapa.set(nome, item);
    }
    return [...mapa.entries()]
      .map(([conta, v]) => ({ conta, atual: r(v.atual), anterior: r(v.anterior), variacao: r(v.atual - v.anterior) }))
      .sort((a, b) => Math.abs(b.variacao) - Math.abs(a.variacao) || b.atual - a.atual)
      .slice(0, 8);
  };

  const clientePorId = new Map((params.clientes || []).map(cl => [cl.id, cl.nomeFantasia || cl.nome]));
  const grupos = new Map<string, { valor: number; titulos: number; maisAntigo: string }>();
  let inadTotal = 0, inadTitulos = 0, pagarTotal = 0, pagarTitulos = 0;
  for (const l of validos) {
    if (l.status !== 'previsto' || l.data >= hoje) continue;
    if (l.tipo === 'despesa') { pagarTotal += c(l.valor); pagarTitulos++; continue; }
    const nome = (l.clienteId && clientePorId.get(l.clienteId)) || (l.descricao || '').trim() || 'Sem identificação';
    const g = grupos.get(nome) || { valor: 0, titulos: 0, maisAntigo: l.data };
    g.valor += c(l.valor); g.titulos++; if (l.data < g.maisAntigo) g.maisAntigo = l.data;
    grupos.set(nome, g);
    inadTotal += c(l.valor); inadTitulos++;
  }
  const apelidos: Record<string, string> = {};
  const devedores = [...grupos.entries()]
    .sort((a, b) => b[1].valor - a[1].valor)
    .slice(0, 10)
    .map(([nome, g], i) => {
      const apelido = `Cliente ${letra(i)}`;
      apelidos[apelido] = nome;
      const dias = Math.round((Date.parse(hoje + 'T00:00:00Z') - Date.parse(g.maisAntigo + 'T00:00:00Z')) / 86400000);
      return { apelido, valor: r(g.valor), titulos: g.titulos, diasAtraso: dias };
    });

  const caixa = (params.caixa || []).map(p => ({ nome: p.nome, saldo: r(c(p.saldo)) }));
  const pacote: PacoteFinanceiro = {
    hoje, mesAtual, meses,
    projecao: {
      receitasRealizadas: r(recReal), despesasRealizadas: r(despReal),
      receitasPrevistas: r(recPrev), despesasPrevistas: r(despPrev),
      resultadoProjetado: r(projetado),
      faltaReceberParaPositivo: r(Math.max(0, despReal + despPrev - recReal)),
    },
    despesasPorConta: porConta('despesa'),
    receitasPorConta: porConta('receita'),
    inadimplencia: { total: r(inadTotal), titulos: inadTitulos, devedores },
    aPagarVencido: { total: r(pagarTotal), titulos: pagarTitulos },
    caixa: { total: r(caixa.reduce((a, p) => a + c(p.saldo), 0)), contas: caixa },
    semDados: validos.length === 0,
  };
  return { pacote, apelidos };
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const mesBr = (m: string) => { const [a, mm] = m.split('-'); return `${mm}/${a}`; };

export function textoDoPacote(p: PacoteFinanceiro): string {
  if (p.semDados) return 'A empresa selecionada não tem lançamentos carregados no portal.';
  const linhas: string[] = [`Data de hoje: ${p.hoje.split('-').reverse().join('/')}. Mês atual: ${mesBr(p.mesAtual)} (ainda em andamento).`];
  linhas.push('[F1] ' + FONTES.F1 + ':');
  for (const m of p.meses) linhas.push(`- ${mesBr(m.mes)}: receitas ${brl(m.receitas)}, despesas ${brl(m.despesas)}, resultado ${brl(m.resultado)}, margem ${m.margem === null ? 'sem receita' : m.margem.toLocaleString('pt-BR') + '%'}`);
  const pj = p.projecao;
  linhas.push('[F2] ' + FONTES.F2 + ':',
    `- Realizado no mês: receitas ${brl(pj.receitasRealizadas)}, despesas ${brl(pj.despesasRealizadas)}`,
    `- Previsto de hoje até o fim do mês: receitas ${brl(pj.receitasPrevistas)}, despesas ${brl(pj.despesasPrevistas)}`,
    `- Resultado projetado do mês: ${brl(pj.resultadoProjetado)}`,
    `- Quanto ainda precisa entrar para o mês fechar sem prejuízo: ${brl(pj.faltaReceberParaPositivo)}`);
  const contas = (titulo: string, lista: ContaVariacao[]) => {
    linhas.push(titulo + ':');
    if (!lista.length) linhas.push('- nenhum lançamento realizado nesses dois meses');
    for (const x of lista) linhas.push(`- ${x.conta}: atual ${brl(x.atual)}, anterior ${brl(x.anterior)}, variação ${x.variacao >= 0 ? '+' : ''}${brl(x.variacao)}`);
  };
  contas('[F3] ' + FONTES.F3, p.despesasPorConta);
  contas('[F4] ' + FONTES.F4, p.receitasPorConta);
  linhas.push('[F5] ' + FONTES.F5 + `: total ${brl(p.inadimplencia.total)} em ${p.inadimplencia.titulos} título(s)`);
  for (const d of p.inadimplencia.devedores) linhas.push(`- ${d.apelido}: ${brl(d.valor)} em ${d.titulos} título(s), o mais antigo com ${d.diasAtraso} dia(s) de atraso`);
  linhas.push(`Contas a pagar já vencidas e não baixadas: ${brl(p.aPagarVencido.total)} em ${p.aPagarVencido.titulos} título(s).`);
  linhas.push('[F6] ' + FONTES.F6 + `: total ${brl(p.caixa.total)}`);
  for (const x of p.caixa.contas) linhas.push(`- ${x.nome}: ${brl(x.saldo)}`);
  return linhas.join('\n');
}

export function instrucaoDoAssistente(pacote: string, telaVisivel?: string): string {
  return `Você é o assistente financeiro da Privilege Contabilidade e Consultoria e conversa com quem administra a empresa.
Responda em português do Brasil, em Markdown curto (o painel é estreito: títulos curtos e listas; nada de tabelas largas).

DADOS DA EMPRESA (calculados pelo sistema; são a única fonte de números):
${pacote}
${telaVisivel ? `\nTEXTO DA TELA QUE O USUÁRIO ESTÁ VENDO:\n${telaVisivel}\n` : ''}
Regras:
1. Use só os números acima. Pode somar, subtrair e comparar, mas nunca invente valor, cliente ou conta. Se o dado não existir, diga que não está no sistema.
2. Depois de cada número, cite a fonte entre colchetes, por exemplo: "R$ 12.340,00 [F1]". Resultado e margem de cada mês vêm de [F1]; o que ainda deve entrar ou sair neste mês vem de [F2].
   Não proponha metas ou valores que não estejam nos dados (como "recupere R$ 2.500"); para "quanto falta", use o valor de [F2].
3. Clientes aparecem como "Cliente A", "Cliente B"...; escreva exatamente assim, sem inventar nomes.
4. Para "por que a margem caiu" ou "quais despesas aumentaram", compare o mês atual com o anterior e aponte as contas que mais subiram [F3] e as receitas que caíram [F4]. Lembre que o mês atual ainda não terminou.
5. Quando um gráfico ajudar, escreva sozinho em uma linha um destes marcadores (o sistema desenha com os números reais): [[grafico:resultado]] (resultado mês a mês), [[grafico:despesas]] (despesas que mais variaram), [[grafico:inadimplencia]] (maiores devedores). No máximo um gráfico por resposta.
6. Para relatório aos sócios: títulos "Resultado", "Pontos de atenção" e "Próximos passos", com no máximo 3 itens em cada.
7. Termine com uma ação prática quando fizer sentido. Não dê conselho jurídico nem tributário definitivo; sugira falar com o consultor da Privilege.`;
}

export function restaurarNomes(texto: string, apelidos: Record<string, string>): string {
  const chaves = Object.keys(apelidos).sort((a, b) => b.length - a.length);
  if (!chaves.length) return texto;
  const re = new RegExp(`\\b(${chaves.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'g');
  return texto.replace(re, k => apelidos[k] || k);
}

export function fontesCitadas(texto: string): string[] {
  return [...new Set([...texto.matchAll(/\[(F[1-6])\]/g)].map(m => m[1]))].sort();
}

export type Trecho = { tipo: 'texto'; texto: string } | { tipo: 'grafico'; grafico: Grafico };

export function separarGraficos(texto: string): Trecho[] {
  const partes: Trecho[] = [];
  let usouGrafico = false;
  for (const bloco of texto.split(/(\[\[grafico:[a-z]+\]\])/)) {
    const m = bloco.match(/^\[\[grafico:([a-z]+)\]\]$/);
    if (m) {
      if (!usouGrafico && (GRAFICOS as readonly string[]).includes(m[1])) { partes.push({ tipo: 'grafico', grafico: m[1] as Grafico }); usouGrafico = true; }
      continue;
    }
    if (bloco.trim()) partes.push({ tipo: 'texto', texto: bloco });
  }
  return partes;
}
