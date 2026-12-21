/**
 * Ritmo anti-banimento ÚNICO por número de WhatsApp do consórcio.
 *
 * Todos os envios em massa do consultor (boletos em lote, comunicados, resultado e aviso de
 * assembleia, lembretes de vencimento) passam por aqui e dividem o mesmo relógio e o mesmo teto
 * diário. Antes, cada um tinha o seu ritmo (o resultado da assembleia saía a cada 2,5 s e o lembrete
 * de vencimento a cada 0,8 s) e, se rodassem juntos, o número mandava em dobro.
 *
 * Regras (parecido com uma pessoa enviando):
 *  - 15 a 30 s entre grupos diferentes (4 a 8 s para o próximo arquivo no mesmo grupo);
 *  - a cada 35 envios, pausa de 6 a 10 min;
 *  - só de segunda a sábado, das 8h às 19h59 (Brasília);
 *  - no máximo 800 envios por dia por número;
 *  - 5 falhas seguidas (sinal de bloqueio/instabilidade): para 20 min antes de tentar de novo.
 */

export const RITMO_CONSORCIO = {
  mesmoDestino: [4000, 8000] as const,
  outroDestino: [15000, 30000] as const,
  blocoEnvios: 35,
  pausaBloco: [6 * 60000, 10 * 60000] as const,
  horaInicio: 8,
  horaFim: 19,
  limitePorDia: 800,
  falhasParaPausar: 5,
  pausaFalhas: 20 * 60000,
  /** Reserva a vez enquanto o envio acontece, para dois envios não passarem juntos. */
  reservaMs: 90000,
};

const sortear = ([min, max]: readonly [number, number], rnd = Math.random) => Math.round(min + (max - min) * rnd());

/** Segunda a sábado, 8h às 19h59 de Brasília. */
export function horarioPermiteEnvioConsorcio(agora = new Date()): boolean {
  const br = new Date(agora.getTime() - 3 * 3600 * 1000);
  const diaSemana = br.getUTCDay();
  const hora = br.getUTCHours();
  return diaSemana !== 0 && hora >= RITMO_CONSORCIO.horaInicio && hora <= RITMO_CONSORCIO.horaFim;
}

/** Intervalo até o próximo envio, dado quantos já saíram na sequência. */
export function intervaloRitmoMs(params: { enviadosNaSequencia: number; proximoMesmoDestino: boolean; rnd?: () => number }): number {
  const rnd = params.rnd || Math.random;
  if (params.enviadosNaSequencia > 0 && params.enviadosNaSequencia % RITMO_CONSORCIO.blocoEnvios === 0) {
    return sortear(RITMO_CONSORCIO.pausaBloco, rnd);
  }
  return sortear(params.proximoMesmoDestino ? RITMO_CONSORCIO.mesmoDestino : RITMO_CONSORCIO.outroDestino, rnd);
}

export interface EstadoRitmo {
  proximoEnvioEm: number;
  enviadosNaSequencia: number;
  enviadosHoje: number;
  falhasSeguidas: number;
  dia: string;
}

const diaBr = (agora: Date) => new Date(agora.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);

function mapaEstados(): Map<string, EstadoRitmo> {
  const g = globalThis as any;
  if (!g.__consorcioRitmoEstado) g.__consorcioRitmoEstado = new Map<string, EstadoRitmo>();
  return g.__consorcioRitmoEstado;
}

export function estadoRitmo(ownerId: string, agora = new Date()): EstadoRitmo {
  const mapa = mapaEstados();
  const hoje = diaBr(agora);
  let est = mapa.get(ownerId);
  if (!est) {
    est = { proximoEnvioEm: 0, enviadosNaSequencia: 0, enviadosHoje: 0, falhasSeguidas: 0, dia: hoje };
    mapa.set(ownerId, est);
  }
  if (est.dia !== hoje) Object.assign(est, { dia: hoje, enviadosHoje: 0, enviadosNaSequencia: 0 });
  return est;
}

export type MotivoEspera = 'horario' | 'limite_dia' | 'intervalo';

/** Pode enviar agora por este número? Se sim, já reserva a vez (outro envio espera). */
export function tentarReservarVez(ownerId: string, agora = new Date()): { ok: true } | { ok: false; motivo: MotivoEspera; esperarMs: number } {
  if (!horarioPermiteEnvioConsorcio(agora)) return { ok: false, motivo: 'horario', esperarMs: 5 * 60000 };
  const est = estadoRitmo(ownerId, agora);
  if (est.enviadosHoje >= RITMO_CONSORCIO.limitePorDia) return { ok: false, motivo: 'limite_dia', esperarMs: 15 * 60000 };
  const falta = est.proximoEnvioEm - agora.getTime();
  if (falta > 0) return { ok: false, motivo: 'intervalo', esperarMs: falta };
  est.proximoEnvioEm = agora.getTime() + RITMO_CONSORCIO.reservaMs;
  return { ok: true };
}

/** Depois de cada envio (deu certo ou não): marca quando o número pode mandar de novo. */
export function registrarEnvioRitmo(
  ownerId: string,
  ok: boolean,
  opcoes: { proximoMesmoDestino?: boolean; agora?: Date; rnd?: () => number } = {}
): void {
  const agora = opcoes.agora || new Date();
  const est = estadoRitmo(ownerId, agora);
  if (ok) {
    est.enviadosHoje++;
    est.enviadosNaSequencia++;
    est.falhasSeguidas = 0;
  } else {
    est.falhasSeguidas++;
  }
  if (est.falhasSeguidas >= RITMO_CONSORCIO.falhasParaPausar) {
    est.falhasSeguidas = 0;
    est.proximoEnvioEm = agora.getTime() + RITMO_CONSORCIO.pausaFalhas;
    console.warn(`[Consórcio:${ownerId}] ${RITMO_CONSORCIO.falhasParaPausar} falhas seguidas: envios pausados por 20 min.`);
    return;
  }
  est.proximoEnvioEm =
    agora.getTime() +
    intervaloRitmoMs({ enviadosNaSequencia: est.enviadosNaSequencia, proximoMesmoDestino: Boolean(opcoes.proximoMesmoDestino), rnd: opcoes.rnd });
}

/** Fim do horário de envio de hoje (19h59 de Brasília), em milissegundos. */
export function fimDoHorarioDeHojeMs(agora = new Date()): number {
  const dia = diaBr(agora);
  return Date.parse(`${dia}T22:59:59Z`);
}

/**
 * Espera a vez deste número (respeitando horário, teto diário e intervalos) e reserva.
 * `aoEsperar` avisa o motivo (para a tela mostrar "aguardando horário comercial", por exemplo).
 * Com `ate`, desiste depois desse momento e devolve false (ex.: lembrete "vence hoje" não pode sair amanhã).
 */
export async function aguardarVezRitmo(
  ownerId: string,
  opcoes: { aoEsperar?: (motivo: MotivoEspera) => void; dormir?: (ms: number) => Promise<void>; ate?: number } = {}
): Promise<boolean> {
  const dormir = opcoes.dormir || ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let ultimoMotivo: MotivoEspera | null = null;
  for (;;) {
    if (opcoes.ate && Date.now() > opcoes.ate) return false;
    const r = tentarReservarVez(ownerId);
    if (r.ok) return true;
    if (r.motivo !== ultimoMotivo) {
      ultimoMotivo = r.motivo;
      opcoes.aoEsperar?.(r.motivo);
    }
    await dormir(Math.min(Math.max(r.esperarMs, 1000), 60000));
  }
}
