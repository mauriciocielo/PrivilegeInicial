'use client';
import painel from './NfsePainel.module.css';
import NfseHistoricoLotes from './NfseHistoricoLotes';
import { conciliarItem, podeRetomar, type LoteSalvo } from '../lib/nfse/lote-persistido';
import { useState, useEffect, useMemo, useCallback, useRef, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import {
  store, type NfsE, type Cliente, type Empresa, type Portador, type PlanoConta, uid,
} from '../lib/store';
import { fmt } from '../lib/reports';
import { redirectToWhatsAppShare } from '@/lib/whatsapp-share';
import { toast } from 'sonner';
import { confirmAsync } from './ConfirmProvider';
import type { NfseConfigResposta } from './NfseConfigModal';
import type { EmpresaEmissora } from './NfseEmissoresModal';
import { formatarCnpj } from '../lib/nfse/emissor';
import { useAcessoNfse, type EmpresaLiberada } from '../lib/nfse/use-acesso-nfse';
import ComercialExportBar from './ComercialExportBar';
import { base64ToUint8Array, criarZipBlobClient, type ArquivoZipClient } from '../lib/nfse/zip-client';
import NfseFinanceiroCampos, { financeiroInvalido, type FinanceiroNota } from './NfseFinanceiroCampos';
import { gerarBoletoSicoob } from '../lib/cnab/boleto-sicoob';
import { MOTIVOS_CANCELAMENTO, MOTIVOS_SUBSTITUICAO, TIPOS_NOTA_CREDITO, TIPOS_NOTA_DEBITO, apenasDigitos, cnpjValido, enderecoObraCompleto, enderecoTomadorCompleto, exigeAliquotaNaDps, hojeBrasilia, NOME_CONSUMIDOR_NAO_IDENTIFICADO, notaSemTomador, servicoExigeObra } from '../lib/nfse/dps';
import { diagnosticarErroNfse } from '../lib/nfse/erros-acionaveis';
import { copiarParaCompetencia, estimarValoresNota, existeNotaIgual, type DadosCopiaveis } from '../lib/nfse/lote';
import NfseServicoPicker from './NfseServicoPicker';
import type { CnaeEmpresa } from '../lib/nfse/cnae-servicos';
import PaginationBar from './ui/PaginationBar';
import { TableSkeleton } from './ui';

// Modais e painéis secundários carregados sob demanda (reduz bundle inicial da tela de NFS-e)
const NfseConfigModal = dynamic(() => import('./NfseConfigModal'), { ssr: false });
const NfseEmissoresModal = dynamic(() => import('./NfseEmissoresModal'), { ssr: false });
const NfseCertificadoClienteModal = dynamic(() => import('./NfseCertificadoClienteModal'), { ssr: false });
const NfseAcessoClienteModal = dynamic(() => import('./NfseAcessoClienteModal'), { ssr: false });
const NfseCopiarModal = dynamic(() => import('./NfseCopiarModal'), { ssr: false });
const NfseImportarModal = dynamic(() => import('./NfseImportarModal'), { ssr: false });
const NfseRecorrenciasModal = dynamic(() => import('./NfseRecorrenciasModal'), { ssr: false });
const ImportarNotaPagarModal = dynamic(() => import('./ImportarNotaPagarModal'), { ssr: false });
import type { NotaParaImportarPagar } from './ImportarNotaPagarModal';
const BoletoSicoobOficial = dynamic(() => import('./BoletoSicoobOficial'), { ssr: false });
const NfseBuscarNotasModal = dynamic(() => import('./NfseBuscarNotasModal'), { ssr: false });
const CertidaoFederalModal = dynamic(() => import('./CertidaoFederalModal'), { ssr: false });
const NfseInsights = dynamic(() => import('./NfseInsights'), { ssr: false });
const NfseRelatorios = dynamic(() => import('./NfseRelatorios'), { ssr: false });
import {
  Search, Download, FileCode, FileText, ArrowLeft, ArrowLeftRight, RefreshCw, Sparkles,
  ChevronDown, ChevronRight, SlidersHorizontal, Settings, Plus, KeyRound, Users, Trash2,
  CheckCircle2, AlertTriangle, ShieldCheck, Copy, UploadCloud, CalendarClock,
  Inbox, Clock, XCircle, ReceiptText, FileSpreadsheet, Printer, Archive, Layers
} from 'lucide-react';
import {
  SEM_RETENCAO, TRIBUTOS_RETIDOS, calcularRetidos, escolherRegra, percentuaisDosValores, totalRetidoFederal, type ValoresRetidos,
} from '../lib/nfse/retencao';
import { formatarCpfCnpj } from '../lib/formatar-documento';

import WhatsAppIcon from './WhatsAppIcon';

/** "2026-11" → "11/2026" */
const competenciaBr = (c?: string | null) => (c && /^\d{4}-\d{2}/.test(c) ? `${c.slice(5, 7)}/${c.slice(0, 4)}` : c || '—');

type ModalMode = 'novo' | 'ver' | null;
type PapelFiltro = 'prestadas' | 'tomadas';

type ResultadoEnvio =
  | { resultado: 'autorizada'; nota: NfsE; recuperada: boolean; alertas: string[] }
  | { resultado: 'rejeitada' | 'incerta'; mensagem: string };

const secaoStyle = { background: 'var(--bg-card2)', borderRadius: 8, padding: 14, marginBottom: 16, border: '1px solid var(--border-light)' };

const itemMenuDropdownStyle: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  padding: '9px 14px',
  borderRadius: 8,
  fontSize: 14.5,
  fontWeight: 500,
  color: 'var(--dk-tx-1f2937, #1f2937)',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  textAlign: 'left',
  cursor: 'pointer',
  transition: 'background 0.15s ease',
};

const AVISO_FALE_COM_ESCRITORIO = 'O escritório ainda precisa concluir a configuração desta empresa para emitir.';

// A tela de NFS-e opera de forma independente da empresa global selecionada no sistema.
const CHAVE_EMISSOR_NFSE = 'cf_nfse_emissor_proprio';

type EmpresaNfseSelecionada = Pick<Empresa, 'id' | 'razaoSocial' | 'nomeFantasia' | 'cnpj'>;

function lerEmissorProprio(): EmpresaNfseSelecionada | null {
  try {
    return JSON.parse(sessionStorage.getItem(CHAVE_EMISSOR_NFSE) || 'null');
  } catch {
    return null;
  }
}

// Notas anteriores à integração foram geradas pela simulação: nunca passaram pelo Sefin.
const ehSimulada = (n: NfsE) => n.status !== 'rascunho' && !n.chaveAcesso;

/**
 * Cartão de resumo no mesmo padrão do Dashboard Fiscal / NF-e Destinadas:
 * rótulo em caixa alta, número em sans-serif e, se clicável, filtra a lista ao ser pressionado.
 */
function CartaoResumoNfse({ rotulo, valor, sub, acento, badge, icone, tomIcone = 'burgundy', obsidian = false, onClick }: {
  rotulo: string;
  valor: string | number;
  sub: string;
  acento?: string;
  badge?: { texto: string; cor: string; fundo: string } | null;
  icone?: ReactNode;
  tomIcone?: 'green' | 'blue' | 'gold' | 'burgundy' | 'obsidian';
  obsidian?: boolean;
  onClick?: () => void;
}) {
  const interativo = !!onClick;
  return (
    <div
      onClick={onClick}
      role={interativo ? 'button' : undefined}
      tabIndex={interativo ? 0 : undefined}
      onKeyDown={e => { if (interativo && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick!(); } }}
      className={obsidian ? 'saas-obsidian-card' : 'saas-bento-kpi-card'}
      style={{
        cursor: interativo ? 'pointer' : 'default',
      }}
    >
      <div className="saas-bento-kpi-top">
        <span
          className={obsidian ? undefined : 'saas-bento-kpi-label'}
          style={obsidian ? { fontSize: 11.5, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#dfd0ad' } : undefined}
        >
          {rotulo}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {badge && (
            <span style={{ background: badge.fundo, color: badge.cor, fontSize: 11.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap' }}>
              {badge.texto}
            </span>
          )}
          {icone && (
            <span className={`saas-icon-box ${obsidian ? 'obsidian' : tomIcone}`}>
              {icone}
            </span>
          )}
        </div>
      </div>
      <div
        className={obsidian ? undefined : 'saas-bento-kpi-val'}
        style={
          obsidian
            ? { fontSize: 25, fontWeight: 700, letterSpacing: '-0.025em', color: '#ffffff', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }
            : acento
            ? { color: acento }
            : undefined
        }
      >
        {valor}
      </div>
      <div style={{ fontSize: 13, color: obsidian ? '#b5b2a8' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>{sub}</div>
    </div>
  );
}

/**
 * Grupo opcional do formulário da nota (dedução, ISS retido, retenções federais):
 * uma caixa de marcação com explicação; os campos só aparecem quando o grupo se aplica.
 */
/**
 * Parte do formulário que só aparece quando é preciso: fechada, mostra uma linha com o resumo.
 * `forcado` mantém aberta quando a nota exige (ex.: ISS retido pede o endereço do tomador).
 */
function MaisDetalhes({ aberto, forcado, onAlternar, rotulo, resumo, children }: {
  aberto: boolean;
  forcado?: boolean;
  onAlternar: () => void;
  rotulo: string;
  resumo?: ReactNode;
  children: ReactNode;
}) {
  const visivel = aberto || !!forcado;
  return (
    <div style={{ marginTop: 6 }}>
      <button
        type="button"
        onClick={onAlternar}
        disabled={forcado}
        aria-expanded={visivel}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left',
          background: 'none', border: 'none', padding: '6px 0', cursor: forcado ? 'default' : 'pointer',
          fontSize: 14.5, fontWeight: 600, color: 'var(--dk-tx-374151, #374151)',
        }}
      >
        {visivel ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        <span style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{rotulo}</span>
        {!visivel && resumo && <span style={{ flex: 1, fontWeight: 400, color: 'var(--text-muted)', fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>· {resumo}</span>}
      </button>
      {visivel && <div style={{ marginTop: 8 }}>{children}</div>}
    </div>
  );
}

function OpcaoNota({ marcado, onAlterar, titulo, descricao, desabilitado, children }: {
  marcado: boolean;
  onAlterar: (marcado: boolean) => void;
  titulo: string;
  descricao: string;
  desabilitado?: boolean;
  children?: ReactNode;
}) {
  return (
    <div style={{
      border: `1px solid ${marcado ? 'var(--accent-border)' : 'var(--border)'}`,
      background: marcado ? 'var(--dk-bg-ffffff, #fff)' : 'transparent',
      borderRadius: 10,
      marginBottom: 10,
      opacity: desabilitado ? 0.6 : 1,
    }}>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', cursor: desabilitado ? 'not-allowed' : 'pointer' }}>
        <input
          type="checkbox"
          checked={marcado}
          disabled={desabilitado}
          onChange={e => onAlterar(e.target.checked)}
          style={{ marginTop: 3, width: 17, height: 17, accentColor: '#600000', flexShrink: 0 }}
        />
        <span>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{titulo}</span>
          <span style={{ display: 'block', fontSize: 13.5, color: 'var(--text-muted)', marginTop: 2 }}>{descricao}</span>
        </span>
      </label>
      {marcado && children && (
        <div style={{ padding: '0 14px 12px 41px' }}>{children}</div>
      )}
    </div>
  );
}

function ehNotaTomada(n: NfsE, cnpjEmpresa: string): boolean {
  if (n.status === 'rascunho') return false;
  const cnpjEmp = apenasDigitos(cnpjEmpresa || '');
  const cnpjPrest = apenasDigitos(n.prestadorCnpj || '');
  if (!cnpjEmp || !cnpjPrest) return false;
  return cnpjPrest !== cnpjEmp;
}

/** Tela de NFS-e independente da empresa selecionada no restante do sistema (para consultor/admin). Para cliente, trava na empresa dele. */
export default function NfsePainel({
  modoCliente: modoClienteProp = false,
  embutido = false,
  headerTabs,
  empresaInicialId,
  onEmpresaChange,
  onAbrirConsolidado,
  abrirNovaNotaAuto = false,
  onConsumirAbrirNovaNota,
}: {
  modoCliente?: boolean;
  embutido?: boolean;
  headerTabs?: ReactNode;
  empresaInicialId?: string;
  onEmpresaChange?: (empresaId: string) => void;
  onAbrirConsolidado?: () => void;
  abrirNovaNotaAuto?: boolean;
  onConsumirAbrirNovaNota?: () => void;
}) {
  const [ehClienteSessao, setEhClienteSessao] = useState(modoClienteProp);
  useEffect(() => {
    const u = store.getCurrentUser();
    if (u?.role === 'cliente') setEhClienteSessao(true);
  }, []);
  const modoCliente = modoClienteProp || ehClienteSessao;
  const [empresaId, setEmpresaId] = useState('');
  const [empresa, setEmpresa] = useState<Empresa | null>(null);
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
  const [empresasDisponiveis, setEmpresasDisponiveis] = useState<EmpresaEmissora[]>([]);
  const [buscaEmpresaRapida, setBuscaEmpresaRapida] = useState('');
  const [nfseList, setNfseList] = useState<NfsE[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [portadores, setPortadores] = useState<Portador[]>([]);
  const [planoContas, setPlanoContas] = useState<PlanoConta[]>([]);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [viewItem, setViewItem] = useState<NfsE | null>(null);

  // Filtros de visualização das notas já processadas em tela
  const [papelFiltro, setPapelFiltro] = useState<PapelFiltro>('prestadas');
  const [search, setSearch] = useState('');
  const [statusFiltro, setStatusFiltro] = useState<'' | 'rascunho' | 'emitida' | 'cancelada'>('');
  const [mesFiltro, setMesFiltro] = useState<string>('');
  const [dataInicioFiltro, setDataInicioFiltro] = useState<string>('');
  const [dataFimFiltro, setDataFimFiltro] = useState<string>('');

  // Modal de exportação mensal (XML / PDF)
  const [showExportarModal, setShowExportarModal] = useState(false);
  const [mesExportacao, setMesExportacao] = useState<string>(hojeBrasilia().slice(0, 7));
  const [papelExportacao, setPapelExportacao] = useState<'prestadas' | 'tomadas' | 'todas'>('prestadas');
  const [formatoExportacao, setFormatoExportacao] = useState<'ambos' | 'xml' | 'pdf' | 'pdf_unico'>('ambos');
  const [incluirCanceladasExport, setIncluirCanceladasExport] = useState(false);
  const [exportando, setExportando] = useState(false);

  const [config, setConfig] = useState<NfseConfigResposta | null>(null);
  const [erroConfig, setErroConfig] = useState('');
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showMenuFerramentas, setShowMenuFerramentas] = useState(false);
  const menuFerramentasRef = useRef<HTMLDivElement>(null);
  const [showTrocaRapida, setShowTrocaRapida] = useState(false);
  const [buscaTrocaRapida, setBuscaTrocaRapida] = useState('');
  const trocaRapidaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fecharAoClicarFora = (e: MouseEvent) => {
      if (menuFerramentasRef.current && !menuFerramentasRef.current.contains(e.target as Node)) {
        setShowMenuFerramentas(false);
      }
      if (trocaRapidaRef.current && !trocaRapidaRef.current.contains(e.target as Node)) {
        setShowTrocaRapida(false);
      }
    };
    document.addEventListener('mousedown', fecharAoClicarFora);
    return () => document.removeEventListener('mousedown', fecharAoClicarFora);
  }, []);
  const [transmitindoId, setTransmitindoId] = useState<string | null>(null);
  const [showEmissoresModal, setShowEmissoresModal] = useState(false);
  const [showCertClienteModal, setShowCertClienteModal] = useState(false);
  const [showAcessoClienteModal, setShowAcessoClienteModal] = useState(false);
  const [showCopiarModal, setShowCopiarModal] = useState(false);
  const [showImportarModal, setShowImportarModal] = useState(false);
  const [showRecorrenciasModal, setShowRecorrenciasModal] = useState(false);
  const [notaTomadaParaPagar, setNotaTomadaParaPagar] = useState<NotaParaImportarPagar | null>(null);
  const [chavesTomadasLancadas, setChavesTomadasLancadas] = useState<Set<string>>(new Set());
  const [showCndModal, setShowCndModal] = useState(false);
  const [entregasMap, setEntregasMap] = useState<Record<string, { emailEnviadoEm: string | null; whatsappEnviadoEm: string | null; whatsappDestino: string | null }>>({});
  const [reenviandoWppId, setReenviandoWppId] = useState<string | null>(null);
  const [enviandoFechamentoWpp, setEnviandoFechamentoWpp] = useState(false);
  const [substituicaoForm, setSubstituicaoForm] = useState<{ chaveSubstituida: string; numeroSubstituida: string; codigoMotivo: string; motivo: string } | null>(null);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [progressoLote, setProgressoLote] = useState<{ feitas: number; total: number } | null>(null);
  const [revisaoLotes, setRevisaoLotes] = useState(0);
  const loteEmCurso = useRef(false);
  const pausarLote = useRef(false);

  const [cancelModal, setCancelModal] = useState<NfsE | null>(null);
  const [motivoCancel, setMotivoCancel] = useState(1);
  const [justificativaCancel, setJustificativaCancel] = useState('');
  const [exigeAnalise, setExigeAnalise] = useState(false);
  const [cancelando, setCancelando] = useState(false);

  const [form, setForm] = useState<Partial<NfsE>>({});
  const [showBuscarNotas, setShowBuscarNotas] = useState(false);
  const [buscaAdnBg, setBuscaAdnBg] = useState<{ empresaId: string; empresaNome: string; criadas: number } | null>(null);

  const iniciarBuscaAdnEmSegundoPlano = async (meses: number, reiniciar: boolean) => {
    if (!empresaId || buscaAdnBg) return;
    const empIdAlvo = empresaId;
    const empNomeAlvo = empresa?.nomeFantasia || empresa?.razaoSocial || 'Empresa';
    setBuscaAdnBg({ empresaId: empIdAlvo, empresaNome: empNomeAlvo, criadas: 0 });
    toast.info(`Buscando notas de ${empNomeAlvo} no ADN em segundo plano... Você pode continuar usando o sistema.`);

    let total = 0;
    let totalEmitidas = 0;
    let totalTomadas = 0;
    let fora = 0;
    let errosSeguidos = 0;

    try {
      for (let i = 0; i < 120; i++) {
        let res: Response;
        let dados: any = {};
        try {
          res = await fetch(`/api/nfse/emissores/${empIdAlvo}/notas`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ meses, reiniciar: i === 0 && reiniciar && errosSeguidos === 0 }),
          });
          dados = await res.json().catch(() => ({}));
        } catch {
          res = new Response(null, { status: 503 });
        }

        if (!res.ok) {
          const transitorio = res.status === 503 || res.status === 502 || res.status === 504 || res.status === 429;
          if (transitorio && errosSeguidos < 3) {
            errosSeguidos++;
            await new Promise(r => setTimeout(r, 2500 * errosSeguidos));
            i--; // repete a página continuando do último NSU salvo
            continue;
          }
          toast.error(`${dados.error || 'Erro ao buscar notas no ADN.'}${total > 0 ? ` Já trazidas: ${total}.` : ''}`);
          return;
        }
        errosSeguidos = 0;
        if (dados.notas?.length) {
          const locais = new Map(store.getNfsE(empIdAlvo).map(n => [n.id, n]));
          const mescladas: NfsE[] = dados.notas.map((n: NfsE) => ({ ...locais.get(n.id), ...n, createdAt: String(n.createdAt) }));
          store.saveManyNfsE(mescladas, true);
          setNfseList(prev => (empIdAlvo === empresaId ? store.getNfsE(empIdAlvo) : prev));
        }
        total += dados.criadas || 0;
        totalEmitidas += dados.criadasEmitidas || 0;
        totalTomadas += dados.criadasTomadas || 0;
        fora += dados.foraDoPeriodo || 0;
        setBuscaAdnBg({ empresaId: empIdAlvo, empresaNome: empNomeAlvo, criadas: total });

        if (!dados.temMais) {
          if (total > 0) {
            toast.success(`ADN (${empNomeAlvo}): ${total} nota(s) nova(s) (${totalEmitidas} emitidas, ${totalTomadas} tomadas).`);
          } else {
            toast.success(`ADN (${empNomeAlvo}): nenhuma nota nova neste período.${fora > 0 ? ` (${fora} mais antiga(s) fora do filtro)` : ''}`);
          }
          carregarConfig(empIdAlvo);
          return;
        }
      }
      toast.info(`ADN (${empNomeAlvo}): ${total} nota(s) lida(s). Clique novamente para continuar de onde parou.`);
    } catch {
      toast.error(`Conexão interrompida na busca do ADN (${empNomeAlvo}). Tente novamente para continuar.`);
    } finally {
      setBuscaAdnBg(null);
    }
  };
  const [percentuaisRetencao, setPercentuaisRetencao] = useState<ValoresRetidos>(SEM_RETENCAO);
  // Depois que a pessoa mexe nas retenções da nota, a regra não sobrescreve mais.
  const [retencaoManual, setRetencaoManual] = useState(false);
  // Grupos opcionais abertos pela pessoa. Também abrem sozinhos quando já há valor
  // (rascunho editado, nota copiada ou regra de retenção aplicada).
  const [deducaoAberta, setDeducaoAberta] = useState(false);
  const [retFederalAberta, setRetFederalAberta] = useState(false);
  const [regraAplicada, setRegraAplicada] = useState('');
  // Null enquanto a pessoa não digitar: vale o valor salvo na configuração do emissor.
  const [aliquotaSimplesDigitada, setAliquotaSimplesDigitada] = useState<string | null>(null);
  const [buscandoAliquotaSerpro, setBuscandoAliquotaSerpro] = useState(false);
  const [infoAliquotaSerpro, setInfoAliquotaSerpro] = useState<string | null>(null);
  const [buscandoTomador, setBuscandoTomador] = useState(false);
  const [origemEndereco, setOrigemEndereco] = useState('');
  // Só vale a resposta da última consulta: as anteriores podem chegar depois.
  const ultimaConsultaTomador = useRef('');

  const carregarListaEmissores = useCallback(async () => {
    if (modoCliente) return;
    try {
      const res = await fetch('/api/nfse/emissores');
      const dados = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(dados.empresas)) {
        setEmpresasDisponiveis(dados.empresas);
      }
    } catch {
      // Silencioso: o modal de emissores tenta novamente ao abrir
    }
  }, [modoCliente]);

  const carregarConfig = useCallback(async (eId: string) => {
    setConfig(null);
    setErroConfig('');
    try {
      const res = await fetch(`/api/empresas/${eId}/nfse-config`);
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) { setErroConfig(dados.error || 'Não foi possível carregar a configuração do Emissor Nacional.'); return; }
      setConfig(dados);
    } catch {
      setErroConfig('Sem conexão com o servidor para carregar a configuração do Emissor Nacional.');
    }
  }, []);

  const carregarNotasServidor = useCallback(async (eId: string) => {
    if (!eId) return;
    try {
      const res = await fetch(`/api/nfse/emissores/${eId}/notas`);
      const dados = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(dados.notas)) {
        const locais = new Map(store.getNfsE(eId).map(n => [n.id, n]));
        // Excluída aqui e ainda não apagada no servidor: não pode voltar para a lista.
        const excluidas = new Set(store.getDeletedRecords().filter(r => r.collection === 'cf_nfse').map(r => r.id));
        const mescladas: NfsE[] = dados.notas.filter((n: NfsE) => !excluidas.has(n.id)).map((n: NfsE) => ({
          ...locais.get(n.id),
          ...n,
          createdAt: String(n.createdAt),
        }));
        store.saveManyNfsE(mescladas, true);
        setNfseList(store.getNfsE(eId));
      }
    } catch {
      // Mantém a lista local se offline
    }
  }, []);

  // Busca automática e silenciosa no portal SEFIN (ADN) de novas notas emitidas e tomadas
  const sincronizarNotasAdnSilencioso = useCallback(async (eId: string) => {
    if (!eId) return;
    try {
      const res = await fetch(`/api/nfse/emissores/${eId}/notas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meses: 3 }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && (data.criadas > 0 || (Array.isArray(data.idsAlterados) && data.idsAlterados.length > 0))) {
        toast.success(`Busca automática: ${data.criadas || 0} nova(s) NFS-e identificada(s) no portal SEFIN!`);
        await carregarNotasServidor(eId);
      }
    } catch {
      // Silencioso em background
    }
  }, [carregarNotasServidor]);

  const load = useCallback((eId: string, dadosEmpresa?: EmpresaNfseSelecionada | null) => {
    if (!eId) return;
    setEmpresaId(eId);
    setNfseList(store.getNfsE(eId));
    setClientes(store.getClientes(eId).filter(c => c.ativo));
    setPortadores(store.getPortadores(eId).filter(p => p.ativo));
    setPlanoContas(store.getPlanoContas(eId).filter(p => p.nivel === 3 && p.ativo && p.tipo === 'receita'));
    const proprio = dadosEmpresa || lerEmissorProprio();
    const doStore = store.getEmpresas().find(e => e.id === eId);
    setEmpresa(atual =>
      doStore
      || (proprio?.id === eId ? (proprio as Empresa) : null)
      || (atual?.id === eId ? atual : null),
    );
    localStorage.removeItem(`cf_nfse_portal_config_${eId}`);
  }, []);

  const selecionarEmissorProprio = useCallback((escolhida: EmpresaNfseSelecionada) => {
    const registro: EmpresaNfseSelecionada = {
      id: escolhida.id,
      razaoSocial: escolhida.razaoSocial,
      nomeFantasia: escolhida.nomeFantasia,
      cnpj: escolhida.cnpj,
    };
    sessionStorage.setItem(CHAVE_EMISSOR_NFSE, JSON.stringify(registro));
    setSelecionadas(new Set());
    load(registro.id, registro);
    onEmpresaChange?.(registro.id);
    carregarConfig(registro.id);
    carregarNotasServidor(registro.id);
    sincronizarNotasAdnSilencioso(registro.id);
  }, [load, onEmpresaChange, carregarConfig, carregarNotasServidor, sincronizarNotasAdnSilencioso]);

  // Propaga empresaId ativa para o container unificado (Emissor ↔ Resumo Contador)
  useEffect(() => {
    if (empresaId) onEmpresaChange?.(empresaId);
  }, [empresaId, onEmpresaChange]);

  // Se o usuário trocou de empresa na aba Resumo Contador e voltou para o Emissor, sincroniza automaticamente
  useEffect(() => {
    if (!empresaInicialId || empresaInicialId === empresaId || modoCliente) return;
    const encontrada = empresasDisponiveis.find(e => e.id === empresaInicialId);
    if (encontrada) selecionarEmissorProprio(encontrada);
  }, [empresaInicialId, empresaId, empresasDisponiveis, modoCliente, selecionarEmissorProprio]);

  // Polling automático e suave a cada 3 minutos para manter notas emitidas e tomadas sempre atualizadas
  useEffect(() => {
    if (!empresaId) return;
    const timer = setInterval(() => {
      sincronizarNotasAdnSilencioso(empresaId);
    }, 180_000);
    return () => clearInterval(timer);
  }, [empresaId, sincronizarNotasAdnSilencioso]);

  const carregarEntregas = useCallback(async (eId: string) => {
    if (!eId) return;
    try {
      const res = await fetch(`/api/nfse/emissores/${eId}/entregas`);
      const dados = await res.json().catch(() => ({}));
      if (res.ok && dados.entregas) setEntregasMap(dados.entregas);
    } catch {
      // silencioso
    }
  }, []);

  useEffect(() => {
    if (empresaId) {
      carregarEntregas(empresaId);
      const lancs = store.getLancamentos(empresaId).filter(l => l.tipo === 'despesa' && l.observacao);
      const set = new Set<string>();
      for (const l of lancs) {
        const m = String(l.observacao || '').match(/Chave:\s*([0-9A-Za-z]+)/i);
        if (m?.[1]) set.add(m[1]);
      }
      setChavesTomadasLancadas(set);
    } else {
      setEntregasMap({});
      setChavesTomadasLancadas(new Set());
    }
  }, [empresaId, carregarEntregas]);

  const handleReenviarWhatsappNota = async (nota: NfsE) => {
    if (!nota.chaveAcesso || reenviandoWppId) return;
    const cli = clientes.find(c => apenasDigitos(c.cpfCnpj) === apenasDigitos(nota.tomadorCnpjCpf));
    const telPadrao = nota.tomadorTelefone || entregasMap[nota.id]?.whatsappDestino || cli?.telefone || '';
    const telefoneInformado = telPadrao || window.prompt(`Informe o WhatsApp do cliente (${nota.tomadorRazaoSocial}) com DDD:`, '');
    if (!telefoneInformado || apenasDigitos(telefoneInformado).length < 10) {
      if (telefoneInformado !== null) toast.error('Informe um número de WhatsApp válido com DDD.');
      return;
    }
    setReenviandoWppId(nota.id);
    try {
      const res = await fetch(`/api/nfse/${nota.id}/reenviar-whatsapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telefone: telefoneInformado }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(dados.error || 'Falha ao reenviar PDF no WhatsApp.');
      toast.success(`PDF da NFS-e nº ${nota.numero} enviado para ${telefoneInformado} via (46) 99980-0010!`);
      setEntregasMap(prev => ({
        ...prev,
        [nota.id]: {
          emailEnviadoEm: prev[nota.id]?.emailEnviadoEm || null,
          whatsappEnviadoEm: new Date().toISOString(),
          whatsappDestino: telefoneInformado,
        },
      }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setReenviandoWppId(null);
    }
  };

  const handleEnviarFechamentoWhatsapp = async () => {
    if (!empresaId || enviandoFechamentoWpp) return;
    const comp = mesFiltro || hojeBrasilia().slice(0, 7);
    setEnviandoFechamentoWpp(true);
    try {
      const res = await fetch(`/api/nfse/emissores/${empresaId}/fechamento-whatsapp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ competencia: comp }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(dados.error || 'Falha ao enviar fechamento no WhatsApp.');
      toast.success(`Resumo mensal (${competenciaBr(comp)}) enviado no grupo WhatsApp da empresa via (46) 99980-0010!`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setEnviandoFechamentoWpp(false);
    }
  };

  const acessoCliente = useAcessoNfse(modoCliente);

  const selecionarEmpresaCliente = useCallback((escolhida: EmpresaLiberada) => {
    selecionarEmissorProprio(escolhida);
  }, [selecionarEmissorProprio]);

  // O cliente só opera a própria empresa selecionada (ou suas empresas com procuração), nunca a lista geral.
  useEffect(() => {
    if (!modoCliente) return;
    const aplicarEmpresaCliente = () => {
      const ativaId = store.getSafeEmpresaId();
      if (acessoCliente.empresas.length > 0) {
        const escolhida =
          acessoCliente.empresas.find(e => e.id === ativaId) ||
          acessoCliente.empresas.find(e => e.id === lerEmissorProprio()?.id) ||
          acessoCliente.empresas[0];
        selecionarEmpresaCliente(escolhida);
        return;
      }
      if (!acessoCliente.carregando) {
        const doStore = store.getEmpresas().find(e => e.id === ativaId) || store.getEmpresas()[0];
        if (doStore) {
          selecionarEmpresaCliente({
            id: doStore.id,
            razaoSocial: doStore.razaoSocial,
            nomeFantasia: doStore.nomeFantasia || doStore.razaoSocial,
            cnpj: doStore.cnpj || '',
          });
        }
      }
    };
    aplicarEmpresaCliente();
    const aoMudarDados = () => { const atual = lerEmissorProprio()?.id; if (atual) load(atual); };
    window.addEventListener('cfDataChange', aoMudarDados);
    window.addEventListener('empresaChange', aplicarEmpresaCliente);
    return () => {
      window.removeEventListener('cfDataChange', aoMudarDados);
      window.removeEventListener('empresaChange', aplicarEmpresaCliente);
    };
  }, [modoCliente, acessoCliente.carregando, acessoCliente.empresas, selecionarEmpresaCliente, load]);

  // No modo consultor/administrador, a tela de NFS-e usa apenas a seleção própria desta tela,
  // sem herdar nem reagir à empresa selecionada no restante do sistema.
  useEffect(() => {
    if (modoCliente) return;
    carregarListaEmissores();
    const proprio = lerEmissorProprio();
    if (proprio?.id) {
      load(proprio.id, proprio);
      carregarConfig(proprio.id);
      carregarNotasServidor(proprio.id);
    }
    const dataChangeHandler = () => {
      const atual = lerEmissorProprio();
      if (atual?.id) load(atual.id, atual);
    };
    window.addEventListener('cfDataChange', dataChangeHandler);
    return () => {
      window.removeEventListener('cfDataChange', dataChangeHandler);
    };
  }, [modoCliente, carregarListaEmissores, load, carregarConfig, carregarNotasServidor]);

  const cnpjEmpresaAtual = empresa?.cnpj || '';

  // CNAEs da empresa emissora, para destacar os serviços dela. Sem resposta, só some o destaque.
  const [cnaesEmpresa, setCnaesEmpresa] = useState<CnaeEmpresa[] | null>(null);
  useEffect(() => {
    const cnpj = apenasDigitos(cnpjEmpresaAtual);
    if (!cnpjValido(cnpj)) { setCnaesEmpresa([]); return; }
    const chave = `cf_nfse_cnaes_${cnpj}`;
    try {
      const guardado = sessionStorage.getItem(chave);
      if (guardado) { setCnaesEmpresa(JSON.parse(guardado)); return; }
    } catch {
      // Cache ilegível: consulta de novo.
    }
    let cancelado = false;
    setCnaesEmpresa(null);
    fetch(`/api/nfse/dados-publicos?cnpj=${cnpj}`)
      .then(res => (res.ok ? res.json() : null))
      .then(dados => {
        if (cancelado) return;
        const cnaes: CnaeEmpresa[] = dados?.cnaes || [];
        setCnaesEmpresa(cnaes);
        if (cnaes.length > 0) sessionStorage.setItem(chave, JSON.stringify(cnaes));
      })
      .catch(() => { if (!cancelado) setCnaesEmpresa([]); });
    return () => { cancelado = true; };
  }, [cnpjEmpresaAtual]);

  // Notas que passam apenas pelo filtro de período (para alimentar contadores das abas e cards de resumo)
  const notasNoPeriodo = useMemo(() => {
    return nfseList.filter(n => {
      if (mesFiltro && !n.dataEmissao.startsWith(mesFiltro) && n.dataCompetencia !== mesFiltro) return false;
      if (dataInicioFiltro && n.dataEmissao < dataInicioFiltro) return false;
      if (dataFimFiltro && n.dataEmissao > dataFimFiltro) return false;
      return true;
    });
  }, [nfseList, mesFiltro, dataInicioFiltro, dataFimFiltro]);

  const notasPrestadasNoPeriodo = useMemo(
    () => notasNoPeriodo.filter(n => !ehNotaTomada(n, cnpjEmpresaAtual)),
    [notasNoPeriodo, cnpjEmpresaAtual],
  );

  const notasTomadasNoPeriodo = useMemo(
    () => notasNoPeriodo.filter(n => ehNotaTomada(n, cnpjEmpresaAtual)),
    [notasNoPeriodo, cnpjEmpresaAtual],
  );

  const rotuloPeriodo = mesFiltro
    ? `Período ${mesFiltro.slice(5, 7)}/${mesFiltro.slice(0, 4)}`
    : dataInicioFiltro || dataFimFiltro
      ? `De ${dataInicioFiltro ? dataInicioFiltro.split('-').reverse().join('/') : 'o início'} até ${dataFimFiltro ? dataFimFiltro.split('-').reverse().join('/') : 'hoje'}`
      : 'Todo o período';

  // A análise com IA fica escondida por padrão; a escolha vale para este navegador.
  const [analiseIaVisivel, setAnaliseIaVisivel] = useState(false);
  useEffect(() => {
    try { setAnaliseIaVisivel(localStorage.getItem('nfse_analise_ia_visivel') === '1'); } catch { /* sem armazenamento: fica escondida */ }
  }, []);
  const alternarAnaliseIa = () => setAnaliseIaVisivel(v => {
    try { localStorage.setItem('nfse_analise_ia_visivel', v ? '0' : '1'); } catch { /* segue só nesta sessão */ }
    return !v;
  });

  const basePapel = papelFiltro === 'tomadas' ? notasTomadasNoPeriodo : notasPrestadasNoPeriodo;

  const notasDaBusca = useMemo(() => {
    return basePapel.filter(n => {
      if (!search) return true;
      const s = search.toLowerCase();
      return (
        n.numero.toLowerCase().includes(s)
        || n.tomadorRazaoSocial.toLowerCase().includes(s)
        || (n.tomadorCnpjCpf || '').toLowerCase().includes(s)
        || (n.prestadorRazaoSocial || '').toLowerCase().includes(s)
        || (n.prestadorCnpj || '').toLowerCase().includes(s)
        || n.discriminacao.toLowerCase().includes(s)
        || (n.chaveAcesso || '').toLowerCase().includes(s)
      );
    }).sort((a, b) => b.dataEmissao.localeCompare(a.dataEmissao) || b.createdAt.localeCompare(a.createdAt));
  }, [basePapel, search]);

  const filtered = useMemo(() => notasDaBusca.filter(n => !statusFiltro || n.status === statusFiltro),
    [notasDaBusca, statusFiltro]);

  const totais = useMemo(() => {
    const reaisPrestadas = notasPrestadasNoPeriodo.filter(n => n.chaveAcesso && n.ambiente === 'producao');
    const rascunhos = notasPrestadasNoPeriodo.filter(n => n.status === 'rascunho');
    const tomadasValidas = notasTomadasNoPeriodo.filter(n => n.status === 'emitida');
    return {
      emitidas: reaisPrestadas.filter(n => n.status === 'emitida').reduce((a, n) => a + n.valorLiquido, 0),
      qtdEmitidasPrestadas: reaisPrestadas.filter(n => n.status === 'emitida').length,
      tomadasValor: tomadasValidas.reduce((a, n) => a + n.valorLiquido, 0),
      qtdTomadas: tomadasValidas.length,
      pendentes: rascunhos.reduce((a, n) => a + n.valorServicos, 0),
      qtdRascunhos: rascunhos.length,
    };
  }, [notasPrestadasNoPeriodo, notasTomadasNoPeriodo]);

  const parametros = config?.parametros || null;
  // Sem configuração salva, a empresa já nasce no modo por procuração.
  const porProcuracao = parametros?.usarProcuracao !== false;
  const certificado = (porProcuracao ? config?.escritorio : config?.certificado) || null;
  const certVencido = !!certificado?.validoAte && new Date(certificado.validoAte).getTime() < Date.now();
  const prontoParaEmitir = !!parametros?.codigoMunicipio && !!certificado && !certVencido;
  const emProducao = parametros?.ambiente === 'producao';
  useEffect(() => () => { pausarLote.current = true; }, [empresaId, parametros?.ambiente]);

  const [paginaNotas, setPaginaNotas] = useState(1);
  const [itensPorPagina, setItensPorPagina] = useState(30);

  // Preferência persistente de envio automático do PDF da NFS-e no WhatsApp do usuário emissor (via 46 99980-0010)
  const [enviarWppEmissor, setEnviarWppEmissor] = useState(false);
  const [wppEmissorNumero, setWppEmissorNumero] = useState('');
  const [testandoWppEmissor, setTestandoWppEmissor] = useState(false);

  const testarEnvioWppEmissor = async () => {
    if (apenasDigitos(wppEmissorNumero).length < 10) {
      toast.error('Digite um número de WhatsApp válido com DDD para testar.');
      return;
    }
    setTestandoWppEmissor(true);
    try {
      const res = await fetch('/api/nfse/testar-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ telefone: wppEmissorNumero, empresaId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Falha ao enviar teste.');
      toast.success(`PDF de teste (NFS-e nº ${json.notaNumero || '—'}) enviado para ${wppEmissorNumero}!`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTestandoWppEmissor(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const uidAtual = store.getCurrentUser()?.id || 'padrao';
      const raw = localStorage.getItem(`nfse_wpp_emissor_${uidAtual}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        setEnviarWppEmissor(Boolean(parsed?.ativo));
        setWppEmissorNumero(typeof parsed?.telefone === 'string' ? parsed.telefone : '');
      }
    } catch {
      // ignora
    }
  }, []);

  const salvarPrefWppEmissor = (ativo: boolean, telefone: string) => {
    setEnviarWppEmissor(ativo);
    setWppEmissorNumero(telefone);
    if (typeof window === 'undefined') return;
    try {
      const uidAtual = store.getCurrentUser()?.id || 'padrao';
      localStorage.setItem(`nfse_wpp_emissor_${uidAtual}`, JSON.stringify({ ativo, telefone }));
    } catch {
      // ignora
    }
  };

  useEffect(() => {
    setPaginaNotas(1);
  }, [empresaId, papelFiltro, statusFiltro, search, mesFiltro, dataInicioFiltro, dataFimFiltro]);

  const notasPaginadas = useMemo(() => {
    const ini = (paginaNotas - 1) * itensPorPagina;
    return filtered.slice(ini, ini + itensPorPagina);
  }, [filtered, paginaNotas, itensPorPagina]);

  const valorForm = Number(form.valorServicos) || 0;
  const deducoesForm = Math.max(0, Math.round((Number(form.valorDeducoes) || 0) * 100) / 100);
  const aliquotaForm = Number(form.aliquotaIss) || 0;
  const issRetidoForm = !!form.issRetido;
  const retidosForm = calcularRetidos(valorForm, percentuaisRetencao);
  const estimativa = estimarValoresNota(valorForm, aliquotaForm, issRetidoForm, totalRetidoFederal(retidosForm), deducoesForm);
  const temDeducao = deducaoAberta || deducoesForm > 0;
  const temRetFederal = retFederalAberta || Object.values(percentuaisRetencao).some(p => Number(p) > 0);

  useEffect(() => {
    if (modalMode === null) { setDeducaoAberta(false); setRetFederalAberta(false); }
  }, [modalMode]);
  const financeiroForm: FinanceiroNota = {
    gerarContaReceber: !!form.gerarContaReceber,
    emitirBoletoSicoob: !!form.emitirBoletoSicoob,
    portadorId: form.portadorId || '',
    planoContaId: form.planoContaId || '',
    vencimento: form.vencimento || '',
  };
  const aliquotaObrigatoria = !!parametros && exigeAliquotaNaDps({
    ...parametros, cnpj: empresa?.cnpj || '', codigoMunicipio: parametros.codigoMunicipio || '',
  }, issRetidoForm);
  const dadosEnderecoForm = {
    tomadorCodigoMunicipio: form.tomadorCodigoMunicipio,
    tomadorCep: form.tomadorCep,
    tomadorLogradouro: form.tomadorEndereco,
    tomadorBairro: form.tomadorBairro,
  };
  const enderecoCompleto = enderecoTomadorCompleto(dadosEnderecoForm);
  const ehSimples = parametros?.opSimpNac === 3;
  const aliquotaSimplesForm = aliquotaSimplesDigitada ?? (parametros?.pTotTribSN != null ? String(parametros.pTotTribSN) : '');
  const aliquotaSimplesValida = (v: number) => v > 0 && v <= 100;
  const AVISO_ALIQUOTA_SIMPLES = 'Informe a alíquota nominal do Simples Nacional para emitir.';

  // A regra de retenção acompanha o serviço, o tomador e o valor da nota em edição.
  const regrasDaEmpresa = parametros?.regrasRetencao;
  useEffect(() => {
    if (modalMode !== 'novo' || retencaoManual) return;
    // Sem tomador não há quem retenha: a regra da empresa não se aplica.
    const regra = form.semTomador ? null : escolherRegra(regrasDaEmpresa, {
      cTribNac: (form.codigoServico || '').replace(/\D/g, ''),
      tomadorDocumento: form.tomadorCnpjCpf || '',
      valorServicos: Number(form.valorServicos) || 0,
    });
    setPercentuaisRetencao(regra ? regra.percentuais : SEM_RETENCAO);
    setRegraAplicada(regra?.nome || '');
    setForm(f => {
      const issRetido = !!regra?.issRetido;
      const aliquotaIss = regra?.issRetido && regra.aliquotaIss !== null ? regra.aliquotaIss : f.aliquotaIss;
      return f.issRetido === issRetido && f.aliquotaIss === aliquotaIss ? f : { ...f, issRetido, aliquotaIss };
    });
  }, [modalMode, retencaoManual, regrasDaEmpresa, form.codigoServico, form.tomadorCnpjCpf, form.valorServicos, form.semTomador]);

  const [buscandoAliquotaMun, setBuscandoAliquotaMun] = useState(false);
  const [infoAliquotaMun, setInfoAliquotaMun] = useState<string | null>(null);
  const [buscaMunicipioPrest, setBuscaMunicipioPrest] = useState('');
  const [opcoesMunicipioPrest, setOpcoesMunicipioPrest] = useState<Array<{ codigo: string; nome: string; uf: string }>>([]);
  const [nomeMunicipioPrest, setNomeMunicipioPrest] = useState('');
  const [buscandoMunicipioPrest, setBuscandoMunicipioPrest] = useState(false);

  // Resolve o nome Cidade/UF do código IBGE da prestação sempre que ele mudar
  useEffect(() => {
    const cod = apenasDigitos(form.municipioPrestacao || '');
    if (modalMode !== 'novo' || cod.length !== 7) {
      setNomeMunicipioPrest('');
      return;
    }
    let ativo = true;
    fetch(`/api/nfse/dados-publicos?ibge=${cod}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (ativo && d?.nome) setNomeMunicipioPrest(`${d.nome}/${d.uf}`);
      })
      .catch(() => {});
    return () => { ativo = false; };
  }, [modalMode, form.municipioPrestacao]);

  // Busca cidades IBGE por nome/UF para ISS em outro município
  useEffect(() => {
    const termo = buscaMunicipioPrest.trim();
    if (termo.length < 2) {
      setOpcoesMunicipioPrest([]);
      return;
    }
    const timer = setTimeout(async () => {
      setBuscandoMunicipioPrest(true);
      try {
        const res = await fetch(`/api/nfse/dados-publicos?municipio=${encodeURIComponent(termo)}`);
        const d = await res.json().catch(() => ({}));
        setOpcoesMunicipioPrest(Array.isArray(d.municipios) ? d.municipios : []);
      } catch {
        setOpcoesMunicipioPrest([]);
      } finally {
        setBuscandoMunicipioPrest(false);
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [buscaMunicipioPrest]);

  const salvarUltimaAliquotaIss = useCallback((eId: string, valor: number) => {
    if (!eId || !Number.isFinite(valor) || valor <= 0 || valor > 100) return;
    try {
      localStorage.setItem(`cf_nfse_ultima_aliquota_iss_${eId}`, String(valor));
    } catch { /* ignore storage quota */ }
  }, []);

  const obterUltimaAliquotaIss = useCallback((eId: string): number => {
    if (!eId) return 0;
    try {
      const salva = Number(localStorage.getItem(`cf_nfse_ultima_aliquota_iss_${eId}`) || 0);
      if (Number.isFinite(salva) && salva > 0 && salva <= 100) return salva;
    } catch { /* ignore */ }
    const ultimaComAliquota = nfseList.find(n => !ehNotaTomada(n, cnpjEmpresaAtual) && Number(n.aliquotaIss) > 0);
    return ultimaComAliquota ? Number(ultimaComAliquota.aliquotaIss) : 0;
  }, [nfseList, cnpjEmpresaAtual]);

  const buscarAliquotaMunicipio = useCallback(async (silencioso = false) => {
    const codMun = apenasDigitos(form.municipioPrestacao || parametros?.codigoMunicipio || '');
    const codServ = apenasDigitos(form.codigoServico || '');
    if (!empresaId || codMun.length !== 7 || codServ.length !== 6) {
      if (!silencioso) toast.error('Preencha o Código de Tributação Nacional (6 dígitos) e o Município IBGE (7 dígitos).');
      return;
    }
    setBuscandoAliquotaMun(true);
    try {
      const qs = new URLSearchParams({
        empresaId,
        codigoMunicipio: codMun,
        codigoServico: codServ,
        ...(form.dataCompetencia ? { competencia: form.dataCompetencia } : {}),
      });
      const res = await fetch(`/api/nfse/aliquota-municipio?${qs.toString()}`);
      const data = await res.json();
      if (res.ok && data.sucesso && Number(data.aliquota) > 0) {
        const aliq = Number(data.aliquota);
        setForm(f => ({ ...f, aliquotaIss: aliq }));
        salvarUltimaAliquotaIss(empresaId, aliq);
        setInfoAliquotaMun(data.detalhe || `Município (${codMun}): ${data.aliquota}%`);
        if (!silencioso) toast.success(`Alíquota ISS do município carregada: ${data.aliquota}%`);
      } else if (!silencioso) {
        toast.error(data.error || 'Alíquota não encontrada no ADN para este município/serviço.');
      }
    } catch {
      if (!silencioso) toast.error('Erro ao consultar alíquota do município.');
    } finally {
      setBuscandoAliquotaMun(false);
    }
  }, [empresaId, form.municipioPrestacao, form.codigoServico, form.dataCompetencia, parametros?.codigoMunicipio, salvarUltimaAliquotaIss]);

  // Para empresas fora do Simples Nacional (Regime Normal), busca automaticamente a alíquota do município
  // quando o usuário seleciona/digita o código de serviço (6 dígitos) + município IBGE (7 dígitos).
  useEffect(() => {
    if (modalMode !== 'novo' || ehSimples) return;
    const codMun = apenasDigitos(form.municipioPrestacao || parametros?.codigoMunicipio || '');
    const codServ = apenasDigitos(form.codigoServico || '');
    if (codMun.length === 7 && codServ.length === 6) {
      buscarAliquotaMunicipio(true);
    }
  }, [modalMode, ehSimples, form.codigoServico, form.municipioPrestacao, parametros?.codigoMunicipio, buscarAliquotaMunicipio]);

  const buscarAliquotaIntegraContador = async () => {
    if (!empresaId) return;
    setBuscandoAliquotaSerpro(true);
    setInfoAliquotaSerpro(null);
    try {
      const res = await fetch(`/api/serpro/aliquota-simples?empresaId=${empresaId}`);
      const data = await res.json();
      if (data.sucesso && (data.aliquotaNominal > 0 || data.aliquota > 0)) {
        const aliqNominal = Number(data.aliquotaNominal ?? data.aliquota);
        const aliqEfetiva = data.aliquotaEfetiva != null ? Number(data.aliquotaEfetiva) : null;
        setAliquotaSimplesDigitada(String(aliqNominal));
        if (data.aliquotaIss && Number(data.aliquotaIss) > 0) {
          const aliqIss = Number(data.aliquotaIss);
          setForm(f => ({ ...f, aliquotaIss: aliqIss }));
          salvarUltimaAliquotaIss(empresaId, aliqIss);
        }
        const parteFaixa = data.anexo && data.faixa ? ` (${data.anexo}, Faixa ${data.faixa})` : '';
        const parteEfetiva = aliqEfetiva != null && aliqEfetiva > 0 ? ` · Efetiva: ${aliqEfetiva}%` : '';
        const parteIss = data.aliquotaIss ? ` · ISS: ${data.aliquotaIss}%` : '';
        const det = data.rpa && data.valorDevido
          ? `PGDAS-D (${data.periodoApuracao || 'último PA'}): Nominal ${aliqNominal}%${parteFaixa}${parteEfetiva}${parteIss} · RBT12: R$ ${(data.rbt12 || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
          : `PGDAS-D (${data.periodoApuracao || 'último PA'}): Nominal ${aliqNominal}%${parteFaixa}${parteEfetiva}${parteIss} (RBT12: R$ ${(data.rbt12 || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })})`;
        setInfoAliquotaSerpro(det);
        toast.success(
          data.aliquotaIss
            ? `SERPRO atualizado: Nominal SN ${aliqNominal}%${parteFaixa} e ISS ${data.aliquotaIss}%`
            : `Alíquota nominal do Simples atualizada via Integra Contador: ${aliqNominal}%${parteFaixa}`
        );
      } else {
        toast.error(data.error || 'Nenhuma apuração recente do Simples Nacional foi localizada no SERPRO para este CNPJ.');
      }
    } catch {
      toast.error('Erro de conexão ao consultar alíquota no Integra Contador.');
    } finally {
      setBuscandoAliquotaSerpro(false);
    }
  };

  const [sincronizandoSequencia, setSincronizandoSequencia] = useState(false);

  const calcularProximoNumero = useCallback(() => {
    const proximoConfig = emProducao
      ? (parametros?.proximoNDpsProducao || 1)
      : (parametros?.proximoNDpsHomologacao || 1);
    const doStore = parseInt(store.getNextNfseNumero(empresaId, empresa?.cnpj), 10) || 1;
    // Só as notas que a própria empresa emitiu: a lista também traz as notas recebidas
    // (tomadas), e o número delas (ex.: 150545562 de São Paulo) virava o número do rascunho.
    const cnpjEmpresa = apenasDigitos(empresa?.cnpj || '');
    const daEmpresa = (n: NfsE) => !cnpjEmpresa || apenasDigitos(n.prestadorCnpj || '') === cnpjEmpresa;
    const numerosEmitidos = nfseList
      .filter(n => daEmpresa(n) && n.status !== 'cancelada' && n.status !== 'rascunho' && (!emProducao || n.ambiente === 'producao'))
      .map(n => parseInt(n.numero, 10))
      .filter(n => !isNaN(n));
    const maxEmitido = numerosEmitidos.length > 0 ? Math.max(...numerosEmitidos) : 0;
    // Rascunhos contam para não repetir número entre eles, mas um rascunho com número
    // absurdo (gerado antes desta correção) não arrasta a sequência.
    const numerosRascunho = nfseList
      .filter(n => daEmpresa(n) && n.status === 'rascunho')
      .map(n => parseInt(n.numero, 10))
      .filter(n => !isNaN(n) && n <= maxEmitido + 1000);
    const maxNfseList = [...numerosEmitidos, ...numerosRascunho];
    const maxDaLista = maxNfseList.length > 0 ? Math.max(...maxNfseList) + 1 : 1;
    const maior = Math.max(proximoConfig, doStore, maxDaLista);
    return String(maior).padStart(6, '0');
  }, [emProducao, parametros, empresaId, nfseList, empresa?.cnpj]);

  const handleSincronizarSequenciaOficial = async () => {
    if (!empresaId) return;
    setSincronizandoSequencia(true);
    try {
      const res = await fetch(`/api/nfse/emissores/${empresaId}/sequencia`, { method: 'POST' });
      const dados = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(dados.mensagem || `Sequência sincronizada com a base oficial! Próxima nota: ${dados.proximoNDpsProducao}`);
        await carregarConfig(empresaId);
        await carregarNotasServidor(empresaId);
      } else {
        toast.error(dados.error || 'Não foi possível sincronizar com a base oficial.');
      }
    } catch {
      toast.error('Erro de conexão ao sincronizar com a base oficial.');
    } finally {
      setSincronizandoSequencia(false);
    }
  };

  // Número da nota usada como modelo (só para o título do formulário).
  const [copiaDeNumero, setCopiaDeNumero] = useState('');

  const openNovo = () => {
    setMostrarEndTomador(false);
    setMostrarCodigos(false);
    setMostrarOpcoesNota(false);
    const compInicial = hojeBrasilia().slice(0, 7);
    const exigeIbsInicial = parametros?.opSimpNac === 1 || (parametros?.opSimpNac === 3 && compInicial >= '2027-01');
    setMostrarIbsCbsNota(exigeIbsInicial);
    setIbsCbsNota({
      cIndOp: parametros?.ibsCbsCIndOp || (exigeIbsInicial ? '100301' : ''),
      cst: parametros?.ibsCbsCst || (exigeIbsInicial ? '000' : ''),
      cClassTrib: parametros?.ibsCbsCClassTrib || (exigeIbsInicial ? '000001' : ''),
      indFinal: parametros?.ibsCbsIndFinal || '0',
    });
    setAjusteIbsCbs({ finNFSe: '0', refNFSe: '', tpNota: '', vIBS: '', vCBS: '' });
    setMostrarExtrasNota(false);
    setCopiaDeNumero('');
    setSubstituicaoForm(null);
    setPapelFiltro('prestadas');
    setPercentuaisRetencao(SEM_RETENCAO);
    setRetencaoManual(false);
    setRegraAplicada('');
    setAliquotaSimplesDigitada(null);
    setInfoAliquotaSerpro(null);
    setOrigemEndereco('');
    if (!prontoParaEmitir) {
      toast.info(modoCliente ? `${AVISO_FALE_COM_ESCRITORIO} O rascunho pode ser salvo mesmo assim.` : 'Configure o município e o certificado antes de emitir. O rascunho pode ser salvo mesmo assim.');
    }
    setForm({
      empresaId,
      numero: calcularProximoNumero(),
      serie: parametros?.serie || '1',
      status: 'rascunho',
      dataEmissao: hojeBrasilia(),
      dataCompetencia: hojeBrasilia().slice(0, 7),
      prestadorCnpj: empresa?.cnpj || '',
      prestadorRazaoSocial: empresa?.razaoSocial || '',
      prestadorInscricaoMunicipal: parametros?.inscricaoMunicipal || '',
      valorServicos: 0,
      valorDeducoes: 0,
      aliquotaIss: obterUltimaAliquotaIss(empresaId),
      issRetido: false,
      codigoServico: parametros?.cTribNacPadrao || parametros?.servicosConhecidos?.[0]?.cTribNac || '',
      cTribMun: (parametros?.cTribMunPadrao && parametros.cTribMunPadrao.length <= 3 && parametros.cTribMunPadrao !== parametros?.cTribNacPadrao) ? parametros.cTribMunPadrao : '',
      cNbs: parametros?.cNbsPadrao || parametros?.servicosConhecidos?.[0]?.cNbs || '',
      municipioPrestacao: parametros?.codigoMunicipio || '',
      discriminacao: parametros?.servicosConhecidos?.[0]?.descricao || '',
      tomadorCnpjCpf: '',
      tomadorRazaoSocial: '',
      gerarContaReceber: false,
      vencimento: hojeBrasilia(),
    });
    setModalMode('novo');
  };

  // Quando o usuário clica em "+ Nova Nota" na visão consolidada de Todas as Empresas
  useEffect(() => {
    if (!abrirNovaNotaAuto || !empresaId) return;
    onConsumirAbrirNovaNota?.();
    openNovo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirNovaNotaAuto, empresaId]);

  // Ponte 1-clique vinda do módulo Clínicas: pré-preenche tomador, CPF, WhatsApp, serviço e valor
  useEffect(() => {
    if (!empresaId || typeof window === 'undefined') return;
    const raw = sessionStorage.getItem('cf_nfse_prefill_clinica');
    if (!raw) return;
    sessionStorage.removeItem('cf_nfse_prefill_clinica');
    try {
      const p = JSON.parse(raw) as {
        tomadorNome?: string;
        tomadorCpfCnpj?: string;
        tomadorTelefone?: string;
        valorServicos?: number;
        discriminacao?: string;
      };
      setMostrarEndTomador(false);
      setMostrarCodigos(false);
      setMostrarOpcoesNota(false);
      setMostrarExtrasNota(false);
      setCopiaDeNumero('');
      setSubstituicaoForm(null);
      setPapelFiltro('prestadas');
      setPercentuaisRetencao(SEM_RETENCAO);
      setRetencaoManual(false);
      setRegraAplicada('');
      setForm({
        empresaId,
        numero: calcularProximoNumero(),
        serie: parametros?.serie || '1',
        status: 'rascunho',
        dataEmissao: hojeBrasilia(),
        dataCompetencia: hojeBrasilia().slice(0, 7),
        prestadorCnpj: empresa?.cnpj || '',
        prestadorRazaoSocial: empresa?.razaoSocial || '',
        prestadorInscricaoMunicipal: parametros?.inscricaoMunicipal || '',
        valorServicos: Number(p.valorServicos || 0),
        valorDeducoes: 0,
        aliquotaIss: obterUltimaAliquotaIss(empresaId),
        issRetido: false,
        codigoServico: parametros?.cTribNacPadrao || parametros?.servicosConhecidos?.[0]?.cTribNac || '',
        cTribMun: (parametros?.cTribMunPadrao && parametros.cTribMunPadrao.length <= 3 && parametros.cTribMunPadrao !== parametros?.cTribNacPadrao) ? parametros.cTribMunPadrao : '',
        cNbs: parametros?.cNbsPadrao || parametros?.servicosConhecidos?.[0]?.cNbs || '',
        municipioPrestacao: parametros?.codigoMunicipio || '',
        discriminacao: String(p.discriminacao || '').trim() || parametros?.servicosConhecidos?.[0]?.descricao || 'Serviços clínicos / atendimento em saúde',
        tomadorCnpjCpf: String(p.tomadorCpfCnpj || '').replace(/\D/g, ''),
        tomadorRazaoSocial: String(p.tomadorNome || '').trim(),
        tomadorTelefone: String(p.tomadorTelefone || '').trim(),
        gerarContaReceber: false,
        vencimento: hojeBrasilia(),
      });
      setModalMode('novo');
      toast.success(`Dados de ${p.tomadorNome || 'paciente'} carregados da Clínica para emissão da NFS-e.`);
    } catch {
      // ignora payload inválido
    }
  }, [empresaId, empresa?.cnpj, empresa?.razaoSocial, parametros, calcularProximoNumero]);

  /** Rascunhos vindos da cópia ou da importação; ficam selecionados para a transmissão em lote. */
  const criarRascunhos = (itens: DadosCopiaveis[], financeiro: FinanceiroNota) => {
    const ids = itens.map(dados => {
      const id = uid();
      const carregado: ValoresRetidos = { irrf: dados.valorIr || 0, pis: dados.valorPis || 0, cofins: dados.valorCofins || 0, csll: dados.valorCsll || 0, cp: dados.valorInss || 0 };
      // Nota sem retenção própria (planilha, ou cópia sem retenção) segue a regra da empresa.
      const regra = totalRetidoFederal(carregado) === 0 && !dados.issRetido
        ? escolherRegra(parametros?.regrasRetencao, { cTribNac: dados.codigoServico, tomadorDocumento: dados.tomadorCnpjCpf, valorServicos: dados.valorServicos })
        : null;
      const retidos = regra ? calcularRetidos(dados.valorServicos, regra.percentuais) : carregado;
      const issRetido = regra ? regra.issRetido : !!dados.issRetido;
      const aliquotaIss = regra?.issRetido && regra.aliquotaIss !== null ? regra.aliquotaIss : dados.aliquotaIss || 0;
      const valorDeducoes = Math.max(0, Math.round((Number(dados.valorDeducoes) || 0) * 100) / 100);
      const estimados = estimarValoresNota(dados.valorServicos, aliquotaIss, issRetido, totalRetidoFederal(retidos), valorDeducoes);
      store.saveNfsE({
        ...dados,
        id,
        empresaId,
        numero: store.getNextNfseNumero(empresaId, empresa?.cnpj),
        serie: parametros?.serie || '1',
        status: 'rascunho',
        prestadorCnpj: empresa?.cnpj || '',
        prestadorRazaoSocial: empresa?.razaoSocial || '',
        dataEmissao: hojeBrasilia(),
        valorDeducoes,
        valorPis: retidos.pis,
        valorCofins: retidos.cofins,
        valorInss: retidos.cp,
        valorIr: retidos.irrf,
        valorCsll: retidos.csll,
        issRetido,
        aliquotaIss,
        ...estimados,
        valorBaseCalculo: estimados.valorBaseCalculo,
        gerarContaReceber: financeiro.gerarContaReceber,
        portadorId: financeiro.gerarContaReceber ? financeiro.portadorId : undefined,
        planoContaId: financeiro.gerarContaReceber ? financeiro.planoContaId : undefined,
        vencimento: dados.vencimento || financeiro.vencimento,
        createdAt: new Date().toISOString(),
      });
      return id;
    });
    setNfseList(store.getNfsE(empresaId));
    setSelecionadas(new Set(ids));
    setPapelFiltro('prestadas');
    setStatusFiltro('rascunho');
    setShowCopiarModal(false);
    setShowImportarModal(false);
    toast.success(`${ids.length} rascunho(s) criado(s). Confira e transmita os selecionados.`);
  };

  const fillTomador = (clienteId: string) => {
    const cli = clientes.find(c => c.id === clienteId);
    if (!cli) return;
    setForm(f => ({
      ...f,
      clienteId,
      tomadorCnpjCpf: cli.cpfCnpj,
      tomadorRazaoSocial: cli.nome,
      tomadorEmail: cli.email || '',
      tomadorTelefone: cli.celular || cli.telefone || '',
      tomadorEndereco: cli.endereco || '',
      tomadorCidade: cli.cidade || '',
      tomadorUf: cli.estado || '',
      tomadorCep: cli.cep || '',
    }));
    // O cadastro do cliente não guarda o código do município: completa só o que falta.
    preencherTomadorPeloCnpj(cli.cpfCnpj, true);
  };

  const preencherTomadorPeloCnpj = async (documento: string, soCamposVazios: boolean) => {
    const doc = apenasDigitos(documento);
    const ehCnpj = cnpjValido(doc);
    const ehCpf = doc.length === 11 && !/^(\d)\1{10}$/.test(doc);
    if (!ehCnpj && !ehCpf) return;
    ultimaConsultaTomador.current = doc;
    setBuscandoTomador(true);
    setOrigemEndereco('');
    try {
      const urlConsulta = ehCnpj
        ? `/api/nfse/dados-publicos?cnpj=${doc}`
        : `/api/nfse/dados-publicos?cpf=${doc}&empresaId=${encodeURIComponent(empresaId)}`;
      const res = await fetch(urlConsulta);
      const dados = await res.json().catch(() => ({}));
      if (ultimaConsultaTomador.current !== doc) return;
      if (!res.ok) {
        if (ehCnpj) toast.warning(dados.error || 'Não foi possível consultar o CNPJ. Preencha os dados à mão.');
        else if (res.status === 404 && !soCamposVazios) toast.info(dados.error || 'CPF ainda não encontrado no histórico. Preencha uma vez e nas próximas será automático.');
        return;
      }
      const valor = (atual: string | null | undefined, novo: string | null | undefined) => (soCamposVazios ? atual || novo || '' : novo || atual || '');
      setForm(f => {
        // A pessoa pode ter trocado o CPF/CNPJ enquanto a consulta estava em andamento.
        if (apenasDigitos(f.tomadorCnpjCpf || '') !== doc) return f;
        return {
          ...f,
          tomadorRazaoSocial: valor(f.tomadorRazaoSocial, dados.razaoSocial),
          tomadorEmail: valor(f.tomadorEmail, dados.email),
          tomadorTelefone: valor(f.tomadorTelefone, dados.telefone),
          tomadorEndereco: valor(f.tomadorEndereco, dados.logradouro),
          tomadorNumero: valor(f.tomadorNumero, dados.numero),
          tomadorBairro: valor(f.tomadorBairro, dados.bairro),
          tomadorCep: valor(f.tomadorCep, dados.cep),
          tomadorCodigoMunicipio: valor(f.tomadorCodigoMunicipio, dados.codigoMunicipio),
          tomadorCidade: valor(f.tomadorCidade, dados.cidade),
          tomadorUf: valor(f.tomadorUf, dados.uf),
        };
      });
      setOrigemEndereco(
        ehCnpj
          ? 'Preenchido pelo cadastro público do CNPJ. Confira antes de emitir.'
          : 'Preenchido automaticamente pelo histórico/cadastro do CPF nesta empresa. Confira antes de emitir.'
      );
    } catch {
      if (ultimaConsultaTomador.current === doc && ehCnpj) toast.warning('Sem conexão para consultar o CNPJ.');
    } finally {
      if (ultimaConsultaTomador.current === doc) setBuscandoTomador(false);
    }
  };

  const preencherEnderecoPeloCep = async (cepDigitado: string) => {
    const cep = apenasDigitos(cepDigitado);
    if (cep.length !== 8) return;
    try {
      const res = await fetch(`/api/nfse/dados-publicos?cep=${cep}`);
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) { toast.warning(dados.error || 'Não foi possível consultar o CEP.'); return; }
      setForm(f => (apenasDigitos(f.tomadorCep || '') !== cep ? f : {
        ...f,
        tomadorEndereco: dados.logradouro || f.tomadorEndereco,
        tomadorBairro: dados.bairro || f.tomadorBairro,
        tomadorCodigoMunicipio: dados.codigoMunicipio || f.tomadorCodigoMunicipio,
        tomadorCidade: dados.cidade || f.tomadorCidade,
        tomadorUf: dados.uf || f.tomadorUf,
      }));
      setOrigemEndereco('Endereço e código do município preenchidos pelo CEP. Confira e informe o número.');
    } catch {
      toast.warning('Sem conexão para consultar o CEP.');
    }
  };

  const abrirEdicao = (n: NfsE) => {
    // Se cTribMun veio com 6 dígitos ou idêntico ao codigoServico, higieniza para não causar o erro E1235 no Sefin
    const padraoEmpresa = parametros?.cTribNacPadrao || parametros?.servicosConhecidos?.[0]?.cTribNac || '';
    const codServico = (n.codigoServico && n.codigoServico.trim()) || (n.cTribMun && n.cTribMun.length === 6 ? n.cTribMun : '') || padraoEmpresa;
    const codMun = n.cTribMun && n.cTribMun.length <= 3 && n.cTribMun !== codServico ? n.cTribMun : '';
    setForm({ ...n, semTomador: notaSemTomador(n), codigoServico: codServico, cTribMun: codMun });
    setPercentuaisRetencao(percentuaisDosValores(n.valorServicos, { irrf: n.valorIr, pis: n.valorPis, cofins: n.valorCofins, csll: n.valorCsll, cp: n.valorInss }));
    setRetencaoManual(true);
    setRegraAplicada('');
    setAliquotaSimplesDigitada(null);
    setOrigemEndereco('');
    setModalMode('novo');
  };

  // Última nota prestada e autorizada: base do botão "Copiar última nota".
  const ultimaNotaEmitida = useMemo(() => nfseList
    .filter(n => n.status === 'emitida' && !ehNotaTomada(n, cnpjEmpresaAtual))
    .sort((a, b) => (b.dataEmissao || '').localeCompare(a.dataEmissao || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))[0],
  [nfseList, cnpjEmpresaAtual]);

  /**
   * Abre uma nota nova já preenchida com os dados de outra (tomador, serviço, valores e retenções).
   * Número, chave e nDPS ficam de fora: é outra nota. Basta ajustar descrição/valor e transmitir.
   */
  const copiarNota = (origem: NfsE) => {
    openNovo();
    setCopiaDeNumero(origem.numero);
    const copia = copiarParaCompetencia(origem, hojeBrasilia().slice(0, 7), true);
    const aliquotaFallback = obterUltimaAliquotaIss(empresaId);
    setForm(f => ({
      ...f,
      ...copia,
      aliquotaIss: Number(copia.aliquotaIss) > 0 ? Number(copia.aliquotaIss) : aliquotaFallback,
      obraCodigo: origem.obraCodigo,
      obraInscImobFisc: origem.obraInscImobFisc,
      obraCep: origem.obraCep,
      obraLogradouro: origem.obraLogradouro,
      obraNumero: origem.obraNumero,
      obraComplemento: origem.obraComplemento,
      obraBairro: origem.obraBairro,
      gerarContaReceber: !!origem.gerarContaReceber,
      portadorId: origem.portadorId,
      planoContaId: origem.planoContaId,
    }));
    const retidos = { irrf: origem.valorIr, pis: origem.valorPis, cofins: origem.valorCofins, csll: origem.valorCsll, cp: origem.valorInss };
    // Com retenção na nota original, mantém os mesmos percentuais (acompanham o novo valor).
    // Sem retenção, deixa a regra da empresa decidir, como numa nota nova.
    if (totalRetidoFederal(retidos) > 0 || origem.issRetido) {
      setPercentuaisRetencao(percentuaisDosValores(origem.valorServicos, retidos));
      setRetencaoManual(true);
    }
    toast.success(`Dados copiados da nota nº ${origem.numero}. Ajuste a descrição e o valor e transmita.`);
  };

  /** Abre a emissão em modo Substituição Oficial (<subst>) vinculada à nota anterior. */
  const substituirNota = (origem: NfsE) => {
    if (!origem.chaveAcesso) {
      toast.error('Somente notas já autorizadas com chave de acesso podem ser substituídas.');
      return;
    }
    copiarNota(origem);
    setCopiaDeNumero('');
    setSubstituicaoForm({
      chaveSubstituida: origem.chaveAcesso,
      numeroSubstituida: origem.numero,
      codigoMotivo: '01',
      motivo: '',
    });
    toast.info(`Modo Substituição ativado para NFS-e nº ${origem.numero}. Ao transmitir, a nota anterior será cancelada automaticamente pelo SEFIN.`);
  };

  /** Guarda a alíquota digitada para as próximas notas. Cliente só usa na nota: a configuração é do escritório. */
  const salvarAliquotaSimples = async (aliquota: number) => {
    if (modoCliente || !ehSimples || !aliquotaSimplesValida(aliquota) || aliquota === parametros?.pTotTribSN) return;
    try {
      const res = await fetch(`/api/empresas/${empresaId}/nfse-config`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pTotTribSN: aliquota }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) { toast.warning(dados.error || 'A alíquota do Simples não foi salva para as próximas notas.'); return; }
      setConfig(c => (c?.parametros ? { ...c, parametros: { ...c.parametros, pTotTribSN: aliquota } } : c));
    } catch {
      toast.warning('A alíquota do Simples não foi salva para as próximas notas.');
    }
  };

  const montarRascunho = (): NfsE => {
    const valorServicos = Math.round(valorForm * 100) / 100;
    return {
      ...(form as NfsE),
      // Sem tomador, a nota fica só com o nome padrão: listas e relatórios mostram "consumidor não identificado".
      ...(form.semTomador ? {
        clienteId: undefined, tomadorCnpjCpf: '', tomadorRazaoSocial: NOME_CONSUMIDOR_NAO_IDENTIFICADO,
        tomadorEmail: undefined, tomadorInscricaoMunicipal: undefined, tomadorCep: undefined, tomadorCodigoMunicipio: undefined,
        tomadorCidade: undefined, tomadorUf: undefined, tomadorEndereco: undefined, tomadorNumero: undefined, tomadorBairro: undefined,
      } : {}),
      id: form.id || uid(),
      empresaId,
      numero: form.numero || calcularProximoNumero(),
      serie: form.serie || parametros?.serie || '1',
      status: 'rascunho',
      prestadorCnpj: empresa?.cnpj || form.prestadorCnpj || '',
      prestadorRazaoSocial: empresa?.razaoSocial || form.prestadorRazaoSocial || '',
      dataEmissao: form.dataEmissao || hojeBrasilia(),
      dataCompetencia: form.dataCompetencia || hojeBrasilia().slice(0, 7),
      codigoServico: (form.codigoServico || '').replace(/\D/g, ''),
      valorServicos,
      valorDeducoes: deducoesForm,
      valorPis: retidosForm.pis,
      valorCofins: retidosForm.cofins,
      valorInss: retidosForm.cp,
      valorIr: retidosForm.irrf,
      valorCsll: retidosForm.csll,
      issRetido: issRetidoForm,
      aliquotaIss: aliquotaForm,
      valorIss: estimativa.valorIss,
      valorBaseCalculo: estimativa.valorBaseCalculo,
      valorLiquido: estimativa.valorLiquido,
      createdAt: form.createdAt || new Date().toISOString(),
    };
  };

  const [mostrarDadosObra, setMostrarDadosObra] = useState(false);
  // Partes do formulário da nota que ficam fechadas até o usuário (ou a nota) precisar delas.
  const [mostrarEndTomador, setMostrarEndTomador] = useState(false);
  const [mostrarCodigos, setMostrarCodigos] = useState(false);
  const [mostrarOpcoesNota, setMostrarOpcoesNota] = useState(false);
  const [mostrarIbsCbsNota, setMostrarIbsCbsNota] = useState(false);
  const [ibsCbsNota, setIbsCbsNota] = useState<{ cIndOp: string; cst: string; cClassTrib: string; indFinal: string }>({
    cIndOp: '',
    cst: '',
    cClassTrib: '',
    indFinal: '0',
  });
  const [ajusteIbsCbs, setAjusteIbsCbs] = useState<{
    finNFSe: '0' | '1' | '2';
    refNFSe: string;
    tpNota: string;
    vIBS: string;
    vCBS: string;
  }>({ finNFSe: '0', refNFSe: '', tpNota: '', vIBS: '', vCBS: '' });
  const [mostrarExtrasNota, setMostrarExtrasNota] = useState(false);
  const [buscandoCepObra, setBuscandoCepObra] = useState(false);

  const buscarCepObra = async (cepBruto: string) => {
    const cepLimpo = apenasDigitos(cepBruto).slice(0, 8);
    if (cepLimpo.length !== 8) return;
    setBuscandoCepObra(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cepLimpo}/json/`);
      if (res.ok) {
        const d = await res.json();
        if (!d.erro) {
          setForm(f => ({
            ...f,
            obraCep: cepLimpo,
            obraLogradouro: d.logradouro || f.obraLogradouro || '',
            obraBairro: d.bairro || f.obraBairro || '',
            ...(d.ibge && /^\d{7}$/.test(String(d.ibge)) ? { municipioPrestacao: String(d.ibge) } : {}),
          }));
          toast.success('Endereço da obra preenchido pelo CEP.');
        }
      }
    } catch {
      /* segue com preenchimento manual */
    } finally {
      setBuscandoCepObra(false);
    }
  };

  // Um segundo clique em "Emitir"/"Salvar" enquanto o primeiro ainda espera o Sefin criava
  // outro rascunho (o formulário ainda não tinha id): foi assim que surgiram cópias de notas
  // já emitidas (Wosniak/Pluma) e rascunhos repetidos (Wosniak/BRF).
  const salvandoNotaRef = useRef(false);
  const handleSave = async (emitir: boolean) => {
    if (salvandoNotaRef.current) return;
    salvandoNotaRef.current = true;
    try {
      await salvarNota(emitir);
    } finally {
      salvandoNotaRef.current = false;
    }
  };

  const salvarNota = async (emitir: boolean) => {
    if (!form.discriminacao?.trim()) { toast.error('Preencha a descrição do serviço.'); return; }
    if (form.semTomador) {
      if (issRetidoForm || totalRetidoFederal(retidosForm) > 0) { toast.error('Nota sem tomador não pode ter ISS retido nem retenção federal: quem retém é o tomador.'); return; }
    } else if (!form.tomadorCnpjCpf || !form.tomadorRazaoSocial) { toast.error('Preencha os dados do tomador.'); return; }
    if (!valorForm) { toast.error('Informe o valor do serviço.'); return; }
    if (deducoesForm > valorForm) { toast.error('A dedução não pode ser maior que o valor do serviço.'); return; }
    const exigeObra = servicoExigeObra(form.codigoServico);
    if (emitir && exigeObra) {
      const temCno = !!(form.obraCodigo || '').trim();
      const temEndObra = enderecoObraCompleto({
        cep: form.obraCep,
        logradouro: form.obraLogradouro,
        bairro: form.obraBairro,
      });
      if (!temCno && !temEndObra) {
        setMostrarDadosObra(true);
        toast.error('Para serviços de obra (ex: 07.02 terraplanagem), informe o Endereço completo da obra (CEP, logradouro e bairro) ou o Código da Obra (CNO).');
        return;
      }
    }
    const financeiroErro = financeiroInvalido(financeiroForm);
    if (financeiroErro) { toast.error(financeiroErro); return; }
    const aliquotaSimples = Number(aliquotaSimplesForm);
    if (emitir && ehSimples && !aliquotaSimplesValida(aliquotaSimples)) { toast.error(AVISO_ALIQUOTA_SIMPLES); return; }

    const rascunho = montarRascunho();
    if (aliquotaForm > 0) salvarUltimaAliquotaIss(empresaId, aliquotaForm);
    store.saveNfsE(rascunho);
    // O formulário passa a ter o id: qualquer novo salvamento atualiza este rascunho, não cria outro.
    setForm(f => ({ ...f, id: rascunho.id, numero: rascunho.numero, createdAt: rascunho.createdAt }));
    setNfseList(store.getNfsE(empresaId));
    await salvarAliquotaSimples(aliquotaSimples);
    if (!emitir) { setModalMode(null); return; }
    // O formulário só fecha se autorizada: em uma rejeição o usuário corrige ali mesmo.
    const autorizada = await handleTransmitir(rascunho, ehSimples ? aliquotaSimples : undefined);
    if (autorizada) setModalMode('ver');
    else setForm(store.getNfsE(empresaId).find(n => n.id === rascunho.id) || rascunho);
  };

  const gerarContaReceber = (nota: NfsE): NfsE => {
    if (nota.lancamentoId) return nota;
    const lancamento = {
      id: uid(),
      empresaId,
      data: nota.vencimento || nota.dataEmissao,
      descricao: `NFS-e nº ${nota.numero} — ${nota.tomadorRazaoSocial}`,
      valor: nota.valorLiquido,
      tipo: 'receita' as const,
      planoContaId: nota.planoContaId || '',
      portadorId: nota.portadorId || '',
      status: 'previsto' as const,
      numeroDocumento: `NFS-e ${nota.numero}`,
      observacao: `Competência: ${nota.dataCompetencia} | Serviço: ${nota.codigoServico} | Chave: ${nota.chaveAcesso}`,
      clienteId: nota.clienteId,
      origem: 'manual' as const,
      createdAt: new Date().toISOString(),
    };
    store.saveLancamento(lancamento);
    return { ...nota, lancamentoId: lancamento.id };
  };

  const garantirPronto = (): boolean => {
    if (prontoParaEmitir) return true;
    if (modoCliente) {
      toast.error(AVISO_FALE_COM_ESCRITORIO);
      return false;
    }
    toast.error(certVencido ? 'O certificado digital está vencido.' : 'Configure o município e o certificado antes de transmitir.');
    setShowConfigModal(true);
    return false;
  };

  const prepararNota = (nfse: NfsE) => {
    const padraoEmpresa = parametros?.cTribNacPadrao || parametros?.servicosConhecidos?.[0]?.cTribNac || '';
    const codServico = (nfse.codigoServico && nfse.codigoServico.trim()) || (nfse.cTribMun && nfse.cTribMun.length === 6 ? nfse.cTribMun : '') || padraoEmpresa;
    const codMun = nfse.cTribMun && nfse.cTribMun.length <= 3 && nfse.cTribMun !== codServico ? nfse.cTribMun : null;
    return { ...nfse, codigoServico: codServico, cTribMun: codMun };
  };

  const enviarAoSefin = async (nfse: NfsE, pTotTribSN?: number, lote?: string): Promise<ResultadoEnvio> => {
    setTransmitindoId(nfse.id);
    try {
      const notaAEnviar = prepararNota(nfse);

      const res = await fetch(lote ? '/api/nfse/lotes' : '/api/nfse/emitir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          empresaId,
          ...(lote ? { acao: 'transmitir', lote, ambiente: parametros?.ambiente, notaId: nfse.id } : { nota: notaAEnviar }),
          ...(pTotTribSN !== undefined ? { pTotTribSN } : {}),
          ...(ibsCbsNota.cIndOp.length === 6 && ibsCbsNota.cClassTrib.length === 6 ? { ibsCbs: ibsCbsNota } : {}),
          ...(!lote && (ajusteIbsCbs.finNFSe === '1' || ajusteIbsCbs.finNFSe === '2')
            ? {
                ajusteIbsCbs: {
                  finNFSe: ajusteIbsCbs.finNFSe,
                  refNFSe: apenasDigitos(ajusteIbsCbs.refNFSe) || null,
                  tpNota: ajusteIbsCbs.tpNota || null,
                  vIBS: Number(ajusteIbsCbs.vIBS) || 0,
                  vCBS: Number(ajusteIbsCbs.vCBS) || 0,
                },
              }
            : {}),
          ...(!lote && substituicaoForm?.chaveSubstituida ? { substituicao: substituicaoForm } : {}),
          enviarWhatsappEmissor: enviarWppEmissor && apenasDigitos(wppEmissorNumero).length >= 10,
          whatsappEmissor: wppEmissorNumero,
          tomadorWhatsapp: nfse.tomadorTelefone || '',
        }),
      });
      const dados = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (dados.nota) {
          store.saveNfsE({ ...nfse, ...dados.nota });
        } else if (!dados.incerto && dados.error) {
          // Problema barrado antes do envio: fica visível na linha do rascunho.
          store.saveNfsE({ ...nfse, ultimoErro: dados.error });
        }
        setNfseList(store.getNfsE(empresaId));
        // Erro 5xx sem resposta do sistema (ex.: tempo da função esgotado): a nota pode ter saído.
        const incerta = dados.incerto || (lote && res.status !== 422) || (res.status >= 500 && !dados.error);
        return {
          resultado: incerta ? 'incerta' : 'rejeitada',
          mensagem: dados.error || (incerta
            ? 'O servidor não confirmou o envio. Transmita de novo: o sistema consulta o Sefin antes e não duplica a nota.'
            : 'Não foi possível transmitir a nota.'),
        };
      }

      if (!dados.nota?.chaveAcesso || dados.nota.status !== 'emitida') {
        return { resultado: 'incerta', mensagem: 'Resposta sem chave de acesso. Confira a emissão antes de continuar.' };
      }
      const autorizada: NfsE = { ...nfse, ...dados.nota };
      // A nota só entra no financeiro se marcado. Nota de teste não tem valor fiscal e nunca entra.
      const final = autorizada.gerarContaReceber && autorizada.ambiente === 'producao' ? gerarContaReceber(autorizada) : autorizada;
      store.saveNfsE(final);
      if (!lote && substituicaoForm?.chaveSubstituida) {
        const antiga = store.getNfsE(empresaId).find(x => x.chaveAcesso === substituicaoForm.chaveSubstituida);
        if (antiga) store.saveNfsE({ ...antiga, status: 'cancelada' });
        setSubstituicaoForm(null);
      }
      setNfseList(store.getNfsE(empresaId));
      carregarEntregas(empresaId);
      if (dados.whatsappEnviado?.enviado) {
        toast.success('PDF da NFS-e enviado no seu WhatsApp (pronto para encaminhar ao cliente)!');
      } else if (enviarWppEmissor && dados.whatsappEnviado?.motivo) {
        toast.warning(`Nota emitida, mas o WhatsApp não foi enviado: ${dados.whatsappEnviado.motivo}`);
      }
      if (dados.whatsappTomadorEnviado?.enviado) {
        toast.success('PDF da NFS-e enviado automaticamente no WhatsApp do cliente via (46) 99980-0010!');
      } else if (apenasDigitos(nfse.tomadorTelefone || '').length >= 10 && dados.whatsappTomadorEnviado?.motivo) {
        toast.warning(`Nota emitida, mas o WhatsApp do cliente falhou: ${dados.whatsappTomadorEnviado.motivo}`);
      }
      return { resultado: 'autorizada', nota: final, recuperada: !!dados.recuperada, alertas: dados.alertas || [] };
    } catch {
      return { resultado: 'incerta', mensagem: 'A conexão caiu durante o envio e a emissão não foi confirmada. Transmita de novo: o sistema consulta o Sefin antes e não duplica a nota.' };
    } finally {
      setTransmitindoId(null);
    }
  };

  /** Devolve true se o Sefin autorizou a nota. */
  const handleTransmitir = async (nfse: NfsE, pTotTribSN?: number): Promise<boolean> => {
    if (transmitindoId || !garantirPronto()) return false;
    // Transmitindo pela lista, sem alíquota salva: abre a nota para informar.
    if (ehSimples && parametros?.pTotTribSN == null && pTotTribSN === undefined) {
      toast.error(AVISO_ALIQUOTA_SIMPLES);
      abrirEdicao(nfse);
      return false;
    }
    if (emProducao) {
      // Rascunho esquecido igual a uma nota que já saiu (mesmo tomador e valor, até 10 dias): avisa antes de emitir de novo.
      const docTomador = apenasDigitos(nfse.tomadorCnpjCpf || '');
      const cnpjEmp = apenasDigitos(empresa?.cnpj || '');
      const limite = Date.now() - 10 * 86400000;
      const igual = docTomador ? nfseList.find(n =>
        n.id !== nfse.id && n.status === 'emitida' && n.ambiente === 'producao' &&
        (!cnpjEmp || apenasDigitos(n.prestadorCnpj || '') === cnpjEmp) &&
        apenasDigitos(n.tomadorCnpjCpf || '') === docTomador &&
        Math.abs((n.valorServicos || 0) - (nfse.valorServicos || 0)) < 0.01 &&
        new Date(`${String(n.dataEmissao || '').slice(0, 10)}T12:00:00`).getTime() >= limite
      ) : undefined;
      const aviso = igual
        ? `ATENÇÃO: a NFS-e nº ${igual.numero} de ${fmt.currency(igual.valorServicos)} para este mesmo tomador já foi emitida em ${String(igual.dataEmissao).slice(0, 10).split('-').reverse().join('/')}. Emitir OUTRA nota igual?`
        : `Emitir nota fiscal REAL de ${fmt.currency(nfse.valorServicos)} para ${nfse.tomadorRazaoSocial}?`;
      const confirmado = await confirmAsync(aviso);
      if (!confirmado) return false;
    }

    const envio = await enviarAoSefin(nfse, pTotTribSN);
    if (envio.resultado !== 'autorizada') {
      if (envio.resultado === 'incerta') toast.warning(envio.mensagem, { duration: 15000 });
      else toast.error(envio.mensagem, { duration: 15000 });
      return false;
    }
    setViewItem(envio.nota);
    setModalMode('ver');
    toast.success(envio.recuperada
      ? `NFS-e ${envio.nota.numero} recuperada: a tentativa anterior já havia sido autorizada.`
      : `NFS-e ${envio.nota.numero} autorizada pelo Sefin.`);
    envio.alertas.forEach(alerta => toast.warning(alerta, { duration: 12000 }));
    if (podeEmitirBoleto && (envio.nota.emitirBoletoSicoob || nfse.emitirBoletoSicoob)) {
      abrirModalCobrancaNfse(envio.nota, true);
    }
    return true;
  };

  // ======================== EMISSÃO DE BOLETO / COBRANÇA PIX SICOOB PELA NFS-E ========================
  const [notaCobrancaModal, setNotaCobrancaModal] = useState<NfsE | null>(null);
  const [emitindoCobrancaNota, setEmitindoCobrancaNota] = useState(false);
  const [tipoCobrancaNota, setTipoCobrancaNota] = useState<'pix_imediato' | 'pix_vencimento'>('pix_imediato');
  const [chavePixNota, setChavePixNota] = useState('58033979000184');
  const [vencimentoCobrancaNota, setVencimentoCobrancaNota] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [resultadoCobrancaNota, setResultadoCobrancaNota] = useState<{
    txid: string;
    brcode: string;
    valor: string;
    status: string;
    chave: string;
  } | null>(null);
  const [enviandoEmailNfse, setEnviandoEmailNfse] = useState(false);

  const enviarBoletoNfsePorEmail = async (notaAlvo: NfsE, dadosCob: any, boletoLinha?: string) => {
    const emailDest = notaAlvo.tomadorEmail || '';
    const emailInformado = window.prompt(`Enviar NFS-e Nº ${notaAlvo.numero} e Boleto Sicoob para qual e-mail?`, emailDest);
    if (!emailInformado || !emailInformado.includes('@')) {
      if (emailInformado) toast.error('E-mail informado é inválido.');
      return;
    }

    setEnviandoEmailNfse(true);
    try {
      const res = await fetch('/api/email-servicos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipo: 'cobranca_boleto',
          empresaId,
          destinatarioEmail: emailInformado,
          destinatarioNome: notaAlvo.tomadorRazaoSocial,
          assunto: `NFS-e Nº ${notaAlvo.numero} e Boleto Sicoob — Privilege Consultoria`,
          nfseNumero: notaAlvo.numero,
          valor: Number(dadosCob.valor),
          vencimento: fmt.date(notaAlvo.vencimento || vencimentoCobrancaNota),
          linhaDigitavel: boletoLinha,
          brcodePix: dadosCob.brcode,
          txidPix: dadosCob.txid,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || 'Erro ao enviar e-mail.');
        return;
      }
      toast.success(`E-mail com NFS-e e Boleto enviado com sucesso para ${emailInformado}!`);
    } catch (e: any) {
      toast.error(`Falha no envio de e-mail: ${e.message}`);
    } finally {
      setEnviandoEmailNfse(false);
    }
  };

  const emitirCobrancaDaNota = async (notaAlvo: NfsE, tipoOverride?: 'pix_imediato' | 'pix_vencimento', vencOverride?: string) => {
    setEmitindoCobrancaNota(true);
    try {
      let sicoobClientId = '35fcd9a6-cf4b-470d-a665-9785af693fd5';
      try {
        const raw = localStorage.getItem(`cf_openfinance_free_configs_${empresaId}`);
        const parsed = raw ? JSON.parse(raw) : {};
        if (parsed?.sicoob?.clientId) sicoobClientId = parsed.sicoob.clientId;
      } catch {}

      const valorCob = Number(notaAlvo.valorLiquido || notaAlvo.valorServicos || 0);
      const venc = vencOverride || notaAlvo.vencimento || vencimentoCobrancaNota;
      const res = await fetch('/api/banco-extrato', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'emitir-cobranca-sicoob',
          empresaId,
          bankId: 'sicoob',
          ambiente: 'producao',
          clientId: sicoobClientId,
          usarCertificadoEmpresa: true,
          tipoCobranca: tipoOverride || tipoCobrancaNota,
          chavePix: chavePixNota,
          valor: valorCob,
          pagadorNome: notaAlvo.tomadorRazaoSocial,
          pagadorDocumento: notaAlvo.tomadorCnpjCpf,
          descricao: `NFS-e Nº ${notaAlvo.numero} — ${(notaAlvo.discriminacao || 'Serviços Prestados').slice(0, 90)}`,
          dataVencimento: venc,
          multaPercentual: 2,
          jurosMensalPercentual: 1,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        toast.error(data.error || 'Erro ao emitir cobrança Sicoob para esta NFS-e.');
        return;
      }

      const resultado = {
        txid: data.txid,
        brcode: data.brcode,
        valor: data.valor,
        status: data.status || 'ATIVA',
        chave: data.chave || chavePixNota,
      };
      setResultadoCobrancaNota(resultado);

      const notaAtualizada: NfsE = {
        ...notaAlvo,
        cobrancaTxid: data.txid,
        cobrancaBrcode: data.brcode,
        vencimento: venc,
      };
      store.saveNfsE(notaAtualizada);
      setNfseList(store.getNfsE(empresaId));
      toast.success(`Cobrança / Boleto Pix Sicoob emitido com sucesso para a NFS-e Nº ${notaAlvo.numero}!`);
    } catch (err) {
      toast.error(`Falha ao emitir cobrança Sicoob: ${(err as Error).message}`);
    } finally {
      setEmitindoCobrancaNota(false);
    }
  };

  const abrirModalCobrancaNfse = (nota: NfsE, autoEmitir = false) => {
    setNotaCobrancaModal(nota);
    const venc =
      nota.vencimento ||
      (() => {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        return d.toISOString().slice(0, 10);
      })();
    setVencimentoCobrancaNota(venc);
    if (nota.cobrancaBrcode && nota.cobrancaTxid && !autoEmitir) {
      setResultadoCobrancaNota({
        txid: nota.cobrancaTxid,
        brcode: nota.cobrancaBrcode,
        valor: String(nota.valorLiquido || nota.valorServicos || 0),
        status: 'ATIVA',
        chave: chavePixNota,
      });
    } else {
      setResultadoCobrancaNota(null);
      if (autoEmitir) {
        emitirCobrancaDaNota(nota, 'pix_imediato', venc);
      }
    }
  };

  // Só conta o que está na lista: uma ação nunca atinge uma nota que o filtro escondeu.
  const notasSelecionadas = filtered.filter(n => selecionadas.has(n.id));
  const rascunhosSelecionados = notasSelecionadas.filter(n => n.status === 'rascunho' && !ehNotaTomada(n, cnpjEmpresaAtual));
  const excluiveisSelecionadas = notasSelecionadas.filter(n => !n.chaveAcesso);
  const exportaveisSelecionadas = notasSelecionadas.filter(n => !!n.chaveAcesso);
  const todasMarcadas = filtered.length > 0 && notasSelecionadas.length === filtered.length;

  const alternarSelecao = (id: string) => setSelecionadas(atual => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    return novo;
  });

  const handleTransmitirLote = async (retomada?: LoteSalvo) => {
    if (transmitindoId || progressoLote || loteEmCurso.current || !garantirPronto()) return;
    const locais = store.getNfsE(empresaId);
    const excluidas = new Set(store.getDeletedRecords().filter(r => r.collection === 'cf_nfse').map(r => r.id));
    const fila = retomada ? retomada.itens.filter(podeRetomar).map(i => {
      const local = locais.find(n => n.id === i.nota.id);
      return conciliarItem(i, local);
    }).filter(podeRetomar).map(i => i.nota) : [...rascunhosSelecionados];
    if (!fila.length) { toast.info('Nenhum rascunho pendente. Atualize o lote.'); return; }
    if (fila.some(n => n.empresaId !== empresaId || excluidas.has(n.id))) {
      toast.error('Há um rascunho removido ou de outra empresa. Revise a seleção.'); return;
    }
    const emitidas = locais.filter(n => n.ambiente === parametros?.ambiente && !!n.chaveAcesso && !ehNotaTomada(n, cnpjEmpresaAtual));
    if (fila.some(n => existeNotaIgual(emitidas, n))) {
      toast.error('Pode haver nota já emitida para o mesmo tomador, valor e competência. Confira o histórico antes de continuar.'); return;
    }
    if (ehSimples && parametros?.pTotTribSN == null) {
      toast.error(`${AVISO_ALIQUOTA_SIMPLES} Abra uma nota ou use Configurar Emissor.`);
      return;
    }
    const total = fila.reduce((soma, n) => soma + n.valorServicos, 0);
    const pergunta = `${empresa?.razaoSocial}\n${retomada ? 'Retomar' : 'Transmitir'} ${fila.length} nota(s) ${emProducao ? 'REAIS' : 'de teste'} no total de ${fmt.currency(total)}?`;
    loteEmCurso.current = true;
    pausarLote.current = false;
    let autorizadas = 0;
    let rejeitadas = 0;
    let interrompidaPor = '';
    try {
      if (!(await confirmAsync(pergunta)) || pausarLote.current) return;
      setProgressoLote({ feitas: 0, total: fila.length });
      let lote = retomada?.id;
      if (!lote) {
        const res = await fetch('/api/nfse/lotes', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acao: 'criar', empresaId, ambiente: parametros?.ambiente, itens: fila.map(prepararNota) }),
        });
        const dados = await res.json();
        if (!res.ok || !dados.id) { toast.error(dados.error || 'Lote não registrado.'); return; }
        lote = dados.id;
      }
      // Uma por vez. Com resultado incerto para: o Sefin pode estar fora, e insistir só geraria mais incertezas.
      for (let i = 0; i < fila.length; i++) {
        if (pausarLote.current) { interrompidaPor = 'Pausado. As pendências estão no histórico de lotes.'; break; }
        const envio = await enviarAoSefin(fila[i], undefined, lote);
        if (envio.resultado === 'autorizada') {
          autorizadas++;
          setSelecionadas(atual => { const novo = new Set(atual); novo.delete(fila[i].id); return novo; });
        } else if (envio.resultado === 'rejeitada') {
          rejeitadas++;
        } else {
          interrompidaPor = envio.mensagem;
          break;
        }
        setProgressoLote({ feitas: i + 1, total: fila.length });
      }
      const resumo = `${autorizadas} autorizada(s), ${rejeitadas} rejeitada(s).`;
      if (interrompidaPor) toast.warning(`Lote interrompido. ${resumo} ${interrompidaPor}`, { duration: 20000 });
      else if (rejeitadas > 0) toast.warning(`${resumo} O motivo de cada rejeição está na linha do rascunho.`, { duration: 15000 });
      else toast.success(resumo);
    } catch {
      toast.error('Não foi possível concluir o lote. Consulte o histórico antes de repetir.');
    } finally {
      loteEmCurso.current = false;
      setProgressoLote(null);
      setRevisaoLotes(v => v + 1);
    }
  };

  const abrirCancelamento = (n: NfsE) => {
    setCancelModal(n);
    setMotivoCancel(1);
    setJustificativaCancel('');
    setExigeAnalise(false);
  };

  const aplicarCancelamento = (nota: NfsE, justificativa: string) => {
    store.saveNfsE(nota);
    if (nota.status === 'cancelada' && nota.lancamentoId) {
      const lancamento = store.getLancamentos().find(l => l.id === nota.lancamentoId);
      if (lancamento) {
        store.saveLancamento({ ...lancamento, observacao: `CANCELADO — NFS-e ${nota.numero}: ${justificativa}`, status: 'previsto' });
      }
    }
    setNfseList(store.getNfsE(empresaId));
    setCancelModal(null);
  };

  const handleCancelar = async () => {
    if (!cancelModal) return;
    const justificativa = justificativaCancel.trim();
    if (justificativa.length < 15 || justificativa.length > 200) {
      toast.error('A justificativa deve ter entre 15 e 200 caracteres.');
      return;
    }
    // Nota simulada não existe no Sefin: o cancelamento é só local.
    if (!cancelModal.chaveAcesso) {
      aplicarCancelamento({ ...cancelModal, status: 'cancelada', motivoCancelamento: justificativa }, justificativa);
      return;
    }

    setCancelando(true);
    try {
      const res = await fetch(`/api/nfse/${cancelModal.id}/cancelar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ motivo: motivoCancel, justificativa, modo: exigeAnalise ? 'analise' : 'direto' }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (dados.exigeAnalise) {
          setExigeAnalise(true);
          toast.warning('Este município não aceita cancelamento direto. Solicite a análise fiscal.');
        } else {
          toast.error(dados.error || 'Não foi possível cancelar a nota.', { duration: 12000 });
        }
        return;
      }
      aplicarCancelamento({ ...cancelModal, ...dados.nota }, justificativa);
      if (dados.nota.status === 'cancelada') {
        const emailInfo = dados.emailCancelamento;
        if (emailInfo?.enviado && emailInfo.destinatarios?.length > 0) {
          toast.success(`NFS-e cancelada! E-mail de cancelamento enviado para ${emailInfo.destinatarios.join(', ')}.`, { duration: 7000 });
        } else {
          toast.success('NFS-e cancelada no Sefin.');
        }
      } else {
        toast.success('Análise fiscal solicitada: a nota segue válida até o município decidir.');
      }
    } catch {
      toast.warning('A conexão caiu e o cancelamento não foi confirmado. Tente de novo.');
    } finally {
      setCancelando(false);
    }
  };

  const handleLimparSemChave = async () => {
    const semChave = store.getNfsE(empresaId).filter(n => !n.chaveAcesso);
    if (semChave.length === 0) { toast.info('Não há rascunhos nem notas simuladas para excluir.'); return; }
    if (!(await confirmAsync(`Excluir ${semChave.length} rascunho(s) e nota(s) simulada(s) e os lançamentos vinculados? Notas autorizadas pelo Sefin são mantidas.`))) return;
    semChave.forEach(n => {
      if (n.lancamentoId) store.deleteLancamento(n.lancamentoId);
      store.deleteNfsE(n.id);
    });
    setNfseList(store.getNfsE(empresaId));
    toast.success('Rascunhos e notas simuladas excluídos.');
  };

  /** Exclui rascunhos e notas simuladas. Nota com chave do Sefin nunca é excluída por aqui. */
  const handleExcluirSemChave = async (notas: NfsE[]) => {
    const alvo = notas.filter(n => !n.chaveAcesso);
    if (alvo.length === 0) return false;
    const nomeAlvo = alvo.length === 1 ? `a nota de ${alvo[0].tomadorRazaoSocial || 'tomador não informado'}` : `${alvo.length} notas sem autorização`;
    // Enviada e sem resposta: pode ter sido autorizada. Transmitir de novo é o que confirma, sem duplicar.
    const semConfirmacao = alvo.filter(n => n.nDps && !n.ultimoErro).length;
    const aviso = semConfirmacao > 0
      ? ` ATENÇÃO: ${semConfirmacao} já foi(ram) enviada(s) ao Sefin sem resposta e pode(m) ter sido autorizada(s). Antes de excluir, transmita de novo para confirmar.`
      : '';
    const confirmado = await confirmAsync(
      `Excluir ${nomeAlvo}? Os lançamentos vinculados também são excluídos, e isso não pode ser desfeito.${aviso}`,
      { title: 'Excluir rascunho', confirmText: 'Excluir', cancelText: 'Manter', danger: true },
    );
    if (!confirmado) return false;

    alvo.forEach(n => {
      if (n.lancamentoId) store.deleteLancamento(n.lancamentoId);
      store.deleteNfsE(n.id);
    });
    setNfseList(store.getNfsE(empresaId));
    setSelecionadas(atual => {
      const novo = new Set(atual);
      alvo.forEach(n => novo.delete(n.id));
      return novo;
    });
    toast.success(alvo.length === 1 ? 'Rascunho excluído.' : `${alvo.length} notas excluídas.`);
    return true;
  };

  const baixarExportacao = async (params: URLSearchParams, nomePadrao: string): Promise<number | null> => {
    const disparoDownload = (blob: Blob, nomeArquivo: string) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = nomeArquivo;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };

    const metaParams = new URLSearchParams(params);
    metaParams.set('meta', '1');
    const metaRes = await fetch(`/api/nfse/emissores/${empresaId}/exportar?${metaParams.toString()}`);
    if (!metaRes.ok) {
      const erro = await metaRes.json().catch(() => ({}));
      toast.error(erro.error || `Não foi possível exportar as notas (HTTP ${metaRes.status}).`);
      return null;
    }
    const meta = await metaRes.json();
    const allIds: string[] = Array.isArray(meta.ids) ? meta.ids : [];
    const fileNameFinal: string = meta.fileName || `${nomePadrao}.${params.get('formato') === 'pdf_unico' ? 'pdf' : 'zip'}`;
    if (allIds.length === 0) {
      toast.error('Nenhuma nota encontrada para exportação.');
      return null;
    }

    const formato = params.get('formato') || 'ambos';
    const chunkSize = formato === 'pdf_unico' ? 15 : 10;

    // Lote pequeno: baixa direto em 1 requisição
    if (allIds.length <= chunkSize) {
      const res = await fetch(`/api/nfse/emissores/${empresaId}/exportar?${params.toString()}`);
      if (!res.ok) {
        const erro = await res.json().catch(() => ({}));
        toast.error(erro.error || `Não foi possível exportar as notas (HTTP ${res.status}).`);
        return null;
      }
      const blob = await res.blob();
      const nomeArquivo = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || fileNameFinal;
      disparoDownload(blob, nomeArquivo);
      return Number(res.headers.get('X-Notas-Exportadas')) || allIds.length;
    }

    // Lote grande (sem limite!): divide em blocos de 10 e monta 1 ZIP completo no navegador
    const chunks: string[][] = [];
    for (let i = 0; i < allIds.length; i += chunkSize) {
      chunks.push(allIds.slice(i, i + chunkSize));
    }

    if (formato === 'pdf_unico') {
      for (let idx = 0; idx < chunks.length; idx++) {
        toast.info(`Gerando PDF parte ${idx + 1} de ${chunks.length}...`);
        const p = new URLSearchParams({ formato: 'pdf_unico', ids: chunks[idx].join(',') });
        const res = await fetch(`/api/nfse/emissores/${empresaId}/exportar?${p.toString()}`);
        if (!res.ok) {
          const erro = await res.json().catch(() => ({}));
          toast.error(erro.error || `Erro na parte ${idx + 1} (HTTP ${res.status}).`);
          return null;
        }
        const blob = await res.blob();
        const parteNome = fileNameFinal.replace(/\.pdf$/i, `_Parte${idx + 1}de${chunks.length}.pdf`);
        disparoDownload(blob, parteNome);
      }
      return allIds.length;
    }

    const todosArquivos: ArquivoZipClient[] = [];
    const nomesUsados = new Set<string>();
    for (let idx = 0; idx < chunks.length; idx++) {
      toast.info(`Exportando lote ${idx + 1} de ${chunks.length} (${allIds.length} notas no total)...`);
      const p = new URLSearchParams({ formato, ids: chunks[idx].join(','), json: '1' });
      const res = await fetch(`/api/nfse/emissores/${empresaId}/exportar?${p.toString()}`);
      if (!res.ok) {
        const erro = await res.json().catch(() => ({}));
        toast.error(erro.error || `Erro no lote ${idx + 1} (HTTP ${res.status}).`);
        return null;
      }
      const data = await res.json();
      for (const arq of data.arquivos || []) {
        let nome = String(arq.nome);
        if (nomesUsados.has(nome)) {
          const extIdx = nome.lastIndexOf('.');
          const base = extIdx >= 0 ? nome.slice(0, extIdx) : nome;
          const ext = extIdx >= 0 ? nome.slice(extIdx) : '';
          let seq = 2;
          while (nomesUsados.has(`${base}_${seq}${ext}`)) seq++;
          nome = `${base}_${seq}${ext}`;
        }
        nomesUsados.add(nome);
        todosArquivos.push({
          nome,
          conteudo: base64ToUint8Array(arq.base64),
        });
      }
    }

    const zipBlob = criarZipBlobClient(todosArquivos);
    disparoDownload(zipBlob, fileNameFinal);
    return allIds.length;
  };

  const handleExportarMes = async () => {
    if (!empresaId) return;
    setExportando(true);
    try {
      const params = new URLSearchParams({
        mes: mesExportacao,
        papel: papelExportacao,
        formato: formatoExportacao,
        incluirCanceladas: incluirCanceladasExport ? '1' : '0',
      });
      if ((await baixarExportacao(params, `NFSe-${mesExportacao}`)) === null) return;
      toast.success('Exportação concluída com sucesso!');
      setShowExportarModal(false);
    } catch {
      toast.error('Erro de conexão ao exportar os arquivos.');
    } finally {
      setExportando(false);
    }
  };

  const handleExportarSelecionadas = async () => {
    if (!empresaId || exportaveisSelecionadas.length === 0) return;
    setExportando(true);
    try {
      const params = new URLSearchParams({ formato: formatoExportacao, ids: exportaveisSelecionadas.map(n => n.id).join(',') });
      const exportadas = await baixarExportacao(params, 'NFSe-selecionadas');
      if (exportadas === null) return;
      const semArquivo = exportaveisSelecionadas.length - exportadas;
      toast.success(`${exportadas} nota(s) exportada(s).`);
      if (semArquivo > 0) toast.warning(`${semArquivo} nota(s) ficaram de fora porque o XML ainda não está no sistema.`);
    } catch {
      toast.error('Erro de conexão ao exportar os arquivos.');
    } finally {
      setExportando(false);
    }
  };

  const statusBadge = (n: NfsE) => {
    if (ehSimulada(n)) return <span className="badge" style={{ background: 'rgba(148,163,184,0.15)', color: 'var(--text-muted)' }}>Simulada</span>;
    if (n.cancelamentoEmAnalise) return <span className="badge badge-yellow">Canc. em análise</span>;
    if (n.status === 'emitida') return <span className="badge badge-green">Emitida</span>;
    if (n.status === 'cancelada') return <span className="badge badge-red">Cancelada</span>;
    return <span className="badge badge-yellow">Rascunho</span>;
  };

  const modalEmissores = showEmissoresModal && (
    <NfseEmissoresModal
      empresaAtualId={empresaId}
      onFechar={() => { setShowEmissoresModal(false); carregarListaEmissores(); }}
      onCertificadoAlterado={() => { if (empresaId) carregarConfig(empresaId); carregarListaEmissores(); }}
      onSelecionar={(emissor: EmpresaEmissora) => {
        setShowEmissoresModal(false);
        selecionarEmissorProprio(emissor);
      }}
    />
  );

  const emissoresAtivos = useMemo(() => {
    const empresaPronta = (e: EmpresaEmissora) => {
      const c = e.nfseConfig;
      if (!c) return false;
      if (c.procuracaoStatus === 'ativa') return true;
      if (c.usarProcuracao === false && c.certValidoAte) return true;
      return false;
    };
    const termo = buscaEmpresaRapida.trim().toLowerCase();
    const digitos = apenasDigitos(buscaEmpresaRapida);
    // Quando o usuário pesquisa por nome/CNPJ, busca em TODAS as empresas disponíveis (não esconde empresas sem procuração verificada ou com A1)
    if (termo) {
      return empresasDisponiveis.filter(e =>
        e.razaoSocial.toLowerCase().includes(termo)
        || (e.nomeFantasia || '').toLowerCase().includes(termo)
        || e.cnpj.includes(termo)
        || (digitos && apenasDigitos(e.cnpj).includes(digitos)),
      );
    }
    const prontas = empresasDisponiveis.filter(empresaPronta);
    return prontas.length > 0 ? prontas : empresasDisponiveis;
  }, [empresasDisponiveis, buscaEmpresaRapida]);

  if (!empresaId) return (
    <div
      className="nfse-ui"
      style={{
        padding: embutido ? 0 : '14px 20px 24px',
        background: embutido ? 'transparent' : 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
        minHeight: embutido ? undefined : '100%',
      }}
    >
      <div
        className={`nfse-escolha-card nfse-workbench-frame ${painel.directory}`}
        style={{
          maxWidth: 1480,
          margin: '0 auto',
          borderRadius: 14,
          border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
          background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
          boxShadow: '0 8px 28px rgba(20, 20, 19, 0.06)',
          overflow: 'hidden',
        }}
      >
        {modoCliente ? (
          <div style={{ padding: 28 }}>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--accent)', marginBottom: 6 }}>
              Emissor Nacional NFS-e
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 16px' }}>
              Carregando dados da empresa...
            </h3>
            <TableSkeleton rows={5} cols={6} />
          </div>
        ) : (
          <>
            <div className={painel.header}
              style={{
                background: 'linear-gradient(180deg, var(--dk-bg-ffffff, #ffffff) 0%, var(--dk-bg-faf9f6, #faf9f6) 100%)',
                color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                padding: '11px 18px',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: 'rgba(96, 0, 0, 0.08)',
                      border: '1px solid rgba(96, 0, 0, 0.18)',
                      color: 'var(--accent, var(--dk-tx-600000, #600000))',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <ReceiptText size={16} />
                  </span>
                  <div>
                    <h1 className={painel.title}>Emissor de NFS-e</h1>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                      Selecione uma empresa para consultar ou emitir notas.
                    </div>
                  </div>
                </div>
                {headerTabs}
              </div>

              <button
                type="button"
                className="btn btn-primary"
                style={{ height: 31, padding: '0 13px', fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setShowEmissoresModal(true)}
              >
                <KeyRound size={13} />
                Gerenciar Procurações &amp; Certificados ({empresasDisponiveis.filter(e => e.nfseConfig?.procuracaoStatus === 'ativa').length || empresasDisponiveis.length})
              </button>
            </div>

            {/* 2. Faixa de Busca Compacta */}
            <div className={painel.lookup}
              style={{
                padding: '16px',
                background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
                borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ position: 'relative', flex: '1 1 320px', minWidth: 220 }}>
                <Search size={13} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                <input
                  className="form-control"
                  style={{ height: 31, paddingLeft: 30, fontSize: 12 }}
                  aria-label="Buscar empresa por razão social, nome fantasia ou CNPJ"
                  placeholder="Nome da empresa ou CNPJ"
                  value={buscaEmpresaRapida}
                  onChange={e => setBuscaEmpresaRapida(e.target.value)}
                />
              </div>
              {buscaEmpresaRapida && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setBuscaEmpresaRapida('')}
                >
                  Limpar
                </button>
              )}
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                {emissoresAtivos.length > 120 ? `Exibindo 120 de ${emissoresAtivos.length} empresas` :
                  `${emissoresAtivos.length} ${emissoresAtivos.length === 1 ? 'empresa' : 'empresas'}`}
              </span>
            </div>

            {/* 3. Tabela de Empresas de Alta Densidade */}
            <div style={{ minHeight: 320, maxHeight: 'calc(100vh - 300px)', overflowY: 'auto', overflowX: 'auto', background: 'var(--bg-card)' }}>
              {emissoresAtivos.length === 0 ? (
                <div style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  {buscaEmpresaRapida ? 'Nenhum resultado. Confira o nome ou o CNPJ e tente novamente.' :
                    'Acesse Gerenciar Procurações e Certificados para importar ou verificar CNPJs.'}
                </div>
              ) : (
                <table className="data-table nfse-table nfse-escolha-tabela" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ fontSize: 11.5, padding: '8px 14px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2 }}>Empresa</th>
                      <th style={{ fontSize: 11.5, padding: '8px 12px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap' }}>CNPJ</th>
                      <th style={{ fontSize: 11.5, padding: '8px 12px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap' }}>Situação Fiscal</th>
                      <th style={{ fontSize: 11.5, padding: '8px 14px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}>Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emissoresAtivos.slice(0, 120).map((e, idx) => (
                      <tr
                        key={e.id}
                        style={{
                          cursor: 'pointer',
                          background: idx % 2 === 0 ? 'var(--bg-card)' : 'rgba(246, 245, 242, 0.45)',
                        }}
                        onClick={() => selecionarEmissorProprio(e)}
                      >
                        <td style={{ padding: '7px 14px' }}>
                          <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text-primary)' }}>{e.razaoSocial}</div>
                          {e.nomeFantasia && e.nomeFantasia !== e.razaoSocial && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{e.nomeFantasia}</div>
                          )}
                          <div className="nfse-escolha-cnpj-celular" style={{ display: 'none', fontSize: 11.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {formatarCnpj(e.cnpj)}
                          </div>
                        </td>
                        <td style={{ padding: '7px 12px', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontSize: 12, color: 'var(--text-secondary)' }}>
                          {formatarCnpj(e.cnpj)}
                        </td>
                        <td style={{ padding: '7px 12px', whiteSpace: 'nowrap' }}>
                          {e.nfseConfig?.procuracaoStatus === 'ativa' ? (
                            <span className="badge badge-green" style={{ whiteSpace: 'nowrap', fontSize: 11 }}>Procuração ativa</span>
                          ) : e.nfseConfig?.usarProcuracao === false && e.nfseConfig?.certValidoAte ? (
                            <span className="badge badge-green" style={{ whiteSpace: 'nowrap', fontSize: 11 }}>Certificado A1</span>
                          ) : (
                            <span className="badge" style={{ background: 'var(--bg-card2)', color: 'var(--text-secondary)', fontSize: 11 }}>Cadastrada</span>
                          )}
                        </td>
                        <td style={{ padding: '7px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: 11.5, padding: '4px 12px', borderRadius: 6 }}
                            onClick={ev => { ev.stopPropagation(); selecionarEmissorProprio(e); }}
                          >
                            Abrir emissor
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 4. Barra de Status Inferior */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '7px 16px',
                background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
                borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                fontSize: 11.5,
                color: 'var(--text-muted)',
              }}
            >
              <span>Clique em qualquer linha para abrir o emissor da empresa</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                Total cadastradas: {empresasDisponiveis.length}
              </span>
            </div>
          </>
        )}
      </div>
      {modalEmissores}
    </div>
  );

  return (
    <>
      {modalMode !== 'novo' && (
      <div
        className="nfse-ui"
        style={{
          padding: embutido ? 0 : '14px 20px 24px',
          background: embutido ? 'transparent' : 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
          minHeight: embutido ? undefined : '100%',
        }}
      >
        <div
          className="nfse-workbench-frame"
          style={{
            maxWidth: 1480,
            margin: '0 auto',
            borderRadius: 14,
            border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
            boxShadow: '0 8px 28px rgba(20, 20, 19, 0.06)',
            overflow: 'visible',
          }}
        >
          <div className={painel.header}
            style={{
              background: 'linear-gradient(180deg, var(--dk-bg-ffffff, #ffffff) 0%, var(--dk-bg-faf9f6, #faf9f6) 100%)',
              color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
              padding: '11px 18px',
              borderRadius: '13px 13px 0 0',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: 'rgba(96, 0, 0, 0.08)',
                    border: '1px solid rgba(96, 0, 0, 0.18)',
                    color: 'var(--accent, var(--dk-tx-600000, #600000))',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ReceiptText size={16} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', letterSpacing: '-0.01em', lineHeight: 1.15 }}>
                      NFS-e · Emissão &amp; Conferência
                    </span>
                    {emProducao ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: 'var(--dk-tx-15803d, #15803d)',
                          background: 'var(--dk-bg-f0fdf4, #f0fdf4)',
                          border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)',
                          padding: '1px 7px',
                          borderRadius: 99,
                        }}
                      >
                        <CheckCircle2 size={10} /> Produção
                      </span>
                    ) : (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: 'var(--dk-tx-b45309, #b45309)',
                          background: 'var(--dk-bg-fffbeb, #fffbeb)',
                          border: '1px solid var(--dk-bd-fde68a, #fde68a)',
                          padding: '1px 7px',
                          borderRadius: 99,
                        }}
                      >
                        <AlertTriangle size={10} /> Homologação
                      </span>
                    )}
                  </div>
                  {modoCliente && acessoCliente.empresas.length > 1 ? (
                    <select
                      className="form-control"
                      style={{
                        marginTop: 4,
                        height: 26,
                        maxWidth: 340,
                        fontSize: 11.5,
                        fontWeight: 600,
                        padding: '0 8px',
                        background: 'var(--dk-bg-ffffff, #ffffff)',
                        color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                        borderColor: 'var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                        borderRadius: 6,
                      }}
                      aria-label="Empresa emissora"
                      value={empresaId}
                      onChange={e => {
                        const escolhida = acessoCliente.empresas.find(x => x.id === e.target.value);
                        if (escolhida) selecionarEmpresaCliente(escolhida);
                      }}
                    >
                      {acessoCliente.empresas.map(e => (
                        <option key={e.id} value={e.id}>
                          {e.nomeFantasia || e.razaoSocial}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div style={{ position: 'relative', marginTop: 2 }} ref={trocaRapidaRef}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!modoCliente) {
                            setShowTrocaRapida(v => !v);
                            setBuscaTrocaRapida('');
                          }
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          fontSize: 11.5,
                          color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          cursor: modoCliente ? 'default' : 'pointer',
                        }}
                        title={modoCliente ? undefined : 'Clique para trocar rapidamente de empresa'}
                      >
                        <span>{empresa?.razaoSocial || empresa?.nomeFantasia}</span>
                        {empresa?.cnpj && (
                          <span style={{ fontWeight: 400, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontVariantNumeric: 'tabular-nums' }}>
                            · {formatarCnpj(empresa.cnpj)}
                          </span>
                        )}
                        {!modoCliente && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 2,
                              color: 'var(--accent, var(--dk-tx-600000, #600000))',
                              background: 'rgba(96, 0, 0, 0.06)',
                              border: '1px solid rgba(96, 0, 0, 0.16)',
                              borderRadius: 99,
                              padding: '0 6px',
                              fontSize: 10.5,
                              fontWeight: 600,
                            }}
                          >
                            Trocar <ChevronDown size={10} />
                          </span>
                        )}
                      </button>

                      {/* Dropdown de Troca Rápida em 1 Clique */}
                      {!modoCliente && showTrocaRapida && (() => {
                        const termo = buscaTrocaRapida.trim().toLowerCase();
                        const dig = apenasDigitos(buscaTrocaRapida);
                        const filtradas = empresasDisponiveis
                          .filter(e =>
                            !termo
                            || e.razaoSocial.toLowerCase().includes(termo)
                            || (e.nomeFantasia || '').toLowerCase().includes(termo)
                            || (!!dig && apenasDigitos(e.cnpj).includes(dig)),
                          )
                          .slice(0, 40);
                        return (
                          <div
                            style={{
                              position: 'absolute',
                              top: 'calc(100% + 6px)',
                              left: 0,
                              zIndex: 120,
                              width: 390,
                              maxWidth: '90vw',
                              background: 'var(--dk-bg-ffffff, #ffffff)',
                              border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                              borderRadius: 12,
                              boxShadow: '0 16px 36px -6px rgba(20, 20, 19, 0.18)',
                              overflow: 'hidden',
                            }}
                          >
                            <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border-light)', background: 'var(--bg-card2)' }}>
                              <div style={{ position: 'relative' }}>
                                <Search size={12} color="var(--text-muted)" style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)' }} />
                                <input
                                  autoFocus
                                  className="form-control"
                                  style={{ height: 30, paddingLeft: 27, fontSize: 12 }}
                                  placeholder="Buscar empresa ou CNPJ..."
                                  value={buscaTrocaRapida}
                                  onChange={ev => setBuscaTrocaRapida(ev.target.value)}
                                />
                              </div>
                            </div>
                            <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                              {filtradas.length === 0 ? (
                                <div style={{ padding: '16px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                                  Nenhuma empresa encontrada.
                                </div>
                              ) : filtradas.map(emp => {
                                const ativa = emp.id === empresaId;
                                return (
                                  <button
                                    key={emp.id}
                                    type="button"
                                    onClick={() => {
                                      setShowTrocaRapida(false);
                                      if (!ativa) selecionarEmissorProprio(emp);
                                    }}
                                    style={{
                                      width: '100%',
                                      textAlign: 'left',
                                      padding: '7px 12px',
                                      border: 'none',
                                      borderBottom: '1px solid var(--border-light)',
                                      background: ativa ? 'rgba(96, 0, 0, 0.06)' : 'var(--dk-bg-ffffff, #ffffff)',
                                      cursor: 'pointer',
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      gap: 8,
                                    }}
                                  >
                                    <div style={{ minWidth: 0 }}>
                                      <div style={{ fontSize: 12, fontWeight: ativa ? 700 : 600, color: ativa ? 'var(--accent)' : 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {emp.razaoSocial}
                                      </div>
                                      <div style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                        {formatarCnpj(emp.cnpj)}
                                      </div>
                                    </div>
                                    {ativa ? (
                                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)', flexShrink: 0 }}>Atual</span>
                                    ) : emp.nfseConfig?.procuracaoStatus === 'ativa' ? (
                                      <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--dk-tx-15803d, #15803d)', flexShrink: 0 }}>Procuração</span>
                                    ) : emp.nfseConfig?.usarProcuracao === false && emp.nfseConfig?.certValidoAte ? (
                                      <span style={{ fontSize: 10, fontWeight: 600, color: 'var(--dk-tx-0c5ba8, #0c5ba8)', flexShrink: 0 }}>Cert. A1</span>
                                    ) : null}
                                  </button>
                                );
                              })}
                            </div>
                            <div style={{ padding: '7px 10px', background: 'var(--bg-card2)', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{empresasDisponiveis.length} empresa(s)</span>
                              <button
                                type="button"
                                onClick={() => { setShowTrocaRapida(false); setShowEmissoresModal(true); }}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  color: 'var(--accent)',
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <KeyRound size={11} /> Procurações &amp; Certificados
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
              {headerTabs}
            </div>

            <div className="nfse-hero-actions" style={{ display: 'flex', gap: 7, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
              {onAbrirConsolidado && !modoCliente && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={onAbrirConsolidado}
                  title="Ver resumo consolidado de todas as empresas do escritório"
                >
                  <Layers size={13} /> Todas Empresas
                </button>
              )}

              <button
                type="button"
                className="btn btn-primary nfse-hero-primary-btn"
                style={{ height: 31, padding: '0 13px', fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                onClick={openNovo}
              >
                <Plus size={14} /> Nova Nota Manual
              </button>

              {ultimaNotaEmitida && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={() => copiarNota(ultimaNotaEmitida)}
                  title={`Nova nota com os dados da nº ${ultimaNotaEmitida.numero} (${ultimaNotaEmitida.tomadorRazaoSocial}). Você só ajusta o que mudou.`}
                >
                  <Copy size={13} /> Copiar última
                </button>
              )}

              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 31, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                onClick={() => setShowBuscarNotas(true)}
                disabled={!config}
                title="Sincronizar notas emitidas e tomadas diretamente no ADN Nacional (em segundo plano)"
              >
                <RefreshCw size={13} className={buscaAdnBg ? 'animate-spin' : ''} />{' '}
                {buscaAdnBg ? `ADN... (${buscaAdnBg.criadas})` : 'Buscar no ADN'}
              </button>

              {/* Menu Dropdown de Ferramentas e Gestão */}
              <div style={{ position: 'relative' }} ref={menuFerramentasRef}>
                <button
                  type="button"
                  onClick={() => setShowMenuFerramentas(!showMenuFerramentas)}
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <SlidersHorizontal size={13} /> Ferramentas <ChevronDown size={13} />
                </button>

                {showMenuFerramentas && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 8px)',
                      right: 0,
                      zIndex: 100,
                      background: 'var(--dk-bg-ffffff, #ffffff)',
                      border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                      borderRadius: 12,
                      padding: '6px',
                      minWidth: 255,
                      boxShadow: '0 14px 28px -6px rgba(20,20,19,0.18)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    {!modoCliente && (
                      <>
                        <button
                          type="button"
                          style={itemMenuDropdownStyle}
                          onClick={() => { setShowMenuFerramentas(false); setShowConfigModal(true); }}
                          disabled={!config}
                        >
                          <Settings size={15} color="#374151" /> Configurar Emissor
                        </button>

                        <button
                          type="button"
                          style={itemMenuDropdownStyle}
                          onClick={() => { setShowMenuFerramentas(false); setShowEmissoresModal(true); }}
                        >
                          <KeyRound size={15} color="#374151" /> Emissores por Procuração
                        </button>

                        <button
                          type="button"
                          style={itemMenuDropdownStyle}
                          onClick={() => { setShowMenuFerramentas(false); setShowAcessoClienteModal(true); }}
                          disabled={!empresa}
                        >
                          <Users size={15} color="#374151" /> Login do Cliente
                        </button>

                        <button
                          type="button"
                          style={itemMenuDropdownStyle}
                          onClick={() => { setShowMenuFerramentas(false); setShowCndModal(true); }}
                        >
                          <ShieldCheck size={15} color="#0284c7" /> Situação Federal (SITFIS)
                        </button>
                      </>
                    )}

                    {modoCliente && (
                      <button
                        type="button"
                        style={itemMenuDropdownStyle}
                        onClick={() => { setShowMenuFerramentas(false); setShowCertClienteModal(true); }}
                        disabled={!empresa}
                      >
                        <KeyRound size={15} color="#0284c7" /> Meu Certificado Digital A1
                      </button>
                    )}

                    <button
                      type="button"
                      style={itemMenuDropdownStyle}
                      onClick={() => { setShowMenuFerramentas(false); setShowRecorrenciasModal(true); }}
                    >
                      <CalendarClock size={15} color="#600000" /> Contratos Mensais (Recorrência)
                    </button>

                    <button
                      type="button"
                      style={itemMenuDropdownStyle}
                      onClick={() => {
                        setShowMenuFerramentas(false);
                        setMesExportacao(mesFiltro || hojeBrasilia().slice(0, 7));
                        setPapelExportacao(papelFiltro);
                        setShowExportarModal(true);
                      }}
                    >
                      <Download size={15} color="#374151" /> Exportar Mês
                    </button>

                    <button
                      type="button"
                      style={itemMenuDropdownStyle}
                      onClick={() => { setShowMenuFerramentas(false); handleEnviarFechamentoWhatsapp(); }}
                      disabled={enviandoFechamentoWpp}
                    >
                      <WhatsAppIcon size={15} /> {enviandoFechamentoWpp ? 'Enviando Fechamento...' : 'Fechamento Mensal no WhatsApp'}
                    </button>

                    <button
                      type="button"
                      style={itemMenuDropdownStyle}
                      onClick={() => { setShowMenuFerramentas(false); setShowCopiarModal(true); }}
                    >
                      <Copy size={15} color="#374151" /> Copiar Notas em Lote
                    </button>

                    <button
                      type="button"
                      style={itemMenuDropdownStyle}
                      onClick={() => { setShowMenuFerramentas(false); setShowImportarModal(true); }}
                    >
                      <UploadCloud size={15} color="#374151" /> Importar Lista
                    </button>

                    {emProducao && (
                      <button
                        type="button"
                        style={itemMenuDropdownStyle}
                        onClick={() => { setShowMenuFerramentas(false); handleSincronizarSequenciaOficial(); }}
                        disabled={sincronizandoSequencia}
                      >
                        <RefreshCw size={15} color="#16a34a" /> Sincronizar Sequência (#{parametros?.proximoNDpsProducao || 1})
                      </button>
                    )}

                    {!modoCliente && (
                      <button
                        type="button"
                        style={{ ...itemMenuDropdownStyle, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                        onClick={() => { setShowMenuFerramentas(false); handleLimparSemChave(); }}
                      >
                        <Trash2 size={15} color="#b91c1c" /> Limpar Rascunhos
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Alerta crítico de configuração (só aparece se houver erro) */}
          {erroConfig && (
            <div
              style={{
                background: 'var(--dk-bg-fef2f2, #fef2f2)',
                borderBottom: '1px solid var(--dk-bd-fecaca, #fecaca)',
                padding: '8px 16px',
                fontSize: 12.5,
                color: 'var(--dk-tx-991b1b, #991b1b)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{erroConfig}</span>
            </div>
          )}

          <div className={painel.filters}
            style={{
              padding: '10px 16px',
              background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
              borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {/* Linha 1: Pílulas Papel + Período Rápido + Situação + Datas */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
              <div className="nfse-seg">
                <button
                  type="button"
                  onClick={() => { setPapelFiltro('prestadas'); setStatusFiltro(''); }}
                  className={`nfse-seg-btn${papelFiltro === 'prestadas' ? ' active' : ''}`}
                >
                  Emitidas ({notasPrestadasNoPeriodo.length})
                </button>
                <button
                  type="button"
                  onClick={() => { setPapelFiltro('tomadas'); if (statusFiltro === 'rascunho') setStatusFiltro(''); }}
                  className={`nfse-seg-btn${papelFiltro === 'tomadas' ? ' active' : ''}`}
                >
                  Tomadas ({notasTomadasNoPeriodo.length})
                </button>
              </div>

              {(() => {
                const mesAtual = hojeBrasilia().slice(0, 7);
                const [anoA, mesA] = mesAtual.split('-').map(Number);
                const dtAnt = new Date(anoA, mesA - 2, 1);
                const mesAnterior = `${dtAnt.getFullYear()}-${String(dtAnt.getMonth() + 1).padStart(2, '0')}`;
                return (
                  <div className="nfse-seg">
                    <button
                      type="button"
                      onClick={() => { setMesFiltro(mesAtual); setDataInicioFiltro(''); setDataFimFiltro(''); }}
                      className={`nfse-seg-btn${mesFiltro === mesAtual && !dataInicioFiltro && !dataFimFiltro ? ' active' : ''}`}
                    >
                      Este mês
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMesFiltro(mesAnterior); setDataInicioFiltro(''); setDataFimFiltro(''); }}
                      className={`nfse-seg-btn${mesFiltro === mesAnterior && !dataInicioFiltro && !dataFimFiltro ? ' active' : ''}`}
                    >
                      Mês anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => { setMesFiltro(''); setDataInicioFiltro(''); setDataFimFiltro(''); }}
                      className={`nfse-seg-btn${!mesFiltro && !dataInicioFiltro && !dataFimFiltro ? ' active' : ''}`}
                    >
                      Tudo
                    </button>
                  </div>
                );
              })()}

              <input
                type="month"
                className="form-control"
                title="Filtrar por mês"
                style={{ height: 31, fontSize: 12, width: 136, padding: '0 8px' }}
                value={mesFiltro}
                onChange={e => {
                  setMesFiltro(e.target.value);
                  if (e.target.value) {
                    setDataInicioFiltro('');
                    setDataFimFiltro('');
                  }
                }}
              />

              <input
                type="date"
                className="form-control"
                title="Data inicial"
                aria-label="Data inicial"
                style={{ height: 31, fontSize: 12, width: 126, padding: '0 8px' }}
                value={dataInicioFiltro}
                onChange={e => {
                  setDataInicioFiltro(e.target.value);
                  if (e.target.value) setMesFiltro('');
                }}
              />

              <input
                type="date"
                className="form-control"
                title="Data final"
                aria-label="Data final"
                style={{ height: 31, fontSize: 12, width: 126, padding: '0 8px' }}
                value={dataFimFiltro}
                onChange={e => {
                  setDataFimFiltro(e.target.value);
                  if (e.target.value) setMesFiltro('');
                }}
              />

              {(mesFiltro || dataInicioFiltro || dataFimFiltro || statusFiltro || search) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 10px', fontSize: 12 }}
                  onClick={() => {
                    setMesFiltro('');
                    setDataInicioFiltro('');
                    setDataFimFiltro('');
                    setStatusFiltro('');
                    setSearch('');
                  }}
                >
                  Limpar
                </button>
              )}

              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  onClick={alternarAnaliseIa}
                  className="btn btn-secondary"
                  style={{
                    height: 31,
                    padding: '0 11px',
                    fontSize: 12,
                    borderColor: analiseIaVisivel ? 'var(--accent, #600000)' : undefined,
                    color: analiseIaVisivel ? 'var(--accent, var(--dk-tx-600000, #600000))' : undefined,
                  }}
                >
                  <Sparkles size={12} /> {analiseIaVisivel ? 'Ocultar IA' : 'Análise IA'}
                </button>
              </div>
            </div>

            <div className={painel.status} role="group" aria-label="Filtrar notas por situação">
              {(['', 'emitida', 'rascunho', 'cancelada'] as const).map(valor => {
                if (valor === 'rascunho' && papelFiltro === 'tomadas') return null;
                const titulo = { '': 'Todas', emitida: papelFiltro === 'tomadas' ? 'Autorizadas' : 'Emitidas',
                  rascunho: 'Rascunhos', cancelada: 'Canceladas' }[valor];
                return <button key={valor} type="button" aria-pressed={statusFiltro === valor}
                  onClick={() => setStatusFiltro(valor)}>
                  {titulo}<b>{valor ? notasDaBusca.filter(n => n.status === valor).length : notasDaBusca.length}</b>
                </button>;
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 320px', minWidth: 220 }}>
                <Search size={13} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                <input
                  className="form-control"
                  style={{ height: 31, paddingLeft: 30, fontSize: 12 }}
                  placeholder={
                    papelFiltro === 'tomadas'
                      ? 'Procurar por número, chave, prestador/fornecedor, CNPJ ou descrição...'
                      : 'Procurar por número, chave, tomador/cliente, CNPJ/CPF ou descrição...'
                  }
                  aria-label="Buscar nota por número, chave, empresa, documento ou descrição"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                />
              </div>

              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                {filtered.length} {filtered.length === 1 ? 'nota encontrada' : 'notas encontradas'}
              </span>
            </div>
          </div>

          {/* Análise automática com IA (quando ativada pelo botão) */}
          {analiseIaVisivel && (
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
              <NfseRelatorios
                notas={notasPrestadasNoPeriodo}
                empresa={empresa}
                ambiente={parametros?.ambiente ?? null}
                periodo={rotuloPeriodo}
                analiseIaVisivel={analiseIaVisivel}
                onAlternarAnaliseIa={alternarAnaliseIa}
              />
              <NfseInsights
                notas={nfseList}
                empresa={empresa}
                config={config}
                papelFiltro={papelFiltro}
                mesFiltro={mesFiltro}
                onFiltrarRascunhos={() => {
                  setPapelFiltro('prestadas');
                  setStatusFiltro('rascunho');
                }}
                onFiltrarTomadas={() => {
                  setPapelFiltro('tomadas');
                  setStatusFiltro('');
                }}
                onFiltrarPrestadas={() => {
                  setPapelFiltro('prestadas');
                  setStatusFiltro('');
                }}
                onBuscarTomador={(termo: string) => {
                  setSearch(termo);
                }}
                onAbrirConfig={() => setShowConfigModal(true)}
                onAbrirCopilot={() => window.dispatchEvent(new CustomEvent('abrirCopilotoFiscal'))}
              />
            </div>
          )}

          {parametros?.ambiente && <NfseHistoricoLotes key={empresaId + parametros.ambiente + revisaoLotes}
            empresaId={empresaId} ambiente={parametros.ambiente} revisao={revisaoLotes}
            ocupado={!!progressoLote || !!transmitindoId} retomar={handleTransmitirLote} />}
          {progressoLote && <div role="status" style={{ padding: 12 }}>
            {progressoLote.feitas} de {progressoLote.total} processadas
            <button type="button" className="btn btn-secondary" style={{ marginLeft: 12 }}
              onClick={() => { pausarLote.current = true; toast.info('Pausa solicitada após a nota em andamento.'); }}>Pausar lote</button>
          </div>}
          {/* Barra de Transmissão / Ações em Lote */}
          {notasSelecionadas.length > 0 && (
            <div
              style={{
                padding: '9px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
                background: 'rgba(96, 0, 0, 0.05)',
                borderBottom: '1px solid rgba(96, 0, 0, 0.18)',
              }}
            >
              <span style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                <strong>{notasSelecionadas.length}</strong> nota(s) selecionada(s) —{' '}
                <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(notasSelecionadas.reduce((soma, n) => soma + n.valorServicos, 0))}</strong>
              </span>
              <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {exportaveisSelecionadas.length > 0 && (
                  <>
                    <select
                      className="form-control"
                      aria-label="Formato da exportação"
                      style={{ width: 'auto', height: 29, fontSize: 12, padding: '0 8px' }}
                      value={formatoExportacao}
                      onChange={e => setFormatoExportacao(e.target.value as typeof formatoExportacao)}
                      disabled={exportando}
                    >
                      <option value="ambos">PDF e XML (ZIP)</option>
                      <option value="pdf">Só PDF (ZIP)</option>
                      <option value="xml">Só XML (ZIP)</option>
                      <option value="pdf_unico">Um único PDF</option>
                    </select>
                    <button
                      className="btn btn-secondary"
                      style={{ height: 29, padding: '0 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      onClick={handleExportarSelecionadas}
                      disabled={exportando || !!progressoLote}
                    >
                      <Download size={12} />
                      {exportando ? 'Gerando...' : `Baixar (${exportaveisSelecionadas.length})`}
                    </button>
                  </>
                )}
                {excluiveisSelecionadas.length > 0 && (
                  <button
                    className="btn btn-secondary"
                    style={{ height: 29, padding: '0 10px', borderColor: 'var(--dk-bd-fca5a5, #fca5a5)', color: 'var(--dk-tx-b91c1c, #b91c1c)', fontSize: 12 }}
                    onClick={() => handleExcluirSemChave(excluiveisSelecionadas)}
                    disabled={!!transmitindoId || !!progressoLote}
                  >
                    Excluir ({excluiveisSelecionadas.length})
                  </button>
                )}
                {rascunhosSelecionados.length > 0 && (
                  <button
                    className="btn btn-primary"
                    style={{ height: 29, padding: '0 14px', fontSize: 12, fontWeight: 600 }}
                    onClick={() => handleTransmitirLote()}
                    disabled={!!transmitindoId || !!progressoLote}
                  >
                    {progressoLote
                      ? `Transmitindo ${progressoLote.feitas + 1} de ${progressoLote.total}...`
                      : `${emProducao ? 'Emitir Selecionadas' : 'Emitir Selecionadas (Teste)'} (${rascunhosSelecionados.length})`}
                  </button>
                )}
                <button
                  className="btn btn-secondary"
                  style={{ height: 29, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setSelecionadas(new Set())}
                  disabled={!!progressoLote}
                >
                  Limpar seleção
                </button>
              </div>
            </div>
          )}

          {/* 3. Tabela Principal de Alta Densidade (Estrela da Tela — idêntica ao Resumo Contador) */}
          <div className="nfse-desktop-table" style={{ minHeight: 340, maxHeight: 'calc(100vh - 420px)', overflowY: 'auto', overflowX: 'auto', background: 'var(--bg-card)' }}>
            <table className="data-table nfse-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ width: 32, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2 }}>
                    <input
                      type="checkbox"
                      aria-label="Selecionar todas as notas da lista"
                      title="Selecionar todas as notas da lista"
                      disabled={!!progressoLote || filtered.length === 0}
                      checked={todasMarcadas}
                      onChange={e => setSelecionadas(e.target.checked ? new Set(filtered.map(n => n.id)) : new Set())}
                    />
                  </th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap' }}>NFS-e</th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap' }}>Emissão / Comp.</th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2 }}>{papelFiltro === 'tomadas' ? 'Prestador (Fornecedor)' : 'Tomador (Cliente)'}</th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2 }}>Serviço</th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2 }}>Situação</th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}>Valor Líquido</th>
                  <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <div style={{ padding: '44px 20px', textAlign: 'center' }}>
                        <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginBottom: 4 }}>
                          {papelFiltro === 'tomadas'
                            ? 'Nenhum serviço tomado encontrado neste período'
                            : 'Nenhuma nota fiscal emitida encontrada neste período'}
                        </h3>
                        <p style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', margin: 0 }}>
                          {papelFiltro === 'tomadas'
                            ? 'Clique em "Buscar no ADN" no topo para sincronizar os serviços tomados.'
                            : 'Crie uma nota manual, busque notas no ADN ou ajuste o filtro de período.'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  notasPaginadas.map((n, idx) => {
                    const tomada = ehNotaTomada(n, cnpjEmpresaAtual);
                    const nomeContraparte = tomada ? (n.prestadorRazaoSocial || 'Prestador') : n.tomadorRazaoSocial;
                    const docContraparte = tomada ? n.prestadorCnpj : n.tomadorCnpjCpf;
                    const enviadas: string[] = [];
                    if (!tomada && n.status === 'emitida' && entregasMap[n.id]) {
                      if (entregasMap[n.id].emailEnviadoEm) enviadas.push('E-mail');
                      if (entregasMap[n.id].whatsappEnviadoEm) enviadas.push('WhatsApp');
                    }
                    return (
                      <tr
                        key={n.id}
                        style={{
                          opacity: n.status === 'cancelada' || ehSimulada(n) ? 0.6 : 1,
                          background: idx % 2 === 0 ? 'var(--bg-card)' : 'rgba(246, 245, 242, 0.45)',
                        }}
                      >
                        <td style={{ padding: '6px 10px' }}>
                          <input
                            type="checkbox"
                            aria-label={`Selecionar nota de ${nomeContraparte}`}
                            disabled={!!progressoLote}
                            checked={selecionadas.has(n.id)}
                            onChange={() => alternarSelecao(n.id)}
                          />
                        </td>
                        <td style={{ padding: '6px 10px', fontWeight: 700, fontSize: 12.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {n.status === 'rascunho' ? <span style={{ color: 'var(--text-muted, #9ca3af)' }}>—</span> : n.numero}
                        </td>
                        <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>
                          <div style={{ fontSize: 12, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{fmt.date(n.dataEmissao)}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontVariantNumeric: 'tabular-nums' }}>{competenciaBr(n.dataCompetencia)}</div>
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 16,
                                height: 16,
                                borderRadius: 4,
                                fontSize: 10,
                                fontWeight: 800,
                                flexShrink: 0,
                                background: tomada ? 'rgba(96, 0, 0, 0.1)' : 'rgba(12, 91, 168, 0.12)',
                                color: tomada ? 'var(--accent, var(--dk-tx-600000, #600000))' : 'var(--dk-tx-0c5ba8, #0c5ba8)',
                              }}
                              title={tomada ? 'Prestador (Serviço Tomado)' : 'Tomador (Serviço Prestado)'}
                            >
                              {tomada ? 'P' : 'T'}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontSize: 12.5, lineHeight: 1.25 }}>{nomeContraparte}</div>
                              <div style={{ fontSize: 11, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatarCpfCnpj(docContraparte)}</div>
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '6px 10px', fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', maxWidth: 230 }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', fontSize: 11.5 }}>{n.codigoServico}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.discriminacao}</div>
                        </td>
                        <td style={{ padding: '6px 10px' }}>
                          {statusBadge(n)}
                          {enviadas.length > 0 && (
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 2 }}>
                              Enviada: {enviadas.join(' · ')}
                            </div>
                          )}
                          {n.chaveAcesso && n.ambiente === 'homologacao' && (
                            <div style={{ fontSize: 10.5, color: 'var(--dk-tx-b45309, #b45309)', marginTop: 2 }}>Teste, sem valor fiscal</div>
                          )}
                          {n.gerarContaReceber && (
                            <div style={{ fontSize: 10.5, color: 'var(--dk-tx-525252, #525252)', marginTop: 2 }}>
                              {n.lancamentoId ? 'Conta a receber gerada' : 'Gera conta a receber'}
                            </div>
                          )}
                          {n.status === 'rascunho' && n.ultimoErro && (() => {
                            const diag = diagnosticarErroNfse(n.ultimoErro);
                            return (
                              <div style={{ fontSize: 11.5, color: 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 4, maxWidth: 240 }}>
                                <div>{n.ultimoErro}</div>
                                {diag && (
                                  <div style={{ marginTop: 4, padding: '4px 7px', borderRadius: 6, background: 'var(--dk-bg-fffbeb, #fffbeb)', border: '1px solid var(--dk-bd-fde68a, #fde68a)', color: 'var(--dk-tx-92400e, #92400e)', fontSize: 11.5 }}>
                                    <div><strong>Como resolver:</strong> {diag.dica}</div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (diag.acaoTipo === 'zerar_deducao') {
                                          abrirEdicao({ ...n, valorDeducoes: 0, ultimoErro: null });
                                          toast.info('Dedução zerada no rascunho. Confira e clique em Emitir.');
                                        } else if (diag.acaoTipo === 'abrir_config' && !modoCliente) {
                                          setShowConfigModal(true);
                                        } else {
                                          abrirEdicao(n);
                                        }
                                      }}
                                      style={{
                                        marginTop: 4,
                                        padding: '2px 7px',
                                        borderRadius: 5,
                                        border: '1px solid #d97706',
                                        background: 'var(--dk-bg-ffffff, #ffffff)',
                                        color: 'var(--dk-tx-b45309, #b45309)',
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      {diag.acaoLabel}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td style={{ padding: '6px 10px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: n.status === 'cancelada' ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                          {fmt.currency(n.valorLiquido)}
                        </td>
                        <td style={{ padding: '6px 10px', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: 2, justifyContent: 'flex-end', alignItems: 'center' }}>
                            <button
                              type="button"
                              className="nfse-act-btn"
                              onClick={() => { setViewItem(n); setModalMode('ver'); }}
                            >
                              Ver
                            </button>
                            {n.chaveAcesso && (
                              <>
                                <a
                                  className="nfse-act-btn pdf"
                                  href={`/api/nfse/${n.id}/danfse?baixar=1`}
                                  title="Baixar DANFSe em PDF"
                                >
                                  <FileText size={11} /> PDF
                                </a>
                                <a
                                  className="nfse-act-btn xml"
                                  href={`/api/nfse/${n.id}/xml`}
                                  download
                                  title="Baixar XML Oficial"
                                >
                                  <FileCode size={11} /> XML
                                </a>
                              </>
                            )}
                            {!tomada && n.status === 'rascunho' && (
                              <>
                                <button
                                  type="button"
                                  className="nfse-act-btn"
                                  onClick={() => abrirEdicao(n)}
                                >
                                  Editar
                                </button>
                                <button
                                  type="button"
                                  className="nfse-act-btn danger"
                                  onClick={() => handleExcluirSemChave([n])}
                                  disabled={!!transmitindoId || !!progressoLote}
                                >
                                  Excluir
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  style={{ fontSize: 11, padding: '2px 9px', height: 24, borderRadius: 6, fontWeight: 600, marginLeft: 2 }}
                                  onClick={() => handleTransmitir(n)}
                                  disabled={!!transmitindoId}
                                >
                                  {transmitindoId === n.id ? 'Enviando...' : 'Transmitir'}
                                </button>
                              </>
                            )}
                            {podeEmitirBoleto && !tomada && n.status === 'emitida' && (
                              <button
                                type="button"
                                className="nfse-act-btn success"
                                style={n.cobrancaBrcode ? { background: 'var(--dk-bg-f0fdf4, #f0fdf4)', borderColor: 'var(--dk-bd-bbf7d0, #bbf7d0)' } : undefined}
                                onClick={() => abrirModalCobrancaNfse(n, false)}
                                title="Emitir ou visualizar Boleto / Cobrança Pix Sicoob vinculada a esta NFS-e"
                              >
                                {n.cobrancaBrcode ? '✓ Boleto' : 'Boleto'}
                              </button>
                            )}
                            {tomada && n.status !== 'cancelada' && (
                              chavesTomadasLancadas.has(n.chaveAcesso || n.id) ? (
                                <span
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 700,
                                    padding: '2px 7px',
                                    borderRadius: 6,
                                    background: 'var(--dk-bg-dcfce7, #dcfce7)',
                                    color: 'var(--dk-tx-166534, #166534)',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title="NFS-e tomada já lançada no Contas a Pagar"
                                >
                                  ✓ No Pagar
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="nfse-act-btn success"
                                  onClick={() =>
                                    setNotaTomadaParaPagar({
                                      origem: 'nfse',
                                      notaId: n.id,
                                      empresaId,
                                      chaveAcesso: n.chaveAcesso || n.id,
                                      numero: n.numero || 'S/N',
                                      dataEmissao: String(n.dataEmissao || '').slice(0, 10),
                                      valorTotal: Number(n.valorLiquido || n.valorServicos || 0),
                                      descricaoPadrao: `NFS-e ${n.numero || ''} — ${n.prestadorRazaoSocial || 'Prestador'}`,
                                      fornecedor: {
                                        cpfCnpj: n.prestadorCnpj || '',
                                        nome: n.prestadorRazaoSocial || 'Fornecedor de Serviço',
                                      },
                                    })
                                  }
                                  title="Cadastrar fornecedor e lançar esta NFS-e tomada no Contas a Pagar"
                                >
                                  + Pagar
                                </button>
                              )
                            )}
                            {!tomada && n.status === 'emitida' && n.chaveAcesso && (
                              <button
                                type="button"
                                className="nfse-act-btn success"
                                onClick={() => handleReenviarWhatsappNota(n)}
                                disabled={reenviandoWppId === n.id}
                                title="Enviar/reenviar PDF da NFS-e no WhatsApp do cliente via (46) 99980-0010"
                              >
                                <WhatsAppIcon size={12} /> {reenviandoWppId === n.id ? '...' : 'WhatsApp'}
                              </button>
                            )}
                            {!tomada && n.status !== 'rascunho' && (
                              <button
                                type="button"
                                className="nfse-act-btn"
                                onClick={() => copiarNota(n)}
                                title="Criar uma nova nota com os mesmos dados"
                              >
                                <Copy size={11} /> Copiar
                              </button>
                            )}
                            {!tomada && n.status === 'emitida' && n.chaveAcesso && !n.cancelamentoEmAnalise && (
                              <button
                                type="button"
                                className="nfse-act-btn warn"
                                onClick={() => substituirNota(n)}
                                title="Substituir oficialmente esta NFS-e (emite a nova e cancela a anterior no SEFIN)"
                              >
                                <ArrowLeftRight size={11} /> Substituir
                              </button>
                            )}
                            {!tomada && n.status === 'emitida' && !n.cancelamentoEmAnalise && (
                              <button
                                type="button"
                                className="nfse-act-btn danger"
                                onClick={() => abrirCancelamento(n)}
                              >
                                Cancelar
                              </button>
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

          {/* Lista em Cards dedicada para Celular (<= 768px) */}
          <div className="nfse-mobile-cards">
            {filtered.length === 0 ? (
              <div style={{ padding: '32px 16px', textAlign: 'center' }}>
                <h3 style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--dk-tx-171717, #171717)', marginBottom: 6 }}>
                  {papelFiltro === 'tomadas'
                    ? 'Nenhum serviço tomado neste período'
                    : 'Nenhuma nota emitida neste período'}
                </h3>
                <p style={{ fontSize: 14.5, color: 'var(--dk-tx-525252, #525252)', margin: 0 }}>
                  Ajuste os filtros ou crie uma nova nota acima.
                </p>
              </div>
            ) : (
              notasPaginadas.map(n => {
                const tomada = ehNotaTomada(n, cnpjEmpresaAtual);
                const nomeContraparte = tomada ? (n.prestadorRazaoSocial || 'Prestador') : n.tomadorRazaoSocial;
                const docContraparte = tomada ? n.prestadorCnpj : n.tomadorCnpjCpf;
                const diag = n.status === 'rascunho' && n.ultimoErro ? diagnosticarErroNfse(n.ultimoErro) : null;
                return (
                  <div
                    key={`mob-${n.id}`}
                    style={{
                      padding: 14,
                      borderBottom: '1px solid var(--dk-bd-ececec, #ececec)',
                      opacity: n.status === 'cancelada' || ehSimulada(n) ? 0.65 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
                        <input
                          type="checkbox"
                          style={{ marginTop: 3 }}
                          disabled={!!progressoLote}
                          checked={selecionadas.has(n.id)}
                          onChange={() => alternarSelecao(n.id)}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--dk-tx-171717, #171717)', wordBreak: 'break-word' }}>
                            {nomeContraparte || 'Tomador não informado'}
                          </div>
                          <div style={{ fontSize: 13.5, color: 'var(--dk-tx-737373, #737373)', marginTop: 2 }}>
                            {docContraparte || '—'}
                          </div>
                        </div>
                      </div>
                      <div style={{ flexShrink: 0 }}>{statusBadge(n)}</div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, gap: 8 }}>
                      <div style={{ fontSize: 14, color: 'var(--dk-tx-525252, #525252)' }}>
                        <strong>Nº {n.numero || 'Rascunho'}</strong> • {n.dataEmissao ? fmt.date(n.dataEmissao) : '—'} • {competenciaBr(n.dataCompetencia)}
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: n.status === 'cancelada' ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-171717, #171717)', whiteSpace: 'nowrap' }}>
                        {fmt.currency(n.valorLiquido)}
                      </div>
                    </div>

                    {(n.codigoServico || n.discriminacao) && (
                      <div style={{ fontSize: 14, color: 'var(--dk-tx-525252, #525252)', marginTop: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <strong>{n.codigoServico}</strong> {n.discriminacao}
                      </div>
                    )}

                    {n.status === 'rascunho' && n.ultimoErro && (
                      <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--dk-bg-fef2f2, #fef2f2)', border: '1px solid var(--dk-bd-fecaca, #fecaca)', fontSize: 13.5, color: 'var(--dk-tx-991b1b, #991b1b)' }}>
                        <div>{n.ultimoErro}</div>
                        {diag && (
                          <button
                            type="button"
                            onClick={() => {
                              if (diag.acaoTipo === 'zerar_deducao') {
                                abrirEdicao({ ...n, valorDeducoes: 0, ultimoErro: null });
                                toast.info('Dedução zerada. Confira e clique em Emitir.');
                              } else if (diag.acaoTipo === 'abrir_config' && !modoCliente) {
                                setShowConfigModal(true);
                              } else {
                                abrirEdicao(n);
                              }
                            }}
                            style={{
                              marginTop: 6,
                              padding: '5px 10px',
                              borderRadius: 6,
                              border: 'none',
                              background: '#b45309',
                              color: '#fff',
                              fontSize: 13.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            ⚡ {diag.acaoLabel}
                          </button>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: 14, padding: '6px 10px' }}
                        onClick={() => { setViewItem(n); setModalMode('ver'); }}
                      >
                        Ver
                      </button>
                      {n.chaveAcesso && (
                        <>
                          <a
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: 14, padding: '6px 10px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            href={`/api/nfse/${n.id}/danfse?baixar=1`}
                          >
                            <FileText size={13} /> PDF
                          </a>
                          <a
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: 14, padding: '6px 10px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            href={`/api/nfse/${n.id}/xml`}
                            download
                          >
                            <FileCode size={13} /> XML
                          </a>
                        </>
                      )}
                      {!tomada && n.status !== 'rascunho' && (
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ fontSize: 14, padding: '6px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          onClick={() => copiarNota(n)}
                        >
                          <Copy size={13} /> Copiar
                        </button>
                      )}
                      {!tomada && n.status === 'rascunho' && (
                        <>
                          <button
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: 14, padding: '6px 10px' }}
                            onClick={() => abrirEdicao(n)}
                          >
                            Editar
                          </button>
                          <button
                            className="btn btn-primary btn-sm"
                            style={{ fontSize: 14, padding: '6px 12px', background: '#600000', borderColor: '#600000' }}
                            disabled={!!transmitindoId}
                            onClick={() => handleTransmitir(n)}
                          >
                            {transmitindoId === n.id ? 'Transmitindo...' : 'Transmitir'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border-light, var(--dk-bd-efede8, #efede8))', padding: '6px 14px', background: 'var(--bg-card)' }}>
            <PaginationBar
              page={paginaNotas}
              pageSize={itensPorPagina}
              totalItems={filtered.length}
              onPageChange={setPaginaNotas}
              onPageSizeChange={size => { setItensPorPagina(size); setPaginaNotas(1); }}
              pageSizeOptions={[30, 50, 100]}
              itemLabel="notas fiscais"
            />
          </div>

          {/* 4. Barra Centralizada de Exportação Contábil (Planilha · Relação · DANFSe · Zip) */}
          {(() => {
            const regulares = filtered.filter(n => n.status === 'emitida');
            const rascunhosQtd = filtered.filter(n => n.status === 'rascunho').length;
            const canceladasQtd = filtered.filter(n => n.status === 'cancelada').length;
            const vServ = regulares.reduce((s, n) => s + (Number(n.valorServicos) || 0), 0);
            const vDeducoes = regulares.reduce((s, n) => s + (Number(n.valorDeducoes) || 0), 0);
            const vIssRet = regulares.reduce((s, n) => s + (n.issRetido ? (Number(n.valorIss) || 0) : 0), 0);
            const vRetCP = regulares.reduce((s, n) => s + (Number(n.valorInss) || 0), 0);
            const vRetIRRF = regulares.reduce((s, n) => s + (Number(n.valorIr) || 0), 0);
            const vRetCSLL = regulares.reduce((s, n) => s + (Number(n.valorCsll) || 0), 0);
            const vTotalRet = vIssRet + vRetCP + vRetIRRF + vRetCSLL + regulares.reduce((s, n) => s + (Number(n.valorPis) || 0) + (Number(n.valorCofins) || 0), 0);
            const vLiq = regulares.reduce((s, n) => s + (Number(n.valorLiquido) || 0), 0);
            const vIss = regulares.reduce((s, n) => s + (Number(n.valorIss) || 0), 0);
            const vPis = regulares.reduce((s, n) => s + (Number(n.valorPis) || 0), 0);
            const vCofins = regulares.reduce((s, n) => s + (Number(n.valorCofins) || 0), 0);
            const totalImp = vIss + vPis + vCofins;
            const fmtN = (v: number) => (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const vSt = (v: number, cor?: string) =>
              !v || Math.abs(v) < 0.005
                ? ({ color: 'var(--text-muted)', opacity: 0.5, fontWeight: 400 } as const)
                : ({ color: cor || 'var(--text-primary)', fontWeight: 700 } as const);

            const baixarLoteFiltrado = async (formato: 'pdf_unico' | 'ambos') => {
              const comChave = filtered.filter(n => !!n.chaveAcesso);
              if (comChave.length === 0) {
                toast.info('Nenhuma nota autorizada no filtro atual para baixar.');
                return;
              }
              setExportando(true);
              try {
                const params = new URLSearchParams({ formato, ids: comChave.map(n => n.id).join(',') });
                await baixarExportacao(params, `NFSe-${mesFiltro || 'filtro'}`);
                toast.success(`${comChave.length} nota(s) exportada(s)!`);
              } catch {
                toast.error('Erro ao gerar pacote de exportação.');
              } finally {
                setExportando(false);
              }
            };

            const exportarExcelTela = async () => {
              if (filtered.length === 0) { toast.info('Nenhuma nota no filtro.'); return; }
              const XLSX = await import('xlsx');
              const rows = filtered.map(n => {
                const tom = ehNotaTomada(n, cnpjEmpresaAtual);
                return {
                  'Emissão': n.dataEmissao ? fmt.date(n.dataEmissao) : '—',
                  'Competência': competenciaBr(n.dataCompetencia),
                  'Papel': tom ? 'Tomada' : 'Emitida',
                  'Contraparte': tom ? (n.prestadorRazaoSocial || '') : (n.tomadorRazaoSocial || ''),
                  'CNPJ/CPF': tom ? (n.prestadorCnpj || '') : (n.tomadorCnpjCpf || ''),
                  'NFS-e': n.numero || 'Rascunho',
                  'Serviço': n.codigoServico || '',
                  'Situação': n.status,
                  'vServ': Number(n.valorServicos) || 0,
                  'vDeducoes': Number(n.valorDeducoes) || 0,
                  'vISSQN': Number(n.valorIss) || 0,
                  'vLiq': Number(n.valorLiquido) || 0,
                };
              });
              const wb = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'NFS-e');
              XLSX.writeFile(wb, `nfse-${empresa?.cnpj?.replace(/\D/g, '') || 'relatorio'}-${mesFiltro || 'geral'}.xlsx`);
              toast.success('Planilha Excel gerada!');
            };

            const imprimirRelacaoTela = () => {
              if (filtered.length === 0) { toast.info('Nenhuma nota no filtro.'); return; }
              const w = window.open('', '_blank', 'width=1050,height=740');
              if (!w) return;
              const linhas = filtered.map(n => {
                const tom = ehNotaTomada(n, cnpjEmpresaAtual);
                return `<tr>
                  <td>${n.dataEmissao ? fmt.date(n.dataEmissao) : '—'}</td>
                  <td>${competenciaBr(n.dataCompetencia)}</td>
                  <td>${tom ? (n.prestadorRazaoSocial || '—') : (n.tomadorRazaoSocial || '—')}</td>
                  <td style="text-align:right">${n.numero || 'Rasc.'}</td>
                  <td style="text-align:right">${fmtN(n.valorServicos)}</td>
                  <td style="text-align:right">${fmtN(n.valorLiquido)}</td>
                  <td>${n.status}</td>
                </tr>`;
              }).join('');
              w.document.write(`<!doctype html><html><head><title>Relação NFS-e</title><style>
                body{font-family:Inter,Arial,sans-serif;font-size:11px;color:#141413;margin:20px}
                h2{margin:0 0 4px;font-size:15px}
                p{margin:0 0 12px;color:#6e6c66}
                table{width:100%;border-collapse:collapse}
                th,td{border-bottom:1px solid #e6e4de;padding:5px 7px;text-align:left}
                th{background:#faf9f6;font-weight:700}
              </style></head><body>
                <h2>Relação de NFS-e — ${empresa?.razaoSocial || ''}</h2>
                <p>${rotuloPeriodo || 'Período geral'} · ${filtered.length} registro(s) · Líquido Regular: R$ ${fmtN(vLiq)}</p>
                <table><thead><tr><th>Emissão</th><th>Comp.</th><th>Tomador / Prestador</th><th style="text-align:right">NFS-e</th><th style="text-align:right">Serviços</th><th style="text-align:right">Líquido</th><th>Situação</th></tr></thead>
                <tbody>${linhas}</tbody></table>
                <script>window.onload=function(){window.print();}</script>
              </body></html>`);
              w.document.close();
            };

            return (
              <>
                <div
                  style={{
                    padding: '8px 16px',
                    background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
                    borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                    borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                    display: 'grid',
                    gridTemplateColumns: '1fr auto 1fr',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div />
                  <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button type="button" onClick={exportarExcelTela} className="cli-icon-action" style={{ height: 29, padding: '0 12px', color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600, background: 'var(--bg-card)' }}>
                      <FileSpreadsheet size={13} /> Planilha
                    </button>
                    <button type="button" onClick={imprimirRelacaoTela} className="cli-icon-action" style={{ height: 29, padding: '0 12px', color: 'var(--dk-tx-b91c1c, #b91c1c)', fontWeight: 600, background: 'var(--bg-card)' }}>
                      <Printer size={13} /> Relação
                    </button>
                    <button type="button" disabled={exportando} onClick={() => baixarLoteFiltrado('pdf_unico')} className="cli-icon-action" style={{ height: 29, padding: '0 12px', fontWeight: 600, background: 'var(--bg-card)' }}>
                      <FileText size={13} /> DANFSe
                    </button>
                    <button type="button" disabled={exportando} onClick={() => baixarLoteFiltrado('ambos')} className="cli-icon-action" style={{ height: 29, padding: '0 12px', color: 'var(--accent)', fontWeight: 600, background: 'var(--bg-card)' }}>
                      <Archive size={13} /> Zip
                    </button>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                    {filtered.length} registro(s)
                  </div>
                </div>

                {/* 5. Balancete Fiscal de 5 Colunas (Estilo Resumo Contador — Clicável para Filtrar) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 1, background: 'var(--border-light)' }}>
                  {/* 1. Documentos */}
                  <div style={{ padding: '11px 15px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 6 }}>Documentos</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                        {([
                          { key: 'emitida' as const, label: 'Regular / Emitida', qtd: regulares.length, cor: '#15803d' },
                          { key: 'rascunho' as const, label: 'Rascunho', qtd: rascunhosQtd, cor: '#b45309' },
                          { key: 'cancelada' as const, label: 'Cancelada', qtd: canceladasQtd, cor: '#b91c1c' },
                        ]).map(it => {
                          const ativo = statusFiltro === it.key;
                          return (
                            <button
                              key={it.key}
                              type="button"
                              onClick={() => setStatusFiltro(ativo ? '' : it.key)}
                              style={{
                                display: 'flex', justifyContent: 'space-between', width: '100%', border: 'none', borderRadius: 5,
                                padding: '2px 5px', margin: '0 -5px', background: ativo ? 'rgba(96,0,0,0.08)' : 'transparent',
                                cursor: 'pointer', fontSize: 12, textAlign: 'left',
                              }}
                            >
                              <span style={{ color: ativo ? 'var(--accent)' : 'var(--text-secondary)', fontWeight: ativo ? 700 : 400 }}>{it.label}</span>
                              <span style={vSt(it.qtd, it.cor)}>{it.qtd}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStatusFiltro('')}
                      style={{ display: 'flex', justifyContent: 'space-between', width: '100%', border: 'none', borderTop: '1px solid var(--border-light)', padding: '6px 0 0', marginTop: 6, background: 'transparent', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}
                    >
                      <span>Total</span>
                      <span>{filtered.length}</span>
                    </button>
                  </div>

                  {/* 2. Totais (só Regular) */}
                  <div style={{ padding: '11px 15px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 6 }}>Totais (só Regular)</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vServ</span><span style={vSt(vServ)}>{fmtN(vServ)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vDR (Deduções)</span><span style={vSt(vDeducoes)}>{fmtN(vDeducoes)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vTotalRet</span><span style={vSt(vTotalRet, '#b45309')}>{fmtN(vTotalRet)}</span></div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 13, fontWeight: 800, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
                      <span>vLiq</span>
                      <span>{fmtN(vLiq)}</span>
                    </div>
                  </div>

                  {/* 3. Retenções (só Regular) */}
                  <div style={{ padding: '11px 15px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 6 }}>Retenções (só Regular)</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vISSQN retido</span><span style={vSt(vIssRet, '#b45309')}>{fmtN(vIssRet)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vRetCP (INSS)</span><span style={vSt(vRetCP, '#b45309')}>{fmtN(vRetCP)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vRetIRRF</span><span style={vSt(vRetIRRF, '#b45309')}>{fmtN(vRetIRRF)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vRetCSLL</span><span style={vSt(vRetCSLL, '#b45309')}>{fmtN(vRetCSLL)}</span></div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 12.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      <span>Total</span>
                      <span style={vSt(vIssRet + vRetCP + vRetIRRF + vRetCSLL, '#b45309')}>{fmtN(vIssRet + vRetCP + vRetIRRF + vRetCSLL)}</span>
                    </div>
                  </div>

                  {/* 4. Impostos (só Regular) */}
                  <div style={{ padding: '11px 15px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 6 }}>Impostos (só Regular)</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vISSQN</span><span style={vSt(vIss, '#0c5ba8')}>{fmtN(vIss)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vPis</span><span style={vSt(vPis, '#0c5ba8')}>{fmtN(vPis)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vCofins</span><span style={vSt(vCofins, '#0c5ba8')}>{fmtN(vCofins)}</span></div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 12.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      <span>Total</span>
                      <span style={vSt(totalImp, '#0c5ba8')}>{fmtN(totalImp)}</span>
                    </div>
                  </div>

                  {/* 5. Tomados & Pendentes */}
                  <div style={{ padding: '11px 15px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 6 }}>Carteira no Período</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Emitidas ({totais.qtdEmitidasPrestadas})</span><span style={vSt(totais.emitidas, '#15803d')}>{fmtN(totais.emitidas)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Tomadas ({totais.qtdTomadas})</span><span style={vSt(totais.tomadasValor, '#0c5ba8')}>{fmtN(totais.tomadasValor)}</span></div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Rascunhos ({totais.qtdRascunhos})</span><span style={vSt(totais.pendentes, '#b45309')}>{fmtN(totais.pendentes)}</span></div>
                      </div>
                    </div>
                    {onAbrirConsolidado && !modoCliente ? (
                      <button
                        type="button"
                        onClick={onAbrirConsolidado}
                        style={{ display: 'flex', justifyContent: 'space-between', width: '100%', border: 'none', borderTop: '1px solid var(--border-light)', padding: '6px 0 0', marginTop: 6, background: 'transparent', cursor: 'pointer', fontSize: 11.5, fontWeight: 700, color: 'var(--accent)' }}
                      >
                        <span>Ver IBS/CBS &amp; Todas Empresas →</span>
                      </button>
                    ) : (
                      <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                        <span>Total Período</span>
                        <span>{fmtN(totais.emitidas + totais.tomadasValor)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}

          {/* 6. Barra de Status Inferior (Integração Sefin + Certificado Digital) */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              padding: '7px 16px',
              background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
              borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              borderRadius: '0 0 13px 13px',
              fontSize: 11.5,
              color: 'var(--text-muted)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: emProducao ? '#15803d' : '#b45309',
                  display: 'inline-block',
                  flexShrink: 0,
                }}
              />
              <strong style={{ color: 'var(--text-primary)' }}>
                {emProducao ? 'Produção Oficial' : 'Produção Restrita (Testes)'}
              </strong>
              {emProducao && (
                <span style={{ padding: '1px 7px', borderRadius: 99, fontSize: 11, fontWeight: 700, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', color: 'var(--dk-tx-15803d, #15803d)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)' }}>
                  Próxima DPS: #{parametros?.proximoNDpsProducao || 1}
                </span>
              )}
              {config && (
                <span>
                  {modoCliente ? (
                    <>
                      {certificado && !certVencido && `· Emissão por procuração (${certificado.titular?.replace(/:\d+$/, '') || 'seu contador'})`}
                      {!prontoParaEmitir && ` · ${AVISO_FALE_COM_ESCRITORIO}`}
                    </>
                  ) : (
                    <>
                      {!certificado && (porProcuracao ? '· Envie o certificado do contador em Emissores por Procuração' : '· Envie o certificado da empresa em Configurar Emissor')}
                      {certVencido && '· Certificado digital vencido'}
                      {certificado && !certVencido && porProcuracao && `· Procuração válida até ${new Date(certificado.validoAte!).toLocaleDateString('pt-BR')}`}
                      {certificado && !certVencido && !porProcuracao && `· Certificado próprio válido até ${new Date(certificado.validoAte!).toLocaleDateString('pt-BR')}`}
                      {porProcuracao && parametros?.procuracaoStatus === 'sem_procuracao' && (
                        <strong style={{ color: 'var(--dk-tx-b91c1c, #b91c1c)' }}> · Sem procuração ativa</strong>
                      )}
                      {!parametros?.codigoMunicipio && ' · Informe o código IBGE em Configurar Emissor'}
                    </>
                  )}
                </span>
              )}
            </div>

            <span style={{ fontVariantNumeric: 'tabular-nums' }}>
              {filtered.length} registro(s) · {rotuloPeriodo || 'Período geral'}
            </span>
          </div>
        </div>
      </div>
      )}

      {/* ======================== MODAL EXPORTAR MÊS (XML / PDF) ======================== */}
      {showExportarModal && (
        <div className="modal-overlay nfse-ui">
          <div className="modal" style={{ maxWidth: 520 }}>
            <div className="modal-header">
              <h2 className="modal-title">Exportar Notas Fiscais (XML e PDF)</h2>
              <button className="modal-close" onClick={() => setShowExportarModal(false)} disabled={exportando}>✕</button>
            </div>
            <div style={{ fontSize: 14.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Gera um pacote com os arquivos XML oficiais e/ou DANFSe em PDF de <strong>{empresa?.razaoSocial}</strong> para enviar à contabilidade ou guardar em arquivo.
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Mês de Emissão / Competência</label>
                <input
                  type="month"
                  className="form-control"
                  value={mesExportacao}
                  onChange={e => setMesExportacao(e.target.value)}
                  disabled={exportando}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Tipo de Notas</label>
                <select
                  className="form-control"
                  value={papelExportacao}
                  onChange={e => setPapelExportacao(e.target.value as 'prestadas' | 'tomadas' | 'todas')}
                  disabled={exportando}
                >
                  <option value="prestadas">Notas Emitidas (Prestador)</option>
                  <option value="tomadas">Serviços Tomados (Tomador)</option>
                  <option value="todas">Todas (Emitidas + Tomadas)</option>
                </select>
              </div>
            </div>

            <div className="form-group" style={{ marginTop: 12 }}>
              <label className="form-label">Formato de Exportação</label>
              <select
                className="form-control"
                value={formatoExportacao}
                onChange={e => setFormatoExportacao(e.target.value as 'ambos' | 'xml' | 'pdf' | 'pdf_unico')}
                disabled={exportando}
              >
                <option value="ambos">ZIP completo (pastas XML + PDF separadas)</option>
                <option value="xml">Apenas arquivos XML (em ZIP)</option>
                <option value="pdf">Apenas DANFSe em PDF individuais (em ZIP)</option>
                <option value="pdf_unico">PDF Único consolidado (todas as notas em 1 PDF)</option>
              </select>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14.5, marginTop: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={incluirCanceladasExport}
                onChange={e => setIncluirCanceladasExport(e.target.checked)}
                disabled={exportando}
              />
              Incluir também notas canceladas no pacote
            </label>

            <div className="form-actions" style={{ marginTop: 22 }}>
              <button className="btn btn-secondary" onClick={() => setShowExportarModal(false)} disabled={exportando}>
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                style={{ background: '#600000', borderColor: '#600000' }}
                onClick={handleExportarMes}
                disabled={exportando}
              >
                {exportando ? 'Gerando arquivos...' : '⬇️ Baixar Exportação'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showConfigModal && (
        <NfseConfigModal
          empresaId={empresaId}
          cnpj={empresa?.cnpj}
          cnaes={cnaesEmpresa}
          config={config}
          onFechar={() => setShowConfigModal(false)}
          onSalvo={novaConfig => { setConfig(novaConfig); setShowConfigModal(false); }}
          onPermissaoSemTomador={permitir => setConfig(c => (c?.parametros ? { ...c, parametros: { ...c.parametros, permitirSemTomador: permitir } } : c))}
        />
      )}

      {showCertClienteModal && empresa && (
        <NfseCertificadoClienteModal
          empresaId={empresaId}
          empresaNome={empresa.nomeFantasia || empresa.razaoSocial}
          empresaCnpj={empresa.cnpj}
          certificadoAtual={config?.certificado || null}
          usarProcuracao={parametros?.usarProcuracao !== false}
          onFechar={() => setShowCertClienteModal(false)}
          onSalvo={() => {
            setShowCertClienteModal(false);
            if (empresaId) carregarConfig(empresaId);
          }}
        />
      )}

      {modalEmissores}

      {showAcessoClienteModal && empresa && (
        <NfseAcessoClienteModal
          empresa={{
            id: empresa.id,
            razaoSocial: empresa.razaoSocial,
            nomeFantasia: empresa.nomeFantasia,
            cnpj: empresa.cnpj,
            procuracaoStatus: parametros?.procuracaoStatus ?? null,
          }}
          onFechar={() => setShowAcessoClienteModal(false)}
        />
      )}

      {showBuscarNotas && (
        <NfseBuscarNotasModal
          empresaNome={empresa?.nomeFantasia || empresa?.razaoSocial || ''}
          buscandoEmSegundoPlano={Boolean(buscaAdnBg)}
          onFechar={() => setShowBuscarNotas(false)}
          onIniciarBusca={(meses, reiniciar) => {
            iniciarBuscaAdnEmSegundoPlano(meses, reiniciar);
          }}
        />
      )}

      {showCopiarModal && (
        <NfseCopiarModal
          notas={notasPrestadasNoPeriodo}
          ambiente={parametros?.ambiente || 'homologacao'}
          portadores={portadores}
          planoContas={planoContas}
          onFechar={() => setShowCopiarModal(false)}
          onCriar={criarRascunhos}
        />
      )}

      {showImportarModal && (
        <NfseImportarModal
          notas={nfseList.filter(n => !ehNotaTomada(n, cnpjEmpresaAtual))}
          notasHistorico={nfseList.filter(n => !ehNotaTomada(n, cnpjEmpresaAtual) && n.status === 'emitida')}
          clientes={clientes}
          padroes={{
            cTribNac: parametros?.cTribNacPadrao,
            cTribMun: parametros?.cTribMunPadrao,
            cNbs: parametros?.cNbsPadrao,
            municipioPrestacao: parametros?.codigoMunicipio,
          }}
          portadores={portadores}
          planoContas={planoContas}
          onFechar={() => setShowImportarModal(false)}
          onCriar={criarRascunhos}
        />
      )}

      {showRecorrenciasModal && empresaId && (
        <NfseRecorrenciasModal
          empresaId={empresaId}
          empresaNome={empresa?.nomeFantasia || empresa?.razaoSocial || 'Empresa'}
          notasPrestadas={nfseList.filter(n => !ehNotaTomada(n, cnpjEmpresaAtual) && n.status === 'emitida')}
          codigoServicoPadrao={parametros?.cTribNacPadrao}
          cTribMunPadrao={parametros?.cTribMunPadrao}
          cNbsPadrao={parametros?.cNbsPadrao}
          municipioPrestacaoPadrao={parametros?.codigoMunicipio}
          onFechar={() => setShowRecorrenciasModal(false)}
          onGerarRascunhos={itens => criarRascunhos(itens, { gerarContaReceber: false, vencimento: hojeBrasilia(), portadorId: '', planoContaId: '' })}
        />
      )}

      {notaTomadaParaPagar && (
        <ImportarNotaPagarModal
          nota={notaTomadaParaPagar}
          onFechar={() => setNotaTomadaParaPagar(null)}
          onImportado={({ chaveAcesso }) => {
            setChavesTomadasLancadas(prev => new Set(prev).add(chaveAcesso));
            setClientes(store.getClientes(empresaId).filter(c => c.ativo));
          }}
        />
      )}

      {/* ======================== TELA CHEIA: NOVA NOTA MANUAL / CÓPIA / EDITAR RASCUNHO (MESMO LAYOUT WORKBENCH) ======================== */}
      {modalMode === 'novo' && (
        <div
          className="nfse-ui nfse-emissao-modal"
          style={{
            padding: embutido ? 0 : '14px 20px 24px',
            background: embutido ? 'transparent' : 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
            minHeight: embutido ? undefined : '100%',
          }}
        >
          <div
            className="nfse-workbench-frame"
            style={{
              maxWidth: 1480,
              margin: '0 auto',
              borderRadius: 14,
              border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
              boxShadow: '0 8px 28px rgba(20, 20, 19, 0.06)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* 1. Barra Superior Compacta (idêntica ao Emissor e Resumo Contador) */}
            <div
              className="nfse-emissao-topo"
              style={{
                background: 'linear-gradient(180deg, var(--dk-bg-ffffff, #ffffff) 0%, var(--dk-bg-faf9f6, #faf9f6) 100%)',
                padding: '11px 18px',
                borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={() => { setModalMode(null); setSubstituicaoForm(null); }}
                >
                  <ArrowLeft size={13} /> Voltar
                </button>

                <span
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    background: 'rgba(96, 0, 0, 0.08)',
                    border: '1px solid rgba(96, 0, 0, 0.18)',
                    color: 'var(--accent, var(--dk-tx-600000, #600000))',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <ReceiptText size={16} />
                </span>

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em', lineHeight: 1.15 }}>
                      {substituicaoForm
                        ? `Substituir NFS-e nº ${substituicaoForm.numeroSubstituida}`
                        : form.id
                          ? 'Editar Rascunho de NFS-e'
                          : copiaDeNumero
                            ? `Nova NFS-e · Cópia da nº ${copiaDeNumero}`
                            : 'Nova Nota Manual'}
                    </h2>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: '1px 7px',
                        borderRadius: 99,
                        background: emProducao ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : 'var(--dk-bg-fffbeb, #fffbeb)',
                        color: emProducao ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)',
                        border: emProducao ? '1px solid var(--dk-bd-bbf7d0, #bbf7d0)' : '1px solid var(--dk-bd-fde68a, #fde68a)',
                      }}
                    >
                      {emProducao ? 'Produção' : 'Homologação'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>
                    Prestador: <strong style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{empresa?.razaoSocial || empresa?.nomeFantasia}</strong>
                    {empresa?.cnpj ? ` · ${formatarCnpj(empresa.cnpj)}` : ''}
                  </div>
                </div>
                {headerTabs}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                {form.id && !form.chaveAcesso && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 31, padding: '0 11px', fontSize: 12, borderColor: 'var(--dk-bd-fca5a5, #fca5a5)', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                    onClick={async () => {
                      const salva = store.getNfsE(empresaId).find(n => n.id === form.id);
                      if (salva && await handleExcluirSemChave([salva])) setModalMode(null);
                    }}
                    disabled={!!transmitindoId}
                  >
                    Excluir rascunho
                  </button>
                )}
              </div>
            </div>

            {/* Banner informativo quando é Cópia de Nota */}
            {copiaDeNumero && !substituicaoForm && !form.id && (
              <div
                style={{
                  padding: '8px 18px',
                  background: 'var(--dk-bg-eff6ff, #eff6ff)',
                  borderBottom: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)',
                  fontSize: 12,
                  color: 'var(--dk-tx-1e40af, #1e40af)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Copy size={13} style={{ flexShrink: 0 }} />
                <span>
                  Dados preenchidos a partir da <strong>NFS-e nº {copiaDeNumero}</strong>. Revise competência, descrição ou valor e clique em emitir.
                </span>
              </div>
            )}

            {/* 2. Grade Workbench em 2 Colunas (Formulário à Esquerda + Balancete Fiscal ao Vivo à Direita) */}
            <div className="nfse-emissao-grid">
              <div className="nfse-emissao-form" style={{ padding: '16px 20px', background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))', borderRight: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>

            {substituicaoForm && (
              <div style={{ background: 'var(--dk-bg-fffbeb, #fffbeb)', border: '1px solid #fcd34d', borderRadius: 10, padding: '12px 14px', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-92400e, #92400e)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ArrowLeftRight size={14} /> Substituição Oficial (NFS-e nº {substituicaoForm.numeroSubstituida})
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubstituicaoForm(null)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-92400e, #92400e)', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}
                  >
                    Emitir como nota normal (desvincular)
                  </button>
                </div>
                <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--dk-tx-78350f, #78350f)' }}>
                  Ao transmitir, o SEFIN emitirá esta nova nota e cancelará automaticamente a nota nº {substituicaoForm.numeroSubstituida}.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--dk-tx-78350f, #78350f)', display: 'block', marginBottom: 4 }}>Motivo da Substituição *</label>
                    <select
                      className="form-control"
                      value={substituicaoForm.codigoMotivo}
                      onChange={e => setSubstituicaoForm(s => (s ? { ...s, codigoMotivo: e.target.value } : null))}
                    >
                      {MOTIVOS_SUBSTITUICAO.map(m => (
                        <option key={m.codigo} value={m.codigo}>{m.codigo} — {m.descricao}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--dk-tx-78350f, #78350f)', display: 'block', marginBottom: 4 }}>Descrição do motivo (opcional)</label>
                    <input
                      className="form-control"
                      value={substituicaoForm.motivo}
                      onChange={e => setSubstituicaoForm(s => (s ? { ...s, motivo: e.target.value } : null))}
                      placeholder="Ex.: Ajuste no valor / discriminação do serviço"
                    />
                  </div>
                </div>
              </div>
            )}

            {form.ultimoErro && (() => {
              const diag = diagnosticarErroNfse(form.ultimoErro);
              return (
                <div style={{ background: 'var(--dk-bg-fef2f2, #fef2f2)', border: '1px solid var(--dk-bd-fecaca, #fecaca)', borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 12.5, color: 'var(--dk-tx-991b1b, #991b1b)' }}>
                  <div><strong>Última rejeição do Sefin:</strong> {form.ultimoErro}</div>
                  {diag && (
                    <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '7px 10px', borderRadius: 7, background: 'var(--dk-bg-fffbeb, #fffbeb)', border: '1px solid var(--dk-bd-fde68a, #fde68a)', color: 'var(--dk-tx-92400e, #92400e)', fontSize: 12 }}>
                      <span><strong>Sugestão:</strong> {diag.dica}</span>
                      {diag.acaoTipo === 'zerar_deducao' && (
                        <button
                          type="button"
                          onClick={() => {
                            setForm(f => ({ ...f, valorDeducoes: 0, ultimoErro: null }));
                            toast.success('Dedução zerada. Agora você já pode transmitir a nota.');
                          }}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: 'none',
                            background: '#b45309',
                            color: '#ffffff',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Zerar dedução agora
                        </button>
                      )}
                      {diag.acaoTipo === 'abrir_config' && !modoCliente && (
                        <button
                          type="button"
                          onClick={() => { setModalMode(null); setShowConfigModal(true); }}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: 'none',
                            background: '#600000',
                            color: '#ffffff',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          Abrir configuração
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* O prestador é a empresa do cabeçalho: o Sefin usa o nome e o endereço do cadastro nacional. */}
            {/* 1. Tomador */}
            <div className="nfse-emissao-card">
              <div className="nfse-emissao-card-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="nfse-emissao-step">1</span>
                  <span>Tomador (Cliente)</span>
                </div>
                {!form.semTomador && clientes.length > 0 && (
                  <select
                    aria-label="Selecionar cliente cadastrado"
                    className="form-control"
                    style={{ width: 'auto', minWidth: 230, maxWidth: 340, height: 29, minHeight: 29, padding: '0 8px', fontSize: 12, fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}
                    value={form.clienteId || ''}
                    onChange={e => { if (e.target.value) fillTomador(e.target.value); else setForm(f => ({ ...f, clienteId: undefined })); }}
                  >
                    <option value="">Puxar cliente cadastrado...</option>
                    {clientes.map(c => <option key={c.id} value={c.id}>{c.nomeFantasia || c.nome} — {c.cpfCnpj}</option>)}
                  </select>
                )}
              </div>
              {(parametros?.permitirSemTomador || form.semTomador) && (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, cursor: 'pointer', fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={!!form.semTomador}
                    onChange={e => {
                      const semTomador = e.target.checked;
                      setForm(f => ({ ...f, semTomador }));
                      if (semTomador) { setRetencaoManual(false); setPercentuaisRetencao(SEM_RETENCAO); }
                    }}
                  />
                  <span>Consumidor não identificado (emitir sem tomador)</span>
                </label>
              )}
              {form.semTomador ? (
                <>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
                    A nota sai sem CPF/CNPJ do tomador e aparece como &quot;{NOME_CONSUMIDOR_NAO_IDENTIFICADO}&quot;. Sem ISS retido e sem retenção federal.
                    {!parametros?.permitirSemTomador && <span style={{ color: 'var(--red)' }}> Esta empresa não está mais liberada para emitir assim: desmarque e informe o tomador.</span>}
                  </div>
                  <div className="form-group">
                    <label className="form-label">WhatsApp do consumidor (opcional, envia PDF ao emitir)</label>
                    <input
                      type="tel"
                      className="form-control"
                      placeholder="(46) 99999-9999"
                      value={form.tomadorTelefone || ''}
                      onChange={e => setForm(f => ({ ...f, tomadorTelefone: e.target.value }))}
                    />
                  </div>
                </>
              ) : (<>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(190px, 230px) minmax(0, 1fr)', gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">CNPJ / CPF *</label>
                  <input
                    className="form-control"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    placeholder="00.000.000/0000-00"
                    value={form.tomadorCnpjCpf || ''}
                    onChange={e => {
                      const documento = e.target.value;
                      const digitos = apenasDigitos(documento);
                      setForm(f => {
                        const cliente = clientes.find(c => c.id === f.clienteId);
                        const continuaCliente = cliente && apenasDigitos(cliente.cpfCnpj) === digitos;
                        return { ...f, tomadorCnpjCpf: documento, clienteId: continuaCliente ? f.clienteId : undefined };
                      });
                      if (cnpjValido(digitos) || digitos.length === 11) preencherTomadorPeloCnpj(digitos, false);
                      else if (buscandoTomador) { ultimaConsultaTomador.current = ''; setBuscandoTomador(false); }
                    }}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                    {buscandoTomador ? 'Consultando CNPJ...' : 'Preenche cadastro e endereço automaticamente.'}
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Razão Social / Nome *</label>
                  <input className="form-control" value={form.tomadorRazaoSocial || ''} onChange={e => setForm(f => ({ ...f, tomadorRazaoSocial: e.target.value }))} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)', gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">E-mail</label>
                  <input type="email" className="form-control" placeholder="cliente@empresa.com.br" value={form.tomadorEmail || ''} onChange={e => setForm(f => ({ ...f, tomadorEmail: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">WhatsApp do cliente <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(recebe PDF)</span></label>
                  <input
                    type="tel"
                    className="form-control"
                    placeholder="(46) 99999-9999"
                    value={form.tomadorTelefone || ''}
                    onChange={e => setForm(f => ({ ...f, tomadorTelefone: e.target.value }))}
                  />
                </div>
              </div>
              <MaisDetalhes
                rotulo="Endereço e inscrição municipal"
                aberto={mostrarEndTomador}
                // ISS retido e mão de obra (17.05) exigem o endereço: aí ele não pode ficar escondido.
                forcado={issRetidoForm || apenasDigitos(form.codigoServico).startsWith('1705')}
                onAlternar={() => setMostrarEndTomador(v => !v)}
                resumo={form.tomadorCidade ? `${form.tomadorCidade}${form.tomadorUf ? `/${form.tomadorUf}` : ''}` : (enderecoCompleto ? 'preenchido' : 'opcional')}
              >
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Inscrição municipal</label>
                  <input className="form-control" value={form.tomadorInscricaoMunicipal || ''} onChange={e => setForm(f => ({ ...f, tomadorInscricaoMunicipal: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">CEP</label>
                  <input
                    className="form-control"
                    placeholder="Informe o CEP (busca automático)"
                    value={form.tomadorCep || ''}
                    onChange={e => {
                      const cep = e.target.value;
                      setForm(f => ({ ...f, tomadorCep: cep }));
                      preencherEnderecoPeloCep(cep);
                    }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Município (código IBGE)</label>
                  <input className="form-control" maxLength={7} value={form.tomadorCodigoMunicipio || ''} onChange={e => setForm(f => ({ ...f, tomadorCodigoMunicipio: e.target.value, tomadorCidade: '', tomadorUf: '' }))} />
                  {form.tomadorCidade && <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{form.tomadorCidade}{form.tomadorUf ? `/${form.tomadorUf}` : ''}</div>}
                </div>
              </div>
              <div className="form-row">
                <div className="form-group" style={{ flex: 2 }}>
                  <label className="form-label">Logradouro</label>
                  <input className="form-control" value={form.tomadorEndereco || ''} onChange={e => setForm(f => ({ ...f, tomadorEndereco: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Número</label>
                  <input className="form-control" value={form.tomadorNumero || ''} onChange={e => setForm(f => ({ ...f, tomadorNumero: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Bairro</label>
                  <input className="form-control" value={form.tomadorBairro || ''} onChange={e => setForm(f => ({ ...f, tomadorBairro: e.target.value }))} />
                </div>
              </div>
              {origemEndereco && <div style={{ fontSize: 13, color: 'var(--accent)', marginBottom: 4 }}>{origemEndereco}</div>}
              {!enderecoCompleto && (
                <div style={{ fontSize: 13, color: issRetidoForm ? 'var(--red)' : 'var(--text-muted)' }}>
                  {issRetidoForm
                    ? 'Com ISS retido, logradouro, bairro, CEP e código IBGE são obrigatórios.'
                    : 'O endereço é opcional, mas só vai para a nota se logradouro, bairro, CEP e código IBGE estiverem preenchidos.'}
                </div>
              )}
              </MaisDetalhes>
              </>)}
            </div>

            {/* 2. Serviço */}
            <div className="nfse-emissao-card">
              <div className="nfse-emissao-card-title">
                <span className="nfse-emissao-step">2</span>
                <span>Serviço &amp; Discriminação</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: (parametros?.servicosConhecidos?.length || 0) > 0 ? 'minmax(0, 1fr) 175px' : '175px', gap: 10 }}>
                {(parametros?.servicosConhecidos?.length || 0) > 0 && (
                  <div className="form-group">
                    <label className="form-label">Serviços que esta empresa já emitiu</label>
                    <select className="form-control" value={String(parametros?.servicosConhecidos?.findIndex(s =>
                      s.cTribNac === (form.codigoServico || '').replace(/\D/g, '') && (s.cTribMun || '') === (form.cTribMun || '') && (s.cNbs || '') === (form.cNbs || ''),
                    ) ?? -1)} onChange={e => {
                      const s = parametros?.servicosConhecidos?.[Number(e.target.value)];
                      if (s) setForm(f => ({ ...f, codigoServico: s.cTribNac, cTribMun: s.cTribMun || '', cNbs: s.cNbs || '', discriminacao: f.discriminacao || s.descricao }));
                    }}>
                      <option value="-1">— Selecionar para preencher os códigos —</option>
                      {parametros?.servicosConhecidos?.map((s, i) => (
                        <option key={`${s.cTribNac}-${s.cTribMun}-${s.cNbs}`} value={i}>{s.cTribNac}{s.cTribMun ? ` / ${s.cTribMun}` : ''} — {s.descricao.slice(0, 70)} ({s.quantidade}x)</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Competência *</label>
                  <input type="month" className="form-control" max={hojeBrasilia().slice(0, 7)} value={form.dataCompetencia || ''} onChange={e => setForm(f => ({ ...f, dataCompetencia: e.target.value }))} />
                </div>
              </div>
              <MaisDetalhes
                rotulo="Códigos do serviço"
                aberto={mostrarCodigos}
                // Sem código válido ou sem município não dá para emitir: fica aberto até corrigir.
                forcado={!/^\d{6}$/.test(apenasDigitos(form.codigoServico)) || apenasDigitos(form.municipioPrestacao).length !== 7}
                onAlternar={() => setMostrarCodigos(v => !v)}
                resumo={[
                  `${apenasDigitos(form.codigoServico)}${parametros?.servicosConhecidos?.find(s => s.cTribNac === apenasDigitos(form.codigoServico))?.descricao ? ` — ${parametros?.servicosConhecidos?.find(s => s.cTribNac === apenasDigitos(form.codigoServico))?.descricao}` : ''}`,
                  form.cNbs ? `NBS ${form.cNbs}` : null,
                ].filter(Boolean).join(' · ')}
              >
              <NfseServicoPicker
                cnaes={cnaesEmpresa}
                cTribNac={(form.codigoServico || '').replace(/\D/g, '')}
                cNbs={form.cNbs || ''}
                onChange={m => setForm(f => ({
                  ...f,
                  ...(m.cTribNac !== undefined ? { codigoServico: m.cTribNac } : {}),
                  ...(m.cNbs !== undefined ? { cNbs: m.cNbs } : {}),
                  ...(m.descricao && !f.discriminacao ? { discriminacao: m.descricao } : {}),
                }))}
              />
              <div className="form-row">
                <div className="form-group">
                  <div className="form-label-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <label className="form-label" style={{ marginBottom: 0, whiteSpace: 'nowrap' }} title="Código de tributação nacional / municipal">Cód. de tributação *</label>
                    {(parametros?.cTribNacPadrao || parametros?.servicosConhecidos?.[0]?.cTribNac) && (
                      <button
                        type="button"
                        onClick={() => {
                          const padrao = parametros?.cTribNacPadrao || parametros?.servicosConhecidos?.[0]?.cTribNac || '';
                          setForm(f => ({ ...f, codigoServico: padrao, cTribMun: '' }));
                          toast.success(`Código de tributação ${padrao} preenchido.`);
                        }}
                        style={{ background: 'none', border: 'none', color: 'var(--dk-tx-600000, #600000)', fontSize: 13, cursor: 'pointer', fontWeight: 600, padding: 0 }}
                      >
                        Puxar da empresa
                      </button>
                    )}
                  </div>
                  <input
                    className="form-control"
                    maxLength={6}
                    placeholder="6 dígitos (ex: 171901)"
                    value={form.codigoServico || ''}
                    onChange={e => {
                      const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setForm(f => ({ ...f, codigoServico: v }));
                    }}
                    style={{ marginTop: 4 }}
                  />
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                    Item da LC 116 (ex: 171901). É o mesmo código nacional e municipal.
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Subcódigo Municipal <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Opcional)</span>
                  </label>
                  <input
                    className="form-control"
                    maxLength={3}
                    placeholder="Até 3 dígitos (ex: 001)"
                    value={form.cTribMun || ''}
                    onChange={e => {
                      let v = e.target.value.trim();
                      if (v.length === 6 && /^\d{6}$/.test(v)) {
                        setForm(f => ({ ...f, codigoServico: v, cTribMun: '' }));
                        return;
                      }
                      setForm(f => ({ ...f, cTribMun: v.slice(0, 3) }));
                    }}
                  />
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                    Se o município usa o código padrão (171901), <strong>deixe em branco</strong>.
                  </div>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Código NBS</label>
                  <input className="form-control" placeholder="9 dígitos" value={form.cNbs || ''} onChange={e => setForm(f => ({ ...f, cNbs: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Município da prestação (IBGE) *</label>
                  <input className="form-control" maxLength={7} value={form.municipioPrestacao || ''} onChange={e => setForm(f => ({ ...f, municipioPrestacao: e.target.value }))} />
                </div>
              </div>
              </MaisDetalhes>

              {/* Local da Prestação / ISS devido em outro município */}
              {(() => {
                const ibgePrestador = apenasDigitos(parametros?.codigoMunicipio || '');
                const ibgeAtual = apenasDigitos(form.municipioPrestacao || '');
                const outroMunicipio = !!ibgePrestador && !!ibgeAtual && ibgeAtual !== ibgePrestador;
                const ibgeTomador = apenasDigitos(form.tomadorCodigoMunicipio || '');
                return (
                  <div
                    style={{
                      marginTop: 10,
                      padding: '10px 12px',
                      borderRadius: 9,
                      background: outroMunicipio ? 'var(--dk-bg-fffbeb, #fffbeb)' : 'var(--bg-card2)',
                      border: outroMunicipio ? '1px solid #fcd34d' : '1px solid var(--border-light)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: outroMunicipio ? 'var(--dk-tx-92400e, #92400e)' : 'var(--text-primary)' }}>
                        Local da Prestação (Incidência do ISS)
                        {nomeMunicipioPrest && (
                          <span style={{ fontWeight: 600, color: outroMunicipio ? 'var(--dk-tx-b45309, #b45309)' : 'var(--text-secondary)', marginLeft: 6 }}>
                            · {nomeMunicipioPrest} (IBGE {ibgeAtual})
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {ibgeTomador.length === 7 && ibgeTomador !== ibgeAtual && (
                          <button
                            type="button"
                            className="nfse-act-btn"
                            style={{ background: 'var(--dk-bg-ffffff, #ffffff)', borderColor: 'var(--border)' }}
                            onClick={() => {
                              setForm(f => ({ ...f, municipioPrestacao: ibgeTomador }));
                              setBuscaMunicipioPrest('');
                              setOpcoesMunicipioPrest([]);
                              toast.success(`Local da prestação alterado para o município do tomador (${form.tomadorCidade || ibgeTomador}).`);
                            }}
                          >
                            Usar município do tomador{form.tomadorCidade ? ` (${form.tomadorCidade})` : ''}
                          </button>
                        )}
                        {outroMunicipio && ibgePrestador.length === 7 && (
                          <button
                            type="button"
                            className="nfse-act-btn"
                            style={{ background: 'var(--dk-bg-ffffff, #ffffff)', borderColor: '#fcd34d', color: 'var(--dk-tx-92400e, #92400e)' }}
                            onClick={() => {
                              setForm(f => ({ ...f, municipioPrestacao: ibgePrestador }));
                              setBuscaMunicipioPrest('');
                              setOpcoesMunicipioPrest([]);
                            }}
                          >
                            Voltar p/ sede do prestador
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{ position: 'relative' }}>
                      <input
                        className="form-control"
                        style={{ height: 32, minHeight: 32, fontSize: 12, background: 'var(--dk-bg-ffffff, #ffffff)' }}
                        placeholder="Para ISS em outro município, digite o nome da cidade (ex.: Curitiba, Pato Branco)..."
                        value={buscaMunicipioPrest}
                        onChange={e => setBuscaMunicipioPrest(e.target.value)}
                      />
                      {buscandoMunicipioPrest && (
                        <span style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--text-muted)' }}>
                          Buscando...
                        </span>
                      )}
                      {opcoesMunicipioPrest.length > 0 && (
                        <div
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 4px)',
                            left: 0,
                            right: 0,
                            zIndex: 50,
                            background: 'var(--dk-bg-ffffff, #ffffff)',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            boxShadow: '0 10px 24px rgba(20, 20, 19, 0.14)',
                            maxHeight: 210,
                            overflowY: 'auto',
                          }}
                        >
                          {opcoesMunicipioPrest.map(m => (
                            <button
                              key={m.codigo}
                              type="button"
                              onClick={() => {
                                setForm(f => ({ ...f, municipioPrestacao: m.codigo }));
                                setNomeMunicipioPrest(`${m.nome}/${m.uf}`);
                                setBuscaMunicipioPrest('');
                                setOpcoesMunicipioPrest([]);
                                toast.success(`Município da prestação definido: ${m.nome}/${m.uf} (IBGE ${m.codigo})`);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '6px 10px',
                                border: 'none',
                                borderBottom: '1px solid var(--border-light)',
                                background: 'var(--dk-bg-ffffff, #ffffff)',
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: 12,
                              }}
                            >
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{m.nome} / {m.uf}</span>
                              <span style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>IBGE {m.codigo}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div style={{ fontSize: 11, color: outroMunicipio ? 'var(--dk-tx-92400e, #92400e)' : 'var(--text-muted)', marginTop: 5, lineHeight: 1.4 }}>
                      {outroMunicipio
                        ? 'ISS direcionado para outro município (cLocPrestacao diferente da sede). Para serviços com incidência no local da execução (ex.: obras 07.02, limpeza 07.10, mão de obra 17.05), o SEFIN destina o ISS automaticamente a esta cidade.'
                        : 'No Padrão Nacional, para destinar o ISS a outro município (serviços da LC 116 tributados no local), basta buscar e selecionar a cidade onde o serviço foi prestado.'}
                    </div>
                  </div>
                );
              })()}

              <div className="form-group" style={{ marginTop: 10, marginBottom: 0 }}>
                <label className="form-label">Descrição do serviço *</label>
                <textarea className="form-control" rows={3} maxLength={2000} style={{ resize: 'vertical' }}
                  placeholder="Descreva os serviços prestados (aparece na NFS-e)..."
                  value={form.discriminacao || ''} onChange={e => setForm(f => ({ ...f, discriminacao: e.target.value }))} />
              </div>
            </div>

            {/* dados da obra (construção civil / terraplanagem — ex: 07.02.02) */}
            {(() => {
              const exigeObra = servicoExigeObra(form.codigoServico);
              const temAlgumCampoObra = !!(form.obraCodigo || form.obraCep || form.obraLogradouro || form.obraBairro || form.obraInscImobFisc);
              const aberto = exigeObra || mostrarDadosObra || temAlgumCampoObra;

              if (!aberto) return null;

              return (
                <div
                  style={{
                    ...secaoStyle,
                    border: exigeObra ? '1px solid #d97706' : secaoStyle.border,
                    background: exigeObra ? 'rgba(245, 158, 11, 0.06)' : secaoStyle.background,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700, color: exigeObra ? 'var(--dk-tx-b45309, #b45309)' : 'var(--dk-tx-171717, #171717)', textTransform: 'uppercase', letterSpacing: 0.6 }}>
                        Dados da Obra (Construção Civil / Terraplanagem)
                      </span>
                      {exigeObra && (
                        <span className="badge badge-yellow">Obrigatório para cód. {form.codigoServico}</span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      {(form.tomadorCep || form.tomadorEndereco) && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setForm(f => ({
                              ...f,
                              obraCep: apenasDigitos(f.tomadorCep || ''),
                              obraLogradouro: f.tomadorEndereco || '',
                              obraNumero: f.tomadorNumero || 'S/N',
                              obraBairro: f.tomadorBairro || '',
                            }));
                            toast.success('Endereço da obra copiado do tomador.');
                          }}
                        >
                          Copiar endereço do tomador
                        </button>
                      )}
                      {!exigeObra && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setMostrarDadosObra(false);
                            setForm(f => ({
                              ...f,
                              obraCodigo: '',
                              obraInscImobFisc: '',
                              obraCep: '',
                              obraLogradouro: '',
                              obraNumero: '',
                              obraComplemento: '',
                              obraBairro: '',
                            }));
                          }}
                        >
                          Remover
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 12 }}>
                    No Padrão Nacional da NFS-e, para serviços de obra (ex: <strong>07.02.02</strong>), informe o <strong>Endereço completo da obra</strong> (CEP, logradouro e bairro) <strong>ou</strong> o <strong>Código da Obra (CNO/CEI)</strong>.
                  </div>

                  <div className="form-row">
                    <div className="form-group" style={{ maxWidth: 180 }}>
                      <label className="form-label">CEP da Obra {!form.obraCodigo?.trim() ? '*' : ''}</label>
                      <input
                        className="form-control"
                        maxLength={9}
                        placeholder="00000-000"
                        value={form.obraCep || ''}
                        onChange={e => {
                          const v = apenasDigitos(e.target.value).slice(0, 8);
                          setForm(f => ({ ...f, obraCep: v }));
                          if (v.length === 8) buscarCepObra(v);
                        }}
                      />
                      {buscandoCepObra && (
                        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>Buscando CEP...</div>
                      )}
                    </div>
                    <div className="form-group" style={{ flex: 2 }}>
                      <label className="form-label">Logradouro da Obra {!form.obraCodigo?.trim() ? '*' : ''}</label>
                      <input
                        className="form-control"
                        placeholder="Rua, Avenida, Rodovia, Linha..."
                        value={form.obraLogradouro || ''}
                        onChange={e => setForm(f => ({ ...f, obraLogradouro: e.target.value }))}
                      />
                    </div>
                    <div className="form-group" style={{ maxWidth: 120 }}>
                      <label className="form-label">Número</label>
                      <input
                        className="form-control"
                        placeholder="S/N"
                        value={form.obraNumero || ''}
                        onChange={e => setForm(f => ({ ...f, obraNumero: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label">Bairro / Distrito {!form.obraCodigo?.trim() ? '*' : ''}</label>
                      <input
                        className="form-control"
                        placeholder="Bairro ou localidade da obra"
                        value={form.obraBairro || ''}
                        onChange={e => setForm(f => ({ ...f, obraBairro: e.target.value }))}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Complemento <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Opcional)</span></label>
                      <input
                        className="form-control"
                        placeholder="Lote, Quadra, Bloco..."
                        value={form.obraComplemento || ''}
                        onChange={e => setForm(f => ({ ...f, obraComplemento: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="form-row" style={{ marginBottom: 0 }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Código da Obra — CNO / CEI <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Alternativa ao endereço)</span></label>
                      <input
                        className="form-control"
                        maxLength={30}
                        placeholder="Se informado, substitui o endereço no XML (<cObra>)"
                        value={form.obraCodigo || ''}
                        onChange={e => setForm(f => ({ ...f, obraCodigo: e.target.value }))}
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Inscrição Imobiliária Fiscal <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Opcional)</span></label>
                      <input
                        className="form-control"
                        maxLength={30}
                        placeholder="Inscrição municipal/IPTU da obra"
                        value={form.obraInscImobFisc || ''}
                        onChange={e => setForm(f => ({ ...f, obraInscImobFisc: e.target.value }))}
                      />
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. Valores */}
            <div className="nfse-emissao-card">
              <div className="nfse-emissao-card-title">
                <span className="nfse-emissao-step">3</span>
                <span>Valores &amp; Tributos</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: ehSimples ? 'repeat(3, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))', gap: 10, alignItems: 'start' }}>
                <div className="form-group">
                  <div style={{ display: 'flex', alignItems: 'center', height: 20, marginBottom: 4 }}>
                    <label className="form-label" style={{ marginBottom: 0 }}>Valor do serviço (R$) *</label>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="form-control"
                    style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--text-primary)' }}
                    placeholder="0,00"
                    value={form.valorServicos ?? ''}
                    onChange={e => setForm(f => ({ ...f, valorServicos: Number(e.target.value) }))}
                  />
                </div>
                <div className="form-group">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 20, marginBottom: 4, gap: 6 }}>
                    <label className="form-label" style={{ marginBottom: 0 }}>Alíquota ISS (%){aliquotaObrigatoria ? ' *' : ''}</label>
                    {!ehSimples && (
                      <button
                        type="button"
                        onClick={() => buscarAliquotaMunicipio(false)}
                        disabled={buscandoAliquotaMun}
                        style={{
                          background: 'rgba(96, 0, 0, 0.08)',
                          color: 'var(--accent)',
                          border: '1px solid rgba(96, 0, 0, 0.2)',
                          borderRadius: 5,
                          padding: '1px 7px',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: buscandoAliquotaMun ? 'not-allowed' : 'pointer',
                        }}
                        title="Consulta a alíquota oficial de ISS cadastrada pelo município no ADN"
                      >
                        {buscandoAliquotaMun ? '...' : 'Buscar'}
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="form-control"
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                    value={form.aliquotaIss ?? ''}
                    onChange={e => {
                      const val = Number(e.target.value);
                      setForm(f => ({ ...f, aliquotaIss: val }));
                      if (val > 0) salvarUltimaAliquotaIss(empresaId, val);
                      setInfoAliquotaMun(null);
                    }}
                  />
                  {infoAliquotaMun && !ehSimples && (
                    <div style={{ fontSize: 11, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 3, fontWeight: 600 }}>
                      ✓ {infoAliquotaMun}
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                    {aliquotaObrigatoria ? 'Obrigatória neste regime.' : 'Estimativa: vale a do município.'}
                  </div>
                </div>
                {ehSimples && (
                  <div className="form-group">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 20, marginBottom: 4, gap: 6 }}>
                      <label className="form-label" style={{ marginBottom: 0, whiteSpace: 'nowrap' }} title="Alíquota nominal do Simples Nacional (pTotTribSN) conforme faixa do Anexo">Alíquota Nominal SN (%) *</label>
                      <button
                        type="button"
                        onClick={buscarAliquotaIntegraContador}
                        disabled={buscandoAliquotaSerpro}
                        style={{
                          background: 'rgba(96, 0, 0, 0.08)',
                          whiteSpace: 'nowrap',
                          color: 'var(--accent)',
                          border: '1px solid rgba(96, 0, 0, 0.2)',
                          borderRadius: 5,
                          padding: '1px 7px',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: buscandoAliquotaSerpro ? 'not-allowed' : 'pointer',
                        }}
                        title="Busca a alíquota apurada na Receita Federal via Integra Contador (SERPRO)"
                      >
                        {buscandoAliquotaSerpro ? '...' : 'Buscar'}
                      </button>
                    </div>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      max="100"
                      className="form-control"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      value={aliquotaSimplesForm}
                      onChange={e => {
                        setAliquotaSimplesDigitada(e.target.value);
                        setInfoAliquotaSerpro(null);
                      }}
                    />
                    {infoAliquotaSerpro && (
                      <div style={{ fontSize: 11, color: 'var(--dk-tx-059669, #059669)', fontWeight: 600, marginTop: 3 }}>
                        ✓ {infoAliquotaSerpro}
                      </div>
                    )}
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
                      {modoCliente ? 'Vale para esta emissão.' : 'Fica salvo para as próximas notas.'}
                    </div>
                  </div>
                )}
              </div>
              <MaisDetalhes
                rotulo="Dedução, ISS retido ou retenções"
                aberto={mostrarOpcoesNota}
                // Com algo marcado (ou vindo da regra da empresa), fica aberto para o usuário ver o que vai na nota.
                forcado={temDeducao || issRetidoForm || (parametros?.opSimpNac !== 2 && temRetFederal)}
                onAlternar={() => setMostrarOpcoesNota(v => !v)}
                resumo="nenhuma nesta nota"
              >
              {regraAplicada &&<div style={{ fontSize: 13.5, color: 'var(--accent)', marginBottom: 8 }}>Retenções preenchidas pela regra &quot;{regraAplicada}&quot;. Se alterar algo, a nota fica com o que você definir.</div>}

              <OpcaoNota
                marcado={temDeducao}
                onAlterar={marcado => {
                  setDeducaoAberta(marcado);
                  if (!marcado) setForm(f => ({ ...f, valorDeducoes: 0 }));
                }}
                titulo="Dedução da base de cálculo do ISS"
                descricao="Ex.: materiais aplicados na construção civil. Só use quando o município permitir."
              >
                <div className="form-row">
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Valor da dedução (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={valorForm || undefined}
                      className="form-control"
                      placeholder="0,00"
                      autoFocus={deducaoAberta && !deducoesForm}
                      value={form.valorDeducoes || ''}
                      onChange={e => setForm(f => ({ ...f, valorDeducoes: Number(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Base de cálculo do ISS</label>
                    <div className="form-control" style={{ background: 'var(--bg-base)', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {fmt.currency(estimativa.valorBaseCalculo)}
                    </div>
                  </div>
                </div>
                {deducoesForm > valorForm && valorForm > 0 && (
                  <div style={{ fontSize: 13.5, color: 'var(--red)', marginTop: 6 }}>A dedução não pode ser maior que o valor do serviço.</div>
                )}
              </OpcaoNota>

              <OpcaoNota
                marcado={issRetidoForm}
                onAlterar={marcado => { setRetencaoManual(true); setRegraAplicada(''); setForm(f => ({ ...f, issRetido: marcado })); }}
                titulo="ISS retido pelo tomador"
                descricao="O tomador desconta o ISS do pagamento e recolhe ao município."
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 24px', fontSize: 14.5 }}>
                  <span>ISS retido: <strong style={{ fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(estimativa.valorIss)}</strong> ({aliquotaForm}%)</span>
                  {!aliquotaForm && <span style={{ color: 'var(--red)' }}>Informe a alíquota do ISS acima: com retenção ela é obrigatória.</span>}
                  {!enderecoCompleto && <span style={{ color: 'var(--red)' }}>Complete o endereço do tomador (logradouro, bairro, CEP e código IBGE).</span>}
                </div>
              </OpcaoNota>

              <OpcaoNota
                marcado={parametros?.opSimpNac !== 2 && temRetFederal}
                desabilitado={parametros?.opSimpNac === 2}
                onAlterar={marcado => {
                  setRetFederalAberta(marcado);
                  if (!marcado) {
                    setRetencaoManual(true);
                    setRegraAplicada('');
                    setPercentuaisRetencao(SEM_RETENCAO);
                  }
                }}
                titulo="Retenção de tributos federais"
                descricao={parametros?.opSimpNac === 2
                  ? 'MEI não informa tributos federais na nota.'
                  : 'IRRF, PIS, COFINS, CSLL e INSS descontados pelo tomador (comum quando o tomador é empresa).'}
              >
                <div className="form-row">
                  {TRIBUTOS_RETIDOS.map(t => (
                    <div className="form-group" key={t.chave} style={{ marginBottom: 0 }}>
                      <label className="form-label">{t.nome} (%)</label>
                      <input type="number" step="0.01" min="0" max="100" className="form-control" value={percentuaisRetencao[t.chave] || ''} placeholder="0"
                        onChange={e => {
                          setRetencaoManual(true);
                          setRegraAplicada('');
                          setPercentuaisRetencao(p => ({ ...p, [t.chave]: Number(e.target.value) || 0 }));
                        }} />
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{fmt.currency(retidosForm[t.chave])}</div>
                    </div>
                  ))}
                </div>
              </OpcaoNota>
              </MaisDetalhes>
              <div style={{ height: 8 }} />

              {/* Reforma Tributária 2026/2027 (LC 214/2025 · NT 007 / NT 009) — IBS / CBS e Nota de Ajuste */}
              <MaisDetalhes
                rotulo="IBS / CBS & Nota de Ajuste (NT 009 · Crédito / Débito)"
                aberto={mostrarIbsCbsNota || ajusteIbsCbs.finNFSe !== '0'}
                forcado={ajusteIbsCbs.finNFSe !== '0'}
                onAlternar={() => setMostrarIbsCbsNota(v => !v)}
                resumo={
                  ajusteIbsCbs.finNFSe === '1'
                    ? 'Nota de Crédito IBS/CBS (finNFSe 1)'
                    : ajusteIbsCbs.finNFSe === '2'
                      ? 'Nota de Débito IBS/CBS (finNFSe 2)'
                      : ibsCbsNota.cIndOp && ibsCbsNota.cClassTrib
                        ? `Regular · cIndOp ${ibsCbsNota.cIndOp} · CST ${ibsCbsNota.cst || ibsCbsNota.cClassTrib.slice(0, 3)} · cClassTrib ${ibsCbsNota.cClassTrib}`
                        : parametros?.opSimpNac === 1
                          ? 'padrão integral automático com NBS'
                          : 'obrigatório no Simples em 01/2027'
                }
              >
                {/* Seletor de Finalidade da NFS-e (NT 009: 0 Regular | 1 Crédito | 2 Débito) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  <div className="nfse-seg">
                    {([
                      { v: '0', label: '0 · Regular' },
                      { v: '1', label: '1 · Nota de Crédito' },
                      { v: '2', label: '2 · Nota de Débito' },
                    ] as const).map(op => (
                      <button
                        key={op.v}
                        type="button"
                        className={`nfse-seg-btn${ajusteIbsCbs.finNFSe === op.v ? ' active' : ''}`}
                        onClick={() => {
                          setAjusteIbsCbs(a => ({
                            ...a,
                            finNFSe: op.v,
                            tpNota: op.v === '0' ? '' : (a.tpNota || '01'),
                          }));
                          if (op.v !== '0' && (!ibsCbsNota.cIndOp || !ibsCbsNota.cClassTrib)) {
                            setIbsCbsNota({ cIndOp: '100301', cst: '000', cClassTrib: '000001', indFinal: '0' });
                          }
                        }}
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Campos específicos da Nota de Ajuste (Crédito = 1 / Débito = 2) */}
                {(ajusteIbsCbs.finNFSe === '1' || ajusteIbsCbs.finNFSe === '2') && (
                  <div
                    style={{
                      background: ajusteIbsCbs.finNFSe === '1' ? 'var(--dk-bg-eff6ff, #eff6ff)' : 'var(--dk-bg-fffbeb, #fffbeb)',
                      border: ajusteIbsCbs.finNFSe === '1' ? '1px solid var(--dk-bd-bfdbfe, #bfdbfe)' : '1px solid #fcd34d',
                      borderRadius: 9,
                      padding: '10px 12px',
                      marginBottom: 10,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: ajusteIbsCbs.finNFSe === '1' ? 'var(--dk-tx-1e40af, #1e40af)' : 'var(--dk-tx-92400e, #92400e)' }}>
                      {ajusteIbsCbs.finNFSe === '1'
                        ? 'Nota de Ajuste de Crédito IBS/CBS (finNFSe = 1 · reduz imposto devido)'
                        : 'Nota de Ajuste de Débito IBS/CBS (finNFSe = 2 · acresce imposto devido)'}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">
                          {ajusteIbsCbs.finNFSe === '1' ? 'Tipo da Nota de Crédito (tpNFSeCredito) *' : 'Tipo da Nota de Débito (tpNFSeDebito) *'}
                        </label>
                        <select
                          className="form-control"
                          style={{ background: 'var(--dk-bg-ffffff, #ffffff)' }}
                          value={ajusteIbsCbs.tpNota}
                          onChange={e => setAjusteIbsCbs(a => ({ ...a, tpNota: e.target.value }))}
                        >
                          <option value="">— Selecione o motivo do ajuste —</option>
                          {(ajusteIbsCbs.finNFSe === '1' ? TIPOS_NOTA_CREDITO : TIPOS_NOTA_DEBITO).map(t => (
                            <option key={t.codigo} value={t.codigo}>{t.codigo} — {t.descricao}</option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">NFS-e Referenciada (puxar da lista ou colar chave 50 díg.)</label>
                        <select
                          className="form-control"
                          style={{ background: 'var(--dk-bg-ffffff, #ffffff)', marginBottom: 4 }}
                          value={nfseList.some(n => n.chaveAcesso === ajusteIbsCbs.refNFSe) ? ajusteIbsCbs.refNFSe : ''}
                          onChange={e => { if (e.target.value) setAjusteIbsCbs(a => ({ ...a, refNFSe: e.target.value })); }}
                        >
                          <option value="">— Selecionar NFS-e emitida anteriormente —</option>
                          {nfseList
                            .filter(n => n.status === 'emitida' && !!n.chaveAcesso && !ehNotaTomada(n, cnpjEmpresaAtual))
                            .slice(0, 40)
                            .map(n => (
                              <option key={n.id} value={n.chaveAcesso!}>
                                Nº {n.numero} · {n.tomadorRazaoSocial} ({fmt.currency(n.valorServicos)})
                              </option>
                            ))}
                        </select>
                        <input
                          className="form-control"
                          maxLength={50}
                          style={{ background: 'var(--dk-bg-ffffff, #ffffff)', fontFamily: 'monospace', fontSize: 11.5 }}
                          placeholder="Chave de acesso da NFS-e original (50 dígitos)"
                          value={ajusteIbsCbs.refNFSe}
                          onChange={e => setAjusteIbsCbs(a => ({ ...a, refNFSe: apenasDigitos(e.target.value).slice(0, 50) }))}
                        />
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Valor Ajuste IBS — gIBSCBSAjuste (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="form-control"
                          style={{ background: 'var(--dk-bg-ffffff, #ffffff)', fontVariantNumeric: 'tabular-nums' }}
                          placeholder="0,00"
                          value={ajusteIbsCbs.vIBS}
                          onChange={e => setAjusteIbsCbs(a => ({ ...a, vIBS: e.target.value }))}
                        />
                      </div>
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label">Valor Ajuste CBS — gIBSCBSAjuste (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="form-control"
                          style={{ background: 'var(--dk-bg-ffffff, #ffffff)', fontVariantNumeric: 'tabular-nums' }}
                          placeholder="0,00"
                          value={ajusteIbsCbs.vCBS}
                          onChange={e => setAjusteIbsCbs(a => ({ ...a, vCBS: e.target.value }))}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 26, padding: '0 9px', fontSize: 11 }}
                    onClick={() => setIbsCbsNota({ cIndOp: '100301', cst: '000', cClassTrib: '000001', indFinal: '0' })}
                  >
                    Integral (CBS 0,90% + IBS 0,10%)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 26, padding: '0 9px', fontSize: 11 }}
                    onClick={() => setIbsCbsNota({ cIndOp: '100301', cst: '200', cClassTrib: '200028', indFinal: '0' })}
                  >
                    Redução 30% (Profissões)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 26, padding: '0 9px', fontSize: 11 }}
                    onClick={() => setIbsCbsNota({ cIndOp: '100301', cst: '200', cClassTrib: '200029', indFinal: '0' })}
                  >
                    Redução 60% (Saúde / Educação)
                  </button>
                  {(ibsCbsNota.cIndOp || ibsCbsNota.cClassTrib) && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ height: 26, padding: '0 8px', fontSize: 11, color: 'var(--text-muted)' }}
                      onClick={() => setIbsCbsNota({ cIndOp: '', cst: '', cClassTrib: '', indFinal: '0' })}
                    >
                      Limpar
                    </button>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">cIndOp (6 díg.)</label>
                    <input
                      className="form-control"
                      maxLength={6}
                      placeholder="100301"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      value={ibsCbsNota.cIndOp}
                      onChange={e => setIbsCbsNota(a => ({ ...a, cIndOp: apenasDigitos(e.target.value).slice(0, 6) }))}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">cClassTrib (6 díg.)</label>
                    <input
                      className="form-control"
                      maxLength={6}
                      placeholder="000001"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      value={ibsCbsNota.cClassTrib}
                      onChange={e => {
                        const v = apenasDigitos(e.target.value).slice(0, 6);
                        setIbsCbsNota(a => ({ ...a, cClassTrib: v, cst: v.length >= 3 ? v.slice(0, 3) : a.cst }));
                      }}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">CST IBS/CBS (auto)</label>
                    <input
                      className="form-control"
                      maxLength={3}
                      placeholder="000"
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      value={ibsCbsNota.cst}
                      onChange={e => setIbsCbsNota(a => ({ ...a, cst: apenasDigitos(e.target.value).slice(0, 3) }))}
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Consumidor Final</label>
                    <select
                      className="form-control"
                      value={ibsCbsNota.indFinal}
                      onChange={e => setIbsCbsNota(a => ({ ...a, indFinal: e.target.value }))}
                    >
                      <option value="0">0 — Não (B2B)</option>
                      <option value="1">1 — Sim (Final)</option>
                    </select>
                  </div>
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
                  <strong>NT 009 / LC 214:</strong> os 3 primeiros dígitos do <code>cClassTrib</code> definem automaticamente o <code>CST</code>.
                  {' '}A SEFIN Nacional calcula <strong>CBS (0,90%)</strong> e <strong>IBS (0,10%)</strong> no XML autorizado sem descontar do valor líquido.
                  {parametros?.opSimpNac === 1 && !apenasDigitos(form.cNbs) && (
                    <span style={{ color: 'var(--dk-tx-b45309, #b45309)', fontWeight: 600 }}> · Atenção: informe também o Código NBS em “Códigos do serviço” para conformidade total no Regime Regular.</span>
                  )}
                </div>
              </MaisDetalhes>

              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 8 }}>
                Os valores oficiais são confirmados pelo Sefin Nacional no momento da autorização.
              </div>
            </div>

            {/* Pílulas opcionais lado a lado (Dados da Obra + Conta a receber / WhatsApp) */}
            {(() => {
              const obraAberta = servicoExigeObra(form.codigoServico) || mostrarDadosObra || !!(form.obraCodigo || form.obraCep || form.obraLogradouro || form.obraBairro || form.obraInscImobFisc);
              const extrasAberto = mostrarExtrasNota || !!financeiroForm.gerarContaReceber || enviarWppEmissor;
              return (
                <>
                  {(!obraAberta || !extrasAberto) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: extrasAberto ? 10 : 0 }}>
                      {!obraAberta && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 30, padding: '0 12px', fontSize: 12, borderStyle: 'dashed', color: 'var(--text-secondary)' }}
                          onClick={() => setMostrarDadosObra(true)}
                        >
                          <Plus size={12} /> Dados da Obra (construção civil)
                        </button>
                      )}
                      {!extrasAberto && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 30, padding: '0 12px', fontSize: 12, borderStyle: 'dashed', color: 'var(--text-secondary)' }}
                          onClick={() => setMostrarExtrasNota(true)}
                        >
                          <Plus size={12} /> Conta a receber &amp; WhatsApp
                        </button>
                      )}
                    </div>
                  )}
                  {extrasAberto && (
                    <MaisDetalhes
                      rotulo="Conta a receber e WhatsApp"
                      aberto={true}
                      forcado={!!financeiroForm.gerarContaReceber || enviarWppEmissor}
                      onAlternar={() => setMostrarExtrasNota(false)}
                      resumo="opcional"
                    >
            <div className="nfse-emissao-card">
              <div className="nfse-emissao-card-title">
                <span className="nfse-emissao-step">4</span>
                <span>Financeiro (Opcional)</span>
              </div>
              <NfseFinanceiroCampos
                valor={financeiroForm}
                portadores={portadores}
                planoContas={planoContas}
                permitirBoletoSicoob={podeEmitirBoleto}
                onChange={f => setForm(atual => ({ ...atual, ...f }))}
              />
            </div>

            {/* envio automático do PDF da NFS-e no WhatsApp do usuário emissor */}
            <div className="nfse-emissao-card" style={{ background: enviarWppEmissor ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : undefined, borderColor: enviarWppEmissor ? 'var(--dk-bd-bbf7d0, #bbf7d0)' : undefined }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: enviarWppEmissor ? 10 : 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--dk-tx-171717, #171717)' }}>
                  <input
                    type="checkbox"
                    checked={enviarWppEmissor}
                    onChange={e => salvarPrefWppEmissor(e.target.checked, wppEmissorNumero)}
                  />
                  <span>Receber PDF da NFS-e no meu WhatsApp ao emitir</span>
                </label>
                <span style={{ fontSize: 11.5, fontWeight: 600, padding: '2px 8px', borderRadius: 99, background: 'var(--dk-bg-dcfce7, #dcfce7)', color: 'var(--dk-tx-15803d, #15803d)' }}>
                  Envio via (46) 99980-0010
                </span>
              </div>
              {enviarWppEmissor && (
                <div>
                  <label className="form-label">Seu WhatsApp para receber o PDF (DDD + número) *</label>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input
                      type="tel"
                      className="form-control"
                      placeholder="Ex.: (46) 99999-9999"
                      value={wppEmissorNumero}
                      onChange={e => salvarPrefWppEmissor(true, e.target.value)}
                      style={{ maxWidth: 220 }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={testandoWppEmissor || apenasDigitos(wppEmissorNumero).length < 10}
                      onClick={testarEnvioWppEmissor}
                      style={{ borderColor: '#16a34a', color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600, height: 34, padding: '0 12px', fontSize: 12 }}
                    >
                      {testandoWppEmissor ? 'Enviando teste...' : 'Testar envio'}
                    </button>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--dk-tx-525252, #525252)', marginTop: 4 }}>
                    Assim que a nota for autorizada, o PDF oficial chega no seu WhatsApp pronto para encaminhar ao cliente.
                  </div>
                </div>
              )}
            </div>
                    </MaisDetalhes>
                  )}
                </>
              );
            })()}
              </div>

              {/* Coluna Direita: Painel Lateral Fixo de Conferência Fiscal (Estilo Resumo Contador) */}
              <div className="nfse-emissao-resumo" style={{ padding: '16px 18px', background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ position: 'sticky', top: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--accent)', marginBottom: 4 }}>
                      Resumo da Emissão
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Conferência em tempo real antes de transmitir ao Sefin Nacional.
                    </div>
                  </div>

                  {/* Resumo das Partes */}
                  <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border-light)', borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>Tomador</div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)', marginTop: 1 }}>
                        {form.semTomador
                          ? NOME_CONSUMIDOR_NAO_IDENTIFICADO
                          : (form.tomadorRazaoSocial || 'Aguardando preenchimento...')}
                      </div>
                      {!form.semTomador && form.tomadorCnpjCpf && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          {formatarCpfCnpj(form.tomadorCnpjCpf)}
                        </div>
                      )}
                    </div>
                    <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 7, display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                      <span style={{ color: 'var(--text-muted)' }}>Competência</span>
                      <strong style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{competenciaBr(form.dataCompetencia)}</strong>
                    </div>
                    {ajusteIbsCbs.finNFSe !== '0' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Finalidade</span>
                        <strong style={{ color: ajusteIbsCbs.finNFSe === '1' ? 'var(--dk-tx-1d4ed8, #1d4ed8)' : 'var(--dk-tx-b45309, #b45309)' }}>
                          {ajusteIbsCbs.finNFSe === '1' ? 'Nota de Crédito' : 'Nota de Débito'}
                        </strong>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                      <span style={{ color: 'var(--text-muted)' }}>Código Serviço</span>
                      <strong style={{ color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>{form.codigoServico || '—'}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, gap: 8 }}>
                      <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Local Prestação</span>
                      <strong
                        style={{
                          color:
                            parametros?.codigoMunicipio && apenasDigitos(form.municipioPrestacao) && apenasDigitos(form.municipioPrestacao) !== apenasDigitos(parametros.codigoMunicipio)
                              ? 'var(--dk-tx-b45309, #b45309)'
                              : 'var(--text-primary)',
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {nomeMunicipioPrest || form.municipioPrestacao || '—'}
                      </strong>
                    </div>
                  </div>

                  {/* Balancete Fiscal ao Vivo */}
                  <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                    <div style={{ padding: '7px 12px', background: 'var(--bg-card2)', borderBottom: '1px solid var(--border-light)', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                      Balancete Fiscal (Estimado)
                    </div>
                    <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Valor Bruto (vServ)</span>
                        <strong>{fmt.currency(valorForm)}</strong>
                      </div>
                      {deducoesForm > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Deduções</span>
                          <span style={{ color: 'var(--dk-tx-b45309, #b45309)', fontWeight: 600 }}>-{fmt.currency(deducoesForm)}</span>
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Base ISS</span>
                        <span>{fmt.currency(estimativa.valorBaseCalculo)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>{issRetidoForm ? `ISS Retido (${aliquotaForm}%)` : `ISS (${aliquotaForm}%)`}</span>
                        <span style={{ color: issRetidoForm ? 'var(--dk-tx-b45309, #b45309)' : 'var(--text-primary)', fontWeight: 600 }}>
                          {issRetidoForm ? '-' : ''}{fmt.currency(estimativa.valorIss)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Retenções Federais</span>
                        <span style={{ color: totalRetidoFederal(retidosForm) > 0 ? 'var(--dk-tx-b45309, #b45309)' : 'var(--text-muted)', opacity: totalRetidoFederal(retidosForm) > 0 ? 1 : 0.55, fontWeight: totalRetidoFederal(retidosForm) > 0 ? 700 : 400 }}>
                          {totalRetidoFederal(retidosForm) > 0 ? `-${fmt.currency(totalRetidoFederal(retidosForm))}` : fmt.currency(0)}
                        </span>
                      </div>
                      <div className="nfse-emissao-liquido" style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 8, marginTop: 4, fontSize: 14, fontWeight: 800, color: 'var(--accent, var(--dk-tx-600000, #600000))' }}>
                        <span>Líquido (vLiq)</span>
                        <span>{fmt.currency(estimativa.valorLiquido)}</span>
                      </div>
                      {ibsCbsNota.cIndOp.length === 6 && ibsCbsNota.cClassTrib.length === 6 && valorForm > 0 && (() => {
                        const eh2027OuMais = (form.dataCompetencia || '').slice(0, 7) >= '2027-01';
                        const fatorRed = ibsCbsNota.cClassTrib === '200028' ? 0.7 : ibsCbsNota.cClassTrib === '200029' ? 0.4 : 1;
                        const estCbs = Math.round(valorForm * 0.009 * fatorRed * 100) / 100;
                        const estIbs = Math.round(valorForm * 0.001 * fatorRed * 100) / 100;
                        return (
                          <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 6, marginTop: 4, fontSize: 11, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <div style={{ fontWeight: 700, color: 'var(--dk-tx-0c5ba8, #0c5ba8)', fontSize: 10.5 }}>
                              {eh2027OuMais ? 'Reforma 2027 (Calculado SEFIN)' : 'Reforma 2026 (Informativo SEFIN)'}
                            </div>
                            {eh2027OuMais ? (
                              <>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>CBS (substitui PIS/COFINS)</span>
                                  <span style={{ fontWeight: 600 }}>Via SEFIN</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>IBS ({(0.1 * fatorRed).toFixed(2).replace('.', ',')}%)</span>
                                  <span>{fmt.currency(estIbs)}</span>
                                </div>
                              </>
                            ) : (
                              <>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>CBS ({(0.9 * fatorRed).toFixed(2).replace('.', ',')}%)</span>
                                  <span>{fmt.currency(estCbs)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <span>IBS ({(0.1 * fatorRed).toFixed(2).replace('.', ',')}%)</span>
                                  <span>{fmt.currency(estIbs)}</span>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Prévia da Discriminação (evita emitir cópia com mês errado) */}
                  {form.discriminacao?.trim() && (
                    <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border-light)', borderRadius: 10, padding: '8px 11px' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 3 }}>
                        Prévia da Discriminação
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text-secondary)',
                          lineHeight: 1.45,
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {form.discriminacao}
                      </div>
                    </div>
                  )}

                  {/* Checklist de Prontidão */}
                  {(() => {
                    const itensProntidao = [
                      { ok: !!form.semTomador || (!!form.tomadorRazaoSocial?.trim() && apenasDigitos(form.tomadorCnpjCpf || '').length >= 11), label: 'Tomador identificado' },
                      { ok: /^\d{6}$/.test(apenasDigitos(form.codigoServico)) && !!form.discriminacao?.trim(), label: 'Código e descrição do serviço' },
                      { ok: valorForm > 0, label: 'Valor do serviço informado' },
                    ];
                    const prontos = itensProntidao.filter(i => i.ok).length;
                    return (
                  <div className="nfse-emissao-checklist" data-completo={prontos === itensProntidao.length} style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5 }}>
                    <div className="nfse-emissao-progresso">
                      <span>{prontos === itensProntidao.length ? 'Pronta para emitir' : `${prontos} de ${itensProntidao.length} prontos`}</span>
                      <div aria-hidden="true"><i style={{ width: `${Math.round((prontos / itensProntidao.length) * 100)}%` }} /></div>
                    </div>
                    {itensProntidao.map((ck) => (
                      <div key={ck.label} style={{ display: 'flex', alignItems: 'center', gap: 6, color: ck.ok ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)' }}>
                        {ck.ok ? <CheckCircle2 size={13} style={{ flexShrink: 0 }} /> : <AlertTriangle size={12} style={{ flexShrink: 0 }} />}
                        <span style={{ fontWeight: ck.ok ? 600 : 500 }}>{ck.label}</span>
                      </div>
                    ))}
                  </div>
                    );
                  })()}

                  {/* Ações Principais no Painel Lateral */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-primary nfse-emissao-emitir"
                      style={{ width: '100%', height: 36, fontSize: 13, fontWeight: 700, justifyContent: 'center' }}
                      onClick={() => handleSave(true)}
                      disabled={!!transmitindoId}
                    >
                      {transmitindoId ? 'Transmitindo ao Sefin...' : emProducao ? 'Emitir Nota Real' : 'Emitir Nota de Teste'}
                    </button>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 32, fontSize: 12, justifyContent: 'center' }}
                        onClick={() => handleSave(false)}
                        disabled={!!transmitindoId}
                      >
                        Salvar Rascunho
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 32, fontSize: 12, justifyContent: 'center' }}
                        onClick={() => { setModalMode(null); setSubstituicaoForm(null); }}
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Barra de Status Inferior (idêntica ao Emissor e Resumo Contador) */}
            <div
              className="nfse-emissao-rodape"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '7px 18px',
                background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
                borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                fontSize: 11.5,
                color: 'var(--text-muted)',
              }}
            >
              <span>
                {emProducao ? `Produção Oficial · Próxima DPS #${parametros?.proximoNDpsProducao || 1}` : 'Ambiente de Homologação (sem valor fiscal)'}
              </span>
              <span>Os valores oficiais são confirmados pelo Sefin Nacional na autorização.</span>
            </div>
          </div>
        </div>
      )}

      {/* ======================== DANFSe (nota autorizada) ======================== */}
      {modalMode === 'ver' && viewItem?.chaveAcesso && (
        <div className="modal-overlay nfse-ui">
          <div className="modal" style={{ maxWidth: 900, width: '95vw', height: '95vh', padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="modal-title" style={{ margin: 0 }}>NFS-e Nº {viewItem.numero}</h2>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                {podeEmitirBoleto && (
                  <button
                    className="btn btn-secondary"
                    style={{ borderColor: '#00a859', color: 'var(--dk-tx-008a49, #008a49)', fontWeight: 700 }}
                    onClick={() => abrirModalCobrancaNfse(viewItem, false)}
                  >
                    Emitir Boleto / Pix Sicoob
                  </button>
                )}
                <a className="btn btn-primary" style={{ background: '#600000', borderColor: '#600000' }} href={`/api/nfse/${viewItem.id}/danfse?baixar=1`}>Baixar PDF</a>
                <a className="btn btn-secondary" href={`/api/nfse/${viewItem.id}/xml`} download>Baixar XML</a>
                <button className="modal-close" onClick={() => setModalMode(null)}>✕</button>
              </div>
            </div>
            <iframe title={`DANFSe da NFS-e ${viewItem.numero}`} src={`/api/nfse/${viewItem.id}/danfse`} style={{ flex: 1, width: '100%', border: 'none', background: '#525659' }} />
          </div>
        </div>
      )}

      {/* ======================== MODAL VISUALIZAR ======================== */}
      {modalMode === 'ver' && viewItem && !viewItem.chaveAcesso && (
        <div className="modal-overlay nfse-ui">
          <div className="modal nfse-doc-container" style={{ maxWidth: 800, padding: 0, background: 'var(--dk-bg-ffffff, #fff)', color: 'var(--dk-tx-000000, #000)', fontFamily: 'Arial, sans-serif', maxHeight: '95vh', overflowY: 'auto' }}>
            <style dangerouslySetInnerHTML={{
              __html: `
              @media print {
                body * { visibility: hidden !important; }
                .nfse-doc-container, .nfse-doc-container * { visibility: visible !important; }
                .nfse-doc-container { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: none !important; margin: 0 !important; border-radius: 0 !important; max-height: none !important; }
                .no-print { display: none !important; }
              }
            ` }} />

            {/* Header actions */}
            <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--dk-bd-e5e7eb, #e5e7eb)', background: 'var(--dk-bg-f9fafb, #f9fafb)' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                {viewItem.status === 'rascunho' ? 'Rascunho de NFS-e' : `NFS-e Nº ${viewItem.numero}`} &nbsp;
                {ehSimulada(viewItem) ? <span style={{ color: 'var(--dk-tx-6b7280, #6b7280)', fontSize: 13 }}>Simulada</span> : viewItem.status === 'emitida' ? <span style={{ color: 'var(--dk-tx-16a34a, #16a34a)', fontSize: 13 }}>Emitida</span> : viewItem.status === 'cancelada' ? <span style={{ color: 'var(--dk-tx-dc2626, #dc2626)', fontSize: 13 }}>Cancelada</span> : <span style={{ color: 'var(--dk-tx-d97706, #d97706)', fontSize: 13 }}>Rascunho</span>}
              </h2>
              <div style={{ display: 'flex', gap: 8 }}>
                {viewItem.chaveAcesso && (
                  <a className="btn btn-secondary" href={`/api/nfse/${viewItem.id}/xml`} download>Baixar XML</a>
                )}
                <button className="btn btn-primary" style={{ background: '#1e293b' }} onClick={() => window.print()}>Imprimir</button>
                <button className="modal-close" onClick={() => setModalMode(null)}>✕</button>
              </div>
            </div>

            {/* NFS-e Document */}
            <div style={{ padding: 28 }}>
              <div style={{ textAlign: 'center', borderBottom: '3px solid #1e293b', paddingBottom: 12, marginBottom: 16 }}>
                <div style={{ fontSize: 9, letterSpacing: 2, color: 'var(--dk-tx-6b7280, #6b7280)', textTransform: 'uppercase', marginBottom: 4 }}>
                  Espelho interno — não substitui o DANFSe
                </div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>NOTA FISCAL DE SERVIÇOS ELETRÔNICA</div>
                <div style={{ fontSize: 13, color: 'var(--dk-tx-374151, #374151)', marginTop: 4 }}>NFS-e — LC 116/2003</div>
              </div>

              {/* Número e verificação */}
              <div style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--dk-bg-f1f5f9, #f1f5f9)', border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', borderRadius: 6, padding: '10px 16px', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Número da NFS-e</div>
                  <div style={{ fontSize: 28, fontWeight: 900, fontFamily: 'monospace' }}>{viewItem.numero}</div>
                </div>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Série</div>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{viewItem.serie}</div>
                </div>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Data de Emissão</div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{fmt.date(viewItem.dataEmissao)}</div>
                </div>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Competência</div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>{viewItem.dataCompetencia}</div>
                </div>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Chave de Acesso</div>
                  <div style={{ fontSize: 11, fontWeight: 700, fontFamily: 'monospace', wordBreak: 'break-all', maxWidth: 240, color: viewItem.chaveAcesso ? 'var(--dk-tx-15803d, #15803d)' : '#9ca3af' }}>
                    {viewItem.chaveAcesso || 'SEM CHAVE'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Situação</div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: viewItem.status === 'emitida' ? 'var(--dk-tx-15803d, #15803d)' : viewItem.status === 'cancelada' ? 'var(--dk-tx-dc2626, #dc2626)' : 'var(--dk-tx-d97706, #d97706)' }}>
                    {viewItem.status.toUpperCase()}
                  </div>
                </div>
              </div>

              {viewItem.chaveAcesso && viewItem.ambiente === 'homologacao' && (
                <div style={{ border: '2px solid #d97706', borderRadius: 6, padding: '8px 12px', marginBottom: 12, textAlign: 'center', fontSize: 13, fontWeight: 800, color: 'var(--dk-tx-b45309, #b45309)' }}>
                  PRODUÇÃO RESTRITA — NOTA DE TESTE, SEM VALIDADE JURÍDICA
                </div>
              )}
              {ehSimulada(viewItem) && (
                <div style={{ border: '2px solid #6b7280', borderRadius: 6, padding: '8px 12px', marginBottom: 12, textAlign: 'center', fontSize: 13, fontWeight: 800, color: 'var(--dk-tx-374151, #374151)' }}>
                  NOTA SIMULADA — NUNCA FOI TRANSMITIDA AO SEFIN
                </div>
              )}
              {viewItem.cancelamentoEmAnalise && (
                <div style={{ background: 'var(--dk-bg-fffbeb, #fffbeb)', border: '2px solid #d97706', borderRadius: 6, padding: '8px 12px', marginBottom: 12, textAlign: 'center', fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-b45309, #b45309)' }}>
                  CANCELAMENTO EM ANÁLISE PELO MUNICÍPIO — A NOTA SEGUE VÁLIDA
                </div>
              )}

              {/* Prestador */}
              <div style={{ border: '1px solid var(--dk-bd-cbd5e1, #cbd5e1)', borderRadius: 6, marginBottom: 12, overflow: 'hidden' }}>
                <div style={{ background: '#1e293b', color: '#fff', padding: '6px 12px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Prestador de Serviços</div>
                <div style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div style={{ gridColumn: '1 / 3' }}>
                    <div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Razão Social</div>
                    <div style={{ fontSize: 12, fontWeight: 700 }}>{viewItem.prestadorRazaoSocial}</div>
                  </div>
                  <div><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>CNPJ</div><div style={{ fontSize: 11, fontFamily: 'monospace' }}>{viewItem.prestadorCnpj}</div></div>
                  {viewItem.prestadorInscricaoMunicipal && <div><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Insc. Municipal</div><div style={{ fontSize: 11 }}>{viewItem.prestadorInscricaoMunicipal}</div></div>}
                </div>
              </div>

              {/* Tomador */}
              <div style={{ border: '1px solid var(--dk-bd-cbd5e1, #cbd5e1)', borderRadius: 6, marginBottom: 12, overflow: 'hidden' }}>
                <div style={{ background: '#166534', color: '#fff', padding: '6px 12px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Tomador de Serviços</div>
                <div style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div style={{ gridColumn: '1 / 3' }}><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Razão Social / Nome</div><div style={{ fontSize: 12, fontWeight: 700 }}>{viewItem.tomadorRazaoSocial}</div></div>
                  <div><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>CNPJ / CPF</div><div style={{ fontSize: 11, fontFamily: 'monospace' }}>{viewItem.tomadorCnpjCpf}</div></div>
                  {viewItem.tomadorEndereco && <div style={{ gridColumn: '1 / 3' }}><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Endereço</div><div style={{ fontSize: 11 }}>{viewItem.tomadorEndereco}</div></div>}
                  {viewItem.tomadorCidade && <div><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Município</div><div style={{ fontSize: 11 }}>{viewItem.tomadorCidade}/{viewItem.tomadorUf}</div></div>}
                </div>
              </div>

              {/* Discriminação */}
              <div style={{ border: '1px solid var(--dk-bd-cbd5e1, #cbd5e1)', borderRadius: 6, marginBottom: 12, overflow: 'hidden' }}>
                <div style={{ background: '#78350f', color: '#fff', padding: '6px 12px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Discriminação dos Serviços</div>
                <div style={{ padding: '10px 14px' }}>
                  <div style={{ display: 'flex', gap: 20, marginBottom: 8, flexWrap: 'wrap' }}>
                    <div><div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>Código do Serviço</div><div style={{ fontSize: 12, fontWeight: 700 }}>{viewItem.codigoServico}</div></div>
                  </div>
                  <div style={{ background: 'var(--dk-bg-f8fafc, #f8fafc)', border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', borderRadius: 4, padding: '10px 12px', fontSize: 11, lineHeight: '18px', whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                    {viewItem.discriminacao}
                  </div>
                </div>
              </div>

              {/* Valores */}
              <div style={{ border: '1px solid var(--dk-bd-cbd5e1, #cbd5e1)', borderRadius: 6, marginBottom: 16, overflow: 'hidden' }}>
                <div style={{ background: '#1e3a5f', color: '#fff', padding: '6px 12px', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 1 }}>Valores e Tributos</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 0 }}>
                  {[
                    { label: 'Valor dos Serviços', value: viewItem.valorServicos },
                    { label: 'Deduções', value: viewItem.valorDeducoes },
                    { label: 'Base de Cálculo', value: viewItem.valorBaseCalculo },
                    { label: `ISS ${viewItem.aliquotaIss}% ${viewItem.issRetido ? '(RETIDO)' : ''}`, value: viewItem.valorIss, highlight: true },
                    ...[
                      { label: 'IRRF retido', value: viewItem.valorIr },
                      { label: 'PIS retido', value: viewItem.valorPis },
                      { label: 'COFINS retido', value: viewItem.valorCofins },
                      { label: 'CSLL retido', value: viewItem.valorCsll },
                      { label: 'INSS retido', value: viewItem.valorInss },
                    ].filter(r => r.value > 0).map(r => ({ ...r, highlight: false })),
                  ].map(({ label, value, highlight }) => (
                    <div key={label} style={{ padding: '8px 12px', borderRight: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', borderBottom: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)', background: highlight ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : 'transparent' }}>
                      <div style={{ fontSize: 8, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-64748b, #64748b)' }}>{label}</div>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{fmt.currency(value)}</div>
                    </div>
                  ))}
                  <div style={{ padding: '12px 16px', gridColumn: '4 / 5', background: '#0f172a', color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', borderBottom: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)' }}>
                    <div style={{ fontSize: 9, fontWeight: 700, textTransform: 'uppercase', color: '#94a3b8', letterSpacing: 1 }}>Valor Líquido</div>
                    <div style={{ fontSize: 22, fontWeight: 900 }}>{fmt.currency(viewItem.valorLiquido)}</div>
                  </div>
                </div>
              </div>

              {/* Cancelamento info */}
              {viewItem.status === 'cancelada' && (
                <div style={{ background: 'var(--dk-bg-fef2f2, #fef2f2)', border: '2px solid var(--dk-bd-fca5a5, #fca5a5)', borderRadius: 8, padding: '12px 16px', textAlign: 'center' }}>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--dk-tx-dc2626, #dc2626)' }}>NOTA FISCAL CANCELADA</div>
                  {viewItem.motivoCancelamento && <div style={{ fontSize: 12, color: 'var(--dk-tx-7f1d1d, #7f1d1d)', marginTop: 4 }}>Motivo: {viewItem.motivoCancelamento}</div>}
                </div>
              )}

              {/* Rascunho info */}
              {viewItem.status === 'rascunho' && (
                <div style={{ border: '2px dashed #d97706', borderRadius: 8, padding: '12px 16px', textAlign: 'center', background: 'var(--dk-bg-fffbeb, #fffbeb)' }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--dk-tx-d97706, #d97706)', marginBottom: 12 }}>RASCUNHO — Esta nota ainda não foi autorizada pelo Sefin</div>
                  <button className="btn btn-primary no-print" style={{ background: '#600000', borderColor: '#600000' }} onClick={() => handleTransmitir(viewItem)} disabled={!!transmitindoId}>
                    Transmitir ao Sefin
                  </button>
                </div>
              )}

              {viewItem.lancamentoId && (
                <div style={{ marginTop: 12, padding: '8px 14px', background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-86efac, #86efac)', borderRadius: 6, fontSize: 11, color: 'var(--dk-tx-166534, #166534)' }}>
                  Conta a Receber gerada automaticamente — ID: {viewItem.lancamentoId}
                  {viewItem.vencimento && ` | Vencimento: ${fmt.date(viewItem.vencimento)}`}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================== MODAL CANCELAR ======================== */}
      {cancelModal && (
        <div className="modal-overlay nfse-ui">
          <div className="modal" style={{ maxWidth: 500 }}>
            <div className="modal-header">
              <h2 className="modal-title">Cancelar NFS-e Nº {cancelModal.numero}</h2>
              <button className="modal-close" onClick={() => setCancelModal(null)}>✕</button>
            </div>
            <div style={{ marginBottom: 8, padding: '12px 14px', background: 'var(--bg-card2)', borderRadius: 8, fontSize: 14.5 }}>
              <strong>Tomador:</strong> {cancelModal.tomadorRazaoSocial}<br />
              <strong>Valor:</strong> {fmt.currency(cancelModal.valorLiquido)}<br />
              <strong>Emissão:</strong> {fmt.date(cancelModal.dataEmissao)}
            </div>
            {exigeAnalise && (
              <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 8, padding: '10px 14px', marginTop: 12, fontSize: 14.5 }}>
                Este município não aceita cancelamento direto. A nota seguirá válida até o fisco municipal decidir sobre a análise.
              </div>
            )}
            {cancelModal.chaveAcesso && (
              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label">Motivo *</label>
                <select className="form-control" value={motivoCancel} onChange={e => setMotivoCancel(Number(e.target.value))}>
                  {Object.entries(MOTIVOS_CANCELAMENTO).map(([codigo, descricao]) => <option key={codigo} value={codigo}>{descricao}</option>)}
                </select>
              </div>
            )}
            <div className="form-group" style={{ marginTop: 16 }}>
              <label className="form-label">Motivo / Justificativa do Cancelamento * (obrigatório — 15 a 200 caracteres)</label>
              <textarea className="form-control" rows={3} maxLength={200} value={justificativaCancel} onChange={e => setJustificativaCancel(e.target.value)} placeholder="Informe o motivo do cancelamento (será enviado no evento ao Sefin e no e-mail ao cliente)..." />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                <span>O cliente receberá automaticamente um e-mail informando o cancelamento e o motivo.</span>
                <span>{justificativaCancel.trim().length}/200</span>
              </div>
            </div>
            <div className="form-actions" style={{ marginTop: 20 }}>
              <button className="btn btn-secondary" onClick={() => setCancelModal(null)}>Voltar</button>
              <button
                className="btn btn-danger"
                onClick={handleCancelar}
                disabled={cancelando || justificativaCancel.trim().length < 15}
                title={justificativaCancel.trim().length < 15 ? 'Informe o motivo do cancelamento (mínimo 15 caracteres)' : undefined}
              >
                {cancelando ? 'Cancelando...' : exigeAnalise ? 'Solicitar Análise Fiscal' : 'Confirmar Cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCndModal && (
        <CertidaoFederalModal
          empresaIdInicial={empresaId}
          onFechar={() => setShowCndModal(false)}
        />
      )}

      {/* ======================== MODAL BOLETO / COBRANÇA PIX SICOOB DA NFS-E ======================== */}
      {notaCobrancaModal && (
        <div className="modal-overlay nfse-ui" onClick={() => setNotaCobrancaModal(null)}>
          <div
            className="modal"
            style={{ maxWidth: 660, maxHeight: '92vh', overflowY: 'auto' }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <h2 className="modal-title" style={{ margin: 0 }}>
                  Boleto / Cobrança Pix Sicoob — NFS-e Nº {notaCobrancaModal.numero}
                </h2>
                <div style={{ fontSize: 14, color: 'var(--text-muted)', marginTop: 2 }}>
                  Tomador: <strong>{notaCobrancaModal.tomadorRazaoSocial}</strong> ({notaCobrancaModal.tomadorCnpjCpf}) · Valor Líquido:{' '}
                  <strong>{fmt.currency(notaCobrancaModal.valorLiquido || notaCobrancaModal.valorServicos)}</strong>
                </div>
              </div>
              <button className="modal-close" onClick={() => setNotaCobrancaModal(null)}>
                ✕
              </button>
            </div>

            {!resultadoCobrancaNota ? (
              <div>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Modalidade Sicoob (API Direta mTLS)</label>
                    <select
                      className="form-control"
                      value={tipoCobrancaNota}
                      onChange={e => setTipoCobrancaNota(e.target.value as 'pix_imediato' | 'pix_vencimento')}
                    >
                      <option value="pix_imediato">Cobrança Pix Imediata (QR Code + Copia e Cola Oficial)</option>
                      <option value="pix_vencimento">Boleto Pix com Vencimento, Multa (2%) e Juros (1% a.m.)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Vencimento</label>
                    <input
                      type="date"
                      className="form-control"
                      value={vencimentoCobrancaNota}
                      onChange={e => setVencimentoCobrancaNota(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginTop: 10 }}>
                  <label className="form-label">Chave Pix Sicoob Recebedora (Conta 175.204-9 · Coop. 4342)</label>
                  <select
                    className="form-control"
                    value={chavePixNota}
                    onChange={e => setChavePixNota(e.target.value)}
                  >
                    <option value="58033979000184">CNPJ: 58.033.979/0001-84 (Privilege Consultoria)</option>
                    <option value="8f6adc95-716c-46bb-bb05-14bec147c2d9">Chave Aleatória: 8f6adc95-716c-46bb-bb05-14bec147c2d9</option>
                  </select>
                </div>

                <div className="form-actions" style={{ marginTop: 20 }}>
                  <button className="btn btn-secondary" onClick={() => setNotaCobrancaModal(null)}>
                    Cancelar
                  </button>
                  <button
                    className="btn btn-primary"
                    style={{ background: '#00a859', borderColor: '#00a859' }}
                    disabled={emitindoCobrancaNota}
                    onClick={() => emitirCobrancaDaNota(notaCobrancaModal)}
                  >
                    {emitindoCobrancaNota ? 'Registrando Cobrança no Sicoob...' : 'Emitir Cobrança Sicoob Agora'}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <style dangerouslySetInnerHTML={{ __html: `
                  @media print {
                    body * { visibility: hidden !important; }
                    .boleto-sicoob-oficial-printable, .boleto-sicoob-oficial-printable * { visibility: visible !important; }
                    .boleto-sicoob-oficial-printable {
                      position: absolute !important; left: 0 !important; top: 0 !important;
                      width: 100% !important; margin: 0 !important; padding: 12px !important;
                      border: none !important;
                    }
                    .no-print { display: none !important; }
                  }
                ` }} />
                {(() => {
                  let boletoLocal = null;
                  try {
                    boletoLocal = gerarBoletoSicoob(
                      { agencia: '4342', convenio: '4276485', carteira: '1', variacao: '01' },
                      {
                        nossoNumero: parseInt(notaCobrancaModal.numero.replace(/\D/g, ''), 10) || 1,
                        valor: Number(resultadoCobrancaNota.valor) || Number(notaCobrancaModal.valorLiquido || notaCobrancaModal.valorServicos),
                        dataVencimento: vencimentoCobrancaNota,
                      }
                    );
                  } catch {
                    boletoLocal = null;
                  }
                  return (
                    <>
                      <div
                        className="no-print"
                        style={{
                          background: 'var(--dk-bg-f0fdf4, #f0fdf4)',
                          border: '1px solid var(--dk-bd-86efac, #86efac)',
                          borderRadius: 10,
                          padding: 14,
                          marginBottom: 14,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--dk-tx-166534, #166534)' }}>
                            ✓ Boleto Híbrido + Cobrança Pix Sicoob ({resultadoCobrancaNota.status}) — NFS-e Nº {notaCobrancaModal.numero}
                          </div>
                          <div style={{ fontSize: 14, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 2 }}>
                            <strong>TXID BACEN:</strong> <code>{resultadoCobrancaNota.txid}</code> · <strong>Valor:</strong>{' '}
                            {fmt.currency(Number(resultadoCobrancaNota.valor))}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {boletoLocal?.linhaDigitavel && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                navigator.clipboard.writeText(boletoLocal.linhaDigitavel);
                                toast.success('Linha digitável copiada!');
                              }}
                            >
                              Copiar Linha Digitável
                            </button>
                          )}
                          {resultadoCobrancaNota.brcode && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                navigator.clipboard.writeText(resultadoCobrancaNota.brcode);
                                toast.success('Pix Copia e Cola copiado!');
                              }}
                            >
                              Copiar Pix Copia e Cola
                            </button>
                          )}
                          <button
                            className="btn btn-primary btn-sm"
                            style={{ background: '#003641', borderColor: '#003641' }}
                            onClick={() => window.print()}
                          >
                            Imprimir Boleto / PDF
                          </button>
                        </div>
                      </div>

                      {boletoLocal && (
                        <div style={{ marginBottom: 16 }}>
                          <BoletoSicoobOficial
                            beneficiarioNome={empresa?.razaoSocial || 'PRIVILEGE CONSULTORIA LTDA'}
                            beneficiarioCnpj={empresa?.cnpj || '58.033.979/0001-84'}
                            agencia="4342"
                            convenio="4276485"
                            conta="175.204-9"
                            nossoNumero={boletoLocal.nossoNumero}
                            numeroDocumento={`NFS-E ${notaCobrancaModal.numero}`}
                            dataDocumento={fmt.date(notaCobrancaModal.dataEmissao)}
                            dataProcessamento={new Date().toLocaleDateString('pt-BR')}
                            dataVencimento={fmt.date(vencimentoCobrancaNota)}
                            valorDocumento={fmt.currency(Number(resultadoCobrancaNota.valor))}
                            linhaDigitavel={boletoLocal.linhaDigitavel}
                            codigoBarras={boletoLocal.codigoBarras}
                            pagadorNome={notaCobrancaModal.tomadorRazaoSocial}
                            pagadorCpfCnpj={notaCobrancaModal.tomadorCnpjCpf}
                            pagadorEndereco={
                              [
                                notaCobrancaModal.tomadorEndereco,
                                notaCobrancaModal.tomadorBairro,
                                notaCobrancaModal.tomadorCidade,
                                notaCobrancaModal.tomadorUf,
                                notaCobrancaModal.tomadorCep,
                              ]
                                .filter(Boolean)
                                .join(' — ') || undefined
                            }
                            descricaoReferencia={`NFS-e Nº ${notaCobrancaModal.numero} — ${(notaCobrancaModal.discriminacao || '').slice(0, 100)}`}
                            brcodePix={resultadoCobrancaNota.brcode}
                            txidPix={resultadoCobrancaNota.txid}
                            especieDoc="DS"
                          />
                        </div>
                      )}

                      <div className="no-print form-actions" style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ background: '#047857', borderColor: '#047857', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                            disabled={enviandoEmailNfse}
                            onClick={() => enviarBoletoNfsePorEmail(notaCobrancaModal, resultadoCobrancaNota, boletoLocal?.linhaDigitavel)}
                          >
                            ✉️ {enviandoEmailNfse ? 'Enviando E-mail...' : 'Enviar por E-mail ao Cliente'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              redirectToWhatsAppShare({
                                phone: (notaCobrancaModal as any).tomadorTelefone || '',
                                name: notaCobrancaModal.tomadorRazaoSocial,
                                text: `Olá, ${notaCobrancaModal.tomadorRazaoSocial}! Segue o boleto/cobrança referente à NFS-e Nº ${notaCobrancaModal.numero} no valor de ${fmt.currency(
                                  Number(resultadoCobrancaNota.valor)
                                )} (Vencimento: ${fmt.date(vencimentoCobrancaNota)}).\n\nLinha Digitável do Boleto:\n${boletoLocal?.linhaDigitavel || ''}\n\nCódigo Pix Copia e Cola:\n${resultadoCobrancaNota.brcode}`,
                              })
                            }
                            className="btn btn-secondary btn-sm"
                          >
                            Enviar no WhatsApp
                          </button>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button className="btn btn-secondary" onClick={() => setResultadoCobrancaNota(null)}>
                            Reemitir / Alterar Modalidade
                          </button>
                          <button className="btn btn-primary" onClick={() => setNotaCobrancaModal(null)}>
                            Concluir
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
