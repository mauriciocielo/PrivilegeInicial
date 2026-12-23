'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bot,
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FlaskConical,
  Globe,
  Inbox,
  Loader2,
  Megaphone,
  MessageSquare,
  Mic,
  Paperclip,
  Pause,
  Play,
  Power,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import WhatsAppIcon from '../../../components/WhatsAppIcon';
import type {
  AcaoRegraWhatsPessoal,
  AnaliseIaWhatsPessoal,
  ModoAudioResposta,
  ModoGrupoPadrao,
  ModoWhatsPessoal,
  WhatsPessoalConfig,
  WhatsPessoalRegra,
  WhatsPessoalTriagem,
} from '../../../lib/whats-pessoal';

const DEFAULT_PERSONA_UI =
  'Você responde como eu mesmo: um Consultor Empresarial, Financeiro, Contábil e Tributário experiente, com forte perfil comercial consultivo. Fale de forma natural, segura, próxima e objetiva (como um empresário conversando no WhatsApp — frases curtas, sem parecer robô nem telemarketing). Domine investimentos, empréstimos, consórcios, contabilidade, fiscal, Reforma Tributária (IBS/CBS) e atualidades trabalhistas (como escala 5x2). Quando houver agenda ou dados do sistema do cliente no contexto, use-os com precisão e conduza para o próximo passo claro.';

const DEFAULT_COMERCIAL_PROMPT_UI = [
  'PLAYBOOK COMERCIAL CONSULTIVO (ATUE COMO UM EXCELENTE CLOSER B2B — DE EMPRESÁRIO PARA EMPRESÁRIO):',
  '- Tom humano de WhatsApp: mensagens curtas (2 a 4 linhas), diretas, confiantes e sem formalidade engessada ("Prezado", "Venho por meio desta" são proibidos).',
  '- Nunca despeje um catálogo de serviços de uma vez. Conduza a conversa fazendo 1 pergunta inteligente por vez para entender o momento da empresa (caixa, margem, carga tributária, Reforma Tributária 2026/2027, crédito/financiamento ou consórcio).',
  '- Gere valor antes de pedir: dê 1 insight prático e rápido que mostre autoridade real em finanças, contabilidade e negócios.',
  '- Contorno elegante de objeções ("Já tenho contador", "Estou sem tempo", "Qual o valor?") sempre propondo diagnóstico rápido de 15 min.',
  '- Fechamento ativo: quando sentir abertura, consulte os horários livres da agenda e ofereça SEMPRE 2 opções fechadas (ex.: "Fica melhor amanhã às 10h ou quinta às 15h?").',
].join('\n');
import type { LeadProspeccaoComercial, StatusLeadComercial } from '../../../lib/whats-pessoal-comercial';
import type {
  ItemBlacklistWhatsPessoal,
  TipoBlacklist,
  WhatsPessoalAutomacaoConfig,
} from '../../../lib/whats-pessoal-automacao';
import type { PerfilEstiloAprendido } from '../../../lib/whats-pessoal-perfil';

const DEFAULT_EQUIPE_PROMPT_UI = [
  'TRATAMENTO INTERNO — EQUIPE DO ESCRITÓRIO:',
  '- Esta pessoa/grupo faz parte da nossa própria equipe do escritório. NUNCA use tom de vendas, discurso comercial ou formalidade de atendimento a cliente.',
  '- Fale como sócio/gestor falando com o time no WhatsApp: direto ao ponto, próximo, ágil, colaborativo e objetivo (1 a 3 linhas).',
  '- Foque em destravar demandas operacionais (notas, boletos, fechamento, prazos de clientes, reuniões internas), alinhar prioridades e confirmar o que precisa de aprovação.',
  '- Se for decisão sensível (aprovação financeira, exceção para cliente ou mudança de prazo), diga que vai validar e retornar rapidinho.',
].join('\n');

const DEFAULT_FAMILIA_PROMPT_UI = [
  'TRATAMENTO FAMILIAR / PESSOAL PRÓXIMO:',
  '- Esta pessoa ou grupo é da sua família. NUNCA use tom comercial, corporativo, formal ou fale de vendas/consultoria.',
  '- Responda de forma 100% natural, leve, carinhosa, simples e próxima (1 a 2 linhas curtas, exatamente como falando com a família no WhatsApp).',
  '- Nunca invente compromissos pessoais nem prometa horários sem confirmação; se for assunto importante ou decisão de família, diga com carinho que já viu e retorna/liga assim que sair da correria.',
].join('\n');

type AbaPessoal = 'conversas' | 'triagem' | 'comercial' | 'regras' | 'config' | 'simulador';

interface ConversaWhatsPessoal {
  id: string;
  allChatIds?: string[];
  phone: string;
  name: string;
  profilePic?: string | null;
  remoteJid: string;
  ehGrupo: boolean;
  lastMessage: string;
  lastMessageTime: string;
  unreadCount: number;
}

interface MensagemWhatsPessoal {
  id: string;
  chatId: string;
  fromMe: boolean;
  senderName: string;
  text: string;
  mediaType: string;
  mediaUrl: string | null;
  fileName: string | null;
  status: string;
  sentBy: string;
  timestamp: string;
}

interface GrupoDisponivel {
  jid: string;
  nome: string;
  participantes: number;
}

const DIAS_SEMANA = [
  { id: 0, label: 'Dom' },
  { id: 1, label: 'Seg' },
  { id: 2, label: 'Ter' },
  { id: 3, label: 'Qua' },
  { id: 4, label: 'Qui' },
  { id: 5, label: 'Sex' },
  { id: 6, label: 'Sáb' },
];

const URGENCIA_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  urgente: { label: 'Urgente', bg: 'rgba(220, 38, 38, 0.12)', color: '#b91c1c' },
  alta: { label: 'Alta', bg: 'rgba(234, 88, 12, 0.12)', color: '#c2410c' },
  media: { label: 'Média', bg: 'rgba(37, 99, 235, 0.1)', color: '#1d4ed8' },
  baixa: { label: 'Baixa', bg: 'rgba(100, 116, 139, 0.12)', color: '#475569' },
};

const ACAO_LABEL: Record<AcaoRegraWhatsPessoal, string> = {
  auto: 'Responder automático (cliente/externo)',
  rascunho: 'Só resumir / rascunhar',
  ignorar: 'Ignorar (não atuar)',
  responder_mencao: 'Grupo: Responder se mencionar',
  monitorar_mencao: 'Grupo: Só monitorar menção',
  equipe_escritorio: '🏢 Equipe do Escritório (responder automático · tom interno)',
  equipe_rascunho: '🏢 Equipe do Escritório (só rascunhar · tom interno)',
  familia_auto: '❤️ Família (responder automático · tom familiar)',
  familia_rascunho: '❤️ Família (só rascunhar · tom familiar)',
};

function formatarHoraRelativa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatarHoraCurtaWa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatarDiaSeparadorWa(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hoje = new Date();
  const keyD = d.toLocaleDateString('pt-BR');
  const keyHoje = hoje.toLocaleDateString('pt-BR');
  if (keyD === keyHoje) return 'Hoje';
  const ontem = new Date(hoje);
  ontem.setDate(hoje.getDate() - 1);
  if (keyD === ontem.toLocaleDateString('pt-BR')) return 'Ontem';
  return keyD;
}

function iniciaisNome(nome: string): string {
  const limpo = (nome || '').replace(/^👥\s*/, '').trim();
  const partes = limpo.split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '?';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

export default function WhatsPessoalPage() {
  const [aba, setAba] = useState<AbaPessoal>('conversas');
  const [carregando, setCarregando] = useState(true);

  // Conversas & Mensagens ao vivo (Layout WhatsApp Web)
  const [conversas, setConversas] = useState<ConversaWhatsPessoal[]>([]);
  const [buscaConversa, setBuscaConversa] = useState('');
  const [filtroChatWa, setFiltroChatWa] = useState<'todas' | 'privadas' | 'nao_lidas' | 'grupos' | 'ocultos'>('todas');
  const [chatsOcultos, setChatsOcultos] = useState<Record<string, boolean>>({});
  const [chatSelecionadoId, setChatSelecionadoId] = useState<string>('');
  const [mensagensChat, setMensagensChat] = useState<MensagemWhatsPessoal[]>([]);
  const [carregandoMensagens, setCarregandoMensagens] = useState(false);
  const [textoChat, setTextoChat] = useState('');
  const [enviandoChat, setEnviandoChat] = useState(false);
  const [enviandoAnexoChat, setEnviandoAnexoChat] = useState(false);
  const [salvandoClassificacaoRapida, setSalvandoClassificacaoRapida] = useState(false);
  const [sugerindoChatIa, setSugerindoChatIa] = useState(false);
  const [fotosComErro, setFotosComErro] = useState<Record<string, boolean>>({});
  const [telaEstreita, setTelaEstreita] = useState(false);
  const [mobileChatAberto, setMobileChatAberto] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatAnexoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('wp_chats_ocultos_v1');
      if (saved) setChatsOcultos(JSON.parse(saved));
    } catch {}
  }, []);

  useEffect(() => {
    const checkWidth = () => setTelaEstreita(window.innerWidth < 960);
    checkWidth();
    window.addEventListener('resize', checkWidth);
    return () => window.removeEventListener('resize', checkWidth);
  }, []);

  // Conexão Baileys (sessão isolada ownerId=pessoal)
  const [waStatus, setWaStatus] = useState<string>('desconectado');
  const [waPhone, setWaPhone] = useState<string>('');
  const [waProfile, setWaProfile] = useState<string>('');
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [conectandoQr, setConectandoQr] = useState(false);
  const [sincronizandoAuto, setSincronizandoAuto] = useState(false);
  const prevWaStatusRef = useRef<string>('desconectado');

  // Dados da inteligência pessoal
  const [config, setConfig] = useState<WhatsPessoalConfig | null>(null);
  const [regras, setRegras] = useState<WhatsPessoalRegra[]>([]);
  const [triagens, setTriagens] = useState<WhatsPessoalTriagem[]>([]);
  const [grupos, setGrupos] = useState<GrupoDisponivel[]>([]);
  const [empresas, setEmpresas] = useState<Array<{ id: string; nome: string }>>([]);
  const [leadsComercial, setLeadsComercial] = useState<LeadProspeccaoComercial[]>([]);
  const [automacaoConfig, setAutomacaoConfig] = useState<WhatsPessoalAutomacaoConfig | null>(null);
  const [blacklist, setBlacklist] = useState<ItemBlacklistWhatsPessoal[]>([]);
  const [perfilEstilo, setPerfilEstilo] = useState<{ ativo: boolean; perfil: PerfilEstiloAprendido | null }>({
    ativo: true,
    perfil: null,
  });
  const [aprendendoEstilo, setAprendendoEstilo] = useState(false);
  const [exemplosEstiloTexto, setExemplosEstiloTexto] = useState('');
  const [pausasAtivas, setPausasAtivas] = useState(0);
  const [googleCalendarConectado, setGoogleCalendarConectado] = useState(false);

  // Automação diária & Blacklist UI
  const [salvandoAutomacao, setSalvandoAutomacao] = useState(false);
  const [pesquisandoAgora, setPesquisandoAgora] = useState(false);
  const [rodandoFollowup, setRodandoFollowup] = useState(false);
  const [enviandoBriefing, setEnviandoBriefing] = useState(false);
  const [blTipo, setBlTipo] = useState<TipoBlacklist>('telefone');
  const [blValor, setBlValor] = useState('');
  const [blMotivo, setBlMotivo] = useState('');
  const [salvandoBl, setSalvandoBl] = useState(false);

  // Comercial & Prospecção
  const [listaLeadsTexto, setListaLeadsTexto] = useState('');
  const [importandoLeads, setImportandoLeads] = useState(false);
  const [templateComercial, setTemplateComercial] = useState(
    'Oi {{nome}}, tudo bem? Tenho ajudado empresários da região — inclusive do segmento da {{empresa}} — a proteger margem com a Reforma Tributária e organizar caixa/crédito pagando menos juros. Faz sentido trocarmos uma ideia rápida de 15 min essa semana?'
  );
  const [personalizarIaComercial, setPersonalizarIaComercial] = useState(true);
  const [enviarAudioComercial, setEnviarAudioComercial] = useState(false);
  const [msgsPorMinuto, setMsgsPorMinuto] = useState(2);
  const [disparoAtivo, setDisparoAtivo] = useState(false);
  const [contagemProximoEnvio, setContagemProximoEnvio] = useState(0);
  const [ultimoLogDisparo, setUltimoLogDisparo] = useState('');
  const disparoAtivoRef = useRef(false);
  const [stats, setStats] = useState({
    pendentes: 0,
    urgentes: 0,
    respondidasAutoHoje: 0,
    compromissosPendentes: 0,
  });

  // Filtros e edições locais da triagem
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [rascunhosEditados, setRascunhosEditados] = useState<Record<string, string>>({});
  const [enviandoId, setEnviandoId] = useState<string | null>(null);
  const [agendandoId, setAgendandoId] = useState<string | null>(null);

  // Formulário nova regra
  const [tipoRegraForm, setTipoRegraForm] = useState<'contato' | 'grupo'>('contato');
  const [regraAlvo, setRegraAlvo] = useState('');
  const [regraNome, setRegraNome] = useState('');
  const [regraAcao, setRegraAcao] = useState<AcaoRegraWhatsPessoal>('auto');
  const [regraInstrucao, setRegraInstrucao] = useState('');
  const [regraEmpresaId, setRegraEmpresaId] = useState('');
  const [salvandoRegra, setSalvandoRegra] = useState(false);

  // Salvando config
  const [salvandoConfig, setSalvandoConfig] = useState(false);

  // Simulador
  const [simNome, setSimNome] = useState('João (Cliente)');
  const [simEmpresaId, setSimEmpresaId] = useState('');
  const [simEhGrupo, setSimEhGrupo] = useState(false);
  const [simMencionou, setSimMencionou] = useState(true);
  const [simEhAudio, setSimEhAudio] = useState(false);
  const [simMensagem, setSimMensagem] = useState(
    'Oi! Podemos marcar uma reunião amanhã às 15h para revisar o contrato? É urgente.'
  );
  const [simulando, setSimulando] = useState(false);
  const [simResultado, setSimResultado] = useState<{
    analise: AnaliseIaWhatsPessoal;
    decisao: { responderAuto: boolean; motivo: string };
    mencionouVoce: boolean;
  } | null>(null);

  const checarConexao = useCallback(async () => {
    try {
      const res = await fetch('/api/whatsapp/qrcode?ownerId=pessoal&statusOnly=1');
      const data = await res.json();
      if (res.ok && data.success) {
        setWaStatus(data.status || 'desconectado');
        setWaPhone(data.phone_number || '');
        setWaProfile(data.profile_name || '');
        setQrCode(data.status === 'qrcode' ? data.qr_code || null : null);
      }
    } catch {
      // silencioso
    }
  }, []);

  const carregarDados = useCallback(
    async (comGrupos = false) => {
      try {
        const res = await fetch(
          `/api/whats-pessoal?status=${encodeURIComponent(filtroStatus)}${comGrupos ? '&grupos=1' : ''}`
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro ao carregar dados');
        setConfig(data.config);
        setRegras(Array.isArray(data.regras) ? data.regras : []);
        setTriagens(Array.isArray(data.triagens) ? data.triagens : []);
        if (data.stats) setStats(data.stats);
        if (typeof data.googleCalendarConectado === 'boolean') {
          setGoogleCalendarConectado(data.googleCalendarConectado);
        }
        if (Array.isArray(data.empresasDisponiveis)) {
          setEmpresas(data.empresasDisponiveis);
        }
        if (Array.isArray(data.leadsComercial)) {
          setLeadsComercial(data.leadsComercial);
        }
        if (data.automacaoConfig) {
          setAutomacaoConfig(data.automacaoConfig);
        }
        if (Array.isArray(data.blacklist)) {
          setBlacklist(data.blacklist);
        }
        if (data.perfilEstilo) {
          setPerfilEstilo(data.perfilEstilo);
        }
        if (typeof data.pausasAtivas === 'number') {
          setPausasAtivas(data.pausasAtivas);
        }
        if (Array.isArray(data.conversas)) {
          setConversas(data.conversas);
          setChatSelecionadoId((prev) => prev || data.conversas[0]?.id || '');
        }
        if (comGrupos && Array.isArray(data.gruposDisponiveis)) {
          setGrupos(data.gruposDisponiveis);
        }
      } catch (err) {
        toast.error((err as Error).message || 'Falha ao carregar Whats Pessoal.');
      } finally {
        setCarregando(false);
      }
    },
    [filtroStatus]
  );

  useEffect(() => {
    checarConexao();
    carregarDados(true);
  }, [checarConexao, carregarDados]);

  const carregarMensagensDoChat = useCallback(
    async (chatId: string, silencioso = false, allIds?: string[]) => {
      if (!chatId) {
        setMensagensChat([]);
        return;
      }
      if (!silencioso) setCarregandoMensagens(true);
      try {
        const idsParam = allIds && allIds.length > 1 ? `&chatIds=${encodeURIComponent(allIds.join(','))}` : '';
        const res = await fetch(`/api/whats-pessoal?chatId=${encodeURIComponent(chatId)}${idsParam}`);
        const data = await res.json();
        if (res.ok && Array.isArray(data.mensagens)) {
          setMensagensChat(data.mensagens);
        }
      } catch {
        // silencioso
      } finally {
        if (!silencioso) setCarregandoMensagens(false);
      }
    },
    []
  );

  const chatSelecionadoObj = conversas.find((c) => c.id === chatSelecionadoId) || null;
  const chatAllIdsKey = chatSelecionadoObj?.allChatIds?.join(',') || '';

  useEffect(() => {
    if (chatSelecionadoId) {
      const ids = chatAllIdsKey ? chatAllIdsKey.split(',') : undefined;
      carregarMensagensDoChat(chatSelecionadoId, false, ids);
    }
  }, [chatSelecionadoId, chatAllIdsKey, carregarMensagensDoChat]);

  // Atualização automática das mensagens ao vivo na aba Conversas a cada 6s
  useEffect(() => {
    if (aba !== 'conversas') return;
    const t = setInterval(() => {
      carregarDados(false);
      if (chatSelecionadoId) {
        const ids = chatAllIdsKey ? chatAllIdsKey.split(',') : undefined;
        carregarMensagensDoChat(chatSelecionadoId, true, ids);
      }
    }, 6000);
    return () => clearInterval(t);
  }, [aba, chatSelecionadoId, chatAllIdsKey, carregarDados, carregarMensagensDoChat]);

  useEffect(() => {
    if (aba === 'conversas' && mensagensChat.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [aba, chatSelecionadoId, mensagensChat.length]);

  const chatSelecionado = conversas.find((c) => c.id === chatSelecionadoId) || null;
  const totalOcultos = conversas.filter((c) => Boolean(chatsOcultos[c.remoteJid || c.id])).length;
  const conversasFiltradas = conversas.filter((c) => {
    const chaveOculto = c.remoteJid || c.id;
    const estaOculto = Boolean(chatsOcultos[chaveOculto]);
    if (filtroChatWa === 'ocultos') {
      if (!estaOculto) return false;
    } else if (estaOculto) {
      return false;
    }
    if (filtroChatWa === 'privadas' && c.ehGrupo) return false;
    if (filtroChatWa === 'nao_lidas' && c.unreadCount <= 0) return false;
    if (filtroChatWa === 'grupos' && !c.ehGrupo) return false;
    const q = buscaConversa.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      c.lastMessage.toLowerCase().includes(q)
    );
  });

  const regraDoChatSelecionado = chatSelecionado
    ? regras.find((r) => {
        if (chatSelecionado.ehGrupo) return r.ehGrupo && r.alvoJid === chatSelecionado.remoteJid;
        const dChat = chatSelecionado.phone.replace(/\D/g, '');
        const dRegra = r.alvoJid.replace(/\D/g, '');
        return !r.ehGrupo && dRegra && dChat && dRegra.slice(-8) === dChat.slice(-8);
      }) || null
    : null;

  const handleToggleOcultarChat = (c: ConversaWhatsPessoal) => {
    const chave = c.remoteJid || c.id;
    const vaiOcultar = !chatsOcultos[chave];
    const next = { ...chatsOcultos };
    if (vaiOcultar) next[chave] = true;
    else delete next[chave];
    setChatsOcultos(next);
    try {
      localStorage.setItem('wp_chats_ocultos_v1', JSON.stringify(next));
    } catch {}
    if (vaiOcultar) {
      setMobileChatAberto(false);
      toast.info(`"${c.name.replace(/^👥\s*/, '')}" ocultado da lista principal.`);
    } else {
      toast.success(`"${c.name.replace(/^👥\s*/, '')}" voltou para a lista principal.`);
    }
  };

  const handleClassificarChatRapido = async (c: ConversaWhatsPessoal, acao: AcaoRegraWhatsPessoal) => {
    setSalvandoClassificacaoRapida(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'salvar_regra',
          alvoJid: c.ehGrupo ? c.remoteJid : c.phone,
          nomeAlvo: c.name.replace(/^👥\s*/, ''),
          ehGrupo: c.ehGrupo,
          acao,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao classificar contato');
      toast.success(`Regra salva: ${ACAO_LABEL[acao] || acao}`);
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSalvandoClassificacaoRapida(false);
    }
  };

  const handleEnviarAnexoChat = async (file: File) => {
    if (!chatSelecionado) return;
    if (file.size > 12 * 1024 * 1024) {
      toast.error('O arquivo excede o limite de 12 MB.');
      return;
    }
    setEnviandoAnexoChat(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const r = typeof reader.result === 'string' ? reader.result : '';
          resolve(r.includes('base64,') ? r.split('base64,')[1] : r);
        };
        reader.onerror = () => reject(new Error('Falha ao ler o arquivo.'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enviar_anexo_chat',
          chatId: chatSelecionado.id,
          remoteJid: chatSelecionado.remoteJid || chatSelecionado.phone,
          phone: chatSelecionado.phone,
          fileName: file.name,
          mimeType: file.type || (file.name.toLowerCase().endsWith('.xml') ? 'application/xml' : 'application/pdf'),
          base64,
          legenda: textoChat.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar anexo');
      setTextoChat('');
      toast.success(`Arquivo "${file.name}" enviado!`);
      await carregarMensagensDoChat(chatSelecionado.id, true, chatSelecionado.allChatIds);
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setEnviandoAnexoChat(false);
    }
  };

  const handleAbrirConversa = useCallback((c: ConversaWhatsPessoal) => {
    setChatSelecionadoId(c.id);
    setMobileChatAberto(true);
    if (c.unreadCount > 0) {
      setConversas((prev) => prev.map((x) => (x.id === c.id ? { ...x, unreadCount: 0 } : x)));
      fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'marcar_lida',
          chatId: c.id,
          chatIds: c.allChatIds?.length ? c.allChatIds : [c.id],
        }),
      }).catch(() => {});
    }
  }, []);

  const handleEnviarMensagemChat = async (comoAudio = false) => {
    if (!chatSelecionado || !textoChat.trim()) return;
    setEnviandoChat(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'enviar_mensagem_chat',
          chatId: chatSelecionado.id,
          remoteJid: chatSelecionado.remoteJid || chatSelecionado.phone,
          phone: chatSelecionado.phone,
          texto: textoChat.trim(),
          comoAudio,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar mensagem');
      setTextoChat('');
      await carregarMensagensDoChat(chatSelecionado.id, true);
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setEnviandoChat(false);
    }
  };

  const handleSugerirRespostaChat = async () => {
    if (!chatSelecionado) return;
    setSugerindoChatIa(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sugerir_resposta_chat',
          chatId: chatSelecionado.id,
          senderName: chatSelecionado.name,
          ehGrupo: chatSelecionado.ehGrupo,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao sugerir resposta');
      setTextoChat(data.sugestao || '');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSugerindoChatIa(false);
    }
  };

  // Polling suave enquanto exibe QR Code
  useEffect(() => {
    if (waStatus !== 'qrcode' && waStatus !== 'conectando') return;
    const t = setInterval(checarConexao, 3500);
    return () => clearInterval(t);
  }, [waStatus, checarConexao]);

  // Sincronização automática imediata quando o WhatsApp acaba de conectar (grupos, histórico e DNA de escrita)
  useEffect(() => {
    const anterior = prevWaStatusRef.current;
    prevWaStatusRef.current = waStatus;
    if (waStatus === 'conectado' && anterior !== 'conectado' && anterior !== '') {
      setSincronizandoAuto(true);
      toast.success('WhatsApp conectado! Sincronizando grupos, histórico e aprendendo seu jeito de falar...');
      carregarDados(true);
      const t = setTimeout(() => {
        carregarDados(true);
        setSincronizandoAuto(false);
      }, 15_000);
      return () => clearTimeout(t);
    }
  }, [waStatus, carregarDados]);

  const handleGerarQr = async () => {
    setConectandoQr(true);
    try {
      const res = await fetch('/api/whatsapp/qrcode?ownerId=pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao gerar QR Code');
      setWaStatus(data.status || 'qrcode');
      setQrCode(data.qr_code || null);
      if (data.status === 'conectado') {
        toast.success('WhatsApp Pessoal conectado!');
        carregarDados(true);
      } else {
        toast.info('Escaneie o QR Code com o seu WhatsApp pessoal (Aparelhos conectados).');
      }
    } catch (err) {
      toast.error((err as Error).message || 'Falha ao conectar WhatsApp.');
    } finally {
      setConectandoQr(false);
    }
  };

  const handleDesconectar = async () => {
    try {
      await fetch('/api/whatsapp/qrcode?ownerId=pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect' }),
      });
      setWaStatus('desconectado');
      setQrCode(null);
      setWaPhone('');
      toast.success('Sessão pessoal desconectada.');
    } catch {
      toast.error('Erro ao desconectar.');
    }
  };

  const handleSalvarConfig = async (override?: Partial<WhatsPessoalConfig>) => {
    if (!config) return;
    setSalvandoConfig(true);
    try {
      const payload = { ...config, ...(override || {}) };
      const res = await fetch('/api/whats-pessoal', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar configuração');
      setConfig(data.config);
      toast.success('Configuração salva!');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSalvandoConfig(false);
    }
  };

  const handleAprovarEnviar = async (item: WhatsPessoalTriagem, comoAudio = false) => {
    const texto = (rascunhosEditados[item.id] ?? item.rascunhoResposta).trim();
    if (!texto) {
      toast.error('Digite a resposta antes de enviar.');
      return;
    }
    setEnviandoId(item.id);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'aprovar_rascunho', id: item.id, texto, comoAudio }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar resposta');
      toast.success(
        data.enviadoComoAudio
          ? 'Áudio enviado no WhatsApp!'
          : data.queued
            ? 'Resposta enfileirada para envio!'
            : 'Resposta enviada no WhatsApp!'
      );
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setEnviandoId(null);
    }
  };

  const handleImportarLeads = async () => {
    if (!listaLeadsTexto.trim()) {
      toast.error('Cole ao menos um contato (Nome, Telefone, Empresa).');
      return;
    }
    setImportandoLeads(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'comercial_importar_leads', textoLista: listaLeadsTexto }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao importar contatos');
      setListaLeadsTexto('');
      toast.success(
        `${data.adicionados} contato(s) adicionado(s) à fila${data.ignorados ? ` (${data.ignorados} ignorado(s)/duplicado(s))` : ''}.`
      );
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setImportandoLeads(false);
    }
  };

  const pararDisparoComercial = useCallback(() => {
    disparoAtivoRef.current = false;
    setDisparoAtivo(false);
    setContagemProximoEnvio(0);
  }, []);

  useEffect(() => {
    return () => {
      disparoAtivoRef.current = false;
    };
  }, []);

  const iniciarDisparoComercial = async () => {
    if (!templateComercial.trim()) {
      toast.error('Escreva a mensagem de abordagem comercial.');
      return;
    }
    const naFila = leadsComercial.filter((l) => l.status === 'fila').length;
    if (naFila === 0) {
      toast.info('Não há contatos na fila para disparar.');
      return;
    }

    disparoAtivoRef.current = true;
    setDisparoAtivo(true);
    setUltimoLogDisparo('Iniciando disparo seguro com limite por minuto...');

    while (disparoAtivoRef.current) {
      try {
        const res = await fetch('/api/whats-pessoal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'comercial_disparar_proximo',
            template: templateComercial,
            personalizarComIa: personalizarIaComercial,
            enviarComoAudio: enviarAudioComercial,
            msgsPorMinuto,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Erro no disparo');

        if (data.finalizado) {
          setUltimoLogDisparo('Fila concluída! Todos os leads foram contatados.');
          toast.success('Disparo comercial concluído!');
          pararDisparoComercial();
          carregarDados(false);
          break;
        }

        let esperarSeg = Number(data.proximoDelaySegundos || 30);
        if (data.rateLimited) {
          esperarSeg = Math.max(3, Number(data.aguardarSegundos || 10));
          setUltimoLogDisparo(`Proteção anti-ban ativa: aguardando ${esperarSeg}s antes do próximo envio...`);
        } else {
          setUltimoLogDisparo(
            data.enviado
              ? `✓ Enviado${data.enviadoComoAudio ? ' (Áudio)' : ''} para ${data.lead?.nome || data.lead?.telefone} · Restam ${data.restantes} na fila`
              : `✕ Falha em ${data.lead?.nome || data.lead?.telefone}: ${data.erro || 'erro'}`
          );
          carregarDados(false);
          if (data.restantes === 0) {
            toast.success('Todos os contatos da fila foram disparados!');
            pararDisparoComercial();
            break;
          }
        }

        for (let s = esperarSeg; s > 0 && disparoAtivoRef.current; s--) {
          setContagemProximoEnvio(s);
          await new Promise((r) => setTimeout(r, 1000));
        }
        setContagemProximoEnvio(0);
      } catch (err) {
        toast.error((err as Error).message || 'Erro durante o disparo.');
        pararDisparoComercial();
        break;
      }
    }
  };

  const handleAlterarStatusLead = async (id: string, status: StatusLeadComercial) => {
    try {
      await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'comercial_atualizar_status', id, status }),
      });
      setLeadsComercial((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
    } catch {
      toast.error('Falha ao atualizar status.');
    }
  };

  const handleRemoverLead = async (id: string) => {
    try {
      await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'comercial_remover_lead', id }),
      });
      setLeadsComercial((prev) => prev.filter((l) => l.id !== id));
    } catch {
      toast.error('Falha ao remover contato.');
    }
  };

  const handleSalvarAutomacao = async () => {
    if (!automacaoConfig) return;
    setSalvandoAutomacao(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'salvar_automacao_config',
          config: { ...automacaoConfig, templateAbordagem: templateComercial, msgsPorMinuto },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar automação');
      setAutomacaoConfig(data.automacaoConfig);
      toast.success('Automação diária salva!');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSalvandoAutomacao(false);
    }
  };

  const handlePesquisarAgora = async () => {
    setPesquisandoAgora(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rodar_pesquisa_agora' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro na pesquisa de leads');
      toast.success(data.mensagem || `${data.adicionados || 0} novo(s) lead(s) adicionado(s)!`);
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPesquisandoAgora(false);
    }
  };

  const handleRodarFollowupAgora = async () => {
    setRodandoFollowup(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rodar_followup_agora' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao rodar follow-up');
      if (data.enviado) {
        toast.success(`Follow-up etapa ${data.etapa} enviado para ${data.leadNome}!`);
        carregarDados(false);
      } else {
        toast.info(data.motivo || 'Nenhum follow-up vencido no momento.');
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setRodandoFollowup(false);
    }
  };

  const handleEnviarBriefingAgora = async () => {
    setEnviandoBriefing(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enviar_briefing_agora' }),
      });
      const data = await res.json();
      if (data.enviado) {
        toast.success('Briefing diário enviado no seu WhatsApp!');
      } else {
        toast.warning(data.motivo || 'Não foi possível enviar o briefing.');
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setEnviandoBriefing(false);
    }
  };

  const handleAdicionarBlacklist = async (override?: { tipo: TipoBlacklist; valor: string; motivo?: string }) => {
    const tipo = override?.tipo ?? blTipo;
    const valor = (override?.valor ?? blValor).trim();
    const motivo = (override?.motivo ?? blMotivo).trim();
    if (!valor) {
      toast.error('Informe o telefone, nome da empresa ou CNPJ para bloquear.');
      return;
    }
    setSalvandoBl(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'blacklist_adicionar', tipo, valor, motivo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao adicionar à lista Não Chamar');
      if (!override) {
        setBlValor('');
        setBlMotivo('');
      }
      toast.success('Adicionado à lista Não Chamar!');
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSalvandoBl(false);
    }
  };

  const handleRemoverBlacklist = async (id: string) => {
    try {
      await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'blacklist_remover', id }),
      });
      setBlacklist((prev) => prev.filter((b) => b.id !== id));
      toast.success('Removido da lista Não Chamar.');
    } catch {
      toast.error('Erro ao remover item.');
    }
  };

  const handleAprenderEstiloAgora = async () => {
    setAprendendoEstilo(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'aprender_perfil_estilo',
          textoExtra: exemplosEstiloTexto.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.warning(data.motivo || data.error || 'Não foi possível aprender o estilo agora.');
        return;
      }
      setPerfilEstilo({ ativo: true, perfil: data.perfil });
      setExemplosEstiloTexto('');
      toast.success(`Perfil aprendido com sucesso de ${data.mensagensAnalisadas} mensagens suas!`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAprendendoEstilo(false);
    }
  };

  const handleTogglePerfilEstilo = async (ativo: boolean) => {
    setPerfilEstilo((prev) => ({ ...prev, ativo }));
    try {
      await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_perfil_estilo', ativo }),
      });
      toast.success(ativo ? 'Clonagem do seu jeito de falar ativada!' : 'Clonagem de estilo pausada.');
    } catch {
      toast.error('Falha ao atualizar opção.');
    }
  };

  const handleIgnorar = async (id: string) => {
    try {
      await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ignorar_triagem', id }),
      });
      toast.info('Item arquivado.');
      carregarDados(false);
    } catch {
      toast.error('Falha ao arquivar item.');
    }
  };

  const handleCriarCompromisso = async (item: WhatsPessoalTriagem) => {
    if (!item.compromissoSugerido?.titulo) return;
    setAgendandoId(item.id);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'criar_compromisso',
          id: item.id,
          titulo: item.compromissoSugerido.titulo,
          data: item.compromissoSugerido.data,
          horario: item.compromissoSugerido.horario,
          local: item.compromissoSugerido.local || 'WhatsApp Pessoal',
          participante: item.senderName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao agendar compromisso');
      toast.success(
        data.googleCalendarCriado
          ? 'Compromisso criado na sua Agenda e no Google Agenda!'
          : 'Compromisso criado na sua Agenda do sistema!'
      );
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setAgendandoId(null);
    }
  };

  const handleSalvarRegra = async () => {
    if (!regraAlvo.trim()) {
      toast.error(tipoRegraForm === 'grupo' ? 'Selecione um grupo.' : 'Informe o número com DDD.');
      return;
    }
    setSalvandoRegra(true);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'salvar_regra',
          alvoJid: regraAlvo.trim(),
          nomeAlvo: regraNome.trim() || regraAlvo.trim(),
          ehGrupo: tipoRegraForm === 'grupo',
          acao: regraAcao,
          instrucaoExtra: regraInstrucao.trim(),
          empresaId: regraEmpresaId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar regra');
      setRegraAlvo('');
      setRegraNome('');
      setRegraInstrucao('');
      setRegraEmpresaId('');
      toast.success('Regra salva!');
      carregarDados(false);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSalvandoRegra(false);
    }
  };

  const handleRemoverRegra = async (id: string) => {
    try {
      await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remover_regra', id }),
      });
      setRegras((prev) => prev.filter((r) => r.id !== id));
      toast.success('Regra removida.');
    } catch {
      toast.error('Erro ao remover regra.');
    }
  };

  const handleSimular = async () => {
    if (!simMensagem.trim()) return;
    setSimulando(true);
    setSimResultado(null);
    try {
      const res = await fetch('/api/whats-pessoal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'simular',
          senderName: simNome,
          ehGrupo: simEhGrupo,
          mencionouVoce: simMencionou,
          ehAudio: simEhAudio,
          mensagem: simMensagem,
          empresaId: simEmpresaId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao simular');
      setSimResultado({
        analise: data.analise,
        decisao: data.decisao,
        mencionouVoce: Boolean(data.mencionouVoce),
      });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSimulando(false);
    }
  };

  return (
    <div style={{ padding: '18px 20px 40px', maxWidth: 1320, width: '100%', boxSizing: 'border-box', overflowX: 'hidden', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Cabeçalho principal */}
      <div
        className="nfse-workbench-frame"
        style={{
          padding: '18px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'rgba(37, 211, 102, 0.12)',
              border: '1px solid rgba(37, 211, 102, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <WhatsAppIcon size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: 'var(--text-primary)' }}>
                WhatsApp Pessoal · Inteligência & Secretária
              </h1>
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  padding: '2px 9px',
                  borderRadius: 999,
                  background: waStatus === 'conectado' ? 'rgba(22, 163, 74, 0.12)' : 'rgba(217, 119, 6, 0.12)',
                  color: waStatus === 'conectado' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)',
                  border: `1px solid ${waStatus === 'conectado' ? 'rgba(22, 163, 74, 0.28)' : 'rgba(217, 119, 6, 0.28)'}`,
                }}
              >
                {waStatus === 'conectado'
                  ? `Conectado${waPhone ? ` · ${waPhone}` : ''}`
                  : waStatus === 'qrcode'
                    ? 'Aguardando leitura do QR'
                    : 'Sessão pessoal desconectada'}
              </span>
              {googleCalendarConectado ? (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '2px 9px',
                    borderRadius: 999,
                    background: 'rgba(37, 99, 235, 0.1)',
                    color: 'var(--dk-tx-1d4ed8, #1d4ed8)',
                    border: '1px solid rgba(37, 99, 235, 0.25)',
                  }}
                >
                  <Calendar size={11} />
                  Google Agenda conectado
                </span>
              ) : (
                <Link
                  href="/consultor/agenda"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '2px 9px',
                    borderRadius: 999,
                    background: 'var(--bg-card2)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border)',
                    textDecoration: 'none',
                  }}
                >
                  <Calendar size={11} />
                  Conectar Google Agenda →
                </Link>
              )}
            </div>
            <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Consultor IA isolado do Léo · valida Google Agenda, pesquisa notícias/leis em tempo real, responde sobre financeiro/contábil/fiscal e consulta dados de clientes vinculados.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {pausasAtivas > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                await fetch('/api/whats-pessoal', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'limpar_pausas_manuais' }),
                });
                setPausasAtivas(0);
                toast.success('IA reativada em todas as conversas pausadas!');
              }}
              title="Algumas conversas estão em pausa de 24h porque houve resposta manual. Clique para reativar a IA nelas agora."
              style={{ fontSize: 12.5, color: 'var(--dk-tx-b45309, #b45309)', borderColor: 'rgba(217, 119, 6, 0.4)' }}
            >
              Reativar IA ({pausasAtivas} pausado{pausasAtivas > 1 ? 's' : ''})
            </button>
          )}

          {config && (
            <button
              type="button"
              className={config.ativo ? 'btn btn-primary' : 'btn btn-secondary'}
              onClick={() => handleSalvarConfig({ ativo: !config.ativo })}
              disabled={salvandoConfig}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                background: config.ativo ? '#15803d' : undefined,
                borderColor: config.ativo ? '#15803d' : undefined,
              }}
            >
              <Power size={14} />
              {config.ativo ? 'Inteligência Ativa' : 'Inteligência Pausada'}
            </button>
          )}

          {waStatus === 'conectado' ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleDesconectar}
              style={{ fontSize: 12.5 }}
            >
              Desconectar sessão
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleGerarQr}
              disabled={conectandoQr}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
            >
              {conectandoQr ? <Loader2 size={14} className="animate-spin" /> : <QrCode size={14} />}
              Conectar meu Whats Pessoal
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              checarConexao();
              carregarDados(true);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}
          >
            <RefreshCw size={13} />
            Atualizar
          </button>
        </div>
      </div>

      {/* Aviso discreto de sincronização automática pós-conexão */}
      {sincronizandoAuto && (
        <div
          className="nfse-workbench-frame"
          style={{
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            background: 'rgba(22, 163, 74, 0.08)',
            borderColor: 'rgba(22, 163, 74, 0.28)',
            fontSize: 13,
            color: 'var(--dk-tx-15803d, #15803d)',
            fontWeight: 600,
          }}
        >
          <Loader2 size={15} className="animate-spin" />
          Sincronizando automaticamente seu histórico, grupos e aprendendo seu DNA de escrita...
        </div>
      )}

      {/* Bloco QR Code (aparece quando está conectando) */}
      {waStatus !== 'conectado' && qrCode && (
        <div
          className="nfse-workbench-frame"
          style={{
            padding: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 24,
            flexWrap: 'wrap',
            background: 'var(--bg-card)',
          }}
        >
          <img
            src={qrCode}
            alt="QR Code WhatsApp Pessoal"
            style={{
              width: 210,
              height: 210,
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--dk-bg-ffffff, #fff)',
              padding: 8,
            }}
          />
          <div style={{ flex: 1, minWidth: 260 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              Pareie seu WhatsApp Pessoal
            </h3>
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
              <li>Abra o WhatsApp no seu celular pessoal.</li>
              <li>Toque em <strong>Configurações → Aparelhos conectados → Conectar aparelho</strong>.</li>
              <li>Aponte a câmera para o QR Code ao lado.</li>
            </ol>
            <p style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--text-muted)' }}>
              Esta conexão usa uma sessão exclusiva e isolada — não interfere no número da empresa nem no Léo.
            </p>
          </div>
        </div>
      )}

      {/* Barra rápida de Modo + KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        <div className="nfse-workbench-frame" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Aguardando Aprovação
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text-primary)', marginTop: 4 }}>
            {stats.pendentes}
          </div>
        </div>
        <div className="nfse-workbench-frame" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>
            Urgentes / Alta Prioridade
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 4 }}>
            {stats.urgentes}
          </div>
        </div>
        <div className="nfse-workbench-frame" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-15803d, #15803d)' }}>
            Respondidas Auto Hoje
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>
            {stats.respondidasAutoHoje}
          </div>
        </div>
        <div className="nfse-workbench-frame" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
            Compromissos Detectados
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--accent)', marginTop: 4 }}>
            {stats.compromissosPendentes}
          </div>
        </div>
      </div>

      {/* Seletor de modo rápido + Navegação de abas */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { key: 'conversas' as const, label: `Conversas (${conversas.length})`, icon: <MessageSquare size={14} /> },
            { key: 'triagem' as const, label: 'Triagem & Resumos', icon: <Inbox size={14} /> },
            { key: 'comercial' as const, label: `Comercial (${leadsComercial.length})`, icon: <Megaphone size={14} /> },
            { key: 'regras' as const, label: `Regras (${regras.length})`, icon: <Shield size={14} /> },
            { key: 'config' as const, label: 'Configuração da IA', icon: <Settings size={14} /> },
            { key: 'simulador' as const, label: 'Testar Secretária', icon: <FlaskConical size={14} /> },
          ].map((t) => {
            const active = aba === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setAba(t.key)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 9,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: active ? '1px solid var(--accent)' : '1px solid var(--border)',
                  background: active ? 'var(--accent)' : 'var(--bg-card)',
                  color: active ? '#ffffff' : 'var(--text-primary)',
                }}
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>

        {config && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Modo:</span>
            {(
              [
                { k: 'hibrido', label: 'Híbrido (auto fora do horário)' },
                { k: 'copiloto', label: 'Só Copiloto (rascunho)' },
                { k: 'ausente', label: 'Automático 24h' },
              ] as { k: ModoWhatsPessoal; label: string }[]
            ).map((m) => (
              <button
                key={m.k}
                type="button"
                disabled={salvandoConfig}
                onClick={() => handleSalvarConfig({ modo: m.k })}
                style={{
                  padding: '5px 10px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: config.modo === m.k ? '1px solid var(--accent)' : '1px solid var(--border)',
                  background: config.modo === m.k ? 'rgba(96, 0, 0, 0.08)' : 'var(--bg-card)',
                  color: config.modo === m.k ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ABA 0: CONVERSAS & MENSAGENS AO VIVO — LAYOUT WHATSAPP WEB */}
      {aba === 'conversas' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: telaEstreita ? '1fr' : 'minmax(290px, 350px) 1fr',
            height: 640,
            maxWidth: '100%',
            borderRadius: 12,
            overflow: 'hidden',
            border: '1px solid var(--dk-bd-d1d7db, #d1d7db)',
            background: 'var(--dk-bg-ffffff, #ffffff)',
            boxShadow: '0 2px 12px rgba(11, 20, 26, 0.08)',
          }}
        >
          {/* COLUNA ESQUERDA — LISTA DE CONVERSAS (WHATSAPP WEB) */}
          {(!telaEstreita || !mobileChatAberto) && (
          <div style={{ borderRight: telaEstreita ? 'none' : '1px solid var(--dk-bd-e9edef, #e9edef)', display: 'flex', flexDirection: 'column', background: 'var(--dk-bg-ffffff, #ffffff)', minHeight: 0, minWidth: 0 }}>
            {/* Topo esquerdo (#f0f2f5) */}
            <div
              style={{
                height: 58,
                padding: '0 14px',
                background: 'var(--dk-bg-f0f2f5, #f0f2f5)',
                borderBottom: '1px solid var(--dk-bd-e9edef, #e9edef)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    background: '#00a884',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: 13,
                  }}
                >
                  {iniciaisNome(waProfile || config?.nomeDono || 'WP')}
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--dk-tx-111b21, #111b21)', lineHeight: 1.2 }}>
                    Conversas
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--dk-tx-667781, #667781)' }}>
                    {waPhone || (waStatus === 'conectado' ? 'Online' : 'Desconectado')}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => carregarDados(false)}
                title="Atualizar conversas"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--dk-tx-54656f, #54656f)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <RefreshCw size={16} />
              </button>
            </div>

            {/* Busca + Pílulas de filtro (estilo WhatsApp Web) */}
            <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--dk-bd-e9edef, #e9edef)', display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--dk-bg-ffffff, #ffffff)', flexShrink: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  background: 'var(--dk-bg-f0f2f5, #f0f2f5)',
                  borderRadius: 8,
                  padding: '6px 12px',
                }}
              >
                <Search size={14} color="#54656f" />
                <input
                  type="text"
                  placeholder="Pesquisar ou começar uma nova conversa"
                  value={buscaConversa}
                  onChange={(e) => setBuscaConversa(e.target.value)}
                  style={{
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    fontSize: 13,
                    color: 'var(--dk-tx-111b21, #111b21)',
                    width: '100%',
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    { k: 'todas', label: 'Todas' },
                    { k: 'privadas', label: 'Privadas' },
                    { k: 'nao_lidas', label: 'Não lidas' },
                    { k: 'grupos', label: 'Grupos' },
                    ...(totalOcultos > 0 ? [{ k: 'ocultos' as const, label: `Ocultos (${totalOcultos})` }] : []),
                  ] as Array<{ k: 'todas' | 'privadas' | 'nao_lidas' | 'grupos' | 'ocultos'; label: string }>
                ).map((f) => {
                  const sel = filtroChatWa === f.k;
                  return (
                    <button
                      key={f.k}
                      type="button"
                      onClick={() => setFiltroChatWa(f.k)}
                      style={{
                        border: 'none',
                        borderRadius: 999,
                        padding: '4px 11px',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        background: sel ? 'var(--dk-bg-e7fce3, #e7fce3)' : 'var(--dk-bg-f0f2f5, #f0f2f5)',
                        color: sel ? 'var(--dk-tx-008069, #008069)' : 'var(--dk-tx-54656f, #54656f)',
                      }}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lista rolável de conversas */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {conversasFiltradas.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--dk-tx-667781, #667781)', lineHeight: 1.5 }}>
                  {waStatus === 'conectado'
                    ? 'Sincronizando suas conversas do WhatsApp... Aguarde alguns segundos ou clique no ícone de atualizar.'
                    : 'Conecte seu WhatsApp Pessoal acima para ver todas as suas conversas aqui.'}
                </div>
              ) : (
                conversasFiltradas.map((c) => {
                  const ativo = c.id === chatSelecionadoId;
                  const nomeLimpo = c.name.replace(/^👥\s*/, '');
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleAbrirConversa(c)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '10px 14px',
                        border: 'none',
                        borderBottom: '1px solid var(--dk-bd-f0f2f5, #f0f2f5)',
                        background: ativo ? 'var(--dk-bg-f0f2f5, #f0f2f5)' : 'var(--dk-bg-ffffff, #ffffff)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      {c.profilePic && !fotosComErro[c.id] ? (
                        <img
                          src={c.profilePic}
                          alt={nomeLimpo}
                          onError={() => setFotosComErro((prev) => ({ ...prev, [c.id]: true }))}
                          style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: '50%',
                            background: c.ehGrupo ? 'var(--dk-bg-d9fdd3, #d9fdd3)' : 'var(--dk-bg-dfe5e7, #dfe5e7)',
                            color: c.ehGrupo ? 'var(--dk-tx-008069, #008069)' : 'var(--dk-tx-54656f, #54656f)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            fontSize: 14,
                            flexShrink: 0,
                          }}
                        >
                          {c.ehGrupo ? <Users size={18} /> : iniciaisNome(nomeLimpo)}
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span
                            style={{
                              fontSize: 14.5,
                              fontWeight: c.unreadCount > 0 ? 700 : 500,
                              color: 'var(--dk-tx-111b21, #111b21)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {nomeLimpo}
                          </span>
                          {c.lastMessageTime && (
                            <span
                              style={{
                                fontSize: 11,
                                color: c.unreadCount > 0 ? 'var(--dk-tx-00a884, #00a884)' : 'var(--dk-tx-667781, #667781)',
                                fontWeight: c.unreadCount > 0 ? 600 : 400,
                                flexShrink: 0,
                              }}
                            >
                              {formatarHoraCurtaWa(c.lastMessageTime)}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                          <span
                            style={{
                              fontSize: 12.5,
                              color: 'var(--dk-tx-667781, #667781)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {c.lastMessage || c.phone}
                          </span>
                          {c.unreadCount > 0 && (
                            <span
                              style={{
                                minWidth: 19,
                                height: 19,
                                borderRadius: 999,
                                padding: '0 6px',
                                background: '#25d366',
                                color: '#ffffff',
                                fontSize: 11,
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                              }}
                            >
                              {c.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
          )}

          {/* COLUNA DIREITA — CONVERSA ATIVA (WHATSAPP WEB) */}
          {(!telaEstreita || mobileChatAberto) && (
          <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0, background: 'var(--dk-bg-efeae2, #efeae2)' }}>
            {!chatSelecionado ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexDirection: 'column',
                  gap: 10,
                  background: 'var(--dk-bg-f0f2f5, #f0f2f5)',
                  color: 'var(--dk-tx-54656f, #54656f)',
                  padding: 32,
                  textAlign: 'center',
                }}
              >
                <WhatsAppIcon size={46} />
                <div style={{ fontSize: 18, fontWeight: 600, color: 'var(--dk-tx-41525d, #41525d)' }}>
                  WhatsApp Pessoal · IA Integrada
                </div>
                <div style={{ fontSize: 13, maxWidth: 360, color: 'var(--dk-tx-667781, #667781)' }}>
                  Selecione uma conversa à esquerda para visualizar o histórico completo, ouvir áudios e responder manualmente ou com a sugestão da sua IA.
                </div>
              </div>
            ) : (
              <>
                {/* Cabeçalho do chat (#f0f2f5) */}
                <div
                  style={{
                    height: 58,
                    padding: '0 16px',
                    background: 'var(--dk-bg-f0f2f5, #f0f2f5)',
                    borderBottom: '1px solid var(--dk-bd-e9edef, #e9edef)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
                    {telaEstreita && (
                      <button
                        type="button"
                        onClick={() => setMobileChatAberto(false)}
                        title="Voltar para lista de conversas"
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: '50%',
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--dk-tx-54656f, #54656f)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <ArrowLeft size={18} />
                      </button>
                    )}
                    {chatSelecionado.profilePic && !fotosComErro[chatSelecionado.id] ? (
                      <img
                        src={chatSelecionado.profilePic}
                        alt={chatSelecionado.name}
                        onError={() => setFotosComErro((prev) => ({ ...prev, [chatSelecionado.id]: true }))}
                        style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: '50%',
                          background: chatSelecionado.ehGrupo ? 'var(--dk-bg-d9fdd3, #d9fdd3)' : 'var(--dk-bg-dfe5e7, #dfe5e7)',
                          color: chatSelecionado.ehGrupo ? 'var(--dk-tx-008069, #008069)' : 'var(--dk-tx-54656f, #54656f)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: 13,
                          flexShrink: 0,
                        }}
                      >
                        {chatSelecionado.ehGrupo ? <Users size={16} /> : iniciaisNome(chatSelecionado.name)}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14.5,
                          fontWeight: 600,
                          color: 'var(--dk-tx-111b21, #111b21)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {chatSelecionado.name.replace(/^👥\s*/, '')}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--dk-tx-667781, #667781)' }}>
                        {chatSelecionado.ehGrupo ? 'Grupo do WhatsApp' : chatSelecionado.phone}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <button
                      type="button"
                      onClick={() => handleToggleOcultarChat(chatSelecionado)}
                      title={
                        chatsOcultos[chatSelecionado.remoteJid || chatSelecionado.id]
                          ? 'Mostrar novamente na lista principal'
                          : 'Ocultar esta conversa/grupo da lista principal'
                      }
                      style={{
                        height: 32,
                        padding: '0 9px',
                        borderRadius: 999,
                        border: '1px solid var(--dk-bd-d1d7db, #d1d7db)',
                        background: 'var(--dk-bg-ffffff, #ffffff)',
                        color: 'var(--dk-tx-54656f, #54656f)',
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      {chatsOcultos[chatSelecionado.remoteJid || chatSelecionado.id] ? (
                        <>
                          <Eye size={13} /> Reexibir
                        </>
                      ) : (
                        <>
                          <EyeOff size={13} /> Ocultar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => carregarMensagensDoChat(chatSelecionado.id, false, chatSelecionado.allChatIds)}
                      title="Atualizar mensagens"
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--dk-tx-54656f, #54656f)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <RefreshCw size={16} className={carregandoMensagens ? 'animate-spin' : ''} />
                    </button>
                  </div>
                </div>

                {/* Barra rápida de classificação em 1 clique */}
                <div
                  style={{
                    padding: '6px 14px',
                    background: 'var(--dk-bg-f8fafc, #f8fafc)',
                    borderBottom: '1px solid var(--dk-bd-e9edef, #e9edef)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--dk-tx-667781, #667781)', marginRight: 2 }}>
                    Tratar como:
                  </span>
                  {(
                    [
                      // "Equipe" só rascunha: o botão rápido ligava a resposta automática sem avisar (caso real).
                  { acao: 'equipe_rascunho' as const, label: '🏢 Equipe' },
                      { acao: 'familia_rascunho' as const, label: '❤️ Família' },
                      { acao: chatSelecionado.ehGrupo ? ('responder_mencao' as const) : ('auto' as const), label: '🤖 Auto' },
                      { acao: 'ignorar' as const, label: '🚫 Ignorar' },
                    ]
                  ).map((opt) => {
                    const ativo = regraDoChatSelecionado?.acao === opt.acao;
                    return (
                      <button
                        key={opt.acao}
                        type="button"
                        disabled={salvandoClassificacaoRapida}
                        onClick={() => handleClassificarChatRapido(chatSelecionado, opt.acao)}
                        style={{
                          padding: '3px 9px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                          border: ativo ? '1px solid #00a884' : '1px solid var(--dk-bd-d1d7db, #d1d7db)',
                          background: ativo ? 'var(--dk-bg-e7fce3, #e7fce3)' : 'var(--dk-bg-ffffff, #ffffff)',
                          color: ativo ? 'var(--dk-tx-008069, #008069)' : 'var(--dk-tx-41525d, #41525d)',
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {/* Área de mensagens com wallpaper clássico WhatsApp Web (#efeae2) */}
                <div
                  style={{
                    flex: 1,
                    overflowY: 'auto',
                    padding: '16px 28px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    backgroundColor: 'var(--dk-bg-efeae2, #efeae2)',
                    backgroundImage:
                      'radial-gradient(rgba(17, 27, 33, 0.045) 1px, transparent 1px)',
                    backgroundSize: '20px 20px',
                  }}
                >
                  {carregandoMensagens && mensagensChat.length === 0 ? (
                    <div style={{ margin: 'auto', background: 'var(--dk-bg-ffffff, #ffffff)', padding: '8px 16px', borderRadius: 8, fontSize: 12.5, color: 'var(--dk-tx-54656f, #54656f)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)' }}>
                      Carregando mensagens...
                    </div>
                  ) : mensagensChat.length === 0 ? (
                    <div style={{ margin: 'auto', background: 'var(--dk-bg-ffffff, #ffffff)', padding: '8px 16px', borderRadius: 8, fontSize: 12.5, color: 'var(--dk-tx-54656f, #54656f)', boxShadow: '0 1px 2px rgba(0,0,0,0.08)' }}>
                      Nenhuma mensagem sincronizada nesta conversa ainda.
                    </div>
                  ) : (
                    mensagensChat.map((m, idx) => {
                      const diaAtual = formatarDiaSeparadorWa(m.timestamp);
                      const diaAnterior = idx > 0 ? formatarDiaSeparadorWa(mensagensChat[idx - 1].timestamp) : '';
                      const mostrarSeparador = Boolean(diaAtual && diaAtual !== diaAnterior);
                      const matchParticipante =
                        !m.fromMe && chatSelecionado.ehGrupo
                          ? m.text.match(/^\[([^\]]+)\]:\s*([\s\S]*)$/)
                          : null;
                      const autorGrupo = matchParticipante
                        ? matchParticipante[1]
                        : !m.fromMe && chatSelecionado.ehGrupo && !m.senderName.startsWith('👥')
                          ? m.senderName
                          : '';
                      const textoExibicao = matchParticipante ? matchParticipante[2] : m.text;

                      return (
                        <div key={m.id} style={{ display: 'flex', flexDirection: 'column' }}>
                          {mostrarSeparador && (
                            <div style={{ alignSelf: 'center', margin: '8px 0 10px' }}>
                              <span
                                style={{
                                  background: 'var(--dk-bg-ffffff, #ffffff)',
                                  color: 'var(--dk-tx-54656f, #54656f)',
                                  fontSize: 11.5,
                                  fontWeight: 500,
                                  padding: '4px 12px',
                                  borderRadius: 8,
                                  boxShadow: '0 1px 1px rgba(11, 20, 26, 0.08)',
                                }}
                              >
                                {diaAtual}
                              </span>
                            </div>
                          )}

                          <div
                            style={{
                              alignSelf: m.fromMe ? 'flex-end' : 'flex-start',
                              maxWidth: '72%',
                              minWidth: 96,
                              padding: '6px 10px 6px 11px',
                              marginBottom: 3,
                              borderRadius: m.fromMe ? '8px 0 8px 8px' : '0 8px 8px 8px',
                              background: m.fromMe ? 'var(--dk-bg-d9fdd3, #d9fdd3)' : 'var(--dk-bg-ffffff, #ffffff)',
                              boxShadow: '0 1px 0.5px rgba(11, 20, 26, 0.13)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 3,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            {autorGrupo && (
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-008069, #008069)' }}>
                                {autorGrupo}
                              </div>
                            )}
                            {m.fromMe && m.sentBy === 'bot' && (
                              <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--dk-tx-008069, #008069)' }}>
                                ✨ Respondido pela sua IA
                              </div>
                            )}
                            {m.mediaType === 'image' && m.mediaUrl && (
                              <img
                                src={m.mediaUrl}
                                alt="Imagem"
                                style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 6, marginBottom: 3, objectFit: 'cover' }}
                              />
                            )}
                            {m.mediaType === 'audio' && m.mediaUrl && (
                              <audio controls src={m.mediaUrl} style={{ maxWidth: 250, height: 34 }} />
                            )}
                            <div style={{ fontSize: 13.5, color: 'var(--dk-tx-111b21, #111b21)', whiteSpace: 'pre-wrap', lineHeight: 1.42, overflowWrap: 'anywhere' }}>
                              {textoExibicao}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, fontSize: 10.5, color: 'var(--dk-tx-667781, #667781)', marginTop: 1 }}>
                              <span>{formatarHoraCurtaWa(m.timestamp)}</span>
                              {m.fromMe && (
                                <span
                                  style={{
                                    color: m.status === 'visualizado' ? '#53bdeb' : 'var(--dk-tx-667781, #667781)',
                                    fontWeight: 700,
                                    letterSpacing: '-1px',
                                  }}
                                >
                                  ✓✓
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Barra inferior de digitação (estilo WhatsApp Web #f0f2f5) */}
                <div
                  style={{
                    padding: '10px 14px',
                    background: 'var(--dk-bg-f0f2f5, #f0f2f5)',
                    borderTop: '1px solid var(--dk-bd-e9edef, #e9edef)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexShrink: 0,
                  }}
                >
                  <input
                    ref={chatAnexoInputRef}
                    type="file"
                    accept=".pdf,.xml,.jpg,.jpeg,.png,.webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        handleEnviarAnexoChat(f);
                        e.target.value = '';
                      }
                    }}
                  />

                  <button
                    type="button"
                    disabled={enviandoAnexoChat}
                    onClick={() => chatAnexoInputRef.current?.click()}
                    title="Anexar PDF, boleto ou imagem (até 12 MB)"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--dk-tx-54656f, #54656f)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {enviandoAnexoChat ? <Loader2 size={17} className="animate-spin" /> : <Paperclip size={18} />}
                  </button>

                  <button
                    type="button"
                    disabled={sugerindoChatIa}
                    onClick={handleSugerirRespostaChat}
                    title="Sugerir resposta com IA no seu jeito de falar"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '8px 11px',
                      borderRadius: 20,
                      border: '1px solid var(--dk-bd-d1d7db, #d1d7db)',
                      background: 'var(--dk-bg-ffffff, #ffffff)',
                      color: 'var(--dk-tx-008069, #008069)',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sugerindoChatIa ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    IA
                  </button>

                  <input
                    type="text"
                    value={textoChat}
                    onChange={(e) => setTextoChat(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleEnviarMensagemChat(false);
                      }
                    }}
                    placeholder="Digite uma mensagem"
                    style={{
                      flex: 1,
                      border: 'none',
                      outline: 'none',
                      borderRadius: 24,
                      background: 'var(--dk-bg-ffffff, #ffffff)',
                      padding: '10px 16px',
                      fontSize: 13.5,
                      color: 'var(--dk-tx-111b21, #111b21)',
                    }}
                  />

                  <button
                    type="button"
                    disabled={enviandoChat || !textoChat.trim()}
                    onClick={() => handleEnviarMensagemChat(true)}
                    title="Enviar como áudio (voz)"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      border: 'none',
                      background: textoChat.trim() ? 'var(--dk-bg-e7fce3, #e7fce3)' : 'transparent',
                      color: textoChat.trim() ? 'var(--dk-tx-008069, #008069)' : 'var(--dk-tx-8696a0, #8696a0)',
                      cursor: textoChat.trim() ? 'pointer' : 'default',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Mic size={18} />
                  </button>

                  <button
                    type="button"
                    disabled={enviandoChat || !textoChat.trim()}
                    onClick={() => handleEnviarMensagemChat(false)}
                    title="Enviar mensagem"
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: '50%',
                      border: 'none',
                      background: textoChat.trim() ? '#00a884' : 'var(--dk-bg-d1d7db, #d1d7db)',
                      color: '#ffffff',
                      cursor: textoChat.trim() ? 'pointer' : 'default',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {enviandoChat ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
                  </button>
                </div>
              </>
            )}
          </div>
          )}
        </div>
      )}

      {/* ABA 1: TRIAGEM & RESUMOS */}
      {aba === 'triagem' && (
        <div className="nfse-workbench-frame" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { k: 'todos', label: 'Todos' },
                { k: 'pendente', label: 'Pendentes' },
                { k: 'enviado_auto', label: 'Respondidos Auto' },
                { k: 'aprovado_manual', label: 'Aprovados' },
                { k: 'ignorado', label: 'Ignorados' },
              ].map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => setFiltroStatus(f.k)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: filtroStatus === f.k ? '1px solid var(--accent)' : '1px solid var(--border)',
                    background: filtroStatus === f.k ? 'rgba(96, 0, 0, 0.08)' : 'var(--bg-card2)',
                    color: filtroStatus === f.k ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              {triagens.length} registro(s)
            </span>
          </div>

          {carregando ? (
            <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13.5 }}>
              Carregando triagem...
            </div>
          ) : triagens.length === 0 ? (
            <div
              style={{
                padding: '38px 20px',
                textAlign: 'center',
                border: '1px dashed var(--border)',
                borderRadius: 12,
                background: 'var(--bg-card2)',
              }}
            >
              <Bot size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
              <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                Nenhuma mensagem triada ainda
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Conecte seu WhatsApp pessoal acima ou use a aba <strong>Testar Secretária</strong> para simular como a IA vai atuar.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {triagens.map((item) => {
                const urg = URGENCIA_BADGE[item.urgencia] || URGENCIA_BADGE.media;
                const textoDraft = rascunhosEditados[item.id] ?? item.rascunhoResposta;
                const pendente = item.status === 'pendente';

                return (
                  <div
                    key={item.id}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      padding: 16,
                      background: 'var(--bg-card)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    {/* Topo do card */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 14.5, color: 'var(--text-primary)' }}>
                          {item.senderName}
                        </strong>
                        {item.ehGrupo && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 600,
                              background: 'rgba(124, 58, 237, 0.1)',
                              color: 'var(--dk-tx-6d28d9, #6d28d9)',
                            }}
                          >
                            <Users size={11} />
                            Grupo {item.mencionouVoce ? '· Menção' : ''}
                          </span>
                        )}
                        {item.ehAudio && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 600,
                              background: 'rgba(14, 165, 233, 0.12)',
                              color: 'var(--dk-tx-0369a1, #0369a1)',
                            }}
                          >
                            <Mic size={11} />
                            Áudio transcrito
                          </span>
                        )}
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                            background: urg.bg,
                            color: urg.color,
                          }}
                        >
                          {urg.label}
                        </span>
                        <span
                          style={{
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 600,
                            background: 'var(--bg-card2)',
                            color: 'var(--text-secondary)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          {item.categoria}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                        <span>{formatarHoraRelativa(item.createdAt)}</span>
                        {item.status === 'enviado_auto' && (
                          <span style={{ color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> Respondido Auto
                          </span>
                        )}
                        {item.status === 'aprovado_manual' && (
                          <span style={{ color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> Enviado
                          </span>
                        )}
                        {item.status === 'respondido_manual' && (
                          <span style={{ color: 'var(--dk-tx-0369a1, #0369a1)', fontWeight: 700 }}>Respondido por você</span>
                        )}
                        {item.status === 'ignorado' && (
                          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Ignorado</span>
                        )}
                      </div>
                    </div>

                    {/* Resumo IA + Mensagem original */}
                    <div
                      style={{
                        background: 'var(--bg-card2)',
                        borderRadius: 9,
                        padding: '10px 12px',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Sparkles size={13} style={{ color: 'var(--accent)' }} />
                        Resumo: {item.resumo}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 6, whiteSpace: 'pre-wrap' }}>
                        “{item.transcricaoAudio || item.mensagemOriginal}”
                      </div>
                    </div>

                    {/* Compromisso detectado */}
                    {item.compromissoSugerido && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: 10,
                          padding: '10px 12px',
                          borderRadius: 9,
                          background: 'rgba(96, 0, 0, 0.05)',
                          border: '1px solid rgba(96, 0, 0, 0.2)',
                        }}
                      >
                        <div style={{ fontSize: 13, color: 'var(--text-primary)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <div>
                            <strong>Compromisso detectado:</strong> {item.compromissoSugerido.titulo}
                            {item.compromissoSugerido.data ? ` · ${item.compromissoSugerido.data}` : ''}
                            {item.compromissoSugerido.horario ? ` às ${item.compromissoSugerido.horario}` : ''}
                          </div>
                          {item.compromissoSugerido.disponivel === true && (
                            <span style={{ fontSize: 12, color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600 }}>
                              ✓ Horário livre na sua agenda
                            </span>
                          )}
                          {item.compromissoSugerido.disponivel === false && (
                            <span style={{ fontSize: 12, color: 'var(--dk-tx-b45309, #b45309)', fontWeight: 600 }}>
                              ⚠ Conflito: {item.compromissoSugerido.conflito || 'horário ocupado'}
                              {item.compromissoSugerido.horariosLivres?.length
                                ? ` · Livres no dia: ${item.compromissoSugerido.horariosLivres.join(', ')}`
                                : ''}
                            </span>
                          )}
                        </div>
                        {item.compromissoCriadoId ? (
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={13} /> Agendado na Agenda
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={agendandoId === item.id}
                            onClick={() => handleCriarCompromisso(item)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 10px' }}
                          >
                            {agendandoId === item.id ? <Loader2 size={12} className="animate-spin" /> : <CalendarPlus size={13} />}
                            {googleCalendarConectado ? 'Agendar (Sistema + Google)' : 'Agendar na Agenda'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Rascunho editável (quando pendente) ou resposta enviada */}
                    {pendente ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                          Rascunho sugerido pela secretária (edite se quiser antes de enviar):
                        </label>
                        <textarea
                          className="form-control"
                          rows={2}
                          value={textoDraft}
                          onChange={(e) =>
                            setRascunhosEditados((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          style={{ fontSize: 13.5, resize: 'vertical' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleIgnorar(item.id)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}
                          >
                            <XCircle size={13} />
                            Ignorar
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={enviandoId === item.id}
                            onClick={() => handleAprovarEnviar(item, true)}
                            title="Sintetizar e enviar esta resposta como mensagem de voz (áudio)"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}
                          >
                            <Volume2 size={13} />
                            Enviar Áudio
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={enviandoId === item.id}
                            onClick={() => handleAprovarEnviar(item, false)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontSize: 13,
                              background: '#15803d',
                              borderColor: '#15803d',
                            }}
                          >
                            {enviandoId === item.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <WhatsAppIcon size={14} color="#ffffff" />
                            )}
                            Aprovar e Enviar
                          </button>
                        </div>
                      </div>
                    ) : (
                      item.respostaEnviada && (
                        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: '6px 10px', borderLeft: '3px solid #16a34a', background: 'rgba(22, 163, 74, 0.04)' }}>
                          <strong>Resposta enviada:</strong> {item.respostaEnviada}
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA COMERCIAL & PROSPECÇÃO ANTI-BAN */}
      {aba === 'comercial' && (
        <div className="nfse-workbench-frame" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Comercial & Prospecção Inteligente (Anti-Ban)
              </h3>
              <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                Chame dezenas de contatos respeitando limite seguro por minuto com variação aleatória e personalização por IA. Quando o lead responder, a IA continua o atendimento comercial e agenda na sua Google Agenda.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
              <span style={{ padding: '4px 10px', borderRadius: 999, background: 'var(--bg-card2)', border: '1px solid var(--border)' }}>
                Na fila: {leadsComercial.filter((l) => l.status === 'fila').length}
              </span>
              <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(37, 99, 235, 0.1)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>
                Enviados: {leadsComercial.filter((l) => l.status === 'enviado').length}
              </span>
              <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(22, 163, 74, 0.12)', color: 'var(--dk-tx-15803d, #15803d)' }}>
                Responderam: {leadsComercial.filter((l) => ['respondeu', 'qualificado', 'agendado'].includes(l.status)).length}
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 14 }}>
            {/* Coluna 1: Importar lista de contatos */}
            <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                <UserPlus size={15} style={{ color: 'var(--accent)' }} />
                1. Adicionar lista de contatos / leads
              </div>
              <textarea
                className="form-control"
                rows={5}
                value={listaLeadsTexto}
                onChange={(e) => setListaLeadsTexto(e.target.value)}
                placeholder={'Cole um contato por linha:\nJoão Silva, 46999998888, Metalúrgica Alfa\nMaria Souza, 46988887777, Clínica Vida\n46991112222'}
                style={{ fontSize: 13, fontFamily: 'inherit', resize: 'vertical' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Formato: Nome, Telefone, Empresa (deduplicado automaticamente)
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={importandoLeads || disparoAtivo}
                  onClick={handleImportarLeads}
                  style={{ fontSize: 12.5, padding: '6px 12px', whiteSpace: 'nowrap' }}
                >
                  {importandoLeads ? 'Importando...' : 'Adicionar à fila'}
                </button>
              </div>
            </div>

            {/* Coluna 2: Mensagem + Controle Anti-Ban */}
            <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                  2. Abordagem comercial & proteção anti-ban
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Variáveis: {'{{nome}}'}, {'{{empresa}}'}
                </span>
              </div>
              <textarea
                className="form-control"
                rows={3}
                value={templateComercial}
                disabled={disparoAtivo}
                onChange={(e) => setTemplateComercial(e.target.value)}
                style={{ fontSize: 13, resize: 'vertical' }}
              />

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12.5 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={personalizarIaComercial}
                    disabled={disparoAtivo}
                    onChange={(e) => setPersonalizarIaComercial(e.target.checked)}
                  />
                  Variar texto com IA (anti-spam)
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={enviarAudioComercial}
                    disabled={disparoAtivo}
                    onChange={(e) => setEnviarAudioComercial(e.target.checked)}
                  />
                  Enviar por Áudio (voz)
                </label>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                    Limite/min:
                  </label>
                  <select
                    className="form-control"
                    value={msgsPorMinuto}
                    disabled={disparoAtivo}
                    onChange={(e) => setMsgsPorMinuto(Number(e.target.value))}
                    style={{ width: 'auto', fontSize: 12.5, padding: '4px 8px' }}
                  >
                    <option value={1}>1 msg/min (ultraseguro · ~60s)</option>
                    <option value={2}>2 msgs/min (recomendado · ~30s)</option>
                    <option value={3}>3 msgs/min (moderado · ~20s)</option>
                    <option value={4}>4 msgs/min (~15s)</option>
                    <option value={6}>6 msgs/min (máx. permitido · ~10s)</option>
                  </select>
                </div>

                {disparoAtivo ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={pararDisparoComercial}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}
                  >
                    <Pause size={14} />
                    Pausar disparo{contagemProximoEnvio > 0 ? ` (${contagemProximoEnvio}s)` : ''}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={leadsComercial.filter((l) => l.status === 'fila').length === 0}
                    onClick={iniciarDisparoComercial}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 13,
                      fontWeight: 700,
                      background: '#15803d',
                      borderColor: '#15803d',
                    }}
                  >
                    <Play size={14} />
                    Iniciar disparo seguro
                  </button>
                )}
              </div>

              {ultimoLogDisparo && (
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 10px' }}>
                  {ultimoLogDisparo}
                  {contagemProximoEnvio > 0 ? ` · Próximo em ${contagemProximoEnvio}s` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Bloco Automação Diária: Pesquisa B2B + Follow-up D+2/D+5/D+10 + Briefing + Passagem de bastão */}
          {automacaoConfig && (
            <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Search size={16} style={{ color: 'var(--accent)' }} />
                  <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                    Pesquisa Diária B2B, Follow-ups (D+2 / D+5 / D+10) & Briefing Executivo
                  </strong>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={pesquisandoAgora}
                    onClick={handlePesquisarAgora}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 10px' }}
                  >
                    {pesquisandoAgora ? <Loader2 size={12} className="animate-spin" /> : <Search size={12} />}
                    {pesquisandoAgora ? 'Pesquisando...' : 'Pesquisar leads agora'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={rodandoFollowup}
                    onClick={handleRodarFollowupAgora}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 10px' }}
                  >
                    {rodandoFollowup ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                    Rodar follow-up
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={enviandoBriefing}
                    onClick={handleEnviarBriefingAgora}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 10px' }}
                  >
                    {enviandoBriefing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    Enviar briefing hoje
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12.5 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={automacaoConfig.pesquisaAtiva}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, pesquisaAtiva: e.target.checked })}
                  />
                  Pesquisa & prospecção diária automática ativa
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={automacaoConfig.followupAtivo}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, followupAtivo: e.target.checked })}
                  />
                  Follow-ups automáticos (D+2, D+5, D+10) se não responder
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={automacaoConfig.resumoDiarioAtivo}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, resumoDiarioAtivo: e.target.checked })}
                  />
                  Briefing executivo diário no WhatsApp
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                <div>
                  <label className="form-label" style={{ fontSize: 11.5 }}>Cidades / Região para pesquisar</label>
                  <input
                    className="form-control"
                    value={automacaoConfig.cidades}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, cidades: e.target.value })}
                    placeholder="Ex: Pato Branco PR, Francisco Beltrão PR"
                    style={{ fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11.5 }}>Segmentos / Nichos alvo</label>
                  <input
                    className="form-control"
                    value={automacaoConfig.segmentos}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, segmentos: e.target.value })}
                    placeholder="Ex: Indústria, Clínica, Construtora"
                    style={{ fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11.5 }}>Teto diário (novos/dia · anti-ban)</label>
                  <input
                    type="number"
                    min={5}
                    max={50}
                    className="form-control"
                    value={automacaoConfig.limiteDiario}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, limiteDiario: Number(e.target.value) })}
                    style={{ fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11.5 }}>WhatsApp para Briefing Diário</label>
                  <input
                    className="form-control"
                    value={automacaoConfig.resumoDiarioTelefone}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, resumoDiarioTelefone: e.target.value })}
                    placeholder="Ex: 46999990000"
                    style={{ fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11.5 }}>Horário do Briefing</label>
                  <input
                    type="time"
                    className="form-control"
                    value={automacaoConfig.resumoDiarioHora}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, resumoDiarioHora: e.target.value })}
                    style={{ fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 11.5 }}>Pausa IA ao responder manual (horas)</label>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    className="form-control"
                    value={automacaoConfig.pausaManualHoras}
                    onChange={(e) => setAutomacaoConfig({ ...automacaoConfig, pausaManualHoras: Number(e.target.value) })}
                    style={{ fontSize: 12.5 }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Proteções ativas: validação de WhatsApp antes de enviar · bloqueio automático de clientes cadastrados · opt-out automático ("não tenho interesse") · passagem de bastão {automacaoConfig.pausaManualHoras}h.
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={salvandoAutomacao}
                  onClick={handleSalvarAutomacao}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, padding: '6px 14px' }}
                >
                  <Save size={13} />
                  {salvandoAutomacao ? 'Salvando...' : 'Salvar automação diária'}
                </button>
              </div>
            </div>
          )}

          {/* Lista "Não Chamar" (Blacklist) */}
          <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Ban size={15} style={{ color: 'var(--dk-tx-b91c1c, #b91c1c)' }} />
                <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                  Lista "Não Chamar" — Blacklist ({blacklist.length})
                </strong>
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Clientes já cadastrados no sistema já são bloqueados automaticamente.
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr 1fr auto', gap: 8, alignItems: 'center' }}>
              <select
                className="form-control"
                value={blTipo}
                onChange={(e) => setBlTipo(e.target.value as TipoBlacklist)}
                style={{ fontSize: 12.5 }}
              >
                <option value="telefone">Telefone</option>
                <option value="empresa">Empresa</option>
                <option value="cnpj">CNPJ</option>
              </select>
              <input
                className="form-control"
                value={blValor}
                onChange={(e) => setBlValor(e.target.value)}
                placeholder={blTipo === 'telefone' ? 'Ex: 46999998888' : blTipo === 'cnpj' ? 'CNPJ' : 'Nome da empresa'}
                style={{ fontSize: 12.5 }}
              />
              <input
                className="form-control"
                value={blMotivo}
                onChange={(e) => setBlMotivo(e.target.value)}
                placeholder="Motivo (opcional: ex. amigo, já atendido, concorrente)"
                style={{ fontSize: 12.5 }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={salvandoBl}
                onClick={() => handleAdicionarBlacklist()}
                style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}
              >
                {salvandoBl ? '...' : 'Bloquear'}
              </button>
            </div>

            {blacklist.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {blacklist.map((b) => (
                  <span
                    key={b.id}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '4px 10px',
                      borderRadius: 999,
                      fontSize: 12,
                      background: b.origem === 'opt_out' ? 'rgba(220, 38, 38, 0.1)' : 'var(--bg-card)',
                      border: '1px solid var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <strong>{b.tipo === 'telefone' ? '📱' : b.tipo === 'cnpj' ? '🧾' : '🏢'} {b.valor}</strong>
                    {b.origem === 'opt_out' && <span style={{ color: 'var(--dk-tx-b91c1c, #b91c1c)', fontWeight: 700 }}>(Opt-out)</span>}
                    {b.motivo && <span style={{ color: 'var(--text-muted)' }}>· {b.motivo}</span>}
                    <button
                      type="button"
                      onClick={() => handleRemoverBlacklist(b.id)}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, lineHeight: 1 }}
                      title="Remover da blacklist"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Lista / Funil de Leads */}
          {leadsComercial.length > 0 && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '9px 14px', background: 'var(--bg-card2)', borderBottom: '1px solid var(--border)', fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                Fila e Funil Comercial ({leadsComercial.length} contatos)
              </div>
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                {leadsComercial.map((lead) => (
                  <div
                    key={lead.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(160px, 1.2fr) 130px 140px 32px 32px',
                      gap: 8,
                      alignItems: 'center',
                      padding: '9px 14px',
                      borderBottom: '1px solid var(--border)',
                      background: lead.status === 'respondeu' || lead.status === 'agendado' ? 'rgba(22, 163, 74, 0.05)' : 'var(--bg-card)',
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lead.nome}
                        {lead.empresa ? <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}> · {lead.empresa}</span> : ''}
                      </div>
                      {lead.erro && <div style={{ fontSize: 11.5, color: 'var(--dk-tx-dc2626, #dc2626)' }}>{lead.erro}</div>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{lead.telefone}</div>
                    <select
                      className="form-control"
                      value={lead.status}
                      onChange={(e) => handleAlterarStatusLead(lead.id, e.target.value as StatusLeadComercial)}
                      style={{ fontSize: 12, padding: '4px 6px' }}
                    >
                      <option value="fila">Na fila</option>
                      <option value="enviado">Enviado</option>
                      <option value="respondeu">Respondeu</option>
                      <option value="qualificado">Qualificado</option>
                      <option value="agendado">Agendado</option>
                      <option value="pausado">Pausado</option>
                      <option value="erro">Erro</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        handleAdicionarBlacklist({
                          tipo: 'telefone',
                          valor: lead.telefone,
                          motivo: lead.empresa || lead.nome,
                        })
                      }
                      title="Mover para lista Não Chamar (nunca mais prospectar)"
                      style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer', padding: 4 }}
                    >
                      <Ban size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoverLead(lead.id)}
                      title="Remover contato"
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 4 }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 2: REGRAS POR CONTATO & GRUPO */}
      {aba === 'regras' && (
        <div className="nfse-workbench-frame" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              Regras por Contato ou Grupo
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Defina quem pode receber resposta automática, quem fica só em resumo/rascunho e quem a IA deve ignorar (família/VIP).
            </p>
          </div>

          <div
            style={{
              background: 'var(--bg-card2)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className={tipoRegraForm === 'contato' ? 'btn btn-primary' : 'btn btn-secondary'}
                onClick={() => {
                  setTipoRegraForm('contato');
                  setRegraAlvo('');
                  setRegraAcao('auto');
                }}
                style={{ fontSize: 12.5, padding: '6px 12px' }}
              >
                Contato Privado
              </button>
              <button
                type="button"
                className={tipoRegraForm === 'grupo' ? 'btn btn-primary' : 'btn btn-secondary'}
                onClick={() => {
                  setTipoRegraForm('grupo');
                  setRegraAlvo('');
                  setRegraAcao('responder_mencao');
                }}
                style={{ fontSize: 12.5, padding: '6px 12px' }}
              >
                Grupo WhatsApp
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {tipoRegraForm === 'contato' ? (
                <>
                  <div>
                    <label className="form-label" style={{ fontSize: 12 }}>Telefone com DDD *</label>
                    <input
                      className="form-control"
                      placeholder="Ex: 46999998888"
                      value={regraAlvo}
                      onChange={(e) => setRegraAlvo(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: 12 }}>Nome do contato</label>
                    <input
                      className="form-control"
                      placeholder="Ex: Esposa, Sócio, Cliente X"
                      value={regraNome}
                      onChange={(e) => setRegraNome(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <div style={{ gridColumn: 'span 2' }}>
                  <label className="form-label" style={{ fontSize: 12 }}>Grupo do seu WhatsApp Pessoal *</label>
                  <select
                    className="form-control"
                    value={regraAlvo}
                    onChange={(e) => {
                      const jid = e.target.value;
                      setRegraAlvo(jid);
                      const found = grupos.find((g) => g.jid === jid);
                      if (found) setRegraNome(found.nome);
                    }}
                  >
                    <option value="">— Selecione um grupo ({grupos.length} disponível(is)) —</option>
                    {grupos.map((g) => (
                      <option key={g.jid} value={g.jid}>
                        {g.nome}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="form-label" style={{ fontSize: 12 }}>Comportamento *</label>
                <select
                  className="form-control"
                  value={regraAcao}
                  onChange={(e) => setRegraAcao(e.target.value as AcaoRegraWhatsPessoal)}
                >
                  {tipoRegraForm === 'contato' ? (
                    <>
                      <option value="auto">Responder automático (cliente/externo)</option>
                      <option value="equipe_escritorio">🏢 Equipe do Escritório (responder automático · tom interno)</option>
                      <option value="equipe_rascunho">🏢 Equipe do Escritório (só rascunhar · tom interno)</option>
                      <option value="familia_auto">❤️ Família (responder automático · tom familiar)</option>
                      <option value="familia_rascunho">❤️ Família (só rascunhar · tom familiar)</option>
                      <option value="rascunho">Só resumir / rascunhar</option>
                      <option value="ignorar">Ignorar (não atuar)</option>
                    </>
                  ) : (
                    <>
                      <option value="responder_mencao">Responder se mencionar você</option>
                      <option value="equipe_escritorio">🏢 Grupo do Escritório (responder menção · tom interno)</option>
                      <option value="equipe_rascunho">🏢 Grupo do Escritório (só monitorar · tom interno)</option>
                      <option value="familia_auto">❤️ Grupo da Família (responder menção · tom familiar)</option>
                      <option value="familia_rascunho">❤️ Grupo da Família (só monitorar · tom familiar)</option>
                      <option value="monitorar_mencao">Só monitorar e resumir menção</option>
                      <option value="ignorar">Ignorar grupo completamente</option>
                    </>
                  )}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
              <div>
                <label className="form-label" style={{ fontSize: 12 }}>
                  Vincular a Empresa da Consultoria (opcional — permite a IA consultar lançamentos deste cliente)
                </label>
                <select
                  className="form-control"
                  value={regraEmpresaId}
                  onChange={(e) => setRegraEmpresaId(e.target.value)}
                >
                  <option value="">— Não vincular a nenhuma empresa —</option>
                  {empresas.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }}>
                  Instrução específica para a IA (opcional)
                </label>
                <input
                  className="form-control"
                  placeholder="Ex: Tratar com formalidade / Avisar que retorno após as 18h"
                  value={regraInstrucao}
                  onChange={(e) => setRegraInstrucao(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={salvandoRegra}
                onClick={handleSalvarRegra}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
              >
                <Save size={14} />
                {salvandoRegra ? 'Salvando...' : 'Adicionar / Atualizar regra'}
              </button>
            </div>
          </div>

          {regras.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>
              Nenhuma regra individual cadastrada ainda. Todos os contatos seguem a configuração geral.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {regras.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-card)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      {r.ehGrupo ? '👥 ' : '👤 '}
                      {r.nomeAlvo}{' '}
                      <span style={{ fontWeight: 500, fontSize: 12, color: 'var(--text-muted)' }}>
                        ({r.alvoJid})
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      <strong>{ACAO_LABEL[r.acao] || r.acao}</strong>
                      {r.empresaId && (
                        <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                          {' · '}🏢 {empresas.find((e) => e.id === r.empresaId)?.nome || 'Empresa vinculada'}
                        </span>
                      )}
                      {r.instrucaoExtra ? ` · ${r.instrucaoExtra}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => handleRemoverRegra(r.id)}
                    style={{ padding: '5px 8px' }}
                    title="Remover regra"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: CONFIGURAÇÃO DA IA */}
      {aba === 'config' && config && (
        <div className="nfse-workbench-frame" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Bloco DNA de Escrita Aprendido automaticamente do WhatsApp */}
          <div
            style={{
              background: 'var(--bg-card2)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={16} style={{ color: 'var(--accent)' }} />
                <div>
                  <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                    Meu Jeito de Falar (DNA aprendido das suas mensagens enviadas)
                  </strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Ao conectar o WhatsApp, a IA lê automaticamente seu histórico de mensagens enviadas para aprender seu vocabulário, saudações, tamanho das frases e jeito de atender.
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {perfilEstilo.perfil && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={perfilEstilo.ativo}
                      onChange={(e) => handleTogglePerfilEstilo(e.target.checked)}
                    />
                    Ativo
                  </label>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={aprendendoEstilo}
                  onClick={handleAprenderEstiloAgora}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, padding: '6px 12px' }}
                >
                  {aprendendoEstilo ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                  {aprendendoEstilo
                    ? 'Analisando seu histórico...'
                    : perfilEstilo.perfil
                      ? 'Reaprender meu jeito'
                      : 'Aprender meu jeito agora'}
                </button>
              </div>
            </div>

            {perfilEstilo.perfil ? (
              <div
                style={{
                  background: 'var(--bg-card)',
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
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>
                    ✓ Aprendido de {perfilEstilo.perfil.mensagensAnalisadas} mensagens reais enviadas por você
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Atualizado em {formatarHoraRelativa(perfilEstilo.perfil.atualizadoEm)}
                  </span>
                </div>
                <div><strong>Estilo geral:</strong> {perfilEstilo.perfil.resumoEstilo}</div>
                {perfilEstilo.perfil.saudacoes?.length > 0 && (
                  <div><strong>Saudações típicas:</strong> {perfilEstilo.perfil.saudacoes.join(' · ')}</div>
                )}
                {perfilEstilo.perfil.expressoesTipicas?.length > 0 && (
                  <div><strong>Expressões que você usa:</strong> {perfilEstilo.perfil.expressoesTipicas.join(' · ')}</div>
                )}
                {perfilEstilo.perfil.usoEmojis && (
                  <div><strong>Emojis:</strong> {perfilEstilo.perfil.usoEmojis}</div>
                )}
                {perfilEstilo.perfil.jeitoComercial && (
                  <div><strong>Jeito comercial / atendimento:</strong> {perfilEstilo.perfil.jeitoComercial}</div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Assim que você conectar seu WhatsApp pessoal (e o histórico sincronizar), o aprendizado roda sozinho com retentativas automáticas (10s / 35s / 75s) e continua aprendendo com cada mensagem que você envia pelo celular.
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                Opcional — quer acelerar? Cole mensagens suas ou uma conversa exportada do WhatsApp (.txt) e clique em Aprender/Reaprender:
              </label>
              <textarea
                className="form-control"
                rows={2}
                value={exemplosEstiloTexto}
                onChange={(e) => setExemplosEstiloTexto(e.target.value)}
                placeholder={'Ex:\nOpa, tudo certo! Olhei aqui e te mando já\nFechado, combinado amanhã às 15h 👍'}
                style={{ fontSize: 12.5, resize: 'vertical' }}
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
            <div>
              <label className="form-label">Seu nome (como as pessoas te chamam)</label>
              <input
                className="form-control"
                placeholder="Ex: Cielo"
                value={config.nomeDono}
                onChange={(e) => setConfig({ ...config, nomeDono: e.target.value })}
              />
            </div>

            <div>
              <label className="form-label">Palavras/apelidos que disparam menção em grupos</label>
              <input
                className="form-control"
                placeholder="Ex: Cielo, chefe, financeiro (separados por vírgula)"
                value={config.palavrasMencao}
                onChange={(e) => setConfig({ ...config, palavrasMencao: e.target.value })}
              />
            </div>

            <div>
              <label className="form-label">Comportamento padrão em Grupos (quando te mencionam)</label>
              <select
                className="form-control"
                value={config.gruposModoPadrao}
                onChange={(e) =>
                  setConfig({ ...config, gruposModoPadrao: e.target.value as ModoGrupoPadrao })
                }
              >
                <option value="monitorar_mencao">Apenas monitorar, resumir e gerar rascunho</option>
                <option value="responder_mencao">Responder automaticamente quando te mencionarem</option>
                <option value="ignorar">Ignorar grupos por padrão</option>
              </select>
            </div>

            <div>
              <label className="form-label">Assinatura opcional nas respostas automáticas</label>
              <input
                className="form-control"
                placeholder="Deixe vazio para sem assinatura, ou ex: Assistente do Cielo"
                value={config.assinaturaIa}
                onChange={(e) => setConfig({ ...config, assinaturaIa: e.target.value })}
              />
            </div>

            <div>
              <label className="form-label">Resposta por Áudio (voz do WhatsApp)</label>
              <select
                className="form-control"
                value={config.responderAudioModo || 'espelhar'}
                onChange={(e) =>
                  setConfig({ ...config, responderAudioModo: e.target.value as ModoAudioResposta })
                }
              >
                <option value="espelhar">Espelhar (responde em áudio quando mandarem áudio)</option>
                <option value="sempre">Sempre responder em áudio</option>
                <option value="nunca">Somente texto</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, padding: '10px 14px', borderRadius: 10, background: 'var(--bg-card2)', border: '1px solid var(--border)', fontSize: 13 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={config.modoHumanoAtivo !== false}
                onChange={(e) => setConfig({ ...config, modoHumanoAtivo: e.target.checked })}
              />
              Modo Humano Imperceptível (agrupa mensagens picadas, simula leitura + "digitando...", quebra em balões curtos, remove vícios de IA e guarda memória por contato)
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={config.usarBaseSistema !== false}
                onChange={(e) => setConfig({ ...config, usarBaseSistema: e.target.checked })}
              />
              Usar a Base de Conhecimento da IA já cadastrada no sistema
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={config.comercialAtivo !== false}
                onChange={(e) => setConfig({ ...config, comercialAtivo: e.target.checked })}
              />
              Atendimento Comercial Automático (qualifica leads e conduz para agendar reunião)
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
            <div>
              <label className="form-label" style={{ fontSize: 12 }}>
                Espera para agrupar mensagens picadas (segundos)
              </label>
              <input
                type="number"
                min={0}
                max={30}
                className="form-control"
                value={config.debounceSegundos ?? 15}
                onChange={(e) => setConfig({ ...config, debounceSegundos: Number(e.target.value) })}
              />
            </div>
            <div>
              <label className="form-label" style={{ fontSize: 12 }}>
                Voice ID da sua voz clonada (ElevenLabs · opcional para áudios com sua voz)
              </label>
              <input
                className="form-control"
                placeholder="Deixe vazio para usar a voz padrão do sistema"
                value={config.voiceIdClonado || ''}
                onChange={(e) => setConfig({ ...config, voiceIdClonado: e.target.value })}
              />
            </div>
          </div>

          {config.comercialAtivo !== false && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label className="form-label" style={{ margin: 0 }}>
                  Diretriz do seu Comercial Automático (oferta, serviços e como conduzir para reunião)
                </label>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setConfig({ ...config, comercialPrompt: DEFAULT_COMERCIAL_PROMPT_UI })}
                  style={{ fontSize: 11.5, padding: '4px 10px' }}
                >
                  Restaurar padrão comercial
                </button>
              </div>
              <textarea
                className="form-control"
                rows={3}
                value={config.comercialPrompt || DEFAULT_COMERCIAL_PROMPT_UI}
                onChange={(e) => setConfig({ ...config, comercialPrompt: e.target.value })}
                style={{ fontSize: 13 }}
              />
            </div>
          )}

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
              <label className="form-label" style={{ margin: 0 }}>
                🏢 Tratamento diferenciado para Equipe do Escritório (contatos/grupos marcados como Equipe na aba Regras)
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfig({ ...config, equipePrompt: DEFAULT_EQUIPE_PROMPT_UI })}
                style={{ fontSize: 11.5, padding: '4px 10px' }}
              >
                Restaurar padrão equipe
              </button>
            </div>
            <textarea
              className="form-control"
              rows={3}
              value={config.equipePrompt || DEFAULT_EQUIPE_PROMPT_UI}
              onChange={(e) => setConfig({ ...config, equipePrompt: e.target.value })}
              style={{ fontSize: 13 }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
              <label className="form-label" style={{ margin: 0 }}>
                ❤️ Tratamento diferenciado para Família (contatos/grupos marcados como Família na aba Regras)
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfig({ ...config, familiaPrompt: DEFAULT_FAMILIA_PROMPT_UI })}
                style={{ fontSize: 11.5, padding: '4px 10px' }}
              >
                Restaurar padrão família
              </button>
            </div>
            <textarea
              className="form-control"
              rows={3}
              value={config.familiaPrompt || DEFAULT_FAMILIA_PROMPT_UI}
              onChange={(e) => setConfig({ ...config, familiaPrompt: e.target.value })}
              style={{ fontSize: 13 }}
            />
          </div>

          {/* Horário comercial */}
          <div
            style={{
              background: 'var(--bg-card2)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              <Clock size={15} style={{ color: 'var(--accent)' }} />
              Horário comercial & Modo Híbrido
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={false} disabled readOnly />
              No Modo Híbrido, a IA só responde sozinha para contatos marcados como 🤖 Auto (ou Equipe/Família com resposta automática) e para leads da prospecção. Os demais contatos, a qualquer hora, ficam como rascunho para sua aprovação.
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <div>
                <label className="form-label" style={{ fontSize: 12 }}>Início</label>
                <input
                  type="time"
                  className="form-control"
                  value={config.horarioInicio}
                  onChange={(e) => setConfig({ ...config, horarioInicio: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }}>Fim</label>
                <input
                  type="time"
                  className="form-control"
                  value={config.horarioFim}
                  onChange={(e) => setConfig({ ...config, horarioFim: e.target.value })}
                />
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }}>Dias úteis</label>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {DIAS_SEMANA.map((d) => {
                    const ativo = config.diasSemana.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          const next = ativo
                            ? config.diasSemana.filter((x) => x !== d.id)
                            : [...config.diasSemana, d.id].sort();
                          setConfig({ ...config, diasSemana: next });
                        }}
                        style={{
                          padding: '5px 9px',
                          borderRadius: 7,
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          border: ativo ? '1px solid var(--accent)' : '1px solid var(--border)',
                          background: ativo ? 'var(--accent)' : 'var(--bg-card)',
                          color: ativo ? '#fff' : 'var(--text-secondary)',
                        }}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
              <label className="form-label" style={{ margin: 0 }}>
                Tom de voz e instruções da sua IA (base de Consultor Empresarial, Financeiro, Contábil/Fiscal, Reforma Tributária e Escala 5x2 já ativa automaticamente)
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfig({ ...config, personaPrompt: DEFAULT_PERSONA_UI })}
                style={{ fontSize: 11.5, padding: '4px 10px' }}
              >
                Restaurar perfil Consultor Empresarial
              </button>
            </div>
            <textarea
              className="form-control"
              rows={4}
              value={config.personaPrompt}
              onChange={(e) => setConfig({ ...config, personaPrompt: e.target.value })}
              style={{ fontSize: 13.5, lineHeight: 1.5 }}
            />
          </div>

          <div style={{ maxWidth: 360 }}>
            <label className="form-label">Telefone para alerta imediato em mensagens URGENTES (opcional)</label>
            <input
              className="form-control"
              placeholder="Ex: 46999990000"
              value={config.notificarUrgenciaTelefone}
              onChange={(e) => setConfig({ ...config, notificarUrgenciaTelefone: e.target.value })}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={salvandoConfig}
              onClick={() => handleSalvarConfig()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, padding: '9px 18px' }}
            >
              <Save size={14} />
              {salvandoConfig ? 'Salvando...' : 'Salvar configurações'}
            </button>
          </div>
        </div>
      )}

      {/* ABA 4: SIMULADOR */}
      {aba === 'simulador' && (
        <div className="nfse-workbench-frame" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              Testar Secretária IA (Simulador)
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Simule uma mensagem recebida (sem enviar nada de verdade no WhatsApp) para conferir o resumo, urgência, compromisso detectado e resposta sugerida.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <div>
              <label className="form-label" style={{ fontSize: 12 }}>Remetente simulado</label>
              <input
                className="form-control"
                value={simNome}
                onChange={(e) => setSimNome(e.target.value)}
              />
            </div>
            <div>
              <label className="form-label" style={{ fontSize: 12 }}>Simular como cliente da empresa (opcional)</label>
              <select
                className="form-control"
                value={simEmpresaId}
                onChange={(e) => setSimEmpresaId(e.target.value)}
              >
                <option value="">— Contato sem empresa vinculada —</option>
                {empresas.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.nome}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, paddingBottom: 8, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={simEhGrupo} onChange={(e) => setSimEhGrupo(e.target.checked)} />
                É grupo
              </label>
              {simEhGrupo && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={simMencionou} onChange={(e) => setSimMencionou(e.target.checked)} />
                  Te mencionou (@)
                </label>
              )}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={simEhAudio} onChange={(e) => setSimEhAudio(e.target.checked)} />
                Veio em áudio
              </label>
            </div>
          </div>

          <div>
            <label className="form-label" style={{ fontSize: 12 }}>Mensagem recebida</label>
            <textarea
              className="form-control"
              rows={3}
              value={simMensagem}
              onChange={(e) => setSimMensagem(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={simulando}
              onClick={handleSimular}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {simulando ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              {simulando ? 'Analisando...' : 'Simular agora'}
            </button>
          </div>

          {simResultado && (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 16,
                background: 'var(--bg-card2)',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    padding: '3px 10px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 700,
                    background: simResultado.decisao.responderAuto ? 'rgba(22, 163, 74, 0.14)' : 'rgba(217, 119, 6, 0.14)',
                    color: simResultado.decisao.responderAuto ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)',
                  }}
                >
                  {simResultado.decisao.responderAuto
                    ? 'Ação: Responderia automaticamente'
                    : 'Ação: Salvaria na triagem para sua aprovação'}
                </span>
                <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  ({simResultado.decisao.motivo})
                </span>
                {simResultado.analise.fontesUsadas?.googleAgenda && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: 'rgba(37, 99, 235, 0.1)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>
                    <Calendar size={11} /> Google Agenda consultado
                  </span>
                )}
                {simResultado.analise.fontesUsadas?.buscaWeb && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: 'rgba(124, 58, 237, 0.1)', color: 'var(--dk-tx-6d28d9, #6d28d9)' }}>
                    <Globe size={11} /> Busca Web ativa
                  </span>
                )}
                {simResultado.analise.fontesUsadas?.dadosEmpresa && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: 'rgba(96, 0, 0, 0.1)', color: 'var(--accent)' }}>
                    <Building2 size={11} /> Dados de {simResultado.analise.fontesUsadas.dadosEmpresa}
                  </span>
                )}
              </div>

              <div style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                <strong>Resumo:</strong> {simResultado.analise.resumo}
              </div>

              <div style={{ display: 'flex', gap: 8, fontSize: 12.5 }}>
                <span>
                  <strong>Urgência:</strong> {simResultado.analise.urgencia}
                </span>
                <span>·</span>
                <span>
                  <strong>Categoria:</strong> {simResultado.analise.categoria}
                </span>
              </div>

              {simResultado.analise.compromisso && (
                <div
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(96, 0, 0, 0.06)',
                    border: '1px solid rgba(96, 0, 0, 0.2)',
                    fontSize: 13,
                  }}
                >
                  <AlertTriangle size={13} style={{ display: 'inline', marginRight: 6, color: 'var(--accent)' }} />
                  <strong>Compromisso extraído:</strong> {simResultado.analise.compromisso.titulo}
                  {simResultado.analise.compromisso.data ? ` · ${simResultado.analise.compromisso.data}` : ''}
                  {simResultado.analise.compromisso.horario ? ` às ${simResultado.analise.compromisso.horario}` : ''}
                </div>
              )}

              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 9, padding: 12 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                  RESPOSTA SUGERIDA
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>
                  {simResultado.analise.rascunhoResposta}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
