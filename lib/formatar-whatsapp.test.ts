import { describe, expect, it } from 'vitest';
import { formatarTextoParaWhatsApp } from './formatar-whatsapp';

describe('formatarTextoParaWhatsApp', () => {
  it('converte tabela Markdown em lista legível no WhatsApp', () => {
    const md = [
      '🛫 **Chapecó (XAP) → São Paulo (GRU)**',
      '',
      '| Horário | Companhia | Tarifa |',
      '|---|---|---|',
      '| 17:45 | LATAM | **R$ 850** |',
      '| 19:55 | LATAM | R$ 870 |',
      '',
      'Fonte: exa.ai【1†L5-L18】',
    ].join('\n');
    expect(formatarTextoParaWhatsApp(md)).toBe(
      [
        '🛫 *Chapecó (XAP) → São Paulo (GRU)*',
        '',
        '• 17:45 · Companhia: LATAM · Tarifa: R$ 850',
        '• 19:55 · Companhia: LATAM · Tarifa: R$ 870',
        '',
        'Fonte: exa.ai',
      ].join('\n')
    );
  });

  it('troca títulos, separadores e listas com hífen', () => {
    expect(formatarTextoParaWhatsApp('### 1️⃣ Transporte\n---\n- Ônibus: R$ 200<br>- Carro')).toBe(
      '*1️⃣ Transporte*\n• Ônibus: R$ 200\n• Carro'
    );
  });

  it('desfaz negrito dentro de negrito (caso real da previsão do tempo)', () => {
    expect(
      formatarTextoParaWhatsApp('*Previsão do tempo para *Francisco Beltrão (PR)* – hoje, 1 de dezembro de 2026*')
    ).toBe('*Previsão do tempo para Francisco Beltrão (PR) – hoje, 1 de dezembro de 2026*');
    // Dois negritos lado a lado (mensagem fixa) continuam iguais
    expect(formatarTextoParaWhatsApp('• *Dia 05* — Netflix: *R$ 55,00*')).toBe('• *Dia 05* — Netflix: *R$ 55,00*');
    expect(formatarTextoParaWhatsApp('*Dia 05* — Netflix: *R$ 55,00*')).toBe('*Dia 05* — Netflix: *R$ 55,00*');
  });

  it('tira a marca de citação', () => {
    expect(formatarTextoParaWhatsApp('> *Obs.:* plano com roteador')).toBe('*Obs.:* plano com roteador');
  });

  it('não mexe em mensagens que já estão no padrão do WhatsApp', () => {
    const fixo = '✅ *Gasto pessoal anotado!*\n• *Valor:* R$ 98,00 (PIX)\n_Dica: mande "Gastei 85 no mercado"_';
    expect(formatarTextoParaWhatsApp(fixo)).toBe(fixo);
  });
});
