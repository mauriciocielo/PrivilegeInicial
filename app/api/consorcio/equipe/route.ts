import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/api-auth';
import { hashPassword } from '@/lib/auth-hash';
import { autorizarPainelConsorcio } from '@/lib/consorcio-envio-manual';
import { prefixoEquipe, prepararEquipe } from '@/lib/consorcio-equipe';
import db from '@/lib/prisma';

const erro = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function gerenciar(req: Request) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;
  const delegado = auth.session.perfilEquipe === 'administrador';
  const titular = auth.session.titularConsorcio ?? auth.session.userId;
  if ((auth.session.perfilEquipe && !delegado) || titular.startsWith(prefixoEquipe) || !autorizarPainelConsorcio(req, auth.session)) {
    return erro('Gestão de acessos restrita ao titular e aos administradores da carteira.', 403);
  }
  await prepararEquipe();
  if (req.method === 'POST') {
    const b = await req.json().catch(() => null);
    if (!b || !['criar', 'alterar', 'suspender', 'reativar'].includes(b.acao)) return erro('Operação inválida.');
    if (['criar', 'alterar'].includes(b.acao) && !['financeiro', 'relacionamento', 'administrador'].includes(b.perfil)) return erro('Selecione o perfil.');
    if (delegado && b.perfil === 'administrador') return erro('Só o titular pode conceder acesso administrativo.', 403);
    if (b.acao === 'criar') {
      const name = String(b.nome || '').trim();
      const email = String(b.email || '').trim().toLowerCase();
      if (!name || name.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return erro('Confira nome e e-mail.');
      if (typeof b.senha !== 'string' || b.senha.trim().length < 12 || Buffer.byteLength(b.senha) > 72) {
        return erro('Use uma senha de pelo menos 12 caracteres e até 72 bytes.');
      }
      const id = prefixoEquipe + randomUUID();
      const password = hashPassword(b.senha);
      try {
        await db.$transaction(async tx => {
          await tx.user.create({ data: { id, name, email, role: 'cliente', password, empresaIds: [],
            allowedRoutes: ['somente-consorcio', '/cliente/consorcio'] } });
          await tx.$executeRawUnsafe('INSERT INTO consorcio_equipe_admin (usuario,titular,perfil) VALUES ($1,$2,$3)', id,titular,b.perfil);
        });
      } catch (e) {
        if ((e as { code?: string }).code === 'P2002') return erro('E-mail já cadastrado. Use um endereço exclusivo para este acesso.', 409);
        throw e;
      }
    } else {
      const id = String(b.id || '');
      const n = b.acao === 'alterar'
        ? await db.$executeRawUnsafe("UPDATE consorcio_equipe_admin SET perfil=$3 WHERE usuario=$1 AND titular=$2 AND (NOT $4 OR perfil <> 'administrador')", id,titular,b.perfil,delegado)
        : await db.$executeRawUnsafe("UPDATE consorcio_equipe_admin SET ativo=$3 WHERE usuario=$1 AND titular=$2 AND (NOT $4 OR perfil <> 'administrador')", id,titular,b.acao === 'reativar',delegado);
      if (!n) return erro('Acesso não encontrado.', 404);
    }
  }
  const membros = await db.$queryRawUnsafe(`SELECT u.id, u.name AS nome, u.email, e.perfil, e.ativo
    FROM consorcio_equipe_admin e JOIN "User" u ON u.id=e.usuario WHERE e.titular=$1 ORDER BY u.name`, titular);
  return NextResponse.json({ membros }, { headers: { 'Cache-Control': 'private, no-store' } });
}
export async function GET(req: Request) { return gerenciar(req); }
export async function POST(req: Request) { return gerenciar(req); }
