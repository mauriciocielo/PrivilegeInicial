import { describe, expect, it } from 'vitest';
import {
  decodificarLinhaDigitavelBoleto,
  decodificarPixCopiaECola,
  detectarGastoCompartilhadoTexto,
  detectarPedidoAcertoCasal,
  detectarPedidoAntiGolpe,
  detectarPedidoCacadorAssinaturas,
  detectarPedidoInflacaoPessoal,
  normalizarNomeProdutoMercado,
} from './financas-pessoais-superpoderes';

describe('Superpoderes Fora da Caixa — Privilege Léo', () => {
  it('Escudo Anti-Golpe: detecta pedidos e decodifica Pix EMV e linha digitável de boleto', () => {
    expect(detectarPedidoAntiGolpe('Léo, esse boleto é golpe?')).toBe(true);
    expect(detectarPedidoAntiGolpe('Confere esse Pix antes de eu pagar')).toBe(true);
    expect(detectarPedidoAntiGolpe('Paguei 150 no mercado')).toBe(false);

    // Pix EMV simplificado
    const emv = '00020126330014BR.GOV.BCB.PIX0111469998000105204000053039865406150.005802BR5913EMPRESA TESTE6009SAO PAULO6304ABCD';
    const pix = decodificarPixCopiaECola(emv);
    expect(pix).not.toBeNull();
    expect(pix?.nomeRecebedor).toBe('EMPRESA TESTE');
    expect(pix?.cidade).toBe('SAO PAULO');
    expect(pix?.valor).toBe(150);
    expect(pix?.chavePix).toBe('46999800010');

    // Boleto Bradesco (237) de R$ 250,00 (47 dígitos)
    const linha47 = '23793381286000000000300000004000199990000025000';
    const bol = decodificarLinhaDigitavelBoleto(`Confere esse boleto ${linha47}`);
    expect(bol).not.toBeNull();
    expect(bol?.bancoCodigo).toBe('237');
    expect(bol?.bancoNome).toContain('Bradesco');
    expect(bol?.valor).toBe(250);
  });

  it('Caçador de Assinaturas: detecta pedidos de corte de gastos e renegociação', () => {
    expect(detectarPedidoCacadorAssinaturas('Quais assinaturas esquecidas eu estou pagando?')).toBe(true);
    expect(detectarPedidoCacadorAssinaturas('Onde posso cortar gastos?')).toBe(true);
    expect(detectarPedidoCacadorAssinaturas('Me dá um texto pra renegociar minha internet')).toBe(true);
    expect(detectarPedidoCacadorAssinaturas('Paguei 59,90 de Netflix')).toBe(false);
  });

  it('Modo Casal: detecta gastos compartilhados e pedido de acerto', () => {
    expect(detectarGastoCompartilhadoTexto('Paguei 320 de mercado nosso')).toBe(true);
    expect(detectarGastoCompartilhadoTexto('Aluguel 1800 da casa')).toBe(true);
    expect(detectarGastoCompartilhadoTexto('Comprei um tênis pra mim')).toBe(false);

    expect(detectarPedidoAcertoCasal('Acerto do casal')).toBe(true);
    expect(detectarPedidoAcertoCasal('Quanto cada um pagou esse mês?')).toBe(true);
    expect(detectarPedidoAcertoCasal('Dividir contas da casa')).toBe(true);
  });

  it('Radar de Inflação Pessoal: detecta pedido e normaliza nomes de produtos', () => {
    expect(detectarPedidoInflacaoPessoal('Qual minha inflação pessoal?')).toBe(true);
    expect(detectarPedidoInflacaoPessoal('Quanto subiu o mercado esse mês?')).toBe(true);
    expect(normalizarNomeProdutoMercado('Café Pilão 500g')).toBe('cafe pilao');
    expect(normalizarNomeProdutoMercado('Arroz Branco 5kg')).toBe('arroz branco');
  });
});
