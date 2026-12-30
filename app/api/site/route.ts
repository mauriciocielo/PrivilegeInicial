import db from "../../../lib/prisma";
import { preparar, publico, metrica } from "../../../lib/site/db";
import { contato, evento, mesmoSite } from "../../../lib/site/validar";
import { linkWa, origem } from "../../../lib/site/tipos";
import { rotaSite } from "../../../lib/site/rotas";
import { checkRateLimit, getClientKey } from "../../../lib/rate-limit";
export async function POST(req: Request) {
  if (!mesmoSite(req)) return new Response(null, { status: 403 });
  if (Number(req.headers.get("content-length")) > 16000)
    return new Response(null, { status: 413 });
  const data = await req.json().catch(() => null);
  if (
    typeof data?.page !== "string" ||
    data.page.length > 130 ||
    !rotaSite(data.page)
  )
    return new Response(null, { status: 400 });
  const metric = data.event !== undefined;
  if (
    !checkRateLimit(
      "site:" + metric + ":" + getClientKey(req),
      metric ? 120 : 5,
      60000,
    ).allowed
  )
    return new Response(null, { status: 429 });
  if (metric) {
    const ev = evento.safeParse(data.event);
    if (!ev.success) return new Response(null, { status: 400 });
    await metrica(data.page, ev.data);
    return new Response(null, { status: 204 });
  }
  const result = contato.safeParse(data);
  if (!result.success) return new Response(null, { status: 422 });
  const d = result.data;
  await preparar();
  const { phones } = await publico();
  const lead = {
    ...d,
    page: data.page,
    origem: d.indicado ? "Indicação" : origem(d.utm_source, d.ref),
  };
  await db.$executeRawUnsafe(
    "INSERT INTO site_contatos(id,dados) VALUES ($1,$2::jsonb)",
    crypto.randomUUID(),
    JSON.stringify(lead),
  );
  await metrica(data.page, "diagnostico").catch(() => {});
  return Response.json({ url: linkWa(phones[d.area], d.area) });
}
