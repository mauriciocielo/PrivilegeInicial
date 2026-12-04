// ============================================================
// PRIVILEGE LÉO — CLÍNICAS & CONTROLE DE PACIENTES (FUNÇÕES PURAS)
// ============================================================

import { parseNumeroFlexivel } from './valor-br';

export interface ConfigClinicaItem {
  nomeClinica: string;
  especialidade: string;
  registroProfissional: string;
  telefoneClinica: string;
  endereco: string;
  horarioFuncionamento: string;
  convenios: string;
  telefonesEquipe: string;
  whatsappOwnerId: string;
  antecedenciaLembreteHoras: number;
  mensagemBoasVindas: string;
}

export interface PacienteClinicaItem {
  id: string;
  nome: string;
  telefone: string;
  cpf: string;
  dataNascimento: string;
  convenio: string;
  numeroCarteirinha: string;
  alergias: string;
  observacoesClinicas: string;
  status: 'ativo' | 'inativo';
  createdAt: string;
}

export type StatusConsultaClinica =
  | 'agendada'
  | 'confirmada'
  | 'solicitada'
  | 'em_atendimento'
  | 'realizada'
  | 'faltou'
  | 'cancelada'
  | 'remarcar';

export interface ConsultaClinicaItem {
  id: string;
  pacienteId: string;
  pacienteNome: string;
  pacienteTelefone: string;
  profissionalId?: string;
  profissional: string;
  procedimento: string;
  dataHoraIso: string;
  duracaoMin: number;
  valor: number;
  convenio: string;
  status: StatusConsultaClinica;
  pagamentoStatus: 'pendente' | 'pago' | 'convenio';
  lembrete24hEnviado: boolean;
  lembrete2hEnviado: boolean;
  googleEventId?: string;
  observacoes: string;
  origem: string;
}

export interface ProfissionalClinicaItem {
  id: string;
  nome: string;
  especialidade: string;
  registroProfissional: string;
  telefone: string;
  email: string;
  googleCalendarId: string;
  corAgenda: string;
  duracaoPadraoMin: number;
  valorPadrao: number;
  diasAtendimento?: string; // ex: '1,2,3,4,5' (0=Dom..6=Sáb)
  horarioInicio?: string;   // ex: '08:00'
  horarioFim?: string;      // ex: '18:00'
  almocoInicio?: string;    // ex: '12:00'
  almocoFim?: string;       // ex: '13:00'
  datasBloqueadas?: string; // YYYY-MM-DD separadas por vírgula
  ativo: boolean;
  createdAt: string;
}

export interface ItemOrcamentoClinica {
  procedimento: string;
  sessoes: number;
  valorUnitario: number;
  subtotal: number;
  observacao: string;
}

export interface OrcamentoClinicaItem {
  id: string;
  pacienteId: string;
  pacienteNome: string;
  pacienteTelefone: string;
  titulo: string;
  profissional: string;
  itens: ItemOrcamentoClinica[];
  desconto: number;
  valorTotal: number;
  validade: string;
  observacoes: string;
  status: 'rascunho' | 'enviado' | 'aprovado' | 'revisao';
  createdAt: string;
}

export interface EvolucaoClinicaItem {
  id: string;
  pacienteId: string;
  consultaId: string;
  data: string;
  profissional: string;
  queixaConduta: string;
  receitaOuOrientacao: string;
  proximoRetorno: string;
  createdAt: string;
}

export function normalizarTextoClinica(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatarMoedaClinica(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

export function normalizarItensOrcamentoClinica(raw: unknown): ItemOrcamentoClinica[] {
  if (!Array.isArray(raw)) return [];
  const saida: ItemOrcamentoClinica[] = [];
  for (const r of raw) {
    const procedimento = String((r as any)?.procedimento || '').trim().slice(0, 140);
    if (!procedimento) continue;
    const sessoes = Math.max(1, Math.trunc(Number((r as any)?.sessoes || 1) || 1));
    const valorUnitario = Math.max(0, Number((r as any)?.valorUnitario || 0));
    const subtotalRaw = Number((r as any)?.subtotal);
    const subtotal =
      Number.isFinite(subtotalRaw) && subtotalRaw > 0 && valorUnitario === 0
        ? Math.round(subtotalRaw * 100) / 100
        : Math.round(sessoes * valorUnitario * 100) / 100;
    saida.push({
      procedimento,
      sessoes,
      valorUnitario: Math.round(valorUnitario * 100) / 100,
      subtotal,
      observacao: String((r as any)?.observacao || '').trim().slice(0, 120),
    });
  }
  return saida;
}

export function calcularTotalOrcamentoClinica(itens: ItemOrcamentoClinica[], desconto = 0): number {
  const bruto = (itens || []).reduce((acc, i) => acc + (Number(i.subtotal) || 0), 0);
  return Math.max(0, Math.round((bruto - Math.max(0, Number(desconto) || 0)) * 100) / 100);
}

export function calcularResumoClinica(params: {
  pacientes: PacienteClinicaItem[];
  consultas: ConsultaClinicaItem[];
  dataHojeIso: string; // YYYY-MM-DD
}) {
  const hoje = params.dataHojeIso.slice(0, 10);
  const mesAtual = hoje.slice(0, 7);

  const pacientesAtivos = params.pacientes.filter((p) => p.status !== 'inativo').length;
  const consultasHoje = params.consultas.filter((c) => c.dataHoraIso.startsWith(hoje) && c.status !== 'cancelada');
  const confirmadasHoje = consultasHoje.filter((c) => c.status === 'confirmada').length;
  const solicitacoesPendentes = params.consultas.filter((c) => c.status === 'solicitada' || c.status === 'remarcar').length;

  let faturamentoRealizadoMes = 0;
  let faturamentoPrevistoMes = 0;
  let faltasMes = 0;

  for (const c of params.consultas) {
    if (!c.dataHoraIso.startsWith(mesAtual)) continue;
    if (c.status === 'cancelada') continue;
    if (c.status === 'faltou') {
      faltasMes++;
      continue;
    }
    const val = Number(c.valor || 0);
    faturamentoPrevistoMes += val;
    if (c.pagamentoStatus === 'pago' || c.status === 'realizada') {
      faturamentoRealizadoMes += val;
    }
  }

  return {
    pacientesAtivos,
    totalPacientes: params.pacientes.length,
    consultasHojeTotal: consultasHoje.length,
    confirmadasHoje,
    solicitacoesPendentes,
    faturamentoRealizadoMes: Math.round(faturamentoRealizadoMes * 100) / 100,
    faturamentoPrevistoMes: Math.round(faturamentoPrevistoMes * 100) / 100,
    faltasMes,
  };
}

export type ResumoClinica = ReturnType<typeof calcularResumoClinica>;

export type IntencaoClinicaEquipe =
  | { kind: 'cadastrar_paciente'; nome: string; telefone: string; convenio: string }
  | { kind: 'agendar_consulta'; nomePaciente: string; telefone: string; procedimento: string; valor: number; dataIso: string; hora: string }
  | { kind: 'consultar_agenda'; filtroDia: 'hoje' | 'amanha' | 'semana' }
  | { kind: 'atualizar_consulta'; nomePaciente: string; acao: 'confirmar' | 'realizar' | 'cancelar' | 'faltou'; valorPago?: number }
  | { kind: 'resumo_clinica' };

function extrairTelefoneTexto(texto: string): string {
  const m = String(texto || '').match(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/);
  if (!m) return '';
  let d = m[0].replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? `55${d}` : '';
}

function resolverDataEHorarioClinica(t: string, hojeIso: string): { dataIso: string; hora: string } {
  let dataIso = hojeIso;
  const baseDate = new Date(`${hojeIso}T12:00:00Z`);
  if (/\bamanh[aã]\b/i.test(t)) {
    baseDate.setUTCDate(baseDate.getUTCDate() + 1);
    dataIso = baseDate.toISOString().slice(0, 10);
  } else {
    const mDiaMes = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (mDiaMes) {
      const dd = mDiaMes[1].padStart(2, '0');
      const mm = mDiaMes[2].padStart(2, '0');
      const yyyy = mDiaMes[3]
        ? mDiaMes[3].length === 2
          ? `20${mDiaMes[3]}`
          : mDiaMes[3]
        : hojeIso.slice(0, 4);
      dataIso = `${yyyy}-${mm}-${dd}`;
    }
  }

  let hora = '09:00';
  const mHora = t.match(/\b(?:[àa]s?\s*)?(\d{1,2})\s*(?::|h)\s*(\d{2})?\b/i);
  if (mHora) {
    const hhNum = Math.min(23, Math.max(0, parseInt(mHora[1], 10)));
    const minNum = mHora[2] ? Math.min(59, Math.max(0, parseInt(mHora[2], 10))) : 0;
    hora = `${String(hhNum).padStart(2, '0')}:${String(minNum).padStart(2, '0')}`;
  }
  return { dataIso, hora };
}

export function interpretarComandoClinicaEquipeTexto(
  texto: string,
  hojeIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
): IntencaoClinicaEquipe | null {
  const bruto = String(texto || '').trim();
  const t = normalizarTextoClinica(bruto);
  if (!t) return null;

  // 1. Resumo da clínica
  if (
    /\b(resumo|faturamento|relatorio|indicadores)\b/.test(t) &&
    /\b(clinica|consultorio|pacientes|atendimentos)\b/.test(t)
  ) {
    return { kind: 'resumo_clinica' };
  }

  // 2. Agenda de consultas do dia / semana
  if (
    /\b(agenda|consultas?|pacientes?|atendimentos?|horarios?)\b/.test(t) &&
    /\b(hoje|amanha|semana|quais|ver|listar|proxim[oa]s?|temos)\b/.test(t) &&
    !/\b(agendar|marcar|novo|cadastrar)\b/.test(t)
  ) {
    const filtroDia = /\bamanha\b/.test(t) ? 'amanha' : /\bsemana\b/.test(t) ? 'semana' : 'hoje';
    return { kind: 'consultar_agenda', filtroDia };
  }

  // 3. Cadastrar paciente
  if (/\b(cadastrar|novo|nova|adicionar|incluir|registrar)\s+paciente\b/.test(t)) {
    const telefone = extrairTelefoneTexto(bruto);
    const semPrefixo = bruto.replace(/^.*?\bpaciente\b[:\s]*/i, '').trim();
    const rxTel = /(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/;
    const matchTel = semPrefixo.match(rxTel);
    let antesTel = semPrefixo;
    let depoisTel = '';
    if (matchTel && typeof matchTel.index === 'number') {
      antesTel = semPrefixo.slice(0, matchTel.index).trim();
      depoisTel = semPrefixo.slice(matchTel.index + matchTel[0].length).trim();
    }
    const semTel = `${antesTel} ${depoisTel}`.replace(/\s+/g, ' ').trim();
    const mConv = semTel.match(/\b(?:convenio|plano)\s+([A-Za-zÀ-ÿ0-9\s-]{2,30})/i);
    const convAfterTel = depoisTel
      .replace(/^(?:,|;|-|convenio|convênio|plano)\s*/i, '')
      .replace(/[,;:\-]+$/g, '')
      .trim()
      .slice(0, 40);
    const convenio = mConv ? mConv[1].trim() : convAfterTel;
    const nome = (mConv ? semTel : antesTel)
      .replace(/\b(?:convenio|conv[eê]nio|plano)\s+.*$/i, '')
      .replace(/[,;:\-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    if (nome.length >= 2) {
      return { kind: 'cadastrar_paciente', nome, telefone, convenio };
    }
  }

  // 4. Atualizar status da consulta ("paciente Maria confirmou", "finalizar consulta Maria 300", "Maria faltou")
  const temSinalClinica = /\b(consulta|paciente|atendimento|retorno|clinica|exame)\b/.test(t);
  if (
    /\b(confirmou|confirmada|compareceu|realizada|finalizar\s+consulta|faltou|nao\s+veio|cancelar\s+consulta)\b/.test(t) &&
    (temSinalClinica || /\b(finalizar\s+consulta|cancelar\s+consulta|confirmou|compareceu|faltou)\b/.test(t))
  ) {
    const acao: 'confirmar' | 'realizar' | 'cancelar' | 'faltou' = /\b(cancelar|desmarcar)\b/.test(t)
      ? 'cancelar'
      : /\b(faltou|nao\s+veio)\b/.test(t)
      ? 'faltou'
      : /\b(compareceu|realizada|finalizar)\b/.test(t)
      ? 'realizar'
      : 'confirmar';

    const limpoNome = bruto
      .replace(/\b(a\s+)?(consulta|atendimento|retorno)\s+(d[oa]\s+)?/gi, ' ')
      .replace(/\b(o\s+|a\s+)?paciente\s+/gi, ' ')
      .replace(/\b(confirmou|confirmada|compareceu|realizada|finalizar|faltou|nao\s+veio|não\s+veio|cancelar|desmarcar)\b/gi, ' ')
      .replace(/(?:r\$\s*)?\d+(?:[.,]\d{1,2})?/gi, ' ')
      .replace(/\b(pix|cartao|cartão|dinheiro|reais)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const mValor = bruto.match(/(?:r\$\s*|\bvalor\s+)(\d+(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
    const valorPago = mValor ? parseNumeroFlexivel(mValor[1]) || undefined : undefined;
    if (limpoNome.length >= 2) {
      return { kind: 'atualizar_consulta', nomePaciente: limpoNome.slice(0, 60), acao, valorPago };
    }
  }

  // 5. Agendar consulta ("agendar consulta Maria 14:30", "marcar retorno João amanhã às 10h R$ 250")
  if (
    /\b(agendar|marcar|nova)\s+(?:a\s+)?(?:consulta|atendimento|retorno|avalia[cç][aã]o|exame|procedimento|sess[aã]o)\b/i.test(t)
  ) {
    const telefone = extrairTelefoneTexto(bruto);
    const { dataIso, hora } = resolverDataEHorarioClinica(bruto, hojeIso);
    const mValor =
      bruto.match(/(?:r\$\s*)(\d+(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i) ||
      bruto
        .replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/g, ' ')
        .replace(/\b(?:hoje|amanh[aã]|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi, ' ')
        .replace(/\b(?:[àa]s?\s*)?\d{1,2}\s*(?::|h)\s*\d{0,2}\b/gi, ' ')
        .trim()
        .match(/\b(\d{2,6}(?:[.,]\d{1,2})?)$/);
    const valor = mValor ? Math.max(0, parseNumeroFlexivel(mValor[1]) || 0) : 0;

    const semAcao = bruto
      .replace(/^.*?\b(?:consulta|atendimento|retorno|avalia[cç][aã]o|exame|procedimento|sess[aã]o)\b\s*(?:para|pro|pra|com|d[oa])?\s*/i, '')
      .replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/g, ' ')
      .replace(/\b(?:hoje|amanh[aã]|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi, ' ')
      .replace(/\b(?:[àa]s?\s*)?\d{1,2}\s*(?::|h)\s*\d{0,2}\b/gi, ' ')
      .replace(/(?:r\$\s*)\d+(?:\.\d{3})*(?:,\d{1,2})?/gi, ' ')
      .replace(/\s+\d{2,6}(?:[.,]\d{1,2})?$/, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    // Tenta separar nome e procedimento quando houver " - " ou " de " ou " para "
    const mSep = semAcao.match(/^(.+?)\s+(?:-|–|para|pra|de)\s+(.+)$/i);
    const nomePaciente = (mSep ? mSep[1] : semAcao).trim().slice(0, 70);
    const procedimento = (mSep ? mSep[2] : 'Consulta').trim().slice(0, 80);

    if (nomePaciente.length >= 2) {
      return {
        kind: 'agendar_consulta',
        nomePaciente,
        telefone,
        procedimento,
        valor,
        dataIso,
        hora,
      };
    }
  }

  return null;
}

export type IntencaoPacienteWhatsApp = 'confirmar' | 'remarcar' | 'cancelar' | 'minha_consulta' | 'agendar_solicitacao' | null;

export function interpretarRespostaPacienteClinicaTexto(texto: string): IntencaoPacienteWhatsApp {
  const t = normalizarTextoClinica(texto);
  const raw = String(texto || '').trim();
  if (!t && !raw) return null;

  // Negacoes explicitas ou pedido de remarcar/cancelar vem ANTES de confirmar
  // ("nao confirmo", "nao vou poder", "remarcar", "cancelar")
  if (/\b(nao\s+confirmo|nao\s+posso|nao\s+vou|remarcar|reagendar|trocar\s+(?:de\s+)?horario|mudar\s+(?:a\s+)?data|nao\s+consigo)\b/.test(t)) {
    return 'remarcar';
  }
  if (/^(nao|cancelar|desmarcar)[.!]*$/.test(t) || /\b(quero\s+cancelar|pode\s+cancelar|desmarcar\s+(?:minha\s+)?consulta)\b/.test(t)) {
    return 'cancelar';
  }

  // Confirmacao flexivel em portugues (inclui "Sim, confirmo", "Confirmo presenca", "Pode confirmar", "✅", "2", etc. — "CONFIRMO" ou "Sim!")
  if (
    /^(sim|confirmo|confirmado|confirmada|confirmar|ok|okay|blz|beleza|certo|combinado|fechado|perfeito|pode\s+confirmar|vou\s+sim|com\s+certeza|estou\s+confirmando|ta\s+confirmado|tudo\s+certo|1)[!.\s]*$/.test(t) ||
    /^(sim|ok|ola|oi|bom\s+dia|boa\s+tarde|boa\s+noite)[,!.\s]+(?:eu\s+)?(?:confirmo|confirmado|vou\s+sim|estarei\s+la|pode\s+confirmar)/.test(t) ||
    (/\b(?:confirmo(?:\s+(?:sim|minha\s+)?presenca|\s+(?:a\s+)?consulta|\s+o\s+horario)?|presenca\s+confirmada|estou\s+confirmando|pode\s+confirmar)\b/.test(t) &&
      !/\b(nao|remarcar|reagendar|cancelar|desmarcar|duvida|como)\b/.test(t)) ||
    /^[✅👍✔☑️\s]+$/.test(raw)
  ) {
    return 'confirmar';
  }

  if (/\b(minha\s+consulta|meu\s+horario|que\s+horas\s+e|quando\s+e\s+(?:a\s+)?minha\s+consulta|meus\s+agendamentos?)\b/.test(t)) {
    return 'minha_consulta';
  }
  if (
    /\b(quero\s+agendar|gostaria\s+de\s+(?:marcar|agendar)|preciso\s+(?:marcar|agendar)|tem\s+horario|horarios?\s+disponiveis?|marcar\s+(?:uma\s+)?consulta|agendar\s+(?:uma\s+)?consulta|agendar\s+(?:uma\s+)?avaliacao|agendamento|marcar\s+retorno|quero\s+marcar)\b/.test(t)
  ) {
    return 'agendar_solicitacao';
  }
  return null;
}

export function montarMensagemConfirmacaoConsulta(p: {
  nomeClinica: string;
  pacienteNome: string;
  dataHoraIso: string;
  profissional?: string;
  procedimento?: string;
  endereco?: string;
}): string {
  const dataFmt = p.dataHoraIso.replace('T', ' às ');
  return [
    `🩺 *${p.nomeClinica || 'Clínica'} — Confirmação de Consulta*`,
    ``,
    `Olá, *${p.pacienteNome}*! Passando para lembrar do seu atendimento:`,
    `• *Data e hora:* ${dataFmt}`,
    p.procedimento ? `• *Procedimento:* ${p.procedimento}` : '',
    p.profissional ? `• *Profissional:* ${p.profissional}` : '',
    p.endereco ? `• *Local:* ${p.endereco}` : '',
    ``,
    `Por favor, responda *CONFIRMO* para confirmar sua presença, ou *REMARCAR* se precisar de outro horário.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export type ModoTheoClinica = 'consulta' | 'paciente' | 'evolucao' | 'orcamento';

/**
 * Fallback determinístico do copiloto Théo (para funcionar com ou sem chave de IA configurada).
 * Extrai dados estruturados de texto livre para consultas, pacientes, evoluções e orçamentos.
 */
export function auxiliarTheoPreenchimentoClinicaLocal(params: {
  modo: ModoTheoClinica;
  texto: string;
  hojeIso?: string;
  profissionaisNomes?: string[];
}): Record<string, any> {
  const bruto = String(params.texto || '').trim();
  const hoje = params.hojeIso || new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const t = normalizarTextoClinica(bruto);
  const tel = extrairTelefoneTexto(bruto);

  if (params.modo === 'consulta') {
    const { dataIso, hora } = resolverDataEHorarioClinica(bruto, hoje);
    const mVal =
      bruto.match(/(?:r\$\s*|valor\s+)(\d+(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i) ||
      bruto.match(/\b(\d{2,5}(?:,\d{1,2})?)\s*(?:reais)?$/i);
    const valorNum = mVal ? Math.max(0, parseNumeroFlexivel(mVal[1]) || 0) : 0;

    let profissionalMatched = '';
    const mProfExplicito = bruto.match(/\b(?:com\s+(?:o|a)?\s*)?((?:dr|dra)\.?\s+[A-ZÀ-Ÿa-zà-ÿ]+(?:\s+[A-ZÀ-Ÿa-zà-ÿ]+)?)/i);
    if (mProfExplicito) {
      profissionalMatched = mProfExplicito[1].trim();
    } else if (Array.isArray(params.profissionaisNomes)) {
      for (const pn of params.profissionaisNomes) {
        const pnNorm = normalizarTextoClinica(pn);
        const primeiro = pnNorm.replace(/^(dr\.?|dra\.?)\s+/, '').split(' ')[0];
        if (primeiro && primeiro.length >= 3 && t.includes(primeiro)) {
          profissionalMatched = pn;
          break;
        }
      }
    }

    const limpo = bruto
      .replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/g, ' ')
      .replace(/\b(?:com\s+(?:o|a)?\s*)?(?:dr|dra)\.?\s+[A-ZÀ-Ÿa-zà-ÿ]+(?:\s+[A-ZÀ-Ÿa-zà-ÿ]+)?/gi, ' ')
      .replace(/\b(?:hoje|amanh[aã]|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/gi, ' ')
      .replace(/\b(?:[àa]s?\s*)?\d{1,2}\s*(?::|h)\s*\d{0,2}\b/gi, ' ')
      .replace(/(?:r\$\s*|valor\s+)\d+(?:\.\d{3})*(?:,\d{1,2})?/gi, ' ')
      .replace(/\b(agendar|marcar|nova|consulta|paciente|para|com|o|a)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const partes = limpo.split(/[,;\-–]/).map((s) => s.trim()).filter(Boolean);
    const pacienteNome = (partes[0] || '').slice(0, 80);
    const procedimento = partes[1] ? partes[1].slice(0, 80) : 'Consulta';

    return {
      pacienteNome,
      pacienteTelefone: tel,
      profissional: profissionalMatched,
      procedimento,
      dataHoraIso: `${dataIso}T${hora}`,
      valor: valorNum > 0 ? String(valorNum) : '',
      convenio: /\bunimed\b/i.test(bruto)
        ? 'Unimed'
        : /\bbradesco\b/i.test(bruto)
          ? 'Bradesco Saúde'
          : /\bsus\b/i.test(bruto)
            ? 'SUS'
            : 'Particular',
    };
  }

  if (params.modo === 'paciente') {
    const mCpf = bruto.match(/\b(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/);
    const mNasc = bruto.match(/\bnasc(?:imento)?[:\s]*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
    let dataNascimento = '';
    if (mNasc) {
      const [dd, mm, yy] = mNasc[1].split('/');
      const yyyy = yy.length === 2 ? (Number(yy) > 30 ? `19${yy}` : `20${yy}`) : yy;
      dataNascimento = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    }
    const mAlerg = bruto.match(/\balergi(?:a|as|co|ca)?(?:\s+a)?[:\s]+([^,.;\n]+)/i);
    const mConv = bruto.match(/\b(?:convenio|convênio|plano)[:\s]+([^,.;\n]+)/i);
    const convenio = mConv
      ? mConv[1].trim()
      : /\bunimed\b/i.test(bruto)
        ? 'Unimed'
        : /\bbradesco\b/i.test(bruto)
          ? 'Bradesco Saúde'
          : /\bamil\b/i.test(bruto)
            ? 'Amil'
            : 'Particular';

    const semMarcadores = bruto
      .replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/g, ' ')
      .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, ' ')
      .replace(/\bnasc(?:imento)?[:\s]*\d{1,2}\/\d{1,2}\/\d{2,4}/gi, ' ')
      .replace(/\balergi(?:a|as|co|ca)?(?:\s+a)?[:\s]+[^,.;\n]+/gi, ' ')
      .replace(/\b(?:convenio|convênio|plano)[:\s]+[^,.;\n]+/gi, ' ')
      .replace(/\b(paciente|nome|tel|telefone|whatsapp|cpf)[:\s]*/gi, ' ')
      .split(/[,;\n]/)[0]
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

    return {
      nome: semMarcadores,
      telefone: tel,
      cpf: mCpf ? mCpf[1] : '',
      dataNascimento,
      convenio,
      alergias: mAlerg ? mAlerg[1].trim().slice(0, 120) : '',
      observacoesClinicas: '',
    };
  }

  if (params.modo === 'evolucao') {
    const mRet = bruto.match(/\bretorno\s+(?:em|para)?\s*(\d+)\s*(dias?|semanas?|mes(?:es)?)/i);
    let proximoRetorno = '';
    if (mRet) {
      const dt = new Date(`${hoje}T12:00:00Z`);
      const qtd = Math.max(1, parseInt(mRet[1], 10) || 1);
      if (/semana/i.test(mRet[2])) dt.setUTCDate(dt.getUTCDate() + qtd * 7);
      else if (/mes/i.test(mRet[2])) dt.setUTCMonth(dt.getUTCMonth() + qtd);
      else dt.setUTCDate(dt.getUTCDate() + qtd);
      proximoRetorno = dt.toISOString().slice(0, 10);
    }
    const mPresc = bruto.match(/\b(?:prescrev\w*|receit\w*|orienta\w*)[:\s]+([^.\n]+(?:\.[^.\n]+)?)/i);
    return {
      queixaConduta: `Evolução clínica organizada pelo Théo:\n${bruto}`,
      receitaOuOrientacao: mPresc ? mPresc[1].trim() : '',
      proximoRetorno,
    };
  }

  // modo === 'orcamento'
  const mDesc = bruto.match(/\bdesconto\s+(?:de\s*)?(?:r\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i);
  const desconto = mDesc ? String(Math.max(0, parseNumeroFlexivel(mDesc[1]) || 0)) : '';
  const segmentos = bruto
    .replace(/\bdesconto\s+(?:de\s*)?(?:r\$\s*)?\d+(?:\.\d{3})*(?:,\d{1,2})?/gi, '')
    .split(/[,;\n+]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const itens = segmentos
    .map((seg) => {
      const mQtd = seg.match(/^(\d+)\s*[xX]?\s+(.+)$/);
      const qtd = mQtd ? Math.max(1, parseInt(mQtd[1], 10) || 1) : 1;
      const corpo = mQtd ? mQtd[2] : seg;
      const mVal = corpo.match(/(?:r\$\s*)?(\d+(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:cada|un)?$/i);
      const valNum = mVal ? Math.max(0, parseNumeroFlexivel(mVal[1]) || 0) : 0;
      const proc = corpo
        .replace(/(?:r\$\s*)?\d+(?:\.\d{3})*(?:,\d{1,2})?\s*(?:cada|un)?$/i, '')
        .replace(/\b(sess[oõ]es?|sess[aã]o|de|cada|valor)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100);
      if (!proc) return null;
      return {
        procedimento: proc,
        denteOuRegiao: '',
        quantidade: String(qtd),
        valorUnitario: valNum > 0 ? String(valNum) : '',
      };
    })
    .filter(Boolean);

  return {
    titulo: itens.length > 0 ? `Plano: ${(itens[0] as any).procedimento}` : 'Plano de Tratamento',
    itens: itens.length > 0 ? itens : [{ procedimento: bruto.slice(0, 80), denteOuRegiao: '', quantidade: '1', valorUnitario: '' }],
    desconto,
  };
}

export interface DadosAgendamentoPacienteParse {
  dataIso: string;
  temDataExplicita: boolean;
  hora: string;
  temHoraExplicita: boolean;
  periodo: 'manha' | 'tarde' | 'noite' | null;
  procedimento: string;
  profissionalId: string;
  profissionalNome: string;
  duracaoMin: number;
  valor: number;
  nomeInformado: string;
  querAgendar: boolean;
}

function resolverProximaDataPorDiaSemana(t: string, hojeIso: string): string | null {
  const dias: Array<{ regex: RegExp; dow: number }> = [
    { regex: /\bdomingo\b/, dow: 0 },
    { regex: /\bsegunda(?:-feira)?\b/, dow: 1 },
    { regex: /\bterc[aã](?:-feira)?\b/, dow: 2 },
    { regex: /\bquarta(?:-feira)?\b/, dow: 3 },
    { regex: /\bquinta(?:-feira)?\b/, dow: 4 },
    { regex: /\bsexta(?:-feira)?\b/, dow: 5 },
    { regex: /\bsabado\b/, dow: 6 },
  ];
  const base = new Date(`${hojeIso}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) return null;
  const hojeDow = base.getUTCDay();
  for (const d of dias) {
    if (d.regex.test(t)) {
      let diff = (d.dow - hojeDow + 7) % 7;
      if (diff === 0) diff = 7;
      const dt = new Date(base);
      dt.setUTCDate(dt.getUTCDate() + diff);
      return dt.toISOString().slice(0, 10);
    }
  }
  return null;
}

export function interpretarDadosAgendamentoPacienteTexto(params: {
  texto: string;
  historicoTextos?: string[];
  profissionais?: Array<{
    id: string;
    nome: string;
    especialidade?: string;
    duracaoPadraoMin?: number;
    valorPadrao?: number;
  }>;
  hojeIso?: string;
}): DadosAgendamentoPacienteParse {
  const hoje = params.hojeIso || new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const textoAtual = String(params.texto || '').trim();
  const textosCombinados = [textoAtual, ...(params.historicoTextos || [])].filter(Boolean);

  const extrairDeTexto = (bruto: string) => {
    const semTelEData = bruto
      .replace(/(?:\+?55\s*)?\(?\d{2}\)?\s*9?\s*\d{4}[-.\s]?\d{4}/g, ' ')
      .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ');
    const t = normalizarTextoClinica(bruto);
    const tSemData = normalizarTextoClinica(semTelEData);

    // Data explícita
    let dataIso = '';
    if (/\bdepois\s+de\s+amanha\b/.test(t)) {
      const dt = new Date(`${hoje}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + 2);
      dataIso = dt.toISOString().slice(0, 10);
    } else if (/\bamanha\b/.test(t)) {
      const dt = new Date(`${hoje}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + 1);
      dataIso = dt.toISOString().slice(0, 10);
    } else if (/\bhoje\b/.test(t)) {
      dataIso = hoje;
    } else {
      const mDiaMes = bruto.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
      if (mDiaMes) {
        const dd = Number(mDiaMes[1]);
        const mm = Number(mDiaMes[2]);
        if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
          const yyyy = mDiaMes[3]
            ? mDiaMes[3].length === 2
              ? `20${mDiaMes[3]}`
              : mDiaMes[3]
            : hoje.slice(0, 4);
          dataIso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        }
      } else {
        const proxDia = resolverProximaDataPorDiaSemana(t, hoje);
        if (proxDia) dataIso = proxDia;
      }
    }

    // Hora explícita ("14:30", "14h", "14h30", "às 15", "9 horas")
    let hora = '';
    const mHora =
      tSemData.match(/\b(?:as\s*)?(\d{1,2})\s*(?::|h)\s*(\d{2})?\b/) ||
      tSemData.match(/\b(?:as|para\s+as|horario(?:\s+das)?)\s+(\d{1,2})(?:\s*horas?)?\b/) ||
      tSemData.match(/\b(\d{1,2})\s+horas?\b/);
    if (mHora) {
      const hh = Number(mHora[1]);
      const mi = mHora[2] ? Number(mHora[2]) : 0;
      if (hh >= 6 && hh <= 22 && mi >= 0 && mi <= 59) {
        hora = `${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
      }
    }

    // Período
    const periodo: 'manha' | 'tarde' | 'noite' | null = /\b(manha|cedo|matutino)\b/.test(t)
      ? 'manha'
      : /\b(tarde|vespertino)\b/.test(t)
        ? 'tarde'
        : /\b(noite|noturno)\b/.test(t)
          ? 'noite'
          : null;

    // Profissional
    let profMatched: NonNullable<typeof params.profissionais>[number] | undefined;
    if (Array.isArray(params.profissionais)) {
      for (const p of params.profissionais) {
        const nomeNorm = normalizarTextoClinica(p.nome);
        const primeiro = nomeNorm.replace(/^(dr\.?|dra\.?)\s+/, '').split(' ').filter(Boolean)[0] || '';
        const especNorm = normalizarTextoClinica(p.especialidade || '');
        if ((primeiro.length >= 3 && new RegExp(`\\b${primeiro}\\b`).test(t)) || (especNorm.length >= 4 && t.includes(especNorm))) {
          profMatched = p;
          break;
        }
      }
    }

    // Procedimento explícito
    let procedimento = '';
    const mProcCom = bruto.match(
      /\b(?:consulta|avaliacao|avaliação|retorno|exame|limpeza|clareamento|canal|ortodontia|dermatologia|cardiologia|fisioterapia|psicologia|nutricao|nutrição|pediatria|ginecologia|checkup|check-up|sessao|sessão|atendimento)\b(?:\s+de\s+[A-Za-zÀ-ÿ]+)?/i
    );
    if (mProcCom) {
      procedimento = mProcCom[0].trim();
    }

    // Nome informado no texto ("meu nome é Ana", "sou o João Silva")
    let nomeInformado = '';
    const mNome = bruto.match(/(?:meu nome e|meu nome é|me chamo|sou o|sou a|aqui e|aqui é)\s+([A-ZÀ-Ÿa-zà-ÿ]+(?:\s+[A-ZÀ-Ÿa-zà-ÿ]+){0,2})/i);
    if (mNome) {
      nomeInformado = mNome[1].trim().slice(0, 60);
    }

    return { dataIso, hora, periodo, profMatched, procedimento, nomeInformado };
  };

  const atual = extrairDeTexto(textoAtual);
  let dataIso = atual.dataIso;
  let hora = atual.hora;
  let periodo = atual.periodo;
  let profMatched = atual.profMatched;
  let procedimento = atual.procedimento;
  let nomeInformado = atual.nomeInformado;

  // Completa com o contexto recente da conversa se o paciente respondeu em etapas
  for (const h of params.historicoTextos || []) {
    const ext = extrairDeTexto(h);
    if (!dataIso && ext.dataIso) dataIso = ext.dataIso;
    if (!hora && ext.hora) hora = ext.hora;
    if (!periodo && ext.periodo) periodo = ext.periodo;
    if (!profMatched && ext.profMatched) profMatched = ext.profMatched;
    if (!procedimento && ext.procedimento) procedimento = ext.procedimento;
    if (!nomeInformado && ext.nomeInformado) nomeInformado = ext.nomeInformado;
  }

  const tFull = normalizarTextoClinica(textosCombinados.join(' '));
  const querAgendar =
    /\b(agendar|marcar|horario|horarios|vaga|vagas|disponivel|disponiveis|consulta|avaliacao|retorno|exame|atendimento)\b/.test(
      tFull
    ) || Boolean(dataIso && hora);

  return {
    dataIso: dataIso || hoje,
    temDataExplicita: Boolean(dataIso),
    hora: hora || '09:00',
    temHoraExplicita: Boolean(hora),
    periodo,
    procedimento: procedimento || (profMatched?.especialidade ? `Consulta — ${profMatched.especialidade}` : 'Consulta'),
    profissionalId: profMatched?.id || '',
    profissionalNome: profMatched?.nome || '',
    duracaoMin: Number(profMatched?.duracaoPadraoMin || 40),
    valor: Number(profMatched?.valorPadrao || 0),
    nomeInformado,
    querAgendar,
  };
}

export interface SlotGradeClinica {
  hora: string;
  status: 'livre' | 'ocupado' | 'almoco';
  consultaId?: string;
  pacienteNome?: string;
  procedimento?: string;
}

export function gerarGradeHorariosDiaClinica(params: {
  dataIso: string;
  horaAlvo?: string;
  duracaoMin?: number;
  ocupados: Array<{
    id?: string;
    dataHoraIso: string;
    duracaoMin?: number;
    profissionalId?: string;
    profissional?: string;
    pacienteNome?: string;
    procedimento?: string;
  }>;
  profissionalId?: string;
  profissionalNome?: string;
  horarioFuncionamento?: string;
  diasAtendimento?: string;
  horarioInicio?: string;
  horarioFim?: string;
  almocoInicio?: string;
  almocoFim?: string;
  datasBloqueadas?: string;
  ignorarConsultaId?: string;
  periodoPreferido?: 'manha' | 'tarde' | 'noite' | null;
}): {
  livre: boolean;
  diaBloqueado: boolean;
  motivoBloqueio?: string;
  horariosSugeridos: string[];
  slots: SlotGradeClinica[];
} {
  const dur = Math.max(15, Math.min(180, Number(params.duracaoMin || 40)));
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map((n) => Number(n) || 0);
    return h * 60 + m;
  };
  const fromMin = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  // Verifica bloqueios explícitos de data e dias da semana do profissional
  const bloqueadas = String(params.datasBloqueadas || '')
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (bloqueadas.includes(params.dataIso)) {
    return {
      livre: false,
      diaBloqueado: true,
      motivoBloqueio: 'Data bloqueada na agenda do profissional.',
      horariosSugeridos: [],
      slots: [],
    };
  }
  if (params.diasAtendimento && params.diasAtendimento.trim()) {
    const allowedDow = new Set(
      params.diasAtendimento
        .split(/[\s,;]+/)
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    );
    const dtCheck = new Date(`${params.dataIso}T12:00:00Z`);
    if (allowedDow.size > 0 && !Number.isNaN(dtCheck.getTime()) && !allowedDow.has(dtCheck.getUTCDay())) {
      return {
        livre: false,
        diaBloqueado: true,
        motivoBloqueio: 'O profissional não atende neste dia da semana.',
        horariosSugeridos: [],
        slots: [],
      };
    }
  }

  // Extrai faixa de abertura/fechamento (prioriza turno do profissional; fallback para horarioFuncionamento da clínica)
  let abreMin = 8 * 60;
  let fechaMin = 18 * 60;
  const mFaixa = String(params.horarioFuncionamento || '').match(/(\d{1,2})(?::(\d{2}))?\s*(?:as|às|a|-)\s*(\d{1,2})(?::(\d{2}))?/i);
  if (mFaixa) {
    const aH = Number(mFaixa[1]);
    const aM = Number(mFaixa[2] || 0);
    const fH = Number(mFaixa[3]);
    const fM = Number(mFaixa[4] || 0);
    if (aH >= 5 && fH <= 23 && fH * 60 + fM > aH * 60 + aM) {
      abreMin = aH * 60 + aM;
      fechaMin = fH * 60 + fM;
    }
  }
  if (params.horarioInicio && /^\d{1,2}:\d{2}$/.test(params.horarioInicio.trim())) {
    abreMin = toMin(params.horarioInicio.trim());
  }
  if (params.horarioFim && /^\d{1,2}:\d{2}$/.test(params.horarioFim.trim())) {
    const fimProf = toMin(params.horarioFim.trim());
    if (fimProf > abreMin) fechaMin = fimProf;
  }

  const temAlmoco =
    params.almocoInicio &&
    params.almocoFim &&
    /^\d{1,2}:\d{2}$/.test(params.almocoInicio.trim()) &&
    /^\d{1,2}:\d{2}$/.test(params.almocoFim.trim()) &&
    toMin(params.almocoFim.trim()) > toMin(params.almocoInicio.trim());
  const almocoIni = temAlmoco ? toMin(params.almocoInicio!.trim()) : -1;
  const almocoFim = temAlmoco ? toMin(params.almocoFim!.trim()) : -1;

  const profNorm = normalizarTextoClinica(params.profissionalNome || '');
  const intervalosOcupados = (params.ocupados || [])
    .filter((o) => {
      if (params.ignorarConsultaId && o.id && String(o.id) === String(params.ignorarConsultaId)) return false;
      if (!String(o.dataHoraIso || '').startsWith(params.dataIso)) return false;
      if (params.profissionalId && o.profissionalId) return o.profissionalId === params.profissionalId;
      if (profNorm && o.profissional) {
        const oProfNorm = normalizarTextoClinica(o.profissional);
        return oProfNorm === profNorm || oProfNorm.includes(profNorm) || profNorm.includes(oProfNorm);
      }
      return true;
    })
    .map((o) => {
      const hhmm = String(o.dataHoraIso || '').slice(11, 16) || '09:00';
      const ini = toMin(hhmm);
      const fim = ini + Math.max(15, Number(o.duracaoMin || 40));
      return { ini, fim, id: o.id, pacienteNome: o.pacienteNome, procedimento: o.procedimento };
    });

  const colideAlmoco = (candMin: number) =>
    temAlmoco && candMin < almocoFim && almocoIni < candMin + dur;

  const achaOcupado = (candMin: number) => {
    const candFim = candMin + dur;
    return intervalosOcupados.find((iv) => candMin < iv.fim && iv.ini < candFim);
  };

  const estaLivre = (candMin: number) => {
    const candFim = candMin + dur;
    if (candMin < abreMin || candFim > fechaMin) return false;
    if (colideAlmoco(candMin)) return false;
    return !achaOcupado(candMin);
  };

  const livre = params.horaAlvo ? estaLivre(toMin(params.horaAlvo)) : false;

  const passo = dur >= 45 ? 60 : dur >= 30 ? 30 : Math.max(15, dur);
  const slots: SlotGradeClinica[] = [];
  for (let m = abreMin; m + dur <= fechaMin; m += passo) {
    const horaStr = fromMin(m);
    if (colideAlmoco(m)) {
      slots.push({ hora: horaStr, status: 'almoco' });
    } else {
      const oc = achaOcupado(m);
      if (oc) {
        slots.push({
          hora: horaStr,
          status: 'ocupado',
          consultaId: oc.id,
          pacienteNome: oc.pacienteNome,
          procedimento: oc.procedimento,
        });
      } else {
        slots.push({ hora: horaStr, status: 'livre' });
      }
    }
  }

  const faixaMin =
    params.periodoPreferido === 'manha'
      ? abreMin
      : params.periodoPreferido === 'tarde'
        ? Math.max(abreMin, 13 * 60)
        : params.periodoPreferido === 'noite'
          ? Math.max(abreMin, 18 * 60)
          : abreMin;
  const faixaMax = params.periodoPreferido === 'manha' ? Math.min(fechaMin, 12 * 60) : fechaMin;

  let livresPeriodo = slots
    .filter((s) => s.status === 'livre' && toMin(s.hora) >= faixaMin && toMin(s.hora) + dur <= faixaMax)
    .map((s) => s.hora);
  if (livresPeriodo.length === 0) {
    livresPeriodo = slots.filter((s) => s.status === 'livre').map((s) => s.hora);
  }

  return {
    livre,
    diaBloqueado: false,
    horariosSugeridos: livresPeriodo.slice(0, 4),
    slots,
  };
}

export function verificarDisponibilidadeESugerirHorarios(
  params: Parameters<typeof gerarGradeHorariosDiaClinica>[0]
): { livre: boolean; diaBloqueado: boolean; motivoBloqueio?: string; horariosSugeridos: string[] } {
  const grade = gerarGradeHorariosDiaClinica(params);
  return {
    livre: grade.livre,
    diaBloqueado: grade.diaBloqueado,
    motivoBloqueio: grade.motivoBloqueio,
    horariosSugeridos: grade.horariosSugeridos,
  };
}
