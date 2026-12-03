'use client';
import { useRouter, usePathname } from 'next/navigation';
import { store, User, Empresa } from '../lib/store';
import { useAcessoNfse } from '../lib/nfse/use-acesso-nfse';
import { useState, useEffect, useRef } from 'react';
import BrandLogo from './BrandLogo';
import TwoFactorModal from './TwoFactorModal';
import CommandPalette from './CommandPalette';
import NotificationCenter from './NotificationCenter';
import MobileNavShell from './MobileNavShell';
import EscritorioBrandingModal, { aplicarTemaWhiteLabel, type BrandingState } from './EscritorioBrandingModal';
import {
  Settings, LayoutDashboard, Lightbulb, BrainCircuit, Radar, CalendarDays, Timer,
  NotebookPen, FolderInput, Scale, Target, Wallet, Users, CreditCard, Banknote,
  ReceiptText, Landmark, ClipboardList, Building2, ListTree, Tag, FileText, Mail,
  ShieldCheck, BarChart3, Truck, Car, Fuel, PiggyBank, Building, ScrollText, HardHat, Sprout,
  UserCog, UserSearch, ChevronsLeft, ChevronsRight, Search, Globe, Clock, ChevronDown,
  Bell, LogOut, Handshake, Gem, Briefcase, BookOpen, BarChart2, Calculator, AlertTriangle, Activity, Sliders, Presentation, Inbox, FileSearch, MessageSquare, Gamepad2, Layers, TrendingUp, Swords, HeartHandshake, GitBranch, Network, DollarSign, SmilePlus, Menu, CheckSquare, Palette, type LucideIcon,
} from 'lucide-react';

// Marcador em allowedRoutes que o admin ativa para deixar o usuário SÓ no painel fiscal
// (esconde o Dashboard Financeiro). Precisa ser idêntico ao usado na tela de Usuários.
export const ROTA_SOMENTE_FISCAL = 'somente-painel-fiscal';
export const ROTA_SOMENTE_WHATSAPP = 'somente-whatsapp';
export const ROTA_CONTADOR_TERCEIRO = 'contador-terceiro-nfse';

const getAvatarGradient = (name: string) => {
  const colors = [
    ['#8c1a22', '#52080d'], // wine
    ['#3b82f6', '#1d4ed8'], // blue
    ['#10b981', '#047857'], // green
    ['#f59e0b', '#b45309'], // amber
    ['#8b5cf6', '#6d28d9'], // purple
    ['#ec4899', '#be185d'], // pink
  ];
  const charCodeSum = name.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const [c1, c2] = colors[charCodeSum % colors.length];
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
};

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

const consultorNav: { section: string; items: NavItem[] }[] = [
  {
    section: 'Administrativo',
    items: [
      { label: 'Gestão SaaS (Cadastros & Mov.)', href: '/consultor/saas', icon: Layers, adminOnly: true },
      { label: 'Administrativo', href: '/consultor/administrativo', icon: Settings },
      { label: 'Agenda Semanal', href: '/consultor/agenda', icon: CalendarDays },
      { label: 'Tarefas', href: '/consultor/tarefas', icon: CheckSquare },
      { label: 'Atividades e Tempo', href: '/consultor/atividades', icon: Timer },
      { label: 'Empresas', href: '/consultor/empresas', icon: Building2 },
      { label: 'Usuários', href: '/consultor/usuarios', icon: UserCog },
      { label: 'Atas de Atendimento', href: '/consultor/atas', icon: FileText },
      { label: 'Trilha de Auditoria (Logs)', href: '/consultor/auditoria', icon: ShieldCheck },
      { label: 'Segurança & Auditoria', href: '/consultor/configuracoes-avancadas', icon: ShieldCheck, adminOnly: true },
      { label: 'Frota — Dashboard', href: '/consultor/logistica/dashboard', icon: Truck },
      { label: 'Frota — Veículos', href: '/consultor/logistica/veiculos', icon: Car },
      { label: 'Frota — Gastos', href: '/consultor/logistica/despesas', icon: Fuel },
      { label: 'Frota — Orçamentos', href: '/consultor/logistica/orcamentos', icon: Target },
    ],
  },
  {
    section: 'Financeiro',
    items: [
      { label: 'Fluxograma Financeiro', href: '/consultor/financeiro/fluxograma', icon: GitBranch },
      { label: 'Dashboard Financeiro', href: '/consultor/dashboard', icon: LayoutDashboard },
      { label: 'Dashboard 2 (Fiscal & CNDs)', href: '/consultor/dashboard2', icon: ShieldCheck },
      { label: 'Lançamentos', href: '/consultor/lancamentos', icon: NotebookPen },
      { label: 'Importar OFX', href: '/consultor/importar-ofx', icon: FolderInput },
      { label: 'Contas a Pagar', href: '/consultor/contas-pagar', icon: CreditCard },
      { label: 'Contas a Receber', href: '/consultor/contas-receber', icon: Banknote },
      { label: 'Portadores', href: '/consultor/portadores', icon: Wallet },
      { label: 'Plano de Contas', href: '/consultor/plano-de-contas', icon: ListTree },
      { label: 'Centros de Custo', href: '/consultor/centros-custo', icon: Tag },
      { label: 'Projeção de Caixa', href: '/consultor/projecao-caixa', icon: Activity },
      { label: 'Orçamento', href: '/consultor/orcamento', icon: PiggyBank },
      { label: 'Privilege Léo', href: '/consultor/financas-pessoais', icon: Wallet },
      { label: 'Controle de Obras', href: '/consultor/obras', icon: HardHat },
      { label: 'Agro & LCDPR', href: '/consultor/agro', icon: Sprout },
      { label: 'Relatórios Financeiros', href: '/consultor/relatorios', icon: BarChart3 },
      { label: 'Relatório Mensal (cliente)', href: '/consultor/relatorios/mensal', icon: BarChart3 },
      { label: 'NFS-e / Emissão', href: '/consultor/nfse', icon: ReceiptText },
      { label: 'NF-e Destinadas', href: '/consultor/nfe-destinadas', icon: Inbox },
      { label: 'Carteira & Fechamento', href: '/consultor/carteira', icon: Activity },
      { label: 'Situação Fiscal & CNDs', href: '/consultor/cnd-federal', icon: ShieldCheck },
      { label: 'Comparador de SPED', href: '/consultor/comparador-sped', icon: FileSearch },
    ],
  },
  {
    section: 'Comercial',
    items: [
      { label: 'Fluxograma Comercial (180 Dias)', href: '/consultor/comercial/fluxograma', icon: GitBranch },
      { label: 'Indicadores Comercial (Projeções & Ticket)', href: '/consultor/comercial/indicadores', icon: TrendingUp },
      { label: 'Equipe Comercial (Metas & Remuneração)', href: '/consultor/comercial/equipe', icon: Users },
      { label: 'Curva ABC (Produtos & Clientes)', href: '/consultor/curva-abc', icon: BarChart2 },
      { label: 'Concorrência & Estoque', href: '/consultor/comercial/concorrencia-estoque', icon: Swords },
      { label: 'Pós-Venda & Customer Success', href: '/consultor/comercial/pos-venda', icon: HeartHandshake },
      { label: 'Garimpador de Leads B2B', href: '/consultor/comercial/garimpo-leads', icon: Search },
      { label: 'WhatsApp & Bot IA', href: '/consultor/whatsapp', icon: MessageSquare },
      { label: 'Clientes / Fornecedores', href: '/consultor/clientes', icon: Users },
      { label: 'Diagnóstico 360º', href: '/consultor/diagnostico-360', icon: Radar },
    ],
  },
  {
    section: 'Marketing',
    items: [
      { label: 'Fluxograma & Diagnóstico MKT (360º)', href: '/consultor/marketing/fluxograma', icon: GitBranch },
      { label: 'Plano de Ação Tático (5W2H)', href: '/consultor/marketing/plano-acao', icon: ClipboardList },
      { label: 'Orçamento, Calendário & ROI', href: '/consultor/marketing/orcamento-calendario', icon: CalendarDays },
      { label: 'Disparador de Newsletter', href: '/consultor/newsletter', icon: Mail },
    ],
  },
  {
    section: 'Pessoas',
    items: [
      { label: 'Fluxograma RH & Cargos', href: '/consultor/pessoas/fluxograma', icon: GitBranch },
      { label: 'Organograma & Descritivo', href: '/consultor/pessoas/organograma', icon: Network },
      { label: 'Cargos, Salários & CLT x PJ', href: '/consultor/pessoas/cargos-salarios', icon: DollarSign },
      { label: 'Pesquisa de Clima', href: '/consultor/pessoas/clima', icon: SmilePlus },
      { label: 'Perfil Comportamental', href: '/consultor/perfil-disc', icon: UserSearch },
      { label: 'Quiz Arena (Kahoot)', href: '/consultor/quiz-game', icon: Gamepad2 },
    ],
  },
];

const clienteNav: { section: string; items: NavItem[] }[] = [
  {
    section: 'Visão Geral',
    items: [
      { label: 'Dashboard 2 (Fiscal & CNDs)', href: '/cliente/dashboard2', icon: ShieldCheck },
      { label: 'Dashboard Financeiro', href: '/cliente/dashboard', icon: LayoutDashboard },
      { label: 'Agenda', href: '/cliente/agenda', icon: CalendarDays },
      { label: 'Tarefas', href: '/cliente/tarefas', icon: CheckSquare },
      { label: 'Inteligência Financeira', href: '/cliente/inteligencia', icon: BrainCircuit },
      { label: 'Relatórios', href: '/cliente/relatorios', icon: BarChart3 },
    ],
  },
  {
    section: 'Financeiro',
    items: [
      { label: 'Fluxograma Financeiro', href: '/cliente/financeiro/fluxograma', icon: GitBranch },
      { label: 'Extrato', href: '/cliente/extrato', icon: ScrollText },
      { label: 'Lançamentos', href: '/cliente/lancamentos', icon: NotebookPen },
      { label: 'Contas a Pagar', href: '/cliente/contas-pagar', icon: CreditCard },
      { label: 'Contas a Receber', href: '/cliente/contas-receber', icon: Banknote },
      { label: 'Clientes / Fornecedores', href: '/cliente/clientes', icon: Users },
      { label: 'NF-e Recebidas', href: '/cliente/nfe-destinadas', icon: Inbox },
      { label: 'Privilege Léo', href: '/cliente/financas-pessoais', icon: Wallet },
      { label: 'Controle de Obras', href: '/cliente/obras', icon: HardHat },
      { label: 'Agro & LCDPR', href: '/cliente/agro', icon: Sprout },
      { label: 'Importar OFX', href: '/cliente/importar-ofx', icon: FolderInput },
      { label: 'Contas via ERP', href: '/cliente/contas-erp', icon: Landmark },
      { label: 'Atas de Atendimento', href: '/cliente/atas', icon: FileText },
      { label: 'Políticas Financeiras', href: '/cliente/politicas', icon: ClipboardList },
    ],
  },
  {
    section: 'Logística',
    items: [
      { label: 'Dashboard Frota', href: '/cliente/logistica/dashboard', icon: Truck },
      { label: 'Veículos e Motoristas', href: '/cliente/logistica/veiculos', icon: Car },
      { label: 'Controle de Gastos', href: '/cliente/logistica/despesas', icon: Fuel },
      { label: 'Orçamentos', href: '/cliente/logistica/orcamentos', icon: Target },
    ],
  },
  {
    section: 'Comercial',
    items: [
      { label: 'Fluxograma Comercial (180 Dias)', href: '/cliente/comercial/fluxograma', icon: GitBranch },
      { label: 'Indicadores Comercial', href: '/cliente/comercial/indicadores', icon: TrendingUp },
      { label: 'Equipe Comercial & Metas', href: '/cliente/comercial/equipe', icon: Users },
      { label: 'Concorrência & Estoque', href: '/cliente/comercial/concorrencia-estoque', icon: Swords },
      { label: 'Pós-Venda & CS', href: '/cliente/comercial/pos-venda', icon: HeartHandshake },
      { label: 'Garimpador de Leads B2B', href: '/cliente/comercial/garimpo-leads', icon: Search },
    ],
  },
  {
    section: 'Marketing',
    items: [
      { label: 'Fluxograma & Diagnóstico MKT', href: '/cliente/marketing/fluxograma', icon: GitBranch },
      { label: 'Plano de Ação Tático (5W2H)', href: '/cliente/marketing/plano-acao', icon: ClipboardList },
      { label: 'Orçamento, Calendário & ROI', href: '/cliente/marketing/orcamento-calendario', icon: CalendarDays },
    ],
  },
  {
    section: 'Pessoas',
    items: [
      { label: 'Fluxograma RH & Cargos', href: '/cliente/pessoas/fluxograma', icon: GitBranch },
      { label: 'Organograma & Descritivo', href: '/cliente/pessoas/organograma', icon: Network },
      { label: 'Cargos, Salários & CLT x PJ', href: '/cliente/pessoas/cargos-salarios', icon: DollarSign },
      { label: 'Pesquisa de Clima', href: '/cliente/pessoas/clima', icon: SmilePlus },
    ],
  },
];

const condominioNav: { section: string; items: NavItem[] }[] = [
  {
    section: 'Condomínios',
    items: [
      { label: 'Painel Condomínio', href: '/consultor/condominio', icon: Building },
      { label: 'Importar OFX', href: '/consultor/importar-ofx', icon: FolderInput },
      { label: 'Atas de Reunião', href: '/consultor/atas', icon: FileText },
      { label: 'Portadores / Contas', href: '/consultor/portadores', icon: Wallet },
      { label: 'WhatsApp & Bot IA', href: '/consultor/whatsapp', icon: MessageSquare },
    ],
  },
  {
    section: 'Cadastros',
    items: [
      { label: 'Configurar Condos', href: '/consultor/empresas', icon: Settings },
      { label: 'Usuários Síndicos', href: '/consultor/usuarios', icon: Users },
      { label: 'Plano de Contas', href: '/consultor/plano-de-contas', icon: ListTree },
    ]
  }
];
export default function Sidebar({ role }: { role: 'administrador' | 'consultor' | 'cliente' }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [selectedEmpresa, setSelectedEmpresa] = useState('');
  const [appMode, setAppMode] = useState<'empresarial' | 'condominio'>('empresarial');
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'error' | 'idle'>('idle');
  const [branding, setBranding] = useState<BrandingState | null>(null);
  const [showBrandingModal, setShowBrandingModal] = useState(false);
  const acessoNfse = useAcessoNfse(role === 'cliente');

  // Carrega identidade visual white-label (logo + cores) para contadores parceiros e seus clientes
  useEffect(() => {
    let cancelado = false;
    try {
      const cached = sessionStorage.getItem('cf_brand_whitelabel');
      if (cached) {
        const parsed = JSON.parse(cached) as BrandingState;
        setBranding(parsed);
        aplicarTemaWhiteLabel(parsed);
      }
    } catch {}

    fetch('/api/escritorio/branding', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((d: BrandingState | null) => {
        if (cancelado || !d) return;
        if (d.customizado || d.podeEditar) {
          setBranding(d);
          aplicarTemaWhiteLabel(d);
          try {
            sessionStorage.setItem('cf_brand_whitelabel', JSON.stringify(d));
          } catch {}
        } else {
          setBranding(null);
          aplicarTemaWhiteLabel(null);
          try {
            sessionStorage.removeItem('cf_brand_whitelabel');
          } catch {}
        }
      })
      .catch(() => {});

    return () => { cancelado = true; };
  }, []);

  useEffect(() => {
    // Sincronização de status do banco
    const initialStatus = sessionStorage.getItem('cf_postgres_synced') === 'true' ? 'synced' : 'idle';
    setSyncStatus(initialStatus);

    const handleSyncStatus = (e: Event) => {
      setSyncStatus((e as CustomEvent).detail);
    };
    window.addEventListener('cfSyncStatus', handleSyncStatus);
    return () => window.removeEventListener('cfSyncStatus', handleSyncStatus);
  }, []);

  useEffect(() => {
    // Tema escuro desativado: as telas têm milhares de cores fixas em estilos inline e
    // só uma parte se adaptava (textos escuros sobre fundo escuro, cartões brancos).
    // Quem tinha escolhido o escuro volta ao claro até o tema ser refeito por completo.
    localStorage.removeItem('cf_theme');
    document.documentElement.setAttribute('data-theme', 'light');
  }, []);

  // Estados customizados para Premium UI
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [showProfilePopover, setShowProfilePopover] = useState(false);
  const [showTwoFactorModal, setShowTwoFactorModal] = useState(false);
  const [isSidebarCompact, setIsSidebarCompact] = useState(false);
  const [searchEmpresa, setSearchEmpresa] = useState('');
  const [recentEmpresas, setRecentEmpresas] = useState<string[]>([]);

  // Dropdown atualmente fixado aberto por clique no menu superior
  const [openDropdownSection, setOpenDropdownSection] = useState<string | null>(null);

  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const companyDropdownRef = useRef<HTMLDivElement | null>(null);
  const profilePopoverRef = useRef<HTMLDivElement | null>(null);

  // Fecha menus ao clicar fora
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (sidebarNavRef.current && !sidebarNavRef.current.contains(target)) {
        setOpenDropdownSection(null);
      }
      if (companyDropdownRef.current && !companyDropdownRef.current.contains(target)) {
        setShowCompanyDropdown(false);
      }
      if (profilePopoverRef.current && !profilePopoverRef.current.contains(target)) {
        setShowProfilePopover(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  // Ao mudar de rota, fecha dropdowns abertos
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    const onGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette(prev => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalShortcut);
    return () => window.removeEventListener('keydown', onGlobalShortcut);
  }, []);

  useEffect(() => {
    setOpenDropdownSection(null);
    setShowCompanyDropdown(false);
    setShowProfilePopover(false);
    setShowCommandPalette(false);
    setMobileDrawerOpen(false);
  }, [pathname]);

  // Só um submenu aberto por vez, e nada fica salvo: um submenu que continua aberto
  // cobre a página e bloqueia os cliques nela.
  const timerFecharMenu = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelarFechamentoMenu = () => {
    if (timerFecharMenu.current) clearTimeout(timerFecharMenu.current);
    timerFecharMenu.current = null;
  };
  useEffect(() => cancelarFechamentoMenu, []);

  const handleSectionClick = (sectionName: string) => {
    cancelarFechamentoMenu();
    setOpenDropdownSection(prev => (prev === sectionName ? null : sectionName));
    setShowCompanyDropdown(false);
    setShowProfilePopover(false);
  };

  // Abrir ao passar o mouse só faz sentido com mouse e na barra horizontal; no toque vale o clique.
  const menuAbrePorHover = (e: React.PointerEvent) =>
    e.pointerType === 'mouse' && window.matchMedia('(min-width: 769px)').matches;

  const handleSectionEnter = (e: React.PointerEvent, sectionName: string) => {
    if (!menuAbrePorHover(e)) return;
    cancelarFechamentoMenu();
    setOpenDropdownSection(sectionName);
  };

  // A pequena espera deixa o mouse atravessar o espaço entre o rótulo e o submenu.
  const handleSectionLeave = (e: React.PointerEvent) => {
    if (!menuAbrePorHover(e)) return;
    cancelarFechamentoMenu();
    timerFecharMenu.current = setTimeout(() => setOpenDropdownSection(null), 180);
  };

  useEffect(() => {
    const savedRecents = localStorage.getItem('cf_recent_empresas');
    if (savedRecents) {
      try {
        setRecentEmpresas(JSON.parse(savedRecents));
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cf_sidebar_compact') === 'true';
      setIsSidebarCompact(saved);
      // Dispatch immediately to synchronize outer layouts
      window.dispatchEvent(new CustomEvent('cfSidebarCompactChange', { detail: saved }));
    }
  }, []);

  const toggleCompact = () => {
    const next = !isSidebarCompact;
    setIsSidebarCompact(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('cf_sidebar_compact', String(next));
      window.dispatchEvent(new CustomEvent('cfSidebarCompactChange', { detail: next }));
    }
  };

  const [pendenciasReconciliacao, setPendenciasReconciliacao] = useState(0);

  // Carregar contagem de pendências de conciliação
  useEffect(() => {
    const updatePendencias = () => {
      if (selectedEmpresa) {
        const isGroup = selectedEmpresa.startsWith('grupo:');
        let totalPending = 0;
        if (isGroup) {
          const gName = selectedEmpresa.split(':')[1];
          const emps = store.getEmpresas().filter(e => e.grupoEconomico === gName);
          emps.forEach(emp => {
            const ports = store.getPortadores(emp.id);
            ports.forEach(port => {
              totalPending += store.getOfxPendingTransactions(port.id, emp.id).length;
            });
          });
        } else {
          const ports = store.getPortadores(selectedEmpresa);
          ports.forEach(port => {
            totalPending += store.getOfxPendingTransactions(port.id, selectedEmpresa).length;
          });
        }
        setPendenciasReconciliacao(totalPending);
      }
    };

    updatePendencias();
    window.addEventListener('lancamentoChange', updatePendencias);
    window.addEventListener('empresaChange', updatePendencias);
    return () => {
      window.removeEventListener('lancamentoChange', updatePendencias);
      window.removeEventListener('empresaChange', updatePendencias);
    };
  }, [selectedEmpresa]);

  const activeEmpresa = selectedEmpresa.startsWith('grupo:')
    ? {
        id: selectedEmpresa,
        razaoSocial: `Grupo Consolidado - ${selectedEmpresa.split(':')[1]}`,
        nomeFantasia: `Grupo ${selectedEmpresa.split(':')[1]}`,
        cnpj: '',
        responsavel: '',
        email: '',
        telefone: '',
        createdAt: '',
        logoData: undefined
      }
    : empresas.find(e => e.id === selectedEmpresa);

  const isConsultorOrAdmin = role === 'consultor' || role === 'administrador';

  const selectableEmpresas = Array.from(new Map(empresas.map(e => [e.id, e])).values());

  // Obter grupos econômicos únicos
  const gruposEconomicos = Array.from(new Set(
    selectableEmpresas
      .map(e => e.grupoEconomico)
      .filter((g): g is string => !!g && g.trim() !== '')
  ));

  useEffect(() => {
    const u = store.getCurrentUser();
    setUser(u);
    if (u) {
      const all = store.getEmpresas();
      const allowed = role === 'administrador' ? all : all.filter(e => u.empresaIds?.includes(e.id));
      setEmpresas(allowed);

      const saved = sessionStorage.getItem('cf_empresa_sel');
      let targetId = '';
      if (u.role === 'cliente') {
        // Usuário cliente: NUNCA aceita grupo ou empresa fora da sua lista autorizada
        if (saved && !saved.startsWith('grupo:') && allowed.find(e => e.id === saved)) {
          targetId = saved;
        } else if (allowed.length > 0) {
          targetId = allowed[0].id;
        }
      } else {
        if (saved && (saved.startsWith('grupo:') || allowed.find(e => e.id === saved))) {
          targetId = saved;
        } else if (allowed.length > 0) {
          targetId = allowed[0].id;
        }
      }

      setSelectedEmpresa(targetId);
      if (targetId) {
        sessionStorage.setItem('cf_empresa_sel', targetId);
        const isGroup = targetId.startsWith('grupo:');
        let initialMode: 'empresarial' | 'condominio' = 'empresarial';
        if (!isGroup) {
          const emp = allowed.find(e => e.id === targetId);
          if (emp && emp.tipo === 'condominio') {
            initialMode = 'condominio';
          }
          // cooperativa uses empresarial nav
        }
        setAppMode(initialMode);
        sessionStorage.setItem('cf_app_mode', initialMode);
      } else {
        setAppMode('empresarial');
        sessionStorage.removeItem('cf_app_mode');
      }
    }
  }, [role, isConsultorOrAdmin]);

  const handleModeChange = (mode: 'empresarial' | 'condominio') => {
    setAppMode(mode);
    sessionStorage.setItem('cf_app_mode', mode);
    
    const all = store.getEmpresas();
    const u = store.getCurrentUser();
    if (u) {
      const allowed = isConsultorOrAdmin ? all : all.filter(e => u.empresaIds.includes(e.id));
      const filtered = allowed.filter(e => mode === 'condominio' ? e.tipo === 'condominio' : e.tipo !== 'condominio'); // cooperativa falls into empresarial
      
      if (filtered.length > 0) {
        setSelectedEmpresa(filtered[0].id);
        sessionStorage.setItem('cf_empresa_sel', filtered[0].id);
        window.dispatchEvent(new CustomEvent('empresaChange', { detail: filtered[0].id }));
      } else {
        setSelectedEmpresa('');
        sessionStorage.removeItem('cf_empresa_sel');
        window.dispatchEvent(new CustomEvent('empresaChange', { detail: '' }));
      }
    }
  };

  const handleEmpresaChange = async (id: string) => {
    setSelectedEmpresa(id);
    sessionStorage.setItem('cf_empresa_sel', id);
    // Fecha antes de buscar os dados: o menu não pode ficar parado esperando o servidor.
    setShowCompanyDropdown(false);
    setSearchEmpresa('');

    // Hidratação de dados ao trocar de empresa
    console.log(`[SIDEBAR] Trocando para empresa ${id}, disparando pull remoto...`);
    await store.pullFromServer(id);

    setRecentEmpresas(prev => {
      const newRecents = [id, ...prev.filter(x => x !== id)].slice(0, 3);
      localStorage.setItem('cf_recent_empresas', JSON.stringify(newRecents));
      return newRecents;
    });

    // Auto-detect mode based on selected company type
    const isGroup = id.startsWith('grupo:');
    let nextMode: 'empresarial' | 'condominio' = 'empresarial';
    if (!isGroup) {
      const emp = empresas.find(e => e.id === id);
      if (emp && emp.tipo === 'condominio') {
        nextMode = 'condominio';
      }
      // emp.tipo === 'cooperativa' stays as 'empresarial'
    }
    setAppMode(nextMode);
    sessionStorage.setItem('cf_app_mode', nextMode);

    window.dispatchEvent(new CustomEvent('empresaChange', { detail: id }));
  };

  // Outras telas (ex.: emissores da NFS-e) pedem a troca por aqui, para o seletor não ficar defasado.
  useEffect(() => {
    const selecionar = (e: Event) => handleEmpresaChange((e as CustomEvent<string>).detail);
    window.addEventListener('selecionarEmpresa', selecionar);
    return () => window.removeEventListener('selecionarEmpresa', selecionar);
  });

  const handleLogout = async () => {
    store.setCurrentUser(null);
    aplicarTemaWhiteLabel(null);
    try {
      sessionStorage.removeItem('cf_postgres_synced');
      sessionStorage.removeItem('cf_empresa_sel');
      sessionStorage.removeItem('cf_brand_whitelabel');
    } catch {}
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.push('/');
  };

  // Marcador manual (definido pelo admin na tela de Usuários) para esconder o Dashboard
  // Financeiro e deixar o usuário apenas no painel fiscal. Ausente = mostra os dois (padrão).
  const somenteFiscal = (user?.allowedRoutes || []).includes(ROTA_SOMENTE_FISCAL);
  const somenteWhatsApp = (user?.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP);
  const ehContadorTerceiro = (user?.allowedRoutes || []).includes(ROTA_CONTADOR_TERCEIRO);

  const getFilteredNav = () => {
    if (ehContadorTerceiro) {
      return [
        {
          section: 'Fiscal',
          items: [
            { label: 'Carteira & Fechamento', href: '/consultor/carteira', icon: Activity },
            { label: 'NFS-e / Emissão', href: '/consultor/nfse', icon: ReceiptText },
            { label: 'NF-e Destinadas', href: '/consultor/nfe-destinadas', icon: Inbox },
            { label: 'Controle de Certificados', href: '/consultor/nfe-destinadas?aba=certificados', icon: ShieldCheck },
          ],
        },
      ];
    }

    if (somenteWhatsApp) {
      return [
        {
          section: 'Atendimento',
          items: [
            {
              label: 'WhatsApp & Bot IA',
              href: role === 'cliente' ? '/cliente/whatsapp' : '/consultor/whatsapp',
              icon: MessageSquare,
            },
          ],
        },
      ];
    }

    if (role === 'cliente') {
      const allowedClient = user?.allowedRoutes || [];
      const somenteFinancasPf =
        allowedClient.length > 0 &&
        allowedClient.every(r => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3' || r === '/cliente/obras' || r === '/cliente/agro' || r === '/cliente/logistica');

      if (somenteFinancasPf) {
        return [
          {
            section: 'Finanças Pessoais',
            items: [
              { label: 'Dashboard 3 (Finanças Pessoais)', href: '/cliente/dashboard3', icon: LayoutDashboard },
              { label: 'Privilege Léo', href: '/cliente/financas-pessoais', icon: Wallet },
              ...(allowedClient.includes('/cliente/obras')
                ? [{ label: 'Controle de Obras', href: '/cliente/obras', icon: HardHat }]
                : []),
              ...(allowedClient.includes('/cliente/agro')
                ? [{ label: 'Agro & LCDPR', href: '/cliente/agro', icon: Sprout }]
                : []),
              ...(allowedClient.includes('/cliente/logistica')
                ? [{ label: 'Dashboard Frota', href: '/cliente/logistica/dashboard', icon: Truck }]
                : []),
            ],
          },
        ];
      }

      const temNfseNoUsuario = allowedClient.length === 0 || allowedClient.some(r => r.includes('nfse'));
      const itensVisaoGeral: NavItem[] = [
        { label: 'Dashboard 2 (Fiscal & CNDs)', href: '/cliente/dashboard2', icon: ShieldCheck },
        { label: 'Dashboard Financeiro', href: '/cliente/dashboard', icon: LayoutDashboard },
        { label: 'Dashboard 3 (Finanças Pessoais)', href: '/cliente/dashboard3', icon: Wallet },
        ...(acessoNfse.liberado || temNfseNoUsuario ? [
          { label: 'NFS-e / Emissão', href: '/cliente/nfse', icon: ReceiptText },
          { label: 'Comparador de SPED', href: '/cliente/comparador-sped', icon: FileSearch },
        ] : []),
        { label: 'Agenda', href: '/cliente/agenda', icon: CalendarDays },
        { label: 'Inteligência Financeira', href: '/cliente/inteligencia', icon: BrainCircuit },
        { label: 'Relatórios', href: '/cliente/relatorios', icon: BarChart3 },
      ];

      const navClienteBase = [
        { section: 'Visão Geral', items: itensVisaoGeral },
        ...clienteNav.filter(s => s.section !== 'Visão Geral'),
      ];

      if (allowedClient.length === 0) return navClienteBase;
      return navClienteBase.map(section => {
        const items = section.items.filter(item => {
          if (item.href === '/cliente/dashboard') return !somenteFiscal && allowedClient.includes('/cliente/dashboard');
          if (item.href === '/cliente/dashboard2' || item.href === '/cliente/nfse' || item.href === '/cliente/comparador-sped' || item.href === '/cliente/whatsapp' || item.href === '/cliente/financas-pessoais') return true;
          return allowedClient.some(route => item.href.startsWith(route));
        });
        return { ...section, items };
      }).filter(section => section.items.length > 0);
    }
    const baseNav = appMode === 'condominio' ? condominioNav : consultorNav;

    // Filtra rotas com base na configuração da empresa ativa
    const companyAllowed = (!selectedEmpresa.startsWith('grupo:') && activeEmpresa?.allowedRoutes) || [];
    const filterByCompany = (item: NavItem) => {
      if (item.href === '/consultor/dashboard' || item.href === '/consultor/dashboard2') return true;
      if (item.href === '/consultor/administrativo') return true;
      // Escolhem a empresa na própria tela ou são ferramentas pessoais do consultor (Agenda, Tarefas, Atividades, WhatsApp):
      // a empresa selecionada no menu não decide se aparecem (ver app/consultor/layout.tsx).
      if (
        item.href === '/consultor/nfse'
        || item.href === '/consultor/nfe-destinadas'
        || item.href === '/consultor/cnd-federal'
        || item.href === '/consultor/comparador-sped'
        || item.href === '/consultor/dashboard2'
        || item.href === '/consultor/whatsapp'
        || item.href === '/consultor/agenda'
        || item.href === '/consultor/tarefas'
        || item.href === '/consultor/atividades'
      ) return true;
      if (companyAllowed.length > 0) {
        return companyAllowed.some(route => item.href.startsWith(route));
      }
      return true;
    };

    if (role === 'administrador') {
      return baseNav;
    }

    // Se consultor, filtra itens do consultor + empresa
    const allowed = user?.allowedRoutes || ['/consultor/dashboard2'];
    // Quem opera o módulo fiscal (NFS-e / NF-e / CND) enxerga também o Comparador de SPED,
    // mesmo sem a rota explícita no allowedRoutes — era por isso que não aparecia para o setor fiscal.
    const operaFiscal = (user?.allowedRoutes || []).some(r => r.includes('nfse') || r.includes('nfe-destinadas') || r.includes('cnd'));

    return baseNav.map(section => {
      const items = section.items.filter(item => {
        if (item.href === '/consultor/dashboard') return !somenteFiscal && allowed.includes('/consultor/dashboard');
        if (item.href === '/consultor/dashboard2') return true;
        if (item.href === '/consultor/whatsapp') return true;
        if (item.href === '/consultor/comparador-sped') return operaFiscal || allowed.some(route => item.href.startsWith(route));
        const userOk = allowed.some(route => item.href.startsWith(route));
        const companyOk = filterByCompany(item);
        return userOk && companyOk;
      });
      return { ...section, items };
    }).filter(section => section.items.length > 0);
  };

  const nav = getFilteredNav();
  const initials = user?.name?.split(' ').map(w => w[0]).slice(0, 2).join('') || 'U';

  const isFiscalRoute = Boolean(
    pathname?.includes('/nfse') ||
    pathname?.includes('/nfe') ||
    pathname?.includes('/cnd') ||
    pathname?.includes('/certid') ||
    pathname?.includes('/comparador-sped')
  );

  const isFiscalUser = Boolean(
    user?.id === 'u_fiscal_privilege' ||
    user?.id?.toLowerCase().includes('fiscal') ||
    user?.email?.toLowerCase().includes('fiscal') ||
    user?.name?.toLowerCase().includes('fiscal') ||
    user?.role?.toLowerCase().includes('fiscal') ||
    (user?.allowedRoutes && user.allowedRoutes.length > 0 &&
      user.allowedRoutes.some(r => r.includes('nfse') || r.includes('nfe') || r.includes('cnd') || r.includes('fiscal') || r.includes('certid')) &&
      !user.allowedRoutes.some(r => r.includes('extrato') || r.includes('conciliacao') || r.includes('contas-pagar') || r.includes('contas-receber') || r.includes('dre'))
    )
  );

  return (
    <>
    <header className="sidebar">
      <button
        type="button"
        className="mobile-hamburger-btn"
        aria-label="Abrir menu"
        onClick={() => setMobileDrawerOpen(true)}
      >
        <Menu size={20} />
      </button>

      <div 
        className="sidebar-logo" 
        style={{ 
          display: 'flex', 
          alignItems: 'center', 
          cursor: 'pointer',
          padding: '0 16px 0 0',
          flexShrink: 0,
        }}
        onClick={() => {
          const allowedLogo = user?.allowedRoutes || [];
          const ehSomentePf =
            role === 'cliente' &&
            allowedLogo.length > 0 &&
            allowedLogo.every(r => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3');
          router.push(
            ehContadorTerceiro
              ? '/consultor/nfse'
              : somenteWhatsApp
              ? (role === 'cliente' ? '/cliente/whatsapp' : '/consultor/whatsapp')
              : ehSomentePf
              ? '/cliente/dashboard3'
              : role === 'administrador'
              ? '/consultor/dashboard'
              : role === 'cliente'
              ? '/cliente/dashboard2'
              : (!somenteFiscal && (user?.allowedRoutes || []).includes('/consultor/dashboard'))
              ? '/consultor/dashboard'
              : '/consultor/dashboard2'
          );
        }}
      >
        {branding?.logoData ? (
          <img
            src={branding.logoData}
            alt={branding.nome || 'Logo do Escritório'}
            style={{ height: 40, maxWidth: 165, objectFit: 'contain' }}
          />
        ) : branding?.customizado && branding?.nome ? (
          <span style={{ fontWeight: 800, fontSize: 16, color: branding.corPrimaria || 'var(--accent)', letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
            {branding.nome}
          </span>
        ) : (
          <BrandLogo size={42} />
        )}
      </div>

      {!isFiscalUser && !isFiscalRoute && selectableEmpresas.length > 0 && (
        <div ref={companyDropdownRef} className="topbar-empresa" style={{ position: 'relative', flexShrink: 0 }}>
          <div
            onClick={() => {
              if (selectableEmpresas.length > 1 || isConsultorOrAdmin) {
                setShowCompanyDropdown(o => !o);
              }
            }}
            style={{
              display: 'flex', alignItems: 'center', gap: 7, cursor: (selectableEmpresas.length > 1 || isConsultorOrAdmin) ? 'pointer' : 'default',
              padding: '6px 12px', borderRadius: 99, background: '#ffffff',
              border: '1px solid #e5e5e5', maxWidth: 195,
              transition: 'border-color 0.2s',
            }}
            title={selectableEmpresas.length > 1 ? "Trocar de empresa" : "Empresa ativa"}
          >
            <Building2 size={13} style={{ flexShrink: 0, color: '#600000' }} />
            <span style={{ fontSize: 14, fontWeight: 500, color: '#171717', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeEmpresa?.nomeFantasia || activeEmpresa?.razaoSocial || 'Selecionar empresa'}
            </span>
            {(selectableEmpresas.length > 1 || isConsultorOrAdmin) && (
              <ChevronDown size={13} style={{ flexShrink: 0, color: '#737373', transform: showCompanyDropdown ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
            )}
          </div>

          {showCompanyDropdown && (
            <div
              className="dropdown-anim-up"
              style={{
                position: 'absolute', top: '100%', left: 0, marginTop: 8, width: 290, maxHeight: 420,
                overflowY: 'auto', background: '#ffffff', border: '1px solid #e5e5e5',
                borderRadius: 16, boxShadow: '0 16px 36px rgba(0,0,0,0.08)', zIndex: 1001, padding: 12,
              }}
            >
              <div style={{ position: 'relative', marginBottom: 10 }}>
                <Search size={13} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  autoFocus
                  placeholder="Buscar empresa..."
                  value={searchEmpresa}
                  onChange={e => setSearchEmpresa(e.target.value)}
                  style={{
                    width: '100%', padding: '8px 10px 8px 30px', fontSize: 14, borderRadius: 10,
                    border: '1px solid #e5e5e5', outline: 'none', color: '#171717',
                  }}
                />
              </div>

              {!searchEmpresa && recentEmpresas.length > 0 && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, color: '#737373', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4, padding: '0 4px' }}>
                    <Clock size={11} /> Recentes
                  </div>
                  {recentEmpresas.map(id => {
                    const e = selectableEmpresas.find(x => x.id === id);
                    if (!e) return null;
                    return (
                      <div key={id} onClick={() => handleEmpresaChange(id)} className="nav-item" style={{ borderRadius: 8, padding: '7px 10px', color: '#171717', fontSize: 14, fontWeight: e.id === selectedEmpresa ? 600 : 400, background: e.id === selectedEmpresa ? '#f4f4f5' : 'transparent' }}>
                        {e.nomeFantasia || e.razaoSocial}
                      </div>
                    );
                  })}
                </div>
              )}

              {!searchEmpresa && gruposEconomicos.length > 0 && isConsultorOrAdmin && (
                <div style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, color: '#737373', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4, padding: '0 4px' }}>
                    <Globe size={11} /> Grupos econômicos
                  </div>
                  {gruposEconomicos.map(g => {
                    const id = `grupo:${g}`;
                    return (
                      <div key={id} onClick={() => handleEmpresaChange(id)} className="nav-item" style={{ borderRadius: 8, padding: '7px 10px', color: '#171717', fontSize: 14, fontWeight: id === selectedEmpresa ? 600 : 400, background: id === selectedEmpresa ? '#f4f4f5' : 'transparent' }}>
                        Grupo {g}
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: '#737373', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4, padding: '0 4px' }}>
                  {isConsultorOrAdmin ? `Todas as empresas (${selectableEmpresas.length})` : `Empresas autorizadas (${selectableEmpresas.length})`}
                </div>
                {selectableEmpresas
                  .filter(e => !searchEmpresa || `${e.nomeFantasia} ${e.razaoSocial}`.toLowerCase().includes(searchEmpresa.toLowerCase()))
                  .map(e => (
                    <div key={e.id} onClick={() => handleEmpresaChange(e.id)} className="nav-item" style={{ borderRadius: 8, padding: '7px 10px', color: '#171717', fontSize: 14, fontWeight: e.id === selectedEmpresa ? 600 : 400, background: e.id === selectedEmpresa ? '#f4f4f5' : 'transparent' }}>
                      {e.nomeFantasia || e.razaoSocial}
                    </div>
                  ))}
                {searchEmpresa && selectableEmpresas.filter(e => `${e.nomeFantasia} ${e.razaoSocial}`.toLowerCase().includes(searchEmpresa.toLowerCase())).length === 0 && (
                  <div style={{ fontSize: 14, color: '#737373', padding: '8px 4px' }}>Nenhuma empresa encontrada.</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <nav ref={sidebarNavRef} className="sidebar-nav">
        {nav.map(section => {
          const containsActive = section.items.some(item => item.href === pathname);
          const isClickedOpen = openDropdownSection === section.section;
          const isExpanded = isClickedOpen;
          return (
            <div
              key={section.section}
              className={isClickedOpen ? 'expanded open' : ''}
              onPointerEnter={e => handleSectionEnter(e, section.section)}
              onPointerLeave={handleSectionLeave}
            >
              <div
                className="nav-section"
                role="button"
                tabIndex={0}
                aria-expanded={isClickedOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSectionClick(section.section);
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSectionClick(section.section); }
                  if (e.key === 'Escape') setOpenDropdownSection(null);
                }}
              >
                <span
                  className="nav-section-label"
                  style={{
                    color: (containsActive || isClickedOpen) ? '#000000' : undefined,
                    fontWeight: (containsActive || isClickedOpen) ? 600 : undefined,
                    background: (containsActive || isClickedOpen) ? '#f4f4f5' : undefined,
                  }}
                >
                  {section.section}
                  <ChevronDown
                    size={13}
                    style={{
                      opacity: 0.5,
                      transition: 'transform .2s',
                      transform: isExpanded ? 'rotate(180deg)' : 'none',
                    }}
                  />
                </span>
              </div>

              <div className="dropdown-menu-wrapper">
                {section.items.map(item => {
                  const isActive = pathname === item.href;
                  return (
                    <a
                      key={item.href}
                      href={item.href}
                      className={`nav-item ${isActive ? 'active' : ''}`}
                      onClick={e => {
                        e.preventDefault();
                        setOpenDropdownSection(null);
                        router.push(item.href);
                      }}
                    >
                      <span className="nav-icon">
                        <item.icon size={15} strokeWidth={1.9} />
                      </span>
                      {item.label}
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="sidebar-footer" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 0, flexShrink: 0 }}>
        {/* Botão de Busca Global (Ctrl+K) */}
        <button
          type="button"
          onClick={() => setShowCommandPalette(true)}
          title="Busca rápida de telas e empresas (Ctrl+K)"
          className="cmd-trigger-btn topbar-busca"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 99,
            background: '#ffffff',
            color: '#525252',
            border: '1px solid #e5e5e5',
            fontSize: 14,
            fontWeight: 500,
            cursor: 'pointer',
            flexShrink: 0,
            transition: 'border-color 0.15s, color 0.15s',
          }}
        >
          <Search size={13} style={{ color: '#600000' }} />
          {!isSidebarCompact && <span className="topbar-rotulo">Buscar</span>}
        </button>

        {/* Central de Notificações & Status 24h */}
        <NotificationCenter
          empresaId={selectedEmpresa}
          role={role}
          pendenciasReconciliacao={pendenciasReconciliacao}
          onNavigate={href => router.push(href)}
        />

        {/* Indicador discreto de sincronização na nuvem */}
        {syncStatus !== 'idle' && (
          <div
            title={syncStatus === 'synced' ? 'Nuvem atualizada' : syncStatus === 'syncing' ? 'Salvando na nuvem...' : 'Erro ao sincronizar'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: syncStatus === 'synced' ? '6px' : '4px 10px',
              borderRadius: 99,
              background: syncStatus === 'synced' ? 'transparent' : syncStatus === 'syncing' ? '#fffbeb' : '#fef2f2',
              color: syncStatus === 'synced' ? '#16a34a' : syncStatus === 'syncing' ? '#d97706' : '#dc2626',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: syncStatus === 'synced' ? '#16a34a' : syncStatus === 'syncing' ? '#d97706' : '#dc2626',
                display: 'inline-block',
              }}
            />
            {syncStatus !== 'synced' && (syncStatus === 'syncing' ? 'Salvando...' : 'Erro sync')}
          </div>
        )}

        {branding?.podeEditar && (
          <button
            type="button"
            onClick={() => setShowBrandingModal(true)}
            title="Alterar logo e cores do seu escritório e do painel dos seus clientes"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 11px',
              borderRadius: 99,
              background: 'var(--accent-glow)',
              color: 'var(--accent)',
              border: '1px solid var(--accent)',
              fontSize: 13.5,
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Palette size={14} />
            {!isSidebarCompact && <span className="topbar-rotulo">Personalizar Painel</span>}
          </button>
        )}

        {role !== 'cliente' && !ehContadorTerceiro && (
        <button
          type="button"
          onClick={() => router.push('/consultor/whatsapp')}
          title="Abrir WhatsApp & Bot IA"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 11px',
            borderRadius: 99,
            background: pathname?.includes('/whatsapp') ? '#15803d' : 'rgba(22, 163, 74, 0.1)',
            color: pathname?.includes('/whatsapp') ? '#ffffff' : '#15803d',
            border: '1px solid rgba(22, 163, 74, 0.3)',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <MessageSquare size={14} />
          {!isSidebarCompact && <span className="topbar-rotulo">WhatsApp</span>}
        </button>
        )}

        {/* Popover de Perfil Compacto */}
        <div ref={profilePopoverRef} style={{ position: 'relative' }}>
          <div 
            className="user-card" 
            onClick={() => setShowProfilePopover(!showProfilePopover)}
            style={{ 
              cursor: 'pointer', 
              display: 'flex', 
              alignItems: 'center', 
              gap: 8, 
              padding: '4px 10px 4px 5px', 
              background: '#ffffff',
              border: '1px solid #e5e5e5',
              borderRadius: 99,
              transition: 'border-color 0.2s',
              color: '#171717'
            }}
          >
            <div 
              className="user-avatar" 
              style={{ 
                position: 'relative', 
                overflow: 'hidden', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                width: 26, 
                height: 26, 
                minWidth: 26,
                background: '#171717',
                color: '#fff',
                fontWeight: 600,
                fontSize: 13,
                borderRadius: '50%',
                border: 'none',
              }}
            >
              {user?.avatarData ? (
                <img 
                  src={user.avatarData} 
                  alt={user.name} 
                  style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} 
                />
              ) : (
                initials
              )}
            </div>
            {!isSidebarCompact && (
              <span className="topbar-rotulo" style={{ fontSize: 14, fontWeight: 500, color: '#171717', whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user?.name?.split(' ')[0] || 'Conta'}
              </span>
            )}
            <ChevronDown size={12} style={{ color: '#737373' }} />
          </div>

          {showProfilePopover && (
            <div
              className="dropdown-anim-up"
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                width: 230,
                background: '#ffffff',
                border: '1px solid #e5e5e5',
                borderRadius: 16,
                boxShadow: '0 16px 36px rgba(0,0,0,0.08)',
                padding: 14,
                zIndex: 1001,
                marginTop: 8
              }}
            >
              <div style={{ fontSize: 14.5, fontWeight: 600, color: '#171717', marginBottom: 2 }}>{user?.name}</div>
              <div style={{ fontSize: 13.5, color: '#737373', marginBottom: 8 }}>{user?.email}</div>
              <div style={{ height: 1, background: '#f0f0f0', margin: '8px 0' }} />
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-start' }}
                  onClick={() => { setShowProfilePopover(false); setShowTwoFactorModal(true); }}
                >
                  <ShieldCheck size={13} /> {user?.twoFactorEnabled ? '2FA Ativo' : 'Verificação em 2 Etapas'}
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-start', color: '#dc2626' }}
                  onClick={handleLogout}
                >
                  <LogOut size={13} /> Sair da Conta
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        navSections={nav}
        empresas={selectableEmpresas}
        selectedEmpresaId={selectedEmpresa}
        currentPath={pathname || ''}
        onNavigate={href => router.push(href)}
        onSelectEmpresa={id => handleEmpresaChange(id)}
      />

      <TwoFactorModal
        open={showTwoFactorModal}
        enabled={!!user?.twoFactorEnabled}
        onClose={() => setShowTwoFactorModal(false)}
        onChanged={(enabled) => {
          if (!user) return;
          const updated = { ...user, twoFactorEnabled: enabled };
          setUser(updated);
          store.setCurrentUser(updated);
        }}
      />
    </header>

    <MobileNavShell
      drawerOpen={mobileDrawerOpen}
      onOpenDrawer={() => setMobileDrawerOpen(true)}
      onCloseDrawer={() => setMobileDrawerOpen(false)}
      onOpenSearch={() => setShowCommandPalette(true)}
      navSections={nav}
      pathname={pathname || ''}
      role={role}
      userName={user?.name}
      userEmail={user?.email}
      activeEmpresa={activeEmpresa}
      selectableEmpresas={selectableEmpresas}
      selectedEmpresaId={selectedEmpresa}
      onSelectEmpresa={id => handleEmpresaChange(id)}
      onNavigate={href => router.push(href)}
      onLogout={handleLogout}
    />

    {showBrandingModal && branding && (
      <EscritorioBrandingModal
        brandingAtual={branding}
        onFechar={() => setShowBrandingModal(false)}
        onSalvo={(novo) => setBranding(novo)}
      />
    )}
    </>
  );
}
