import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';

const iniciar = vi.fn();
const desligar = vi.fn();
const disponivel = vi.fn(() => true);
const gerar = vi.fn(async (_id: string) => ({ status: 'qrcode', qr_code: 'imagem-teste' }));
vi.mock('@/lib/api-auth', () => ({ requireAuth: async () => ({
  session: { userId: 'teste', role: 'consultor', whatsappScope: 'consorcio' },
}) }));
vi.mock('@/lib/financas-pessoais-clinica', () => ({}));
vi.mock('@/lib/whatsapp-service', () => ({ getWhatsAppConfig: async () => ({ status: 'desconectado' }) }));
vi.mock('@/lib/baileys-manager', () => ({
  getLiveBaileysQR: gerar, startBaileysSocket: iniciar, disconnectBaileysSocket: desligar,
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
