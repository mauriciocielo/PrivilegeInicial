import { describe, expect, it } from 'vitest';
import { ehRespostaDeAceite, mensagemPedidoAceite, pedeTermoOuPrivacidade, urlTermoLeo } from './leo-lgpd';

describe('Aceite do termo no WhatsApp', () => {
  it('reconhece os jeitos comuns de aceitar', () => {
    for (const t of ['ACEITO', 'aceito', 'Aceito!', 'Li e aceito', 'eu aceito', 'Concordo', 'de acordo', 'sim, aceito', 'aceito o termo', 'Aceito os termos de uso', 'aceito ✅']) {
      expect(ehRespostaDeAceite(t), t).toBe(true);
    }
  });

  it('não confunde com outras mensagens', () => {
    for (const t of ['Gastei 50 no mercado', 'não aceito', 'o que tem no termo?', 'aceito cartão?', 'Oi']) {
      expect(ehRespostaDeAceite(t), t).toBe(false);
    }
  });

  it('pedido de aceite traz o link do termo e o que fazer', () => {
    const msg = mensagemPedidoAceite('Ana');
    expect(msg).toContain(urlTermoLeo());
    expect(msg).toContain('ACEITO');
    expect(msg).toMatch(/nunca\* são vendidos/);
  });

  it('entende quando o cliente pergunta do termo ou dos dados', () => {
    expect(pedeTermoOuPrivacidade('meus dados')).toBe(true);
    expect(pedeTermoOuPrivacidade('privacidade')).toBe(true);
    expect(pedeTermoOuPrivacidade('Gastei 50')).toBe(false);
  });
});
