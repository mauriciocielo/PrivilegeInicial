// ============================================================
// AVISOS AUTOMÁTICOS PARA AS EMPRESAS (configurados no sistema)
// ============================================================
// Resumo do mês, certificado vencendo, contas a pagar vencendo amanhã e NFS-e com erro.
// Tudo começa DESLIGADO. A configuração (quem recebe, por onde, quais avisos, piloto) fica em
// avisos_config e é editada em Financeiro → Relatório Mensal. Cada envio fica em avisos_envios,
// que também impede mandar o mesmo aviso duas vezes. Roda 1x por dia no servidor do WhatsApp.

import crypto from 'crypto';
import db from './prisma';

export type TipoAviso = 'resumoMensal' | 'certificado' | 'contasVencendo' | 'nfseErro';

export interface ConfigAvisos {
  ativo: boolean;
  destinatario: 'empresa' | 'escritorio';
  canal: 'whatsapp' | 'email' | 'ambos';
  avisos: Record<TipoAviso, boolean>;
  modo: 'piloto' | 'todas';
  empresasPiloto: string[];
  copiaGestao: boolean;
  diaResumo: number;
  atualizadoPor?: string | null;
  atualizadoEm?: string | null;
}

export const CONFIG_PADRAO: ConfigAvisos = {
  ativo: false,
  destinatario: 'empresa',
  canal: 'whatsapp',
  avisos: { resumoMensal: true, certificado: true, contasVencendo: true, nfseErro: true },
  modo: 'piloto',
  empresasPiloto: [],
  copiaGestao: true,
  diaResumo: 5,
};

export const MARCOS_CERTIFICADO = [30, 15, 3];
const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const fmtBRL = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const fmtData = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

let tabelasOk = false;
export async function ensureAvisosTables() {
  if (tabelasOk) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS avisos_config (
      id TEXT PRIMARY KEY,
      config_json JSONB NOT NULL,
      atualizado_por TEXT,
      atualizado_em TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS avisos_envios (
      id TEXT PRIMARY KEY,
      empresa_id TEXT NOT NULL,
      empresa_nome TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL,
      chave TEXT NOT NULL,
      canal TEXT NOT NULL,
      destino TEXT NOT NULL DEFAULT '',
      ok BOOLEAN NOT NULL,
      erro TEXT,
      teste BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_avisos_envios_chave ON avisos_envios(empresa_id, tipo, chave, canal)`);
  tabelasOk = true;
}

/** Junta o que veio do banco/da tela com o padrão, descartando valores inválidos. */
export function normalizarConfig(bruta: any): ConfigAvisos {
  const c = bruta && typeof bruta === 'object' ? bruta : {};
  const avisos = { ...CONFIG_PADRAO.avisos };
  for (const k of Object.keys(avisos) as TipoAviso[]) {
    if (typeof c.avisos?.[k] === 'boolean') avisos[k] = c.avisos[k];
  }
  const dia = Math.round(Number(c.diaResumo));
  return {
    ativo: c.ativo === true,
    destinatario: c.destinatario === 'escritorio' ? 'escritorio' : 'empresa',
    canal: c.canal === 'email' || c.canal === 'ambos' ? c.canal : 'whatsapp',
    avisos,
    modo: c.modo === 'todas' ? 'todas' : 'piloto',
    empresasPiloto: Array.isArray(c.empresasPiloto) ? c.empresasPiloto.map(String).filter(Boolean).slice(0, 200) : [],
    copiaGestao: c.copiaGestao !== false,
    diaResumo: dia >= 1 && dia <= 28 ? dia : CONFIG_PADRAO.diaResumo,
    atualizadoPor: c.atualizadoPor ?? null,
    atualizadoEm: c.atualizadoEm ?? null,
  };
}

export async function lerConfigAvisos(): Promise<ConfigAvisos> {
  await ensureAvisosTables();
  const rows = await db.$queryRawUnsafe<Array<{ config_json: any; atualizado_por: string | null; atualizado_em: Date }>>(
    `SELECT config_json, atualizado_por, atualizado_em FROM avisos_config WHERE id = 'default' LIMIT 1`
  );
  if (!rows[0]) return { ...CONFIG_PADRAO };
  return normalizarConfig({ ...rows[0].config_json, atualizadoPor: rows[0].atualizado_por, atualizadoEm: rows[0].atualizado_em?.toISOString?.() });
}

export async function salvarConfigAvisos(cfg: ConfigAvisos, por: string): Promise<ConfigAvisos> {
  await ensureAvisosTables();
  const limpa = normalizarConfig(cfg);
  const { atualizadoPor: _a, atualizadoEm: _b, ...json } = limpa;
  await db.$executeRawUnsafe(
    `INSERT INTO avisos_config (id, config_json, atualizado_por, atualizado_em) VALUES ('default', $1::jsonb, $2, NOW())
     ON CONFLICT (id) DO UPDATE SET config_json = $1::jsonb, atualizado_por = $2, atualizado_em = NOW()`,
    JSON.stringify(json),
    por
  );
  return lerConfigAvisos();
}

// ------------------------------------------------------------
// Textos (funções puras, testadas)
// ------------------------------------------------------------

export function textoResumoMensal(p: { empresa: string; mes: string; receita: number; despesa: number; resultadoAnterior: number | null }): string {
  const resultado = p.receita - p.despesa;
  const nome = `${NOMES_MES[Number(p.mes.slice(5, 7)) - 1]} de ${p.mes.slice(0, 4)}`;
  const variacao =
    p.resultadoAnterior !== null && p.resultadoAnterior > 0 ? Math.round(((resultado - p.resultadoAnterior) / p.resultadoAnterior) * 100) : null;
  return [
    `📊 *Relatório de ${nome} — ${p.empresa}*`,
    ``,
    `🟢 Receita: *${fmtBRL(p.receita)}*`,
    `🔴 Despesas: *${fmtBRL(p.despesa)}*`,
    `💵 Resultado: *${fmtBRL(resultado)}*${variacao !== null ? ` (${variacao >= 0 ? '+' : ''}${variacao}% sobre o mês anterior)` : ''}`,
    ``,
    `_Privilege Contabilidade. Dúvidas, é só responder aqui._`,
  ].join('\n');
}

export function textoCertificado(p: { empresa: string; dias: number; validoAte: string }): string {
  return [
    `🔐 *Certificado digital da ${p.empresa} vence ${p.dias <= 0 ? 'hoje' : `em ${p.dias} dia(s)`}* (${fmtData(p.validoAte)}).`,
    `Sem ele, a emissão de notas fiscais para. Quer que a Privilege cuide da renovação? Responda *RENOVAR*.`,
  ].join('\n');
}

export function textoContasAmanha(p: { empresa: string; contas: Array<{ descricao: string; valor: number }> }): string {
  const total = p.contas.reduce((s, c) => s + c.valor, 0);
  return [
    `🔔 *${p.empresa}: ${p.contas.length} conta(s) a pagar vencem amanhã*, total de *${fmtBRL(total)}*.`,
    ...p.contas.slice(0, 5).map((c) => `• ${c.descricao}: ${fmtBRL(c.valor)}`),
    p.contas.length > 5 ? `• e mais ${p.contas.length - 5}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function textoNfseErro(p: { empresa: string; tomador: string; numeroRascunho?: string }): string {
  return [
    `⚠️ *${p.empresa}: uma nota fiscal não foi emitida*${p.tomador ? ` (para ${p.tomador})` : ''}.`,
    `A equipe da Privilege já está vendo e te chama ainda hoje.`,
  ].join('\n');
}

/** Hoje (Brasília) é o dia do resumo do mês anterior? Devolve o mês a resumir, ou null. */
export function mesParaResumir(hojeIso: string, diaResumo: number): string | null {
  if (Number(hojeIso.slice(8, 10)) !== diaResumo) return null;
  const [y, m] = hojeIso.slice(0, 7).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// ------------------------------------------------------------
// Envio
// ------------------------------------------------------------

interface Destino {
  whatsapp: string | null;
  email: string | null;
}

async function destinoDaEmpresa(empresa: { id: string; telefone: string; email: string }, cfg: ConfigAvisos): Promise<Destino> {
  const { normalizarTelefoneBr } = await import('./financas-pessoais-assinaturas');
  if (cfg.destinatario === 'empresa') {
    return {
      whatsapp: normalizarTelefoneBr(String(empresa.telefone || '')) || null,
      email: String(empresa.email || '').includes('@') ? String(empresa.email).trim() : null,
    };
  }
  const esc = await db
    .$queryRawUnsafe<Array<{ telefone: string; email: string }>>(
      `SELECT e.telefone, e.email FROM nfse_empresa_escritorio ee JOIN nfse_escritorios e ON e.id = ee.escritorio_id
       WHERE ee.empresa_id = $1 AND e.ativo = TRUE LIMIT 1`,
      empresa.id
    )
    .catch(() => []);
  if (!esc[0]) return { whatsapp: null, email: null };
  return {
    whatsapp: normalizarTelefoneBr(String(esc[0].telefone || '')) || null,
    email: String(esc[0].email || '').includes('@') ? String(esc[0].email).trim() : null,
  };
}

async function enviarWhatsApp(numero: string, texto: string): Promise<{ ok: boolean; erro?: string }> {
  try {
    const { encontrarSessaoAdminPorNumero } = await import('./nfse/enviar-whatsapp-nfse');
    const { sendBaileysLiveMessage } = await import('./baileys-manager');
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) return { ok: false, erro: 'WhatsApp desconectado' };
    const res = await sendBaileysLiveMessage(numero, texto, undefined, ownerId);
    return res?.sent ? { ok: true } : { ok: false, erro: 'WhatsApp não confirmou o envio' };
  } catch (err: any) {
    return { ok: false, erro: String(err?.message || err).slice(0, 200) };
  }
}

export function emailConfigurado(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

async function enviarEmail(para: string, assunto: string, texto: string): Promise<{ ok: boolean; erro?: string }> {
  if (!emailConfigurado()) return { ok: false, erro: 'E-mail não configurado no servidor (SMTP_HOST, SMTP_USER, SMTP_PASS)' };
  try {
    const nodemailer = (await import('nodemailer')).default;
    const porta = Number(process.env.SMTP_PORT) || 465;
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: porta,
      secure: porta === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    const html = texto
      .split('\n')
      .map((l) => l.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!).replace(/\*([^*]+)\*/g, '<b>$1</b>').replace(/_([^_]+)_/g, '<i>$1</i>'))
      .join('<br>');
    await t.sendMail({ from: `Privilege Contabilidade <${process.env.SMTP_USER}>`, to: para, subject: assunto, text: texto.replace(/[*_]/g, ''), html });
    return { ok: true };
  } catch (err: any) {
    return { ok: false, erro: String(err?.message || err).slice(0, 200) };
  }
}

async function jaEnviado(empresaId: string, tipo: TipoAviso, chave: string, canal: string): Promise<boolean> {
  const r = await db.$queryRawUnsafe<Array<{ n: number }>>(
    `SELECT COUNT(*)::int AS n FROM avisos_envios WHERE empresa_id = $1 AND tipo = $2 AND chave = $3 AND canal = $4 AND ok = TRUE AND teste = FALSE`,
    empresaId,
    tipo,
    chave,
    canal
  );
  return Number(r[0]?.n || 0) > 0;
}

async function registrar(p: { empresaId: string; empresaNome: string; tipo: string; chave: string; canal: string; destino: string; ok: boolean; erro?: string; teste?: boolean }) {
  await db.$executeRawUnsafe(
    `INSERT INTO avisos_envios (id, empresa_id, empresa_nome, tipo, chave, canal, destino, ok, erro, teste, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())`,
    crypto.randomUUID(),
    p.empresaId,
    p.empresaNome,
    p.tipo,
    p.chave,
    p.canal,
    p.destino,
    p.ok,
    p.erro || null,
    Boolean(p.teste)
  );
}

const ASSUNTOS: Record<TipoAviso, string> = {
  resumoMensal: 'Relatório do mês',
  certificado: 'Certificado digital vencendo',
  contasVencendo: 'Contas a pagar vencendo amanhã',
  nfseErro: 'Nota fiscal não emitida',
};

/** Avisos devidos hoje para uma empresa (sem enviar). */
export async function avisosDevidos(
  empresa: { id: string; nome: string },
  cfg: ConfigAvisos,
  hojeIso: string
): Promise<Array<{ tipo: TipoAviso; chave: string; texto: string }>> {
  const out: Array<{ tipo: TipoAviso; chave: string; texto: string }> = [];

  if (cfg.avisos.resumoMensal) {
    const mes = mesParaResumir(hojeIso, cfg.diaResumo);
    if (mes) {
      const [y, m] = mes.split('-').map(Number);
      const ant = new Date(Date.UTC(y, m - 2, 1));
      const mesAnt = `${ant.getUTCFullYear()}-${String(ant.getUTCMonth() + 1).padStart(2, '0')}`;
      const lancs = await db.lancamento.findMany({
        where: { empresaId: empresa.id, status: 'realizado', OR: [{ data: { startsWith: mes } }, { data: { startsWith: mesAnt } }] },
        select: { data: true, valor: true, tipo: true },
      });
      const tot = (ym: string, tipo: string) => lancs.filter((l) => l.data.startsWith(ym) && l.tipo === tipo).reduce((s, l) => s + Math.abs(l.valor), 0);
      const receita = tot(mes, 'receita');
      const despesa = tot(mes, 'despesa');
      if (receita > 0 || despesa > 0) {
        const recAnt = tot(mesAnt, 'receita');
        const despAnt = tot(mesAnt, 'despesa');
        out.push({
          tipo: 'resumoMensal',
          chave: mes,
          texto: textoResumoMensal({ empresa: empresa.nome, mes, receita, despesa, resultadoAnterior: recAnt || despAnt ? recAnt - despAnt : null }),
        });
      }
    }
  }

  if (cfg.avisos.certificado) {
    const nc = await db.nfseConfig.findUnique({ where: { empresaId: empresa.id }, select: { usarProcuracao: true, certValidoAte: true } }).catch(() => null);
    if (nc && !nc.usarProcuracao && nc.certValidoAte) {
      const dias = Math.round((Date.parse(nc.certValidoAte.toISOString().slice(0, 10)) - Date.parse(hojeIso)) / 86400000);
      if (MARCOS_CERTIFICADO.includes(dias)) {
        const validoAte = nc.certValidoAte.toISOString().slice(0, 10);
        out.push({ tipo: 'certificado', chave: `${validoAte}|${dias}`, texto: textoCertificado({ empresa: empresa.nome, dias, validoAte }) });
      }
    }
  }

  if (cfg.avisos.contasVencendo) {
    const amanha = new Date(Date.parse(`${hojeIso}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
    const contas = await db.lancamento.findMany({
      where: { empresaId: empresa.id, tipo: 'despesa', status: 'previsto', data: amanha },
      select: { descricao: true, valor: true },
      orderBy: { valor: 'desc' },
    });
    if (contas.length) {
      out.push({
        tipo: 'contasVencendo',
        chave: amanha,
        texto: textoContasAmanha({ empresa: empresa.nome, contas: contas.map((c) => ({ descricao: c.descricao, valor: Math.abs(c.valor) })) }),
      });
    }
  }

  if (cfg.avisos.nfseErro) {
    const notas = await db.nfsE
      .findMany({
        where: { empresaId: empresa.id, status: 'rascunho', ultimoErro: { not: null }, createdAt: { gte: new Date(Date.now() - 2 * 86400000) } },
        select: { id: true, tomadorRazaoSocial: true },
        take: 3,
      })
      .catch(() => [] as Array<{ id: string; tomadorRazaoSocial: string | null }>);
    for (const n of notas) {
      out.push({ tipo: 'nfseErro', chave: n.id, texto: textoNfseErro({ empresa: empresa.nome, tomador: String(n.tomadorRazaoSocial || '') }) });
    }
  }
  return out;
}

/** Rotina diária: manda os avisos devidos, conforme a configuração. Desligado, não faz nada. */
export async function executarAvisosAutomaticos(): Promise<{ ativo: boolean; empresas: number; enviados: number; falhas: number; semDestino: number }> {
  const cfg = await lerConfigAvisos();
  if (!cfg.ativo) return { ativo: false, empresas: 0, enviados: 0, falhas: 0, semDestino: 0 };
  if (cfg.modo === 'piloto' && cfg.empresasPiloto.length === 0) return { ativo: true, empresas: 0, enviados: 0, falhas: 0, semDestino: 0 };

  const hojeIso = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const empresas = await db.empresa.findMany({
    where: cfg.modo === 'piloto' ? { id: { in: cfg.empresasPiloto } } : {},
    select: { id: true, razaoSocial: true, nomeFantasia: true, telefone: true, email: true },
  });
  const { numeroGestao } = await import('./saude-plataforma');
  const canais = cfg.canal === 'ambos' ? ['whatsapp', 'email'] : [cfg.canal];
  let enviados = 0;
  let falhas = 0;
  let semDestino = 0;

  for (const e of empresas) {
    const nome = e.nomeFantasia || e.razaoSocial;
    const devidos = await avisosDevidos({ id: e.id, nome }, cfg, hojeIso).catch(() => []);
    if (!devidos.length) continue;
    const destino = await destinoDaEmpresa(e, cfg);
    for (const a of devidos) {
      for (const canal of canais) {
        if (await jaEnviado(e.id, a.tipo, a.chave, canal)) continue;
        const para = canal === 'whatsapp' ? destino.whatsapp : destino.email;
        if (!para) {
          semDestino++;
          await registrar({ empresaId: e.id, empresaNome: nome, tipo: a.tipo, chave: a.chave, canal, destino: '', ok: false, erro: `Sem ${canal === 'whatsapp' ? 'WhatsApp' : 'e-mail'} cadastrado` });
          continue;
        }
        const r = canal === 'whatsapp' ? await enviarWhatsApp(para, a.texto) : await enviarEmail(para, `${ASSUNTOS[a.tipo]} — ${nome}`, a.texto);
        await registrar({ empresaId: e.id, empresaNome: nome, tipo: a.tipo, chave: a.chave, canal, destino: para, ok: r.ok, erro: r.erro });
        if (r.ok) enviados++;
        else falhas++;
        if (r.ok && canal === 'whatsapp' && cfg.copiaGestao) {
          await enviarWhatsApp(numeroGestao(), `📋 *Cópia — enviado para ${nome}:*\n\n${a.texto}`);
        }
      }
    }
  }
  return { ativo: true, empresas: empresas.length, enviados, falhas, semDestino };
}

/**
 * Teste: monta os avisos de uma empresa como se hoje fosse dia de todos e manda só para a gestão.
 * Nunca envia para o cliente.
 */
export async function enviarTesteParaGestao(empresaId: string): Promise<{ ok: boolean; mensagens: number; erro?: string }> {
  await ensureAvisosTables();
  const e = await db.empresa.findUnique({ where: { id: empresaId }, select: { id: true, razaoSocial: true, nomeFantasia: true } });
  if (!e) return { ok: false, mensagens: 0, erro: 'Empresa não encontrada.' };
  const nome = e.nomeFantasia || e.razaoSocial;
  const cfg = { ...(await lerConfigAvisos()), avisos: { resumoMensal: true, certificado: true, contasVencendo: true, nfseErro: true } };
  const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const devidos = await avisosDevidos({ id: e.id, nome }, { ...cfg, diaResumo: Number(hoje.slice(8, 10)) }, hoje);
  const { numeroGestao } = await import('./saude-plataforma');
  const textos = devidos.length ? devidos.map((d) => d.texto) : [`ℹ️ Teste de avisos — ${nome}: hoje não haveria nenhum aviso para esta empresa.`];
  let enviados = 0;
  for (const t of textos) {
    const r = await enviarWhatsApp(numeroGestao(), `🧪 *Teste (só você recebe)*\n\n${t}`);
    await registrar({ empresaId: e.id, empresaNome: nome, tipo: 'teste', chave: hoje, canal: 'whatsapp', destino: numeroGestao(), ok: r.ok, erro: r.erro, teste: true });
    if (!r.ok) return { ok: false, mensagens: enviados, erro: r.erro };
    enviados++;
  }
  return { ok: true, mensagens: enviados };
}
