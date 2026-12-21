/**
 * Comunicados nos grupos dos clientes do consultor de consórcio.
 * Banco e WhatsApp simulados; nomes, grupos e cotas inventados.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enviados: Array<{ jid: string; texto: string; options: any; owner: string }> = [];
const sqls: Array<{ sql: string; args: any[] }> = [];
let whatsappPronto = true;

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async (sql: string, ...args: any[]) => {
      sqls.push({ sql, args });
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async () => []),
  },
}));
vi.mock('./baileys-manager', () => ({
  sendBaileysLiveMessage: vi.fn(async (jid: string, texto: string, options: any, owner: string) => {
    enviados.push({ jid, texto, options, owner });
    return { sent: true };
  }),
}));
vi.mock('./consorcio-service', () => ({
  ensureConsorcioTables: vi.fn(async () => {}),
  whatsappConsorcioProntoParaEnviar: vi.fn(async () => whatsappPronto),
  renderizarLegendaAssembleiaConsorcio: ({ template, clienteNome, cota, grupo }: any) =>
    String(template)
      .replace(/\{nome\}/g, String(clienteNome).split(' ')[0])
      .replace(/\{cota\}/g, cota)
      .replace(/\{grupo\}/g, grupo),
  carregarPainelConsorcio: vi.fn(async () => ({
    clientes: [
      { id: 'c1', nome: 'Maria Fictícia', status: 'ativo', whatsappGrupoJid: '120363000000001@g.us', whatsappGrupoNome: 'Maria - Grupo 1673' },
      { id: 'c2', nome: 'Pedro Inventado', status: 'ativo', whatsappGrupoJid: '120363000000002@g.us', whatsappGrupoNome: 'Pedro - Grupo 1700' },
      { id: 'c3', nome: 'Cliente Inativo', status: 'inativo', whatsappGrupoJid: '120363000000003@g.us', whatsappGrupoNome: 'Inativo' },
      { id: 'c4', nome: 'Sem Grupo', status: 'ativo', whatsappGrupoJid: '', whatsappGrupoNome: '' },
    ],
    cotas: [
      { clienteId: 'c1', status: 'ativa', cota: '435', grupo: '1673', whatsappGrupoJid: '', whatsappGrupoNome: '' },
      { clienteId: 'c2', status: 'ativa', cota: '88', grupo: '1700', whatsappGrupoJid: '', whatsappGrupoNome: '' },
    ],
  })),
}));

const { enviarComunicadoConsorcio, listarDestinosComunicado } = await import('./consorcio-comunicados');

beforeEach(() => {
  enviados.length = 0;
  sqls.length = 0;
  whatsappPronto = true;
});

describe('Comunicados do consultor de consórcio', () => {
  it('destinos: só grupos de clientes ativos, um por grupo', async () => {
    const d = await listarDestinosComunicado('u-joao');
    expect(d.map((x) => x.jid)).toEqual(['120363000000001@g.us', '120363000000002@g.us']);
    expect(d[0].cotas).toEqual(['435']);
  });

  it('envia para todos, troca as variáveis por cliente e passa pelo portão do consórcio', async () => {
    const r = await enviarComunicadoConsorcio({
      donoUserId: 'u-joao',
      texto: '📢 *Comunicado*\nOlá, {nome}! Sua cota {cota} do grupo {grupo}.',
      semPausa: true,
    });
    expect(r.ok).toBe(true);
    expect(r.totalDestinos).toBe(2);
    await r.concluido;
    expect(enviados.map((e) => e.texto)).toEqual([
      '📢 *Comunicado*\nOlá, Maria! Sua cota 435 do grupo 1673.',
      '📢 *Comunicado*\nOlá, Pedro! Sua cota 88 do grupo 1700.',
    ]);
    expect(enviados.every((e) => e.options?.liberadoConsorcio === true && e.owner === 'consorcio_u-joao')).toBe(true);
    expect(sqls.some((q) => /status = 'concluido'/.test(q.sql) && q.args[1] === 2)).toBe(true);
  });

  it('grupos escolhidos: só os da carteira; grupo de fora é ignorado', async () => {
    const r = await enviarComunicadoConsorcio({
      donoUserId: 'u-joao',
      texto: 'Aviso',
      gruposJids: ['120363000000002@g.us', '120363999999999@g.us'],
      semPausa: true,
    });
    await r.concluido;
    expect(enviados.map((e) => e.jid)).toEqual(['120363000000002@g.us']);
  });

  it('PDF anexado vai como documento', async () => {
    const r = await enviarComunicadoConsorcio({
      donoUserId: 'u-joao',
      texto: '',
      anexoDataUrl: 'data:application/pdf;base64,JVBERi0=',
      anexoNome: 'regulamento.pdf',
      gruposJids: ['120363000000001@g.us'],
      semPausa: true,
    });
    await r.concluido;
    expect(enviados[0].options).toMatchObject({ mediaType: 'document', fileName: 'regulamento.pdf', mimeType: 'application/pdf' });
  });

  it('recusa com WhatsApp desconectado, sem texto/anexo ou com arquivo que não é imagem/PDF', async () => {
    whatsappPronto = false;
    expect((await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: 'Oi' })).motivo).toMatch(/desconectado/);
    whatsappPronto = true;
    expect((await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: '  ' })).ok).toBe(false);
    expect(
      (await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: 'x', anexoDataUrl: 'data:text/plain;base64,eA==' })).motivo
    ).toMatch(/imagem ou um PDF/);
    expect(enviados).toHaveLength(0);
  });

  it('não deixa disparar dois comunicados ao mesmo tempo', async () => {
    const a = await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: 'Primeiro', semPausa: true });
    const b = await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: 'Segundo', semPausa: true });
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(false);
    expect(b.motivo).toMatch(/Aguarde/);
    await a.concluido;
  });
});
