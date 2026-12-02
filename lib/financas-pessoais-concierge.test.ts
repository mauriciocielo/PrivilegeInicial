import { describe, expect, it } from 'vitest';
import {
  detectarAcaoRapidaConcierge,
  detectarIntencaoConcierge,
  gerarLinksPraticos,
  gerarPdfPlanoConcierge,
} from './financas-pessoais-concierge';

describe('Modo Concierge 360° PF no WhatsApp', () => {
  it('detecta corretamente os 6 superpoderes de pesquisa e planejamento', () => {
    expect(
      detectarIntencaoConcierge('Monta uma viagem de 4 dias pra Gramado com hotel barato, alimentação e aéreo')
    ).toBe('viagem');
    expect(detectarIntencaoConcierge('Acha um hotel barato em Florianópolis')).toBe('viagem');
    expect(
      detectarIntencaoConcierge('Quanto gasto de gasolina e pedágio pra ir de carro de Pato Branco a Curitiba?')
    ).toBe('estrada');
    expect(
      detectarIntencaoConcierge('Compensa financiar um carro de 65 mil ou fazer consórcio?')
    ).toBe('decisao_cara');
    expect(
      detectarIntencaoConcierge('Monta uma compra do mês econômica de até R$ 800 pra 2 pessoas')
    ).toBe('mercado');
    expect(detectarIntencaoConcierge('Pesquisa o menor preço de uma Air Fryer 5L')).toBe('compra');
    expect(detectarIntencaoConcierge('Vale a pena comprar um celular de 2800 em 10x?')).toBe('compra');
    expect(detectarIntencaoConcierge('Quanto tá o dólar hoje?')).toBe('dia_a_dia');
    expect(detectarIntencaoConcierge('Como economizar na minha conta de luz?')).toBe('dia_a_dia');
  });

  it('NÃO intercepta lançamentos reais nem consultas do caixa', () => {
    expect(detectarIntencaoConcierge('Paguei 250 no hotel em Gramado')).toBeNull();
    expect(detectarIntencaoConcierge('Gastei 180 de gasolina no pix')).toBeNull();
    expect(detectarIntencaoConcierge('Comprei passagem de ônibus por 120')).toBeNull();
    expect(detectarIntencaoConcierge('Quanto gastei este mês?')).toBeNull();
    expect(detectarIntencaoConcierge('Minhas contas fixas')).toBeNull();
  });

  it('detecta corretamente as 4 ações rápidas pós-pesquisa', () => {
    expect(detectarAcaoRapidaConcierge('Salva como sonho')).toBe('salvar_sonho');
    expect(detectarAcaoRapidaConcierge('Lança como conta a pagar')).toBe('lancar_contas_pagar');
    expect(detectarAcaoRapidaConcierge('Agenda os gastos da viagem')).toBe('lancar_contas_pagar');
    expect(detectarAcaoRapidaConcierge('Joga na lista de compras')).toBe('salvar_lista_compras');
    expect(detectarAcaoRapidaConcierge('Manda em PDF')).toBe('gerar_pdf');
    expect(detectarAcaoRapidaConcierge('Manda meu PDF do IRPF')).toBeNull();
  });

  it('gera links práticos clicáveis de reserva e comparação de preços', () => {
    const linksViagem = gerarLinksPraticos('viagem', 'Monta uma viagem para Gramado');
    expect(linksViagem.some((l) => l.url.includes('booking.com'))).toBe(true);
    expect(linksViagem.some((l) => l.url.includes('google.com/travel/flights'))).toBe(true);
    expect(linksViagem.some((l) => l.url.includes('clickbus.com.br'))).toBe(true);

    const linksCompra = gerarLinksPraticos('compra', 'Pesquisa o menor preço de Air Fryer 5L');
    expect(linksCompra.some((l) => l.url.includes('tbm=shop'))).toBe(true);
    expect(linksCompra.some((l) => l.url.includes('mercadolivre.com.br'))).toBe(true);
  });

  it('gera PDF real válido (%PDF-) do roteiro/orçamento', async () => {
    const b64 = await gerarPdfPlanoConcierge({
      id: 'p1',
      ownerKey: 'phone:99999999',
      tipo: 'viagem',
      titulo: 'Viagem Gramado 4 Dias',
      pergunta: 'Monta viagem pra Gramado',
      respostaTexto: 'Roteiro completo com hotel economico, carro vs aereo e alimentacao.',
      valorTotal: 2850,
      itens: [
        { descricao: 'Hospedagem 3 diarias', valor: 1100, categoria: 'Lazer' },
        { descricao: 'Combustivel + Pedagios', valor: 650, categoria: 'Transporte' },
        { descricao: 'Alimentacao', valor: 1100, categoria: 'Alimentação' },
      ],
      listaCompras: [],
      links: [{ titulo: 'Booking', url: 'https://www.booking.com' }],
      createdAt: new Date().toISOString(),
    });
    const raw = Buffer.from(b64, 'base64').toString('latin1');
    expect(raw.startsWith('%PDF-')).toBe(true);
  });
});
