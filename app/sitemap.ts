import type { MetadataRoute } from "next";
import { base, paginas } from "../lib/site/catalogo";
import { publico } from "../lib/site/db";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { docs } = await publico();
  return [
    ...paginas.map((p) => ({
      url: base + "/" + (p.id === "inicio" ? "" : p.id),
      lastModified: docs.find((d) => d.id === p.id)?.updated,
    })),
    ...docs
      .filter((d) => d.kind === "artigo")
      .map((d) => ({
        url: base + "/conteudos/" + d.id.slice(7),
        lastModified: d.updated,
      })),
    ...["privacidade", "termos"].map((id) => ({ url: base + "/" + id })),
  ];
}
