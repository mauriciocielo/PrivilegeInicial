import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { autorizarPainelConsorcio } from './consorcio-envio-manual';

const consultor = { userId: 'ana', role: 'consultor' };
const dedicado = { userId: 'ana', role: 'cliente', whatsappScope: 'consorcio' as const };
const enviar = vi.fn();
vi.mock('./api-auth', () => ({ requireAuth: async () => ({ session: dedicado }) }));
vi.mock('./whatsapp-owner', () => ({ resolveWhatsAppOwnerId: () => 'consorcio_ana' }));
vi.mock('./whatsapp-service', () => ({ conversaDaConta: async () => true, sendMessage: enviar }));
const { POST } = await import('../app/api/whatsapp/messages/route');
function request(referer?: string) {
  const headers = new Headers({ origin: 'https://painel.test' });
  if (referer) headers.set('referer', referer);
  return new Request('https://painel.test/api/whatsapp/messages', { method: 'POST', headers });
}

describe('Envio exclusivo do consultor de consórcios', () => {
  it('mantém o consultor exclusivo da clínica fora dos envios de consórcios', async () => {
    const { extractWhatsAppScopeFromRoutes } = await import('./session');
    const whatsappScope = extractWhatsAppScopeFromRoutes(['/consultor/clinica'], 'consultor');
    expect(whatsappScope).toBe('clinica');
    const req = request('https://painel.test/consultor/consorcio');
    expect(autorizarPainelConsorcio(req, { ...consultor, whatsappScope })).toBeUndefined();
  });

  it('a API ignora autorização declarada no corpo e bloqueia bots inclusive no painel', async () => {
    const postar = (tela: string, sentBy: string) => POST(new NextRequest('https://painel.test/api/whatsapp/messages', {
      method: 'POST',
      headers: { referer: 'https://painel.test/cliente/' + tela, origin: 'https://painel.test' },
      body: JSON.stringify({ chatId: 'consorcio_ana_chat_123', text: 'teste', sentBy, manual: true, painelConsorcio: 'consorcio_ana' }),
    }));
    expect((await postar('whatsapp', 'consultor')).status).toBe(403);
    expect((await postar('consorcio', 'bot')).status).toBe(403);
    expect(enviar).not.toHaveBeenCalled();
    expect((await postar('consorcio', 'consultor')).status).toBe(200);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith(expect.objectContaining({ painelConsorcio: 'consorcio_ana', manual: true }));
  });
  it('aceita a linha própria nas duas telas do módulo', () => {
    expect(autorizarPainelConsorcio(request('https://painel.test/consultor/consorcio?aba=whatsapp'), consultor)).toBe('consorcio_ana');
    expect(autorizarPainelConsorcio(request('https://painel.test/cliente/consorcio'), dedicado)).toBe('consorcio_ana');
  });

  it.each([undefined, 'https://painel.test/consultor/whatsapp', 'https://painel.test/consultor/usuarios',
    'https://outro.test/consultor/consorcio', 'https://painel.test/consultor/consorcio-extra'
  ])('bloqueia origem fora do painel (%s)', origem => {
    expect(autorizarPainelConsorcio(request(origem), dedicado)).toBeUndefined();
  });

  it('aceita o pedido repassado pelo proxy (Host interno, X-Forwarded-Host público)', () => {
    const viaProxy = (referer: string, encaminhado: string) => new Request('https://interno.up.railway.app/api/whatsapp/qrcode', {
      headers: { host: 'interno.up.railway.app', 'x-forwarded-host': encaminhado, referer, origin: new URL(referer).origin },
    });
    expect(autorizarPainelConsorcio(viaProxy('https://painel.test/cliente/consorcio', 'painel.test'), dedicado)).toBe('consorcio_ana');
    expect(autorizarPainelConsorcio(viaProxy('https://painel.test/cliente/consorcio', 'outro.test'), dedicado)).toBeUndefined();
    expect(autorizarPainelConsorcio(viaProxy('https://painel.test/cliente/whatsapp', 'painel.test'), dedicado)).toBeUndefined();
  });

  it('aceita o domínio oficial quando a Netlify repassa ao Railway (Host e X-Forwarded-Host do Railway)', () => {
    const railway = 'privilegeinicial-production.up.railway.app';
    const req = (referer: string) => new Request(`https://${railway}/api/whatsapp/qrcode`, {
      headers: { host: railway, 'x-forwarded-host': railway, referer, origin: new URL(referer).origin },
    });
    expect(autorizarPainelConsorcio(req('https://privilegecontabilidade.cnt.br/cliente/consorcio'), dedicado)).toBe('consorcio_ana');
    expect(autorizarPainelConsorcio(req('https://outro.test/cliente/consorcio'), dedicado)).toBeUndefined();
  });

  it('recusa cliente comum e linha de outro consultor', () => {
    const req = request('https://painel.test/cliente/consorcio');
    expect(autorizarPainelConsorcio(req, { ...consultor, role: 'cliente' })).toBeUndefined();
    expect(autorizarPainelConsorcio(req, consultor, 'consorcio_bia')).toBeUndefined();
  });
});
