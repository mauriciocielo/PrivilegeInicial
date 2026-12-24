'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { store, type Lancamento, type PlanoConta, type Portador, type Empresa, type Cliente, uid } from '../../../lib/store';
import { fmt } from '../../../lib/reports';
import { redirectToWhatsAppShare } from '@/lib/whatsapp-share';
import { toast } from 'sonner';
import { confirmAsync } from '../../../components/ConfirmProvider';
import { downloadCsv } from '../../../lib/csv';
import { gerarRemessaSicoob240, nomeArquivoRemessa, RemessaSicoobInvalidaError, type BeneficiarioSicoob, type PagamentoCnab } from '../../../lib/cnab/sicoob240';
import { gerarBoletoSicoob, barrasITF } from '../../../lib/cnab/boleto-sicoob';
import BoletoSicoobOficial from '../../../components/BoletoSicoobOficial';
import { AlertTriangle as IcoAlertTriangle, BarChart3 as IcoBarChart3, Building2 as IcoBuilding2, CheckCircle2 as IcoCheckCircle2, Hourglass as IcoHourglass, Wallet as IcoWallet } from 'lucide-react';
import { Pencil as IcoPencil, Trash2 as IcoTrash2 } from 'lucide-react';

/** Código de barras Interleaved 2 of 5 como SVG (padrão do boleto). */
function CodigoBarrasBoleto({ codigo, altura = 50 }: { codigo: string; altura?: number }) {
  let larguras: number[];
  try { larguras = barrasITF(codigo); } catch { return null; }
  const unidade = 1.1; // largura do módulo estreito em px
  const total = larguras.reduce((a, b) => a + b, 0) * unidade;
  let x = 0;
  const barras: { x: number; w: number }[] = [];
  larguras.forEach((l, i) => {
    const w = l * unidade;
    if (i % 2 === 0) barras.push({ x, w }); // índices pares = barra preta
    x += w;
  });
  return (
    <svg width={total} height={altura} viewBox={`0 0 ${total} ${altura}`} style={{ display: 'block' }} aria-label="Código de barras do boleto">
      {barras.map((b, i) => <rect key={i} x={b.x} y={0} width={b.w} height={altura} fill="#000" />)}
    </svg>
  );
}

type Filtros = { portadorId: string; search: string; mes: string; planoContaId: string; clienteId: string; vencimento: 'todos' | 'vencidos' | 'hoje' | 'proximos7' | 'proximos30' };

type ConfigSicoob = {
  agencia: string; digitoAgencia: string; conta: string; digitoConta: string;
  convenio: string; carteira: string;
  modalidadeCarteira: string; sequencialRemessa: number; proximoNossoNumero: number;
};
const CONFIG_SICOOB_KEY = (eid: string) => `cf_cnab_sicoob_${eid}`;
const CONFIG_SICOOB_PADRAO: ConfigSicoob = {
  agencia: '4342',
  digitoAgencia: '0',
  conta: '175204',
  digitoConta: '9',
  convenio: '4276485',
  carteira: '1',
  modalidadeCarteira: '01',
  sequencialRemessa: 1,
  proximoNossoNumero: 1,
};

function baixarTexto(conteudo: string, nome: string) {
  const blob = new Blob([conteudo], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome; a.click();
  URL.revokeObjectURL(url);
}

const parseMoney = (value: unknown): number => {
  if (typeof value === 'number') return Math.abs(value);
  const raw = String(value || '').trim();
  if (!raw) return 0;
  return Math.abs(Number(raw.replace(/[R$\s]/g, '').replace(/\(/g, '-').replace(/\)/g, '').replace(/\./g, '').replace(',', '.'))) || 0;
};

const today = () => new Date().toISOString().split('T')[0];
const addDays = (dateStr: string, days: number) => {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
};

export default function ContasReceberPage() {
  const [empresaId, setEmpresaId] = useState('');
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
  const [lancamentos, setLancamentos] = useState<Lancamento[]>([]);
  const [planoContas, setPlanoContas] = useState<PlanoConta[]>([]);
  const [portadores, setPortadores] = useState<Portador[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [filtros, setFiltros] = useState<Filtros>({ portadorId: '', search: '', mes: '', planoContaId: '', clienteId: '', vencimento: 'todos' });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<Lancamento | null>(null);
  const [contaSearch, setContaSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Partial<Lancamento>>({});
  const [sortBy, setSortBy] = useState<{ key: 'data' | 'valor'; dir: 'asc' | 'desc' }>({ key: 'data', dir: 'asc' });
  const [triedSave, setTriedSave] = useState(false);

  // C6 / Sicoob Boleto Híbrido modal state
  const [showC6BoletoModal, setShowC6BoletoModal] = useState(false);
  const [c6BoletoLanc, setC6BoletoLanc] = useState<Lancamento | null>(null);
  const [c6Sacado, setC6Sacado] = useState({ nome: '', cpfCnpj: '', endereco: '' });
  const [emitirBoletoAoSalvar, setEmitirBoletoAoSalvar] = useState(true);
  const [gerandoPixSicoob, setGerandoPixSicoob] = useState(false);
  const [enviandoEmailBoleto, setEnviandoEmailBoleto] = useState(false);
  const [pixSicoobDados, setPixSicoobDados] = useState<{
    brcode: string;
    txid: string;
    chave: string;
    boletoRegistradoOnline?: boolean;
    pdfBoletoOficialBase64?: string | null;
    motivoCodigoBarrasNaoRegistrado?: string | null;
    codigoBarrasOficial?: string;
    linhaDigitavelOficial?: string;
    nossoNumeroOficial?: string;
  } | null>(null);

  // Remessa CNAB 240 Sicoob
  const [showRemessaConfig, setShowRemessaConfig] = useState(false);
  const [configSicoob, setConfigSicoob] = useState<ConfigSicoob>(CONFIG_SICOOB_PADRAO);
  const [rascunhoCfg, setRascunhoCfg] = useState<ConfigSicoob>(CONFIG_SICOOB_PADRAO);

  const load = useCallback((eId: string) => {
    if (!eId) return;
    setEmpresaId(eId);
    const all = store.getLancamentos(eId).filter(l => l.tipo === 'receita');
    setLancamentos(all);
    setPlanoContas(store.getPlanoContas(eId).filter(p => p.nivel === 3 && p.ativo && p.tipo === 'receita'));
    setPortadores(store.getPortadores(eId).filter(p => p.ativo));
    setClientes(store.getClientes(eId).filter(c => c.ativo && (c.tipo === 'cliente' || c.tipo === 'ambos')));
    setEmpresa(store.getEmpresas().find(e => e.id === eId) || null);
    try {
      const salvo = JSON.parse(localStorage.getItem(CONFIG_SICOOB_KEY(eId)) || 'null');
      setConfigSicoob({
        ...CONFIG_SICOOB_PADRAO,
        ...(salvo || {}),
        agencia: salvo?.agencia?.trim() || CONFIG_SICOOB_PADRAO.agencia,
        conta: salvo?.conta?.trim() || CONFIG_SICOOB_PADRAO.conta,
        digitoConta: salvo?.digitoConta?.trim() || CONFIG_SICOOB_PADRAO.digitoConta,
        convenio: salvo?.convenio?.trim() || CONFIG_SICOOB_PADRAO.convenio,
        carteira: salvo?.carteira?.trim() || CONFIG_SICOOB_PADRAO.carteira,
        modalidadeCarteira: salvo?.modalidadeCarteira?.trim() || CONFIG_SICOOB_PADRAO.modalidadeCarteira,
      });
    } catch { setConfigSicoob(CONFIG_SICOOB_PADRAO); }
  }, []);

  const salvarConfigSicoob = (cfg: ConfigSicoob) => {
    setConfigSicoob(cfg);
    try { localStorage.setItem(CONFIG_SICOOB_KEY(empresaId), JSON.stringify(cfg)); } catch {}
  };

  const gerarRemessaSicoob = () => {
    const cfg = configSicoob;
    if (!cfg.agencia.trim() || !cfg.conta.trim() || !cfg.digitoConta.trim()) {
      toast.info('Primeiro preencha os dados de cobrança do Sicoob (agência, conta e dígito).');
      setShowRemessaConfig(true);
      return;
    }
    if (!empresa?.cnpj || !empresa?.razaoSocial) { toast.error('A empresa precisa de razão social e CNPJ cadastrados.'); return; }
    const selecionados = filtered.filter(l => selectedIds.includes(l.id));
    if (selecionados.length === 0) { toast.error('Selecione os boletos para a remessa.'); return; }

    let nn = cfg.proximoNossoNumero || 1;
    const pagamentos: PagamentoCnab[] = [];
    const semCliente: string[] = [];
    for (const l of selecionados) {
      const cli = store.getClientes(empresaId).find(c => c.id === l.clienteId);
      if (!cli || !cli.cpfCnpj || !cli.nome) { semCliente.push(l.descricao); continue; }
      pagamentos.push({
        nossoNumero: nn++,
        numeroDocumento: l.numeroDocumento || l.id.replace(/\D/g, '').slice(0, 10) || String(nn),
        valor: l.valor,
        dataVencimento: l.data,
        sacado: {
          documento: cli.cpfCnpj, nome: cli.nome, endereco: cli.endereco || '',
          cep: cli.cep || '', cidade: cli.cidade || '', uf: cli.estado || '',
        },
      });
    }
    if (pagamentos.length === 0) {
      toast.error('Nenhum boleto tem cliente vinculado com nome e CPF/CNPJ. Vincule o cliente nos lançamentos.');
      return;
    }

    const benef: BeneficiarioSicoob = {
      empresaMae: empresa.razaoSocial,
      documentoCedente: empresa.cnpj,
      agencia: cfg.agencia, digitoAgencia: cfg.digitoAgencia, conta: cfg.conta, digitoConta: cfg.digitoConta,
      modalidadeCarteira: cfg.modalidadeCarteira || '01',
      sequencialRemessa: cfg.sequencialRemessa || 1,
    };

    try {
      const conteudo = gerarRemessaSicoob240(benef, pagamentos);
      baixarTexto(conteudo, nomeArquivoRemessa(benef.sequencialRemessa));
      // Avança os contadores para a próxima remessa
      salvarConfigSicoob({ ...cfg, sequencialRemessa: (cfg.sequencialRemessa || 1) + 1, proximoNossoNumero: nn });
      toast.success(`Remessa Sicoob gerada com ${pagamentos.length} boleto(s).${semCliente.length ? ` ${semCliente.length} sem cliente ficaram de fora.` : ''}`);
    } catch (e) {
      const msg = e instanceof RemessaSicoobInvalidaError ? e.message : 'Erro ao gerar a remessa.';
      toast.error(msg);
    }
  };

  useEffect(() => {
    const saved = sessionStorage.getItem('cf_empresa_sel') || '';
    if (saved) load(saved);
    const handler = (e: Event) => load((e as CustomEvent).detail);
    const dataChangeHandler = () => {
      const current = sessionStorage.getItem('cf_empresa_sel') || '';
      if (current) load(current);
    };
    window.addEventListener('empresaChange', handler);
    window.addEventListener('cfDataChange', dataChangeHandler);
    return () => {
      window.removeEventListener('empresaChange', handler);
      window.removeEventListener('cfDataChange', dataChangeHandler);
    };
  }, [load]);

  const todayStr = today();

  const filtered = useMemo(() => {
    return lancamentos.filter(l => {
      if (filtros.portadorId && l.portadorId !== filtros.portadorId) return false;
      if (filtros.planoContaId && l.planoContaId !== filtros.planoContaId) return false;
      if (filtros.clienteId && l.clienteId !== filtros.clienteId) return false;
      if (filtros.search && !l.descricao.toLowerCase().includes(filtros.search.toLowerCase())) return false;
      if (filtros.mes && !l.data.startsWith(filtros.mes)) return false;
      if (filtros.vencimento !== 'todos') {
        if (filtros.vencimento === 'vencidos' && (l.status === 'realizado' || l.data >= todayStr)) return false;
        if (filtros.vencimento === 'hoje' && l.data !== todayStr) return false;
        if (filtros.vencimento === 'proximos7' && (l.data < todayStr || l.data > addDays(todayStr, 7))) return false;
        if (filtros.vencimento === 'proximos30' && (l.data < todayStr || l.data > addDays(todayStr, 30))) return false;
      }
      return true;
    }).sort((a, b) => {
      const r = sortBy.key === 'valor' ? a.valor - b.valor : a.data.localeCompare(b.data);
      return sortBy.dir === 'asc' ? r : -r;
    });
  }, [lancamentos, filtros, todayStr, sortBy]);

  // Limpa a seleção quando os filtros mudam (evita agir sobre itens ocultos)
  useEffect(() => { setSelectedIds([]); }, [filtros]);

  // Esc fecha o modal
  useEffect(() => {
    if (!showModal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowModal(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showModal]);

  const totalSelecionado = useMemo(() => filtered.filter(l => selectedIds.includes(l.id)).reduce((a, l) => a + l.valor, 0), [filtered, selectedIds]);

  const toggleSort = (key: 'data' | 'valor') => setSortBy(s => s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' });
  const sortIcon = (key: 'data' | 'valor') => sortBy.key === key ? (sortBy.dir === 'asc' ? ' ▲' : ' ▼') : '';

  const exportCsv = () => {
    downloadCsv(
      `contas-receber-${todayStr}.csv`,
      ['Vencimento', 'Descrição', 'Fornecedor/Cliente', 'Categoria', 'Portador', 'Nº Doc.', 'Situação', 'Valor'],
      filtered.map(l => [
        fmt.date(l.data),
        l.descricao,
        clientes.find(c => c.id === l.clienteId)?.nome || '',
        (() => { const pc = planoContas.find(p => p.id === l.planoContaId); return pc ? `${pc.codigo} - ${pc.descricao}` : ''; })(),
        portadores.find(p => p.id === l.portadorId)?.nome || '',
        l.numeroDocumento || '',
        getVencStatus(l).label,
        l.valor.toFixed(2).replace('.', ','),
      ]),
    );
  };

  const pendentes = useMemo(() => filtered.filter(l => l.status === 'previsto'), [filtered]);
  const recebidos = useMemo(() => filtered.filter(l => l.status === 'realizado'), [filtered]);
  const totalPendente = useMemo(() => pendentes.reduce((a, l) => a + l.valor, 0), [pendentes]);
  const totalRecebido = useMemo(() => recebidos.reduce((a, l) => a + l.valor, 0), [recebidos]);
  const vencidos = useMemo(() => pendentes.filter(l => l.data < todayStr), [pendentes, todayStr]);

  const meses = useMemo(() => {
    const list: string[] = [];
    const hoje = new Date();
    for (let i = -2; i < 12; i++) {
      const d = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1);
      list.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return list;
  }, []);

  const toggleSelect = (id: string) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleSelectAll = () => setSelectedIds(selectedIds.length === filtered.length ? [] : filtered.map(l => l.id));

  const marcarRecebido = (id: string) => {
    const all = store.getLancamentos();
    const idx = all.findIndex(l => l.id === id);
    if (idx >= 0) {
      store.saveLancamento({ ...all[idx], status: 'realizado' });
      load(empresaId);
    }
  };

  const marcarPendente = (id: string) => {
    const all = store.getLancamentos();
    const idx = all.findIndex(l => l.id === id);
    if (idx >= 0) {
      store.saveLancamento({ ...all[idx], status: 'previsto' });
      load(empresaId);
    }
  };

  const marcarRecebidoLote = async () => {
    if (!(await confirmAsync(`Marcar ${selectedIds.length} conta(s) como RECEBIDAS?`))) return;
    selectedIds.forEach(id => {
      const all = store.getLancamentos();
      const idx = all.findIndex(l => l.id === id);
      if (idx >= 0) store.saveLancamento({ ...all[idx], status: 'realizado' });
    });
    setSelectedIds([]);
    load(empresaId);
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmAsync('Excluir este lançamento?'))) return;
    store.deleteLancamento(id);
    load(empresaId);
    setSelectedIds(prev => prev.filter(x => x !== id));
  };

  const podeEmitirBoleto = (() => {
    if (!empresa) return false;
    const cnpjLimpo = String(empresa.cnpj || '').replace(/\D/g, '');
    if (cnpjLimpo === '58033979000184') return true;
    const texto = `${empresa.razaoSocial || ''} ${empresa.nomeFantasia || ''}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    return texto.includes('PRIVILEGE CONSULTORIA');
  })();

  const openNew = () => {
    setEditItem(null);
    setContaSearch('');
    setTriedSave(false);
    setEmitirBoletoAoSalvar(podeEmitirBoleto);
    setForm({ tipo: 'receita', status: 'previsto', origem: 'manual', data: todayStr, empresaId });
    setShowModal(true);
  };

  const openEdit = (l: Lancamento) => {
    setEditItem(l);
    setContaSearch('');
    setTriedSave(false);
    setEmitirBoletoAoSalvar(false);
    setForm({ ...l });
    setShowModal(true);
  };

  const emitirPixApiParaBoleto = async (lanc: Lancamento, sacadoNome: string, sacadoDoc: string) => {
    setGerandoPixSicoob(true);
    try {
      let clientIdSalvo = '35fcd9a6-cf4b-470d-a665-9785af693fd5';
      try {
        const rawCfg = localStorage.getItem(`cf_openfinance_direct_cfg_${empresaId}`);
        if (rawCfg) {
          const parsed = JSON.parse(rawCfg);
          if (parsed?.sicoob?.clientId) clientIdSalvo = parsed.sicoob.clientId;
        }
      } catch { /* ignore */ }

      const docDigits = (sacadoDoc || '').replace(/\D/g, '');
      const res = await fetch('/api/banco-extrato', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'emitir-cobranca-sicoob',
          empresaId,
          bankId: 'sicoob',
          ambiente: 'producao',
          clientId: clientIdSalvo,
          usarCertificadoEmpresa: true,
          tipoCobranca: docDigits.length === 11 || docDigits.length === 14 ? 'pix_vencimento' : 'pix_imediato',
          chavePix: '58033979000184',
          valor: lanc.valor,
          pagadorNome: sacadoNome,
          pagadorDocumento: docDigits,
          descricao: lanc.descricao,
          dataVencimento: lanc.data,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.brcode) {
        setPixSicoobDados({
          brcode: data.brcode,
          txid: data.txid,
          chave: data.chave || '58033979000184',
          boletoRegistradoOnline: Boolean(data.boletoRegistradoOnline),
          pdfBoletoOficialBase64: data.pdfBoletoOficialBase64 || null,
          motivoCodigoBarrasNaoRegistrado: data.motivoCodigoBarrasNaoRegistrado || null,
          codigoBarrasOficial: data.boleto?.codigoBarras,
          linhaDigitavelOficial: data.boleto?.linhaDigitavel,
          nossoNumeroOficial: data.boleto?.nossoNumero,
        });
        // Salva no observacao o txid se ainda não tiver
        if (!lanc.observacao?.includes(data.txid)) {
          const obsAtualizada = [lanc.observacao, `Sicoob TXID: ${data.txid}`].filter(Boolean).join(' | ');
          store.saveLancamento({ ...lanc, observacao: obsAtualizada });
        }
        toast.success('Boleto Híbrido Sicoob + QR Code Pix API gerado com sucesso!');
      } else if (data.error) {
        toast.warning(`Boleto gerado com código de barras. Aviso Pix API: ${data.error}`);
      }
    } catch {
      // Caso offline, mantém código de barras ITF normal
    } finally {
      setGerandoPixSicoob(false);
    }
  };

  const openC6Boleto = (l: Lancamento) => {
    setC6BoletoLanc(l);
    setPixSicoobDados(null);
    // Auto-fill sacado from linked cliente
    const cli = l.clienteId ? clientes.find(c => c.id === l.clienteId) : null;
    const nomeSacado = cli?.nome || cli?.nomeFantasia || '';
    const docSacado = cli?.cpfCnpj || '';
    setC6Sacado({
      nome: nomeSacado,
      cpfCnpj: docSacado,
      endereco: [cli?.endereco, cli?.cidade, cli?.estado].filter(Boolean).join(', '),
    });
    setShowC6BoletoModal(true);
    void emitirPixApiParaBoleto(l, nomeSacado, docSacado);
  };

  const handleSave = async () => {
    setTriedSave(true);
    if (!form.descricao || !form.valor || Number(form.valor) <= 0 || !form.planoContaId || !form.portadorId || !form.data) {
      toast.error('Preencha todos os campos obrigatórios (valor deve ser maior que zero).');
      return;
    }
    setSaving(true);
    await new Promise(r => setTimeout(r, 250));
    const lanc: Lancamento = {
      // Na edição mantém o que o formulário não mostra (boleto emitido, origem, vínculos, parcelas)
      ...(editItem || {}),
      id: editItem?.id || uid(),
      empresaId,
      data: form.data!,
      descricao: form.descricao!,
      valor: parseMoney(form.valor),
      tipo: 'receita',
      planoContaId: form.planoContaId!,
      portadorId: form.portadorId!,
      status: (form.status || 'previsto') as 'previsto' | 'realizado',
      numeroDocumento: form.numeroDocumento,
      observacao: form.observacao,
      clienteId: form.clienteId || undefined,
      origem: editItem?.origem || 'manual',
      createdAt: editItem?.createdAt || new Date().toISOString(),
    };
    store.saveLancamento(lanc);
    load(empresaId);
    setShowModal(false);
    setSaving(false);
    if (podeEmitirBoleto && emitirBoletoAoSalvar && lanc.status === 'previsto') {
      openC6Boleto(lanc);
    }
  };

  const modalPlanoContas = useMemo(() => planoContas.filter(p => {
    if (!contaSearch) return true;
    const term = contaSearch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return `${p.codigo} ${p.descricao}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(term);
  }), [planoContas, contaSearch]);

  const getVencStatus = (l: Lancamento) => {
    if (l.status === 'realizado') return { label: 'Recebido', cls: 'badge-blue' };
    if (l.data < todayStr) return { label: 'Vencido', cls: 'badge-red' };
    if (l.data === todayStr) return { label: 'Vence Hoje', cls: 'badge-yellow' };
    return { label: 'A Receber', cls: 'badge-green' };
  };

  const hasC6 = empresa?.bancoBoleto === 'c6';

  // Boleto Sicoob calculado (código de barras + linha digitável) a partir da config e do lançamento.
  const boletoCalc = useMemo(() => {
    if (!c6BoletoLanc) return null;
    const cfg = configSicoob;
    if (!cfg.agencia.trim() || !cfg.convenio.trim()) return null;
    try {
      return gerarBoletoSicoob(
        { agencia: cfg.agencia, convenio: cfg.convenio, carteira: cfg.carteira || '1', variacao: cfg.modalidadeCarteira || '01' },
        { nossoNumero: cfg.proximoNossoNumero || 1, valor: c6BoletoLanc.valor, dataVencimento: c6BoletoLanc.data },
      );
    } catch { return null; }
  }, [c6BoletoLanc, configSicoob]);

  if (!empresaId) return (
    <div className="page-body">
      <div className="empty-state">
        <div className="empty-state-icon"><IcoBuilding2 size={20} strokeWidth={2} aria-hidden /></div>
        <h3>Selecione uma empresa</h3>
        <p>Use o seletor no menu lateral para escolher a empresa.</p>
      </div>
    </div>
  );

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Contas a Receber</div>
          <div className="page-subtitle">
            {empresa?.nomeFantasia || empresa?.razaoSocial} — {pendentes.length} pendente(s)
            {hasC6 && <span className="badge badge-gray" style={{ marginLeft: 8, background: '#000', color: '#fff', fontSize: 12.5 }}>C6 Bank</span>}
          </div>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: 8 }}>
          {selectedIds.length > 0 && (
            <>
              <button className="btn btn-primary" onClick={marcarRecebidoLote}>
                Receber {selectedIds.length} Selecionado(s) · {fmt.currency(totalSelecionado)}
              </button>
              <button className="btn btn-danger btn-sm" onClick={async () => {
                if (!(await confirmAsync(`Excluir ${selectedIds.length} lançamento(s)?`))) return;
                selectedIds.forEach(id => store.deleteLancamento(id));
                setSelectedIds([]);
                load(empresaId);
              }}>
                Excluir ({selectedIds.length})
              </button>
              {podeEmitirBoleto && (
                <button className="btn btn-secondary" onClick={gerarRemessaSicoob} title="Gerar o arquivo de remessa CNAB 240 do Sicoob com os boletos selecionados">
                  Gerar Remessa Sicoob ({selectedIds.length})
                </button>
              )}
            </>
          )}
          {podeEmitirBoleto && (
            <button className="btn btn-secondary btn-sm" onClick={() => { setRascunhoCfg(configSicoob); setShowRemessaConfig(true); }} title="Dados de cobrança do Sicoob (agência, conta, carteira) para a remessa CNAB">Cobrança Sicoob</button>
          )}
          <button className="btn btn-secondary" onClick={exportCsv} disabled={filtered.length === 0} title="Exportar a lista filtrada para CSV">⬇️ Exportar CSV</button>
          <button className="btn btn-primary" onClick={openNew}>＋ Nova Conta a Receber</button>
        </div>
      </div>

      <div className="page-body">
        {/* KPI Cards */}
        <div className="stat-grid" style={{ marginBottom: 20 }}>
          <div className="stat-card green">
            <div className="stat-icon green"><IcoHourglass size={20} strokeWidth={2} aria-hidden /></div>
            <div className="stat-label">Total a Receber</div>
            <div className="stat-value" style={{ fontSize: 18, color: 'var(--green)' }}>{fmt.currency(totalPendente)}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{pendentes.length} conta(s)</div>
          </div>
          <div className="stat-card" style={{ borderLeft: '3px solid #ef4444' }}>
            <div className="stat-icon" style={{ background: 'rgba(239,68,68,0.12)', color: '#ef4444' }}><IcoAlertTriangle size={20} strokeWidth={2} aria-hidden /></div>
            <div className="stat-label">Vencidas (Inadimplência)</div>
            <div className="stat-value" style={{ fontSize: 18, color: '#ef4444' }}>{fmt.currency(vencidos.reduce((a, l) => a + l.valor, 0))}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{vencidos.length} conta(s)</div>
          </div>
          <div className="stat-card blue">
            <div className="stat-icon blue"><IcoCheckCircle2 size={20} strokeWidth={2} aria-hidden /></div>
            <div className="stat-label">Total Recebido (filtro)</div>
            <div className="stat-value" style={{ fontSize: 18 }}>{fmt.currency(totalRecebido)}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{recebidos.length} conta(s)</div>
          </div>
          <div className="stat-card purple">
            <div className="stat-icon purple"><IcoBarChart3 size={20} strokeWidth={2} aria-hidden /></div>
            <div className="stat-label">Total Geral (filtro)</div>
            <div className="stat-value" style={{ fontSize: 18 }}>{fmt.currency(totalPendente + totalRecebido)}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{filtered.length} conta(s)</div>
          </div>
        </div>

        {/* Quick Filters */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {([
            { key: 'todos', label: 'Todos' },
            { key: 'vencidos', label: 'Vencidos' },
            { key: 'hoje', label: 'Vence Hoje' },
            { key: 'proximos7', label: 'Próx. 7 dias' },
            { key: 'proximos30', label: 'Próx. 30 dias' },
          ] as const).map(f => (
            <button
              key={f.key}
              className={`btn ${filtros.vencimento === f.key ? 'btn-primary' : 'btn-secondary'}`}
              style={{ fontSize: 14 }}
              onClick={() => setFiltros(x => ({ ...x, vencimento: f.key }))}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="card card-sm" style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="search-bar">
              <span>🔍</span>
              <input placeholder="Buscar descrição / cliente..." value={filtros.search} onChange={e => setFiltros(f => ({ ...f, search: e.target.value }))} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <select className="form-control" value={filtros.mes} onChange={e => setFiltros(f => ({ ...f, mes: e.target.value }))}>
                <option value="">Todos os meses</option>
                {meses.map(m => {
                  const [y, mo] = m.split('-');
                  const d = new Date(Number(y), Number(mo) - 1, 1);
                  return <option key={m} value={m}>{d.toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}</option>;
                })}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <select className="form-control" value={filtros.portadorId} onChange={e => setFiltros(f => ({ ...f, portadorId: e.target.value }))}>
                <option value="">Todos os portadores</option>
                {portadores.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <select className="form-control" value={filtros.planoContaId} onChange={e => setFiltros(f => ({ ...f, planoContaId: e.target.value }))}>
                <option value="">Todas as categorias</option>
                {planoContas.map(pc => <option key={pc.id} value={pc.id}>{pc.codigo} - {pc.descricao}</option>)}
              </select>
            </div>
            {clientes.length > 0 && (
              <div className="form-group" style={{ margin: 0 }}>
                <select className="form-control" value={filtros.clienteId} onChange={e => setFiltros(f => ({ ...f, clienteId: e.target.value }))}>
                  <option value="">Todos os clientes</option>
                  {clientes.map(c => <option key={c.id} value={c.id}>{c.nomeFantasia || c.nome}</option>)}
                </select>
              </div>
            )}
            {(filtros.portadorId || filtros.search || filtros.mes || filtros.planoContaId || filtros.clienteId || filtros.vencimento !== 'todos') && (
              <button className="btn btn-ghost btn-sm" onClick={() => setFiltros({ portadorId: '', search: '', mes: '', planoContaId: '', clienteId: '', vencimento: 'todos' })}>
                ✕ Limpar
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 40, textAlign: 'center' }}>
                    <input type="checkbox" checked={filtered.length > 0 && selectedIds.length === filtered.length} onChange={toggleSelectAll} />
                  </th>
                  <th style={{ cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleSort('data')}>Vencimento{sortIcon('data')}</th>
                  <th>Descrição / Cliente</th>
                  <th>Categoria</th>
                  <th>Portador</th>
                  <th>Nº Doc.</th>
                  <th>Situação</th>
                  <th style={{ textAlign: 'right', cursor: 'pointer', userSelect: 'none' }} onClick={() => toggleSort('valor')}>Valor{sortIcon('valor')}</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={9}>
                    <div className="empty-state">
                      <div className="empty-state-icon"><IcoWallet size={20} strokeWidth={2} aria-hidden /></div>
                      <h3>Nenhuma conta a receber encontrada</h3>
                      <p>Ajuste os filtros ou cadastre uma nova conta.</p>
                    </div>
                  </td></tr>
                ) : filtered.map(l => {
                  const pc = planoContas.find(p => p.id === l.planoContaId);
                  const port = portadores.find(p => p.id === l.portadorId);
                  const { label, cls } = getVencStatus(l);
                  const isVencido = l.status === 'previsto' && l.data < todayStr;
                  return (
                    <tr key={l.id} style={{ background: selectedIds.includes(l.id) ? 'var(--bg-card2)' : undefined, opacity: l.status === 'realizado' ? 0.75 : 1 }}>
                      <td style={{ textAlign: 'center' }}>
                        <input type="checkbox" checked={selectedIds.includes(l.id)} onChange={() => toggleSelect(l.id)} />
                      </td>
                      <td style={{ fontSize: 14, whiteSpace: 'nowrap', color: isVencido ? '#ef4444' : 'var(--text-secondary)', fontWeight: isVencido ? 700 : 400 }}>
                        {fmt.date(l.data)}
                      </td>
                      <td style={{ fontWeight: 500, maxWidth: 220 }}>
                        <div>
                          {l.descricao}
                          {l.origem === 'api' && <span title="Lançado automaticamente via integração de API" className="badge badge-blue" style={{ marginLeft: 6, fontSize: 12 }}>API</span>}
                        </div>
                        {l.clienteId && (() => { const c = clientes.find(x => x.id === l.clienteId); return c ? <div style={{ fontSize: 13, color: 'var(--green)', marginTop: 2, fontWeight: 600 }}>👤 {c.nomeFantasia || c.nome}</div> : null; })()}
                        {l.observacao && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>{l.observacao}</div>}
                      </td>
                      <td style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{pc ? `${pc.codigo} - ${pc.descricao}` : '-'}</td>
                      <td style={{ fontSize: 14 }}>{port?.nome || '-'}</td>
                      <td style={{ fontSize: 14, color: 'var(--text-muted)' }}>{l.numeroDocumento || '-'}</td>
                      <td><span className={`badge ${cls}`}>{label}</span></td>
                      <td style={{ textAlign: 'right', fontWeight: 600, color: 'var(--green)', whiteSpace: 'nowrap' }}>
                        +{fmt.currency(l.valor)}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {/* Boleto (exclusivo PRIVILEGE CONSULTORIA LTDA) */}
                          {podeEmitirBoleto && l.status === 'previsto' && (hasC6 || (!!configSicoob.agencia && !!configSicoob.convenio)) && (
                            <button
                              className="btn btn-sm"
                              style={{ padding: '4px 8px', fontSize: 13, background: '#003641', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => openC6Boleto(l)}
                              title="Gerar/visualizar o boleto deste título"
                            >
                              Boleto
                            </button>
                          )}
                          {l.status === 'previsto' && (() => {
                            const cli = l.clienteId ? clientes.find(c => c.id === l.clienteId) : null;
                            const tel = cli?.celular || cli?.telefone || '';
                            if (!tel) return null;
                            const rawMsg = `Olá, ${cli?.nomeFantasia || cli?.nome}!\n\nRelembramos que a cobrança "${l.descricao}" no valor de R$ ${l.valor.toFixed(2)} vence em ${new Date(l.data + 'T12:00:00').toLocaleDateString('pt-BR')}.\n\nPara efetuar o pagamento rápido, utilize o Pix copia e cola abaixo:\n\n00020101021226870014br.gov.bcb.pix2565api.c6bank.com.br/qr/v2/cobv/${l.id}\n\nQualquer dúvida, fale conosco.\nAtenciosamente,\n${empresa?.nomeFantasia || empresa?.razaoSocial}`;
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  redirectToWhatsAppShare({
                                    phone: tel,
                                    name: cli?.nomeFantasia || cli?.nome,
                                    text: rawMsg,
                                  })
                                }
                                className="btn btn-secondary btn-sm"
                                style={{ fontSize: 13, padding: '4px 8px', background: 'rgba(37, 211, 102, 0.08)', color: 'var(--dk-tx-25d366, #25D366)', borderColor: 'rgba(37, 211, 102, 0.25)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                title="Enviar cobrança via WhatsApp"
                              >
                                Cobrar
                              </button>
                            );
                          })()}
                          {l.status === 'previsto' ? (
                            <button
                              className="btn btn-primary btn-sm"
                              style={{ fontSize: 13, padding: '4px 8px' }}
                              onClick={() => marcarRecebido(l.id)}
                              title="Marcar como recebido"
                            >
                              Receber
                            </button>
                          ) : (
                            <button
                              className="btn btn-secondary btn-sm"
                              style={{ fontSize: 13, padding: '4px 8px' }}
                              onClick={() => marcarPendente(l.id)}
                              title="Desfazer recebimento"
                            >
                              ↩ Desfazer
                            </button>
                          )}
                          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(l)} title="Editar"><IcoPencil size={16} strokeWidth={2} aria-hidden /></button>
                          <button className="btn btn-danger btn-sm btn-icon" onClick={() => handleDelete(l.id)} title="Excluir"><IcoTrash2 size={16} strokeWidth={2} aria-hidden /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {filtered.length > 0 && (
                <tfoot>
                  <tr style={{ background: 'var(--bg-card2)' }}>
                    <td colSpan={7} style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-secondary)', paddingLeft: 12 }}>
                      {filtered.length} registro(s) | {pendentes.length} pendente(s) | {recebidos.length} recebido(s)
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--green)' }}>
                      +{fmt.currency(totalPendente + totalRecebido)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>

      {/* Modal Nova/Editar Conta */}
      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">{editItem ? 'Editar Conta a Receber' : 'Nova Conta a Receber'}</h2>
              <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Vencimento *</label>
                <input type="date" className="form-control" value={form.data || ''} onChange={e => setForm(f => ({ ...f, data: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Valor *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="form-control"
                  placeholder="R$ 0,00"
                  autoFocus
                  style={triedSave && !form.valor ? { borderColor: 'var(--red)' } : undefined}
                  value={form.valor ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(form.valor)) : ''}
                  onChange={e => {
                    const digits = e.target.value.replace(/\D/g, '');
                    setForm(f => ({ ...f, valor: digits ? Number(digits) / 100 : undefined }));
                  }}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Descrição / Referência *</label>
              <input className="form-control" style={triedSave && !form.descricao ? { borderColor: 'var(--red)' } : undefined} value={form.descricao || ''} onChange={e => setForm(f => ({ ...f, descricao: e.target.value }))} />
            </div>

            <div className="form-group">
              <label className="form-label">Cliente Vinculado</label>
              <select className="form-control" value={form.clienteId || ''} onChange={e => setForm(f => ({ ...f, clienteId: e.target.value || undefined }))}>
                <option value="">— Sem vínculo com cadastro —</option>
                {clientes.map(c => <option key={c.id} value={c.id}>{c.nomeFantasia || c.nome} ({c.cpfCnpj})</option>)}
              </select>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>Vincule ao cliente para rastrear histórico e preencher o boleto automaticamente.</div>
            </div>

            <div className="form-group">
              <label className="form-label">Categoria (Plano de Contas) *</label>
              <div className="search-bar" style={{ marginBottom: 8 }}>
                <input placeholder="Filtrar categorias..." className="form-control form-control-sm" value={contaSearch} onChange={e => setContaSearch(e.target.value)} />
              </div>
              <select className="form-control" value={form.planoContaId || ''} onChange={e => setForm(f => ({ ...f, planoContaId: e.target.value }))} size={4} style={{ maxHeight: 120 }}>
                <option value="">-- Selecione --</option>
                {modalPlanoContas.map(pc => <option key={pc.id} value={pc.id}>{pc.codigo} - {pc.descricao}</option>)}
              </select>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Portador / Conta *</label>
                <select className="form-control" value={form.portadorId || ''} onChange={e => setForm(f => ({ ...f, portadorId: e.target.value }))}>
                  <option value="">Selecione...</option>
                  {portadores.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="form-control" value={form.status || 'previsto'} onChange={e => setForm(f => ({ ...f, status: e.target.value as 'previsto' | 'realizado' }))}>
                  <option value="previsto">Pendente (A Receber)</option>
                  <option value="realizado">Recebido</option>
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nº Documento / NF</label>
                <input className="form-control" placeholder="Ex: NF-001234" value={form.numeroDocumento || ''} onChange={e => setForm(f => ({ ...f, numeroDocumento: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Observação</label>
                <input className="form-control" value={form.observacao || ''} onChange={e => setForm(f => ({ ...f, observacao: e.target.value }))} />
              </div>
            </div>

            {podeEmitirBoleto && (form.status || 'previsto') === 'previsto' && (
              <div
                style={{
                  marginTop: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.28)',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, fontWeight: 700, color: 'var(--dk-tx-065f46, #065f46)' }}>
                  <input
                    type="checkbox"
                    checked={emitirBoletoAoSalvar}
                    onChange={e => setEmitirBoletoAoSalvar(e.target.checked)}
                  />
                  Já emitir e abrir Boleto Híbrido Sicoob (Código de Barras + QR Code Pix API) ao salvar
                </label>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 3, marginLeft: 22 }}>
                  Gera automaticamente a Ficha de Compensação 756-0 (Linha Digitável + Código de Barras) e o QR Code Pix oficial na API do Sicoob (Cooperativa 4342 / Conta 175.204-9).
                </div>
              </div>
            )}

            <div className="form-actions" style={{ marginTop: 24 }}>
              <button className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Salvando...' : podeEmitirBoleto && emitirBoletoAoSalvar && (form.status || 'previsto') === 'previsto' ? '✓ Salvar e Emitir Boleto Sicoob' : '✓ Salvar'}</button>
            </div>
          </div>
        </div>
      )}

      {/* C6 Bank Boleto Modal */}
      {showRemessaConfig && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.target === e.currentTarget && setShowRemessaConfig(false)}>
          <div className="modal" style={{ maxWidth: 560 }}>
            <h2 className="modal-title">Dados de Cobrança — Sicoob (CNAB 240)</h2>
            <p style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 4 }}>
              Informe exatamente os dados que o Sicoob forneceu ao beneficiário. A remessa usa a razão social e o CNPJ da empresa.
            </p>
            <div className="form-row" style={{ marginTop: 12 }}>
              <div className="form-group">
                <label className="form-label">Agência (4 díg.)</label>
                <input className="form-control" maxLength={4} value={rascunhoCfg.agencia} onChange={e => setRascunhoCfg(c => ({ ...c, agencia: e.target.value.replace(/\D/g, '') }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Díg. agência</label>
                <input className="form-control" maxLength={1} value={rascunhoCfg.digitoAgencia} onChange={e => setRascunhoCfg(c => ({ ...c, digitoAgencia: e.target.value.replace(/\D/g, '') }))} placeholder="(se houver)" />
              </div>
              <div className="form-group">
                <label className="form-label">Convênio / cód. beneficiário</label>
                <input className="form-control" maxLength={7} value={rascunhoCfg.convenio} onChange={e => setRascunhoCfg(c => ({ ...c, convenio: e.target.value.replace(/\D/g, '') }))} placeholder="(do Sicoob)" />
              </div>
              <div className="form-group">
                <label className="form-label">Carteira</label>
                <input className="form-control" maxLength={1} value={rascunhoCfg.carteira} onChange={e => setRascunhoCfg(c => ({ ...c, carteira: e.target.value.replace(/\D/g, '') || '1' }))} placeholder="1" />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Conta corrente</label>
                <input className="form-control" value={rascunhoCfg.conta} onChange={e => setRascunhoCfg(c => ({ ...c, conta: e.target.value.replace(/\D/g, '') }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Díg. conta</label>
                <input className="form-control" maxLength={1} value={rascunhoCfg.digitoConta} onChange={e => setRascunhoCfg(c => ({ ...c, digitoConta: e.target.value.replace(/\D/g, '') }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Modalidade/carteira</label>
                <input className="form-control" maxLength={2} value={rascunhoCfg.modalidadeCarteira} onChange={e => setRascunhoCfg(c => ({ ...c, modalidadeCarteira: e.target.value.replace(/\D/g, '') }))} placeholder="01" />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nº da próxima remessa</label>
                <input className="form-control" type="number" min={1} value={rascunhoCfg.sequencialRemessa} onChange={e => setRascunhoCfg(c => ({ ...c, sequencialRemessa: Math.max(1, Number(e.target.value) || 1) }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Próximo nosso número</label>
                <input className="form-control" type="number" min={1} value={rascunhoCfg.proximoNossoNumero} onChange={e => setRascunhoCfg(c => ({ ...c, proximoNossoNumero: Math.max(1, Number(e.target.value) || 1) }))} />
              </div>
            </div>
            <div style={{ fontSize: 13.5, color: 'var(--text-muted)', background: 'var(--bg-base)', padding: 10, borderRadius: 8, marginTop: 4 }}>
              A remessa precisa passar pela <strong>homologação do Sicoob</strong> antes do uso em produção. O nosso número é atribuído em sequência a partir do valor acima; confirme que está dentro da faixa liberada pelo banco.
            </div>
            <div className="form-actions" style={{ marginTop: 16 }}>
              <button className="btn btn-secondary" onClick={() => setShowRemessaConfig(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={() => { salvarConfigSicoob(rascunhoCfg); setShowRemessaConfig(false); toast.success('Dados de cobrança salvos.'); }}>✓ Salvar</button>
            </div>
          </div>
        </div>
      )}

      {showC6BoletoModal && c6BoletoLanc && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowC6BoletoModal(false)}>
          <div className="modal c6-boleto-modal-container" style={{ maxWidth: 820, padding: 24, background: 'var(--dk-bg-ffffff, #fff)', color: 'var(--dk-tx-000000, #000)', fontFamily: 'Courier New, monospace', boxShadow: '0 10px 30px rgba(0,0,0,0.2)' }}>
            <style dangerouslySetInnerHTML={{ __html: `
              @media print {
                body * { visibility: hidden !important; }
                .c6-boleto-modal-container, .c6-boleto-modal-container * { visibility: visible !important; }
                .c6-boleto-modal-container {
                  position: absolute !important; left: 0 !important; top: 0 !important;
                  width: 100% !important; margin: 0 !important; padding: 16px !important;
                  box-shadow: none !important; border: none !important;
                }
                .no-print { display: none !important; }
              }
            ` }} />

            {/* Header — no-print */}
            <div className="no-print" style={{ fontFamily: 'var(--font-sans)', borderBottom: '1px solid var(--dk-bd-e5e7eb, #e5e7eb)', paddingBottom: 16, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: 'var(--dk-tx-003641, #003641)' }}>Boleto Híbrido Sicoob (756-0 + QR Code Pix Oficial)</h2>
                <p style={{ margin: '4px 0 0', fontSize: 14, color: 'var(--dk-tx-6b7280, #6b7280)' }}>
                  Ficha de Compensação com Linha Digitável, Código de Barras ITF e QR Code Pix registrado via API mTLS Sicoob
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {boletoCalc?.linhaDigitavel && (
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ fontFamily: 'var(--font-sans)' }}
                    onClick={() => {
                      navigator.clipboard.writeText(boletoCalc.linhaDigitavel);
                      toast.success('Linha digitável copiada!');
                    }}
                  >
                    Copiar Linha Digitável
                  </button>
                )}
                {pixSicoobDados?.brcode && (
                  <button
                    className="btn btn-secondary btn-sm"
                    style={{ fontFamily: 'var(--font-sans)', background: 'var(--dk-bg-ecfdf5, #ecfdf5)', color: 'var(--dk-tx-065f46, #065f46)', borderColor: '#10b981' }}
                    onClick={() => {
                      navigator.clipboard.writeText(pixSicoobDados.brcode);
                      toast.success('Pix Copia e Cola Sicoob copiado!');
                    }}
                  >
                    Copiar Pix Copia e Cola
                  </button>
                )}
                <button
                  className="btn btn-primary btn-sm"
                  style={{ fontFamily: 'var(--font-sans)', background: '#047857', borderColor: '#047857' }}
                  disabled={enviandoEmailBoleto}
                  onClick={async () => {
                    const cli = c6BoletoLanc?.clienteId ? clientes.find(c => c.id === c6BoletoLanc.clienteId) : null;
                    const emailDest = window.prompt('Enviar Boleto e Pix para qual e-mail?', cli?.email || '');
                    if (!emailDest || !emailDest.includes('@')) {
                      if (emailDest) toast.error('E-mail informado é inválido.');
                      return;
                    }
                    setEnviandoEmailBoleto(true);
                    try {
                      const res = await fetch('/api/email-servicos', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          tipo: 'cobranca_boleto',
                          empresaId,
                          destinatarioEmail: emailDest,
                          destinatarioNome: c6Sacado.nome,
                          assunto: `Boleto e Cobrança Sicoob — ${c6BoletoLanc?.descricao || 'Privilege Consultoria'}`,
                          valor: c6BoletoLanc?.valor,
                          vencimento: fmt.date(c6BoletoLanc?.data || todayStr),
                          linhaDigitavel: pixSicoobDados?.linhaDigitavelOficial || boletoCalc?.linhaDigitavel,
                          brcodePix: pixSicoobDados?.brcode,
                          txidPix: pixSicoobDados?.txid,
                          mensagem: `Referente ao lançamento: ${c6BoletoLanc?.descricao}`,
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok || data.error) {
                        toast.error(data.error || 'Erro ao enviar e-mail.');
                        return;
                      }
                      toast.success(`E-mail com Boleto e Pix enviado com sucesso para ${emailDest}!`);
                    } catch (e: any) {
                      toast.error(`Falha no envio: ${e.message}`);
                    } finally {
                      setEnviandoEmailBoleto(false);
                    }
                  }}
                >
                  ✉️ {enviandoEmailBoleto ? 'Enviando...' : 'Enviar por E-mail'}
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  style={{ fontFamily: 'var(--font-sans)' }}
                  disabled={gerandoPixSicoob}
                  onClick={() => emitirPixApiParaBoleto(c6BoletoLanc, c6Sacado.nome, c6Sacado.cpfCnpj)}
                >
                  {gerandoPixSicoob ? 'Registrando Pix API...' : 'Atualizar QR Code API Sicoob'}
                </button>
                <button className="btn btn-primary" style={{ background: '#003641', borderColor: '#003641', fontFamily: 'var(--font-sans)' }} onClick={() => window.print()}>Imprimir / Salvar PDF</button>
                <button className="modal-close" onClick={() => setShowC6BoletoModal(false)}>✕</button>
              </div>
            </div>

            {/* Sacado form — no-print */}
            <div className="no-print" style={{ background: 'var(--dk-bg-f9fafb, #f9fafb)', border: '1px solid var(--dk-bd-e5e7eb, #e5e7eb)', borderRadius: 8, padding: 16, marginBottom: 20 }}>
              <div style={{ fontFamily: 'var(--font-sans)', fontSize: 14.5, fontWeight: 600, marginBottom: 12, color: 'var(--dk-tx-374151, #374151)' }}>Dados do Pagador (Sacado)</div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <div className="form-group" style={{ flex: 2, minWidth: 200, margin: 0 }}>
                  <label className="form-label" style={{ fontFamily: 'var(--font-sans)' }}>Nome / Razão Social</label>
                  <input className="form-control" value={c6Sacado.nome} onChange={e => setC6Sacado(s => ({ ...s, nome: e.target.value }))} placeholder="Nome do cliente / devedor" />
                </div>
                <div className="form-group" style={{ flex: 1, minWidth: 160, margin: 0 }}>
                  <label className="form-label" style={{ fontFamily: 'var(--font-sans)' }}>CPF / CNPJ</label>
                  <input className="form-control" value={c6Sacado.cpfCnpj} onChange={e => setC6Sacado(s => ({ ...s, cpfCnpj: e.target.value }))} placeholder="000.000.000-00" />
                </div>
                <div className="form-group" style={{ flex: 2, minWidth: 200, margin: 0 }}>
                  <label className="form-label" style={{ fontFamily: 'var(--font-sans)' }}>Endereço</label>
                  <input className="form-control" value={c6Sacado.endereco} onChange={e => setC6Sacado(s => ({ ...s, endereco: e.target.value }))} placeholder="Rua, Nº — Cidade — UF" />
                </div>
              </div>
            </div>

            {/* Status do Registro Online Sicoob (Pix + Código de Barras CIP) — no-print */}
            <div className="no-print" style={{ marginBottom: 14, fontFamily: 'var(--font-sans)' }}>
              {pixSicoobDados?.boletoRegistradoOnline ? (
                <div style={{ background: 'var(--dk-bg-ecfdf5, #ecfdf5)', border: '1px solid #10b981', borderRadius: 8, padding: '10px 14px', fontSize: 14, color: 'var(--dk-tx-065f46, #065f46)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong>Código de Barras + QR Code Pix Registrados Online no Sicoob (CIP/Nuclea)!</strong> Tanto o código de barras quanto o Pix já podem ser pagos imediatamente em qualquer banco.
                  </div>
                  {pixSicoobDados.pdfBoletoOficialBase64 && (
                    <button
                      className="btn btn-primary btn-sm"
                      style={{ background: '#065f46', border: 'none' }}
                      onClick={() => {
                        const bytes = Uint8Array.from(atob(pixSicoobDados.pdfBoletoOficialBase64!), c => c.charCodeAt(0));
                        const blob = new Blob([bytes], { type: 'application/pdf' });
                        const url = URL.createObjectURL(blob);
                        window.open(url, '_blank');
                      }}
                    >
                      Abrir PDF Oficial do Servidor Sicoob
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ background: 'var(--dk-bg-fffbeb, #fffbeb)', border: '1px solid #f59e0b', borderRadius: 8, padding: '10px 14px', fontSize: 14, color: 'var(--dk-tx-92400e, #92400e)', lineHeight: 1.45 }}>
                  <div>
                    <strong>QR Code Pix Oficial Sicoob: REGISTRADO E ATIVO IMEDIATAMENTE</strong>{' '}
                    {pixSicoobDados?.txid ? `(TXID: ${pixSicoobDados.txid})` : ''}. O cliente já pode pagar pelo QR Code Pix ou Pix Copia e Cola deste boleto agora mesmo!
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <strong>Por que o Código de Barras ainda não consta registrado na CIP?</strong>{' '}
                    {pixSicoobDados?.motivoCodigoBarrasNaoRegistrado ||
                      "No portal developers.sicoob.com.br > Aplicativos > (PRIVILEGE CONSULTORIA) > seção APIs, você marcou 'Conta Corrente' e 'Pix', mas falta marcar a opção 'Cobrança Bancária'. Assim que marcar 'Cobrança Bancária' no portal do Sicoob (ou enviar o arquivo em 'Gerar Remessa Sicoob'), o código de barras também será registrado automaticamente na CIP!"}
                  </div>
                </div>
              )}
            </div>

            {/* Boleto Oficial Sicoob (Recibo do Pagador + Ficha de Compensação 756-0 FEBRABAN) */}
            {boletoCalc ? (
              <BoletoSicoobOficial
                beneficiarioNome={empresa?.razaoSocial || 'PRIVILEGE CONSULTORIA LTDA'}
                beneficiarioCnpj={empresa?.cnpj || '58.033.979/0001-84'}
                agencia={configSicoob.agencia || '4342'}
                convenio={configSicoob.convenio || '4276485'}
                conta={`${configSicoob.conta || '175204'}-${configSicoob.digitoConta || '9'}`}
                carteira={configSicoob.carteira || '1'}
                modalidade={configSicoob.modalidadeCarteira || '01'}
                nossoNumero={pixSicoobDados?.nossoNumeroOficial || boletoCalc.nossoNumero}
                numeroDocumento={c6BoletoLanc.numeroDocumento || c6BoletoLanc.id.slice(0, 8).toUpperCase()}
                dataDocumento={fmt.date(c6BoletoLanc.createdAt?.split('T')[0] || todayStr)}
                dataProcessamento={fmt.date(todayStr)}
                dataVencimento={fmt.date(c6BoletoLanc.data)}
                valorDocumento={fmt.currency(c6BoletoLanc.valor)}
                linhaDigitavel={pixSicoobDados?.linhaDigitavelOficial || boletoCalc.linhaDigitavel}
                codigoBarras={pixSicoobDados?.codigoBarrasOficial || boletoCalc.codigoBarras}
                pagadorNome={c6Sacado.nome || 'SACADO NÃO INFORMADO'}
                pagadorCpfCnpj={c6Sacado.cpfCnpj}
                pagadorEndereco={c6Sacado.endereco}
                descricaoReferencia={c6BoletoLanc.descricao}
                brcodePix={pixSicoobDados?.brcode}
                txidPix={pixSicoobDados?.txid}
              />
            ) : (
              <div style={{ fontSize: 14, color: 'var(--dk-tx-b91c1c, #b91c1c)', padding: 16 }}>
                Preencha os dados em “Cobrança Sicoob” (agência, conta e convênio) para gerar o boleto.
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
