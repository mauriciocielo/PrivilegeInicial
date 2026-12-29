'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './ConsorcioPainel.module.css';
import ConsorcioRelacionamento from './ConsorcioRelacionamento';
import ConsorcioEquipe from './ConsorcioEquipe';
import type { PerfilEquipe } from '../lib/consorcio-equipe';
import { ConectarConsorcio, ConsorcioRascunho } from './ConsorcioRascunho';
import { CalendarioConsorcio, ConferirEnvio, EvolucaoConsorcio, HistoricoCliente } from './ConsorcioVisoes';
import { agendaMensal, destinoAviso, diaSP, mesRelativo, semBaixaVencido } from '../lib/consorcio-painel';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Calendar,
  CalendarCheck2,
  Cake,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Landmark,
  LogOut,
  Maximize2,
  Megaphone,
  Paperclip,
  MessageSquare,
  Minimize2,
  Phone,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  ShieldCheck,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  Video,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import WhatsAppIcon from './WhatsAppIcon';
import { confirmAsync } from './ConfirmProvider';
import {
  MENSAGEM_PADRAO_BOLETO_CONSORCIO,
  normalizarTextoConsorcio,
  detectarCotasFaltantesNoLote,
  destinosResultadoAssembleia,
  type AdministradoraConsorcioItem,
  textoLembreteManual,
  type BoletoConsorcioItem,
  type ClienteConsorcioItem,
  type ConfigConsorcioItem,
  type CotaConsorcioItem,
  type ResumoConsorcio,
  type ResumoVendedorEquipe,
  type ReuniaoLeadConsorcioItem,
  type StatusCotaConsorcio,
  type StatusReuniaoLeadConsorcio,
  type TipoBemConsorcio,
  type VendedorConsorcioItem,
} from '../lib/consorcio-utils';
import {
  CATEGORIAS_CONHECIMENTO_ZOE,
  PLAYBOOK_INICIAL_ZOE,
  type CategoriaConhecimentoZoe,
  type ConhecimentoZoeItem,
  type OfertaConsorcioItem,
  type TipoOfertaConsorcio,
} from '../lib/consorcio-inteligencia';
import {
  calcularRadarOportunidadesConsorcio,
  montarMensagemSimulacaoWhatsApp,
  simularConsorcioVsFinanciamento,
} from '../lib/consorcio-simulador';
import { abrirImpressaoPropostaConsorcioPdf } from '../lib/consorcio-proposta-pdf';
import {
  calcularComissoesCarteiraConsorcio,
  creditosParaCompletar,
  gerarCsvModeloCarteiraConsorcio,
  parsearPlanilhaCarteiraConsorcio,
  linhasDaMatrizPlanilha,
  sugerirGrupoWhatsappCliente,
  type LinhaImportacaoCarteira,
} from '../lib/consorcio-carteira-pro';
import { parseValorBR } from '../lib/valor-br';
import { store } from '../lib/store';
import { ehUsuarioTelaConsorcio } from '../lib/rotas-modulos';

const WhatsAppPlataformaConsorcio = dynamic(() => import('../app/consultor/whatsapp/page'), {
  ssr: false,
  loading: () => (
    <div className="cli-card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
      Carregando Central de WhatsApp...
    </div>
  ),
});

const NfsePainelConsorcio = dynamic(() => import('./NfseUnificado'), {
  ssr: false,
  loading: () => (
    <div className="cli-card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
      Carregando Emissão de NFS-e...
    </div>
  ),
});

interface GrupoWhatsAppItem {
  jid: string;
  nome: string;
  participantes: number;
}

interface ItemPreviewBoleto {
  tempId: string;
  arquivoNome: string;
  dataUrl: string;
  pagadorExtraido: string;
  cpfCnpjExtraido: string;
  valor: number;
  vencimento: string;
  linhaDigitavel: string;
  pixCopiaCola: string;
  clienteId: string;
  clienteNome: string;
  cotaId: string;
  cotaApelido?: string;
  grupo: string;
  cota: string;
  destinoJid: string;
  destinoNome: string;
  confianca: 'alta' | 'media' | 'nenhuma';
  motivoMatch: string;
  mensagemSugerida: string;
  selecionado: boolean;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

/** Exemplo usado só na prévia da legenda (nada disso é enviado). */
const EXEMPLO_VARIAVEIS_LEGENDA: Record<string, string> = {
  '{nome}': 'Maria',
  '{cota_contemplada}': '762',
  '{cota}': '435',
  '{grupo}': '1673',
};

/** Mostra a legenda como o WhatsApp exibe: *negrito*, _itálico_, ~riscado~ e ```monoespaçado```. */
function previaFormatacaoWhatsApp(texto: string): React.ReactNode {
  const comExemplo = Object.entries(EXEMPLO_VARIAVEIS_LEGENDA).reduce((t, [k, v]) => t.split(k).join(v), texto);
  const padrao = /(```[^`]+```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
  return comExemplo.split('\n').map((linha, i) => (
    <div key={i} style={{ minHeight: '1.35em' }}>
      {linha.split(padrao).map((parte, j) => {
        if (/^```[^`]+```$/.test(parte)) return <code key={j} style={{ fontFamily: 'monospace' }}>{parte.slice(3, -3)}</code>;
        if (/^\*[^*\n]+\*$/.test(parte)) return <strong key={j}>{parte.slice(1, -1)}</strong>;
        if (/^_[^_\n]+_$/.test(parte)) return <em key={j}>{parte.slice(1, -1)}</em>;
        if (/^~[^~\n]+~$/.test(parte)) return <s key={j}>{parte.slice(1, -1)}</s>;
        return <span key={j}>{parte}</span>;
      })}
    </div>
  ));
}

function iniciaisNome(nome: string): string {
  const parts = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

const TIPO_BEM_LABEL: Record<TipoBemConsorcio, string> = {
  imovel: 'Imóvel',
  veiculo: 'Veículo',
  pesados: 'Pesados / Frota',
  agro: 'Agro / Máquinas',
  servicos: 'Serviços',
  outro: 'Outro',
};

type FiltroTipo = TipoBemConsorcio | '';
function FiltroConsorcio({ valor, alterar }: { valor: FiltroTipo; alterar: (tipo: FiltroTipo) => void }) {
  return <label className="cli-field-label" style={{ display: 'grid', gap: 4, minWidth: 170 }}>
    Tipo de consórcio
    <select className="form-control" value={valor} onChange={e => alterar(e.target.value as FiltroTipo)}>
      <option value="">Todos os tipos</option>
      {Object.entries(TIPO_BEM_LABEL).map(([id, nome]) =>
        <option key={id} value={id}>{id === 'veiculo' ? 'Automóvel / Veículo' : nome}</option>)}
    </select>
  </label>;
}

const STATUS_COTA_META: Record<
  StatusCotaConsorcio,
  { label: string; bg: string; color: string; border: string }
> = {
  ativa: { label: 'Ativa', bg: 'var(--blue-bg)', color: 'var(--blue)', border: 'rgba(29, 78, 216, 0.22)' },
  contemplada: { label: 'Contemplada', bg: 'var(--green-bg)', color: 'var(--green)', border: 'var(--green-border)' },
  lance_ofertado: { label: 'Lance Ofertado', bg: 'var(--gold-glow)', color: 'var(--yellow)', border: 'rgba(168, 137, 72, 0.35)' },
  atrasada: { label: 'Em Atraso', bg: 'var(--red-bg)', color: 'var(--red)', border: 'var(--red-border)' },
  quitada: { label: 'Quitada', bg: 'var(--bg-secondary)', color: 'var(--text-secondary)', border: 'var(--border)' },
  cancelada: { label: 'Cancelada', bg: 'var(--bg-secondary)', color: 'var(--text-muted)', border: 'var(--border)' },
};

function lerArquivoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export default function ConsorcioPainel() {
  const router = useRouter();
  const [usuarioSomenteConsorcio, setUsuarioSomenteConsorcio] = useState(false);
  const [telaDedicada, setTelaDedicada] = useState(false);

  useEffect(() => {
    const u = store.getCurrentUser();
    setUsuarioSomenteConsorcio(ehUsuarioTelaConsorcio(u?.allowedRoutes));
    if (typeof window !== 'undefined') {
      setTelaDedicada(localStorage.getItem('cf_consorcio_tela_dedicada') === '1');
    }
  }, []);

  const alternarTelaDedicada = () => {
    const proximo = !telaDedicada;
    setTelaDedicada(proximo);
    if (typeof window !== 'undefined') {
      localStorage.setItem('cf_consorcio_tela_dedicada', proximo ? '1' : '0');
      window.dispatchEvent(new CustomEvent('cfConsorcioTelaDedicadaChange', { detail: proximo }));
    }
  };

  const sairConta = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    store.setCurrentUser(null);
    router.push('/login');
  };

  const [perfil, setPerfil] = useState<PerfilEquipe | 'titular' | null>(null);
  const gerenciaEquipe = perfil === 'titular' || perfil === 'administrador';
  const financeiro = gerenciaEquipe || perfil === 'financeiro';
  const [aba, setAba] = useState<'boletos' | 'carteira' | 'relacionamento' | 'assembleia' | 'comunicados' | 'simulador' | 'agenda' | 'assistente' | 'whatsapp' | 'nfse'>('boletos');
  const rascunhoAniversario = useRef<{chatId: string; texto: string} | null>(null);
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && active && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
    }
  }, [aba]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarteira, setErroCarteira] = useState('');
  const leituraCarteira = useRef(0);
  const [salvando, setSalvando] = useState(false);

  const [config, setConfig] = useState<ConfigConsorcioItem>({
    nomeAssessoria: '',
    consultorNome: '',
    razaoSocialConsultor: '',
    consorciadoraNome: 'Ademicon',
    papelUsuario: 'vendedor',
    gestorUserId: '',
    gestorNome: '',
    administradoras: '',
    telefoneAssessor: '',
    nomeAssistente: 'Zoe',
    horarioAtendimento: 'Seg a Sex, 08:00 às 18:00',
    telefonesEquipe: '',
    mensagemPadraoBoleto: MENSAGEM_PADRAO_BOLETO_CONSORCIO,
    responderGruposAuto: false,
    responderPrivadoAuto: false,
    zoeAgendarMeetAuto: false,
    resumoMatinalAtivo: false,
    avisoAssembleiaAuto: false,
    diasAntesAssembleia: 3,
    avisoVencimentoAuto: false,
    corPrimaria: '',
    corSecundaria: '',
    modoAusente: false,
    mensagemAusencia:
      'Olá! No momento o consultor está em reunião ou fora do horário de atendimento, mas já posso tirar suas dúvidas de consórcio, simular valores ou agendar um horário no Google Meet com ele!',
    mensagemIaIndisponivel:
      'Olá! Recebi sua mensagem. No momento estou com uma instabilidade temporária no atendimento automático, mas já avisei o consultor para te responder por aqui!',
  });
  const [disparandoRotina, setDisparandoRotina] = useState<'matinal' | 'assembleia' | 'resultado_img' | null>(null);
  const [resAssImgUrl, setResAssImgUrl] = useState('');
  const [tipoAssembleia, setTipoAssembleia] = useState<FiltroTipo>('');
  const [tipoAviso, setTipoAviso] = useState<FiltroTipo>('');
  const [tipoCom, setTipoCom] = useState<FiltroTipo>('');
  const consultaCom = useRef(0);
  const [resAssGrupo, setResAssGrupo] = useState('');
  const [resAssCotaContemplada, setResAssCotaContemplada] = useState('');
  const [resAssSemLegenda, setResAssSemLegenda] = useState(false);
  const [resAssLegenda, setResAssLegenda] = useState(
    '📊 *Resultado da Assembleia*\nConfira os números contemplados! Qualquer dúvida sobre lance para a próxima assembleia, é só chamar por aqui.'
  );
  // Comunicados nos grupos dos clientes
  const [comTexto, setComTexto] = useState('');
  const [comAnexo, setComAnexo] = useState('');
  const [comAnexoNome, setComAnexoNome] = useState('');
  const [comModo, setComModo] = useState<'todos' | 'escolher'>('todos');
  const [comSelecionados, setComSelecionados] = useState<string[]>([]);
  const [comBusca, setComBusca] = useState('');
  const [comDestinos, setComDestinos] = useState<
    Array<{ jid: string; nomeCliente: string; nomeGrupo: string; cotas: string[]; grupos: string[] }>
  >([]);
  const [comHistorico, setComHistorico] = useState<
    Array<{ id: string; texto: string; anexoNome: string; anexoTipo: string; total: number; enviados: number; erros: number; status: string; tipo?: string; espera?: string; criadoEm: string }>
  >([]);
  const [comEnviando, setComEnviando] = useState(false);
  const [revisao, setRevisao] = useState<React.ComponentProps<typeof ConferirEnvio> | null>(null);
  function revisar(titulo: string, itens: React.ComponentProps<typeof ConferirEnvio>['itens'], enviar: () => Promise<void>) {
    const fechar = () => setRevisao(null);
    setRevisao({ titulo, itens, fechar, confirmar: () => {
      fechar();
      void enviar().catch(() => toast.error('Não foi possível iniciar o envio. Confira o histórico antes de tentar novamente.'));
    } });
  }
  const comunicadoRef = useRef<HTMLTextAreaElement | null>(null);

  // Editor de texto (legenda da assembleia ou comunicado): o alvo diz qual caixa recebe a edição
  type AlvoEditor = 'legenda' | 'comunicado';
  const editorDoAlvo = (alvo: AlvoEditor) =>
    alvo === 'comunicado'
      ? { el: comunicadoRef.current, valor: comTexto, set: setComTexto }
      : { el: legendaAssembleiaRef.current, valor: resAssLegenda, set: setResAssLegenda };

  // Variável ({nome}, {cota}...) entra onde está o cursor, não só no fim do texto
  const legendaAssembleiaRef = useRef<HTMLTextAreaElement | null>(null);
  const inserirVariavelLegenda = (tag: string, alvo: AlvoEditor = 'legenda') => {
    const { el, valor, set: setValor } = editorDoAlvo(alvo);
    const atual = el ? el.value : valor;
    const ini = el && typeof el.selectionStart === 'number' ? el.selectionStart : atual.length;
    const fim = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : ini;
    const novo = atual.slice(0, ini) + tag + atual.slice(fim);
    setValor(novo);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = ini + tag.length;
      el.setSelectionRange(pos, pos);
    });
  };
  // Negrito/itálico/riscado do WhatsApp em volta do trecho selecionado (ou do cursor)
  const formatarLegenda = (marca: string, fim: string = marca, alvo: AlvoEditor = 'legenda') => {
    const { el, valor, set: setValor } = editorDoAlvo(alvo);
    const atual = el ? el.value : valor;
    const ini = el && typeof el.selectionStart === 'number' ? el.selectionStart : atual.length;
    const fimSel = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : ini;
    let sel = atual.slice(ini, fimSel);
    // Espaço no fim da seleção fica fora da marca (o WhatsApp não formata "*texto *")
    const espacoFinal = sel.match(/\s+$/)?.[0] || '';
    sel = sel.slice(0, sel.length - espacoFinal.length);
    const novo = atual.slice(0, ini) + marca + sel + fim + espacoFinal + atual.slice(fimSel);
    setValor(novo);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      if (sel) el.setSelectionRange(ini + marca.length, ini + marca.length + sel.length);
      else el.setSelectionRange(ini + marca.length, ini + marca.length);
    });
  };
  const listaLegenda = (alvo: AlvoEditor = 'legenda') => {
    const { el, valor, set: setValor } = editorDoAlvo(alvo);
    const atual = el ? el.value : valor;
    const ini = el && typeof el.selectionStart === 'number' ? el.selectionStart : atual.length;
    const fimSel = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : ini;
    const inicioLinha = atual.lastIndexOf('\n', ini - 1) + 1;
    const bloco = atual.slice(inicioLinha, fimSel);
    const comMarcador = bloco
      .split('\n')
      .map((l) => (l.trim() && !/^\s*•\s/.test(l) ? `• ${l}` : l || '• '))
      .join('\n');
    setValor(atual.slice(0, inicioLinha) + comMarcador + atual.slice(fimSel));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = inicioLinha + comMarcador.length;
      el.setSelectionRange(pos, pos);
    });
  };
  const [vendedores, setVendedores] = useState<VendedorConsorcioItem[]>([]);
  const [administradoras, setAdministradoras] = useState<AdministradoraConsorcioItem[]>([]);
  const [equipeResumo, setEquipeResumo] = useState<ResumoVendedorEquipe[]>([]);
  const [consultoresDisponiveis, setConsultoresDisponiveis] = useState<
    Array<{
      userId: string;
      nome: string;
      email: string;
      consorciadoraNome: string;
      vinculadoAMim: boolean;
    }>
  >([]);
  const [mostrarModalEquipeGestor, setMostrarModalEquipeGestor] = useState(false);
  const [equipeGestorSel, setEquipeGestorSel] = useState<string[]>([]);
  const [salvandoEquipeGestor, setSalvandoEquipeGestor] = useState(false);
  const [filtroGestorVendedorId, setFiltroGestorVendedorId] = useState('');
  const [clientes, setClientes] = useState<ClienteConsorcioItem[]>([]);
  const [cotas, setCotas] = useState<CotaConsorcioItem[]>([]);
  const [lembrando, setLembrando] = useState('');
  const [lembrados, setLembrados] = useState<string[]>([]);
  async function lembrarVencimento(b: BoletoConsorcioItem) {
    const texto = textoLembreteManual(b.vencimento, b.valor);
    if (!texto || lembrando || !(await confirmAsync('Grupo: ' + (b.destinoNome || b.destinoJid) + '\n\n' + texto, { title: 'Enviar lembrete pelo WhatsApp?', confirmText: 'Enviar lembrete' }))) return;
    setLembrando(b.id);
    try {
      const res = await fetch('/api/consorcio/boletos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'lembrar_vencimento', id: b.id, jid: b.destinoJid, vencimento: b.vencimento, valor: b.valor }),
      });
      const d = await res.json();
      if (!d.ok) return toast.error(d.erro || 'Não foi possível confirmar o envio.');
      setLembrados(ids => [...ids, b.id]);
      toast.success(d.fila ? 'Lembrete na fila do WhatsApp.' : 'Lembrete enviado pelo WhatsApp.');
    } catch {
      toast.error('Envio não confirmado. Confira a conversa antes de tentar novamente.');
    } finally {
      setLembrando('');
    }
  }

  const [boletos, setBoletos] = useState<BoletoConsorcioItem[]>([]);
  const [buscaHistorico, setBuscaHistorico] = useState('');
  const [statusHistorico, setStatusHistorico] = useState('');
  const historicoRef = useRef<HTMLElement>(null);
  const hojePainel = diaSP();
  const vencidos = useMemo(() => new Set(boletos.filter(b => semBaixaVencido(b, hojePainel)).map(b => b.id)), [boletos, hojePainel]);
  function abrirPendencia(status: string) {
    setBuscaHistorico('');
    setStatusHistorico(status);
    historicoRef.current?.focus();
    historicoRef.current?.scrollIntoView({ block: 'start' });
  }
  const historicoVisivel = useMemo(() => {
    const normalizar = (valor: string) => valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const termo = normalizar(buscaHistorico.trim());
    return boletos.filter(b => {
      if (statusHistorico === 'vencido' ? !vencidos.has(b.id) : statusHistorico && b.statusEnvio !== statusHistorico) return false;
      return !termo || normalizar([b.clienteNome, b.pagadorExtraido, b.arquivoNome, b.destinoNome].join(' ')).includes(termo);
    });
  }, [boletos, buscaHistorico, statusHistorico, vencidos]);
  const [reunioes, setReunioes] = useState<ReuniaoLeadConsorcioItem[]>([]);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleEventos, setGoogleEventos] = useState<
    Array<{ id: string; titulo: string; dataHoraIso: string; diaInteiro: boolean; local?: string }>
  >([]);
  const [conectandoGoogle, setConectandoGoogle] = useState(false);
  const [estiloConsultor, setEstiloConsultor] = useState<{
    ativo: boolean;
    mensagensAnalisadas: number;
    atualizadoEm: string;
    resumoEstilo: string;
    jeitoComercial: string;
    saudacoes: string[];
    expressoesTipicas: string[];
    usoEmojis: string;
  }>({
    ativo: true,
    mensagensAnalisadas: 0,
    atualizadoEm: '',
    resumoEstilo: '',
    jeitoComercial: '',
    saudacoes: [],
    expressoesTipicas: [],
    usoEmojis: '',
  });
  const [estiloTextoExtra, setEstiloTextoExtra] = useState('');
  const [aprendendoEstilo, setAprendendoEstilo] = useState(false);
  const [rascunhosCopiloto, setRascunhosCopiloto] = useState<
    Array<{
      id: string;
      remoteJid: string;
      leadNome: string;
      mensagemCliente: string;
      rascunhoIa: string;
      createdAt: string;
    }>
  >([]);
  const [rascunhoEdits, setRascunhoEdits] = useState<Record<string, string>>({});
  const [enviandoRascunhoId, setEnviandoRascunhoId] = useState<string | null>(null);
  const [memoriasContatos, setMemoriasContatos] = useState<
    Array<{
      remoteJid: string;
      nomePreferido: string;
      objetivo: string;
      preferenciaEstrategia: string;
      valorInteresse: number;
      resumoContexto: string;
      updatedAt: string;
    }>
  >([]);
  const [memoriaEditando, setMemoriaEditando] = useState<{
    remoteJid: string;
    nomePreferido: string;
    objetivo: string;
    preferenciaEstrategia: string;
    valorInteresse: string;
  } | null>(null);

  // Form Nova Reunião com Lead (Google Meet)
  const [mostrarFormReuniao, setMostrarFormReuniao] = useState(false);
  const [reunClienteId, setReunClienteId] = useState('');
  const [reunLeadNome, setReunLeadNome] = useState('');
  const [reunLeadTel, setReunLeadTel] = useState('');
  const [reunLeadEmail, setReunLeadEmail] = useState('');
  const [reunTitulo, setReunTitulo] = useState('');
  const [reunTipoBem, setReunTipoBem] = useState<TipoBemConsorcio>('imovel');
  const [reunValorCarta, setReunValorCarta] = useState('');
  const [reunDataHora, setReunDataHora] = useState('');
  const [reunDuracao, setReunDuracao] = useState('45');
  const [reunObs, setReunObs] = useState('');
  const [reunGerarMeet, setReunGerarMeet] = useState(true);
  const [reunEnviarWpp, setReunEnviarWpp] = useState(false);
  const [resumo, setResumo] = useState<ResumoConsorcio>({
    totalClientes: 0,
    totalCotasAtivas: 0,
    totalContempladas: 0,
    carteiraTotalCartas: 0,
    carteiraParcelasMensal: 0,
    boletosEnviadosMes: 0,
    boletosPendentes: 0,
    clientesSemGrupo: 0,
    proximasAssembleias: 0,
  });

  // WhatsApp & Grupos do Assessor
  const [waStatus, setWaStatus] = useState<'conectado' | 'qrcode' | 'conectando' | 'desconectado'>('desconectado');
  const [waPhone, setWaPhone] = useState('');
  const [waProfile, setWaProfile] = useState('');
  const waRevisao = useRef(0);
  const waAguardarAte = useRef(0);
  const [waErro, setWaErro] = useState('');
  const [waQr, setWaQr] = useState('');
  const [waCarregando, setWaCarregando] = useState(false);
  const [gruposWa, setGruposWa] = useState<GrupoWhatsAppItem[]>([]);
  const [carregandoGrupos, setCarregandoGrupos] = useState(false);

  // Importação & Disparo em Lote de Boletos
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragAtivo, setDragAtivo] = useState(false);
  const [analisandoLote, setAnalisandoLote] = useState(false);
  const [disparandoLote, setDisparandoLote] = useState(false);
  const [previewBoletos, setPreviewBoletos] = useState<ItemPreviewBoleto[]>([]);
  const [guardados, setGuardados] = useState<string[]>([]);
  const [erroConferencia, setErroConferencia] = useState(false);
  const pendentesConferencia = guardados.filter(id => !previewBoletos.some(b => b.tempId === id));
  const consultarConferencia = useCallback(async (retirar: string[] = []) => {
    try {
      const res = await fetch('/api/consorcio/boletos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: retirar.length ? 'retirar_conferencia' : 'listar_conferencia', codigos: retirar }),
      });
      const dados = await res.json();
      if (!res.ok || !Array.isArray(dados.codigos)) throw new Error();
      setGuardados(dados.codigos);
      setErroConferencia(false);
      return true;
    } catch {
      setErroConferencia(true);
      return false;
    }
  }, []);
  useEffect(() => { void consultarConferencia(); }, [consultarConferencia]);

  async function removerPrevia(itens: ItemPreviewBoleto[]) {
    if (!await confirmAsync('Remover os PDFs selecionados da conferência salva? O histórico de envios será preservado.', { confirmText: 'Remover' })) return;
    const ids = new Set(itens.map(i => i.tempId));
    if (await consultarConferencia([...ids])) setPreviewBoletos(prev => prev.filter(i => !ids.has(i.tempId)));
  }

  // Carteira & Cotas (Master-Detail)
  const [buscaCliente, setBuscaCliente] = useState('');
  const [vendedorCarteira, setVendedorCarteira] = useState('');
  const [filtroCarteira, setFiltroCarteira] = useState<'todos' | 'sem_grupo' | 'contemplados'>('todos');
  const [clienteSelId, setClienteSelId] = useState('');
  const [mostrarFormCliente, setMostrarFormCliente] = useState(false);
  const [editClienteId, setEditClienteId] = useState('');
  const [cliNome, setCliNome] = useState('');
  const [cliAniversario, setCliAniversario] = useState('');
  const [cliCpf, setCliCpf] = useState('');
  const [cliTel, setCliTel] = useState('');
  const [cliEmail, setCliEmail] = useState('');
  const [cliVendedorId, setCliVendedorId] = useState('');
  const [cliGrupoJid, setCliGrupoJid] = useState('');
  const [cliObs, setCliObs] = useState('');

  // Form Nova Cota
  const [mostrarFormCota, setMostrarFormCota] = useState(false);
  const [cotaVendedorId, setCotaVendedorId] = useState('');
  const [cotaAdminId, setCotaAdminId] = useState('');
  const [cotaAdmin, setCotaAdmin] = useState('');

  // Forms Vendedores & Consorciadoras
  const [vendNome, setVendNome] = useState('');
  const [vendTel, setVendTel] = useState('');
  const [vendEmail, setVendEmail] = useState('');
  const [vendComissao, setVendComissao] = useState('');
  const [admNome, setAdmNome] = useState('');
  const [admCnpj, setAdmCnpj] = useState('');
  const [admContato, setAdmContato] = useState('');
  const [admDiaAss, setAdmDiaAss] = useState('15');
  const [cotaTipoBem, setCotaTipoBem] = useState<TipoBemConsorcio>('imovel');
  const [cotaGrupo, setCotaGrupo] = useState('');
  const [cotaNumero, setCotaNumero] = useState('');
  const [cotaValorCarta, setCotaValorCarta] = useState('');
  const [cotaValorParcela, setCotaValorParcela] = useState('');
  const [cotaDiaVenc, setCotaDiaVenc] = useState('10');
  const [cotaDiaAss, setCotaDiaAss] = useState('15');
  const [cotaPagas, setCotaPagas] = useState('0');
  const [cotaPrazo, setCotaPrazo] = useState('180');
  const [cotaStatus, setCotaStatus] = useState<StatusCotaConsorcio>('ativa');
  const [editCotaId, setEditCotaId] = useState('');
  const [cotaApelido, setCotaApelido] = useState('');
  const [cotaGrupoJid, setCotaGrupoJid] = useState('');
  const [cotaComissaoPct, setCotaComissaoPct] = useState('1,5');
  const [cotaComissaoParcelas, setCotaComissaoParcelas] = useState('13');

  // Sub-aba da Carteira + Importador de Planilha Excel/CSV
  const [subAbaCarteira, setSubAbaCarteira] = useState<'carteira' | 'comissoes'>('carteira');
  const [planilhaPreview, setPlanilhaPreview] = useState<LinhaImportacaoCarteira[]>([]);
  const creditos = useMemo(() => planilhaPreview.length ? creditosParaCompletar(planilhaPreview, cotas, clientes) : [], [planilhaPreview, cotas, clientes]);
  const semCredito = cotas.filter(c => !['cancelada','quitada'].includes(c.status) && !c.valorCarta).length;
  const [previewPlanilhaLimite, setPreviewPlanilhaLimite] = useState(25);
  const [ocultarPrimeirosPassos, setOcultarPrimeirosPassos] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem('consorcio_primeiros_passos_oculto') === '1') setOcultarPrimeirosPassos(true);
    } catch {}
  }, []);
  const [importandoPlanilha, setImportandoPlanilha] = useState(false);
  const planilhaInputRef = useRef<HTMLInputElement | null>(null);

  // Assistente Virtual IA (Zoe — Treinamento + Cartas & Promoções + Simulador)
  const [subAbaZoe, setSubAbaZoe] = useState<'ensinar' | 'ofertas' | 'conversar'>('ensinar');
  const [subAbaWa, setSubAbaWa] = useState<'central' | 'assembleia' | 'regras'>('central');
  const [conhecimentosZoe, setConhecimentosZoe] = useState<ConhecimentoZoeItem[]>([]);
  const [ofertas, setOfertas] = useState<OfertaConsorcioItem[]>([]);
  const [ofertaFiltro, setOfertaFiltro] = useState<'todas' | 'carta' | 'promocao'>('todas');
  const [ofertaEditId, setOfertaEditId] = useState('');
  const [ofertaTipo, setOfertaTipo] = useState<TipoOfertaConsorcio>('carta');
  const [ofertaSeg, setOfertaSeg] = useState('imovel');
  const [ofertaAdmin, setOfertaAdmin] = useState('Ademicon');
  const [ofertaTitulo, setOfertaTitulo] = useState('');
  const [ofertaValor, setOfertaValor] = useState('');
  const [ofertaPrazo, setOfertaPrazo] = useState('');
  const [ofertaParcela, setOfertaParcela] = useState('');
  const [ofertaMeiaParcela, setOfertaMeiaParcela] = useState('');
  const [ofertaTaxa, setOfertaTaxa] = useState('');
  const [ofertaObs, setOfertaObs] = useState('');
  const [ofertaImagemUrl, setOfertaImagemUrl] = useState('');
  const [zoeCat, setZoeCat] = useState<CategoriaConhecimentoZoe>('consorciadora');
  const [zoeTitulo, setZoeTitulo] = useState('');
  const [zoeConteudo, setZoeConteudo] = useState('');
  const [zoePdfDataUrl, setZoePdfDataUrl] = useState('');
  const [zoePdfNome, setZoePdfNome] = useState('');
  const [carregandoPlaybook, setCarregandoPlaybook] = useState(false);

  const [iaCadastroTxt, setIaCadastroTxt] = useState('');
  const [iaCadastroLoading, setIaCadastroLoading] = useState(false);
  const [iaModo, setIaModo] = useState<'duvida' | 'mensagem' | 'simular_lead'>('simular_lead');
  const [iaPergunta, setIaPergunta] = useState('');
  const [iaCarregando, setIaCarregando] = useState(false);
  const [iaHistorico, setIaHistorico] = useState<Array<{ modo: string; pergunta: string; resposta: string }>>([]);

  // Estúdio de Simulação Patrimonial (Consórcio × Financiamento)
  const [simLeadNome, setSimLeadNome] = useState('');
  const [simTipoBem, setSimTipoBem] = useState<TipoBemConsorcio>('imovel');
  const [simValorCarta, setSimValorCarta] = useState('400.000,00');
  const [simPrazo, setSimPrazo] = useState('180');
  const [simTaxaAdm, setSimTaxaAdm] = useState('18');
  const [simFundoRes, setSimFundoRes] = useState('2');
  const [simLanceEmbutidoPct, setSimLanceEmbutidoPct] = useState('25');
  const [simLanceProprio, setSimLanceProprio] = useState('40.000,00');
  const [simLanceFgts, setSimLanceFgts] = useState('0');
  const [simTaxaFinAnual, setSimTaxaFinAnual] = useState('11,49');

  const carregar = useCallback(async (vendIdOverride?: string) => {
    const leitura = ++leituraCarteira.current;
    setCarregando(true);
    setErroCarteira('');
    try {
      const alvoVend = vendIdOverride !== undefined ? vendIdOverride : filtroGestorVendedorId;
      const parametros = new URLSearchParams({ leitura: crypto.randomUUID() });
      if (alvoVend) parametros.set('vendedorUserId', alvoVend);
      const res = await fetch('/api/consorcio?' + parametros, { cache: 'no-store' });
      const d = await res.json().catch(() => ({}));
      if (leitura !== leituraCarteira.current) return;
      if (!res.ok || !Array.isArray(d.clientes) || !Array.isArray(d.cotas) || !Array.isArray(d.boletos)) {
        if (res.status === 401 || res.status === 403) setPerfil(null);
        setErroCarteira(res.status === 403 ? 'Acesso indisponível. Verifique seu perfil com o titular da carteira.' :
          res.status === 401 ? 'Sessão expirada. Entre novamente para consultar a carteira.' :
          'O servidor não retornou a carteira completa. Tente novamente antes de importar qualquer arquivo.');
        return;
      }
      setPerfil(d.perfil ?? null);
      if (d.perfil === 'relacionamento') {
        setSubAbaCarteira('carteira');
        setAba(anterior => anterior === 'nfse' ? 'carteira' : anterior);
      }
      if (d.config) {
        setConfig({ ...d.config, responderPrivadoAuto: false, responderGruposAuto: false,
          zoeAgendarMeetAuto: false, avisoVencimentoAuto: false, resumoMatinalAtivo: false, avisoAssembleiaAuto: false });
        if (d.config.consorciadoraNome) {
          setCotaAdmin((prev) => prev || d.config.consorciadoraNome);
        }
      }
      setVendedores(Array.isArray(d.vendedores) ? d.vendedores : []);
      setAdministradoras(Array.isArray(d.administradoras) ? d.administradoras : []);
      setEquipeResumo(Array.isArray(d.equipeResumo) ? d.equipeResumo : []);
      const listaDisp = Array.isArray(d.consultoresDisponiveis) ? d.consultoresDisponiveis : [];
      setConsultoresDisponiveis(listaDisp);
      setEquipeGestorSel(listaDisp.filter((u: any) => u.vinculadoAMim).map((u: any) => u.userId));
      const listaCli: ClienteConsorcioItem[] = Array.isArray(d.clientes) ? d.clientes : [];
      setClientes(listaCli);
      setCotas(Array.isArray(d.cotas) ? d.cotas : []);
      setBoletos(Array.isArray(d.boletos) ? d.boletos : []);
      setReunioes(Array.isArray(d.reunioes) ? d.reunioes : []);
      setConhecimentosZoe(Array.isArray(d.conhecimentosZoe) ? d.conhecimentosZoe : []);
      setOfertas(Array.isArray(d.ofertas) ? d.ofertas : []);
      setGoogleConnected(Boolean(d.googleConnected));
      setGoogleEventos(Array.isArray(d.googleEventos) ? d.googleEventos : []);
      setRascunhosCopiloto(Array.isArray(d.rascunhosCopiloto) ? d.rascunhosCopiloto : []);
      setMemoriasContatos(Array.isArray(d.memoriasContatos) ? d.memoriasContatos : []);
      if (d.estiloConsultor) {
        setEstiloConsultor({
          ativo: d.estiloConsultor.ativo !== false,
          mensagensAnalisadas: Number(d.estiloConsultor.mensagensAnalisadas || 0),
          atualizadoEm: String(d.estiloConsultor.atualizadoEm || ''),
          resumoEstilo: String(d.estiloConsultor.resumoEstilo || ''),
          jeitoComercial: String(d.estiloConsultor.jeitoComercial || ''),
          saudacoes: Array.isArray(d.estiloConsultor.saudacoes) ? d.estiloConsultor.saudacoes : [],
          expressoesTipicas: Array.isArray(d.estiloConsultor.expressoesTipicas) ? d.estiloConsultor.expressoesTipicas : [],
          usoEmojis: String(d.estiloConsultor.usoEmojis || ''),
        });
      }
      if (d.resumo) setResumo(d.resumo);
      setClienteSelId((prev) => (prev && listaCli.some((c) => c.id === prev) ? prev : listaCli[0]?.id || ''));
    } catch {
      if (leitura === leituraCarteira.current) setErroCarteira('Não foi possível consultar a carteira. Verifique a conexão e tente novamente.');
    } finally {
      if (leitura === leituraCarteira.current) setCarregando(false);
    }
  }, [filtroGestorVendedorId]);

  useEffect(() => {
    if (!perfil || perfil === 'titular') return;
    const cancelamento = new AbortController();
    let consultando = false;
    const verificar = async () => {
      if (consultando || document.hidden) return;
      consultando = true;
      try {
        const r = await fetch('/api/consorcio?somentePerfil=1', { cache: 'no-store', signal: cancelamento.signal });
        if (r.status === 401 || r.status === 403) {
          leituraCarteira.current++;
          setPerfil(null);
          setErroCarteira('Acesso indisponível. Verifique seu perfil com o titular da carteira.');
        } else if (r.ok && (await r.json()).perfil !== perfil) {
          setPerfil(null);
          await carregar();
        }
      } catch {
        // A próxima consulta verifica novamente. A API valida o vínculo em cada operação.
      } finally {
        consultando = false;
      }
    };
    const timer = window.setInterval(verificar, 30000);
    document.addEventListener('visibilitychange', verificar);
    return () => {
      cancelamento.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', verificar);
    };
  }, [perfil, carregar]);

  const atualizarWhatsApp = useCallback((d: {
    status?: string; connected?: boolean; connecting?: boolean; qr_code?: string; qr?: string; qrCode?: string;
    phone_number?: string; phone?: string; profile_name?: string; name?: string;
  }) => {
    const qr = d.qr_code || d.qr || d.qrCode;
    setWaErro('');
    if (d.status === 'conectado' || d.connected) {
      waAguardarAte.current = 0;
      setWaStatus('conectado');
      setWaPhone(d.phone_number || d.phone || '');
      setWaProfile(d.profile_name || d.name || '');
      setWaQr('');
    } else if (qr) {
      waAguardarAte.current = Date.now() + 8000;
      setWaQr(qr);
      setWaStatus('qrcode');
    } else if (d.status === 'conectando' || d.status === 'qrcode' || d.connecting) {
      setWaQr('');
      setWaStatus('conectando');
    } else if (Date.now() >= waAguardarAte.current) {
      setWaQr('');
      setWaStatus('desconectado');
    }
  }, []);

  const consultarWhatsApp = useCallback(async () => {
    const revisao = waRevisao.current;
    try {
      const res = await fetch('/api/whatsapp/qrcode?statusOnly=1', {
        headers: { 'x-whatsapp-owner': 'consorcio' }, cache: 'no-store', signal: AbortSignal.timeout(10000),
      });
      const d = await res.json();
      if (revisao !== waRevisao.current) return;
      if (!res.ok || d.success === false) {
        setWaErro(d.error || 'Não foi possível consultar o WhatsApp.');
        return;
      }
      atualizarWhatsApp(d);
    } catch {
      if (revisao === waRevisao.current) setWaErro('Falha ao consultar o WhatsApp. Confira a conexão.');
    }
  }, [atualizarWhatsApp]);

  const carregarGruposWa = useCallback(
    async (vendIdOverride?: string) => {
      setCarregandoGrupos(true);
      try {
        const alvoVend = vendIdOverride !== undefined ? vendIdOverride : filtroGestorVendedorId;
        const url = alvoVend
          ? `/api/consorcio/grupos?vendedorUserId=${encodeURIComponent(alvoVend)}`
          : '/api/consorcio/grupos';
        const res = await fetch(url);
        const d = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(d.grupos)) {
          setGruposWa(d.grupos);
          if (d.conectado) setWaStatus('conectado');
        }
      } finally {
        setCarregandoGrupos(false);
      }
    },
    [filtroGestorVendedorId]
  );

  useEffect(() => {
    carregar();
    consultarWhatsApp();
    carregarGruposWa();
  }, [carregar, consultarWhatsApp, carregarGruposWa]);

  useEffect(() => {
    if (waStatus === 'conectado') {
      carregarGruposWa();
    }
  }, [waStatus, carregarGruposWa]);

  useEffect(() => {
    if (waCarregando || (waStatus !== 'qrcode' && waStatus !== 'conectando')) return;
    let ativo = true;
    let timer: ReturnType<typeof setTimeout>;
    const consultar = async () => {
      await consultarWhatsApp();
      if (ativo) timer = setTimeout(consultar, 3500);
    };
    timer = setTimeout(consultar, 3500);
    const limite = setTimeout(() => {
      waRevisao.current++;
      setWaQr('');
      setWaStatus('desconectado');
      setWaErro('Tempo de vinculação esgotado. Gere outro QR Code.');
    }, waStatus === 'conectando' ? 45000 : 180000);
    return () => { ativo = false; clearTimeout(timer); clearTimeout(limite); };
  }, [waStatus, waCarregando, consultarWhatsApp]);

  const alterarWhatsApp = async (action: 'generate' | 'disconnect') => {
    const trocar = waStatus === 'conectado' && action === 'generate';
    if ((trocar || action === 'disconnect') && !await confirmAsync('A conexão atual do consultor será encerrada.', {
      title: trocar ? 'Trocar aparelho?' : 'Desconectar WhatsApp?', confirmText: trocar ? 'Trocar' : 'Desconectar',
    })) return;
    waRevisao.current++;
    setWaCarregando(true);
    setWaErro('');
    try {
      const res = await fetch('/api/whatsapp/qrcode', {
        method: 'POST', signal: AbortSignal.timeout(25000),
        headers: { 'Content-Type': 'application/json', 'x-whatsapp-owner': 'consorcio' },
        body: JSON.stringify({ action, trocar }),
      });
      const d = await res.json();
      if (!res.ok || !d.success) {
        setWaErro(d.error || 'Não foi possível alterar a conexão do WhatsApp.');
        return;
      }
      if (action === 'disconnect') {
        waAguardarAte.current = 0;
        atualizarWhatsApp({ status: 'desconectado' });
        toast.success('WhatsApp desconectado.');
      } else {
        waAguardarAte.current = Date.now() + 15000;
        atualizarWhatsApp({ ...d, status: d.status || 'conectando' });
        if (d.status === 'conectado') await consultarWhatsApp();
      }
    } catch {
      setWaErro('O servidor não confirmou a operação. Consulte o estado da conexão antes de repetir.');
    } finally {
      setWaCarregando(false);
    }
  };

  const abrirConexao = () => {
    setAba('whatsapp');
    setSubAbaWa('regras');
    if (waStatus === 'desconectado' && !waCarregando) void alterarWhatsApp('generate');
    else if (!waCarregando) void consultarWhatsApp();
  };

  // Upload e análise de múltiplos boletos PDF (até 700, analisados em partes de 15 para não estourar o limite de envio)
  const processarArquivosBoletos = async (files: FileList | File[], restaurar: string[] = []) => {
    if (analisandoLote || disparandoLote) return;
    const lista = Array.from(files || []).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (lista.length === 0 && !restaurar.length) {
      toast.error('Selecione arquivos de boleto em formato PDF.');
      return;
    }
    if (lista.length > 700) {
      toast.info('Cada lote aceita até 700 boletos: processando os primeiros 700.');
    }
    setAnalisandoLote(true);
    const selecionados = lista.slice(0, 700);
    const quantidade = restaurar.length || selecionados.length;
    const PARTE = 15;
    const idToast = toast.loading(`Lendo boletos: 0 de ${quantidade}...`);
    const vistos = new Set(previewBoletos.map(b => b.tempId));
    let lidos = 0;
    let identificados = 0;
    try {
      for (let ini = 0; ini < quantidade; ini += PARTE) {
        const parte = selecionados.slice(ini, ini + PARTE);
        const dataUrls = await Promise.all(parte.map(async f =>
          (await lerArquivoDataUrl(f)).replace(/^data:[^;]*;base64,/, 'data:application/pdf;base64,')));
        const res = await fetch('/api/consorcio/boletos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(restaurar.length ? {
            acao: 'retomar_conferencia', codigos: restaurar.slice(ini, ini + PARTE),
          } : {
            acao: 'analisar_lote',
            guardar: true,
            arquivos: parte.map((f, idx) => ({ arquivoNome: f.name, dataUrl: dataUrls[idx] })),
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(d.itens)) {
          toast.error(d.error || `Erro ao analisar os boletos (a partir do ${ini + 1}º).`);
          return;
        }
        const mapeados: ItemPreviewBoleto[] = d.itens.map((it: any, idx: number) => ({
          ...it,
          dataUrl: restaurar.length ? it.dataUrl : dataUrls[idx],
          selecionado: !restaurar.length && Boolean(it.destinoJid && it.confianca === 'alta'),
        })).filter((it: ItemPreviewBoleto) => {
          if (vistos.has(it.tempId)) return false;
          vistos.add(it.tempId);
          return true;
        });
        lidos += mapeados.length;
        identificados += mapeados.filter((m) => m.clienteId).length;
        setPreviewBoletos((prev) => [...prev, ...mapeados]);
        toast.loading(`Lendo boletos: ${Math.min(ini + PARTE, quantidade)} de ${quantidade}...`, { id: idToast });
      }
      toast.success(`${lidos} PDF(s) adicionados à conferência · ${identificados} identificados. Nenhum envio realizado.`);
    } catch {
      toast.error('Conferência interrompida. Consulte os PDFs salvos antes de repetir a importação.');
    } finally {
      await consultarConferencia();
      toast.dismiss(idToast);
      setAnalisandoLote(false);
    }
  };

  const alterarClienteNoPreview = (tempId: string, novoClienteId: string) => {
    const cli = clientes.find((c) => c.id === novoClienteId);
    setPreviewBoletos((prev) =>
      prev.map((it) => {
        if (it.tempId !== tempId) return it;
        const norm = (v: string) => String(v || '').trim().replace(/^0+/, '');
        const cotasCli = cotas.filter((ct) => ct.clienteId === novoClienteId && ct.status !== 'cancelada');
        const cotaCli =
          cotasCli.find((ct) => it.grupo && it.cota && norm(ct.grupo) === norm(it.grupo) && norm(ct.cota) === norm(it.cota)) ||
          cotasCli[0];
        // O destino vem só do cliente escolhido (ou da cota dele): nunca fica o grupo do cliente anterior
        const destinoJid = cotaCli?.whatsappGrupoJid || cli?.whatsappGrupoJid || '';
        const destinoNome = cotaCli?.whatsappGrupoJid
          ? cotaCli.whatsappGrupoNome || cotaCli.whatsappGrupoJid
          : cli?.whatsappGrupoNome || '';
        return {
          ...it,
          clienteId: cli?.id || '',
          clienteNome: cli?.nome || '',
          cotaId: cotaCli?.id || '',
          cotaApelido: cotaCli?.apelido || '',
          grupo: it.grupo || cotaCli?.grupo || '',
          cota: it.cota || cotaCli?.cota || '',
          destinoJid,
          destinoNome,
          confianca: cli ? 'alta' : 'nenhuma',
          motivoMatch: cli ? 'Selecionado manualmente' : 'Sem cliente',
          selecionado: Boolean(cli && destinoJid),
        };
      })
    );
  };

  const alterarGrupoNoPreview = (tempId: string, novoJid: string) => {
    const grp = gruposWa.find((g) => g.jid === novoJid);
    setPreviewBoletos((prev) =>
      prev.map((it) =>
        it.tempId === tempId
          ? {
              ...it,
              destinoJid: novoJid,
              destinoNome: grp?.nome || novoJid,
              selecionado: Boolean(novoJid),
            }
          : it
      )
    );
  };

  // Coloca os boletos na fila do servidor, em partes de 20 (mesmo lote). O envio é feito aos poucos.
  const dispararLoteSelecionado = async (confirmado = false): Promise<void> => {
    const prontos = previewBoletos.filter((b) => b.selecionado && b.destinoJid);
    if (prontos.length === 0) {
      toast.error('Marque ao menos um boleto com grupo de WhatsApp definido para disparar.');
      return;
    }
    if (!confirmado) return revisar('Conferir boletos', prontos.map(b => ({
      nome: b.clienteNome || b.pagadorExtraido || b.arquivoNome,
      detalhe: [b.destinoNome || b.destinoJid, b.arquivoNome, b.vencimento && 'Venc. ' + b.vencimento.split('-').reverse().join('/')].filter(Boolean).join(' · '),
      valor: b.valor,
    })), () => dispararLoteSelecionado(true));
    setDisparandoLote(true);
    const idToast = toast.loading(`Colocando na fila: 0 de ${prontos.length}...`);
    let loteId = '';
    let naFila = 0;
    const relatorioTotal: any[] = [];
    try {
      for (let ini = 0; ini < prontos.length; ini += 20) {
        const parte = prontos.slice(ini, ini + 20);
        const res = await fetch('/api/consorcio/boletos', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            acao: 'disparar_lote',
            loteId,
            itens: parte.map((p) => ({
              arquivoNome: p.arquivoNome,
              dataUrl: p.dataUrl,
              clienteId: p.clienteId,
              clienteNome: p.clienteNome,
              cotaId: p.cotaId,
              cotaApelido: p.cotaApelido || '',
              grupo: p.grupo,
              cota: p.cota,
              pagadorExtraido: p.pagadorExtraido,
              cpfCnpjExtraido: p.cpfCnpjExtraido,
              valor: p.valor,
              vencimento: p.vencimento,
              linhaDigitavel: p.linhaDigitavel,
              pixCopiaCola: p.pixCopiaCola,
              destinoJid: p.destinoJid,
              destinoNome: p.destinoNome,
            })),
          }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(d.error || 'Erro ao colocar os boletos na fila.');
          break;
        }
        loteId = d.loteId || loteId;
        naFila += Number(d.naFila || 0);
        relatorioTotal.push(...(Array.isArray(d.relatorio) ? d.relatorio.map((r: any, i: number) => ({ ...r, tempId: parte[i]?.tempId })) : []));
        toast.loading(`Colocando na fila: ${Math.min(ini + 20, prontos.length)} de ${prontos.length}...`, { id: idToast });
      }

      if (naFila > 0) {
        // ~22s por boleto + pausas a cada 35 envios (estimativa)
        const minutos = Math.ceil((naFila * 22 + Math.floor(naFila / 35) * 8 * 60) / 60);
        const tempo = minutos >= 60 ? `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}` : `${minutos} min`;
        toast.success(`${naFila} boleto(s) na fila. O envio é feito aos poucos para não bloquear o WhatsApp: cerca de ${tempo}, de segunda a sábado das 8h às 20h.`, { id: idToast, duration: 9000 });
      } else {
        toast.dismiss(idToast);
      }
      const repetidos = relatorioTotal.filter((r: any) => /já foi enviado/i.test(r.erro || '')).length;
      if (repetidos > 0) toast.error(`${repetidos} boleto(s) já tinham sido enviados e não foram mandados de novo.`);
      const outros = relatorioTotal.filter((r: any) => !r.naFila && r.erro && !/já foi enviado/i.test(r.erro)).length;
      if (outros > 0) toast.error(`${outros} boleto(s) não entraram na fila (destino inválido). Confira na lista.`);

      // Sai da lista o que entrou na fila ou já tinha sido enviado; o que falhou fica com o motivo
      const sairam = new Set(
        relatorioTotal.filter((r: any) => r.naFila || /já foi enviado/i.test(r.erro || '')).map((r: any) => String(r.tempId))
      );
      const motivo = new Map(relatorioTotal.filter((r: any) => !r.naFila && r.erro).map((r: any) => [r.tempId, r.erro]));
      setPreviewBoletos((prev) =>
        prev
          .filter((p) => !sairam.has(p.tempId))
          .map((p) => (motivo.has(p.tempId) ? { ...p, motivoMatch: String(motivo.get(p.tempId)), selecionado: false } : p))
      );
      if (sairam.size) await consultarConferencia([...sairam]);
      carregar();
      carregarAndamentoLotes();
    } finally {
      toast.dismiss(idToast);
      setDisparandoLote(false);
    }
  };

  // Andamento dos lotes na fila do servidor
  const [andamentoLotes, setAndamentoLotes] = useState<{
    lotes: Array<{ loteId: string; donoUserId: string; meu: boolean; total: number; naFila: number; enviados: number; erros: number; cancelados: number; entregues: number; vistos: number; criadoEm: string }>;
    proximoEnvioEm: string;
    horarioPermite: boolean;
  } | null>(null);
  const carregarAndamentoLotes = useCallback(async () => {
    const res = await fetch('/api/consorcio/boletos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'andamento_lotes' }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => null) : null;
    if (d?.ok) setAndamentoLotes(d);
  }, []);
  useEffect(() => {
    carregarAndamentoLotes();
  }, [carregarAndamentoLotes]);
  const temLoteNaFila = Boolean(andamentoLotes?.lotes.some((l) => l.naFila > 0));
  useEffect(() => {
    if (!temLoteNaFila) return;
    const t = setInterval(() => {
      carregarAndamentoLotes();
    }, 20000);
    return () => clearInterval(t);
  }, [temLoteNaFila, carregarAndamentoLotes]);
  const cancelarLote = async (loteId: string) => {
    if (!window.confirm('Cancelar os boletos deste lote que ainda não foram enviados?')) return;
    const res = await fetch('/api/consorcio/boletos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'cancelar_lote', loteId }),
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) toast.success(`${d.cancelados || 0} boleto(s) tirados da fila.`);
    else toast.error(d.error || 'Erro ao cancelar o lote.');
    carregarAndamentoLotes();
    carregar();
  };

  // Salvar Cliente
  const salvarCliente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cliNome.trim()) return;
    setSalvando(true);
    try {
      const grp = gruposWa.find((g) => g.jid === cliGrupoJid);
      const vend = vendedores.find((v) => v.id === cliVendedorId);
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_cliente',
          id: editClienteId || undefined,
          nome: cliNome,
          cpfCnpj: cliCpf,
          aniversario: cliAniversario,
          tipoAniversario: clientes.find(c => c.id === editClienteId)?.tipoAniversario,
          telefone: cliTel,
          email: cliEmail,
          vendedorId: cliVendedorId,
          vendedorNome: vend?.nome || '',
          whatsappGrupoJid: cliGrupoJid,
          whatsappGrupoNome: grp?.nome || '',
          observacoes: cliObs,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar cliente.');
        return;
      }

      // Se o assessor (ou a Zoe) preencheu dados da cota inicial no mesmo cadastro, já cria a(s) cota(s)
      const temCotaInicial =
        !editClienteId &&
        Boolean(d.id) &&
        Boolean(cotaGrupo.trim() || cotaNumero.trim() || cotaValorCarta.trim() || cotaValorParcela.trim());

      let cotasCriadas = 0;
      if (temCotaInicial) {
        const resCota = await fetch('/api/consorcio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            acao: 'salvar_cota',
            clienteId: d.id,
            vendedorId: cliVendedorId || '',
            vendedorNome: vend?.nome || '',
            administradora: cotaAdmin || config.consorciadoraNome || '',
            tipoBem: cotaTipoBem,
            grupo: cotaGrupo,
            cota: cotaNumero,
            apelido: cotaApelido,
            valorCarta: cotaValorCarta,
            valorParcela: cotaValorParcela,
            diaVencimento: cotaDiaVenc,
            diaAssembleia: cotaDiaAss,
            parcelasPagas: cotaPagas,
            prazoTotal: cotaPrazo,
            status: 'ativa',
          }),
        });
        const dc = await resCota.json().catch(() => ({}));
        if (resCota.ok) {
          cotasCriadas = Number(dc.criadas || 1);
        }
      }

      toast.success(
        editClienteId
          ? 'Cliente atualizado!'
          : cotasCriadas > 1
            ? `Cliente e ${cotasCriadas} cotas adicionados à carteira!`
            : cotasCriadas === 1
              ? 'Cliente e cota adicionados à carteira!'
              : 'Cliente adicionado à carteira!'
      );
      setMostrarFormCliente(false);
      setEditClienteId('');
      setCliNome('');
      setCliAniversario('');
      setCliCpf('');
      setCliTel('');
      setCliEmail('');
      setCliVendedorId('');
      setCliGrupoJid('');
      setCliObs('');
      setIaCadastroTxt('');
      limparFormCota();
      if (d.id) setClienteSelId(d.id);
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const salvarVendedor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendNome.trim()) return;
    setSalvando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_vendedor',
          nome: vendNome,
          telefone: vendTel,
          email: vendEmail,
          comissaoPct: vendComissao,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar vendedor.');
        return;
      }
      toast.success('Vendedor cadastrado!');
      setVendNome('');
      setVendTel('');
      setVendEmail('');
      setVendComissao('');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const salvarAdministradora = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admNome.trim()) return;
    setSalvando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_administradora',
          nome: admNome,
          cnpj: admCnpj,
          contato: admContato,
          diaAssembleiaPadrao: admDiaAss,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar consorciadora.');
        return;
      }
      toast.success('Consorciadora cadastrada!');
      setAdmNome('');
      setAdmCnpj('');
      setAdmContato('');
      setAdmDiaAss('15');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const vincularGrupoRapido = async (clienteId: string, jid: string) => {
    const grp = gruposWa.find((g) => g.jid === jid);
    const res = await fetch('/api/consorcio', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entidade: 'cliente_grupo',
        id: clienteId,
        whatsappGrupoJid: jid,
        whatsappGrupoNome: grp?.nome || '',
      }),
    });
    if (!res.ok) {
      toast.error('Erro ao vincular grupo.');
      return;
    }
    toast.success(jid ? `Grupo "${grp?.nome || jid}" vinculado!` : 'Vínculo de grupo removido.');
    carregar();
  };

  const [vinculandoGrupos, setVinculandoGrupos] = useState(false);
  /** Casa pelo nome os clientes sem grupo com os grupos do WhatsApp. Só vincula quando há um candidato claro. */
  const vincularGruposAutomatico = async () => {
    if (gruposWa.length === 0) {
      toast.error('Conecte o WhatsApp para carregar os grupos.');
      abrirConexao();
      return;
    }
    const usados = new Set(clientes.map((c) => c.whatsappGrupoJid).filter(Boolean));
    const pares: Array<{ cliente: ClienteConsorcioItem; grupo: GrupoWhatsAppItem }> = [];
    for (const c of clientes) {
      if (c.whatsappGrupoJid) continue;
      const livres = gruposWa.filter((g) => !usados.has(g.jid));
      const g = sugerirGrupoWhatsappCliente(c.nome, livres);
      if (!g) continue;
      const grupo = gruposWa.find((x) => x.jid === g.jid);
      if (!grupo) continue;
      usados.add(grupo.jid);
      pares.push({ cliente: c, grupo });
    }
    if (pares.length === 0) {
      toast.info('Nenhum grupo com o nome do cliente foi encontrado. Vincule manualmente na ficha do cliente.');
      return;
    }
    const amostra = pares
      .slice(0, 8)
      .map((p) => `• ${p.cliente.nome} → ${p.grupo.nome}`)
      .join('\n');
    if (
      !window.confirm(
        `Encontrei ${pares.length} grupo(s) com o nome do cliente:\n\n${amostra}${pares.length > 8 ? `\n... e mais ${pares.length - 8}` : ''}\n\nVincular?`
      )
    )
      return;
    setVinculandoGrupos(true);
    let ok = 0;
    try {
      for (const p of pares) {
        const res = await fetch('/api/consorcio', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entidade: 'cliente_grupo',
            id: p.cliente.id,
            whatsappGrupoJid: p.grupo.jid,
            whatsappGrupoNome: p.grupo.nome,
          }),
        });
        if (res.ok) ok++;
      }
    } finally {
      setVinculandoGrupos(false);
    }
    toast.success(`${ok} grupo(s) vinculado(s).${ok < pares.length ? ` ${pares.length - ok} não deu certo.` : ''}`);
    carregar();
  };

  const limparFormCota = () => {
    setEditCotaId('');
    setCotaVendedorId('');
    setCotaAdminId('');
    setCotaAdmin(config.consorciadoraNome || '');
    setCotaTipoBem('imovel');
    setCotaGrupo('');
    setCotaNumero('');
    setCotaApelido('');
    setCotaGrupoJid('');
    setCotaValorCarta('');
    setCotaValorParcela('');
    setCotaDiaVenc('10');
    setCotaDiaAss('15');
    setCotaPagas('0');
    setCotaPrazo('180');
    setCotaComissaoPct('1,5');
    setCotaComissaoParcelas('13');
    setCotaStatus('ativa');
  };

  const abrirEdicaoCota = (ct: CotaConsorcioItem) => {
    setEditCotaId(ct.id);
    setCotaVendedorId(ct.vendedorId || '');
    setCotaAdminId(ct.administradoraId || '');
    setCotaAdmin(ct.administradora || config.consorciadoraNome || '');
    setCotaTipoBem(ct.tipoBem || 'imovel');
    setCotaGrupo(ct.grupo || '');
    setCotaNumero(ct.cota || '');
    setCotaApelido(ct.apelido || '');
    setCotaGrupoJid(ct.whatsappGrupoJid || '');
    setCotaValorCarta(ct.valorCarta > 0 ? ct.valorCarta.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    setCotaValorParcela(ct.valorParcela > 0 ? ct.valorParcela.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    setCotaDiaVenc(String(ct.diaVencimento || ''));
    setCotaDiaAss(String(ct.diaAssembleia || ''));
    setCotaPagas(String(ct.parcelasPagas || 0));
    setCotaPrazo(String(ct.prazoTotal || ''));
    setCotaComissaoPct(ct.comissaoPct && ct.comissaoPct > 0 ? String(ct.comissaoPct).replace('.', ',') : '1,5');
    setCotaComissaoParcelas(String(ct.comissaoParcelas || 1));
    setCotaStatus(ct.status || 'ativa');
    setMostrarFormCota(true);
  };

  const abrirDuplicacaoCota = (ct: CotaConsorcioItem) => {
    abrirEdicaoCota(ct);
    setEditCotaId('');
    setCotaNumero('');
    toast.info('Dados copiados! Informe o número da nova cota (ou vários separados por vírgula).');
  };

  // Salvar Cota (criar individual/lote ou editar)
  const salvarCota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteSelId) return;
    setSalvando(true);
    try {
      const vendObj = vendedores.find((v) => v.id === (cotaVendedorId || clienteSel?.vendedorId || ''));
      const admObj = administradoras.find((a) => a.id === cotaAdminId);
      const grpCota = gruposWa.find((g) => g.jid === cotaGrupoJid);
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_cota',
          id: editCotaId || undefined,
          clienteId: clienteSelId,
          vendedorId: vendObj?.id || cotaVendedorId || clienteSel?.vendedorId || '',
          vendedorNome: vendObj?.nome || clienteSel?.vendedorNome || '',
          administradoraId: admObj?.id || cotaAdminId,
          administradora: admObj?.nome || cotaAdmin || config.consorciadoraNome,
          tipoBem: cotaTipoBem,
          grupo: cotaGrupo,
          cota: cotaNumero,
          apelido: cotaApelido,
          whatsappGrupoJid: cotaGrupoJid,
          whatsappGrupoNome: grpCota?.nome || '',
          valorCarta: cotaValorCarta,
          valorParcela: cotaValorParcela,
          diaVencimento: cotaDiaVenc,
          diaAssembleia: cotaDiaAss,
          parcelasPagas: cotaPagas,
          prazoTotal: cotaPrazo,
          comissaoPct: cotaComissaoPct,
          comissaoParcelas: cotaComissaoParcelas,
          status: cotaStatus,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar cota.');
        return;
      }
      if (d.atualizada) {
        toast.success('Cota atualizada!');
      } else if (Number(d.criadas) > 1) {
        toast.success(`${d.criadas} cotas adicionadas em lote à carteira!`);
      } else {
        toast.success('Cota adicionada à carteira!');
      }
      setMostrarFormCota(false);
      limparFormCota();
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const baixarModeloPlanilha = async () => {
    // Modelo em Excel (.xlsx), com as mesmas colunas do CSV e a coluna do grupo do WhatsApp
    try {
      const XLSX = await import('xlsx');
      const linhas = gerarCsvModeloCarteiraConsorcio()
        .trim()
        .split('\n')
        .map((l) => l.split(';'));
      const ws = XLSX.utils.aoa_to_sheet(linhas);
      ws['!cols'] = linhas[0].map((h) => ({ wch: Math.max(12, h.length + 4) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Carteira');
      XLSX.writeFile(wb, 'modelo-carteira-consorcio.xlsx');
    } catch {
      const csv = '\uFEFF' + gerarCsvModeloCarteiraConsorcio();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'modelo-carteira-consorcio.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  };

  const lerArquivoPlanilha = async (file: File) => {
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const primeiraAba = wb.SheetNames[0];
      if (!primeiraAba) {
        toast.error('Planilha vazia.');
        return;
      }
      // Procura a aba que tem a coluna do nome do cliente (relatório da administradora pode ter capa/filtros)
      let rows: Array<Record<string, any>> = [];
      for (const nomeAba of wb.SheetNames) {
        const matriz = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[nomeAba], { header: 1, defval: '', raw: true });
        rows = linhasDaMatrizPlanilha(matriz);
        if (rows.length > 0) break;
      }
      const parsed = parsearPlanilhaCarteiraConsorcio(rows, config.consorciadoraNome || '');
      if (parsed.length === 0) {
        toast.error('Nenhuma linha válida encontrada. A planilha precisa de uma coluna "Cliente" ou "Nome".');
        return;
      }
      // Grupo do WhatsApp: pela coluna da planilha ou pelo nome do cliente (só quando há um candidato claro)
      const gruposLivres = gruposWa.filter((g) => !clientes.some((c) => c.whatsappGrupoJid === g.jid));
      let vinculados = 0;
      const comGrupo = parsed.map((row) => {
        const g = sugerirGrupoWhatsappCliente(row.clienteNome, gruposLivres, row.grupoWhatsappNome || '');
        if (!g) return row;
        vinculados++;
        return { ...row, grupoWhatsappJid: g.jid, grupoWhatsappNome: g.nome };
      });
      setPlanilhaPreview(comGrupo);
      setPreviewPlanilhaLimite(25);
      setSubAbaCarteira('carteira');
      const comAviso = comGrupo.filter((r) => (r.avisos || []).length > 0).length;
      toast.success(
        `${comGrupo.length} linha(s) lida(s)` +
          (vinculados > 0 ? `, ${vinculados} com grupo do WhatsApp encontrado` : '') +
          (comAviso > 0 ? `. ${comAviso} com alerta para conferir` : '') +
          '.'
      );
    } catch {
      toast.error('Não foi possível ler o arquivo. Use formato .xlsx, .xls ou .csv.');
    }
  };

  async function completarCreditos() {
    const total = creditos.reduce((s, c) => s + c.valor, 0);
    if (!await confirmAsync(`Preencher o crédito de ${creditos.length} cota(s), somando ${fmtBRL(total)}? Valores já preenchidos serão preservados. Nenhum cadastro será criado.`, { confirmText: 'Completar créditos' })) return;
    setImportandoPlanilha(true);
    try {
      const res = await fetch('/api/consorcio', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'completar_creditos', linhas: planilhaPreview, conferidos: creditos }) });
      const dados = await res.json();
      if (!res.ok || !dados.ok) return toast.error(dados.error || 'Atualização não confirmada.');
      toast.success(`${dados.atualizadas} de ${creditos.length} créditos preenchidos.`);
      setPlanilhaPreview([]);
    } catch {
      toast.error('Não foi possível confirmar a atualização. Confira a carteira antes de repetir.');
    } finally {
      setImportandoPlanilha(false);
      await carregar();
    }
  }

  const confirmarImportacaoPlanilha = async () => {
    if (planilhaPreview.length === 0) return;
    setImportandoPlanilha(true);
    try {
      // Em blocos de 200 para planilhas grandes não estourarem o tempo da requisição
      const tot = { clientesCriados: 0, clientesAtualizados: 0, gruposVinculados: 0, cotasCriadas: 0, ignoradas: 0 };
      for (let i = 0; i < planilhaPreview.length; i += 200) {
        const bloco = planilhaPreview.slice(i, i + 200);
        const res = await fetch('/api/consorcio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ acao: 'importar_carteira_lote', linhas: bloco }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(
            (d.error || 'Erro ao importar planilha.') +
              (i > 0 ? ` As primeiras ${i} linhas já entraram; importe de novo que as repetidas são ignoradas.` : '')
          );
          carregar();
          return;
        }
        for (const k of Object.keys(tot) as Array<keyof typeof tot>) tot[k] += Number(d[k] || 0);
      }
      toast.success(
        `Importação concluída: ${tot.clientesCriados} cliente(s) novo(s), ${tot.cotasCriadas} cota(s)` +
          (tot.clientesAtualizados > 0 ? `, ${tot.clientesAtualizados} cliente(s) completado(s)` : '') +
          (tot.gruposVinculados > 0 ? `, ${tot.gruposVinculados} grupo(s) do WhatsApp vinculado(s)` : '') +
          (tot.ignoradas > 0 ? `. ${tot.ignoradas} repetida(s) ignorada(s)` : '') +
          '.'
      );
      setPlanilhaPreview([]);
      carregar();
    } finally {
      setImportandoPlanilha(false);
    }
  };

  const atualizarStatusCota = async (id: string, status: StatusCotaConsorcio) => {
    const res = await fetch('/api/consorcio', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidade: 'cota_status', id, status }),
    });
    if (res.ok) {
      toast.success('Status da cota atualizado.');
      carregar();
    }
  };

  const excluirRegistro = async (
    entidade: 'cliente' | 'cota' | 'boleto' | 'vendedor' | 'administradora' | 'reuniao' | 'conhecimento_zoe' | 'oferta',
    id: string
  ) => {
    const res = await fetch(`/api/consorcio?entidade=${entidade}&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      toast.success('Registro removido.');
      carregar();
    }
  };

  const salvarConhecimentoZoe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoeTitulo.trim() || (!zoeConteudo.trim() && !zoePdfDataUrl)) {
      toast.error('Informe o título e o conteúdo (ou anexe um PDF) para ensinar a Zoe.');
      return;
    }
    setSalvando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_conhecimento_zoe',
          categoria: zoeCat,
          titulo: zoeTitulo,
          conteudo: zoeConteudo,
          dataUrl: zoePdfDataUrl || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar ensinamento da Zoe.');
        return;
      }
      toast.success('Zoe aprendeu esse novo conteúdo!');
      setZoeTitulo('');
      setZoeConteudo('');
      setZoePdfDataUrl('');
      setZoePdfNome('');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const carregarPlaybookZoe = async () => {
    setCarregandoPlaybook(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'carregar_playbook_zoe' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao carregar playbook.');
        return;
      }
      toast.success(
        d.adicionados > 0
          ? `${d.adicionados} bloco(s) de inteligência de consórcios carregados na Zoe!`
          : 'O playbook inicial já está carregado na base da Zoe.'
      );
      carregar();
    } finally {
      setCarregandoPlaybook(false);
    }
  };

  const alternarAtivoConhecimentoZoe = async (id: string, ativo: boolean) => {
    const res = await fetch('/api/consorcio', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidade: 'conhecimento_zoe_ativo', id, ativo }),
    });
    if (res.ok) {
      toast.success(ativo ? 'Ensinamento ativado na Zoe.' : 'Ensinamento pausado.');
      carregar();
    }
  };

  const limparFormOferta = () => {
    setOfertaEditId('');
    setOfertaTipo('carta');
    setOfertaSeg('imovel');
    setOfertaAdmin(config.consorciadoraNome || 'Ademicon');
    setOfertaTitulo('');
    setOfertaValor('');
    setOfertaPrazo('');
    setOfertaParcela('');
    setOfertaMeiaParcela('');
    setOfertaTaxa('');
    setOfertaObs('');
    setOfertaImagemUrl('');
  };

  const editarOferta = (o: OfertaConsorcioItem) => {
    setOfertaEditId(o.id);
    setOfertaTipo(o.tipo);
    setOfertaSeg(o.segmento || 'imovel');
    setOfertaAdmin(o.administradora || 'Ademicon');
    setOfertaTitulo(o.titulo || '');
    setOfertaValor(o.valorCarta > 0 ? o.valorCarta.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    setOfertaPrazo(o.prazoMeses > 0 ? String(o.prazoMeses) : '');
    setOfertaParcela(o.parcelaNormal > 0 ? o.parcelaNormal.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    setOfertaMeiaParcela(o.parcelaReduzida > 0 ? o.parcelaReduzida.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '');
    setOfertaTaxa(o.taxaAdmPct > 0 ? String(o.taxaAdmPct) : '');
    setOfertaObs(o.observacoes || '');
    setOfertaImagemUrl(o.imagemUrl || '');
  };

  const salvarOferta = async (e: React.FormEvent) => {
    e.preventDefault();
    const valorNum = parseValorBR(ofertaValor);
    if (!ofertaTitulo.trim() && valorNum <= 0) {
      toast.error('Informe o título/plano ou o valor da carta.');
      return;
    }
    setSalvando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_oferta',
          id: ofertaEditId || undefined,
          tipo: ofertaTipo,
          segmento: ofertaSeg,
          administradora: ofertaAdmin || 'Ademicon',
          titulo: ofertaTitulo.trim(),
          valorCarta: valorNum,
          prazoMeses: Number(ofertaPrazo) || 0,
          parcelaNormal: parseValorBR(ofertaParcela),
          parcelaReduzida: parseValorBR(ofertaMeiaParcela),
          taxaAdmPct: Number(String(ofertaTaxa).replace(',', '.')) || 0,
          observacoes: ofertaObs.trim(),
          imagemUrl: ofertaImagemUrl,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar oferta.');
        return;
      }
      toast.success(ofertaEditId ? 'Item atualizado na tabela da IA!' : 'Adicionado ao catálogo de vendas da IA (Zoe e Léo)!');
      limparFormOferta();
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const alternarAtivoOferta = async (id: string, ativo: boolean) => {
    const res = await fetch('/api/consorcio', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidade: 'oferta_ativo', id, ativo }),
    });
    if (res.ok) {
      toast.success(ativo ? 'Oferta ativada na IA.' : 'Oferta pausada.');
      carregar();
    }
  };

  const conectarGoogleAgenda = () => {
    const cid = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
    if (!cid) {
      toast.error('Integração Google Agenda não configurada (NEXT_PUBLIC_GOOGLE_CLIENT_ID).');
      return;
    }
    setConectandoGoogle(true);
    const iniciarOAuth = () => {
      const googleObj = (window as any).google;
      if (!googleObj?.accounts?.oauth2) {
        setConectandoGoogle(false);
        toast.error('Não foi possível carregar o conector do Google.');
        return;
      }
      const client = googleObj.accounts.oauth2.initCodeClient({
        client_id: cid,
        scope: 'https://www.googleapis.com/auth/calendar.events',
        ux_mode: 'popup',
        callback: async (resp: any) => {
          try {
            if (!resp?.code) return;
            const res = await fetch('/api/google-calendar/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: resp.code }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
              toast.error(d.error || 'Erro ao conectar Google Agenda.');
            } else {
              toast.success('Google Agenda conectado! Novas reuniões já geram link do Google Meet automaticamente.');
              setGoogleConnected(true);
              carregar();
            }
          } finally {
            setConectandoGoogle(false);
          }
        },
        error_callback: () => setConectandoGoogle(false),
      });
      client.requestCode();
    };

    if ((window as any).google?.accounts?.oauth2) {
      iniciarOAuth();
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = iniciarOAuth;
      script.onerror = () => {
        setConectandoGoogle(false);
        toast.error('Falha ao carregar conector Google OAuth.');
      };
      document.body.appendChild(script);
    }
  };

  const salvarReuniao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reunLeadNome.trim() || !reunDataHora) return;
    if (reunEnviarWpp) {
      if (reunLeadTel.replace(/\D/g, '').length < 10) {
        toast.error('Informe o telefone com DDD para enviar o convite.');
        return;
      }
      if (!(await confirmAsync(reunLeadNome + ' · ' + reunLeadTel, { title: 'Agendar e enviar convite pelo WhatsApp?', confirmText: 'Agendar e enviar' }))) return;
    }
    setSalvando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_reuniao',
          clienteId: reunClienteId,
          leadNome: reunLeadNome,
          leadTelefone: reunLeadTel,
          leadEmail: reunLeadEmail,
          titulo: reunTitulo || `Conversa de Consórcio · ${reunLeadNome}`,
          tipoBemInteresse: reunTipoBem,
          valorCartaInteresse: reunValorCarta,
          dataHoraIso: reunDataHora,
          duracaoMin: reunDuracao,
          observacoes: reunObs,
          gerarGoogleMeet: reunGerarMeet,
          enviarWhatsapp: reunEnviarWpp,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao agendar reunião.');
        return;
      }
      const extras = [
        d.meetLink ? 'Google Meet criado' : null,
        d.whatsappEnviado ? 'convite enviado no WhatsApp' : null,
      ]
        .filter(Boolean)
        .join(' · ');
      toast.success(`Reunião agendada${extras ? ` (${extras})` : ''}!`);
      setMostrarFormReuniao(false);
      setReunClienteId('');
      setReunLeadNome('');
      setReunEnviarWpp(false);
      setReunLeadTel('');
      setReunLeadEmail('');
      setReunTitulo('');
      setReunValorCarta('');
      setReunDataHora('');
      setReunObs('');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const atualizarStatusReuniao = async (id: string, status: StatusReuniaoLeadConsorcio) => {
    const res = await fetch('/api/consorcio', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidade: 'reuniao_status', id, status }),
    });
    if (res.ok) {
      toast.success('Status da reunião atualizado.');
      carregar();
    }
  };

  const sincronizarReuniaoGoogle = async (id: string) => {
    const res = await fetch('/api/consorcio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'sincronizar_reuniao_google', id }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Não foi possível criar no Google Agenda.');
      return;
    }
    toast.success(d.meetLink ? 'Link do Google Meet gerado e salvo no Google Agenda!' : 'Evento criado no Google Agenda!');
    carregar();
  };

  const enviarConviteReuniao = async (id: string) => {
    const reuniao = reunioes.find(r => r.id === id);
    if (!reuniao || !(await confirmAsync(reuniao.leadNome + ' · ' + reuniao.leadTelefone, { title: 'Enviar convite pelo WhatsApp?', confirmText: 'Enviar convite' }))) return;
    const res = await fetch('/api/consorcio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'enviar_convite_reuniao', id }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao enviar convite.');
      return;
    }
    if (d.enviado) {
      toast.success('Convite com link do Meet enviado no WhatsApp do lead!');
    } else if (d.waMeUrl) {
      window.open(d.waMeUrl, '_blank', 'noopener,noreferrer');
      toast.info('WhatsApp offline — aberto link wa.me pronto para envio.');
    }
  };

  const salvarConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'salvar_config', ...config }),
      });
      if (!res.ok) {
        toast.error('Erro ao salvar configurações.');
        return;
      }
      toast.success('Configurações da assessoria salvas!');
    } finally {
      setSalvando(false);
    }
  };

  const dispararResumoMatinalAgora = async () => {
    setDisparandoRotina('matinal');
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'disparar_resumo_matinal' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível enviar o resumo matinal.');
        return;
      }
      toast.success('Resumo matinal enviado no seu WhatsApp!');
    } finally {
      setDisparandoRotina(null);
    }
  };

  const conferirAvisos = () => {
    const mes = hojePainel.slice(0, 7);
    const inicio = Number(hojePainel.slice(-2)) - 1;
    const janela = Math.max(1, Math.min(10, Number(config.diasAntesAssembleia || 3)));
    const agenda = agendaMensal(cotas, mes).concat(agendaMensal(cotas, mesRelativo(mes, 1)));
    const ids = new Set(agenda.slice(inicio, inicio + janela + 1).flat().filter(c => c.status === 'ativa' && (!tipoAviso || c.tipoBem === tipoAviso)).map(c => c.clienteId));
    const alvos = clientes.filter(c => ids.has(c.id) && destinoAviso(c.whatsappGrupoJid, c.telefone));
    const itens = alvos
      .map(c => ({
        nome: c.nome,
        detalhe: c.whatsappGrupoJid ? 'Grupo · ' + (c.whatsappGrupoNome || c.whatsappGrupoJid) : 'Privado · ' + c.telefone,
      }));
    if (!itens.length) {
      toast.error('Nenhum destinatário com assembleia no período.');
      return;
    }
    const confirmados = Object.fromEntries(alvos.map(c => [c.id, destinoAviso(c.whatsappGrupoJid, c.telefone)]));
    revisar('Conferir avisos de assembleia' + (tipoAviso ? ' · ' + TIPO_BEM_LABEL[tipoAviso] : ' · Todos os tipos'), itens, () => dispararAvisosAssembleiaAgora(confirmados));
  };

  const dispararAvisosAssembleiaAgora = async (confirmados: Record<string, string>) => {
    setDisparandoRotina('assembleia');
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'disparar_avisos_assembleia', confirmados, filtroTipo: tipoAviso }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao disparar avisos de assembleia.');
        return;
      }
      if (d.emSegundoPlano) {
        toast.success('Avisos pré-assembleia em envio, no ritmo seguro do WhatsApp (um grupo a cada 15 a 30 segundos).');
      } else if (d.enviados > 0) {
        toast.success(`${d.enviados} aviso(s) pré-assembleia enviado(s) no WhatsApp!`);
      } else {
        toast(d.motivo || 'Nenhuma cota elegível para aviso de assembleia nesta janela.');
      }
    } finally {
      setDisparandoRotina(null);
    }
  };

  const carregarComunicados = useCallback(async (comDestinos = false) => {
    const consulta = comDestinos ? ++consultaCom.current : 0;
    const res = await fetch('/api/consorcio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'listar_comunicados', comDestinos, filtroTipo: tipoCom }),
    }).catch(() => null);
    if (!res || !res.ok) return;
    const d = await res.json().catch(() => ({}));
    if (Array.isArray(d.comunicados)) setComHistorico(d.comunicados);
    if (consulta === consultaCom.current && Array.isArray(d.destinos)) setComDestinos(d.destinos);
  }, [tipoCom]);

  // Ao abrir a aba: grupos + histórico. Enquanto houver envio em andamento, atualiza o progresso.
  useEffect(() => {
    if (aba !== 'comunicados') return;
    carregarComunicados(true);
  }, [aba, carregarComunicados]);
  const comHaEnvioEmAndamento = comHistorico.some((c) => c.status === 'enviando');
  useEffect(() => {
    if (aba !== 'comunicados' || !comHaEnvioEmAndamento) return;
    const t = setInterval(() => carregarComunicados(false), 4000);
    return () => clearInterval(t);
  }, [aba, comHaEnvioEmAndamento, carregarComunicados]);

  const gruposComunicado = comModo === 'todos' ? comDestinos : comDestinos.filter(d => comSelecionados.includes(d.jid));
  const comTotalDestinos = gruposComunicado.length;

  const enviarComunicado = async () => {
    if (!comTexto.trim() && !comAnexo) {
      toast.error('Escreva o comunicado ou anexe uma imagem/PDF.');
      return;
    }
    if (comTotalDestinos === 0) {
      toast.error(comModo === 'todos' ? 'Nenhum grupo de WhatsApp vinculado ao filtro atual.' : 'Marque pelo menos um grupo.');
      return;
    }
    setComEnviando(true);
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'enviar_comunicado', filtroTipo: tipoCom,
          texto: comTexto.trim(),
          anexoDataUrl: comAnexo,
          anexoNome: comAnexoNome,
          gruposJids: gruposComunicado.map(d => d.jid),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.ok) {
        toast.error(d.motivo || d.error || 'Não foi possível enviar o comunicado.');
        return;
      }
      toast.success(`Comunicado em envio para ${d.totalDestinos} grupo(s). Acompanhe o andamento abaixo.`);
      setComAnexo('');
      setComAnexoNome('');
      carregarComunicados(false);
    } finally {
      setComEnviando(false);
    }
  };

  const pararComunicado = async (id: string) => {
    if (!window.confirm('Parar este envio? Os grupos que ainda não receberam ficam sem o comunicado.')) return;
    const res = await fetch('/api/consorcio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'cancelar_comunicado', id }),
    }).catch(() => null);
    const d = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok || !d.ok) toast.error(d.motivo || 'Não foi possível parar o envio.');
    else toast.success('Envio parado.');
    carregarComunicados(false);
  };

  const enviarResultadoAssembleiaImagem = async (confirmado = false): Promise<void> => {
    if (!resAssImgUrl) {
      toast.error('Anexe a imagem do resultado da assembleia.');
      return;
    }
    const destinos = destinosResultadoAssembleia({ clientes, cotas }, resAssGrupo.trim(), tipoAssembleia);
    if (!destinos.length) {
      toast.error('Nenhum grupo encontrado. Confira o filtro e os vínculos da carteira.');
      return;
    }
    if (!confirmado) return revisar('Conferir resultado da assembleia' + (tipoAssembleia ? ' · ' + TIPO_BEM_LABEL[tipoAssembleia] : ' · Todos os tipos'), destinos.map(([jid, info]) => ({
      nome: info.nomeCliente || 'Grupo de WhatsApp',
      detalhe: gruposWa.find(g => g.jid === jid)?.nome || jid,
    })), () => enviarResultadoAssembleiaImagem(true));
    setDisparandoRotina('resultado_img');
    try {
      const res = await fetch('/api/consorcio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'enviar_resultado_assembleia_imagem',
          gruposConfirmados: destinos.map(([jid]) => jid),
          imagemDataUrl: resAssImgUrl,
          filtroGrupo: resAssGrupo.trim(), filtroTipo: tipoAssembleia,
          cotaContemplada: resAssCotaContemplada.trim(),
          legenda: resAssSemLegenda ? '' : resAssLegenda.trim(),
          semLegenda: resAssSemLegenda,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao enviar resultado da assembleia.');
        return;
      }
      if (d.emSegundoPlano) {
        toast.success(`Resultado da assembleia em envio para ${d.totalDestinos} grupo(s), no ritmo seguro do WhatsApp. Acompanhe na aba Comunicados.`);
        setResAssImgUrl('');
      } else if (d.enviados > 0) {
        toast.success(`Resultado enviado por imagem em ${d.enviados} grupo(s) do WhatsApp!`);
        setResAssImgUrl('');
      } else {
        toast(d.motivo || 'Nenhum grupo elegível recebeu a imagem.');
      }
    } finally {
      setDisparandoRotina(null);
    }
  };

  // Assistente Virtual IA — Preenchimento rápido de cadastro
  const preencherComIA = async () => {
    if (iaCadastroTxt.trim().length < 3) return;
    setIaCadastroLoading(true);
    try {
      const res = await fetch('/api/consorcio/assistente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modo: 'cadastro', texto: iaCadastroTxt }),
      });
      const d = await res.json().catch(() => ({}));
      const c = d.campos || {};
      if (c.nome) setCliNome(String(c.nome));
      if (c.cpfCnpj) setCliCpf(String(c.cpfCnpj));
      if (c.telefone) setCliTel(String(c.telefone));
      if (c.administradora) setCotaAdmin(String(c.administradora));
      if (c.tipoBem) setCotaTipoBem(c.tipoBem as TipoBemConsorcio);
      if (c.grupo) setCotaGrupo(String(c.grupo));
      if (c.cota) setCotaNumero(String(c.cota));
      if (c.valorCarta) setCotaValorCarta(String(c.valorCarta));
      if (c.valorParcela) setCotaValorParcela(String(c.valorParcela));
      if (c.diaVencimento) setCotaDiaVenc(String(c.diaVencimento));
      if (c.diaAssembleia) setCotaDiaAss(String(c.diaAssembleia));
      toast.success(`${config.nomeAssistente || 'Zoe'} preencheu os campos identificados!`);
    } finally {
      setIaCadastroLoading(false);
    }
  };

  const consultarAssistente = async (textoCustom?: string, modoCustom?: 'duvida' | 'mensagem' | 'simular_lead') => {
    const prompt = (textoCustom ?? iaPergunta).trim();
    const modoExec = modoCustom ?? iaModo;
    if (prompt.length < 3) return;
    setIaCarregando(true);
    try {
      const res = await fetch('/api/consorcio/assistente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modo: modoExec, texto: prompt }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao consultar assistente.');
        return;
      }
      setIaHistorico((prev) => [
        { modo: modoExec, pergunta: prompt, resposta: String(d.resposta || '') },
        ...prev,
      ]);
      if (!textoCustom) setIaPergunta('');
    } finally {
      setIaCarregando(false);
    }
  };

  const clientesFiltrados = useMemo(() => {
    const q = normalizarTextoConsorcio(buscaCliente);
    const numeros = /^[\d\s().+\/-]+$/.test(buscaCliente) ? buscaCliente.replace(/\D/g, '') : '';
    return clientes.filter((c) => {
      if (vendedorCarteira && c.vendedorId !== vendedorCarteira) return false;
      if (filtroCarteira === 'sem_grupo' && c.whatsappGrupoJid) return false;
      if (filtroCarteira === 'contemplados' && !cotas.some((ct) => ct.clienteId === c.id && ct.status === 'contemplada')) {
        return false;
      }
      if (!q) return true;
      return (
        normalizarTextoConsorcio(c.nome).includes(q) ||
        normalizarTextoConsorcio(c.whatsappGrupoNome).includes(q) ||
        (!!numeros && (c.cpfCnpj.replace(/\D/g, '').includes(numeros) || c.telefone.replace(/\D/g, '').includes(numeros)))
      );
    });
  }, [clientes, cotas, buscaCliente, filtroCarteira, vendedorCarteira]);

  const clienteSel = useMemo(
    () => clientes.find((c) => c.id === clienteSelId) || null,
    [clientes, clienteSelId]
  );

  const cotasDoCliente = useMemo(
    () => cotas.filter((ct) => ct.clienteId === clienteSelId),
    [cotas, clienteSelId]
  );

  const resumoCotasCliente = useMemo(() => {
    const validas = cotasDoCliente.filter((ct) => ct.status !== 'cancelada');
    const totalCartas = validas.reduce((s, ct) => s + Number(ct.valorCarta || 0), 0);
    const totalParcelas = validas
      .filter((ct) => ct.status !== 'quitada')
      .reduce((s, ct) => s + Number(ct.valorParcela || 0), 0);
    const ativas = validas.filter((ct) => ct.status === 'ativa' || ct.status === 'lance_ofertado' || ct.status === 'atrasada').length;
    const contempladas = validas.filter((ct) => ct.status === 'contemplada').length;
    const diasAss = validas
      .filter((ct) => ct.status === 'ativa' || ct.status === 'lance_ofertado')
      .map((ct) => Number(ct.diaAssembleia)).filter(d => d > 0)
      .sort((a, b) => a - b);
    const hojeDia = new Date().getDate();
    const proxAss = diasAss.find((d) => d >= hojeDia) ?? diasAss[0] ?? null;
    return { totalCartas, totalParcelas, ativas, contempladas, total: validas.length, proxAss, semCredito: validas.filter(c => !c.valorCarta).length };
  }, [cotasDoCliente]);

  const alertasCotasFaltantes = useMemo(
    () => detectarCotasFaltantesNoLote(previewBoletos, clientes, cotas),
    [previewBoletos, clientes, cotas]
  );

  const qtdProntosEnvio = previewBoletos.filter((b) => b.selecionado && b.destinoJid).length;

  const simulacaoAtual = useMemo(
    () =>
      simularConsorcioVsFinanciamento({
        valorCarta: parseValorBR(simValorCarta) || 400000,
        prazoMeses: Number(simPrazo) || 180,
        taxaAdmTotalPct: parseValorBR(simTaxaAdm) || 18,
        fundoReservaPct: parseValorBR(simFundoRes) || 0,
        lanceEmbutidoPct: parseValorBR(simLanceEmbutidoPct) || 0,
        lanceProprioValor: parseValorBR(simLanceProprio) || 0,
        lanceFgtsValor: parseValorBR(simLanceFgts) || 0,
        taxaFinanciamentoAnualPct: parseValorBR(simTaxaFinAnual) || 11.49,
        tipoBem: simTipoBem,
      }),
    [
      simValorCarta,
      simPrazo,
      simTaxaAdm,
      simFundoRes,
      simLanceEmbutidoPct,
      simLanceProprio,
      simLanceFgts,
      simTaxaFinAnual,
      simTipoBem,
    ]
  );

  const radarCarteira = useMemo(
    () =>
      calcularRadarOportunidadesConsorcio({
        clientes,
        cotas,
        boletos,
        reunioes,
      }),
    [clientes, cotas, boletos, reunioes]
  );

  const relatorioComissoes = useMemo(
    () => financeiro ? calcularComissoesCarteiraConsorcio(cotas, 1.5) : null,
    [cotas, financeiro]
  );

  const reunioesAbertas = reunioes.filter((r) => r.status !== 'cancelada' && r.status !== 'realizada').length;
  const primeirosPassos: Array<{ id: string; titulo: string; detalhe: string; feito: boolean; acao: () => void }> = [
    {
      id: 'whatsapp',
      titulo: 'Conectar o WhatsApp',
      detalhe: 'Leia o QR Code com o celular que fala com os clientes.',
      feito: waStatus === 'conectado',
      acao: abrirConexao,
    },
    {
      id: 'clientes',
      titulo: 'Importar os clientes',
      detalhe: 'Planilha do Excel com nome, CPF, telefone, grupo e cota.',
      feito: clientes.length > 0,
      acao: () => {
        setAba('carteira');
        setSubAbaCarteira('carteira');
        setTimeout(() => planilhaInputRef.current?.click(), 60);
      },
    },
    {
      id: 'grupos',
      titulo: 'Vincular os grupos do WhatsApp',
      detalhe:
        resumo.clientesSemGrupo > 0
          ? `${resumo.clientesSemGrupo} cliente(s) ainda sem grupo.`
          : 'Cada cliente com o grupo onde recebe o boleto.',
      feito: clientes.length > 0 && resumo.clientesSemGrupo === 0,
      acao: () => {
        setAba('carteira');
        setSubAbaCarteira('carteira');
        setFiltroCarteira('sem_grupo');
      },
    },
    {
      id: 'boletos',
      titulo: 'Enviar os primeiros boletos',
      detalhe: 'Comece com poucos e confira no histórico se chegaram.',
      feito: resumo.boletosEnviadosMes > 0 || boletos.some((b) => b.statusEnvio === 'enviado'),
      acao: () => {
        setAba('boletos');
        setTimeout(() => fileInputRef.current?.click(), 60);
      },
    },
  ];
  const passosPendentes = primeirosPassos.filter((p) => !p.feito).length;

  const corPrimariaAtiva = /^#[0-9a-fA-F]{6}$/.test(config.corPrimaria || '') ? config.corPrimaria! : '';
  const corSecundariaAtiva = /^#[0-9a-fA-F]{6}$/.test(config.corSecundaria || '') ? config.corSecundaria! : '';

  return (
    <div
      className="page-body"
      style={{
        padding: '14px 18px',
        background: 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
        minHeight: '100%',
        overflowX: 'clip',
        ...(corPrimariaAtiva
          ? {
              ['--accent' as any]: corPrimariaAtiva,
              ['--accent-hover' as any]: corPrimariaAtiva,
            }
          : {}),
        ...(corSecundariaAtiva
          ? {
              ['--gold' as any]: corSecundariaAtiva,
            }
          : {}),
      }}
    >
      <div className={`cli-shell ${styles.shell}`}>
      {revisao && <ConferirEnvio {...revisao} />}
      <header className={styles.header}>
        <div className={styles.identity}>
          {!config.consorciadoraNome || /ademicon/i.test(config.consorciadoraNome) ? (
            <img src="/ademicon.svg" alt="Ademicon Consórcio e Investimento" style={{ height: 46, width: 'auto', display: 'block', flexShrink: 0 }} />
          ) : (
            <span
              style={{
                width: 42,
                height: 42,
                borderRadius: 10,
                background: 'rgba(96, 0, 0, 0.08)',
                color: 'var(--accent, var(--dk-tx-600000, #600000))',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Landmark size={20} />
            </span>
          )}
          <div className={styles.profile}>
            <div className={styles.titleLine}>
              <h1>Consórcios</h1>
              <span title="As mensagens recebidas não geram respostas automáticas."><ShieldCheck size={15} /> Envio manual</span>
            </div>
            <div className={styles.details}>
              <strong>{config.consultorNome || config.nomeAssessoria || 'Painel do Consultor'}</strong>
              <span>{config.papelUsuario === 'gestor' ? 'Gestor · ' + equipeResumo.length + ' na equipe' : 'Consultor'}</span>
              <button
                type="button"
                onClick={abrirConexao}
                title="Abrir conexão do WhatsApp"
                style={{
                  color: waStatus === 'conectado' ? 'var(--dk-tx-15803d, #15803d)' : waStatus === 'qrcode' || waStatus === 'conectando' ? 'var(--dk-tx-a16207, #a16207)' : 'var(--dk-tx-b91c1c, #b91c1c)',
                  background: waStatus === 'conectado' ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : waStatus === 'qrcode' || waStatus === 'conectando' ? 'var(--dk-bg-fefce8, #fefce8)' : 'var(--dk-bg-fef2f2, #fef2f2)',
                  border: `1px solid ${waStatus === 'conectado' ? '#bbf7d0' : waStatus === 'qrcode' || waStatus === 'conectando' ? '#fde68a' : '#fecaca'}`,
                }}
              >
                {waStatus === 'conectado' ? <Wifi size={11} /> : <WifiOff size={11} />}
                {waStatus === 'conectado'
                  ? `WhatsApp conectado · ${gruposWa.length} grupo(s)`
                  : waStatus === 'qrcode' || waStatus === 'conectando'
                    ? 'WhatsApp aguardando QR Code'
                    : 'Conectar WhatsApp'}
              </button>
              {(config.razaoSocialConsultor || (config.papelUsuario !== 'gestor' && config.gestorNome)) && (
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 'min(420px, 100%)' }}>
                  {config.razaoSocialConsultor || ''}
                  {config.papelUsuario !== 'gestor' && config.gestorNome ? `${config.razaoSocialConsultor ? ' · ' : ''}Gestor: ${config.gestorNome}` : ''}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className={styles.actions}>
          {gerenciaEquipe && <ConsorcioEquipe titular={perfil === 'titular'} />}
          {perfil && perfil !== 'titular' && <span className="cli-filter-pill">{perfil === 'administrador' ? 'Administrador' : perfil === 'financeiro' ? 'Financeiro' : 'Relacionamento'}</span>}
          <button
            type="button"
            onClick={() => {
              carregar();
              consultarWhatsApp();
              carregarGruposWa();
            }}
            className="btn btn-secondary"
            style={{ height: 36, width: 36, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            title="Atualizar carteira e grupos"
            aria-label="Atualizar carteira e grupos"
          >
            <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
          </button>
          {!usuarioSomenteConsorcio && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 36, padding: '0 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={alternarTelaDedicada}
              title={telaDedicada ? 'Mostrar menu lateral do sistema' : 'Abrir Consórcios em tela cheia'}
            >
              {telaDedicada ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              {telaDedicada ? 'Menu' : 'Tela cheia'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 36, padding: '0 16px', fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 7 }}
            onClick={() => {
              setAba('boletos');
              setTimeout(() => fileInputRef.current?.click(), 60);
            }}
          >
            <Upload size={15} /> Importar boletos
          </button>
          {(usuarioSomenteConsorcio || telaDedicada) && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 36, padding: '0 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--red)' }}
              onClick={sairConta}
              title="Sair da conta"
            >
              <LogOut size={14} /> Sair
            </button>
          )}
        </div>
      </header>

      {/* Abas: ficam presas no topo ao rolar a página */}
      <nav ref={navRef} className={styles.tabs} aria-label="Seções do consórcio">
        {[
          { id: 'boletos', label: 'Boletos', icon: FileSpreadsheet, badge: previewBoletos.length > 0 ? String(previewBoletos.length) : '' },
          { id: 'carteira', label: 'Clientes e cotas', icon: Users, badge: clientes.length > 0 ? String(clientes.length) : '' },
          { id: 'relacionamento', label: 'Relacionamento', icon: Cake, badge: String(clientes.filter(c => c.aniversario?.slice(5) === hojePainel.slice(5)).length || '') },
          { id: 'assembleia', label: 'Assembleia', icon: CalendarCheck2, badge: '' },
          { id: 'comunicados', label: 'Comunicados', icon: Megaphone, badge: comHaEnvioEmAndamento ? '…' : '' },
          { id: 'whatsapp', label: 'WhatsApp', icon: WhatsAppIcon, badge: '' },
          { id: 'agenda', label: 'Agenda', icon: Video, badge: reunioesAbertas > 0 ? String(reunioesAbertas) : '' },
          { id: 'simulador', label: 'Simulador e radar', icon: TrendingUp, badge: radarCarteira.oportunidades.length > 0 ? String(radarCarteira.oportunidades.length) : '' },
          { id: 'nfse', label: 'NFS-e', icon: ReceiptText, badge: '' },
        ].filter(tab => financeiro || tab.id !== 'nfse').map((tab) => {
          const Icon = tab.icon;
          const ativo = aba === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAba(tab.id as any)}
              aria-current={ativo ? 'page' : undefined}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className={styles.badge}>
                  {tab.badge}
                </span>
              )}
              {tab.id === 'whatsapp' && (
                <span aria-hidden style={{ width: 7, height: 7, borderRadius: 99, background: waStatus === 'conectado' ? '#16a34a' : '#dc2626' }} />
              )}
            </button>
          );
        })}
      </nav>

      {erroCarteira ? <section role="alert" className="cli-card" style={{ padding: 24 }}>
        <strong>Carteira indisponível</strong>
        <p>{erroCarteira}</p>
        <button type="button" className="btn btn-primary" onClick={() => carregar()}>Tentar novamente</button>
      </section> : <>
      {/* Primeiros passos: some quando tudo estiver pronto (ou quando o consultor fechar) */}
      {aba === 'boletos' && !carregando && config.papelUsuario !== 'gestor' && !ocultarPrimeirosPassos && passosPendentes > 0 && (
        <div className="cli-appt-group">
          <div className="cli-appt-group-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              Primeiros passos · {primeirosPassos.length - passosPendentes} de {primeirosPassos.length} prontos
            </span>
            <button
              type="button"
              className="cli-icon-action"
              style={{ height: 28 }}
              onClick={() => {
                setOcultarPrimeirosPassos(true);
                try {
                  localStorage.setItem('consorcio_primeiros_passos_oculto', '1');
                } catch {}
              }}
            >
              Ocultar
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))', gap: 8, padding: '10px 16px 14px' }}>
            {primeirosPassos.map((p, n) => (
              <button
                key={p.id}
                type="button"
                onClick={p.acao}
                disabled={p.feito}
                style={{
                  textAlign: 'left',
                  display: 'flex',
                  gap: 9,
                  alignItems: 'flex-start',
                  padding: '9px 11px',
                  borderRadius: 10,
                  border: `1px solid ${p.feito ? '#bbf7d0' : 'var(--border, #e6e4de)'}`,
                  background: p.feito ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : 'var(--bg-card, var(--dk-bg-ffffff, #fff))',
                  cursor: p.feito ? 'default' : 'pointer',
                }}
              >
                {p.feito ? (
                  <CheckCircle2 size={16} color="#16a34a" style={{ flexShrink: 0, marginTop: 1 }} />
                ) : (
                  <span
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 99,
                      border: '1.5px solid var(--accent, #600000)',
                      color: 'var(--accent, var(--dk-tx-600000, #600000))',
                      fontSize: 10,
                      fontWeight: 700,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: 1,
                    }}
                  >
                    {n + 1}
                  </span>
                )}
                <span>
                  <span style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: p.feito ? 'var(--dk-tx-15803d, #15803d)' : 'var(--text-primary)' }}>{p.titulo}</span>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1, lineHeight: 1.35 }}>{p.detalhe}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Barra de Equipe (visível para Gestor de Consórcios) */}
      {config.papelUsuario === 'gestor' && (
        <div className="cli-toolbar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10, padding: '10px 16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
              Visão do Gestor:
            </span>
            {equipeResumo.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setFiltroGestorVendedorId('');
                    carregar('');
                    carregarGruposWa('');
                  }}
                  className={`cli-filter-pill${!filtroGestorVendedorId ? ' solid-active' : ''}`}
                  style={{ height: 30, fontSize: 12 }}
                >
                  Toda a Equipe ({equipeResumo.length})
                </button>
                {equipeResumo.map((ev) => (
                  <button
                    key={ev.userId}
                    type="button"
                    onClick={() => {
                      setFiltroGestorVendedorId(ev.userId);
                      carregar(ev.userId);
                      carregarGruposWa(ev.userId);
                    }}
                    className={`cli-filter-pill${filtroGestorVendedorId === ev.userId ? ' solid-active' : ''}`}
                    style={{ height: 30, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {ev.nome} · {ev.totalClientes} cli. ({fmtBRL(ev.volumeCartas)})
                  </button>
                ))}
              </>
            )}
            {financeiro && <button
              type="button"
              onClick={() => setMostrarModalEquipeGestor(true)}
              className="btn btn-secondary"
              style={{ height: 30, fontSize: 12, marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5 }}
            >
              <Users size={13} /> Marcar Consultores da Minha Gestão ({equipeGestorSel.length})
            </button>}
          </div>
          {filtroGestorVendedorId && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                padding: '7px 12px',
                borderRadius: 8,
                background: 'rgba(96, 0, 0, 0.06)',
                border: '1px solid rgba(96, 0, 0, 0.16)',
                fontSize: 12.5,
              }}
            >
              <span>
                Visualizando a tela do consultor:{' '}
                <strong>{equipeResumo.find((e) => e.userId === filtroGestorVendedorId)?.nome || 'Consultor'}</strong>
                {' '}· Clientes, cotas, boletos, reuniões e grupos filtrados para este consultor.
              </span>
              <button
                type="button"
                className="cli-icon-action"
                onClick={() => {
                  setFiltroGestorVendedorId('');
                  carregar('');
                  carregarGruposWa('');
                }}
              >
                Voltar para Toda a Equipe
              </button>
            </div>
          )}
        </div>
      )}

      {/* Acompanhamento da equipe (Gestor): WhatsApp, boletos do mês, entregue/visto/pago e fila */}
      {config.papelUsuario === 'gestor' && equipeResumo.length > 0 && !filtroGestorVendedorId && (
        <div className="cli-appt-group">
          <div className="cli-appt-group-head" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>Acompanhamento da equipe · boletos do mês</span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Clique no nome do vendedor acima para abrir a carteira dele</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)' }}>
                  {['Vendedor', 'WhatsApp', 'Clientes', 'Enviados', 'Entregues', 'Vistos', 'Pagos', 'Na fila', 'Erros', 'Último envio'].map((h) => (
                    <th key={h} style={{ padding: '8px 12px', fontWeight: 600, whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {equipeResumo.map((ev) => {
                  const pct = (n?: number) => (ev.boletosEnviadosMes > 0 ? ` (${Math.round(((n || 0) / ev.boletosEnviadosMes) * 100)}%)` : '');
                  return (
                    <tr key={ev.userId} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '8px 12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setFiltroGestorVendedorId(ev.userId);
                            carregar(ev.userId);
                            carregarGruposWa(ev.userId);
                          }}
                          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontWeight: 700, color: 'var(--accent)', textAlign: 'left' }}
                          title={`Abrir tela de ${ev.nome}`}
                        >
                          {ev.nome} ↗
                        </button>
                      </td>
                      <td style={{ padding: '8px 12px', color: ev.whatsappConectado ? 'var(--green, var(--dk-tx-16a34a, #16a34a))' : 'var(--red)' }}>
                        {ev.whatsappConectado ? 'Conectado' : 'Desconectado'}
                      </td>
                      <td style={{ padding: '8px 12px' }}>{ev.totalClientes}</td>
                      <td style={{ padding: '8px 12px' }}>{ev.boletosEnviadosMes}</td>
                      <td style={{ padding: '8px 12px' }}>{ev.boletosEntreguesMes || 0}{pct(ev.boletosEntreguesMes)}</td>
                      <td style={{ padding: '8px 12px' }}>{ev.boletosVistosMes || 0}{pct(ev.boletosVistosMes)}</td>
                      <td style={{ padding: '8px 12px' }}>{ev.boletosPagosMes || 0}{pct(ev.boletosPagosMes)}</td>
                      <td style={{ padding: '8px 12px' }}>{ev.boletosNaFila || 0}</td>
                      <td style={{ padding: '8px 12px', color: (ev.boletosErroMes || 0) > 0 ? 'var(--red)' : undefined }}>{ev.boletosErroMes || 0}</td>
                      <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                        {ev.ultimoEnvio ? new Date(ev.ultimoEnvio).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '8px 18px', fontSize: 11.5, color: 'var(--text-muted)' }}>
            &quot;Visto&quot; depende da confirmação de leitura do WhatsApp do cliente. &quot;Pago&quot; conta quando o cliente manda o comprovante no grupo.
          </div>
        </div>
      )}

      {aba === 'boletos' && <section className={styles.summary} aria-label="Resumo da carteira">
        <div className={styles.metric}>
          <div className={styles.heading}>
            <span className={styles.label}>Crédito em cartas ativas</span>
            <span className="saas-icon-box burgundy">
              <Landmark size={15} />
            </span>
          </div>
          <div className={styles.value}>
            {semCredito && !resumo.carteiraTotalCartas ? 'Não informado' : fmtBRL(resumo.carteiraTotalCartas)}
          </div>
          {semCredito > 0 && <small>{resumo.carteiraTotalCartas > 0 ? 'Total parcial · ' : ''}{semCredito} cota(s) sem crédito informado</small>}
          <div style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
            {fmtBRL(resumo.carteiraParcelasMensal)} por mês · {resumo.totalCotasAtivas} {resumo.totalCotasAtivas === 1 ? 'cota' : 'cotas'}
          </div>
        </div>

        <button type="button" className={styles.metric} onClick={() => setAba('boletos')}>
          <span className={styles.heading}>
            <span className={styles.label}>Boletos enviados no mês</span>
            <span className="saas-icon-box green">
              <Send size={15} />
            </span>
          </span>
          <span className={styles.value}>{resumo.boletosEnviadosMes}</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {previewBoletos.length > 0
              ? `${previewBoletos.length} na fila de conferência`
              : 'Importar e conferir PDFs'}
          </span>
        </button>

        <button type="button"
          className={styles.metric}
          onClick={() => {
            setAba('carteira');
            setFiltroCarteira(resumo.clientesSemGrupo > 0 ? 'sem_grupo' : 'todos');
          }}
        >
          <span className={styles.heading}>
            <span className={styles.label}>Carteira de clientes</span>
            <span className="saas-icon-box burgundy">
              <Users size={15} />
            </span>
          </span>
          <span className={styles.value}>
            {resumo.totalClientes}
            <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-muted)', marginLeft: 8 }}>
              {resumo.totalContempladas} {resumo.totalContempladas === 1 ? 'contemplada' : 'contempladas'}
            </span>
          </span>
          <span style={{ fontSize: 12, color: resumo.clientesSemGrupo > 0 ? 'var(--yellow)' : 'var(--text-muted)' }}>
            {resumo.clientesSemGrupo > 0
              ? `${resumo.clientesSemGrupo} sem grupo no WhatsApp`
              : resumo.totalClientes ? 'Todos com grupo vinculado' : 'Cadastrar clientes'}
          </span>
        </button>

        <button type="button" className={styles.metric} onClick={() => setAba('assembleia')}>
          <span className={styles.heading}>
            <span className={styles.label}>Assembleias (7 dias)</span>
            <span className="saas-icon-box gold">
              <Calendar size={15} />
            </span>
          </span>
          <span className={styles.value}>{resumo.proximasAssembleias}</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Abrir calendário
          </span>
        </button>
      </section>}

      {carregando ? (
        <div className="cli-card" style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)' }}>
          Carregando painel de consórcios...
        </div>
      ) : null}

      {/* ABA 1: IMPORTAR & DISPARAR BOLETOS EM LOTE */}
      {!carregando && aba === 'boletos' && (
        <div className={styles.panel} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Dropzone de Boletos PDF */}
          <div className={styles.pending} aria-label="Pendências da carteira" role="group">
            <strong>Pendências</strong>
            <button onClick={() => abrirPendencia('vencido')}><b>{vencidos.size}</b> Vencidos sem baixa registrada</button>
            <button onClick={() => abrirPendencia('erro')}><b>{boletos.filter(b => b.statusEnvio === 'erro').length}</b> Falhas de envio</button>
            <button onClick={() => { setBuscaCliente(''); setFiltroCarteira('sem_grupo'); setAba('carteira'); }}><b>{resumo.clientesSemGrupo}</b> Clientes sem grupo</button>
          </div>
          {erroConferencia ? <div role="alert" className={styles.pending}>
            Não foi possível verificar os PDFs salvos. Confira o histórico antes de repetir um envio.
            <button onClick={() => consultarConferencia()}>Consultar novamente</button>
          </div> : pendentesConferencia.length > 0 && <div className={styles.pending}>
            <strong>{pendentesConferencia.length} PDF(s) salvos para conferência</strong>
            <span>Ao retomar, confira novamente o cliente e o grupo. Nenhum envio será iniciado.</span>
            <button disabled={analisandoLote || disparandoLote}
              onClick={() => processarArquivosBoletos([], pendentesConferencia.slice(0, 700))}>Retomar conferência</button>
          </div>}
          <div
            className={`${styles.upload} cli-dropzone${dragAtivo ? ' active' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragAtivo(true);
            }}
            onDragLeave={() => setDragAtivo(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragAtivo(false);
              if (e.dataTransfer.files?.length) processarArquivosBoletos(e.dataTransfer.files);
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: '1 1 340px', minWidth: 0 }}>
              <span className="saas-icon-box gold" style={{ width: 44, height: 44, borderRadius: 12, flexShrink: 0 }}>
                <FileText size={22} />
              </span>
              <div>
                <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                  {dragAtivo ? 'Solte os PDFs aqui' : 'Importar boletos em lote'}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>
                  Os PDFs ficam salvos na sua conta para conferência. Ajustes e marcações são temporários. Só você confirma o envio.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files?.length) processarArquivosBoletos(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={analisandoLote}
                onClick={() => fileInputRef.current?.click()}
                className="btn btn-primary"
                style={{ fontWeight: 600, fontSize: 13 }}
              >
                <Upload size={14} /> {analisandoLote ? 'Identificando boletos...' : 'Selecionar PDFs'}
              </button>
              {gruposWa.length === 0 && (
                <button
                  type="button"
                  onClick={abrirConexao}
                  className="btn btn-secondary"
                  style={{ fontSize: 13 }}
                >
                  <QrCode size={14} /> Conectar WhatsApp
                </button>
              )}
            </div>
          </div>

          {/* Fila de Conferência & Disparo em 1 Clique */}
          {previewBoletos.length > 0 && (
            <div className="cli-appt-group">
              <div className="cli-appt-group-head" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Conferência de Boletos ({previewBoletos.length})
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--text-muted)', marginLeft: 10 }}>
                    {qtdProntosEnvio} pronto(s) para envio nos grupos
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    disabled={analisandoLote || disparandoLote}
                    onClick={() => removerPrevia(previewBoletos)}
                    className="cli-icon-action"
                    style={{ height: 32 }}
                  >
                    Remover PDFs abertos
                  </button>
                  <button
                    type="button"
                    disabled={analisandoLote || disparandoLote || qtdProntosEnvio === 0}
                    onClick={() => dispararLoteSelecionado()}
                    className="btn btn-primary"
                    style={{ height: 34, padding: '0 16px', fontSize: 13, fontWeight: 600 }}
                  >
                    <Send size={14} />{' '}
                    {disparandoLote
                      ? 'Colocando na fila...'
                      : `Conferir ${qtdProntosEnvio} ${qtdProntosEnvio === 1 ? 'boleto' : 'boletos'}`}
                  </button>
                </div>
              </div>

              {alertasCotasFaltantes.length > 0 && (
                <div
                  style={{
                    padding: '10px 18px',
                    background: 'var(--gold-glow)',
                    borderBottom: '1px solid rgba(168, 137, 72, 0.28)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--yellow)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} /> Atenção: existem clientes neste lote com cotas ativas sem boleto importado
                  </div>
                  {alertasCotasFaltantes.map((al) => (
                    <div key={al.clienteId} style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      <strong>{al.clienteNome}</strong> ({al.importadasNoLote}/{al.totalAtivas} no lote) — faltando:{' '}
                      {al.cotasFaltantes
                        .map((ct) => `Gr. ${ct.grupo} · Cota ${ct.cota}${ct.apelido ? ` (${ct.apelido})` : ''}`)
                        .join(', ')}
                    </div>
                  ))}
                </div>
              )}

              <div>
                {previewBoletos.map((item) => {
                  const badgeCor =
                    item.confianca === 'alta'
                      ? { bg: 'var(--green-bg)', color: 'var(--green)', border: 'var(--green-border)', label: 'Identificado' }
                      : item.confianca === 'media'
                        ? { bg: 'var(--yellow-bg)', color: 'var(--yellow)', border: 'rgba(180,83,9,0.28)', label: 'Revisar' }
                        : { bg: 'var(--red-bg)', color: 'var(--red)', border: 'var(--red-border)', label: 'Não identificado' };

                  return (
                    <div key={item.tempId} className="cli-appt-row" style={{ alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: '1 1 320px', minWidth: 250 }}>
                        <input
                          type="checkbox"
                          checked={item.selecionado}
                          disabled={!item.destinoJid}
                          onChange={(e) =>
                            setPreviewBoletos((prev) =>
                              prev.map((p) => (p.tempId === item.tempId ? { ...p, selecionado: e.target.checked } : p))
                            )
                          }
                          style={{ marginTop: 4, width: 16, height: 16, cursor: 'pointer' }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                              {item.arquivoNome}
                            </span>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 8px',
                                borderRadius: 99,
                                background: badgeCor.bg,
                                color: badgeCor.color,
                                border: `1px solid ${badgeCor.border}`,
                              }}
                            >
                              {badgeCor.label}
                            </span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontVariantNumeric: 'tabular-nums' }}>
                            <span>Pagador PDF: <strong>{item.pagadorExtraido || 'Não lido'}</strong></span>
                            {item.valor > 0 && <span>Valor: <strong>{fmtBRL(item.valor)}</strong></span>}
                            {item.vencimento && <span>Venc.: <strong>{item.vencimento.split('-').reverse().join('/')}</strong></span>}
                            {(item.grupo || item.cota) && (
                              <span>
                                G {item.grupo || '-'} · C {item.cota || '-'}
                                {item.cotaApelido ? ` (${item.cotaApelido})` : ''}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                            {item.motivoMatch}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 8, flex: '1 1 360px', alignItems: 'end' }}>
                        <div>
                          <label className="cli-field-label">Cliente da Carteira</label>
                          <select
                            className="form-control"
                            style={{ height: 34, fontSize: 12.5 }}
                            value={item.clienteId}
                            onChange={(e) => alterarClienteNoPreview(item.tempId, e.target.value)}
                          >
                            <option value="">Selecionar cliente...</option>
                            {clientes.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nome}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="cli-field-label">Grupo WhatsApp Destino</label>
                          <select
                            className="form-control"
                            style={{ height: 34, fontSize: 12.5 }}
                            value={item.destinoJid}
                            onChange={(e) => alterarGrupoNoPreview(item.tempId, e.target.value)}
                          >
                            <option value="">Selecionar grupo...</option>
                            {item.destinoJid && !gruposWa.some((g) => g.jid === item.destinoJid) && (
                              <option value={item.destinoJid}>{item.destinoNome || item.destinoJid}</option>
                            )}
                            {gruposWa.map((g) => (
                              <option key={g.jid} value={g.jid}>
                                {g.nome}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={analisandoLote || disparandoLote}
                        onClick={() => removerPrevia([item])}
                        className="cli-icon-action danger"
                        style={{ width: 32, height: 32, padding: 0, alignSelf: 'center' }}
                        title="Remover da conferência"
                        aria-label="Remover da conferência"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Andamento dos lotes (fila do servidor) */}
          {andamentoLotes && andamentoLotes.lotes.length > 0 && (
            <div className="cli-appt-group">
              <div className="cli-appt-group-head" style={{ flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>Envios em lote</span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {temLoteNaFila
                    ? andamentoLotes.horarioPermite
                      ? 'Enviando aos poucos para não bloquear o WhatsApp'
                      : 'Pausado: os envios acontecem de segunda a sábado, das 8h às 20h'
                    : 'Últimos 30 dias'}
                </span>
              </div>
              {andamentoLotes.lotes.map((l) => {
                const feitos = l.enviados + l.erros + l.cancelados;
                const pct = l.total > 0 ? Math.round((feitos / l.total) * 100) : 0;
                return (
                  <div key={l.loteId} className="cli-appt-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                        {!l.meu && <span style={{ color: 'var(--text-muted)' }}>{equipeResumo.find((e) => e.userId === l.donoUserId)?.nome || 'Vendedor'} · </span>}
                        Lote de {l.criadoEm ? new Date(l.criadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''} · {l.total} boleto(s)
                      </div>
                      <div style={{ height: 6, background: 'var(--border)', borderRadius: 4, marginTop: 6, overflow: 'hidden' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent, #2563eb)' }} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 5, display: 'flex', flexWrap: 'wrap', gap: '2px 12px', fontVariantNumeric: 'tabular-nums' }}>
                        <span>Enviados: {l.enviados}</span>
                        {l.naFila > 0 && <span>Na fila: {l.naFila}</span>}
                        <span>Entregues: {l.entregues}</span>
                        <span>Vistos: {l.vistos}</span>
                        {l.erros > 0 && <span style={{ color: 'var(--red)' }}>Erros: {l.erros}</span>}
                        {l.cancelados > 0 && <span>Cancelados: {l.cancelados}</span>}
                      </div>
                    </div>
                    {l.naFila > 0 && l.meu && (
                      <button type="button" className="cli-icon-action" style={{ height: 32 }} onClick={() => cancelarLote(l.loteId)}>
                        Cancelar restantes
                      </button>
                    )}
                  </div>
                );
              })}
              <div style={{ padding: '8px 18px', fontSize: 11.5, color: 'var(--text-muted)' }}>
                &quot;Visto&quot; depende da confirmação de leitura do WhatsApp: quem desligou os tiques azuis aparece só como entregue.
              </div>
            </div>
          )}

          {/* Histórico de Envios */}
          <section ref={historicoRef} tabIndex={-1} className={styles.history} aria-label="Histórico de boletos">
            <div className={styles.historyHead}>
              <div>
                <h2>Histórico de boletos</h2>
                <span aria-live="polite">{historicoVisivel.length} de {boletos.length} registros</span>
              </div>
              {boletos.length > 0 && (
                <div className={styles.filters}>
                  <label>
                    <Search size={16} aria-hidden />
                    <input type="search" aria-label="Buscar por cliente, grupo ou arquivo" placeholder="Cliente, grupo ou arquivo"
                      value={buscaHistorico} onChange={e => setBuscaHistorico(e.target.value)} />
                  </label>
                  <select aria-label="Filtrar por situação do envio" value={statusHistorico} onChange={e => setStatusHistorico(e.target.value)}>
                    <option value="">Todos os envios</option>
                    <option value="vencido">Vencidos sem baixa</option>
                    <option value="fila">Na fila</option>
                    <option value="pendente">Pendentes</option>
                    <option value="enviado">Enviados</option>
                    <option value="erro">Com erro</option>
                    <option value="cancelado">Cancelados</option>
                  </select>
                </div>
              )}
            </div>
            {historicoVisivel.length === 0 ? (
              <div className={styles.empty}>
                <FileSpreadsheet size={26} aria-hidden />
                {boletos.length ? <>
                  Nenhum boleto corresponde à busca.
                  <button type="button" className="btn btn-secondary" onClick={() => { setBuscaHistorico(''); setStatusHistorico(''); }}>Limpar filtros</button>
                </> : 'Os boletos aparecerão aqui após o primeiro envio.'}
              </div>
            ) : (
              <div>
                {historicoVisivel.map((b) => (
                  <div key={b.id} className={styles.historyRow}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
                          {b.clienteNome || b.pagadorExtraido || b.arquivoNome}
                        </span>
                        <span
                          className={`saas-delta-pill ${b.statusEnvio === 'enviado' ? 'up' : b.statusEnvio === 'erro' ? 'down' : 'neutral'}`}
                        >
                          {b.statusEnvio === 'enviado'
                            ? b.lidoEm
                              ? (() => {
                                  const tel8 = (clientes.find((c) => c.id === b.clienteId)?.telefone || '').replace(/\D/g, '').slice(-8);
                                  const quem = String(b.lidoPor || '').split(',').filter(Boolean);
                                  if (tel8 && quem.some((q) => q.endsWith(tel8))) return '👁 Visto pelo cliente';
                                  return quem.length > 1 ? `👁 Visto por ${quem.length}` : '👁 Visto';
                                })()
                              : b.entregueEm
                                ? '✓✓ Entregue'
                                : '✓ Enviado'
                            : b.statusEnvio === 'erro'
                              ? 'Erro'
                              : b.statusEnvio === 'fila'
                                ? 'Na fila'
                                : b.statusEnvio === 'cancelado' ? 'Cancelado' : 'Pendente'}
                        </span>
                        {b.pagoEm && <span className="saas-delta-pill up">Pago</span>}
                        {vencidos.has(b.id) && <span className="saas-delta-pill down">Vencido sem baixa</span>}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontVariantNumeric: 'tabular-nums' }}>
                        <span>{b.arquivoNome}</span>
                        {b.vencimento && <span>Venc. {b.vencimento.split('-').reverse().join('/')}</span>}
                        {b.destinoNome && <span>Grupo: {b.destinoNome}</span>}
                      </div>
                      {b.erroEnvio && (
                        <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 3 }}>{b.erroEnvio}</div>
                      )}
                    </div>
                    <strong className={styles.amount}>{b.valor > 0 ? fmtBRL(b.valor) : '—'}</strong>
                    <div className={styles.rowActions}>
                      {!b.pagoEm && b.statusEnvio === 'enviado' && b.destinoJid.endsWith('@g.us') && textoLembreteManual(b.vencimento, b.valor) && (
                        <button type="button" className="cli-icon-action" style={{ color: 'var(--dk-tx-600000, #600000)' }}
                          disabled={!!lembrando || lembrados.includes(b.id)}
                          onClick={() => lembrarVencimento(b)}>
                          <WhatsAppIcon size={15} color="currentColor" />
                          {lembrando === b.id ? 'Enviando…' : lembrados.includes(b.id) ? 'Lembrete solicitado' : 'Lembrar vencimento'}
                        </button>
                      )}
                      {b.linhaDigitavel && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(b.linhaDigitavel);
                            toast.success('Linha digitável copiada!');
                          }}
                          className="cli-icon-action"
                          title="Copiar linha digitável"
                        >
                          <Copy size={12} /> Código
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => excluirRegistro('boleto', b.id)}
                        className="cli-icon-action danger"
                        style={{ width: 30, padding: 0 }}
                        aria-label="Excluir registro de boleto"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {!carregando && aba === 'relacionamento' && (
        <ConsorcioRelacionamento clientes={clientes}
          atualizar={novo => setClientes(lista => lista.map(c => c.id === novo.id ? novo : c))}
          abrir={(chatId, texto) => {
            rascunhoAniversario.current = { chatId, texto };
            setSubAbaWa('central');
            setAba('whatsapp');
          }} />
      )}

      {/* ABA 2: CARTEIRA & COTAS */}
      {!carregando && aba === 'carteira' && (
        <div className={styles.panel} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <EvolucaoConsorcio cotas={cotas} />
          <div className="cli-toolbar" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', flex: '1 1 320px' }}>
              <button
                type="button"
                onClick={() => setSubAbaCarteira('carteira')}
                className={`cli-filter-pill${subAbaCarteira === 'carteira' ? ' solid-active' : ''}`}
              >
                <Users size={13} /> Carteira ({clientes.length})
              </button>
              {financeiro && <button
                type="button"
                onClick={() => setSubAbaCarteira('comissoes')}
                className={`cli-filter-pill${subAbaCarteira === 'comissoes' ? ' solid-active' : ''}`}
              >
                <TrendingUp size={13} /> Comissões &amp; Ranking
              </button>}

              {subAbaCarteira === 'carteira' && (
                <>
                  <div style={{ position: 'relative', flex: '1 1 180px', maxWidth: 260 }}>
                    <Search size={14} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                    <input
                      className="form-control"
                      style={{ paddingLeft: 32, height: 34 }}
                      aria-label="Buscar cliente por nome, CPF, CNPJ, telefone ou grupo"
                      placeholder="Nome, documento, telefone ou grupo"
                      value={buscaCliente}
                      onChange={(e) => setBuscaCliente(e.target.value)}
                    />
                  </div>
                  <select className="form-control" style={{width: 'auto', maxWidth: '100%'}} aria-label="Filtrar carteira por vendedor"
                    value={vendedorCarteira} onChange={e => { setVendedorCarteira(e.target.value); setClienteSelId(''); }}>
                    <option value="">Todos os vendedores</option>
                    {[...new Map(clientes.map(c => [c.vendedorId, c.vendedorNome]))].map(([id,nome]) =>
                      <option value={id} key={id}>{nome || 'Carteira própria'}</option>)}
                  </select>
                  {[
                    { id: 'todos', label: 'Todos' },
                    { id: 'sem_grupo', label: `Sem grupo (${resumo.clientesSemGrupo})` },
                    { id: 'contemplados', label: 'Contemplados' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroCarteira(f.id as any)}
                      className={`cli-filter-pill${filtroCarteira === f.id ? ' active' : ''}`}
                    >
                      {f.label}
                    </button>
                  ))}
                  {resumo.clientesSemGrupo > 0 && (
                    <button
                      type="button"
                      onClick={vincularGruposAutomatico}
                      disabled={vinculandoGrupos}
                      className="cli-filter-pill"
                      title="Procura nos grupos do WhatsApp um grupo com o nome do cliente"
                    >
                      <Wand2 size={12} /> {vinculandoGrupos ? 'Vinculando...' : 'Vincular grupos automaticamente'}
                    </button>
                  )}
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                ref={planilhaInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) lerArquivoPlanilha(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={baixarModeloPlanilha}
                className="cli-icon-action"
                style={{ height: 34, padding: '0 10px' }}
                title="Baixar a planilha modelo (Excel)"
              >
                <FileSpreadsheet size={13} /> Planilha modelo
              </button>
              <button
                type="button"
                onClick={() => planilhaInputRef.current?.click()}
                className="btn btn-secondary"
                style={{ height: 34, padding: '0 12px', fontSize: 12.5, fontWeight: 600 }}
              >
                <Upload size={13} /> Importar Excel/CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubAbaCarteira('carteira');
                  setEditClienteId('');
                  setCliVendedorId(vendedores.some(v => v.id === vendedorCarteira) ? vendedorCarteira : '');
                  setCliNome('');
                  setCliAniversario('');
                  setCliCpf('');
                  setCliTel('');
                  setCliEmail('');
                  setCliGrupoJid('');
                  setCliObs('');
                  setMostrarFormCliente((v) => !v);
                }}
                className="btn btn-primary"
                style={{ height: 34, padding: '0 14px', fontSize: 13, fontWeight: 600 }}
              >
                {mostrarFormCliente ? <X size={15} /> : <UserPlus size={15} />}
                {mostrarFormCliente ? 'Fechar Cadastro' : 'Novo Cliente'}
              </button>
            </div>
          </div>

          {/* Preview de Importação de Planilha Excel/CSV */}
          {planilhaPreview.length > 0 && (
            <div className="cli-appt-group">
              <div className="cli-appt-group-head" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Pré-visualização da Planilha ({planilhaPreview.length} cota(s) detectada(s))
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 10 }}>
                    Mesmo CPF ou nome vira um cliente só com várias cotas. Cliente já cadastrado só ganha o que estiver em branco.
                  </span>
                  {creditos.length > 0 && <details style={{ marginTop: 8 }}>
                    <summary>Conferir {creditos.length} créditos ausentes · {fmtBRL(creditos.reduce((s, c) => s + c.valor, 0))}</summary>
                    <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                      {creditos.map(c => <div key={c.id}>Grupo {c.grupo} · Cota {c.cota} · {fmtBRL(c.valor)}</div>)}
                    </div>
                    <button type="button" disabled={importandoPlanilha || planilhaPreview.length > 5000}
                      className="btn btn-secondary" onClick={completarCreditos}>Completar somente créditos ausentes</button>
                  </details>}
                  {!planilhaPreview.some(l => l.valorCarta > 0) && <p role="status">Sem crédito identificado. Use a coluna “Crédito atualizado”. Lance e parcela não entram no valor da carta.</p>}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setPlanilhaPreview([])}
                    className="cli-icon-action"
                    style={{ height: 32 }}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={importandoPlanilha}
                    onClick={confirmarImportacaoPlanilha}
                    className="btn btn-primary"
                    style={{ height: 32, padding: '0 14px', fontSize: 12.5, fontWeight: 600 }}
                  >
                    {importandoPlanilha ? 'Importando...' : `Confirmar Importação (${planilhaPreview.length})`}
                  </button>
                </div>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th>Linha</th>
                      <th>Cliente</th>
                      <th>Situação</th>
                      <th>CPF/CNPJ</th>
                      <th>Grupo / Cota</th>
                      <th>Carta · Parcela</th>
                      <th>Grupo do WhatsApp</th>
                      <th>Alertas</th>
                      <th aria-label="Remover" />
                    </tr>
                  </thead>
                  <tbody>
                    {planilhaPreview.slice(0, previewPlanilhaLimite).map((row, idx) => {
                      const cpfD = (row.cpfCnpj || '').replace(/\D/g, '');
                      const existente = clientes.find(
                        (c) =>
                          (cpfD.length >= 11 && (c.cpfCnpj || '').replace(/\D/g, '') === cpfD) ||
                          c.nome.trim().toLowerCase() === row.clienteNome.trim().toLowerCase()
                      );
                      const avisos = row.avisos || [];
                      return (
                        <tr key={idx}>
                          <td style={{ color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>{row.linhaPlanilha || idx + 2}</td>
                          <td style={{ fontWeight: 600 }}>{row.clienteNome}</td>
                          <td>
                            {existente ? (
                              <span className="cli-filter-pill" style={{ height: 22, fontSize: 11, cursor: 'default' }}>Já cadastrado</span>
                            ) : (
                              <span className="cli-filter-pill active" style={{ height: 22, fontSize: 11, cursor: 'default' }}>Novo</span>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>{row.cpfCnpj || '—'}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {row.grupo || '—'} / {row.cota || '—'}
                            {row.apelido ? ` (${row.apelido})` : ''}
                          </td>
                          <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                            {fmtBRL(row.valorCarta)} · {fmtBRL(row.valorParcela)}
                          </td>
                          <td>
                            {existente?.whatsappGrupoJid ? (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{existente.whatsappGrupoNome || 'Já vinculado'}</span>
                            ) : gruposWa.length > 0 ? (
                              <select
                                className="form-control"
                                style={{ height: 30, fontSize: 12, minWidth: 170, padding: '0 8px' }}
                                value={row.grupoWhatsappJid || ''}
                                onChange={(e) => {
                                  const g = gruposWa.find((x) => x.jid === e.target.value);
                                  setPlanilhaPreview((prev) =>
                                    prev.map((r, k) =>
                                      k === idx ? { ...r, grupoWhatsappJid: g?.jid || '', grupoWhatsappNome: g?.nome || '' } : r
                                    )
                                  );
                                }}
                              >
                                <option value="">Sem grupo</option>
                                {gruposWa.map((g) => (
                                  <option key={g.jid} value={g.jid}>
                                    {g.nome}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                {row.grupoWhatsappNome ? `${row.grupoWhatsappNome} (conecte o WhatsApp)` : '—'}
                              </span>
                            )}
                          </td>
                          <td style={{ fontSize: 11.5, color: avisos.length ? 'var(--yellow)' : 'var(--text-muted)', minWidth: 160 }}>
                            {avisos.length ? avisos.join(' · ') : 'OK'}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="cli-icon-action"
                              style={{ height: 28, width: 28, padding: 0, justifyContent: 'center' }}
                              title="Tirar esta linha da importação"
                              aria-label="Tirar esta linha da importação"
                              onClick={() => setPlanilhaPreview((prev) => prev.filter((_, k) => k !== idx))}
                            >
                              <X size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {planilhaPreview.length > previewPlanilhaLimite && (
                  <div style={{ padding: '8px 14px', fontSize: 12, color: 'var(--text-muted)', borderTop: '1px solid var(--border-light)' }}>
                    Mostrando {previewPlanilhaLimite} de {planilhaPreview.length} linha(s). Todas entram na importação.{' '}
                    <button
                      type="button"
                      className="cli-icon-action"
                      style={{ height: 26, display: 'inline-flex' }}
                      onClick={() => setPreviewPlanilhaLimite((n) => n + 50)}
                    >
                      Ver mais 50
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-ABA COMISSÕES, RECEBÍVEIS & RANKING */}
          {financeiro && relatorioComissoes && subAbaCarteira === 'comissoes' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="saas-bento-kpi-grid" style={{ marginBottom: 0 }}>
                <div className="saas-obsidian-card">
                  <div className="saas-bento-kpi-top">
                    <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#dfd0ad' }}>
                      Previsão do Mês (Faturar)
                    </span>
                    <span className="saas-icon-box obsidian">
                      <ReceiptText size={15} />
                    </span>
                  </div>
                  <div className="saas-bento-kpi-val" style={{ color: 'var(--dk-tx-4ade80, #4ade80)' }}>
                    {fmtBRL(relatorioComissoes.previsaoMesAtual)}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, color: '#cfcbc1' }}>Base para NFS-e das comissões</span>
                    <button
                      type="button"
                      onClick={() => setAba('nfse')}
                      className="cli-hero-btn gold"
                      style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                    >
                      Emitir NFS-e
                    </button>
                  </div>
                </div>

                <div className="saas-bento-kpi-card">
                  <div className="saas-bento-kpi-top">
                    <span className="saas-bento-kpi-label">Comissão Total Carteira</span>
                    <span className="saas-icon-box gold">
                      <TrendingUp size={15} />
                    </span>
                  </div>
                  <div className="saas-bento-kpi-val">{fmtBRL(relatorioComissoes.comissaoTotalCarteira)}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    A receber futuro: {fmtBRL(relatorioComissoes.comissaoAReceber)}
                  </div>
                </div>

                <div className="saas-bento-kpi-card">
                  <div className="saas-bento-kpi-top">
                    <span className="saas-bento-kpi-label">Comissão Já Realizada</span>
                    <span className="saas-icon-box green">
                      <CheckCircle2 size={15} />
                    </span>
                  </div>
                  <div className="saas-bento-kpi-val" style={{ color: 'var(--green)' }}>
                    {fmtBRL(relatorioComissoes.comissaoRecebida)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Conforme parcelas pagas das cotas
                  </div>
                </div>

                <div className="saas-bento-kpi-card">
                  <div className="saas-bento-kpi-top">
                    <span className="saas-bento-kpi-label">Risco de Estorno</span>
                    <span className="saas-icon-box burgundy">
                      <AlertTriangle size={15} />
                    </span>
                  </div>
                  <div className="saas-bento-kpi-val" style={{ color: relatorioComissoes.cotasEmRiscoEstorno > 0 ? 'var(--red)' : 'var(--text-primary)' }}>
                    {fmtBRL(relatorioComissoes.riscoEstornoValor)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {relatorioComissoes.cotasEmRiscoEstorno} cota(s) em atraso ou &lt; 3 pagas
                  </div>
                </div>
              </div>

              <div className="cli-appt-group">
                <div className="cli-appt-group-head">
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Ranking de Produção &amp; Comissões ({relatorioComissoes.rankingVendedores.length})
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Comissão padrão 1,5% quando não informada na cota
                  </span>
                </div>
                {relatorioComissoes.rankingVendedores.length === 0 ? (
                  <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                    Nenhuma cota ativa para calcular comissões ainda.
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%' }}>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Consultor / Vendedor</th>
                          <th>Cotas</th>
                          <th>Volume em Cartas</th>
                          <th>Comissão Total</th>
                          <th>Realizada</th>
                          <th>Previsão Mês</th>
                        </tr>
                      </thead>
                      <tbody>
                        {relatorioComissoes.rankingVendedores.map((v, idx) => (
                          <tr key={v.vendedorNome}>
                            <td style={{ fontWeight: 700, color: idx === 0 ? 'var(--gold)' : 'var(--text-muted)' }}>
                              {idx + 1}º
                            </td>
                            <td style={{ fontWeight: 600 }}>{v.vendedorNome}</td>
                            <td>{v.qtdCotas}</td>
                            <td>{fmtBRL(v.volumeCartas)}</td>
                            <td style={{ fontWeight: 600 }}>{fmtBRL(v.comissaoTotal)}</td>
                            <td style={{ color: 'var(--green)' }}>{fmtBRL(v.comissaoRecebida)}</td>
                            <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{fmtBRL(v.comissaoMesAtual)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {relatorioComissoes.itensPorCota.length > 0 && (
                <div className="cli-appt-group">
                  <div className="cli-appt-group-head">
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Controle de Comissões por Cota ({relatorioComissoes.itensPorCota.length})
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      13 meses: 1º pagto é carência, 2º ao 13º libera 1/12 por pagamento (ou À vista 1x)
                    </span>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table" style={{ width: '100%', fontVariantNumeric: 'tabular-nums' }}>
                      <thead>
                        <tr>
                          <th>Cliente · Cota</th>
                          <th>Consultor</th>
                          <th>Forma</th>
                          <th>Parcelas Liberadas</th>
                          <th>Total</th>
                          <th>Já Realizada</th>
                          <th>A Receber</th>
                          <th>Próx. Pagto</th>
                        </tr>
                      </thead>
                      <tbody>
                        {relatorioComissoes.itensPorCota.map((it) => (
                          <tr key={it.cotaId}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{it.clienteNome}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                Grupo {it.grupo || '—'} · Cota {it.cota || '—'}
                              </div>
                            </td>
                            <td>{it.vendedorNome}</td>
                            <td>
                              <span className="saas-delta-pill neutral" style={{ fontSize: 11 }}>
                                {it.modalidadeLabel}
                              </span>
                            </td>
                            <td>
                              <strong>{it.parcelasComissaoPagas}/{it.totalParcelasComissao}</strong>
                              <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 6 }}>
                                ({it.parcelasClientePagas} cli.)
                              </span>
                              {it.aguardandoCarencia1a && (
                                <div style={{ fontSize: 11, color: 'var(--dk-tx-b45309, #b45309)' }}>Aguardando 1ª parcela</div>
                              )}
                            </td>
                            <td style={{ fontWeight: 600 }}>{fmtBRL(it.comissaoTotal)}</td>
                            <td style={{ color: 'var(--green)', fontWeight: 600 }}>{fmtBRL(it.comissaoRecebida)}</td>
                            <td>{fmtBRL(it.comissaoAReceber)}</td>
                            <td style={{ fontWeight: 700, color: 'var(--accent)' }}>{fmtBRL(it.proximaParcelaComissao)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {subAbaCarteira === 'carteira' && mostrarFormCliente && (
            <form onSubmit={salvarCliente} className="cli-card">
              <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12 }}>
                {editClienteId ? 'Editar Cliente da Carteira' : 'Cadastrar Cliente de Consórcio'}
              </div>

              <div className="cli-form-section-title">Dados do Cliente</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 195px), 1fr))', gap: 12, alignItems: 'end' }}>
                <div>
                  <label className="cli-field-label">Nome completo / Razão Social *</label>
                  <input className="form-control" required placeholder="Ex: João Carlos Silva" value={cliNome} onChange={(e) => setCliNome(e.target.value)} />
                </div>
                <label className="cli-field-label">Vendedor
                  <select className="form-control" value={cliVendedorId} onChange={e => setCliVendedorId(e.target.value)}>
                    <option value="">Carteira própria</option>
                    {vendedores.filter(v => v.ativo).map(v => <option key={v.id} value={v.id}>{v.nome}</option>)}
                  </select>
                </label>
                <div>
                  <label className="cli-field-label">CPF ou CNPJ</label>
                  <input className="form-control" placeholder="000.000.000-00" value={cliCpf} onChange={(e) => setCliCpf(e.target.value)} />
                </div>
                <label className="cli-field-label">
                  {cliCpf.replace(/\D/g, '').length === 14 ? 'Aniversário da empresa' : 'Data de nascimento'} (opcional)
                  <input className="form-control" type="date" max={hojePainel} value={cliAniversario}
                    onChange={e => setCliAniversario(e.target.value)} />
                </label>
                <div>
                  <label className="cli-field-label">WhatsApp com DDD</label>
                  <input className="form-control" placeholder="46999998888" value={cliTel} onChange={(e) => setCliTel(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">E-mail</label>
                  <input className="form-control" type="email" placeholder="cliente@email.com" value={cliEmail} onChange={(e) => setCliEmail(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">Grupo WhatsApp (boletos)</label>
                  <select className="form-control" value={cliGrupoJid} onChange={(e) => setCliGrupoJid(e.target.value)}>
                    <option value="">Vincular depois...</option>
                    {gruposWa.map((g) => (
                      <option key={g.jid} value={g.jid}>
                        {g.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="cli-field-label">Observações</label>
                  <input className="form-control" placeholder="Objetivo da carta, estratégia..." value={cliObs} onChange={(e) => setCliObs(e.target.value)} />
                </div>
              </div>

              {!editClienteId && (
                <div style={{ marginTop: 18 }}>
                  <div className="cli-form-section-title">
                    Dados da Cota / Consórcio (opcional)
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))', gap: 12, alignItems: 'end' }}>
                    <div>
                      <label className="cli-field-label">Tipo de Consórcio</label>
                      <select className="form-control" value={cotaTipoBem} onChange={(e) => setCotaTipoBem(e.target.value as TipoBemConsorcio)}>
                        {Object.entries(TIPO_BEM_LABEL).map(([k, lbl]) => (
                          <option key={k} value={k}>{lbl}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="cli-field-label">Consorciadora</label>
                      <input
                        className="form-control"
                        placeholder={config.consorciadoraNome || 'Ex: Porto Seguro, Ademicon'}
                        value={cotaAdmin || config.consorciadoraNome}
                        onChange={(e) => setCotaAdmin(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="cli-field-label">Grupo</label>
                      <input className="form-control" placeholder="Ex: 1045" value={cotaGrupo} onChange={(e) => setCotaGrupo(e.target.value)} />
                    </div>
                    <div>
                      <label className="cli-field-label">Cota(s)</label>
                      <input className="form-control" placeholder="088 ou 088, 089" value={cotaNumero} onChange={(e) => setCotaNumero(e.target.value)} />
                    </div>
                    <div>
                      <label className="cli-field-label">Objetivo / Apelido</label>
                      <input className="form-control" placeholder="Ex: Apto Praia" value={cotaApelido} onChange={(e) => setCotaApelido(e.target.value)} />
                    </div>
                    <div>
                      <label className="cli-field-label">Valor da Carta (R$)</label>
                      <input className="form-control" placeholder="400.000,00" value={cotaValorCarta} onChange={(e) => setCotaValorCarta(e.target.value)} />
                    </div>
                    <div>
                      <label className="cli-field-label">Parcela Mensal (R$)</label>
                      <input className="form-control" placeholder="2.450,00" value={cotaValorParcela} onChange={(e) => setCotaValorParcela(e.target.value)} />
                    </div>
                    <div>
                      <label className="cli-field-label">Dia Vencimento</label>
                      <input className="form-control" type="number" min={1} max={31} value={cotaDiaVenc} onChange={(e) => setCotaDiaVenc(e.target.value)} />
                    </div>
                    <div>
                      <label className="cli-field-label">Dia Assembleia</label>
                      <input className="form-control" type="number" min={1} max={31} value={cotaDiaAss} onChange={(e) => setCotaDiaAss(e.target.value)} />
                    </div>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" disabled={salvando} className="btn btn-primary" style={{ fontWeight: 600, fontSize: 13 }}>
                  {salvando ? 'Salvando...' : editClienteId ? 'Salvar Alterações' : 'Salvar Cliente e Cota'}
                </button>
              </div>
            </form>
          )}

          {/* Master-Detail: Clientes -> Cotas */}
          {subAbaCarteira === 'carteira' && (
          <div className="cli-master-detail">
            <div className="cli-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em', color: 'var(--text-muted)', marginBottom: 12 }}>
                Clientes ({clientesFiltrados.length})
              </div>
              {clientesFiltrados.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  Nenhum cliente encontrado.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 560, overflowY: 'auto' }}>
                  {clientesFiltrados.map((c) => {
                    const ativo = clienteSelId === c.id;
                    const qtdCotas = cotas.filter((ct) => ct.clienteId === c.id).length;
                    return (
                      <div
                        key={c.id}
                        onClick={() => setClienteSelId(c.id)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 11,
                          border: ativo ? '1.5px solid var(--accent)' : '1px solid var(--border-light)',
                          background: ativo ? 'var(--accent-glow)' : 'var(--bg-card)',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 10,
                              background: ativo ? 'var(--accent)' : 'var(--bg-secondary)',
                              color: ativo ? '#ffffff' : 'var(--text-primary)',
                              fontSize: 12.5,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {iniciaisNome(c.nome)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {c.nome}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                              {qtdCotas} cota(s) · {c.cpfCnpj || 'Sem CPF/CNPJ'}
                              {c.vendedorNome ? ` · Vend.: ${c.vendedorNome}` : ''}
                            </div>
                            <div style={{ fontSize: 11.5, marginTop: 2, color: c.whatsappGrupoJid ? 'var(--green)' : 'var(--yellow)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {c.whatsappGrupoJid ? `Grupo: ${c.whatsappGrupoNome || 'Vinculado'}` : 'Sem grupo WhatsApp'}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditClienteId(c.id);
                              setCliVendedorId(c.vendedorId === c.donoUserId ? '' : c.vendedorId);
                              setCliNome(c.nome);
                              setCliAniversario(c.aniversario || '');
                              setCliCpf(c.cpfCnpj);
                              setCliTel(c.telefone);
                              setCliEmail(c.email);
                              setCliGrupoJid(c.whatsappGrupoJid);
                              setCliObs(c.observacoes);
                              setMostrarFormCliente(true);
                            }}
                            className="cli-icon-action"
                            style={{ width: 28, height: 28, padding: 0 }}
                            title="Editar cliente"
                          >
                            <Edit3 size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              excluirRegistro('cliente', c.id);
                            }}
                            className="cli-icon-action danger"
                            style={{ width: 28, height: 28, padding: 0 }}
                            title="Excluir cliente"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="cli-card">
              {!clienteSel ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
                  Selecione ou cadastre um cliente para gerenciar suas cotas e vincular o grupo de WhatsApp para disparo de boletos.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div style={{ padding: 16, borderRadius: 12, background: 'var(--bg-card2)', border: '1px solid var(--border-light)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)' }}>{clienteSel.nome}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 10, fontVariantNumeric: 'tabular-nums' }}>
                        {clienteSel.cpfCnpj && <span>{clienteSel.cpfCnpj}</span>}
                        {clienteSel.telefone && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Phone size={12} /> {clienteSel.telefone}
                          </span>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ minWidth: 220 }}>
                        <label className="cli-field-label">Grupo WhatsApp para Boletos</label>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <select
                            className="form-control"
                            style={{ height: 34, fontSize: 12.5, flex: 1 }}
                            value={clienteSel.whatsappGrupoJid}
                            onChange={(e) => vincularGrupoRapido(clienteSel.id, e.target.value)}
                          >
                            <option value="">
                              {carregandoGrupos
                                ? 'Carregando grupos...'
                                : gruposWa.length === 0
                                  ? waStatus === 'conectado'
                                    ? 'Nenhum grupo encontrado'
                                    : 'Sem grupo (WhatsApp desconectado)'
                                  : 'Sem grupo vinculado'}
                            </option>
                            {clienteSel.whatsappGrupoJid && !gruposWa.some((g) => g.jid === clienteSel.whatsappGrupoJid) && (
                              <option value={clienteSel.whatsappGrupoJid}>
                                {clienteSel.whatsappGrupoNome || clienteSel.whatsappGrupoJid}
                              </option>
                            )}
                            {gruposWa.map((g) => (
                              <option key={g.jid} value={g.jid}>
                                {g.nome}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              consultarWhatsApp();
                              carregarGruposWa();
                            }}
                            disabled={carregandoGrupos}
                            title="Sincronizar grupos do WhatsApp"
                            className="btn btn-secondary"
                            style={{ height: 34, width: 34, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                          >
                            <RefreshCw size={13} className={carregandoGrupos ? 'animate-spin' : ''} />
                          </button>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (mostrarFormCota) {
                            setMostrarFormCota(false);
                            limparFormCota();
                          } else {
                            limparFormCota();
                            setMostrarFormCota(true);
                          }
                        }}
                        className="btn btn-primary"
                        style={{ height: 34, padding: '0 14px', fontSize: 12.5, fontWeight: 600 }}
                      >
                        {mostrarFormCota ? <X size={14} /> : <Plus size={14} />}
                        {mostrarFormCota ? 'Fechar' : 'Nova Cota'}
                      </button>
                    </div>
                  </div>

                  {/* Resumo Consolidado Multi-Cota do Cliente */}
                  {resumoCotasCliente.total > 0 && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))', gap: 10 }}>
                      <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg-card2)', border: '1px solid var(--border-light)' }}>
                        <div className="cli-field-label" style={{ marginBottom: 2 }}>Total em Cartas</div>
                        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {resumoCotasCliente.semCredito && !resumoCotasCliente.totalCartas ? 'Não informado' : fmtBRL(resumoCotasCliente.totalCartas)}
                          {resumoCotasCliente.semCredito > 0 && resumoCotasCliente.totalCartas > 0 && ' (parcial)'}
                        </div>
                      </div>
                      <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg-card2)', border: '1px solid var(--border-light)' }}>
                        <div className="cli-field-label" style={{ marginBottom: 2 }}>Parcelas / Mês</div>
                        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
                          {fmtBRL(resumoCotasCliente.totalParcelas)}
                        </div>
                      </div>
                      <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg-card2)', border: '1px solid var(--border-light)' }}>
                        <div className="cli-field-label" style={{ marginBottom: 2 }}>Cotas</div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {resumoCotasCliente.total}{' '}
                          <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>
                            ({resumoCotasCliente.ativas} atv · {resumoCotasCliente.contempladas} cont.)
                          </span>
                        </div>
                      </div>
                      <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--bg-card2)', border: '1px solid var(--border-light)' }}>
                        <div className="cli-field-label" style={{ marginBottom: 2 }}>Próx. Assembleia</div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {resumoCotasCliente.proxAss ? `Dia ${resumoCotasCliente.proxAss}` : '—'}
                        </div>
                      </div>
                    </div>
                  )}

                  <HistoricoCliente key={clienteSel.id} cotas={cotasDoCliente} boletos={boletos.filter(b => b.clienteId === clienteSel.id)} />
                  {mostrarFormCota && (
                    <form onSubmit={salvarCota} style={{ padding: 16, borderRadius: 12, background: 'var(--bg-card2)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {editCotaId ? `Editar Cota de ${clienteSel.nome}` : `Adicionar Cota(s) para ${clienteSel.nome}`}
                        </div>
                        {!editCotaId && (
                          <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                            Dica: separe por vírgula em Cota (ex: 088, 089, 090) para criar várias de uma vez
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 10 }}>
                        <div>
                          <label className="cli-field-label">Consorciadora *</label>
                          <input
                            className="form-control"
                            required
                            placeholder={config.consorciadoraNome || 'Consorciadora vinculada'}
                            value={cotaAdmin || config.consorciadoraNome}
                            onChange={(e) => setCotaAdmin(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="cli-field-label">Segmento</label>
                          <select className="form-control" value={cotaTipoBem} onChange={(e) => setCotaTipoBem(e.target.value as TipoBemConsorcio)}>
                            {Object.entries(TIPO_BEM_LABEL).map(([k, lbl]) => (
                              <option key={k} value={k}>{lbl}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="cli-field-label">Grupo *</label>
                          <input className="form-control" required placeholder="1045" value={cotaGrupo} onChange={(e) => setCotaGrupo(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">{editCotaId ? 'Cota *' : 'Cota(s) *'}</label>
                          <input className="form-control" required placeholder={editCotaId ? '088' : '088 ou 088, 089, 090'} value={cotaNumero} onChange={(e) => setCotaNumero(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Objetivo / Apelido</label>
                          <input className="form-control" placeholder="Ex: Apto Praia, Alavancagem" value={cotaApelido} onChange={(e) => setCotaApelido(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Grupo WhatsApp da Cota (opcional)</label>
                          <select className="form-control" value={cotaGrupoJid} onChange={(e) => setCotaGrupoJid(e.target.value)}>
                            <option value="">Usar grupo padrão do cliente</option>
                            {cotaGrupoJid && !gruposWa.some((g) => g.jid === cotaGrupoJid) && (
                              <option value={cotaGrupoJid}>{cotaGrupoJid}</option>
                            )}
                            {gruposWa.map((g) => (
                              <option key={g.jid} value={g.jid}>
                                {g.nome}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="cli-field-label">Valor da Carta (R$)</label>
                          <input className="form-control" placeholder="400.000,00" value={cotaValorCarta} onChange={(e) => setCotaValorCarta(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Parcela Mensal (R$)</label>
                          <input className="form-control" placeholder="2.450,00" value={cotaValorParcela} onChange={(e) => setCotaValorParcela(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Dia Vencimento</label>
                          <input className="form-control" type="number" min={1} max={31} value={cotaDiaVenc} onChange={(e) => setCotaDiaVenc(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Dia Assembleia</label>
                          <input className="form-control" type="number" min={1} max={31} value={cotaDiaAss} onChange={(e) => setCotaDiaAss(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Parcelas Pagas</label>
                          <input className="form-control" type="number" min={0} value={cotaPagas} onChange={(e) => setCotaPagas(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Prazo Total (meses)</label>
                          <input className="form-control" type="number" min={1} value={cotaPrazo} onChange={(e) => setCotaPrazo(e.target.value)} />
                        </div>
                        {financeiro && <>
                        <div>
                          <label className="cli-field-label">Comissão (%)</label>
                          <input className="form-control" placeholder="1,5" value={cotaComissaoPct} onChange={(e) => setCotaComissaoPct(e.target.value)} />
                        </div>
                        <div>
                          <label className="cli-field-label">Forma da Comissão</label>
                          <select
                            className="form-control"
                            value={['13', '1', '6', '12'].includes(cotaComissaoParcelas) ? cotaComissaoParcelas : '13'}
                            onChange={(e) => setCotaComissaoParcelas(e.target.value)}
                          >
                            <option value="13">13 meses (após 1º pagto → 12x)</option>
                            <option value="1">À vista (1x no 1º pagto)</option>
                            <option value="12">12x (desde o 1º pagto)</option>
                            <option value="6">6x (desde o 1º pagto)</option>
                          </select>
                        </div>
                        </>}
                        <div>
                          <label className="cli-field-label">Status</label>
                          <select className="form-control" value={cotaStatus} onChange={(e) => setCotaStatus(e.target.value as StatusCotaConsorcio)}>
                            {Object.entries(STATUS_COTA_META).map(([k, m]) => (
                              <option key={k} value={k}>{m.label}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setMostrarFormCota(false);
                            limparFormCota();
                          }}
                          className="btn btn-secondary"
                          style={{ fontSize: 13 }}
                        >
                          Cancelar
                        </button>
                        <button type="submit" disabled={salvando} className="btn btn-primary" style={{ fontSize: 13, fontWeight: 600 }}>
                          {salvando ? 'Salvando...' : editCotaId ? 'Atualizar Cota' : 'Salvar Cota(s)'}
                        </button>
                      </div>
                    </form>
                  )}

                  {cotasDoCliente.length === 0 ? (
                    <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                      Nenhuma cota cadastrada para este cliente. Clique em <strong>Nova Cota</strong> acima.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 285px), 1fr))', gap: 12 }}>
                      {cotasDoCliente.map((ct) => {
                        const meta = STATUS_COTA_META[ct.status] || STATUS_COTA_META.ativa;
                        const pct = ct.prazoTotal > 0 ? Math.min(100, Math.round((ct.parcelasPagas / ct.prazoTotal) * 100)) : 0;
                        return (
                          <div key={ct.id} style={{ padding: 16, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                              <div>
                                <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                                  {ct.apelido ? `${ct.apelido} · ` : ''}
                                  {ct.administradora || 'Administradora'} · {TIPO_BEM_LABEL[ct.tipoBem] || ct.tipoBem}
                                </div>
                                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                                  Grupo <strong>{ct.grupo}</strong> · Cota <strong>{ct.cota}</strong>
                                  {ct.vendedorNome ? ` · Vend.: ${ct.vendedorNome}` : ''}
                                </div>
                                {ct.whatsappGrupoJid && (
                                  <div style={{ fontSize: 11.5, color: 'var(--green)', marginTop: 3 }}>
                                    Grupo próprio: {ct.whatsappGrupoNome || ct.whatsappGrupoJid}
                                  </div>
                                )}
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 99, background: meta.bg, color: meta.color, border: `1px solid ${meta.border}` }}>
                                {meta.label}
                              </span>
                            </div>

                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                              <div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Crédito</div>
                                <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{ct.valorCarta > 0 ? fmtBRL(ct.valorCarta) : 'Não informado'}</div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Parcela</div>
                                <div style={{ fontWeight: 700, color: 'var(--accent)' }}>{fmtBRL(ct.valorParcela)}</div>
                              </div>
                            </div>

                            <div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4, fontVariantNumeric: 'tabular-nums' }}>
                                <span>{ct.prazoTotal ? `${ct.parcelasPagas}/${ct.prazoTotal} pagas (${pct}%)` : 'Prazo a confirmar'}</span>
                                <span>Vencimento {ct.diaVencimento || 'a confirmar'} · Assembleia {ct.diaAssembleia || 'a confirmar'}</span>
                              </div>
                              <div style={{ height: 5, borderRadius: 99, background: 'var(--bg-secondary)', overflow: 'hidden' }}>
                                <div style={{ height: '100%', width: `${pct}%`, background: 'var(--gold)', borderRadius: 99 }} />
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', paddingTop: 8, borderTop: '1px solid var(--border-light)' }}>
                              <select
                                className="form-control"
                                style={{ height: 30, fontSize: 12, flex: 1 }}
                                value={ct.status}
                                onChange={(e) => atualizarStatusCota(ct.id, e.target.value as StatusCotaConsorcio)}
                              >
                                {Object.entries(STATUS_COTA_META).map(([k, m]) => (
                                  <option key={k} value={k}>{m.label}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => abrirEdicaoCota(ct)}
                                className="cli-icon-action"
                                style={{ width: 30, height: 30, padding: 0 }}
                                title="Editar cota"
                                aria-label="Editar cota"
                              >
                                <Edit3 size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => abrirDuplicacaoCota(ct)}
                                className="cli-icon-action"
                                style={{ width: 30, height: 30, padding: 0 }}
                                title="Duplicar cota"
                                aria-label="Duplicar cota"
                              >
                                <Copy size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => excluirRegistro('cota', ct.id)}
                                className="cli-icon-action danger"
                                style={{ width: 30, height: 30, padding: 0 }}
                                title="Excluir cota"
                                aria-label="Excluir cota"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          )}
        </div>
      )}

      {/* ABA SIMULADOR PATRIMONIAL & RADAR DE OPORTUNIDADES */}
      {!carregando && aba === 'simulador' && (
        <div className={styles.panel} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Estúdio de Simulação Patrimonial: Consórcio × Financiamento */}
          <div className="cli-settings-grid">
            {/* Parâmetros agrupados em 2 blocos semânticos */}
            <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <TrendingUp size={17} color="var(--accent)" /> Simulador Patrimonial Ademicon · Consórcio × Banco
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Simule ao vivo na reunião e gere uma Proposta Executiva timbrada Ademicon em PDF.
                </div>
              </div>

              {/* Cenários Prontos Ademicon em 1 clique */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {[
                  {
                    label: 'Aposentadoria Imobiliária (400k)',
                    tipo: 'imovel' as TipoBemConsorcio,
                    carta: '400.000,00',
                    prazo: '200',
                    taxa: '18',
                    embutido: '30',
                    proprio: '40.000,00',
                    fgts: '0',
                    banco: '11,49',
                  },
                  {
                    label: 'Casa Própria + FGTS (300k)',
                    tipo: 'imovel' as TipoBemConsorcio,
                    carta: '300.000,00',
                    prazo: '180',
                    taxa: '18',
                    embutido: '25',
                    proprio: '20.000,00',
                    fgts: '35.000,00',
                    banco: '11,49',
                  },
                  {
                    label: 'Frota / Agro (500k)',
                    tipo: 'pesados' as TipoBemConsorcio,
                    carta: '500.000,00',
                    prazo: '120',
                    taxa: '15',
                    embutido: '20',
                    proprio: '50.000,00',
                    fgts: '0',
                    banco: '15,50',
                  },
                  {
                    label: 'Veículo Sem Juros (120k)',
                    tipo: 'veiculo' as TipoBemConsorcio,
                    carta: '120.000,00',
                    prazo: '80',
                    taxa: '15',
                    embutido: '20',
                    proprio: '15.000,00',
                    fgts: '0',
                    banco: '18,90',
                  },
                ].map((pr) => (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => {
                      setSimTipoBem(pr.tipo);
                      setSimValorCarta(pr.carta);
                      setSimPrazo(pr.prazo);
                      setSimTaxaAdm(pr.taxa);
                      setSimLanceEmbutidoPct(pr.embutido);
                      setSimLanceProprio(pr.proprio);
                      setSimLanceFgts(pr.fgts);
                      setSimTaxaFinAnual(pr.banco);
                      toast.success(`Cenário "${pr.label}" carregado!`);
                    }}
                    className="cli-filter-pill"
                    style={{ height: 28, fontSize: 11.5 }}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>

              <div>
                <div className="cli-form-section-title">Dados da Carta &amp; Financiamento</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))', gap: 10 }}>
                  <div>
                    <label className="cli-field-label">Nome do Lead</label>
                    <input className="form-control" placeholder="Ex: Roberto Almeida" value={simLeadNome} onChange={(e) => setSimLeadNome(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Segmento</label>
                    <select
                      className="form-control"
                      value={simTipoBem}
                      onChange={(e) => {
                        const v = e.target.value as TipoBemConsorcio;
                        setSimTipoBem(v);
                        setSimTaxaFinAnual(v === 'imovel' ? '11,49' : v === 'veiculo' ? '18,90' : '15,50');
                      }}
                    >
                      {Object.entries(TIPO_BEM_LABEL).map(([k, lbl]) => (
                        <option key={k} value={k}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="cli-field-label">Carta Bruta (R$)</label>
                    <input className="form-control" value={simValorCarta} onChange={(e) => setSimValorCarta(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Prazo (meses)</label>
                    <input className="form-control" type="number" min={12} max={360} value={simPrazo} onChange={(e) => setSimPrazo(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Taxa Adm. Total (%)</label>
                    <input className="form-control" value={simTaxaAdm} onChange={(e) => setSimTaxaAdm(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Fundo Reserva (%)</label>
                    <input className="form-control" value={simFundoRes} onChange={(e) => setSimFundoRes(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Juros Banco (% a.a.)</label>
                    <input className="form-control" value={simTaxaFinAnual} onChange={(e) => setSimTaxaFinAnual(e.target.value)} />
                  </div>
                </div>
              </div>

              <div>
                <div className="cli-form-section-title">Estratégia de Lance</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))', gap: 10 }}>
                  <div>
                    <label className="cli-field-label">Lance Embutido (%)</label>
                    <input className="form-control" value={simLanceEmbutidoPct} onChange={(e) => setSimLanceEmbutidoPct(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Recurso Próprio (R$)</label>
                    <input className="form-control" value={simLanceProprio} onChange={(e) => setSimLanceProprio(e.target.value)} />
                  </div>
                  <div>
                    <label className="cli-field-label">Uso de FGTS (R$)</label>
                    <input className="form-control" value={simLanceFgts} onChange={(e) => setSimLanceFgts(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>

            {/* Resultado Executivo Instantâneo */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="saas-obsidian-card" style={{ padding: '22px 24px', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#dfd0ad' }}>
                    Economia Real vs Financiamento Bancário
                  </span>
                  <span className="saas-delta-pill up" style={{ background: 'rgba(74, 222, 128, 0.16)', color: 'var(--dk-tx-4ade80, #4ade80)' }}>
                    {simulacaoAtual.economiaPct}% mais econômico
                  </span>
                </div>
                <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--dk-tx-4ade80, #4ade80)', letterSpacing: '-0.025em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
                  {fmtBRL(simulacaoAtual.economiaTotalReais)}
                </div>

                {/* Barras Comparativas */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#f6f5f2', marginBottom: 4, fontVariantNumeric: 'tabular-nums' }}>
                      <span>Consórcio (desembolso do bolso)</span>
                      <strong>{fmtBRL(simulacaoAtual.custoTotalConsorcio)}</strong>
                    </div>
                    <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${
                            simulacaoAtual.custoTotalFinanciamento > 0
                              ? Math.min(100, Math.max(15, Math.round((simulacaoAtual.custoTotalConsorcio / simulacaoAtual.custoTotalFinanciamento) * 100)))
                              : 60
                          }%`,
                          background: '#4ade80',
                          borderRadius: 99,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#cfcbc1', marginBottom: 4, fontVariantNumeric: 'tabular-nums' }}>
                      <span>Financiamento ({simulacaoAtual.taxaFinanciamentoAnualPct}% a.a. · Price)</span>
                      <strong>{fmtBRL(simulacaoAtual.custoTotalFinanciamento)}</strong>
                    </div>
                    <div style={{ height: 8, borderRadius: 99, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: '100%', background: 'var(--dk-bg-f87171, #f87171)', borderRadius: 99 }} />
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 10 }}>
                <div className="cli-card" style={{ padding: '14px 16px' }}>
                  <div className="cli-field-label">Crédito Líquido na Mão</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtBRL(simulacaoAtual.creditoLiquido)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Lance total: {simulacaoAtual.lanceTotalPct}% ({fmtBRL(simulacaoAtual.lanceTotalValor)})
                  </div>
                </div>
                <div className="cli-card" style={{ padding: '14px 16px' }}>
                  <div className="cli-field-label">Parcela Consórcio × Banco</div>
                  <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
                    {fmtBRL(simulacaoAtual.parcelaInicialConsorcio)}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                    Pós-lance: {fmtBRL(simulacaoAtual.parcelaPosLanceReduzida)} · Banco: {fmtBRL(simulacaoAtual.parcelaFinanciamentoPrice)}
                  </div>
                </div>
                {simulacaoAtual.rendaAluguelEstimadaMes > 0 && (
                  <div className="cli-card" style={{ padding: '14px 16px' }}>
                    <div className="cli-field-label">Alavancagem (Aluguel 0,65%)</div>
                    <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--green)', fontVariantNumeric: 'tabular-nums' }}>
                      {fmtBRL(simulacaoAtual.rendaAluguelEstimadaMes)}/mês
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                      Saldo líquido pós-lance: {fmtBRL(simulacaoAtual.fluxoLiquidoAlavancagemMes)}/mês
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => {
                    const ok = abrirImpressaoPropostaConsorcioPdf({
                      nomeAssessoria: config.nomeAssessoria,
                      consultorNome: config.consultorNome,
                      consorciadora: config.consorciadoraNome || config.administradoras || 'Ademicon',
                      nomeLead: simLeadNome || 'Cliente',
                      segmentoLabel: TIPO_BEM_LABEL[simTipoBem] || simTipoBem,
                      prazoMeses: Number(simPrazo) || 180,
                      taxaAdmTotalPct: parseValorBR(simTaxaAdm) || 18,
                      simulacao: simulacaoAtual,
                    });
                    if (!ok) toast.info('Habilite pop-ups do navegador para salvar a proposta em PDF.');
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: 13, fontWeight: 600 }}
                >
                  <Printer size={14} /> Gerar Proposta PDF Timbrada
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const txt = montarMensagemSimulacaoWhatsApp({
                      nomeLead: simLeadNome,
                      consorciadora: config.consorciadoraNome || config.administradoras,
                      simulacao: simulacaoAtual,
                      prazoMeses: Number(simPrazo) || 180,
                    });
                    navigator.clipboard?.writeText(txt);
                    toast.success('Resumo persuasivo da simulação copiado para colar no WhatsApp!');
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: 13 }}
                >
                  <Copy size={14} /> Copiar p/ WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (simLeadNome) setReunLeadNome(simLeadNome);
                    setReunTipoBem(simTipoBem);
                    setReunValorCarta(simValorCarta);
                    setReunTitulo(`Apresentação Carta ${TIPO_BEM_LABEL[simTipoBem]} · ${simLeadNome || 'Lead'}`);
                    setMostrarFormReuniao(true);
                    setAba('agenda');
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: 13, color: 'var(--blue)' }}
                >
                  <Video size={14} /> Agendar Meet com Lead
                </button>
              </div>
            </div>
          </div>

          {/* Radar de Oportunidades & Score de Saúde da Carteira */}
          <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sparkles size={16} color="var(--gold)" /> Radar de Oportunidades da Carteira
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Prioridades automáticas para fechar lances em assembleias, reter cotas em atraso e preparar reuniões do dia.
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>Saúde da Carteira:</span>
                <span
                  className={`saas-delta-pill ${
                    radarCarteira.scoreSaude >= 80 ? 'up' : radarCarteira.scoreSaude >= 55 ? 'neutral' : 'down'
                  }`}
                  style={{ fontSize: 12.5, padding: '4px 11px' }}
                >
                  {radarCarteira.scoreSaude}/100 · {radarCarteira.nivelSaude}
                </span>
              </div>
            </div>

            {radarCarteira.oportunidades.length === 0 ? (
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--bg-card2)', fontSize: 13, color: 'var(--text-muted)' }}>
                Carteira 100% em dia — nenhum alerta crítico no momento.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 10 }}>
                {radarCarteira.oportunidades.map((op) => {
                  const corPrior =
                    op.prioridade === 'alta'
                      ? { bg: 'var(--red-bg)', border: 'var(--red-border)', color: 'var(--red)' }
                      : op.prioridade === 'oportunidade'
                        ? { bg: 'var(--gold-glow)', border: 'rgba(168, 137, 72, 0.34)', color: 'var(--yellow)' }
                        : { bg: 'var(--bg-card2)', border: 'var(--border)', color: 'var(--text-secondary)' };
                  return (
                    <div
                      key={op.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 12,
                        background: corPrior.bg,
                        border: `1px solid ${corPrior.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>{op.titulo}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.45 }}>
                          {op.descricao}
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 600, color: corPrior.color }}>{op.acaoSugerida}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (op.tipo === 'reuniao_proxima') setAba('agenda');
                            else if (op.tipo === 'sem_grupo' || op.clienteId) {
                              if (op.clienteId) setClienteSelId(op.clienteId);
                              setAba('carteira');
                            } else {
                              setAba('carteira');
                            }
                          }}
                          className="cli-icon-action"
                          style={{ height: 26, fontSize: 11.5 }}
                        >
                          Abrir
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA AGENDA & LEADS (GOOGLE AGENDA + GOOGLE MEET) */}
      {!carregando && aba === 'agenda' && (
        <div className={styles.panel} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="cli-toolbar" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Video size={17} color="var(--accent)" /> Agenda de Conversas com Leads &amp; Google Meet
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Agende apresentações de cartas, gere o link do Google Meet automaticamente e envie o convite no WhatsApp do lead.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                disabled={conectandoGoogle}
                onClick={conectarGoogleAgenda}
                className="cli-icon-action"
                style={{
                  height: 34,
                  padding: '0 12px',
                  color: googleConnected ? 'var(--blue)' : 'var(--text-primary)',
                  borderColor: googleConnected ? 'rgba(29, 78, 216, 0.28)' : undefined,
                }}
              >
                <CalendarCheck2 size={14} />
                {conectandoGoogle ? 'Conectando...' : googleConnected ? 'Google Agenda Conectado' : 'Conectar Google Agenda'}
              </button>
              <button
                type="button"
                onClick={() => setMostrarFormReuniao((v) => !v)}
                className="btn btn-primary"
                style={{ height: 34, padding: '0 14px', fontSize: 13, fontWeight: 600 }}
              >
                {mostrarFormReuniao ? <X size={15} /> : <Plus size={15} />}
                {mostrarFormReuniao ? 'Fechar Formulário' : 'Agendar Reunião (Meet)'}
              </button>
            </div>
          </div>

          {mostrarFormReuniao && (
            <form onSubmit={salvarReuniao} className="cli-card">
              <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Video size={16} color="var(--accent)" /> Nova Reunião com Lead
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 195px), 1fr))', gap: 12 }}>
                <div>
                  <label className="cli-field-label">Cliente da carteira (opcional)</label>
                  <select
                    className="form-control"
                    value={reunClienteId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setReunClienteId(id);
                      const cli = clientes.find((c) => c.id === id);
                      if (cli) {
                        setReunLeadNome(cli.nome);
                        setReunLeadTel(cli.telefone);
                        setReunLeadEmail(cli.email);
                      }
                    }}
                  >
                    <option value="">Novo lead (digitar ao lado)...</option>
                    {clientes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="cli-field-label">Nome do lead *</label>
                  <input className="form-control" required placeholder="Ex: Rafael Souza" value={reunLeadNome} onChange={(e) => setReunLeadNome(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">WhatsApp do lead</label>
                  <input className="form-control" placeholder="46999998888" value={reunLeadTel} onChange={(e) => setReunLeadTel(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">E-mail (convite Google Agenda)</label>
                  <input className="form-control" type="email" placeholder="lead@email.com" value={reunLeadEmail} onChange={(e) => setReunLeadEmail(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">Assunto / Título</label>
                  <input className="form-control" placeholder="Apresentação Carta Imóvel 400k" value={reunTitulo} onChange={(e) => setReunTitulo(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">Segmento de interesse</label>
                  <select className="form-control" value={reunTipoBem} onChange={(e) => setReunTipoBem(e.target.value as TipoBemConsorcio)}>
                    {Object.entries(TIPO_BEM_LABEL).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="cli-field-label">Carta estimada (R$)</label>
                  <input className="form-control" placeholder="350.000,00" value={reunValorCarta} onChange={(e) => setReunValorCarta(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">Data e hora *</label>
                  <input className="form-control" type="datetime-local" required value={reunDataHora} onChange={(e) => setReunDataHora(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">Duração (min)</label>
                  <input className="form-control" type="number" min={15} max={240} value={reunDuracao} onChange={(e) => setReunDuracao(e.target.value)} />
                </div>
                <div>
                  <label className="cli-field-label">Observações</label>
                  <input className="form-control" placeholder="Ex: Comparar lance embutido vs livre" value={reunObs} onChange={(e) => setReunObs(e.target.value)} />
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={reunGerarMeet} onChange={(e) => setReunGerarMeet(e.target.checked)} />
                    Gerar link do Google Meet e salvar no Google Agenda {googleConnected ? '(ativo)' : '(conecte o Google)'}
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={reunEnviarWpp} onChange={(e) => setReunEnviarWpp(e.target.checked)} />
                    Enviar convite + link no WhatsApp do lead
                  </label>
                </div>
                <button type="submit" disabled={salvando} className="btn btn-primary" style={{ fontWeight: 600, fontSize: 13 }}>
                  {salvando ? 'Agendando...' : 'Agendar e Criar Meet'}
                </button>
              </div>
            </form>
          )}

          <div className="cli-settings-grid">
            {/* Reuniões com Leads */}
            <div className="cli-appt-group">
              <div className="cli-appt-group-head">
                <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Reuniões Agendadas ({reunioes.length})
                </span>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Leads &amp; Fechamentos</span>
              </div>
              {reunioes.length === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                  Nenhuma conversa agendada ainda. Clique em <strong>Agendar Reunião (Meet)</strong> acima.
                </div>
              ) : (
                <div>
                  {reunioes.map((r) => {
                    const dataBr = r.dataHoraIso.slice(0, 10).split('-').reverse().join('/');
                    const horaBr = r.dataHoraIso.slice(11, 16) || '--:--';
                    return (
                      <div key={r.id} className="cli-appt-row">
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: '1 1 280px', minWidth: 220 }}>
                          <div className="cli-time-slot" style={{ minWidth: 82 }}>
                            <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>{horaBr}</div>
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>{dataBr}</div>
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--text-primary)' }}>{r.leadNome}</span>
                              <span
                                className={`saas-delta-pill ${
                                  r.status === 'confirmada' || r.status === 'realizada'
                                    ? 'up'
                                    : r.status === 'cancelada'
                                      ? 'down'
                                      : 'neutral'
                                }`}
                              >
                                {r.status === 'confirmada'
                                  ? 'Confirmada'
                                  : r.status === 'realizada'
                                    ? 'Realizada'
                                    : r.status === 'cancelada'
                                      ? 'Cancelada'
                                      : 'Agendada'}
                              </span>
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: '4px 10px', fontVariantNumeric: 'tabular-nums' }}>
                              <span>{r.titulo}</span>
                              <span>{TIPO_BEM_LABEL[r.tipoBemInteresse] || r.tipoBemInteresse}</span>
                              {r.valorCartaInteresse > 0 && <strong>{fmtBRL(r.valorCartaInteresse)}</strong>}
                              {r.leadTelefone && <span style={{ color: 'var(--text-muted)' }}>{r.leadTelefone}</span>}
                            </div>
                            {r.observacoes && (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>Obs: {r.observacoes}</div>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          {r.meetLink ? (
                            <>
                              <a
                                href={r.meetLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-primary"
                                style={{ height: 30, padding: '0 11px', fontSize: 12, textDecoration: 'none' }}
                              >
                                <Video size={13} /> Abrir Meet
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(r.meetLink);
                                  toast.success('Link do Google Meet copiado!');
                                }}
                                className="cli-icon-action"
                                title="Copiar link do Google Meet"
                              >
                                <Copy size={12} /> Link
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => sincronizarReuniaoGoogle(r.id)}
                              className="cli-icon-action"
                              style={{ color: 'var(--blue)' }}
                              title="Criar evento no Google Agenda e gerar link Meet"
                            >
                              <CalendarCheck2 size={13} /> Gerar Meet
                            </button>
                          )}

                          {r.leadTelefone && (
                            <button
                              type="button"
                              onClick={() => enviarConviteReuniao(r.id)}
                              className="cli-icon-action"
                              style={{ color: 'var(--green)' }}
                              title="Enviar convite com link do Meet no WhatsApp"
                            >
                              <Send size={13} /> WhatsApp
                            </button>
                          )}

                          {r.status === 'agendada' && (
                            <button
                              type="button"
                              onClick={() => atualizarStatusReuniao(r.id, 'confirmada')}
                              className="cli-icon-action"
                              title="Marcar como confirmada"
                            >
                              <CheckCircle2 size={13} /> Confirmar
                            </button>
                          )}
                          {r.status !== 'realizada' && r.status !== 'cancelada' && (
                            <button
                              type="button"
                              onClick={() => atualizarStatusReuniao(r.id, 'realizada')}
                              className="cli-icon-action"
                            >
                              Concluir
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => excluirRegistro('reuniao', r.id)}
                            className="cli-icon-action danger"
                            style={{ width: 30, padding: 0 }}
                            aria-label="Excluir reunião"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Próximos eventos do Google Agenda */}
            <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 7 }}>
                  <CalendarCheck2 size={17} color="var(--blue)" /> Google Agenda
                </div>
                <span className={`saas-delta-pill ${googleConnected ? 'up' : 'neutral'}`}>
                  {googleConnected ? 'Conectado' : 'Desconectado'}
                </span>
              </div>

              {!googleConnected ? (
                <div style={{ padding: 16, borderRadius: 12, background: 'var(--bg-card2)', border: '1px solid var(--border-light)', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  Conecte sua conta Google para visualizar seus compromissos aqui e gerar automaticamente o link do <strong>Google Meet</strong> ao agendar conversas com leads.
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      disabled={conectandoGoogle}
                      onClick={conectarGoogleAgenda}
                      className="btn"
                      style={{ background: 'var(--blue)', color: '#fff', border: 'none', fontSize: 13, fontWeight: 600 }}
                    >
                      <CalendarCheck2 size={14} /> {conectandoGoogle ? 'Conectando...' : 'Conectar Google Agenda'}
                    </button>
                  </div>
                </div>
              ) : googleEventos.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
                  Nenhum compromisso nos próximos 14 dias no seu Google Agenda.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
                  {googleEventos.map((ev) => (
                    <div
                      key={ev.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 10,
                        background: 'var(--bg-card2)',
                        border: '1px solid var(--border-light)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ev.titulo}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                          {ev.dataHoraIso.replace('T', ' às ')}
                          {ev.local ? ` · ${ev.local}` : ''}
                        </div>
                      </div>
                      <ExternalLink size={13} color="var(--text-muted)" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: ENSINAR A ZOE & ASSISTENTE IA */}
      {!carregando && aba === 'assistente' && (
        <div className={styles.panel} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Barra de Sub-visão da Zoe */}
          <div className="cli-toolbar" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="saas-icon-box gold" style={{ width: 38, height: 38 }}>
                <Bot size={18} />
              </span>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Central da {config.nomeAssistente || 'Zoe'} · Assistente Virtual{config.consultorNome ? ` de ${config.consultorNome}` : ' em Consórcios'}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Ensine regras da sua consorciadora, tabelas de grupos, quebra de objeções e teste como ela responde aos leads no WhatsApp.
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span
                className="saas-delta-pill neutral"
                style={{ height: 30, padding: '0 12px', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center' }}
                title="Bloqueado no servidor: nenhuma IA responde automaticamente no WhatsApp de Consórcios"
              >
                WhatsApp automático: Desativado
              </span>
              <button
                type="button"
                onClick={() => setSubAbaZoe('ensinar')}
                className={`cli-filter-pill${subAbaZoe === 'ensinar' ? ' solid-active' : ''}`}
              >
                <Sparkles size={13} /> Ensinar a {config.nomeAssistente || 'Zoe'} ({conhecimentosZoe.filter((k) => k.ativo).length})
              </button>
              <button
                type="button"
                onClick={() => setSubAbaZoe('ofertas')}
                className={`cli-filter-pill${subAbaZoe === 'ofertas' ? ' solid-active' : ''}`}
              >
                <FileSpreadsheet size={13} /> Cartas &amp; Promoções ({ofertas.filter((o) => o.ativo).length})
              </button>
              <button
                type="button"
                onClick={() => setSubAbaZoe('conversar')}
                className={`cli-filter-pill${subAbaZoe === 'conversar' ? ' solid-active' : ''}`}
              >
                <MessageSquare size={13} /> Testar &amp; Conversar
              </button>
              <button
                type="button"
                onClick={() => {
                  setAba('whatsapp');
                  setSubAbaWa('regras');
                }}
                className="cli-filter-pill"
                title="Alterar nome da assistente virtual e cores do painel"
              >
                <Settings2 size={13} /> Nome &amp; Cores
              </button>
            </div>
          </div>

          {subAbaZoe === 'ensinar' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Card de Inteligência Nativa Ademicon + BACEN já embarcada */}
              <div
                className="cli-card"
                style={{
                  background: 'var(--gold-glow)',
                  borderColor: 'rgba(168, 137, 72, 0.34)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 14,
                }}
              >
                <div style={{ flex: '1 1 360px' }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Sparkles size={16} color="var(--gold)" /> Inteligência Oficial Ademicon &amp; BACEN já Ativa na {config.nomeAssistente || 'Zoe'}
                    <span className="saas-delta-pill up" style={{ fontSize: 11 }}>+35 anos · Maior independente do Brasil</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 5, lineHeight: 1.55 }}>
                    A {config.nomeAssistente || 'Zoe'} já domina todo o ecossistema <strong>Ademicon</strong> (Imóveis, Veículos/Frota/Agro, Serviços, <strong>Aposentadoria Imobiliária</strong>, <strong>Home Equity</strong> e <strong>Cota Equity</strong>), modalidades de lance (Livre, Fixo, Embutido, <strong>Fidelidade</strong> e FGTS), correção INCC/IPCA, Lei 11.795/2008 e regras de compliance BACEN.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={carregandoPlaybook}
                  onClick={carregarPlaybookZoe}
                  className="btn btn-primary"
                  style={{ fontSize: 12.5, fontWeight: 600 }}
                >
                  <Wand2 size={14} /> {carregandoPlaybook ? 'Carregando...' : `Carregar Playbook Ademicon (${PLAYBOOK_INICIAL_ZOE.length} blocos)`}
                </button>
              </div>

              {/* 4 Pilares Oficiais Ademicon com teste em 1 clique */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 12 }}>
                {[
                  {
                    titulo: 'Imóveis & Aposentadoria',
                    tag: 'INCC · FGTS',
                    desc: 'Compra residencial, comercial ou rural, construção, reforma, quitação de financiamento e estratégia de renda passiva com aluguéis.',
                    prompt: 'Como funciona a Aposentadoria Imobiliária com consórcio de imóveis da Ademicon e uso de FGTS?',
                  },
                  {
                    titulo: 'Veículos, Frota & Agro',
                    tag: 'IPCA · Sem juros',
                    desc: 'Carros novos/seminovos, motos, caminhões, ônibus, renovação de frotas e máquinas/implementos agrícolas com poder de compra à vista.',
                    prompt: 'Quais as vantagens do consórcio Ademicon para renovação de frota, caminhões e máquinas agrícolas?',
                  },
                  {
                    titulo: 'Serviços, Home & Cota Equity',
                    tag: 'Liquidez & Uso Livre',
                    desc: 'Reformas, viagens, festas, cirurgias e energia solar — além de Home Equity (garantia de imóvel) e Cota Equity.',
                    prompt: 'Como funcionam o Home Equity e o Cota Equity da Ademicon para levantar capital sem vender meu imóvel?',
                  },
                  {
                    titulo: 'Manual de Lances Ademicon',
                    tag: 'Livre · Fixo · Fidelidade',
                    desc: 'Sorteio (Loteria Federal), Lance Livre, Lance Fixo, Embutido, Lance Fidelidade (pontualidade) e Meia-Parcela conforme grupo.',
                    prompt: 'Explique as modalidades de lance da Ademicon: Lance Livre, Fixo, Embutido e Lance Fidelidade.',
                  },
                ].map((pilar) => (
                  <div
                    key={pilar.titulo}
                    className="cli-card"
                    style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10 }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>{pilar.titulo}</span>
                        <span className="saas-delta-pill neutral" style={{ fontSize: 10.5 }}>{pilar.tag}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 5, lineHeight: 1.5 }}>
                        {pilar.desc}
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        onClick={() => {
                          setSubAbaZoe('conversar');
                          setIaModo('simular_lead');
                          consultarAssistente(pilar.prompt, 'simular_lead');
                        }}
                        className="cli-icon-action"
                        style={{ height: 28, fontSize: 11.5, color: 'var(--accent)' }}
                      >
                        <Wand2 size={12} /> Testar na {config.nomeAssistente || 'Zoe'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="cli-settings-grid">
                {/* Coluna Esquerda: Ensinar novo conhecimento + Personalidade */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <form onSubmit={salvarConhecimentoZoe} className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Plus size={16} color="var(--accent)" /> Ensinar Novo Conhecimento à {config.nomeAssistente || 'Zoe'}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 10 }}>
                      <div>
                        <label className="cli-field-label">Categoria</label>
                        <select
                          className="form-control"
                          value={zoeCat}
                          onChange={(e) => setZoeCat(e.target.value as CategoriaConhecimentoZoe)}
                        >
                          {CATEGORIAS_CONHECIMENTO_ZOE.map((c) => (
                            <option key={c.id} value={c.id}>{c.label}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="cli-field-label">Título do ensinamento *</label>
                        <input
                          className="form-control"
                          required
                          placeholder="Ex: Tabela de Imóveis 2026 ou Lance Embutido 30%"
                          value={zoeTitulo}
                          onChange={(e) => setZoeTitulo(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="cli-field-label">Conteúdo / Regra / Script</label>
                      <textarea
                        className="form-control"
                        rows={4}
                        placeholder="Escreva como a Zoe deve responder, taxas, prazos, grupos em destaque ou argumentos de venda..."
                        value={zoeConteudo}
                        onChange={(e) => setZoeConteudo(e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <label className="cli-icon-action" style={{ height: 32, cursor: 'pointer' }}>
                        <Upload size={13} />
                        <span>{zoePdfNome ? `PDF: ${zoePdfNome}` : 'Ou anexar PDF (tabela / regulamento)'}</span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              const url = await lerArquivoDataUrl(f);
                              setZoePdfDataUrl(url);
                              setZoePdfNome(f.name);
                              if (!zoeTitulo.trim()) setZoeTitulo(f.name.replace(/\.pdf$/i, ''));
                            } catch {
                              toast.error('Falha ao ler PDF.');
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button type="submit" disabled={salvando} className="btn btn-primary" style={{ fontSize: 13, fontWeight: 600 }}>
                        {salvando ? 'Ensinando...' : `Salvar na ${config.nomeAssistente || 'Zoe'}`}
                      </button>
                    </div>
                  </form>

                  {/* Personalidade & Regras de Ouro */}
                  <form onSubmit={salvarConfig} className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Personalidade &amp; Regras de Ouro da {config.nomeAssistente || 'Zoe'}
                    </div>
                    <div>
                      <label className="cli-field-label">Tom de voz no WhatsApp</label>
                      <select
                        className="form-control"
                        value={config.tomVozZoe || 'consultivo_premium'}
                        onChange={(e) => setConfig((c) => ({ ...c, tomVozZoe: e.target.value }))}
                      >
                        <option value="consultivo_premium">Consultivo Premium (foco em planejamento patrimonial)</option>
                        <option value="comercial_direto">Comercial Direto (objetivo e voltado a fechamento)</option>
                        <option value="didatico_acolhedor">Didático &amp; Acolhedor (explica simples passo a passo)</option>
                      </select>
                    </div>
                    <div>
                      <label className="cli-field-label">Regras de ouro (sempre seguidas pela Zoe)</label>
                      <textarea
                        className="form-control"
                        rows={3}
                        placeholder="Ex: Sempre oferecer reunião de 15 min no Google Meet; destacar que trabalhamos com cartas de Imóveis e Agro; nunca enviar tabela sem entender o objetivo do cliente."
                        value={config.regrasOuroZoe || ''}
                        onChange={(e) => setConfig((c) => ({ ...c, regrasOuroZoe: e.target.value }))}
                      />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-primary)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(config.modoCopiloto)}
                        onChange={(e) => setConfig((c) => ({ ...c, modoCopiloto: e.target.checked }))}
                      />
                      <span>
                        <strong>Modo Copiloto:</strong> gerar rascunho no seu estilo para você aprovar antes de enviar ao cliente
                      </span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-primary)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={config.responderAudioComAudio !== false}
                        onChange={(e) => setConfig((c) => ({ ...c, responderAudioComAudio: e.target.checked }))}
                      />
                      <span>
                        <strong>Responder áudios em áudio:</strong> quando o cliente mandar mensagem de voz, responder também com áudio curto e natural
                      </span>
                    </label>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" disabled={salvando} className="btn btn-secondary" style={{ fontSize: 12.5, fontWeight: 600 }}>
                        Salvar Personalidade
                      </button>
                    </div>
                  </form>

                  {/* Aprendizado Contínuo do Estilo do Consultor */}
                  <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                          Aprendizado Contínuo do Seu Jeito de Atender
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          A {config.nomeAssistente || 'Zoe'} aprende automaticamente com suas mensagens reais no WhatsApp para responder de forma próxima, pessoal e profissional.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const novoAtivo = !estiloConsultor.ativo;
                          setEstiloConsultor((prev) => ({ ...prev, ativo: novoAtivo }));
                          try {
                            await fetch('/api/consorcio', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ acao: 'toggle_estilo_consultor', ativo: novoAtivo }),
                            });
                            toast.success(novoAtivo ? 'Espelhamento do seu estilo ativado!' : 'Espelhamento de estilo pausado.');
                          } catch {
                            toast.error('Erro ao atualizar preferência.');
                          }
                        }}
                        className={`saas-delta-pill ${estiloConsultor.ativo ? 'up' : 'neutral'}`}
                        style={{ border: 'none', cursor: 'pointer' }}
                      >
                        {estiloConsultor.ativo ? 'Ativo · Aprendendo' : 'Pausado'}
                      </button>
                    </div>

                    {estiloConsultor.mensagensAnalisadas > 0 ? (
                      <div
                        style={{
                          background: 'var(--surface-muted)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          padding: 12,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          fontSize: 12.5,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          Perfil aprendido ({estiloConsultor.mensagensAnalisadas} mensagens analisadas)
                        </div>
                        {estiloConsultor.resumoEstilo && (
                          <div><strong>Estilo:</strong> {estiloConsultor.resumoEstilo}</div>
                        )}
                        {estiloConsultor.jeitoComercial && (
                          <div><strong>Atendimento:</strong> {estiloConsultor.jeitoComercial}</div>
                        )}
                        {estiloConsultor.saudacoes.length > 0 && (
                          <div><strong>Saudações:</strong> {estiloConsultor.saudacoes.join(', ')}</div>
                        )}
                        {estiloConsultor.usoEmojis && (
                          <div><strong>Emojis:</strong> {estiloConsultor.usoEmojis}</div>
                        )}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', background: 'var(--surface-muted)', borderRadius: 10, padding: 12 }}>
                        Ainda não há mensagens suficientes analisadas. Assim que você conversar com clientes pelo WhatsApp conectado, a {config.nomeAssistente || 'Zoe'} ajusta o tom automaticamente — ou cole exemplos seus abaixo para acelerar agora.
                      </div>
                    )}

                    <div>
                      <label className="cli-field-label">Exemplos extras do seu atendimento (opcional)</label>
                      <textarea
                        className="form-control"
                        rows={3}
                        placeholder="Cole aqui frases ou trechos de conversas reais de como você costuma responder seus clientes (ex: Bom dia João, tudo bem? Olha, para esse objetivo de 300 mil consigo montar uma estratégia bem leve...)"
                        value={estiloTextoExtra}
                        onChange={(e) => setEstiloTextoExtra(e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        disabled={aprendendoEstilo}
                        onClick={async () => {
                          setAprendendoEstilo(true);
                          try {
                            const r = await fetch('/api/consorcio', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                acao: 'aprender_estilo_consultor',
                                textoExtra: estiloTextoExtra,
                                nomeDono: config.consultorNome || '',
                              }),
                            });
                            const d = await r.json().catch(() => ({}));
                            if (!r.ok || !d.ok) {
                              toast.error(d.motivo || d.error || 'Envie pelo menos 2 exemplos ou mensagens no WhatsApp.');
                              return;
                            }
                            toast.success(`Estilo atualizado com ${d.mensagensAnalisadas} mensagens!`);
                            setEstiloTextoExtra('');
                            await carregar();
                          } finally {
                            setAprendendoEstilo(false);
                          }
                        }}
                        className="btn btn-primary"
                        style={{ fontSize: 12.5, fontWeight: 600 }}
                      >
                        {aprendendoEstilo ? 'Analisando estilo...' : 'Aprender / Atualizar Agora'}
                      </button>
                    </div>
                  </div>

                  {(Boolean(config.modoCopiloto) || rascunhosCopiloto.length > 0) && (
                    <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                            Copiloto · Rascunhos para Aprovação ({rascunhosCopiloto.length})
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            Revise, ajuste se quiser (a IA aprende com sua edição) e envie com 1 clique.
                          </div>
                        </div>
                      </div>
                      {rascunhosCopiloto.length === 0 ? (
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', background: 'var(--surface-muted)', borderRadius: 10, padding: 12 }}>
                          Nenhum rascunho pendente no momento. Quando um lead ou cliente mandar mensagem no privado, a sugestão aparece aqui.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {rascunhosCopiloto.map((r) => {
                            const textoAtual = rascunhoEdits[r.id] ?? r.rascunhoIa;
                            return (
                              <div key={r.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                                  {r.leadNome || r.remoteJid.split('@')[0]}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--text-muted)', background: 'var(--surface-muted)', padding: 8, borderRadius: 8 }}>
                                  <strong>Cliente:</strong> {r.mensagemCliente}
                                </div>
                                <textarea
                                  className="form-control"
                                  rows={3}
                                  value={textoAtual}
                                  onChange={(e) => setRascunhoEdits((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                />
                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12 }}
                                    onClick={async () => {
                                      await fetch('/api/consorcio', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ acao: 'descartar_rascunho_copiloto', id: r.id }),
                                      });
                                      await carregar();
                                    }}
                                  >
                                    Descartar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={enviandoRascunhoId === r.id}
                                    className="btn btn-primary"
                                    style={{ fontSize: 12, fontWeight: 600 }}
                                    onClick={async () => {
                                      setEnviandoRascunhoId(r.id);
                                      try {
                                        const res = await fetch('/api/consorcio', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ acao: 'aprovar_rascunho_copiloto', id: r.id, texto: textoAtual }),
                                        });
                                        const d = await res.json().catch(() => ({}));
                                        if (!res.ok) {
                                          toast.error(d.error || 'Erro ao enviar resposta.');
                                          return;
                                        }
                                        toast.success('Resposta enviada ao cliente!');
                                        await carregar();
                                      } finally {
                                        setEnviandoRascunhoId(null);
                                      }
                                    }}
                                  >
                                    {enviandoRascunhoId === r.id ? 'Enviando...' : 'Aprovar e Enviar'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Painel da Memória dos Leads & Clientes */}
                  <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                        Memória dos Leads &amp; Clientes ({memoriasContatos.length})
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        O que a {config.nomeAssistente || 'Zoe'} já lembra de cada conversa para ser pessoal e não repetir perguntas.
                      </div>
                    </div>
                    {memoriasContatos.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', background: 'var(--surface-muted)', borderRadius: 10, padding: 12 }}>
                        Ainda não há memórias salvas. Conforme leads e clientes conversarem no privado, os objetivos e preferências aparecem aqui automaticamente.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}>
                        {memoriasContatos.map((m) => {
                          const editando = memoriaEditando?.remoteJid === m.remoteJid;
                          const telExib = m.remoteJid.split('@')[0];
                          return (
                            <div
                              key={m.remoteJid}
                              style={{
                                border: '1px solid var(--border)',
                                borderRadius: 10,
                                padding: 10,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                fontSize: 12.5,
                              }}
                            >
                              {editando && memoriaEditando ? (
                                <>
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                                    <input
                                      className="form-control"
                                      placeholder="Como chamar"
                                      value={memoriaEditando.nomePreferido}
                                      onChange={(e) => setMemoriaEditando({ ...memoriaEditando, nomePreferido: e.target.value })}
                                    />
                                    <input
                                      className="form-control"
                                      placeholder="Valor interesse (R$)"
                                      type="number"
                                      value={memoriaEditando.valorInteresse}
                                      onChange={(e) => setMemoriaEditando({ ...memoriaEditando, valorInteresse: e.target.value })}
                                    />
                                  </div>
                                  <input
                                    className="form-control"
                                    placeholder="Objetivo (ex: Imóvel Próprio, Renda)"
                                    value={memoriaEditando.objetivo}
                                    onChange={(e) => setMemoriaEditando({ ...memoriaEditando, objetivo: e.target.value })}
                                  />
                                  <input
                                    className="form-control"
                                    placeholder="Estratégia / Preferência (ex: Meia-parcela, FGTS)"
                                    value={memoriaEditando.preferenciaEstrategia}
                                    onChange={(e) => setMemoriaEditando({ ...memoriaEditando, preferenciaEstrategia: e.target.value })}
                                  />
                                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                                    <button type="button" className="btn btn-secondary" style={{ fontSize: 11.5 }} onClick={() => setMemoriaEditando(null)}>
                                      Cancelar
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-primary"
                                      style={{ fontSize: 11.5 }}
                                      onClick={async () => {
                                        await fetch('/api/consorcio', {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({
                                            acao: 'salvar_memoria_contato',
                                            remoteJid: memoriaEditando.remoteJid,
                                            nomePreferido: memoriaEditando.nomePreferido,
                                            objetivo: memoriaEditando.objetivo,
                                            preferenciaEstrategia: memoriaEditando.preferenciaEstrategia,
                                            valorInteresse: Number(memoriaEditando.valorInteresse || 0),
                                          }),
                                        });
                                        setMemoriaEditando(null);
                                        toast.success('Memória do contato atualizada!');
                                        await carregar();
                                      }}
                                    >
                                      Salvar
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                                    <strong style={{ color: 'var(--text-primary)' }}>
                                      {m.nomePreferido ? `${m.nomePreferido} (${telExib})` : telExib}
                                    </strong>
                                    <div style={{ display: 'flex', gap: 6 }}>
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        style={{ fontSize: 11, padding: '2px 8px' }}
                                        onClick={() =>
                                          setMemoriaEditando({
                                            remoteJid: m.remoteJid,
                                            nomePreferido: m.nomePreferido,
                                            objetivo: m.objetivo,
                                            preferenciaEstrategia: m.preferenciaEstrategia,
                                            valorInteresse: String(m.valorInteresse || ''),
                                          })
                                        }
                                      >
                                        Editar
                                      </button>
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        style={{ fontSize: 11, padding: '2px 8px', color: 'var(--red)' }}
                                        onClick={async () => {
                                          await fetch('/api/consorcio', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ acao: 'excluir_memoria_contato', remoteJid: m.remoteJid }),
                                          });
                                          await carregar();
                                        }}
                                      >
                                        Limpar
                                      </button>
                                    </div>
                                  </div>
                                  <div style={{ color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    {m.objetivo && <span>🎯 {m.objetivo}</span>}
                                    {m.valorInteresse > 0 && <span>💰 R$ {m.valorInteresse.toLocaleString('pt-BR')}</span>}
                                    {m.preferenciaEstrategia && <span>⚡ {m.preferenciaEstrategia}</span>}
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Coluna Direita: Base de Conhecimento Ensinada */}
                <div className="cli-appt-group">
                  <div className="cli-appt-group-head">
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Conhecimentos Ensinados ({conhecimentosZoe.length})
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Ativos no WhatsApp e Painel</span>
                  </div>
                  {conhecimentosZoe.length === 0 ? (
                    <div style={{ padding: 36, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                      Nenhum bloco personalizado ainda. Cadastre ao lado ou clique em <strong>Carregar Playbook Comercial</strong> acima para começar com 5 scripts prontos.
                    </div>
                  ) : (
                    <div>
                      {conhecimentosZoe.map((k) => {
                        const catLabel = CATEGORIAS_CONHECIMENTO_ZOE.find((c) => c.id === k.categoria)?.label || k.categoria;
                        return (
                          <div key={k.id} className="cli-appt-row" style={{ alignItems: 'flex-start', opacity: k.ativo ? 1 : 0.55 }}>
                            <div style={{ flex: '1 1 260px', minWidth: 200 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>{k.titulo}</span>
                                <span className="saas-delta-pill neutral" style={{ fontSize: 11 }}>{catLabel}</span>
                              </div>
                              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 5, lineHeight: 1.5, whiteSpace: 'pre-line' }}>
                                {k.conteudo.length > 260 ? `${k.conteudo.slice(0, 260)}...` : k.conteudo}
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                              <button
                                type="button"
                                onClick={() => alternarAtivoConhecimentoZoe(k.id, !k.ativo)}
                                className="cli-icon-action"
                                style={{ color: k.ativo ? 'var(--green)' : 'var(--text-muted)' }}
                              >
                                {k.ativo ? 'Ativo' : 'Pausado'}
                              </button>
                              <button
                                type="button"
                                onClick={() => excluirRegistro('conhecimento_zoe', k.id)}
                                className="cli-icon-action danger"
                                style={{ width: 30, padding: 0 }}
                                aria-label="Excluir ensinamento"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : subAbaZoe === 'ofertas' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16, alignItems: 'start' }}>
              <form onSubmit={salvarOferta} className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                    {ofertaEditId ? 'Editar Carta / Promoção' : 'Cadastrar Carta Básica ou Promoção'}
                  </div>
                  {ofertaEditId && (
                    <button type="button" onClick={limparFormOferta} className="cli-icon-action">
                      Cancelar edição
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  Tudo o que ficar <strong>Ativo</strong> aqui é usado automaticamente pela <strong>Zoe</strong> no WhatsApp (inclusive após o horário comercial) para passar valores reais aos leads.
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => setOfertaTipo('carta')}
                    className={`cli-filter-pill${ofertaTipo === 'carta' ? ' solid-active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Carta Básica
                  </button>
                  <button
                    type="button"
                    onClick={() => setOfertaTipo('promocao')}
                    className={`cli-filter-pill${ofertaTipo === 'promocao' ? ' solid-active' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    Promoção / Campanha
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="cli-field-label">Segmento</label>
                    <select className="form-control" value={ofertaSeg} onChange={(e) => setOfertaSeg(e.target.value)}>
                      <option value="imovel">Imóvel</option>
                      <option value="veiculo">Veículo Leve</option>
                      <option value="pesado">Pesados / Agro</option>
                      <option value="servico">Serviços</option>
                      <option value="equity">Home / Cota Equity</option>
                      <option value="geral">Geral</option>
                    </select>
                  </div>
                  <div>
                    <label className="cli-field-label">Administradora</label>
                    <input
                      className="form-control"
                      value={ofertaAdmin}
                      onChange={(e) => setOfertaAdmin(e.target.value)}
                      placeholder="Ademicon"
                    />
                  </div>
                </div>

                <div>
                  <label className="cli-field-label">
                    {ofertaTipo === 'promocao' ? 'Título da Promoção / Campanha *' : 'Plano / Grupo / Apelido'}
                  </label>
                  <input
                    className="form-control"
                    value={ofertaTitulo}
                    onChange={(e) => setOfertaTitulo(e.target.value)}
                    placeholder={
                      ofertaTipo === 'promocao'
                        ? 'Ex: Campanha Dezembro · 1ª parcela em 2x no cartão'
                        : 'Ex: Grupo 1045 · Meia Parcela até contemplação'
                    }
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="cli-field-label">Valor da Carta (R$)</label>
                    <input
                      className="form-control"
                      value={ofertaValor}
                      onChange={(e) => setOfertaValor(e.target.value)}
                      placeholder="300.000,00"
                    />
                  </div>
                  <div>
                    <label className="cli-field-label">Prazo (meses)</label>
                    <input
                      type="number"
                      min={0}
                      className="form-control"
                      value={ofertaPrazo}
                      onChange={(e) => setOfertaPrazo(e.target.value)}
                      placeholder="180"
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <div>
                    <label className="cli-field-label">Parcela Cheia (R$)</label>
                    <input
                      className="form-control"
                      value={ofertaParcela}
                      onChange={(e) => setOfertaParcela(e.target.value)}
                      placeholder="1.980,00"
                    />
                  </div>
                  <div>
                    <label className="cli-field-label">Meia-Parcela (R$)</label>
                    <input
                      className="form-control"
                      value={ofertaMeiaParcela}
                      onChange={(e) => setOfertaMeiaParcela(e.target.value)}
                      placeholder="990,00"
                    />
                  </div>
                  <div>
                    <label className="cli-field-label">Taxa Adm (%)</label>
                    <input
                      className="form-control"
                      value={ofertaTaxa}
                      onChange={(e) => setOfertaTaxa(e.target.value)}
                      placeholder="18"
                    />
                  </div>
                </div>

                <div>
                  <label className="cli-field-label">
                    {ofertaTipo === 'promocao' ? 'Regras, Condições e Validade' : 'Estratégia de Lance / Observações de Venda'}
                  </label>
                  <textarea
                    className="form-control"
                    rows={3}
                    value={ofertaObs}
                    onChange={(e) => setOfertaObs(e.target.value)}
                    placeholder={
                      ofertaTipo === 'promocao'
                        ? 'Válido até 31/12. Aplicável para cartas a partir de R$ 200 mil...'
                        : 'Ex: Aceita lance embutido de 30% + lance fixo 25%. Ideal para alavancagem com aluguel.'
                    }
                  />
                </div>

                <div>
                  <label className="cli-field-label">Imagem / Arte da Carta ou Promoção (opcional)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <label
                      className="btn btn-secondary"
                      style={{ fontSize: 12.5, padding: '6px 12px', cursor: 'pointer', margin: 0 }}
                    >
                      <Upload size={13} /> {ofertaImagemUrl ? 'Trocar imagem' : 'Anexar imagem'}
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (file.size > 4 * 1024 * 1024) {
                            toast.error('A imagem deve ter no máximo 4 MB.');
                            return;
                          }
                          const dataUrl = await lerArquivoDataUrl(file);
                          setOfertaImagemUrl(dataUrl);
                        }}
                      />
                    </label>
                    {ofertaImagemUrl && (
                      <>
                        <img
                          src={ofertaImagemUrl}
                          alt="Prévia da oferta"
                          style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-light)' }}
                        />
                        <button
                          type="button"
                          onClick={() => setOfertaImagemUrl('')}
                          className="cli-icon-action"
                          style={{ color: 'var(--red)' }}
                        >
                          Remover
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <button type="submit" disabled={salvando} className="btn btn-primary" style={{ justifyContent: 'center' }}>
                  {salvando ? 'Salvando...' : ofertaEditId ? 'Atualizar na Tabela da IA' : 'Salvar na Tabela da IA'}
                </button>
              </form>

              <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Catálogo Ativo na IA ({ofertas.length})
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {(['todas', 'carta', 'promocao'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setOfertaFiltro(f)}
                        className={`cli-filter-pill${ofertaFiltro === f ? ' solid-active' : ''}`}
                      >
                        {f === 'todas' ? 'Todas' : f === 'carta' ? 'Cartas' : 'Promoções'}
                      </button>
                    ))}
                  </div>
                </div>

                {ofertas.filter((o) => ofertaFiltro === 'todas' || o.tipo === ofertaFiltro).length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                    Nenhuma carta básica ou promoção cadastrada ainda. Cadastre ao lado para a Zoe e o Léo usarem nas vendas.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
                    {ofertas
                      .filter((o) => ofertaFiltro === 'todas' || o.tipo === ofertaFiltro)
                      .map((o) => (
                        <div key={o.id} className="cli-appt-row" style={{ alignItems: 'flex-start', opacity: o.ativo ? 1 : 0.55 }}>
                          <div style={{ flex: '1 1 240px', minWidth: 180 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className={`saas-delta-pill ${o.tipo === 'promocao' ? 'up' : 'neutral'}`} style={{ fontSize: 11 }}>
                                {o.tipo === 'promocao' ? 'Promoção' : 'Carta'}
                              </span>
                              <span className="saas-delta-pill neutral" style={{ fontSize: 11 }}>
                                {o.segmento} · {o.administradora}
                              </span>
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginTop: 4 }}>
                              {o.titulo || (o.valorCarta > 0 ? `Carta ${fmtBRL(o.valorCarta)}` : 'Oferta')}
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                              {o.valorCarta > 0 && <span>Crédito: <strong>{fmtBRL(o.valorCarta)}</strong></span>}
                              {o.prazoMeses > 0 && <span>Prazo: <strong>{o.prazoMeses}x</strong></span>}
                              {o.parcelaNormal > 0 && <span>Parcela: <strong>{fmtBRL(o.parcelaNormal)}</strong></span>}
                              {o.parcelaReduzida > 0 && <span>Meia: <strong>{fmtBRL(o.parcelaReduzida)}</strong></span>}
                              {o.taxaAdmPct > 0 && <span>Taxa: <strong>{o.taxaAdmPct}%</strong></span>}
                            </div>
                            {o.observacoes && (
                              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.4 }}>
                                {o.observacoes}
                              </div>
                            )}
                            {o.imagemUrl && (
                              <div style={{ marginTop: 6 }}>
                                <img
                                  src={o.imagemUrl}
                                  alt={o.titulo || 'Imagem da carta'}
                                  style={{ maxWidth: 180, maxHeight: 110, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-light)' }}
                                />
                              </div>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
                            <button
                              type="button"
                              onClick={() => alternarAtivoOferta(o.id, !o.ativo)}
                              className="cli-icon-action"
                              style={{ color: o.ativo ? 'var(--green)' : 'var(--text-muted)' }}
                            >
                              {o.ativo ? 'Ativo' : 'Pausado'}
                            </button>
                            <button type="button" onClick={() => editarOferta(o)} className="cli-icon-action">
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => excluirRegistro('oferta', o.id)}
                              className="cli-icon-action"
                              style={{ color: 'var(--red)' }}
                              title="Excluir"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Simular atendimento ou consultar a {config.nomeAssistente || 'Zoe'}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setIaModo('simular_lead')}
                      className={`cli-filter-pill${iaModo === 'simular_lead' ? ' active' : ''}`}
                    >
                      <Bot size={13} /> Simular Lead (WhatsApp)
                    </button>
                    <button
                      type="button"
                      onClick={() => setIaModo('duvida')}
                      className={`cli-filter-pill${iaModo === 'duvida' ? ' active' : ''}`}
                    >
                      <Sparkles size={13} /> Consultar Carteira
                    </button>
                    <button
                      type="button"
                      onClick={() => setIaModo('mensagem')}
                      className={`cli-filter-pill${iaModo === 'mensagem' ? ' active' : ''}`}
                    >
                      <MessageSquare size={13} /> Redigir Mensagem
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {[
                    { label: 'Ademicon: Aposentadoria Imobiliária', modo: 'simular_lead' as const, prompt: 'Como funciona a Aposentadoria Imobiliária na Ademicon para gerar renda passiva com aluguéis?' },
                    { label: 'Ademicon: Home Equity × Consórcio', modo: 'simular_lead' as const, prompt: 'Qual a diferença entre Home Equity, Cota Equity e Consórcio de Imóveis na Ademicon?' },
                    { label: 'Ademicon: Lance Fidelidade e Embutido', modo: 'simular_lead' as const, prompt: 'Como funcionam o Lance Fidelidade, Lance Fixo e Lance Embutido na Ademicon?' },
                    { label: 'Testar: "Consórcio não demora muito?"', modo: 'simular_lead' as const, prompt: 'Consórcio não demora muito para contemplar? Não é melhor eu financiar o imóvel logo?' },
                    { label: 'Assembleias nos próximos 7 dias', modo: 'duvida' as const, prompt: 'Quais clientes e cotas têm assembleia nos próximos 7 dias?' },
                  ].map((at) => (
                    <button
                      key={at.label}
                      type="button"
                      disabled={iaCarregando}
                      onClick={() => consultarAssistente(at.prompt, at.modo)}
                      className="cli-filter-pill"
                      style={{ height: 30, fontSize: 12 }}
                    >
                      {at.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    className="form-control"
                    style={{ flex: '1 1 280px' }}
                    placeholder={
                      iaModo === 'simular_lead'
                        ? 'Digite uma pergunta como se fosse um lead no WhatsApp para testar o treinamento da Zoe...'
                        : iaModo === 'mensagem'
                          ? 'Ex: "Escreva um aviso de contemplação parabenizando o cliente"'
                          : 'Pergunte qualquer coisa sobre sua carteira, cotas, vencimentos ou estratégia de lance...'
                    }
                    value={iaPergunta}
                    onChange={(e) => setIaPergunta(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        consultarAssistente();
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={iaCarregando || iaPergunta.trim().length < 3}
                    onClick={() => consultarAssistente()}
                    className="btn btn-primary"
                    style={{ fontWeight: 600, fontSize: 13 }}
                  >
                    <Wand2 size={14} /> {iaCarregando ? 'Consultando...' : 'Enviar'}
                  </button>
                </div>
              </div>

              {iaHistorico.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {iaHistorico.map((item, idx) => (
                    <div key={idx} className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent)' }}>
                          {item.modo === 'simular_lead' ? '[Simulação de Lead] ' : ''}
                          {item.pergunta}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(item.resposta);
                            toast.success('Texto copiado!');
                          }}
                          className="cli-icon-action"
                          style={{ height: 28 }}
                        >
                          <Copy size={12} /> Copiar
                        </button>
                      </div>
                      <div style={{ fontSize: 13.5, color: 'var(--text-primary)', lineHeight: 1.65, whiteSpace: 'pre-line' }}>
                        {item.resposta}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ABA 6: CENTRAL WHATSAPP & REGRAS DA ZOE */}
      {!carregando && aba === 'assembleia' && (
        <div className={`cli-card ${styles.panel}`} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <CalendarioConsorcio cotas={cotas} />
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              Enviar Resultado da Assembleia por Imagem
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Anexe a imagem da Loteria Federal / contemplação e dispare para todos os grupos de WhatsApp vinculados (ou filtre por número de grupo, nome do grupo ou cliente).
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="btn btn-secondary" style={{ fontSize: 12.5, padding: '6px 12px', cursor: 'pointer', margin: 0 }}>
              <Upload size={13} /> {resAssImgUrl ? 'Trocar imagem' : 'Anexar imagem do resultado'}
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 4 * 1024 * 1024) {
                    toast.error('A imagem deve ter no máximo 4 MB.');
                    return;
                  }
                  const dataUrl = await lerArquivoDataUrl(file);
                  setResAssImgUrl(dataUrl);
                }}
              />
            </label>
            <FiltroConsorcio valor={tipoAssembleia} alterar={setTipoAssembleia} />
            <input
              className="form-control"
              list="grupos-assembleia-opcoes"
              style={{ width: 280, height: 34, fontSize: 12.5 }}
              value={resAssGrupo}
              onChange={(e) => setResAssGrupo(e.target.value)}
              placeholder="Nº do grupo ou nome do grupo/cliente (vazio = todos)"
            />
            <datalist id="grupos-assembleia-opcoes">
              {Array.from(
                new Set([
                  ...cotas.map((c) => c.grupo).filter(Boolean),
                  ...clientes.map((c) => c.whatsappGrupoNome).filter(Boolean),
                ])
              ).map((op) => (
                <option key={op} value={op} />
              ))}
            </datalist>
            <input
              className="form-control"
              style={{ width: 190, height: 34, fontSize: 12.5 }}
              value={resAssCotaContemplada}
              onChange={(e) => setResAssCotaContemplada(e.target.value)}
              placeholder="Cota contemplada (ex.: 762)"
            />
            {resAssImgUrl && (
              <img
                src={resAssImgUrl}
                alt="Resultado da assembleia"
                style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-light)' }}
              />
            )}
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={!resAssSemLegenda}
                onChange={(e) => setResAssSemLegenda(!e.target.checked)}
              />
              <span>Incluir mensagem de texto junto com a imagem</span>
            </label>
            {!resAssSemLegenda && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
                <span>Variáveis:</span>
                {['{nome}', '{cota_contemplada}', '{cota}', '{grupo}'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => inserirVariavelLegenda(tag)}
                    title="Coloca a variável onde está o cursor no texto"
                    className="btn btn-secondary"
                    style={{ fontSize: 11, padding: '2px 7px', height: 22 }}
                  >
                    + {tag}
                  </button>
                ))}
                {resAssLegenda && (
                  <button
                    type="button"
                    onClick={() => setResAssLegenda('')}
                    className="btn btn-secondary"
                    style={{ fontSize: 11, padding: '2px 7px', height: 22, color: 'var(--red)' }}
                  >
                    Limpar texto
                  </button>
                )}
              </div>
            )}
          </div>
          {!resAssSemLegenda && (
            <div>
              <div className="legenda-toolbar" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', padding: '5px 6px', border: '1px solid var(--border)', borderBottom: 'none', borderRadius: '10px 10px 0 0', background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))' }}>
                {[
                  { r: 'B', t: 'Negrito (*texto*)', a: () => formatarLegenda('*'), s: { fontWeight: 800 } },
                  { r: 'I', t: 'Itálico (_texto_)', a: () => formatarLegenda('_'), s: { fontStyle: 'italic', fontFamily: 'Georgia, serif' } },
                  { r: 'S', t: 'Riscado (~texto~)', a: () => formatarLegenda('~'), s: { textDecoration: 'line-through' } },
                  { r: '</>', t: 'Monoespaçado (```texto```)', a: () => formatarLegenda('```'), s: { fontFamily: 'monospace', fontSize: 11 } },
                  { r: '• Lista', t: 'Transforma as linhas selecionadas em lista', a: () => listaLegenda(), s: { fontSize: 11 } },
                ].map((b) => (
                  <button
                    key={b.r}
                    type="button"
                    title={b.t}
                    aria-label={b.t}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={b.a}
                    className="btn btn-secondary"
                    style={{ height: 26, minWidth: 28, padding: '0 8px', fontSize: 12.5, ...(b.s as any) }}
                  >
                    {b.r}
                  </button>
                ))}
                <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 4px' }} />
                {['📊', '🎉', '🏆', '✅', '📌', '💰', '👏', '🙏'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    title={`Inserir ${em}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => inserirVariavelLegenda(em)}
                    className="btn btn-secondary"
                    style={{ height: 26, width: 28, padding: 0, fontSize: 14 }}
                  >
                    {em}
                  </button>
                ))}
                <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--text-muted)' }}>Selecione o texto e clique para formatar</span>
              </div>
              <textarea
                className="form-control"
                rows={7}
                style={{ fontSize: 13.5, lineHeight: 1.45, borderRadius: '0 0 10px 10px', resize: 'vertical' }}
                value={resAssLegenda}
                ref={legendaAssembleiaRef}
                onFocus={(e) => (legendaAssembleiaRef.current = e.currentTarget)}
                onChange={(e) => setResAssLegenda(e.target.value)}
                placeholder="Ex: Bom dia {nome}! ... Neste mês, a cota contemplada foi a {cota_contemplada}, e a sua cota é: {cota} do grupo {grupo}."
              />
              {resAssLegenda.trim() && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Prévia no WhatsApp (com dados de exemplo)</div>
                  <div style={{ background: 'var(--dk-bg-efeae2, #efeae2)', borderRadius: 10, padding: 10 }}>
                    <div style={{ background: 'var(--dk-bg-d9fdd3, #d9fdd3)', borderRadius: '8px 0 8px 8px', padding: '8px 10px', marginLeft: 'auto', maxWidth: 420, fontSize: 13, lineHeight: 1.35, color: 'var(--dk-tx-111b21, #111b21)', boxShadow: '0 1px 0.5px rgba(11,20,26,.13)', wordBreak: 'break-word' }}>
                      {previaFormatacaoWhatsApp(resAssLegenda)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              disabled={disparandoRotina !== null || !resAssImgUrl}
              onClick={() => enviarResultadoAssembleiaImagem()}
              className="btn btn-primary"
              style={{ fontSize: 12.5, fontWeight: 600 }}
            >
              {disparandoRotina === 'resultado_img' ? 'Enviando nos grupos...' : 'Enviar Resultado nos Grupos'}
            </button>
            {resAssImgUrl && (
              <button type="button" onClick={() => setResAssImgUrl('')} className="btn btn-secondary" style={{ fontSize: 12.5 }}>
                Limpar imagem
              </button>
            )}
          </div>
        </div>
      )}

      {!carregando && aba === 'comunicados' && (
        <div className={styles.panel} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 520px), 1fr))', gap: 16, alignItems: 'start' }}>
          {/* Escrever o comunicado */}
          <div className="cli-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Megaphone size={18} color="var(--accent)" /> Novo comunicado
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                Mande um aviso para os grupos de WhatsApp dos seus clientes: novidades, prazos, feriados, campanhas. O texto aceita as variáveis de cada cliente.
              </div>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
              <span>Variáveis:</span>
              {['{nome}', '{cota}', '{grupo}'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => inserirVariavelLegenda(tag, 'comunicado')}
                  title="Coloca a variável onde está o cursor no texto"
                  className="btn btn-secondary"
                  style={{ fontSize: 11, padding: '2px 7px', height: 22 }}
                >
                  + {tag}
                </button>
              ))}
            </div>

            <div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', padding: '5px 6px', border: '1px solid var(--border)', borderBottom: 'none', borderRadius: '10px 10px 0 0', background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))' }}>
                {[
                  { r: 'B', t: 'Negrito (*texto*)', a: () => formatarLegenda('*', '*', 'comunicado'), s: { fontWeight: 800 } },
                  { r: 'I', t: 'Itálico (_texto_)', a: () => formatarLegenda('_', '_', 'comunicado'), s: { fontStyle: 'italic', fontFamily: 'Georgia, serif' } },
                  { r: 'S', t: 'Riscado (~texto~)', a: () => formatarLegenda('~', '~', 'comunicado'), s: { textDecoration: 'line-through' } },
                  { r: '</>', t: 'Monoespaçado (```texto```)', a: () => formatarLegenda('```', '```', 'comunicado'), s: { fontFamily: 'monospace', fontSize: 11 } },
                  { r: '• Lista', t: 'Transforma as linhas selecionadas em lista', a: () => listaLegenda('comunicado'), s: { fontSize: 11 } },
                ].map((b) => (
                  <button
                    key={b.r}
                    type="button"
                    title={b.t}
                    aria-label={b.t}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={b.a}
                    className="btn btn-secondary"
                    style={{ height: 26, minWidth: 28, padding: '0 8px', fontSize: 12.5, ...(b.s as any) }}
                  >
                    {b.r}
                  </button>
                ))}
                <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 4px' }} />
                {['📢', '📌', '⚠️', '🎉', '✅', '📅', '💰', '🙏'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    title={`Inserir ${em}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => inserirVariavelLegenda(em, 'comunicado')}
                    className="btn btn-secondary"
                    style={{ height: 26, width: 28, padding: 0, fontSize: 14 }}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <textarea
                className="form-control"
                rows={9}
                style={{ fontSize: 13.5, lineHeight: 1.45, borderRadius: '0 0 10px 10px', resize: 'vertical' }}
                value={comTexto}
                ref={comunicadoRef}
                onChange={(e) => setComTexto(e.target.value)}
                placeholder={'Ex: 📢 *Comunicado*\nOlá, {nome}! Na próxima segunda (feriado) não teremos atendimento. Qualquer dúvida sobre a sua cota {cota}, é só chamar aqui.'}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label className="btn btn-secondary" style={{ height: 34, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <Paperclip size={14} /> {comAnexo ? 'Trocar anexo' : 'Anexar imagem ou PDF'}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    if (f.size > 15 * 1024 * 1024) {
                      toast.error('O arquivo passa de 15 MB.');
                      return;
                    }
                    if (!/^image\//.test(f.type) && f.type !== 'application/pdf') {
                      toast.error('Envie uma imagem ou um PDF.');
                      return;
                    }
                    setComAnexo(await lerArquivoDataUrl(f));
                    setComAnexoNome(f.name);
                  }}
                />
              </label>
              {comAnexo && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, padding: '4px 10px', borderRadius: 99, background: 'var(--bg-card2, var(--dk-bg-f4f3ef, #f4f3ef))', border: '1px solid var(--border)' }}>
                  {/^data:image\//.test(comAnexo) ? '🖼️' : '📄'} {comAnexoNome}
                  <button type="button" onClick={() => { setComAnexo(''); setComAnexoNome(''); }} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'inline-flex' }} aria-label="Remover anexo">
                    <X size={13} />
                  </button>
                </span>
              )}
            </div>

            {(comTexto.trim() || comAnexo) && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Prévia no WhatsApp (com dados de exemplo)</div>
                <div style={{ background: 'var(--dk-bg-efeae2, #efeae2)', borderRadius: 10, padding: 10 }}>
                  <div style={{ background: 'var(--dk-bg-d9fdd3, #d9fdd3)', borderRadius: '8px 0 8px 8px', padding: '8px 10px', marginLeft: 'auto', maxWidth: 440, fontSize: 13, lineHeight: 1.35, color: 'var(--dk-tx-111b21, #111b21)', boxShadow: '0 1px 0.5px rgba(11,20,26,.13)', wordBreak: 'break-word' }}>
                    {comAnexo && /^data:image\//.test(comAnexo) && (
                      <img src={comAnexo} alt="" style={{ display: 'block', width: '100%', borderRadius: 6, marginBottom: comTexto.trim() ? 6 : 0 }} />
                    )}
                    {comAnexo && !/^data:image\//.test(comAnexo) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'rgba(0,0,0,0.05)', borderRadius: 6, marginBottom: comTexto.trim() ? 6 : 0 }}>
                        📄 <span style={{ fontWeight: 600 }}>{comAnexoNome}</span>
                      </div>
                    )}
                    {comTexto.trim() && previaFormatacaoWhatsApp(comTexto)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Para quem vai + envio + histórico */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="cli-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>Para quem vai</div>
              <FiltroConsorcio valor={tipoCom} alterar={tipo => {
                consultaCom.current++;
                setComDestinos([]);
                setComSelecionados([]);
                setComBusca('');
                setTipoCom(tipo);
              }} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`cli-filter-pill${comModo === 'todos' ? ' solid-active' : ''}`}
                  onClick={() => setComModo('todos')}
                  style={{ height: 32 }}
                >
                  Todos os grupos do filtro ({comDestinos.length})
                </button>
                <button
                  type="button"
                  className={`cli-filter-pill${comModo === 'escolher' ? ' solid-active' : ''}`}
                  onClick={() => setComModo('escolher')}
                  style={{ height: 32 }}
                >
                  Escolher grupos{comSelecionados.length > 0 ? ` (${comSelecionados.length})` : ''}
                </button>
              </div>

              {comModo === 'escolher' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
                      <input
                        className="form-control"
                        value={comBusca}
                        onChange={(e) => setComBusca(e.target.value)}
                        placeholder="Buscar cliente, grupo ou cota..."
                        style={{ paddingLeft: 30, height: 34, fontSize: 13 }}
                      />
                    </div>
                    <button type="button" className="btn btn-secondary" style={{ height: 34, fontSize: 12 }} onClick={() => setComSelecionados([])}>
                      Limpar
                    </button>
                  </div>
                  {(() => {
                    const q = comBusca.trim().toLowerCase();
                    const lista = comDestinos.filter(
                      (d) =>
                        !q ||
                        d.nomeCliente.toLowerCase().includes(q) ||
                        d.nomeGrupo.toLowerCase().includes(q) ||
                        d.cotas.some((c) => c.toLowerCase().includes(q)) ||
                        d.grupos.some((g) => g.toLowerCase().includes(q))
                    );
                    const todosMarcados = lista.length > 0 && lista.every((d) => comSelecionados.includes(d.jid));
                    return (
                      <>
                        {lista.length > 0 && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={todosMarcados}
                              onChange={() =>
                                setComSelecionados((prev) =>
                                  todosMarcados
                                    ? prev.filter((j) => !lista.some((d) => d.jid === j))
                                    : Array.from(new Set([...prev, ...lista.map((d) => d.jid)]))
                                )
                              }
                            />
                            Marcar {q ? 'os encontrados' : 'todos'} ({lista.length})
                          </label>
                        )}
                        <div style={{ maxHeight: 340, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
                          {lista.length === 0 ? (
                            <div style={{ padding: 16, fontSize: 12.5, color: 'var(--text-muted)', textAlign: 'center' }}>
                              {comDestinos.length === 0 ? 'Nenhum cliente com grupo de WhatsApp vinculado.' : 'Nada encontrado.'}
                            </div>
                          ) : (
                            lista.map((d) => {
                              const marcado = comSelecionados.includes(d.jid);
                              return (
                                <label
                                  key={d.jid}
                                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--border-light, var(--dk-bd-f0efeb, #f0efeb))', cursor: 'pointer', background: marcado ? 'rgba(96,0,0,0.04)' : undefined }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={marcado}
                                    onChange={() =>
                                      setComSelecionados((prev) => (marcado ? prev.filter((j) => j !== d.jid) : [...prev, d.jid]))
                                    }
                                  />
                                  <span style={{ minWidth: 0 }}>
                                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{d.nomeCliente || d.nomeGrupo}</span>
                                    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {d.nomeGrupo}
                                      {d.grupos.length > 0 ? ` · Grupo ${d.grupos.join(', ')}` : ''}
                                      {d.cotas.length > 0 ? ` · Cota ${d.cotas.join(', ')}` : ''}
                                    </span>
                                  </span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}

              <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                🛡️ <strong>Envio seguro contra bloqueio:</strong> um grupo a cada 15 a 30 segundos, pausa de 6 a 10 min a cada 35 envios, só de segunda a sábado das 8h às 20h e no máximo 800 mensagens por dia neste número (somando boletos, lembretes e comunicados).
                {comTotalDestinos > 0 && (
                  <>
                    {' '}Tempo estimado: cerca de{' '}
                    <strong>
                      {(() => {
                        const min = Math.ceil((comTotalDestinos * 22.5 + Math.floor(comTotalDestinos / 35) * 480) / 60);
                        return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`;
                      })()}
                    </strong>
                    . Pode fechar a tela: o envio continua sozinho.
                  </>
                )}
              </div>

              <button type="button" className="btn btn-primary"
                disabled={comEnviando || comHaEnvioEmAndamento || (!comTexto.trim() && !comAnexo) || comTotalDestinos === 0}
                onClick={() => revisar('Conferir comunicado' + (tipoCom ? ' · ' + TIPO_BEM_LABEL[tipoCom] : ' · Todos os tipos'), gruposComunicado.map(d => ({
                  nome: d.nomeCliente || d.nomeGrupo, detalhe: d.nomeGrupo || d.jid,
                })), enviarComunicado)}>
                {comHaEnvioEmAndamento ? 'Aguarde o comunicado em andamento' : 'Conferir destinatários (' + comTotalDestinos + ')'}
              </button>
            </div>

            <div className="cli-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>Envios nos grupos</span>
                <button type="button" className="cli-icon-action" onClick={() => carregarComunicados(false)} title="Atualizar">
                  <RefreshCw size={13} />
                </button>
              </div>
              {comHistorico.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Nenhum comunicado enviado ainda.</div>
              ) : (
                comHistorico.map((c) => {
                  const pct = c.total > 0 ? Math.round(((c.enviados + c.erros) / c.total) * 100) : 0;
                  return (
                    <div key={c.id} style={{ padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                        <span>{new Date(c.criadoEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}{c.anexoNome ? ` · ${c.anexoTipo === 'image' ? '🖼️' : '📄'} ${c.anexoNome}` : ''}</span>
                        <span style={{ fontWeight: 700, color: c.status === 'enviando' ? 'var(--dk-tx-a16207, #a16207)' : c.status === 'interrompido' || c.status === 'cancelado' ? 'var(--red)' : 'var(--dk-tx-15803d, #15803d)' }}>
                          {c.status === 'enviando'
                            ? c.espera === 'whatsapp'
                              ? `Aguardando o WhatsApp conectar · ${c.enviados + c.erros} de ${c.total}`
                              : c.espera === 'horario'
                              ? `Aguardando horário (seg a sáb, 8h–20h) · ${c.enviados + c.erros} de ${c.total}`
                              : c.espera === 'limite_dia'
                                ? `Limite diário atingido, continua amanhã · ${c.enviados + c.erros} de ${c.total}`
                                : `Enviando ${c.enviados + c.erros} de ${c.total}`
                            : c.status === 'interrompido'
                              ? 'Interrompido'
                              : c.status === 'cancelado'
                                ? 'Parado'
                                : 'Concluído'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {c.tipo === 'assembleia' && <strong style={{ color: 'var(--accent)' }}>Resultado da assembleia · </strong>}
                        {c.texto || '(só anexo)'}
                      </div>
                      {c.status === 'enviando' && (
                        <div style={{ height: 6, borderRadius: 99, background: 'var(--bg-card2, var(--dk-bg-f0efeb, #f0efeb))', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent, #600000)', transition: 'width .4s' }} />
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text-muted)' }}>
                        <span>{c.enviados} enviado(s){c.erros > 0 ? ` · ${c.erros} com erro` : ''} · {c.total} grupo(s)</span>
                        {c.status === 'enviando' && (
                          <button
                            type="button"
                            onClick={() => pararComunicado(c.id)}
                            style={{ border: '1px solid var(--border)', background: 'transparent', color: 'var(--red)', borderRadius: 8, padding: '3px 10px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
                          >
                            Parar envio
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {!carregando && aba === 'whatsapp' && (
        <div className={styles.panel} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className={styles.waToolbar}>
            <div role="group" aria-label="Ferramentas do WhatsApp">
              <button
                type="button"
                onClick={() => setSubAbaWa('central')}
                aria-pressed={subAbaWa === 'central'}
              >
                <WhatsAppIcon size={18} color="currentColor" /> WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setSubAbaWa('assembleia')}
                aria-pressed={subAbaWa === 'assembleia'}
              >
                <CalendarCheck2 size={16} /> Resultado da assembleia
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubAbaWa('regras');
                  consultarWhatsApp();
                  carregarGruposWa();
                }}
                aria-pressed={subAbaWa === 'regras'}
              >
                <Settings2 size={16} /> Grupos e mensagens
              </button>
            </div>
            <button
              type="button"
              disabled={carregandoGrupos}
              onClick={() => {
                consultarWhatsApp();
                carregarGruposWa();
              }}
            >
              <RefreshCw size={15} className={carregandoGrupos ? 'animate-spin' : ''} /> Sincronizar grupos ({gruposWa.length})
            </button>
          </div>

          {subAbaWa === 'central' && (
            <ConectarConsorcio.Provider value={abrirConexao}>
              <ConsorcioRascunho.Provider value={rascunhoAniversario}><WhatsAppPlataformaConsorcio /></ConsorcioRascunho.Provider>
            </ConectarConsorcio.Provider>
          )}

          {subAbaWa === 'assembleia' && (
            <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Enviar Resultado da Assembleia por Imagem
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Anexe a imagem com os números contemplados e dispare para todos os grupos de WhatsApp vinculados (ou filtre por um grupo específico).
                </div>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="btn btn-secondary" style={{ fontSize: 12.5, padding: '6px 12px', cursor: 'pointer', margin: 0 }}>
                  <Upload size={13} /> {resAssImgUrl ? 'Trocar imagem' : 'Anexar imagem do resultado'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      if (file.size > 4 * 1024 * 1024) {
                        toast.error('A imagem deve ter no máximo 4 MB.');
                        return;
                      }
                      const dataUrl = await lerArquivoDataUrl(file);
                      setResAssImgUrl(dataUrl);
                    }}
                  />
                </label>
                <FiltroConsorcio valor={tipoAssembleia} alterar={setTipoAssembleia} />
                <input
                  className="form-control"
                  list="grupos-assembleia-opcoes"
                  style={{ width: 280, height: 34, fontSize: 12.5 }}
                  value={resAssGrupo}
                  onChange={(e) => setResAssGrupo(e.target.value)}
                  placeholder="Nº do grupo ou nome do grupo/cliente (vazio = todos)"
                />
                <datalist id="grupos-assembleia-opcoes">
                  {Array.from(
                    new Set([
                      ...cotas.map((c) => c.grupo).filter(Boolean),
                      ...clientes.map((c) => c.whatsappGrupoNome).filter(Boolean),
                    ])
                  ).map((op) => (
                    <option key={op} value={op} />
                  ))}
                </datalist>
                <input
                  className="form-control"
                  style={{ width: 190, height: 34, fontSize: 12.5 }}
                  value={resAssCotaContemplada}
                  onChange={(e) => setResAssCotaContemplada(e.target.value)}
                  placeholder="Cota contemplada (ex.: 762)"
                />
                {resAssImgUrl && (
                  <img
                    src={resAssImgUrl}
                    alt="Resultado da assembleia"
                    style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border-light)' }}
                  />
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
                <span>Variáveis automáticas por cliente:</span>
                {['{nome}', '{cota_contemplada}', '{cota}', '{grupo}'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => inserirVariavelLegenda(tag)}
                    title="Coloca a variável onde está o cursor no texto"
                    className="btn btn-secondary"
                    style={{ fontSize: 11, padding: '2px 7px', height: 22 }}
                  >
                    + {tag}
                  </button>
                ))}
              </div>
              <div>
                <div className="legenda-toolbar" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', padding: '5px 6px', border: '1px solid var(--border)', borderBottom: 'none', borderRadius: '10px 10px 0 0', background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))' }}>
                  {[
                    { r: 'B', t: 'Negrito (*texto*)', a: () => formatarLegenda('*'), s: { fontWeight: 800 } },
                    { r: 'I', t: 'Itálico (_texto_)', a: () => formatarLegenda('_'), s: { fontStyle: 'italic', fontFamily: 'Georgia, serif' } },
                    { r: 'S', t: 'Riscado (~texto~)', a: () => formatarLegenda('~'), s: { textDecoration: 'line-through' } },
                    { r: '</>', t: 'Monoespaçado (```texto```)', a: () => formatarLegenda('```'), s: { fontFamily: 'monospace', fontSize: 11 } },
                    { r: '• Lista', t: 'Transforma as linhas selecionadas em lista', a: () => listaLegenda(), s: { fontSize: 11 } },
                  ].map((b) => (
                    <button
                      key={b.r}
                      type="button"
                      title={b.t}
                      aria-label={b.t}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={b.a}
                      className="btn btn-secondary"
                      style={{ height: 26, minWidth: 28, padding: '0 8px', fontSize: 12.5, ...(b.s as any) }}
                    >
                      {b.r}
                    </button>
                  ))}
                  <span style={{ width: 1, height: 18, background: 'var(--border)', margin: '0 4px' }} />
                  {['📊', '🎉', '🏆', '✅', '📌', '💰', '👏', '🙏'].map((em) => (
                    <button
                      key={em}
                      type="button"
                      title={`Inserir ${em}`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => inserirVariavelLegenda(em)}
                      className="btn btn-secondary"
                      style={{ height: 26, width: 28, padding: 0, fontSize: 14 }}
                    >
                      {em}
                    </button>
                  ))}
                  <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--text-muted)' }}>Selecione o texto e clique para formatar</span>
                </div>
                <textarea
                  className="form-control"
                  rows={7}
                  style={{ fontSize: 13.5, lineHeight: 1.45, borderRadius: '0 0 10px 10px', resize: 'vertical' }}
                  value={resAssLegenda}
                  ref={legendaAssembleiaRef}
                  onFocus={(e) => (legendaAssembleiaRef.current = e.currentTarget)}
                  onChange={(e) => setResAssLegenda(e.target.value)}
                  placeholder="Ex: Bom dia {nome}! ... Neste mês, a cota contemplada foi a {cota_contemplada}, e a sua cota é: {cota} do grupo {grupo}."
                />
                {resAssLegenda.trim() && (
                  <div style={{ marginTop: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>Prévia no WhatsApp (com dados de exemplo)</div>
                    <div style={{ background: 'var(--dk-bg-efeae2, #efeae2)', borderRadius: 10, padding: 10 }}>
                      <div style={{ background: 'var(--dk-bg-d9fdd3, #d9fdd3)', borderRadius: '8px 0 8px 8px', padding: '8px 10px', marginLeft: 'auto', maxWidth: 420, fontSize: 13, lineHeight: 1.35, color: 'var(--dk-tx-111b21, #111b21)', boxShadow: '0 1px 0.5px rgba(11,20,26,.13)', wordBreak: 'break-word' }}>
                        {previaFormatacaoWhatsApp(resAssLegenda)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  disabled={disparandoRotina !== null || !resAssImgUrl}
                  onClick={() => enviarResultadoAssembleiaImagem()}
                  className="btn btn-primary"
                  style={{ fontSize: 12.5, fontWeight: 600 }}
                >
                  {disparandoRotina === 'resultado_img' ? 'Enviando nos grupos...' : 'Enviar Resultado nos Grupos'}
                </button>
                <input
                  className="form-control"
                  style={{ width: 190, height: 34, fontSize: 12.5 }}
                  value={resAssCotaContemplada}
                  onChange={(e) => setResAssCotaContemplada(e.target.value)}
                  placeholder="Cota contemplada (ex.: 762)"
                />
                {resAssImgUrl && (
                  <button type="button" onClick={() => setResAssImgUrl('')} className="btn btn-secondary" style={{ fontSize: 12.5 }}>
                    Limpar imagem
                  </button>
                )}
              </div>
            </div>
          )}

          {subAbaWa === 'regras' && (
        <div className="cli-settings-grid">
          <div className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <QrCode size={18} color="var(--accent)" /> WhatsApp Próprio do Assessor
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0', lineHeight: 1.5 }}>
                Conecte seu WhatsApp por QR Code para listar os grupos dos clientes, enviar os boletos em PDF e o resultado da assembleia direto nos grupos.
              </p>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: waStatus === 'conectado' ? 'var(--green-bg)' : 'var(--bg-card2)',
                border: waStatus === 'conectado' ? '1px solid var(--green-border)' : '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: waStatus === 'conectado' ? 'var(--green)' : 'var(--text-primary)' }}>
                  {waStatus === 'conectado'
                    ? 'WhatsApp Conectado'
                    : waStatus === 'qrcode'
                      ? 'QR Code pronto para leitura'
                      : waStatus === 'conectando'
                        ? 'Iniciando conexão...'
                        : 'WhatsApp Desconectado'}
                </div>
                {waStatus === 'conectado' && waPhone && (
                  <div style={{ fontSize: 12.5, color: 'var(--green)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                    Linha ativa: +{waPhone} {waProfile ? `(${waProfile})` : ''}
                  </div>
                )}
              </div>
              <span className={`saas-delta-pill ${waStatus === 'conectado' ? 'up' : 'neutral'}`}>
                {waStatus === 'conectado' ? 'Online' : waStatus === 'qrcode' ? 'Aguardando scan' : 'Offline'}
              </span>
            </div>

            {waErro && <div role="alert" style={{ color: 'var(--red)' }}>{waErro}
              <button type="button" className="btn btn-secondary" disabled={waCarregando} onClick={consultarWhatsApp}>Verificar conexão</button>
            </div>}
            {waQr && waStatus === 'qrcode' && !waCarregando && (
              <div style={{ textAlign: 'center', padding: 16, background: 'var(--dk-bg-ffffff, #ffffff)', border: '1px solid var(--border)', borderRadius: 12 }}>
                <img src={waQr} alt="QR Code WhatsApp Consórcios" style={{ width: 288, maxWidth: '100%', height: 'auto', margin: '0 auto', display: 'block', background: '#fff', padding: 12 }} />
                <div style={{ fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)', marginTop: 8 }}>
                  No WhatsApp, abra Aparelhos conectados → Conectar aparelho e leia o código.
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" disabled={waCarregando} onClick={() => alterarWhatsApp('generate')} className="btn btn-primary" style={{ fontSize: 13, fontWeight: 600 }}>
                {waCarregando ? 'Processando...' : waStatus === 'conectado' ? 'Trocar Aparelho' : 'Gerar QR Code'}
              </button>
              {waStatus === 'conectado' && (
                <button type="button" disabled={waCarregando} onClick={() => alterarWhatsApp('disconnect')} className="btn btn-danger" style={{ fontSize: 13 }}>
                  Desconectar
                </button>
              )}
              <button
                type="button"
                disabled={carregandoGrupos}
                onClick={() => {
                  consultarWhatsApp();
                  carregarGruposWa();
                }}
                className="btn btn-secondary"
                style={{ fontSize: 13 }}
              >
                <RefreshCw size={13} className={carregandoGrupos ? 'animate-spin' : ''} /> Sincronizar Grupos
              </button>
            </div>

            {/* Grupos Detectados */}
            <div style={{ paddingTop: 14, borderTop: '1px solid var(--border-light)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8 }}>
                Grupos Encontrados ({gruposWa.length})
              </div>
              {gruposWa.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Conecte seu WhatsApp acima e clique em <strong>Sincronizar Grupos</strong> para vincular cada cliente ao seu grupo.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                  {gruposWa.map((g) => (
                    <div
                      key={g.jid}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 9,
                        background: 'var(--bg-card2)',
                        border: '1px solid var(--border-light)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12.5,
                      }}
                    >
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{g.nome}</span>
                      {g.participantes > 0 && (
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          {g.participantes} membros
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Configurações da Assessoria & Template de Boleto */}
          <form onSubmit={salvarConfig} className="cli-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings2 size={18} color="var(--accent)" /> Identidade &amp; Mensagem de Boletos
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 10 }}>
              <div>
                <label className="cli-field-label">Nome da assessoria *</label>
                <input
                  className="form-control"
                  required
                  value={config.nomeAssessoria}
                  onChange={(e) => setConfig((c) => ({ ...c, nomeAssessoria: e.target.value }))}
                />
              </div>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-card2)', border: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span className="cli-field-label" style={{ marginBottom: 0 }}>Cores do Painel (Personalização)</span>
                {(config.corPrimaria || config.corSecundaria) && (
                  <button
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, corPrimaria: '', corSecundaria: '' }))}
                    className="cli-icon-action"
                  >
                    Restaurar padrão
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {[
                  { nome: 'Bordô Padrão', p: '#600000', s: '#a88948' },
                  { nome: 'Ademicon Vermelho', p: '#b91c1c', s: '#1e293b' },
                  { nome: 'Azul Executivo', p: '#1e3a8a', s: '#0ea5e9' },
                  { nome: 'Verde Esmeralda', p: '#14532d', s: '#d97706' },
                  { nome: 'Grafite Elegante', p: '#1f2937', s: '#a88948' },
                ].map((tema) => (
                  <button
                    key={tema.nome}
                    type="button"
                    onClick={() => setConfig((c) => ({ ...c, corPrimaria: tema.p, corSecundaria: tema.s }))}
                    className="cli-filter-pill"
                    style={{ fontSize: 11.5, padding: '4px 10px', gap: 6 }}
                  >
                    <span style={{ width: 11, height: 11, borderRadius: 99, background: tema.p, display: 'inline-block' }} />
                    {tema.nome}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                  Cor principal:
                  <input
                    type="color"
                    value={corPrimariaAtiva || '#600000'}
                    onChange={(e) => setConfig((c) => ({ ...c, corPrimaria: e.target.value }))}
                    style={{ width: 32, height: 26, padding: 0, border: '1px solid var(--border-light)', borderRadius: 6, cursor: 'pointer', background: 'transparent' }}
                  />
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                  Cor de destaque:
                  <input
                    type="color"
                    value={corSecundariaAtiva || '#a88948'}
                    onChange={(e) => setConfig((c) => ({ ...c, corSecundaria: e.target.value }))}
                    style={{ width: 32, height: 26, padding: 0, border: '1px solid var(--border-light)', borderRadius: 6, cursor: 'pointer', background: 'transparent' }}
                  />
                </label>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 10 }}>
              <div>
                <label className="cli-field-label">Administradoras atendidas</label>
                <input
                  className="form-control"
                  placeholder="Porto Seguro, Ademicon, Sicredi, Rodobens"
                  value={config.administradoras}
                  onChange={(e) => setConfig((c) => ({ ...c, administradoras: e.target.value }))}
                />
              </div>
              <div>
                <label className="cli-field-label">Horário de atendimento</label>
                <input
                  className="form-control"
                  value={config.horarioAtendimento}
                  onChange={(e) => setConfig((c) => ({ ...c, horarioAtendimento: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label className="cli-field-label">Mensagem padrão no disparo de boletos</label>
              <textarea
                className="form-control"
                rows={5}
                value={config.mensagemPadraoBoleto}
                onChange={(e) => setConfig((c) => ({ ...c, mensagemPadraoBoleto: e.target.value }))}
              />
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                Variáveis disponíveis: <code>{'{cliente}'}</code>, <code>{'{valor}'}</code>, <code>{'{vencimento}'}</code>, <code>{'{grupo_cota}'}</code>, <code>{'{linha_digitavel_bloco}'}</code>, <code>{'{pix_bloco}'}</code>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="cli-form-section-title" style={{ marginBottom: 0 }}>
                Atendimento manual
              </div>
              <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: 14 }}>
                Nenhuma IA responde nesta linha. Boletos, comunicados e avisos de assembleia
                só saem quando você inicia o envio.
              </p>

              <FiltroConsorcio valor={tipoAviso} alterar={setTipoAviso} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                <button
                  type="button"
                  disabled={disparandoRotina !== null}
                  onClick={conferirAvisos}
                  className="btn btn-secondary"
                  style={{ fontSize: 12.5, fontWeight: 600 }}
                >
                  {disparandoRotina === 'assembleia' ? 'Disparando...' : 'Conferir avisos de assembleia'}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 12, borderTop: '1px solid var(--border-light)' }}>
              <button type="submit" disabled={salvando} className="btn btn-primary" style={{ fontWeight: 600, fontSize: 13 }}>
                {salvando ? 'Salvando...' : 'Salvar Configurações'}
              </button>
            </div>
          </form>
        </div>
          )}
        </div>
      )}

      {/* ABA 7: EMISSÃO DE NFS-e (SOMENTE EMPRESA DO CONSULTOR) */}
      {financeiro && !carregando && aba === 'nfse' && (
        <div className={styles.panel} style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-card)' }}>
          <NfsePainelConsorcio modoCliente />
        </div>
      )}

      </>}
      {financeiro && mostrarModalEquipeGestor && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            className="cli-card"
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              overflow: 'hidden',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Consultores da Minha Gestão
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Marque os consultores que fazem parte da sua equipe para acompanhar clientes, cotas, boletos e comissões.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalEquipeGestor(false)}
                className="btn btn-secondary"
                style={{ padding: '4px 10px', fontSize: 12 }}
              >
                Fechar
              </button>
            </div>

            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360 }}>
              {consultoresDisponiveis.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
                  Nenhum outro usuário consultor encontrado no sistema ainda.
                </div>
              ) : (
                consultoresDisponiveis.map((u) => {
                  const marcado = equipeGestorSel.includes(u.userId);
                  return (
                    <label
                      key={u.userId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 10,
                        border: marcado ? '1px solid var(--accent)' : '1px solid var(--border)',
                        background: marcado ? 'rgba(96, 0, 0, 0.04)' : 'var(--bg-card)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={marcado}
                        onChange={(e) => {
                          setEquipeGestorSel((prev) =>
                            e.target.checked ? [...prev, u.userId] : prev.filter((id) => id !== u.userId)
                          );
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
                          {u.nome}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {u.email}
                          {u.consorciadoraNome ? ` · ${u.consorciadoraNome}` : ''}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-light)' }}>
              <button
                type="button"
                onClick={() => setMostrarModalEquipeGestor(false)}
                className="btn btn-secondary"
                style={{ fontSize: 12.5 }}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvandoEquipeGestor}
                onClick={async () => {
                  setSalvandoEquipeGestor(true);
                  try {
                    const res = await fetch('/api/consorcio', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        acao: 'salvar_equipe_gestor',
                        vendedoresIds: equipeGestorSel,
                      }),
                    });
                    const d = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      toast.error(d.error || 'Erro ao salvar equipe.');
                      return;
                    }
                    toast.success(`Equipe atualizada (${d.totalVinculados ?? equipeGestorSel.length} consultor(es))!`);
                    setMostrarModalEquipeGestor(false);
                    setFiltroGestorVendedorId('');
                    await carregar('');
                  } finally {
                    setSalvandoEquipeGestor(false);
                  }
                }}
                className="btn btn-primary"
                style={{ fontSize: 12.5, fontWeight: 600 }}
              >
                {salvandoEquipeGestor ? 'Salvando...' : 'Salvar Equipe'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
