'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  Edit3,
  ExternalLink,
  FileText,
  Filter,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  QrCode,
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
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import CompartilharResourceModal from './CompartilharResourceModal';
import { parseValorBR } from '../lib/valor-br';
import type {
  ConfigClinicaItem,
  ConsultaClinicaItem,
  EvolucaoClinicaItem,
  OrcamentoClinicaItem,
  PacienteClinicaItem,
  ResumoClinica,
  StatusConsultaClinica,
} from '../lib/financas-pessoais-clinica-utils';

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

function iniciaisPaciente(nome: string): string {
  const parts = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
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

export default function FinancasPessoaisClinicaTab() {
  const [subAba, setSubAba] = useState<'agenda' | 'pacientes' | 'orcamentos' | 'whatsapp'>('agenda');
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
  const [filtroAgenda, setFiltroAgenda] = useState<'hoje' | 'proximas' | 'pendencias' | 'todas'>('proximas');
  const [buscaAgenda, setBuscaAgenda] = useState('');
  const [buscaPaciente, setBuscaPaciente] = useState('');
  const [somenteAlergias, setSomenteAlergias] = useState(false);
  const [pacienteSelecionadoId, setPacienteSelecionadoId] = useState<string>('');

  // Form Nova Consulta
  const hojeIso = useMemo(() => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10), []);
  const [consPacId, setConsPacId] = useState('');
  const [consPacNome, setConsPacNome] = useState('');
  const [consPacTel, setConsPacTel] = useState('');
  const [consProfissional, setConsProfissional] = useState('');
  const [consProc, setConsProc] = useState('Consulta');
  const [consDataHora, setConsDataHora] = useState(`${hojeIso}T09:00`);
  const [consDuracao, setConsDuracao] = useState('40');
  const [consValor, setConsValor] = useState('');
  const [consConvenio, setConsConvenio] = useState('Particular');
  const [consObs, setConsObs] = useState('');
  const [consEnviarWpp, setConsEnviarWpp] = useState(true);

  // Form Novo Paciente
  const [pacNome, setPacNome] = useState('');
  const [pacTel, setPacTel] = useState('');
  const [pacConvenio, setPacConvenio] = useState('Particular');
  const [pacCpf, setPacCpf] = useState('');
  const [pacNasc, setPacNasc] = useState('');
  const [pacAlergias, setPacAlergias] = useState('');
  const [pacObs, setPacObs] = useState('');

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

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/financas-pessoais/clinica');
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao carregar dados da clínica.');
        return;
      }
      if (d.config) setConfig(d.config);
      if (d.resumo) setResumo(d.resumo);
      const pacs: PacienteClinicaItem[] = Array.isArray(d.pacientes) ? d.pacientes : [];
      const cons: ConsultaClinicaItem[] = Array.isArray(d.consultas) ? d.consultas : [];
      const orcs: OrcamentoClinicaItem[] = Array.isArray(d.orcamentos) ? d.orcamentos : [];
      setPacientes(pacs);
      setConsultas(cons);
      setOrcamentos(orcs);
      setEvolucoes(Array.isArray(d.evolucoes) ? d.evolucoes : []);
      if (pacs.length > 0) {
        setPacienteSelecionadoId((prev) => (prev && pacs.some((x) => x.id === prev) ? prev : pacs[0].id));
      }
      if (cons.length === 0) setMostrarFormConsulta(true);
      if (pacs.length === 0) setMostrarFormPaciente(true);
      if (orcs.length === 0) setMostrarFormOrcamento(true);
    } finally {
      setCarregando(false);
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

  useEffect(() => {
    if (subAba !== 'whatsapp') return;
    if (waStatus !== 'qrcode' && waStatus !== 'conectando') return;
    const t = setInterval(() => {
      consultarStatusWhatsAppClinica();
    }, 3500);
    return () => clearInterval(t);
  }, [subAba, waStatus, consultarStatusWhatsAppClinica]);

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
          profissional: consProfissional,
          procedimento: consProc,
          dataHoraIso: consDataHora,
          duracaoMin: Number(consDuracao || 40),
          valor: Math.max(0, parseValorBR(consValor) || 0),
          convenio: consConvenio,
          observacoes: consObs,
          enviarConfirmacaoWhatsapp: consEnviarWpp,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao agendar consulta.');
        return;
      }
      if (consEnviarWpp && d?.envioConfirmacao?.enviado) {
        toast.success(`Consulta agendada e confirmação enviada (${d.envioConfirmacao.via === 'clinica' ? 'WhatsApp da Clínica' : 'Sistema'})!`);
      } else if (consEnviarWpp && d?.envioConfirmacao?.linkWaMe) {
        setUltimoWaMePendente({ paciente: consPacNome, url: d.envioConfirmacao.linkWaMe });
        toast.warning('Consulta agendada, mas o WhatsApp está desconectado. Use o atalho abaixo para enviar via WhatsApp Web.');
      } else {
        toast.success('Consulta agendada com sucesso!');
      }
      setConsPacId('');
      setConsPacNome('');
      setConsPacTel('');
      setConsValor('');
      setConsObs('');
      setMostrarFormConsulta(false);
      carregar();
    } finally {
      setSalvando(false);
    }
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
      setOrcItens([{ procedimento: '', denteOuRegiao: '', quantidade: '1', valorUnitario: '' }]);
      setMostrarFormOrcamento(false);
      carregar();
    } finally {
      setSalvando(false);
    }
  };

  const excluirRegistro = async (entidade: 'paciente' | 'consulta' | 'orcamento' | 'evolucao', id: string) => {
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

  const consultasFiltradas = useMemo(() => {
    const q = buscaAgenda.trim().toLowerCase();
    return consultas.filter((c) => {
      if (filtroAgenda === 'hoje' && !c.dataHoraIso.startsWith(hojeIso)) return false;
      if (filtroAgenda === 'proximas' && (c.dataHoraIso.slice(0, 10) < hojeIso || c.status === 'cancelada')) return false;
      if (filtroAgenda === 'pendencias' && !['remarcar', 'solicitada', 'agendada'].includes(c.status)) return false;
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
  }, [consultas, filtroAgenda, hojeIso, buscaAgenda]);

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
      {/* Executive Obsidian Header — Private Banking & Clinical Concierge */}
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
        <div style={{ minWidth: 240, flex: '1 1 340px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span
              className="saas-icon-box obsidian"
              style={{ width: 38, height: 38, borderRadius: 11 }}
            >
              <Stethoscope size={19} />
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
            onClick={() => setSubAba('whatsapp')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 14px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: waStatus === 'conectado' ? 'rgba(21, 128, 61, 0.24)' : 'rgba(255, 255, 255, 0.07)',
              color: '#ffffff',
              border: waStatus === 'conectado' ? '1px solid rgba(74, 222, 128, 0.45)' : '1px solid rgba(255, 255, 255, 0.16)',
              transition: 'background 0.18s ease, border-color 0.18s ease',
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
                ? `WhatsApp Clínica${waPhone ? ` · +${waPhone}` : ' Ativo'}`
                : 'Conectar WhatsApp da Clínica'}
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
              padding: '9px 14px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              background: 'rgba(168, 137, 72, 0.16)',
              color: '#f5e6c4',
              border: '1px solid rgba(168, 137, 72, 0.4)',
            }}
          >
            <Share2 size={14} /> Equipe &amp; Recepção
          </button>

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
          <div
            className="saas-bento-kpi-val"
            style={{ color: '#ffffff', fontVariantNumeric: 'tabular-nums' }}
          >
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
            {resumo.faltasMes > 0 && <span className="saas-delta-pill down">{resumo.faltasMes} falta(s) no mês</span>}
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
            <span className="saas-bento-kpi-label">Pendências &amp; Retornos</span>
            <span className="saas-icon-box gold">
              <MessageSquare size={15} />
            </span>
          </div>
          <div className="saas-bento-kpi-val" style={{ color: resumo.solicitacoesPendentes > 0 ? '#b45309' : '#141413' }}>
            {resumo.solicitacoesPendentes}
          </div>
          <div style={{ fontSize: 12, color: '#6e6c66' }}>
            {resumo.solicitacoesPendentes > 0
              ? 'Solicitações aguardando confirmação · Ver fila'
              : 'Agenda sem pendências em aberto'}
          </div>
        </div>

        <div className="saas-bento-kpi-card">
          <div className="saas-bento-kpi-top">
            <span className="saas-bento-kpi-label">Pacientes Ativos</span>
            <span className="saas-icon-box green">
              <Users size={15} />
            </span>
          </div>
          <div className="saas-bento-kpi-val">{resumo.pacientesAtivos}</div>
          <div style={{ fontSize: 12, color: '#6e6c66', fontVariantNumeric: 'tabular-nums' }}>
            {alergiasPorPacienteId.size > 0
              ? `${alergiasPorPacienteId.size} com alerta clínico registrado`
              : `${resumo.totalPacientes} cadastrado(s) na base`}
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
          { id: 'orcamentos', label: 'Planos & Orçamentos', icon: FileText, badge: orcamentos.length > 0 ? String(orcamentos.length) : '' },
          { id: 'whatsapp', label: 'WhatsApp da Clínica & Regras', icon: Smartphone, badge: waStatus === 'conectado' ? 'ON' : '' },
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
                padding: '8px 14px',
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
          {/* Barra Superior da Agenda */}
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
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {[
                { id: 'hoje', label: 'Hoje' },
                { id: 'proximas', label: 'Próximas' },
                { id: 'pendencias', label: `Pendências${resumo.solicitacoesPendentes > 0 ? ` (${resumo.solicitacoesPendentes})` : ''}` },
                { id: 'todas', label: 'Histórico completo' },
              ].map((f) => {
                const ativo = filtroAgenda === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroAgenda(f.id as any)}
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
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', flex: '1 1 280px', justifyContent: 'flex-end' }}>
              <div style={{ position: 'relative', flex: '1 1 190px', maxWidth: 270 }}>
                <Search size={14} color="#6e6c66" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                <input
                  className="form-control"
                  style={{ paddingLeft: 32 }}
                  placeholder="Filtrar paciente ou procedimento..."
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
                WhatsApp da clínica offline — envie a confirmação para <strong>{ultimoWaMePendente.paciente}</strong> pelo aplicativo:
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

          {/* Formulário Colapsável de Nova Consulta */}
          {mostrarFormConsulta && (
            <form onSubmit={criarConsulta} style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Plus size={16} color="#600000" /> Agendar Consulta ou Retorno
              </div>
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
                  placeholder="Profissional (ex: Dr. Marcos)"
                  value={consProfissional}
                  onChange={(e) => setConsProfissional(e.target.value)}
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
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 12 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: '#4a4945', cursor: 'pointer' }}>
                  <input type="checkbox" checked={consEnviarWpp} onChange={(e) => setConsEnviarWpp(e.target.checked)} />
                  Enviar confirmação imediata pelo WhatsApp da clínica
                </label>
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

          {/* Lista Cronológica Agrupada por Dia */}
          {consultasAgrupadas.length === 0 ? (
            <div style={{ background: '#fff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 32, textAlign: 'center' }}>
              <Calendar size={26} color="#a88948" style={{ margin: '0 auto 8px' }} />
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413' }}>Nenhuma consulta neste filtro</div>
              <p style={{ margin: '6px auto 0', maxWidth: 480, fontSize: 13, color: '#6e6c66', lineHeight: 1.5 }}>
                Agende pelo botão <strong>Nova Consulta</strong> acima ou envie no WhatsApp do Léo:{' '}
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
                                {c.profissional ? ` · ${c.profissional}` : ''}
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
                                    title="Enviar lembrete no WhatsApp do paciente"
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
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <UserPlus size={16} color="#600000" /> Cadastrar Paciente
              </div>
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

          {/* Master-Detail: Lista de Pacientes + Prontuário Executivo */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', gap: 14, alignItems: 'start' }}>
            {/* Coluna Esquerda: Diretório */}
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
                            {iniciaisPaciente(p.nome)}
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
                            aria-label="Editar paciente"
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
                            aria-label="Excluir paciente"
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

            {/* Coluna Direita: Ficha & Prontuário */}
            <div style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18 }}>
              {!pacienteSelecionado ? (
                <div style={{ padding: 32, textAlign: 'center', color: '#6e6c66', fontSize: 13 }}>
                  Selecione um paciente no diretório para visualizar consultas, histórico e registrar evoluções.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Cabeçalho da Ficha do Paciente */}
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
                      {pacienteSelecionado.observacoesClinicas && (
                        <div style={{ marginTop: 6, fontSize: 12, color: '#4a4945' }}>{pacienteSelecionado.observacoesClinicas}</div>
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
                        <Edit3 size={13} /> Editar Ficha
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
                        <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600 }}>Salvar Alterações</button>
                      </div>
                    </form>
                  )}

                  {/* Nova Evolução */}
                  <form onSubmit={criarEvolucao} style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#f9f8f6', padding: 12, borderRadius: 12, border: '1px solid #e2dfd7' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#141413', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ClipboardList size={14} color="#600000" /> Registrar Nova Evolução Clínica
                    </div>
                    <input
                      className="form-control"
                      placeholder="Profissional responsável"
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

                  {/* Timeline de Evoluções + Consultas do Paciente */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                    {evolucoesDoSelecionado.length === 0 && consultasDoSelecionado.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: '#6e6c66', padding: '8px 0' }}>
                        Nenhuma evolução ou consulta registrada ainda para este paciente.
                      </div>
                    ) : (
                      <>
                        {evolucoesDoSelecionado.map((ev) => (
                          <div key={ev.id} style={{ border: '1px solid #e2dfd7', borderRadius: 10, padding: 12, background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#6e6c66', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                              <span>{ev.data.split('-').reverse().join('/')} {ev.profissional ? `· ${ev.profissional}` : ''}</span>
                              <button type="button" onClick={() => excluirRegistro('evolucao', ev.id)} style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer', fontSize: 11.5 }}>
                                Excluir
                              </button>
                            </div>
                            <div style={{ fontSize: 13, color: '#141413', marginTop: 4, lineHeight: 1.5 }}>{ev.queixaConduta}</div>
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

      {/* SUB-ABA 3: PLANOS & ORÇAMENTOS DE TRATAMENTO */}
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
                Envie links seguros sem login para aprovação do paciente pelo WhatsApp.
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
              <div style={{ fontSize: 15, fontWeight: 700, color: '#141413', marginBottom: 12 }}>
                Montar Plano de Tratamento
              </div>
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
                <input className="form-control" placeholder="Profissional" value={orcProfissional} onChange={(e) => setOrcProfissional(e.target.value)} />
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
                        onClick={() => excluirRegistro('orcamento', o.id)}
                        className="btn btn-secondary"
                        style={{ color: '#b91c1c', marginLeft: 'auto' }}
                        title="Excluir orçamento"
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

      {/* SUB-ABA 4: WHATSAPP DA CLÍNICA & REGRAS */}
      {!carregando && subAba === 'whatsapp' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', gap: 14, alignItems: 'start' }}>
          {/* Pareamento QR Code Próprio da Clínica */}
          <div style={{ background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#141413', display: 'flex', alignItems: 'center', gap: 8 }}>
                <QrCode size={18} color="#600000" /> WhatsApp Próprio da Clínica
              </div>
              <p style={{ fontSize: 13, color: '#6e6c66', margin: '4px 0 0', lineHeight: 1.5 }}>
                Conecte o aparelho exclusivo da recepção. Os lembretes saem pelo número da própria clínica e pacientes confirmam ou tiram dúvidas sem nunca acessar dados de terceiros.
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
              <span
                className={`saas-delta-pill ${waStatus === 'conectado' ? 'up' : 'neutral'}`}
              >
                {waStatus === 'conectado' ? 'Online' : waStatus === 'qrcode' ? 'Aguardando scan' : 'Offline'}
              </span>
            </div>

            {waQr && waStatus !== 'conectado' && (
              <div style={{ textAlign: 'center', padding: 16, background: '#ffffff', border: '1px solid #e2dfd7', borderRadius: 12 }}>
                <img src={waQr} alt="QR Code do WhatsApp da Clínica" style={{ width: 220, height: 220, margin: '0 auto', display: 'block' }} />
                <div style={{ fontSize: 12, color: '#6e6c66', marginTop: 8 }}>
                  No WhatsApp da clínica: Aparelhos Conectados → Conectar aparelho → Ler este QR Code.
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
                {waCarregando ? 'Processando...' : waStatus === 'conectado' ? 'Trocar Aparelho / Reconectar' : 'Gerar QR Code da Clínica'}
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

            {/* Guia rápido de atendimento automático */}
            <div style={{ padding: 12, borderRadius: 12, background: '#faf9f6', border: '1px solid #efede8' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#141413', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={14} color="#a88948" /> Automação Ativa no Número da Clínica
              </div>
              <div style={{ fontSize: 12, color: '#4a4945', lineHeight: 1.55 }}>
                • <strong>Pacientes:</strong> entendem <em>CONFIRMO</em>, <em>REMARCAR</em>, <em>CANCELAR</em>, <em>MINHA CONSULTA</em>, <em>QUERO AGENDAR</em> e dúvidas de horário/endereço/convênios.<br />
                • <strong>Médicos &amp; Recepção:</strong> podem enviar <em>&quot;agendar consulta Maria 46999998888 amanhã 14:30&quot;</em>, <em>&quot;consultas de hoje&quot;</em> ou <em>&quot;resumo da clínica&quot;</em>.
              </div>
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
                  placeholder="Odontologia, Pediatria, Fisioterapia..."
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
                Telefones autorizados da equipe/médicos (separados por vírgula)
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
                Mensagem de boas-vindas automática (opcional)
              </label>
              <textarea
                className="form-control"
                rows={2}
                placeholder="Olá! Bem-vindo à clínica. Como podemos agendar ou ajudar você hoje?"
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
