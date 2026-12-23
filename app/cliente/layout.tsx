'use client';
import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import ConnectionStatus from '../../components/ConnectionStatus';
import { store, User } from '../../lib/store';
import Sidebar from '../../components/Sidebar';
import TermoSistemaAceite from '../../components/TermoSistemaAceite';
import FloatingCopilot from '../../components/FloatingCopilot';
import WhatsAppGlobalNotifier from '../../components/WhatsAppGlobalNotifier';
import PedirWhatsAppPf from '../../components/PedirWhatsAppPf';
import { useAcessoNfse } from '../../lib/nfse/use-acesso-nfse';
import { ehUsuarioTelaConsorcio } from '../../lib/rotas-modulos';
import { ehSomenteAgro, ehSomenteClinica, ehSomenteObras, ehSomenteObrasOuAgro } from '../../lib/rotas-modulos';

const ROTA_NFSE = '/cliente/nfse';

export default function ClienteLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [soClinicaUser, setSoClinicaUser] = useState(false);
  const acessoNfse = useAcessoNfse(true);

  useEffect(() => {
    const user = store.getCurrentUser();
    if (!user) { router.replace('/login'); return; }
    if (user.role !== 'cliente') { router.replace('/consultor/dashboard'); return; }
    setSoClinicaUser(ehSomenteClinica(user.allowedRoutes));

    // Trava estrita de segurança: garante que o cliente SEMPRE acesse apenas sua empresa autorizada
    const allowedEmpresas = Array.isArray(user.empresaIds) ? user.empresaIds : [];
    const currentSaved = sessionStorage.getItem('cf_empresa_sel');
    if (!currentSaved || currentSaved.startsWith('grupo:') || !allowedEmpresas.includes(currentSaved)) {
      const defaultEmp = allowedEmpresas[0] || '';
      if (defaultEmp) {
        sessionStorage.setItem('cf_empresa_sel', defaultEmp);
        window.dispatchEvent(new CustomEvent('empresaChange', { detail: defaultEmp }));
      }
    }

    // Consultor de consórcio: só a tela de consórcio (WhatsApp e NFS-e ficam nas abas dela), sem o menu da Privilege
    if (ehUsuarioTelaConsorcio(user.allowedRoutes)) {
      if (!pathname.startsWith('/cliente/consorcio')) {
        router.replace('/cliente/consorcio');
        return;
      }
      setAuthorized(true);
      return;
    }

    if (acessoNfse.carregando) { setAuthorized(false); return; }

    const isDashboard2 = pathname.startsWith('/cliente/dashboard2');
    const isDashboard = pathname === '/cliente/dashboard';
    const isComparadorSped = pathname.startsWith('/cliente/comparador-sped');
    const isWhatsApp = pathname.startsWith('/cliente/whatsapp');

    if ((user.allowedRoutes || []).includes('somente-whatsapp')) {
      if (!isWhatsApp) {
        router.replace('/cliente/whatsapp');
        return;
      }
      setAuthorized(true);
      return;
    }

    const allowedRoutesList = user.allowedRoutes || [];

    if (ehSomenteObrasOuAgro(allowedRoutesList)) {
      const podeObra = ehSomenteObras(allowedRoutesList) || allowedRoutesList.includes('/cliente/obras') || allowedRoutesList.includes('somente-obras');
      const podeAgro = ehSomenteAgro(allowedRoutesList) || allowedRoutesList.includes('/cliente/agro') || allowedRoutesList.includes('somente-agro');
      const podeClinica = ehSomenteClinica(allowedRoutesList) || allowedRoutesList.includes('/cliente/clinica') || allowedRoutesList.includes('somente-clinica');
      const somenteModuloClinica = podeClinica && !podeObra && !podeAgro;
      const emRotaOk =
        (podeObra && pathname.startsWith('/cliente/obras')) ||
        (podeAgro && pathname.startsWith('/cliente/agro')) ||
        (podeClinica && pathname.startsWith('/cliente/clinica')) ||
        (somenteModuloClinica && (pathname.startsWith('/cliente/whatsapp') || pathname.startsWith('/cliente/nfse')));
      if (!emRotaOk) {
        router.replace(podeClinica ? '/cliente/clinica' : podeObra ? '/cliente/obras' : '/cliente/agro');
        return;
      }
      setAuthorized(true);
      return;
    }

    const somenteFinancasPf =
      allowedRoutesList.length > 0 &&
      allowedRoutesList.every(r => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3');

    if (somenteFinancasPf) {
      if (!pathname.startsWith('/cliente/financas-pessoais') && !pathname.startsWith('/cliente/dashboard3')) {
        router.replace('/cliente/dashboard3');
        return;
      }
      setAuthorized(true);
      return;
    }

    // Cliente com procuração para o escritório: permite acesso tanto à NFS-e quanto ao WhatsApp, Dashboards e Comparador SPED
    if (acessoNfse.liberado) {
      if (pathname === ROTA_NFSE || isDashboard2 || isDashboard || isComparadorSped || isWhatsApp) {
        setAuthorized(true);
        return;
      }
    }
    if (pathname === ROTA_NFSE && !acessoNfse.liberado) {
      setAuthorized(false);
      router.replace(isDashboard2 ? '/cliente/dashboard2' : '/cliente/dashboard');
      return;
    }

    const allowed = user.allowedRoutes || [];
    if (allowed.length === 0) {
      // Compatibility
      setAuthorized(true);
    } else {
      const isOk = isDashboard || isDashboard2 || isComparadorSped || isWhatsApp || allowed.some(route => pathname.startsWith(route));
      setAuthorized(isOk);
    }
  }, [router, pathname, acessoNfse.carregando, acessoNfse.liberado]);

  // Fecha o menu lateral automaticamente ao mudar de rota no mobile
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  // Intercepta qualquer tentativa de trocar para empresa não permitida
  useEffect(() => {
    const handleEmpresaChange = (e: Event) => {
      const u = store.getCurrentUser();
      if (!u || u.role !== 'cliente') return;
      const target = (e as CustomEvent).detail;
      const allowed = Array.isArray(u.empresaIds) ? u.empresaIds : [];
      if (target && (target.startsWith('grupo:') || !allowed.includes(target))) {
        const safe = allowed[0] || '';
        sessionStorage.setItem('cf_empresa_sel', safe);
        window.dispatchEvent(new CustomEvent('empresaChange', { detail: safe }));
      }
    };
    window.addEventListener('empresaChange', handleEmpresaChange);
    return () => window.removeEventListener('empresaChange', handleEmpresaChange);
  }, []);

  const [isSidebarCompact, setIsSidebarCompact] = useState(false);
  const [consorcioTelaDedicada, setConsorcioTelaDedicada] = useState(false);
  const [somenteConsorcioUser, setSomenteConsorcioUser] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsSidebarCompact(localStorage.getItem('cf_sidebar_compact') === 'true');
      setConsorcioTelaDedicada(localStorage.getItem('cf_consorcio_tela_dedicada') === '1');
      const u = store.getCurrentUser();
      setSomenteConsorcioUser(ehUsuarioTelaConsorcio(u?.allowedRoutes));
    }
    const handleCompactChange = (e: Event) => {
      setIsSidebarCompact((e as CustomEvent).detail);
    };
    const handleConsDedicado = (e: Event) => {
      setConsorcioTelaDedicada(Boolean((e as CustomEvent).detail));
    };
    window.addEventListener('cfSidebarCompactChange', handleCompactChange);
    window.addEventListener('cfConsorcioTelaDedicadaChange', handleConsDedicado);
    return () => {
      window.removeEventListener('cfSidebarCompactChange', handleCompactChange);
      window.removeEventListener('cfConsorcioTelaDedicadaChange', handleConsDedicado);
    };
  }, []);

  const ocultarSidebarConsorcio =
    somenteConsorcioUser || (pathname === '/cliente/consorcio' && consorcioTelaDedicada);

  return (
    <div className={`app-layout ${isSidebarCompact ? 'sidebar-compact' : ''}${ocultarSidebarConsorcio ? ' app-layout-sem-menu' : ''}`}>
      <a className="portal-skip" href="#portal-conteudo">Ir para o conteúdo</a>
      {!ocultarSidebarConsorcio && <Sidebar role="cliente" />}
      <main id="portal-conteudo" tabIndex={-1} className="main-content" style={ocultarSidebarConsorcio ? { marginLeft: 0, width: '100%', maxWidth: '100%' } : undefined}>
        <ConnectionStatus />
        {acessoNfse.carregando || (!authorized && acessoNfse.liberado) || (!authorized && !acessoNfse.liberado && pathname === ROTA_NFSE) ? (
          <div className="page-body" style={{ textAlign: 'center', paddingTop: 80, color: 'var(--text-muted)' }}>Carregando...</div>
        ) : authorized ? (
          children
        ) : (
          <div className="page-body" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '70vh', textAlign: 'center' }}>
            <div style={{ fontSize: 64, marginBottom: 20 }}>🚫</div>
            <h1 className="page-title" style={{ color: 'var(--red)', marginBottom: 12 }}>Acesso Restrito</h1>
            <p style={{ color: 'var(--text-secondary)', maxWidth: 460, margin: '0 auto 24px auto', fontSize: 15 }}>
              Desculpe, o seu usuário não possui permissão para acessar este módulo. Entre em contato com a equipe.
            </p>
            <button className="btn btn-primary" onClick={() => {
              store.setCurrentUser(null);
              router.push('/login');
            }}>
              Ir para o Login
            </button>
          </div>
        )}
      </main>
      {!acessoNfse.liberado && !acessoNfse.carregando && !soClinicaUser && !somenteConsorcioUser && <FloatingCopilot />}
      {!somenteConsorcioUser && <WhatsAppGlobalNotifier whatsappHref="/cliente/whatsapp" />}
      {authorized && !soClinicaUser && !somenteConsorcioUser && <PedirWhatsAppPf />}
      <TermoSistemaAceite />
    </div>
  );
}
