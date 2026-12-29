import { createHash } from 'node:crypto';
import db from './prisma';

// Só os PDFs originais. Destinos, marcações e autorizações não são reaproveitados.
export async function prepararConferencia() {
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS consorcio_conferencia_pdf (
    dono_user_id TEXT NOT NULL, codigo TEXT NOT NULL, arquivo_nome TEXT NOT NULL,
    pdf BYTEA NOT NULL, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY(dono_user_id, codigo)
  )`);
}

export function identificarPdf(dataUrl: string) {
  if (!/^data:application\/pdf;base64,/i.test(dataUrl)) throw new Error('Formato de PDF inválido.');
  const pdf = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  if (!pdf.subarray(0, 1024).includes('%PDF-')) throw new Error('Arquivo sem cabeçalho PDF.');
  return { pdf, codigo: createHash('sha256').update(pdf).digest('hex') };
}

export async function guardarPdf(dono: string, arquivo: string, dataUrl: string) {
  const { codigo, pdf } = identificarPdf(dataUrl);
  await db.$executeRawUnsafe(`INSERT INTO consorcio_conferencia_pdf(dono_user_id,codigo,arquivo_nome,pdf)
    VALUES ($1,$2,$3,$4) ON CONFLICT (dono_user_id,codigo) DO NOTHING`, dono, codigo, arquivo, pdf);
  return codigo;
}

export async function listarConferencia(dono: string) {
  const rows = await db.$queryRawUnsafe<{codigo:string}[]>(
    'SELECT codigo FROM consorcio_conferencia_pdf WHERE dono_user_id=$1 ORDER BY criado_em,codigo', dono);
  return rows.map(r => r.codigo);
}

export async function recuperarPdfs(dono: string, codigos: string[]) {
  const rows = await db.$queryRawUnsafe<{codigo:string;arquivo_nome:string;pdf:Uint8Array}[]>(
    `SELECT codigo,arquivo_nome,pdf FROM consorcio_conferencia_pdf
     WHERE dono_user_id=$1 AND codigo=ANY($2::text[]) ORDER BY criado_em,codigo`, dono, codigos.slice(0, 15));
  return rows.map(r => ({ codigo: r.codigo, arquivoNome: r.arquivo_nome,
    dataUrl: 'data:application/pdf;base64,' + Buffer.from(r.pdf).toString('base64') }));
}

export async function retirarConferencia(dono: string, codigos: string[]) {
  if (codigos.length) await db.$executeRawUnsafe(
    'DELETE FROM consorcio_conferencia_pdf WHERE dono_user_id=$1 AND codigo=ANY($2::text[])', dono, codigos);
}
