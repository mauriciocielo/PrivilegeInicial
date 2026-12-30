import { ownerIdWhatsAppConsorcio } from './consorcio-utils';
import type { SessionPayload } from './session';

// Contas dedicadas de assessores também usam a rota /cliente/consorcio.
// A sessão autenticada define a linha. O Referer restringe a tela dentro do aplicativo.
function hostDe(url?: string): string {
  try { return url ? new URL(url).host : ''; } catch { return ''; }
}

/** Domínios públicos de onde o painel é aberto (as APIs podem estar atrás de proxy em outro host). */
const DOMINIOS_DO_PAINEL = [
  'privilegecontabilidade.cnt.br',
  'www.privilegecontabilidade.cnt.br',
  hostDe(process.env.NEXT_PUBLIC_APP_URL),
  hostDe(process.env.APP_URL),
].filter(Boolean);

export function autorizarPainelConsorcio(
  req: Request,
  session: Pick<SessionPayload, 'userId' | 'role' | 'whatsappScope'>,
  ownerId = ownerIdWhatsAppConsorcio(session.userId),
): string | undefined {
  if (!session.userId || session.whatsappScope === 'clinica') return;
  if (session.role !== 'consultor' && session.whatsappScope !== 'consorcio') return;
  if (ownerId !== ownerIdWhatsAppConsorcio(session.userId)) return;
  try {
    const pagina = new URL(req.headers.get('referer') || '');
    // Em produção as páginas saem pela Netlify e o /api/whatsapp é repassado ao Railway
    // (netlify.toml): lá Host e X-Forwarded-Host são o endereço do Railway, não o domínio público.
    const host = req.headers.get('host') || new URL(req.url).host;
    const encaminhado = (req.headers.get('x-forwarded-host') || '').split(',')[0].trim();
    if (![host, encaminhado, ...DOMINIOS_DO_PAINEL].includes(pagina.host) || !/^https?:$/.test(pagina.protocol)) return;
    const origem = req.headers.get('origin');
    if (origem && origem !== pagina.origin) return;
    if (!/^\/(cliente|consultor)\/consorcio\/?$/.test(pagina.pathname)) return;
    return ownerId;
  } catch {
    return;
  }
}
