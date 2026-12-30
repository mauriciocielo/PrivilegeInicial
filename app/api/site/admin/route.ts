import { rascunhos } from "../../../../lib/site/rascunhos";
import { requireAuth } from "../../../../lib/api-auth";
import db from "../../../../lib/prisma";
import { documentos, preparar } from "../../../../lib/site/db";
import { documento, mesmoSite } from "../../../../lib/site/validar";
import type { Documento } from "../../../../lib/site/tipos";

async function negar(req: Request) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;
  if (
    auth.session.role !== "administrador" ||
    auth.session.userId.startsWith("equipecons_")
  )
    return new Response(null, { status: 403 });
}
export async function GET(req: Request) {
  const erro = await negar(req);
  if (erro) return erro;
  const docs = await documentos(true);
  const leads = await db.$queryRawUnsafe(
    "SELECT criado,dados FROM site_contatos ORDER BY criado DESC LIMIT 500",
  );
  const stats = await db.$queryRawUnsafe(
    "SELECT pagina,evento,sum(total)::int AS total FROM site_metricas WHERE dia >= current_date-29 GROUP BY pagina,evento ORDER BY total DESC",
  );
  return Response.json(
    { docs, leads, stats, rascunhos },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(req: Request) {
  const erro = await negar(req);
  if (erro) return erro;
  if (!mesmoSite(req)) return new Response(null, { status: 403 });
  const result = documento.safeParse(await req.json().catch(() => null));
  if (!result.success) return new Response(null, { status: 422 });
  await preparar();
  const d: Documento = result.data;
  const now = new Date().toISOString();
  d.updated = now;
  const rows = await db.$queryRawUnsafe<{ dados: Documento }[]>(
    "SELECT dados FROM site_documentos WHERE id=$1",
    d.id,
  );
  const date = rows[0]?.dados.date;
  if (date || d.published) d.date = date || now;
  await db.$executeRawUnsafe(
    "INSERT INTO site_documentos(id,dados) VALUES($1,$2::jsonb) ON CONFLICT(id) DO UPDATE SET dados=excluded.dados",
    d.id,
    JSON.stringify(d),
  );
  return Response.json(d);
}
