import { describe, expect, it } from 'vitest';
import { ehRotaPublica } from './rotas-publicas';
import {
  DIAS_BONUS_INDICADO_PF,
  DIAS_BONUS_INDICADOR_PF,
  PLANOS_PF,
  PRECO_ANUAL_MENSAL_PF,
  PRECO_ANUAL_TOTAL_PF,
  PRECO_MENSAL_PF,
} from './financas-pessoais-assinaturas';
import { inferirCategoria } from './financas-pessoais';
import {
  TETO_MEI_2026,
  TETO_MEI_PROXIMO_ANO,
  calcularScoreSaudeEPrevisao,
  detectarContaOuCartaoNoTexto,
  detectarEscopoPfOuPj,
  extrairOcupacaoOnboardingTexto,
  extrairParcelasRestantesTexto,
  extrairRendaEDiaOnboardingTexto,
  extrairTermoAprendizado,
  gerarPayloadPixEmvCopiaECola,
  gerarSugestoesTempoReal,
  montarMensagemCobrancaCliente,
  obterTetoMeiPorAno,
  parseListaContasFixasTexto,
} from './financas-pessoais-premium';
import { cleanTextForSpeech } from './voice-assistant';
import {
  WHATSAPP_COMERCIAL_PRIVILEGE,
  montarLinkWhatsAppComercial,
} from './oportunidades-privilege';
import {
  gerarPdfDossieContabilPj,
  gerarPdfOrcamentoOuReciboPj,
  gerarPdfResumoMensalPf,
} from './financas-pessoais-pdf';

describe('Rotas públicas (sem login)', () => {
  it('libera /financas-pessoais sem pedir login e protege áreas internas', () => {
    expect(ehRotaPublica('/financas-pessoais')).toBe(true);
    expect(ehRotaPublica('/financas-pessoais?ref=TESTE')).toBe(true);
    expect(ehRotaPublica('/cliente/dashboard3')).toBe(false);
    expect(ehRotaPublica('/cliente/financas-pessoais')).toBe(false);
  });
});

describe('Preços PF e Indique e Ganhe', () => {
  it('mantém preços oficiais (R$ 39,90 mensal / R$ 29,90 anual = R$ 358,80/ano)', () => {
    expect(PRECO_MENSAL_PF).toBe(39.9);
    expect(PRECO_ANUAL_MENSAL_PF).toBe(29.9);
    expect(PRECO_ANUAL_TOTAL_PF).toBe(358.8);
    expect(PLANOS_PF.mensal.valorMensal).toBe(39.9);
    expect(PLANOS_PF.anual.valorMensal).toBe(29.9);
    expect(DIAS_BONUS_INDICADO_PF).toBe(7);
    expect(DIAS_BONUS_INDICADOR_PF).toBe(30);
  });
});

describe('Inferência de Categorias PF', () => {
  it('não confunde "gastei" com "gás" e classifica alimentação corretamente', () => {
    expect(inferirCategoria('Gastei 10 reais em alimentação', 'despesa')).toBe('Alimentação');
    expect(inferirCategoria('Gastei 85 no mercado no pix', 'despesa')).toBe('Alimentação');
    expect(inferirCategoria('Paguei 250 de consulta médica', 'despesa')).toBe('Saúde');
    expect(inferirCategoria('Recebi 5000 de salário', 'receita')).toBe('Salário / Pró-labore');
  });
});

describe('Score de Saúde Financeira + IA Ativa em Tempo Real', () => {
  it('calcula score alto e sugere aporte quando há sobra projetada', () => {
    const score = calcularScoreSaudeEPrevisao({
      entrou: 10000,
      saiu: 5000,
      totalAtivos: 30000,
      totalDividas: 0,
      metasEstouradas: 0,
      recorrenciasPendentes: [{ tipo: 'despesa', valor: 1000 }],
    });
    expect(score.score).toBeGreaterThanOrEqual(80);
    expect(score.nivel).toBe('Excelente');
    expect(score.previsaoFimMes).toBe(4000);

    const sugestoes = gerarSugestoesTempoReal({
      mes: '2026-11',
      entrou: 10000,
      saiu: 5000,
      porCategoria: [{ categoria: 'Alimentação', total: 1500 }],
      metas: [],
      scoreInfo: score,
      sonhos: [{ titulo: 'Reserva', valorAlvo: 50000, valorAtual: 20000, prazoData: '2027-12-01' }],
      totalAtivos: 30000,
      totalDividas: 0,
    });
    expect(sugestoes.some((s) => s.id.startsWith('aporte-sonho'))).toBe(true);
  });

  it('gera alerta quando meta ultrapassa 80% ou projeção fica negativa', () => {
    const score = calcularScoreSaudeEPrevisao({
      entrou: 3000,
      saiu: 3200,
      totalAtivos: 0,
      totalDividas: 8000,
      metasEstouradas: 1,
      recorrenciasPendentes: [{ tipo: 'despesa', valor: 800 }],
    });
    expect(score.score).toBeLessThan(40);
    expect(score.previsaoFimMes).toBe(-1000);

    const sugestoes = gerarSugestoesTempoReal({
      mes: '2026-11',
      entrou: 3000,
      saiu: 3200,
      porCategoria: [{ categoria: 'Alimentação', total: 1800 }],
      metas: [{ categoria: 'Alimentação', limiteMensal: 1000, gastoAtual: 1800, percentual: 180 }],
      scoreInfo: score,
      sonhos: [],
      totalAtivos: 0,
      totalDividas: 8000,
    });
    expect(sugestoes.some((s) => s.severidade === 'alerta')).toBe(true);
  });
});

describe('Voz natural PT-BR e Ofertas Comerciais Privilege', () => {
  it('formata valores, siglas e pausas para fala natural no WhatsApp', () => {
    const fala = cleanTextForSpeech('✅ *Gasto:* R$ 39,90/mês na NFS-e e IRPF');
    expect(fala).toContain('39 reais e 90 centavos por mês');
    expect(fala).toContain('nota fiscal de serviço');
    expect(fala).toContain('imposto de renda');
    expect(fala).not.toContain('*');
  });

  it('monta link comercial apontando para o WhatsApp 46 99980-0010', () => {
    expect(WHATSAPP_COMERCIAL_PRIVILEGE).toBe('5546999800010');
    const url = montarLinkWhatsAppComercial({
      tipo: 'consorcio',
      nome: 'João',
      valorInteresse: 200000,
    });
    expect(url).toContain('https://wa.me/5546999800010?text=');
  });
});

describe('Relatório PDF Mensal PF', () => {
  it('gera Data URL PDF válida com resumo e lançamentos', () => {
    const pdf = gerarPdfResumoMensalPf({
      mes: '2026-11',
      entrou: 5000,
      saiu: 2100,
      saldo: 2900,
      porCategoria: [{ categoria: 'Alimentação', total: 900 }],
      lancamentos: [
        {
          data: '2026-11-10',
          tipo: 'despesa',
          categoria: 'Alimentação',
          formaPagamento: 'PIX',
          descricao: 'Mercado',
          valor: 900,
        },
      ],
    });
    expect(pdf.startsWith('data:application/pdf;base64,')).toBe(true);
    expect(pdf.length).toBeGreaterThan(200);
  });
});

describe('Auto-aprendizado da IA (extração de termo)', () => {
  it('extrai a palavra-chave útil ignorando verbos e formas de pagamento', () => {
    expect(extrairTermoAprendizado('Paguei 80 pra Michelle no pix')).toBe('michelle');
    expect(extrairTermoAprendizado('Gastei 120 na Borracharia Central no cartão')).toBe('borracharia central');
  });
});

describe('Parser de lista de Contas Fixas com vencimento (caso real WhatsApp)', () => {
  it('extrai todos os itens com valor, aplica dia 10 global e avisa item sem valor', () => {
    const msgReal = [
      'Moto - 370',
      'Álbum - 184',
      'Penteadeira - 476',
      'Academia - 100',
      'Netflix - 30',
      'Internet - 50',
      'Seguro de vida -',
      'Crédito - 30',
      'Cílios- 90',
      'Todos com vencimentos pra dia 10',
    ].join('\n');

    const res = parseListaContasFixasTexto(msgReal);
    expect(res.temIndicadorVencimentoOuFixa).toBe(true);
    expect(res.diaPadrao).toBe(10);
    expect(res.itens).toHaveLength(8);
    expect(res.itens.every((i) => i.diaVencimento === 10)).toBe(true);
    expect(res.itens.reduce((a, i) => a + i.valor, 0)).toBe(1330);
    expect(res.semValor).toEqual(['Seguro de vida']);
  });

  it('distingue Contas a Pagar avulsas com Boleto, PIX, Crediário e Cartão por linha', () => {
    const msgPagar = [
      'Contas pra pagar esse mês:',
      'Moto - 370 boleto dia 10',
      'Penteadeira - 476 crediário dia 15',
      'Internet - 50 pix dia 5',
      'Netflix - 30 cartão dia 12',
    ].join('\n');

    const res = parseListaContasFixasTexto(msgPagar);
    expect(res.modo).toBe('pagar_avulso');
    expect(res.itens).toHaveLength(4);
    expect(res.itens[0]).toMatchObject({ descricao: 'Moto', valor: 370, diaVencimento: 10, formaPagamento: 'Boleto' });
    expect(res.itens[1]).toMatchObject({ descricao: 'Penteadeira', valor: 476, diaVencimento: 15, formaPagamento: 'Crediário' });
    expect(res.itens[2]).toMatchObject({ descricao: 'Internet', valor: 50, diaVencimento: 5, formaPagamento: 'PIX' });
    expect(res.itens[3]).toMatchObject({ descricao: 'Netflix', valor: 30, diaVencimento: 12, formaPagamento: 'Cartão de Crédito' });
  });

  it('detecta múltiplas contas correntes (Conta Cresol, Conta Sicredi) e cartões (Cartão Bradesco, Cartão Itaú) além de parcelas restantes', () => {
    expect(detectarContaOuCartaoNoTexto('Paguei 180 de luz no pix pela Conta Cresol')).toBe('Conta Cresol');
    expect(detectarContaOuCartaoNoTexto('Recebi 3200 na Conta Sicredi')).toBe('Conta Sicredi');
    expect(detectarContaOuCartaoNoTexto('Mercado 240 no Cartão Bradesco')).toBe('Cartão Bradesco');
    expect(detectarContaOuCartaoNoTexto('Jantar 145 no Cartão Itaú')).toBe('Cartão Itaú');

    expect(extrairParcelasRestantesTexto('Moto - 370 boleto 8x')).toBe(8);
    expect(extrairParcelasRestantesTexto('Penteadeira - 476 crediário faltam 5 parcelas')).toBe(5);

    const msgCompleta = [
      'Minhas contas fixas:',
      'Moto - 370 boleto Conta Cresol 8x dia 10',
      'Penteadeira - 476 crediário faltam 5 parcelas dia 15',
      'Netflix - 39,90 Cartão Itaú dia 12',
    ].join('\n');
    const parsed = parseListaContasFixasTexto(msgCompleta);
    expect(parsed.itens).toHaveLength(3);
    expect(parsed.itens[0]).toMatchObject({
      descricao: 'Moto',
      formaPagamento: 'Boleto',
      contaOuCartao: 'Conta Cresol',
      parcelasRestantes: 8,
    });
    expect(parsed.itens[1]).toMatchObject({
      descricao: 'Penteadeira',
      formaPagamento: 'Crediário',
      parcelasRestantes: 5,
    });
    expect(parsed.itens[2]).toMatchObject({
      descricao: 'Netflix',
      formaPagamento: 'Cartão de Crédito',
      contaOuCartao: 'Cartão Itaú',
    });
  });

  it('separa automaticamente gastos Pessoais (PF) vs. Empresa (PJ/MEI), monta mensagem de cobrança e gera PDF de Orçamento/Recibo', () => {
    expect(detectarEscopoPfOuPj('Mercado de casa 180 no Cartão Bradesco')).toBe('pf');
    expect(detectarEscopoPfOuPj('PJ: paguei 450 de fornecedor pela Conta Sicredi')).toBe('pj');
    expect(detectarEscopoPfOuPj('Paguei 380 de DAS MEI da empresa')).toBe('pj');

    const msgCob = montarMensagemCobrancaCliente({
      clienteNome: 'Marcos',
      valor: 850,
      descricao: 'Manutenção elétrica',
      dataVencimento: '2026-12-15',
      empresaNome: 'Elétrica Silva',
      chavePix: '46999800010',
    });
    expect(msgCob).toContain('Marcos');
    expect(msgCob).toContain('850,00');
    expect(msgCob).toContain('15/12/2026');
    expect(msgCob).toContain('46999800010');

    const pdfOrc = gerarPdfOrcamentoOuReciboPj({
      tipoDoc: 'orcamento',
      emitenteNome: 'Elétrica Silva',
      clienteNome: 'Maria Silva',
      descricaoServico: 'Instalação elétrica completa',
      valor: 1450,
    });
    expect(pdfOrc.startsWith('data:application/pdf;base64,')).toBe(true);
    expect(pdfOrc.length).toBeGreaterThan(500);
  });

  it('valida Termômetro do Teto MEI (2026 R$ 81.000 + Próximo Ano Super MEI R$ 144.913,41 ajustado), Pix Copia e Cola EMV e Dossiê Contábil PDF', () => {
    const t2026 = obterTetoMeiPorAno(2026);
    expect(t2026.tetoAnual).toBe(81000);
    expect(t2026.mediaMensalMaxima).toBe(6750);
    expect(t2026.tetoProximoAno).toBe(144913.41);

    const t2027 = obterTetoMeiPorAno(2027);
    expect(t2027.tetoAnual).toBe(144913.41);
    expect(TETO_MEI_2026).toBe(81000);
    expect(TETO_MEI_PROXIMO_ANO).toBe(144913.41);

    const pixEmv = gerarPayloadPixEmvCopiaECola({
      chavePix: '46999800010',
      beneficiarioNome: 'Privilege Contabilidade',
      cidade: 'Beltrao',
      valor: 850,
    });
    expect(pixEmv).toContain('000201');
    expect(pixEmv).toContain('br.gov.bcb.pix');
    expect(pixEmv).toContain('46999800010');
    expect(pixEmv).toContain('850.00');
    expect(pixEmv).toMatch(/6304[0-9A-F]{4}$/);

    const pdfDossie = gerarPdfDossieContabilPj({
      mes: '2026-11',
      empresaNome: 'Elétrica Silva MEI',
      faturamentoMes: 9200,
      despesasPjMes: 2100,
      lucroOperacional: 7100,
      retiradasSocio: 3500,
      faturamentoAcumuladoAno: 64000,
      tetoMeiAno: TETO_MEI_2026,
      tetoMeiProximoAno: TETO_MEI_PROXIMO_ANO,
      lancamentosPj: [
        {
          data: '2026-11-10',
          tipo: 'receita',
          categoria: 'Renda Extra',
          formaPagamento: 'PIX',
          contaOuCartao: 'Conta Cresol',
          descricao: 'Serviço instalação',
          valor: 9200,
        },
      ],
      recebiveisPendentes: [
        {
          clienteNome: 'Marcos',
          descricao: 'Manutenção',
          dataVencimento: '2026-11-25',
          valor: 850,
        },
      ],
    });
    expect(pdfDossie.startsWith('data:application/pdf;base64,')).toBe(true);
  });

  it('extrai ocupação/emprego e salário/dia do pagamento na entrevista conversacional de boas-vindas do WhatsApp', () => {
    const oc1 = extrairOcupacaoOnboardingTexto('Sou CLT, analista financeiro na Cresol');
    expect(oc1.empregoTipo).toBe('clt');
    expect(oc1.empregoEmpresa).toBe('Cresol');

    const oc2 = extrairOcupacaoOnboardingTexto('Sou empresário MEI, tenho uma loja de roupas');
    expect(oc2.empregoTipo).toBe('pj_socio');

    const r1 = extrairRendaEDiaOnboardingTexto('Ganho 4.500 todo dia 5');
    expect(r1).toEqual({ rendaMensal: 4500, diaPagamento: 5 });

    const r2 = extrairRendaEDiaOnboardingTexto('Meu pró-labore é 6 mil no dia 10');
    expect(r2).toEqual({ rendaMensal: 6000, diaPagamento: 10 });
  });
});
