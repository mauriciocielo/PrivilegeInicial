// ============================================================
// SAÚDE DA PLATAFORMA: coleta (painel Monitor 24h) e alerta automático para a gestão
// ============================================================
// O alerta roda na rotina de qualidade do servidor do WhatsApp (a cada 30 min) e só manda
// mensagem quando algo MUDA: caiu (alerta), voltou (aviso de normalizado) ou segue fora há 6h (lembrete).

import db from './prisma';
import { listCampaigns } from './campaign-manager';
import { getBaileysSocketForOwner, listarSessoesBaileysAtivas } from './baileys-manager';
import { resumoSaudeIa } from './ia-monitor';

export async function coletarSaude() {
  const agora = new Date();
  const em30Dias = new Date(agora.getTime() + 30 * 24 * 60 * 60 * 1000);

  // 1. PostgreSQL latency
  let dbOk = false;
  let dbLatencyMs = 0;
  try {
    const t0 = Date.now();
    await db.$queryRawUnsafe('SELECT 1');
    dbLatencyMs = Date.now() - t0;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  // 2. Sessões WhatsApp (Baileys)
  const sessoesMap = new Map<string, { ownerId: string; status: string; conectada: boolean }>();
  for (const s of listarSessoesBaileysAtivas()) {
    sessoesMap.set(s.ownerId, {
      ownerId: s.ownerId,
      status: s.connected ? 'conectada' : 'desconectada',
      conectada: s.connected,
    });
  }
  try {
    const rows = await db.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM whatsapp_config WHERE status = 'conectado'`
    );
    for (const r of rows) {
      const ownerId = r.id || 'default';
      if (!sessoesMap.has(ownerId)) {
        const sock = getBaileysSocketForOwner(ownerId);
        const conectada = Boolean(sock?.user);
        sessoesMap.set(ownerId, {
          ownerId,
          status: conectada ? 'conectada' : 'desconectada',
          conectada,
        });
      }
    }
  } catch {
    // tabela opcional
  }
  if (sessoesMap.size === 0) {
    const sock = getBaileysSocketForOwner('default');
    sessoesMap.set('default', {
      ownerId: 'default',
      status: sock?.user ? 'conectada' : 'desconectada',
      conectada: Boolean(sock?.user),
    });
  }
  const sessoes = Array.from(sessoesMap.values());

  // 3. Campanhas WhatsApp 24h
  let campanhasAtivas = 0;
  let campanhasPausadas = 0;
  let campanhasTotalRestante = 0;
  try {
    const camps = await listCampaigns();
    for (const c of camps) {
      if (c.status === 'em_andamento') {
        campanhasAtivas++;
        campanhasTotalRestante += Math.max(0, Number(c.total_count || 0) - Number(c.sent_count || 0));
      } else if (c.status === 'pausada') {
        campanhasPausadas++;
      }
    }
  } catch {
    // tabela opcional
  }

  // 4. Fila de E-mail 24h
  let emailsPendentes = 0;
  let emailsErros = 0;
  try {
    const rows = await db.$queryRawUnsafe<Array<{ status: string; total: number }>>(
      `SELECT status, COUNT(*)::int AS total FROM email_queue WHERE status IN ('pendente', 'enviando', 'erro') GROUP BY status`
    );
    emailsPendentes = rows
      .filter(r => r.status === 'pendente' || r.status === 'enviando')
      .reduce((s, r) => s + Number(r.total || 0), 0);
    emailsErros = rows.find(r => r.status === 'erro')?.total || 0;
  } catch {
    // tabela opcional
  }

  // 5. Certificados Digitais A1 (vencidos ou vencendo em <= 30 dias)
  const certificadosAlerta: Array<{ nome: string; validoAte: string; vencido: boolean; dias: number }> = [];
  try {
    const certEsc = await db.nfseCertificadoEscritorio.findFirst({
      select: { titular: true, validoAte: true },
    });
    if (certEsc?.validoAte && certEsc.validoAte <= em30Dias) {
      const vencido = certEsc.validoAte < agora;
      const dias = Math.max(0, Math.ceil((certEsc.validoAte.getTime() - agora.getTime()) / (24 * 60 * 60 * 1000)));
      certificadosAlerta.push({
        nome: `Escritório (${certEsc.titular})`,
        validoAte: certEsc.validoAte.toISOString().slice(0, 10),
        vencido,
        dias,
      });
    }

    const certsEmp = await db.nfseConfig.findMany({
      where: { usarProcuracao: false, certValidoAte: { lte: em30Dias } },
      select: {
        certValidoAte: true,
        empresa: { select: { nomeFantasia: true, razaoSocial: true } },
      },
      take: 10,
    });
    for (const c of certsEmp) {
      if (!c.certValidoAte) continue;
      const vencido = c.certValidoAte < agora;
      const dias = Math.max(0, Math.ceil((c.certValidoAte.getTime() - agora.getTime()) / (24 * 60 * 60 * 1000)));
      certificadosAlerta.push({
        nome: c.empresa?.nomeFantasia || c.empresa?.razaoSocial || 'Empresa',
        validoAte: c.certValidoAte.toISOString().slice(0, 10),
        vencido,
        dias,
      });
    }
  } catch {
    // ignora
  }

  // 6. Notas NFS-e com erro pendente
  let nfseComErro = 0;
  try {
    nfseComErro = await db.nfsE.count({
      where: { status: 'rascunho', ultimoErro: { not: null } },
    });
  } catch {
    // ignora
  }

  // 7. Variáveis de ambiente críticas
  const integracoes = {
    gemini: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
    serpro: Boolean(process.env.SERPRO_CONSUMER_KEY && process.env.SERPRO_CONSUMER_SECRET),
    smtp: Boolean(process.env.SMTP_HOST || process.env.EMAIL_USER),
  };

  // 7b. Atendimento fora do prazo (lib/sla.ts): chamados de suporte e pedidos ao contador do Léo
  let chamadosAtrasados = 0;
  let pedidosContadorAtrasados = 0;
  try {
    const [ch, pc] = await Promise.all([
      db
        .$queryRawUnsafe<Array<{ n: number }>>(
          `SELECT COUNT(*)::int AS n FROM escritorio_chamados WHERE status <> 'resolvido' AND prazo_em IS NOT NULL AND prazo_em < NOW()`
        )
        .catch(() => [{ n: 0 }]),
      db
        .$queryRawUnsafe<Array<{ n: number }>>(
          `SELECT COUNT(*)::int AS n FROM financas_pessoais_pedidos_contador
           WHERE status IN ('novo', 'em_andamento') AND prazo_em IS NOT NULL AND prazo_em < NOW()`
        )
        .catch(() => [{ n: 0 }]),
    ]);
    chamadosAtrasados = Number(ch[0]?.n || 0);
    pedidosContadorAtrasados = Number(pc[0]?.n || 0);
  } catch {
    // tabelas opcionais
  }

  // 8. IA do bot (gravada pelo próprio servidor do WhatsApp — ver lib/ia-monitor.ts)
  const ia = await resumoSaudeIa().catch(() => ({ servidores: [], respostasSemIaHoje: 0, alerta: null as string | null }));

  return {
    atualizadoEm: agora.toISOString(),
    ia,
    uptimeSegundos: Math.round(process.uptime()),
    banco: { ok: dbOk, latencyMs: dbLatencyMs },
    whatsapp: {
      totalSessoes: sessoes.length,
      conectadas: sessoes.filter(s => s.conectada).length,
      sessoes,
    },
    filas24h: {
      campanhasAtivas,
      campanhasPausadas,
      campanhasTotalRestante,
      emailsPendentes,
      emailsErros,
    },
    fiscal: {
      certificadosAlerta,
      nfseComErro,
    },
    integracoes,
    atendimento: { chamadosAtrasados, pedidosContadorAtrasados },
  };
}

export type SaudePlataforma = Awaited<ReturnType<typeof coletarSaude>>;

export interface ProblemaPlataforma {
  chave: string;
  texto: string;
}

/** Problemas que merecem aviso à gestão (função pura: testável). */
export function listarProblemas(s: SaudePlataforma): ProblemaPlataforma[] {
  const out: ProblemaPlataforma[] = [];
  if (!s.banco.ok) out.push({ chave: 'banco', texto: 'Banco de dados fora do ar.' });
  else if (s.banco.latencyMs > 3000) out.push({ chave: 'banco_lento', texto: `Banco de dados lento (${s.banco.latencyMs} ms).` });
  if (s.whatsapp.conectadas === 0) out.push({ chave: 'whatsapp', texto: 'Nenhuma sessão do WhatsApp conectada: o Léo, os avisos e os lembretes param.' });
  if (s.ia.alerta) out.push({ chave: 'ia', texto: s.ia.alerta });
  if (s.fiscal.nfseComErro >= 3) out.push({ chave: 'nfse', texto: `${s.fiscal.nfseComErro} NFS-e paradas com erro de emissão.` });
  const vencidos = s.fiscal.certificadosAlerta.filter((c) => c.vencido);
  if (vencidos.length > 0) {
    out.push({ chave: 'certificado', texto: `Certificado A1 vencido: ${vencidos.slice(0, 3).map((c) => c.nome).join(', ')}${vencidos.length > 3 ? ` e mais ${vencidos.length - 3}` : ''}.` });
  }
  if (s.filas24h.emailsErros >= 10) out.push({ chave: 'email', texto: `${s.filas24h.emailsErros} e-mails com falha de envio na fila.` });
  if (s.atendimento.chamadosAtrasados > 0) {
    out.push({ chave: 'chamados_prazo', texto: `${s.atendimento.chamadosAtrasados} chamado(s) de suporte fora do prazo prometido.` });
  }
  return out;
}

const HORAS_LEMBRETE = 6;

let tabelaOk = false;
async function ensureTabelaEstado() {
  if (tabelaOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS plataforma_alertas_estado (
      chave TEXT PRIMARY KEY,
      ativo BOOLEAN NOT NULL DEFAULT FALSE,
      texto TEXT NOT NULL DEFAULT '',
      desde TIMESTAMP,
      ultimo_aviso TIMESTAMP
    )
  `);
  tabelaOk = true;
}

/** Número da gestão que recebe os alertas da plataforma. */
export function numeroGestao(): string {
  const n = String(process.env.PRIVILEGE_WHATSAPP_GESTAO || '46999048990').replace(/\D/g, '');
  return n.startsWith('55') ? n : `55${n}`;
}

/**
 * Compara com o último estado e avisa a gestão só no que mudou.
 * Retorna as mensagens enviadas (ou que seriam enviadas, quando não há WhatsApp).
 */
export async function verificarEAlertarPlataforma(): Promise<{ problemas: string[]; avisos: string[]; enviado: boolean }> {
  await ensureTabelaEstado();
  const saude = await coletarSaude();
  const problemas = listarProblemas(saude);
  const atuais = new Map(problemas.map((p) => [p.chave, p.texto]));
  const estado = await db.$queryRawUnsafe<Array<{ chave: string; ativo: boolean; texto: string; desde: Date | null; ultimo_aviso: Date | null }>>(
    `SELECT chave, ativo, texto, desde, ultimo_aviso FROM plataforma_alertas_estado`
  );
  const anterior = new Map(estado.map((e) => [e.chave, e]));
  const agora = Date.now();

  const novos: ProblemaPlataforma[] = [];
  const persistentes: ProblemaPlataforma[] = [];
  const resolvidos: string[] = [];
  for (const p of problemas) {
    const ant = anterior.get(p.chave);
    if (!ant?.ativo) novos.push(p);
    else if (!ant.ultimo_aviso || agora - new Date(ant.ultimo_aviso).getTime() >= HORAS_LEMBRETE * 3600 * 1000) persistentes.push(p);
  }
  for (const e of estado) {
    if (e.ativo && !atuais.has(e.chave)) resolvidos.push(e.texto);
  }

  const avisos: string[] = [];
  if (novos.length) avisos.push(`🚨 *Problema na plataforma:*`, ...novos.map((p) => `• ${p.texto}`));
  if (persistentes.length) avisos.push(`${avisos.length ? '\n' : ''}⏰ *Ainda fora do normal (há ${HORAS_LEMBRETE}h ou mais):*`, ...persistentes.map((p) => `• ${p.texto}`));
  if (resolvidos.length) avisos.push(`${avisos.length ? '\n' : ''}✅ *Voltou ao normal:*`, ...resolvidos.map((t) => `• ${t}`));

  let enviado = false;
  const sessao = saude.whatsapp.sessoes.find((s) => s.conectada && !s.ownerId.startsWith('consorcio_'));
  if (avisos.length && sessao) {
    try {
      const { sendBaileysLiveMessage } = await import('./baileys-manager');
      const res = await sendBaileysLiveMessage(
        numeroGestao(),
        [`🛡️ *Monitor Privilege*`, ``, ...avisos, ``, `_Detalhes no painel: Monitor 24h._`].join('\n'),
        undefined,
        sessao.ownerId
      );
      enviado = Boolean(res?.sent);
    } catch (err) {
      console.warn('[Monitor] Falha ao enviar alerta da plataforma:', err);
    }
  }

  // Só grava o estado quando o aviso saiu (ou não havia nada a avisar): se o WhatsApp está fora,
  // o aviso sai assim que ele voltar
  if (enviado || avisos.length === 0) {
    for (const p of [...novos, ...persistentes]) {
      await db.$executeRawUnsafe(
        `INSERT INTO plataforma_alertas_estado (chave, ativo, texto, desde, ultimo_aviso)
         VALUES ($1, TRUE, $2, NOW(), NOW())
         ON CONFLICT (chave) DO UPDATE SET ativo = TRUE, texto = $2, ultimo_aviso = NOW(),
           desde = COALESCE(CASE WHEN plataforma_alertas_estado.ativo THEN plataforma_alertas_estado.desde END, NOW())`,
        p.chave,
        p.texto
      );
    }
    for (const e of estado) {
      if (e.ativo && !atuais.has(e.chave)) {
        await db.$executeRawUnsafe(`UPDATE plataforma_alertas_estado SET ativo = FALSE WHERE chave = $1`, e.chave);
      }
    }
  }
  return { problemas: problemas.map((p) => p.texto), avisos, enviado };
}
