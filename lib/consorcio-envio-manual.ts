import { ownerIdWhatsAppConsorcio } from './consorcio-utils';
import type { SessionPayload } from './session';

// Contas dedicadas de assessores também usam a rota /cliente/consorcio.
// A sessão autenticada define a linha. O Referer restringe a tela dentro do aplicativo.
export function autorizarPainelConsorcio(
  req: Request,
  session: Pick<SessionPayload, 'userId' | 'role' | 'whatsappScope' | 'titularConsorcio'>,
  ownerId = ownerIdWhatsAppConsorcio(session.titularConsorcio ?? session.userId),
): string | undefined {
  if (!session.userId || session.whatsappScope === 'clinica') return;
  if (session.role !== 'consultor' && session.whatsappScope !== 'consorcio') return;
  if (ownerId !== ownerIdWhatsAppConsorcio(session.titularConsorcio ?? session.userId)) return;
  try {
    const pagina = new URL(req.headers.get('referer') || '');
    const host = req.headers.get('host') || new URL(req.url).host;
    // O proxy de /api/whatsapp/* no netlify.toml pode substituir o Host.
    // Não autorizar domínios enviados por X-Forwarded-Host nem outros destinos.
    const viaProxyWhatsApp =
      host === 'privilegeinicial-production.up.railway.app' &&
      pagina.origin === 'https://privilegecontabilidade.cnt.br' &&
      new URL(req.url).pathname.startsWith('/api/whatsapp/');
    if ((!viaProxyWhatsApp && pagina.host !== host) || !/^https?:$/.test(pagina.protocol)) return;
    const origem = req.headers.get('origin');
    if (origem && origem !== pagina.origin) return;
    if (!/^\/(cliente|consultor)\/consorcio\/?$/.test(pagina.pathname)) return;
    return ownerId;
  } catch {
    return;
  }
}
