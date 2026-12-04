import { describe, expect, it } from 'vitest';
import {
  ROTA_SOMENTE_AGRO,
  ROTA_SOMENTE_CLINICA,
  ROTA_SOMENTE_OBRAS,
  destinoPosLoginUsuario,
  ehSomenteAgro,
  ehSomenteClinica,
  ehSomenteObras,
  ehSomenteObrasOuAgro,
  ehUsuarioStandaloneSemEmpresa,
  modoRestritoPainelPf,
} from './rotas-modulos';

describe('Permissões e roteamento: somente Obras / somente Agro', () => {
  it('identifica usuário somente Obras (cliente e consultor)', () => {
    expect(ehSomenteObras(['/cliente/obras'])).toBe(true);
    expect(ehSomenteObras([ROTA_SOMENTE_OBRAS, '/cliente/obras'])).toBe(true);
    expect(ehSomenteAgro([ROTA_SOMENTE_OBRAS, '/cliente/obras'])).toBe(false);
    expect(ehSomenteObrasOuAgro(['/cliente/obras'])).toBe(true);
    expect(modoRestritoPainelPf(['/cliente/obras'])).toBe('obras');
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: ['/cliente/obras'] })).toBe('/cliente/obras');
    expect(destinoPosLoginUsuario({ role: 'consultor', allowedRoutes: [ROTA_SOMENTE_OBRAS, '/consultor/obras'] })).toBe('/consultor/obras');
  });

  it('identifica usuário somente Agro (cliente e consultor)', () => {
    expect(ehSomenteAgro(['/cliente/agro'])).toBe(true);
    expect(ehSomenteAgro([ROTA_SOMENTE_AGRO, '/consultor/agro'])).toBe(true);
    expect(ehSomenteObras(['/cliente/agro'])).toBe(false);
    expect(ehSomenteObrasOuAgro(['/cliente/agro'])).toBe(true);
    expect(modoRestritoPainelPf(['/cliente/agro'])).toBe('agro');
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: [ROTA_SOMENTE_AGRO, '/cliente/agro'] })).toBe('/cliente/agro');
    expect(destinoPosLoginUsuario({ role: 'consultor', allowedRoutes: ['/consultor/agro'] })).toBe('/consultor/agro');
  });

  it('identifica usuário combinado Obras + Agro sem liberar BPO ou PF', () => {
    const routes = ['/cliente/obras', '/cliente/agro', ROTA_SOMENTE_OBRAS, ROTA_SOMENTE_AGRO];
    expect(ehSomenteObras(routes)).toBe(false);
    expect(ehSomenteAgro(routes)).toBe(false);
    expect(ehSomenteObrasOuAgro(routes)).toBe(true);
    expect(modoRestritoPainelPf(routes)).toBe('obras_agro');
    expect(ehUsuarioStandaloneSemEmpresa(routes)).toBe(true);
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: routes })).toBe('/cliente/obras');
  });

  it('identifica usuário somente Clínica (cliente e consultor)', () => {
    expect(ehSomenteClinica(['/cliente/clinica'])).toBe(true);
    expect(ehSomenteClinica([ROTA_SOMENTE_CLINICA, '/consultor/clinica'])).toBe(true);
    expect(ehSomenteObras(['/cliente/clinica'])).toBe(false);
    expect(ehSomenteAgro(['/cliente/clinica'])).toBe(false);
    expect(ehSomenteObrasOuAgro(['/cliente/clinica'])).toBe(true);
    expect(modoRestritoPainelPf(['/cliente/clinica'])).toBe('clinica');
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: [ROTA_SOMENTE_CLINICA, '/cliente/clinica'] })).toBe('/cliente/clinica');
    expect(destinoPosLoginUsuario({ role: 'consultor', allowedRoutes: ['/consultor/clinica'] })).toBe('/consultor/clinica');
  });

  it('não confunde usuários BPO / NFSe / Administrador com somente Obras/Agro', () => {
    expect(ehSomenteObrasOuAgro(['/cliente/dashboard2', '/cliente/obras'])).toBe(false);
    expect(ehUsuarioStandaloneSemEmpresa(['/cliente/nfse'])).toBe(false);
    expect(ehUsuarioStandaloneSemEmpresa(['/cliente/dashboard2'])).toBe(false);
    expect(destinoPosLoginUsuario({ role: 'administrador', allowedRoutes: [] })).toBe('/consultor/dashboard');
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: ['/cliente/financas-pessoais'] })).toBe('/cliente/financas-pessoais');
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: ['/cliente/nfse'] })).toBe('/cliente/dashboard2');
  });
});
