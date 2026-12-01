import { describe, expect, it } from 'vitest';
import {
  detectarPedidoContador,
  interpretarComandoViagem,
  montarLembreteDasMei,
  montarRoteiroAudioMatinal,
  pareceDocumentoBoleto,
  pareceExtratoBancario,
  pareceFaturaCartao,
} from './financas-pessoais-premium-plus';
import { classificarCategoriaFatura } from './financas-pessoais-fatura';
import { detectarPedidoCacadorAssinaturas } from './financas-pessoais-superpoderes';
import { detectarIntencaoConcierge } from './financas-pessoais-concierge';

describe('Modo viagem', () => {
  it('liga com destino e orçamento', () => {
    expect(interpretarComandoViagem('Modo viagem para Buenos Aires com orçamento de 6000')).toEqual({
      acao: 'iniciar',
      destino: 'Buenos Aires',
      orcamento: 6000,
    });
    expect(interpretarComandoViagem('comecei uma viagem pra Gramado com 3 mil')).toEqual({
      acao: 'iniciar',
      destino: 'Gramado',
      orcamento: 3000,
    });
    expect(interpretarComandoViagem('ativar modo viagem')).toEqual({ acao: 'iniciar', destino: 'Viagem', orcamento: 0 });
  });

  it('resume e encerra', () => {
    expect(interpretarComandoViagem('quanto já gastei na viagem?')).toEqual({ acao: 'resumo' });
    expect(interpretarComandoViagem('resumo da viagem')).toEqual({ acao: 'resumo' });
    expect(interpretarComandoViagem('encerrar viagem')).toEqual({ acao: 'encerrar' });
    expect(interpretarComandoViagem('voltei de viagem')).toEqual({ acao: 'encerrar' });
  });

  it('não confunde com pedido de roteiro do Concierge', () => {
    expect(interpretarComandoViagem('monta uma viagem de 3 dias pra Gramado')).toBeNull();
    expect(detectarIntencaoConcierge('monta uma viagem de 3 dias pra Gramado')).toBe('viagem');
  });
});

describe('Contador por trás da IA', () => {
  it('detecta revisão de IRPF e DAS', () => {
    expect(detectarPedidoContador('quero que o contador revise meu imposto de renda')).toBe('revisao_irpf');
    expect(detectarPedidoContador('vocês fazem minha declaração do IRPF?')).toBe('revisao_irpf');
    expect(detectarPedidoContador('emitir meu DAS')).toBe('das_mei');
    expect(detectarPedidoContador('manda o boleto do MEI')).toBe('das_mei');
    expect(detectarPedidoContador('Gastei 50 no mercado')).toBeNull();
  });

  it('lembrete do DAS com os valores de 2026', () => {
    const msg = montarLembreteDasMei('Ana', 1).replace(/ /g, ' ');
    expect(msg).toContain('vence AMANHÃ');
    expect(msg).toContain('R$ 82,05');
    expect(msg).toContain('R$ 86,05');
    expect(msg).toContain('R$ 87,05');
    expect(msg).toContain('emitir meu DAS');
  });
});

describe('Bom dia em áudio', () => {
  it('roteiro curto, falado e com o essencial', () => {
    const r = montarRoteiroAudioMatinal({
      primeiroNome: 'Ana',
      saldoMes: 1200,
      saiuMes: 800,
      contasHoje: [{ descricao: 'Internet', valor: 99.9 }],
      contasAmanha: 1,
      compromissosHoje: ['às 14:00, dentista'],
      limiteDiario: 100,
    });
    expect(r).toContain('Bom dia, Ana');
    expect(r).toContain('Internet');
    expect(r).toContain('limite pra hoje');
    expect(r).not.toMatch(/[*_]/);
    expect(r.length).toBeLessThan(600);
  });
});

describe('Entrevista de cadastro', () => {
  it('pedido não vira resposta de ocupação (caso real: "me envie em audio" virou CLT)', async () => {
    const { pareceRespostaOcupacaoOnboarding } = await import('./financas-pessoais-parametrizacao');
    expect(pareceRespostaOcupacaoOnboarding('me envie em audio')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('manda em áudio')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('monta uma viagem')).toBe(false);
    // Respostas de verdade continuam valendo
    expect(pareceRespostaOcupacaoOnboarding('sou empreendedor, pj')).toBe(true);
    expect(pareceRespostaOcupacaoOnboarding('Empresário, Autonomo')).toBe(true);
    expect(pareceRespostaOcupacaoOnboarding('Professora')).toBe(true);
    expect(pareceRespostaOcupacaoOnboarding('Analista financeiro')).toBe(true);
  });
});

describe('IRPF na fatura', () => {
  it('farmácia não deduz, nem pelo nome da rede; dentista deduz', async () => {
    const { avaliarDespesaDedutivelIrpf } = await import('./financas-pessoais-irpf');
    expect(avaliarDespesaDedutivelIrpf('DROGASIL', 'Saúde').dedutivel).toBe(false);
    expect(avaliarDespesaDedutivelIrpf('RAIA DROGASIL SA', 'Saúde').dedutivel).toBe(false);
    expect(avaliarDespesaDedutivelIrpf('CLINICA ODONTO SORRISO', 'Saúde').dedutivel).toBe(true);
  });
});

describe('Fatura e caçador de economia', () => {
  it('reconhece fatura pela legenda ou nome do arquivo', () => {
    expect(pareceFaturaCartao('📄 Fatura Nubank novembro.pdf')).toBe(true);
    expect(pareceFaturaCartao('📷 Imagem', 'fatura-itau.jpg')).toBe(true);
    expect(pareceFaturaCartao('📄 RECIBO PSICOLOGA.pdf')).toBe(false);
    expect(pareceFaturaCartao('https://api.cpsadmin.com.br/print/boleto?id=1', 'boleto.pdf')).toBe(false);
  });

  it('não confunde boleto de internet/serviço com fatura de cartão de crédito', () => {
    const textoBoleto = `Sua Fatura da BELTRAONET chegou!
Vencimento 10/12/2026
00190.00009 03076.620008 01140.859172 5 16560000011499
Beneficiário BELTRÃONET Telecom
Data do Documento 30/11/2026 Nosso Número 30766200001140859`;
    expect(pareceDocumentoBoleto(textoBoleto, '', 'boleto.pdf')).toBe(true);

    const textoCartao = `Fatura do Cartão de Crédito Nubank
Limite total R$ 8.000,00 Limite disponível R$ 5.200,00
Pagamento mínimo R$ 420,00
00190.00009 03076.620008 01140.859172 5 16560000011499`;
    expect(pareceDocumentoBoleto(textoCartao, 'Fatura Nubank', 'fatura.pdf')).toBe(false);
  });

  it('classifica provedores de internet e telecom em Contas Fixas e não em Lazer', () => {
    expect(classificarCategoriaFatura('BELTRAONET Telecom')).toBe('Contas Fixas');
    expect(classificarCategoriaFatura('Internet 1000 Mbps Fibra')).toBe('Contas Fixas');
    expect(classificarCategoriaFatura('CLARO MOVEL')).toBe('Contas Fixas');
    expect(classificarCategoriaFatura('NETFLIX.COM')).toBe('Lazer');
  });

  it('reconhece extrato bancário transcrito de PDF em imagem (Caixa)', async () => {
    const { parseTextoExtratoPdfPf } = await import('./financas-pessoais-wealth');
    const txtCaixa = `CAIXA
Extrato por período
Período dos lançamentos 01/11/2026 até 30/11/2026
SALDO ANTERIOR R$ 725,76 D
10/11/2026 - 00:00:00 000000 SALDO DIA 0,00 C 734,84 D
10/11/2026 - 05:13:55 369639 DEBITO CAPITALIZACAO 80,00 D 654,84 D
06/11/2026 - 18:22:36 061822 CRED PIX CHAVE Mauricio Matheus C 323,84 C 1.650,86 C`;

    expect(pareceExtratoBancario(txtCaixa, '📄 Comprovante_2026-12-01_144101.pdf', 'Comprovante_2026-12-01_144101.pdf')).toBe(true);
    const trans = parseTextoExtratoPdfPf(txtCaixa);
    expect(trans).toHaveLength(2);
    expect(trans[0]).toMatchObject({ data: '2026-11-10', tipo: 'despesa', valor: 80 });
    expect(trans[1]).toMatchObject({ data: '2026-11-06', tipo: 'receita', valor: 323.84 });
  });

  it('caçador entende os pedidos de economia', () => {
    expect(detectarPedidoCacadorAssinaturas('acha um plano mais barato pra minha internet')).toBe(true);
    expect(detectarPedidoCacadorAssinaturas('como reduzir minhas contas?')).toBe(true);
    expect(detectarPedidoCacadorAssinaturas('onde posso economizar')).toBe(true);
  });
});
