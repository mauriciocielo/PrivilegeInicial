import { z } from "zod";
import { areas, categorias, diretores, paginas } from "./catalogo";
import { numero, slugValido, tiposProva } from "./tipos";
const curto = z.string().trim().min(1).max(160);
const tel = curto
  .transform(numero)
  .refine((n) => /^55[1-9]{2}\d{8,9}$/.test(n));
export const contato = z.object({
  nome: curto,
  empresa: curto,
  cidade: curto,
  whatsapp: tel,
  email: curto.email(),
  segmento: curto,
  faturamento: z.string().max(60).optional(),
  colaboradores: z
    .string()
    .regex(/^\d{0,8}$/)
    .optional(),
  dificuldade: z.string().trim().min(1).max(1800),
  area: z.enum(areas),
  aceite: z.literal("on"),
  indicado: z.literal("on").optional(),
  ref: z.string().max(255).default(""),
  utm_source: z.string().max(120).default(""),
  utm_medium: z.string().max(120).default(""),
  utm_campaign: z.string().max(120).default(""),
});
export const documento = z
  .object({
    id: curto.refine(slugValido),
    kind: z.enum(["pagina", "artigo", "case", "prova", "canais"]),
    title: curto,
    text: z.string().max(60000),
    seo: z.string().max(100).optional(),
    desc: z.string().max(320).optional(),
    author: curto.optional(),
    category: curto.optional(),
    published: z.boolean(),
    proof: z.string().max(500).optional(),
    fields: z.array(z.string().max(3000)).length(8).optional(),
    phones: z
      .object({ Contabilidade: tel, Consultoria: tel, BPO: tel })
      .optional(),
    link: z
      .union([z.literal(""), z.string().url().startsWith("https://").max(600)])
      .optional(),
    consent: z.boolean().optional(),
  })
  .refine((d) => {
    if (d.kind === "canais")
      return d.id === "canais" && !!d.phones && d.published;
    if (d.kind === "pagina")
      return paginas.some((p) => p.id === d.id) && !!d.text.trim();
    if (!d.id.startsWith(d.kind + "-")) return false;
    if (!d.published) return true;
    if (!d.consent || !d.proof?.trim()) return false;
    if (d.kind === "artigo")
      return (
        !!d.text.trim() &&
        diretores.some((p) => p.id === d.author) &&
        categorias.includes(d.category || "")
      );
    if (d.kind === "case")
      return !!d.fields?.slice(0, 7).every((v) => v.trim());
    return !!d.text.trim() && tiposProva.includes(d.category || "");
  });
export const evento = z.enum([
  "page_view",
  "phone_click",
  "whatsapp_click",
  "agendamento",
]);
export function mesmoSite(req: Request) {
  const origin = req.headers.get("origin");
  return (
    req.headers.get("content-type")?.split(";")[0] === "application/json" &&
    !!origin &&
    URL.canParse(origin) &&
    new URL(origin).host === req.headers.get("host") &&
    req.headers.get("sec-fetch-site") !== "cross-site"
  );
}
