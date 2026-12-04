// A tabela financas_pessoais_assinaturas guarda o Privilege Léo (modulo 'pf') e o Privilege Clínicas
// (modulo 'clinica'). O que é do Léo — bom dia, lembretes, termo do Léo, finanças pessoais no WhatsApp,
// sentinela — não pode tratar o dono de clínica como assinante do Léo.
import db from './prisma';

let colunaGarantida = false;

/** A coluna nasce no ensureFinancasAssinaturasTable; aqui garante antes de filtrar por ela. */
export async function garantirColunaModulo(): Promise<void> {
  if (colunaGarantida) return;
  try {
    await db.$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS modulo TEXT NOT NULL DEFAULT 'pf'`);
    colunaGarantida = true;
  } catch {
    // sem banco (teste) ou sem permissão: a consulta seguinte decide; tenta de novo na próxima chamada
  }
}

/** Trecho de SQL: só assinaturas do Léo (exclui as de clínica). */
export const SO_ASSINATURA_LEO = `COALESCE(modulo, 'pf') <> 'clinica'`;
