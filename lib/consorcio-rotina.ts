import { normalizarTextoConsorcio, somenteDigitos, type StatusCotaConsorcio } from './consorcio-utils';

export interface IntencaoAgendamentoZoe {
  querAgendar: boolean;
  dataIso: string; // YYYY-MM-DD (vazio se não informou data)
  hora: string; // HH:mm (vazio se não informou hora)
  dataHoraIso: string; // YYYY-MM-DDTHH:mm quando ambos presentes
}

const DIAS_SEMANA_MAP: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sabado: 6,
};

/**
 * Detecta se a mensagem do lead no WhatsApp pede para agendar uma conversa/reunião
 * e extrai data + horário (hoje, amanhã, dia da semana, DD/MM, HH:mm / 15h).
 */
export function extrairIntencaoAgendamentoZoe(
  texto: string,
  agoraBrasilia?: Date
): IntencaoAgendamentoZoe {
  const t = normalizarTextoConsorcio(texto);
  const tHora = String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const gatilhoAgenda =
    /\b(agendar|marcar|agenda|reuniao|conversa|meet|videochamada|chamada|horario|disponivel|vamos conversar|pode ser|queria falar)\b/.test(
      t
    );
  const temHoraExplicita = /\b(?:as\s*)?([01]?\d|2[0-3])\s*(?:h|:)\s*([0-5]\d)?\b/.test(tHora);

  if (!gatilhoAgenda && !temHoraExplicita) {
    return { querAgendar: false, dataIso: '', hora: '', dataHoraIso: '' };
  }
  if (!gatilhoAgenda && temHoraExplicita && !/\b(hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|\d{1,2}\/\d{1,2})\b/.test(tHora)) {
    return { querAgendar: false, dataIso: '', hora: '', dataHoraIso: '' };
  }

  const base = agoraBrasilia || new Date(Date.now() - 3 * 60 * 60 * 1000);
  const anoAtual = base.getUTCFullYear();
  const mesAtual = base.getUTCMonth();
  const diaAtual = base.getUTCDate();
  const dowAtual = base.getUTCDay();

  let dataIso = '';

  // 1) DD/MM ou DD/MM/YYYY
  const mDataBr = texto.match(/\b([0-3]?\d)\/([0-1]?\d)(?:\/(20\d{2}))?\b/);
  if (mDataBr) {
    const dd = Math.trunc(Number(mDataBr[1]));
    const mm = Math.trunc(Number(mDataBr[2]));
    const yyyy = mDataBr[3] ? Math.trunc(Number(mDataBr[3])) : anoAtual;
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
      dataIso = `${yyyy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    }
  } else if (/\bamanha\b/.test(t)) {
    const dt = new Date(Date.UTC(anoAtual, mesAtual, diaAtual + 1, 12, 0, 0));
    dataIso = dt.toISOString().slice(0, 10);
  } else if (/\bhoje\b/.test(t)) {
    const dt = new Date(Date.UTC(anoAtual, mesAtual, diaAtual, 12, 0, 0));
    dataIso = dt.toISOString().slice(0, 10);
  } else {
    for (const [nomeDia, alvoDow] of Object.entries(DIAS_SEMANA_MAP)) {
      if (new RegExp(`\\b${nomeDia}\\b`).test(t)) {
        let delta = (alvoDow - dowAtual + 7) % 7;
        if (delta === 0) delta = 7;
        const dt = new Date(Date.UTC(anoAtual, mesAtual, diaAtual + delta, 12, 0, 0));
        dataIso = dt.toISOString().slice(0, 10);
        break;
      }
    }
  }

  // Extrai horário: "15:30", "15h30", "15h", "as 14"
  let hora = '';
  const mHora =
    tHora.match(/\b(?:as\s+)?([01]?\d|2[0-3])\s*[:h]\s*([0-5]\d)\b/) ||
    tHora.match(/\b(?:as\s+)?([01]?\d|2[0-3])\s*h\b/) ||
    tHora.match(/\bas\s+([01]?\d|2[0-3])\b/);
  if (mHora) {
    const hh = Math.trunc(Number(mHora[1]));
    const mm = mHora[2] ? Math.trunc(Number(mHora[2])) : 0;
    if (hh >= 7 && hh <= 21) {
      hora = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }

  const dataHoraIso = dataIso && hora ? `${dataIso}T${hora}` : '';
  return {
    querAgendar: true,
    dataIso,
    hora,
    dataHoraIso,
  };
}

/**
 * Sugere horários livres (09:00, 10:30, 14:00, 15:30, 17:00) para uma data, evitando horários ocupados.
 */
export function sugerirHorariosLivresZoe(
  dataIso: string,
  ocupadosIso: string[],
  maxSugestoes = 3
): string[] {
  const gradePadrao = ['09:00', '10:30', '14:00', '15:30', '17:00'];
  const ocupadosSet = new Set(
    ocupadosIso
      .filter((x) => x.startsWith(dataIso))
      .map((x) => x.slice(11, 16))
  );
  return gradePadrao.filter((h) => !ocupadosSet.has(h)).slice(0, maxSugestoes);
}

function extrairDddEUltimos8(telefone: string): { ddd: string; ult8: string } | null {
  let d = somenteDigitos(telefone);
  if (d.startsWith('55') && d.length >= 12) {
    d = d.slice(2);
  }
  if (d.length < 10) return null;
  return {
    ddd: d.slice(0, 2),
    ult8: d.slice(-8),
  };
}

/**
 * Verifica com segurança (DDD + 8 últimos dígitos) se o remetente do WhatsApp
 * é o próprio assessor/consultor ou alguém autorizado na equipe.
 */
export function ehTelefoneAssessorOuEquipe(
  telefoneRemetente: string,
  telefoneAssessor: string,
  telefonesEquipe: string
): boolean {
  const rem = extrairDddEUltimos8(telefoneRemetente);
  if (!rem) return false;
  const lista = [telefoneAssessor, ...(telefonesEquipe || '').split(/[,;\n]+/)]
    .map((s) => s.trim())
    .filter(Boolean);
  return lista.some((tel) => {
    const alvo = extrairDddEUltimos8(tel);
    return Boolean(alvo && alvo.ddd === rem.ddd && alvo.ult8 === rem.ult8);
  });
}

export type TipoComandoConsultorZoe =
  | 'cadastrar_cliente_cota'
  | 'atualizar_status_cota'
  | 'agendar_reuniao'
  | 'resumo_carteira'
  | 'ajuda'
  | 'nenhum';

export interface ComandoConsultorZoe {
  tipo: TipoComandoConsultorZoe;
  grupo?: string;
  cota?: string;
  novoStatus?: StatusCotaConsorcio;
  leadNome?: string;
  leadTelefone?: string;
  agendamento?: IntencaoAgendamentoZoe;
}

/**
 * Classifica comandos em linguagem natural (texto ou áudio transcrito) enviados pelo
 * próprio consultor/assessor no WhatsApp para a Zoe preencher o sistema automaticamente.
 */
export function classificarComandoConsultorZoe(
  texto: string,
  agoraBrasilia?: Date
): ComandoConsultorZoe {
  const t = normalizarTextoConsorcio(texto);
  if (!t || t.length < 3) return { tipo: 'nenhum' };

  // 1) Atualizar status de cota ("cota 088 grupo 1045 foi contemplada", "marca cota 88 como atrasada")
  const temCotaNum = t.match(/\bcota\s*([a-z0-9]+)/);
  let novoStatus: StatusCotaConsorcio | undefined;
  // "não foi contemplada" / "não contemplou" volta para ativa (o lance não saiu)
  if (/\b(nao|n)\s+(foi\s+|saiu\s+)?(contemplad[ao]|contemplou)\b/.test(t)) novoStatus = 'ativa';
  else if (/\b(contemplad[ao]|contemplou)\b/.test(t)) novoStatus = 'contemplada';
  else if (/\b(lance ofertado|ofertou lance|deu lance|lancar|lance)\b/.test(t) && /\b(marca|marcar|atualiza|atualizar|coloca|colocar|muda|mudar|ofertou|deu)\b/.test(t))
    novoStatus = 'lance_ofertado';
  else if (/\b(atrasad[ao]|em atraso|inadimplente)\b/.test(t)) novoStatus = 'atrasada';
  else if (/\b(quitad[ao]|quitou)\b/.test(t)) novoStatus = 'quitada';
  else if (/\b(cancelad[ao]|cancelou)\b/.test(t)) novoStatus = 'cancelada';

  if (temCotaNum && novoStatus && !/\b(cadastra|cadastrar|novo cliente|nova cota|adiciona|adicionar|fechou|vendi)\b/.test(t)) {
    const mGrupo = t.match(/\bgrupo\s*([a-z0-9]+)/);
    return {
      tipo: 'atualizar_status_cota',
      grupo: mGrupo ? mGrupo[1] : '',
      cota: temCotaNum[1],
      novoStatus,
    };
  }

  // 2) Cadastrar cliente e/ou cota(s) ("cadastra cliente João...", "adiciona cota pro João...", "vendi cota...")
  if (
    /\b(cadastra|cadastrar|novo cliente|nova cota|adiciona|adicionar|incluir|registra|registrar|lanca|lancar|fechou cota|vendi cota|venda nova|fechou consorcio)\b/.test(
      t
    )
  ) {
    return { tipo: 'cadastrar_cliente_cota' };
  }

  // 3) Agendar reunião Meet com lead ("agenda meet com Rafael Souza tel 46999112233 amanhã 15h")
  if (
    /\b(agenda|agendar|marca|marcar)\b/.test(t) &&
    /\b(meet|reuniao|conversa|call|videochamada|lead|apresentacao)\b/.test(t)
  ) {
    const agendamento = extrairIntencaoAgendamentoZoe(texto, agoraBrasilia);
    const mTel = texto.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[\s-]?\d{4}/);
    const leadTelefone = mTel ? somenteDigitos(mTel[0]) : '';
    const mLead =
      texto.match(
        /\b(?:com|para|pro|pra)\s+(?:o\s+|a\s+)?([A-ZÀ-Úa-zà-ú][A-ZÀ-Úa-zà-ú\s]{2,45}?)(?=\s+(?:tel|fone|whats|whatsapp|amanha|amanhã|hoje|segunda|terca|terça|quarta|quinta|sexta|sabado|sábado|dia|as|às|sobre|para|\d{1,2}[/:h])|[,.!?]|$)/i
      );
    const leadNome = mLead ? mLead[1].trim() : '';
    return {
      tipo: 'agendar_reuniao',
      leadNome,
      leadTelefone,
      agendamento,
    };
  }

  // 4) Resumo rápido da carteira / agenda / assembleias
  if (
    /\b(resumo|minha carteira|carteira|assembleias|assembleia|agenda de hoje|reunioes de hoje|minha agenda|inadimplentes|atrasadas)\b/.test(
      t
    ) &&
    !/\b(como funciona|explica|o que e)\b/.test(t)
  ) {
    return { tipo: 'resumo_carteira' };
  }

  // 5) Ajuda / lista de comandos
  if (/\b(ajuda|comandos|o que voce faz|como usar)\b/.test(t)) {
    return { tipo: 'ajuda' };
  }

  return { tipo: 'nenhum' };
}
