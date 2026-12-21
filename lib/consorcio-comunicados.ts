/**
 * Comunicados do consultor de consórcio: um texto (com imagem ou PDF opcional) enviado nos grupos de
 * WhatsApp dos clientes dele. Roda em segundo plano, com pausa entre os grupos (anti-banimento), e
 * guarda o andamento para a tela mostrar "enviando 120 de 443".
 *
 * Só grupos de clientes do próprio consultor: grupos escolhidos na tela que não são da carteira dele
 * são ignorados.
 */
import crypto from 'crypto';
import db from './prisma';
import { sendBaileysLiveMessage } from './baileys-manager';
import {
  carregarPainelConsorcio,
  ensureConsorcioTables,
  renderizarLegendaAssembleiaConsorcio,
  whatsappConsorcioProntoParaEnviar,
} from './consorcio-service';
import { ownerIdWhatsAppConsorcio } from './consorcio-utils';
import { aguardarVezRitmo, registrarEnvioRitmo } from './consorcio-ritmo';

export interface DestinoComunicado {
  jid: string;
  nomeCliente: string;
  nomeGrupo: string;
  cotas: string[];
  grupos: string[];
}

export interface ComunicadoConsorcio {
  id: string;
  texto: string;
  anexoNome: string;
  anexoTipo: '' | 'image' | 'document';
  total: number;
  enviados: number;
  erros: number;
  status: 'enviando' | 'concluido' | 'interrompido';
  tipo: 'comunicado' | 'assembleia';
  /** Por que está parado agora: fora do horário comercial ou teto diário do número. */
  espera: '' | 'horario' | 'limite_dia';
  criadoEm: string;
  concluidoEm: string | null;
}

const LIMITE_ANEXO_BYTES = 15 * 1024 * 1024;
// Quantos envios em segundo plano cada consultor tem rodando agora
const emAndamento = new Map<string, number>();

let tabelaPronta = false;
async function ensureTabelaComunicados() {
  if (tabelaPronta) return;
  await ensureConsorcioTables();
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_comunicados (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      texto TEXT NOT NULL DEFAULT '',
      anexo_nome TEXT NOT NULL DEFAULT '',
      anexo_tipo TEXT NOT NULL DEFAULT '',
      total INTEGER NOT NULL DEFAULT 0,
      enviados INTEGER NOT NULL DEFAULT 0,
      erros INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'enviando',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      concluido_em TIMESTAMPTZ
    )
  `);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_comunicados ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'comunicado'`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_comunicados ADD COLUMN IF NOT EXISTS espera TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_consorcio_comunicados_dono ON consorcio_comunicados(dono_user_id, created_at DESC)`
  );
  // Servidor reiniciou no meio de um envio: o que estava "enviando" neste processo não existe mais
  await db
    .$executeRawUnsafe(
      `UPDATE consorcio_comunicados SET status = 'interrompido', concluido_em = NOW() WHERE status = 'enviando'`
    )
    .catch(() => {});
  tabelaPronta = true;
}

/** Grupos de WhatsApp dos clientes ativos do consultor (um por grupo, com as cotas de cada um). */
export async function listarDestinosComunicado(donoUserId: string): Promise<DestinoComunicado[]> {
  const painel = await carregarPainelConsorcio(donoUserId);
  const mapa = new Map<string, { nomeCliente: string; nomeGrupo: string; cotas: Set<string>; grupos: Set<string> }>();
  const clientesAtivos = painel.clientes.filter((c) => c.status !== 'inativo');
  const idsAtivos = new Set(clientesAtivos.map((c) => c.id));

  for (const cota of painel.cotas) {
    if (cota.status === 'cancelada' || cota.status === 'quitada') continue;
    if (!idsAtivos.has(cota.clienteId)) continue;
    const cli = clientesAtivos.find((c) => c.id === cota.clienteId);
    const jid = String(cota.whatsappGrupoJid || cli?.whatsappGrupoJid || '').trim();
    if (!jid.endsWith('@g.us')) continue;
    const atual = mapa.get(jid) || {
      nomeCliente: cli?.nome || '',
      nomeGrupo: cota.whatsappGrupoNome || cli?.whatsappGrupoNome || '',
      cotas: new Set<string>(),
      grupos: new Set<string>(),
    };
    if (cota.cota) atual.cotas.add(cota.cota);
    if (cota.grupo) atual.grupos.add(cota.grupo);
    mapa.set(jid, atual);
  }
  for (const cli of clientesAtivos) {
    const jid = String(cli.whatsappGrupoJid || '').trim();
    if (!jid.endsWith('@g.us') || mapa.has(jid)) continue;
    mapa.set(jid, { nomeCliente: cli.nome || '', nomeGrupo: cli.whatsappGrupoNome || '', cotas: new Set(), grupos: new Set() });
  }

  return Array.from(mapa.entries())
    .map(([jid, v]) => ({
      jid,
      nomeCliente: v.nomeCliente,
      nomeGrupo: v.nomeGrupo || v.nomeCliente || jid,
      cotas: Array.from(v.cotas),
      grupos: Array.from(v.grupos),
    }))
    .sort((a, b) => (a.nomeCliente || a.nomeGrupo).localeCompare(b.nomeCliente || b.nomeGrupo, 'pt-BR'));
}

function tipoDoAnexo(dataUrl: string): '' | 'image' | 'document' {
  if (!dataUrl) return '';
  if (/^data:image\//i.test(dataUrl)) return 'image';
  if (/^data:application\/pdf/i.test(dataUrl)) return 'document';
  return '';
}

/**
 * Envio em segundo plano para uma lista de grupos, no ritmo anti-banimento do número
 * (o mesmo dos boletos: ver consorcio-ritmo.ts). Grava o andamento em consorcio_comunicados.
 */
export async function iniciarEnvioGruposConsorcio(params: {
  donoUserId: string;
  tipo: 'comunicado' | 'assembleia';
  /** Texto mostrado no histórico. */
  textoResumo: string;
  destinos: Array<{ jid: string; texto: string }>;
  anexoDataUrl?: string;
  anexoNome?: string;
  anexoTipo?: '' | 'image' | 'document';
  /** Só para testes: sem esperar o ritmo. */
  semRitmo?: boolean;
}): Promise<{ id: string; concluido: Promise<void> }> {
  await ensureTabelaComunicados();
  const ownerId = ownerIdWhatsAppConsorcio(params.donoUserId);
  const anexo = String(params.anexoDataUrl || '');
  const anexoTipo = params.anexoTipo || '';
  const anexoNome = String(params.anexoNome || '');
  const id = `com_${crypto.randomUUID()}`;
  await db.$executeRawUnsafe(
    `INSERT INTO consorcio_comunicados (id, dono_user_id, texto, anexo_nome, anexo_tipo, total, status, tipo)
     VALUES ($1, $2, $3, $4, $5, $6, 'enviando', $7)`,
    id,
    params.donoUserId,
    params.textoResumo,
    anexoNome,
    anexoTipo,
    params.destinos.length,
    params.tipo
  );

  emAndamento.set(params.donoUserId, (emAndamento.get(params.donoUserId) || 0) + 1);
  const concluido = (async () => {
    let enviados = 0;
    let erros = 0;
    let esperaAtual = '';
    const marcarEspera = (motivo: string) => {
      const espera = motivo === 'horario' || motivo === 'limite_dia' ? motivo : '';
      if (espera === esperaAtual) return;
      esperaAtual = espera;
      db.$executeRawUnsafe(`UPDATE consorcio_comunicados SET espera = $2 WHERE id = $1`, id, espera).catch(() => {});
    };
    try {
      for (let i = 0; i < params.destinos.length; i++) {
        const d = params.destinos[i];
        if (!params.semRitmo) {
          await aguardarVezRitmo(ownerId, { aoEsperar: marcarEspera });
          marcarEspera('');
        }
        const res = await sendBaileysLiveMessage(
          d.jid,
          d.texto,
          anexoTipo
            ? {
                mediaType: anexoTipo,
                mediaUrl: anexo,
                fileName: anexoNome,
                mimeType: anexoTipo === 'document' ? 'application/pdf' : undefined,
                liberadoConsorcio: true,
              }
            : { liberadoConsorcio: true },
          ownerId
        ).catch(() => null);
        if (res?.sent) enviados++;
        else erros++;
        if (!params.semRitmo) registrarEnvioRitmo(ownerId, Boolean(res?.sent));
        await db
          .$executeRawUnsafe(`UPDATE consorcio_comunicados SET enviados = $2, erros = $3 WHERE id = $1`, id, enviados, erros)
          .catch(() => {});
      }
      await db
        .$executeRawUnsafe(
          `UPDATE consorcio_comunicados SET status = 'concluido', espera = '', enviados = $2, erros = $3, concluido_em = NOW() WHERE id = $1`,
          id,
          enviados,
          erros
        )
        .catch(() => {});
    } catch (err) {
      console.warn('[Consórcio] Envio nos grupos interrompido:', err);
      await db
        .$executeRawUnsafe(
          `UPDATE consorcio_comunicados SET status = 'interrompido', espera = '', enviados = $2, erros = $3, concluido_em = NOW() WHERE id = $1`,
          id,
          enviados,
          erros
        )
        .catch(() => {});
    } finally {
      const n = (emAndamento.get(params.donoUserId) || 1) - 1;
      if (n <= 0) emAndamento.delete(params.donoUserId);
      else emAndamento.set(params.donoUserId, n);
    }
  })();
  return { id, concluido };
}

export function envioGruposEmAndamento(donoUserId: string): boolean {
  return (emAndamento.get(donoUserId) || 0) > 0;
}

export async function enviarComunicadoConsorcio(params: {
  donoUserId: string;
  texto: string;
  anexoDataUrl?: string;
  anexoNome?: string;
  /** Vazio = todos os grupos dos clientes. */
  gruposJids?: string[];
  /** Só para testes: sem pausa entre grupos. */
  semPausa?: boolean;
}): Promise<{ ok: boolean; id?: string; totalDestinos: number; motivo?: string; concluido?: Promise<void> }> {
  await ensureTabelaComunicados();
  const texto = String(params.texto || '').trim();
  const anexo = String(params.anexoDataUrl || '').trim();
  const anexoTipo = tipoDoAnexo(anexo);

  if (!texto && !anexo) return { ok: false, totalDestinos: 0, motivo: 'Escreva o comunicado ou anexe uma imagem/PDF.' };
  if (anexo && !anexoTipo) return { ok: false, totalDestinos: 0, motivo: 'O anexo precisa ser uma imagem ou um PDF.' };
  if (anexo && Math.floor((anexo.length * 3) / 4) > LIMITE_ANEXO_BYTES) {
    return { ok: false, totalDestinos: 0, motivo: 'O anexo passa de 15 MB. Envie um arquivo menor.' };
  }
  if (envioGruposEmAndamento(params.donoUserId)) {
    return { ok: false, totalDestinos: 0, motivo: 'Já existe um comunicado sendo enviado. Aguarde terminar para mandar outro.' };
  }

  const ownerId = ownerIdWhatsAppConsorcio(params.donoUserId);
  if (!(await whatsappConsorcioProntoParaEnviar(ownerId))) {
    return {
      ok: false,
      totalDestinos: 0,
      motivo: 'O WhatsApp do consórcio está desconectado. Abra "WhatsApp & Grupos" e leia o QR Code com o celular do consultor.',
    };
  }

  const todos = await listarDestinosComunicado(params.donoUserId);
  const escolhidos = Array.isArray(params.gruposJids) ? params.gruposJids.map((j) => String(j || '').trim()).filter(Boolean) : [];
  // Só grupos da carteira do próprio consultor, mesmo que a tela mande outro JID
  const destinos = escolhidos.length > 0 ? todos.filter((d) => escolhidos.includes(d.jid)) : todos;
  if (destinos.length === 0) {
    return {
      ok: false,
      totalDestinos: 0,
      motivo: escolhidos.length > 0
        ? 'Nenhum dos grupos escolhidos é de cliente da sua carteira.'
        : 'Nenhum cliente com grupo de WhatsApp vinculado. Vincule os grupos em "Clientes & Cotas".',
    };
  }

  const anexoNome = String(params.anexoNome || '').trim().slice(0, 120) || (anexoTipo === 'image' ? 'comunicado.jpg' : anexoTipo ? 'comunicado.pdf' : '');
  const { id, concluido } = await iniciarEnvioGruposConsorcio({
    donoUserId: params.donoUserId,
    tipo: 'comunicado',
    textoResumo: texto,
    destinos: destinos.map((d) => ({
      jid: d.jid,
      texto: texto
        ? renderizarLegendaAssembleiaConsorcio({
            template: texto,
            clienteNome: d.nomeCliente,
            cota: d.cotas.join(', '),
            grupo: d.grupos.join(', '),
          })
        : '',
    })),
    anexoDataUrl: anexo,
    anexoNome,
    anexoTipo,
    semRitmo: params.semPausa,
  });

  return { ok: true, id, totalDestinos: destinos.length, concluido };
}

export async function listarComunicadosConsorcio(donoUserId: string, limite = 10): Promise<ComunicadoConsorcio[]> {
  await ensureTabelaComunicados();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT id, texto, anexo_nome, anexo_tipo, total, enviados, erros, status, tipo, espera, created_at, concluido_em
         FROM consorcio_comunicados WHERE dono_user_id = $1 ORDER BY created_at DESC LIMIT $2`,
      donoUserId,
      limite
    )
    .catch(() => []);
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    id: String(r.id),
    texto: String(r.texto || ''),
    anexoNome: String(r.anexo_nome || ''),
    anexoTipo: (String(r.anexo_tipo || '') as ComunicadoConsorcio['anexoTipo']) || '',
    total: Number(r.total || 0),
    enviados: Number(r.enviados || 0),
    erros: Number(r.erros || 0),
    status: (String(r.status || 'concluido') as ComunicadoConsorcio['status']),
    tipo: (String(r.tipo || 'comunicado') as ComunicadoConsorcio['tipo']),
    espera: (String(r.espera || '') as ComunicadoConsorcio['espera']),
    criadoEm: new Date(r.created_at).toISOString(),
    concluidoEm: r.concluido_em ? new Date(r.concluido_em).toISOString() : null,
  }));
}
