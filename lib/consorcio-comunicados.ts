/**
 * Comunicados do consultor de consórcio: um texto (com imagem ou PDF opcional) enviado nos grupos de
 * WhatsApp dos clientes dele. Roda em segundo plano, com pausa entre os grupos (anti-banimento).
 *
 * A fila fica no banco (um registro por grupo em consorcio_comunicados_itens): se o servidor reiniciar no
 * meio, a fila do consórcio (a cada 5 s, no server.js) chama `retomarEnviosGruposPendentes` e o envio
 * continua de onde parou. Cada grupo é marcado "enviando" antes de sair; o que estava "enviando" na hora
 * da queda fica como erro e não é reenviado (não dá para saber se chegou, e grupo nenhum recebe duas vezes).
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
import { ownerIdWhatsAppConsorcio, type TipoBemConsorcio } from './consorcio-utils';
import { aguardarVezRitmo, registrarEnvioRitmo } from './consorcio-ritmo';
import type { MotivoEspera } from './consorcio-ritmo';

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
  status: 'enviando' | 'concluido' | 'interrompido' | 'cancelado';
  tipo: 'comunicado' | 'assembleia';
  /** Por que está parado agora: fora do horário comercial, teto diário do número ou WhatsApp desconectado. */
  espera: '' | 'horario' | 'limite_dia' | 'whatsapp';
  criadoEm: string;
  concluidoEm: string | null;
}

const LIMITE_ANEXO_BYTES = 15 * 1024 * 1024;

export interface ItemComunicado {
  id: string;
  jid: string;
  texto: string;
}

export interface CabecalhoComunicado {
  id: string;
  donoUserId: string;
  status: string;
  anexoData: string;
  anexoNome: string;
  anexoTipo: '' | 'image' | 'document';
}

/**
 * Acesso ao banco do motor de envio. Separado para os testes trocarem por uma versão em memória
 * (`usarRepositorioComunicadosParaTestes`) e para o teste de SQL rodar as consultas de verdade.
 */
export interface RepositorioComunicados {
  criar(c: { id: string; donoUserId: string; texto: string; anexoData: string; anexoNome: string; anexoTipo: string; total: number; tipo: string }): Promise<void>;
  inserirItens(comunicadoId: string, itens: Array<{ jid: string; texto: string }>): Promise<void>;
  /** 'preparando' → 'enviando', depois que todos os itens estão gravados. */
  ativar(comunicadoId: string): Promise<void>;
  carregar(comunicadoId: string): Promise<CabecalhoComunicado | null>;
  /** Só o status (sem trazer o anexo), para ver se foi cancelado. */
  statusAtual(comunicadoId: string): Promise<string>;
  /** Itens que estavam saindo quando o servidor caiu: viram erro (não reenvia). */
  encerrarIncertos(comunicadoId: string): Promise<void>;
  proximoItem(comunicadoId: string): Promise<ItemComunicado | null>;
  /** Marca o item como "enviando"; false se outro processo já pegou. */
  reservarItem(itemId: string): Promise<boolean>;
  concluirItem(itemId: string, enviado: boolean): Promise<void>;
  atualizarContadores(comunicadoId: string): Promise<void>;
  marcarEspera(comunicadoId: string, espera: string): Promise<void>;
  finalizar(comunicadoId: string, status: 'concluido' | 'interrompido'): Promise<void>;
  /** Encerra os que ficaram presos em 'preparando' (caiu enquanto gravava os itens). */
  limparPreparandoAntigos(): Promise<void>;
  pendentes(): Promise<string[]>;
  donoTemEnvioPendente(donoUserId: string): Promise<boolean>;
  cancelar(donoUserId: string, comunicadoId: string): Promise<boolean>;
}

const TAMANHO_LOTE_INSERT = 200;

export function repositorioComunicadosSql(banco: {
  executar: (sql: string, ...args: any[]) => Promise<number>;
  consultar: (sql: string, ...args: any[]) => Promise<any[]>;
}): RepositorioComunicados {
  return {
    async criar(c) {
      await banco.executar(
        `INSERT INTO consorcio_comunicados (id, dono_user_id, texto, anexo_data, anexo_nome, anexo_tipo, total, status, tipo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'preparando', $8)`,
        c.id,
        c.donoUserId,
        c.texto,
        c.anexoData,
        c.anexoNome,
        c.anexoTipo,
        c.total,
        c.tipo
      );
    },
    async inserirItens(comunicadoId, itens) {
      for (let i = 0; i < itens.length; i += TAMANHO_LOTE_INSERT) {
        const lote = itens.slice(i, i + TAMANHO_LOTE_INSERT);
        const args: any[] = [];
        const valores = lote.map((it, j) => {
          const ordem = i + j;
          args.push(`${comunicadoId}_${ordem}`, comunicadoId, ordem, it.jid, it.texto);
          const b = j * 5;
          return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5})`;
        });
        await banco.executar(
          `INSERT INTO consorcio_comunicados_itens (id, comunicado_id, ordem, jid, texto) VALUES ${valores.join(', ')}
           ON CONFLICT (comunicado_id, jid) DO NOTHING`,
          ...args
        );
      }
    },
    async ativar(comunicadoId) {
      await banco.executar(
        `UPDATE consorcio_comunicados SET status = 'enviando' WHERE id = $1 AND status = 'preparando'`,
        comunicadoId
      );
    },
    async carregar(comunicadoId) {
      const rows = await banco.consultar(
        `SELECT id, dono_user_id, status, anexo_data, anexo_nome, anexo_tipo FROM consorcio_comunicados WHERE id = $1`,
        comunicadoId
      );
      const r = rows?.[0];
      if (!r) return null;
      return {
        id: String(r.id),
        donoUserId: String(r.dono_user_id || ''),
        status: String(r.status || ''),
        anexoData: String(r.anexo_data || ''),
        anexoNome: String(r.anexo_nome || ''),
        anexoTipo: (String(r.anexo_tipo || '') as CabecalhoComunicado['anexoTipo']) || '',
      };
    },
    async statusAtual(comunicadoId) {
      const rows = await banco.consultar(`SELECT status FROM consorcio_comunicados WHERE id = $1`, comunicadoId);
      return String(rows?.[0]?.status || '');
    },
    async encerrarIncertos(comunicadoId) {
      await banco.executar(
        `UPDATE consorcio_comunicados_itens SET status = 'erro', enviado_em = NOW()
          WHERE comunicado_id = $1 AND status = 'enviando'`,
        comunicadoId
      );
    },
    async proximoItem(comunicadoId) {
      const rows = await banco.consultar(
        `SELECT id, jid, texto FROM consorcio_comunicados_itens
          WHERE comunicado_id = $1 AND status = 'fila' ORDER BY ordem LIMIT 1`,
        comunicadoId
      );
      const r = rows?.[0];
      return r ? { id: String(r.id), jid: String(r.jid), texto: String(r.texto || '') } : null;
    },
    async reservarItem(itemId) {
      const n = await banco.executar(
        `UPDATE consorcio_comunicados_itens SET status = 'enviando' WHERE id = $1 AND status = 'fila'`,
        itemId
      );
      return Number(n) === 1;
    },
    async concluirItem(itemId, enviado) {
      await banco.executar(
        `UPDATE consorcio_comunicados_itens SET status = $2, enviado_em = NOW() WHERE id = $1`,
        itemId,
        enviado ? 'enviado' : 'erro'
      );
    },
    async atualizarContadores(comunicadoId) {
      await banco.executar(
        `UPDATE consorcio_comunicados c SET
            enviados = (SELECT COUNT(*) FROM consorcio_comunicados_itens i WHERE i.comunicado_id = c.id AND i.status = 'enviado'),
            erros = (SELECT COUNT(*) FROM consorcio_comunicados_itens i WHERE i.comunicado_id = c.id AND i.status = 'erro')
          WHERE c.id = $1 AND EXISTS (SELECT 1 FROM consorcio_comunicados_itens i WHERE i.comunicado_id = c.id)`,
        comunicadoId
      );
    },
    async marcarEspera(comunicadoId, espera) {
      await banco.executar(`UPDATE consorcio_comunicados SET espera = $2 WHERE id = $1`, comunicadoId, espera);
    },
    async finalizar(comunicadoId, status) {
      // O anexo (imagem/PDF em base64) só serve enquanto envia: sai do banco ao terminar
      await banco.executar(
        `UPDATE consorcio_comunicados SET status = $2, espera = '', anexo_data = '', concluido_em = NOW()
          WHERE id = $1 AND status = 'enviando'`,
        comunicadoId,
        status
      );
    },
    async limparPreparandoAntigos() {
      await banco.executar(
        `UPDATE consorcio_comunicados SET status = 'interrompido', anexo_data = '', concluido_em = NOW()
          WHERE status = 'preparando' AND created_at < NOW() - INTERVAL '10 minutes'`
      );
    },
    async pendentes() {
      const rows = await banco.consultar(
        `SELECT id FROM consorcio_comunicados WHERE status = 'enviando' ORDER BY created_at`
      );
      return (rows || []).map((r) => String(r.id));
    },
    async donoTemEnvioPendente(donoUserId) {
      const rows = await banco.consultar(
        `SELECT id FROM consorcio_comunicados
          WHERE dono_user_id = $1 AND tipo = 'comunicado'
            AND (status = 'enviando' OR (status = 'preparando' AND created_at > NOW() - INTERVAL '10 minutes'))
          LIMIT 1`,
        donoUserId
      );
      return (rows || []).length > 0;
    },
    async cancelar(donoUserId, comunicadoId) {
      const n = await banco.executar(
        `UPDATE consorcio_comunicados SET status = 'cancelado', espera = '', anexo_data = '', concluido_em = NOW()
          WHERE id = $1 AND dono_user_id = $2 AND status IN ('enviando', 'preparando')`,
        comunicadoId,
        donoUserId
      );
      if (Number(n) !== 1) return false;
      await banco.executar(
        `UPDATE consorcio_comunicados_itens SET status = 'cancelado' WHERE comunicado_id = $1 AND status = 'fila'`,
        comunicadoId
      );
      return true;
    },
  };
}

let repositorio: RepositorioComunicados = repositorioComunicadosSql({
  executar: (sql, ...args) => db.$executeRawUnsafe(sql, ...args),
  consultar: (sql, ...args) => db.$queryRawUnsafe<any[]>(sql, ...args),
});
let repositorioDeTeste = false;

/** Só para testes: troca o banco por uma versão em memória. */
export function usarRepositorioComunicadosParaTestes(repo: RepositorioComunicados) {
  repositorio = repo;
  repositorioDeTeste = true;
}

let tabelaPronta = false;
async function ensureTabelaComunicados() {
  if (tabelaPronta || repositorioDeTeste) return;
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
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_comunicados ADD COLUMN IF NOT EXISTS anexo_data TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_consorcio_comunicados_dono ON consorcio_comunicados(dono_user_id, created_at DESC)`
  );
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_comunicados_itens (
      id TEXT PRIMARY KEY,
      comunicado_id TEXT NOT NULL,
      ordem INTEGER NOT NULL,
      jid TEXT NOT NULL,
      texto TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'fila',
      enviado_em TIMESTAMPTZ,
      UNIQUE (comunicado_id, jid)
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_consorcio_comunicados_itens_fila ON consorcio_comunicados_itens(comunicado_id, status, ordem)`
  );
  tabelaPronta = true;
}

/** Comunicados sendo enviados neste processo (o loop de cada um roda uma vez só). */
function rodandoAqui(): Set<string> {
  const g = globalThis as any;
  if (!g.__consorcioComunicadosRodando) g.__consorcioComunicadosRodando = new Set<string>();
  return g.__consorcioComunicadosRodando;
}

/**
 * Envia os grupos que ainda estão na fila de um comunicado, um por vez, no ritmo do número.
 * Se o WhatsApp cair, para e deixa o resto na fila: `retomarEnviosGruposPendentes` continua depois.
 */
async function processarComunicado(comunicadoId: string, opcoes: { semRitmo?: boolean } = {}): Promise<void> {
  const rodando = rodandoAqui();
  if (rodando.has(comunicadoId)) return;
  rodando.add(comunicadoId);
  let esperaAtual: string | null = null;
  const marcarEspera = async (motivo: string) => {
    const espera = motivo === 'horario' || motivo === 'limite_dia' || motivo === 'whatsapp' ? motivo : '';
    if (espera === esperaAtual) return;
    esperaAtual = espera;
    await repositorio.marcarEspera(comunicadoId, espera).catch(() => {});
  };
  try {
    const cab = await repositorio.carregar(comunicadoId);
    if (!cab || cab.status !== 'enviando') return;
    const ownerId = ownerIdWhatsAppConsorcio(cab.donoUserId);
    await repositorio.encerrarIncertos(comunicadoId);

    for (;;) {
      const item = await repositorio.proximoItem(comunicadoId);
      if (!item) break;
      if (!opcoes.semRitmo) {
        await aguardarVezRitmo(ownerId, { aoEsperar: (m: MotivoEspera) => void marcarEspera(m) });
      }
      // Cancelado pelo consultor enquanto esperava a vez
      if ((await repositorio.statusAtual(comunicadoId)) !== 'enviando') return;
      if (!(await whatsappConsorcioProntoParaEnviar(ownerId).catch(() => false))) {
        await marcarEspera('whatsapp');
        return;
      }
      await marcarEspera('');
      if (!(await repositorio.reservarItem(item.id))) continue;

      const res = await sendBaileysLiveMessage(
        item.jid,
        item.texto,
        cab.anexoTipo
          ? {
              mediaType: cab.anexoTipo,
              mediaUrl: cab.anexoData,
              fileName: cab.anexoNome,
              mimeType: cab.anexoTipo === 'document' ? 'application/pdf' : undefined,
              liberadoConsorcio: true,
            }
          : { liberadoConsorcio: true },
        ownerId
      ).catch(() => null);
      const ok = Boolean(res?.sent);
      await repositorio.concluirItem(item.id, ok);
      if (!opcoes.semRitmo) registrarEnvioRitmo(ownerId, ok);
      await repositorio.atualizarContadores(comunicadoId).catch(() => {});
    }
    await repositorio.atualizarContadores(comunicadoId).catch(() => {});
    await repositorio.finalizar(comunicadoId, 'concluido');
  } catch (err) {
    // Fica "enviando": a retomada tenta de novo (o grupo que estava saindo vira erro, então sempre avança)
    console.warn('[Consórcio] Envio nos grupos parou, será retomado:', err);
  } finally {
    rodando.delete(comunicadoId);
  }
}

/**
 * Coloca na fila do banco o envio para uma lista de grupos e começa a enviar em segundo plano, no ritmo
 * anti-banimento do número (o mesmo dos boletos: ver consorcio-ritmo.ts).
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
  const id = `com_${crypto.randomUUID()}`;
  // Um grupo aparece uma vez só na fila
  const vistos = new Set<string>();
  const destinos = params.destinos.filter((d) => {
    const jid = String(d.jid || '').trim();
    if (!jid || vistos.has(jid)) return false;
    vistos.add(jid);
    return true;
  });
  await repositorio.criar({
    id,
    donoUserId: params.donoUserId,
    texto: params.textoResumo,
    anexoData: String(params.anexoDataUrl || ''),
    anexoNome: String(params.anexoNome || ''),
    anexoTipo: params.anexoTipo || '',
    total: destinos.length,
    tipo: params.tipo,
  });
  await repositorio.inserirItens(id, destinos);
  await repositorio.ativar(id);
  const concluido = processarComunicado(id, { semRitmo: params.semRitmo });
  return { id, concluido };
}

/**
 * Chamado pela fila do consórcio (a cada 5 s): continua os envios que estavam saindo quando o servidor
 * reiniciou ou que pararam com o WhatsApp desconectado. No máximo a cada 30 s.
 */
export async function retomarEnviosGruposPendentes(opcoes: { semRitmo?: boolean; forcar?: boolean } = {}): Promise<string[]> {
  const g = globalThis as any;
  const agora = Date.now();
  if (!opcoes.forcar && g.__consorcioComunicadosUltimaRetomada && agora - g.__consorcioComunicadosUltimaRetomada < 30_000) return [];
  g.__consorcioComunicadosUltimaRetomada = agora;
  await ensureTabelaComunicados();
  await repositorio.limparPreparandoAntigos().catch(() => {});
  const ids = await repositorio.pendentes();
  const rodando = rodandoAqui();
  const retomados = ids.filter((id) => !rodando.has(id));
  for (const id of retomados) void processarComunicado(id, { semRitmo: opcoes.semRitmo });
  return retomados;
}

export async function envioGruposEmAndamento(donoUserId: string): Promise<boolean> {
  await ensureTabelaComunicados();
  return repositorio.donoTemEnvioPendente(donoUserId);
}

/** Para um comunicado em andamento: os grupos que ainda não receberam saem da fila. */
export async function cancelarComunicadoConsorcio(donoUserId: string, comunicadoId: string): Promise<boolean> {
  if (!donoUserId || !comunicadoId) return false;
  await ensureTabelaComunicados();
  return repositorio.cancelar(donoUserId, comunicadoId);
}

/** Grupos de WhatsApp dos clientes ativos do consultor (um por grupo, com as cotas de cada um). */
export async function listarDestinosComunicado(donoUserId: string, tipo: TipoBemConsorcio | '' = ''): Promise<DestinoComunicado[]> {
  const painel = await carregarPainelConsorcio(donoUserId);
  const mapa = new Map<string, { nomeCliente: string; nomeGrupo: string; cotas: Set<string>; grupos: Set<string> }>();
  const clientesAtivos = painel.clientes.filter((c) => c.status !== 'inativo');
  const idsAtivos = new Set(clientesAtivos.map((c) => c.id));

  for (const cota of painel.cotas) {
    if (tipo && cota.tipoBem !== tipo) continue;
    if (cota.status === 'cancelada' || cota.status === 'quitada') continue;
    if (!idsAtivos.has(cota.clienteId)) continue;
    const cli = clientesAtivos.find((c) => c.id === cota.clienteId);
    if (!cli || cli.status === 'inativo') continue;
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
  if (!tipo) for (const cli of clientesAtivos) {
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

export async function enviarComunicadoConsorcio(params: {
  donoUserId: string;
  texto: string;
  anexoDataUrl?: string;
  anexoNome?: string;
  /** Vazio = todos os grupos dos clientes. */
  filtroTipo?: TipoBemConsorcio | '';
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
  if (await envioGruposEmAndamento(params.donoUserId)) {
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

  const todos = await listarDestinosComunicado(params.donoUserId, params.filtroTipo);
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
