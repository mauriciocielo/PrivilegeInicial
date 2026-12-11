// Casos reais da auditoria de todas as conversas do Léo (30/11 a 02/12/2026).
// Todo erro encontrado pela sentinela entra aqui antes de ser marcado como resolvido.
import { describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));

import {
  extrairCodigoPagamento,
  linhaDigitavelValida,
  mensagemNaoEhLancamento,
  VALOR_BOLETO_MAXIMO_SEM_CONFIRMAR,
  vencimentoPlausivel,
} from './leo-premium-dia';
import { pareceDocumentoFiscalParaAnexar, textoPareceNotaFiscal } from './financas-pessoais-irpf';
import { interpretarCorrecaoValor } from './leo-correcao-valor';
import { corrigirDataInvertidaExtrato } from './financas-pessoais-extrato';
import { dataLancamentoItemFatura, descricaoItemFatura, extrairVencimentoFatura } from './financas-pessoais-fatura';
import { limiteLancamentoSemConfirmar } from './leo-intencao';
import { problemaNoLancamento } from './leo-sentinela';
import { iaAnunciaAcaoQueNaoFez } from './financas-pessoais-aprendizado';
import { pareceRespostaRendaOnboarding, pareceRespostaOcupacaoOnboarding } from './financas-pessoais-parametrizacao';
import { descricaoLancamentoSuspeita, detectarAnomaliasConversa } from './leo-sentinela';
import { extrairNumeroValor, parseValorBR } from './valor-br';
import { interpretarCorrecaoLancamento, pareceExplicacaoDeValor } from './leo-intencao';
import { interpretarRespostaCategoria, pedidoConfirmacaoRenda, RENDA_MINIMA_PLAUSIVEL } from './financas-pessoais';
import { extrairOcupacaoOnboardingTexto, extrairRendaEDiaOnboardingTexto } from './financas-pessoais-premium';

describe('Número na mensagem não é gasto (casos reais)', () => {
  it('perguntas, pedidos, correções e resumos com número não viram gasto', () => {
    for (const t of [
      'E 220 ou 110?',
      'Esse mês eu só gastei 5,00. Não teve mais gastos além disso',
      'Eu quero que você apague os gastos de 14,00 só tem um gasto o mês todo de 5,00',
      'agende um pagamento do eletrecista para semana que vem de 150 reais',
      'Agende um teste hoje às 14hr',
      'o valor é 2.293,4',
      '3000 varia os dias, mas dentre a primeira sexta do mês',
      '📄 Comprovante_2026-12-01_144101.pdf',
      'Não teve gasto de 14 reais, mas amanhã haverá corte de cabelo na barbearia às 11:15',
      'O valor de 14,00 de hoje; tem que cancelar, não ocorreu',
      'quanto gastei dia 15?',
      'me mostra os gastos de 2025',
      'editar o lançamento de 50 para mercado',
    ]) {
      expect(mensagemNaoEhLancamento(t), t).toBe(true);
    }
  });

  it('gasto e receita de verdade continuam sendo anotados', () => {
    for (const t of [
      'Gastei 1.500 no aluguel',
      'gastei 50 em mercado',
      '50,00 combustivel',
      'Paguei 5 reais de multa de trânsito',
      'Almoço 45 no pix pela Conta Sicredi',
      'Uber 23,50',
      'Mercado 85',
      'Recebi 3000 de salário',
      'Lança 50 de mercado',
      'Pix de 120 pro João do conserto',
    ]) {
      expect(mensagemNaoEhLancamento(t), t).toBe(false);
    }
  });
});

describe('Caso Yasmin (04/12): explicação e reclamação não viram lançamento', () => {
  it('reclamação, correção e pedido de remoção', () => {
    for (const t of [
      'Os 240,00 da caixinha vc desconsidera porque eu não mexo no valor, e vc somou duas vezes o meu salario',
      'Vc somou duas vezes o meu salário',
      'Tira o valor de 1.499.43 das entradas',
      'tira 240 das receitas',
      'retira o lançamento de 161',
      'Ficou todo errado no sistema',
      'você lançou 50 errado',
      'desconsidera os 240',
      'Porque a entrada total ficou de 3.399,86?',
    ]) {
      expect(mensagemNaoEhLancamento(t), t).toBe(true);
    }
  });
  it('entende o pedido de correção', () => {
    const c = (t: string) => interpretarCorrecaoLancamento(t, extrairNumeroValor(t));
    expect(c('Tira o valor de 1.499.43 das entradas')).toEqual({ acao: 'remover', valor: 1499.43, tipo: 'receita' });
    expect(c('retira 240 dos gastos')).toEqual({ acao: 'remover', valor: 240, tipo: 'despesa' });
    expect(c('apaga o de 50')).toEqual({ acao: 'remover', valor: 50, tipo: undefined });
    expect(c('Vc somou duas vezes o meu salário')).toEqual({ acao: 'duplicado', tipo: 'receita', termo: 'salário' });
    expect(c('o mercado ficou duplicado')).toEqual({ acao: 'duplicado', tipo: undefined, termo: 'mercado' });
    expect(c('Porque a entrada total ficou de 3.399,86?')).toBeNull();
    expect(c('gastei 50 no mercado')).toBeNull();
    expect(c('paguei duas vezes o estacionamento, 10 cada')).toBeNull();
  });
  it('explicação de valor já mandado', () => {
    for (const t of ['161,00 foi pra contas', '240,00 que foi pra caixinha', '1.499,43 do salário , mais 161,00 e 240,00 que foi para a caixinha']) {
      expect(pareceExplicacaoDeValor(t), t).toBe(true);
    }
    for (const t of ['gastei 161 nas contas', 'Uber 7,94', 'mais 20 de uber', 'recebi 240 que foi da venda']) {
      expect(pareceExplicacaoDeValor(t), t).toBe(false);
    }
  });
  it('"8 conta fixa" responde a pergunta de categoria', () => {
    expect(interpretarRespostaCategoria('8 conta fixa')).toBe('Contas Fixas');
    expect(interpretarRespostaCategoria('6) lazer')).toBe('Lazer');
    expect(interpretarRespostaCategoria('8')).toBe('Contas Fixas');
    expect(interpretarRespostaCategoria('161,00 contas fixas')).toBeNull();
  });
  it('caso Falkoski (04/12): "Boa tard3" não é R$ 3; "10" é Outros', () => {
    expect(extrairNumeroValor('Boa tard3')).toBe(0);
    expect(extrairNumeroValor('codigo abc123')).toBe(0);
    expect(extrairNumeroValor('R$50 no mercado')).toBe(50);
    expect(extrairNumeroValor('Uber 23,50')).toBe(23.5);
    expect(interpretarRespostaCategoria('10')).toBe('Outros');
    expect(interpretarRespostaCategoria('9')).toBe('Juros');
  });
  it('"duas vezes" não é R$ 2', () => {
    expect(extrairNumeroValor('Vc somou duas vezes o meu salário')).toBe(0);
    expect(extrairNumeroValor('paguei duas parcelas')).toBe(0);
    expect(extrairNumeroValor('gastei cinquenta reais')).toBe(50);
  });
});

describe('Não ser burro (10/12): travas gerais', () => {
  it('reclamação do valor nunca vira lançamento', () => {
    for (const t of ['Não é 61.270.000,11', 'Erro no valor', 'Valor errado', 'não é esse valor', 'valor absurdo']) {
      expect(mensagemNaoEhLancamento(t), t).toBe(true);
    }
    expect(mensagemNaoEhLancamento('gastei 50 no mercado')).toBe(false);
  });
  it('limite de valor: 10x a renda, nunca menos de R$ 50 mil', () => {
    expect(limiteLancamentoSemConfirmar(8173)).toBe(81730);
    expect(limiteLancamentoSemConfirmar(0)).toBe(50000);
    expect(61270000.11).toBeGreaterThan(limiteLancamentoSemConfirmar(8173));
  });
  it('sentinela pega valor absurdo e extrato com data fora do lugar', () => {
    const em = new Date('2026-12-11T02:24:34Z');
    expect(problemaNoLancamento({ valor: 61270000.11, data: '2034-04-08', origem: 'boleto_whatsapp', created_at: em }, 8173)).toBe('valor_absurdo');
    expect(problemaNoLancamento({ valor: 2094.32, data: '2026-01-12', origem: 'extrato', created_at: em }, 6000)).toBe('data_suspeita');
    expect(problemaNoLancamento({ valor: 2094.32, data: '2026-12-01', origem: 'extrato', created_at: em }, 6000)).toBeNull();
    // Fatura com compra parcelada antiga é normal; parcela de dívida no futuro também
    expect(problemaNoLancamento({ valor: 300, data: '2026-03-02', origem: 'fatura_cartao', created_at: em }, 6000)).toBeNull();
    expect(problemaNoLancamento({ valor: 2294.4, data: '2028-11-07', origem: 'divida:x', created_at: em }, 6000)).toBeNull();
  });
  it('sentinela entende as reclamações da Elizabete como correção', () => {
    const t0 = new Date('2026-12-10T22:39:03Z').getTime();
    const m = (s: number, fromMe: boolean, texto: string) => ({ fromMe, texto, em: new Date(t0 + s * 1000) });
    const a = detectarAnomaliasConversa([
      m(0, true, '🧾 *Boleto guardado e lançado no sistema*\n• *Valor:* R$ 61.270.000,11'),
      m(129, false, 'Erro no valor'),
      m(130, true, 'Me informe o valor correto.'),
      m(145, false, 'Não é 61.270.000,11'),
    ]);
    expect(a.filter((x) => x.tipo === 'correcao_cliente').length).toBe(2);
  });
});

describe('Caso Maurício (10/12): fatura importada "não lançou" (entrou nas datas das compras)', () => {
  it('lê o vencimento da fatura', () => {
    expect(extrairVencimentoFatura('Resumo da fatura\nVencimento: 10/12/2026\nTotal R$ 2.050,28')).toBe('2026-12-10');
    expect(extrairVencimentoFatura('Data de vencimento 05/01/2027')).toBe('2027-01-05');
    expect(extrairVencimentoFatura('Vence em 10.12.26')).toBe('2026-12-10');
    expect(extrairVencimentoFatura('Fatura de novembro sem data')).toBe('');
  });
  it('a compra entra no vencimento, com a data original na descrição e o cartão', () => {
    expect(dataLancamentoItemFatura('2026-10-30', '2026-12-10')).toBe('2026-12-10');
    expect(dataLancamentoItemFatura('2026-10-30', '')).toBe('2026-10-30');
    expect(
      descricaoItemFatura({ descricao: 'POSTO ALFA', parcela: '', cartaoNome: 'Evolua', dataCompra: '2026-11-02', vencimentoFatura: '2026-12-10' })
    ).toBe('POSTO ALFA (compra 02/11) · Evolua');
    expect(descricaoItemFatura({ descricao: 'LOJA', parcela: '2/10', dataCompra: '2026-11-02', vencimentoFatura: '' })).toBe('LOJA (2/10)');
  });
  it('sentinela não estranha a fatura no vencimento', () => {
    const em = new Date('2026-12-05T12:00:00Z');
    expect(problemaNoLancamento({ valor: 249.46, data: '2027-01-05', origem: 'fatura_cartao', created_at: em }, 6000)).toBeNull();
    expect(problemaNoLancamento({ valor: 249.46, data: '2027-06-05', origem: 'fatura_cartao', created_at: em }, 6000)).toBe('data_suspeita');
  });
});

describe('Caso Maurício (10/12): extrato de dezembro caiu em outros meses', () => {
  const texto = '01/12 CRÉD.FL.PG.SALÁ.INT 2.094,32 C\n03/12 PIX.EMIT.OUT IF-MSM 470,00 D\n07/12 PIX RECEB.OUTRA IF 3.776,73 C';
  it('desinverte dia e mês quando o texto do extrato mostra o contrário', () => {
    expect(corrigirDataInvertidaExtrato('2026-01-12', texto)).toBe('2026-12-01');
    expect(corrigirDataInvertidaExtrato('2026-03-12', texto)).toBe('2026-12-03');
    expect(corrigirDataInvertidaExtrato('2026-07-12', texto)).toBe('2026-12-07');
  });
  it('não mexe em data certa nem em dia acima de 12', () => {
    expect(corrigirDataInvertidaExtrato('2026-12-01', texto)).toBe('2026-12-01');
    expect(corrigirDataInvertidaExtrato('2026-11-15', '15/11 MERCADO 50,00 D')).toBe('2026-11-15');
    // As duas formas aparecem: fica como a IA leu
    expect(corrigirDataInvertidaExtrato('2026-01-12', '12/01 A 10,00\n01/12 B 20,00')).toBe('2026-01-12');
  });
});

describe('Caso Elizabete (10/12): nota fiscal lida como boleto de R$ 61 milhões', () => {
  const chaveNota = '41084032209350502000117000000000043326127000011';
  it('chave de 47 dígitos sem dígito verificador de boleto não é boleto', () => {
    expect(linhaDigitavelValida(chaveNota)).toBe(false);
    expect(extrairCodigoPagamento(`📄 ${chaveNota}QT6.pdf`)).toBeNull();
    // Boletos reais continuam valendo (Itaú, BB, Caixa)
    expect(linhaDigitavelValida('34191.09008 63571.277308 71444.640008 1 95810000245050')).toBe(true);
    expect(linhaDigitavelValida('00190.00009 03076.620008 01140.859172 5 16560000011499')).toBe(true);
    expect(linhaDigitavelValida('10498.18824 62002.133544 70626.002185 7 00000000000000')).toBe(true);
  });
  it('vencimento em 2034 não é plausível', () => {
    const hoje = new Date('2026-12-10T12:00:00Z');
    expect(vencimentoPlausivel('2034-04-08', hoje)).toBe(false);
    expect(vencimentoPlausivel('2027-01-10', hoje)).toBe(true);
    expect(VALOR_BOLETO_MAXIMO_SEM_CONFIRMAR).toBeLessThan(61270000.11);
  });
  it('PDF logo depois do pedido da NFS-e é a nota, não boleto', () => {
    const pdf = 'data:application/pdf;base64,AAAA';
    expect(pareceDocumentoFiscalParaAnexar({ texto: `📄 ${chaveNota}QT6.pdf`, mediaUrl: pdf })).toBe(false);
    expect(pareceDocumentoFiscalParaAnexar({ texto: `📄 ${chaveNota}QT6.pdf`, mediaUrl: pdf, aguardandoNota: true })).toBe(true);
    expect(pareceDocumentoFiscalParaAnexar({ texto: '📄 boleto.pdf', mediaUrl: pdf, aguardandoNota: true })).toBe(false);
  });
  it('reconhece a NFS-e pelo conteúdo do PDF, mesmo sem pedido e com nome de arquivo numérico', () => {
    const pdf = 'data:application/pdf;base64,AAAA';
    const danfse = 'DANFSe v1.0\nDocumento Auxiliar da NFS-e\nChave de Acesso da NFS-e 4108403...\nPRESTADOR DO SERVIÇO\nCLINICA EXEMPLO LTDA\nTOMADOR DO SERVIÇO\nFULANA DE TAL\nValor do Serviço R$ 180,00';
    expect(textoPareceNotaFiscal(danfse)).toBe(true);
    expect(pareceDocumentoFiscalParaAnexar({ texto: `📄 ${chaveNota}QT6.pdf`, mediaUrl: pdf, textoPdf: danfse })).toBe(true);
    // Boleto continua boleto, mesmo citando "nota fiscal" no campo de instruções
    const boleto = 'Banco Exemplo | 34191.09008 63571.277308 71444.640008 1 95810000245050\nBeneficiário EXEMPLO LTDA\nNosso Número 123\nPagável em qualquer banco\nInstruções: referente à nota fiscal 123';
    expect(textoPareceNotaFiscal(boleto)).toBe(false);
    expect(pareceDocumentoFiscalParaAnexar({ texto: '📄 documento.pdf', mediaUrl: pdf, textoPdf: boleto })).toBe(false);
    expect(textoPareceNotaFiscal('')).toBe(false);
  });
  it('as respostas dela corrigem o valor em vez de lançar outro gasto', () => {
    expect(interpretarCorrecaoValor('Erro no valor')).toEqual({ novoValor: 0, valorNegado: 0 });
    expect(interpretarCorrecaoValor('Não é 61.270.000,11')).toEqual({ novoValor: 0, valorNegado: 61270000.11 });
    expect(interpretarCorrecaoValor('Valor errado')).toEqual({ novoValor: 0, valorNegado: 0 });
    expect(interpretarCorrecaoValor('não é 61.270.000,11, é 250')).toEqual({ novoValor: 250, valorNegado: 61270000.11 });
    expect(interpretarCorrecaoValor('o valor é 250,00')).toEqual({ novoValor: 250, valorNegado: 0 });
    expect(interpretarCorrecaoValor('valor certo R$ 1.250,90')).toEqual({ novoValor: 1250.9, valorNegado: 0 });
    // Não sequestra lançamentos e perguntas
    expect(interpretarCorrecaoValor('gastei 50 no mercado')).toBeNull();
    expect(interpretarCorrecaoValor('qual o valor da fatura?')).toBeNull();
    expect(interpretarCorrecaoValor('valor do aluguel 1500')).toBeNull();
  });
});

describe('Caso Elizabete (06/12): cadastro', () => {
  it('"Renda média 8.173,00 dia 30" é R$ 8.173 no dia 30 (o "dia" de "média" não é o dia)', () => {
    expect(extrairRendaEDiaOnboardingTexto('renda média 8.173,00 dia 30')).toEqual({ rendaMensal: 8173, diaPagamento: 30 });
    expect(extrairRendaEDiaOnboardingTexto('ganho em média 4.500 todo dia 5')).toEqual({ rendaMensal: 4500, diaPagamento: 5 });
    expect(extrairNumeroValor('média 8.173 por mês')).toBe(8173);
  });
  it('renda abaixo de R$ 300 pede confirmação em vez de gravar', () => {
    expect(RENDA_MINIMA_PLAUSIVEL).toBe(300);
    expect(pedidoConfirmacaoRenda(173)).toMatch(/R\$\s173,00/);
  });
  it('resposta completa em linhas: servidora, renda e bancos', () => {
    const msg = 'Servidora pública estadual\n8.173,00\nSicoob caixa e BB';
    const ocup = extrairOcupacaoOnboardingTexto(msg);
    expect(ocup.empregoTipo).toBe('servidor');
    expect(ocup.empregoCargo).toBe('Servidora pública estadual');
    expect(pareceRespostaRendaOnboarding(msg)).toBe(true);
    expect(extrairRendaEDiaOnboardingTexto(msg.toLowerCase()).rendaMensal).toBe(8173);
    expect(extrairOcupacaoOnboardingTexto('Sou CLT, vendedor de materiais de construção').empregoTipo).toBe('clt');
  });
});

describe('Cadastro: resposta de renda do João', () => {
  it('"3000 varia os dias, mas dentre a primeira sexta do mês" é resposta de renda', () => {
    expect(pareceRespostaRendaOnboarding('3000 varia os dias, mas dentre a primeira sexta do mês')).toBe(true);
    expect(pareceRespostaRendaOnboarding('Ganho 4.500 todo dia 5')).toBe(true);
    expect(pareceRespostaRendaOnboarding('Vendi 850 pro Marcos pra receber dia 20')).toBe(false);
  });

  it('pedido no meio do cadastro não vira profissão', () => {
    expect(pareceRespostaOcupacaoOnboarding('me envie em audio')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('editar o lançamento para mercado')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('Sou CLT, vendedor de materiais de construção')).toBe(true);
  });
});

describe('IA anunciando ação que não fez (casos reais)', () => {
  it('pega os anúncios falsos', () => {
    for (const t of [
      '✅ *Alerta de preço cancelado!*\nSe precisar de outra pesquisa, é só falar.',
      '🧾 *Gasto cancelado*\n• Valor: R$ 2.293,40\n\nO registro foi removido do seu balanço.',
      '✅ Fatura registrada no seu histórico. Se precisar de algo mais, é só falar!',
      'Pronto, já agendei pra você.',
    ]) {
      expect(iaAnunciaAcaoQueNaoFez(t), t).toBe(true);
    }
  });
  it('não bloqueia explicações', () => {
    expect(iaAnunciaAcaoQueNaoFez('Você tem 3 contas registradas para dezembro, somando R$ 900.')).toBe(false);
    expect(iaAnunciaAcaoQueNaoFez('A Pizzaria Luthi abre às 19h e o rodízio custa em média R$ 50.')).toBe(false);
  });
});

describe('Valor digitado no painel (casos reais da Karen e da Elizabete)', () => {
  it('lê o formato brasileiro', () => {
    expect(parseValorBR('2.290,70')).toBe(2290.7);
    expect(parseValorBR('8.000')).toBe(8000);
    expect(parseValorBR('8.150')).toBe(8150);
    expect(parseValorBR('1.234.567,89')).toBe(1234567.89);
    expect(parseValorBR('99,90')).toBe(99.9);
    expect(parseValorBR('8.15')).toBe(8.15);
    expect(parseValorBR('R$ 50')).toBe(50);
    expect(parseValorBR('')).toBe(0);
    expect(parseValorBR('abc')).toBe(0);
  });
});

describe('Sentinela', () => {
  const t0 = new Date('2026-12-02T00:10:00Z').getTime();
  const m = (min: number, fromMe: boolean, texto: string) => ({ fromMe, texto, em: new Date(t0 + min * 60000) });

  it('acha os erros da conversa do Emanuel', () => {
    const a = detectarAnomaliasConversa([
      m(0, false, 'Não teve gasto de 14 reais, mas amanhã haverá corte de cabelo na barbearia às 11:15'),
      m(0.1, true, '✅ *Gasto pessoal anotado!*\n• *Valor:* R$ 14,00'),
      m(1, false, 'Eu quero que você apague os gastos de 14,00'),
      m(1.1, true, 'Vou chamar alguém da nossa equipe, que te responde por aqui mesmo!'),
      m(2, false, 'Eu quero que você apague os gastos de 14,00'),
    ]);
    const tipos = a.map((x) => x.tipo);
    expect(tipos).toContain('gasto_suspeito');
    expect(tipos).toContain('resposta_proibida');
    expect(tipos).toContain('repeticao');
  });

  it('cliente dizendo "não" logo depois de uma resposta é correção', () => {
    const a = detectarAnomaliasConversa([m(0, false, 'Grava na agenda'), m(0.1, true, '📍 Anotado na agenda'), m(1, false, 'não')]);
    expect(a.map((x) => x.tipo)).toEqual(['correcao_cliente']);
  });

  it('conversa normal não gera alerta', () => {
    expect(
      detectarAnomaliasConversa([
        m(0, false, 'Gastei 50 no mercado'),
        m(0.1, true, '✅ *Gasto pessoal anotado!*\n• *Valor:* R$ 50,00'),
        m(5, false, 'Meu resumo do mês'),
        m(5.1, true, '💰 *Resumo Financeiro Pessoal*'),
      ])
    ).toEqual([]);
  });

  it('descrição de lançamento estranha', () => {
    expect(descricaoLancamentoSuspeita('Hoje tem gravação no alagado de uma casa, às :30')).toBe(true);
    expect(descricaoLancamentoSuspeita('Agende um pagamento do eletrecista para semana que vem de')).toBe(true);
    expect(descricaoLancamentoSuspeita('E ou 110?')).toBe(true);
    expect(descricaoLancamentoSuspeita('Mercado')).toBe(false);
    expect(descricaoLancamentoSuspeita('Multa de trânsito')).toBe(false);
  });
});
