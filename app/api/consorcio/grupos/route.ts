import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { listarGruposBaileys, peekBaileysSessionStatus } from '../../../../lib/baileys-manager';
import { getWhatsAppConfig } from '../../../../lib/whatsapp-service';
import { getEmailDbPool } from '../../../../lib/email-db';
import { ownerIdWhatsAppConsorcio } from '../../../../lib/consorcio-utils';

export const dynamic = 'force-dynamic';

/**
 * GET /api/consorcio/grupos
 * Lista todos os grupos (@g.us) do WhatsApp conectado do próprio assessor de consórcios.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const ownerId = ownerIdWhatsAppConsorcio(auth.session.userId);
    const status = peekBaileysSessionStatus(ownerId);
    const config = await getWhatsAppConfig(ownerId).catch(() => null);
    const mapa = new Map<string, { jid: string; nome: string; participantes: number }>();

    // Se a sessão ainda não acordou em memória após restart, mas consta conectada no banco,
    // `listarGruposBaileys` chama `ensureBaileysConnected(true, ownerId)` para restaurar e buscar ao vivo.
    let conectado = status?.status === 'conectado';
    if (conectado || config?.status === 'conectado') {
      const aoVivo = await listarGruposBaileys(ownerId).catch(() => []);
      if (aoVivo.length > 0) {
        conectado = true;
      } else {
        conectado = peekBaileysSessionStatus(ownerId)?.status === 'conectado';
      }
      for (const g of aoVivo) {
        mapa.set(g.jid, g);
      }
    }

    try {
      const pool = getEmailDbPool();
      if (pool) {
        const res = await pool.query(
          `SELECT DISTINCT remote_jid, name
             FROM whatsapp_chats
            WHERE owner_id = $1 AND remote_jid LIKE '%@g.us'
            ORDER BY name ASC`,
          [ownerId]
        );
        for (const row of res.rows) {
          const jid = String(row.remote_jid || '').trim();
          if (!jid.endsWith('@g.us')) continue;
          if (!mapa.has(jid)) {
            const nome = String(row.name || jid).replace(/^👥\s*/, '').trim() || jid;
            mapa.set(jid, { jid, nome, participantes: 0 });
          }
        }
      }
    } catch {
      // tabela opcional
    }

    const grupos = Array.from(mapa.values()).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return NextResponse.json({
      ok: true,
      conectado,
      grupos,
    });
  } catch (error) {
    console.error('Erro em GET /api/consorcio/grupos:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao listar grupos do WhatsApp.' }, { status: 500 });
  }
}
