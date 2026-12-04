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
  if (!t) return null;

  if (/^(sim|confirmo|confirmado|confirmar|ok|blz|certo|vou sim|estou confirmando|ta confirmado|1)[.!]*$/.test(t)) {
    return 'confirmar';
  }
  if (/\b(remarcar|reagendar|trocar\s+horario|mudar\s+data|nao\s+vou\s+poder|nao\s+consigo)\b/.test(t)) {
    return 'remarcar';
  }
  if (/^(nao|cancelar|desmarcar)[.!]*$/.test(t) || /\b(quero\s+cancelar|desmarcar\s+(?:minha\s+)?consulta)\b/.test(t)) {
    return 'cancelar';
  }
  if (/\b(minha\s+consulta|meu\s+horario|que\s+horas\s+e|quando\s+e\s+(?:a\s+)?minha\s+consulta|meus\s+agendamentos?)\b/.test(t)) {
    return 'minha_consulta';
  }
  if (/\b(quero\s+agendar|gostaria\s+de\s+marcar|tem\s+horario|marcar\s+(?:uma\s+)?consulta|agendar\s+(?:uma\s+)?consulta|agendar\s+avaliacao)\b/.test(t)) {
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
