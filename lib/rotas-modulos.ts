// Helpers compartilhados de roteamento e restrição para usuários dedicados
// aos módulos de Obras e Agro (sem expor BPO nem Finanças Pessoais).

export const ROTA_SOMENTE_OBRAS = 'somente-obras';
export const ROTA_SOMENTE_AGRO = 'somente-agro';

const ROTAS_MODULO_OBRAS_AGRO = new Set([
  ROTA_SOMENTE_OBRAS,
  ROTA_SOMENTE_AGRO,
  '/cliente/obras',
  '/cliente/agro',
  '/consultor/obras',
  '/consultor/agro',
]);

const ROTAS_STANDALONE_SEM_EMPRESA = new Set([
  ...Array.from(ROTAS_MODULO_OBRAS_AGRO),
  '/cliente/financas-pessoais',
  '/cliente/dashboard3',
]);

export function ehSomenteObrasOuAgro(allowedRoutes?: string[] | null): boolean {
  const routes = Array.isArray(allowedRoutes) ? allowedRoutes.filter(Boolean) : [];
  if (routes.length === 0) return false;
  return routes.every((r) => ROTAS_MODULO_OBRAS_AGRO.has(r));
}

export function ehSomenteObras(allowedRoutes?: string[] | null): boolean {
  if (!ehSomenteObrasOuAgro(allowedRoutes)) return false;
  const routes = allowedRoutes || [];
  const temObra = routes.includes(ROTA_SOMENTE_OBRAS) || routes.includes('/cliente/obras') || routes.includes('/consultor/obras');
  const temAgro = routes.includes(ROTA_SOMENTE_AGRO) || routes.includes('/cliente/agro') || routes.includes('/consultor/agro');
  return temObra && !temAgro;
}

export function ehSomenteAgro(allowedRoutes?: string[] | null): boolean {
  if (!ehSomenteObrasOuAgro(allowedRoutes)) return false;
  const routes = allowedRoutes || [];
  const temObra = routes.includes(ROTA_SOMENTE_OBRAS) || routes.includes('/cliente/obras') || routes.includes('/consultor/obras');
  const temAgro = routes.includes(ROTA_SOMENTE_AGRO) || routes.includes('/cliente/agro') || routes.includes('/consultor/agro');
  return temAgro && !temObra;
}

export function ehUsuarioStandaloneSemEmpresa(allowedRoutes?: string[] | null): boolean {
  const routes = Array.isArray(allowedRoutes) ? allowedRoutes.filter(Boolean) : [];
  if (routes.length === 0) return false;
  return routes.every((r) => ROTAS_STANDALONE_SEM_EMPRESA.has(r));
}

export function modoRestritoPainelPf(
  allowedRoutes?: string[] | null
): 'obras' | 'agro' | 'obras_agro' | null {
  if (!ehSomenteObrasOuAgro(allowedRoutes)) return null;
  if (ehSomenteObras(allowedRoutes)) return 'obras';
  if (ehSomenteAgro(allowedRoutes)) return 'agro';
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
    if (ehSomenteObrasOuAgro(routes)) return '/consultor/obras';
    if (routes.includes('/consultor/dashboard') && !routes.includes('somente-painel-fiscal')) {
      return '/consultor/dashboard';
    }
    return '/consultor/dashboard2';
  }

  if (routes.includes('somente-whatsapp')) return '/cliente/whatsapp';
  if (ehSomenteObras(routes)) return '/cliente/obras';
  if (ehSomenteAgro(routes)) return '/cliente/agro';
  if (ehSomenteObrasOuAgro(routes)) return '/cliente/obras';
  if (routes.length === 1 && routes[0] === '/cliente/financas-pessoais') return '/cliente/financas-pessoais';
  if (
    routes.length > 0 &&
    routes.every((r) => r === '/cliente/financas-pessoais' || r === '/cliente/dashboard3')
  ) {
    return '/cliente/dashboard3';
  }
  return '/cliente/dashboard2';
}
