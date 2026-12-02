import { describe, expect, it, vi } from 'vitest';

vi.mock('./baileys-manager', () => ({
  getBaileysSocketForOwner: () => null,
  listarSessoesBaileysAtivas: () => [],
  sendBaileysLiveMessage: vi.fn(async () => ({ sent: true })),
}));
vi.mock('./campaign-manager', () => ({ listCampaigns: async () => [] }));
vi.mock('./prisma', () => ({ default: {} }));

import { adicionarDiasUteis, descreverPrazo, prazoChamado } from './sla';
import { listarProblemas, type SaudePlataforma } from './saude-plataforma';

describe('Prazos de atendimento (SLA)', () => {
  it('dias úteis pulam o fim de semana e terminam às 18h', () => {
    expect(adicionarDiasUteis(new Date('2026-12-04T13:00:00Z'), 1).toISOString()).toBe('2026-12-07T21:00:00.000Z');
    expect(adicionarDiasUteis(new Date('2026-12-01T13:00:00Z'), 2).toISOString()).toBe('2026-12-03T21:00:00.000Z');
  });

  it('chamado urgente aberto de manhã vence no mesmo dia; à tarde, no próximo dia útil às 12h', () => {
    const manha = prazoChamado('urgente', new Date('2026-12-01T12:00:00Z')); // ter 09h BRT
    expect(descreverPrazo(manha)).toBe('terça (01/12), até as 18h');
    const tarde = prazoChamado('urgente', new Date('2026-12-04T19:00:00Z')); // sex 16h BRT
    expect(descreverPrazo(tarde)).toBe('segunda (07/12), até as 12h');
    const sabado = prazoChamado('urgente', new Date('2026-12-05T13:00:00Z'));
    expect(descreverPrazo(sabado)).toBe('segunda (07/12), até as 12h');
  });

  it('chamado normal tem 1 dia útil', () => {
    expect(descreverPrazo(prazoChamado('normal', new Date('2026-12-01T12:00:00Z')))).toBe('quarta (02/12), até as 18h');
  });
});

function saude(over: Partial<SaudePlataforma> = {}): SaudePlataforma {
  return {
    atualizadoEm: '',
    ia: { servidores: [], respostasSemIaHoje: 0, alerta: null },
    uptimeSegundos: 1,
    banco: { ok: true, latencyMs: 20 },
    whatsapp: { totalSessoes: 1, conectadas: 1, sessoes: [{ ownerId: 'default', status: 'conectada', conectada: true }] },
    filas24h: { campanhasAtivas: 0, campanhasPausadas: 0, campanhasTotalRestante: 0, emailsPendentes: 0, emailsErros: 0 },
    fiscal: { certificadosAlerta: [], nfseComErro: 0 },
    integracoes: { gemini: true, serpro: true, smtp: true },
    atendimento: { chamadosAtrasados: 0, pedidosContadorAtrasados: 0 },
    ...over,
  } as SaudePlataforma;
}

describe('Monitor da plataforma: o que vira alerta', () => {
  it('tudo normal não gera alerta', () => {
    expect(listarProblemas(saude())).toEqual([]);
  });

  it('WhatsApp caído, IA sem pesquisa, certificado vencido e chamado atrasado viram alerta', () => {
    const p = listarProblemas(
      saude({
        whatsapp: { totalSessoes: 1, conectadas: 0, sessoes: [] },
        ia: { servidores: [], respostasSemIaHoje: 0, alerta: 'A cota diária de pesquisa na web da Groq acabou' },
        fiscal: { certificadosAlerta: [{ nome: 'Loja X', validoAte: '2026-11-30', vencido: true, dias: 0 }], nfseComErro: 0 },
        atendimento: { chamadosAtrasados: 2, pedidosContadorAtrasados: 0 },
      })
    );
    expect(p.map((x) => x.chave)).toEqual(['whatsapp', 'ia', 'certificado', 'chamados_prazo']);
  });

  it('certificado só vencendo (não vencido) não acorda ninguém', () => {
    const p = listarProblemas(saude({ fiscal: { certificadosAlerta: [{ nome: 'Loja X', validoAte: '2026-12-20', vencido: false, dias: 19 }], nfseComErro: 0 } }));
    expect(p).toEqual([]);
  });
});
