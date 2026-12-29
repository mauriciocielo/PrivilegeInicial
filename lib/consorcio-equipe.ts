import db from './prisma';
import type { SessionPayload } from './session';

export type PerfilEquipe = 'relacionamento' | 'financeiro' | 'administrador';
export const prefixoEquipe = 'equipecons_';

export async function prepararEquipe() {
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS consorcio_equipe_admin (
    usuario TEXT PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE,
    titular TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    perfil TEXT NOT NULL CONSTRAINT equipe_perfil_v2 CHECK (perfil IN ('relacionamento','financeiro','administrador')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE, CHECK (usuario <> titular)
  )`);
  await db.$executeRawUnsafe(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'consorcio_equipe_admin'::regclass
        AND conname = 'consorcio_equipe_admin_perfil_check') THEN
        ALTER TABLE consorcio_equipe_admin DROP CONSTRAINT consorcio_equipe_admin_perfil_check,
          ADD CONSTRAINT equipe_perfil_v2 CHECK (perfil IN ('relacionamento','financeiro','administrador'));
      END IF;
    END $$`);
}

// A conta auxiliar nasce sem empresas próprias. O vínculo é relido a cada requisição.
export async function acessoEquipe(session: SessionPayload, caminho: string): Promise<SessionPayload | null> {
  const [vinculo] = await db.$queryRawUnsafe<{ titular: string; perfil: PerfilEquipe; empresas: string[] }[]>(
    `SELECT e.titular, e.perfil, u."empresaIds" AS empresas
      FROM consorcio_equipe_admin e JOIN "User" u ON u.id=e.titular
      JOIN "User" a ON a.id=e.usuario
      WHERE e.usuario=$1 AND e.ativo AND a.role='cliente' AND 'somente-consorcio'=ANY(a."allowedRoutes")`,
    session.userId);
  if (!vinculo || vinculo.titular.startsWith(prefixoEquipe)) return null;
  const { titular, perfil, empresas } = vinculo;
  const acesso = { ...session, empresaIds: [] as string[], perfilEquipe: perfil, whatsappScope: 'consorcio' as const };
  const path = caminho.replace(/\/+$/, '');
  if (path === '/api/consorcio/equipe' && perfil === 'administrador') {
    return { ...acesso, titularConsorcio: titular };
  }
  if (/^\/api\/consorcio(?:\/(grupos|boletos))?$/.test(path) ||
      /^\/api\/whatsapp\/(chats|messages|config|protocols|qrcode|status)$/.test(path)) {
    return { ...acesso, titularConsorcio: titular };
  }
  if (/^\/api\/nfse(?:\/|$)/.test(path) || /^\/api\/empresas\/[^/]+\/nfse-config$/.test(path)) {
    return perfil === 'financeiro' || perfil === 'administrador' ? { ...acesso, empresaIds: empresas || [] } : null;
  }
  if (path.startsWith('/api/consorcio/') || path.startsWith('/api/whatsapp/')) return null;
  return acesso;
}

export function semComissoes<T extends { comissaoPct?: number; comissaoParcelas?: number }>(item: T) {
  const { comissaoPct, comissaoParcelas, ...resto } = item;
  return resto;
}
