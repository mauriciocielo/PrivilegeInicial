import db from "../prisma";
import { cache } from "react";
import type { Documento } from "./tipos";
import { telefones } from "./catalogo";
let pronta: Promise<void> | undefined;
export function preparar() {
  return (pronta ??= (async () => {
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS site_documentos(id text PRIMARY KEY, dados jsonb NOT NULL)`,
    );
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS site_contatos(id text PRIMARY KEY, criado timestamptz DEFAULT now(), dados jsonb NOT NULL)`,
    );
    await db.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS site_metricas(dia date, pagina text, evento text, total bigint DEFAULT 1, PRIMARY KEY(dia,pagina,evento))`,
    );
  })().catch((e) => {
    pronta = undefined;
    throw e;
  }));
}
export async function documentos(todos = false) {
  if (todos) await preparar();
  const rows = await db.$queryRawUnsafe<{ dados: Documento }[]>(
    `SELECT dados FROM site_documentos WHERE $1 OR dados->>'published'='true' ORDER BY dados->>'date' DESC`,
    todos,
  );
  return rows.map(({ dados: { proof, consent, ...d } }) =>
    todos ? { ...d, proof, consent } : d,
  );
}
export const publico = cache(async () => {
  let docs: Documento[] = [];
  try {
    docs = await documentos();
  } catch (e) {
    // A instalação ainda sem tabelas exibe o portfólio institucional.
    if ((e as { meta?: { code?: string } }).meta?.code !== "42P01")
      console.error("Conteúdo editorial temporariamente indisponível.");
  }
  const phones = {
    ...telefones,
    ...docs.find((d) => d.kind === "canais")?.phones,
  };
  return { docs, phones };
});
export async function metrica(pagina: string, evento: string) {
  await preparar();
  await db.$executeRawUnsafe(
    `INSERT INTO site_metricas(dia,pagina,evento) VALUES ((now() AT TIME ZONE 'America/Sao_Paulo')::date,$1,$2)
 ON CONFLICT(dia,pagina,evento) DO UPDATE SET total=site_metricas.total+1`,
    pagina,
    evento,
  );
}
