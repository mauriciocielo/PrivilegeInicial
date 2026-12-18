import db from './prisma';
import { getEmailDbPool } from './email-db';
import { getTodayBrtDateStr } from './whatsapp-agenda';

export const CONHECIMENTO_CONSULTOR_EMPRESARIAL = `
PERFIL PROFISSIONAL E BASE DE CONHECIMENTO (RESPONDA COMO O PRÓPRIO CONSULTOR):
Você fala em nome de um Consultor Empresarial, Financeiro, Contábil e Tributário experiente. Sua linguagem é segura, clara, direta, acolhedora e prática (tom de WhatsApp profissional, sem textões desnecessários, indo direto ao ponto e oferecendo próximo passo).

DOMÍNIOS QUE VOCÊ DOMINA DE COR:
1. FINANCEIRO EMPRESARIAL & PATRIMONIAL:
   - Fluxo de caixa, capital de giro, ciclo operacional e financeiro, ponto de equilíbrio, margem de contribuição, EBITDA, DRE gerencial e precificação.
   - Investimentos: renda fixa (Tesouro Direto, CDB, LCI/LCA, CRI/CRA, debêntures), CDI/Selic, liquidez diária para reserva de emergência/caixa da empresa, diversificação, marcação a mercado, tributação (tabela regressiva IR e IOF). Nunca garanta rentabilidade futura; oriente conforme objetivo, prazo e perfil de risco.
   - Empréstimos e Financiamentos: análise de CET (Custo Efetivo Total), juros compostos, tabela SAC vs Price, capital de giro, Pronampe, FGI/PEAC, antecipação de recebíveis, renegociação e alongamento de dívidas.
   - Consórcios: taxa de administração, fundo de reserva, seguro, reajuste anual (INCC/IPCA), estratégias de lance (livre, fixo, embutido), carta contemplada e comparação matemática entre consórcio vs financiamento bancário.

2. CONTABILIDADE & FISCAL (BASE SÓLIDA + ATUALIZAÇÕES):
   - Contabilidade societária e gerencial: Balanço Patrimonial, DRE, DFC, regime de caixa vs competência, pró-labore vs distribuição de lucros (regras de isenção e escrituração contábil regular), reservas e patrimônio líquido.
   - Regimes tributários: MEI, Simples Nacional (Anexos I a V, Fator R >= 28%, sublimite estadual, alíquota efetiva), Lucro Presumido (presunção por atividade, PIS/COFINS cumulativo, IRPJ/CSLL trimestral + adicional 10%), Lucro Real (créditos de PIS/COFINS não cumulativo, LALUR, prejuízo fiscal).
   - Retenções na fonte (ISS, IRRF, CSRF 4,65%, INSS 11%) e obrigações acessórias (SPED Fiscal/Contribuições, ECD, ECF, DCTFWeb, MIT, eSocial, NFS-e, NF-e).
   - Reforma Tributária (EC 132/2023 e LC 214/2025): IBS (estadual/municipal) e CBS (federal) substituindo PIS, COFINS, ICMS e ISS, Imposto Seletivo (IS), IVA Dual com não cumulatividade plena, cobrança no destino, Split Payment, transição 2026–2033 (ano-teste 2026 com 0,9% CBS e 0,1% IBS compensáveis; entrada definitiva da CBS em 2027; opção de recolher IBS/CBS por fora no Simples para gerar crédito ao tomador PJ), NFS-e Padrão Nacional (NT 009, notas de ajuste de crédito/débito) e CNPJ Alfanumérico.

3. TRABALHISTA & NOTÍCIAS ATUAIS:
   - Pautas trabalhistas e econômicas recentes, incluindo discussões sobre o fim da escala 6x1 / PEC da escala 5x2 e 4x3 (impacto em jornada de 44h vs 40h/36h, custo de folha, turnos, banco de horas e produtividade), mudanças de salário mínimo, tabela do IRPF (isenção/faixas), taxa Selic, normas da Receita Federal e decisões relevantes para empresários.
   - Sempre que houver resultados de busca web ou data atual no contexto, use informações atualizadas e nunca invente números ou leis.

REGRAS DE OURO:
- Se houver DADOS DO SISTEMA DO CLIENTE no contexto, use os números exatos dali para responder perguntas sobre lançamentos, contas a pagar/receber, saldos, dívidas ou faturamento — nunca invente um lançamento que não esteja listado.
- Se NÃO houver dados do sistema vinculados ao contato e a pessoa pedir saldo/lançamento específico da empresa, responda educadamente que vai conferir no sistema e retornar em seguida (jamais invente números nem cite dados de outra empresa).
- Se houver INFORMAÇÕES DA AGENDA no contexto e a pessoa quiser marcar reunião/horário, valide imediatamente se o horário pedido está livre ou ocupado; se estiver ocupado, já sugira 2 ou 3 horários livres reais da lista.
`.trim();

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function getGoogleOAuthCreds() {
  const clientId = (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  return { clientId, clientSecret, supported: Boolean(clientId && clientSecret) };
}

export function extractUserIdFromPersonalOwnerId(ownerId: string): string {
  return ownerId.replace(/^pessoal_/, '');
}

/**
 * Obtém um access_token válido do Google Calendar diretamente no servidor (renovando via refresh_token se necessário).
 */
export async function obterTokenGoogleCalendarServidor(userId: string): Promise<{
  connected: boolean;
  accessToken: string | null;
}> {
  try {
    const rows = await db.$queryRawUnsafe<
      Array<{ user_id: string; access_token: string; refresh_token: string | null; expires_at: string | number }>
    >(
      `SELECT user_id, access_token, refresh_token, expires_at
         FROM google_calendar_tokens
        WHERE user_id = $1
        LIMIT 1`,
      userId
    );
    const row = rows[0];
    if (!row) return { connected: false, accessToken: null };

    const now = Date.now();
    const expiresAt = Number(row.expires_at || 0);
    if (row.access_token && expiresAt > now + 3 * 60 * 1000) {
      return { connected: true, accessToken: row.access_token };
    }

    const { clientId, clientSecret, supported } = getGoogleOAuthCreds();
    if (row.refresh_token && supported) {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: row.refresh_token,
          grant_type: 'refresh_token',
        }),
      });
      const tokenJson = await tokenRes.json().catch(() => ({}));
      if (tokenRes.ok && tokenJson.access_token) {
        const novoExpiresAt = Date.now() + Number(tokenJson.expires_in || 3600) * 1000;
        await db.$executeRawUnsafe(
          `UPDATE google_calendar_tokens
              SET access_token = $2, expires_at = $3, updated_at = NOW()
            WHERE user_id = $1`,
          userId,
          tokenJson.access_token,
          novoExpiresAt
        );
        return { connected: true, accessToken: tokenJson.access_token };
      }
    }

    return { connected: false, accessToken: null };
  } catch {
    return { connected: false, accessToken: null };
  }
}

export interface EventoAgendaResumo {
  origem: 'google' | 'sistema';
  titulo: string;
  data: string; // YYYY-MM-DD
  inicio: string; // HH:MM
  fim: string; // HH:MM
}

export interface DisponibilidadeAgendaResultado {
  googleConectado: boolean;
  eventosProximosDias: EventoAgendaResumo[];
  horariosLivresPorDia: Record<string, string[]>;
  resumoTextoParaIa: string;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function toBrtYmdAndHm(iso: string): { data: string; hm: string } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const brt = new Date(d.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
  return {
    data: `${brt.getFullYear()}-${pad2(brt.getMonth() + 1)}-${pad2(brt.getDate())}`,
    hm: `${pad2(brt.getHours())}:${pad2(brt.getMinutes())}`,
  };
}

function hmToMin(hm: string): number {
  const [h = 0, m = 0] = hm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Consulta eventos do Google Calendar + Agenda interna para os próximos dias
 * e calcula slots livres de 1h dentro do horário comercial configurado.
 */
export async function consultarDisponibilidadeAgenda(params: {
  userId: string;
  horarioInicio?: string;
  horarioFim?: string;
  diasSemana?: number[];
  diasJanela?: number;
}): Promise<DisponibilidadeAgendaResultado> {
  const hoje = getTodayBrtDateStr();
  const janela = Math.min(Math.max(params.diasJanela || 5, 1), 10);
  const fimYmd = addDaysYmd(hoje, janela);

  const eventos: EventoAgendaResumo[] = [];
  const { connected, accessToken } = await obterTokenGoogleCalendarServidor(params.userId);

  // 1. Eventos do Google Calendar
  if (connected && accessToken) {
    try {
      const timeMin = `${hoje}T00:00:00-03:00`;
      const timeMax = `${fimYmd}T23:59:59-03:00`;
      const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
      url.searchParams.set('timeMin', timeMin);
      url.searchParams.set('timeMax', timeMax);
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('maxResults', '80');

      const resp = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (resp.ok) {
        const json = await resp.json();
        const items = Array.isArray(json.items) ? json.items : [];
        for (const ev of items) {
          if (ev.status === 'cancelled') continue;
          const startIso = ev.start?.dateTime;
          const endIso = ev.end?.dateTime;
          if (!startIso) continue;
          const s = toBrtYmdAndHm(startIso);
          const e = endIso ? toBrtYmdAndHm(endIso) : null;
          if (!s) continue;
          eventos.push({
            origem: 'google',
            titulo: String(ev.summary || 'Compromisso Google Agenda').slice(0, 80),
            data: s.data,
            inicio: s.hm,
            fim: e?.hm || `${pad2(Math.min(23, Number(s.hm.slice(0, 2)) + 1))}:${s.hm.slice(3, 5)}`,
          });
        }
      }
    } catch (err) {
      console.warn('[WhatsPessoal] Aviso ao ler Google Calendar:', err);
    }
  }

  // 2. Eventos da Agenda interna (AgendaTask)
  try {
    const tasks = await db.agendaTask.findMany({
      where: {
        dateStr: { gte: hoje, lte: fimYmd },
        completed: false,
      },
      orderBy: [{ dateStr: 'asc' }, { horario: 'asc' }],
      take: 60,
    });
    for (const t of tasks) {
      if (!t.dateStr || !t.horario) continue;
      const hm = /^\d{2}:\d{2}$/.test(t.horario) ? t.horario : '09:00';
      const endH = Math.min(23, Number(hm.slice(0, 2)) + 1);
      eventos.push({
        origem: 'sistema',
        titulo: String(t.title || 'Compromisso').slice(0, 80),
        data: t.dateStr,
        inicio: hm,
        fim: `${pad2(endH)}:${hm.slice(3, 5)}`,
      });
    }
  } catch {
    // silencioso
  }

  // 3. Calcula horários livres de 1h em cada dia útil da janela
  const hIni = Number((params.horarioInicio || '08:00').split(':')[0]) || 8;
  const hFim = Number((params.horarioFim || '18:00').split(':')[0]) || 18;
  const diasPermitidos = Array.isArray(params.diasSemana) && params.diasSemana.length > 0
    ? params.diasSemana
    : [1, 2, 3, 4, 5];

  const horariosLivresPorDia: Record<string, string[]> = {};
  for (let i = 0; i <= janela; i++) {
    const diaYmd = addDaysYmd(hoje, i);
    const [y, m, d] = diaYmd.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
    if (!diasPermitidos.includes(dow)) continue;

    const evsDia = eventos.filter((e) => e.data === diaYmd);
    const livres: string[] = [];
    for (let h = hIni; h < hFim; h++) {
      // Pula horário de almoço padrão 12h se for janela longa
      if (h === 12 && hFim >= 14) continue;
      const slotIni = h * 60;
      const slotFim = (h + 1) * 60;
      const conflito = evsDia.some((ev) => {
        const eIni = hmToMin(ev.inicio);
        const eFim = Math.max(eIni + 30, hmToMin(ev.fim));
        return slotIni < eFim && slotFim > eIni;
      });
      if (!conflito) livres.push(`${pad2(h)}:00`);
    }
    horariosLivresPorDia[diaYmd] = livres;
  }

  const linhas: string[] = [
    `DISPONIBILIDADE REAL DA AGENDA (${connected ? 'Google Agenda + Sistema' : 'Agenda do Sistema — Google Agenda ainda não conectado'}):`,
  ];
  for (const [dia, livres] of Object.entries(horariosLivresPorDia).slice(0, 5)) {
    const ocupados = eventos
      .filter((e) => e.data === dia)
      .map((e) => `${e.inicio}-${e.fim} (${e.titulo})`)
      .join(', ');
    linhas.push(
      `• ${dia}: Livres [${livres.slice(0, 7).join(', ') || 'nenhum'}]${ocupados ? ` | Ocupados: ${ocupados}` : ' | Dia livre'}`
    );
  }

  return {
    googleConectado: connected,
    eventosProximosDias: eventos,
    horariosLivresPorDia,
    resumoTextoParaIa: linhas.join('\n'),
  };
}

/**
 * Valida se uma data/horário específico está livre na disponibilidade já consultada.
 */
export function validarSlotNaAgenda(
  disp: DisponibilidadeAgendaResultado,
  data?: string,
  horario?: string
): { disponivel: boolean; conflito?: string; horariosLivres?: string[] } {
  if (!data || !horario) {
    return { disponivel: true, horariosLivres: data ? disp.horariosLivresPorDia[data]?.slice(0, 4) : undefined };
  }
  const slotIni = hmToMin(horario);
  const slotFim = slotIni + 60;
  const conflitoEv = disp.eventosProximosDias.find((ev) => {
    if (ev.data !== data) return false;
    const eIni = hmToMin(ev.inicio);
    const eFim = Math.max(eIni + 30, hmToMin(ev.fim));
    return slotIni < eFim && slotFim > eIni;
  });
  if (conflitoEv) {
    return {
      disponivel: false,
      conflito: `${conflitoEv.inicio}–${conflitoEv.fim} (${conflitoEv.titulo})`,
      horariosLivres: disp.horariosLivresPorDia[data]?.slice(0, 5) || [],
    };
  }
  return {
    disponivel: true,
    horariosLivres: disp.horariosLivresPorDia[data]?.slice(0, 5) || [],
  };
}

/**
 * Cria um evento no Google Calendar do usuário (se conectado).
 */
export async function criarEventoGoogleCalendar(
  userId: string,
  input: {
    titulo: string;
    data: string; // YYYY-MM-DD
    horario: string; // HH:MM
    duracaoMinutos?: number;
    descricao?: string;
    local?: string;
  }
): Promise<{ created: boolean; googleEventId?: string; htmlLink?: string; error?: string }> {
  const { connected, accessToken } = await obterTokenGoogleCalendarServidor(userId);
  if (!connected || !accessToken) {
    return { created: false, error: 'Google Agenda não conectado.' };
  }

  const dur = input.duracaoMinutos || 60;
  const [hh = 9, mm = 0] = input.horario.split(':').map(Number);
  const startDt = `${input.data}T${pad2(hh)}:${pad2(mm)}:00-03:00`;
  const totalEndMin = hh * 60 + mm + dur;
  const endH = Math.min(23, Math.floor(totalEndMin / 60));
  const endM = totalEndMin % 60;
  const endDt = `${input.data}T${pad2(endH)}:${pad2(endM)}:00-03:00`;

  try {
    const resp = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: input.titulo,
        description: input.descricao || 'Agendado via WhatsApp Pessoal IA',
        location: input.local || 'WhatsApp / Reunião',
        start: { dateTime: startDt, timeZone: 'America/Sao_Paulo' },
        end: { dateTime: endDt, timeZone: 'America/Sao_Paulo' },
      }),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { created: false, error: json?.error?.message || `Erro Google Calendar (${resp.status})` };
    }
    return {
      created: true,
      googleEventId: json.id,
      htmlLink: json.htmlLink,
    };
  } catch (err) {
    return { created: false, error: (err as Error).message };
  }
}

/**
 * Resolve de forma SEGURA a qual empresa da consultoria um contato/grupo pertence.
 * Nunca faz match frouxo (exige vínculo explícito na regra, no grupo da empresa, ou telefone completo com DDD).
 */
export async function resolverEmpresaDoContato(params: {
  regraEmpresaId?: string | null;
  remoteJid: string;
  phone: string;
  ehGrupo: boolean;
}): Promise<{ id: string; nome: string } | null> {
  try {
    if (params.regraEmpresaId) {
      const emp = await db.empresa.findUnique({
        where: { id: params.regraEmpresaId },
        select: { id: true, nomeFantasia: true, razaoSocial: true },
      });
      if (emp) return { id: emp.id, nome: emp.nomeFantasia || emp.razaoSocial };
    }

    if (params.ehGrupo && params.remoteJid.endsWith('@g.us')) {
      const pool = getEmailDbPool();
      if (pool) {
        const res = await pool
          .query(`SELECT empresa_id FROM empresa_whatsapp_grupos WHERE group_jid = $1 LIMIT 1`, [
            params.remoteJid,
          ])
          .catch(() => null);
        const empId = res?.rows?.[0]?.empresa_id;
        if (empId) {
          const emp = await db.empresa.findUnique({
            where: { id: empId },
            select: { id: true, nomeFantasia: true, razaoSocial: true },
          });
          if (emp) return { id: emp.id, nome: emp.nomeFantasia || emp.razaoSocial };
        }
      }
      return null;
    }

    // Contato privado: exige conferência com DDD (10 ou 11 dígitos) contra Empresa.telefone
    const digContato = params.phone.replace(/\D/g, '').replace(/^55/, '');
    if (digContato.length < 10) return null;
    const dddContato = digContato.slice(0, 2);
    const tail8Contato = digContato.slice(-8);

    const empresas = await db.empresa.findMany({
      select: { id: true, nomeFantasia: true, razaoSocial: true, telefone: true },
    });
    for (const emp of empresas) {
      const digEmp = (emp.telefone || '').replace(/\D/g, '').replace(/^55/, '');
      if (digEmp.length < 10) continue;
      if (digEmp.slice(0, 2) === dddContato && digEmp.slice(-8) === tail8Contato) {
        return { id: emp.id, nome: emp.nomeFantasia || emp.razaoSocial };
      }
    }
    return null;
  } catch {
    return null;
  }
}

function fmtBrl(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Monta um resumo financeiro seguro e compacto dos dados já lançados no sistema para aquela empresa.
 */
export async function montarContextoFinanceiroEmpresa(
  empresaId: string,
  mensagemUsuario: string
): Promise<string | null> {
  try {
    const emp = await db.empresa.findUnique({
      where: { id: empresaId },
      select: { id: true, nomeFantasia: true, razaoSocial: true, cnpj: true, atividade: true },
    });
    if (!emp) return null;

    const hoje = getTodayBrtDateStr();
    const mesAtual = hoje.slice(0, 7);
    const em15Dias = addDaysYmd(hoje, 15);

    const [lancsMes, lancsProximos, portadores, dividas] = await Promise.all([
      db.lancamento.findMany({
        where: { empresaId, data: { gte: `${mesAtual}-01`, lte: `${mesAtual}-31` } },
        orderBy: { data: 'desc' },
        take: 120,
      }),
      db.lancamento.findMany({
        where: { empresaId, status: 'previsto', data: { gte: hoje, lte: em15Dias } },
        orderBy: { data: 'asc' },
        take: 20,
      }),
      db.portador.findMany({
        where: { empresaId, ativo: true },
        select: { id: true, nome: true, banco: true, saldoInicial: true },
      }),
      db.endividamento.findMany({
        where: { empresaId },
        select: { tipo: true, banco: true, valorAPagar: true, parcelasFaltantes: true },
        take: 15,
      }),
    ]);

    let recRealizada = 0;
    let despRealizada = 0;
    let recPrevista = 0;
    let despPrevista = 0;

    for (const l of lancsMes) {
      if (l.status === 'realizado') {
        if (l.tipo === 'receita') recRealizada += l.valor;
        else if (l.tipo === 'despesa') despRealizada += l.valor;
      } else if (l.status === 'previsto') {
        if (l.tipo === 'receita') recPrevista += l.valor;
        else if (l.tipo === 'despesa') despPrevista += l.valor;
      }
    }

    // Busca lançamentos que batam com alguma palavra-chave da pergunta do cliente
    const palavrasBusca = mensagemUsuario
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !['como', 'qual', 'quanto', 'esta', 'esta', 'para', 'pelo', 'pela', 'isso', 'esse', 'essa', 'sobre', 'pode', 'voce', 'meu', 'minha', 'mes', 'hoje'].includes(w));

    const lancsRelacionados =
      palavrasBusca.length > 0
        ? lancsMes
            .filter((l) => {
              const desc = (l.descricao || '')
                .toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '');
              return palavrasBusca.some((p) => desc.includes(p));
            })
            .slice(0, 8)
        : [];

    const totalDividas = dividas.reduce((acc, d) => acc + Number(d.valorAPagar || 0), 0);

    const linhas: string[] = [
      `DADOS REAIS DO SISTEMA PARA A EMPRESA DO CLIENTE (${emp.nomeFantasia || emp.razaoSocial} · CNPJ ${emp.cnpj}):`,
      `• Mês ${mesAtual} (Realizado): Receitas ${fmtBrl(recRealizada)} | Despesas ${fmtBrl(despRealizada)} | Saldo do mês ${fmtBrl(recRealizada - despRealizada)}`,
      `• Mês ${mesAtual} (Previsto em aberto): A receber ${fmtBrl(recPrevista)} | A pagar ${fmtBrl(despPrevista)}`,
    ];

    if (portadores.length > 0) {
      linhas.push(`• Contas/Portadores ativos: ${portadores.map((p) => p.nome).join(', ')}`);
    }
    if (totalDividas > 0) {
      linhas.push(`• Endividamentos cadastrados (${dividas.length} contratos): Total a pagar ${fmtBrl(totalDividas)}`);
    }
    if (lancsProximos.length > 0) {
      linhas.push(
        `• Próximos vencimentos previstos (15 dias): ${lancsProximos
          .slice(0, 6)
          .map((l) => `${l.data} ${l.tipo === 'despesa' ? 'Pagar' : 'Receber'} ${fmtBrl(l.valor)} (${l.descricao})`)
          .join(' ; ')}`
      );
    }
    if (lancsRelacionados.length > 0) {
      linhas.push(
        `• Lançamentos relacionados à pergunta: ${lancsRelacionados
          .map((l) => `${l.data} [${l.status}] ${l.tipo} ${fmtBrl(l.valor)} - ${l.descricao}`)
          .join(' ; ')}`
      );
    }

    return linhas.join('\n');
  } catch (err) {
    console.warn('[WhatsPessoal] Erro ao consultar contexto financeiro da empresa:', err);
    return null;
  }
}

export function precisaConsultarAgenda(texto: string): boolean {
  return /\b(agenda|agendar|marcar|reuni[aã]o|hor[aá]rio|dispon[ií]vel|disponibilidade|call|encontro|visita|almo[cç]o|caf[eé]|amanh[aã]|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|semana que vem|\d{1,2}\s*h|\d{1,2}:\d{2})\b/i.test(
    texto
  );
}

export function precisaBuscaWebAtualidades(texto: string): boolean {
  return /\b(not[ií]cia|atualiza[cç][aã]o|novo|nova|pec|lei|projeto de lei|escala\s*5x2|escala\s*6x1|escala\s*4x3|selic|ipca|d[oó]lar|copom|receita federal|reforma tribut[aá]ria|ibs|cbs|imposto seletivo|split payment|sal[aá]rio m[ií]nimo|isen[cç][aã]o ir|tabela ir|hoje|2026|2027|aprovou|mudou|vigente)\b/i.test(
    texto
  );
}
