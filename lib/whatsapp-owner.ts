import { getSessionFromRequest } from './session';

/**
 * Resolve o identificador de instância WhatsApp do usuário autenticado.
 * - O administrador principal usa 'default' (preservando a sessão já pareada da Privilege),
 *   podendo também alternar se desejar.
 * - Cada usuário (consultor, cliente ou emissor de NFS-e) recebe seu próprio namespace
 *   isolado (`user_<userId>`), permitindo que cada usuário conecte um número diferente.
 */
export function resolveWhatsAppOwnerId(
  req?: Request,
  sessionOverride?: { userId: string; titularConsorcio?: string; role: string; whatsappScope?: string } | null
): string {
  if (!req) return 'default';

  try {
    const url = new URL(req.url);
    const explicitScope = url.searchParams.get('ownerId') || req.headers.get('x-whatsapp-owner');
    const session = sessionOverride ?? getSessionFromRequest(req);

    if (!session) {
      return explicitScope === 'linha2' ? 'default_linha2' : 'default';
    }

    const cleanUserId = String(session.titularConsorcio ?? session.userId).replace(/[^a-zA-Z0-9_-]/g, '_');
    // Uma sessao dedicada continua na propria linha mesmo sem cabecalho.
    if (session.whatsappScope === 'consorcio' || session.whatsappScope === 'clinica') {
      return session.whatsappScope + '_' + cleanUserId;
    }
    const baseOwner =
      session.role === 'administrador' ||
      session.whatsappScope === 'default' ||
      (session.role === 'consultor' && session.whatsappScope !== 'individual')
        ? 'default'
        : `user_${cleanUserId}`;

    if (explicitScope && explicitScope.trim()) {
      const cleanScope = explicitScope.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      if (cleanScope === 'clinica' || cleanScope === `clinica_${cleanUserId}`) {
        return `clinica_${cleanUserId}`;
      }
      if (cleanScope === 'consorcio' || cleanScope === `consorcio_${cleanUserId}`) {
        return `consorcio_${cleanUserId}`;
      }
      if (cleanScope === 'pessoal' || cleanScope === `pessoal_${cleanUserId}`) {
        return `pessoal_${cleanUserId}`;
      }
      if (cleanScope === 'linha2' || cleanScope === `${baseOwner}_linha2`) {
        return `${baseOwner}_linha2`;
      }
      if (cleanScope === 'linha1' || cleanScope === baseOwner) {
        return baseOwner;
      }
      if (session.role === 'administrador') {
        return cleanScope;
      }
    }

    return baseOwner;
  } catch {
    return 'default';
  }
}
