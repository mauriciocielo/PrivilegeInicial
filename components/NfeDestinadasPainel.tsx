'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  Inbox, Search, RefreshCw, Download, Copy, Check, Filter, Calendar, Building2,
  AlertCircle, CheckCircle2, Clock, ShieldCheck, FileText, ArrowUpDown, ChevronRight, ChevronDown,
  ExternalLink, Eye, X, Layers, Play, Moon, Sun, Sparkles, KeyRound, Upload, Building,
  Calculator, Globe, UploadCloud, ArrowUpRight, ArrowDownLeft, Plus, SlidersHorizontal,
  Edit3, Lock, Settings, MoreHorizontal, CheckCircle, ArrowLeftRight, BarChart3, Truck,
  Activity, AlertTriangle, Wallet
} from 'lucide-react';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';
import { store } from '../lib/store';
import ComercialExportBar from './ComercialExportBar';
import type { GraficoMensalDados } from './NfeGraficoMensalArquivos';
import type { NotaParaImportarPagar } from './ImportarNotaPagarModal';
import { confirmAsync } from './ConfirmProvider';
import { lerJsonResposta } from '../lib/nfe/resposta-cliente';

// Modais e painéis pesados carregados sob demanda
const NfeCertificadoModal = dynamic(() => import('./NfeCertificadoModal'), { ssr: false });
const CertidaoFederalModal = dynamic(() => import('./CertidaoFederalModal'), { ssr: false });
const NfeDifalModal = dynamic(() => import('./NfeDifalModal'), { ssr: false });
const NfeIntegracaoModal = dynamic(() => import('./NfeIntegracaoModal'), { ssr: false });
const NfeImportarXmlModal = dynamic(() => import('./NfeImportarXmlModal'), { ssr: false });
const CadastrarCnpjModal = dynamic(() => import('./CadastrarCnpjModal'), { ssr: false });
const NfeGraficoMensalArquivos = dynamic(() => import('./NfeGraficoMensalArquivos'), { ssr: false });
const NfeMonitorLogsPainel = dynamic(() => import('./NfeMonitorLogsPainel'), { ssr: false });
const ImportarNotaPagarModal = dynamic(() => import('./ImportarNotaPagarModal'), { ssr: false });

interface EmpresaMonitor {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  certificado: 'escritorio' | 'propria' | 'ausente';
  procuracaoStatus: string | null;
  certValidoAte?: string | null;
  certTitular?: string | null;
  temCertProprio?: boolean;
  usarProcuracao?: boolean;
  monitor: {
    ativo: boolean;
    apenasNoturno?: boolean;
    ultimaConsultaEm: string | null;
    proximaConsultaEm: string | null;
    ultimoStatus: string | null;
    ultimaMensagem: string | null;
    ultNsu: string | null;
    maxNsu: string | null;
  } | null;
  totalNotas: number;
}

interface NfeDestinadaItem {
  id: string;
  chaveAcesso: string;
  numero: string | null;
  serie: string | null;
  dataEmissao: string;
  emitenteCnpj: string;
  emitenteNome: string;
  destinatarioCnpj?: string;
  destinatarioNome?: string;
  papel?: 'recebida' | 'emitida';
  valorNf: number;
  situacao: 'autorizada' | 'cancelada' | 'denegada' | string;
  situacaoManifestacao: string;
  possuiXml: boolean;
  tipoDocumento: string;
  dataManifestacao?: string | null;
  protocoloManifestacao?: string | null;
}

// Helpers de formatação
function formatCnpj(cnpj: string): string {
  if (!cnpj) return '';
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return cnpj;
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
}

function formatChave(chave: string): string {
  if (!chave) return '';
  return chave.replace(/(\d{4})/g, '$1 ').trim();
}

function formatData(dataStr?: string | null): string {
  if (!dataStr) return '—';
  try {
    const parte = dataStr.slice(0, 10);
    const [ano, mes, dia] = parte.split('-');
    if (ano && mes && dia) return `${dia}/${mes}/${ano}`;
    const d = new Date(dataStr);
    return isNaN(d.getTime()) ? dataStr : d.toLocaleDateString('pt-BR');
  } catch {
    return dataStr;
  }
}

function podeDarCiencia(nota: NfeDestinadaItem): boolean {
  if (nota.possuiXml) return false;
  const sit = (nota.situacaoManifestacao || '').toLowerCase();
  return !sit || sit === 'sem_manifestacao' || sit === 'desconhecida' || sit === 'nenhuma';
}

function labelManifestacao(sit?: string | null): { rotulo: string; classe: string } {
  const s = (sit || '').toLowerCase();
  if (s.includes('ciencia') || s.includes('ciência')) return { rotulo: 'Ciência Registrada', classe: 'badge-blue' };
  if (s.includes('confirma')) return { rotulo: 'Confirmada', classe: 'badge-green' };
  if (s.includes('desconhec')) return { rotulo: 'Desconhecida', classe: 'badge-red' };
  if (s.includes('nao_realizada') || s.includes('não realizada')) return { rotulo: 'Não Realizada', classe: 'badge-red' };
  return { rotulo: 'Sem Manifesto', classe: 'badge-amber' };
}

export default function NfeDestinadasPainel({ modoCliente = false }: { modoCliente?: boolean } = {}) {
  const [empresas, setEmpresas] = useState<EmpresaMonitor[]>([]);
  const [carregandoEmpresas, setCarregandoEmpresas] = useState(true);
  const [empresaIdSelecionada, setEmpresaIdSelecionada] = useState<string>('');
  const [notaParaPagar, setNotaParaPagar] = useState<NotaParaImportarPagar | null>(null);
  const [chavesLancadasPagar, setChavesLancadasPagar] = useState<Set<string>>(new Set());
  const [abaPrincipal, setAbaPrincipal] = useState<'recebidas' | 'emitidas' | 'todas' | 'grafico' | 'certificados' | 'carteira' | 'logs'>('recebidas');
  const [filtroStatusRapido, setFiltroStatusRapido] = useState<string>('todas');
  const [ehHorarioNoturno, setEhHorarioNoturno] = useState(false);

  // Estado do Gráfico Mensal de Arquivos do Cliente
  const [dadosGraficoMensal, setDadosGraficoMensal] = useState<GraficoMensalDados | null>(null);
  const [carregandoGrafico, setCarregandoGrafico] = useState(false);
  const [mostrarGraficoInline, setMostrarGraficoInline] = useState(false);

  // Filtros da aba de Controle de Certificados
  const [filtroCertificadoStatus, setFiltroCertificadoStatus] = useState<'todos' | 'validos' | 'vencendo' | 'vencidos' | 'procuracao' | 'sem_cert'>('todos');
  const [buscaCertificadoTexto, setBuscaCertificadoTexto] = useState('');
  const [ordemCertificado, setOrdemCertificado] = useState<'validade_asc' | 'validade_desc' | 'nome_asc' | 'cnpj_asc'>('validade_asc');

  // Filtros de busca de notas
  const [busca, setBusca] = useState('');
  const [mesFiltro, setMesFiltro] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [situacaoFiltro, setSituacaoFiltro] = useState('');
  const [apenasComXml, setApenasComXml] = useState(false);

  // Modais de suporte
  const [showDifalModal, setShowDifalModal] = useState(false);
  const [showIntegracaoModal, setShowIntegracaoModal] = useState(false);
  const [showImportarModal, setShowImportarModal] = useState(false);

  // Estado das Notas
  const [notas, setNotas] = useState<NfeDestinadaItem[]>([]);
  const [monitorAtual, setMonitorAtual] = useState<EmpresaMonitor['monitor']>(null);
  const [carregandoNotas, setCarregandoNotas] = useState(false);
  const [consultandoSefaz, setConsultandoSefaz] = useState(false);

  // Detalhe da Nota
  const [notaDetalhe, setNotaDetalhe] = useState<NfeDestinadaItem | null>(null);
  const [copiadoChave, setCopiadoChave] = useState(false);

  // Modais de Certificado e Situação Fiscal
  const [empresaCertificadoModal, setEmpresaCertificadoModal] = useState<EmpresaMonitor | null>(null);
  const [showCndModal, setShowCndModal] = useState(false);
  const [showCadastrarCnpjModal, setShowCadastrarCnpjModal] = useState(false);
  const [showTrocarEmpresaModal, setShowTrocarEmpresaModal] = useState(false);
  const [buscaModalEmpresa, setBuscaModalEmpresa] = useState('');
  const [showMenuFerramentasNfe, setShowMenuFerramentasNfe] = useState(false);
  const menuFerramentasNfeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fechar = (e: MouseEvent) => {
      if (menuFerramentasNfeRef.current && !menuFerramentasNfeRef.current.contains(e.target as Node)) {
        setShowMenuFerramentasNfe(false);
      }
    };
    document.addEventListener('mousedown', fechar);
    return () => document.removeEventListener('mousedown', fechar);
  }, []);

  // Filtro de Empresas
  const [filtroEmpresaTexto, setFiltroEmpresaTexto] = useState('');
  const inicializadoRef = useRef(false);

  // Seleção Múltipla & Ações em Lote
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [manifestando, setManifestando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [importandoLotePagar, setImportandoLotePagar] = useState(false);
  const [progressoLotePagar, setProgressoLotePagar] = useState('');
  const [formatoExportacao, setFormatoExportacao] = useState<'ambos' | 'pdf' | 'xml' | 'pdf_unico'>('ambos');

  // Consulta de Horário Noturno e leitura de ?aba=certificados na URL
  useEffect(() => {
    const hora = new Date().getHours();
    setEhHorarioNoturno(hora >= 22 || hora < 5);
    if (typeof window !== 'undefined') {
      const abaUrl = new URLSearchParams(window.location.search).get('aba');
      if (abaUrl === 'certificados' || abaUrl === 'recebidas' || abaUrl === 'emitidas' || abaUrl === 'todas' || abaUrl === 'grafico' || abaUrl === 'carteira' || abaUrl === 'logs') {
        setAbaPrincipal(abaUrl);
      }
    }
  }, []);

  // Identifica notas já lançadas no Contas a Pagar desta empresa (evita duplicidade visual)
  const atualizarChavesLancadas = useCallback((empId: string) => {
    if (!empId) {
      setChavesLancadasPagar(new Set());
      return;
    }
    const lancs = store.getLancamentos(empId).filter(l => l.tipo === 'despesa' && l.observacao);
    const set = new Set<string>();
    for (const l of lancs) {
      const m = String(l.observacao || '').match(/Chave:\s*([0-9A-Za-z]+)/i);
      if (m?.[1]) set.add(m[1]);
    }
    setChavesLancadasPagar(set);
  }, []);

  useEffect(() => {
    atualizarChavesLancadas(empresaIdSelecionada);
  }, [empresaIdSelecionada, atualizarChavesLancadas]);

  // Carrega Empresas do Monitor
  const carregarEmpresas = useCallback(async () => {
    try {
      setCarregandoEmpresas(true);
      const res = await fetch('/api/nfe/monitor');
      const data = await lerJsonResposta(res);
      if (res.ok && Array.isArray(data.empresas)) {
        setEmpresas(data.empresas);
        if (!inicializadoRef.current) {
          inicializadoRef.current = true;
          // No portal do cliente prioriza a empresa selecionada no menu; no consultor a última do monitor
          const salva = modoCliente
            ? (sessionStorage.getItem('cf_empresa_sel') || sessionStorage.getItem('cf_nfe_empresa_id'))
            : sessionStorage.getItem('cf_nfe_empresa_id');
          if (salva && data.empresas.some((e: EmpresaMonitor) => e.id === salva)) {
            setEmpresaIdSelecionada(salva);
          } else if (data.empresas.length > 0) {
            setEmpresaIdSelecionada(data.empresas[0].id);
          }
        }
      } else {
        toast.error(data.error || 'Não foi possível carregar a lista de empresas.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao conectar com o servidor para listar empresas.');
    } finally {
      setCarregandoEmpresas(false);
    }
  }, []);

  useEffect(() => {
    carregarEmpresas();
  }, [carregarEmpresas]);

  // Carrega Notas da Empresa Selecionada
  const carregarNotas = useCallback(async (id: string) => {
    if (!id) return;
    try {
      setCarregandoNotas(true);
      sessionStorage.setItem('cf_nfe_empresa_id', id);

      const params = new URLSearchParams({ empresaId: id });
      if (mesFiltro) params.set('mes', mesFiltro);
      if (dataInicio) params.set('de', dataInicio);
      if (dataFim) params.set('ate', dataFim);
      if (situacaoFiltro) params.set('situacao', situacaoFiltro);
      if (busca) params.set('busca', busca);

      const res = await fetch(`/api/nfe/destinadas?${params.toString()}`);
      const data = await lerJsonResposta(res);

      if (res.ok) {
        setNotas(data.notas || []);
        setMonitorAtual(data.monitor || null);
        setSelecionadas(new Set());
      } else {
        toast.error(data.error || 'Erro ao carregar as notas da empresa.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro ao buscar as notas destinadas.');
    } finally {
      setCarregandoNotas(false);
    }
  }, [mesFiltro, dataInicio, dataFim, situacaoFiltro, busca]);

  // Carrega Gráfico Mensal de Arquivos do Cliente
  const carregarGraficoMensal = useCallback(async (id: string) => {
    if (!id) return;
    try {
      setCarregandoGrafico(true);
      const res = await fetch(`/api/nfe/destinadas/grafico-mensal?empresaId=${id}`);
      const data = await lerJsonResposta(res);
      if (res.ok) {
        setDadosGraficoMensal(data);
      }
    } catch (err: any) {
      console.error('Erro ao carregar dados do gráfico mensal:', err);
    } finally {
      setCarregandoGrafico(false);
    }
  }, []);

  useEffect(() => {
    if (empresaIdSelecionada) {
      carregarNotas(empresaIdSelecionada);
      carregarGraficoMensal(empresaIdSelecionada);
    }
  }, [empresaIdSelecionada, carregarNotas, carregarGraficoMensal]);

  const empresaAtual = useMemo(() => {
    return empresas.find(e => e.id === empresaIdSelecionada) || null;
  }, [empresas, empresaIdSelecionada]);

  // Consulta Imediata na SEFAZ (NF-e Mercadorias) e SEFIN (NFS-e Serviços)
  const handleConsultarSefaz = async () => {
    if (!empresaIdSelecionada) return;
    try {
      setConsultandoSefaz(true);
      const [resSefaz] = await Promise.allSettled([
        fetch('/api/nfe/destinadas/consultar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ empresaId: empresaIdSelecionada }),
        }),
        fetch(`/api/nfse/emissores/${empresaIdSelecionada}/notas`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ meses: 3 }),
        }),
      ]);

      if (resSefaz.status === 'fulfilled') {
        const data = await lerJsonResposta(resSefaz.value);
        if (resSefaz.value.ok) {
          toast.success(data.mensagem || 'Consulta realizada com sucesso na SEFAZ e SEFIN!');
          await carregarNotas(empresaIdSelecionada);
          await carregarGraficoMensal(empresaIdSelecionada);
          await carregarEmpresas();
        } else {
          toast.error(data.error || 'Falha ao consultar a SEFAZ.');
        }
      } else {
        toast.error('Erro de conexão ao consultar o WebService.');
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Erro de conexão ao consultar os órgãos emissores.');
    } finally {
      setConsultandoSefaz(false);
    }
  };

  // Toggle do Monitor Automático
  const handleToggleMonitor = async (empId: string, novoAtivo: boolean) => {
    try {
      const res = await fetch('/api/nfe/monitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empresaId: empId, ativo: novoAtivo }),
      });
      const data = await lerJsonResposta(res);
      if (res.ok) {
        toast.success(novoAtivo ? 'Auto-monitoramento ativado!' : 'Auto-monitoramento pausado.');
        setEmpresas(prev => prev.map(e => e.id === empId ? { ...e, monitor: { ...(e.monitor || {} as any), ativo: novoAtivo } } : e));
        if (empresaIdSelecionada === empId) {
          setMonitorAtual(prev => prev ? { ...prev, ativo: novoAtivo } : null);
        }
      } else {
        toast.error(data.error || 'Erro ao alterar configuração do monitor.');
      }
    } catch {
      toast.error('Erro ao conectar ao servidor.');
    }
  };

  // Toggle Consulta Noturna
  const handleToggleNoturno = async (empId: string, apenasNoturno: boolean) => {
    try {
      const res = await fetch('/api/nfe/monitor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empresaId: empId, apenasNoturno }),
      });
      const data = await lerJsonResposta(res);
      if (res.ok) {
        toast.success(apenasNoturno ? 'Consulta configurada para Janela Noturna (22h - 05h).' : 'Consulta configurada para 24 horas contínuas.');
        setEmpresas(prev => prev.map(e => e.id === empId ? { ...e, monitor: { ...(e.monitor || {} as any), apenasNoturno } } : e));
        if (empresaIdSelecionada === empId) {
          setMonitorAtual(prev => prev ? { ...prev, apenasNoturno } : null);
        }
      } else {
        toast.error(data.error || 'Erro ao salvar configuração.');
      }
    } catch {
      toast.error('Erro ao conectar ao servidor.');
    }
  };

  // Sincronizar Ponteiro de NSU com a SEFAZ
  const handleSincronizarNsu = async (empId: string) => {
    try {
      const res = await fetch('/api/nfe/destinadas/sincronizar-nsu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empresaId: empId }),
      });
      const data = await lerJsonResposta(res);
      if (res.ok) {
        toast.success(data.mensagem || 'Ponteiro de NSU sincronizado com a SEFAZ!');
        await carregarEmpresas();
      } else {
        toast.error(data.error || 'Erro ao sincronizar NSU.');
      }
    } catch {
      toast.error('Erro de conexão ao sincronizar NSU.');
    }
  };

  // Manifestação do Destinatário
  const manifestarNota = async (chaveAcesso: string, tipoEvento: '210210' | '210200' | '210220' | '210240', justificativa?: string) => {
    if (!empresaIdSelecionada) return;
    try {
      setManifestando(true);
      const res = await fetch('/api/nfe/destinadas/manifestar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ empresaId: empresaIdSelecionada, chaveAcesso, tipoEvento, justificativa }),
      });
      const data = await lerJsonResposta(res);
      if (res.ok) {
        toast.success(data.mensagem || 'Manifestação registrada na SEFAZ com sucesso!');
        await carregarNotas(empresaIdSelecionada);
      } else {
        toast.error(data.error || 'Erro ao registrar manifestação na SEFAZ.');
      }
    } catch {
      toast.error('Erro de conexão ao enviar manifestação.');
    } finally {
      setManifestando(false);
    }
  };

  // Ciência em Lote
  const handleDarCiencia = async (ids: string[]) => {
    if (ids.length === 0 || !empresaIdSelecionada) return;
    const ok = await confirmAsync(
      `Deseja registrar Ciência da Operação para ${ids.length} nota(s) na SEFAZ? O XML completo será disponibilizado nas próximas consultas.`,
      { title: 'Registrar Ciência da Operação', confirmText: 'Sim, registrar ciência' }
    );
    if (!ok) return;

    try {
      setManifestando(true);
      let sucesso = 0;
      let falha = 0;
      for (const id of ids) {
        const n = notas.find(item => item.id === id);
        if (!n) continue;
        const res = await fetch('/api/nfe/destinadas/manifestar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ empresaId: empresaIdSelecionada, chaveAcesso: n.chaveAcesso, tipoEvento: '210210' }),
        });
        if (res.ok) sucesso++;
        else falha++;
      }
      toast.success(`${sucesso} nota(s) manifestada(s) com sucesso.`);
      if (falha > 0) toast.warning(`${falha} nota(s) falharam na manifestação.`);
      await carregarNotas(empresaIdSelecionada);
    } catch {
      toast.error('Erro ao processar lote de manifestação.');
    } finally {
      setManifestando(false);
    }
  };

  // Copiar Chave
  const handleCopiarChave = (chave: string) => {
    navigator.clipboard.writeText(chave);
    setCopiadoChave(true);
    toast.success('Chave de acesso copiada!');
    setTimeout(() => setCopiadoChave(false), 2000);
  };

  // Baixar XML individual
  const handleBaixarXml = (id: string, numero: string | null) => {
    const link = document.createElement('a');
    link.href = `/api/nfe/destinadas/${id}/xml`;
    link.download = `NFe_${numero || id}.xml`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Abrir PDF / DANFE
  const handleAbrirPdf = (id: string) => {
    window.open(`/api/nfe/destinadas/${id}/pdf`, '_blank');
  };

  // Exportar Lote / Filtro
  const handleExportar = async (ids: string[] | null) => {
    if (!empresaIdSelecionada) return;
    try {
      setExportando(true);
      const res = await fetch('/api/nfe/destinadas/exportar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ids
          ? { empresaId: empresaIdSelecionada, formato: formatoExportacao, ids }
          : { empresaId: empresaIdSelecionada, formato: formatoExportacao, mes: mesFiltro, de: dataInicio, ate: dataFim, situacao: situacaoFiltro, busca }),
      });
      if (!res.ok) {
        const data = await lerJsonResposta(res).catch(() => ({}));
        throw new Error(data.error || 'Não foi possível exportar as notas.');
      }
      const nome = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] || 'notas-fiscais';
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = nome;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      const exportadas = res.headers.get('X-Notas-Exportadas') || '0';
      toast.success(`${exportadas} nota(s) exportada(s) com sucesso.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Erro ao exportar as notas.');
    } finally {
      setExportando(false);
    }
  };

  // Seleção
  const alternarSelecao = (id: string) => {
    setSelecionadas(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Filtragem das Notas
  const notasFiltradas = useMemo(() => {
    return notas.filter(n => {
      // 1. Papel (Recebidas / Emitidas / Todas)
      if (abaPrincipal === 'recebidas' && n.papel === 'emitida') return false;
      if (abaPrincipal === 'emitidas' && n.papel !== 'emitida') return false;

      // 2. Filtro Rápido de Status e Modelo
      if (filtroStatusRapido === 'cte' && n.chaveAcesso?.slice(20, 22) !== '57') return false;
      if (filtroStatusRapido === 'nfe' && n.chaveAcesso?.slice(20, 22) !== '55') return false;
      if (filtroStatusRapido === 'xml' && !n.possuiXml) return false;
      if (filtroStatusRapido === 'resumo' && n.possuiXml) return false;
      if (filtroStatusRapido === 'cancelada' && n.situacao !== 'cancelada') return false;
      if (filtroStatusRapido === 'autorizada' && n.situacao !== 'autorizada') return false;

      // 3. Somente com XML
      if (apenasComXml && !n.possuiXml) return false;

      return true;
    });
  }, [notas, abaPrincipal, filtroStatusRapido, apenasComXml]);

  // Totais
  const totais = useMemo(() => {
    const valorTotal = notas.reduce((acc, n) => acc + (n.valorNf || 0), 0);
    const comXmlCount = notas.filter(n => n.possuiXml).length;
    const emitidas = notas.filter(n => n.papel === 'emitida');
    const recebidas = notas.filter(n => n.papel !== 'emitida');
    const totalCte = notas.filter(n => n.chaveAcesso?.slice(20, 22) === '57').length;
    return {
      quantidade: notas.length,
      valorTotal,
      comXmlCount,
      apenasResumo: notas.length - comXmlCount,
      qtdEmitidas: emitidas.length,
      valorEmitidas: emitidas.reduce((acc, n) => acc + (n.valorNf || 0), 0),
      qtdRecebidas: recebidas.length,
      valorRecebidas: recebidas.reduce((acc, n) => acc + (n.valorNf || 0), 0),
      totalCte,
    };
  }, [notas]);

  // Notas selecionadas
  const notasSelecionadas = useMemo(() => {
    return notas.filter(n => selecionadas.has(n.id));
  }, [notas, selecionadas]);

  const valorSelecionadas = useMemo(() => {
    return notasSelecionadas.reduce((acc, n) => acc + (n.valorNf || 0), 0);
  }, [notasSelecionadas]);

  const idsParaCiencia = useMemo(() => {
    return notasSelecionadas.filter(podeDarCiencia).map(n => n.id);
  }, [notasSelecionadas]);

  const notasElegiveisPagar = useMemo(() => {
    return notasSelecionadas.filter(
      n => n.papel !== 'emitida' && n.situacao !== 'cancelada' && (n.valorNf || 0) > 0 && !chavesLancadasPagar.has(n.chaveAcesso)
    );
  }, [notasSelecionadas, chavesLancadasPagar]);

  // Lançamento em lote das NF-es selecionadas para Contas a Pagar + cadastro automático de fornecedores
  const handleImportarLoteContasPagar = async () => {
    if (!empresaIdSelecionada || notasElegiveisPagar.length === 0) return;
    const valorLote = notasElegiveisPagar.reduce((acc, n) => acc + (n.valorNf || 0), 0);
    const ok = await confirmAsync(
      `Lançar ${notasElegiveisPagar.length} nota(s) no Contas a Pagar (${fmt.currency(valorLote)})?\n\n` +
      `Para cada NF-e, o sistema vai ler automaticamente as duplicatas do XML (quando disponíveis) ou usar vencimento em 30 dias, cadastrar fornecedores que ainda não existirem e evitar duplicidade.`
    );
    if (!ok) return;

    const somarDiasIso = (dataIso: string, dias: number): string => {
      const base = new Date(`${dataIso.slice(0, 10)}T12:00:00`);
      if (Number.isNaN(base.getTime())) {
        const d = new Date();
        d.setDate(d.getDate() + dias);
        return d.toISOString().slice(0, 10);
      }
      base.setDate(base.getDate() + dias);
      return base.toISOString().slice(0, 10);
    };

    setImportandoLotePagar(true);
    let lancadas = 0;
    let parcelasCriadas = 0;
    let fornecedoresCriados = 0;
    let jaExistiam = 0;
    let erros = 0;
    const novasChaves = new Set<string>();

    try {
      for (let i = 0; i < notasElegiveisPagar.length; i++) {
        const nota = notasElegiveisPagar[i];
        setProgressoLotePagar(`${i + 1}/${notasElegiveisPagar.length}`);
        try {
          const dataEmissao = (nota.dataEmissao || new Date().toISOString()).slice(0, 10);
          let parcelas: Array<{ numero: string; dataVencimento: string; valor: number }> = [];
          let resumoProdutos = '';
          let fornecedorExtra: Record<string, any> | null = null;

          // 1. Consulta detalhes do XML (parcelas <dup> e dados do emitente) e verifica duplicidade no servidor
          const resGet = await fetch(
            `/api/financeiro/importar-nota-pagar?empresaId=${encodeURIComponent(empresaIdSelecionada)}&nfeId=${encodeURIComponent(nota.id)}&chaveAcesso=${encodeURIComponent(nota.chaveAcesso)}`
          );
          const dadosGet = await resGet.json().catch(() => ({}));
          if (dadosGet?.jaLancada) {
            jaExistiam++;
            novasChaves.add(nota.chaveAcesso);
            continue;
          }
          if (Array.isArray(dadosGet?.parcelas) && dadosGet.parcelas.length > 0) {
            parcelas = dadosGet.parcelas;
          }
          if (dadosGet?.resumoProdutos) resumoProdutos = String(dadosGet.resumoProdutos);
          if (dadosGet?.fornecedorExtra) fornecedorExtra = dadosGet.fornecedorExtra;

          if (parcelas.length === 0) {
            parcelas = [
              {
                numero: '001',
                dataVencimento: somarDiasIso(dataEmissao, 30),
                valor: Math.round((nota.valorNf || 0) * 100) / 100,
              },
            ];
          }

          const numeroDoc = nota.numero || nota.chaveAcesso.slice(-9);
          const descricao = resumoProdutos
            ? `NF-e ${numeroDoc} — ${nota.emitenteNome || 'Fornecedor'} (${resumoProdutos})`
            : `NF-e ${numeroDoc} — ${nota.emitenteNome || 'Fornecedor'}`;

          // 2. Lança no servidor (auto-cadastra fornecedor + cria Lancamento + ContaPagar)
          const resPost = await fetch('/api/financeiro/importar-nota-pagar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              empresaId: empresaIdSelecionada,
              origem: 'nfe',
              notaId: nota.id,
              chaveAcesso: nota.chaveAcesso,
              numeroDocumento: `NF-e ${numeroDoc}`,
              dataEmissao,
              descricao,
              formaPagamento: 'Boleto',
              fornecedor: {
                nome: nota.emitenteNome || 'Fornecedor',
                cpfCnpj: nota.emitenteCnpj || '',
                ...(fornecedorExtra || {}),
              },
              parcelas,
            }),
          });
          const dadosPost = await resPost.json().catch(() => ({}));
          if (resPost.status === 409) {
            jaExistiam++;
            novasChaves.add(nota.chaveAcesso);
            continue;
          }
          if (!resPost.ok) {
            erros++;
            continue;
          }

          if (dadosPost.fornecedor) {
            store.saveCliente({
              ...dadosPost.fornecedor,
              createdAt: String(dadosPost.fornecedor.createdAt || new Date().toISOString()),
            });
          }
          if (Array.isArray(dadosPost.lancamentos)) {
            for (const l of dadosPost.lancamentos) {
              store.saveLancamento({
                ...l,
                createdAt: String(l.createdAt || new Date().toISOString()),
              });
            }
          }

          lancadas++;
          parcelasCriadas += Number(dadosPost.totalParcelas || parcelas.length);
          if (dadosPost.fornecedorCriado) fornecedoresCriados++;
          novasChaves.add(nota.chaveAcesso);
        } catch {
          erros++;
        }
      }

      if (novasChaves.size > 0) {
        setChavesLancadasPagar(prev => {
          const next = new Set(prev);
          novasChaves.forEach(c => next.add(c));
          return next;
        });
      }
      setSelecionadas(new Set());

      const partes: string[] = [];
      if (lancadas > 0) partes.push(`${lancadas} nota(s) lançada(s) (${parcelasCriadas} título(s))`);
      if (fornecedoresCriados > 0) partes.push(`${fornecedoresCriados} fornecedor(es) cadastrado(s)`);
      if (jaExistiam > 0) partes.push(`${jaExistiam} já lançada(s) anteriormente`);
      if (erros > 0) partes.push(`${erros} com erro`);

      if (lancadas > 0) {
        toast.success(`Contas a Pagar atualizado: ${partes.join(' · ')}.`);
      } else if (jaExistiam > 0 && erros === 0) {
        toast.info(`Todas as notas selecionadas já estavam lançadas no Contas a Pagar.`);
      } else {
        toast.error(`Não foi possível lançar as notas (${partes.join(' · ')}).`);
      }
    } finally {
      setImportandoLotePagar(false);
      setProgressoLotePagar('');
    }
  };

  const todasMarcadas = notasFiltradas.length > 0 && notasFiltradas.every(n => selecionadas.has(n.id));

  // Filtro de empresas para listagem
  const empresasFiltradas = useMemo(() => {
    const t = filtroEmpresaTexto.toLowerCase().trim();
    if (!t) return empresas;
    const digitos = filtroEmpresaTexto.replace(/\D/g, '');
    return empresas.filter(e =>
      e.razaoSocial.toLowerCase().includes(t) ||
      (e.nomeFantasia || '').toLowerCase().includes(t) ||
      e.cnpj.includes(t) ||
      (digitos && e.cnpj.replace(/\D/g, '').includes(digitos))
    );
  }, [empresas, filtroEmpresaTexto]);

  // Filtro de empresas para o modal de troca rápida
  const empresasModalFiltradas = useMemo(() => {
    const t = buscaModalEmpresa.toLowerCase().trim();
    if (!t) return empresas;
    const digitos = buscaModalEmpresa.replace(/\D/g, '');
    return empresas.filter(e =>
      e.razaoSocial.toLowerCase().includes(t) ||
      (e.nomeFantasia || '').toLowerCase().includes(t) ||
      e.cnpj.includes(t) ||
      (digitos && e.cnpj.replace(/\D/g, '').includes(digitos))
    );
  }, [empresas, buscaModalEmpresa]);

  // Estatísticas para a aba de Controle de Certificados Digitais
  const totaisCertificados = useMemo(() => {
    const agora = Date.now();
    const em30Dias = agora + 30 * 24 * 60 * 60 * 1000;

    let comA1 = 0;
    let comProcuracao = 0;
    let vencendo30d = 0;
    let vencidos = 0;
    let semCert = 0;

    for (const emp of empresas) {
      if (emp.certValidoAte) {
        comA1++;
        const exp = new Date(emp.certValidoAte).getTime();
        if (exp < agora) {
          vencidos++;
        } else if (exp <= em30Dias) {
          vencendo30d++;
        }
      } else if (emp.certificado === 'escritorio' || emp.procuracaoStatus === 'ativa') {
        comProcuracao++;
      } else {
        semCert++;
      }
    }

    return {
      total: empresas.length,
      comA1,
      comProcuracao,
      vencendo30d,
      vencidos,
      semCert,
      totalComCertificado: comA1 + comProcuracao,
    };
  }, [empresas]);

  // Empresas filtradas e ordenadas para a aba de Controle de Certificados
  const empresasCertificadosFiltradas = useMemo(() => {
    const agora = Date.now();
    const em30Dias = agora + 30 * 24 * 60 * 60 * 1000;
    const termo = buscaCertificadoTexto.toLowerCase().trim();
    const digitos = buscaCertificadoTexto.replace(/\D/g, '');

    return empresas.filter(emp => {
      // Filtro de texto
      if (termo) {
        const bateu =
          emp.razaoSocial.toLowerCase().includes(termo) ||
          (emp.nomeFantasia || '').toLowerCase().includes(termo) ||
          emp.cnpj.includes(termo) ||
          (digitos && emp.cnpj.replace(/\D/g, '').includes(digitos)) ||
          (emp.certTitular || '').toLowerCase().includes(termo);
        if (!bateu) return false;
      }

      // Filtro de status
      if (filtroCertificadoStatus === 'validos') {
        if (!emp.certValidoAte) return false;
        const exp = new Date(emp.certValidoAte).getTime();
        return exp > em30Dias;
      }
      if (filtroCertificadoStatus === 'vencendo') {
        if (!emp.certValidoAte) return false;
        const exp = new Date(emp.certValidoAte).getTime();
        return exp >= agora && exp <= em30Dias;
      }
      if (filtroCertificadoStatus === 'vencidos') {
        if (!emp.certValidoAte) return false;
        const exp = new Date(emp.certValidoAte).getTime();
        return exp < agora;
      }
      if (filtroCertificadoStatus === 'procuracao') {
        return !emp.certValidoAte && (emp.certificado === 'escritorio' || emp.procuracaoStatus === 'ativa');
      }
      if (filtroCertificadoStatus === 'sem_cert') {
        return !emp.certValidoAte && emp.procuracaoStatus !== 'ativa';
      }

      return true;
    }).sort((a, b) => {
      if (ordemCertificado === 'validade_asc') {
        const timeA = a.certValidoAte ? new Date(a.certValidoAte).getTime() : 9999999999999;
        const timeB = b.certValidoAte ? new Date(b.certValidoAte).getTime() : 9999999999999;
        return timeA - timeB;
      }
      if (ordemCertificado === 'validade_desc') {
        const timeA = a.certValidoAte ? new Date(a.certValidoAte).getTime() : 0;
        const timeB = b.certValidoAte ? new Date(b.certValidoAte).getTime() : 0;
        return timeB - timeA;
      }
      if (ordemCertificado === 'cnpj_asc') {
        return a.cnpj.localeCompare(b.cnpj);
      }
      return a.razaoSocial.localeCompare(b.razaoSocial);
    });
  }, [empresas, buscaCertificadoTexto, filtroCertificadoStatus, ordemCertificado]);

  // Exportação CSV do Relatório de Certificados
  const exportarRelatorioCertificadosCsv = useCallback(() => {
    const agora = Date.now();
    const linhas = [
      ['Razao Social', 'Nome Fantasia', 'CNPJ', 'Tipo', 'Titular', 'Validade', 'Dias Restantes', 'Situacao'].join(';')
    ];

    for (const emp of empresasCertificadosFiltradas) {
      let dias = '';
      let situacao = 'Sem Certificado';
      let validadeFormatada = '';

      if (emp.certValidoAte) {
        const dt = new Date(emp.certValidoAte);
        validadeFormatada = dt.toLocaleDateString('pt-BR');
        const diff = Math.ceil((dt.getTime() - agora) / (1000 * 60 * 60 * 24));
        dias = String(diff);
        if (diff < 0) situacao = 'Vencido';
        else if (diff <= 30) situacao = 'Vence em Breve';
        else situacao = 'Valido';
      } else if (emp.certificado === 'escritorio' || emp.procuracaoStatus === 'ativa') {
        situacao = 'Procuracao Ativa';
      }

      const tipo = emp.certValidoAte ? 'A1 Proprio' : (emp.certificado === 'escritorio' ? 'Procuracao' : 'Nenhum');

      linhas.push([
        `"${emp.razaoSocial.replace(/"/g, '""')}"`,
        `"${(emp.nomeFantasia || '').replace(/"/g, '""')}"`,
        `"${formatCnpj(emp.cnpj)}"`,
        tipo,
        `"${(emp.certTitular || '').replace(/"/g, '""')}"`,
        validadeFormatada,
        dias,
        situacao
      ].join(';'));
    }

    const blob = new Blob([linhas.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-certificados-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Relatório de certificados exportado com sucesso!');
  }, [empresasCertificadosFiltradas]);

  // Se nenhuma empresa estiver selecionada: tela idêntica à de NFS-e
  if (!empresaIdSelecionada) {
    return (
      <div className="page-body" style={{ background: 'var(--dk-bg-fdfdfd, #fdfdfd)', minHeight: '100%', padding: '24px 32px' }}>
        <div
          style={{
            maxWidth: 780,
            margin: '48px auto',
            padding: '40px',
            background: 'var(--dk-bg-ffffff, #fff)',
            border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
            borderRadius: 24,
            boxShadow: '0 4px 6px -1px rgba(0,0,0,0.03)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--dk-tx-600000, #600000)', marginBottom: 6 }}>
                Módulo SEFAZ • NF-e Mercadorias (Destinadas & Emitidas)
              </div>
              <h3 style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-000000, #000)', margin: '0 0 6px', lineHeight: 1.1 }}>
                Escolha a empresa para consultar NF-e
              </h3>
              <p style={{ fontSize: 15.5, color: 'var(--dk-tx-525252, #525252)', margin: 0, lineHeight: 1.5 }}>
                Consulte notas destinadas (compras), notas emitidas (vendas), realize manifestação do destinatário e baixe XMLs e DANFEs.
              </p>
            </div>
            <button
              className="btn"
              style={{ background: '#600000', color: '#fff', padding: '10px 18px', borderRadius: 8, fontWeight: 500, fontSize: 15, border: 'none' }}
              onClick={() => setShowCadastrarCnpjModal(true)}
            >
              + Cadastrar CNPJ
            </button>
          </div>

          <div
            className="search-bar"
            style={{
              background: 'var(--dk-bg-f9fafb, #f9fafb)',
              border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
              borderRadius: 12,
              padding: '10px 14px',
              marginBottom: 16,
            }}
          >
            <Search size={16} style={{ color: 'var(--dk-tx-525252, #525252)' }} />
            <input
              placeholder="Pesquisar empresa por razão social, nome fantasia ou CNPJ..."
              value={filtroEmpresaTexto}
              onChange={e => setFiltroEmpresaTexto(e.target.value)}
            />
          </div>

          <div style={{ maxHeight: 420, overflowY: 'auto', border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', borderRadius: 14 }}>
            {empresasFiltradas.length === 0 ? (
              <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--dk-tx-525252, #525252)', fontSize: 15 }}>
                {carregandoEmpresas ? 'Carregando empresas...' : 'Nenhuma empresa encontrada com os filtros informados.'}
              </div>
            ) : (
              <table style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>CNPJ</th>
                    <th>Certificado / Procuração</th>
                    <th>Notas</th>
                    <th style={{ textAlign: 'right' }}>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {empresasFiltradas.map(emp => (
                    <tr
                      key={emp.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setEmpresaIdSelecionada(emp.id);
                        sessionStorage.setItem('cf_nfe_empresa_id', emp.id);
                      }}
                    >
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--dk-tx-171717, #171717)' }}>{emp.razaoSocial}</div>
                        {emp.nomeFantasia && emp.nomeFantasia !== emp.razaoSocial && (
                          <div style={{ fontSize: 13.5, color: 'var(--dk-tx-525252, #525252)' }}>{emp.nomeFantasia}</div>
                        )}
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: 14, color: 'var(--dk-tx-525252, #525252)' }}>{formatCnpj(emp.cnpj)}</td>
                      <td>
                        {emp.certificado === 'propria' ? (
                          <span className="badge badge-green">A1 Próprio</span>
                        ) : emp.certificado === 'escritorio' ? (
                          <span className="badge badge-green">Procuração Ativa</span>
                        ) : (
                          <span className="badge" style={{ background: 'var(--dk-bg-fef2f2, #fef2f2)', color: 'var(--dk-tx-991b1b, #991b1b)' }}>Sem Certificado</span>
                        )}
                      </td>
                      <td style={{ fontSize: 14.5, color: 'var(--dk-tx-171717, #171717)', fontWeight: 600 }}>{emp.totalNotas}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ background: '#600000', borderColor: '#600000', fontSize: 14, padding: '5px 12px' }}
                          onClick={ev => {
                            ev.stopPropagation();
                            setEmpresaIdSelecionada(emp.id);
                            sessionStorage.setItem('cf_nfe_empresa_id', emp.id);
                          }}
                        >
                          Selecionar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {showCadastrarCnpjModal && (
          <CadastrarCnpjModal
            onFechar={() => setShowCadastrarCnpjModal(false)}
            onEmpresaCadastrada={carregarEmpresas}
          />
        )}
      </div>
    );
  }

  const itemMenuDropdownNfeStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 9,
    width: '100%',
    textAlign: 'left',
    background: 'transparent',
    border: 'none',
    padding: '8px 10px',
    borderRadius: 8,
    fontSize: 13.5,
    fontWeight: 500,
    color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
    cursor: 'pointer',
  };

  return (
    <>
      {/* =========================================================================
          PAGE HEADER LIMPO NO PADRÃO SAAS BENTO
          ========================================================================= */}
      <div className="page-header nfse-ui">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
            <span
              style={{
                background: 'var(--accent-glow, rgba(96, 0, 0, 0.08))',
                color: 'var(--accent, var(--dk-tx-600000, #600000))',
                border: '1px solid rgba(96, 0, 0, 0.18)',
                fontSize: 11.5,
                fontWeight: 700,
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
                padding: '3px 10px',
                borderRadius: 99,
              }}
            >
              SEFAZ Nacional • NF-e Mercadorias
            </span>
          </div>
          <h1 className="page-title" style={{ margin: 0 }}>
            Notas Fiscais Destinadas
          </h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 14.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', fontWeight: 600 }}>
              {empresaAtual?.razaoSocial || empresaAtual?.nomeFantasia}
              {empresaAtual?.cnpj ? <span style={{ fontWeight: 400, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{` · CNPJ ${formatCnpj(empresaAtual.cnpj)}`}</span> : ''}
            </div>

            <button
              type="button"
              onClick={() => {
                setBuscaModalEmpresa('');
                setShowTrocarEmpresaModal(true);
              }}
              className="btn btn-secondary btn-sm"
              style={{ borderRadius: 99, padding: '3px 11px', fontSize: 13 }}
            >
              <ArrowLeftRight size={12} /> Trocar Empresa
            </button>
          </div>
        </div>

        <div className="header-actions" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ borderRadius: 10, padding: '9px 18px', fontWeight: 600 }}
            onClick={handleConsultarSefaz}
            disabled={consultandoSefaz || !empresaAtual}
            title="Consulta no WebService da SEFAZ novas notas destinadas e emitidas via Distribuição DFe"
          >
            <RefreshCw size={14} className={consultandoSefaz ? 'animate-spin' : ''} />
            {consultandoSefaz ? 'Consultando SEFAZ...' : 'Consultar SEFAZ Agora'}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ borderRadius: 10 }}
            onClick={() => handleExportar(null)}
            disabled={exportando || !empresaAtual || notas.length === 0}
          >
            <Download size={14} /> Exportar Mês
          </button>

          <div style={{ position: 'relative' }} ref={menuFerramentasNfeRef}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ borderRadius: 10 }}
              onClick={() => setShowMenuFerramentasNfe(prev => !prev)}
            >
              <SlidersHorizontal size={14} /> Ferramentas <ChevronDown size={14} />
            </button>

            {showMenuFerramentasNfe && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 8px)',
                  right: 0,
                  zIndex: 100,
                  background: 'var(--dk-bg-ffffff, #ffffff)',
                  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  borderRadius: 14,
                  padding: 8,
                  minWidth: 250,
                  boxShadow: '0 14px 28px -6px rgba(20,20,19,0.12)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                }}
              >
                <button
                  type="button"
                  style={itemMenuDropdownNfeStyle}
                  onClick={() => { setShowMenuFerramentasNfe(false); setShowCadastrarCnpjModal(true); }}
                >
                  <Plus size={15} color="#600000" /> Cadastrar CNPJ
                </button>
                <button
                  type="button"
                  style={itemMenuDropdownNfeStyle}
                  onClick={() => { setShowMenuFerramentasNfe(false); setEmpresaCertificadoModal(empresaAtual); }}
                  disabled={!empresaAtual}
                >
                  <KeyRound size={15} color="#374151" /> Certificado / Procuração
                </button>
                <button
                  type="button"
                  style={itemMenuDropdownNfeStyle}
                  onClick={() => { setShowMenuFerramentasNfe(false); setShowImportarModal(true); }}
                  disabled={!empresaAtual}
                >
                  <UploadCloud size={15} color="#374151" /> Importar XMLs
                </button>
                <button
                  type="button"
                  style={itemMenuDropdownNfeStyle}
                  onClick={() => { setShowMenuFerramentasNfe(false); setShowDifalModal(true); }}
                  disabled={!empresaAtual}
                >
                  <Calculator size={15} color="#374151" /> Relatório DIFAL
                </button>
                <button
                  type="button"
                  style={itemMenuDropdownNfeStyle}
                  onClick={() => { setShowMenuFerramentasNfe(false); setShowCndModal(true); }}
                >
                  <ShieldCheck size={15} color="#0284c7" /> Situação Federal (SITFIS)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =========================================================================
          CORPO DA PÁGINA
          ========================================================================= */}
      <div className="page-body nfse-ui">
        {/* Faixa de Situação do Certificado e Monitoramento — limpa e sem listras laterais */}
        {empresaAtual && (
          <div
            style={{
              background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
              border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              borderRadius: 12,
              padding: '12px 18px',
              marginBottom: 18,
              fontSize: 14,
              color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: empresaAtual.certificado !== 'ausente' ? '#15803d' : '#b45309',
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
              <strong style={{ color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                {empresaAtual.certificado === 'propria'
                  ? `Certificado A1 Próprio (válido até ${formatData(empresaAtual.certValidoAte)})`
                  : empresaAtual.certificado === 'escritorio'
                  ? 'Consulta por Procuração Eletrônica do Escritório'
                  : 'Certificado Digital não configurado para este CNPJ'}
              </strong>
              <span>
                — {monitorAtual?.ativo !== false ? 'Auto-monitoramento ativo' : 'Auto-monitoramento pausado'}
                {monitorAtual?.apenasNoturno ? ' (noturno 22h–05h)' : ' (contínuo 24h)'}.
              </span>
              {monitorAtual?.ultimaConsultaEm && (
                <span style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                  Última consulta: {new Date(monitorAtual.ultimaConsultaEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', fontWeight: 500, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={monitorAtual?.ativo !== false}
                  onChange={e => handleToggleMonitor(empresaAtual.id, e.target.checked)}
                  style={{ cursor: 'pointer', accentColor: '#15803d' }}
                />
                <span>Auto-Monitor</span>
              </label>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', fontWeight: 500, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={monitorAtual?.apenasNoturno ?? false}
                  onChange={e => handleToggleNoturno(empresaAtual.id, e.target.checked)}
                  style={{ cursor: 'pointer', accentColor: '#600000' }}
                />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Moon size={12} color="var(--accent, #600000)" /> Noturno
                </span>
              </label>
            </div>
          </div>
        )}

        {/* Alerta de Consumo Indevido / Conflito de NSU com outro software */}
        {empresaAtual && monitorAtual && (monitorAtual.ultimoStatus === '656' || monitorAtual.ultimaMensagem?.includes('656') || (monitorAtual.ultNsu && monitorAtual.maxNsu && BigInt(monitorAtual.maxNsu) > BigInt(monitorAtual.ultNsu))) && (
          <div
            style={{
              background: 'var(--dk-bg-fffbeb, #fffbeb)',
              border: '1px solid #fcd34d',
              borderRadius: 12,
              padding: '14px 18px',
              marginBottom: 18,
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', gap: 12, flex: 1, minWidth: 280 }}>
              <AlertTriangle size={18} color="#b45309" style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong style={{ fontSize: 14.5, color: 'var(--dk-tx-92400e, #92400e)', display: 'block', marginBottom: 2 }}>
                  Aviso da SEFAZ: Conflito de NSU / Consumo Indevido (Rejeição 656)
                </strong>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--dk-tx-78350f, #78350f)', lineHeight: 1.45 }}>
                  {monitorAtual.ultimaMensagem || 'A SEFAZ exige que a consulta siga o último NSU distribuído.'}
                  {monitorAtual.ultNsu && monitorAtual.maxNsu && (
                    <span style={{ display: 'block', marginTop: 4, fontWeight: 500 }}>
                      Ponteiro do sistema: <strong>{monitorAtual.ultNsu}</strong> · Maior NSU na SEFAZ: <strong>{monitorAtual.maxNsu}</strong>
                    </span>
                  )}
                  <span style={{ display: 'block', marginTop: 4, fontSize: 13, color: 'var(--dk-tx-92400e, #92400e)' }}>
                    Dica: Outro software consultou com este certificado e avançou os NSUs. Aguarde o bloqueio de 1h da SEFAZ ou importe os XMLs em Ferramentas.
                  </span>
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => handleSincronizarNsu(empresaAtual.id)}
                style={{
                  background: 'var(--dk-bg-ffffff, #ffffff)',
                  border: '1px solid #f59e0b',
                  color: 'var(--dk-tx-b45309, #b45309)',
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
                title="Avança o ponteiro de busca para o maior NSU reportado pela SEFAZ"
              >
                Sincronizar NSU ({monitorAtual.maxNsu || 'SEFAZ'})
              </button>
            </div>
          </div>
        )}

        {/* 4 KPIs Bento Private Banking */}
        <div className="saas-bento-kpi-grid">
          <div className="saas-obsidian-card">
            <div className="saas-bento-kpi-top">
              <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#dfd0ad' }}>
                Notas Recebidas (Compras)
              </span>
              <span className="saas-icon-box obsidian">
                <ArrowDownLeft size={16} />
              </span>
            </div>
            <div style={{ fontSize: 25, fontWeight: 700, letterSpacing: '-0.025em', color: '#ffffff', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
              {fmt.currency(totais.valorRecebidas)}
            </div>
            <div style={{ fontSize: 13, color: '#b5b2a8' }}>
              {totais.qtdRecebidas} nota(s) destinadas de fornecedores
            </div>
          </div>

          <div className="saas-bento-kpi-card">
            <div className="saas-bento-kpi-top">
              <span className="saas-bento-kpi-label">Notas Emitidas (Vendas)</span>
              <span className="saas-icon-box green">
                <ArrowUpRight size={16} />
              </span>
            </div>
            <div className="saas-bento-kpi-val">
              {fmt.currency(totais.valorEmitidas)}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
              {totais.qtdEmitidas} nota(s) faturadas pelo CNPJ
            </div>
          </div>

          <div className="saas-bento-kpi-card">
            <div className="saas-bento-kpi-top">
              <span className="saas-bento-kpi-label">Com XML Completo</span>
              <span className="saas-icon-box blue">
                <FileText size={16} />
              </span>
            </div>
            <div className="saas-bento-kpi-val">
              {totais.comXmlCount}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
              {totais.apenasResumo > 0 ? `${totais.apenasResumo} em formato de resumo SEFAZ` : 'Todos com arquivo XML baixado'}
            </div>
          </div>

          <div className="saas-bento-kpi-card">
            <div className="saas-bento-kpi-top">
              <span className="saas-bento-kpi-label">Total Movimentado</span>
              <span className="saas-icon-box gold">
                <BarChart3 size={16} />
              </span>
            </div>
            <div className="saas-bento-kpi-val">
              {fmt.currency(totais.valorTotal)}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
              {totais.quantidade} documento(s) fiscal(is) no período
            </div>
          </div>
        </div>

        {/* Seletor de Abas Principal — rail limpo sem poluição */}
        <div
          style={{
            background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
            border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            borderRadius: 14,
            padding: '10px 14px',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'inline-flex', background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', padding: 4, borderRadius: 10, gap: 4, overflowX: 'auto', maxWidth: '100%' }}>
            <button
              type="button"
              onClick={() => { setAbaPrincipal('recebidas'); setFiltroStatusRapido('todas'); }}
              style={{
                background: abaPrincipal === 'recebidas' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'recebidas' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Notas Recebidas ({totais.qtdRecebidas})
            </button>
            <button
              type="button"
              onClick={() => { setAbaPrincipal('emitidas'); setFiltroStatusRapido('todas'); }}
              style={{
                background: abaPrincipal === 'emitidas' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'emitidas' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Notas Emitidas ({totais.qtdEmitidas})
            </button>
            <button
              type="button"
              onClick={() => { setAbaPrincipal('todas'); setFiltroStatusRapido('todas'); }}
              style={{
                background: abaPrincipal === 'todas' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'todas' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Todas ({totais.quantidade})
            </button>
            <button
              type="button"
              onClick={() => setAbaPrincipal('grafico')}
              style={{
                background: abaPrincipal === 'grafico' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'grafico' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <BarChart3 size={14} />
              Gráfico Mensal {dadosGraficoMensal?.resumo?.totalGeral ? `(${dadosGraficoMensal.resumo.totalGeral})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setAbaPrincipal('certificados')}
              style={{
                background: abaPrincipal === 'certificados' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'certificados' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <KeyRound size={14} />
              Certificados ({totaisCertificados.comA1})
              {totaisCertificados.vencendo30d > 0 && (
                <span
                  style={{
                    background: 'var(--dk-bg-fef3c7, #fef3c7)',
                    color: 'var(--dk-tx-92400e, #92400e)',
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 99,
                    marginLeft: 2,
                  }}
                  title={`${totaisCertificados.vencendo30d} certificado(s) vencendo nos próximos 30 dias`}
                >
                  {totaisCertificados.vencendo30d}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setAbaPrincipal('carteira')}
              style={{
                background: abaPrincipal === 'carteira' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'carteira' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Carteira ({empresas.length})
            </button>
            <button
              type="button"
              onClick={() => setAbaPrincipal('logs')}
              style={{
                background: abaPrincipal === 'logs' ? 'var(--accent, #600000)' : 'transparent',
                color: abaPrincipal === 'logs' ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                border: 'none',
                padding: '7px 14px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
              }}
            >
              <Activity size={14} />
              Monitoramento
            </button>
          </div>

          {/* Filtros de Data e Competência */}
          {abaPrincipal !== 'carteira' && abaPrincipal !== 'certificados' && abaPrincipal !== 'grafico' && abaPrincipal !== 'logs' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 14, color: 'var(--dk-tx-525252, #525252)', fontWeight: 600 }}>Mês:</span>
                <input
                  type="month"
                  value={mesFiltro}
                  onChange={e => { setMesFiltro(e.target.value); setDataInicio(''); setDataFim(''); }}
                  style={{
                    padding: '6px 10px',
                    fontSize: 14.5,
                    border: '1px solid var(--dk-bd-d4d4d8, #d4d4d8)',
                    borderRadius: 8,
                    background: 'var(--dk-bg-ffffff, #fff)',
                    outline: 'none',
                  }}
                />
              </div>

              {(mesFiltro || dataInicio || dataFim || busca || situacaoFiltro) && (
                <button
                  type="button"
                  onClick={() => { setMesFiltro(''); setDataInicio(''); setDataFim(''); setBusca(''); setSituacaoFiltro(''); }}
                  style={{
                    fontSize: 14,
                    color: 'var(--dk-tx-600000, #600000)',
                    background: 'transparent',
                    border: 'none',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Limpar filtros
                </button>
              )}
            </div>
          )}
        </div>

        {/* =========================================================================
            VISÃO 1: NOTAS FISCAIS (RECEBIDAS, EMITIDAS OU TODAS)
            ========================================================================= */}
        {abaPrincipal !== 'carteira' && abaPrincipal !== 'certificados' && abaPrincipal !== 'grafico' && abaPrincipal !== 'logs' ? (
          <>
            {/* Gráfico Mensal de Arquivos Inline (Opcional via Toggle) */}
            {mostrarGraficoInline && (
              <NfeGraficoMensalArquivos
                dados={dadosGraficoMensal}
                carregando={carregandoGrafico}
                mesSelecionadoFiltro={mesFiltro}
                onSelecionarMes={(m) => {
                  setMesFiltro(m);
                  toast.success(`Filtrando notas do mês ${m}`);
                }}
              />
            )}

            {/* Barra de Busca e Filtros Rápidos de Status */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setMostrarGraficoInline(prev => !prev)}
                className={mostrarGraficoInline ? 'btn btn-primary' : 'btn btn-secondary'}
                style={{ fontSize: 13.5, borderRadius: 10 }}
                title={mostrarGraficoInline ? 'Recolher gráfico mensal de arquivos' : 'Expandir gráfico mensal de arquivos'}
              >
                <BarChart3 size={14} /> {mostrarGraficoInline ? 'Ocultar Gráfico' : 'Gráfico Mensal'}
              </button>

              <div
                className="search-bar"
                style={{
                  flex: 1,
                  minWidth: 260,
                  background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
                  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  borderRadius: 10,
                  padding: '8px 14px',
                }}
              >
                <Search size={15} style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }} />
                <input
                  placeholder="Buscar por fornecedor, cliente, chave de acesso, número da NF-e..."
                  value={busca}
                  onChange={e => setBusca(e.target.value)}
                />
              </div>

              <div
                style={{
                  background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))',
                  padding: 4,
                  borderRadius: 10,
                  display: 'inline-flex',
                  gap: 4,
                  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  flexWrap: 'wrap',
                }}
              >
                {[
                  { key: 'todas', label: `Todas (${notas.filter(n => abaPrincipal === 'todas' || (abaPrincipal === 'recebidas' ? n.papel !== 'emitida' : n.papel === 'emitida')).length})` },
                  ...(totais.totalCte > 0 ? [{ key: 'cte', label: `CT-e Fretes (${totais.totalCte})` }] : []),
                  { key: 'xml', label: `Com XML (${notas.filter(n => n.possuiXml && (abaPrincipal === 'todas' || (abaPrincipal === 'recebidas' ? n.papel !== 'emitida' : n.papel === 'emitida'))).length})` },
                  { key: 'resumo', label: `Em Resumo (${notas.filter(n => !n.possuiXml && (abaPrincipal === 'todas' || (abaPrincipal === 'recebidas' ? n.papel !== 'emitida' : n.papel === 'emitida'))).length})` },
                  { key: 'cancelada', label: 'Canceladas' },
                ].map(item => {
                  const ativo = filtroStatusRapido === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setFiltroStatusRapido(item.key)}
                      style={{
                        background: ativo ? 'var(--dk-bg-ffffff, #ffffff)' : 'transparent',
                        color: ativo ? 'var(--text-primary, var(--dk-tx-141413, #141413))' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                        border: 'none',
                        padding: '6px 14px',
                        borderRadius: 8,
                        fontSize: 13.5,
                        fontWeight: ativo ? 700 : 500,
                        cursor: 'pointer',
                        boxShadow: ativo ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                        transition: 'all 0.16s ease',
                      }}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Barra de Ações em Lote quando há seleção */}
            {selecionadas.size > 0 && (
              <div
                style={{
                  padding: '12px 18px',
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  flexWrap: 'wrap',
                  background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
                  border: '1px solid var(--accent, #600000)',
                  borderRadius: 12,
                }}
              >
                <span style={{ fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                  <strong>{selecionadas.size}</strong> nota(s) selecionada(s) —{' '}
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(valorSelecionadas)}</strong>
                </span>

                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    className="form-control"
                    aria-label="Formato da exportação"
                    style={{ width: 'auto', fontSize: 13.5, padding: '6px 10px' }}
                    value={formatoExportacao}
                    onChange={e => setFormatoExportacao(e.target.value as any)}
                    disabled={exportando}
                  >
                    <option value="ambos">PDF e XML (ZIP)</option>
                    <option value="pdf">Só PDF (ZIP)</option>
                    <option value="xml">Só XML (ZIP)</option>
                    <option value="pdf_unico">Um único PDF</option>
                  </select>

                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleExportar(Array.from(selecionadas))}
                    disabled={exportando}
                  >
                    <Download size={13} />
                    {exportando ? 'Exportando...' : `Baixar (${selecionadas.size})`}
                  </button>

                  {abaPrincipal !== 'emitidas' && notasElegiveisPagar.length > 0 && (
                    <button
                      className="btn btn-success btn-sm"
                      onClick={handleImportarLoteContasPagar}
                      disabled={importandoLotePagar || exportando || manifestando}
                      title="Lança todas as NF-es recebidas selecionadas no Contas a Pagar e cadastra fornecedores automaticamente"
                    >
                      <Wallet size={13} />
                      {importandoLotePagar
                        ? `Lançando ${progressoLotePagar}...`
                        : `Lançar no Contas a Pagar (${notasElegiveisPagar.length})`}
                    </button>
                  )}

                  {idsParaCiencia.length > 0 && (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleDarCiencia(idsParaCiencia)}
                      disabled={manifestando}
                    >
                      {manifestando ? 'Registrando...' : `Dar Ciência (${idsParaCiencia.length})`}
                    </button>
                  )}

                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => setSelecionadas(new Set())}
                  >
                    Limpar seleção
                  </button>
                </div>
              </div>
            )}

            <ComercialExportBar
              title={
                abaPrincipal === 'emitidas'
                  ? 'Relatório de NF-e Emitidas (Vendas)'
                  : abaPrincipal === 'todas'
                  ? 'Relatório Geral de Notas Fiscais Destinadas (NF-e / CT-e)'
                  : 'Relatório de NF-e Recebidas (Compras)'
              }
              fileNameBase={`relatorio_nfe_${abaPrincipal}`}
              empresaNome={empresaAtual?.razaoSocial || empresaAtual?.nomeFantasia || undefined}
              kpis={[
                { label: 'Documentos', value: String(notasFiltradas.length) },
                { label: 'Com XML Completo', value: String(notasFiltradas.filter(n => n.possuiXml).length) },
                { label: 'Valor Total', value: fmt.currency(notasFiltradas.reduce((a, n) => a + (n.valorNf || 0), 0)) },
              ]}
              columns={[
                { header: 'Número', key: 'numero' },
                { header: 'Emissão', key: 'emissao' },
                { header: 'Emitente / Destinatário', key: 'contraparte' },
                { header: 'CNPJ', key: 'cnpj' },
                { header: 'Tipo', key: 'tipo' },
                { header: 'Situação', key: 'situacao' },
                { header: 'Valor NF', key: 'valor' },
              ]}
              rows={notasFiltradas.map(n => {
                const ehEmitida = n.papel === 'emitida';
                return {
                  numero: `${n.numero || '—'}${n.serie ? ` (S.${n.serie})` : ''}`,
                  emissao: formatData(n.dataEmissao),
                  contraparte: ehEmitida ? (n.destinatarioNome || '—') : (n.emitenteNome || '—'),
                  cnpj: formatCnpj((ehEmitida ? n.destinatarioCnpj : n.emitenteCnpj) || ''),
                  tipo: n.chaveAcesso?.slice(20, 22) === '57' ? 'CT-e' : ehEmitida ? 'Emitida (Venda)' : 'Recebida (Compra)',
                  situacao: n.situacao || '—',
                  valor: fmt.currency(n.valorNf || 0),
                };
              })}
            />

            {/* Tabela Principal de Notas */}
            <div
              style={{
                background: 'var(--dk-bg-ffffff, #fff)',
                border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
                borderRadius: 20,
                overflow: 'hidden',
                boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)',
              }}
            >
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>
                        <input
                          type="checkbox"
                          aria-label="Selecionar todas as notas"
                          title="Selecionar todas as notas filtradas"
                          disabled={notasFiltradas.length === 0}
                          checked={todasMarcadas}
                          onChange={e => setSelecionadas(e.target.checked ? new Set(notasFiltradas.map(n => n.id)) : new Set())}
                        />
                      </th>
                      <th>Documento</th>
                      <th>Contraparte</th>
                      <th>Operação & Manifesto</th>
                      <th>Situação</th>
                      <th style={{ textAlign: 'right' }}>Valor Total</th>
                      <th style={{ textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {carregandoNotas ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                          <RefreshCw size={22} className="animate-spin" style={{ margin: '0 auto 10px', color: 'var(--accent, var(--dk-tx-600000, #600000))' }} />
                          Carregando documentos fiscais da SEFAZ...
                        </td>
                      </tr>
                    ) : notasFiltradas.length === 0 ? (
                      <tr>
                        <td colSpan={7}>
                          <div style={{ padding: '56px 24px', textAlign: 'center' }}>
                            <h3 style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginBottom: 6 }}>
                              Nenhuma nota fiscal encontrada neste filtro
                            </h3>
                            <p style={{ fontSize: 14.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', margin: 0 }}>
                              Clique em &quot;Consultar SEFAZ Agora&quot; no topo ou ajuste o filtro de data e busca.
                            </p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      notasFiltradas.map(n => {
                        const ehEmitida = n.papel === 'emitida';
                        const ehCte = n.chaveAcesso?.slice(20, 22) === '57';
                        const contraparteNome = ehEmitida ? (n.destinatarioNome || 'Destinatário não informado') : n.emitenteNome;
                        const contraparteDoc = ehEmitida ? n.destinatarioCnpj : n.emitenteCnpj;
                        const manif = labelManifestacao(n.situacaoManifestacao);

                        return (
                          <tr key={n.id} style={{ opacity: n.situacao === 'cancelada' ? 0.6 : 1 }}>
                            <td>
                              <input
                                type="checkbox"
                                aria-label={`Selecionar nota ${n.numero}`}
                                checked={selecionadas.has(n.id)}
                                onChange={() => alternarSelecao(n.id)}
                              />
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontVariantNumeric: 'tabular-nums' }}>
                                {n.numero || '—'} {n.serie ? <span style={{ fontWeight: 500, fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>S.{n.serie}</span> : null}
                                {ehCte && (
                                  <span className="badge badge-gold" style={{ marginLeft: 6, fontSize: 11, padding: '1px 6px' }}>
                                    CT-e
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{formatData(n.dataEmissao)}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontSize: 14.5 }}>{contraparteNome}</div>
                              {contraparteDoc && (
                                <div style={{ fontSize: 12.5, fontVariantNumeric: 'tabular-nums', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                                  {formatCnpj(contraparteDoc)}
                                </div>
                              )}
                            </td>
                            <td>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                                {ehCte ? (
                                  <><Truck size={13} color="#a88948" /> Frete (CT-e)</>
                                ) : ehEmitida ? (
                                  <><ArrowUpRight size={13} color="#600000" /> Emitida (Venda)</>
                                ) : (
                                  <><ArrowDownLeft size={13} color="#15803d" /> Recebida (Compra)</>
                                )}
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 2 }}>
                                {manif.rotulo}
                              </div>
                            </td>
                            <td>
                              {n.situacao === 'autorizada' ? (
                                <span className="badge badge-green">Autorizada</span>
                              ) : n.situacao === 'cancelada' ? (
                                <span className="badge badge-red">Cancelada</span>
                              ) : (
                                <span className="badge badge-yellow">{n.situacao}</span>
                              )}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                              {fmt.currency(n.valorNf)}
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                {podeDarCiencia(n) && (
                                  <button
                                    type="button"
                                    onClick={() => manifestarNota(n.chaveAcesso, '210210')}
                                    className="btn btn-secondary btn-sm"
                                    style={{ fontSize: 13, padding: '4px 10px', color: 'var(--accent, var(--dk-tx-600000, #600000))', fontWeight: 600 }}
                                    title="Dar Ciência da Operação para liberar XML completo"
                                  >
                                    Ciência
                                  </button>
                                )}

                                {n.possuiXml ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleBaixarXml(n.id, n.numero)}
                                      className="btn btn-secondary btn-sm"
                                      style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', fontSize: 13.5, padding: '3px 8px' }}
                                      title="Baixar arquivo XML"
                                    >
                                      XML
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleAbrirPdf(n.id)}
                                      className="btn btn-secondary btn-sm"
                                      style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', fontSize: 13.5, padding: '3px 8px' }}
                                      title="Visualizar ou Imprimir DANFE (PDF)"
                                    >
                                      PDF
                                    </button>
                                  </>
                                ) : (
                                  <span style={{ fontSize: 13, color: '#9ca3af' }}>Só Resumo</span>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setNotaDetalhe(n)}
                                  className="btn btn-secondary btn-sm"
                                  style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', fontSize: 13.5, padding: '3px 8px' }}
                                  title="Ver detalhes da nota e chave de acesso"
                                >
                                  Ver
                                </button>

                                {abaPrincipal !== 'emitidas' && n.situacao !== 'cancelada' && (
                                  chavesLancadasPagar.has(n.chaveAcesso) ? (
                                    <span
                                      style={{
                                        fontSize: 12,
                                        fontWeight: 700,
                                        padding: '3px 8px',
                                        borderRadius: 6,
                                        background: 'var(--dk-bg-dcfce7, #dcfce7)',
                                        color: 'var(--dk-tx-166534, #166534)',
                                        whiteSpace: 'nowrap',
                                      }}
                                      title="Nota já importada para o Contas a Pagar"
                                    >
                                      ✓ No Pagar
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setNotaParaPagar({
                                          origem: 'nfe',
                                          notaId: n.id,
                                          empresaId: empresaIdSelecionada,
                                          chaveAcesso: n.chaveAcesso,
                                          numero: n.numero || n.chaveAcesso.slice(25, 34),
                                          dataEmissao: String(n.dataEmissao || '').slice(0, 10),
                                          valorTotal: Number(n.valorNf || 0),
                                          descricaoPadrao: `NF-e ${n.numero || ''} — ${n.emitenteNome}`,
                                          fornecedor: {
                                            cpfCnpj: n.emitenteCnpj,
                                            nome: n.emitenteNome,
                                          },
                                        })
                                      }
                                      className="btn btn-secondary btn-sm"
                                      style={{
                                        background: 'var(--dk-bg-f0fdf4, #f0fdf4)',
                                        border: '1px solid var(--dk-bd-86efac, #86efac)',
                                        color: 'var(--dk-tx-15803d, #15803d)',
                                        fontSize: 13,
                                        fontWeight: 600,
                                        padding: '3px 8px',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: 4,
                                        whiteSpace: 'nowrap',
                                      }}
                                      title="Cadastrar fornecedor e lançar esta NF-e no Contas a Pagar"
                                    >
                                      <Wallet size={12} /> Contas a Pagar
                                    </button>
                                  )
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : abaPrincipal === 'grafico' ? (
          /* =========================================================================
             VISÃO 4: ANÁLISE GRÁFICA MENSAL DE ARQUIVOS DO CLIENTE
             ========================================================================= */
          <NfeGraficoMensalArquivos
            dados={dadosGraficoMensal}
            carregando={carregandoGrafico}
            mesSelecionadoFiltro={mesFiltro}
            onSelecionarMes={(m) => {
              setMesFiltro(m);
              setAbaPrincipal('recebidas');
              toast.success(`Filtrando notas do mês ${m}`);
            }}
          />
        ) : abaPrincipal === 'certificados' ? (
          /* =========================================================================
             VISÃO 3: CONTROLE DE CERTIFICADOS DIGITAIS
             ========================================================================= */
          <div
            style={{
              background: 'var(--dk-bg-ffffff, #fff)',
              border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
              borderRadius: 20,
              padding: 24,
              boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)',
            }}
          >
            {/* Topo do Controle de Certificados */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 14 }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#600000' }} />
                  <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--dk-tx-600000, #600000)' }}>
                    Gestão Centralizada de Segurança ICP-Brasil
                  </span>
                </div>
                <h3 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-171717, #171717)', margin: '0 0 4px' }}>
                  Controle de Certificados Digitais A1 & Procurações
                </h3>
                <p style={{ fontSize: 14.5, color: 'var(--dk-tx-525252, #525252)', margin: 0 }}>
                  Monitore o ciclo de vida, expiração e cobertura de certificados A1 criptografados no cofre para NF-e e NFS-e Nacional.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={exportarRelatorioCertificadosCsv}
                  className="btn btn-secondary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, padding: '7px 14px' }}
                  title="Baixar planilha CSV com a listagem completa de certificados e validades"
                >
                  <Download size={14} /> Exportar Relatório CSV
                </button>
                <button
                  type="button"
                  onClick={() => setShowCadastrarCnpjModal(true)}
                  className="btn btn-primary"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, padding: '7px 14px', background: '#600000', borderColor: '#600000' }}
                >
                  <Building2 size={14} /> + Cadastrar CNPJs
                </button>
              </div>
            </div>

            {/* 4 Cards de Métricas de Certificados */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 12, marginBottom: 22 }}>
              <div style={{ background: 'var(--dk-bg-f8fafc, #f8fafc)', border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 14, color: 'var(--dk-tx-64748b, #64748b)', fontWeight: 600 }}>Com Certificado A1 no Cofre</span>
                  <ShieldCheck size={16} color="#16a34a" />
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--dk-tx-0f172a, #0f172a)' }}>
                  {totaisCertificados.comA1}
                </div>
                <span style={{ fontSize: 13, color: 'var(--dk-tx-16a34a, #16a34a)' }}>
                  Criptografia AES-256-GCM ativa
                </span>
              </div>

              <div style={{ background: 'var(--dk-bg-f8fafc, #f8fafc)', border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 14, color: 'var(--dk-tx-64748b, #64748b)', fontWeight: 600 }}>Com Procuração Eletrônica</span>
                  <FileText size={16} color="#2563eb" />
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--dk-tx-0f172a, #0f172a)' }}>
                  {totaisCertificados.comProcuracao}
                </div>
                <span style={{ fontSize: 13, color: 'var(--dk-tx-2563eb, #2563eb)' }}>
                  Via Certificado da Matriz / Escritório
                </span>
              </div>

              <div style={{ background: totaisCertificados.vencendo30d > 0 ? 'var(--dk-bg-fffbeb, #fffbeb)' : 'var(--dk-bg-f8fafc, #f8fafc)', border: `1px solid ${totaisCertificados.vencendo30d > 0 ? '#fde68a' : '#e2e8f0'}`, borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 14, color: totaisCertificados.vencendo30d > 0 ? 'var(--dk-tx-b45309, #b45309)' : 'var(--dk-tx-64748b, #64748b)', fontWeight: 600 }}>Vencendo em até 30 Dias</span>
                  <Clock size={16} color={totaisCertificados.vencendo30d > 0 ? '#d97706' : '#94a3b8'} />
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: totaisCertificados.vencendo30d > 0 ? 'var(--dk-tx-b45309, #b45309)' : 'var(--dk-tx-0f172a, #0f172a)' }}>
                  {totaisCertificados.vencendo30d}
                </div>
                <span style={{ fontSize: 13, color: totaisCertificados.vencendo30d > 0 ? 'var(--dk-tx-b45309, #b45309)' : 'var(--dk-tx-64748b, #64748b)' }}>
                  {totaisCertificados.vencendo30d > 0 ? 'Atenção para renovação imediata' : 'Nenhum certificado expirando breve'}
                </span>
              </div>

              <div style={{ background: (totaisCertificados.vencidos > 0 || totaisCertificados.semCert > 0) ? 'var(--dk-bg-fef2f2, #fef2f2)' : 'var(--dk-bg-f8fafc, #f8fafc)', border: `1px solid ${(totaisCertificados.vencidos > 0 || totaisCertificados.semCert > 0) ? '#fecaca' : '#e2e8f0'}`, borderRadius: 12, padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontSize: 14, color: (totaisCertificados.vencidos > 0 || totaisCertificados.semCert > 0) ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-64748b, #64748b)', fontWeight: 600 }}>Vencidos ou Pendentes</span>
                  <AlertCircle size={16} color={(totaisCertificados.vencidos > 0 || totaisCertificados.semCert > 0) ? '#dc2626' : '#94a3b8'} />
                </div>
                <div style={{ fontSize: 24, fontWeight: 700, color: (totaisCertificados.vencidos > 0 || totaisCertificados.semCert > 0) ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-0f172a, #0f172a)' }}>
                  {totaisCertificados.vencidos + totaisCertificados.semCert}
                </div>
                <span style={{ fontSize: 13, color: (totaisCertificados.vencidos > 0 || totaisCertificados.semCert > 0) ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-64748b, #64748b)' }}>
                  {totaisCertificados.vencidos > 0 ? `${totaisCertificados.vencidos} vencido(s) • ${totaisCertificados.semCert} sem certificado` : `${totaisCertificados.semCert} sem certificado`}
                </span>
              </div>
            </div>

            {/* Barra de Filtros e Busca */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 18, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              {/* Pílulas de Filtro Rápido */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => setFiltroCertificadoStatus('todos')}
                  style={{
                    padding: '6px 12px',
                    fontSize: 14,
                    fontWeight: 600,
                    borderRadius: 20,
                    border: '1px solid',
                    borderColor: filtroCertificadoStatus === 'todos' ? '#600000' : 'var(--dk-bd-e5e7eb, #e5e7eb)',
                    background: filtroCertificadoStatus === 'todos' ? '#600000' : 'var(--dk-bg-ffffff, #ffffff)',
                    color: filtroCertificadoStatus === 'todos' ? '#ffffff' : 'var(--dk-tx-4b5563, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  Todos ({totaisCertificados.total})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroCertificadoStatus('validos')}
                  style={{
                    padding: '6px 12px',
                    fontSize: 14,
                    fontWeight: 600,
                    borderRadius: 20,
                    border: '1px solid',
                    borderColor: filtroCertificadoStatus === 'validos' ? '#16a34a' : 'var(--dk-bd-e5e7eb, #e5e7eb)',
                    background: filtroCertificadoStatus === 'validos' ? '#16a34a' : 'var(--dk-bg-ffffff, #ffffff)',
                    color: filtroCertificadoStatus === 'validos' ? '#ffffff' : 'var(--dk-tx-4b5563, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  Válidos (&gt;30d)
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroCertificadoStatus('vencendo')}
                  style={{
                    padding: '6px 12px',
                    fontSize: 14,
                    fontWeight: 600,
                    borderRadius: 20,
                    border: '1px solid',
                    borderColor: filtroCertificadoStatus === 'vencendo' ? '#d97706' : 'var(--dk-bd-e5e7eb, #e5e7eb)',
                    background: filtroCertificadoStatus === 'vencendo' ? '#d97706' : 'var(--dk-bg-ffffff, #ffffff)',
                    color: filtroCertificadoStatus === 'vencendo' ? '#ffffff' : 'var(--dk-tx-4b5563, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  Vencendo em 30 dias ({totaisCertificados.vencendo30d})
                </button>
                {totaisCertificados.vencidos > 0 && (
                  <button
                    type="button"
                    onClick={() => setFiltroCertificadoStatus('vencidos')}
                    style={{
                      padding: '6px 12px',
                      fontSize: 14,
                      fontWeight: 600,
                      borderRadius: 20,
                      border: '1px solid',
                      borderColor: filtroCertificadoStatus === 'vencidos' ? '#dc2626' : 'var(--dk-bd-e5e7eb, #e5e7eb)',
                      background: filtroCertificadoStatus === 'vencidos' ? '#dc2626' : 'var(--dk-bg-ffffff, #ffffff)',
                      color: filtroCertificadoStatus === 'vencidos' ? '#ffffff' : 'var(--dk-tx-4b5563, #4b5563)',
                      cursor: 'pointer',
                    }}
                  >
                    Vencidos ({totaisCertificados.vencidos})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFiltroCertificadoStatus('procuracao')}
                  style={{
                    padding: '6px 12px',
                    fontSize: 14,
                    fontWeight: 600,
                    borderRadius: 20,
                    border: '1px solid',
                    borderColor: filtroCertificadoStatus === 'procuracao' ? '#2563eb' : 'var(--dk-bd-e5e7eb, #e5e7eb)',
                    background: filtroCertificadoStatus === 'procuracao' ? '#2563eb' : 'var(--dk-bg-ffffff, #ffffff)',
                    color: filtroCertificadoStatus === 'procuracao' ? '#ffffff' : 'var(--dk-tx-4b5563, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  Procuração ({totaisCertificados.comProcuracao})
                </button>
                <button
                  type="button"
                  onClick={() => setFiltroCertificadoStatus('sem_cert')}
                  style={{
                    padding: '6px 12px',
                    fontSize: 14,
                    fontWeight: 600,
                    borderRadius: 20,
                    border: '1px solid',
                    borderColor: filtroCertificadoStatus === 'sem_cert' ? '#4b5563' : 'var(--dk-bd-e5e7eb, #e5e7eb)',
                    background: filtroCertificadoStatus === 'sem_cert' ? '#4b5563' : 'var(--dk-bg-ffffff, #ffffff)',
                    color: filtroCertificadoStatus === 'sem_cert' ? '#ffffff' : 'var(--dk-tx-4b5563, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  Sem Certificado ({totaisCertificados.semCert})
                </button>
              </div>

              {/* Busca e Ordenação */}
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div
                  className="search-bar"
                  style={{
                    background: 'var(--dk-bg-f9fafb, #f9fafb)',
                    border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
                    borderRadius: 10,
                    padding: '7px 12px',
                    width: 260,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Search size={14} style={{ color: 'var(--dk-tx-6b7280, #6b7280)' }} />
                  <input
                    value={buscaCertificadoTexto}
                    onChange={(e) => setBuscaCertificadoTexto(e.target.value)}
                    placeholder="Filtrar por empresa, CNPJ ou titular..."
                    style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: 14, width: '100%' }}
                  />
                  {buscaCertificadoTexto && (
                    <button
                      type="button"
                      onClick={() => setBuscaCertificadoTexto('')}
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 0 }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <select
                  value={ordemCertificado}
                  onChange={(e: any) => setOrdemCertificado(e.target.value)}
                  style={{
                    padding: '7px 10px',
                    fontSize: 14,
                    border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
                    borderRadius: 10,
                    background: 'var(--dk-bg-ffffff, #ffffff)',
                    color: 'var(--dk-tx-374151, #374151)',
                    outline: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <option value="validade_asc">Validade: Mais próximos do fim</option>
                  <option value="validade_desc">Validade: Mais distantes</option>
                  <option value="nome_asc">Razão Social (A-Z)</option>
                  <option value="cnpj_asc">CNPJ (Crescente)</option>
                </select>
              </div>
            </div>

            {/* Tabela de Controle de Certificados */}
            <div style={{ overflowX: 'auto', border: '1px solid var(--dk-bd-e5e7eb, #e5e7eb)', borderRadius: 12 }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14.5 }}>
                <thead>
                  <tr style={{ background: 'var(--dk-bg-f8fafc, #f8fafc)', borderBottom: '1px solid var(--dk-bd-e5e7eb, #e5e7eb)', textAlign: 'left' }}>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--dk-tx-475569, #475569)' }}>Empresa</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--dk-tx-475569, #475569)' }}>Cobertura & Modalidade</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--dk-tx-475569, #475569)' }}>Titular ICP-Brasil</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--dk-tx-475569, #475569)' }}>Validade do Certificado</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--dk-tx-475569, #475569)' }}>Situação</th>
                    <th style={{ padding: '12px 16px', fontWeight: 600, color: 'var(--dk-tx-475569, #475569)', textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {empresasCertificadosFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ padding: 40, textAlign: 'center', color: 'var(--dk-tx-64748b, #64748b)' }}>
                        Nenhuma empresa encontrada com os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    empresasCertificadosFiltradas.map((emp) => {
                      const agora = Date.now();
                      const dtValidade = emp.certValidoAte ? new Date(emp.certValidoAte) : null;
                      const diasRestantes = dtValidade ? Math.ceil((dtValidade.getTime() - agora) / (1000 * 60 * 60 * 24)) : null;

                      let statusBadge = null;
                      if (dtValidade && diasRestantes !== null) {
                        if (diasRestantes < 0) {
                          statusBadge = (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, fontSize: 13.5, fontWeight: 600, background: 'var(--dk-bg-fef2f2, #fef2f2)', color: 'var(--dk-tx-b91c1c, #b91c1c)', border: '1px solid var(--dk-bd-fecaca, #fecaca)' }}>
                              <AlertCircle size={12} /> Expirado há {Math.abs(diasRestantes)}d
                            </span>
                          );
                        } else if (diasRestantes <= 30) {
                          statusBadge = (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, fontSize: 13.5, fontWeight: 600, background: 'var(--dk-bg-fffbeb, #fffbeb)', color: 'var(--dk-tx-b45309, #b45309)', border: '1px solid var(--dk-bd-fde68a, #fde68a)' }}>
                              <Clock size={12} /> Vence em {diasRestantes}d
                            </span>
                          );
                        } else {
                          statusBadge = (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, fontSize: 13.5, fontWeight: 600, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', color: 'var(--dk-tx-166534, #166534)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)' }}>
                              <CheckCircle2 size={12} /> Válido ({diasRestantes}d)
                            </span>
                          );
                        }
                      } else if (emp.certificado === 'escritorio' || emp.procuracaoStatus === 'ativa') {
                        statusBadge = (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, fontSize: 13.5, fontWeight: 600, background: 'var(--dk-bg-eff6ff, #eff6ff)', color: 'var(--dk-tx-1e40af, #1e40af)', border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)' }}>
                            <FileText size={12} /> Procuração Ativa
                          </span>
                        );
                      } else {
                        statusBadge = (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, fontSize: 13.5, fontWeight: 600, background: 'var(--dk-bg-f1f5f9, #f1f5f9)', color: 'var(--dk-tx-64748b, #64748b)', border: '1px solid var(--dk-bd-cbd5e1, #cbd5e1)' }}>
                            Pendente
                          </span>
                        );
                      }

                      return (
                        <tr key={emp.id} style={{ borderBottom: '1px solid var(--dk-bd-f1f5f9, #f1f5f9)' }}>
                          <td style={{ padding: '12px 16px' }}>
                            <div style={{ fontWeight: 600, color: 'var(--dk-tx-0f172a, #0f172a)', marginBottom: 2 }}>{emp.razaoSocial}</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--dk-tx-64748b, #64748b)' }}>
                              <span>CNPJ: {emp.cnpj}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(emp.cnpj);
                                  toast.success('CNPJ copiado!');
                                }}
                                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0, color: '#94a3b8' }}
                                title="Copiar CNPJ"
                              >
                                <Copy size={11} />
                              </button>
                            </div>
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            {emp.certValidoAte ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <ShieldCheck size={15} color="#16a34a" />
                                <div>
                                  <div style={{ fontWeight: 600, color: 'var(--dk-tx-166534, #166534)', fontSize: 14 }}>A1 no Cofre Seguro</div>
                                  <div style={{ fontSize: 13, color: 'var(--dk-tx-64748b, #64748b)' }}>Criptografia AES-256</div>
                                </div>
                              </div>
                            ) : emp.certificado === 'escritorio' || emp.procuracaoStatus === 'ativa' ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <FileText size={15} color="#2563eb" />
                                <div>
                                  <div style={{ fontWeight: 600, color: 'var(--dk-tx-1e40af, #1e40af)', fontSize: 14 }}>Procuração Eletrônica</div>
                                  <div style={{ fontSize: 13, color: 'var(--dk-tx-64748b, #64748b)' }}>Certificado do Escritório</div>
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <AlertCircle size={15} color="#94a3b8" />
                                <span style={{ fontSize: 14, color: 'var(--dk-tx-64748b, #64748b)' }}>Sem certificado</span>
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px', fontSize: 14, color: 'var(--dk-tx-334155, #334155)' }}>
                            {emp.certTitular ? (
                              <span title={emp.certTitular} style={{ display: 'block', maxWidth: 220, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {emp.certTitular}
                              </span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px', fontSize: 14 }}>
                            {dtValidade ? (
                              <div>
                                <span style={{ fontWeight: 500, color: 'var(--dk-tx-0f172a, #0f172a)' }}>{dtValidade.toLocaleDateString('pt-BR')}</span>
                              </div>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>Não informado</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 16px' }}>
                            {statusBadge}
                          </td>
                          <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => setEmpresaCertificadoModal(emp)}
                                className="btn btn-secondary btn-sm"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13.5, padding: '4px 8px' }}
                              >
                                <KeyRound size={12} /> {emp.certValidoAte ? 'Trocar A1' : 'Subir A1'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEmpresaIdSelecionada(emp.id);
                                  setAbaPrincipal('recebidas');
                                }}
                                className="btn btn-secondary btn-sm"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13.5, padding: '4px 8px' }}
                              >
                                Ver Notas <ChevronRight size={12} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : abaPrincipal === 'logs' ? (
          /* =========================================================================
             VISÃO 4: HISTÓRICO E LOGS DE MONITORAMENTO FISCAL
             ========================================================================= */
          <NfeMonitorLogsPainel
            empresaIdSelecionada={empresaIdSelecionada}
            ehHorarioNoturno={ehHorarioNoturno}
          />
        ) : (
          /* =========================================================================
             VISÃO 2: CARTEIRA DE EMPRESAS (MONITORADAS)
             ========================================================================= */
          <div
            style={{
              background: 'var(--dk-bg-ffffff, #fff)',
              border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
              borderRadius: 20,
              padding: 24,
              boxShadow: '0 4px 6px -1px rgba(0,0,0,0.02)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 14 }}>
              <div>
                <h3 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-171717, #171717)', margin: '0 0 4px' }}>
                  Carteira de Clientes & Empresas Monitoradas
                </h3>
                <p style={{ fontSize: 14.5, color: 'var(--dk-tx-525252, #525252)', margin: 0 }}>
                  Acompanhe a situação do certificado A1, procuração eletrônica e auto-monitoramento de todas as empresas cadastradas.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <div
                  className="search-bar"
                  style={{
                    background: 'var(--dk-bg-f9fafb, #f9fafb)',
                    border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
                    borderRadius: 10,
                    padding: '8px 12px',
                    width: 280,
                  }}
                >
                  <Search size={14} style={{ color: 'var(--dk-tx-525252, #525252)' }} />
                  <input
                    placeholder="Filtrar por nome ou CNPJ..."
                    value={filtroEmpresaTexto}
                    onChange={e => setFiltroEmpresaTexto(e.target.value)}
                  />
                </div>

                <button
                  className="btn"
                  style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, padding: '9px 16px', fontSize: 14.5, fontWeight: 500 }}
                  onClick={() => setShowCadastrarCnpjModal(true)}
                >
                  + Cadastrar CNPJ
                </button>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th>CNPJ</th>
                    <th>Certificado / Procuração</th>
                    <th>Auto-Monitor</th>
                    <th>Janela Noturna</th>
                    <th>Notas</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {empresasFiltradas.map(emp => (
                    <tr key={emp.id}>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--dk-tx-171717, #171717)' }}>{emp.razaoSocial}</div>
                        {emp.nomeFantasia && emp.nomeFantasia !== emp.razaoSocial && (
                          <div style={{ fontSize: 13.5, color: 'var(--dk-tx-525252, #525252)' }}>{emp.nomeFantasia}</div>
                        )}
                      </td>
                      <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: 14, color: 'var(--dk-tx-525252, #525252)' }}>{formatCnpj(emp.cnpj)}</td>
                      <td>
                        {emp.certificado === 'propria' ? (
                          <span className="badge badge-green">A1 Próprio ({formatData(emp.certValidoAte)})</span>
                        ) : emp.certificado === 'escritorio' ? (
                          <span className="badge badge-green">Procuração Ativa</span>
                        ) : (
                          <span className="badge badge-red">Sem Certificado</span>
                        )}
                      </td>
                      <td>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 14 }}>
                          <input
                            type="checkbox"
                            checked={emp.monitor?.ativo !== false}
                            onChange={e => handleToggleMonitor(emp.id, e.target.checked)}
                            style={{ cursor: 'pointer', accentColor: '#15803d' }}
                          />
                          <span>{emp.monitor?.ativo !== false ? 'Ativo' : 'Pausado'}</span>
                        </label>
                      </td>
                      <td>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 14 }}>
                          <input
                            type="checkbox"
                            checked={emp.monitor?.apenasNoturno ?? false}
                            onChange={e => handleToggleNoturno(emp.id, e.target.checked)}
                            style={{ cursor: 'pointer', accentColor: '#6366f1' }}
                          />
                          <span>{emp.monitor?.apenasNoturno ? '22h–05h' : '24h'}</span>
                        </label>
                      </td>
                      <td style={{ fontWeight: 600, fontSize: 15, color: 'var(--dk-tx-171717, #171717)' }}>{emp.totalNotas}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ background: '#600000', borderColor: '#600000', fontSize: 14, padding: '4px 10px' }}
                            onClick={() => {
                              setEmpresaIdSelecionada(emp.id);
                              sessionStorage.setItem('cf_nfe_empresa_id', emp.id);
                              setAbaPrincipal('recebidas');
                            }}
                          >
                            Acessar Notas
                          </button>

                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: 14, padding: '4px 8px' }}
                            onClick={() => setEmpresaCertificadoModal(emp)}
                          >
                            Certificado
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          MODAIS INTEGRADOS (COM PROTEÇÃO CONTRA CLIQUE FORA)
          ========================================================================= */}

      {/* MODAL DE DETALHES DA NOTA */}
      {notaDetalhe && (
        <div className="modal-overlay" style={{ background: 'rgba(0,0,0,0.6)', zIndex: 9999 }}>
          <div className="modal" style={{ maxWidth: 640, width: '95%', background: 'var(--dk-bg-ffffff, #ffffff)', borderRadius: 16, padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--dk-bg-fafafa, #fafafa)' }}>
              <div>
                <h3 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-111827, #111827)', margin: 0 }}>
                  NF-e {notaDetalhe.numero || 'Sem número'} {notaDetalhe.serie ? `(Série ${notaDetalhe.serie})` : ''}
                </h3>
                <span style={{ fontSize: 14, color: 'var(--dk-tx-525252, #525252)' }}>
                  Detalhes do Documento Fiscal Eletrônico
                </span>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setNotaDetalhe(null)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--dk-tx-525252, #525252)' }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: 24 }}>
              {/* Chave de Acesso */}
              <div style={{ marginBottom: 20 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--dk-tx-525252, #525252)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
                  Chave de Acesso (44 dígitos)
                </label>
                <div style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'var(--dk-bg-f9fafb, #f9fafb)', padding: '10px 14px', borderRadius: 8,
                  border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', marginTop: 4
                }}>
                  <span style={{ fontFamily: 'monospace', fontSize: 14.5, color: 'var(--dk-tx-111827, #111827)', letterSpacing: '.03em', wordBreak: 'break-all' }}>
                    {formatChave(notaDetalhe.chaveAcesso)}
                  </span>
                  <button
                    onClick={() => handleCopiarChave(notaDetalhe.chaveAcesso)}
                    className="btn btn-secondary btn-sm"
                    style={{ marginLeft: 10, padding: '4px 8px', fontSize: 14 }}
                    title="Copiar chave"
                  >
                    {copiadoChave ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                  </button>
                </div>
              </div>

              {/* Informações da Nota */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div>
                  <div style={{ fontSize: 13, color: 'var(--dk-tx-6b7280, #6b7280)', textTransform: 'uppercase', fontWeight: 600 }}>Emitente (Fornecedor)</div>
                  <div style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--dk-tx-111827, #111827)', marginTop: 2 }}>{notaDetalhe.emitenteNome}</div>
                  <div style={{ fontSize: 14, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: 'var(--dk-tx-6b7280, #6b7280)' }}>CNPJ: {formatCnpj(notaDetalhe.emitenteCnpj)}</div>
                </div>

                <div>
                  <div style={{ fontSize: 13, color: 'var(--dk-tx-6b7280, #6b7280)', textTransform: 'uppercase', fontWeight: 600 }}>Valor Total da NF</div>
                  <div style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-16a34a, #16a34a)', marginTop: 2 }}>
                    {fmt.currency(notaDetalhe.valorNf)}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: 13, color: 'var(--dk-tx-6b7280, #6b7280)', textTransform: 'uppercase', fontWeight: 600 }}>Data de Emissão</div>
                  <div style={{ fontSize: 15, color: 'var(--dk-tx-111827, #111827)', marginTop: 2 }}>{formatData(notaDetalhe.dataEmissao)}</div>
                </div>

                <div>
                  <div style={{ fontSize: 13, color: 'var(--dk-tx-6b7280, #6b7280)', textTransform: 'uppercase', fontWeight: 600 }}>Situação SEFAZ</div>
                  <div style={{ marginTop: 2 }}>
                    {notaDetalhe.situacao === 'autorizada' ? (
                      <span className="badge badge-green">Autorizada</span>
                    ) : notaDetalhe.situacao === 'cancelada' ? (
                      <span className="badge badge-red">Cancelada</span>
                    ) : (
                      <span className="badge badge-yellow">{notaDetalhe.situacao}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Ações dentro do modal */}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', paddingTop: 16, borderTop: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)' }}>
                {notaDetalhe.possuiXml ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleBaixarXml(notaDetalhe.id, notaDetalhe.numero)}
                      className="btn btn-secondary"
                      style={{ fontSize: 14.5 }}
                    >
                      <Download size={13} style={{ marginRight: 6 }} /> Baixar XML
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAbrirPdf(notaDetalhe.id)}
                      className="btn btn-secondary"
                      style={{ fontSize: 14.5 }}
                    >
                      <FileText size={13} style={{ marginRight: 6 }} /> Visualizar DANFE (PDF)
                    </button>
                  </>
                ) : (
                  podeDarCiencia(notaDetalhe) && (
                    <button
                      type="button"
                      onClick={() => {
                        manifestarNota(notaDetalhe.chaveAcesso, '210210');
                        setNotaDetalhe(null);
                      }}
                      className="btn"
                      style={{ background: '#600000', color: '#fff', fontSize: 14.5 }}
                    >
                      Dar Ciência da Operação
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={() => setNotaDetalhe(null)}
                  className="btn btn-secondary"
                  style={{ fontSize: 14.5 }}
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Certificado Digital */}
      {empresaCertificadoModal && (
        <NfeCertificadoModal
          empresaId={empresaCertificadoModal.id}
          empresaNome={empresaCertificadoModal.razaoSocial}
          empresaCnpj={empresaCertificadoModal.cnpj}
          onClose={() => setEmpresaCertificadoModal(null)}
          onAtualizado={carregarEmpresas}
        />
      )}

      {/* Modal de Situação Federal / CND */}
      {showCndModal && empresaAtual && (
        <CertidaoFederalModal
          empresaIdInicial={empresaAtual.id}
          empresas={empresas.map(e => ({ id: e.id, nome: e.razaoSocial, cnpj: e.cnpj }))}
          onFechar={() => setShowCndModal(false)}
        />
      )}

      {/* Modal DIFAL */}
      {showDifalModal && empresaAtual && (
        <NfeDifalModal
          empresaId={empresaAtual.id}
          empresaNome={empresaAtual.razaoSocial}
          cnpj={empresaAtual.cnpj}
          onClose={() => setShowDifalModal(false)}
        />
      )}

      {/* Modal API de Integração */}
      {showIntegracaoModal && empresaAtual && (
        <NfeIntegracaoModal
          empresaId={empresaAtual.id}
          empresaNome={empresaAtual.razaoSocial}
          cnpj={empresaAtual.cnpj}
          onClose={() => setShowIntegracaoModal(false)}
        />
      )}

      {/* Modal Importação de XMLs */}
      {showImportarModal && empresaAtual && (
        <NfeImportarXmlModal
          empresaId={empresaAtual.id}
          empresaNome={empresaAtual.razaoSocial}
          onClose={() => setShowImportarModal(false)}
          onConcluido={() => {
            setShowImportarModal(false);
            if (empresaIdSelecionada) carregarNotas(empresaIdSelecionada);
          }}
        />
      )}

      {/* Modal de Trocar Empresa */}
      {showTrocarEmpresaModal && (
        <div
          className="modal-overlay"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.45)',
            backdropFilter: 'blur(3px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            className="modal"
            style={{
              maxWidth: 820,
              width: '100%',
              background: 'var(--dk-bg-ffffff, #fff)',
              borderRadius: 20,
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
              overflow: 'hidden',
              border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '90vh',
            }}
          >
            {/* Header do Modal */}
            <div
              style={{
                padding: '24px 28px 20px',
                borderBottom: '1px solid var(--dk-bd-f0f0f0, #f0f0f0)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 16,
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--dk-tx-600000, #600000)', marginBottom: 4 }}>
                  Módulo Fiscal • Carteira SEFAZ
                </div>
                <h3 style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-000000, #000)', margin: '0 0 4px', lineHeight: 1.1 }}>
                  Escolha a Empresa para Operar NF-e
                </h3>
                <p style={{ fontSize: 14.5, color: 'var(--dk-tx-525252, #525252)', margin: 0 }}>
                  Selecione qualquer cliente cadastrado para consultar notas destinadas (compras), emitidas (vendas) e manifestação.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTrocarEmpresaModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: 20,
                  cursor: 'pointer',
                  color: '#9ca3af',
                  padding: 4,
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            </div>

            {/* Barra de Busca */}
            <div style={{ padding: '16px 28px 12px', background: 'var(--dk-bg-fafafa, #fafafa)', borderBottom: '1px solid var(--dk-bd-f0f0f0, #f0f0f0)' }}>
              <div
                className="search-bar"
                style={{
                  background: 'var(--dk-bg-ffffff, #fff)',
                  border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)',
                  borderRadius: 12,
                  padding: '9px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <Search size={16} style={{ color: 'var(--dk-tx-525252, #525252)', flexShrink: 0 }} />
                <input
                  placeholder="Pesquisar por razão social, nome fantasia ou CNPJ..."
                  value={buscaModalEmpresa}
                  onChange={e => setBuscaModalEmpresa(e.target.value)}
                  style={{ border: 'none', outline: 'none', width: '100%', fontSize: 15 }}
                  autoFocus
                />
                {buscaModalEmpresa && (
                  <button
                    type="button"
                    onClick={() => setBuscaModalEmpresa('')}
                    style={{ background: 'none', border: 'none', color: '#9ca3af', cursor: 'pointer', fontSize: 14 }}
                  >
                    Limpar
                  </button>
                )}
              </div>
              <div style={{ marginTop: 8, fontSize: 14, color: 'var(--dk-tx-71717a, #71717a)', display: 'flex', justifyContent: 'space-between' }}>
                <span>
                  {empresasModalFiltradas.length} empresa(s) encontrada(s)
                </span>
                {empresaAtual && (
                  <span>
                    Empresa selecionada: <strong>{empresaAtual.razaoSocial}</strong>
                  </span>
                )}
              </div>
            </div>

            {/* Lista / Tabela de Empresas */}
            <div style={{ padding: '0 28px', overflowY: 'auto', flex: 1, maxHeight: 420 }}>
              {empresasModalFiltradas.length === 0 ? (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--dk-tx-525252, #525252)', fontSize: 15 }}>
                  Nenhuma empresa encontrada com os termos digitados.
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead style={{ position: 'sticky', top: 0, background: 'var(--dk-bg-ffffff, #fff)', zIndex: 1, borderBottom: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)' }}>
                    <tr>
                      <th style={{ padding: '12px 8px', textAlign: 'left', fontSize: 13.5, fontWeight: 600, color: 'var(--dk-tx-525252, #525252)', textTransform: 'uppercase' }}>Empresa</th>
                      <th style={{ padding: '12px 8px', textAlign: 'left', fontSize: 13.5, fontWeight: 600, color: 'var(--dk-tx-525252, #525252)', textTransform: 'uppercase' }}>CNPJ</th>
                      <th style={{ padding: '12px 8px', textAlign: 'left', fontSize: 13.5, fontWeight: 600, color: 'var(--dk-tx-525252, #525252)', textTransform: 'uppercase' }}>Certificado</th>
                      <th style={{ padding: '12px 8px', textAlign: 'left', fontSize: 13.5, fontWeight: 600, color: 'var(--dk-tx-525252, #525252)', textTransform: 'uppercase' }}>Notas</th>
                      <th style={{ padding: '12px 8px', textAlign: 'right', fontSize: 13.5, fontWeight: 600, color: 'var(--dk-tx-525252, #525252)', textTransform: 'uppercase' }}>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {empresasModalFiltradas.slice(0, 100).map(emp => {
                      const isAtual = emp.id === empresaIdSelecionada;
                      return (
                        <tr
                          key={emp.id}
                          style={{
                            borderBottom: '1px solid var(--dk-bd-f4f4f5, #f4f4f5)',
                            cursor: 'pointer',
                            background: isAtual ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : 'transparent',
                          }}
                          onClick={() => {
                            setEmpresaIdSelecionada(emp.id);
                            sessionStorage.setItem('cf_nfe_empresa_id', emp.id);
                            setShowTrocarEmpresaModal(false);
                            carregarNotas(emp.id);
                          }}
                        >
                          <td style={{ padding: '12px 8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontWeight: 600, fontSize: 15, color: 'var(--dk-tx-171717, #171717)' }}>{emp.razaoSocial}</span>
                              {isAtual && <span className="badge badge-green" style={{ fontSize: 12.5, padding: '2px 6px' }}>Atual</span>}
                            </div>
                            {emp.nomeFantasia && emp.nomeFantasia !== emp.razaoSocial && (
                              <div style={{ fontSize: 13.5, color: 'var(--dk-tx-525252, #525252)' }}>{emp.nomeFantasia}</div>
                            )}
                          </td>
                          <td style={{ padding: '12px 8px', fontFamily: 'monospace', fontSize: 14, color: 'var(--dk-tx-525252, #525252)' }}>
                            {formatCnpj(emp.cnpj)}
                          </td>
                          <td style={{ padding: '12px 8px' }}>
                            {emp.certificado === 'propria' ? (
                              <span className="badge badge-green" style={{ fontSize: 13 }}>A1 Próprio</span>
                            ) : emp.certificado === 'escritorio' ? (
                              <span className="badge badge-green" style={{ fontSize: 13 }}>Procuração</span>
                            ) : (
                              <span className="badge" style={{ background: 'var(--dk-bg-fef2f2, #fef2f2)', color: 'var(--dk-tx-991b1b, #991b1b)', fontSize: 13 }}>Sem Certificado</span>
                            )}
                          </td>
                          <td style={{ padding: '12px 8px', fontSize: 14.5, color: 'var(--dk-tx-171717, #171717)', fontWeight: 600 }}>
                            {emp.totalNotas}
                          </td>
                          <td style={{ padding: '12px 8px', textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{
                                background: isAtual ? '#15803d' : '#600000',
                                borderColor: isAtual ? '#15803d' : '#600000',
                                fontSize: 14,
                                padding: '4px 12px',
                              }}
                              onClick={ev => {
                                ev.stopPropagation();
                                setEmpresaIdSelecionada(emp.id);
                                sessionStorage.setItem('cf_nfe_empresa_id', emp.id);
                                setShowTrocarEmpresaModal(false);
                                carregarNotas(emp.id);
                              }}
                            >
                              {isAtual ? 'Selecionada' : 'Selecionar'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer do Modal */}
            <div
              style={{
                padding: '16px 28px',
                borderTop: '1px solid var(--dk-bd-f0f0f0, #f0f0f0)',
                background: 'var(--dk-bg-fafafa, #fafafa)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e5e5e5, #e5e5e5)', fontSize: 14.5 }}
                onClick={() => {
                  setShowTrocarEmpresaModal(false);
                  setShowCadastrarCnpjModal(true);
                }}
              >
                + Cadastrar Novo CNPJ
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-d4d4d8, #d4d4d8)', fontSize: 14.5 }}
                onClick={() => setShowTrocarEmpresaModal(false)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cadastro de CNPJ / Importação de Carteira */}
      {showCadastrarCnpjModal && (
        <CadastrarCnpjModal
          onFechar={() => setShowCadastrarCnpjModal(false)}
          onEmpresaCadastrada={carregarEmpresas}
        />
      )}

      {/* Modal de Importação de NF-e Recebida para Fornecedor + Contas a Pagar */}
      {notaParaPagar && (
        <ImportarNotaPagarModal
          nota={notaParaPagar}
          onFechar={() => setNotaParaPagar(null)}
          onImportado={({ chaveAcesso }) => {
            setChavesLancadasPagar(prev => new Set(prev).add(chaveAcesso));
          }}
        />
      )}
    </>
  );
}
