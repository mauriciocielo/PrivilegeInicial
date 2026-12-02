// Banco de pedidos de nota pelo WhatsApp: como o cliente escreve de verdade e o que o robô precisa entender.
// Valor errado aqui vira nota fiscal com valor errado: todo caso real que falhar entra aqui antes da correção.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../prisma', () => ({ default: {} }));
vi.mock('../ai-provider', () => ({ generateText: async () => ({ text: null }) }));

import { interpretarComandoEmissaoNfse, interpretarFichaEscritaNfse } from './whatsapp-emissor-bot';

describe('Ficha escrita (modelo que o Léo manda)', () => {
  it('lê CNPJ, valor com centavos, descrição e e-mail', () => {
    const p = interpretarFichaEscritaNfse(
      'Emitir nota\nCNPJ ou CPF do cliente: 12.345.678/0001-90\nValor: R$ 1.500,00\nDescrição do serviço: Manutenção elétrica\nE-mail: Financeiro@Cliente.com.br'
    );
    expect(p).toMatchObject({
      valor: 1500,
      documento: '12345678000190',
      descricao: 'Manutenção elétrica',
      email: 'financeiro@cliente.com.br',
    });
  });

  it('milhar sem centavos não vira centavos ("Valor: 2.500" é R$ 2.500,00)', () => {
    expect(interpretarFichaEscritaNfse('Emitir nota\nCNPJ: 12.345.678/0001-90\nValor: 2.500')?.valor).toBe(2500);
    expect(interpretarFichaEscritaNfse('Emitir nota\nCNPJ: 12.345.678/0001-90\nValor: R$ 12.500')?.valor).toBe(12500);
  });

  it('valores simples', () => {
    expect(interpretarFichaEscritaNfse('Emitir nota\nCPF: 060.749.539-10\nValor: 350')?.valor).toBe(350);
    expect(interpretarFichaEscritaNfse('Emitir nota\nCPF: 060.749.539-10\nValor: 99,90')?.valor).toBe(99.9);
    expect(interpretarFichaEscritaNfse('Emitir nota\nCPF: 060.749.539-10\nValor: R$ 1.234.567,89')?.valor).toBe(1234567.89);
  });

  it('boleto e Pix não viram pedido de nota', () => {
    expect(interpretarFichaEscritaNfse('Boleto da Copel\nValor: 230,00\nVencimento: 10/12')).toBeNull();
    expect(interpretarFichaEscritaNfse('Cliente: Mercado\nValor: 50\nfatura do cartão')).toBeNull();
  });
});

describe('Pedido livre (texto ou áudio transcrito)', () => {
  it('"emite uma nota de 2500 para Condomínio Solaris referente a manutenção"', () => {
    const p = interpretarComandoEmissaoNfse('Emite uma nota de 2500 para Condomínio Solaris referente a manutenção');
    expect(p).toMatchObject({ valor: 2500, tomadorBusca: 'Condomínio Solaris', descricao: 'manutenção' });
  });

  it('valor com milhar e centavos', () => {
    expect(interpretarComandoEmissaoNfse('tira uma nota de R$ 3.200,50 pro João da Silva')?.valor).toBe(3200.5);
  });

  it('CNPJ antes do valor não contamina o valor', () => {
    const p = interpretarComandoEmissaoNfse('emitir nota para 12.345.678/0001-90 de 2.500,00 referente a consultoria');
    expect(p?.valor).toBe(2500);
    expect(p?.documento).toBe('12345678000190');
  });

  it('CPF antes do valor não contamina o valor', () => {
    expect(interpretarComandoEmissaoNfse('gerar nota pra 060.749.539-10 no valor de 800')?.valor).toBe(800);
  });

  it('data antes do valor não contamina o valor', () => {
    expect(interpretarComandoEmissaoNfse('emitir nota de 01/12 para Padaria Pão Bom no valor de 450')?.valor).toBe(450);
  });

  it('mensagem sem pedido de nota não é pedido', () => {
    expect(interpretarComandoEmissaoNfse('gastei 50 no mercado')).toBeNull();
    expect(interpretarComandoEmissaoNfse('quanto custa emitir nota?')).toBeNull();
  });
});
