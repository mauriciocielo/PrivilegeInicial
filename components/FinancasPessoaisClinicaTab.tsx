'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertCircle,
  Bot,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  Edit3,
  ExternalLink,
  FileText,
  Filter,
  LayoutGrid,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Printer,
  QrCode,
  ReceiptText,
  RefreshCw,
  Search,
  Send,
  Settings2,
  Share2,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import CompartilharResourceModal from './CompartilharResourceModal';
import { parseValorBR } from '../lib/valor-br';
import ClinicaAssinaturaCheckout, { type AssinaturaClinicaResumo } from './ClinicaAssinaturaCheckout';
import {
  gerarGradeHorariosDiaClinica,
  type ConfigClinicaItem,
  type ConsultaClinicaItem,
  type EvolucaoClinicaItem,
  type ModoTheoClinica,
  type OrcamentoClinicaItem,
  type PacienteClinicaItem,
  type ProfissionalClinicaItem,
  type ResumoClinica,
  type StatusConsultaClinica,
} from '../lib/financas-pessoais-clinica-utils';
import {
  abrirImpressaoPdfDocumentoClinico,
  montarMensagemDocumentoWhatsApp,
  type DocumentoClinicoInput,
} from '../lib/clinica-documentos-pdf';

interface GoogleEventoResumo {
  id: string;
  titulo: string;
  dataHoraIso: string;
  diaInteiro: boolean;
  local?: string;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

function iniciaisNome(nome: string): string {
  const parts = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function formatarDiaGrupo(isoDia: string, hojeIso: string): string {
  if (!isoDia || !/^\d{4}-\d{2}-\d{2}$/.test(isoDia)) return 'Sem data';
  if (isoDia === hojeIso) return 'Hoje';
  const amanhaDt = new Date(`${hojeIso}T12:00:00Z`);
  amanhaDt.setUTCDate(amanhaDt.getUTCDate() + 1);
  if (isoDia === amanhaDt.toISOString().slice(0, 10)) return 'Amanhã';
  const dt = new Date(`${isoDia}T12:00:00Z`);
  const fmtDia = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
  return fmtDia.charAt(0).toUpperCase() + fmtDia.slice(1);
}

const CORES_ESPECIALISTAS = ['#600000', '#0f766e', '#1d4ed8', '#8f6f2d', '#6d28d9', '#374151'];

const STATUS_CONSULTA_META: Record<
  StatusConsultaClinica,
  { label: string; bg: string; color: string; border: string }
> = {
  agendada: { label: 'Agendada', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  confirmada: { label: 'Confirmada', bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
  solicitada: { label: 'Solicitada (WhatsApp)', bg: '#fffbeb', color: '#b45309', border: '#fde68a' },
  em_atendimento: { label: 'Em atendimento', bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  realizada: { label: 'Realizada', bg: '#f3f2ee', color: '#3a3935', border: '#d3d0c8' },
  remarcar: { label: 'Remarcação solicitada', bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
  cancelada: { label: 'Cancelada', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  faltou: { label: 'Faltou', bg: '#fdf2f8', color: '#9d174d', border: '#fbcfe8' },
};

const STATUS_ORCAMENTO_META: Record<
  OrcamentoClinicaItem['status'],
  { label: string; bg: string; color: string; border: string }
> = {
  rascunho: { label: 'Rascunho', bg: '#f3f2ee', color: '#4a4945', border: '#d3d0c8' },
  enviado: { label: 'Enviado ao paciente', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  aprovado: { label: 'Aprovado', bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
  revisao: { label: 'Revisão solicitada', bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
};

function TheoCopilotoBox({
  modo,
  placeholder,
  texto,
  onTextoChange,
  carregando,
  onExecutar,
}: {
  modo: ModoTheoClinica;
  placeholder: string;
  texto: string;
  onTextoChange: (v: string) => void;
  carregando: boolean;
  onExecutar: () => void;
}) {
  return (
    <div
      style={{
        background: 'linear-gradient(135deg, #fbf9f4 0%, #f5f0e4 100%)',
        border: '1px solid #dfd0ad',
        borderRadius: 12,
        padding: '10px 12px',
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#600000' }}>
          <span
            style={{
              width: 22,
              height: 22,
              borderRadius: 7,
              background: '#171715',
              color: '#dfd0ad',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Bot size={13} />
          </span>
          Théo · Assistente IA para preenchimento rápido ({modo})
        </div>
        <span style={{ fontSize: 11, color: '#6e6c66' }}>Cole texto do WhatsApp ou descreva em linguagem natural</span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          className="form-control"
          style={{ flex: '1 1 240px', background: '#ffffff' }}
          placeholder={placeholder}
          value={texto}
          onChange={(e) => onTextoChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onExecutar();
            }
          }}
        />
        <button
          type="button"
          disabled={carregando || texto.trim().length < 3}
          onClick={onExecutar}
          className="btn"
          style={{
            background: '#171715',
            color: '#dfd0ad',
            border: '1px solid #2d2b26',
            borderRadius: 9,
            fontSize: 12.5,
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            whiteSpace: 'nowrap',
          }}
        >
          <Wand2 size={13} /> {carregando ? 'Théo analisando...' : 'Preencher com Théo'}
        </button>
      </div>
    </div>
  );
}

export default function FinancasPessoaisClinicaTab() {
  const router = useRouter();
  const [subAba, setSubAba] = useState<'agenda' | 'pacientes' | 'profissionais' | 'orcamentos' | 'whatsapp'>('agenda');
  const [modoVisaoAgenda, setModoVisaoAgenda] = useState<'lista' | 'grade'>('lista');
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const [config, setConfig] = useState<ConfigClinicaItem>({
    nomeClinica: 'Minha Clínica',
    especialidade: '',
    registroProfissional: '',
    telefoneClinica: '',
    endereco: '',
    horarioFuncionamento: 'Seg a Sex, 08:00 às 18:00',
    convenios: '',
    telefonesEquipe: '',
    whatsappOwnerId: '',
    antecedenciaLembreteHoras: 24,
    mensagemBoasVindas: '',
  });
  const [resumo, setResumo] = useState<ResumoClinica>({
    pacientesAtivos: 0,
    totalPacientes: 0,
    consultasHojeTotal: 0,
    confirmadasHoje: 0,
    solicitacoesPendentes: 0,
    faturamentoRealizadoMes: 0,
    faturamentoPrevistoMes: 0,
    faltasMes: 0,
  });
  const [pacientes, setPacientes] = useState<PacienteClinicaItem[]>([]);
  const [consultas, setConsultas] = useState<ConsultaClinicaItem[]>([]);
  const [orcamentos, setOrcamentos] = useState<OrcamentoClinicaItem[]>([]);
  const [evolucoes, setEvolucoes] = useState<EvolucaoClinicaItem[]>([]);
  const [profissionais, setProfissionais] = useState<ProfissionalClinicaItem[]>([]);

  // Google Calendar
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleEventos, setGoogleEventos] = useState<GoogleEventoResumo[]>([]);
  const [conectandoGoogle, setConectandoGoogle] = useState(false);

  // Assinatura / Paywall Clínicas
  const [assinaturaClinica, setAssinaturaClinica] = useState<AssinaturaClinicaResumo | null>(null);
  const [mostrarCheckoutAssinatura, setMostrarCheckoutAssinatura] = useState(false);

  // WhatsApp QR Code próprio da clínica
  const [waStatus, setWaStatus] = useState<'desconectado' | 'conectando' | 'qrcode' | 'conectado'>('desconectado');
  const [waQr, setWaQr] = useState<string | null>(null);
  const [waPhone, setWaPhone] = useState<string>('');
  const [waProfile, setWaProfile] = useState<string>('');
  const [waCarregando, setWaCarregando] = useState(false);

  // Painéis expansíveis e filtros
  const [mostrarFormConsulta, setMostrarFormConsulta] = useState(false);
  const [mostrarFormPaciente, setMostrarFormPaciente] = useState(false);
  const [mostrarFormOrcamento, setMostrarFormOrcamento] = useState(false);
  const [mostrarFormProf, setMostrarFormProf] = useState(false);
  const [filtroAgenda, setFiltroAgenda] = useState<'hoje' | 'proximas' | 'pendencias' | 'todas'>('proximas');
  const [filtroProfissional, setFiltroProfissional] = useState<string>('todos');
  const [buscaAgenda, setBuscaAgenda] = useState('');
  const [buscaPaciente, setBuscaPaciente] = useState('');
  const [somenteAlergias, setSomenteAlergias] = useState(false);
  const [pacienteSelecionadoId, setPacienteSelecionadoId] = useState<string>('');

  // Copiloto Théo IA states
  const [theoConsultaTxt, setTheoConsultaTxt] = useState('');
  const [theoPacienteTxt, setTheoPacienteTxt] = useState('');
  const [theoEvolucaoTxt, setTheoEvolucaoTxt] = useState('');
  const [theoOrcamentoTxt, setTheoOrcamentoTxt] = useState('');
  const [theoLoadingModo, setTheoLoadingModo] = useState<ModoTheoClinica | null>(null);

  // Form Nova Consulta
  const hojeIso = useMemo(() => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10), []);
  const [consPacId, setConsPacId] = useState('');
  const [consPacNome, setConsPacNome] = useState('');
  const [consPacTel, setConsPacTel] = useState('');
  const [consProfId, setConsProfId] = useState('');
  const [consProfissional, setConsProfissional] = useState('');
  const [consProc, setConsProc] = useState('Consulta');
  const [consDataHora, setConsDataHora] = useState(`${hojeIso}T09:00`);
  const [consDuracao, setConsDuracao] = useState('40');
  const [consValor, setConsValor] = useState('');
  const [consConvenio, setConsConvenio] = useState('Particular');
  const [consObs, setConsObs] = useState('');
  const [consEnviarWpp, setConsEnviarWpp] = useState(true);
  const [consSyncGoogle, setConsSyncGoogle] = useState(true);

  // Form Novo Paciente
  const [pacNome, setPacNome] = useState('');
  const [pacTel, setPacTel] = useState('');
  const [pacConvenio, setPacConvenio] = useState('Particular');
  const [pacCpf, setPacCpf] = useState('');
  const [pacNasc, setPacNasc] = useState('');
  const [pacAlergias, setPacAlergias] = useState('');
  const [pacObs, setPacObs] = useState('');

  // Form Médico / Especialista
  const [editProfId, setEditProfId] = useState('');
  const [profNome, setProfNome] = useState('');
  const [profEspec, setProfEspec] = useState('');
  const [profReg, setProfReg] = useState('');
  const [profTel, setProfTel] = useState('');
  const [profEmail, setProfEmail] = useState('');
  const [profGcalId, setProfGcalId] = useState('');
  const [profCor, setProfCor] = useState('#600000');
  const [profDuracao, setProfDuracao] = useState('40');
  const [profValor, setProfValor] = useState('');
  const [profDias, setProfDias] = useState('1,2,3,4,5');
  const [profInicio, setProfInicio] = useState('08:00');
  const [profFim, setProfFim] = useState('18:00');
  const [profAlmocoIni, setProfAlmocoIni] = useState('12:00');
  const [profAlmocoFim, setProfAlmocoFim] = useState('13:00');
  const [profBloqueadas, setProfBloqueadas] = useState('');
  const [gradeDataIso, setGradeDataIso] = useState(hojeIso);

  // Form Nova Evolução
  const [evProfissional, setEvProfissional] = useState('');
  const [evConduta, setEvConduta] = useState('');
  const [evReceita, setEvReceita] = useState('');
  const [evRetorno, setEvRetorno] = useState('');

  // Form Novo Orçamento de Tratamento
  const [orcPacId, setOrcPacId] = useState('');
  const [orcPacNome, setOrcPacNome] = useState('');
  const [orcPacTel, setOrcPacTel] = useState('');
  const [orcTitulo, setOrcTitulo] = useState('');
  const [orcProfissional, setOrcProfissional] = useState('');
  const [orcValidade, setOrcValidade] = useState('');
  const [orcDesconto, setOrcDesconto] = useState('');
  const [orcObs, setOrcObs] = useState('');
  const [orcItens, setOrcItens] = useState<Array<{ procedimento: string; denteOuRegiao: string; quantidade: string; valorUnitario: string }>>([
    { procedimento: '', denteOuRegiao: '', quantidade: '1', valorUnitario: '' },
  ]);

  // Remarcação / Edição rápida
  const [remarcandoId, setRemarcandoId] = useState<string>('');
  const [remarcandoDataHora, setRemarcandoDataHora] = useState<string>('');
  const [editandoPacId, setEditandoPacId] = useState<string>('');
  const [editPacForm, setEditPacForm] = useState<{ nome: string; telefone: string; convenio: string; alergias: string; observacoesClinicas: string }>({
    nome: '',
    telefone: '',
    convenio: '',
    alergias: '',
    observacoesClinicas: '',
  });
  const [ultimoWaMePendente, setUltimoWaMePendente] = useState<{ paciente: string; url: string } | null>(null);

  // Modal de compartilhamento (orçamento ou equipe clínica)
  const [compModal, setCompModal] = useState<{
    aberto: boolean;
    recursoId: string;
    titulo: string;
    valorTotal?: number;
    destNome?: string;
    destTel?: string;
    alvoPadrao?: 'cliente' | 'conjuge' | 'equipe';
  }>({ aberto: false, recursoId: '', titulo: '' });

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregando(true);
    try {
      const res = await fetch('/api/financas-pessoais/clinica');
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (!silencioso) toast.error(d.error || 'Erro ao carregar dados da clínica.');
        return;
      }
      if (d.config) setConfig(d.config);
      if (d.resumo) setResumo(d.resumo);
      if (d.assinaturaClinica !== undefined) setAssinaturaClinica(d.assinaturaClinica || null);
      setGoogleConnected(Boolean(d.googleCalendarConnected));
      if (typeof d.googleClientId === 'string') setGoogleClientId(d.googleClientId);
      setGoogleEventos(Array.isArray(d.googleEventos) ? d.googleEventos : []);

      const pacs: PacienteClinicaItem[] = Array.isArray(d.pacientes) ? d.pacientes : [];
      const cons: ConsultaClinicaItem[] = Array.isArray(d.consultas) ? d.consultas : [];
      const orcs: OrcamentoClinicaItem[] = Array.isArray(d.orcamentos) ? d.orcamentos : [];
      const profs: ProfissionalClinicaItem[] = Array.isArray(d.profissionais) ? d.profissionais : [];
      setPacientes(pacs);
      setConsultas(cons);
      setOrcamentos(orcs);
      setEvolucoes(Array.isArray(d.evolucoes) ? d.evolucoes : []);
      setProfissionais(profs);
      if (pacs.length > 0) {
        setPacienteSelecionadoId((prev) => (prev && pacs.some((x) => x.id === prev) ? prev : pacs[0].id));
      }
      if (!silencioso) {
        if (cons.length === 0) setMostrarFormConsulta(true);
        if (pacs.length === 0) setMostrarFormPaciente(true);
        if (orcs.length === 0) setMostrarFormOrcamento(true);
        if (profs.length === 0) setMostrarFormProf(true);
      }
    } finally {
      if (!silencioso) setCarregando(false);
    }
  }, []);

  const consultarStatusWhatsAppClinica = useCallback(async () => {
    try {
      const res = await fetch('/api/whatsapp/qrcode?ownerId=clinica&statusOnly=1');
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return;
      const st = d.status || 'desconectado';
      setWaStatus(st);
      setWaQr(d.qr_code || null);
      setWaPhone(d.phone_number || '');
      setWaProfile(d.profile_name || '');
    } catch {
      // silencioso
    }
  }, []);

  useEffect(() => {
    carregar();
    consultarStatusWhatsAppClinica();
  }, [carregar, consultarStatusWhatsAppClinica]);

  // Verifica retorno automático do Checkout InfinitePay na URL (?pagamento=infinitepay&order_nsu=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const orderNsu = sp.get('order_nsu') || '';
    if (sp.get('pagamento') === 'infinitepay' && orderNsu) {
      fetch(`/api/financas-pessoais/cartao-infinitepay?orderNsu=${encodeURIComponent(orderNsu)}`)
        .then((r) => r.json().catch(() => ({})))
        .then((d) => {
          if (d?.pago) {
            toast.success('Pagamento confirmado! Assinatura Clínicas ativada.');
            carregar();
          }
        })
        .catch(() => {});
      sp.delete('pagamento');
      sp.delete('order_nsu');
      const novaUrl = `${window.location.pathname}${sp.toString() ? `?${sp.toString()}` : ''}`;
      window.history.replaceState({}, '', novaUrl);
    }
  }, [carregar]);

  // Atualização silenciosa em segundo plano para refletir confirmações e agendamentos do WhatsApp/Théo ao vivo
  useEffect(() => {
    const t = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      carregar(true);
    }, 20000);
    return () => clearInterval(t);
  }, [carregar]);

  useEffect(() => {
    if (subAba !== 'whatsapp') return;
    if (waStatus !== 'qrcode' && waStatus !== 'conectando') return;
    const t = setInterval(() => {
      consultarStatusWhatsAppClinica();
    }, 3500);
    return () => clearInterval(t);
  }, [subAba, waStatus, consultarStatusWhatsAppClinica]);

  const conectarGoogleAgenda = () => {
    const cid = googleClientId || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
    if (!cid) {
      toast.error('Integração Google Agenda não configurada no servidor (NEXT_PUBLIC_GOOGLE_CLIENT_ID).');
      return;
    }
    setConectandoGoogle(true);

    const iniciarOAuth = () => {
      const googleObj = (window as any).google;
      if (!googleObj?.accounts?.oauth2) {
        setConectandoGoogle(false);
        toast.error('Não foi possível carregar o conector do Google. Tente novamente.');
        return;
      }
      const client = googleObj.accounts.oauth2.initCodeClient({
        client_id: cid,
        scope: 'https://www.googleapis.com/auth/calendar.events',
        ux_mode: 'popup',
        callback: async (resp: any) => {
          try {
            if (!resp?.code) {
              setConectandoGoogle(false);
              return;
            }
            const res = await fetch('/api/google-calendar/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: resp.code }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
              toast.error(d.error || 'Erro ao conectar Google Agenda.');
            } else {
              toast.success('Google Agenda conectado à clínica! Novas consultas sincronizam automaticamente.');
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

  const executarTheoPreenchimento = async (modo: ModoTheoClinica, texto: string) => {
    if (texto.trim().length < 3) {
      toast.info('Descreva ou cole um texto para o Théo preencher os campos.');
      return;
    }
    setTheoLoadingModo(modo);
    try {
      const res = await fetch('/api/financas-pessoais/clinica/theo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modo, texto }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.campos) {
        toast.error(d?.error || 'Não foi possível acionar o Théo.');
        return;
      }
      const c = d.campos;
      if (modo === 'consulta') {
        if (c.pacienteNome) setConsPacNome(String(c.pacienteNome));
        if (c.pacienteTelefone) setConsPacTel(String(c.pacienteTelefone));
        if (c.procedimento) setConsProc(String(c.procedimento));
        if (c.dataHoraIso && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(c.dataHoraIso))) {
          setConsDataHora(String(c.dataHoraIso).slice(0, 16));
        }
        if (c.valor) setConsValor(String(c.valor));
        if (c.convenio) setConsConvenio(String(c.convenio));
        if (c.observacoes) setConsObs(String(c.observacoes));
        if (c.profissional) {
          setConsProfissional(String(c.profissional));
          const matchProf = profissionais.find((pr) =>
            pr.nome.toLowerCase().includes(String(c.profissional).toLowerCase()) ||
            String(c.profissional).toLowerCase().includes(pr.nome.toLowerCase())
          );
          if (matchProf) {
            setConsProfId(matchProf.id);
            setConsProfissional(matchProf.nome);
            if (!c.duracaoMin && matchProf.duracaoPadraoMin) setConsDuracao(String(matchProf.duracaoPadraoMin));
            if (!c.valor && matchProf.valorPadrao > 0) setConsValor(String(matchProf.valorPadrao));
          }
        }
        if (c.duracaoMin) setConsDuracao(String(c.duracaoMin));
        toast.success('Théo preencheu os dados da consulta!');
      } else if (modo === 'paciente') {
        if (c.nome) setPacNome(String(c.nome));
        if (c.telefone) setPacTel(String(c.telefone));
        if (c.cpf) setPacCpf(String(c.cpf));
        if (c.dataNascimento) setPacNasc(String(c.dataNascimento));
        if (c.convenio) setPacConvenio(String(c.convenio));
        if (c.alergias) setPacAlergias(String(c.alergias));
        if (c.observacoesClinicas) setPacObs(String(c.observacoesClinicas));
        toast.success('Théo estruturou a ficha do paciente!');
      } else if (modo === 'evolucao') {
        if (c.queixaConduta) setEvConduta(String(c.queixaConduta));
        if (c.receitaOuOrientacao) setEvReceita(String(c.receitaOuOrientacao));
        if (c.proximoRetorno) setEvRetorno(String(c.proximoRetorno));
        if (c.profissional) setEvProfissional(String(c.profissional));
        toast.success('Théo organizou a evolução clínica!');
      } else if (modo === 'orcamento') {
        if (c.titulo) setOrcTitulo(String(c.titulo));
        if (c.profissional) setOrcProfissional(String(c.profissional));
        if (c.desconto) setOrcDesconto(String(c.desconto));
        if (c.observacoes) setOrcObs(String(c.observacoes));
        if (Array.isArray(c.itens) && c.itens.length > 0) {
          setOrcItens(
            c.itens.map((it: any) => ({
              procedimento: String(it.procedimento || ''),
              denteOuRegiao: String(it.denteOuRegiao || it.observacao || ''),
              quantidade: String(it.quantidade || it.sessoes || '1'),
              valorUnitario: it.valorUnitario !== undefined ? String(it.valorUnitario) : '',
            }))
          );
        }
        toast.success('Théo estruturou os itens do orçamento!');
      }
    } finally {
      setTheoLoadingModo(null);
    }
  };

  const gerarQrClinica = async () => {
    setWaCarregando(true);
    try {
      const res = await fetch('/api/whatsapp/qrcode?ownerId=clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Falha ao iniciar sessão WhatsApp da clínica.');
        return;
      }
      setWaStatus(d.status || 'conectando');
      setWaQr(d.qr_code || null);
      toast.info('Gerando QR Code exclusivo da clínica. Escaneie no celular da clínica.');
      setTimeout(consultarStatusWhatsAppClinica, 1800);
    } finally {
      setWaCarregando(false);
    }
  };

  const desconectarWaClinica = async () => {
    setWaCarregando(true);
    try {
      const res = await fetch('/api/whatsapp/qrcode?ownerId=clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
      });
      if (res.ok) {
        setWaStatus('desconectado');
        setWaQr(null);
        setWaPhone('');
        setWaProfile('');
        toast.success('WhatsApp da clínica desconectado.');
      }
    } finally {
      setWaCarregando(false);
    }
  };

  const salvarConfigClinica = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'salvar_config', ...config }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar configuração.');
        return;
      }
      toast.success('Configurações da clínica salvas!');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const handleSelecionarPacienteConsulta = (id: string) => {
    setConsPacId(id);
    if (!id) {
      setConsPacNome('');
      setConsPacTel('');
      setConsConvenio('Particular');
      return;
    }
    const p = pacientes.find((x) => x.id === id);
    if (p) {
      setConsPacNome(p.nome);
      setConsPacTel(p.telefone);
      setConsConvenio(p.convenio || 'Particular');
    }
  };

  const handleSelecionarProfissionalConsulta = (profId: string) => {
    setConsProfId(profId);
    if (!profId) return;
    const pr = profissionais.find((x) => x.id === profId);
    if (pr) {
      setConsProfissional(pr.nome);
      if (pr.duracaoPadraoMin) setConsDuracao(String(pr.duracaoPadraoMin));
      if (pr.valorPadrao > 0 && !consValor) setConsValor(String(pr.valorPadrao).replace('.', ','));
    }
  };

  const criarConsulta = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    setUltimoWaMePendente(null);
    try {
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_consulta',
          pacienteId: consPacId,
          pacienteNome: consPacNome,
          pacienteTelefone: consPacTel,
          profissionalId: consProfId,
          profissional: consProfissional,
          procedimento: consProc,
          dataHoraIso: consDataHora,
          duracaoMin: Number(consDuracao || 40),
          valor: Math.max(0, parseValorBR(consValor) || 0),
          convenio: consConvenio,
          observacoes: consObs,
          enviarConfirmacaoWhatsapp: consEnviarWpp,
          sincronizarGoogle: consSyncGoogle,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao agendar consulta.');
        return;
      }
      const msgGcal = d?.googleEventId ? ' + sincronizada no Google Agenda' : '';
      if (consEnviarWpp && d?.envioConfirmacao?.enviado) {
        toast.success(`Consulta agendada${msgGcal} e confirmação enviada (${d.envioConfirmacao.via === 'clinica' ? 'WhatsApp da Clínica' : 'Sistema'})!`);
      } else if (consEnviarWpp && d?.envioConfirmacao?.linkWaMe) {
        setUltimoWaMePendente({ paciente: consPacNome, url: d.envioConfirmacao.linkWaMe });
        toast.warning(`Consulta agendada${msgGcal}. WhatsApp offline — use o botão wa.me acima.`);
      } else {
        toast.success(`Consulta agendada com sucesso${msgGcal}!`);
      }
      setConsPacId('');
      setConsPacNome('');
      setConsPacTel('');
      setConsValor('');
      setConsObs('');
      setTheoConsultaTxt('');
      setMostrarFormConsulta(false);
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const sincronizarConsultaNoGoogle = async (consultaId: string) => {
    const res = await fetch('/api/financas-pessoais/clinica', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'sincronizar_google_consulta', consultaId }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao sincronizar com o Google Agenda.');
      return;
    }
    toast.success('Consulta adicionada ao Google Agenda!');
    carregar();
  };

  const atualizarConsulta = async (id: string, patch: Record<string, any>) => {
    const res = await fetch('/api/financas-pessoais/clinica', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidade: 'consulta', id, ...patch }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao atualizar consulta.');
      return;
    }
    toast.success('Consulta atualizada.');
    setRemarcandoId('');
    carregar();
  };

  const salvarProfissional = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const payload = {
        nome: profNome,
        especialidade: profEspec,
        registroProfissional: profReg,
        telefone: profTel,
        email: profEmail,
        googleCalendarId: profGcalId,
        corAgenda: profCor,
        duracaoPadraoMin: Number(profDuracao || 40),
        valorPadrao: Math.max(0, parseValorBR(profValor) || 0),
        diasAtendimento: profDias,
        horarioInicio: profInicio,
        horarioFim: profFim,
        almocoInicio: profAlmocoIni,
        almocoFim: profAlmocoFim,
        datasBloqueadas: profBloqueadas,
      };
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: editProfId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editProfId
            ? { entidade: 'profissional', id: editProfId, ...payload }
            : { acao: 'criar_profissional', ...payload }
        ),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar médico/especialista.');
        return;
      }
      toast.success(editProfId ? 'Especialista atualizado!' : 'Médico / Especialista vinculado à clínica!');
      setEditProfId('');
      setProfNome('');
      setProfEspec('');
      setProfReg('');
      setProfTel('');
      setProfEmail('');
      setProfGcalId('');
      setProfValor('');
      setProfDias('1,2,3,4,5');
      setProfInicio('08:00');
      setProfFim('18:00');
      setProfAlmocoIni('12:00');
      setProfAlmocoFim('13:00');
      setProfBloqueadas('');
      setMostrarFormProf(false);
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const irParaEmitirNfse = (dados: {
    tomadorNome: string;
    tomadorCpfCnpj?: string;
    tomadorTelefone?: string;
    valorServicos: number;
    discriminacao: string;
  }) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('cf_nfse_prefill_clinica', JSON.stringify(dados));
      const destino = window.location.pathname.startsWith('/consultor') ? '/consultor/nfse' : '/cliente/nfse';
      router.push(destino);
    }
  };

  const enviarDocumentoPorWhatsApp = async (telefone: string, doc: DocumentoClinicoInput) => {
    if (!telefone) {
      toast.error('Paciente sem telefone/WhatsApp cadastrado.');
      return;
    }
    const textoMensagem = montarMensagemDocumentoWhatsApp(doc);
    const res = await fetch('/api/financas-pessoais/clinica', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'enviar_documento_whatsapp',
        telefone,
        textoMensagem,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao enviar documento no WhatsApp.');
      return;
    }
    if (d.envio?.enviado) {
      toast.success(`Documento enviado no WhatsApp (${d.envio.via === 'clinica' ? 'WhatsApp da Clínica' : 'Servidor'})!`);
    } else if (d.envio?.linkWaMe) {
      window.open(d.envio.linkWaMe, '_blank', 'noopener,noreferrer');
      toast.info('WhatsApp offline no servidor — aberto link wa.me pronto.');
    }
  };

  const salvarEdicaoPaciente = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editandoPacId) return;
    setSalvando(true);
    try {
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entidade: 'paciente',
          id: editandoPacId,
          ...editPacForm,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao atualizar paciente.');
        return;
      }
      toast.success('Cadastro do paciente atualizado!');
      setEditandoPacId('');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const atualizarStatusOrcamento = async (id: string, status: OrcamentoClinicaItem['status']) => {
    const res = await fetch('/api/financas-pessoais/clinica', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entidade: 'orcamento', id, status }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao atualizar status do orçamento.');
      return;
    }
    toast.success(`Orçamento atualizado para "${STATUS_ORCAMENTO_META[status]?.label || status}".`);
    carregar();
  };

  const enviarConfirmacaoConsulta = async (consultaId: string, nomePac?: string) => {
    const res = await fetch('/api/financas-pessoais/clinica', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'enviar_confirmacao_consulta', consultaId }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao enviar confirmação.');
      return;
    }
    if (d.enviado) {
      setUltimoWaMePendente(null);
      toast.success(`Lembrete enviado via ${d.via === 'clinica' ? 'WhatsApp da Clínica' : 'WhatsApp do Servidor'}!`);
      carregar();
    } else if (d.linkWaMe) {
      setUltimoWaMePendente({ paciente: nomePac || 'Paciente', url: d.linkWaMe });
      toast.info('WhatsApp offline no servidor — use o link wa.me exibido acima.');
    }
  };

  const criarPaciente = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_paciente',
          nome: pacNome,
          telefone: pacTel,
          convenio: pacConvenio,
          cpf: pacCpf,
          dataNascimento: pacNasc,
          alergias: pacAlergias,
          observacoesClinicas: pacObs,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao cadastrar paciente.');
        return;
      }
      toast.success('Paciente cadastrado!');
      setPacNome('');
      setPacTel('');
      setPacCpf('');
      setPacNasc('');
      setPacAlergias('');
      setPacObs('');
      setTheoPacienteTxt('');
      setMostrarFormPaciente(false);
      if (d.id) setPacienteSelecionadoId(d.id);
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const criarEvolucao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pacienteSelecionadoId) return;
    setSalvando(true);
    try {
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_evolucao',
          pacienteId: pacienteSelecionadoId,
          data: hojeIso,
          profissional: evProfissional,
          queixaConduta: evConduta,
          receitaOuOrientacao: evReceita,
          proximoRetorno: evRetorno,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar evolução.');
        return;
      }
      toast.success('Evolução clínica registrada!');
      setEvConduta('');
      setEvReceita('');
      setEvRetorno('');
      setTheoEvolucaoTxt('');
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const criarOrcamento = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true);
    try {
      const itens = orcItens
        .filter((i) => i.procedimento.trim())
        .map((i) => ({
          procedimento: i.procedimento.trim(),
          observacao: i.denteOuRegiao.trim(),
          sessoes: Math.max(1, Number(i.quantidade || 1)),
          valorUnitario: Math.max(0, parseValorBR(i.valorUnitario) || 0),
        }));
      const res = await fetch('/api/financas-pessoais/clinica', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_orcamento',
          pacienteId: orcPacId,
          pacienteNome: orcPacNome,
          pacienteTelefone: orcPacTel,
          titulo: orcTitulo,
          profissional: orcProfissional,
          validade: orcValidade,
          desconto: Math.max(0, parseValorBR(orcDesconto) || 0),
          observacoes: orcObs,
          itens,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao criar orçamento.');
        return;
      }
      toast.success('Plano de tratamento salvo!');
      setOrcTitulo('');
      setOrcDesconto('');
      setOrcObs('');
      setTheoOrcamentoTxt('');
      setOrcItens([{ procedimento: '', denteOuRegiao: '', quantidade: '1', valorUnitario: '' }]);
      setMostrarFormOrcamento(false);
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const excluirRegistro = async (entidade: 'paciente' | 'consulta' | 'orcamento' | 'evolucao' | 'profissional', id: string) => {
    const res = await fetch(`/api/financas-pessoais/clinica?entidade=${entidade}&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao excluir registro.');
      return;
    }
    toast.success('Registro removido.');
    if (entidade === 'paciente' && pacienteSelecionadoId === id) setPacienteSelecionadoId('');
    carregar();
  };

  const abrirAgendamentoParaPaciente = (p: { id?: string; nome: string; telefone: string; convenio?: string }) => {
    setConsPacId(p.id || '');
    setConsPacNome(p.nome);
    setConsPacTel(p.telefone);
    setConsConvenio(p.convenio || 'Particular');
    setMostrarFormConsulta(true);
    setSubAba('agenda');
  };

  const totalOrcamentoPreview = useMemo(() => {
    const bruto = orcItens.reduce((acc, i) => {
      if (!i.procedimento.trim()) return acc;
      const qtd = Math.max(1, Number(i.quantidade || 1) || 1);
      const vUnit = Math.max(0, parseValorBR(i.valorUnitario) || 0);
      return acc + qtd * vUnit;
    }, 0);
    const desc = Math.max(0, parseValorBR(orcDesconto) || 0);
    return {
      bruto: Math.round(bruto * 100) / 100,
      desconto: Math.round(desc * 100) / 100,
      liquido: Math.max(0, Math.round((bruto - desc) * 100) / 100),
    };
  }, [orcItens, orcDesconto]);

  const alergiasPorPacienteId = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of pacientes) {
      if (p.alergias.trim()) m.set(p.id, p.alergias.trim());
    }
    return m;
  }, [pacientes]);

  const profCorPorNome = useMemo(() => {
    const m = new Map<string, string>();
    for (const pr of profissionais) {
      if (pr.nome) m.set(pr.nome, pr.corAgenda || '#600000');
    }
    return m;
  }, [profissionais]);

  const consultasFiltradas = useMemo(() => {
    const q = buscaAgenda.trim().toLowerCase();
    return consultas.filter((c) => {
      if (filtroAgenda === 'hoje' && !c.dataHoraIso.startsWith(hojeIso)) return false;
      if (filtroAgenda === 'proximas' && (c.dataHoraIso.slice(0, 10) < hojeIso || c.status === 'cancelada')) return false;
      if (filtroAgenda === 'pendencias' && !['remarcar', 'solicitada', 'agendada'].includes(c.status)) return false;
      if (filtroProfissional !== 'todos') {
        const matchId = c.profissionalId && c.profissionalId === filtroProfissional;
        const profSel = profissionais.find((p) => p.id === filtroProfissional);
        const matchNome = profSel && c.profissional === profSel.nome;
        if (!matchId && !matchNome) return false;
      }
      if (q) {
        const hit =
          c.pacienteNome.toLowerCase().includes(q) ||
          c.procedimento.toLowerCase().includes(q) ||
          c.profissional.toLowerCase().includes(q) ||
          c.pacienteTelefone.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [consultas, filtroAgenda, hojeIso, buscaAgenda, filtroProfissional, profissionais]);

  const consultasAgrupadas = useMemo(() => {
    const grupos: Array<{ dia: string; label: string; itens: ConsultaClinicaItem[] }> = [];
    const map = new Map<string, ConsultaClinicaItem[]>();
    for (const c of consultasFiltradas) {
      const dia = c.dataHoraIso.slice(0, 10) || 'sem-data';
      const arr = map.get(dia) || [];
      arr.push(c);
      map.set(dia, arr);
    }
    const diasOrdenados = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    for (const dia of diasOrdenados) {
      const itens = (map.get(dia) || []).slice().sort((a, b) => a.dataHoraIso.localeCompare(b.dataHoraIso));
      grupos.push({ dia, label: formatarDiaGrupo(dia, hojeIso), itens });
    }
    return grupos;
  }, [consultasFiltradas, hojeIso]);

  const pacientesFiltrados = useMemo(() => {
    const q = buscaPaciente.trim().toLowerCase();
    return pacientes.filter((p) => {
      if (somenteAlergias && !p.alergias.trim()) return false;
      if (!q) return true;
      return (
        p.nome.toLowerCase().includes(q) ||
        p.telefone.includes(q) ||
        p.convenio.toLowerCase().includes(q) ||
        p.alergias.toLowerCase().includes(q)
      );
    });
  }, [pacientes, buscaPaciente, somenteAlergias]);

  const pacienteSelecionado = useMemo(
    () => pacientes.find((p) => p.id === pacienteSelecionadoId) || null,
    [pacientes, pacienteSelecionadoId]
  );

  const consultasDoSelecionado = useMemo(
    () => consultas.filter((c) => c.pacienteId === pacienteSelecionadoId || (pacienteSelecionado && c.pacienteNome === pacienteSelecionado.nome)),
    [consultas, pacienteSelecionadoId, pacienteSelecionado]
  );

  const evolucoesDoSelecionado = useMemo(
    () => evolucoes.filter((e) => e.pacienteId === pacienteSelecionadoId),
    [evolucoes, pacienteSelecionadoId]
  );

  const pctRecebidoMes =
    resumo.faturamentoPrevistoMes > 0
      ? Math.min(100, Math.round((resumo.faturamentoRealizadoMes / resumo.faturamentoPrevistoMes) * 100))
      : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Executive Obsidian Header — Private Banking & Théo Clinical Concierge */}
      <div
        style={{
          background: 'linear-gradient(145deg, #171715 0%, #241313 58%, #10100f 100%)',
          color: '#f6f5f2',
          border: '1px solid #2d2b26',
          borderRadius: 16,
          padding: '22px 24px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          boxShadow: '0 8px 24px rgba(20, 20, 19, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        }}
      >
        <div style={{ minWidth: 240, flex: '1 1 320px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="saas-icon-box obsidian" style={{ width: 42, height: 42, borderRadius: 12 }}>
              <Stethoscope size={20} />
            </span>
            <div>
              <h2
                style={{
                  margin: 0,
                  fontSize: 22,
                  fontWeight: 700,
                  color: '#ffffff',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.2,
                }}
              >
                {config.nomeClinica || 'Minha Clínica'}
              </h2>
              <div
                style={{
                  marginTop: 4,
                  fontSize: 12.5,
                  color: '#d6d2c8',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 10,
                  alignItems: 'center',
                }}
              >
                {config.especialidade && <span>{config.especialidade}</span>}
                {config.registroProfissional && <span style={{ color: '#dfd0ad', fontWeight: 600 }}>{config.registroProfissional}</span>}
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#dfd0ad' }}>
                  <Bot size={12} /> IA Théo ativa
                </span>
                {config.horarioFuncionamento && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={12} /> {config.horarioFuncionamento}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => (googleConnected ? setSubAba('whatsapp') : conectarGoogleAgenda())}
            disabled={conectandoGoogle}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '9px 13px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: googleConnected ? 'rgba(29, 78, 216, 0.24)' : 'rgba(255, 255, 255, 0.07)',
              color: '#ffffff',
              border: googleConnected ? '1px solid rgba(96, 165, 250, 0.45)' : '1px solid rgba(255, 255, 255, 0.16)',
            }}
          >
            <CalendarCheck2 size={14} />
            {conectandoGoogle
              ? 'Conectando Google...'
              : googleConnected
                ? 'Google Agenda Conectado'
                : 'Conectar Google Agenda'}
          </button>

          <button
            type="button"
            onClick={() => setSubAba('whatsapp')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 13px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: waStatus === 'conectado' ? 'rgba(21, 128, 61, 0.24)' : 'rgba(255, 255, 255, 0.07)',
              color: '#ffffff',
              border: waStatus === 'conectado' ? '1px solid rgba(74, 222, 128, 0.45)' : '1px solid rgba(255, 255, 255, 0.16)',
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 99,
                background:
                  waStatus === 'conectado'
                    ? '#4ade80'
                    : waStatus === 'qrcode' || waStatus === 'conectando'
                      ? '#fbbf24'
                      : '#9ca3af',
              }}
            />
            {waStatus === 'conectado' ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>
              {waStatus === 'conectado'
                ? `WhatsApp${waPhone ? ` · +${waPhone}` : ' Ativo'}`
                : 'WhatsApp da Clínica'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setCompModal({
                aberto: true,
                recursoId: 'equipe-clinica',
                titulo: `Equipe · ${config.nomeClinica}`,
                alvoPadrao: 'equipe',
              })
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '9px 13px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: 'rgba(168, 137, 72, 0.16)',
              color: '#f5e6c4',
              border: '1px solid rgba(168, 137, 72, 0.4)',
            }}
          >
            <Share2 size={14} /> Equipe
          </button>

          {assinaturaClinica && !assinaturaClinica.isento && (
            <button
              type="button"
              onClick={() => setMostrarCheckoutAssinatura(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '9px 13px',
                borderRadius: 10,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: assinaturaClinica.bloqueado
                  ? 'rgba(185, 28, 28, 0.35)'
                  : assinaturaClinica.status === 'trial'
                    ? 'rgba(59, 130, 246, 0.24)'
                    : 'rgba(21, 128, 61, 0.24)',
                color: '#ffffff',
                border: '1px solid rgba(255, 255, 255, 0.2)',
              }}
            >
              <DollarSign size={14} />
              {assinaturaClinica.bloqueado
                ? 'Ativar Assinatura'
                : assinaturaClinica.status === 'trial'
                  ? `Trial (${Math.max(0, assinaturaClinica.diasRestantes)}d)`
                  : 'Assinatura Ativa'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              carregar();
              consultarStatusWhatsAppClinica();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'rgba(255,255,255,0.08)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.16)',
              cursor: 'pointer',
            }}
            title="Atualizar dados da clínica"
            aria-label="Atualizar dados da clínica"
          >
            <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Banner de Teste Grátis (quando em trial ativo) */}
      {!carregando && assinaturaClinica && !assinaturaClinica.isento && assinaturaClinica.status === 'trial' && !assinaturaClinica.bloqueado && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 14,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 13.5, color: '#1e3a8a', fontWeight: 600 }}>
            🎁 Você está no <strong>Teste Grátis</strong> de Clínicas ({Math.max(0, assinaturaClinica.diasRestantes)} dia(s) restante(s) · até{' '}
            {assinaturaClinica.validoAte.split('-').reverse().join('/')}). Assine por{' '}
            {fmtBRL(assinaturaClinica.valorMensal)}/mês ou {fmtBRL(assinaturaClinica.valorAnual / 12)}/mês no plano anual.
          </div>
          <button
            type="button"
            onClick={() => setMostrarCheckoutAssinatura(true)}
            className="btn"
            style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, padding: '8px 14px' }}
          >
            Assinar Agora (Pix ou Cartão)
          </button>
        </div>
      )}

      {/* Paywall Bloqueante (quando trial vence ou login criado aguardando 1º pagamento) */}
      {!carregando && assinaturaClinica && !assinaturaClinica.isento && assinaturaClinica.bloqueado ? (
        <ClinicaAssinaturaCheckout
          assinatura={assinaturaClinica}
          modo="paywall"
          onAtualizado={() => carregar()}
        />
      ) : (
        <>

      {/* Bento KPI Strip */}
      <div className="saas-bento-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="saas-obsidian-card">
          <div className="saas-bento-kpi-top">
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#dfd0ad' }}>
              Recebido no Mês
            </span>
            <span className="saas-icon-box obsidian">
              <DollarSign size={15} />
            </span>
          </div>
          <div className="saas-bento-kpi-val" style={{ color: '#ffffff', fontVariantNumeric: 'tabular-nums' }}>
            {fmtBRL(resumo.faturamentoRealizadoMes)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 2 }}>
            <div style={{ height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pctRecebidoMes}%`, background: '#a88948', borderRadius: 99 }} />
            </div>
            <div style={{ fontSize: 12, color: '#b5b2a8', fontVariantNumeric: 'tabular-nums' }}>
              Previsto: {fmtBRL(resumo.faturamentoPrevistoMes)} · {pctRecebidoMes}% liquidado
            </div>
          </div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Agenda de Hoje</span>
            <span className="saas-icon-box burgundy">
              <Calendar size={15} />
            </span>
          </div>
          <div className="saas-bento-kpi-val">{resumo.consultasHojeTotal}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="saas-delta-pill up">{resumo.confirmadasHoje} confirmada(s)</span>
            {resumo.faltasMes > 0 && <span className="saas-delta-pill down">{resumo.faltasMes} falta(s)</span>}
          </div>
        </div>

        <div
          className="saas-bento-kpi-card"
          onClick={() => {
            setSubAba('agenda');
            setFiltroAgenda('pendencias');
          }}
          style={{ cursor: 'pointer' }}
        >
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Fila do Théo · Pendências</span>
            <span className="saas-icon-box gold">
              <MessageSquare size={15} />
            </span>
          </div>
          <div className="saas-bento-kpi-val" style={{ color: resumo.solicitacoesPendentes > 0 ? '#b45309' : '#141413' }}>
            {resumo.solicitacoesPendentes}
          </div>
          <div style={{ fontSize: 12, color: '#6e6c66' }}>
            {resumo.solicitacoesPendentes > 0
              ? 'Pedidos e confirmações em aberto · Ver'
              : 'Agenda sem pendências em aberto'}
          </div>
        </div>

        <div
          className="saas-bento-kpi-card"
          onClick={() => setSubAba('profissionais')}
          style={{ cursor: 'pointer' }}
        >
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Pacientes &amp; Médicos</span>
            <span className="saas-icon-box green">
              <Users size={15} />
            </span>
          </div>
          <div className="saas-bento-kpi-val" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {resumo.pacientesAtivos}
            <span style={{ fontSize: 13.5, fontWeight: 600, color: '#6e6c66', marginLeft: 8 }}>
              · {profissionais.filter((p) => p.ativo).length} espec.
            </span>
          </div>
          <div style={{ fontSize: 12, color: '#6e6c66', fontVariantNumeric: 'tabular-nums' }}>
            {alergiasPorPacienteId.size > 0
              ? `${alergiasPorPacienteId.size} com alerta de alergia`
              : 'Toque para gerir médicos vinculados'}
          </div>
        </div>
      </div>

      {/* Segmented Navigation Bar */}
      <div
        style={{
          display: 'flex',
          gap: 4,
          flexWrap: 'wrap',
          background: '#efede8',
          border: '1px solid #e2dfd7',
          borderRadius: 12,
          padding: 4,
        }}
      >
        {[
          { id: 'agenda', label: 'Agenda & Atendimentos', icon: Calendar, badge: resumo.consultasHojeTotal > 0 ? String(resumo.consultasHojeTotal) : '' },
          { id: 'pacientes', label: 'Pacientes & Prontuário', icon: Users, badge: pacientes.length > 0 ? String(pacientes.length) : '' },
          { id: 'profissionais', label: 'Médicos & Especialistas', icon: Stethoscope, badge: profissionais.length > 0 ? String(profissionais.length) : '' },
          { id: 'orcamentos', label: 'Planos & Orçamentos', icon: FileText, badge: orcamentos.length > 0 ? String(orcamentos.length) : '' },
          { id: 'whatsapp', label: 'WhatsApp, Google & Théo', icon: Smartphone, badge: waStatus === 'conectado' || googleConnected ? 'ON' : '' },
        ].map((tab) => {
          const Icon = tab.icon;
          const ativo = subAba === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubAba(tab.id as any)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '8px 13px',
                borderRadius: 9,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                background: ativo ? 'linear-gradient(180deg, #6e0808 0%, #560000 100%)' : 'transparent',
                color: ativo ? '#ffffff' : '#4a4945',
                boxShadow: ativo ? '0 1px 3px rgba(69, 0, 0, 0.24)' : 'none',
                transition: 'background 0.15s ease, color 0.15s ease',
              }}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '1px 7px',
                    borderRadius: 99,
                    fontVariantNumeric: 'tabular-nums',
                    background: ativo ? 'rgba(255,255,255,0.18)' : tab.badge === 'ON' ? '#dcfce7' : '#e2dfd7',
                    color: ativo ? '#ffffff' : tab.badge === 'ON' ? '#15803d' : '#141413',
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {carregando ? (
        <div style={{ background: '#fff', borderRadius: 14, padding: 28, textAlign: 'center', color: '#6e6c66', border: '1px solid #e2dfd7' }}>
          Carregando suite clínica...
        </div>
      ) : null}

      {/* SUB-ABA 1: AGENDA & ATENDIMENTOS */}
      {!carregando && subAba === 'agenda' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2dfd7',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {[
                  { id: 'hoje', label: 'Hoje' },
                  { id: 'proximas', label: 'Próximas' },
                  { id: 'pendencias', label: `Pendências${resumo.solicitacoesPendentes > 0 ? ` (${resumo.solicitacoesPendentes})` : ''}` },
                  { id: 'todas', label: 'Histórico' },
                ].map((f) => {
                  const ativo = modoVisaoAgenda === 'lista' && filtroAgenda === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setModoVisaoAgenda('lista');
                        setFiltroAgenda(f.id as any);
                      }}
                      style={{
                        padding: '6px 12px',
                        borderRadius: 99,
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: ativo ? '1px solid #600000' : '1px solid #e2dfd7',
                        background: ativo ? 'rgba(96, 0, 0, 0.07)' : '#f9f8f6',
                        color: ativo ? '#600000' : '#4a4945',
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setModoVisaoAgenda((v) => (v === 'grade' ? 'lista' : 'grade'))}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 99,
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    border: modoVisaoAgenda === 'grade' ? '1px solid #600000' : '1px solid #e2dfd7',
                    background: modoVisaoAgenda === 'grade' ? '#600000' : '#f9f8f6',
                    color: modoVisaoAgenda === 'grade' ? '#ffffff' : '#4a4945',
                  }}
                >
                  <LayoutGrid size={13} /> Grade por Médico
                </button>
                {modoVisaoAgenda === 'grade' && (
                  <input
                    type="date"
                    className="form-control"
                    style={{ maxWidth: 155, fontSize: 12.5, padding: '4px 8px' }}
                    value={gradeDataIso}
                    onChange={(e) => setGradeDataIso(e.target.value || hojeIso)}
                  />
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flex: '1 1 280px', justifyContent: 'flex-end' }}>
                <div style={{ position: 'relative', flex: '1 1 190px', maxWidth: 270 }}>
                  <Search size={14} color="#6e6c66" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                  <input
                    className="form-control"
                    style={{ paddingLeft: 32 }}
                    placeholder="Filtrar paciente, médico ou procedimento..."
                    value={buscaAgenda}
                    onChange={(e) => setBuscaAgenda(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMostrarFormConsulta((v) => !v)}
                  className="btn"
                  style={{
                    background: '#600000',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 10,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {mostrarFormConsulta ? <X size={15} /> : <Plus size={15} />}
                  {mostrarFormConsulta ? 'Fechar Formulário' : 'Nova Consulta'}
                </button>
              </div>
            </div>

            {profissionais.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', paddingTop: 8, borderTop: '1px solid #efede8' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', marginRight: 4 }}>Especialista:</span>
                <button
                  type="button"
                  onClick={() => setFiltroProfissional('todos')}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 99,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: filtroProfissional === 'todos' ? '1px solid #141413' : '1px solid #e2dfd7',
                    background: filtroProfissional === 'todos' ? '#141413' : '#ffffff',
                    color: filtroProfissional === 'todos' ? '#ffffff' : '#4a4945',
                  }}
                >
                  Todos ({profissionais.length})
                </button>
                {profissionais.map((pr) => {
                  const ativo = filtroProfissional === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => setFiltroProfissional(pr.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 10px',
                        borderRadius: 99,
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: ativo ? `1px solid ${pr.corAgenda || '#600000'}` : '1px solid #e2dfd7',
                        background: ativo ? '#faf7f2' : '#ffffff',
                        color: '#141413',
                      }}
                    >
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: pr.corAgenda || '#600000' }} />
                      {pr.nome}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {ultimoWaMePendente && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: 12,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                fontSize: 13,
                color: '#92400e',
              }}
            >
              <span>
                WhatsApp da clínica offline — envie a confirmação para <strong>{ultimoWaMePendente.paciente}</strong> em 1 clique:
              </span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <a
                  href={ultimoWaMePendente.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                  style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, padding: '6px 12px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <ExternalLink size={13} /> Abrir WhatsApp (wa.me)
                </a>
                <button type="button" onClick={() => setUltimoWaMePendente(null)} style={{ background: 'none', border: 'none', color: '#92400e', cursor: 'pointer' }}>
                  <X size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Formulário Colapsável de Nova Consulta com Copiloto Théo */}
          {mostrarFormConsulta && (
            <form onSubmit={criarConsulta} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={16} color="#600000" /> Agendar Consulta ou Retorno
              </div>

              <TheoCopilotoBox
                modo="consulta"
                placeholder='Ex: "Mariana Silva 46999887766 amanhã 15:30 com Dra. Camila limpeza R$ 280 Unimed"'
                texto={theoConsultaTxt}
                onTextoChange={setTheoConsultaTxt}
                carregando={theoLoadingModo === 'consulta'}
                onExecutar={() => executarTheoPreenchimento('consulta', theoConsultaTxt)}
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 10 }}>
                <select className="form-control" value={consPacId} onChange={(e) => handleSelecionarPacienteConsulta(e.target.value)}>
                  <option value="">Selecionar paciente cadastrado...</option>
                  {pacientes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome} {p.telefone ? `(${p.telefone})` : ''}
                    </option>
                  ))}
                </select>
                <input
                  className="form-control"
                  required
                  placeholder="Nome do paciente *"
                  value={consPacNome}
                  onChange={(e) => setConsPacNome(e.target.value)}
                />
                <input
                  className="form-control"
                  placeholder="WhatsApp c/ DDD (ex: 46999998888)"
                  value={consPacTel}
                  onChange={(e) => setConsPacTel(e.target.value)}
                />
                <select className="form-control" value={consProfId} onChange={(e) => handleSelecionarProfissionalConsulta(e.target.value)}>
                  <option value="">Selecionar médico / especialista...</option>
                  {profissionais.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.nome}{pr.especialidade ? ` — ${pr.especialidade}` : ''}
                    </option>
                  ))}
                </select>
                {!consProfId && (
                  <input
                    className="form-control"
                    placeholder="Ou digite o profissional responsável"
                    value={consProfissional}
                    onChange={(e) => setConsProfissional(e.target.value)}
                  />
                )}
                <input
                  className="form-control"
                  type="datetime-local"
                  required
                  value={consDataHora}
                  onChange={(e) => setConsDataHora(e.target.value)}
                />
                <input
                  className="form-control"
                  placeholder="Procedimento (Consulta / Retorno)"
                  value={consProc}
                  onChange={(e) => setConsProc(e.target.value)}
                />
                <input
                  className="form-control"
                  placeholder="Valor (ex: 350,00)"
                  value={consValor}
                  onChange={(e) => setConsValor(e.target.value)}
                />
                <input
                  className="form-control"
                  placeholder="Convênio / Particular"
                  value={consConvenio}
                  onChange={(e) => setConsConvenio(e.target.value)}
                />
                <input
                  className="form-control"
                  type="number"
                  min={10}
                  max={240}
                  placeholder="Duração (min)"
                  value={consDuracao}
                  onChange={(e) => setConsDuracao(e.target.value)}
                />
                <input
                  className="form-control"
                  placeholder="Observações da consulta"
                  value={consObs}
                  onChange={(e) => setConsObs(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginTop: 12 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: '#4a4945', cursor: 'pointer' }}>
                    <input type="checkbox" checked={consEnviarWpp} onChange={(e) => setConsEnviarWpp(e.target.checked)} />
                    Confirmar via WhatsApp da clínica
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: '#4a4945', cursor: 'pointer' }}>
                    <input type="checkbox" checked={consSyncGoogle} onChange={(e) => setConsSyncGoogle(e.target.checked)} />
                    Sincronizar no Google Agenda {googleConnected ? '(ativo)' : '(se conectado)'}
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={salvando}
                  className="btn"
                  style={{ background: '#600000', color: '#fff', borderRadius: 10, fontWeight: 600, border: 'none' }}
                >
                  {salvando ? 'Salvando...' : 'Confirmar Agendamento'}
                </button>
              </div>
            </form>
          )}

          {/* Grade Visual por Médico / Lista Cronológica Agrupada por Dia */}
          {modoVisaoAgenda === 'grade' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: 12 }}>
              {(profissionais.filter((p) => p.ativo).length > 0
                ? profissionais.filter((p) => p.ativo)
                : [
                    {
                      id: '',
                      nome: 'Agenda Geral da Clínica',
                      especialidade: config.especialidade || 'Atendimento',
                      corAgenda: '#600000',
                      duracaoPadraoMin: 40,
                      valorPadrao: 0,
                      diasAtendimento: '1,2,3,4,5,6',
                      horarioInicio: '',
                      horarioFim: '',
                      almocoInicio: '',
                      almocoFim: '',
                      datasBloqueadas: '',
                    } as ProfissionalClinicaItem,
                  ]
              ).map((prof) => {
                const grade = gerarGradeHorariosDiaClinica({
                  dataIso: gradeDataIso,
                  duracaoMin: prof.duracaoPadraoMin || 40,
                  ocupados: consultas.filter((c) => c.status !== 'cancelada' && c.status !== 'faltou'),
                  profissionalId: prof.id || undefined,
                  profissionalNome: prof.id ? prof.nome : undefined,
                  horarioFuncionamento: config.horarioFuncionamento,
                  diasAtendimento: prof.diasAtendimento,
                  horarioInicio: prof.horarioInicio,
                  horarioFim: prof.horarioFim,
                  almocoInicio: prof.almocoInicio,
                  almocoFim: prof.almocoFim,
                  datasBloqueadas: prof.datasBloqueadas,
                });

                return (
                  <div
                    key={prof.id || 'geral'}
                    style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
                  >
                    <div
                      style={{
                        padding: '12px 14px',
                        background: '#faf9f6',
                        borderBottom: '1px solid #efede8',
                        borderTop: `3px solid ${prof.corAgenda || '#600000'}`,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: '#141413' }}>{prof.nome}</div>
                        <div style={{ fontSize: 11.5, color: '#6e6c66' }}>
                          {prof.especialidade || 'Especialista'} · {prof.horarioInicio || '08:00'}–{prof.horarioFim || '18:00'}
                        </div>
                      </div>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: '#15803d', fontVariantNumeric: 'tabular-nums' }}>
                        {grade.slots.filter((s) => s.status === 'livre').length} livres
                      </span>
                    </div>

                    <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
                      {grade.diaBloqueado ? (
                        <div style={{ padding: 16, textAlign: 'center', fontSize: 12.5, color: '#b45309', background: '#fffbeb', borderRadius: 10 }}>
                          {grade.motivoBloqueio || 'Sem atendimento nesta data.'}
                        </div>
                      ) : grade.slots.length === 0 ? (
                        <div style={{ padding: 16, textAlign: 'center', fontSize: 12.5, color: '#6e6c66' }}>
                          Nenhum horário configurado para esta data.
                        </div>
                      ) : (
                        grade.slots.map((slot) => (
                          <div
                            key={`${prof.id}-${slot.hora}`}
                            onClick={() => {
                              if (slot.status !== 'livre') return;
                              setConsProfId(prof.id);
                              setConsProfissional(prof.id ? prof.nome : '');
                              setConsDataHora(`${gradeDataIso}T${slot.hora}`);
                              setConsDuracao(String(prof.duracaoPadraoMin || 40));
                              if (prof.valorPadrao > 0) setConsValor(String(prof.valorPadrao).replace('.', ','));
                              setMostrarFormConsulta(true);
                            }}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 9,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                              fontSize: 12.5,
                              cursor: slot.status === 'livre' ? 'pointer' : 'default',
                              background:
                                slot.status === 'livre'
                                  ? '#f0fdf4'
                                  : slot.status === 'almoco'
                                    ? '#f3f2ee'
                                    : '#fff8f6',
                              border:
                                slot.status === 'livre'
                                  ? '1px dashed #86efac'
                                  : slot.status === 'almoco'
                                    ? '1px solid #e2dfd7'
                                    : '1px solid #fecaca',
                            }}
                          >
                            <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#141413' }}>{slot.hora}</span>
                            {slot.status === 'livre' ? (
                              <span style={{ color: '#15803d', fontWeight: 600 }}>Livre · + Agendar</span>
                            ) : slot.status === 'almoco' ? (
                              <span style={{ color: '#6e6c66', fontStyle: 'italic' }}>Intervalo / Almoço</span>
                            ) : (
                              <span style={{ color: '#991b1b', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {slot.pacienteNome || 'Ocupado'} {slot.procedimento ? `· ${slot.procedimento}` : ''}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : consultasAgrupadas.length === 0 ? (
            <div style={{ background: '#fff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 32, textAlign: 'center' }}>
              <Calendar size={26} color="#a88948" style={{ margin: '0 auto 8px' }} />
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413' }}>Nenhuma consulta neste filtro</div>
              <p style={{ margin: '6px auto 0', maxWidth: 480, fontSize: 13, color: '#6e6c66', lineHeight: 1.5 }}>
                Use <strong>Nova Consulta</strong> com o copiloto <strong>Théo</strong> ou envie no WhatsApp:{' '}
                <em>&quot;agendar consulta Maria Silva 46999998888 amanhã às 14:30&quot;</em>.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {consultasAgrupadas.map((grupo) => (
                <div key={grupo.dia} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, overflow: 'hidden' }}>
                  <div
                    style={{
                      padding: '10px 16px',
                      background: grupo.dia === hojeIso ? '#f8f5ef' : '#faf9f6',
                      borderBottom: '1px solid #efede8',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700, color: grupo.dia === hojeIso ? '#600000' : '#141413' }}>
                      {grupo.label} <span style={{ color: '#6e6c66', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>· {grupo.dia.split('-').reverse().join('/')}</span>
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#6e6c66', fontVariantNumeric: 'tabular-nums' }}>
                      {grupo.itens.length} atendimento(s)
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {grupo.itens.map((c, idx) => {
                      const meta = STATUS_CONSULTA_META[c.status] || STATUS_CONSULTA_META.agendada;
                      const hora = c.dataHoraIso.slice(11, 16) || '--:--';
                      const alergia = c.pacienteId ? alergiasPorPacienteId.get(c.pacienteId) : '';
                      const ehSolicitacao = c.status === 'solicitada' || c.status === 'remarcar';
                      const corEsp = (c.profissional && profCorPorNome.get(c.profissional)) || '#600000';

                      return (
                        <div
                          key={c.id}
                          style={{
                            padding: '14px 16px',
                            borderTop: idx > 0 ? '1px solid #efede8' : 'none',
                            background: ehSolicitacao ? '#fffdf5' : '#ffffff',
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 12,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flex: '1 1 280px', minWidth: 230 }}>
                            <div
                              style={{
                                minWidth: 66,
                                padding: '6px 8px',
                                borderRadius: 10,
                                background: '#f6f5f2',
                                border: '1px solid #e2dfd7',
                                textAlign: 'center',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413' }}>{hora}</div>
                              <div style={{ fontSize: 10.5, color: '#6e6c66' }}>{c.duracaoMin} min</div>
                            </div>

                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 14.5, fontWeight: 700, color: '#141413' }}>{c.pacienteNome}</span>
                                <span
                                  style={{
                                    fontSize: 11,
                                    fontWeight: 600,
                                    padding: '2px 8px',
                                    borderRadius: 99,
                                    background: meta.bg,
                                    color: meta.color,
                                    border: `1px solid ${meta.border}`,
                                  }}
                                >
                                  {meta.label}
                                </span>
                                {c.profissional && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 5,
                                      fontSize: 11,
                                      fontWeight: 600,
                                      padding: '2px 8px',
                                      borderRadius: 99,
                                      background: '#faf9f6',
                                      border: '1px solid #e2dfd7',
                                      color: '#141413',
                                    }}
                                  >
                                    <span style={{ width: 7, height: 7, borderRadius: 99, background: corEsp }} />
                                    {c.profissional}
                                  </span>
                                )}
                                {c.googleEventId && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                      fontSize: 11,
                                      fontWeight: 600,
                                      padding: '2px 8px',
                                      borderRadius: 99,
                                      background: '#eff6ff',
                                      border: '1px solid #bfdbfe',
                                      color: '#1d4ed8',
                                    }}
                                  >
                                    <CalendarCheck2 size={11} /> Google Agenda
                                  </span>
                                )}
                                {c.valor > 0 && (
                                  <span
                                    style={{
                                      fontSize: 11,
                                      fontWeight: 600,
                                      padding: '2px 8px',
                                      borderRadius: 99,
                                      fontVariantNumeric: 'tabular-nums',
                                      background: c.pagamentoStatus === 'pago' ? '#f0fdf4' : '#f3f2ee',
                                      color: c.pagamentoStatus === 'pago' ? '#15803d' : '#4a4945',
                                      border: c.pagamentoStatus === 'pago' ? '1px solid #bbf7d0' : '1px solid #e2dfd7',
                                    }}
                                  >
                                    {c.pagamentoStatus === 'pago' ? `Pago · ${fmtBRL(c.valor)}` : fmtBRL(c.valor)}
                                  </span>
                                )}
                              </div>

                              <div style={{ fontSize: 12.5, color: '#4a4945', marginTop: 3 }}>
                                {c.procedimento}
                                {c.convenio ? ` · ${c.convenio}` : ''}
                                {c.pacienteTelefone ? ` · ${c.pacienteTelefone}` : ''}
                              </div>

                              {(c.observacoes || alergia) && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4, fontSize: 12 }}>
                                  {alergia && (
                                    <span style={{ color: '#b91c1c', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                      <ShieldAlert size={12} /> Alergia: {alergia}
                                    </span>
                                  )}
                                  {c.observacoes && <span style={{ color: '#6e6c66' }}>Obs: {c.observacoes}</span>}
                                </div>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            {remarcandoId === c.id ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                <input
                                  type="datetime-local"
                                  className="form-control"
                                  style={{ maxWidth: 190, fontSize: 12 }}
                                  value={remarcandoDataHora}
                                  onChange={(e) => setRemarcandoDataHora(e.target.value)}
                                />
                                <button
                                  type="button"
                                  onClick={() => atualizarConsulta(c.id, { dataHoraIso: remarcandoDataHora, status: 'agendada' })}
                                  className="btn"
                                  style={{ background: '#600000', color: '#fff', border: 'none', fontSize: 12, padding: '6px 10px', borderRadius: 8 }}
                                >
                                  Salvar Horário
                                </button>
                                <button type="button" onClick={() => setRemarcandoId('')} className="btn btn-secondary" style={{ fontSize: 12, padding: '6px 8px' }}>
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <>
                                {c.status === 'solicitada' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      abrirAgendamentoParaPaciente({
                                        id: c.pacienteId,
                                        nome: c.pacienteNome,
                                        telefone: c.pacienteTelefone,
                                        convenio: c.convenio,
                                      })
                                    }
                                    className="btn"
                                    style={{ background: '#600000', color: '#fff', border: 'none', fontSize: 12, padding: '5px 10px', borderRadius: 8 }}
                                  >
                                    Definir Horário
                                  </button>
                                )}
                                {c.status !== 'confirmada' && c.status !== 'realizada' && c.status !== 'cancelada' && (
                                  <button
                                    type="button"
                                    onClick={() => atualizarConsulta(c.id, { status: 'confirmada' })}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px' }}
                                  >
                                    <CheckCircle2 size={13} /> Confirmar
                                  </button>
                                )}
                                {c.status === 'confirmada' && (
                                  <button
                                    type="button"
                                    onClick={() => atualizarConsulta(c.id, { status: 'em_atendimento' })}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px', color: '#6d28d9' }}
                                  >
                                    <Activity size={13} /> Em sala
                                  </button>
                                )}
                                {c.status !== 'realizada' && c.status !== 'cancelada' && (
                                  <button
                                    type="button"
                                    onClick={() => atualizarConsulta(c.id, { status: 'realizada', pagamentoStatus: c.valor > 0 ? 'pago' : c.pagamentoStatus })}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px' }}
                                  >
                                    <UserCheck size={13} /> Concluir
                                  </button>
                                )}
                                {c.valor > 0 && c.status !== 'cancelada' && (
                                  <button
                                    type="button"
                                    onClick={() => atualizarConsulta(c.id, { pagamentoStatus: c.pagamentoStatus === 'pago' ? 'pendente' : 'pago' })}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px', color: c.pagamentoStatus === 'pago' ? '#15803d' : '#b45309' }}
                                  >
                                    <DollarSign size={13} /> {c.pagamentoStatus === 'pago' ? 'Pago' : 'Receber'}
                                  </button>
                                )}
                                {c.status !== 'cancelada' && (c.status === 'realizada' || c.pagamentoStatus === 'pago' || Number(c.valor || 0) > 0) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const pac = pacientes.find((p) => p.id === c.pacienteId || (c.pacienteTelefone && p.telefone === c.pacienteTelefone));
                                      irParaEmitirNfse({
                                        tomadorNome: pac?.nome || c.pacienteNome,
                                        tomadorCpfCnpj: pac?.cpf || '',
                                        tomadorTelefone: pac?.telefone || c.pacienteTelefone,
                                        valorServicos: Number(c.valor || 0),
                                        discriminacao: `Atendimento clínico: ${c.procedimento || 'Consulta'}${c.profissional ? ` (${c.profissional})` : ''}`,
                                      });
                                    }}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px', color: '#600000', fontWeight: 600 }}
                                    title="Emitir NFS-e para este paciente"
                                  >
                                    <ReceiptText size={13} /> Emitir NFS-e
                                  </button>
                                )}
                                {c.status !== 'cancelada' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const pac = pacientes.find((p) => p.id === c.pacienteId || (c.pacienteTelefone && p.telefone === c.pacienteTelefone));
                                      const okPrint = abrirImpressaoPdfDocumentoClinico({
                                        tipo: 'atestado',
                                        config,
                                        paciente: pac,
                                        consulta: c,
                                      });
                                      if (!okPrint) toast.info('Habilite pop-ups do navegador para imprimir/salvar PDF.');
                                    }}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px' }}
                                    title="Gerar Atestado de Comparecimento em PDF"
                                  >
                                    <Printer size={13} /> Atestado
                                  </button>
                                )}
                                {googleConnected && !c.googleEventId && c.status !== 'cancelada' && (
                                  <button
                                    type="button"
                                    onClick={() => sincronizarConsultaNoGoogle(c.id)}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px', color: '#1d4ed8' }}
                                    title="Enviar para Google Agenda"
                                  >
                                    <CalendarCheck2 size={13} /> Google
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRemarcandoId(c.id);
                                    setRemarcandoDataHora(c.dataHoraIso.slice(0, 16));
                                  }}
                                  className="btn btn-secondary"
                                  style={{ fontSize: 12, padding: '5px 9px' }}
                                >
                                  <Calendar size={13} /> Remarcar
                                </button>
                                {c.pacienteTelefone && (
                                  <button
                                    type="button"
                                    onClick={() => enviarConfirmacaoConsulta(c.id, c.pacienteNome)}
                                    className="btn btn-secondary"
                                    style={{ fontSize: 12, padding: '5px 9px', color: '#15803d' }}
                                  >
                                    <Send size={13} /> Lembrar
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => excluirRegistro('consulta', c.id)}
                                  className="btn btn-secondary"
                                  style={{ fontSize: 12, padding: '5px 8px', color: '#b91c1c' }}
                                  title="Excluir consulta"
                                  aria-label="Excluir consulta"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 2: PACIENTES & PRONTUÁRIO */}
      {!carregando && subAba === 'pacientes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2dfd7',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', flex: '1 1 280px' }}>
              <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: 320 }}>
                <Search size={14} color="#6e6c66" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                <input
                  className="form-control"
                  style={{ paddingLeft: 32 }}
                  placeholder="Buscar por nome, telefone, convênio ou alergia..."
                  value={buscaPaciente}
                  onChange={(e) => setBuscaPaciente(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => setSomenteAlergias((v) => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 12px',
                  borderRadius: 99,
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: somenteAlergias ? '1px solid #b91c1c' : '1px solid #e2dfd7',
                  background: somenteAlergias ? '#fef2f2' : '#f9f8f6',
                  color: somenteAlergias ? '#b91c1c' : '#4a4945',
                }}
              >
                <Filter size={13} /> Somente c/ alergia
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMostrarFormPaciente((v) => !v)}
              className="btn"
              style={{ background: '#600000', color: '#ffffff', border: 'none', borderRadius: 10, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {mostrarFormPaciente ? <X size={15} /> : <UserPlus size={15} />}
              {mostrarFormPaciente ? 'Fechar Cadastro' : 'Novo Paciente'}
            </button>
          </div>

          {mostrarFormPaciente && (
            <form onSubmit={criarPaciente} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserPlus size={16} color="#600000" /> Cadastrar Paciente
              </div>

              <TheoCopilotoBox
                modo="paciente"
                placeholder='Ex: "Ana Paula Ferreira, 46 99876-5432, Unimed, nasc 12/05/1990, alergia a dipirona"'
                texto={theoPacienteTxt}
                onTextoChange={setTheoPacienteTxt}
                carregando={theoLoadingModo === 'paciente'}
                onExecutar={() => executarTheoPreenchimento('paciente', theoPacienteTxt)}
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: 10 }}>
                <input className="form-control" required placeholder="Nome completo *" value={pacNome} onChange={(e) => setPacNome(e.target.value)} />
                <input className="form-control" placeholder="WhatsApp com DDD" value={pacTel} onChange={(e) => setPacTel(e.target.value)} />
                <input className="form-control" placeholder="Convênio / Particular" value={pacConvenio} onChange={(e) => setPacConvenio(e.target.value)} />
                <input className="form-control" placeholder="CPF (opcional)" value={pacCpf} onChange={(e) => setPacCpf(e.target.value)} />
                <input className="form-control" type="date" placeholder="Nascimento" value={pacNasc} onChange={(e) => setPacNasc(e.target.value)} />
                <input className="form-control" placeholder="Alergias / Alertas clínicos" value={pacAlergias} onChange={(e) => setPacAlergias(e.target.value)} />
                <input className="form-control" placeholder="Observações clínicas gerais" value={pacObs} onChange={(e) => setPacObs(e.target.value)} />
              </div>
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600 }}>
                  {salvando ? 'Salvando...' : 'Salvar Paciente'}
                </button>
              </div>
            </form>
          )}

          {/* Master-Detail: Diretório + Prontuário */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', gap: 14, alignItems: 'start' }}>
            <div style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#141413', marginBottom: 10 }}>
                Diretório de Pacientes ({pacientesFiltrados.length})
              </div>
              {pacientesFiltrados.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: '#6e6c66', fontSize: 13 }}>
                  Nenhum paciente encontrado neste filtro.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
                  {pacientesFiltrados.map((p) => {
                    const ativo = pacienteSelecionadoId === p.id;
                    return (
                      <div
                        key={p.id}
                        onClick={() => setPacienteSelecionadoId(p.id)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 11,
                          border: ativo ? '1.5px solid #600000' : '1px solid #efede8',
                          background: ativo ? '#fbf8f4' : '#ffffff',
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
                              background: ativo ? '#600000' : '#efede8',
                              color: ativo ? '#ffffff' : '#141413',
                              fontSize: 12.5,
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {iniciaisNome(p.nome)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#141413', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {p.nome}
                            </div>
                            <div style={{ fontSize: 12, color: '#6e6c66', fontVariantNumeric: 'tabular-nums' }}>
                              {p.telefone || 'Sem WhatsApp'} · {p.convenio || 'Particular'}
                            </div>
                            {p.alergias && (
                              <div style={{ fontSize: 11.5, color: '#b91c1c', fontWeight: 600, marginTop: 2, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <AlertCircle size={12} /> {p.alergias}
                              </div>
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPacienteSelecionadoId(p.id);
                              setEditandoPacId(p.id);
                              setEditPacForm({
                                nome: p.nome,
                                telefone: p.telefone,
                                convenio: p.convenio,
                                alergias: p.alergias,
                                observacoesClinicas: p.observacoesClinicas,
                              });
                            }}
                            className="btn btn-secondary"
                            style={{ padding: '4px 7px' }}
                            title="Editar paciente"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              excluirRegistro('paciente', p.id);
                            }}
                            className="btn btn-secondary"
                            style={{ padding: '4px 7px', color: '#b91c1c' }}
                            title="Excluir paciente"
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

            <div style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              {!pacienteSelecionado ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#6e6c66', fontSize: 13 }}>
                  Selecione um paciente para visualizar histórico e registrar evoluções com auxílio do Théo.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: '#faf9f6',
                      border: '1px solid #efede8',
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: '#141413' }}>{pacienteSelecionado.nome}</div>
                      <div style={{ fontSize: 12.5, color: '#6e6c66', marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        <span>{pacienteSelecionado.convenio || 'Particular'}</span>
                        {pacienteSelecionado.telefone && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontVariantNumeric: 'tabular-nums' }}>
                            <Phone size={12} /> {pacienteSelecionado.telefone}
                          </span>
                        )}
                        {pacienteSelecionado.dataNascimento && (
                          <span style={{ fontVariantNumeric: 'tabular-nums' }}>Nasc.: {pacienteSelecionado.dataNascimento.split('-').reverse().join('/')}</span>
                        )}
                      </div>
                      {pacienteSelecionado.alergias && (
                        <div style={{ marginTop: 6, padding: '4px 8px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <ShieldAlert size={13} /> Alergias: {pacienteSelecionado.alergias}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => abrirAgendamentoParaPaciente(pacienteSelecionado)}
                        className="btn"
                        style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 9, fontSize: 12, fontWeight: 600 }}
                      >
                        <Calendar size={13} /> Agendar Consulta
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditandoPacId(pacienteSelecionado.id);
                          setEditPacForm({
                            nome: pacienteSelecionado.nome,
                            telefone: pacienteSelecionado.telefone,
                            convenio: pacienteSelecionado.convenio,
                            alergias: pacienteSelecionado.alergias,
                            observacoesClinicas: pacienteSelecionado.observacoesClinicas,
                          });
                        }}
                        className="btn btn-secondary"
                        style={{ fontSize: 12 }}
                      >
                        <Edit3 size={13} /> Editar
                      </button>
                    </div>
                  </div>

                  {editandoPacId === pacienteSelecionado.id && (
                    <form onSubmit={salvarEdicaoPaciente} style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#fdf4f4', padding: 12, borderRadius: 12, border: '1px solid #fecaca' }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: '#600000' }}>Atualizar Ficha Cadastral</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 6 }}>
                        <input className="form-control" required placeholder="Nome *" value={editPacForm.nome} onChange={(e) => setEditPacForm((f) => ({ ...f, nome: e.target.value }))} />
                        <input className="form-control" placeholder="WhatsApp c/ DDD" value={editPacForm.telefone} onChange={(e) => setEditPacForm((f) => ({ ...f, telefone: e.target.value }))} />
                        <input className="form-control" placeholder="Convênio" value={editPacForm.convenio} onChange={(e) => setEditPacForm((f) => ({ ...f, convenio: e.target.value }))} />
                        <input className="form-control" placeholder="Alergias" value={editPacForm.alergias} onChange={(e) => setEditPacForm((f) => ({ ...f, alergias: e.target.value }))} />
                      </div>
                      <input className="form-control" placeholder="Observações clínicas" value={editPacForm.observacoesClinicas} onChange={(e) => setEditPacForm((f) => ({ ...f, observacoesClinicas: e.target.value }))} />
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button type="button" onClick={() => setEditandoPacId('')} className="btn btn-secondary">Cancelar</button>
                        <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600 }}>Salvar</button>
                      </div>
                    </form>
                  )}

                  <form onSubmit={criarEvolucao} style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#f9f8f6', padding: 12, borderRadius: 12, border: '1px solid #e2dfd7' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#141413', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ClipboardList size={14} color="#600000" /> Registrar Evolução Clínica
                    </div>

                    <TheoCopilotoBox
                      modo="evolucao"
                      placeholder='Ex: "Dor lombar há 3 dias sem irradiação, prescrever fisioterapia e retorno em 15 dias"'
                      texto={theoEvolucaoTxt}
                      onTextoChange={setTheoEvolucaoTxt}
                      carregando={theoLoadingModo === 'evolucao'}
                      onExecutar={() => executarTheoPreenchimento('evolucao', theoEvolucaoTxt)}
                    />

                    <input
                      className="form-control"
                      placeholder="Médico / Especialista responsável"
                      value={evProfissional}
                      onChange={(e) => setEvProfissional(e.target.value)}
                    />
                    <textarea
                      className="form-control"
                      required
                      rows={3}
                      placeholder="Queixa principal, exame, anamnese e conduta clínica *"
                      value={evConduta}
                      onChange={(e) => setEvConduta(e.target.value)}
                    />
                    <input
                      className="form-control"
                      placeholder="Prescrição / orientações entregues ao paciente"
                      value={evReceita}
                      onChange={(e) => setEvReceita(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <label style={{ fontSize: 12, color: '#6e6c66', fontWeight: 600 }}>Próximo retorno:</label>
                      <input className="form-control" style={{ maxWidth: 165 }} type="date" value={evRetorno} onChange={(e) => setEvRetorno(e.target.value)} />
                      <button type="submit" disabled={salvando} className="btn" style={{ marginLeft: 'auto', background: '#600000', color: '#fff', border: 'none', borderRadius: 9, fontWeight: 600 }}>
                        Registrar Evolução
                      </button>
                    </div>
                  </form>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                    {evolucoesDoSelecionado.length === 0 && consultasDoSelecionado.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: '#6e6c66', padding: '8px 0' }}>
                        Nenhuma evolução ou consulta registrada ainda para este paciente.
                      </div>
                    ) : (
                      <>
                        {evolucoesDoSelecionado.map((ev) => (
                          <div key={ev.id} style={{ border: '1px solid #e2dfd7', borderRadius: 10, padding: 12, background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11.5, color: '#6e6c66', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                              <span>{ev.data.split('-').reverse().join('/')} {ev.profissional ? `· ${ev.profissional}` : ''}</span>
                              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                {pacienteSelecionado && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const okPrint = abrirImpressaoPdfDocumentoClinico({
                                          tipo: 'receita',
                                          config,
                                          paciente: pacienteSelecionado,
                                          evolucao: ev,
                                        });
                                        if (!okPrint) toast.info('Habilite pop-ups para salvar o PDF timbrado.');
                                      }}
                                      style={{ background: 'none', border: 'none', color: '#600000', cursor: 'pointer', fontSize: 11.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                    >
                                      <Printer size={12} /> PDF Receita
                                    </button>
                                    {pacienteSelecionado.telefone && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          enviarDocumentoPorWhatsApp(pacienteSelecionado.telefone, {
                                            tipo: 'receita',
                                            config,
                                            paciente: pacienteSelecionado,
                                            evolucao: ev,
                                          })
                                        }
                                        style={{ background: 'none', border: 'none', color: '#15803d', cursor: 'pointer', fontSize: 11.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                      >
                                        <Send size={12} /> WhatsApp
                                      </button>
                                    )}
                                  </>
                                )}
                                <button type="button" onClick={() => excluirRegistro('evolucao', ev.id)} style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer', fontSize: 11.5 }}>
                                  Excluir
                                </button>
                              </div>
                            </div>
                            <div style={{ fontSize: 13, color: '#141413', marginTop: 4, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{ev.queixaConduta}</div>
                            {ev.receitaOuOrientacao && (
                              <div style={{ fontSize: 12, color: '#4a4945', marginTop: 4 }}>
                                <strong>Orientação:</strong> {ev.receitaOuOrientacao}
                              </div>
                            )}
                            {ev.proximoRetorno && (
                              <div style={{ fontSize: 11.5, color: '#600000', fontWeight: 600, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                                Retorno previsto: {ev.proximoRetorno.split('-').reverse().join('/')}
                              </div>
                            )}
                          </div>
                        ))}
                        {consultasDoSelecionado.slice(0, 5).map((cs) => (
                          <div key={`his-${cs.id}`} style={{ border: '1px solid #efede8', borderRadius: 10, padding: '8px 12px', background: '#faf9f6', display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                            <span style={{ fontVariantNumeric: 'tabular-nums', color: '#141413', fontWeight: 600 }}>
                              Consulta · {cs.dataHoraIso.replace('T', ' às ')} · {cs.procedimento}
                            </span>
                            <span style={{ color: '#6e6c66' }}>{STATUS_CONSULTA_META[cs.status]?.label || cs.status}</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 3: MÉDICOS & ESPECIALISTAS */}
      {!carregando && subAba === 'profissionais' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2dfd7',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413' }}>Corpo Clínico — Médicos &amp; Especialistas</div>
              <div style={{ fontSize: 12.5, color: '#6e6c66' }}>
                Vincule especialistas com duração padrão, valor, WhatsApp autorizado (fala com o Théo) e agenda Google dedicada.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditProfId('');
                setProfNome('');
                setProfEspec('');
                setProfReg('');
                setProfTel('');
                setProfEmail('');
                setProfGcalId('');
                setProfValor('');
                setProfDias('1,2,3,4,5');
                setProfInicio('08:00');
                setProfFim('18:00');
                setProfAlmocoIni('12:00');
                setProfAlmocoFim('13:00');
                setProfBloqueadas('');
                setMostrarFormProf((v) => !v);
              }}
              className="btn"
              style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {mostrarFormProf ? <X size={15} /> : <Plus size={15} />}
              {mostrarFormProf ? 'Fechar Cadastro' : 'Vincular Médico / Especialista'}
            </button>
          </div>

          {mostrarFormProf && (
            <form onSubmit={salvarProfissional} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 12 }}>
                {editProfId ? 'Editar Especialista' : 'Novo Médico ou Especialista'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 10 }}>
                <input className="form-control" required placeholder="Nome completo (ex: Dra. Camila Rocha) *" value={profNome} onChange={(e) => setProfNome(e.target.value)} />
                <input className="form-control" placeholder="Especialidade (ex: Dermatologia / Ortodontia)" value={profEspec} onChange={(e) => setProfEspec(e.target.value)} />
                <input className="form-control" placeholder="CRM / CRO / CRP" value={profReg} onChange={(e) => setProfReg(e.target.value)} />
                <input className="form-control" placeholder="WhatsApp c/ DDD (autorizado no Théo)" value={profTel} onChange={(e) => setProfTel(e.target.value)} />
                <input className="form-control" type="email" placeholder="E-mail (convite Google Agenda)" value={profEmail} onChange={(e) => setProfEmail(e.target.value)} />
                <input className="form-control" placeholder="ID Google Calendar (opcional ou 'primary')" value={profGcalId} onChange={(e) => setProfGcalId(e.target.value)} />
                <input className="form-control" type="number" min={10} max={240} placeholder="Duração padrão (min)" value={profDuracao} onChange={(e) => setProfDuracao(e.target.value)} />
                <input className="form-control" placeholder="Valor padrão consulta (R$)" value={profValor} onChange={(e) => setProfValor(e.target.value)} />
              </div>

              {/* Disponibilidade por Especialista (respeitada pela Grade Visual e pelo Théo no WhatsApp) */}
              <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: '#faf9f6', border: '1px solid #efede8', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#4a4945' }}>Dias de atendimento:</span>
                  {[
                    { id: '1', label: 'Seg' },
                    { id: '2', label: 'Ter' },
                    { id: '3', label: 'Qua' },
                    { id: '4', label: 'Qui' },
                    { id: '5', label: 'Sex' },
                    { id: '6', label: 'Sáb' },
                    { id: '0', label: 'Dom' },
                  ].map((d) => {
                    const lista = profDias.split(',').map((x) => x.trim()).filter(Boolean);
                    const ativo = lista.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          const nova = ativo ? lista.filter((x) => x !== d.id) : [...lista, d.id];
                          setProfDias(nova.join(','));
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 99,
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: ativo ? '1px solid #600000' : '1px solid #d5d1c6',
                          background: ativo ? '#600000' : '#ffffff',
                          color: ativo ? '#ffffff' : '#4a4945',
                        }}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 135px), 1fr))', gap: 8 }}>
                  <label style={{ fontSize: 11.5, color: '#6e6c66', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    Início turno
                    <input type="time" className="form-control" value={profInicio} onChange={(e) => setProfInicio(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 11.5, color: '#6e6c66', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    Fim turno
                    <input type="time" className="form-control" value={profFim} onChange={(e) => setProfFim(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 11.5, color: '#6e6c66', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    Almoço início
                    <input type="time" className="form-control" value={profAlmocoIni} onChange={(e) => setProfAlmocoIni(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 11.5, color: '#6e6c66', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    Almoço fim
                    <input type="time" className="form-control" value={profAlmocoFim} onChange={(e) => setProfAlmocoFim(e.target.value)} />
                  </label>
                  <label style={{ fontSize: 11.5, color: '#6e6c66', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    Datas bloqueadas (YYYY-MM-DD, vírgula)
                    <input className="form-control" placeholder="2026-12-24, 2026-12-31" value={profBloqueadas} onChange={(e) => setProfBloqueadas(e.target.value)} />
                  </label>
                </div>
              </div>

              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#6e6c66' }}>Cor na agenda:</span>
                  {CORES_ESPECIALISTAS.map((cor) => (
                    <button
                      key={cor}
                      type="button"
                      onClick={() => setProfCor(cor)}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: 99,
                        background: cor,
                        border: profCor === cor ? '2px solid #141413' : '2px solid transparent',
                        outline: profCor === cor ? '2px solid #ffffff' : 'none',
                        cursor: 'pointer',
                      }}
                      aria-label={`Cor ${cor}`}
                    />
                  ))}
                </div>
                <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600 }}>
                  {salvando ? 'Salvando...' : editProfId ? 'Salvar Alterações' : 'Vincular Especialista'}
                </button>
              </div>
            </form>
          )}

          {profissionais.length === 0 ? (
            <div style={{ background: '#fff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 32, textAlign: 'center', fontSize: 13, color: '#6e6c66' }}>
              Nenhum médico ou especialista vinculado ainda. Cadastre acima para separar agendas, sincronizar com o Google Calendar de cada profissional e habilitar comandos pelo WhatsApp.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))', gap: 12 }}>
              {profissionais.map((pr) => (
                <div
                  key={pr.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2dfd7',
                    borderRadius: 14,
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 11,
                          background: pr.corAgenda || '#600000',
                          color: '#ffffff',
                          fontSize: 13,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {iniciaisNome(pr.nome)}
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: '#141413' }}>{pr.nome}</div>
                        <div style={{ fontSize: 12.5, color: '#6e6c66' }}>
                          {pr.especialidade || 'Especialista'}{pr.registroProfissional ? ` · ${pr.registroProfissional}` : ''}
                        </div>
                      </div>
                    </div>
                    <span className={`saas-delta-pill ${pr.ativo ? 'up' : 'neutral'}`}>
                      {pr.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </div>

                  <div style={{ fontSize: 12.5, color: '#4a4945', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {pr.telefone && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontVariantNumeric: 'tabular-nums' }}>
                        <Phone size={12} color="#15803d" /> {pr.telefone} (autorizado no Théo)
                      </div>
                    )}
                    {pr.email && (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Mail size={12} color="#6e6c66" /> {pr.email}
                      </div>
                    )}
                    <div style={{ fontVariantNumeric: 'tabular-nums', color: '#6e6c66' }}>
                      Padrão: {pr.duracaoPadraoMin} min{pr.valorPadrao > 0 ? ` · ${fmtBRL(pr.valorPadrao)}` : ''}
                      {pr.googleCalendarId ? ` · GCal: ${pr.googleCalendarId}` : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setFiltroProfissional(pr.id);
                        setSubAba('agenda');
                      }}
                      className="btn btn-secondary"
                      style={{ fontSize: 12 }}
                    >
                      <Calendar size={13} /> Ver Agenda
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditProfId(pr.id);
                        setProfNome(pr.nome);
                        setProfEspec(pr.especialidade);
                        setProfReg(pr.registroProfissional);
                        setProfTel(pr.telefone);
                        setProfEmail(pr.email);
                        setProfGcalId(pr.googleCalendarId);
                        setProfCor(pr.corAgenda || '#600000');
                        setProfDuracao(String(pr.duracaoPadraoMin || 40));
                        setProfValor(pr.valorPadrao > 0 ? String(pr.valorPadrao).replace('.', ',') : '');
                        setProfDias(pr.diasAtendimento || '1,2,3,4,5');
                        setProfInicio(pr.horarioInicio || '08:00');
                        setProfFim(pr.horarioFim || '18:00');
                        setProfAlmocoIni(pr.almocoInicio || '12:00');
                        setProfAlmocoFim(pr.almocoFim || '13:00');
                        setProfBloqueadas(pr.datasBloqueadas || '');
                        setMostrarFormProf(true);
                      }}
                      className="btn btn-secondary"
                      style={{ fontSize: 12 }}
                    >
                      <Edit3 size={13} /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => excluirRegistro('profissional', pr.id)}
                      className="btn btn-secondary"
                      style={{ color: '#b91c1c', marginLeft: 'auto' }}
                      aria-label="Remover especialista"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 4: PLANOS & ORÇAMENTOS DE TRATAMENTO */}
      {!carregando && subAba === 'orcamentos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2dfd7',
              borderRadius: 14,
              padding: '14px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: '#141413' }}>Planos de Tratamento &amp; Orçamentos</div>
              <div style={{ fontSize: 12.5, color: '#6e6c66' }}>
                Estruture procedimentos com auxílio do Théo e envie links seguros para aprovação online do paciente.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMostrarFormOrcamento((v) => !v)}
              className="btn"
              style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {mostrarFormOrcamento ? <X size={15} /> : <Plus size={15} />}
              {mostrarFormOrcamento ? 'Fechar Construtor' : 'Novo Orçamento'}
            </button>
          </div>

          {mostrarFormOrcamento && (
            <form onSubmit={criarOrcamento} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 10 }}>
                Montar Plano de Tratamento
              </div>

              <TheoCopilotoBox
                modo="orcamento"
                placeholder='Ex: "2 sessões fisioterapia 180 cada + avaliação clínica 220 desconto 50"'
                texto={theoOrcamentoTxt}
                onTextoChange={setTheoOrcamentoTxt}
                carregando={theoLoadingModo === 'orcamento'}
                onExecutar={() => executarTheoPreenchimento('orcamento', theoOrcamentoTxt)}
              />

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 8, marginBottom: 12 }}>
                <select
                  className="form-control"
                  value={orcPacId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setOrcPacId(id);
                    const p = pacientes.find((x) => x.id === id);
                    if (p) {
                      setOrcPacNome(p.nome);
                      setOrcPacTel(p.telefone);
                    }
                  }}
                >
                  <option value="">Paciente cadastrado (opcional)...</option>
                  {pacientes.map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
                <input className="form-control" placeholder="Nome do paciente" value={orcPacNome} onChange={(e) => setOrcPacNome(e.target.value)} />
                <input className="form-control" placeholder="WhatsApp c/ DDD" value={orcPacTel} onChange={(e) => setOrcPacTel(e.target.value)} />
                <input className="form-control" required placeholder="Título do plano *" value={orcTitulo} onChange={(e) => setOrcTitulo(e.target.value)} />
                <input className="form-control" placeholder="Médico / Especialista" value={orcProfissional} onChange={(e) => setOrcProfissional(e.target.value)} />
                <input className="form-control" type="date" placeholder="Validade" value={orcValidade} onChange={(e) => setOrcValidade(e.target.value)} />
                <input className="form-control" placeholder="Desconto (ex: 150,00)" value={orcDesconto} onChange={(e) => setOrcDesconto(e.target.value)} />
                <input className="form-control" placeholder="Condições / Parcelamento" value={orcObs} onChange={(e) => setOrcObs(e.target.value)} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {orcItens.map((it, idx) => (
                  <div key={idx} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))', gap: 6, alignItems: 'center' }}>
                    <input
                      className="form-control"
                      placeholder="Procedimento *"
                      value={it.procedimento}
                      onChange={(e) =>
                        setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, procedimento: e.target.value } : x)))
                      }
                    />
                    <input
                      className="form-control"
                      placeholder="Região / Dente / Obs"
                      value={it.denteOuRegiao}
                      onChange={(e) =>
                        setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, denteOuRegiao: e.target.value } : x)))
                      }
                    />
                    <input
                      className="form-control"
                      type="number"
                      min={1}
                      placeholder="Sessões"
                      value={it.quantidade}
                      onChange={(e) =>
                        setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, quantidade: e.target.value } : x)))
                      }
                    />
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <input
                        className="form-control"
                        placeholder="Valor unit. (R$)"
                        value={it.valorUnitario}
                        onChange={(e) =>
                          setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, valorUnitario: e.target.value } : x)))
                        }
                      />
                      {orcItens.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOrcItens((prev) => prev.filter((_, i) => i !== idx))}
                          className="btn btn-secondary"
                          style={{ padding: '6px 8px', color: '#b91c1c' }}
                          title="Remover procedimento"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <div
                  style={{
                    marginTop: 8,
                    paddingTop: 10,
                    borderTop: '1px solid #efede8',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOrcItens((prev) => [...prev, { procedimento: '', denteOuRegiao: '', quantidade: '1', valorUnitario: '' }])
                    }
                    className="btn btn-secondary"
                  >
                    + Adicionar Procedimento
                  </button>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontVariantNumeric: 'tabular-nums' }}>
                    {totalOrcamentoPreview.desconto > 0 && (
                      <span style={{ fontSize: 12.5, color: '#6e6c66' }}>
                        Bruto {fmtBRL(totalOrcamentoPreview.bruto)} − Desc. {fmtBRL(totalOrcamentoPreview.desconto)}
                      </span>
                    )}
                    <span style={{ fontSize: 15, fontWeight: 700, color: '#600000' }}>
                      Total: {fmtBRL(totalOrcamentoPreview.liquido)}
                    </span>
                    <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600 }}>
                      Salvar Orçamento
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {orcamentos.length === 0 ? (
            <div style={{ background: '#fff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 28, textAlign: 'center', fontSize: 13, color: '#6e6c66' }}>
              Nenhum orçamento salvo ainda. Crie um plano acima e envie o link de aprovação online para o paciente.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 12 }}>
              {orcamentos.map((o) => {
                const metaOrc = STATUS_ORCAMENTO_META[o.status] || STATUS_ORCAMENTO_META.rascunho;
                return (
                  <div
                    key={o.id}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2dfd7',
                      borderRadius: 14,
                      padding: 16,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 15, fontWeight: 700, color: '#141413' }}>{o.titulo}</div>
                          <div style={{ fontSize: 12.5, color: '#6e6c66', marginTop: 2 }}>
                            {o.pacienteNome || 'Paciente'} {o.profissional ? `· ${o.profissional}` : ''}
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '3px 9px',
                            borderRadius: 99,
                            background: metaOrc.bg,
                            color: metaOrc.color,
                            border: `1px solid ${metaOrc.border}`,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {metaOrc.label}
                        </span>
                      </div>

                      <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#faf9f6', border: '1px solid #efede8', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {o.itens.map((it, i) => (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: '#4a4945', gap: 8, fontVariantNumeric: 'tabular-nums' }}>
                            <span>{it.sessoes}x {it.procedimento}{it.observacao ? ` (${it.observacao})` : ''}</span>
                            <span style={{ fontWeight: 600, color: '#141413' }}>{fmtBRL(it.subtotal)}</span>
                          </div>
                        ))}
                        <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid #e6e4de', display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700, color: '#600000', fontVariantNumeric: 'tabular-nums' }}>
                          <span>Valor Total</span>
                          <span>{fmtBRL(o.valorTotal)}</span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {o.status !== 'aprovado' && (
                        <button
                          type="button"
                          onClick={() => atualizarStatusOrcamento(o.id, 'aprovado')}
                          className="btn btn-secondary"
                          style={{ fontSize: 12, color: '#15803d' }}
                        >
                          <CheckCircle2 size={13} /> Aprovar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setCompModal({
                            aberto: true,
                            recursoId: o.id,
                            titulo: o.titulo,
                            valorTotal: o.valorTotal,
                            destNome: o.pacienteNome,
                            destTel: o.pacienteTelefone,
                            alvoPadrao: 'cliente',
                          })
                        }
                        className="btn"
                        style={{ background: '#600000', color: '#fff', border: 'none', fontSize: 12, fontWeight: 600, borderRadius: 8 }}
                      >
                        <Share2 size={13} /> Enviar Link ao Paciente
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const okPrint = abrirImpressaoPdfDocumentoClinico({
                            tipo: 'orcamento',
                            config,
                            orcamento: o,
                          });
                          if (!okPrint) toast.info('Habilite pop-ups para salvar o orçamento em PDF timbrado.');
                        }}
                        className="btn btn-secondary"
                        style={{ fontSize: 12 }}
                        title="Imprimir / Salvar PDF timbrado do plano"
                      >
                        <Printer size={13} /> PDF
                      </button>
                      {o.valorTotal > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const pac = pacientes.find((p) => p.id === o.pacienteId || (o.pacienteTelefone && p.telefone === o.pacienteTelefone));
                            irParaEmitirNfse({
                              tomadorNome: pac?.nome || o.pacienteNome || 'Paciente',
                              tomadorCpfCnpj: pac?.cpf || '',
                              tomadorTelefone: pac?.telefone || o.pacienteTelefone,
                              valorServicos: Number(o.valorTotal || 0),
                              discriminacao: `${o.titulo}: ${o.itens.map((it) => `${it.sessoes}x ${it.procedimento}`).join(', ')}`.slice(0, 400),
                            });
                          }}
                          className="btn btn-secondary"
                          style={{ fontSize: 12, color: '#600000', fontWeight: 600 }}
                          title="Abrir NFS-e preenchida com este orçamento"
                        >
                          <ReceiptText size={13} /> NFS-e
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => excluirRegistro('orcamento', o.id)}
                        className="btn btn-secondary"
                        style={{ color: '#b91c1c', marginLeft: 'auto' }}
                        aria-label="Excluir orçamento"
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

      {/* SUB-ABA 5: WHATSAPP, GOOGLE AGENDA & REGRAS + THÉO */}
      {!carregando && subAba === 'whatsapp' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', gap: 14, alignItems: 'start' }}>
          {/* Pareamento QR Code Próprio da Clínica */}
          <div style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#141413', display: 'flex', alignItems: 'center', gap: 8 }}>
                <QrCode size={18} color="#600000" /> WhatsApp Próprio da Clínica
              </div>
              <p style={{ fontSize: 13, color: '#6e6c66', margin: '4px 0 0', lineHeight: 1.5 }}>
                O assistente <strong>Théo</strong> atende seus pacientes automaticamente pelo WhatsApp da clínica com isolamento por DDD.
              </p>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: waStatus === 'conectado' ? '#f0fdf4' : '#faf9f6',
                border: waStatus === 'conectado' ? '1px solid #bbf7d0' : '1px solid #e2dfd7',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: waStatus === 'conectado' ? '#166534' : '#141413' }}>
                  {waStatus === 'conectado'
                    ? 'WhatsApp da Clínica Conectado'
                    : waStatus === 'qrcode'
                      ? 'QR Code pronto para leitura'
                      : waStatus === 'conectando'
                        ? 'Iniciando sessão segura...'
                        : 'WhatsApp da Clínica Desconectado'}
                </div>
                {waPhone && (
                  <div style={{ fontSize: 12.5, color: '#15803d', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                    Linha ativa: +{waPhone} {waProfile ? `(${waProfile})` : ''}
                  </div>
                )}
              </div>
              <span className={`saas-delta-pill ${waStatus === 'conectado' ? 'up' : 'neutral'}`}>
                {waStatus === 'conectado' ? 'Online' : waStatus === 'qrcode' ? 'Aguardando scan' : 'Offline'}
              </span>
            </div>

            {waQr && waStatus !== 'conectado' && (
              <div style={{ textAlign: 'center', padding: 16, background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 12 }}>
                <img src={waQr} alt="QR Code do WhatsApp da Clínica" style={{ width: 220, height: 220, margin: '0 auto', display: 'block' }} />
                <div style={{ fontSize: 12, color: '#6e6c66', marginTop: 8 }}>
                  No WhatsApp da clínica: Aparelhos Conectados → Conectar aparelho → Ler QR Code.
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={waCarregando}
                onClick={gerarQrClinica}
                className="btn"
                style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600 }}
              >
                {waCarregando ? 'Processando...' : waStatus === 'conectado' ? 'Trocar Aparelho' : 'Gerar QR Code da Clínica'}
              </button>
              {waStatus === 'conectado' && (
                <button type="button" disabled={waCarregando} onClick={desconectarWaClinica} className="btn btn-secondary" style={{ color: '#b91c1c' }}>
                  Desconectar
                </button>
              )}
              <button type="button" onClick={consultarStatusWhatsAppClinica} className="btn btn-secondary">
                <RefreshCw size={13} /> Atualizar
              </button>
            </div>

            <div style={{ padding: 12, borderRadius: 12, background: '#faf9f6', border: '1px solid #efede8' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#141413', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Bot size={14} color="#a88948" /> Théo IA no WhatsApp da Clínica
              </div>
              <div style={{ fontSize: 12, color: '#4a4945', lineHeight: 1.55 }}>
                • <strong>Pacientes:</strong> <em>CONFIRMO</em>, <em>REMARCAR</em>, <em>CANCELAR</em>, <em>MINHA CONSULTA</em>, <em>QUERO AGENDAR</em> + dúvidas sobre especialidades e médicos.<br />
                • <strong>Equipe &amp; Médicos:</strong> <em>&quot;agendar consulta Maria 46999998888 amanhã 14:30&quot;</em>, <em>&quot;consultas de hoje&quot;</em> ou <em>&quot;resumo da clínica&quot;</em>.
              </div>
            </div>

            {/* Integração Google Agenda / Google Calendar */}
            <div style={{ marginTop: 6, paddingTop: 14, borderTop: '1px solid #efede8', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', display: 'flex', alignItems: 'center', gap: 7 }}>
                    <CalendarCheck2 size={17} color="#1d4ed8" /> Google Agenda / Calendar
                  </div>
                  <div style={{ fontSize: 12, color: '#6e6c66', marginTop: 2 }}>
                    Sincroniza automaticamente consultas da clínica e dos especialistas vinculados.
                  </div>
                </div>
                <span className={`saas-delta-pill ${googleConnected ? 'up' : 'neutral'}`}>
                  {googleConnected ? 'Conectado' : 'Não conectado'}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={conectandoGoogle}
                  onClick={conectarGoogleAgenda}
                  className="btn"
                  style={{ background: '#1d4ed8', color: '#ffffff', border: 'none', borderRadius: 9, fontSize: 12.5, fontWeight: 600 }}
                >
                  <CalendarCheck2 size={14} /> {conectandoGoogle ? 'Conectando...' : googleConnected ? 'Reconectar Conta Google' : 'Conectar Google Agenda'}
                </button>
              </div>

              {googleConnected && googleEventos.length > 0 && (
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: 10 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#1e3a8a', marginBottom: 6 }}>
                    Próximos eventos no Google Agenda ({googleEventos.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                    {googleEventos.slice(0, 6).map((ev) => (
                      <div key={ev.id} style={{ fontSize: 12, color: '#334155', fontVariantNumeric: 'tabular-nums' }}>
                        <strong>{ev.dataHoraIso.replace('T', ' às ')}</strong> — {ev.titulo}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Configurações Gerais da Clínica */}
          <form onSubmit={salvarConfigClinica} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#141413', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Settings2 size={18} color="#600000" /> Dados &amp; Regras de Atendimento
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>Nome oficial da clínica *</label>
              <input
                className="form-control"
                required
                placeholder="Ex: Instituto Vida & Saúde"
                value={config.nomeClinica}
                onChange={(e) => setConfig((c) => ({ ...c, nomeClinica: e.target.value }))}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 8 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>Especialidade principal</label>
                <input
                  className="form-control"
                  placeholder="Odontologia, Pediatria..."
                  value={config.especialidade}
                  onChange={(e) => setConfig((c) => ({ ...c, especialidade: e.target.value }))}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>CRM / CRO / CRP / CNPJ</label>
                <input
                  className="form-control"
                  placeholder="CRO-PR 12345"
                  value={config.registroProfissional}
                  onChange={(e) => setConfig((c) => ({ ...c, registroProfissional: e.target.value }))}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 8 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>Telefone da recepção</label>
                <input
                  className="form-control"
                  placeholder="(46) 3520-0000"
                  value={config.telefoneClinica}
                  onChange={(e) => setConfig((c) => ({ ...c, telefoneClinica: e.target.value }))}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>Horário de atendimento</label>
                <input
                  className="form-control"
                  placeholder="Seg a Sex, 08:00 às 18:00"
                  value={config.horarioFuncionamento}
                  onChange={(e) => setConfig((c) => ({ ...c, horarioFuncionamento: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'flex', alignItems: 'center', gap: 4, marginBottom: 4 }}>
                <MapPin size={12} /> Endereço completo (enviado aos pacientes na confirmação)
              </label>
              <input
                className="form-control"
                placeholder="Rua Pará, 127 - Centro"
                value={config.endereco}
                onChange={(e) => setConfig((c) => ({ ...c, endereco: e.target.value }))}
              />
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>Convênios aceitos</label>
              <input
                className="form-control"
                placeholder="Unimed, Bradesco Saúde, Cassi, Particular"
                value={config.convenios}
                onChange={(e) => setConfig((c) => ({ ...c, convenios: e.target.value }))}
              />
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>
                Telefones extras da recepção (separados por vírgula)
              </label>
              <input
                className="form-control"
                placeholder="46999998888, 46988887777"
                value={config.telefonesEquipe}
                onChange={(e) => setConfig((c) => ({ ...c, telefonesEquipe: e.target.value }))}
              />
            </div>

            <div>
              <label style={{ fontSize: 11.5, fontWeight: 700, color: '#6e6c66', display: 'block', marginBottom: 4 }}>
                Mensagem de boas-vindas do Théo (opcional)
              </label>
              <textarea
                className="form-control"
                rows={2}
                placeholder="Olá! Aqui é o Théo da clínica. Como podemos agendar ou ajudar você hoje?"
                value={config.mensagemBoasVindas}
                onChange={(e) => setConfig((c) => ({ ...c, mensagemBoasVindas: e.target.value }))}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 600 }}>
                {salvando ? 'Salvando...' : 'Salvar Configurações'}
              </button>
            </div>
          </form>
        </div>
      )}
        </>
      )}

      {mostrarCheckoutAssinatura && assinaturaClinica && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(20, 20, 19, 0.62)',
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <ClinicaAssinaturaCheckout
            assinatura={assinaturaClinica}
            modo="modal"
            onFecharModal={() => setMostrarCheckoutAssinatura(false)}
            onAtualizado={() => carregar()}
          />
        </div>
      )}

      <CompartilharResourceModal
        aberto={compModal.aberto}
        onFechar={() => setCompModal((p) => ({ ...p, aberto: false }))}
        tipo="orcamento_clinica"
        recursoId={compModal.recursoId}
        tituloInicial={compModal.titulo}
        valorTotal={compModal.valorTotal}
        alvoPadrao={compModal.alvoPadrao || 'cliente'}
        destinatarioNomeInicial={compModal.destNome}
        destinatarioTelefoneInicial={compModal.destTel}
        ocultarLinkPublico={compModal.recursoId === 'equipe-clinica'}
        onAtualizado={carregar}
      />
    </div>
  );
}
