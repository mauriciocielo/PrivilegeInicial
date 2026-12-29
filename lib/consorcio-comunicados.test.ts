/**
 * Comunicados nos grupos dos clientes do consultor de consórcio.
 * Banco e WhatsApp simulados; nomes, grupos e cotas inventados.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enviados: Array<{ jid: string; texto: string; options: any; owner: string }> = [];
const sqls: Array<{ sql: string; args: any[] }> = [];
let whatsappPronto = true;
let enviarFalha: ((jid: string) => boolean) | null = null;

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
    if (enviarFalha?.(jid)) throw new Error('servidor caiu');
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
      { clienteId: 'c1', tipoBem: 'imovel', status: 'ativa', cota: '435', grupo: '1673', whatsappGrupoJid: '', whatsappGrupoNome: '' },
      { clienteId: 'c2', tipoBem: 'veiculo', status: 'ativa', cota: '88', grupo: '1700', whatsappGrupoJid: '', whatsappGrupoNome: '' },
    ],
  })),
}));

const mod = await import('./consorcio-comunicados');
const { enviarComunicadoConsorcio, listarDestinosComunicado, retomarEnviosGruposPendentes, cancelarComunicadoConsorcio, iniciarEnvioGruposConsorcio } = mod;

/** Banco em memória com as mesmas regras do SQL (o SQL de verdade é testado em consorcio-comunicados-sql.test.ts). */
type Cab = { id: string; donoUserId: string; status: string; anexoData: string; anexoNome: string; anexoTipo: any; tipo: string; espera: string; enviados: number; erros: number; total: number };
const banco = { cabs: new Map<string, Cab>(), itens: [] as Array<{ id: string; comunicadoId: string; ordem: number; jid: string; texto: string; status: string }> };
mod.usarRepositorioComunicadosParaTestes({
  async criar(c) {
    banco.cabs.set(c.id, { ...c, status: 'preparando', espera: '', enviados: 0, erros: 0 } as Cab);
  },
  async inserirItens(id, itens) {
    itens.forEach((it, ordem) => {
      if (!banco.itens.some((x) => x.comunicadoId === id && x.jid === it.jid)) banco.itens.push({ id: `${id}_${ordem}`, comunicadoId: id, ordem, jid: it.jid, texto: it.texto, status: 'fila' });
    });
  },
  async ativar(id) {
    const c = banco.cabs.get(id);
    if (c?.status === 'preparando') c.status = 'enviando';
  },
  async carregar(id) {
    const c = banco.cabs.get(id);
    return c ? { id: c.id, donoUserId: c.donoUserId, status: c.status, anexoData: c.anexoData, anexoNome: c.anexoNome, anexoTipo: c.anexoTipo } : null;
  },
  async statusAtual(id) {
    return banco.cabs.get(id)?.status || '';
  },
  async encerrarIncertos(id) {
    banco.itens.filter((i) => i.comunicadoId === id && i.status === 'enviando').forEach((i) => (i.status = 'erro'));
  },
  async proximoItem(id) {
    const i = banco.itens.filter((x) => x.comunicadoId === id && x.status === 'fila').sort((a, b) => a.ordem - b.ordem)[0];
    return i ? { id: i.id, jid: i.jid, texto: i.texto } : null;
  },
  async reservarItem(itemId) {
    const i = banco.itens.find((x) => x.id === itemId);
    if (!i || i.status !== 'fila') return false;
    i.status = 'enviando';
    return true;
  },
  async concluirItem(itemId, ok) {
    const i = banco.itens.find((x) => x.id === itemId);
    if (i) i.status = ok ? 'enviado' : 'erro';
  },
  async atualizarContadores(id) {
    const c = banco.cabs.get(id);
    if (!c) return;
    c.enviados = banco.itens.filter((i) => i.comunicadoId === id && i.status === 'enviado').length;
    c.erros = banco.itens.filter((i) => i.comunicadoId === id && i.status === 'erro').length;
  },
  async marcarEspera(id, espera) {
    const c = banco.cabs.get(id);
    if (c) c.espera = espera;
  },
  async finalizar(id, status) {
    const c = banco.cabs.get(id);
    if (c?.status === 'enviando') Object.assign(c, { status, espera: '', anexoData: '' });
  },
  async limparPreparandoAntigos() {},
  async pendentes() {
    return [...banco.cabs.values()].filter((c) => c.status === 'enviando').map((c) => c.id);
  },
  async donoTemEnvioPendente(dono) {
    return [...banco.cabs.values()].some((c) => c.donoUserId === dono && c.tipo === 'comunicado' && (c.status === 'enviando' || c.status === 'preparando'));
  },
  async cancelar(dono, id) {
    const c = banco.cabs.get(id);
    if (!c || c.donoUserId !== dono || !['enviando', 'preparando'].includes(c.status)) return false;
    c.status = 'cancelado';
    banco.itens.filter((i) => i.comunicadoId === id && i.status === 'fila').forEach((i) => (i.status = 'cancelado'));
    return true;
  },
});

beforeEach(() => {
  enviados.length = 0;
  sqls.length = 0;
  whatsappPronto = true;
  banco.cabs.clear();
  banco.itens.length = 0;
  enviarFalha = null;
});

describe('Comunicados do consultor de consórcio', () => {
  it('restringe os grupos ao tipo e não usa o cadastro geral como alternativa', async () => {
    expect((await listarDestinosComunicado('u-joao', 'veiculo')).map(d => d.cotas)).toEqual([['88']]);
    expect(await listarDestinosComunicado('u-joao', 'agro')).toEqual([]);
    const r = await enviarComunicadoConsorcio({
      donoUserId: 'u-joao', texto: 'Teste', filtroTipo: 'imovel', gruposJids: ['120363000000002@g.us'],
    });
    expect(r.ok).toBe(false);
  });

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
    const cab = banco.cabs.get(r.id!)!;
    expect(cab).toMatchObject({ status: 'concluido', enviados: 2, erros: 0 });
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

  it('fila fica no banco: depois de um reinício continua de onde parou, sem repetir grupo', async () => {
    // Simula o servidor caindo enquanto o 2º grupo saía: o 1º já foi, o 2º ficou "enviando"
    enviarFalha = (jid) => jid === '120363000000002@g.us';
    const destinos = [
      { jid: 'g1@g.us', texto: 'um' },
      { jid: '120363000000002@g.us', texto: 'dois' },
      { jid: 'g3@g.us', texto: 'três' },
    ];
    const { id, concluido } = await iniciarEnvioGruposConsorcio({ donoUserId: 'u-joao', tipo: 'comunicado', textoResumo: 'x', destinos, semRitmo: true });
    await concluido;
    // O processo "morreu" no meio do envio do 2º: o item fica "enviando" e o comunicado "enviando"
    const item2 = banco.itens.find((i) => i.jid === '120363000000002@g.us')!;
    item2.status = 'enviando';
    banco.itens.find((i) => i.jid === 'g3@g.us')!.status = 'fila';
    banco.cabs.get(id)!.status = 'enviando';
    enviados.length = 0;
    enviarFalha = null;

    const retomados = await retomarEnviosGruposPendentes({ semRitmo: true, forcar: true });
    expect(retomados).toEqual([id]);
    await vi.waitFor(() => expect(banco.cabs.get(id)!.status).toBe('concluido'));
    // Só o 3º sai; o 2º (incerto) não é reenviado e conta como erro
    expect(enviados.map((e) => e.jid)).toEqual(['g3@g.us']);
    expect(banco.cabs.get(id)).toMatchObject({ enviados: 2, erros: 1, anexoData: '' });
  });

  it('WhatsApp desconectado no meio: para, deixa o resto na fila e continua quando reconecta', async () => {
    let n = 0;
    const { id, concluido } = await iniciarEnvioGruposConsorcio({
      donoUserId: 'u-joao',
      tipo: 'assembleia',
      textoResumo: 'Resultado',
      destinos: [
        { jid: 'a@g.us', texto: '1' },
        { jid: 'b@g.us', texto: '2' },
        { jid: 'a@g.us', texto: 'repetido' },
      ],
      anexoDataUrl: 'data:image/jpeg;base64,/9j/',
      anexoNome: 'resultado.jpg',
      anexoTipo: 'image',
      semRitmo: true,
    });
    // Grupo repetido entra uma vez só
    expect(banco.cabs.get(id)!.total).toBe(2);
    whatsappPronto = false;
    await concluido;
    expect(enviados).toHaveLength(0);
    expect(banco.cabs.get(id)).toMatchObject({ status: 'enviando', espera: 'whatsapp' });

    whatsappPronto = true;
    await retomarEnviosGruposPendentes({ semRitmo: true, forcar: true });
    await vi.waitFor(() => expect(banco.cabs.get(id)!.status).toBe('concluido'));
    expect(enviados.map((e) => e.jid)).toEqual(['a@g.us', 'b@g.us']);
    expect(enviados[0].options).toMatchObject({ mediaType: 'image', mediaUrl: 'data:image/jpeg;base64,/9j/', liberadoConsorcio: true });
    n = enviados.length;
    // Uma nova retomada não manda nada de novo
    await retomarEnviosGruposPendentes({ semRitmo: true, forcar: true });
    expect(enviados).toHaveLength(n);
  });

  it('parar envio: os grupos que faltam saem da fila e só o consultor dono pode parar', async () => {
    whatsappPronto = false;
    const r = await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: 'Oi', semPausa: true }).catch(() => null);
    expect(r?.ok).toBe(false); // desconectado: nem começa
    whatsappPronto = true;
    const { id, concluido } = await iniciarEnvioGruposConsorcio({
      donoUserId: 'u-joao',
      tipo: 'comunicado',
      textoResumo: 'x',
      destinos: [{ jid: 'a@g.us', texto: '1' }],
      semRitmo: true,
    });
    expect(await cancelarComunicadoConsorcio('u-outro', id)).toBe(false);
    expect(await cancelarComunicadoConsorcio('u-joao', id)).toBe(true);
    await concluido;
    expect(enviados).toHaveLength(0);
    expect(banco.cabs.get(id)!.status).toBe('cancelado');
    // Cancelado não bloqueia um novo comunicado
    const novo = await enviarComunicadoConsorcio({ donoUserId: 'u-joao', texto: 'Novo', semPausa: true });
    expect(novo.ok).toBe(true);
    await novo.concluido;
  });
});
