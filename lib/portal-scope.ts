import db from './prisma';
import { idsEmpresasDeTerceiros, idsEmpresasDoEscritorio, obterEscritorioDoUsuario } from './nfse/escritorios-terceiros';

/**
 * Resolve estritamente quais empresaIds este usuário pode enxergar na Central de Notificações:
 * - Administrador global: todas (null = sem restrição, ou a empresaId selecionada).
 * - Contador terceiro (Contador A, Contador B...): SOMENTE empresas vinculadas ao escritório dele.
 * - Cliente / Cliente avulso: SOMENTE user.empresaIds.
 * - Consultor Privilege: SOMENTE user.empresaIds (excluindo empresas de contadores terceiros).
 */
export async function resolverEscopoPortal(userId: string, role: string, empresaIdQuery: string) {
  const isAdmin = role === 'administrador';
  const isCliente = role === 'cliente';
  const vinculoTerceiro = !isAdmin && !isCliente ? await obterEscritorioDoUsuario(userId) : null;
  const ehContadorTerceiro = Boolean(vinculoTerceiro);

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, empresaIds: true, allowedRoutes: true },
  });
  if (!user || user.role.toLowerCase() !== role) return null;
  const allowedRoutes = Array.isArray(user?.allowedRoutes) ? user!.allowedRoutes : [];
  const userEmpresaIds = Array.isArray(user?.empresaIds) ? user!.empresaIds : [];

  let empresaIdsPermitidos: string[] | null = null; // null = admin global sem filtro

  if (isAdmin) {
    empresaIdsPermitidos = null;
  } else if (vinculoTerceiro) {
    empresaIdsPermitidos = await idsEmpresasDoEscritorio(vinculoTerceiro.escritorioId);
  } else if (isCliente) {
    empresaIdsPermitidos = userEmpresaIds;
  } else {
    // Consultor interno Privilege: apenas suas empresas, nunca de contadores terceiros
    const terceiros = new Set(await idsEmpresasDeTerceiros());
    empresaIdsPermitidos = userEmpresaIds.filter(id => !terceiros.has(id));
  }

  if (empresaIdQuery.startsWith('grupo:')) {
    const grupo = empresaIdQuery.slice(6).trim();
    if (!grupo) return null;
    const empresas = await db.empresa.findMany({
      where: { grupoEconomico: grupo, ...(empresaIdsPermitidos === null ? {} : { id: { in: empresaIdsPermitidos } }) },
      select: { id: true },
    });
    empresaIdsPermitidos = empresas.map(e => e.id);
    if (!empresaIdsPermitidos.length) return null;
  }

  const temEmpresaEspecifica = Boolean(empresaIdQuery && !empresaIdQuery.startsWith('grupo:'));
  let empresaAlvo: string | null = null;
  if (temEmpresaEspecifica) {
    if (empresaIdsPermitidos === null || empresaIdsPermitidos.includes(empresaIdQuery)) {
      empresaAlvo = empresaIdQuery;
    } else return null;
  }

  // Filtro Prisma pronto para consultas por empresaId
  const filtroEmpresas: { empresaId?: string | { in: string[] } } | null =
    empresaAlvo
      ? { empresaId: empresaAlvo }
      : empresaIdsPermitidos === null
        ? {}
        : empresaIdsPermitidos.length > 0
          ? { empresaId: { in: empresaIdsPermitidos } }
          : null; // null = usuário sem nenhuma empresa vinculada (não deve consultar nada!)

  return {
    isAdmin,
    isCliente,
    ehContadorTerceiro,
    vinculoTerceiro,
    allowedRoutes,
    empresaAlvo,
    filtroEmpresas,
  };
}
