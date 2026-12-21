/**
 * Disparo de boletos de consórcio em lotes grandes (até 700 por vez) sem risco de banimento.
 *
 * O painel só coloca os boletos na fila (consorcio_boletos com status 'fila'); quem envia é o
 * servidor contínuo (Railway), no ritmo de uma pessoa: intervalos variados, pausas a cada bloco,
 * só de segunda a sábado em horário comercial e com teto diário por número.
 * Cada envio guarda o id da mensagem no WhatsApp para registrar entregue e visto.
 */
import crypto from 'crypto';
import db from './prisma';
import { listarSessoesBaileysAtivas, sendBaileysLiveMessage } from './baileys-manager';
import { carregarPainelConsorcio, ensureConsorcioTables } from './consorcio-service';
import {
  dataLimitePagamentoBoleto,
  montarMensagemBoletoConsorcio,
  ownerIdWhatsAppConsorcio,
  somenteDigitos,
  type ClienteConsorcioItem,
  type CotaConsorcioItem,
} from './consorcio-utils';

export const LIMITE_BOLETOS_POR_LOTE = 700;
export const LIMITE_ENVIOS_POR_DIA = 800;

/** Ritmo anti-banimento (milissegundos). */
export const RITMO_DISPARO = {
  mesmoDestino: [4000, 8000] as const, // próximo PDF no mesmo grupo
  outroDestino: [15000, 30000] as const, // próximo grupo/cliente
  blocoEnvios: 35, // a cada 35 envios...
  pausaBloco: [6 * 60000, 10 * 60000] as const, // ...pausa de 6 a 10 minutos
  horaInicio: 8,
  horaFim: 19, // último envio começa até 19:59
};

const sortear = ([min, max]: readonly [number, number], rnd = Math.random) => Math.round(min + (max - min) * rnd());

/** Segunda a sábado, 8h às 19h59 de Brasília. */
export function horarioPermiteDisparo(agora = new Date()): boolean {
  const br = new Date(agora.getTime() - 3 * 3600 * 1000);
  const diaSemana = br.getUTCDay();
  const hora = br.getUTCHours();
  return diaSemana !== 0 && hora >= RITMO_DISPARO.horaInicio && hora <= RITMO_DISPARO.horaFim;
}

/** Quanto esperar até o próximo envio deste número. */
export function proximoIntervaloDisparoMs(params: {
  enviadosNaSequencia: number;
  proximoMesmoDestino: boolean;
  rnd?: () => number;
}): number {
  const rnd = params.rnd || Math.random;
  if (params.enviadosNaSequencia > 0 && params.enviadosNaSequencia % RITMO_DISPARO.blocoEnvios === 0) {
    return sortear(RITMO_DISPARO.pausaBloco, rnd);
  }
  return sortear(params.proximoMesmoDestino ? RITMO_DISPARO.mesmoDestino : RITMO_DISPARO.outroDestino, rnd);
}

/**
 * O boleto só pode ir para o grupo/WhatsApp do próprio cliente (ou da cota dele), ou para um grupo
 * escolhido à mão que não seja de nenhum outro cliente da carteira. Nunca para o grupo de outro cliente.
 */
export function destinoPermitidoParaCliente(
  destinoJid: string,
  clienteId: string,
  clientes: ClienteConsorcioItem[],
  cotas: CotaConsorcioItem[]
): { ok: boolean; motivo?: string } {
  const destino = String(destinoJid || '').trim();
  if (!destino) return { ok: false, motivo: 'Cliente sem grupo/WhatsApp de destino.' };
  const cliente = clientes.find((c) => c.id === clienteId);
  if (!cliente) return { ok: false, motivo: 'Cliente não encontrado na sua carteira.' };

  const doCliente = new Set<string>();
  if (cliente.whatsappGrupoJid) doCliente.add(cliente.whatsappGrupoJid);
  for (const ct of cotas) if (ct.clienteId === cliente.id && ct.whatsappGrupoJid) doCliente.add(ct.whatsappGrupoJid);
  if (doCliente.has(destino)) return { ok: true };

  const tel8 = (v: string) => somenteDigitos(v).slice(-8);
  if (!destino.endsWith('@g.us')) {
    const alvo = tel8(destino.split('@')[0]);
    if (alvo.length === 8 && alvo === tel8(cliente.telefone || '')) return { ok: true };
    return { ok: false, motivo: 'O número de destino não é o do cliente.' };
  }

  const deOutro =
    clientes.some((c) => c.id !== cliente.id && c.whatsappGrupoJid === destino) ||
    cotas.some((ct) => ct.clienteId !== cliente.id && ct.whatsappGrupoJid === destino);
  if (deOutro) return { ok: false, motivo: 'Este grupo é de outro cliente da carteira.' };
  return { ok: true };
}

const chaveLinha = (v: unknown) => String(v || '').replace(/\D/g, '');

/** Coloca boletos na fila de disparo. Valida destino e repetição; não envia nada. */
export async function enfileirarBoletosConsorcio(
  donoId: string,
  itensRecebidos: any[],
  loteIdInformado?: string
): Promise<{
  loteId: string;
  naFila: number;
  relatorio: Array<{ arquivoNome: string; clienteNome: string; destinoNome: string; ok: boolean; naFila?: boolean; erro?: string }>;
}> {
  await ensureConsorcioTables();
  const painel = await carregarPainelConsorcio(donoId);
  const loteId = /^lote_[a-z0-9_]{6,40}$/i.test(String(loteIdInformado || '')) ? String(loteIdInformado) : `lote_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
  // Só a carteira do próprio usuário: o gestor vê os clientes da equipe, mas o boleto de um cliente
  // do vendedor sai pelo WhatsApp do vendedor, não pelo do gestor.
  const clientes = painel.clientes.filter((c) => !c.donoUserId || c.donoUserId === donoId);
  const cotas = painel.cotas.filter((ct) => clientes.some((c) => c.id === ct.clienteId));
  const clienteDaEquipe = (id: string) => painel.clientes.find((c) => c.id === id && c.donoUserId && c.donoUserId !== donoId);

  const linhas = Array.from(new Set(itensRecebidos.map((it) => chaveLinha(it?.linhaDigitavel)).filter((l) => l.length >= 44)));
  const jaEnviadas = new Set<string>();
  if (linhas.length > 0) {
    const rows = await db
      .$queryRawUnsafe<any[]>(
        `SELECT linha_digitavel FROM consorcio_boletos
          WHERE dono_user_id = $1 AND status_envio IN ('enviado', 'pendente', 'fila')
            AND regexp_replace(linha_digitavel, '\\D', '', 'g') = ANY($2::text[])
            AND created_at > NOW() - INTERVAL '90 days'`,
        donoId,
        linhas
      )
      .catch(() => []);
    for (const r of Array.isArray(rows) ? rows : []) jaEnviadas.add(chaveLinha(r?.linha_digitavel));
  }

  const ordemRows = await db
    .$queryRawUnsafe<any[]>(`SELECT COALESCE(MAX(ordem), 0) AS m FROM consorcio_boletos WHERE dono_user_id = $1 AND lote_id = $2`, donoId, loteId)
    .catch(() => [{ m: 0 }]);
  let ordem = Number(ordemRows?.[0]?.m || 0);

  const relatorio: Awaited<ReturnType<typeof enfileirarBoletosConsorcio>>['relatorio'] = [];
  let naFila = 0;
  for (const it of itensRecebidos) {
    const arquivoNome = String(it?.arquivoNome || 'boleto.pdf').trim();
    const clienteId = String(it?.clienteId || '').trim();
    const clienteNome = String(it?.clienteNome || it?.pagadorExtraido || '').trim();
    const destinoJid = String(it?.destinoJid || '').trim();
    const destinoNome = String(it?.destinoNome || destinoJid).trim();
    const linha = chaveLinha(it?.linhaDigitavel);

    const falha = (erro: string) => relatorio.push({ arquivoNome, clienteNome: clienteNome || 'Sem cliente', destinoNome, ok: false, erro });
    if (linha.length >= 44 && jaEnviadas.has(linha)) {
      falha('Este boleto já foi enviado (mesma linha digitável). Não foi enviado de novo.');
      continue;
    }
    const daEquipe = clienteDaEquipe(clienteId);
    if (daEquipe) {
      falha(`Cliente da carteira de ${daEquipe.vendedorNome || 'outro vendedor'}: o envio sai pelo WhatsApp dele, no painel dele.`);
      continue;
    }
    const destinoOk = destinoPermitidoParaCliente(destinoJid, clienteId, clientes, cotas);
    if (!destinoOk.ok) {
      falha(destinoOk.motivo || 'Destino inválido.');
      continue;
    }
    const dataUrl = String(it?.dataUrl || '');
    if (dataUrl && !/^data:application\/pdf;base64,/i.test(dataUrl)) {
      falha('Arquivo não é um PDF.');
      continue;
    }
    if (linha.length >= 44) jaEnviadas.add(linha);
    ordem++;

    await db.$executeRawUnsafe(
      `INSERT INTO consorcio_boletos
        (id, dono_user_id, cliente_id, cliente_nome, cota_id, grupo, cota, arquivo_nome, pagador_extraido, cpf_cnpj_extraido, valor, vencimento, linha_digitavel, pix_copia_cola, destino_jid, destino_nome, status_envio, erro_envio, lote_id, ordem, pdf_data, mensagem_personalizada, cota_apelido, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'fila','',$17,$18,$19,$20,$21,NOW())`,
      crypto.randomUUID(),
      donoId,
      clienteId,
      clienteNome,
      String(it?.cotaId || '').trim(),
      String(it?.grupo || '').trim(),
      String(it?.cota || '').trim(),
      arquivoNome,
      String(it?.pagadorExtraido || '').trim(),
      String(it?.cpfCnpjExtraido || '').trim(),
      Number(it?.valor || 0),
      String(it?.vencimento || '').trim(),
      String(it?.linhaDigitavel || '').trim(),
      String(it?.pixCopiaCola || '').trim(),
      destinoJid,
      destinoNome,
      loteId,
      ordem,
      dataUrl || null,
      String(it?.mensagem || '').trim(),
      String(it?.cotaApelido || '').trim()
    );
    naFila++;
    relatorio.push({ arquivoNome, clienteNome: clienteNome || 'Sem cliente', destinoNome, ok: false, naFila: true });
  }
  return { loteId, naFila, relatorio };
}

/** Andamento dos lotes do assessor (para o painel). */
export async function andamentoLotesConsorcio(donoId: string) {
  await ensureConsorcioTables();
  // Gestor acompanha os lotes da equipe (só leitura: cancelar é de quem enviou)
  const equipe = await db
    .$queryRawUnsafe<any[]>(
      `SELECT dono_user_id FROM consorcio_config WHERE gestor_user_id = $1 AND EXISTS (SELECT 1 FROM consorcio_config g WHERE g.dono_user_id = $1 AND g.papel_usuario = 'gestor')`,
      donoId
    )
    .catch(() => []);
  const donos = [donoId, ...(Array.isArray(equipe) ? equipe.map((r) => String(r.dono_user_id)) : [])];
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT lote_id, dono_user_id,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status_envio = 'fila')::int AS na_fila,
              COUNT(*) FILTER (WHERE status_envio = 'enviado')::int AS enviados,
              COUNT(*) FILTER (WHERE status_envio = 'erro')::int AS erros,
              COUNT(*) FILTER (WHERE status_envio = 'cancelado')::int AS cancelados,
              COUNT(*) FILTER (WHERE entregue_em IS NOT NULL)::int AS entregues,
              COUNT(*) FILTER (WHERE lido_em IS NOT NULL)::int AS vistos,
              MIN(created_at) AS criado_em,
              MAX(enviado_em) AS ultimo_envio
         FROM consorcio_boletos
        WHERE dono_user_id = ANY($1::text[]) AND lote_id <> '' AND created_at > NOW() - INTERVAL '30 days'
        GROUP BY lote_id, dono_user_id
        ORDER BY MIN(created_at) DESC
        LIMIT 20`,
      donos
    )
    .catch(() => []);
  const estado = estadoDisparo().get(donoId);
  return {
    lotes: (Array.isArray(rows) ? rows : []).map((r) => ({
      loteId: String(r.lote_id),
      donoUserId: String(r.dono_user_id || ''),
      meu: String(r.dono_user_id || '') === donoId,
      total: Number(r.total || 0),
      naFila: Number(r.na_fila || 0),
      enviados: Number(r.enviados || 0),
      erros: Number(r.erros || 0),
      cancelados: Number(r.cancelados || 0),
      entregues: Number(r.entregues || 0),
      vistos: Number(r.vistos || 0),
      criadoEm: r.criado_em ? new Date(r.criado_em).toISOString() : '',
      ultimoEnvio: r.ultimo_envio ? new Date(r.ultimo_envio).toISOString() : '',
    })),
    proximoEnvioEm: estado?.proximoEnvioEm ? new Date(estado.proximoEnvioEm).toISOString() : '',
    horarioPermite: horarioPermiteDisparo(),
  };
}

export async function cancelarLoteConsorcio(donoId: string, loteId: string): Promise<number> {
  await ensureConsorcioTables();
  const n = await db.$executeRawUnsafe(
    `UPDATE consorcio_boletos SET status_envio = 'cancelado', erro_envio = 'Cancelado pelo assessor antes do envio.', pdf_data = NULL
      WHERE dono_user_id = $1 AND lote_id = $2 AND status_envio = 'fila'`,
    donoId,
    loteId
  );
  return Number(n || 0);
}

type EstadoDono = { proximoEnvioEm: number; enviadosNaSequencia: number; enviadosHoje: number; dia: string };
function estadoDisparo(): Map<string, EstadoDono> {
  const g = globalThis as any;
  if (!g.__consorcioDisparoEstado) g.__consorcioDisparoEstado = new Map<string, EstadoDono>();
  return g.__consorcioDisparoEstado;
}

const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
const dataBr = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);

/**
 * Um passo do disparo: no máximo 1 envio por assessor por chamada, respeitando o ritmo.
 * Chamado a cada poucos segundos pelo servidor contínuo (server.js).
 */
export async function processarFilaBoletosConsorcio(agora = new Date()): Promise<{ enviados: number; erros: number }> {
  const g = globalThis as any;
  if (g.__consorcioDisparoRodando) return { enviados: 0, erros: 0 };
  g.__consorcioDisparoRodando = true;
  let enviados = 0;
  let erros = 0;
  try {
    await ensureConsorcioTables();
    const hojeIso = new Date(agora.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);

    // Boleto que venceu enquanto esperava na fila não sai mais (o código pode não valer).
    // Vencido em fim de semana/feriado ainda vale até o próximo dia útil.
    const vencidos = await db
      .$queryRawUnsafe<any[]>(
        `SELECT id, vencimento FROM consorcio_boletos
          WHERE status_envio = 'fila' AND vencimento ~ '^\\d{4}-\\d{2}-\\d{2}$' AND vencimento < $1`,
        hojeIso
      )
      .catch(() => []);
    for (const v of Array.isArray(vencidos) ? vencidos : []) {
      if (dataLimitePagamentoBoleto(String(v.vencimento)) >= hojeIso) continue;
      await db
        .$executeRawUnsafe(
          `UPDATE consorcio_boletos SET status_envio = 'erro', erro_envio = 'Venceu antes do envio: peça a 2ª via atualizada.', pdf_data = NULL WHERE id = $1 AND status_envio = 'fila'`,
          v.id
        )
        .catch(() => {});
    }

    if (!horarioPermiteDisparo(agora)) return { enviados, erros };

    const donos = await db
      .$queryRawUnsafe<any[]>(`SELECT DISTINCT dono_user_id FROM consorcio_boletos WHERE status_envio = 'fila'`)
      .catch(() => []);
    if (!Array.isArray(donos) || donos.length === 0) return { enviados, erros };

    const conectados = new Set(
      listarSessoesBaileysAtivas()
        .filter((s) => s.connected || s.userId)
        .map((s) => s.ownerId)
    );
    const estados = estadoDisparo();

    for (const row of donos) {
      const donoId = String(row.dono_user_id || '');
      const owner = ownerIdWhatsAppConsorcio(donoId);
      // Sem o WhatsApp do consórcio conectado, espera (nunca sai por outro número)
      if (!conectados.has(owner)) continue;

      const est = estados.get(donoId) || { proximoEnvioEm: 0, enviadosNaSequencia: 0, enviadosHoje: 0, dia: hojeIso };
      if (est.dia !== hojeIso) Object.assign(est, { dia: hojeIso, enviadosHoje: 0, enviadosNaSequencia: 0 });
      estados.set(donoId, est);
      if (agora.getTime() < est.proximoEnvioEm || est.enviadosHoje >= LIMITE_ENVIOS_POR_DIA) continue;

      const itens = await db
        .$queryRawUnsafe<any[]>(
          `SELECT * FROM consorcio_boletos WHERE dono_user_id = $1 AND status_envio = 'fila'
            ORDER BY created_at ASC, lote_id ASC, destino_jid ASC, ordem ASC LIMIT 2`,
          donoId
        )
        .catch(() => []);
      const it = Array.isArray(itens) ? itens[0] : null;
      if (!it) continue;
      const proximo = itens[1];

      const painel = await carregarPainelConsorcio(donoId);
      const destino = String(it.destino_jid || '');

      // Mesmo destino com 2+ boletos no lote: primeiro um resumo do mês
      const doDestino = await db
        .$queryRawUnsafe<any[]>(
          `SELECT grupo, cota, cota_apelido, valor, vencimento, arquivo_nome, status_envio FROM consorcio_boletos
            WHERE dono_user_id = $1 AND lote_id = $2 AND destino_jid = $3 AND status_envio IN ('fila', 'enviado')
            ORDER BY ordem ASC`,
          donoId,
          it.lote_id,
          destino
        )
        .catch(() => []);
      const multiplos = Array.isArray(doDestino) && doDestino.length >= 2;
      if (multiplos) {
        const chaveResumo = `${it.lote_id}:${destino}`;
        const ja = await db
          .$queryRawUnsafe<any[]>(
            `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'resumo_lote' AND chave = $2 LIMIT 1`,
            donoId,
            chaveResumo
          )
          .catch(() => []);
        if (!(Array.isArray(ja) && ja.length > 0)) {
          const nome = String(it.cliente_nome || 'cliente').split(/\s+/)[0];
          const total = doDestino.reduce((s: number, x: any) => s + Number(x.valor || 0), 0);
          const linhas = doDestino.map((x: any, i: number) => {
            const tit = x.grupo && x.cota ? `Grupo ${x.grupo} · Cota ${x.cota}` : x.arquivo_nome;
            return `${i + 1}. *${tit}${x.cota_apelido ? ` (${x.cota_apelido})` : ''}*${Number(x.valor) > 0 ? ` — ${fmtBRL(Number(x.valor))}` : ''}${x.vencimento ? ` · venc. ${dataBr(String(x.vencimento))}` : ''}`;
          });
          const msg =
            `Olá, ${nome}! Seguem os *${doDestino.length} boletos* das suas cotas` +
            (total > 0 ? ` (total: *${fmtBRL(total)}*)` : '') +
            `:\n\n${linhas.join('\n')}\n\nOs PDFs e códigos de pagamento seguem logo abaixo.`;
          const r = await sendBaileysLiveMessage(destino, msg, { liberadoConsorcio: true }, owner, true).catch(() => null);
          if (r?.sent) {
            await db
              .$executeRawUnsafe(
                `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino) VALUES ($1,$2,'resumo_lote',$3,$4) ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
                crypto.randomUUID(),
                donoId,
                chaveResumo,
                destino
              )
              .catch(() => {});
            est.proximoEnvioEm = agora.getTime() + sortear(RITMO_DISPARO.mesmoDestino);
          }
          continue;
        }
      }

      const valor = Number(it.valor || 0);
      const mensagem =
        String(it.mensagem_personalizada || '').trim() ||
        (multiplos
          ? (
              `*${it.grupo && it.cota ? `Grupo ${it.grupo} · Cota ${it.cota}` : it.arquivo_nome}${it.cota_apelido ? ` — ${it.cota_apelido}` : ''}*\n` +
              (valor > 0 ? `Valor: ${fmtBRL(valor)}\n` : '') +
              (it.vencimento ? `Vencimento: ${dataBr(String(it.vencimento))}\n` : '') +
              (it.linha_digitavel ? `\nLinha digitável:\n${it.linha_digitavel}` : '') +
              (it.pix_copia_cola ? `\n\nPix Copia e Cola:\n${it.pix_copia_cola}` : '')
            ).trim()
          : montarMensagemBoletoConsorcio({
              template: painel.config.mensagemPadraoBoleto,
              clienteNome: String(it.cliente_nome || it.pagador_extraido || 'cliente'),
              valor,
              vencimento: String(it.vencimento || ''),
              grupo: String(it.grupo || ''),
              cota: String(it.cota || ''),
              apelido: String(it.cota_apelido || ''),
              linhaDigitavel: String(it.linha_digitavel || ''),
              pixCopiaCola: String(it.pix_copia_cola || ''),
            }));

      const pdf = String(it.pdf_data || '');
      const r = await sendBaileysLiveMessage(
        destino,
        mensagem,
        pdf
          ? { mediaType: 'document', mediaUrl: pdf, fileName: String(it.arquivo_nome || 'boleto.pdf'), mimeType: 'application/pdf', liberadoConsorcio: true }
          : { liberadoConsorcio: true },
        owner,
        true
      ).catch((err: any) => ({ sent: false, error: err?.message || String(err) }) as any);

      if (r?.sent) {
        enviados++;
        est.enviadosHoje++;
        est.enviadosNaSequencia++;
        await db.$executeRawUnsafe(
          `UPDATE consorcio_boletos SET status_envio = 'enviado', erro_envio = '', enviado_em = NOW(), wa_msg_id = $2, pdf_data = NULL WHERE id = $1`,
          it.id,
          String(r?.waKey?.id || '')
        );
      } else {
        erros++;
        const tent = Number(it.tentativas || 0) + 1;
        await db.$executeRawUnsafe(
          `UPDATE consorcio_boletos SET tentativas = $2, status_envio = $3, erro_envio = $4, pdf_data = CASE WHEN $3 = 'erro' THEN NULL ELSE pdf_data END WHERE id = $1`,
          it.id,
          tent,
          tent >= 3 ? 'erro' : 'fila',
          String(r?.error || 'Falha ao enviar no WhatsApp.').slice(0, 300)
        );
      }
      est.proximoEnvioEm =
        agora.getTime() +
        proximoIntervaloDisparoMs({
          enviadosNaSequencia: est.enviadosNaSequencia,
          proximoMesmoDestino: Boolean(proximo && String(proximo.destino_jid) === destino),
        });
    }
  } finally {
    g.__consorcioDisparoRodando = false;
  }
  return { enviados, erros };
}

/** Rótulo do status de leitura para o painel (o cliente pode ter desligado a confirmação de leitura). */
export function rotuloLeituraBoleto(b: { statusEnvio: string; entregueEm?: string; lidoEm?: string; lidoPor?: string }, telefoneCliente = ''): string {
  if (b.statusEnvio !== 'enviado') return '';
  const lidoPor = String(b.lidoPor || '').split(',').filter(Boolean);
  const tel8 = somenteDigitos(telefoneCliente).slice(-8);
  if (b.lidoEm) {
    if (tel8 && lidoPor.some((p) => p.endsWith(tel8))) return 'Visto pelo cliente';
    return lidoPor.length > 1 ? `Visto por ${lidoPor.length} pessoas` : 'Visto';
  }
  if (b.entregueEm) return 'Entregue (ainda não visto)';
  return 'Enviado';
}

