import { requireAuth } from '../../../../lib/api-auth';
import { acessoNegado } from '../../../../lib/nfse/servidor';
import { processarCnd } from '../../../../lib/certidoes/processar-cnd';
import { configurarCnd } from '../../../../lib/certidoes/agendar-cnd';
export const maxDuration = 90;
const erro = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  if (!['consultor', 'administrador'].includes(auth.session.role)) return erro('Sem acesso.', 403);
  const body = await request.json().catch(() => null);
  const empresaId = typeof body?.empresaId === 'string' ? body.empresaId : '';
  if (!empresaId) return erro('Selecione a empresa.', 400);
  const negado = await acessoNegado(auth.session, empresaId);
  if (negado) return negado;
  if (body.agendar !== undefined) {
    if (typeof body.agendar !== 'boolean') return erro('Opção inválida.', 400);
    return configurarCnd(empresaId, auth.session.userId, body.agendar);
  }
  return processarCnd(empresaId, auth.session.userId);
}
