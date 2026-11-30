// ============================================================
// MOTOR CONSULTIVO DE OPORTUNIDADES PRIVILEGE
// Capital de Giro & Consórcios de Alavancagem Patrimonial
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { apenasDigitos } from './nfse/dps';
import { encontrarSessaoAdminPorNumero } from './nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from './baileys-manager';

export const WHATSAPP_COMERCIAL_PRIVILEGE = '5546999800010';

let tabelaOportunidadesGarantida = false;

export async function ensureOportunidadesTable() {
  if (tabelaOportunidadesGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS privilege_oportunidades_leads (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'pf_painel',
      tipo TEXT NOT NULL DEFAULT 'capital_giro',
      nome TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      empresa_nome TEXT NOT NULL DEFAULT '',
      valor_interesse DOUBLE PRECISION NOT NULL DEFAULT 0,
      modalidade TEXT NOT NULL DEFAULT '',
      motivo_gatilho TEXT NOT NULL DEFAULT '',
      contexto_resumo TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'novo',
      notificado_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_priv_oport_created ON privilege_oportunidades_leads(created_at DESC)`
  );
  tabelaOportunidadesGarantida = true;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

export function montarLinkWhatsAppComercial(params: {
  tipo: 'capital_giro' | 'consorcio';
  nome?: string;
  empresaNome?: string;
  valorInteresse?: number;
  modalidade?: string;
  motivoGatilho?: string;
}): string {
  const titulo = params.tipo === 'consorcio' ? 'Consórcio para Alavancagem Patrimonial' : 'Capital de Giro / Crédito Estratégico';
  const partes = [
    `Olá, equipe Privilege! Tenho interesse em simular *${titulo}*.`,
    params.nome ? `Nome: ${params.nome}` : '',
    params.empresaNome ? `Empresa: ${params.empresaNome}` : '',
    params.modalidade ? `Modalidade: ${params.modalidade}` : '',
    params.valorInteresse && params.valorInteresse > 0 ? `Valor estimado: ${fmtBRL(params.valorInteresse)}` : '',
    params.motivoGatilho ? `Contexto: ${params.motivoGatilho}` : '',
  ].filter(Boolean);

  return `https://wa.me/${WHATSAPP_COMERCIAL_PRIVILEGE}?text=${encodeURIComponent(partes.join('\n'))}`;
}

export async function registrarInteresseOportunidade(params: {
  userId?: string;
  origem: 'pf_painel' | 'pf_whatsapp' | 'pj_bpo';
  tipo: 'capital_giro' | 'consorcio';
  nome: string;
  email?: string;
  phone?: string;
  empresaNome?: string;
  valorInteresse?: number;
  modalidade?: string;
  motivoGatilho?: string;
  contextoResumo?: string;
}): Promise<{
  id: string;
  notificadoWhatsApp: boolean;
  whatsappUrl: string;
}> {
  await ensureOportunidadesTable();
  const id = crypto.randomUUID();
  const valor = Math.max(0, Number(params.valorInteresse || 0));

  await db.$executeRawUnsafe(
    `INSERT INTO privilege_oportunidades_leads
      (id, user_id, origem, tipo, nome, email, phone, empresa_nome, valor_interesse, modalidade, motivo_gatilho, contexto_resumo, status, notificado_whatsapp, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'novo', FALSE, NOW())`,
    id,
    params.userId || '',
    params.origem,
    params.tipo,
    params.nome || 'Cliente',
    params.email || '',
    apenasDigitos(params.phone || ''),
    params.empresaNome || '',
    valor,
    params.modalidade || '',
    params.motivoGatilho || '',
    params.contextoResumo || ''
  );

  let notificadoWhatsApp = false;
  try {
    const ownerId = await encontrarSessaoAdminPorNumero('46999800010');
    if (ownerId) {
      const tagOrigem =
        params.origem === 'pj_bpo'
          ? 'Dashboard PJ / BPO'
          : params.origem === 'pf_whatsapp'
          ? 'WhatsApp PF'
          : 'Painel Privilege Léo';
      const tituloProduto =
        params.tipo === 'consorcio'
          ? '🏛️ CONSÓRCIO (Alavancagem Patrimonial)'
          : '💼 CAPITAL DE GIRO / CRÉDITO';

      const phoneDig = apenasDigitos(params.phone || '');
      const phoneLink = phoneDig.length >= 10
        ? `https://wa.me/${phoneDig.startsWith('55') ? phoneDig : `55${phoneDig}`}`
        : '';

      const alerta = [
        `🔥 *NOVO LEAD QUENTE — ${tituloProduto}*`,
        ``,
        `👤 *Cliente:* ${params.nome || 'Não informado'}`,
        params.empresaNome ? `🏢 *Empresa:* ${params.empresaNome}` : '',
        params.phone ? `📱 *WhatsApp:* ${params.phone}` : '',
        params.email ? `📧 *E-mail:* ${params.email}` : '',
        `📍 *Origem:* ${tagOrigem}`,
        params.modalidade ? `🎯 *Modalidade:* ${params.modalidade}` : '',
        valor > 0 ? `💰 *Valor de interesse:* ${fmtBRL(valor)}` : '',
        params.motivoGatilho ? `⚡ *Gatilho detectado:* ${params.motivoGatilho}` : '',
        params.contextoResumo ? `📊 *Snapshot:* ${params.contextoResumo}` : '',
        phoneLink ? `\n👉 *Chamar cliente agora:* ${phoneLink}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const resWa = await sendBaileysLiveMessage(WHATSAPP_COMERCIAL_PRIVILEGE, alerta, undefined, ownerId);
      notificadoWhatsApp = Boolean(resWa?.sent);
      if (notificadoWhatsApp) {
        await db.$executeRawUnsafe(
          `UPDATE privilege_oportunidades_leads SET notificado_whatsapp = TRUE WHERE id = $1`,
          id
        );
      }
    }
  } catch (err) {
    console.warn('Falha ao notificar WhatsApp comercial Privilege:', err);
  }

  const whatsappUrl = montarLinkWhatsAppComercial({
    tipo: params.tipo,
    nome: params.nome,
    empresaNome: params.empresaNome,
    valorInteresse: valor,
    modalidade: params.modalidade,
    motivoGatilho: params.motivoGatilho,
  });

  return { id, notificadoWhatsApp, whatsappUrl };
}
