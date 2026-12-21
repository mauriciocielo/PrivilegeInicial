// Helpers compartilhados de roteamento e restrição para usuários dedicados
// aos módulos de Obras, Agro e Clínicas (sem expor BPO nem Finanças Pessoais).

export const ROTA_SOMENTE_OBRAS = 'somente-obras';
export const ROTA_SOMENTE_AGRO = 'somente-agro';
export const ROTA_SOMENTE_CLINICA = 'somente-clinica';
export const ROTA_SOMENTE_CONSORCIO = 'somente-consorcio';

const ROTAS_MODULO_OBRAS_AGRO = new Set([
  ROTA_SOMENTE_OBRAS,
  ROTA_SOMENTE_AGRO,
  ROTA_SOMENTE_CLINICA,
  ROTA_SOMENTE_CONSORCIO,
  '/cliente/obras',
  '/cliente/agro',
  '/cliente/clinica',
  '/cliente/consorcio',
  '/consultor/obras',
  '/consultor/agro',
  '/consultor/clinica',
  '/consultor/consorcio',
]);

// Usuários exclusivos do módulo de Clínicas recebem somente Clínicas, WhatsApp da Clínica e Emissão de NFS-e.
const ROTAS_MODULO_CLINICA = new Set([
  ROTA_SOMENTE_CLINICA,
  '/cliente/clinica',
  '/cliente/whatsapp',
  '/cliente/nfse',
  '/consultor/clinica',
  '/consultor/whatsapp',
  '/consultor/nfse',
]);

// Assessores exclusivos de Consórcios recebem somente Consórcios e WhatsApp próprio.
const ROTAS_MODULO_CONSORCIO = new Set([
  ROTA_SOMENTE_CONSORCIO,
  '/cliente/consorcio',
  '/cliente/whatsapp',
  '/consultor/consorcio',
  '/consultor/whatsapp',
]);

const ROTAS_STANDALONE_SEM_EMPRESA = new Set([
  ...Array.from(ROTAS_MODULO_OBRAS_AGRO),
  '/cliente/financas-pessoais',
  '/cliente/dashboard3',
]);

function limparWaScopeRoutes(allowedRoutes?: string[] | null): string[] {
  return (Array.isArray(allowedRoutes) ? allowedRoutes : []).filter(
    (r) => Boolean(r) && !String(r).startsWith('wa-scope:')
  );
}

export function ehSomenteClinica(allowedRoutes?: string[] | null): boolean {
  const routes = limparWaScopeRoutes(allowedRoutes);
  if (routes.length === 0) return false;
  const temObra = routes.includes(ROTA_SOMENTE_OBRAS) || routes.includes('/cliente/obras') || routes.includes('/consultor/obras');
  const temAgro = routes.includes(ROTA_SOMENTE_AGRO) || routes.includes('/cliente/agro') || routes.includes('/consultor/agro');
  const temClinica = routes.includes(ROTA_SOMENTE_CLINICA) || routes.includes('/cliente/clinica') || routes.includes('/consultor/clinica');
  if (!temClinica || temObra || temAgro) return false;
  return routes.every((r) => ROTAS_MODULO_CLINICA.has(r));
}

export function ehSomenteConsorcio(allowedRoutes?: string[] | null): boolean {
  const routes = limparWaScopeRoutes(allowedRoutes);
  if (routes.length === 0) return false;
  const temConsorcio =
    routes.includes(ROTA_SOMENTE_CONSORCIO) ||
    routes.includes('/cliente/consorcio') ||
    routes.includes('/consultor/consorcio');
  if (!temConsorcio) return false;
  return routes.every((r) => ROTAS_MODULO_CONSORCIO.has(r));
}

/**
 * Consultor de consórcio com tela dedicada (sem a barra lateral do sistema): quem só tem o módulo
 * de consórcio, ou quem tem a marca "somente-consorcio" mesmo com WhatsApp/NFS-e liberados.
 */
export function ehUsuarioTelaConsorcio(allowedRoutes?: string[] | null): boolean {
  const routes = limparWaScopeRoutes(allowedRoutes);
  return ehSomenteConsorcio(routes) || routes.includes(ROTA_SOMENTE_CONSORCIO);
}

export function ehSomenteObrasOuAgro(allowedRoutes?: string[] | null): boolean {
  const routes = limparWaScopeRoutes(allowedRoutes);
  if (routes.length === 0) return false;
  if (ehSomenteClinica(routes)) return true;
  if (ehSomenteConsorcio(routes)) return true;
  return routes.every((r) => ROTAS_MODULO_OBRAS_AGRO.has(r));
}

export function ehSomenteObras(allowedRoutes?: string[] | null): boolean {
  if (!ehSomenteObrasOuAgro(allowedRoutes)) return false;
  const routes = allowedRoutes || [];
  const temObra = routes.includes(ROTA_SOMENTE_OBRAS) || routes.includes('/cliente/obras') || routes.includes('/consultor/obras');
  const temAgro = routes.includes(ROTA_SOMENTE_AGRO) || routes.includes('/cliente/agro') || routes.includes('/consultor/agro');
  const temClinica = routes.includes(ROTA_SOMENTE_CLINICA) || routes.includes('/cliente/clinica') || routes.includes('/consultor/clinica');
  return temObra && !temAgro && !temClinica;
}

export function ehSomenteAgro(allowedRoutes?: string[] | null): boolean {
  if (!ehSomenteObrasOuAgro(allowedRoutes)) return false;
  const routes = allowedRoutes || [];
  const temObra = routes.includes(ROTA_SOMENTE_OBRAS) || routes.includes('/cliente/obras') || routes.includes('/consultor/obras');
  const temAgro = routes.includes(ROTA_SOMENTE_AGRO) || routes.includes('/cliente/agro') || routes.includes('/consultor/agro');
  const temClinica = routes.includes(ROTA_SOMENTE_CLINICA) || routes.includes('/cliente/clinica') || routes.includes('/consultor/clinica');
  return temAgro && !temObra && !temClinica;
}

export function ehUsuarioStandaloneSemEmpresa(allowedRoutes?: string[] | null): boolean {
  const routes = limparWaScopeRoutes(allowedRoutes);
  if (routes.length === 0) return false;
  if (ehSomenteClinica(routes)) return true;
  if (ehSomenteConsorcio(routes)) return true;
  return routes.every((r) => ROTAS_STANDALONE_SEM_EMPRESA.has(r));
}

export function modoRestritoPainelPf(
  allowedRoutes?: string[] | null
): 'obras' | 'agro' | 'clinica' | 'consorcio' | 'obras_agro' | null {
  if (!ehSomenteObrasOuAgro(allowedRoutes)) return null;
  if (ehSomenteObras(allowedRoutes)) return 'obras';
  if (ehSomenteAgro(allowedRoutes)) return 'agro';
  if (ehSomenteClinica(allowedRoutes)) return 'clinica';
  if (ehSomenteConsorcio(allowedRoutes)) return 'consorcio';
  return 'obras_agro';
}

export function destinoPosLoginUsuario(
  user: { role?: string; allowedRoutes?: string[] | null } | null | undefined
): string {
  const routes = Array.isArray(user?.allowedRoutes) ? user.allowedRoutes : [];
  if (user?.role === 'administrador') return '/consultor/dashboard';

  if (user?.role === 'consultor') {
    if (routes.includes('contador-terceiro-nfse')) return '/consultor/nfse';
    if (routes.includes('somente-whatsapp')) return '/consultor/whatsapp';
    if (ehSomenteObras(routes)) return '/consultor/obras';
    if (ehSomenteAgro(routes)) return '/consultor/agro';
    if (ehSomenteClinica(routes)) return '/consultor/clinica';
    if (ehUsuarioTelaConsorcio(routes)) return '/consultor/consorcio';
    if (ehSomenteObrasOuAgro(routes)) {
      if (routes.includes('/consultor/clinica') || routes.includes(ROTA_SOMENTE_CLINICA)) return '/consultor/clinica';
      if (routes.includes('/consultor/consorcio') || routes.includes(ROTA_SOMENTE_CONSORCIO)) return '/consultor/consorcio';
      return '/consultor/obras';
    }
    if (routes.includes('/consultor/dashboard') && !routes.includes('somente-painel-fiscal')) {
      return '/consultor/dashboard';
    }
    return '/consultor/dashboard2';
  }

  if (routes.includes('somente-whatsapp')) return '/cliente/whatsapp';
  if (ehSomenteObras(routes)) return '/cliente/obras';
  if (ehSomenteAgro(routes)) return '/cliente/agro';
  if (ehSomenteClinica(routes)) return '/cliente/clinica';
  if (ehUsuarioTelaConsorcio(routes)) return '/cliente/consorcio';
  if (ehSomenteObrasOuAgro(routes)) {
    if (routes.includes('/cliente/clinica') || routes.includes(ROTA_SOMENTE_CLINICA)) return '/cliente/clinica';
    if (routes.includes('/cliente/consorcio') || routes.includes(ROTA_SOMENTE_CONSORCIO)) return '/cliente/consorcio';
    return '/cliente/obras';
  }
  if (routes.length === 1 && routes[0] === '/cliente/financas-pessoais') return '/cliente/financas-pessoais';
  if (
    routes.length > 0 &&
    routes.every((r) => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3')
  ) {
    return '/cliente/dashboard3';
  }
  return '/cliente/dashboard2';
}
