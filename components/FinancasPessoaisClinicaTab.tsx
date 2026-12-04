'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  DollarSign,
  Edit3,
  ExternalLink,
  FileText,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  Share2,
  Smartphone,
  Stethoscope,
  Trash2,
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

const STATUS_CONSULTA_META: Record<
  StatusConsultaClinica,
  { label: string; bg: string; color: string; border: string }
> = {
  agendada: { label: 'Agendada', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  confirmada: { label: 'Confirmada', bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' },
  solicitada: { label: 'Solicitada (WhatsApp)', bg: '#fefce8', color: '#a16207', border: '#fde68a' },
  em_atendimento: { label: 'Em atendimento', bg: '#fefce8', color: '#a16207', border: '#fde68a' },
  realizada: { label: 'Realizada', bg: '#f3f4f6', color: '#374151', border: '#d1d5db' },
  remarcar: { label: 'Remarcação solicitada', bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' },
  cancelada: { label: 'Cancelada', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  faltou: { label: 'Faltou', bg: '#fdf2f8', color: '#9d174d', border: '#fbcfe8' },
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

  // Filtros
  const [filtroAgenda, setFiltroAgenda] = useState<'hoje' | 'proximas' | 'pendencias' | 'todas'>('proximas');
  const [buscaPaciente, setBuscaPaciente] = useState('');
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
      setPacientes(Array.isArray(d.pacientes) ? d.pacientes : []);
      setConsultas(Array.isArray(d.consultas) ? d.consultas : []);
      setOrcamentos(Array.isArray(d.orcamentos) ? d.orcamentos : []);
      setEvolucoes(Array.isArray(d.evolucoes) ? d.evolucoes : []);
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
        toast.warning('Consulta agendada, mas o WhatsApp está desconectado. Use o botão "Enviar pelo WhatsApp (wa.me)" abaixo.');
      } else {
        toast.success('Consulta agendada com sucesso!');
      }
      setConsPacId('');
      setConsPacNome('');
      setConsPacTel('');
      setConsValor('');
      setConsObs('');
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
    toast.success(`Orçamento marcado como ${status}.`);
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
      toast.info('WhatsApp offline no servidor — clique no botão "Enviar no WhatsApp (wa.me)" gerado acima.');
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
      toast.success('Plano de tratamento / orçamento salvo!');
      setOrcTitulo('');
      setOrcDesconto('');
      setOrcObs('');
      setOrcItens([{ procedimento: '', denteOuRegiao: '', quantidade: '1', valorUnitario: '' }]);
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

  const totalOrcamentoPreview = useMemo(() => {
    const bruto = orcItens.reduce((acc, i) => {
      if (!i.procedimento.trim()) return acc;
      const qtd = Math.max(1, Number(i.quantidade || 1) || 1);
      const vUnit = Math.max(0, parseValorBR(i.valorUnitario) || 0);
      return acc + qtd * vUnit;
    }, 0);
    const desc = Math.max(0, parseValorBR(orcDesconto) || 0);
    return Math.max(0, Math.round((bruto - desc) * 100) / 100);
  }, [orcItens, orcDesconto]);

  const consultasFiltradas = useMemo(() => {
    return consultas.filter((c) => {
      if (filtroAgenda === 'hoje') return c.dataHoraIso.startsWith(hojeIso);
      if (filtroAgenda === 'proximas') return c.dataHoraIso.slice(0, 10) >= hojeIso && c.status !== 'cancelada';
      if (filtroAgenda === 'pendencias') return c.status === 'remarcar' || c.status === 'solicitada' || c.status === 'agendada';
      return true;
    });
  }, [consultas, filtroAgenda, hojeIso]);

  const pacientesFiltrados = useMemo(() => {
    const q = buscaPaciente.trim().toLowerCase();
    if (!q) return pacientes;
    return pacientes.filter(
      (p) =>
        p.nome.toLowerCase().includes(q) ||
        p.telefone.includes(q) ||
        p.convenio.toLowerCase().includes(q)
    );
  }, [pacientes, buscaPaciente]);

  const pacienteSelecionado = useMemo(
    () => pacientes.find((p) => p.id === pacienteSelecionadoId) || null,
    [pacientes, pacienteSelecionadoId]
  );

  const evolucoesDoSelecionado = useMemo(
    () => evolucoes.filter((e) => e.pacienteId === pacienteSelecionadoId),
    [evolucoes, pacienteSelecionadoId]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header Clínico */}
      <div
        style={{
          background: 'linear-gradient(135deg, #1b1918 0%, #3a1212 100%)',
          color: '#f6f5f2',
          borderRadius: 16,
          padding: '18px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#e5d4a8', fontWeight: 700 }}>
            <Stethoscope size={14} /> Privilege Léo · Módulo Clínicas &amp; Pacientes
          </div>
          <h2 style={{ margin: '4px 0 2px', fontSize: 20, fontWeight: 800, color: '#fff' }}>
            {config.nomeClinica || 'Minha Clínica'}
          </h2>
          <p style={{ margin: 0, fontSize: 12.5, color: '#d6d2c8' }}>
            Agenda médica, prontuário, planos de tratamento e WhatsApp próprio da clínica com confirmação automática.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setSubAba('whatsapp')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              background: waStatus === 'conectado' ? '#14532d' : 'rgba(255,255,255,0.1)',
              color: '#fff',
              border: waStatus === 'conectado' ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.2)',
            }}
          >
            {waStatus === 'conectado' ? <Wifi size={14} /> : <WifiOff size={14} />}
            {waStatus === 'conectado'
              ? `WhatsApp Clínica Ativo${waPhone ? ` (${waPhone})` : ''}`
              : 'Vincular WhatsApp da Clínica'}
          </button>

          <button
            type="button"
            onClick={() =>
              setCompModal({
                aberto: true,
                recursoId: 'equipe-clinica',
                titulo: `Equipe da Clínica ${config.nomeClinica}`,
                alvoPadrao: 'equipe',
              })
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              background: 'rgba(168, 137, 72, 0.22)',
              color: '#f5e6c4',
              border: '1px solid rgba(168, 137, 72, 0.5)',
            }}
          >
            <Share2 size={14} /> Convidar Recepção / Médico
          </button>

          <button
            type="button"
            onClick={carregar}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'rgba(255,255,255,0.1)',
              color: '#fff',
              border: '1px solid rgba(255,255,255,0.2)',
              cursor: 'pointer',
            }}
            title="Atualizar"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 10 }}>
        <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 11.5, color: '#6e6c66', fontWeight: 700 }}>Pacientes Ativos</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#141413', marginTop: 4 }}>{resumo.pacientesAtivos}</div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 11.5, color: '#6e6c66', fontWeight: 700 }}>Consultas Hoje</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#141413', marginTop: 4 }}>
            {resumo.consultasHojeTotal}{' '}
            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#15803d' }}>
              ({resumo.confirmadasHoje} conf.)
            </span>
          </div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 11.5, color: '#6e6c66', fontWeight: 700 }}>Pendências / Remarcações</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: resumo.solicitacoesPendentes > 0 ? '#c2410c' : '#141413', marginTop: 4 }}>
            {resumo.solicitacoesPendentes}
          </div>
        </div>
        <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 11.5, color: '#6e6c66', fontWeight: 700 }}>Recebido no Mês</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#15803d', marginTop: 4 }}>
            {fmtBRL(resumo.faturamentoRealizadoMes)}
          </div>
          <div style={{ fontSize: 11, color: '#6e6c66' }}>Previsto: {fmtBRL(resumo.faturamentoPrevistoMes)}</div>
        </div>
      </div>

      {/* Sub-abas */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {[
          { id: 'agenda', label: 'Agenda & Consultas', icon: Calendar },
          { id: 'pacientes', label: 'Pacientes & Prontuário', icon: Users },
          { id: 'orcamentos', label: 'Orçamentos de Tratamento', icon: FileText },
          { id: 'whatsapp', label: 'WhatsApp da Clínica & Config', icon: Smartphone },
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
                gap: 6,
                padding: '9px 14px',
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                border: ativo ? '1px solid #600000' : '1px solid #e6e4de',
                background: ativo ? '#600000' : '#fff',
                color: ativo ? '#fff' : '#3a3935',
              }}
            >
              <Icon size={15} /> {tab.label}
            </button>
          );
        })}
      </div>

      {carregando ? (
        <div style={{ background: '#fff', borderRadius: 14, padding: 24, textAlign: 'center', color: '#6e6c66', border: '1px solid #e6e4de' }}>
          Carregando painel da clínica...
        </div>
      ) : null}

      {/* SUB-ABA 1: AGENDA & CONSULTAS */}
      {!carregando && subAba === 'agenda' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={criarConsulta} style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#141413', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Plus size={16} color="#600000" /> Agendar Nova Consulta / Retorno
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 8 }}>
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
                placeholder="Procedimento (ex: Consulta / Retorno)"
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
                placeholder="Valor (R$)"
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
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 10 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#3a3935', cursor: 'pointer' }}>
                <input type="checkbox" checked={consEnviarWpp} onChange={(e) => setConsEnviarWpp(e.target.checked)} />
                Enviar pedido de confirmação imediato no WhatsApp do paciente
              </label>
              <button
                type="submit"
                disabled={salvando}
                className="btn"
                style={{ background: '#600000', color: '#fff', borderRadius: 10, fontWeight: 700, border: 'none' }}
              >
                {salvando ? 'Salvando...' : 'Agendar Consulta'}
              </button>
            </div>
            {ultimoWaMePendente && (
              <div
                style={{
                  marginTop: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#fff7ed',
                  border: '1px solid #fed7aa',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: 12.5,
                  color: '#9a3412',
                }}
              >
                <span>
                  WhatsApp da clínica offline — envie o lembrete para <strong>{ultimoWaMePendente.paciente}</strong> em 1 clique:
                </span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <a
                    href={ultimoWaMePendente.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn"
                    style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, padding: '5px 10px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    <ExternalLink size={12} /> Abrir WhatsApp Web / App
                  </a>
                  <button type="button" onClick={() => setUltimoWaMePendente(null)} style={{ background: 'none', border: 'none', color: '#9a3412', cursor: 'pointer' }}>
                    <X size={14} />
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Lista de Consultas */}
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#141413' }}>Consultas ({consultasFiltradas.length})</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[
                  { id: 'hoje', label: 'Hoje' },
                  { id: 'proximas', label: 'Próximas' },
                  { id: 'pendencias', label: 'Pendências / Remarcações' },
                  { id: 'todas', label: 'Todas' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroAgenda(f.id as any)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: filtroAgenda === f.id ? '1px solid #600000' : '1px solid #e6e4de',
                      background: filtroAgenda === f.id ? '#fdf4f4' : '#f9f8f6',
                      color: filtroAgenda === f.id ? '#600000' : '#4a4945',
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {consultasFiltradas.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#6e6c66', fontSize: 13 }}>
                Nenhuma consulta neste filtro. Você também pode mandar no WhatsApp do Léo: <em>&quot;agendar consulta Maria 46999998888 amanha 14:30&quot;</em>.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {consultasFiltradas.map((c) => {
                  const meta = STATUS_CONSULTA_META[c.status] || STATUS_CONSULTA_META.agendada;
                  return (
                    <div
                      key={c.id}
                      style={{
                        border: '1px solid #e6e4de',
                        borderRadius: 12,
                        padding: 12,
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        background: '#fcfbf9',
                      }}
                    >
                      <div style={{ minWidth: 220, flex: '1 1 260px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 13.5, fontWeight: 800, color: '#141413' }}>
                            {c.dataHoraIso.replace('T', ' às ')}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: meta.bg,
                              color: meta.color,
                              border: `1px solid ${meta.border}`,
                            }}
                          >
                            {meta.label}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: c.pagamentoStatus === 'pago' ? '#dcfce7' : '#f3f4f6',
                              color: c.pagamentoStatus === 'pago' ? '#166534' : '#4b5563',
                            }}
                          >
                            {c.pagamentoStatus === 'pago' ? 'Pago' : c.convenio || 'Pendente'}
                          </span>
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#1f2937', marginTop: 4 }}>
                          {c.pacienteNome} {c.pacienteTelefone ? `· ${c.pacienteTelefone}` : ''}
                        </div>
                        <div style={{ fontSize: 12, color: '#6e6c66', marginTop: 2 }}>
                          {c.procedimento}
                          {c.profissional ? ` · ${c.profissional}` : ''}
                          {c.valor > 0 ? ` · ${fmtBRL(c.valor)}` : ''}
                          {c.observacoes ? ` · Obs: ${c.observacoes}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        {remarcandoId === c.id ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                            <input
                              type="datetime-local"
                              className="form-control"
                              style={{ maxWidth: 185, fontSize: 12 }}
                              value={remarcandoDataHora}
                              onChange={(e) => setRemarcandoDataHora(e.target.value)}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                atualizarConsulta(c.id, {
                                  dataHoraIso: remarcandoDataHora,
                                  status: 'agendada',
                                })
                              }
                              className="btn"
                              style={{ background: '#600000', color: '#fff', border: 'none', fontSize: 11.5, padding: '5px 9px', borderRadius: 8 }}
                            >
                              Salvar Data
                            </button>
                            <button
                              type="button"
                              onClick={() => setRemarcandoId('')}
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '5px 8px' }}
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <>
                            {c.status !== 'confirmada' && c.status !== 'realizada' && c.status !== 'cancelada' && (
                              <button
                                type="button"
                                onClick={() => atualizarConsulta(c.id, { status: 'confirmada' })}
                                className="btn btn-secondary"
                                style={{ fontSize: 11.5, padding: '5px 9px' }}
                              >
                                <CheckCircle2 size={13} /> Confirmar
                              </button>
                            )}
                            {c.status !== 'realizada' && c.status !== 'cancelada' && (
                              <button
                                type="button"
                                onClick={() => atualizarConsulta(c.id, { status: 'realizada', pagamentoStatus: c.valor > 0 ? 'pago' : c.pagamentoStatus })}
                                className="btn btn-secondary"
                                style={{ fontSize: 11.5, padding: '5px 9px' }}
                              >
                                <Clock size={13} /> Concluir &amp; Baixar
                              </button>
                            )}
                            {c.valor > 0 && c.status !== 'cancelada' && (
                              <button
                                type="button"
                                onClick={() =>
                                  atualizarConsulta(c.id, {
                                    pagamentoStatus: c.pagamentoStatus === 'pago' ? 'pendente' : 'pago',
                                  })
                                }
                                className="btn btn-secondary"
                                style={{ fontSize: 11.5, padding: '5px 9px', color: c.pagamentoStatus === 'pago' ? '#15803d' : '#b45309' }}
                              >
                                <DollarSign size={13} /> {c.pagamentoStatus === 'pago' ? 'Pago ✓' : 'Marcar Pago'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRemarcandoId(c.id);
                                setRemarcandoDataHora(c.dataHoraIso.slice(0, 16));
                              }}
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '5px 9px' }}
                            >
                              <Calendar size={13} /> Remarcar
                            </button>
                            {c.pacienteTelefone && (
                              <button
                                type="button"
                                onClick={() => enviarConfirmacaoConsulta(c.id, c.pacienteNome)}
                                className="btn btn-secondary"
                                style={{ fontSize: 11.5, padding: '5px 9px', color: '#15803d' }}
                              >
                                <Send size={13} /> Lembrete WhatsApp
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => excluirRegistro('consulta', c.id)}
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '5px 8px', color: '#b91c1c' }}
                              title="Excluir consulta"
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
            )}
          </div>
        </div>
      )}

      {/* SUB-ABA 2: PACIENTES & PRONTUÁRIO */}
      {!carregando && subAba === 'pacientes' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={criarPaciente} style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#141413', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <UserPlus size={16} color="#600000" /> Cadastrar Novo Paciente
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 8 }}>
              <input className="form-control" required placeholder="Nome completo *" value={pacNome} onChange={(e) => setPacNome(e.target.value)} />
              <input className="form-control" placeholder="WhatsApp com DDD" value={pacTel} onChange={(e) => setPacTel(e.target.value)} />
              <input className="form-control" placeholder="Convênio / Particular" value={pacConvenio} onChange={(e) => setPacConvenio(e.target.value)} />
              <input className="form-control" placeholder="CPF (opcional)" value={pacCpf} onChange={(e) => setPacCpf(e.target.value)} />
              <input className="form-control" type="date" placeholder="Nascimento" value={pacNasc} onChange={(e) => setPacNasc(e.target.value)} />
              <input className="form-control" placeholder="Alergias / Alertas médicos" value={pacAlergias} onChange={(e) => setPacAlergias(e.target.value)} />
              <input className="form-control" placeholder="Observações clínicas gerais" value={pacObs} onChange={(e) => setPacObs(e.target.value)} />
            </div>
            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}>
                {salvando ? 'Salvando...' : 'Cadastrar Paciente'}
              </button>
            </div>
          </form>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
            {/* Lista de Pacientes */}
            <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 800 }}>Pacientes ({pacientesFiltrados.length})</div>
                <input
                  className="form-control"
                  style={{ maxWidth: 200 }}
                  placeholder="Buscar paciente..."
                  value={buscaPaciente}
                  onChange={(e) => setBuscaPaciente(e.target.value)}
                />
              </div>

              {pacientesFiltrados.length === 0 ? (
                <div style={{ padding: 18, textAlign: 'center', color: '#6e6c66', fontSize: 13 }}>Nenhum paciente encontrado.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 420, overflowY: 'auto' }}>
                  {pacientesFiltrados.map((p) => {
                    const ativo = pacienteSelecionadoId === p.id;
                    return (
                      <div
                        key={p.id}
                        onClick={() => setPacienteSelecionadoId(p.id)}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          border: ativo ? '1.5px solid #600000' : '1px solid #e6e4de',
                          background: ativo ? '#fdf4f4' : '#fcfbf9',
                          cursor: 'pointer',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 800, color: '#141413' }}>{p.nome}</div>
                          <div style={{ fontSize: 12, color: '#6e6c66' }}>
                            {p.telefone || 'Sem WhatsApp'} · {p.convenio || 'Particular'}
                          </div>
                          {p.alergias && (
                            <div style={{ fontSize: 11.5, color: '#b91c1c', fontWeight: 700, marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
                              <AlertCircle size={12} /> Alergia: {p.alergias}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 4 }}>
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

            {/* Prontuário / Evolução */}
            <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#141413', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ClipboardList size={16} color="#600000" />
                {pacienteSelecionado ? `Prontuário & Evolução — ${pacienteSelecionado.nome}` : 'Prontuário & Evolução Clínica'}
              </div>

              {!pacienteSelecionado ? (
                <div style={{ padding: 24, textAlign: 'center', color: '#6e6c66', fontSize: 13 }}>
                  Clique em um paciente ao lado para registrar evoluções, condutas, receitas e datas de retorno.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {editandoPacId === pacienteSelecionado.id && (
                    <form onSubmit={salvarEdicaoPaciente} style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#fdf4f4', padding: 12, borderRadius: 12, border: '1px solid #fecaca' }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: '#600000' }}>Editar Cadastro do Paciente</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 160px), 1fr))', gap: 6 }}>
                        <input className="form-control" required placeholder="Nome *" value={editPacForm.nome} onChange={(e) => setEditPacForm((f) => ({ ...f, nome: e.target.value }))} />
                        <input className="form-control" placeholder="WhatsApp c/ DDD" value={editPacForm.telefone} onChange={(e) => setEditPacForm((f) => ({ ...f, telefone: e.target.value }))} />
                        <input className="form-control" placeholder="Convênio" value={editPacForm.convenio} onChange={(e) => setEditPacForm((f) => ({ ...f, convenio: e.target.value }))} />
                        <input className="form-control" placeholder="Alergias" value={editPacForm.alergias} onChange={(e) => setEditPacForm((f) => ({ ...f, alergias: e.target.value }))} />
                      </div>
                      <input className="form-control" placeholder="Observações clínicas" value={editPacForm.observacoesClinicas} onChange={(e) => setEditPacForm((f) => ({ ...f, observacoesClinicas: e.target.value }))} />
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                        <button type="button" onClick={() => setEditandoPacId('')} className="btn btn-secondary">Cancelar</button>
                        <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>Salvar Alterações</button>
                      </div>
                    </form>
                  )}
                  <form onSubmit={criarEvolucao} style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#f9f8f6', padding: 12, borderRadius: 12, border: '1px solid #e6e4de' }}>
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
                      placeholder="Queixa principal, anamnese e conduta clínica *"
                      value={evConduta}
                      onChange={(e) => setEvConduta(e.target.value)}
                    />
                    <input
                      className="form-control"
                      placeholder="Prescrição / orientações ao paciente"
                      value={evReceita}
                      onChange={(e) => setEvReceita(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <label style={{ fontSize: 12, color: '#6e6c66', fontWeight: 700 }}>Próximo retorno:</label>
                      <input className="form-control" style={{ maxWidth: 160 }} type="date" value={evRetorno} onChange={(e) => setEvRetorno(e.target.value)} />
                      <button type="submit" disabled={salvando} className="btn" style={{ marginLeft: 'auto', background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}>
                        Registrar Evolução
                      </button>
                    </div>
                  </form>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                    {evolucoesDoSelecionado.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: '#6e6c66' }}>Nenhuma evolução registrada ainda para este paciente.</div>
                    ) : (
                      evolucoesDoSelecionado.map((ev) => (
                        <div key={ev.id} style={{ border: '1px solid #e6e4de', borderRadius: 10, padding: 10 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#6e6c66', fontWeight: 700 }}>
                            <span>{ev.data} {ev.profissional ? `· ${ev.profissional}` : ''}</span>
                            <button type="button" onClick={() => excluirRegistro('evolucao', ev.id)} style={{ background: 'none', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                              Excluir
                            </button>
                          </div>
                          <div style={{ fontSize: 13, color: '#141413', marginTop: 4 }}>{ev.queixaConduta}</div>
                          {ev.receitaOuOrientacao && (
                            <div style={{ fontSize: 12, color: '#374151', marginTop: 4 }}>
                              <strong>Orientação:</strong> {ev.receitaOuOrientacao}
                            </div>
                          )}
                          {ev.proximoRetorno && (
                            <div style={{ fontSize: 11.5, color: '#600000', fontWeight: 700, marginTop: 4 }}>
                              Retorno previsto: {ev.proximoRetorno}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 3: ORÇAMENTOS DE TRATAMENTO */}
      {!carregando && subAba === 'orcamentos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={criarOrcamento} style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: '#141413', marginBottom: 10 }}>
              Novo Orçamento / Plano de Tratamento Compartilhável
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 8, marginBottom: 10 }}>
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
              <input className="form-control" placeholder="Desconto (R$)" value={orcDesconto} onChange={(e) => setOrcDesconto(e.target.value)} />
              <input className="form-control" placeholder="Condições / Observações" value={orcObs} onChange={(e) => setOrcObs(e.target.value)} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {orcItens.map((it, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 140px), 1fr))', gap: 6, alignItems: 'center' }}>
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
                    placeholder="Dente / Região / Obs"
                    value={it.denteOuRegiao}
                    onChange={(e) =>
                      setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, denteOuRegiao: e.target.value } : x)))
                    }
                  />
                  <input
                    className="form-control"
                    type="number"
                    min={1}
                    placeholder="Sessões/Qtd"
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() =>
                    setOrcItens((prev) => [...prev, { procedimento: '', denteOuRegiao: '', quantidade: '1', valorUnitario: '' }])
                  }
                  className="btn btn-secondary"
                >
                  + Adicionar Procedimento
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: '#600000' }}>
                    Total do Plano: {fmtBRL(totalOrcamentoPreview)}
                  </span>
                  <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}>
                    Salvar Orçamento
                  </button>
                </div>
              </div>
            </div>
          </form>

          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Orçamentos Salvos ({orcamentos.length})</div>
            {orcamentos.length === 0 ? (
              <div style={{ fontSize: 13, color: '#6e6c66' }}>Nenhum plano de tratamento criado ainda.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {orcamentos.map((o) => (
                  <div
                    key={o.id}
                    style={{
                      border: '1px solid #e6e4de',
                      borderRadius: 12,
                      padding: 12,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: '#141413' }}>
                        {o.titulo} · <span style={{ color: '#600000' }}>{fmtBRL(o.valorTotal)}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#6e6c66' }}>
                        {o.pacienteNome || 'Paciente'} · {o.itens.length} procedimento(s) · Status: <strong>{o.status}</strong>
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
                        className="btn btn-secondary"
                        style={{ fontSize: 12, fontWeight: 700 }}
                      >
                        <Share2 size={13} /> Enviar Link / Aprovação Online
                      </button>
                      <button
                        type="button"
                        onClick={() => excluirRegistro('orcamento', o.id)}
                        className="btn btn-secondary"
                        style={{ color: '#b91c1c' }}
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
      )}

      {/* SUB-ABA 4: WHATSAPP DA CLÍNICA & CONFIG */}
      {!carregando && subAba === 'whatsapp' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))', gap: 14 }}>
          {/* Pareamento QR Code Próprio da Clínica */}
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#141413', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
              <QrCode size={18} color="#600000" /> Vincular WhatsApp Próprio da Clínica
            </div>
            <p style={{ fontSize: 12.5, color: '#6e6c66', marginTop: 0 }}>
              Conecte o WhatsApp exclusivo da clínica para que o Léo envie lembretes pelo número da própria clínica e atenda os pacientes automaticamente (`CONFIRMO`, `REMARCAR`, `CANCELAR`, `MINHA CONSULTA`, `QUERO AGENDAR`, horários e endereço).
            </p>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: waStatus === 'conectado' ? '#f0fdf4' : '#f9f8f6',
                border: waStatus === 'conectado' ? '1px solid #bbf7d0' : '1px solid #e6e4de',
                marginBottom: 12,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 800, color: waStatus === 'conectado' ? '#166534' : '#141413' }}>
                Status: {waStatus === 'conectado' ? 'Conectado ✅' : waStatus === 'qrcode' ? 'Aguardando leitura do QR Code' : waStatus === 'conectando' ? 'Conectando sessão...' : 'Desconectado'}
              </div>
              {waPhone && <div style={{ fontSize: 12.5, color: '#15803d', marginTop: 4 }}>Número vinculado: +{waPhone} {waProfile ? `(${waProfile})` : ''}</div>}
            </div>

            {waQr && waStatus !== 'conectado' && (
              <div style={{ textAlign: 'center', padding: 12, background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, marginBottom: 12 }}>
                <img src={waQr} alt="QR Code do WhatsApp da Clínica" style={{ width: 220, height: 220, margin: '0 auto', display: 'block' }} />
                <div style={{ fontSize: 11.5, color: '#6e6c66', marginTop: 6 }}>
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
                style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}
              >
                {waCarregando ? 'Processando...' : waStatus === 'conectado' ? 'Reconectar / Trocar Aparelho' : 'Gerar QR Code da Clínica'}
              </button>
              {waStatus === 'conectado' && (
                <button type="button" disabled={waCarregando} onClick={desconectarWaClinica} className="btn btn-secondary" style={{ color: '#b91c1c' }}>
                  Desconectar WhatsApp
                </button>
              )}
              <button type="button" onClick={consultarStatusWhatsAppClinica} className="btn btn-secondary">
                <RefreshCw size={13} /> Atualizar Status
              </button>
            </div>
          </div>

          {/* Configurações Gerais da Clínica */}
          <form onSubmit={salvarConfigClinica} style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#141413', marginBottom: 4 }}>
              Dados &amp; Regras de Atendimento da Clínica
            </div>
            <input
              className="form-control"
              required
              placeholder="Nome da clínica *"
              value={config.nomeClinica}
              onChange={(e) => setConfig((c) => ({ ...c, nomeClinica: e.target.value }))}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 8 }}>
              <input
                className="form-control"
                placeholder="Especialidade (ex: Odontologia / Clínica Médica)"
                value={config.especialidade}
                onChange={(e) => setConfig((c) => ({ ...c, especialidade: e.target.value }))}
              />
              <input
                className="form-control"
                placeholder="CRM / CRO / CRP / CNPJ"
                value={config.registroProfissional}
                onChange={(e) => setConfig((c) => ({ ...c, registroProfissional: e.target.value }))}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))', gap: 8 }}>
              <input
                className="form-control"
                placeholder="Telefone / Recepção"
                value={config.telefoneClinica}
                onChange={(e) => setConfig((c) => ({ ...c, telefoneClinica: e.target.value }))}
              />
              <input
                className="form-control"
                placeholder="Horário de funcionamento"
                value={config.horarioFuncionamento}
                onChange={(e) => setConfig((c) => ({ ...c, horarioFuncionamento: e.target.value }))}
              />
            </div>
            <input
              className="form-control"
              placeholder="Endereço completo da clínica"
              value={config.endereco}
              onChange={(e) => setConfig((c) => ({ ...c, endereco: e.target.value }))}
            />
            <input
              className="form-control"
              placeholder="Convênios aceitos (ex: Unimed, Bradesco, Particular)"
              value={config.convenios}
              onChange={(e) => setConfig((c) => ({ ...c, convenios: e.target.value }))}
            />
            <input
              className="form-control"
              placeholder="Telefones da equipe/médicos separados por vírgula"
              value={config.telefonesEquipe}
              onChange={(e) => setConfig((c) => ({ ...c, telefonesEquipe: e.target.value }))}
            />
            <textarea
              className="form-control"
              rows={2}
              placeholder="Mensagem de boas-vindas automática para novos pacientes"
              value={config.mensagemBoasVindas}
              onChange={(e) => setConfig((c) => ({ ...c, mensagemBoasVindas: e.target.value }))}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
              <button type="submit" disabled={salvando} className="btn" style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}>
                {salvando ? 'Salvando...' : 'Salvar Dados da Clínica'}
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
