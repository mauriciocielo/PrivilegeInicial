import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';

const iniciar = vi.fn();
const desligar = vi.fn();
const disponivel = vi.fn(() => true);
const gerar = vi.fn(async (_id: string): Promise<{status:string;qr_code:string|null}> => ({ status: 'qrcode', qr_code: 'imagem-teste' }));
vi.mock('@/lib/api-auth', () => ({ requireAuth: async () => ({
  session: { userId: 'teste', role: 'consultor', whatsappScope: 'consorcio' },
}) }));
vi.mock('@/lib/financas-pessoais-clinica', () => ({}));
vi.mock('@/lib/whatsapp-service', () => ({ getWhatsAppConfig: async () => ({ status: 'desconectado', qr_code: 'qr-vencido' }) }));
vi.mock('@/lib/baileys-manager', () => ({
  ensureBaileysConnected: async () => null, getLiveBaileysQR: gerar, startBaileysSocket: iniciar, disconnectBaileysSocket: desligar,
  whatsappPodeConectarNesteProcesso: disponivel,
  peekBaileysSessionStatus: () => ({ status: 'qrcode', qr_code: 'imagem-teste' }),
}));
const { GET, POST } = await import('./route');
function pedido(action = '', tela = '/consultor/consorcio') {
  return new NextRequest('https://teste.local/api/whatsapp/qrcode?statusOnly=1', {
    headers: { referer: 'https://teste.local' + tela, 'x-whatsapp-owner': 'consorcio' },
    ...(action ? { method: 'POST', body: JSON.stringify({ action }) } : {}),
  });
}
it('retorna o QR da conta do consultor sem redefinir sua sessão', async () => {
  expect(await (await POST(pedido('generate'))).json()).toMatchObject({ qr_code: 'imagem-teste', ownerId: 'consorcio_teste' });
  expect(gerar).toHaveBeenCalledWith('consorcio_teste');
  expect(iniciar).not.toHaveBeenCalled();
  expect(await (await GET(pedido('', '/cliente/consorcio'))).json()).toMatchObject({ qr_code: 'imagem-teste' });
});
it('bloqueia outra tela, conexão simulada e servidor sem WhatsApp', async () => {
  expect((await POST(pedido('generate', '/consultor/whatsapp'))).status).toBe(403);
  expect((await POST(pedido('simulate_connect'))).status).toBe(400);
  disponivel.mockReturnValueOnce(false);
  expect((await POST(pedido('generate'))).status).toBe(503);
});
it('desconecta somente a conta correta', async () => {
  expect((await POST(pedido('disconnect'))).status).toBe(200);
  expect(desligar).toHaveBeenCalledWith('consorcio_teste');
});

const painel = 'https://privilegecontabilidade.cnt.br';
const backend = 'privilegeinicial-production.up.railway.app';
function viaProxy(host = backend, origem = painel, referer = painel + '/consultor/consorcio', post = true) {
  return new NextRequest('https://' + host + '/api/whatsapp/qrcode?statusOnly=1', {
    headers: { host, referer, 'x-whatsapp-owner': 'consorcio', 'x-forwarded-host': 'privilegecontabilidade.cnt.br',
      ...(post ? { origin: origem } : {}) },
    ...(post ? { method: 'POST', body: JSON.stringify({ action: 'generate' }) } : {}),
  });
}
it('gera e acompanha QR da mesma conta no encaminhamento Netlify para Railway', async () => {
  const resposta = await POST(viaProxy());
  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toMatchObject({ ownerId: 'consorcio_teste', qr_code: 'imagem-teste' });
  const consulta = await GET(viaProxy(backend, painel, painel + '/cliente/consorcio', false));
  expect(consulta.status).toBe(200);
  expect(await consulta.json()).toMatchObject({ ownerId: 'consorcio_teste', qr_code: 'imagem-teste' });
});
it('recusa origem trocada, outra tela, domínio parecido e host encaminhado arbitrário', async () => {
  for (const req of [
    viaProxy('destino.test'), viaProxy(backend, 'https://outra.test'),
    viaProxy(backend, painel, painel + '/consultor/whatsapp'),
    viaProxy(backend, painel + '.test', painel + '.test/consultor/consorcio'),
    viaProxy(backend, painel, ''),
  ]) expect((await POST(req)).status).toBe(403);
});

it('não reaproveita QR do banco quando a sessão ao vivo ainda está conectando', async () => {
  gerar.mockResolvedValueOnce({ status: 'conectando', qr_code: null });
  const req = new NextRequest('https://teste.local/api/whatsapp/qrcode', {
    headers: { referer: 'https://teste.local/consultor/consorcio', 'x-whatsapp-owner': 'consorcio' },
  });
  expect(await (await GET(req)).json()).toMatchObject({ status: 'conectando', qr_code: null });
});
