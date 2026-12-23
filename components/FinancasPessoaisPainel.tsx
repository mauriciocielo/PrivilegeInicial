'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Brain,
  ChevronDown,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  Compass,
  Gift,
  HardHat,
  Landmark,
  MessageSquare,
  Pencil,
  PiggyBank,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Stethoscope,
  Target,
  Trash2,
  TrendingUp,
  Truck,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import TermoLeoAceite from './TermoLeoAceite';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';
import { store } from '../lib/store';
import { modoRestritoPainelPf } from '../lib/rotas-modulos';
import {
  calcularResumoConciliacaoBancaria,
  calcularSaldoAcumuladoExtrato,
} from '../lib/financas-pessoais-conciliacao';
import { confirmAsync } from './ConfirmProvider';
import {
  CartoesDividasTab,
  InvestimentosWealthTab,
  RelatoriosConsultorIaTab,
  useWealthData,
} from './FinancasPessoaisWealthTabs';
import FinancasPessoaisPerfilTab from './FinancasPessoaisPerfilTab';
import FinancasPessoaisAssessorTab from './FinancasPessoaisAssessorTab';
import FinancasPessoaisIndiqueTab from './FinancasPessoaisIndiqueTab';
import FinancasPessoaisStartupTab from './FinancasPessoaisStartupTab';
import FinancasPessoaisObrasTab from './FinancasPessoaisObrasTab';
import FinancasPessoaisLogisticaTab from './FinancasPessoaisLogisticaTab';
import FinancasPessoaisAgroTab from './FinancasPessoaisAgroTab';
import FinancasPessoaisClinicaTab from './FinancasPessoaisClinicaTab';
import FinancasPessoaisConciergeCard from './FinancasPessoaisConciergeCard';
import OportunidadePrivilegeCard from './OportunidadePrivilegeCard';
import OpenFinanceModal from './OpenFinanceModal';
import { parseValorBR } from '../lib/valor-br';
import {
  FinancasPessoaisPremiumTab,
  ScoreESugestoesIaBar,
  useFinancasPremium,
} from './FinancasPessoaisPremiumWidgets';
import {
  Planejamento360Tab,
  SuperpoderesSegurancaTab,
} from './FinancasPessoaisSuperpoderesTab';

const CATEGORIAS = [
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Cartão de Crédito',
  'Compras',
  'Contas Fixas',
  'Juros',
  'Investimentos',
  'Previdência',
  'Salário / Pró-labore',
  'Renda Extra',
  'Outros',
];

const CATEGORIAS_EXTRATO = [...CATEGORIAS, 'Transferência entre Contas'];

const CORES_PIZZA = ['#1d4ed8', '#15803d', '#b45309', '#7c3aed', '#be123c', '#0f766e', '#c2410c', 'var(--text-secondary, #4a4945)'];

interface LancamentoPf {
  id: string;
  tipo: 'despesa' | 'receita';
  valor: number;
  categoria: string;
  formaPagamento: string;
  contaOuCartao?: string;
  linhaDigitavel?: string;
  descricao: string;
  data: string;
  status: 'pago' | 'pendente';
  dedutivelIrpf: boolean;
  origem: string;
  temComprovante?: boolean;
  comprovanteNome?: string | null;
}

interface DedutivelIrpfItem {
  id: string;
  data: string;
  categoria: string;
  descricao: string;
  valor: number;
  formaPagamento: string;
  temComprovante?: boolean;
  comprovanteNome?: string | null;
}

interface MetaPf {
  id: string;
  categoria: string;
  limiteMensal: number;
  gastoAtual: number;
  percentual: number;
}

interface ItemExtratoPreview {
  idx: number;
  data: string;
  tipo: 'despesa' | 'receita';
  valor: number;
  descricao: string;
  jaLancado: boolean;
  acaoConciliacao?: 'novo' | 'baixar_pendente' | 'ignorar';
  lancamentoPendenteId?: string | null;
  motivoMatch: string | null;
  selecionado: boolean;
  categoria: string;
  destino: 'lancamento' | 'rendimento_investimento';
  patrimonioId?: string;
  tipoRendimento: string;
  dedutivelIrpf: boolean;
  origemClassificacao: 'existente' | 'historico' | 'ia' | 'regra';
  motivoClassificacao: string;
}

interface PreviewExtratoState {
  nomeArquivo: string;
  contaSugerida?: string;
  resumo: {
    totalLidas: number;
    novos: number;
    baixarPendentes?: number;
    jaLancados: number;
    classificadosPorHistorico: number;
    classificadosPorIa: number;
    rendimentosDetectados: number;
    irpfDetectados: number;
    totalCreditos?: number;
    totalDebitos?: number;
  };
  itens: ItemExtratoPreview[];
}

export type AbaPainelPf =
  | 'geral'
  | 'obras'
  | 'logistica'
  | 'agro'
  | 'clinica'
  | 'premium'
  | 'cartoes'
  | 'investimentos'
  | 'planejamento'
  | 'superpoderes'
  | 'relatorios'
  | 'irpf'
  | 'assessor'
  | 'perfil'
  | 'indique'
  | 'startup';

export default function FinancasPessoaisPainel({ abaInicial = 'geral' }: { abaInicial?: AbaPainelPf } = {}) {
  const [mes, setMes] = useState(() => new Date().toISOString().slice(0, 7));
  const [aba, setAba] = useState<AbaPainelPf>(abaInicial);
  const [modoRestrito, setModoRestrito] = useState<'obras' | 'agro' | 'clinica' | 'consorcio' | 'obras_agro' | null>(null);

  useEffect(() => {
    const m = modoRestritoPainelPf(store.getCurrentUser()?.allowedRoutes);
    setModoRestrito(m);
    if (m === 'obras') setAba('obras');
    else if (m === 'agro') setAba('agro');
    else if (m === 'clinica') setAba('clinica');
    else if (m === 'obras_agro' && abaInicial !== 'agro' && abaInicial !== 'clinica') setAba('obras');
  }, [abaInicial]);
  const [importandoExtrato, setImportandoExtrato] = useState(false);
  const [previewExtrato, setPreviewExtrato] = useState<PreviewExtratoState | null>(null);
  const [mostrarJaLancados, setMostrarJaLancados] = useState(true);
  const [confirmandoExtrato, setConfirmandoExtrato] = useState(false);
  const [contaDestinoExtrato, setContaDestinoExtrato] = useState('');
  const contaAlvoUploadRef = useRef<string>('');
  const fileConciliacaoRef = useRef<HTMLInputElement>(null);
  const [showMenuAcoesFp, setShowMenuAcoesFp] = useState(false);
  const menuAcoesFpRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fecharMenu = (e: MouseEvent) => {
      if (menuAcoesFpRef.current && !menuAcoesFpRef.current.contains(e.target as Node)) {
        setShowMenuAcoesFp(false);
      }
    };
    document.addEventListener('mousedown', fecharMenu);
    return () => document.removeEventListener('mousedown', fecharMenu);
  }, []);

  // Filtros de Extrato & Gestão de Saldos Bancários (Estilo Consultoria)
  const [filtroConta, setFiltroConta] = useState('');
  const [filtroTipoLanc, setFiltroTipoLanc] = useState<'todos' | 'receita' | 'despesa' | 'transferencia'>('todos');
  const [filtroStatusLanc, setFiltroStatusLanc] = useState<'todos' | 'pago' | 'pendente'>('todos');
  const [buscaLanc, setBuscaLanc] = useState('');
  const [formContaAberta, setFormContaAberta] = useState(false);
  const [editandoContaId, setEditandoContaId] = useState<string | null>(null);
  const [novaContaNome, setNovaContaNome] = useState('');
  const [novaContaSaldo, setNovaContaSaldo] = useState('0');
  const [salvandoContaPainel, setSalvandoContaPainel] = useState(false);
  const { data: wealthData, recarregar: recarregarWealth } = useWealthData(mes);
  const { data: premiumData, recarregar: recarregarPremium } = useFinancasPremium(mes);
  const [carregando, setCarregando] = useState(true);
  const [whatsappVinculado, setWhatsappVinculado] = useState(false);
  const [telefone, setTelefone] = useState<string | null>(null);
  const [assinaturaPf, setAssinaturaPf] = useState<{
    status: string;
    plano: string;
    validoAte: string;
    diasRestantes: number;
    checkoutUrl: string;
    cupomCodigo?: string;
    valorAnual?: number;
    valorMensal?: number;
  } | null>(null);
  // Preços com o cupom do cliente (a API já calcula; aqui só formata)
  const valorMensalPf = assinaturaPf?.valorMensal && assinaturaPf.valorMensal > 0 ? assinaturaPf.valorMensal : 39.9;
  const valorAnualPf = assinaturaPf?.valorAnual && assinaturaPf.valorAnual > 0 ? assinaturaPf.valorAnual : 358.8;
  const mensalComCupom = valorMensalPf < 39.9;
  const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
  const [resumo, setResumo] = useState({ entrou: 0, saiu: 0, saldo: 0, totalDedutivelAno: 0 });
  const [porCategoria, setPorCategoria] = useState<Array<{ categoria: string; total: number }>>([]);
  const [metas, setMetas] = useState<MetaPf[]>([]);
  const [lancamentos, setLancamentos] = useState<LancamentoPf[]>([]);
  const [proximoMesLabel, setProximoMesLabel] = useState<string>('');
  const [contasAPagarProximoMes, setContasAPagarProximoMes] = useState<LancamentoPf[]>([]);
  const [dedutiveisIrpf, setDedutiveisIrpf] = useState<DedutivelIrpfItem[]>([]);
  const [enviandoDocId, setEnviandoDocId] = useState<string | null>(null);

  // Modal Novo Lançamento / Conta a Pagar
  const [modalNovo, setModalNovo] = useState(false);
  const [editandoLancamentoId, setEditandoLancamentoId] = useState<string | null>(null);
  const [isConsultor, setIsConsultor] = useState(false);
  const [modalOpenFinance, setModalOpenFinance] = useState(false);
  const [tipo, setTipo] = useState<'despesa' | 'receita' | 'transferencia'>('despesa');
  // Receita não fica em categoria de gasto (caso real: salário lançado como "Alimentação")
  useEffect(() => {
    if (tipo === 'receita') {
      setCategoria((c) => (['Salário / Pró-labore', 'Renda Extra', 'Investimentos', 'Outros'].includes(c) ? c : 'Salário / Pró-labore'));
    } else if (tipo === 'despesa') {
      setCategoria((c) => (['Salário / Pró-labore', 'Renda Extra'].includes(c) ? 'Alimentação' : c));
    }
  }, [tipo]);
  const [statusLancamento, setStatusLancamento] = useState<'pago' | 'pendente'>('pago');
  const [repetirMeses, setRepetirMeses] = useState<number>(1);
  const [valor, setValor] = useState('');
  const [categoria, setCategoria] = useState('Alimentação');
  const [formaPagamento, setFormaPagamento] = useState('PIX');
  const [contaOuCartao, setContaOuCartao] = useState('');
  const [contaOrigem, setContaOrigem] = useState('');
  const [contaDestino, setContaDestino] = useState('');
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().slice(0, 10));
  const [dedutivelIrpf, setDedutivelIrpf] = useState(false);
  const [comprovanteData, setComprovanteData] = useState<string | null>(null);
  const [comprovanteNome, setComprovanteNome] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const dataComMesesAdd = (mesesAdd: number, diaFixo?: number): string => {
    const hoje = new Date();
    const alvo = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() + mesesAdd, 1));
    const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    const dia = Math.min(diaFixo ?? hoje.getUTCDate(), ultimoDia);
    return `${alvo.getUTCFullYear()}-${String(alvo.getUTCMonth() + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  };

  const abrirModalNovo = (modo: 'lancamento' | 'conta_pagar' | 'conta_proximo_mes' | 'transferencia' = 'lancamento') => {
    setEditandoLancamentoId(null);
    setTipo(modo === 'transferencia' ? 'transferencia' : 'despesa');
    setRepetirMeses(1);
    setValor('');
    setDescricao('');
    setContaOuCartao(filtroConta || '');
    setContaOrigem(filtroConta || '');
    setContaDestino('');
    setDedutivelIrpf(false);
    setComprovanteData(null);
    setComprovanteNome(null);
    if (modo === 'conta_pagar') {
      setStatusLancamento('pendente');
      setFormaPagamento('Boleto');
      setData(dataComMesesAdd(0));
    } else if (modo === 'conta_proximo_mes') {
      setStatusLancamento('pendente');
      setFormaPagamento('Boleto');
      setData(dataComMesesAdd(1, 10));
    } else {
      setStatusLancamento('pago');
      setFormaPagamento(modo === 'transferencia' ? 'Transferência' : 'PIX');
      setData(dataComMesesAdd(0));
    }
    setModalNovo(true);
  };

  const abrirModalEditar = (l: LancamentoPf) => {
    setEditandoLancamentoId(l.id);
    setTipo(l.tipo);
    setStatusLancamento(l.status);
    setRepetirMeses(1);
    setValor(String(l.valor));
    setCategoria(l.categoria || 'Outros');
    setFormaPagamento(l.formaPagamento || 'PIX');
    setContaOuCartao(l.contaOuCartao || '');
    setDescricao(l.descricao || '');
    setData(l.data || dataComMesesAdd(0));
    setDedutivelIrpf(Boolean(l.dedutivelIrpf));
    setComprovanteData(null);
    setComprovanteNome(l.comprovanteNome || null);
    setModalNovo(true);
  };

  // Modal Pagamento Pix Sicoob
  const [modalPix, setModalPix] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<any>(null);
  const [isStandaloneApp, setIsStandaloneApp] = useState(false);
  const [pixPlano, setPixPlano] = useState<'mensal' | 'anual'>('mensal');
  const [gerandoPix, setGerandoPix] = useState(false);
  const [verificandoPix, setVerificandoPix] = useState(false);
  const [gerandoCartao, setGerandoCartao] = useState(false);
  const [verificandoCartao, setVerificandoCartao] = useState(false);
  const [cartaoPedido, setCartaoPedido] = useState<{ orderNsu: string; checkoutUrl: string } | null>(null);
  const [pixCobranca, setPixCobranca] = useState<{
    txid: string;
    brcode: string;
    qrCodeUrl: string;
    valor: number;
    plano: string;
  } | null>(null);

  // Modal Nova Meta
  const [modalMeta, setModalMeta] = useState(false);
  // No celular, as ações secundárias do topo ficam recolhidas em "Mais opções"
  const [acoesAbertas, setAcoesAbertas] = useState(false);
  const [metaCategoria, setMetaCategoria] = useState('Alimentação');
  const [metaLimite, setMetaLimite] = useState('1000');

  const carregar = useCallback(async (m: string) => {
    setCarregando(true);
    try {
      const res = await fetch(`/api/financas-pessoais?mes=${encodeURIComponent(m)}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao carregar finanças pessoais.');
        return;
      }
      setWhatsappVinculado(Boolean(d.whatsappVinculado));
      setIsConsultor(Boolean(d.isConsultor));
      setTelefone(d.telefone || null);
      setAssinaturaPf(d.assinatura || null);
      setResumo(d.resumo || { entrou: 0, saiu: 0, saldo: 0, totalDedutivelAno: 0 });
      setPorCategoria(Array.isArray(d.porCategoria) ? d.porCategoria : []);
      setMetas(Array.isArray(d.metas) ? d.metas : []);
      setLancamentos(Array.isArray(d.lancamentos) ? d.lancamentos : []);
      setProximoMesLabel(typeof d.proximoMes === 'string' ? d.proximoMes : '');
      setContasAPagarProximoMes(Array.isArray(d.contasAPagarProximoMes) ? d.contasAPagarProximoMes : []);
      setDedutiveisIrpf(Array.isArray(d.dedutiveisIrpf) ? d.dedutiveisIrpf : []);
    } catch {
      toast.error('Erro de conexão.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const abaUrl = params.get('aba');
    if (
      abaUrl &&
      ['geral', 'obras', 'logistica', 'agro', 'clinica', 'premium', 'cartoes', 'investimentos', 'planejamento', 'superpoderes', 'relatorios', 'irpf', 'assessor', 'perfil', 'indique', 'startup'].includes(
        abaUrl
      )
    ) {
      setAba(abaUrl as AbaPainelPf);
    }
    const orderNsuUrl = params.get('order_nsu');
    if (params.get('pagamento') === 'infinitepay' && orderNsuUrl) {
      fetch(`/api/financas-pessoais/cartao-infinitepay?orderNsu=${encodeURIComponent(orderNsuUrl)}`)
        .then((r) => r.json().catch(() => ({})))
        .then((d) => {
          if (d?.pago) {
            toast.success('Pagamento no cartão confirmado! Assinatura ativada.');
            carregar(mes);
          }
        })
        .catch(() => {});
    }
  }, [carregar, mes]);

  const handlePagarCartaoInfinitePay = async (plano: 'mensal' | 'anual') => {
    setGerandoCartao(true);
    try {
      const res = await fetch('/api/financas-pessoais/cartao-infinitepay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plano }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.checkoutUrl) {
        toast.error(d.error || 'Não foi possível gerar o link de pagamento no cartão.');
        return;
      }
      setCartaoPedido({ orderNsu: d.orderNsu, checkoutUrl: d.checkoutUrl });
      window.open(d.checkoutUrl, '_blank', 'noopener,noreferrer');
      toast.success('Checkout InfinitePay aberto! Assim que concluir o pagamento, sua assinatura será ativada.');
    } catch {
      toast.error('Erro de conexão ao gerar link de cartão.');
    } finally {
      setGerandoCartao(false);
    }
  };

  const handleVerificarCartaoInfinitePay = async (orderNsu: string) => {
    setVerificandoCartao(true);
    try {
      const res = await fetch(`/api/financas-pessoais/cartao-infinitepay?orderNsu=${encodeURIComponent(orderNsu)}`);
      const d = await res.json().catch(() => ({}));
      if (d?.pago) {
        toast.success('Pagamento no cartão confirmado! Acesso liberado.');
        setModalPix(false);
        setCartaoPedido(null);
        carregar(mes);
      } else {
        toast.info('Pagamento ainda não confirmado pela InfinitePay. Aguarde alguns segundos e tente novamente.');
      }
    } finally {
      setVerificandoCartao(false);
    }
  };

  useEffect(() => {
    carregar(mes);
  }, [mes, carregar]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsStandaloneApp(Boolean(standalone));
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstalarAppCelular = async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      setDeferredInstallPrompt(null);
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    toast.info(
      isIos
        ? 'No iPhone: toque no ícone Compartilhar (quadrado com seta) e depois em "Adicionar à Tela de Início".'
        : 'No navegador do celular: toque no menu (⋮) e escolha "Adicionar à tela inicial" ou "Instalar app".',
      { duration: 7000 }
    );
  };

  const handleGerarPixSicoob = async (planoSel: 'mensal' | 'anual') => {
    setGerandoPix(true);
    setPixCobranca(null);
    try {
      const res = await fetch('/api/financas-pessoais/pix-sicoob', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plano: planoSel, enviarWhatsapp: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível gerar o Pix no Sicoob.');
        return;
      }
      setPixCobranca({
        txid: d.txid,
        brcode: d.brcode,
        qrCodeUrl: d.qrCodeUrl,
        valor: d.valor,
        plano: d.plano,
      });
      toast.success('Pix Sicoob gerado! Escaneie o QR Code ou copie o código.');
    } catch {
      toast.error('Erro de conexão ao gerar Pix.');
    } finally {
      setGerandoPix(false);
    }
  };

  const handleVerificarPixSicoob = useCallback(
    async (silencioso = false) => {
      if (!pixCobranca?.txid) return;
      if (!silencioso) setVerificandoPix(true);
      try {
        const res = await fetch(`/api/financas-pessoais/pix-sicoob?txid=${encodeURIComponent(pixCobranca.txid)}`);
        const d = await res.json().catch(() => ({}));
        if (res.ok && d.pago) {
          toast.success('Pagamento Pix confirmado pelo Sicoob! Sua assinatura está ativa!');
          setPixCobranca(null);
          setModalPix(false);
          carregar(mes);
        } else if (!silencioso) {
          toast.info('Pagamento ainda não identificado pelo Sicoob. Aguarde alguns segundos e tente novamente.');
        }
      } catch {
        if (!silencioso) toast.error('Erro ao consultar o Sicoob.');
      } finally {
        if (!silencioso) setVerificandoPix(false);
      }
    },
    [pixCobranca?.txid, carregar, mes]
  );

  useEffect(() => {
    if (!modalPix || !pixCobranca?.txid) return;
    const timer = setInterval(() => {
      handleVerificarPixSicoob(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [modalPix, pixCobranca?.txid, handleVerificarPixSicoob]);

  const lerArquivoComoDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (file.size > 3 * 1024 * 1024) {
        reject(new Error('Arquivo muito grande (limite de 3 MB).'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Erro ao ler arquivo.'));
      reader.readAsDataURL(file);
    });

  const handleAnexarDocumentoIrpf = async (id: string, file: File) => {
    setEnviandoDocId(id);
    try {
      const dataUrl = await lerArquivoComoDataUrl(file);
      const res = await fetch('/api/financas-pessoais', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, comprovanteData: dataUrl, comprovanteNome: file.name }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao anexar documento fiscal.');
        return;
      }
      toast.success('Documento fiscal salvo na Pasta IRPF!');
      carregar(mes);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao ler o arquivo.');
    } finally {
      setEnviandoDocId(null);
    }
  };

  const handleSalvarLancamento = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const payload = editandoLancamentoId
        ? {
            id: editandoLancamentoId,
            tipo: tipo === 'receita' ? 'receita' : 'despesa',
            status: statusLancamento,
            valor: parseValorBR(valor) || 0,
            categoria,
            formaPagamento,
            contaOuCartao: contaOuCartao.trim(),
            descricao,
            data,
            dedutivelIrpf,
            ...(comprovanteData ? { comprovanteData, comprovanteNome } : {}),
          }
        : tipo === 'transferencia'
          ? {
              tipo: 'transferencia',
              valor: parseValorBR(valor) || 0,
              contaOrigem: contaOrigem.trim(),
              contaDestino: contaDestino.trim(),
              descricao: descricao.trim(),
              data,
            }
          : {
              tipo,
              status: statusLancamento,
              repetirMeses,
              valor: parseValorBR(valor) || 0,
              categoria,
              formaPagamento,
              contaOuCartao: contaOuCartao.trim(),
              descricao,
              data,
              dedutivelIrpf,
              comprovanteData,
              comprovanteNome,
            };
      const res = await fetch('/api/financas-pessoais', {
        method: editandoLancamentoId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar lançamento.');
        return;
      }
      const qtd = Number(d.totalCriados || 1);
      if (editandoLancamentoId) {
        toast.success(
          d.dividaAtualizada
            ? `Lançamento atualizado! Dívida ${d.dividaAtualizada.credor}: ${d.dividaAtualizada.novasParcelasRestantes} parcela(s) restante(s).`
            : 'Lançamento atualizado!'
        );
      } else {
        toast.success(
          tipo === 'transferencia'
            ? 'Transferência entre contas registrada!'
            : statusLancamento === 'pendente'
            ? qtd > 1
              ? `Conta a pagar salva em ${qtd} meses!`
              : 'Conta a pagar agendada com sucesso!'
            : qtd > 1
              ? `Lançamento salvo em ${qtd} meses!`
              : 'Lançamento pessoal salvo!'
        );
      }
      setEditandoLancamentoId(null);
      setModalNovo(false);
      setValor('');
      setDescricao('');
      setContaOuCartao('');
      setContaOrigem('');
      setContaDestino('');
      setStatusLancamento('pago');
      setRepetirMeses(1);
      recarregarPremium();
      recarregarWealth();
      setDedutivelIrpf(false);
      setComprovanteData(null);
      setComprovanteNome(null);
      carregar(mes);
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/financas-pessoais/metas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          categoria: metaCategoria,
          limiteMensal: parseValorBR(metaLimite) || 0,
        }),
      });
      if (!res.ok) {
        toast.error('Informe um limite válido.');
        return;
      }
      toast.success(`Meta mensal de ${metaCategoria} salva!`);
      setModalMeta(false);
      carregar(mes);
    } catch {
      toast.error('Erro ao salvar meta.');
    }
  };

  const handleAlternarStatus = async (l: LancamentoPf) => {
    const novo = l.status === 'pago' ? 'pendente' : 'pago';
    const res = await fetch('/api/financas-pessoais', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: l.id, status: novo }),
    });
    const d = await res.json().catch(() => ({}));
    if (d?.dividaAtualizada) {
      toast.success(
        d.dividaAtualizada.novasParcelasRestantes === 0
          ? `Parabéns! Dívida "${d.dividaAtualizada.credor}" quitada!`
          : `Parcela atualizada! ${d.dividaAtualizada.credor}: ${d.dividaAtualizada.novasParcelasRestantes} restante(s).`
      );
    }
    recarregarWealth();
    recarregarPremium();
    carregar(mes);
  };

  const handleExcluir = async (l: LancamentoPf) => {
    const ehTransf = String(l.origem || '').startsWith('transferencia:');
    const ehContaFixa = String(l.origem || '') === 'recorrencia';
    const ok = await confirmAsync(
      ehTransf
        ? `Excluir transferência "${l.descricao}" (${fmt.currency(l.valor)})? Os dois lados (origem e destino) serão removidos juntos.`
        : ehContaFixa
          ? `Excluir "${l.descricao}" (${fmt.currency(l.valor)}) de ${l.data}? Só a conta deste vencimento sai; a conta fixa continua nos próximos meses (para parar de vez, desative em Contas Fixas).`
          : `Excluir "${l.descricao}" (${fmt.currency(l.valor)})?`
    );
    if (!ok) return;
    const res = await fetch(`/api/financas-pessoais?id=${encodeURIComponent(l.id)}`, { method: 'DELETE' });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Não foi possível excluir. Tente de novo.');
      return;
    }
    toast.success(Number(d.removidos || 1) > 1 ? 'Transferência (saída e entrada) removida!' : 'Lançamento removido.');
    recarregarPremium();
    recarregarWealth();
    carregar(mes);
  };

  const abrirPdfBrowser = async (file: File) => {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const buffer = await file.arrayBuffer();
    return pdfjsLib.getDocument({ data: buffer }).promise;
  };

  const extrairTextoPdfExtrato = async (file: File): Promise<string> => {
    const doc = await abrirPdfBrowser(file);
    const linhas: string[] = [];
    const maxPages = Math.min(doc.numPages, 25);

    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const byY = new Map<number, { x: number; str: string }[]>();
      (content.items as any[]).forEach((item) => {
        const y = Math.round(item.transform[5]);
        if (!byY.has(y)) byY.set(y, []);
        byY.get(y)!.push({ x: item.transform[4], str: item.str });
      });
      const sortedYs = Array.from(byY.keys()).sort((a, b) => b - a);
      sortedYs.forEach((y) => {
        const cells = byY.get(y)!.sort((a, b) => a.x - b.x);
        const linha = cells.map((c) => c.str).join(' ').trim();
        if (linha) linhas.push(linha);
      });
    }
    return linhas.join('\n');
  };

  const renderizarPaginasPdfComoImagens = async (file: File): Promise<string[]> => {
    const doc = await abrirPdfBrowser(file);
    const imagens: string[] = [];
    const maxPages = Math.min(doc.numPages, 5);
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const viewportBase = page.getViewport({ scale: 1 });
      const escala = Math.min(2, Math.max(1.3, 1280 / Math.max(1, viewportBase.width)));
      const viewport = page.getViewport({ scale: escala });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      await page.render({ canvasContext: ctx, viewport }).promise;
      imagens.push(canvas.toDataURL('image/jpeg', 0.85));
    }
    return imagens;
  };

  const handleImportarExtrato = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportandoExtrato(true);
    try {
      const ehPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      const conteudo = ehPdf ? await extrairTextoPdfExtrato(file) : await file.text();
      let imagens: string[] = [];
      if (!conteudo.trim() && ehPdf) {
        toast.info('PDF em imagem detectado — lendo lançamentos com IA…');
        imagens = await renderizarPaginasPdfComoImagens(file);
      }
      if (!conteudo.trim() && imagens.length === 0) {
        toast.error(ehPdf ? 'Não foi possível ler texto nem imagem neste PDF.' : 'Arquivo vazio.');
        return;
      }
      const contaExplicitada = contaAlvoUploadRef.current || filtroConta || '';
      const res = await fetch('/api/financas-pessoais/importar-extrato', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'analisar',
          tipoArquivo: ehPdf ? (imagens.length > 0 ? 'pdf_imagens' : 'pdf') : 'texto',
          conteudo,
          imagens,
          nomeArquivo: file.name,
          contaOuCartao: contaExplicitada,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível analisar o extrato.');
        return;
      }
      const contaFinalPreview =
        contaExplicitada || d.contaSugerida || premiumData?.contasBancarias?.[0]?.nome || '';
      setContaDestinoExtrato(contaFinalPreview);
      contaAlvoUploadRef.current = '';
      setPreviewExtrato({
        nomeArquivo: d.nomeArquivo || file.name,
        contaSugerida: d.contaSugerida || '',
        resumo: d.resumo,
        itens: Array.isArray(d.itens) ? d.itens : [],
      });
      setMostrarJaLancados(true);
      toast.success(
        `IA analisou ${d.resumo?.totalLidas || 0} lançamento(s): ${d.resumo?.novos || 0} novo(s)${d.resumo?.baixarPendentes ? ` (${d.resumo.baixarPendentes} baixa(s) de pendente)` : ''} e ${d.resumo?.jaLancados || 0} já lançado(s).`
      );
    } catch {
      toast.error('Erro ao ler arquivo de extrato.');
    } finally {
      setImportandoExtrato(false);
    }
  };

  const handleConfirmarExtrato = async () => {
    if (!previewExtrato) return;
    const selecionados = previewExtrato.itens.filter((i) => i.selecionado);
    if (selecionados.length === 0) {
      toast.error('Selecione pelo menos 1 item para lançar.');
      return;
    }
    setConfirmandoExtrato(true);
    try {
      const res = await fetch('/api/financas-pessoais/importar-extrato', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modo: 'confirmar',
          contaOuCartao: contaDestinoExtrato.trim(),
          nomeArquivo: previewExtrato.nomeArquivo,
          itens: selecionados,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao gravar itens conciliados.');
        return;
      }
      toast.success(
        `Conciliação concluída! ${d.importados} lançado(s)${d.baixadosPendentes ? ` · ${d.baixadosPendentes} conta(s) baixada(s)` : ''}${d.rendimentosCriados ? ` · ${d.rendimentosCriados} rendimento(s)` : ''}${d.irpfDetectados ? ` · ${d.irpfDetectados} dedutível(is) IRPF` : ''}.`
      );
      setPreviewExtrato(null);
      carregar(mes);
      recarregarWealth();
      recarregarPremium();
    } catch {
      toast.error('Erro de conexão ao confirmar conciliação.');
    } finally {
      setConfirmandoExtrato(false);
    }
  };

  const handleSalvarContaPainel = async (e: React.FormEvent) => {
    e.preventDefault();
    const nome = novaContaNome.trim();
    if (!nome) {
      toast.error('Informe o nome da conta bancária.');
      return;
    }
    setSalvandoContaPainel(true);
    try {
      const saldoInicialNum = parseValorBR(novaContaSaldo) || 0;
      const res = await fetch('/api/financas-pessoais/premium', {
        method: editandoContaId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editandoContaId
            ? { acao: 'editar_conta_bancaria', id: editandoContaId, nome, saldoInicial: saldoInicialNum }
            : { acao: 'conta_bancaria', nome, saldoInicial: saldoInicialNum }
        ),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar conta bancária.');
        return;
      }
      toast.success(editandoContaId ? `Conta "${nome}" atualizada!` : `Conta "${nome}" adicionada!`);
      if (!contaDestinoExtrato) setContaDestinoExtrato(nome);
      setEditandoContaId(null);
      setNovaContaNome('');
      setNovaContaSaldo('0');
      setFormContaAberta(false);
      recarregarPremium();
      carregar(mes);
    } finally {
      setSalvandoContaPainel(false);
    }
  };

  const atualizarItemPreview = (idx: number, patch: Partial<ItemExtratoPreview>) => {
    setPreviewExtrato((prev) =>
      prev
        ? {
            ...prev,
            itens: prev.itens.map((it) => (it.idx === idx ? { ...it, ...patch } : it)),
          }
        : null
    );
  };

  const handleExportarIrpfExcel = () => {
    const ano = mes.slice(0, 4);
    const linhas = dedutiveisIrpf.map((d) => ({
      Data: d.data,
      Categoria: d.categoria,
      Descrição: d.descricao,
      'Forma de Pagamento': d.formaPagamento,
      'Valor (R$)': d.valor,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(
      linhas.length > 0 ? linhas : [{ Aviso: `Nenhuma despesa dedutível registrada em ${ano}.` }]
    );
    XLSX.utils.book_append_sheet(wb, ws, `Dedutiveis_IRPF_${ano}`);
    XLSX.writeFile(wb, `Pasta_IRPF_Dedutiveis_${ano}.xlsx`);
    toast.success('Planilha de Dedutíveis IRPF exportada!');
  };

  return (
    <div className="page-body fp-shell" style={{ padding: '24px 32px', background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))', minHeight: '100%' }}>
      {/* LGPD: aceite obrigatório do termo + link sempre visível */}
      <TermoLeoAceite />
      <style jsx global>{`
        .fp-tabs {
          display: flex;
          gap: 4px;
          margin-bottom: 18px;
          flex-wrap: wrap;
          background: var(--bg-secondary, #efede8);
          border: 1px solid #e2dfd7;
          border-radius: 12px;
          padding: 4px;
          box-shadow: inset 0 1px 2px rgba(20, 20, 19, 0.04);
        }
        .fp-tab-btn {
          padding: 7px 13px;
          border-radius: 8px;
          border: none;
          cursor: pointer;
          font-weight: 600;
          font-size: 13px;
          background: transparent;
          color: var(--text-secondary, #4a4945);
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
          white-space: nowrap;
        }
        .fp-tab-btn:hover {
          background: rgba(255, 255, 255, 0.72);
          color: var(--text-primary, #141413);
        }
        .fp-tab-btn.active {
          background: linear-gradient(180deg, #6e0808 0%, #560000 100%);
          color: #ffffff;
          box-shadow: 0 1px 3px rgba(69, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.15);
        }
        .fp-tabs::-webkit-scrollbar {
          height: 4px;
        }
        .fp-tabs::-webkit-scrollbar-thumb {
          background: var(--border-dark, #d3d0c8);
          border-radius: 99px;
        }
        .fp-shell .table-wrap {
          width: 100%;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        @media (max-width: 768px) {
          .fp-shell {
            padding: 14px 12px 72px !important;
          }
          .fp-header {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 12px !important;
            margin-bottom: 14px !important;
          }
          .fp-header h1 {
            font-size: 22px !important;
          }
          .fp-header p {
            font-size: 13px !important;
          }
          .fp-header-actions {
            display: flex !important;
            flex-wrap: wrap !important;
            gap: 8px !important;
            width: 100%;
          }
          .fp-header-actions > * {
            margin: 0 !important;
            min-height: 42px;
            font-size: 14px !important;
            justify-content: center !important;
            box-sizing: border-box;
          }
          .fp-header-actions .fp-mes {
            flex: 1 1 0 !important;
            min-width: 0 !important;
            width: auto !important;
          }
          .fp-header-actions .fp-atualizar {
            flex: 0 0 46px !important;
            width: 46px !important;
            padding: 0 !important;
          }
          .fp-header-actions .fp-novo {
            flex: 1 1 100% !important;
            min-height: 46px;
            font-size: 15px !important;
          }
          .fp-header-actions .fp-acao-sec {
            flex: 1 1 calc(50% - 4px) !important;
            min-width: 0 !important;
          }
          .fp-pizza-grid {
            grid-template-columns: minmax(0, 1fr) !important;
          }
          .fp-pizza-grid > div:first-child {
            max-width: 200px;
            margin: 0 auto;
          }
          .fp-doc-pj-grid {
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
          }
          .fp-doc-pj-grid > :nth-child(2) {
            grid-column: 1 / -1;
            grid-row: 2;
          }
          /* Rede de segurança: nada dentro do painel pode passar da largura da tela */
          .fp-shell {
            overflow-x: clip;
          }
          .fp-shell,
          .fp-shell * {
            max-width: 100%;
            min-width: 0;
          }
          .fp-shell table,
          .fp-shell table * {
            max-width: none;
          }
          .fp-shell img,
          .fp-shell svg,
          .fp-shell canvas {
            max-width: 100%;
          }
          .fp-shell h1,
          .fp-shell h2,
          .fp-shell h3,
          .fp-shell p,
          .fp-shell span,
          .fp-shell em,
          .fp-shell strong {
            overflow-wrap: anywhere;
          }
          .fp-kpis {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 10px !important;
            margin-bottom: 14px !important;
          }
          .fp-kpis > div {
            padding: 13px 12px !important;
            border-radius: 13px !important;
          }
          .fp-kpis .fp-kpi-val {
            font-size: 18px !important;
          }
          .fp-tabs {
            display: none !important;
          }
          .fp-tabs-mobile {
            display: flex !important;
            flex-direction: column;
            gap: 4px;
            margin-bottom: 14px;
            position: sticky;
            top: 56px;
            z-index: 20;
            background: var(--bg-base, #f6f5f2);
            padding: 6px 0;
          }
          .fp-shell input,
          .fp-shell select {
            font-size: 16px !important;
          }
          .fp-modal-card {
            max-height: 92vh !important;
            border-radius: 14px !important;
          }
        }
      `}</style>

      {/* Banner de Trial / Renovação Assinatura PF */}
      {!modoRestrito && assinaturaPf && ['trial', 'expirado', 'suspenso'].includes(assinaturaPf.status) && (
        <div
          style={{
            marginBottom: 16,
            padding: '12px 16px',
            borderRadius: 14,
            background: assinaturaPf.status === 'trial' ? 'var(--dk-bg-eff6ff, #eff6ff)' : 'var(--dk-bg-fef2f2, #fef2f2)',
            border: `1px solid ${assinaturaPf.status === 'trial' ? '#bfdbfe' : '#fecaca'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 13.5, color: assinaturaPf.status === 'trial' ? 'var(--dk-tx-1e3a8a, #1e3a8a)' : 'var(--dk-tx-991b1b, #991b1b)', fontWeight: 600 }}>
            {assinaturaPf.status === 'trial'
              ? `🎁 Você está no Teste Grátis de 7 dias (${Math.max(0, assinaturaPf.diasRestantes)} dia(s) restante(s) · até ${assinaturaPf.validoAte}). Garanta seu acesso por ${brl(valorMensalPf)}/mês ou ${brl(valorAnualPf / 12)}/mês no plano anual.`
              : `⚠️ Sua assinatura do Privilege Léo expirou em ${assinaturaPf.validoAte}. Renove por ${brl(valorMensalPf)}/mês (ou ${brl(valorAnualPf / 12)}/mês no anual) para continuar lançando pelo WhatsApp e painel.`}
          </div>
          <button
            type="button"
            onClick={() => {
              setModalPix(true);
              setPixCobranca(null);
            }}
            className="btn"
            style={{
              background: assinaturaPf.status === 'trial' ? 'var(--accent, #600000)' : '#b91c1c',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 13,
              padding: '8px 14px',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            {assinaturaPf.status === 'trial' ? 'Assinar (Pix ou Cartão)' : 'Renovar (Pix ou Cartão)'}
          </button>
        </div>
      )}

      {/* Cabeçalho SaaS Clean */}
      <div className="fp-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--accent, var(--dk-tx-600000, #600000))' }}>
            {modoRestrito === 'obras'
              ? 'Módulo Exclusivo de Gestão de Obras'
              : modoRestrito === 'agro'
              ? 'Módulo Exclusivo de Gestão Agro & LCDPR'
              : modoRestrito === 'clinica'
              ? 'Módulo Exclusivo de Clínicas & Pacientes'
              : modoRestrito === 'obras_agro'
              ? 'Módulos Operacionais'
              : 'Seu assessor financeiro no WhatsApp'}
          </div>
          <h1 style={{ margin: '4px 0 0', fontSize: 24, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', letterSpacing: '-0.025em' }}>
            {modoRestrito === 'obras'
              ? 'Controle de Obras & Orçamentos'
              : modoRestrito === 'agro'
              ? 'Controle Agro, Safras & Orçamentos'
              : modoRestrito === 'clinica'
              ? 'Clínicas, Pacientes & WhatsApp'
              : modoRestrito === 'obras_agro'
              ? 'Gestão de Módulos'
              : 'Privilege Léo'}
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
            {modoRestrito
              ? 'Acesso dedicado ao módulo liberado para o seu usuário, sem mistura com finanças pessoais.'
              : 'Separe sua vida pessoal da empresa lançando gastos por texto, áudio ou foto no WhatsApp + pasta pronta para o IRPF'}
          </p>
        </div>

        <input
          ref={fileConciliacaoRef}
          type="file"
          accept=".pdf,.ofx,.csv,.txt,application/pdf"
          onChange={handleImportarExtrato}
          style={{ display: 'none' }}
          disabled={importandoExtrato}
        />

        {!modoRestrito && (
        <div
          className="fp-header-actions"
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        >
          <input
            type="month"
            className="form-control fp-mes"
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            style={{ width: 160, fontWeight: 600 }}
            aria-label="Mês"
          />
          <button
            type="button"
            className="btn btn-secondary fp-atualizar"
            onClick={() => carregar(mes)}
            style={{ borderRadius: 10 }}
            aria-label="Atualizar"
            title="Atualizar dados do mês"
          >
            <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
          </button>

          <div style={{ position: 'relative' }} ref={menuAcoesFpRef} className="fp-acao-sec">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ borderRadius: 10, width: '100%' }}
              onClick={() => setShowMenuAcoesFp(prev => !prev)}
            >
              <SlidersHorizontal size={14} /> Ferramentas <ChevronDown size={14} />
            </button>

            {showMenuAcoesFp && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  zIndex: 120,
                  background: 'var(--dk-bg-ffffff, #ffffff)',
                  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  borderRadius: 14,
                  padding: 8,
                  minWidth: 235,
                  boxShadow: '0 14px 28px -6px rgba(20,20,19,0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                {isConsultor && (
                  <button
                    type="button"
                    className="fp-tab-btn"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => { setShowMenuAcoesFp(false); setModalOpenFinance(true); }}
                  >
                    <Landmark size={15} color="#600000" /> Open Finance
                  </button>
                )}
                <button
                  type="button"
                  className="fp-tab-btn"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  disabled={importandoExtrato}
                  onClick={() => {
                    contaAlvoUploadRef.current = filtroConta || '';
                    setShowMenuAcoesFp(false);
                    fileConciliacaoRef.current?.click();
                  }}
                >
                  <Upload size={15} color="#374151" /> {importandoExtrato ? 'Analisando extrato...' : 'Conciliar Extrato'}
                </button>
                <button
                  type="button"
                  className="fp-tab-btn"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  onClick={() => { setShowMenuAcoesFp(false); setModalMeta(true); }}
                >
                  <Target size={15} color="#374151" /> Definir Meta
                </button>
                <button
                  type="button"
                  className="fp-tab-btn"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  onClick={() => {
                    setShowMenuAcoesFp(false);
                    window.open(`/api/financas-pessoais/relatorio-pdf?mes=${encodeURIComponent(mes)}`, '_blank');
                  }}
                >
                  <Download size={15} color="#374151" /> PDF do Mês
                </button>
                <button
                  type="button"
                  className="fp-tab-btn"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  onClick={() => {
                    setShowMenuAcoesFp(false);
                    setModalPix(true);
                    setPixCobranca(null);
                    setCartaoPedido(null);
                  }}
                >
                  <CreditCard size={15} color="#600000" /> Plano / Assinar
                </button>
                {!isStandaloneApp && (
                  <button
                    type="button"
                    className="fp-tab-btn"
                    style={{ width: '100%', justifyContent: 'flex-start' }}
                    onClick={() => { setShowMenuAcoesFp(false); handleInstalarAppCelular(); }}
                  >
                    <Download size={15} color="#374151" /> Instalar App no Celular
                  </button>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-secondary fp-acao-sec"
            onClick={() => abrirModalNovo('conta_pagar')}
            style={{ borderRadius: 10, fontWeight: 600 }}
            title="Lançar conta a pagar neste mês, no próximo mês ou parcelada"
          >
            <Calendar size={14} /> + Conta a Pagar
          </button>

          <button
            type="button"
            className="btn btn-primary fp-novo"
            onClick={() => abrirModalNovo('lancamento')}
            style={{ borderRadius: 10, fontWeight: 600 }}
          >
            <Plus size={15} /> Novo Lançamento
          </button>
        </div>
        )}
      </div>

      {/* 4 Cards Principais Private Banking */}
      {!modoRestrito && (
      <div className="saas-bento-kpi-grid fp-kpis" style={{ marginBottom: 18 }}>
        <div className="saas-obsidian-card">
          <div className="saas-bento-kpi-top">
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#dfd0ad' }}>
              Saldo do Mês ({mes})
            </span>
            <span className="saas-icon-box obsidian">
              <Wallet size={16} />
            </span>
          </div>
          <div
            className="fp-kpi-val"
            style={{
              fontSize: 25,
              fontWeight: 700,
              letterSpacing: '-0.025em',
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.15,
              color: resumo.saldo >= 0 ? '#ffffff' : '#fca5a5',
            }}
          >
            {fmt.currency(resumo.saldo)}
          </div>
          <div style={{ fontSize: 12.5, color: '#b5b2a8' }}>
            {resumo.saldo >= 0 ? 'Resultado positivo no período' : 'Saídas acima das entradas'}
          </div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Entrou ({mes})</span>
            <span className="saas-icon-box green">
              <ArrowUpCircle size={16} />
            </span>
          </div>
          <div className="saas-bento-kpi-val fp-kpi-val" style={{ color: 'var(--green, var(--dk-tx-15803d, #15803d))' }}>
            {fmt.currency(resumo.entrou)}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Receitas efetivadas</div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Saiu ({mes})</span>
            <span className="saas-icon-box red">
              <ArrowDownCircle size={16} />
            </span>
          </div>
          <div className="saas-bento-kpi-val fp-kpi-val" style={{ color: 'var(--red, var(--dk-tx-b91c1c, #b91c1c))' }}>
            {fmt.currency(resumo.saiu)}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Despesas liquidadas</div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Dedutíveis IRPF ({mes.slice(0, 4)})</span>
            <span className="saas-icon-box gold">
              <ShieldCheck size={16} />
            </span>
          </div>
          <div className="saas-bento-kpi-val fp-kpi-val">
            {fmt.currency(resumo.totalDedutivelAno)}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Saúde, Educação e Previdência</div>
        </div>
      </div>
      )}

      {/* Dica de Comandos do WhatsApp */}
      {!modoRestrito && (
      <div
        className="card"
        style={{
          padding: '12px 16px',
          marginBottom: 16,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="saas-icon-box green">
            <MessageSquare size={16} />
          </span>
          <div style={{ fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>WhatsApp rápido:</strong>
            <span style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: 99, padding: '2px 9px', fontSize: 12.5 }}>Gastei 85 no mercado</span>
            <span style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: 99, padding: '2px 9px', fontSize: 12.5 }}>Recebi 5000 de pró-labore</span>
            <span style={{ background: 'var(--bg-base)', border: '1px solid var(--border)', borderRadius: 99, padding: '2px 9px', fontSize: 12.5 }}>Meta alimentação 1000</span>
          </div>
        </div>
        <span className={`saas-delta-pill ${whatsappVinculado ? 'up' : 'neutral'}`}>
          {whatsappVinculado ? `WhatsApp sincronizado (${telefone})` : 'Vincule seu WhatsApp no perfil'}
        </span>
      </div>
      )}

      {/* Abas no celular */}
      {modoRestrito !== 'obras' && modoRestrito !== 'agro' && modoRestrito !== 'clinica' && (
      <label className="fp-tabs-mobile" style={{ display: 'none' }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          Seção
        </span>
        <select
          className="form-control"
          value={aba}
          onChange={(e) => setAba(e.target.value as typeof aba)}
          style={{ fontWeight: 700, minHeight: 46, borderColor: 'var(--accent, #600000)' }}
        >
          {!modoRestrito && <option value="geral">Gastos & Extrato ({lancamentos.length})</option>}
          <option value="obras">Controle de Obras & Cotações</option>
          {!modoRestrito && <option value="logistica">Logística & Frota (WhatsApp)</option>}
          <option value="agro">Agro & LCDPR (Produtor Rural)</option>
          <option value="clinica">Clínicas & Pacientes</option>
          {!modoRestrito && (
            <>
              <option value="cartoes">Cartões & Dívidas</option>
              <option value="investimentos">Investimentos & Consórcios</option>
              <option value="planejamento">Planejamento 360°, 12m & FIRE</option>
              <option value="superpoderes">Escudo Anti-Golpe & Superpoderes</option>
              <option value="relatorios">Relatórios & Consultor IA</option>
              <option value="irpf">Pasta IRPF ({dedutiveisIrpf.length})</option>
              <option value="premium">Metas, Contas Fixas & IA</option>
              <option value="assessor">Agenda, Cofre & Lista</option>
              <option value="perfil">Perfil, Emprego & Casal</option>
              <option value="indique">Indique e Ganhe</option>
              {isConsultor && <option value="startup">Startup SaaS Metrics</option>}
            </>
          )}
        </select>
      </label>
      )}

      {/* Abas unificadas sem poluição cromática */}
      {modoRestrito !== 'obras' && modoRestrito !== 'agro' && modoRestrito !== 'clinica' && (
      <div className="fp-tabs">
        {!modoRestrito && (
          <button type="button" onClick={() => setAba('geral')} className={`fp-tab-btn${aba === 'geral' ? ' active' : ''}`}>
            <PiggyBank size={14} /> Gastos & Extrato ({lancamentos.length})
          </button>
        )}
        <button type="button" onClick={() => setAba('obras')} className={`fp-tab-btn${aba === 'obras' ? ' active' : ''}`}>
          <HardHat size={14} /> Obras
        </button>
        {!modoRestrito && (
          <button type="button" onClick={() => setAba('logistica')} className={`fp-tab-btn${aba === 'logistica' ? ' active' : ''}`}>
            <Truck size={14} /> Logística & Frota
          </button>
        )}
        <button type="button" onClick={() => setAba('agro')} className={`fp-tab-btn${aba === 'agro' ? ' active' : ''}`}>
          <Sprout size={14} /> Agro & LCDPR
        </button>
        <button type="button" onClick={() => setAba('clinica')} className={`fp-tab-btn${aba === 'clinica' ? ' active' : ''}`}>
          <Stethoscope size={14} /> Clínicas & Pacientes
        </button>
        {!modoRestrito && (
          <>
            <button type="button" onClick={() => setAba('cartoes')} className={`fp-tab-btn${aba === 'cartoes' ? ' active' : ''}`}>
              <CreditCard size={14} /> Cartões & Dívidas ({(wealthData?.cartoes.length || 0) + (wealthData?.dividas.length || 0)})
            </button>
            <button type="button" onClick={() => setAba('investimentos')} className={`fp-tab-btn${aba === 'investimentos' ? ' active' : ''}`}>
              <TrendingUp size={14} /> Investimentos & Consórcios ({wealthData?.patrimonio.length || 0})
            </button>
            <button type="button" onClick={() => setAba('planejamento')} className={`fp-tab-btn${aba === 'planejamento' ? ' active' : ''}`}>
              <Compass size={14} /> Planejamento 12m & FIRE
            </button>
            <button type="button" onClick={() => setAba('superpoderes')} className={`fp-tab-btn${aba === 'superpoderes' ? ' active' : ''}`}>
              <ShieldCheck size={14} /> Escudo & Superpoderes
            </button>
            <button type="button" onClick={() => setAba('relatorios')} className={`fp-tab-btn${aba === 'relatorios' ? ' active' : ''}`}>
              <Brain size={14} /> Relatórios & IA
            </button>
            <button type="button" onClick={() => setAba('irpf')} className={`fp-tab-btn${aba === 'irpf' ? ' active' : ''}`}>
              <FileSpreadsheet size={14} /> Pasta IRPF ({dedutiveisIrpf.length})
            </button>
            <button type="button" onClick={() => setAba('premium')} className={`fp-tab-btn${aba === 'premium' ? ' active' : ''}`}>
              <Sparkles size={14} /> Metas & Fixas
            </button>
            <button type="button" onClick={() => setAba('assessor')} className={`fp-tab-btn${aba === 'assessor' ? ' active' : ''}`}>
              <Calendar size={14} /> Agenda & Cofre
            </button>
            <button type="button" onClick={() => setAba('perfil')} className={`fp-tab-btn${aba === 'perfil' ? ' active' : ''}`}>
              <Users size={14} /> Perfil & Casal
            </button>
            <button type="button" onClick={() => setAba('indique')} className={`fp-tab-btn${aba === 'indique' ? ' active' : ''}`}>
              <Gift size={14} /> Indique e Ganhe
            </button>
            {isConsultor && (
              <button type="button" onClick={() => setAba('startup')} className={`fp-tab-btn${aba === 'startup' ? ' active' : ''}`}>
                <Rocket size={14} /> Startup SaaS
              </button>
            )}
          </>
        )}
      </div>
      )}

      {aba === 'geral' ? (
        <>
          {/* Conciliação Bancária & Saldos em Contas (Estilo Consultoria: Portadores, Saldos & Extratos) */}
          {(() => {
            const contas = premiumData?.contasBancarias || [];
            const conciliacoes = premiumData?.conciliacoesRecentes || [];
            const saldoConsolidadoContas = Math.round(contas.reduce((acc, c) => acc + Number(c.saldoAtual || 0), 0) * 100) / 100;

            return (
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18, marginBottom: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
                      <Landmark size={18} color="#600000" /> Conciliação Bancária, Saldos & Extratos
                    </h3>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 2 }}>
                      {contas.length > 0 ? (
                        <>
                          Saldo consolidado em contas ({contas.length}):{' '}
                          <strong style={{ color: saldoConsolidadoContas >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', fontSize: 13.5 }}>
                            {fmt.currency(saldoConsolidadoContas)}
                          </strong>
                          {filtroConta && (
                            <span style={{ marginLeft: 8, color: 'var(--dk-tx-1d4ed8, #1d4ed8)', fontWeight: 700 }}>
                              · Filtrando extrato: {filtroConta}
                            </span>
                          )}
                        </>
                      ) : (
                        'Cadastre suas contas bancárias (Cresol, Sicredi, Caixa...) para acompanhar saldo inicial, extrato e conciliação.'
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {filtroConta && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => setFiltroConta('')}
                        style={{ fontSize: 12, padding: '6px 10px', borderRadius: 9 }}
                      >
                        Ver todas as contas
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setEditandoContaId(null);
                        setNovaContaNome('');
                        setNovaContaSaldo('0');
                        setFormContaAberta((v) => !v);
                      }}
                      style={{ fontSize: 12.5, padding: '6px 12px', borderRadius: 9, fontWeight: 700 }}
                    >
                      <Plus size={13} /> {formContaAberta ? 'Fechar' : 'Nova Conta'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => abrirModalNovo('transferencia')}
                      style={{ borderRadius: 9, fontWeight: 600 }}
                    >
                      <ArrowLeftRight size={13} /> Transferir
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={importandoExtrato}
                      onClick={() => {
                        contaAlvoUploadRef.current = filtroConta || contas[0]?.nome || '';
                        fileConciliacaoRef.current?.click();
                      }}
                      style={{ borderRadius: 9, fontWeight: 600 }}
                    >
                      <Upload size={13} /> {importandoExtrato ? 'Lendo extrato...' : 'Conciliar Extrato'}
                    </button>
                  </div>
                </div>

                {formContaAberta && (
                  <form
                    onSubmit={handleSalvarContaPainel}
                    style={{
                      background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                      border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                      borderRadius: 12,
                      padding: 12,
                      marginBottom: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {['Conta Cresol', 'Conta Sicredi', 'Conta Sicoob', 'Conta Caixa', 'Conta Nubank', 'Conta Itaú', 'Conta Bradesco'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setNovaContaNome(preset)}
                          style={{
                            padding: '3px 9px',
                            borderRadius: 99,
                            border: '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                            background: novaContaNome === preset ? 'var(--accent, #600000)' : 'var(--dk-bg-ffffff, #fff)',
                            color: novaContaNome === preset ? '#fff' : 'var(--text-primary, var(--dk-tx-141413, #141413))',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8 }}>
                      <input
                        className="form-control"
                        required
                        placeholder="Nome da Conta (ex.: Conta Sicredi)"
                        value={novaContaNome}
                        onChange={(e) => setNovaContaNome(e.target.value)}
                      />
                      <input
                        className="form-control"
                        placeholder="Saldo Inicial (R$)"
                        value={novaContaSaldo}
                        onChange={(e) => setNovaContaSaldo(e.target.value)}
                      />
                      <button type="submit" disabled={salvandoContaPainel} className="btn btn-primary" style={{ fontWeight: 700 }}>
                        {salvandoContaPainel ? 'Salvando...' : editandoContaId ? 'Atualizar Conta' : 'Salvar Conta'}
                      </button>
                    </div>
                  </form>
                )}

                {contas.length > 0 && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 10 }}>
                    {contas.map((cb) => {
                      const ativa = filtroConta.toLowerCase() === cb.nome.toLowerCase();
                      return (
                        <div
                          key={cb.id}
                          style={{
                            border: ativa ? '1.5px solid var(--accent, #600000)' : '1px solid var(--border, var(--dk-bd-e2dfd7, #e2dfd7))',
                            borderRadius: 12,
                            padding: '13px 15px',
                            background: ativa ? 'rgba(96, 0, 0, 0.03)' : 'var(--dk-bg-ffffff, #ffffff)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 14, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <Landmark size={14} color="#600000" /> {cb.nome}
                            </strong>
                            <button
                              type="button"
                              title="Editar nome ou saldo inicial"
                              onClick={() => {
                                setEditandoContaId(cb.id);
                                setNovaContaNome(cb.nome);
                                setNovaContaSaldo(String(cb.saldoInicial));
                                setFormContaAberta(true);
                              }}
                              style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', cursor: 'pointer', padding: 2 }}
                            >
                              <Pencil size={13} />
                            </button>
                          </div>
                          <div style={{ fontSize: 19, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: cb.saldoAtual >= 0 ? 'var(--green, var(--dk-tx-15803d, #15803d))' : 'var(--red, var(--dk-tx-b91c1c, #b91c1c))' }}>
                            {fmt.currency(cb.saldoAtual)}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', lineHeight: 1.4 }}>
                            Início {mes}: <strong>{fmt.currency(cb.saldoInicioMes ?? cb.saldoInicial)}</strong> ·{' '}
                            <span style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>+{fmt.currency(cb.entradasMes || 0)}</span> /{' '}
                            <span style={{ color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>-{fmt.currency(cb.saidasMes || 0)}</span>
                          </div>
                          {cb.ultimaConciliacao && (
                            <div style={{ fontSize: 11, color: 'var(--dk-tx-047857, #047857)', fontWeight: 700, background: 'var(--dk-bg-ecfdf5, #ecfdf5)', padding: '2px 7px', borderRadius: 6 }}>
                              ✓ Conciliado: {cb.ultimaConciliacao.nomeArquivo.slice(0, 24)} ({cb.ultimaConciliacao.createdAt.slice(0, 10)})
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setFiltroConta(ativa ? '' : cb.nome)}
                              style={{ flex: 1, fontSize: 11.5, padding: '4px 8px', fontWeight: 700, color: ativa ? 'var(--dk-tx-1d4ed8, #1d4ed8)' : undefined }}
                            >
                              {ativa ? 'Extrato Ativo ✓' : 'Ver Extrato'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={importandoExtrato}
                              onClick={() => {
                                contaAlvoUploadRef.current = cb.nome;
                                fileConciliacaoRef.current?.click();
                              }}
                              style={{ flex: 1, fontSize: 11.5, padding: '4px 8px', fontWeight: 700, borderColor: 'var(--dk-bd-cbd5e1, #cbd5e1)' }}
                            >
                              Conciliar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {conciliacoes.length > 0 && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px dashed var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))' }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginBottom: 6 }}>
                      Últimos Extratos Conciliados
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {conciliacoes.slice(0, 5).map((conc) => (
                        <div
                          key={conc.id}
                          style={{
                            fontSize: 11.5,
                            background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                            border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                            borderRadius: 8,
                            padding: '5px 10px',
                            color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                          }}
                        >
                          <strong>{conc.contaNome || 'Sem conta'}</strong> · {conc.nomeArquivo.slice(0, 26)} ({conc.createdAt.slice(0, 10)}) ·{' '}
                          <span style={{ color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 700 }}>+{conc.novosImportados} novos</span>
                          {conc.baixadosPendentes > 0 && (
                            <span style={{ color: 'var(--dk-tx-1d4ed8, #1d4ed8)', fontWeight: 700 }}> · {conc.baixadosPendentes} baixas</span>
                          )}
                          {conc.contaNome && ` · Saldo: ${fmt.currency(conc.saldoContaApos)}`}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Score de Saúde Financeira (0-100) + Previsão Fim do Mês + IA Ativa em Tempo Real */}
          <ScoreESugestoesIaBar premium={premiumData} onIrParaPremium={() => setAba('premium')} />

          {/* Card Consultivo Inteligente: Capital de Giro & Consórcio de Alavancagem Patrimonial */}
          <OportunidadePrivilegeCard
            origem="pf_painel"
            saldoAtual={resumo.saldo}
            totalDividas={wealthData?.resumoWealth?.totalDividas || 0}
            maiorTaxaJuros={(wealthData?.dividas || []).reduce(
              (acc, d) => Math.max(acc, Number(d.taxaJurosMensal || 0)),
              0
            )}
            totalPatrimonio={wealthData?.resumoWealth?.totalAtivos || 0}
            temConsorcio={(wealthData?.patrimonio || []).some((p) => p.classe === 'consorcio')}
            contextoResumo={`Mês ${mes}: Entrou ${fmt.currency(resumo.entrou)}, Saiu ${fmt.currency(resumo.saiu)}, Saldo ${fmt.currency(resumo.saldo)}, Patrimônio ${fmt.currency(wealthData?.resumoWealth?.totalAtivos || 0)}, Dívidas ${fmt.currency(wealthData?.resumoWealth?.totalDividas || 0)}`}
          />

          {/* Card Contas a Pagar (Mês atual & Próximo mês) */}
          {(() => {
            const pendentesMes = lancamentos.filter((l) => l.tipo === 'despesa' && l.status === 'pendente');
            const totalMesPagar = pendentesMes.reduce((acc, l) => acc + l.valor, 0);
            const totalProxPagar = contasAPagarProximoMes.reduce((acc, l) => acc + l.valor, 0);
            const hojeIso = new Date().toISOString().slice(0, 10);
            const todasPendentes = [
              ...pendentesMes.map((l) => ({ ...l, _grupo: 'atual' as const })),
              ...contasAPagarProximoMes.map((l) => ({ ...l, _grupo: 'proximo' as const })),
            ].sort((a, b) => a.data.localeCompare(b.data));

            return (
              <div className="card" style={{ padding: 20, marginBottom: 20 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="saas-icon-box gold">
                      <Calendar size={16} />
                    </span>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                        Contas a Pagar ({mes}{proximoMesLabel ? ` e ${proximoMesLabel}` : ''})
                      </h3>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 2 }}>
                        Este mês: <strong style={{ color: 'var(--red, var(--dk-tx-b91c1c, #b91c1c))', fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(totalMesPagar)}</strong> ({pendentesMes.length})
                        {proximoMesLabel && (
                          <>
                            {' '}· Próximo mês ({proximoMesLabel}): <strong style={{ color: 'var(--yellow, var(--dk-tx-b45309, #b45309))', fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(totalProxPagar)}</strong> ({contasAPagarProximoMes.length})
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => abrirModalNovo('conta_pagar')}
                      style={{ borderRadius: 9, fontWeight: 600 }}
                    >
                      + Conta neste mês
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => abrirModalNovo('conta_proximo_mes')}
                      style={{ borderRadius: 9, fontWeight: 600 }}
                    >
                      + Conta no próximo mês
                    </button>
                  </div>
                </div>

                {todasPendentes.length === 0 ? (
                  <div style={{ padding: '12px 14px', borderRadius: 10, background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))', border: '1px solid var(--border-light, var(--dk-bd-efede8, #efede8))', fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
                    Nenhuma conta a pagar agendada para <strong>{mes}</strong>{proximoMesLabel ? <> ou <strong>{proximoMesLabel}</strong></> : ''}. Clique em <strong>+ Conta neste mês</strong> ou <strong>+ Conta no próximo mês</strong>.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {todasPendentes.map((c) => {
                      const vencida = c.data < hojeIso;
                      return (
                        <div
                          key={c.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 10,
                            padding: '11px 14px',
                            borderRadius: 11,
                            border: `1px solid ${vencida ? '#ecc9c9' : 'var(--border, #e2dfd7)'}`,
                            background: vencida ? 'var(--dk-bg-fdf6f6, #fdf6f6)' : 'var(--dk-bg-ffffff, #ffffff)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <span className={`badge ${vencida ? 'badge-red' : c._grupo === 'proximo' ? 'badge-gray' : 'badge-gold'}`}>
                              {vencida ? 'Vencida' : c._grupo === 'proximo' ? 'Próximo mês' : 'Este mês'} · {c.data}
                            </span>
                            <strong style={{ fontSize: 14, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{c.descricao}</strong>
                            <span style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                              {c.categoria} · {c.formaPagamento}{c.contaOuCartao ? ` (${c.contaOuCartao})` : ''}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <strong style={{ fontSize: 14.5, color: 'var(--red, var(--dk-tx-b91c1c, #b91c1c))', fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(c.valor)}</strong>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title="Editar conta / escolher conta bancária"
                              onClick={() => abrirModalEditar(c)}
                              style={{ padding: '4px 8px' }}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              title="Excluir esta conta"
                              aria-label={`Excluir ${c.descricao}`}
                              onClick={() => handleExcluir(c)}
                              style={{ padding: '4px 8px', color: 'var(--red, var(--dk-tx-b91c1c, #b91c1c))' }}
                            >
                              <Trash2 size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => handleAlternarStatus(c)}
                            >
                              Marcar pago
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Gráfico por Categoria + Termômetro de Metas */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 16, marginBottom: 20 }}>
            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>Gastos por Categoria ({mes})</h3>
              {porCategoria.length === 0 ? (
                <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13.5 }}>
                  Nenhuma despesa registrada neste mês ainda.
                </div>
              ) : (
                <div className="fp-pizza-grid" style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: 14, alignItems: 'center' }}>
                  <div style={{ width: '100%', height: 180 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={porCategoria} dataKey="total" nameKey="categoria" innerRadius={48} outerRadius={78} paddingAngle={3} isAnimationActive={false}>
                          {porCategoria.map((_, idx) => (
                            <Cell key={idx} fill={CORES_PIZZA[idx % CORES_PIZZA.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val: any) => fmt.currency(Number(val || 0))} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {porCategoria.slice(0, 6).map((c, idx) => (
                      <div key={c.categoria} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', fontWeight: 600 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 99, background: CORES_PIZZA[idx % CORES_PIZZA.length] }} />
                          {c.categoria}
                        </span>
                        <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{fmt.currency(c.total)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>Termômetro de Metas</h3>
                <button type="button" className="btn btn-secondary" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => setModalMeta(true)}>
                  + Meta
                </button>
              </div>
              {metas.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13.5 }}>
                  Nenhuma meta definida ainda. Clique em <strong>+ Meta</strong> ou mande no WhatsApp: <em>"Meta de alimentação 1000"</em>.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {metas.map((m) => {
                    const cor = m.percentual >= 100 ? '#dc2626' : m.percentual >= 80 ? '#d97706' : '#16a34a';
                    return (
                      <div key={m.id}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                          <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{m.categoria}</strong>
                          <span style={{ color: cor, fontWeight: 700 }}>
                            {fmt.currency(m.gastoAtual)} / {fmt.currency(m.limiteMensal)} ({m.percentual}%)
                          </span>
                        </div>
                        <div style={{ height: 8, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', borderRadius: 99, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${Math.min(100, m.percentual)}%`, background: cor, borderRadius: 99 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Tabela de Lançamentos & Extrato Bancário (Estilo Consultoria) */}
          {(() => {
            const contasFiltroOpts = Array.from(
              new Set([
                ...(premiumData?.contasBancarias || []).map((c) => c.nome),
                ...lancamentos.map((l) => String(l.contaOuCartao || '').trim()).filter(Boolean),
              ])
            );
            const lancamentosFiltrados = lancamentos.filter((l) => {
              if (filtroConta && String(l.contaOuCartao || '').trim().toLowerCase() !== filtroConta.toLowerCase()) {
                return false;
              }
              const ehTransf = String(l.origem || '').startsWith('transferencia') || /^transfer[êe]ncia/i.test(l.categoria || '');
              if (filtroTipoLanc === 'receita' && (l.tipo !== 'receita' || ehTransf)) return false;
              if (filtroTipoLanc === 'despesa' && (l.tipo !== 'despesa' || ehTransf)) return false;
              if (filtroTipoLanc === 'transferencia' && !ehTransf) return false;
              if (filtroStatusLanc !== 'todos' && l.status !== filtroStatusLanc) return false;
              if (buscaLanc.trim()) {
                const q = buscaLanc.trim().toLowerCase();
                const hit =
                  l.descricao.toLowerCase().includes(q) ||
                  l.categoria.toLowerCase().includes(q) ||
                  String(l.contaOuCartao || '').toLowerCase().includes(q);
                if (!hit) return false;
              }
              return true;
            });

            const contaAtivaObj = filtroConta
              ? (premiumData?.contasBancarias || []).find((c) => c.nome.toLowerCase() === filtroConta.toLowerCase())
              : undefined;
            const mostrarSaldoLinha = Boolean(contaAtivaObj);
            const saldoMapa = mostrarSaldoLinha
              ? calcularSaldoAcumuladoExtrato(
                  lancamentosFiltrados,
                  contaAtivaObj?.saldoInicioMes ?? contaAtivaObj?.saldoInicial ?? 0
                )
              : null;
            const entFiltro = lancamentosFiltrados
              .filter((l) => l.tipo === 'receita' && l.status === 'pago')
              .reduce((a, l) => a + l.valor, 0);
            const saiFiltro = lancamentosFiltrados
              .filter((l) => l.tipo === 'despesa' && l.status === 'pago')
              .reduce((a, l) => a + l.valor, 0);

            return (
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, overflow: 'hidden' }}>
                <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                      Extrato & Lançamentos ({lancamentosFiltrados.length}{lancamentosFiltrados.length !== lancamentos.length ? ` de ${lancamentos.length}` : ''})
                    </div>
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
                      <span>Entradas: <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>+{fmt.currency(entFiltro)}</strong></span>
                      <span>Saídas: <strong style={{ color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>-{fmt.currency(saiFiltro)}</strong></span>
                      <span>
                        Saldo período:{' '}
                        <strong style={{ color: entFiltro - saiFiltro >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                          {fmt.currency(entFiltro - saiFiltro)}
                        </strong>
                      </span>
                      {contaAtivaObj && (
                        <span>
                          Saldo Atual ({contaAtivaObj.nome}):{' '}
                          <strong style={{ color: contaAtivaObj.saldoAtual >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                            {fmt.currency(contaAtivaObj.saldoAtual)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: '1 1 200px' }}>
                      <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }} />
                      <input
                        className="form-control"
                        style={{ paddingLeft: 30, fontSize: 13 }}
                        placeholder="Buscar descrição, categoria ou banco..."
                        value={buscaLanc}
                        onChange={(e) => setBuscaLanc(e.target.value)}
                      />
                    </div>
                    <select className="form-control" style={{ width: 'auto', fontSize: 13 }} value={filtroConta} onChange={(e) => setFiltroConta(e.target.value)}>
                      <option value="">Todas as contas / cartões</option>
                      {contasFiltroOpts.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select className="form-control" style={{ width: 'auto', fontSize: 13 }} value={filtroTipoLanc} onChange={(e) => setFiltroTipoLanc(e.target.value as any)}>
                      <option value="todos">Todos os tipos</option>
                      <option value="receita">Entradas</option>
                      <option value="despesa">Saídas</option>
                      <option value="transferencia">Transferências</option>
                    </select>
                    <select className="form-control" style={{ width: 'auto', fontSize: 13 }} value={filtroStatusLanc} onChange={(e) => setFiltroStatusLanc(e.target.value as any)}>
                      <option value="todos">Todos os status</option>
                      <option value="pago">Pago (Realizado)</option>
                      <option value="pendente">Pendente</option>
                    </select>
                    {(filtroConta || filtroTipoLanc !== 'todos' || filtroStatusLanc !== 'todos' || buscaLanc) && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '6px 10px' }}
                        onClick={() => {
                          setFiltroConta('');
                          setFiltroTipoLanc('todos');
                          setFiltroStatusLanc('todos');
                          setBuscaLanc('');
                        }}
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>

                {lancamentosFiltrados.length === 0 ? (
                  <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                    {lancamentos.length === 0
                      ? `Nenhum lançamento pessoal em ${mes}. Mande um áudio ou mensagem no WhatsApp ou clique em Novo Lançamento!`
                      : 'Nenhum lançamento encontrado com os filtros selecionados.'}
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Data</th>
                          <th>Descrição</th>
                          <th>Categoria</th>
                          <th>Pagamento</th>
                          <th>Origem</th>
                          <th>Valor</th>
                          {mostrarSaldoLinha && <th>Saldo Conta</th>}
                          <th style={{ textAlign: 'right' }}>Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lancamentosFiltrados.map((l) => {
                          const saldoLinha = saldoMapa ? saldoMapa.get(l.id) : null;
                          return (
                      <tr key={l.id}>
                        <td style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', whiteSpace: 'nowrap' }}>{l.data}</td>
                        <td>
                          <div style={{ fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontSize: 13.5 }}>{l.descricao}</div>
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 2 }}>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 800,
                                background: l.status === 'pago' ? 'var(--dk-bg-dcfce7, #dcfce7)' : 'var(--dk-bg-fef3c7, #fef3c7)',
                                color: l.status === 'pago' ? 'var(--dk-tx-166534, #166534)' : 'var(--dk-tx-92400e, #92400e)',
                                padding: '1px 7px',
                                borderRadius: 99,
                              }}
                            >
                              {l.status === 'pago' ? 'Pago' : 'Pendente'}
                            </span>
                            {l.dedutivelIrpf && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', color: 'var(--dk-tx-15803d, #15803d)', padding: '1px 7px', borderRadius: 99 }}>
                                Dedutível IRPF
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>{l.categoria}</td>
                        <td style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                          {l.formaPagamento}
                          {l.contaOuCartao && (
                            <span
                              style={{
                                display: 'inline-block',
                                marginLeft: 6,
                                fontSize: 11,
                                fontWeight: 700,
                                background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                                border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                                color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                                padding: '1px 7px',
                                borderRadius: 99,
                              }}
                            >
                              {l.contaOuCartao}
                            </span>
                          )}
                        </td>
                        <td>
                          {(() => {
                            const orig = String(l.origem || '');
                            const labelOrig =
                              orig === 'whatsapp'
                                ? 'WhatsApp'
                                : orig === 'boleto_whatsapp'
                                ? 'Boleto WA'
                                : orig.startsWith('transferencia')
                                ? 'Transferência'
                                : orig.startsWith('divida:')
                                ? 'Dívida'
                                : orig === 'extrato'
                                ? 'Extrato'
                                : 'Painel Web';
                            const corOrig =
                              orig.includes('whatsapp')
                                ? '#15803d'
                                : orig.startsWith('divida:')
                                ? '#b45309'
                                : orig.startsWith('transferencia')
                                ? '#0f766e'
                                : '#1d4ed8';
                            return <span style={{ fontSize: 11.5, fontWeight: 700, color: corOrig }}>{labelOrig}</span>;
                          })()}
                        </td>
                        <td style={{ fontWeight: 800, color: l.tipo === 'receita' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', whiteSpace: 'nowrap' }}>
                          {l.tipo === 'receita' ? '+' : '-'} {fmt.currency(l.valor)}
                        </td>
                        {mostrarSaldoLinha && (
                          <td style={{ fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap', color: saldoLinha === null || saldoLinha === undefined ? '#94a3b8' : saldoLinha >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                            {saldoLinha === null || saldoLinha === undefined ? 'Pendente' : fmt.currency(saldoLinha)}
                          </td>
                        )}
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {l.temComprovante && (
                              <a
                                href={`/api/financas-pessoais/comprovante?id=${encodeURIComponent(l.id)}`}
                                className="btn btn-secondary"
                                title={l.comprovanteNome || 'Baixar documento fiscal'}
                                style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--dk-tx-1d4ed8, #1d4ed8)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
                              >
                                <Download size={12} />
                              </a>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary"
                              title="Editar lançamento"
                              style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}
                              onClick={() => abrirModalEditar(l)}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '4px 8px', color: l.status === 'pago' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)' }}
                              onClick={() => handleAlternarStatus(l)}
                            >
                              {l.status === 'pago' ? <CheckCircle2 size={12} /> : <Clock size={12} />}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                              onClick={() => handleExcluir(l)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })()}
        </>
      ) : aba === 'obras' ? (
        <FinancasPessoaisObrasTab
          contasBancarias={premiumData?.contasBancarias || []}
          onAtualizado={() => {
            carregar(mes);
            recarregarPremium();
            recarregarWealth();
          }}
        />
      ) : aba === 'logistica' ? (
        <FinancasPessoaisLogisticaTab />
      ) : aba === 'agro' ? (
        <FinancasPessoaisAgroTab />
      ) : aba === 'clinica' ? (
        <FinancasPessoaisClinicaTab />
      ) : aba === 'premium' ? (
        <FinancasPessoaisPremiumTab
          premium={premiumData}
          onAtualizado={() => {
            carregar(mes);
            recarregarWealth();
            recarregarPremium();
          }}
        />
      ) : aba === 'cartoes' ? (
        <CartoesDividasTab
          wealth={wealthData}
          onAtualizado={() => {
            carregar(mes);
            recarregarWealth();
          }}
        />
      ) : aba === 'investimentos' ? (
        <InvestimentosWealthTab wealth={wealthData} onAtualizado={recarregarWealth} />
      ) : aba === 'planejamento' ? (
        <Planejamento360Tab mes={mes} />
      ) : aba === 'superpoderes' ? (
        <SuperpoderesSegurancaTab mes={mes} />
      ) : aba === 'relatorios' ? (
        <>
          <FinancasPessoaisConciergeCard
            onAtualizarPainel={() => {
              carregar(mes);
              recarregarPremium();
            }}
          />
          <RelatoriosConsultorIaTab wealth={wealthData} mes={mes} />
        </>
      ) : aba === 'assessor' ? (
        <FinancasPessoaisAssessorTab />
      ) : aba === 'perfil' ? (
        <FinancasPessoaisPerfilTab
          onAtualizado={() => {
            carregar(mes);
            recarregarWealth();
          }}
        />
      ) : aba === 'indique' ? (
        <FinancasPessoaisIndiqueTab />
      ) : aba === 'startup' && isConsultor ? (
        <FinancasPessoaisStartupTab />
      ) : (
        /* Pasta Dedutíveis IRPF */
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                Pasta de Despesas Dedutíveis para o IRPF ({mes.slice(0, 4)})
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                Todo recibo, nota ou PDF de <strong>Saúde, Educação ou Previdência</strong> enviado pelo WhatsApp ou anexado aqui fica guardado com o documento fiscal pronto para baixar na declaração do IRPF.
              </p>
            </div>
            <button
              type="button"
              className="btn"
              onClick={handleExportarIrpfExcel}
              style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={14} /> Exportar Excel para o IRPF
            </button>
          </div>

          {dedutiveisIrpf.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
              Nenhum gasto dedutível registrado em {mes.slice(0, 4)} ainda. Envie um PDF ou foto de recibo médico/escolar no WhatsApp ou lance acima.
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Categoria</th>
                    <th>Descrição</th>
                    <th>Pagamento</th>
                    <th>Documento Fiscal</th>
                    <th style={{ textAlign: 'right' }}>Valor Dedutível</th>
                  </tr>
                </thead>
                <tbody>
                  {dedutiveisIrpf.map((d) => (
                    <tr key={d.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{d.data}</td>
                      <td><strong>{d.categoria}</strong></td>
                      <td>{d.descricao}</td>
                      <td>{d.formaPagamento}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {d.temComprovante ? (
                            <>
                              <a
                                href={`/api/financas-pessoais/comprovante?id=${encodeURIComponent(d.id)}`}
                                className="btn"
                                title={d.comprovanteNome || 'Baixar documento fiscal'}
                                style={{
                                  background: '#1d4ed8',
                                  color: '#fff',
                                  border: 'none',
                                  borderRadius: 8,
                                  fontSize: 12,
                                  fontWeight: 700,
                                  padding: '5px 10px',
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                }}
                              >
                                <Download size={13} /> Baixar PDF / Doc
                              </a>
                              <label
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                                  cursor: 'pointer',
                                  padding: '4px 8px',
                                  borderRadius: 6,
                                  border: '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                                }}
                              >
                                {enviandoDocId === d.id ? 'Salvando...' : 'Trocar'}
                                <input
                                  type="file"
                                  accept=".pdf,image/*"
                                  style={{ display: 'none' }}
                                  disabled={enviandoDocId === d.id}
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleAnexarDocumentoIrpf(d.id, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            </>
                          ) : (
                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 12,
                                fontWeight: 700,
                                color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                                background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                                border: '1px dashed var(--text-muted, #6e6c66)',
                                borderRadius: 8,
                                padding: '5px 10px',
                                cursor: 'pointer',
                              }}
                            >
                              <Upload size={13} /> {enviandoDocId === d.id ? 'Salvando...' : 'Anexar PDF / Foto'}
                              <input
                                type="file"
                                accept=".pdf,image/*"
                                style={{ display: 'none' }}
                                disabled={enviandoDocId === d.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) handleAnexarDocumentoIrpf(d.id, file);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', whiteSpace: 'nowrap' }}>{fmt.currency(d.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Pagamento Pix Sicoob */}
      {modalPix && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20, 20, 19, 0.44)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => setModalPix(false)}
        >
          <div
            className="fp-modal-card"
            style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 16, borderTop: '4px solid var(--accent, #600000)', width: '100%', maxWidth: 460, maxHeight: '92vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--dk-bd-e6e4de, #e6e4de)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)' }}>Assinar via Pix (Sicoob)</h3>
                <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Liberação automática segundos após o pagamento</div>
              </div>
              <button type="button" onClick={() => setModalPix(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    setPixPlano('mensal');
                    setPixCobranca(null);
                    setCartaoPedido(null);
                  }}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    border: `2px solid ${pixPlano === 'mensal' ? 'var(--accent, #600000)' : '#e6e4de'}`,
                    background: pixPlano === 'mensal' ? 'rgba(96, 0, 0, 0.05)' : 'var(--dk-bg-ffffff, #fff)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: mensalComCupom ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                    {mensalComCupom ? `Plano Mensal · Cupom ${assinaturaPf?.cupomCodigo || ''}` : 'Plano Mensal'}
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginTop: 2 }}>
                    {mensalComCupom && (
                      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--dk-tx-6e6c66, #6e6c66)', textDecoration: 'line-through', marginRight: 6 }}>R$ 39,90</span>
                    )}
                    {brl(valorMensalPf)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>30 dias de acesso</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPixPlano('anual');
                    setPixCobranca(null);
                    setCartaoPedido(null);
                  }}
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    border: `2px solid ${pixPlano === 'anual' ? 'var(--accent, #600000)' : '#e6e4de'}`,
                    background: pixPlano === 'anual' ? 'rgba(96, 0, 0, 0.05)' : 'var(--dk-bg-ffffff, #fff)',
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)' }}>
                    {assinaturaPf?.cupomCodigo && valorAnualPf < 358.8 ? `Plano Anual · Cupom ${assinaturaPf.cupomCodigo}` : 'Plano Anual · 25% OFF'}
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginTop: 2 }}>
                    {brl(valorAnualPf)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                    {brl(valorAnualPf / 12)}/mês · 365 dias
                  </div>
                </button>
              </div>

              {!pixCobranca ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button
                    type="button"
                    disabled={gerandoPix}
                    onClick={() => handleGerarPixSicoob(pixPlano)}
                    className="btn"
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      background: 'var(--accent, #600000)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 10,
                      fontWeight: 700,
                      fontSize: 14.5,
                      cursor: 'pointer',
                    }}
                  >
                    {gerandoPix
                      ? 'Gerando QR Code Pix no Sicoob...'
                      : `Pagar via Pix Sicoob (${brl(pixPlano === 'anual' ? valorAnualPf : valorMensalPf)})`}
                  </button>

                  <button
                    type="button"
                    disabled={gerandoCartao}
                    onClick={() => handlePagarCartaoInfinitePay(pixPlano)}
                    className="btn"
                    style={{
                      width: '100%',
                      padding: '12px 16px',
                      background: 'var(--text-primary, #141413)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: 10,
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                    }}
                  >
                    <CreditCard size={16} />
                    {gerandoCartao
                      ? 'Abrindo Checkout InfinitePay...'
                      : pixPlano === 'anual'
                      ? 'Pagar no Cartão (InfinitePay · até 12x)'
                      : 'Pagar no Cartão de Crédito (InfinitePay)'}
                  </button>

                  {cartaoPedido && (
                    <div
                      style={{
                        background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                        border: '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                        borderRadius: 10,
                        padding: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', fontWeight: 600 }}>
                        Checkout InfinitePay gerado! Finalize o pagamento na aba aberta e clique abaixo para confirmar na hora:
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <a
                          href={cartaoPedido.checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary"
                          style={{ fontSize: 12.5, fontWeight: 700, textDecoration: 'none' }}
                        >
                          Abrir Checkout
                        </a>
                        <button
                          type="button"
                          disabled={verificandoCartao}
                          onClick={() => handleVerificarCartaoInfinitePay(cartaoPedido.orderNsu)}
                          className="btn"
                          style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
                        >
                          {verificandoCartao ? 'Verificando...' : 'Já paguei — Verificar agora'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                  <img
                    src={pixCobranca.qrCodeUrl}
                    alt="QR Code Pix Sicoob"
                    style={{ width: 210, height: 210, borderRadius: 12, border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', background: 'var(--dk-bg-ffffff, #fff)', padding: 6 }}
                  />
                  <div style={{ width: '100%' }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-4a4945, #4a4945)', display: 'block', marginBottom: 4 }}>
                      Pix Copia e Cola
                    </label>
                    <textarea
                      readOnly
                      rows={3}
                      value={pixCobranca.brcode}
                      style={{ width: '100%', fontSize: 11.5, padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d3d0c8, #d3d0c8)', background: 'var(--dk-bg-f6f5f2, #f6f5f2)', boxSizing: 'border-box', fontFamily: 'monospace' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ flex: 1, fontWeight: 700, borderRadius: 10 }}
                      onClick={() => {
                        navigator.clipboard.writeText(pixCobranca.brcode);
                        toast.success('Código Pix copiado!');
                      }}
                    >
                      Copiar Código Pix
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={verificandoPix}
                      onClick={() => handleVerificarPixSicoob(false)}
                      style={{ flex: 1, background: '#15803d', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}
                    >
                      {verificandoPix ? 'Verificando...' : 'Já paguei'}
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', textAlign: 'center' }}>
                    Aguardando confirmação automática do Sicoob... (também enviamos o código no seu WhatsApp)
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Conciliação Inteligente de Extrato com IA */}
      {previewExtrato && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20, 20, 19, 0.44)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => !confirmandoExtrato && setPreviewExtrato(null)}
        >
          <div
            className="fp-modal-card"
            style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 18, width: '100%', maxWidth: 1020, maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '16px 22px', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Brain size={19} color="var(--accent, #600000)" /> Conciliação Inteligente de Extrato ({previewExtrato.nomeArquivo})
                </h3>
                <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                  A IA comparou com o que você já lançou, aprendeu com o seu histórico e sugeriu a categoria e destino de cada item. Revise e confirme:
                </p>
              </div>
              <button type="button" disabled={confirmandoExtrato} onClick={() => setPreviewExtrato(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {/* Painel de Conta Destino & Saldos (Estilo Consultoria) */}
            {(() => {
              const contasModal = premiumData?.contasBancarias || [];
              const contaAtualObj = contasModal.find(
                (c) => c.nome.toLowerCase() === contaDestinoExtrato.trim().toLowerCase()
              );
              const saldoContaAtual = contaAtualObj ? Number(contaAtualObj.saldoAtual || 0) : 0;
              const resumoConc = calcularResumoConciliacaoBancaria({
                saldoAtualConta: saldoContaAtual,
                itens: previewExtrato.itens,
              });
              return (
                <div style={{ padding: '12px 22px', background: 'var(--dk-bg-f8fafc, #f8fafc)', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 280px' }}>
                      <label style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--dk-tx-0f172a, #0f172a)', whiteSpace: 'nowrap' }}>
                        🏦 Conta Destino (Portador):
                      </label>
                      <select
                        className="form-control"
                        style={{ fontSize: 13, fontWeight: 700, minWidth: 190 }}
                        value={contaDestinoExtrato}
                        onChange={(e) => setContaDestinoExtrato(e.target.value)}
                      >
                        <option value="">Sem conta vinculada (geral)</option>
                        {contasModal.map((cb) => (
                          <option key={cb.id} value={cb.nome}>
                            {cb.nome} (Saldo: {fmt.currency(cb.saldoAtual)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 120px), 1fr))', gap: 8, flex: '1 1 240px', minWidth: 0 }}>
                      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', borderRadius: 10, padding: '6px 10px' }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--dk-tx-64748b, #64748b)' }}>Saldo Atual Conta</div>
                        <div style={{ fontSize: 14, fontWeight: 900, color: saldoContaAtual >= 0 ? 'var(--dk-tx-0f172a, #0f172a)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                          {contaAtualObj ? fmt.currency(saldoContaAtual) : '—'}
                        </div>
                      </div>
                      <div style={{ background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)', borderRadius: 10, padding: '6px 10px' }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--dk-tx-166534, #166534)' }}>+ Créditos Extrato</div>
                        <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)' }}>+{fmt.currency(resumoConc.totalCreditos)}</div>
                      </div>
                      <div style={{ background: 'var(--dk-bg-fef2f2, #fef2f2)', border: '1px solid var(--dk-bd-fecaca, #fecaca)', borderRadius: 10, padding: '6px 10px' }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--dk-tx-991b1b, #991b1b)' }}>- Débitos Extrato</div>
                        <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>-{fmt.currency(resumoConc.totalDebitos)}</div>
                      </div>
                      <div style={{ background: 'var(--dk-bg-eff6ff, #eff6ff)', border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)', borderRadius: 10, padding: '6px 10px' }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>Saldo Projetado</div>
                        <div style={{ fontSize: 14, fontWeight: 900, color: resumoConc.saldoProjetado >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                          {contaAtualObj ? fmt.currency(resumoConc.saldoProjetado) : fmt.currency(resumoConc.resultadoLiquido)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Resumo em Badges */}
            <div style={{ padding: '10px 22px', background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--border, var(--dk-bg-e6e4de, #e6e4de))', color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                  Total lido: {previewExtrato.resumo.totalLidas}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--dk-bg-dcfce7, #dcfce7)', color: 'var(--dk-tx-166534, #166534)' }}>
                  Novos / Baixas: {previewExtrato.resumo.novos}
                </span>
                {Number(previewExtrato.resumo.baixarPendentes || 0) > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--dk-bg-dbeafe, #dbeafe)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>
                    Baixas de Contas a Pagar: {previewExtrato.resumo.baixarPendentes}
                  </span>
                )}
                <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
                  Já lançados (ignorados): {previewExtrato.resumo.jaLancados}
                </span>
                {previewExtrato.resumo.classificadosPorHistorico > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--dk-bg-f3e8ff, #f3e8ff)', color: 'var(--dk-tx-6b21a8, #6b21a8)' }}>
                    Pelo seu histórico: {previewExtrato.resumo.classificadosPorHistorico}
                  </span>
                )}
                {previewExtrato.resumo.classificadosPorIa > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--dk-bg-dbeafe, #dbeafe)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>
                    Classificados pela IA: {previewExtrato.resumo.classificadosPorIa}
                  </span>
                )}
                {previewExtrato.resumo.rendimentosDetectados > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'var(--dk-bg-ecfdf5, #ecfdf5)', color: 'var(--dk-tx-047857, #047857)' }}>
                    Rendimentos detectados: {previewExtrato.resumo.rendimentosDetectados}
                  </span>
                )}
              </div>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', cursor: 'pointer' }}>
                <input type="checkbox" checked={mostrarJaLancados} onChange={(e) => setMostrarJaLancados(e.target.checked)} />
                Mostrar já lançados
              </label>
            </div>

            {/* Tabela Revisável */}
            <div style={{ overflow: 'auto', flex: 1, padding: '0 14px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', textAlign: 'left', color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', fontSize: 12 }}>
                    <th style={{ padding: '10px 6px' }}>Lançar</th>
                    <th style={{ padding: '10px 6px' }}>Data</th>
                    <th style={{ padding: '10px 6px' }}>Descrição & Inteligência</th>
                    <th style={{ padding: '10px 6px' }}>Destino</th>
                    <th style={{ padding: '10px 6px' }}>Categoria</th>
                    <th style={{ padding: '10px 6px' }}>IRPF</th>
                    <th style={{ padding: '10px 6px', textAlign: 'right' }}>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {previewExtrato.itens
                    .filter((it) => mostrarJaLancados || !it.jaLancado)
                    .map((it) => (
                      <tr
                        key={it.idx}
                        style={{
                          borderBottom: '1px solid var(--bg-secondary, var(--dk-bd-efede8, #efede8))',
                          background: it.jaLancado && !it.selecionado ? 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))' : 'var(--dk-bg-ffffff, #fff)',
                          opacity: it.jaLancado && !it.selecionado ? 0.65 : 1,
                        }}
                      >
                        <td style={{ padding: '8px 6px' }}>
                          <input
                            type="checkbox"
                            checked={it.selecionado}
                            onChange={(e) => atualizarItemPreview(it.idx, { selecionado: e.target.checked })}
                          />
                        </td>
                        <td style={{ padding: '8px 6px', whiteSpace: 'nowrap', color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>{it.data}</td>
                        <td style={{ padding: '8px 6px', minWidth: 220 }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{it.descricao}</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center', marginTop: 3 }}>
                            {it.jaLancado && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: 'var(--border, var(--dk-bg-e6e4de, #e6e4de))', color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', padding: '1px 7px', borderRadius: 99 }}>
                                Já lançado
                              </span>
                            )}
                            {it.acaoConciliacao === 'baixar_pendente' && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: 'var(--dk-bg-dbeafe, #dbeafe)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)', padding: '1px 7px', borderRadius: 99 }}>
                                Baixar Pendente
                              </span>
                            )}
                            {it.categoria === 'Transferência entre Contas' && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: 'var(--dk-bg-ccfbf1, #ccfbf1)', color: 'var(--dk-tx-0f766e, #0f766e)', padding: '1px 7px', borderRadius: 99 }}>
                                Transferência
                              </span>
                            )}
                            {it.origemClassificacao === 'historico' && it.acaoConciliacao !== 'baixar_pendente' && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: 'var(--dk-bg-f3e8ff, #f3e8ff)', color: 'var(--dk-tx-6b21a8, #6b21a8)', padding: '1px 7px', borderRadius: 99 }}>
                                Histórico
                              </span>
                            )}
                            {it.origemClassificacao === 'ia' && (
                              <span style={{ fontSize: 10.5, fontWeight: 800, background: 'var(--dk-bg-dbeafe, #dbeafe)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)', padding: '1px 7px', borderRadius: 99 }}>
                                IA
                              </span>
                            )}
                            <span style={{ fontSize: 11, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{it.motivoClassificacao}</span>
                          </div>
                        </td>
                        <td style={{ padding: '8px 6px' }}>
                          {it.tipo === 'receita' ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <select
                                className="form-control"
                                style={{ fontSize: 12, padding: '4px 6px', minWidth: 140 }}
                                value={it.destino}
                                onChange={(e) => {
                                  const ehRend = e.target.value === 'rendimento_investimento';
                                  const primeiroInv = (wealthData?.patrimonio || []).find((p) => p.classe !== 'day_trade')?.id || '';
                                  atualizarItemPreview(it.idx, {
                                    destino: ehRend ? 'rendimento_investimento' : 'lancamento',
                                    categoria: ehRend ? 'Investimentos' : it.categoria,
                                    patrimonioId: ehRend ? it.patrimonioId || primeiroInv : '',
                                  });
                                }}
                              >
                                <option value="lancamento">Caixa Normal</option>
                                <option value="rendimento_investimento">Rendimento Invest.</option>
                              </select>
                              {it.destino === 'rendimento_investimento' && (
                                <select
                                  className="form-control"
                                  style={{ fontSize: 11.5, padding: '3px 6px', minWidth: 140, borderColor: 'var(--dk-bd-86efac, #86efac)' }}
                                  value={it.patrimonioId || ''}
                                  onChange={(e) => atualizarItemPreview(it.idx, { patrimonioId: e.target.value })}
                                >
                                  <option value="">Escolha o investimento...</option>
                                  {(wealthData?.patrimonio || [])
                                    .filter((p) => p.classe !== 'day_trade')
                                    .map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.nome}
                                      </option>
                                    ))}
                                </select>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Caixa Normal</span>
                          )}
                        </td>
                        <td style={{ padding: '8px 6px' }}>
                          <select
                            className="form-control"
                            style={{ fontSize: 12, padding: '4px 6px', minWidth: 140 }}
                            value={it.categoria}
                            onChange={(e) => atualizarItemPreview(it.idx, { categoria: e.target.value })}
                          >
                            {CATEGORIAS_EXTRATO.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td style={{ padding: '8px 6px', textAlign: 'center' }}>
                          {it.tipo === 'despesa' ? (
                            <input
                              type="checkbox"
                              title="Marcar como dedutível no IRPF"
                              checked={it.dedutivelIrpf}
                              onChange={(e) => atualizarItemPreview(it.idx, { dedutivelIrpf: e.target.checked })}
                            />
                          ) : (
                            <span style={{ color: 'var(--border-dark, #d3d0c8)' }}>—</span>
                          )}
                        </td>
                        <td style={{ padding: '8px 6px', textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 800, color: it.tipo === 'receita' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                          {it.tipo === 'receita' ? '+' : '-'} {fmt.currency(it.valor)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div style={{ padding: '14px 22px', borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))' }}>
              <div style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
                Selecionados para lançar:{' '}
                <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>{previewExtrato.itens.filter((i) => i.selecionado).length}</strong> de {previewExtrato.itens.length}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary" disabled={confirmandoExtrato} onClick={() => setPreviewExtrato(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={confirmandoExtrato || previewExtrato.itens.filter((i) => i.selecionado).length === 0}
                  onClick={handleConfirmarExtrato}
                  style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, padding: '8px 16px' }}
                >
                  {confirmandoExtrato
                    ? 'Lançando...'
                    : `Confirmar e Lançar (${previewExtrato.itens.filter((i) => i.selecionado).length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Novo Lançamento */}
      {modalNovo && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20, 20, 19, 0.44)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => setModalNovo(false)}
        >
          <div className="fp-modal-card" style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 16, width: '100%', maxWidth: 460, maxHeight: '92vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {editandoLancamentoId
                  ? 'Editar Lançamento Pessoal'
                  : tipo === 'transferencia'
                  ? '🔄 Transferência entre Contas'
                  : statusLancamento === 'pendente' && tipo === 'despesa'
                    ? 'Nova Conta a Pagar'
                    : 'Novo Lançamento Pessoal'}
              </h3>
              <button type="button" onClick={() => setModalNovo(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleSalvarLancamento} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: editandoLancamentoId ? '1fr 1fr' : '1fr 1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setTipo('despesa')}
                  style={{ padding: 10, borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', background: tipo === 'despesa' ? '#b91c1c' : 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', color: tipo === 'despesa' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}
                >
                  Despesa (Saída)
                </button>
                <button
                  type="button"
                  onClick={() => setTipo('receita')}
                  style={{ padding: 10, borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', background: tipo === 'receita' ? '#15803d' : 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', color: tipo === 'receita' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}
                >
                  Receita (Entrada)
                </button>
                {!editandoLancamentoId && (
                  <button
                    type="button"
                    onClick={() => {
                      setTipo('transferencia');
                      setStatusLancamento('pago');
                      setRepetirMeses(1);
                    }}
                    style={{ padding: 10, borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', background: tipo === 'transferencia' ? '#1d4ed8' : 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', color: tipo === 'transferencia' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}
                  >
                    🔄 Transferência
                  </button>
                )}
              </div>
              {tipo !== 'transferencia' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setStatusLancamento('pago')}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: statusLancamento === 'pago' ? '1.5px solid #15803d' : '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    background: statusLancamento === 'pago' ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : 'var(--dk-bg-ffffff, #fff)',
                    color: statusLancamento === 'pago' ? 'var(--dk-tx-166534, #166534)' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                  }}
                >
                  ✓ {tipo === 'receita' ? 'Já recebido' : 'Já pago'}
                </button>
                <button
                  type="button"
                  onClick={() => setStatusLancamento('pendente')}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: statusLancamento === 'pendente' ? '1.5px solid #d97706' : '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    background: statusLancamento === 'pendente' ? 'var(--dk-bg-fffbeb, #fffbeb)' : 'var(--dk-bg-ffffff, #fff)',
                    color: statusLancamento === 'pendente' ? 'var(--dk-tx-92400e, #92400e)' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                  }}
                >
                  ⏳ {tipo === 'receita' ? 'A receber (Pendente)' : 'A pagar (Pendente)'}
                </button>
              </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Valor (R$)</label>
                  <input className="form-control" required value={valor} onChange={(e) => setValor(e.target.value)} placeholder="85,00" />
                </div>
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                    {statusLancamento === 'pendente' ? 'Vencimento' : 'Data'}
                  </label>
                  <input
                    type="date"
                    className="form-control"
                    required
                    value={data}
                    onChange={(e) => {
                      const novaData = e.target.value;
                      setData(novaData);
                      const hojeIso = new Date().toISOString().slice(0, 10);
                      if (novaData > hojeIso) {
                        setStatusLancamento('pendente');
                      }
                    }}
                  />
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <button
                      type="button"
                      onClick={() => setData(dataComMesesAdd(0))}
                      style={{ fontSize: 11, padding: '2px 7px', borderRadius: 6, border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', background: 'var(--dk-bg-f8fafc, #f8fafc)', cursor: 'pointer', fontWeight: 600 }}
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setData(dataComMesesAdd(1, 10));
                        setStatusLancamento('pendente');
                      }}
                      style={{ fontSize: 11, padding: '2px 7px', borderRadius: 6, border: '1px solid var(--dk-bd-fde68a, #fde68a)', background: 'var(--dk-bg-fffbeb, #fffbeb)', color: 'var(--dk-tx-92400e, #92400e)', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Próximo mês
                    </button>
                  </div>
                </div>
              </div>
              {tipo === 'transferencia' ? (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Saiu da Conta</label>
                      <input
                        className="form-control"
                        list="lista-contas-transf-pf"
                        required
                        value={contaOrigem}
                        onChange={(e) => setContaOrigem(e.target.value)}
                        placeholder="Ex.: Conta Caixa"
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Entrou na Conta</label>
                      <input
                        className="form-control"
                        list="lista-contas-transf-pf"
                        required
                        value={contaDestino}
                        onChange={(e) => setContaDestino(e.target.value)}
                        placeholder="Ex.: Conta Sicredi"
                      />
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Observação (opcional)</label>
                    <input className="form-control" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Ajuste de caixa / reserva" />
                  </div>
                  <datalist id="lista-contas-transf-pf">
                    {(premiumData?.contasBancarias || []).map((c) => (
                      <option key={`cb-tr-${c.id}`} value={c.nome} />
                    ))}
                    <option value="Conta Cresol" />
                    <option value="Conta Sicredi" />
                    <option value="Conta Sicoob" />
                    <option value="Conta Caixa" />
                    <option value="Conta Nubank" />
                  </datalist>
                </>
              ) : (
              <>
              {!editandoLancamentoId && (
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Repetir / Parcelar nos próximos meses
                </label>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  {[1, 2, 3, 6, 12].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRepetirMeses(n)}
                      style={{
                        fontSize: 12,
                        padding: '4px 10px',
                        borderRadius: 8,
                        border: repetirMeses === n ? '1.5px solid var(--accent, #600000)' : '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                        background: repetirMeses === n ? 'var(--dk-bg-fef2f2, #fef2f2)' : 'var(--dk-bg-ffffff, #fff)',
                        color: repetirMeses === n ? 'var(--accent, var(--dk-tx-600000, #600000))' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {n === 1 ? 'Única' : `${n}x`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={48}
                    value={repetirMeses}
                    onChange={(e) => setRepetirMeses(Math.max(1, Math.min(48, Number(e.target.value) || 1)))}
                    className="form-control"
                    style={{ width: 68, padding: '4px 8px', fontSize: 12.5 }}
                    title="Quantidade de meses"
                  />
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                    {repetirMeses > 1 ? `Gera ${repetirMeses} parcelas (próximas como pendentes)` : 'Somente nesta data'}
                  </span>
                </div>
              </div>
              )}
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Descrição</label>
                <input className="form-control" required value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex.: Supermercado / Consulta médica" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Categoria</label>
                  <select className="form-control" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                    {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Pagamento</label>
                  <select className="form-control" value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)}>
                    <option value="PIX">PIX</option>
                    <option value="Boleto">Boleto</option>
                    <option value="Crediário">Crediário</option>
                    <option value="Cartão de Crédito">Cartão de Crédito</option>
                    <option value="Débito">Débito</option>
                    <option value="Dinheiro">Dinheiro</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Conta Corrente ou Cartão (opcional — ex.: Conta Cresol, Conta Sicredi, Cartão Bradesco)
                </label>
                <input
                  className="form-control"
                  list="lista-contas-cartoes-pf"
                  value={contaOuCartao}
                  onChange={(e) => setContaOuCartao(e.target.value)}
                  placeholder="Ex.: Conta Cresol, Conta Sicredi, Cartão Bradesco, Cartão Itaú"
                />
                <datalist id="lista-contas-cartoes-pf">
                  {(premiumData?.contasBancarias || []).map((c) => (
                    <option key={`cb-${c.id}`} value={c.nome} />
                  ))}
                  {(wealthData?.cartoes || []).map((ca) => (
                    <option key={`ca-${ca.id}`} value={ca.nome} />
                  ))}
                  <option value="Conta Cresol" />
                  <option value="Conta Sicredi" />
                  <option value="Conta Sicoob" />
                  <option value="Cartão Bradesco" />
                  <option value="Cartão Itaú" />
                  <option value="Cartão Nubank" />
                </datalist>
              </div>
              </>
              )}
              {tipo === 'despesa' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--dk-tx-166534, #166534)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={dedutivelIrpf || ['Saúde', 'Educação', 'Previdência'].includes(categoria)} onChange={(e) => setDedutivelIrpf(e.target.checked)} />
                  Guardar na Pasta de Dedutíveis do IRPF
                </label>
              )}
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>
                  Documento Fiscal / Recibo (PDF ou foto, opcional)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12.5,
                      fontWeight: 600,
                      padding: '7px 12px',
                      borderRadius: 8,
                      border: '1px dashed var(--text-muted, #6e6c66)',
                      background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                      cursor: 'pointer',
                    }}
                  >
                    <Upload size={14} /> {comprovanteNome ? 'Trocar arquivo' : 'Anexar PDF ou Imagem'}
                    <input
                      type="file"
                      accept=".pdf,image/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await lerArquivoComoDataUrl(file);
                          setComprovanteData(dataUrl);
                          setComprovanteNome(file.name);
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : 'Erro ao ler arquivo.');
                        }
                      }}
                    />
                  </label>
                  {comprovanteNome && (
                    <span style={{ fontSize: 12, color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                      {comprovanteNome}
                    </span>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalNovo(false)}>Cancelar</button>
                <button type="submit" className="btn" disabled={salvando} style={{ background: 'var(--accent, #600000)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>
                  {salvando ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Meta */}
      {modalMeta && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20, 20, 19, 0.44)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
          onClick={() => setModalMeta(false)}
        >
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 16, width: '100%', maxWidth: 400, overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Definir Meta Mensal</h3>
              <button type="button" onClick={() => setModalMeta(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleSalvarMeta} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Categoria</label>
                <select className="form-control" value={metaCategoria} onChange={(e) => setMetaCategoria(e.target.value)}>
                  {CATEGORIAS.filter((c) => !['Salário / Pró-labore', 'Renda Extra'].includes(c)).map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 4 }}>Limite Mensal (R$)</label>
                <input className="form-control" required value={metaLimite} onChange={(e) => setMetaLimite(e.target.value)} placeholder="1000" />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalMeta(false)}>Cancelar</button>
                <button type="submit" className="btn" style={{ background: 'var(--accent, #600000)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>
                  Salvar Meta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Open Finance Brasil (Pluggy — exclusivo consultores) */}
      {isConsultor && (
        <OpenFinanceModal
          aberto={modalOpenFinance}
          onFechar={() => setModalOpenFinance(false)}
          escopo="pf"
          onSincronizado={() => {
            carregar(mes);
            recarregarWealth();
          }}
        />
      )}
    </div>
  );
}
