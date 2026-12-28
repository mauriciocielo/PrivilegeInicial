import { describe, expect, it, vi, beforeEach } from 'vitest';
import { extrairNumeroValor } from './valor-br';
import { mensagemNaoEhLancamento } from './leo-intencao';
import { interpretarRespostaCategoria, limparDescricaoLancamento, resolverDataLancamentoTexto } from './financas-pessoais';
import { interpretarComandoObrasTexto } from './financas-pessoais-obras-utils';
import { interpretarComandoAgroTexto, pareceMensagemAgroLivre } from './financas-pessoais-agro-utils';
import { interpretarComandoLogisticaTexto } from './financas-pessoais-logistica-utils';

/**
 * ECC Eval-Driven Debug Harness (Privilege Léo + Agro + Obras + Logística)
 * Garante 0 colisões cross-domain, 0 falsos positivos em mercado/café/perguntas/negações
 * e prioridade determinística no roteador principal do WhatsApp.
 */

describe('ECC Eval 1 — Valores BR e Quantidades Agro/Obras/PF', () => {
  it('ignora quantidades agrícolas e de obra para extrair o valor em reais correto', () => {
    expect(extrairNumeroValor('Comprei 3 pizzas de 45 reais')).toBe(45);
    expect(extrairNumeroValor('Comprei 12 vacas por 42 mil')).toBe(42000);
    expect(extrairNumeroValor('20 sacas de adubo por 3.800')).toBe(3800);
    expect(extrairNumeroValor('200 sacos de cimento por 6.800,50')).toBe(6800.5);
  });

  it('entende gírias e áudios brasileiros de dinheiro ("vintão", "cinquentinha", "duzentão") e datas naturais', () => {
    expect(extrairNumeroValor('Uber vintão no pix')).toBe(20);
    expect(extrairNumeroValor('Paguei cinquentinha no almoço')).toBe(50);
    expect(extrairNumeroValor('Mecânico duzentão hoje')).toBe(200);

    const ontem = resolverDataLancamentoTexto('Gastei 85 no mercado ontem', '2026-12-04');
    expect(ontem.dataIso).toBe('2026-12-03');
    expect(ontem.mudouDeHoje).toBe(true);

    const anteontem = resolverDataLancamentoTexto('Paguei 120 de gasolina anteontem', '2026-12-04');
    expect(anteontem.dataIso).toBe('2026-12-02');

    const diaMes = resolverDataLancamentoTexto('Almoço dia 01/12 por 45', '2026-12-04');
    expect(diaMes.dataIso).toBe('2026-12-01');

    expect(limparDescricaoLancamento('Gastei 85 no mercado ontem')).toBe('Mercado');
    expect(interpretarRespostaCategoria('10')).toBe('Outros');
  });

  it('nunca transforma negações ou perguntas em lançamento', () => {
    expect(mensagemNaoEhLancamento('Não tive gasto de 14 reais no café')).toBe(true);
    expect(mensagemNaoEhLancamento('Não paguei 500 de cimento ainda')).toBe(true);
    expect(mensagemNaoEhLancamento('Quanto custa 50 sacas de soja?')).toBe(true);
    expect(mensagemNaoEhLancamento('Quanto gastei de café?')).toBe(true);
  });
});

describe('ECC Eval 2 — Isolamento Agro vs Mercado / Casa / Cotidiano PF', () => {
  it('não sequestra café da manhã, mercado doméstico ou lista do Radar de Inflação como Agro', () => {
    const frasesDomesticas = [
      'Gastei 18 no café da manhã',
      'Café 24,50 no supermercado',
      'Itens do mercado: café 24,50, arroz 28,90, leite 5,80',
      'Comprei 15 de leite e pão na padaria',
      'Almoço feijão tropeiro 45 no restaurante',
      'Quanto gastei de café?',
    ];
    for (const f of frasesDomesticas) {
      expect(pareceMensagemAgroLivre(f), `pareceMensagemAgroLivre falso positivo em: "${f}"`).toBe(false);
      expect(interpretarComandoAgroTexto(f), `interpretarComandoAgroTexto falso positivo em: "${f}"`).toBeNull();
    }
  });

  it('reconhece corretamente operações rurais legítimas com café, leite, feijão e milho', () => {
    const vendaCafe = interpretarComandoAgroTexto('Vendi 300 sacas de café a 1450 na cooperativa');
    expect(vendaCafe?.kind).toBe('venda_agro');
    if (vendaCafe?.kind === 'venda_agro') expect(vendaCafe.valorTotal).toBe(435000);

    const leiteInteiro = interpretarComandoAgroTexto('Ordenha hoje 680 litros entreguei na cooperativa a 3 reais');
    expect(leiteInteiro?.kind).toBe('ordenha_leite');
    if (leiteInteiro?.kind === 'ordenha_leite') {
      expect(leiteInteiro.litros).toBe(680);
      expect(leiteInteiro.precoLitro).toBe(3);
      expect(leiteInteiro.valorVenda).toBe(2040);
    }

    const shCalcario = interpretarComandoAgroTexto('Calcário 9.500 na lavoura');
    expect(shCalcario?.kind).toBe('gasto_agro');
    if (shCalcario?.kind === 'gasto_agro') expect(shCalcario.valorTotal).toBe(9500);

    const maoRural = interpretarComandoAgroTexto('Paguei 1200 de mão de obra rural na fazenda');
    expect(maoRural?.kind).toBe('gasto_agro');
    if (maoRural?.kind === 'gasto_agro') expect(maoRural.valorTotal).toBe(1200);
  });
});

describe('ECC Eval 3 — Colisões Cross-Domain Obras vs Agro vs Logística', () => {
  it('Obras não sequestra cotação agrícola, frete ou mão de obra rural', () => {
    expect(interpretarComandoObrasTexto('Cotação da soja hoje')).toBeNull();
    expect(interpretarComandoObrasTexto('Pedir orçamento de frete para Curitiba')).toBeNull();
    expect(interpretarComandoObrasTexto('Paguei 1200 de mão de obra rural na fazenda')).toBeNull();
    expect(interpretarComandoObrasTexto('Gastei 850 mão de obra na safra de soja')).toBeNull();

    // Mas Agro captura cotação da soja normalmente
    const cotSoja = interpretarComandoAgroTexto('Cotação da soja hoje');
    expect(cotSoja?.kind).toBe('cotacao_agro');
  });

  it('Obras entende gastos de construção com e sem a palavra obra e resumo com números no nome', () => {
    const g1 = interpretarComandoObrasTexto('Gastei 850 de areia na obra Casa Silva');
    expect(g1?.kind).toBe('gasto_obra');
    if (g1?.kind === 'gasto_obra') expect(g1.valor).toBe(850);

    const g2 = interpretarComandoObrasTexto('Paguei 250 diária do pedreiro');
    expect(g2?.kind).toBe('gasto_obra');
    if (g2?.kind === 'gasto_obra') expect(g2.valor).toBe(250);

    const g3 = interpretarComandoObrasTexto('Comprei 40 sacos de cimento por 1.320');
    expect(g3?.kind).toBe('gasto_obra');
    if (g3?.kind === 'gasto_obra') expect(g3.valor).toBe(1320);

    const r1 = interpretarComandoObrasTexto('Como tá a obra Casa 2?');
    expect(r1?.kind).toBe('resumo_obra');

    const r2 = interpretarComandoObrasTexto('Resumo da obra 2026');
    expect(r2?.kind).toBe('resumo_obra');
  });

  it('Logística identifica abastecimento e frete com rota sem conflitar com Agro/Obras', () => {
    const ab = interpretarComandoLogisticaTexto('Abasteci ABC-1234 150L R$ 940 km 125400');
    expect(ab?.kind).toBe('abastecimento');

    const fr = interpretarComandoLogisticaTexto('Frete Chapecó para Curitiba R$ 4.800 placa ABC-1234');
    expect(fr?.kind).toBe('frete_receita');
    if (fr?.kind === 'frete_receita') {
      expect(fr.valor).toBe(4800);
      expect(fr.origemRota).toBe('Chapecó');
      expect(fr.destinoRota).toBe('Curitiba');
    }
  });
});

describe('ECC Eval 4 — Prioridade End-to-End do Roteador Principal (DB & Envios Mockados)', () => {
  const mensagensEnviadas: string[] = [];

  beforeEach(() => {
    mensagensEnviadas.length = 0;
    vi.resetModules();
  });

  it('roteia Superpoderes (Anti-Golpe com cooperativa, Itens do Mercado com café) e Planejamento 360° sem cair em Agro ou Erro', async () => {
    vi.doMock('./prisma', () => ({
      default: {
        $queryRawUnsafe: vi.fn(async (sql: string) => {
          if (/financas_pessoais_assinaturas/i.test(sql)) {
            return [{ id: 'a1', status: 'ativo', termo_versao: 'v2', user_id: 'u1', phone: '5546999990001' }];
          }
          if (/SELECT status, data_aceite/i.test(sql)) {
            return [{ status: 'ativo', termo_versao: 'v2' }];
          }
          return [];
        }),
        $executeRawUnsafe: vi.fn(async () => 1),
        $transaction: vi.fn(async (fn) => fn({ $queryRawUnsafe: async () => [], $executeRawUnsafe: async () => 1 })),
        user: { findUnique: vi.fn(async () => null) },
      },
    }));
    vi.doMock('./ai-provider', () => ({
      generateText: vi.fn(async () => ({ text: null, error: 'sem ia no teste unitario' })),
    }));
    vi.doMock('./leo-lgpd', () => ({
      clienteAutorizouLeo: vi.fn(async () => true),
      VERSAO_TERMO_LEO: 'v2',
    }));

    const { processarComandoFinancasPessoaisWhatsApp } = await import('./financas-pessoais');

    const enviar = async (_jid: string, msg: string) => {
      mensagensEnviadas.push(msg);
    };

    // 1) Boleto suspeito citando "cooperativa" -> Escudo Anti-Golpe (0.14B), não Agro
    const rGolpe = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Esse boleto da cooperativa 26090500000000000000000000000000000000000012500 é golpe?',
      enviarMensagem: enviar,
    });
    expect(rGolpe).toBe(true);
    expect(mensagensEnviadas[0]).toContain('ESCUDO ANTI-GOLPE');

    // 2) Itens do mercado com café e arroz -> Radar de Inflação (0.14B), não Agro
    mensagensEnviadas.length = 0;
    const rMercado = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Itens do mercado: café 24,50, arroz 28,90',
      enviarMensagem: enviar,
    });
    expect(rMercado).toBe(true);
    expect(mensagensEnviadas[0]).toContain('Radar de Inflação Pessoal');

    // 3) Diagnóstico 50/30/20 -> Planejamento 360° (0.14C)
    mensagensEnviadas.length = 0;
    const rPlan = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Como está meu 50 30 20?',
      enviarMensagem: enviar,
    });
    expect(rPlan).toBe(true);
    expect(mensagensEnviadas[0]).toContain('DIAGNÓSTICO 50 / 30 / 20');

    // 4) Consulta de categoria com café ("Quanto gastei de café?") -> Consulta Orçamento PF (0.14), nunca Agro
    mensagensEnviadas.length = 0;
    const rConsultaCafe = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Quanto gastei de café?',
      enviarMensagem: enviar,
    });
    expect(rConsultaCafe).toBe(true);
    expect(mensagensEnviadas[0]).toContain('Total gasto:');
    expect(mensagensEnviadas[0]).not.toContain('Agro');

    // 5) Café da manhã -> Lançamento pessoal normal PF, nunca Agro
    mensagensEnviadas.length = 0;
    const rGastoCafe = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Gastei 18 no café da manhã',
      enviarMensagem: enviar,
    });
    expect(rGastoCafe).toBe(true);
    expect(mensagensEnviadas[0]).toContain('Gasto pessoal anotado');
    expect(mensagensEnviadas[0]).toMatch(/R\$\s*18,00/);
    expect(mensagensEnviadas[0]).toContain('Alimentação');

    // 6) Abreviações e gírias naturais ("qto gastei de mercado hj?", "Quanto gastei hoje?", "Uber vintão ontem", "Obrigado")
    mensagensEnviadas.length = 0;
    const rAbrev = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'qto gastei de mercado hj?',
      enviarMensagem: enviar,
    });
    expect(rAbrev).toBe(true);
    expect(mensagensEnviadas[0]).toContain('Alimentação');

    mensagensEnviadas.length = 0;
    const rHoje = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Quanto gastei hoje?',
      enviarMensagem: enviar,
    });
    expect(rHoje).toBe(true);
    expect(mensagensEnviadas[0]).toMatch(/Gastos de hoje/i);

    mensagensEnviadas.length = 0;
    const rVintaoOntem = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Uber vintão ontem',
      enviarMensagem: enviar,
    });
    expect(rVintaoOntem).toBe(true);
    expect(mensagensEnviadas[0]).toContain('Gasto pessoal anotado');
    expect(mensagensEnviadas[0]).toMatch(/R\$\s*20,00/);
    expect(mensagensEnviadas[0]).toContain('Transporte');
    expect(mensagensEnviadas[0]).toMatch(/Data:/);

    mensagensEnviadas.length = 0;
    const rObg = await processarComandoFinancasPessoaisWhatsApp({
      chatId: 'chat_1',
      cleanPhone: '5546999990001',
      sendJid: '5546999990001@s.whatsapp.net',
      text: 'Obrigado Léo!',
      enviarMensagem: enviar,
    });
    expect(rObg).toBe(true);
    expect(mensagensEnviadas[0]).toContain('Por nada');
  });
});
