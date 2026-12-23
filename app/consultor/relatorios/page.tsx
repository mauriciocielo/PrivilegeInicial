'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { store, Empresa } from '../../../lib/store';
import { fmt, generatePDF, generateXLS, buildFluxoCaixaData } from '../../../lib/reports';
import GeminiTips from '../../../components/GeminiTips';
import { toast } from 'sonner';
import { redirectToWhatsAppShare } from '@/lib/whatsapp-share';
import { confirmAsync } from '../../../components/ConfirmProvider';
import { ClipboardList as IcoClipboardList } from 'lucide-react';

const isContaRedutoraReceita = (descricao: string) => descricao.trim().startsWith('( - )');

const getMonthsInRange = (start: string, end: string) => {
  const months = [];
  const dStart = new Date(start + 'T12:00:00');
  const dEnd = new Date(end + 'T12:00:00');
  let curr = new Date(dStart.getFullYear(), dStart.getMonth(), 1);
  while (curr <= dEnd) {
    months.push(new Date(curr));
    curr.setMonth(curr.getMonth() + 1);
  }
  return months;
};

export default function RelatoriosPage() {
  const [empresaId, setEmpresaId] = useState('');
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [tipo, setTipo] = useState<'fluxo' | 'extrato' | 'dre'>('fluxo');
  const [dataIni, setDataIni] = useState(() => {
    const d = new Date(); d.setDate(1);
    return d.toISOString().split('T')[0];
  });
  const [dataFim, setDataFim] = useState(() => new Date().toISOString().split('T')[0]);
  const [portadorFiltro, setPortadorFiltro] = useState('');
  const [statusFiltro, setStatusFiltro] = useState('realizado');
  const [generating, setGenerating] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ rows: (string | number)[][]; totais: { label: string; value: string; color?: string }[] } | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [expandedSubs, setExpandedSubs] = useState<Record<string, boolean>>({});
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [showWhatsAppModal, setShowWhatsAppModal] = useState(false);
  const [whatsappPhone, setWhatsappPhone] = useState('46999048990');
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [grupoWhatsRelatorio, setGrupoWhatsRelatorio] = useState<{ groupJid: string; groupName: string } | null>(null);
  const [modoEnvioWhatsRelatorio, setModoEnvioWhatsRelatorio] = useState<'grupo' | 'numero'>('numero');
  const [viewPdfData, setViewPdfData] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Kanban Vertical no Relatório de Fluxo
  const defaultFluxoOrder = [
    'receitas',
    'custos',
    'header_margem_bruta',
    'header_despesas',
    'despesas_fixas',
    'despesas_variaveis',
    'despesas_impostos',
    'despesas_pessoal',
    'despesas_bancarias',
    'despesas_terceiros',
    'outras_despesas',
    'header_rec_bruta',
    'liberacoes',
    'emprestimos',
    'investimentos',
    'header_res_bruto',
    'transferencias',
    'nao_categorizados'
  ];
  const [fluxoOrder, setFluxoOrder] = useState<string[]>(defaultFluxoOrder);

  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData('sourceId', id);
    // (Opcional: efeito visual ao drag)
  };
  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('sourceId');
    if (!sourceId || sourceId === targetId) return;

    setFluxoOrder(prev => {
      const clone = [...prev];
      const idxS = clone.indexOf(sourceId);
      const idxT = clone.indexOf(targetId);
      if (idxS === -1 || idxT === -1) return prev;
      const [moved] = clone.splice(idxS, 1);
      clone.splice(idxT, 0, moved);
      return clone;
    });
  };
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();

  const load = useCallback((eId: string) => {
    const list = store.getEmpresas();
    const targetId = store.getSafeEmpresaId(eId);
    setEmpresaId(targetId);
    setEmpresa(list.find(e => e.id === targetId) || null);
  }, []);

  useEffect(() => {
    setCurrentUser(store.getCurrentUser());
    const saved = sessionStorage.getItem('cf_empresa_sel');
    load(store.getSafeEmpresaId(saved));

    const handler = (e: Event) => load(store.getSafeEmpresaId((e as CustomEvent).detail));
    window.addEventListener('empresaChange', handler);

    const dataHandler = () => {
      const currentSaved = sessionStorage.getItem('cf_empresa_sel');
      load(store.getSafeEmpresaId(currentSaved));
    };
    window.addEventListener('cfDataChange', dataHandler);

    return () => {
      window.removeEventListener('empresaChange', handler);
      window.removeEventListener('cfDataChange', dataHandler);
    };
  }, [load]);

  const drilldownData = useMemo(() => {
    const allLancs = store.getLancamentos(empresaId);
    const months = getMonthsInRange(dataIni, dataFim);
    const plano = store.getPlanoContas(empresaId);

    const lancs = allLancs.filter(l => l.data >= dataIni && l.data <= dataFim);
    let filteredLancs = lancs;
    if (portadorFiltro) filteredLancs = filteredLancs.filter(l => l.portadorId === portadorFiltro);
    if (statusFiltro) filteredLancs = filteredLancs.filter(l => l.status === statusFiltro);

    const initGroup = (id: string, label: string, isDespesa: boolean) => ({
      id, label, isDespesa, total: 0,
      monthlyTotals: months.reduce((acc, m) => {
        acc[m.toISOString().slice(0, 7)] = 0;
        return acc;
      }, {} as Record<string, number>),
      subaccounts: [] as any[]
    });

    // "Custo de Mercadoria" só faz sentido pra Comércio — mesmo rótulo
    // por ramo usado na DRE, pra não chamar de "mercadoria" o custo de um
    // serviço prestado ou de um produto industrializado.
    const labelCustos = empresa?.atividade === 'Indústria' ? 'Custos de Produção'
      : empresa?.atividade === 'Serviço' ? 'Custos dos Serviços Prestados'
      : 'Custos de Mercadoria';

    const catGroups = {
      receitas: initGroup('receitas', 'Receitas', false),
      custos: initGroup('custos', labelCustos, true),
      despesas_impostos: initGroup('despesas_impostos', 'Despesas com Impostos', true),
      despesas_fixas: initGroup('despesas_fixas', 'Despesas Fixas', true),
      despesas_variaveis: initGroup('despesas_variaveis', 'Despesas Variáveis', true),
      despesas_pessoal: initGroup('despesas_pessoal', 'Despesas com Pessoal', true),
      despesas_bancarias: initGroup('despesas_bancarias', 'Despesas Bancárias', true),
      despesas_terceiros: initGroup('despesas_terceiros', 'Despesas com Terceiros', true),
      outras_despesas: initGroup('outras_despesas', 'Outras Despesas', true),
      liberacoes: initGroup('liberacoes', 'Liberações Bancárias', false),
      emprestimos: initGroup('emprestimos', 'Empréstimos', true),
      investimentos: initGroup('investimentos', 'Investimentos', true),
      transferencias: initGroup('transferencias', 'Transferências', false),
      nao_categorizados: initGroup('nao_categorizados', '⚠️ Lançamentos Inconsistentes / Não Categorizados', false),
    };

    const subaccountMap: Record<string, any> = {};

    filteredLancs.forEach(l => {
      const pc = plano.find(p => p.id === l.planoContaId);
      const cod = pc ? pc.codigo : '';
      const isRedutora = pc && cod.startsWith('1') && isContaRedutoraReceita(pc.descricao);
      
      const mesKey = l.data.slice(0, 7);

      let groupKey: keyof typeof catGroups | null = null;
      if (cod.startsWith('1')) groupKey = 'receitas';
      else if (cod.startsWith('2')) groupKey = 'custos';
      else if (cod.startsWith('3')) {
        let cat = pc?.dreCategoria;
        if (!cat) {
          if (cod.startsWith('3.1')) cat = 'despesas_fixas';
          else if (cod.startsWith('3.2')) cat = 'despesas_variaveis';
          else if (cod.startsWith('3.3')) cat = 'impostos';
          else if (cod.startsWith('3.4')) cat = 'despesas_terceiros';
          else if (cod.startsWith('3.5')) cat = 'despesas_pessoal';
          else if (cod.startsWith('3.6')) cat = 'despesas_bancarias';
        }
        
        if (cat === 'impostos') groupKey = 'despesas_impostos';
        else if (cat === 'despesas_fixas') groupKey = 'despesas_fixas';
        else if (cat === 'despesas_variaveis') groupKey = 'despesas_variaveis';
        else if (cat === 'despesas_pessoal') groupKey = 'despesas_pessoal';
        else if (cat === 'despesas_bancarias') groupKey = 'despesas_bancarias';
        else if (cat === 'despesas_terceiros') groupKey = 'despesas_terceiros';
        else groupKey = 'outras_despesas';
      }
      else if (cod.startsWith('4.1')) groupKey = 'liberacoes';
      else if (cod.startsWith('4.2')) groupKey = 'emprestimos';
      else if (cod.startsWith('5')) groupKey = 'investimentos';
      else if (cod.startsWith('6') || (pc && pc.descricao.toLowerCase().includes('transfer'))) groupKey = 'transferencias';

      if (!groupKey) groupKey = 'nao_categorizados';

      let valorGerencial = l.valor;
      if (isRedutora) {
        valorGerencial = -l.valor;
      } else if (groupKey === 'nao_categorizados' || groupKey === 'transferencias') {
        valorGerencial = l.tipo === 'despesa' ? -l.valor : l.valor;
      }

      if (groupKey) {
        catGroups[groupKey].total += valorGerencial;
        catGroups[groupKey].monthlyTotals[mesKey] += valorGerencial;

        const fallbackId = l.planoContaId || 'sem-plano-' + l.descricao;
        if (!subaccountMap[fallbackId]) {
          subaccountMap[fallbackId] = {
            id: fallbackId,
            desc: pc ? `${pc.codigo} - ${pc.descricao}` : (l.descricao || 'Sem Plano de Contas'),
            total: 0,
            monthlyTotals: months.reduce((acc, m) => {
              acc[m.toISOString().slice(0, 7)] = 0;
              return acc;
            }, {} as Record<string, number>),
            lancs: []
          };
          catGroups[groupKey].subaccounts.push(subaccountMap[fallbackId]);
        }
        subaccountMap[fallbackId].total += valorGerencial;
        subaccountMap[fallbackId].monthlyTotals[mesKey] += valorGerencial;
        subaccountMap[fallbackId].lancs.push({ ...l, valorLinha: valorGerencial });
      }
    });

    Object.keys(catGroups).forEach(k => {
      const grp = catGroups[k as keyof typeof catGroups];
      grp.subaccounts.sort((a, b) => String(a.desc).localeCompare(String(b.desc), undefined, { numeric: true }));
    });

    const monthlySummary = months.map(m => {
      const k = m.toISOString().slice(0, 7);
      const receitas = catGroups.receitas.monthlyTotals[k];
      const custos = catGroups.custos.monthlyTotals[k];
      const despesas = catGroups.despesas_impostos.monthlyTotals[k] +
                       catGroups.despesas_fixas.monthlyTotals[k] +
                       catGroups.despesas_variaveis.monthlyTotals[k] +
                       catGroups.despesas_pessoal.monthlyTotals[k] +
                       catGroups.despesas_bancarias.monthlyTotals[k] +
                       catGroups.despesas_terceiros.monthlyTotals[k] +
                       catGroups.outras_despesas.monthlyTotals[k];
      const liberacoes = catGroups.liberacoes.monthlyTotals[k];
      const emprestimos = catGroups.emprestimos.monthlyTotals[k];
      const investimentos = catGroups.investimentos.monthlyTotals[k];

      const margemBruta = receitas - custos; // Resultado Bruto: antes das despesas
      const recOp = receitas - custos - despesas;
      const resBruto = recOp + liberacoes - emprestimos - investimentos;
      const transferencias = catGroups.transferencias.monthlyTotals[k];
      const naoCat = catGroups.nao_categorizados.monthlyTotals[k];
      const resLiq = resBruto + transferencias + naoCat;

      return { key: k, margemBruta, recOp, resBruto, resLiq };
    });

    return {
      groups: catGroups,
      months,
      monthlySummary
    };
  }, [empresaId, dataIni, dataFim, portadorFiltro, statusFiltro]);

  const getTitle = () => tipo === 'fluxo' ? 'Fluxo de Caixa' : tipo === 'extrato' ? 'Extrato Detalhado' : 'DRE — Demonstrativo de Resultado';
  const getPeriodo = () => `${fmt.date(dataIni)} a ${fmt.date(dataFim)}`;

  const getLancamentosFiltrados = () => {
    let lancs = store.getLancamentos(empresaId).filter(l => l.data >= dataIni && l.data <= dataFim);
    if (portadorFiltro) lancs = lancs.filter(l => l.portadorId === portadorFiltro);
    if (statusFiltro) lancs = lancs.filter(l => l.status === statusFiltro);
    
    const plano = store.getPlanoContas(empresaId);
    lancs = lancs.filter(l => {
      if (l.planoContaId === 'transf') return false;
      const pc = plano.find(p => p.id === l.planoContaId);
      if (pc?.tipo === 'transferencia') return false;
      return true;
    });
    
    return lancs;
  };

  const buildPreview = () => {
    const lancs = getLancamentosFiltrados();
    const plano = store.getPlanoContas(empresaId);
    const portadores = store.getPortadores(empresaId);
    const data = buildFluxoCaixaData(lancs, plano, portadores);
    const saldosPortadores = portadores
      .filter(p => p.ativo)
      .map(p => ({
        nome: p.nome,
        saldo: store.getSaldoPortador(p.id, empresaId, dataFim),
      }));
    const saldoFinalCaixa = saldosPortadores.reduce((acc, p) => acc + p.saldo, 0);

    // Mapeamento Gerencial conforme estrutura solicitada
    let receitas = 0;
    let custos = 0;
    let despesas = 0;
    let desp = { impostos: 0, fixas: 0, variaveis: 0, pessoal: 0, bancarias: 0, terceiros: 0, outras: 0 };
    let liberacoes = 0;
    let emprestimos = 0;
    let investimentos = 0;

    lancs.forEach(l => {
      const pc = plano.find(p => p.id === l.planoContaId);
      if (!pc) return;
      const cod = pc.codigo;
      const valorGerencial = cod.startsWith('1') && isContaRedutoraReceita(pc.descricao) ? -l.valor : l.valor;

      if (cod.startsWith('1')) {
        receitas += valorGerencial;
      } else if (cod.startsWith('2')) {
        custos += valorGerencial;
      } else if (cod.startsWith('3')) {
        despesas += valorGerencial;
        let cat = pc.dreCategoria;
        if (!cat) {
          if (cod.startsWith('3.1')) cat = 'despesas_fixas';
          else if (cod.startsWith('3.2')) cat = 'despesas_variaveis';
          else if (cod.startsWith('3.3')) cat = 'impostos';
          else if (cod.startsWith('3.4')) cat = 'despesas_terceiros';
          else if (cod.startsWith('3.5')) cat = 'despesas_pessoal';
          else if (cod.startsWith('3.6')) cat = 'despesas_bancarias';
        }
        
        if (cat === 'impostos') desp.impostos += valorGerencial;
        else if (cat === 'despesas_fixas') desp.fixas += valorGerencial;
        else if (cat === 'despesas_variaveis') desp.variaveis += valorGerencial;
        else if (cat === 'despesas_pessoal') desp.pessoal += valorGerencial;
        else if (cat === 'despesas_bancarias') desp.bancarias += valorGerencial;
        else if (cat === 'despesas_terceiros') desp.terceiros += valorGerencial;
        else desp.outras += valorGerencial;
      } else if (cod.startsWith('4.1')) {
        liberacoes += valorGerencial;
      } else if (cod.startsWith('4.2')) {
        emprestimos += valorGerencial;
      } else if (cod.startsWith('5')) {
        investimentos += valorGerencial;
      }
    });

    const recOperacionalBruta = receitas - custos - despesas;
    const resultadoLiquido = recOperacionalBruta + liberacoes - emprestimos - investimentos;

    if (tipo === 'dre') {
      const vals = {
        receita_vendas: 0,
        impostos: 0,
        cmv: 0,
        despesas_fixas: 0,
        despesas_variaveis: 0,
        despesas_pessoal: 0,
        despesas_bancarias: 0,
        despesas_terceiros: 0,
        outras_receitas: 0,
        outras_despesas: 0,
      };

      lancs.forEach(l => {
        const pc = plano.find(p => p.id === l.planoContaId);
        if (!pc) return;
        const cod = pc.codigo;

        // Contas redutoras (ex.: "(-) Devoluções e Cancelamentos",
        // "(-) Descontos Concedidos") são lançadas como receita mas precisam
        // SUBTRAIR da receita bruta — sem isso, uma devolução inflava a
        // "Receita Total de Vendas" em vez de reduzi-la (o cálculo do fluxo
        // de caixa já fazia essa correção via isContaRedutoraReceita, a DRE
        // não fazia).
        const valorGerencial = cod.startsWith('1') && isContaRedutoraReceita(pc.descricao) ? -l.valor : l.valor;

        let cat = pc.dreCategoria;
        if (!cat) {
          if (cod.startsWith('1')) cat = 'receita_vendas';
          else if (cod.startsWith('2')) cat = 'cmv';
          else if (cod.startsWith('3.1')) cat = 'despesas_fixas';
          else if (cod.startsWith('3.2')) cat = 'despesas_variaveis';
          else if (cod.startsWith('3.3')) cat = 'impostos';
          else if (cod.startsWith('3.4')) cat = 'despesas_terceiros';
          else if (cod.startsWith('3.5')) cat = 'despesas_pessoal';
          else if (cod.startsWith('3.6')) cat = 'despesas_bancarias';
        }

        if (cat && cat in vals) {
          vals[cat as keyof typeof vals] += valorGerencial;
        } else {
          if (l.tipo === 'receita') vals.outras_receitas += valorGerencial;
          else vals.outras_despesas += valorGerencial;
        }
      });

      const recLiquida = vals.receita_vendas - vals.impostos;
      const lucroBruto = recLiquida - vals.cmv;
      const lucroOperacional = lucroBruto - vals.despesas_fixas - vals.despesas_variaveis - vals.despesas_pessoal - vals.despesas_bancarias - vals.despesas_terceiros;
      const resultadoFinal = lucroOperacional + vals.outras_receitas - vals.outras_despesas;

      // O nome da linha de custo muda pelo ramo da empresa — "CMV" só faz
      // sentido pra quem revende mercadoria; serviço e indústria têm nomes
      // técnicos próprios pro mesmo conceito (custo do que foi vendido).
      const labelCmv = empresa?.atividade === 'Indústria' ? 'CPV (Custo dos Produtos Vendidos)'
        : empresa?.atividade === 'Serviço' ? 'CSP (Custo dos Serviços Prestados)'
        : 'CMV (Custo da Mercadoria Vendida)';

      const rows: (string | number)[][] = [
        ['Receita Total de Vendas', fmt.currency(vals.receita_vendas)],
        ['(-) Despesas com Impostos', `-${fmt.currency(vals.impostos)}`],
        ['(=) Receita Líquida', fmt.currency(recLiquida)],
        [`(-) ${labelCmv}`, `-${fmt.currency(vals.cmv)}`],
        ['(=) Lucro Bruto', fmt.currency(lucroBruto)],
        ['(-) Despesas Fixas', `-${fmt.currency(vals.despesas_fixas)}`],
        ['(-) Despesas Variáveis', `-${fmt.currency(vals.despesas_variaveis)}`],
        ['(-) Despesas com Pessoal', `-${fmt.currency(vals.despesas_pessoal)}`],
        ['(-) Despesas Bancárias', `-${fmt.currency(vals.despesas_bancarias)}`],
        ['(-) Despesas com Terceiros', `-${fmt.currency(vals.despesas_terceiros)}`],
        ['(=) Lucro Operacional', fmt.currency(lucroOperacional)],
        ['(+) Outras Receitas', fmt.currency(vals.outras_receitas)],
        ['(-) Outras Despesas', `-${fmt.currency(vals.outras_despesas)}`],
        ['(=) Resultado Líquido Final', fmt.currency(resultadoFinal)],
      ];

      setPreview({
        rows, totais: [
          { label: 'Lucro Bruto', value: fmt.currency(lucroBruto), color: lucroBruto >= 0 ? 'green' : 'red' },
          { label: 'Lucro Operacional', value: fmt.currency(lucroOperacional), color: lucroOperacional >= 0 ? 'green' : 'red' },
          { label: 'Resultado Líquido Final', value: fmt.currency(resultadoFinal), color: resultadoFinal >= 0 ? 'green' : 'red' },
        ]
      });
    } else if (tipo === 'fluxo') {
      const rows: (string | number)[][] = [
        ['Receitas', fmt.currency(receitas)],
        [drilldownData.groups.custos.label, fmt.currency(custos)],
        ['(=) Resultado Bruto (Receita - Custos)', fmt.currency(receitas - custos)],
        ['Despesas Totais', fmt.currency(despesas)],
        ['  - Despesas com Impostos', fmt.currency(desp.impostos)],
        ['  - Despesas Fixas', fmt.currency(desp.fixas)],
        ['  - Despesas Variáveis', fmt.currency(desp.variaveis)],
        ['  - Despesas com Pessoal', fmt.currency(desp.pessoal)],
        ['  - Despesas Bancárias', fmt.currency(desp.bancarias)],
        ['  - Despesas com Terceiros', fmt.currency(desp.terceiros)],
        ['  - Outras Despesas', fmt.currency(desp.outras)],
        ['(=) Receita Operacional Bruta (Receita - Custos - Despesas)', fmt.currency(recOperacionalBruta)],
        ['(+) Liberações Bancárias', fmt.currency(liberacoes)],
        ['(-) Empréstimos', fmt.currency(emprestimos)],
        ['(-) Investimentos', fmt.currency(investimentos)],
        ['(=) Resultado Bruto Mensal', fmt.currency(recOperacionalBruta + liberacoes - emprestimos - investimentos)],
        ['(+/-) Transferências', fmt.currency(drilldownData.groups.transferencias.total)],
        ['(+/-) Lançamentos Inconsistentes', fmt.currency(drilldownData.groups.nao_categorizados.total)],
        ['(=) Resultado Mensal Líquido', fmt.currency(recOperacionalBruta + liberacoes - emprestimos - investimentos + drilldownData.groups.transferencias.total + drilldownData.groups.nao_categorizados.total)],
        ['', ''],
        [`Saldos Finais dos Portadores ate ${fmt.date(dataFim)}`, ''],
        ...saldosPortadores.map(p => [p.nome, fmt.currency(p.saldo)]),
      ];
      setPreview({
        rows, totais: [
          { label: 'Rec. Operacional Bruta', value: fmt.currency(recOperacionalBruta), color: recOperacionalBruta >= 0 ? 'green' : 'red' },
          { label: 'Resultado Mensal Líquido', value: fmt.currency((recOperacionalBruta + liberacoes - emprestimos - investimentos + drilldownData.groups.transferencias.total + drilldownData.groups.nao_categorizados.total)), color: (recOperacionalBruta + liberacoes - emprestimos - investimentos + drilldownData.groups.transferencias.total + drilldownData.groups.nao_categorizados.total) >= 0 ? 'green' : 'red' },
          { label: 'Saldo Caixa Final', value: fmt.currency(saldoFinalCaixa), color: saldoFinalCaixa >= 0 ? 'green' : 'red' },
          { label: 'Registros no Período', value: String(lancs.length) }
        ]
      });
    } else {
      const rows = data.map(d => [d.data, d.descricao, d.tipo, d.planoConta, d.portador, d.status, d.valor]);
      setPreview({
        rows, totais: [
          { label: 'Total Receitas', value: fmt.currency(receitas), color: 'green' },
          { label: 'Total Despesas', value: fmt.currency(despesas), color: 'red' },
          { label: 'Resultado', value: fmt.currency(receitas - despesas), color: (receitas - despesas) >= 0 ? 'green' : 'red' },
          { label: 'Registros', value: String(lancs.length) },
        ]
      });
    }
  };

  useEffect(() => { buildPreview(); }, [empresaId, tipo, dataIni, dataFim, portadorFiltro, statusFiltro]);

  const getColumns = () => {
    if (tipo === 'fluxo') return ['Estrutura de Fluxo de Caixa Gerencial', 'Total no Período'];
    if (tipo === 'dre') return ['Estrutura DRE Gerencial', 'Total no Período'];
    return ['Data', 'Descrição', 'Tipo', 'Plano de Contas', 'Portador', 'Status', 'Valor'];
  };

  const handlePDF = () => {
    if (!empresa) return;
    setViewPdfData(true);
  };

  const generateRealPDF = async () => {
    setIsGeneratingPdf(true);
    try {
      const element = document.getElementById('relatorio-print-area');
      if (!element) return;
      const html2canvas = (await import('html2canvas')).default;
      const { jsPDF } = await import('jspdf');
      const canvas = await html2canvas(element, { scale: 2, useCORS: true, logging: false, width: 794, windowWidth: 794,
        // O PDF sai sempre no tema claro, mesmo com a tela no escuro.
        onclone: (doc: Document) => doc.documentElement.setAttribute('data-theme', 'light') });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      let heightLeft = pdfHeight;
      let position = 0;
      pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pdf.internal.pageSize.getHeight();
      while (heightLeft >= 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pdf.internal.pageSize.getHeight();
      }
      pdf.save(`Privilege_${getTitle().replace(/\s+/g,'_')}_Analitico.pdf`);
    } catch (e) {
      toast.error('Erro ao gerar o PDF analítico.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleXLS = async () => {
    if (!empresa) return;
    setGenerating('xls');
    try {
      await generateXLS({
        title: getTitle(),
        empresa,
        periodo: getPeriodo(),
        columns: getColumns(),
        rows: preview?.rows || [],
      });
    } finally { setGenerating(null); }
  };

  const handlePrint = () => { window.print(); };

  const handleWhatsAppClick = () => {
    if (!empresa || !preview) return;
    
    // Formata mensagem para WhatsApp
    const periodStr = getPeriodo();
    let msg = `*Privilege Financeiro - ${getTitle()}*\n`;
    msg += `🏢 *Empresa:* ${empresa.nomeFantasia || empresa.razaoSocial}\n`;
    msg += `📅 *Período:* ${periodStr}\n\n`;

    if (tipo === 'fluxo' || tipo === 'dre') {
      preview.rows.forEach(row => {
        if (!row[0] && !row[1]) return;
        if (row[0] && row[1]) {
          msg += `• *${row[0]}:* ${row[1]}\n`;
        } else if (row[0]) {
          msg += `\n*${row[0]}*\n`;
        }
      });
    } else {
      msg += `*Principais Lançamentos:*\n`;
      preview.rows.slice(0, 15).forEach(row => {
        msg += `• ${row[0]} - ${row[1]}: *${row[6]}*\n`;
      });
      if (preview.rows.length > 15) {
        msg += `\n_E mais ${preview.rows.length - 15} lançamentos..._\n`;
      }
    }

    msg += `\n*Totais Consolidados:*\n`;
    preview.totais.forEach(t => {
      msg += `• *${t.label}:* ${t.value}\n`;
    });

    msg += `\n*Privilege Contabilidade e Consultoria*`;

    setWhatsappMessage(msg);
    setWhatsappPhone(empresa.telefone ? empresa.telefone.replace(/\D/g, '') : '46999048990');
    setGrupoWhatsRelatorio(null);
    setModoEnvioWhatsRelatorio('numero');
    setShowWhatsAppModal(true);

    if (empresa.id && !empresa.id.startsWith('grupo:')) {
      fetch(`/api/whatsapp/disparar-direto?empresaId=${encodeURIComponent(empresa.id)}`)
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data?.grupo?.groupJid) {
            setGrupoWhatsRelatorio(data.grupo);
            setModoEnvioWhatsRelatorio('grupo');
          }
        })
        .catch(() => {});
    }
  };

  const handleWhatsAppSend = async () => {
    if (!whatsappMessage) {
      toast.error('Por favor, informe a mensagem.');
      return;
    }
    const usarGrupo = modoEnvioWhatsRelatorio === 'grupo' && Boolean(grupoWhatsRelatorio?.groupJid);
    if (!usarGrupo && whatsappPhone.replace(/\D/g, '').length < 10) {
      toast.error('Informe um número de WhatsApp válido com DDD.');
      return;
    }
    setSendingWhatsApp(true);
    try {
      const res = await fetch('/api/whatsapp/disparar-direto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(usarGrupo && grupoWhatsRelatorio
            ? { groupJid: grupoWhatsRelatorio.groupJid, groupName: grupoWhatsRelatorio.groupName, usarGrupo: true }
            : { telefone: whatsappPhone }),
          mensagem: whatsappMessage,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Falha ao enviar relatório no WhatsApp.');
      toast.success(
        json.isGrupo
          ? `Relatório enviado no grupo "${json.destinoNome}" via (46) 99980-0010!`
          : `Relatório enviado para ${whatsappPhone} via (46) 99980-0010!`
      );
      setShowWhatsAppModal(false);
    } catch (e) {
      toast.error((e as Error).message || 'Erro ao enviar no WhatsApp.');
    } finally {
      setSendingWhatsApp(false);
    }
  };

  const renderGroupRow = (id: string, group: any, months: Date[]) => {
    const isExpanded = !!expandedGroups[id];
    const valueColor = group.total < 0 ? 'var(--red)' : group.total > 0 ? (group.isDespesa ? 'var(--red)' : 'var(--green)') : 'var(--text-muted)';
    return (
      <div 
        key={id} 
        style={{ borderBottom: '1px solid rgba(0,0,0,0.06)' }}
        draggable
        onDragStart={(e) => handleDragStart(e, id)}
        onDragOver={handleDragOver}
        onDrop={(e) => { e.stopPropagation(); handleDrop(e, id); }}
      >
        <div
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '14px 18px', background: 'var(--bg-card)',
            transition: 'background 0.2s', fontWeight: 600, fontSize: 13,
            userSelect: 'none'
          }}
          className="accordion-header-row"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ cursor: 'grab', marginRight: 4, color: 'var(--border)', fontSize: '16px', display: 'flex', alignItems: 'center' }} title="Arraste para reordenar" className="drag-handle">
              ⣿
            </span>
            <span 
              onClick={() => setExpandedGroups(prev => ({ ...prev, [id]: !prev[id] }))}
              style={{
                fontSize: 9, cursor: 'pointer',
                color: 'var(--text-muted)',
                display: 'inline-block',
                transform: isExpanded ? 'rotate(90deg)' : 'none',
                transition: 'transform 0.15s ease'
              }}
            >▶</span>
            <span style={{ cursor: 'pointer' }} onClick={() => setExpandedGroups(prev => ({ ...prev, [id]: !prev[id] }))}>
              {group.label}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {months.map(m => {
              const val = group.monthlyTotals[m.toISOString().slice(0, 7)];
              const recVal = drilldownData.groups.receitas.monthlyTotals[m.toISOString().slice(0, 7)];
              const pct = recVal ? (Math.abs(val) / recVal) * 100 : 0;
              return (
                <span key={m.getTime()} style={{ color: val === 0 ? 'var(--text-muted)' : valueColor, fontWeight: 700, minWidth: 100, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <span>{group.isDespesa && val !== 0 ? '-' : ''}{fmt.currency(val)}</span>
                  {val !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                </span>
              );
            })}
            <span style={{ color: valueColor, fontWeight: 800, minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
              <span>{group.isDespesa && group.total !== 0 ? '-' : ''}{fmt.currency(group.total)}</span>
              {group.total !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{(drilldownData.groups.receitas.total ? (Math.abs(group.total) / drilldownData.groups.receitas.total) * 100 : 0).toFixed(1)}%</span>}
            </span>
          </div>
        </div>

        {isExpanded && (
          <div style={{ background: 'rgba(0,0,0,0.01)', borderTop: '1px solid rgba(0,0,0,0.03)' }}>
            {group.subaccounts.length === 0 ? (
              <div style={{ padding: '12px 38px', fontSize: 12, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Nenhum lançamento nesta categoria no período selecionado.
              </div>
            ) : group.subaccounts.map((sub: any) => {
              const isSubExpanded = !!expandedSubs[sub.id];
              return (
                <div key={sub.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.02)' }}>
                  <div
                    onClick={() => setExpandedSubs(prev => ({ ...prev, [sub.id]: !prev[sub.id] }))}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '10px 18px 10px 38px', cursor: 'pointer', fontSize: 12.5, fontWeight: 500,
                      userSelect: 'none'
                    }}
                    className="accordion-sub-row"
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{
                        fontSize: 8,
                        color: 'var(--text-muted)',
                        display: 'inline-block',
                        transform: isSubExpanded ? 'rotate(90deg)' : 'none',
                        transition: 'transform 0.15s ease'
                      }}>▶</span>
                      <span style={{ color: 'var(--text-secondary)' }}>{sub.desc}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                      {months.map(m => {
                        const val = sub.monthlyTotals[m.toISOString().slice(0, 7)];
                        const recVal = drilldownData.groups.receitas.monthlyTotals[m.toISOString().slice(0, 7)];
                        const pct = recVal ? (Math.abs(val) / recVal) * 100 : 0;
                        return (
                          <span key={m.getTime()} style={{ fontWeight: 600, color: val === 0 ? 'var(--text-muted)' : (group.isDespesa ? 'var(--red)' : 'var(--green)'), minWidth: 100, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                            <span>{group.isDespesa && val !== 0 ? '-' : ''}{fmt.currency(val)}</span>
                            {val !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                          </span>
                        );
                      })}
                      <span style={{ fontWeight: 700, color: sub.total === 0 ? 'var(--text-muted)' : (group.isDespesa ? 'var(--red)' : 'var(--green)'), minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                        <span>{group.isDespesa && sub.total !== 0 ? '-' : ''}{fmt.currency(sub.total)}</span>
                        {sub.total !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{(drilldownData.groups.receitas.total ? (Math.abs(sub.total) / drilldownData.groups.receitas.total) * 100 : 0).toFixed(1)}%</span>}
                      </span>
                    </div>
                  </div>

                  {isSubExpanded && (
                    <div style={{ background: '#ffffff', padding: '10px 15px 10px 48px', borderTop: '1px solid rgba(0,0,0,0.02)', borderBottom: '1px solid rgba(0,0,0,0.02)' }}>
                      <table style={{ width: '100%', fontSize: 11.5, borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid rgba(0,0,0,0.05)', color: 'var(--text-muted)', textAlign: 'left' }}>
                            <th style={{ padding: '6px 8px', fontWeight: 600 }}>Data</th>
                            <th style={{ padding: '6px 8px', fontWeight: 600 }}>Descrição</th>
                            <th style={{ padding: '6px 8px', fontWeight: 600 }}>Portador</th>
                            <th style={{ padding: '6px 8px', fontWeight: 600, textAlign: 'right' }}>Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sub.lancs.map((l: any) => (
                            <tr key={l.id} style={{ borderBottom: '1px solid rgba(0,0,0,0.01)' }}>
                              <td style={{ padding: '6px 8px', color: 'var(--text-muted)' }}>{fmt.date(l.data)}</td>
                              <td style={{ padding: '6px 8px', fontWeight: 500, color: 'var(--text-main)' }}>
                                <div>{l.descricao}</div>
                                {l.observacao && (
                                  <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, fontWeight: 'normal' }}>
                                    {l.observacao}
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '6px 8px', color: 'var(--text-secondary)' }}>{portadores.find(p => p.id === l.portadorId)?.nome || '-'}</td>
                              <td style={{ padding: '6px 8px', textAlign: 'right', fontWeight: 600, color: (l.valorLinha ?? l.valor) >= 0 ? 'var(--green)' : 'var(--red)' }}>
                                {fmt.currency(l.valorLinha ?? (l.tipo === 'receita' ? l.valor : -l.valor))}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const portadores = store.getPortadores(empresaId);

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Relatórios</div>
          <div className="page-subtitle">Emissão e exportação de relatórios financeiros</div>
        </div>
        <div className="header-actions">
          <button className="btn btn-secondary" onClick={handlePrint} disabled={!!generating}>Imprimir</button>
          <button className="btn btn-success" onClick={handleXLS} disabled={!!generating}>
            {generating === 'xls' ? '⏳...' : 'Excel'}
          </button>
          <button className="btn btn-primary" onClick={handlePDF} disabled={!!generating}>
            {generating === 'pdf' ? '⏳...' : 'PDF'}
          </button>
          {currentUser?.role === 'administrador' && (
            <button className="btn" onClick={handleWhatsAppClick} disabled={!!generating} style={{ background: '#25D366', borderColor: '#25D366', color: '#fff', fontWeight: 600 }}>
              WhatsApp
            </button>
          )}
        </div>
      </div>

      <div className="page-body">
        <GeminiTips
          empresaId={empresaId}
          dataIni={dataIni}
          dataFim={dataFim}
          status={statusFiltro}
          portadorId={portadorFiltro}
          contextKey={`${tipo}-${dataIni}-${dataFim}-${statusFiltro}-${portadorFiltro}`}
        />

        {/* Config */}
        <div className="card card-sm no-print" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Tipo de Relatório</label>
              <select className="form-control" value={tipo} onChange={e => setTipo(e.target.value as typeof tipo)}>
                <option value="fluxo">Fluxo de Caixa</option>
                <option value="extrato">Extrato Detalhado</option>
                <option value="dre">DRE — Demonstrativo de Resultado</option>
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Data Início</label>
              <input type="date" className="form-control" value={dataIni} onChange={e => setDataIni(e.target.value)} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Data Fim</label>
              <input type="date" className="form-control" value={dataFim} onChange={e => setDataFim(e.target.value)} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Portador</label>
              <select className="form-control" value={portadorFiltro} onChange={e => setPortadorFiltro(e.target.value)}>
                <option value="">Todos</option>
                {portadores.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Status</label>
              <select className="form-control" value={statusFiltro} onChange={e => setStatusFiltro(e.target.value)}>
                <option value="">Todos</option>
                <option value="realizado">Realizado</option>
                <option value="previsto">Previsto</option>
              </select>
            </div>
          </div>
        </div>

        {/* Totais */}
        {preview && (
          <div className="stat-grid" style={{ marginBottom: 20 }}>
            {preview.totais.map((t, i) => (
              <div key={i} className={`stat-card ${t.color || 'blue'}`}>
                <div className={`stat-icon ${t.color || 'blue'}`}>≈</div>
                <div className="stat-label">{t.label}</div>
                <div className="stat-value" style={{ fontSize: 18, color: t.color === 'green' ? 'var(--green)' : t.color === 'red' ? 'var(--red)' : undefined }}>
                  {t.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Preview Table */}
        <div className="card print-report-only">
          <div className="card-header">
            <div>
              <div className="card-title">{getTitle()}</div>
              <div className="card-subtitle">Período: {getPeriodo()} — {empresa?.razaoSocial}</div>
            </div>
          </div>
          {tipo === 'fluxo' ? (
            <div style={{ display: 'flex', flexDirection: 'column', overflowX: 'auto' }}>
              <div style={{
                display: 'flex', justifyContent: 'space-between', padding: '10px 18px',
                background: 'var(--bg-base)', borderBottom: '2px solid var(--border)',
                fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase'
              }}>
                <span>Categorias</span>
                <div style={{ display: 'flex', gap: 16 }}>
                  {drilldownData.months.map(m => (
                    <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right' }}>{m.toLocaleString('pt-BR', { month: 'short', year: '2-digit' })}</span>
                  ))}
                  <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8 }}>Total Acum.</span>
                </div>
              </div>

              {/* Fluxo de Caixa Dinâmico (Kanban Vertical) */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {fluxoOrder.map(cat => {
                  if (cat === 'header_margem_bruta') {
                    const totalMargem = drilldownData.monthlySummary.reduce((a, b) => a + b.margemBruta, 0);
                    const recTotal = drilldownData.groups.receitas.total;
                    return (
                      <div draggable onDragStart={(e) => handleDragStart(e, cat)} onDragOver={handleDragOver} onDrop={(e) => { e.stopPropagation(); handleDrop(e, cat); }} key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', background: 'rgba(96,0,0,0.05)', fontWeight: 700, fontSize: 13, borderTop: '2px solid rgba(96,0,0,0.12)', borderBottom: '1px solid rgba(96,0,0,0.08)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ cursor: 'grab', marginRight: 4, color: 'var(--border)', fontSize: '16px' }} title="Arraste para reordenar">⣿</span><span>(=) Resultado Bruto (Receita − Custos)</span></div>
                        <div style={{ display: 'flex', gap: 16 }}>
                          {drilldownData.monthlySummary.map(s => {
                            const recVal = drilldownData.groups.receitas.monthlyTotals[s.key];
                            const pct = recVal ? (s.margemBruta / recVal) * 100 : 0;
                            return (
                              <span key={s.key} style={{ minWidth: 100, textAlign: 'right', color: s.margemBruta >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                                <span>{fmt.currency(s.margemBruta)}</span>
                                {s.margemBruta !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                              </span>
                            );
                          })}
                          <span style={{ minWidth: 100, textAlign: 'right', fontWeight: 800, borderLeft: '1px solid var(--border)', paddingLeft: 8, color: totalMargem >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                            <span>{fmt.currency(totalMargem)}</span>
                            {totalMargem !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{(recTotal ? (totalMargem / recTotal) * 100 : 0).toFixed(1)}%</span>}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (cat === 'header_despesas') {
                    return (
                      <div draggable onDragStart={(e) => handleDragStart(e, cat)} onDragOver={handleDragOver} onDrop={(e) => { e.stopPropagation(); handleDrop(e, cat); }} key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', background: 'rgba(0,0,0,0.02)', fontWeight: 700, fontSize: 13, borderBottom: '1px solid rgba(0,0,0,0.06)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ cursor: 'grab', marginRight: 4, color: 'var(--border)', fontSize: '16px' }} title="Arraste para reordenar">⣿</span><span>Despesas Totais</span></div>
                        <div style={{ display: 'flex', gap: 16 }}>
                          {drilldownData.monthlySummary.map(s => {
                            const val = drilldownData.groups.despesas_impostos.monthlyTotals[s.key] + drilldownData.groups.despesas_fixas.monthlyTotals[s.key] + drilldownData.groups.despesas_variaveis.monthlyTotals[s.key] + drilldownData.groups.despesas_pessoal.monthlyTotals[s.key] + drilldownData.groups.despesas_bancarias.monthlyTotals[s.key] + drilldownData.groups.despesas_terceiros.monthlyTotals[s.key] + drilldownData.groups.outras_despesas.monthlyTotals[s.key];
                            const recVal = drilldownData.groups.receitas.monthlyTotals[s.key];
                            const pct = recVal ? (Math.abs(val) / recVal) * 100 : 0;
                            return (
                              <span key={s.key} style={{ color: val === 0 ? 'var(--text-muted)' : 'var(--red)', fontWeight: 700, minWidth: 100, textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                                <span>{val !== 0 ? '-' : ''}{fmt.currency(val)}</span>
                                {val !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                              </span>
                            );
                          })}
                          <span style={{ color: 'var(--red)', fontWeight: 800, minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                            {(() => {
                              const totalDesp = drilldownData.groups.despesas_impostos.total + drilldownData.groups.despesas_fixas.total + drilldownData.groups.despesas_variaveis.total + drilldownData.groups.despesas_pessoal.total + drilldownData.groups.despesas_bancarias.total + drilldownData.groups.despesas_terceiros.total + drilldownData.groups.outras_despesas.total;
                              const recTotal = drilldownData.groups.receitas.total;
                              const pct = recTotal ? (Math.abs(totalDesp) / recTotal) * 100 : 0;
                              return (
                                <>
                                  <span>{totalDesp !== 0 ? '-' : ''}{fmt.currency(totalDesp)}</span>
                                  {totalDesp !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                                </>
                              );
                            })()}
                          </span>
                        </div>
                      </div>
                    );
                  }
                  
                  if (cat === 'header_rec_bruta') {
                    return (
                      <div draggable onDragStart={(e) => handleDragStart(e, cat)} onDragOver={handleDragOver} onDrop={(e) => { e.stopPropagation(); handleDrop(e, cat); }} key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', background: 'rgba(96,0,0,0.04)', fontWeight: 700, fontSize: 13, borderBottom: '1px solid rgba(96,0,0,0.08)', borderTop: '1px solid rgba(96,0,0,0.1)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ cursor: 'grab', marginRight: 4, color: 'var(--border)', fontSize: '16px' }} title="Arraste para reordenar">⣿</span><span>(=) Receita Operacional Bruta (Receita - Custos - Despesas)</span></div>
                        <div style={{ display: 'flex', gap: 16 }}>
                          {drilldownData.monthlySummary.map(s => {
                            const recVal = drilldownData.groups.receitas.monthlyTotals[s.key];
                            const pct = recVal ? (s.recOp / recVal) * 100 : 0;
                            return (
                              <span key={s.key} style={{ minWidth: 100, textAlign: 'right', color: s.recOp >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                                <span>{fmt.currency(s.recOp)}</span>
                                {s.recOp !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                              </span>
                            );
                          })}
                          <span style={{ minWidth: 100, textAlign: 'right', fontWeight: 800, borderLeft: '1px solid var(--border)', paddingLeft: 8, color: drilldownData.monthlySummary.reduce((a, b) => a + b.recOp, 0) >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                            <span>{fmt.currency(drilldownData.monthlySummary.reduce((a, b) => a + b.recOp, 0))}</span>
                            {drilldownData.monthlySummary.reduce((a, b) => a + b.recOp, 0) !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{(drilldownData.groups.receitas.total ? (drilldownData.monthlySummary.reduce((a, b) => a + b.recOp, 0) / drilldownData.groups.receitas.total) * 100 : 0).toFixed(1)}%</span>}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (cat === 'header_res_bruto') {
                    return (
                      <div draggable onDragStart={(e) => handleDragStart(e, cat)} onDragOver={handleDragOver} onDrop={(e) => { e.stopPropagation(); handleDrop(e, cat); }} key={cat} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', background: 'rgba(96,0,0,0.06)', fontWeight: 700, fontSize: 13, borderTop: '2px solid rgba(96,0,0,0.15)', borderBottom: '1px solid rgba(96,0,0,0.08)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ cursor: 'grab', marginRight: 4, color: 'var(--border)', fontSize: '16px' }} title="Arraste para reordenar">⣿</span><span>(=) Resultado Bruto Mensal</span></div>
                        <div style={{ display: 'flex', gap: 16 }}>
                          {drilldownData.monthlySummary.map(s => {
                            const recVal = drilldownData.groups.receitas.monthlyTotals[s.key];
                            const pct = recVal ? (s.resBruto / recVal) * 100 : 0;
                            return (
                              <span key={s.key} style={{ minWidth: 100, textAlign: 'right', color: s.resBruto >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                                <span>{fmt.currency(s.resBruto)}</span>
                                {s.resBruto !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                              </span>
                            );
                          })}
                          <span style={{ minWidth: 100, textAlign: 'right', fontWeight: 800, borderLeft: '1px solid var(--border)', paddingLeft: 8, color: drilldownData.monthlySummary.reduce((a, b) => a + b.resBruto, 0) >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                            <span>{fmt.currency(drilldownData.monthlySummary.reduce((a, b) => a + b.resBruto, 0))}</span>
                            {drilldownData.monthlySummary.reduce((a, b) => a + b.resBruto, 0) !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{(drilldownData.groups.receitas.total ? (drilldownData.monthlySummary.reduce((a, b) => a + b.resBruto, 0) / drilldownData.groups.receitas.total) * 100 : 0).toFixed(1)}%</span>}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  if (cat === 'nao_categorizados') {
                    if (drilldownData.groups.nao_categorizados.total === 0) return null;
                    return (
                       <div key={cat} style={{ border: '2px solid var(--red)', margin: '10px 0', borderRadius: 4 }}>
                         {renderGroupRow('nao_categorizados', drilldownData.groups.nao_categorizados, drilldownData.months)}
                       </div>
                    );
                  }

                  if (!drilldownData.groups[cat as keyof typeof drilldownData.groups]) return null;
                  return renderGroupRow(cat, drilldownData.groups[cat as keyof typeof drilldownData.groups], drilldownData.months);
                })}
              </div>

              {/* 9. Resultado Mensal Líquido */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '14px 18px', background: 'rgba(34,197,94,0.15)',
                fontWeight: 700, fontSize: 13, borderTop: '2px solid rgba(34,197,94,0.3)',
                borderBottom: '1px solid rgba(34,197,94,0.15)'
              }}>
                <span>(=) Resultado Mensal Líquido</span>
                <div style={{ display: 'flex', gap: 16 }}>
                  {drilldownData.monthlySummary.map(s => {
                    const recVal = drilldownData.groups.receitas.monthlyTotals[s.key];
                    const pct = recVal ? (s.resLiq / recVal) * 100 : 0;
                    return (
                      <span key={s.key} style={{ minWidth: 100, textAlign: 'right', color: s.resLiq >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                        <span>{fmt.currency(s.resLiq)}</span>
                        {s.resLiq !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{pct.toFixed(1)}%</span>}
                      </span>
                    );
                  })}
                  <span style={{ minWidth: 100, textAlign: 'right', fontWeight: 800, borderLeft: '1px solid var(--border)', paddingLeft: 8, color: drilldownData.monthlySummary.reduce((a, b) => a + b.resLiq, 0) >= 0 ? 'var(--green)' : 'var(--red)', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                    <span>{fmt.currency(drilldownData.monthlySummary.reduce((a, b) => a + b.resLiq, 0))}</span>
                    {drilldownData.monthlySummary.reduce((a, b) => a + b.resLiq, 0) !== 0 && <span style={{ fontSize: 9, color: 'var(--text-muted)', fontWeight: 500, marginTop: 2 }}>{(drilldownData.groups.receitas.total ? (drilldownData.monthlySummary.reduce((a, b) => a + b.resLiq, 0) / drilldownData.groups.receitas.total) * 100 : 0).toFixed(1)}%</span>}
                  </span>
                </div>
              </div>

              {/* Saldos dos Portadores */}
              <div style={{ marginTop: 20, borderTop: '2px dashed var(--border)', paddingTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 18px', fontSize: 13, fontWeight: 700, color: 'var(--text-main)', marginBottom: 8 }}>
                  <span>Saldos Finais dos Portadores (Fim de cada Mês)</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => (
                      <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right', fontSize: 11, color: 'var(--text-muted)' }}>{m.toLocaleString('pt-BR', { month: 'short', year: '2-digit' })}</span>
                    ))}
                    <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, fontSize: 11, color: 'var(--text-muted)' }}>Final Período</span>
                  </div>
                </div>
                {store.getPortadores(empresaId).filter(p => p.ativo).map(p => {
                  const finalSaldo = store.getSaldoPortador(p.id, empresaId, dataFim);
                  return (
                    <div key={p.id} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '8px 18px', fontSize: 12, color: 'var(--text-secondary)'
                    }}>
                      <span>🏦 {p.nome}</span>
                      <div style={{ display: 'flex', gap: 16 }}>
                        {drilldownData.months.map(m => {
                          const eom = new Date(m.getFullYear(), m.getMonth() + 1, 0).toISOString().split('T')[0];
                          const limitDate = eom > dataFim ? dataFim : eom;
                          const saldoMes = store.getSaldoPortador(p.id, empresaId, limitDate);
                          return (
                            <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right', fontWeight: 600, color: saldoMes >= 0 ? 'var(--green)' : 'var(--red)' }}>
                              {fmt.currency(saldoMes)}
                            </span>
                          );
                        })}
                        <span style={{ minWidth: 100, textAlign: 'right', fontWeight: 700, borderLeft: '1px solid var(--border)', paddingLeft: 8, color: finalSaldo >= 0 ? 'var(--green)' : 'var(--red)' }}>
                          {fmt.currency(finalSaldo)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Auditoria de Fluxo de Caixa */}
              <div style={{ marginTop: 24, borderTop: '2px solid var(--border)', paddingTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 18px', fontSize: 13, fontWeight: 700, color: 'var(--text-main)', marginBottom: 8 }}>
                  <span>Auditoria do Fluxo de Caixa (Prova Real)</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => (
                      <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right', fontSize: 11, color: 'var(--text-muted)' }}>{m.toLocaleString('pt-BR', { month: 'short', year: '2-digit' })}</span>
                    ))}
                    <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, fontSize: 11, color: 'var(--text-muted)' }}>Acumulado</span>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 18px', fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>Saldo Inicial (Início do Mês)</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => {
                      const limitDatePrev = new Date(m.getFullYear(), m.getMonth(), 0).toISOString().split('T')[0];
                      const sInicial = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDatePrev), 0);
                      return <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right' }}>{fmt.currency(sInicial)}</span>;
                    })}
                    {(() => {
                       const mFirst = drilldownData.months[0];
                       const limitDatePrevGlobal = mFirst ? new Date(mFirst.getFullYear(), mFirst.getMonth(), 0).toISOString().split('T')[0] : dataIni;
                       const globalInicial = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDatePrevGlobal), 0);
                       return <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8 }}>{fmt.currency(globalInicial)}</span>;
                    })()}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 18px', fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>(+) Entradas no Período</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => {
                      const val = drilldownData.groups.receitas.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.liberacoes.monthlyTotals[m.toISOString().slice(0, 7)];
                      return <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right', color: 'var(--green)' }}>{fmt.currency(val)}</span>;
                    })}
                    <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, color: 'var(--green)' }}>
                      {fmt.currency(drilldownData.groups.receitas.total + drilldownData.groups.liberacoes.total)}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 18px', fontSize: 12, color: 'var(--text-secondary)' }}>
                  <span>(-) Saídas no Período</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => {
                      const desp = drilldownData.groups.despesas_impostos.monthlyTotals[m.toISOString().slice(0, 7)] +
                                   drilldownData.groups.despesas_fixas.monthlyTotals[m.toISOString().slice(0, 7)] +
                                   drilldownData.groups.despesas_variaveis.monthlyTotals[m.toISOString().slice(0, 7)] +
                                   drilldownData.groups.despesas_pessoal.monthlyTotals[m.toISOString().slice(0, 7)] +
                                   drilldownData.groups.despesas_bancarias.monthlyTotals[m.toISOString().slice(0, 7)] +
                                   drilldownData.groups.despesas_terceiros.monthlyTotals[m.toISOString().slice(0, 7)] +
                                   drilldownData.groups.outras_despesas.monthlyTotals[m.toISOString().slice(0, 7)];
                      const val = drilldownData.groups.custos.monthlyTotals[m.toISOString().slice(0, 7)] + desp + drilldownData.groups.investimentos.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.emprestimos.monthlyTotals[m.toISOString().slice(0, 7)];
                      return <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right', color: 'var(--red)' }}>{fmt.currency(val)}</span>;
                    })}
                    {(() => {
                      const despTotal = drilldownData.groups.despesas_impostos.total + drilldownData.groups.despesas_fixas.total + drilldownData.groups.despesas_variaveis.total + drilldownData.groups.despesas_pessoal.total + drilldownData.groups.despesas_bancarias.total + drilldownData.groups.despesas_terceiros.total + drilldownData.groups.outras_despesas.total;
                      const globalSaidas = drilldownData.groups.custos.total + despTotal + drilldownData.groups.investimentos.total + drilldownData.groups.emprestimos.total;
                      return <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, color: 'var(--red)' }}>{fmt.currency(globalSaidas)}</span>;
                    })()}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 18px', fontSize: 12, fontWeight: 600, color: 'var(--text-main)', background: 'var(--bg-body)' }}>
                  <span>(=) Saldo Final Calculado</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => {
                      const limitDatePrev = new Date(m.getFullYear(), m.getMonth(), 0).toISOString().split('T')[0];
                      const sInicial = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDatePrev), 0);
                      const entradas = drilldownData.groups.receitas.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.liberacoes.monthlyTotals[m.toISOString().slice(0, 7)];
                      const desp = drilldownData.groups.despesas_impostos.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_fixas.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_variaveis.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_pessoal.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_bancarias.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_terceiros.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.outras_despesas.monthlyTotals[m.toISOString().slice(0, 7)];
                      const saidas = drilldownData.groups.custos.monthlyTotals[m.toISOString().slice(0, 7)] + desp + drilldownData.groups.investimentos.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.emprestimos.monthlyTotals[m.toISOString().slice(0, 7)];
                      const transferencias = drilldownData.groups.transferencias.monthlyTotals[m.toISOString().slice(0, 7)];
                      const naoCat = drilldownData.groups.nao_categorizados.monthlyTotals[m.toISOString().slice(0, 7)];
                      const calc = sInicial + entradas - saidas + transferencias + naoCat;
                      return <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right' }}>{fmt.currency(calc)}</span>;
                    })}
                    {(() => {
                       const mFirst = drilldownData.months[0];
                       const limitDatePrevGlobal = mFirst ? new Date(mFirst.getFullYear(), mFirst.getMonth(), 0).toISOString().split('T')[0] : dataIni;
                       const globalInicial = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDatePrevGlobal), 0);
                       const entradas = drilldownData.groups.receitas.total + drilldownData.groups.liberacoes.total;
                       const despTotal = drilldownData.groups.despesas_impostos.total + drilldownData.groups.despesas_fixas.total + drilldownData.groups.despesas_variaveis.total + drilldownData.groups.despesas_pessoal.total + drilldownData.groups.despesas_bancarias.total + drilldownData.groups.despesas_terceiros.total + drilldownData.groups.outras_despesas.total;
                       const saidas = drilldownData.groups.custos.total + despTotal + drilldownData.groups.investimentos.total + drilldownData.groups.emprestimos.total;
                       const calcGlobal = globalInicial + entradas - saidas + drilldownData.groups.transferencias.total + drilldownData.groups.nao_categorizados.total;
                       return <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8 }}>{fmt.currency(calcGlobal)}</span>;
                    })()}
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 18px', fontSize: 12, fontWeight: 700, color: 'var(--text-main)', borderTop: '1px solid var(--border)' }}>
                  <span>Status da Auditoria (Diferença)</span>
                  <div style={{ display: 'flex', gap: 16 }}>
                    {drilldownData.months.map(m => {
                      const limitDatePrev = new Date(m.getFullYear(), m.getMonth(), 0).toISOString().split('T')[0];
                      const sInicial = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDatePrev), 0);
                      const entradas = drilldownData.groups.receitas.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.liberacoes.monthlyTotals[m.toISOString().slice(0, 7)];
                      const desp = drilldownData.groups.despesas_impostos.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_fixas.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_variaveis.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_pessoal.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_bancarias.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.despesas_terceiros.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.outras_despesas.monthlyTotals[m.toISOString().slice(0, 7)];
                      const saidas = drilldownData.groups.custos.monthlyTotals[m.toISOString().slice(0, 7)] + desp + drilldownData.groups.investimentos.monthlyTotals[m.toISOString().slice(0, 7)] + drilldownData.groups.emprestimos.monthlyTotals[m.toISOString().slice(0, 7)];
                      const calc = sInicial + entradas - saidas;
                      
                      const eom = new Date(m.getFullYear(), m.getMonth() + 1, 0).toISOString().split('T')[0];
                      const limitDateEnd = eom > dataFim ? dataFim : eom;
                      const real = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDateEnd), 0);
                      
                      const diff = real - calc;
                      const isOk = Math.abs(diff) < 0.05;
                      
                      return (
                        <span key={m.getTime()} style={{ minWidth: 100, textAlign: 'right', color: isOk ? 'var(--green)' : 'var(--red)', background: isOk ? 'var(--green-bg)' : 'var(--red-bg)', padding: '2px 4px', borderRadius: 4 }}>
                          {isOk ? '✓ OK' : fmt.currency(diff)}
                        </span>
                      );
                    })}
                    {(() => {
                       const mFirst = drilldownData.months[0];
                       const limitDatePrevGlobal = mFirst ? new Date(mFirst.getFullYear(), mFirst.getMonth(), 0).toISOString().split('T')[0] : dataIni;
                       const globalInicial = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, limitDatePrevGlobal), 0);
                       const entradas = drilldownData.groups.receitas.total + drilldownData.groups.liberacoes.total;
                       const despTotal = drilldownData.groups.despesas_impostos.total + drilldownData.groups.despesas_fixas.total + drilldownData.groups.despesas_variaveis.total + drilldownData.groups.despesas_pessoal.total + drilldownData.groups.despesas_bancarias.total + drilldownData.groups.despesas_terceiros.total + drilldownData.groups.outras_despesas.total;
                       const saidas = drilldownData.groups.custos.total + despTotal + drilldownData.groups.investimentos.total + drilldownData.groups.emprestimos.total;
                       const calcGlobal = globalInicial + entradas - saidas;
                       
                       const realGlobal = store.getPortadores(empresaId).filter(p => p.ativo).reduce((acc, p) => acc + store.getSaldoPortador(p.id, empresaId, dataFim), 0);
                       const diff = realGlobal - calcGlobal;
                       const isOk = Math.abs(diff) < 0.05;
                       
                       return (
                         <span style={{ minWidth: 100, textAlign: 'right', borderLeft: '1px solid var(--border)', paddingLeft: 8, color: isOk ? 'var(--green)' : 'var(--red)' }}>
                           {isOk ? '✓ OK' : fmt.currency(diff)}
                         </span>
                       );
                    })()}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>{getColumns().map(c => <th key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {preview?.rows.length === 0 ? (
                    <tr><td colSpan={9}>
                      <div className="empty-state">
                        <div className="empty-state-icon"><IcoClipboardList size={20} strokeWidth={2} aria-hidden /></div>
                        <h3>Nenhum dado para o período</h3>
                      </div>
                    </td></tr>
                  ) : preview?.rows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => <td key={j}>{cell}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showWhatsAppModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowWhatsAppModal(false)}>
          <div className="modal modal-md">
            <div className="modal-header">
              <h2 className="modal-title">Disparo de Relatório — WhatsApp</h2>
              <button className="modal-close" onClick={() => setShowWhatsAppModal(false)}>✕</button>
            </div>
            
            {grupoWhatsRelatorio && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 12px', borderRadius: 10, background: '#f0fdf4', border: '1px solid #bbf7d0', marginBottom: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: '#15803d', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="destino-wpp-relatorio"
                    checked={modoEnvioWhatsRelatorio === 'grupo'}
                    onChange={() => setModoEnvioWhatsRelatorio('grupo')}
                  />
                  <span>Grupo do Cliente: <strong>{grupoWhatsRelatorio.groupName}</strong></span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 500, color: '#374151', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    name="destino-wpp-relatorio"
                    checked={modoEnvioWhatsRelatorio === 'numero'}
                    onChange={() => setModoEnvioWhatsRelatorio('numero')}
                  />
                  <span>Enviar para um número individual</span>
                </label>
              </div>
            )}

            {modoEnvioWhatsRelatorio === 'numero' && (
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Número do WhatsApp (DDD + Número)</label>
              <input 
                type="text" 
                className="form-control" 
                value={whatsappPhone} 
                onChange={e => setWhatsappPhone(e.target.value.replace(/\D/g, ''))} 
                placeholder="Ex: 46999048990"
              />
            </div>
            )}

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label">Mensagem Formatada (Você pode editar se quiser)</label>
              <textarea 
                className="form-control" 
                style={{ minHeight: 250, fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }}
                value={whatsappMessage} 
                onChange={e => setWhatsappMessage(e.target.value)} 
              />
            </div>

            <div className="form-actions">
              <button className="btn btn-secondary" onClick={() => setShowWhatsAppModal(false)}>Cancelar</button>
              <button 
                className="btn btn-success" 
                onClick={handleWhatsAppSend} 
                disabled={sendingWhatsApp}
                style={{ background: '#25D366', borderColor: '#25D366', color: '#fff' }}
              >
                {sendingWhatsApp ? 'Enviando...' : '✓ Enviar via WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      )}
      {viewPdfData && (
        <div className="modal-overlay no-print" onClick={e => e.target === e.currentTarget && setViewPdfData(false)}>
          <div className="modal modal-lg ata-print-container" style={{ maxWidth: 850, background: 'var(--bg-card)', padding: 0 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header no-print" style={{ marginBottom: 0, padding: 24, borderBottom: '1px solid var(--border)' }}>
              <h2 className="modal-title">Visualizar PDF Analítico</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" onClick={generateRealPDF} disabled={isGeneratingPdf}>
                  {isGeneratingPdf ? 'Gerando...' : 'Baixar PDF'}
                </button>
                <button className="modal-close" style={{ position: 'relative', top: 0, right: 0 }} onClick={() => setViewPdfData(false)}>✕</button>
              </div>
            </div>

            <div style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              <div id="relatorio-print-area" style={{ 
                padding: '60px', minHeight: '1123px', background: '#fff', color: '#000', 
                width: '794px', margin: '0 auto', boxSizing: 'border-box', fontFamily: 'sans-serif', letterSpacing: 'normal' 
              }}>
                <div style={{ borderBottom: '3px solid #8c1a22', paddingBottom: 24, marginBottom: 32, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <img src={typeof window !== "undefined" ? window.location.origin + "/logo.png" : "/logo.png"} alt="Logo" style={{ height: 45, width: 'auto', marginBottom: 8, display: 'block' }} crossOrigin="anonymous" />
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1, color: '#8c1a22', marginBottom: 12 }}>Privilege Contabilidade e Consultoria</div>
                    <h1 style={{ fontSize: 24, fontWeight: 700, color: '#000', margin: 0, lineHeight: 1.2 }}>Relatório Analítico Detalhado</h1>
                    <div style={{ fontSize: 14, color: '#4b5563', marginTop: 4, fontWeight: 600, textTransform: 'uppercase' }}>{empresa?.nomeFantasia || empresa?.razaoSocial}</div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 13, color: '#4b5563' }}>
                    <div style={{ fontWeight: 700, color: '#000', fontSize: 15, marginBottom: 2 }}>{getTitle()}</div>
                    <div>Período: {getPeriodo()}</div>
                  </div>
                </div>

                <div style={{ fontSize: 12, lineHeight: 1.6 }}>
                  {fluxoOrder.map(groupKey => {
                    const group = (drilldownData.groups as any)[groupKey];
                    if (!group || group.total === 0) return null;
                    return (
                      <div key={groupKey} style={{ marginBottom: 16 }}>
                        <div style={{ background: '#f3f4f6', padding: '8px 12px', fontWeight: 700, color: '#111827', display: 'flex', justifyContent: 'space-between', borderLeft: '4px solid #8c1a22' }}>
                          <span style={{ textTransform: 'uppercase' }}>{group.label}</span>
                          <span>{fmt.currency(group.total)}</span>
                        </div>
                        {group.subaccounts.map((sub: any) => (
                          <div key={sub.id} style={{ padding: '8px 12px 4px', borderBottom: '1px dotted #d1d5db' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#374151', fontSize: 11, marginBottom: 4 }}>
                              <span>{sub.desc}</span>
                              <span>{fmt.currency(sub.total)}</span>
                            </div>
                            <div style={{ paddingLeft: 12, marginBottom: 6 }}>
                              {sub.lancs.map((l: any) => (
                                <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#6b7280', padding: '3px 0', borderBottom: '1px solid #f3f4f6' }}>
                                  <span style={{ width: 60 }}>{fmt.date(l.data)}</span>
                                  <span style={{ flex: 1, paddingLeft: 8 }}>{l.descricao} {portadores.find(p => p.id === l.portadorId)?.nome ? `(Ref: ${portadores.find(p => p.id === l.portadorId)?.nome})` : ''}</span>
                                  <span style={{ width: 100, textAlign: 'right', fontWeight: 600, color: (l.valorLinha ?? l.valor) >= 0 ? '#16a34a' : '#ef4444' }}>{fmt.currency(l.valorLinha ?? (l.tipo === 'receita' ? l.valor : -l.valor))}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
                
                <div style={{ marginTop: 24, borderTop: '2px solid #e5e7eb', paddingTop: 16 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 12, color: '#111827', textTransform: 'uppercase' }}>Resumo de Totais (Relatório Gerencial)</h3>
                  {preview?.totais.map((t, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 12px', fontSize: 13, fontWeight: 700, background: idx % 2 === 0 ? '#f9fafb' : '#fff' }}>
                      <span style={{ color: '#4b5563' }}>{t.label}</span>
                      <span style={{ color: t.color === 'green' ? '#16a34a' : t.color === 'red' ? '#dc2626' : '#111827' }}>{t.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
// force refresh

// force refresh 2

// force refresh 3

// force refresh 4
