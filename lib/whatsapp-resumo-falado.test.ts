import { describe, expect, it } from 'vitest';
import { montarResumoFalado } from './whatsapp-service';

describe('montarResumoFalado', () => {
  it('resume a previsão do tempo (caso real) em frases curtas, sem marcadores nem links', () => {
    const texto = [
      '*Previsão do tempo para Francisco Beltrão (PR) – amanhã, 2 de dezembro 2026*',
      '',
      '• *Manhã:* céu parcialmente nublado, temperatura em torno de *22 °C* (sensação 22 °C).',
      '• *Tarde:* céu parcialmente nublado com risco de pancadas, temperatura máxima de *28 °C* (sensação 28 °C).',
      '• *Noite:* céu parcialmente nublado, temperatura em torno de *21 °C*.',
      '• *Vento:* Norte, média de 15 km/h.',
      '• *Nascer do sol:* 05:31 · Pôr do sol: 19:22',
      '',
      'Fonte: Climatempo https://www.climatempo.com.br/previsao-do-tempo/cidade/francisco-beltrao',
    ].join('\n');
    const falado = montarResumoFalado(texto);
    expect(falado).toMatch(/^Previsão do tempo para Francisco Beltrão/);
    expect(falado).toContain('Manhã: céu parcialmente nublado');
    expect(falado).not.toMatch(/[*•]|https?:|Fonte/);
    expect(falado.length).toBeLessThanOrEqual(500);
    expect(falado).toMatch(/Os detalhes estão aqui na mensagem\.$/);
  });

  it('texto curto fica inteiro, sem o convite', () => {
    expect(montarResumoFalado('Oi! Tudo ótimo por aqui.')).toBe('Oi! Tudo ótimo por aqui.');
  });
});
