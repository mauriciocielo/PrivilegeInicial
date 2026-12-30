'use client';
import { useRouter, usePathname } from 'next/navigation';
import { store, User, Empresa } from '../lib/store';
import { useAcessoNfse } from '../lib/nfse/use-acesso-nfse';
import { useState, useEffect, useRef } from 'react';
import BrandLogo from './BrandLogo';
import TwoFactorModal from './TwoFactorModal';
import CommandPalette from './CommandPalette';
import { usePortalPreferences } from './usePortalPreferences';
import { useTemaEscuro, useAplicarTemaEscuro } from './useTemaEscuro';
import NotificationCenter from './NotificationCenter';
import MobileNavShell from './MobileNavShell';
import EscritorioBrandingModal, { aplicarTemaWhiteLabel, type BrandingState } from './EscritorioBrandingModal';
import {
  ROTA_SOMENTE_AGRO,
  ROTA_SOMENTE_CLINICA,
  ROTA_SOMENTE_CONSORCIO,
  ROTA_SOMENTE_OBRAS,
  destinoPosLoginUsuario,
  ehSomenteAgro,
  ehSomenteClinica,
  ehSomenteConsorcio,
  ehSomenteObras,
  ehSomenteObrasOuAgro,
} from '../lib/rotas-modulos';
export { ROTA_SOMENTE_OBRAS, ROTA_SOMENTE_AGRO, ROTA_SOMENTE_CLINICA, ROTA_SOMENTE_CONSORCIO };
import {
  Settings, LayoutDashboard, Lightbulb, BrainCircuit, Radar, CalendarDays, Timer,
  NotebookPen, FolderInput, Scale, Target, Wallet, Users, CreditCard, Banknote,
  ReceiptText, Landmark, ClipboardList, Building2, ListTree, Tag, FileText, Mail,
  ShieldCheck, BarChart3, Truck, Car, Fuel, PiggyBank, Building, ScrollText, HardHat, Sprout, Stethoscope,
  UserCog, UserSearch, ChevronsLeft, ChevronsRight, Search, Globe, Clock, ChevronDown, ChevronRight,
  PanelLeftClose, PanelLeftOpen,
  Bell, LogOut, Handshake, Gem, Briefcase, BookOpen, BarChart2, Calculator, AlertTriangle, Activity, Sliders, Presentation, Inbox, FileSearch, Gamepad2, Layers, TrendingUp, Swords, HeartHandshake, GitBranch, Network, DollarSign, SmilePlus, Menu, CheckSquare, Palette, type LucideIcon,
} from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';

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
  icon: LucideIcon | typeof WhatsAppIcon;
  adminOnly?: boolean;
}

const consultorNav: { section: string; items: NavItem[] }[] = [
  {
    section: 'Administrativo',
    items: [
      { label: 'Site institucional', href: '/consultor/site', icon: FileText, adminOnly: true },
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
      { label: 'Clínicas & Pacientes', href: '/consultor/clinica', icon: Stethoscope },
      { label: 'Consórcios & Carteira', href: '/consultor/consorcio', icon: Landmark },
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
      { label: 'WhatsApp & Bot IA', href: '/consultor/whatsapp', icon: WhatsAppIcon },
      { label: 'Whats Pessoal (IA)', href: '/consultor/whats-pessoal', icon: WhatsAppIcon },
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
      { label: 'Clínicas & Pacientes', href: '/cliente/clinica', icon: Stethoscope },
      { label: 'Consórcios & Carteira', href: '/cliente/consorcio', icon: Landmark },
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
      { label: 'WhatsApp & Bot IA', href: '/consultor/whatsapp', icon: WhatsAppIcon },
      { label: 'Whats Pessoal (IA)', href: '/consultor/whats-pessoal', icon: WhatsAppIcon },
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
// Seção e nome no caminho do topo para telas que não aparecem no menu lateral.
const TELAS_FORA_DO_MENU: Record<string, [string, string]> = {
  '/consultor/balanco-patrimonial': ['Financeiro', 'Balanço Patrimonial'],
  '/consultor/endividamento': ['Financeiro', 'Endividamento e Empréstimos'],
  '/consultor/imobilizado': ['Financeiro', 'Ativo Imobilizado'],
  '/consultor/indicadores': ['Financeiro', 'Indicadores Mensais'],
  '/consultor/politicas': ['Financeiro', 'Políticas Financeiras'],
  '/consultor/controle-orcamentario': ['Financeiro', 'Controle Orçamentário'],
  '/consultor/contas-erp': ['Financeiro', 'Contas ERP'],
  '/consultor/integracao-c6': ['Financeiro', 'Integração C6 Bank'],
  '/consultor/open-finance': ['Financeiro', 'Open Finance'],
  '/consultor/bpo': ['Financeiro', 'BPO Financeiro'],
  '/consultor/valuation': ['Análises', 'Valuation'],
  '/consultor/simulador-cenarios': ['Análises', 'Simulador de Cenários'],
  '/consultor/benchmarking': ['Análises', 'Benchmarking'],
  '/consultor/report-board': ['Análises', 'Relatório Gerencial'],
  '/consultor/inteligencia': ['Análises', 'Inteligência'],
  '/consultor/risco-fiscal': ['Fiscal', 'Risco Fiscal'],
  '/consultor/inteligencia-tributaria': ['Fiscal', 'Inteligência Tributária'],
  '/consultor/nfse/resumo-contador': ['Fiscal', 'Resumo do Contador'],
  '/consultor/perfil-disc': ['Pessoas', 'Perfil DISC'],
};

export default function Sidebar({ role }: { role: 'administrador' | 'consultor' | 'cliente' }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  // Aviso animado de troca de empresa: mostra para qual empresa a tela passou.
  const [trocaEmpresa, setTrocaEmpresa] = useState<{ nome: string; chave: number } | null>(null);
  useEffect(() => {
    if (!trocaEmpresa) return;
    const t = window.setTimeout(() => setTrocaEmpresa(null), 1800);
    return () => window.clearTimeout(t);
  }, [trocaEmpresa]);
  const [selectedEmpresa, setSelectedEmpresa] = useState('');
  const preferences = usePortalPreferences(user?.id, role, selectedEmpresa, pathname);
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

  // As cores fixas das telas usam var(--dk-*, cor original): sem o tema escuro
  // elas ficam como sempre foram; com ele, app/tema-escuro-cores.css troca a paleta.
  const tema = useTemaEscuro();
  useAplicarTemaEscuro(tema.escuro);
  useEffect(() => { localStorage.removeItem('cf_theme'); }, []);

  // Estados customizados para Premium UI
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [showProfilePopover, setShowProfilePopover] = useState(false);
  const [showTwoFactorModal, setShowTwoFactorModal] = useState(false);
  const [isSidebarCompact, setIsSidebarCompact] = useState(false);
  const [searchEmpresa, setSearchEmpresa] = useState('');
  const [recentEmpresas, setRecentEmpresas] = useState<string[]>([]);

  const sidebarNavRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const nav = sidebarNavRef.current;
    if (!nav) return;
    const mover = () => {
      const ativo = nav.querySelector<HTMLElement>('.saas-nav-link.active');
      if (!ativo || !ativo.offsetHeight) {
        nav.style.removeProperty('--nav-marker-height');
        return;
      }
      const y = ativo.getBoundingClientRect().top - nav.getBoundingClientRect().top + nav.scrollTop;
      nav.style.setProperty('--nav-marker-y', y + 6 + 'px');
      nav.style.setProperty('--nav-marker-height', Math.max(0, ativo.offsetHeight - 12) + 'px');
    };
    const resize = new ResizeObserver(mover);
    const observar = () => {
      resize.disconnect();
      resize.observe(nav);
      Array.from(nav.children).forEach(child => resize.observe(child));
      mover();
    };
    const changes = new MutationObserver(observar);
    changes.observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    observar();
    return () => { resize.disconnect(); changes.disconnect(); };
  }, [pathname]);
  const companyDropdownRef = useRef<HTMLDivElement | null>(null);
  const profilePopoverRef = useRef<HTMLDivElement | null>(null);

  // Fecha menus ao clicar fora
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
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
    setShowCompanyDropdown(false);
    setShowProfilePopover(false);
    setShowCommandPalette(false);
    setMobileDrawerOpen(false);
  }, [pathname]);

  const recentsKey = user?.id ? 'privilege:companies:' + user.id : '';
  useEffect(() => {
    setRecentEmpresas([]);
    if (!recentsKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(recentsKey) || '[]');
      if (Array.isArray(saved)) setRecentEmpresas(saved.filter(id => typeof id === 'string').slice(0, 3));
    } catch { /* Preferência indisponível. */ }
  }, [recentsKey]);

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
      } else setPendenciasReconciliacao(0);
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
    if (!user || !id) return;
    if (user.role === 'cliente' && !user.empresaIds.includes(id)) return;
    setSelectedEmpresa(id);
    sessionStorage.setItem('cf_empresa_sel', id);
    // Fecha antes de buscar os dados: o menu não pode ficar parado esperando o servidor.
    setShowCompanyDropdown(false);
    setSearchEmpresa('');



    setRecentEmpresas(prev => {
      const newRecents = [id, ...prev.filter(x => x !== id)].slice(0, 3);
      try {
        if (recentsKey) localStorage.setItem(recentsKey, JSON.stringify(newRecents));
      } catch { /* Mantém os atalhos em memória. */ }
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

    const nomeTroca = isGroup ? 'Grupo ' + id.split(':')[1] : (() => { const e = empresas.find(x => x.id === id); return e ? (e.nomeFantasia || e.razaoSocial) : ''; })();
    if (nomeTroca) setTrocaEmpresa({ nome: nomeTroca, chave: Date.now() });
    window.dispatchEvent(new CustomEvent('empresaChange', { detail: id }));
    if (!isGroup) {
      const updated = await store.pullFromServer(id);
      if (updated && sessionStorage.getItem('cf_empresa_sel') === id) {
        window.dispatchEvent(new Event('cfDataChange'));
      }
    }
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
              icon: WhatsAppIcon,
            },
          ],
        },
      ];
    }

    if (role === 'cliente') {
      const allowedClient = user?.allowedRoutes || [];

      if (ehSomenteObrasOuAgro(allowedClient)) {
        const podeObra = ehSomenteObras(allowedClient) || allowedClient.includes('/cliente/obras') || allowedClient.includes(ROTA_SOMENTE_OBRAS);
        const podeAgro = ehSomenteAgro(allowedClient) || allowedClient.includes('/cliente/agro') || allowedClient.includes(ROTA_SOMENTE_AGRO);
        const podeClinica = ehSomenteClinica(allowedClient) || allowedClient.includes('/cliente/clinica') || allowedClient.includes(ROTA_SOMENTE_CLINICA);
        const podeConsorcio = ehSomenteConsorcio(allowedClient) || allowedClient.includes('/cliente/consorcio') || allowedClient.includes(ROTA_SOMENTE_CONSORCIO);
        if (podeConsorcio && !podeObra && !podeAgro && !podeClinica) {
          return [
            {
              section: 'Assessoria de Consórcios',
              items: [
                { label: 'Consórcios & Boletos', href: '/cliente/consorcio', icon: Landmark },
                { label: 'WhatsApp da Carteira', href: '/cliente/whatsapp', icon: WhatsAppIcon },
                { label: 'NFS-e / Emissão', href: '/cliente/nfse', icon: ReceiptText },
              ],
            },
          ];
        }
        if (podeClinica && !podeObra && !podeAgro) {
          return [
            {
              section: 'Módulo Clínicas',
              items: [
                { label: 'Clínicas & Pacientes', href: '/cliente/clinica', icon: Stethoscope },
                { label: 'WhatsApp da Clínica', href: '/cliente/whatsapp', icon: WhatsAppIcon },
                { label: 'NFS-e / Emissão', href: '/cliente/nfse', icon: ReceiptText },
              ],
            },
          ];
        }
        return [
          {
            section: 'Módulos Liberados',
            items: [
              ...(podeObra ? [{ label: 'Controle de Obras', href: '/cliente/obras', icon: HardHat }] : []),
              ...(podeAgro ? [{ label: 'Agro & LCDPR', href: '/cliente/agro', icon: Sprout }] : []),
              ...(podeClinica ? [{ label: 'Clínicas & Pacientes', href: '/cliente/clinica', icon: Stethoscope }] : []),
            ],
          },
        ];
      }

      const somenteFinancasPf =
        allowedClient.length > 0 &&
        allowedClient.every(r => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3' || r === '/cliente/obras' || r === '/cliente/agro' || r === '/cliente/clinica' || r === '/cliente/logistica');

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
              ...(allowedClient.includes('/cliente/clinica')
                ? [{ label: 'Clínicas & Pacientes', href: '/cliente/clinica', icon: Stethoscope }]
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
        || item.href === '/consultor/nfse/resumo-contador'
        || item.href === '/consultor/nfe-destinadas'
        || item.href === '/consultor/cnd-federal'
        || item.href === '/consultor/comparador-sped'
        || item.href === '/consultor/dashboard2'
        || item.href === '/consultor/whatsapp'
        || item.href === '/consultor/whats-pessoal'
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

    if (ehSomenteObrasOuAgro(allowed)) {
      const podeObra = ehSomenteObras(allowed) || allowed.includes('/consultor/obras') || allowed.includes(ROTA_SOMENTE_OBRAS);
      const podeAgro = ehSomenteAgro(allowed) || allowed.includes('/consultor/agro') || allowed.includes(ROTA_SOMENTE_AGRO);
      const podeClinica = ehSomenteClinica(allowed) || allowed.includes('/consultor/clinica') || allowed.includes(ROTA_SOMENTE_CLINICA);
      const podeConsorcio = ehSomenteConsorcio(allowed) || allowed.includes('/consultor/consorcio') || allowed.includes(ROTA_SOMENTE_CONSORCIO);
      if (podeConsorcio && !podeObra && !podeAgro && !podeClinica) {
        return [
          {
            section: 'Assessoria de Consórcios',
            items: [
              { label: 'Consórcios & Boletos', href: '/consultor/consorcio', icon: Landmark },
              { label: 'WhatsApp da Carteira', href: '/consultor/whatsapp', icon: WhatsAppIcon },
              { label: 'NFS-e / Emissão', href: '/consultor/nfse', icon: ReceiptText },
            ],
          },
        ];
      }
      if (podeClinica && !podeObra && !podeAgro) {
        return [
          {
            section: 'Módulo Clínicas',
            items: [
              { label: 'Clínicas & Pacientes', href: '/consultor/clinica', icon: Stethoscope },
              { label: 'WhatsApp da Clínica', href: '/consultor/whatsapp', icon: WhatsAppIcon },
              { label: 'NFS-e / Emissão', href: '/consultor/nfse', icon: ReceiptText },
            ],
          },
        ];
      }
      return [
        {
          section: 'Módulos Liberados',
          items: [
            ...(podeObra ? [{ label: 'Controle de Obras', href: '/consultor/obras', icon: HardHat }] : []),
            ...(podeAgro ? [{ label: 'Controle Agro & LCDPR', href: '/consultor/agro', icon: Sprout }] : []),
            ...(podeClinica ? [{ label: 'Clínicas & Pacientes', href: '/consultor/clinica', icon: Stethoscope }] : []),
          ],
        },
      ];
    }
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

  const activeNavEntry = (() => {
    for (const sec of nav) {
      const exact = sec.items.find(it => it.href === pathname);
      if (exact) return { section: sec.section, label: exact.label };
      const prefix = sec.items.find(
        it => pathname && pathname.startsWith(it.href) && it.href !== '/consultor' && it.href !== '/cliente'
      );
      if (prefix) return { section: sec.section, label: prefix.label };
    }
    // Telas abertas por atalhos (painel, relatórios, Ctrl+K) e que não estão no menu lateral.
    const foraDoMenu = pathname && Object.entries(TELAS_FORA_DO_MENU).find(([href]) => pathname.replace(/^\/cliente\//, '/consultor/').startsWith(href));
    if (foraDoMenu) return { section: foraDoMenu[1][0], label: foraDoMenu[1][1] };
    return {
      section: nav[0]?.section || 'Privilege',
      label: isConsultorOrAdmin ? 'Painel Consultor' : 'Painel do Cliente',
    };
  })();

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (activeNavEntry.section) {
      setOpenSections(prev => (prev[activeNavEntry.section] ? prev : { ...prev, [activeNavEntry.section]: true }));
    }
  }, [activeNavEntry.section]);

  const toggleSectionAccordion = (sectionName: string) => {
    setOpenSections(prev => {
      const currentlyOpen = prev[sectionName] ?? (sectionName === activeNavEntry.section || sectionName === nav[0]?.section);
      return { ...prev, [sectionName]: !currentlyOpen };
    });
  };

  const navigateHome = () => {
    router.push(destinoPosLoginUsuario(user));
  };

  const renderBrand = (compact = false) => {
    if (compact) {
      return (
        <span
          style={{
            width: 30,
            height: 30,
            borderRadius: 9,
            background: branding?.corPrimaria || 'var(--accent)',
            color: '#ffffff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 800,
            fontSize: 14,
            letterSpacing: '-0.02em',
          }}
        >
          {(branding?.nome || 'P').charAt(0).toUpperCase()}
        </span>
      );
    }
    if (branding?.logoData) {
      return (
        <img
          src={branding.logoData}
          alt={branding.nome || 'Logo do Escritório'}
          style={{ height: 34, maxWidth: 158, objectFit: 'contain' }}
        />
      );
    }
    if (branding?.customizado && branding?.nome) {
      return (
        <span
          style={{
            fontWeight: 800,
            fontSize: 15,
            color: branding.corPrimaria || 'var(--accent)',
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: 170,
          }}
        >
          {branding.nome}
        </span>
      );
    }
    return <BrandLogo size={36} />;
  };

  return (
    <>
    {trocaEmpresa && (
      <div key={trocaEmpresa.chave} className="portal-troca-empresa no-print" role="status" aria-live="polite">
        <Building2 size={16} aria-hidden="true" />
        <span>Agora em <strong>{trocaEmpresa.nome}</strong></span>
      </div>
    )}
    {/* SIDEBAR VERTICAL LATERAL (Desktop >= 1025px) */}
    <aside className="saas-sidebar" aria-label="Menu principal" data-night={preferences.night}>
      <div className="saas-sidebar-header">
        {!isSidebarCompact && (
          <div
            onClick={navigateHome}
            style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', minWidth: 0 }}
          >
            {renderBrand(false)}
          </div>
        )}
        <button
          type="button"
          onClick={toggleCompact}
          className="saas-collapse-btn"
          title={isSidebarCompact ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          aria-label={isSidebarCompact ? 'Expandir barra lateral' : 'Recolher barra lateral'}
        >
          {isSidebarCompact ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </div>

      <div className="saas-sidebar-tools">
        <button
          type="button"
          onClick={() => setShowCommandPalette(true)}
          title="Busca rápida de telas e empresas (Ctrl+K)"
          className="saas-search-trigger"
          style={isSidebarCompact ? { justifyContent: 'center', padding: '8px' } : undefined}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Search size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            {!isSidebarCompact && <span>Buscar...</span>}
          </span>
          {!isSidebarCompact && <kbd className="saas-search-kbd">Ctrl K</kbd>}
        </button>
      </div>

      <nav ref={sidebarNavRef} className="saas-nav-scroll">
        {nav.map((section, idx) => {
          const isSectionOpen = openSections[section.section] ?? (section.section === activeNavEntry.section || idx === 0);
          if (isSidebarCompact) {
            return (
              <div key={section.section}>
                {idx > 0 && <div style={{ height: 1, background: 'var(--border-light)', margin: '8px 6px' }} />}
                <div className="saas-nav-list">
                  {section.items.map(item => {
                    const isActive = pathname === item.href;
                    return (
                      <a
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        title={`${section.section}: ${item.label}`}
                        className={`saas-nav-link ${isActive ? 'active' : ''}`}
                        onClick={e => {
                          e.preventDefault();
                          router.push(item.href);
                        }}
                      >
                        <item.icon size={17} strokeWidth={isActive ? 2.1 : 1.8} />
                      </a>
                    );
                  })}
                </div>
              </div>
            );
          }

          return (
            <div key={section.section} className="saas-nav-group">
              <button
                type="button"
                className="saas-nav-group-btn"
                aria-expanded={isSectionOpen}
                onClick={() => toggleSectionAccordion(section.section)}
              >
                <span>{section.section}</span>
                <ChevronDown
                  size={13}
                  style={{
                    opacity: 0.65,
                    transition: 'transform 0.18s ease',
                    transform: isSectionOpen ? 'rotate(180deg)' : 'rotate(-90deg)',
                  }}
                />
              </button>

              {isSectionOpen && (
                <div className="saas-nav-list">
                  {section.items.map(item => {
                    const isActive = pathname === item.href;
                    return (
                      <a
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={`saas-nav-link ${isActive ? 'active' : ''}`}
                        title={item.label}
                        onClick={e => {
                          e.preventDefault();
                          router.push(item.href);
                        }}
                      >
                        <item.icon size={16} strokeWidth={isActive ? 2.1 : 1.8} style={{ flexShrink: 0 }} />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.label}
                        </span>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="saas-sidebar-footer">
        {branding?.podeEditar && (
          <button
            type="button"
            onClick={() => setShowBrandingModal(true)}
            title="Alterar logo e cores do seu escritório e do painel dos seus clientes"
            className="saas-nav-link"
            style={{
              width: '100%',
              border: '1px solid rgba(96, 0, 0, 0.22)',
              background: 'var(--accent-glow)',
              color: 'var(--accent)',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Palette size={15} style={{ flexShrink: 0 }} />
            {!isSidebarCompact && <span>Personalizar Painel</span>}
          </button>
        )}

        {role !== 'cliente' && !ehContadorTerceiro && (
          <button
            type="button"
            onClick={() => router.push('/consultor/whatsapp')}
            title="Abrir WhatsApp & Bot IA"
            className="saas-nav-link"
            style={{
              width: '100%',
              border: pathname?.includes('/whatsapp') ? '1px solid #15803d' : '1px solid var(--border)',
              background: pathname?.includes('/whatsapp') ? '#15803d' : 'var(--dk-bg-ffffff, #ffffff)',
              color: pathname?.includes('/whatsapp') ? '#ffffff' : 'var(--text-primary)',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 1px 2px rgba(20,20,19,0.03)',
            }}
          >
            <WhatsAppIcon
              size={15}
              color={pathname?.includes('/whatsapp') ? '#ffffff' : '#25D366'}
            />
            {!isSidebarCompact && <span>WhatsApp & Bot IA</span>}
          </button>
        )}

        {!isSidebarCompact && user && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              padding: '8px 10px',
              borderRadius: 10,
              background: 'var(--bg-base)',
              border: '1px solid var(--border-light)',
              marginTop: 2,
            }}
          >
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: '#141413',
                color: '#dfd0ad',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 11.5,
                fontWeight: 700,
                flexShrink: 0,
                border: '1px solid rgba(168, 137, 72, 0.35)',
              }}
            >
              {initials}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {user.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--gold)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {role === 'administrador' ? 'Executive Admin' : role === 'consultor' ? 'Consultoria' : 'Portal Cliente'}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>

    {/* TOP UTILITY BAR (Desktop + Mobile) */}
    <header className="saas-topbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <button
          type="button"
          className="mobile-hamburger-btn"
          aria-label="Abrir menu"
          onClick={() => setMobileDrawerOpen(true)}
        >
          <Menu size={20} />
        </button>

        <div
          className="saas-mobile-brand"
          onClick={navigateHome}
          style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', flexShrink: 0 }}
        >
          {renderBrand(false)}
        </div>

        <div className="saas-breadcrumb">
          <span className="saas-breadcrumb-section">{activeNavEntry.section}</span>
          <ChevronRight size={14} style={{ opacity: 0.45, flexShrink: 0 }} />
          <span className="saas-breadcrumb-current">{activeNavEntry.label}</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        {!isFiscalUser && !isFiscalRoute && selectableEmpresas.length > 0 && (
          <div ref={companyDropdownRef} className="topbar-empresa" style={{ position: 'relative', flexShrink: 0 }}>
            <div
              onClick={() => {
                if (selectableEmpresas.length > 1 || isConsultorOrAdmin) {
                  setShowCompanyDropdown(o => !o);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                cursor: (selectableEmpresas.length > 1 || isConsultorOrAdmin) ? 'pointer' : 'default',
                padding: '6px 12px',
                borderRadius: 99,
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                maxWidth: 230,
                transition: 'border-color 0.2s',
              }}
              title={selectableEmpresas.length > 1 ? 'Trocar de empresa' : 'Empresa ativa'}
            >
              <Building2 size={14} style={{ flexShrink: 0, color: 'var(--accent)' }} />
              <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {activeEmpresa?.nomeFantasia || activeEmpresa?.razaoSocial || 'Selecionar empresa'}
              </span>
              {(selectableEmpresas.length > 1 || isConsultorOrAdmin) && (
                <ChevronDown size={13} style={{ flexShrink: 0, color: 'var(--text-muted)', transform: showCompanyDropdown ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
              )}
            </div>

            {showCompanyDropdown && (
              <div
                className="dropdown-anim-up"
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: 8,
                  width: 300,
                  maxWidth: 'calc(100vw - 24px)',
                  maxHeight: 420,
                  overflowY: 'auto',
                  background: 'var(--dk-bg-ffffff, #ffffff)',
                  border: '1px solid var(--border)',
                  borderRadius: 14,
                  boxShadow: '0 16px 36px rgba(0,0,0,0.08)',
                  zIndex: 1001,
                  padding: 12,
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
                      width: '100%',
                      padding: '8px 10px 8px 30px',
                      fontSize: 13.5,
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      outline: 'none',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>

                {!searchEmpresa && recentEmpresas.length > 0 && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4, padding: '0 4px' }}>
                      <Clock size={11} /> Recentes
                    </div>
                    {recentEmpresas.map(id => {
                      const e = selectableEmpresas.find(x => x.id === id);
                      if (!e) return null;
                      return (
                        <div key={id} onClick={() => handleEmpresaChange(id)} className="nav-item" style={{ borderRadius: 8, padding: '7px 10px', color: 'var(--text-primary)', fontSize: 13.5, fontWeight: e.id === selectedEmpresa ? 600 : 400, background: e.id === selectedEmpresa ? 'var(--bg-hover)' : 'transparent', cursor: 'pointer' }}>
                          {e.nomeFantasia || e.razaoSocial}
                        </div>
                      );
                    })}
                  </div>
                )}

                {!searchEmpresa && gruposEconomicos.length > 0 && isConsultorOrAdmin && (
                  <div style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4, padding: '0 4px' }}>
                      <Globe size={11} /> Grupos econômicos
                    </div>
                    {gruposEconomicos.map(g => {
                      const id = `grupo:${g}`;
                      return (
                        <div key={id} onClick={() => handleEmpresaChange(id)} className="nav-item" style={{ borderRadius: 8, padding: '7px 10px', color: 'var(--text-primary)', fontSize: 13.5, fontWeight: id === selectedEmpresa ? 600 : 400, background: id === selectedEmpresa ? 'var(--bg-hover)' : 'transparent', cursor: 'pointer' }}>
                          Grupo {g}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 4, padding: '0 4px' }}>
                    {isConsultorOrAdmin ? `Todas as empresas (${selectableEmpresas.length})` : `Empresas autorizadas (${selectableEmpresas.length})`}
                  </div>
                  {selectableEmpresas
                    .filter(e => !searchEmpresa || `${e.nomeFantasia} ${e.razaoSocial}`.toLowerCase().includes(searchEmpresa.toLowerCase()))
                    .map(e => (
                      <div key={e.id} onClick={() => handleEmpresaChange(e.id)} className="nav-item" style={{ borderRadius: 8, padding: '7px 10px', color: 'var(--text-primary)', fontSize: 13.5, fontWeight: e.id === selectedEmpresa ? 600 : 400, background: e.id === selectedEmpresa ? 'var(--bg-hover)' : 'transparent', cursor: 'pointer' }}>
                        {e.nomeFantasia || e.razaoSocial}
                      </div>
                    ))}
                  {searchEmpresa && selectableEmpresas.filter(e => `${e.nomeFantasia} ${e.razaoSocial}`.toLowerCase().includes(searchEmpresa.toLowerCase())).length === 0 && (
                    <div style={{ fontSize: 13.5, color: 'var(--text-muted)', padding: '8px 4px' }}>Nenhuma empresa encontrada.</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <NotificationCenter
          key={JSON.stringify([user?.id, role, selectedEmpresa])}
          empresaId={selectedEmpresa}
          role={role}
          pendenciasReconciliacao={pendenciasReconciliacao}
          onNavigate={href => router.push(href)}
        />

        {syncStatus !== 'idle' && (
          <div
            title={syncStatus === 'synced' ? 'Nuvem atualizada' : syncStatus === 'syncing' ? 'Salvando na nuvem...' : 'Erro ao sincronizar'}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: syncStatus === 'synced' ? '6px' : '4px 10px',
              borderRadius: 99,
              background: syncStatus === 'synced' ? 'transparent' : syncStatus === 'syncing' ? 'var(--dk-bg-fffbeb, #fffbeb)' : 'var(--dk-bg-fef2f2, #fef2f2)',
              color: syncStatus === 'synced' ? 'var(--dk-tx-16a34a, #16a34a)' : syncStatus === 'syncing' ? 'var(--dk-tx-d97706, #d97706)' : 'var(--dk-tx-dc2626, #dc2626)',
              fontSize: 12.5,
              fontWeight: 600,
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

        {/* Popover de Perfil */}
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
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              borderRadius: 99,
              transition: 'border-color 0.2s',
              color: 'var(--text-primary)',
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
                background: 'var(--accent)',
                color: '#fff',
                fontWeight: 600,
                fontSize: 12.5,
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
            <span className="topbar-rotulo" style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user?.name?.split(' ')[0] || 'Conta'}
            </span>
            <ChevronDown size={12} style={{ color: 'var(--text-muted)' }} />
          </div>

          {showProfilePopover && (
            <div
              className="dropdown-anim-up"
              style={{
                position: 'absolute',
                top: '100%',
                right: 0,
                width: 235,
                background: 'var(--dk-bg-ffffff, #ffffff)',
                border: '1px solid var(--border)',
                borderRadius: 14,
                boxShadow: '0 16px 36px rgba(0,0,0,0.08)',
                padding: 14,
                zIndex: 1001,
                marginTop: 8,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>{user?.name}</div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>{user?.email}</div>
              <div style={{ height: 1, background: 'var(--border-light)', margin: '8px 0' }} />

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
                  style={{ width: '100%', textAlign: 'left', display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-start', color: 'var(--dk-tx-dc2626, #dc2626)' }}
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
        preferences={preferences}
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
      favorites={preferences.favorites}
      night={preferences.night}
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
