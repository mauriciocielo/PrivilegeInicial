import { describe, expect, it } from 'vitest';
import {
  ETAPAS_PADRAO_PECUARIA_LEITE,
  ETAPAS_PADRAO_PLANTIO,
  TETO_OBRIGATORIEDADE_LCDPR,
  auditarConformidadeLcdpr,
  avaliarConformidadeCampoPorTexto,
  avaliarQualidadeLeite,
  calcularFunruralEstimado,
  calcularProgressoPlantioSafra,
  calcularResumoAgro,
  calcularResumoLeite,
  encontrarSafraPorTexto,
  etapasPadraoPorAtividade,
  inferirCategoriaELcdprAgro,
  inferirEtapaPlantioPorTexto,
  interpretarComandoAgroTexto,
  simularMargemSafra,
} from './financas-pessoais-agro-utils';

describe('Controle Financeiro Agro & LCDPR — utilitários e comandos WhatsApp', () => {
  it('classifica categorias rurais e dedutibilidade LCDPR', () => {
    expect(inferirCategoriaELcdprAgro('Compra de 5t adubo NPK', 'despesa')).toEqual({
      categoria: 'Adubos & Fertilizantes',
      classificacaoLcdpr: 'custeio_dedutivel',
      dedutivelLcdpr: true,
    });
    expect(inferirCategoriaELcdprAgro('Aquisição de trator novo', 'despesa').classificacaoLcdpr).toBe(
      'investimento_dedutivel'
    );
    expect(inferirCategoriaELcdprAgro('Venda de 600 sacas de soja', 'receita').classificacaoLcdpr).toBe(
      'receita_rural'
    );
  });

  it('calcula resumo agro com comparativo LCDPR real vs presumido 20%', () => {
    const resumo = calcularResumoAgro({
      propriedades: [
        {
          id: 'p1',
          nome: 'Fazenda São José',
          municipio: 'Francisco Beltrão',
          uf: 'PR',
          areaTotalHa: 100,
          inscricaoEstadual: '123456',
          nirfCib: '',
          tipoExploracao: 'agricultura',
        },
      ],
      safras: [
        {
          id: 's1',
          propriedadeId: 'p1',
          nome: 'Soja 26/27',
          culturaOuAtividade: 'Soja',
          talhaoOuLote: 'Talhão Fundo',
          areaHa: 50,
          orcamentoCusteio: 250000,
          metaProdutividadeSacasHa: 65,
          status: 'ativa',
          dataInicio: '2026-09-01',
          previsaoColheita: '2027-02-28',
        },
      ],
      lancamentos: [
        {
          id: 'l1',
          propriedadeId: 'p1',
          safraId: 's1',
          tipo: 'despesa',
          categoria: 'Adubos & Fertilizantes',
          classificacaoLcdpr: 'custeio_dedutivel',
          tipoDocFiscal: 'NF-e',
          numeroDoc: '4521',
          cpfCnpjContraparte: '',
          quantidade: 0,
          unidade: '',
          valorUnitario: 0,
          valorTotal: 150000,
          data: '2026-10-10',
          descricao: 'Adubo NPK',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: true,
        },
        {
          id: 'l2',
          propriedadeId: 'p1',
          safraId: 's1',
          tipo: 'receita',
          categoria: 'Venda de Produção Rural',
          classificacaoLcdpr: 'receita_rural',
          tipoDocFiscal: 'NF-e',
          numeroDoc: '9001',
          cpfCnpjContraparte: '',
          quantidade: 1500,
          unidade: 'sc',
          valorUnitario: 120,
          valorTotal: 180000,
          data: '2026-12-01',
          descricao: 'Venda soja',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: true,
        },
      ],
      estoques: [
        {
          id: 'e1',
          propriedadeId: 'p1',
          nomeItem: 'Semente Soja',
          grupo: 'insumo',
          unidade: 'sc',
          quantidadeAtual: 10,
          custoMedioUnitario: 350,
          estoqueMinimo: 15,
        },
      ],
      contratosBarter: [
        {
          id: 'b1',
          safraId: 's1',
          contraparte: 'Cooperativa',
          produtoRecebido: 'Adubo',
          valorReferenciaInsumo: 50000,
          commodityEntrega: 'Soja',
          sacasComprometidas: 400,
          sacasEntregues: 100,
          precoReferenciaSaca: 125,
          dataVencimento: '2027-03-01',
          status: 'parcial',
          observacoes: '',
        },
      ],
      anoFiscal: '2026',
    });

    expect(resumo.resultadoGeral).toBe(30000);
    expect(resumo.lcdpr.receitaBruta).toBe(180000);
    expect(resumo.lcdpr.despesaDedutivel).toBe(150000);
    expect(resumo.lcdpr.resultadoReal).toBe(30000);
    expect(resumo.lcdpr.basePresumida20Pct).toBe(36000);
    // Real (30k) < Presumido 20% (36k)
    expect(resumo.lcdpr.regimeMaisVantajoso).toBe('livro_caixa_real');
    expect(resumo.itensEstoqueBaixo.length).toBe(1);
    expect(resumo.sacasPendentesBarter).toBe(300);
    expect(resumo.porSafra[0].custoPorHa).toBe(3000);
  });

  it('simula margem por hectare e ponto de equilíbrio', () => {
    const sim = simularMargemSafra({
      hectares: 50,
      produtividadeSacasHa: 65,
      precoSaca: 128,
      custoPorHa: 4500,
    });
    expect(sim.producaoTotalSacas).toBe(3250);
    expect(sim.receitaBruta).toBe(416000);
    expect(sim.custoTotal).toBe(225000);
    expect(sim.resultadoLiquido).toBe(191000);
    expect(sim.pontoEquilibrioSacasHa).toBe(35.2);
  });

  it('encontra safra por nome ou talhão e interpreta comandos WhatsApp Agro', () => {
    const safras = [
      { id: 's1', nome: 'Soja 26/27', culturaOuAtividade: 'Soja', talhaoOuLote: 'Talhão Fundo', status: 'ativa' },
    ];
    expect(encontrarSafraPorTexto('Gastei adubo na safra soja fundo', safras)?.id).toBe('s1');

    const gasto = interpretarComandoAgroTexto('Gastei 18.500 de adubo na safra soja 26/27 NF 4521');
    expect(gasto?.kind).toBe('gasto_agro');
    if (gasto?.kind === 'gasto_agro') {
      expect(gasto.valorTotal).toBe(18500);
      expect(gasto.numeroDoc).toBe('4521');
    }

    const venda = interpretarComandoAgroTexto('Vendi 600 sacas de soja a 128 reais na Coasul');
    expect(venda?.kind).toBe('venda_agro');
    if (venda?.kind === 'venda_agro') {
      expect(venda.valorTotal).toBe(76800);
      expect(venda.quantidade).toBe(600);
      expect(venda.valorUnitario).toBe(128);
    }

    const barter = interpretarComandoAgroTexto('Contrato barter 500 sacas de soja por adubo na cooperativa');
    expect(barter?.kind).toBe('barter_contrato');
    if (barter?.kind === 'barter_contrato') {
      expect(barter.sacas).toBe(500);
      expect(barter.commodity).toBe('soja');
    }

    const estoque = interpretarComandoAgroTexto('Colhi 1200 sacas de soja no armazém');
    expect(estoque?.kind).toBe('estoque_agro');
    if (estoque?.kind === 'estoque_agro') {
      expect(estoque.operacao).toBe('entrada');
      expect(estoque.quantidade).toBe(1200);
    }

    const cot = interpretarComandoAgroTexto('Cotação da soja hoje');
    expect(cot?.kind).toBe('cotacao_agro');

    const sim = interpretarComandoAgroTexto('Simula 50 ha 65 sc a R$ 130 com custo 4500/ha de soja');
    expect(sim?.kind).toBe('cotacao_agro');
    if (sim?.kind === 'cotacao_agro') {
      expect(sim.simulacao?.hectares).toBe(50);
    }

    const lcdpr = interpretarComandoAgroTexto('Como está meu LCDPR esse ano?');
    expect(lcdpr?.kind).toBe('resumo_agro');
    if (lcdpr?.kind === 'resumo_agro') {
      expect(lcdpr.focoLcdpr).toBe(true);
    }

    // Não pode capturar gastos pessoais comuns nem construção civil
    expect(interpretarComandoAgroTexto('Gastei 85 no mercado')).toBeNull();
    expect(interpretarComandoAgroTexto('Cota 50 sacos de cimento para obra Jardim')).toBeNull();
  });

  it('controla etapas do plantio, calcula avanço da safra e interpreta passos no WhatsApp', () => {
    expect(inferirEtapaPlantioPorTexto('Comecei o plantio da soja hoje')).toBe('Plantio / Semeadura');
    expect(inferirEtapaPlantioPorTexto('Apliquei fungicida contra ferrugem')).toBe('Manejo de Pragas & Doenças');
    expect(inferirEtapaPlantioPorTexto('Emergência uniforme no talhão fundo')).toBe('Emergência & Stand Inicial');
    expect(inferirEtapaPlantioPorTexto('Colhendo milho safrinha')).toBe('Colheita & Entrega');

    const prog = calcularProgressoPlantioSafra([
      { id: '1', safraId: 's1', nome: 'Preparo', ordem: 1, status: 'concluida', progressoPct: 100, dataInicio: '', dataConclusao: '', observacao: '' },
      { id: '2', safraId: 's1', nome: 'Plantio / Semeadura', ordem: 2, status: 'em_andamento', progressoPct: 60, dataInicio: '', dataConclusao: '', observacao: '' },
      { id: '3', safraId: 's1', nome: 'Emergência', ordem: 3, status: 'pendente', progressoPct: 0, dataInicio: '', dataConclusao: '', observacao: '' },
      { id: '4', safraId: 's1', nome: 'Colheita', ordem: 4, status: 'pendente', progressoPct: 0, dataInicio: '', dataConclusao: '', observacao: '' },
    ]);
    expect(prog.etapasConcluidas).toBe(1);
    expect(prog.progressoGeralPct).toBe(40);
    expect(prog.etapaAtual).toBe('Plantio / Semeadura');
    expect(prog.proximaEtapa).toBe('Emergência');

    const ini = interpretarComandoAgroTexto('Comecei o plantio da soja em 35 ha na safra 26/27');
    expect(ini?.kind).toBe('atualizar_plantio');
    if (ini?.kind === 'atualizar_plantio') {
      expect(ini.etapaSugerida).toBe('Plantio / Semeadura');
      expect(ini.novoStatus).toBe('em_andamento');
      expect(ini.areaHa).toBe(35);
    }

    const fim = interpretarComandoAgroTexto('Terminei o plantio 100% da soja');
    expect(fim?.kind).toBe('atualizar_plantio');
    if (fim?.kind === 'atualizar_plantio') {
      expect(fim.novoStatus).toBe('concluida');
      expect(fim.progressoPct).toBe(100);
    }

    const fung = interpretarComandoAgroTexto('Apliquei fungicida na soja 60% do talhão');
    expect(fung?.kind).toBe('atualizar_plantio');
    if (fung?.kind === 'atualizar_plantio') {
      expect(fung.etapaSugerida).toBe('Manejo de Pragas & Doenças');
      expect(fung.progressoPct).toBe(60);
    }

    const st = interpretarComandoAgroTexto('Como está o plantio da soja?');
    expect(st?.kind).toBe('status_plantio');
  });

  it('controla produção de leite, CCS/CBT, custo por litro, etapas leiteiras e WhatsApp', () => {
    expect(etapasPadraoPorAtividade('Soja')).toEqual(ETAPAS_PADRAO_PLANTIO);
    expect(etapasPadraoPorAtividade('Gado de Leite')).toEqual(ETAPAS_PADRAO_PECUARIA_LEITE);

    expect(avaliarQualidadeLeite(180000, 25000).nivel).toBe('excelente');
    expect(avaliarQualidadeLeite(320000, 50000).nivel).toBe('atencao');
    expect(avaliarQualidadeLeite(620000, 40000).nivel).toBe('critico');

    const resumoLeite = calcularResumoLeite({
      mesReferencia: '2026-12',
      safras: [
        {
          id: 's_leite',
          propriedadeId: 'p1',
          nome: 'Lote Lactação',
          culturaOuAtividade: 'Gado de Leite',
          talhaoOuLote: 'Piquete 1',
          areaHa: 15,
          orcamentoCusteio: 0,
          metaProdutividadeSacasHa: 0,
          status: 'ativa',
          dataInicio: '2026-01-01',
          previsaoColheita: '',
        },
      ],
      registros: [
        {
          id: 'r1',
          propriedadeId: 'p1',
          safraId: 's_leite',
          data: '2026-12-01',
          periodo: 'dia',
          tipoRegistro: 'ordenha',
          litros: 700,
          vacasLactacao: 28,
          precoLitro: 0,
          valorVenda: 0,
          laticinio: '',
          ccs: 0,
          cbt: 0,
          gorduraPct: 0,
          proteinaPct: 0,
          observacao: '',
        },
        {
          id: 'r2',
          propriedadeId: 'p1',
          safraId: 's_leite',
          data: '2026-12-02',
          periodo: 'dia',
          tipoRegistro: 'ordenha',
          litros: 700,
          vacasLactacao: 28,
          precoLitro: 0,
          valorVenda: 0,
          laticinio: '',
          ccs: 0,
          cbt: 0,
          gorduraPct: 0,
          proteinaPct: 0,
          observacao: '',
        },
        {
          id: 'r3',
          propriedadeId: 'p1',
          safraId: 's_leite',
          data: '2026-12-03',
          periodo: 'dia',
          tipoRegistro: 'ordenha',
          litros: 500, // queda > 15% vs 700
          vacasLactacao: 25,
          precoLitro: 0,
          valorVenda: 0,
          laticinio: '',
          ccs: 0,
          cbt: 0,
          gorduraPct: 0,
          proteinaPct: 0,
          observacao: '',
        },
        {
          id: 'r4',
          propriedadeId: 'p1',
          safraId: 's_leite',
          data: '2026-12-03',
          periodo: 'fechamento',
          tipoRegistro: 'entrega',
          litros: 1900,
          vacasLactacao: 0,
          precoLitro: 2.6,
          valorVenda: 4940,
          laticinio: 'Latco',
          ccs: 190000,
          cbt: 30000,
          gorduraPct: 3.9,
          proteinaPct: 3.4,
          observacao: '',
        },
      ],
      lancamentos: [
        {
          id: 'l1',
          propriedadeId: 'p1',
          safraId: 's_leite',
          tipo: 'despesa',
          categoria: 'Ração & Sal Mineral',
          classificacaoLcdpr: 'custeio_dedutivel',
          tipoDocFiscal: 'NF-e',
          numeroDoc: '101',
          cpfCnpjContraparte: '',
          quantidade: 0,
          unidade: '',
          valorUnitario: 0,
          valorTotal: 2280,
          data: '2026-12-02',
          descricao: 'Ração vacas',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: true,
        },
      ],
    });

    expect(resumoLeite.litrosOrdenhaMes).toBe(1900);
    expect(resumoLeite.custoPorLitro).toBe(1.2); // 2280 / 1900
    expect(resumoLeite.precoMedioLitro).toBe(2.6);
    expect(resumoLeite.margemPorLitro).toBe(1.4);
    expect(resumoLeite.alertaQuedaProducao).toBe(true);
    expect(resumoLeite.qualidadeAvaliacao.nivel).toBe('excelente');

    const ord = interpretarComandoAgroTexto('Ordenha hoje 680 litros com 28 vacas');
    expect(ord?.kind).toBe('ordenha_leite');
    if (ord?.kind === 'ordenha_leite') {
      expect(ord.litros).toBe(680);
      expect(ord.vacasLactacao).toBe(28);
      expect(ord.ehEntrega).toBe(false);
    }

    const ordDupla = interpretarComandoAgroTexto('Deu 350 litros de manhã e 310 à tarde no leite');
    expect(ordDupla?.kind).toBe('ordenha_leite');
    if (ordDupla?.kind === 'ordenha_leite') {
      expect(ordDupla.litros).toBe(660);
    }

    const ent = interpretarComandoAgroTexto('Entreguei 850 litros de leite a 2,65 na Latco');
    expect(ent?.kind).toBe('ordenha_leite');
    if (ent?.kind === 'ordenha_leite') {
      expect(ent.ehEntrega).toBe(true);
      expect(ent.litros).toBe(850);
      expect(ent.precoLitro).toBe(2.65);
      expect(ent.valorVenda).toBe(2252.5);
    }

    const qual = interpretarComandoAgroTexto('Qualidade do leite CCS 180 mil CBT 25 mil gordura 3,8%');
    expect(qual?.kind).toBe('qualidade_leite');
    if (qual?.kind === 'qualidade_leite') {
      expect(qual.ccs).toBe(180000);
      expect(qual.cbt).toBe(25000);
      expect(qual.gorduraPct).toBe(3.8);
    }

    expect(interpretarComandoAgroTexto('Resumo do leite')?.kind).toBe('resumo_leite');
    expect(interpretarComandoAgroTexto('Quanto custa meu litro de leite?')?.kind).toBe('resumo_leite');
    expect(inferirEtapaPlantioPorTexto('Vacinei as vacas contra aftosa 100%')).toBe(
      'Vacinação Obrigatória (Aftosa / Brucelose / Raiva)'
    );
  });

  it('calcula Funrural estimado nas modalidades legais (Lei 8.212/91 e Lei 13.606/18)', () => {
    const pf = calcularFunruralEstimado({ valorBruto: 100000 });
    expect(pf.aliquotaPct).toBe(1.5);
    expect(pf.valorRetencao).toBe(1500);
    expect(pf.valorLiquidoEstimado).toBe(98500);

    const folha = calcularFunruralEstimado({ valorBruto: 100000, modalidade: 'folha_pagamento' });
    expect(folha.aliquotaPct).toBe(0.2);
    expect(folha.valorRetencao).toBe(200);
    expect(folha.valorLiquidoEstimado).toBe(99800);

    const exp = calcularFunruralEstimado({ valorBruto: 100000, modalidade: 'exportacao_imune' });
    expect(exp.aliquotaPct).toBe(0);
    expect(exp.valorRetencao).toBe(0);
    expect(exp.valorLiquidoEstimado).toBe(100000);
  });

  it('audita LCDPR com Regime de Caixa (Lei 8.023/90), teto de R$ 4,8M (IN 1.848/18) e Estatuto da Terra', () => {
    const resumo = calcularResumoAgro({
      anoFiscal: '2026',
      propriedades: [
        {
          id: 'p1',
          nome: 'Fazenda Boa Vista',
          municipio: 'Sorriso',
          uf: 'MT',
          areaTotalHa: 400,
          inscricaoEstadual: '',
          nirfCib: '',
          tipoExploracao: 'propria',
        },
      ],
      safras: [],
      estoques: [],
      contratosBarter: [],
      lancamentos: [
        {
          id: 'l1',
          propriedadeId: 'p1',
          safraId: '',
          tipo: 'receita',
          categoria: 'Venda de Grãos',
          classificacaoLcdpr: 'receita_rural',
          tipoDocFiscal: 'NFP-e',
          numeroDoc: '1234',
          cpfCnpjContraparte: '12.345.678/0001-99',
          quantidade: 1,
          unidade: 'lote',
          valorUnitario: 5000000,
          valorTotal: 5000000,
          data: '2026-04-10',
          descricao: 'Venda de soja para cooperativa',
          formaPagamento: 'pix',
          status: 'pago',
          dedutivelLcdpr: true,
        },
        {
          id: 'l2',
          propriedadeId: 'p1',
          safraId: '',
          tipo: 'despesa',
          categoria: 'Adubos & Fertilizantes',
          classificacaoLcdpr: 'custeio_dedutivel',
          tipoDocFiscal: 'NF-e',
          numeroDoc: '',
          cpfCnpjContraparte: '',
          quantidade: 1,
          unidade: 'un',
          valorUnitario: 300000,
          valorTotal: 300000,
          data: '2026-05-02',
          descricao: 'Compra a prazo vencimento próximo mês',
          formaPagamento: 'boleto',
          status: 'pendente',
          dedutivelLcdpr: true,
        },
        {
          id: 'l3',
          propriedadeId: 'p1',
          safraId: '',
          tipo: 'receita',
          categoria: 'Arrendamento / Terra',
          classificacaoLcdpr: 'receita_rural',
          tipoDocFiscal: 'Recibo',
          numeroDoc: '',
          cpfCnpjContraparte: '',
          quantidade: 1,
          unidade: 'un',
          valorUnitario: 50000,
          valorTotal: 50000,
          data: '2026-06-01',
          descricao: 'Recebimento de arrendamento anual',
          formaPagamento: 'pix',
          status: 'pago',
          dedutivelLcdpr: true,
        },
      ],
    });

    // Regime de caixa: o lançamento pendente (300.000) NÃO entra na despesa dedutível do LCDPR
    expect(resumo.lcdpr.receitaBruta).toBe(5050000);
    expect(resumo.lcdpr.despesaDedutivel).toBe(0);
    expect(resumo.pendentesPagar).toBe(300000);

    const aud = resumo.auditoriaLcdpr;
    expect(aud.tetoLcdpr).toBe(TETO_OBRIGATORIEDADE_LCDPR);
    expect(aud.obrigatorioLcdpr).toBe(true);
    expect(aud.pendencias.some((p) => p.lei.includes('1.848/2018') && p.titulo.includes('obrigatória'))).toBe(true);
    expect(aud.pendencias.some((p) => p.lei.includes('Registro 0040'))).toBe(true);
    expect(aud.pendencias.some((p) => p.lei.includes('8.023/1990'))).toBe(true);
    expect(aud.pendencias.some((p) => p.lei.includes('4.504/1964'))).toBe(true);
    expect(aud.pendencias.some((p) => p.titulo.includes('NF-e/NFP-e'))).toBe(true);
    expect(aud.pendencias.some((p) => p.titulo.includes('CPF/CNPJ'))).toBe(true);
    expect(aud.scoreConformidade).toBeLessThan(80);

    const audLimpa = auditarConformidadeLcdpr({
      propriedades: [
        {
          id: 'p1',
          nome: 'Sítio Legal',
          municipio: 'Toledo',
          uf: 'PR',
          areaTotalHa: 40,
          inscricaoEstadual: '90909090',
          nirfCib: '1234567-8',
          tipoExploracao: 'propria',
        },
      ],
      lancamentos: [],
      anoFiscal: '2026',
    });
    expect(audLimpa.scoreConformidade).toBe(100);
    expect(audLimpa.pendencias).toHaveLength(0);
  });

  it('emite alertas sanitários, trabalhistas e tributários por texto de campo e interpreta dúvidas da Lei do Agro', () => {
    const avisosDefensivo = avaliarConformidadeCampoPorTexto('Apliquei fungicida na soja hoje cedo');
    expect(avisosDefensivo.some((a) => a.includes('14.785/2023'))).toBe(true);

    const avisosLeite = avaliarConformidadeCampoPorTexto('Tratei mastite com antibiótico em 2 vacas de leite');
    expect(avisosLeite.some((a) => a.includes('IN MAPA nº 77/2018'))).toBe(true);

    const avisosGado = avaliarConformidadeCampoPorTexto('Vendi 20 bois para frigorífico');
    expect(avisosGado.some((a) => a.includes('12.097/2010') && a.includes('GTA'))).toBe(true);

    const avisosSafrista = avaliarConformidadeCampoPorTexto('Contratei safrista para ajudar no arrendamento');
    expect(avisosSafrista.some((a) => a.includes('5.889/1973'))).toBe(true);
    expect(avisosSafrista.some((a) => a.includes('Estatuto da Terra'))).toBe(true);

    const duvida1 = interpretarComandoAgroTexto('Qual o limite do LCDPR?');
    expect(duvida1?.kind).toBe('duvida_lei_agro');

    const duvida2 = interpretarComandoAgroTexto('Como funciona o Funrural?');
    expect(duvida2?.kind).toBe('duvida_lei_agro');

    const duvida3 = interpretarComandoAgroTexto('Regra do leite CCS e CBT?');
    expect(duvida3?.kind).toBe('duvida_lei_agro');

    const duvida4 = interpretarComandoAgroTexto('Arrendamento entra no LCDPR?');
    expect(duvida4?.kind).toBe('duvida_lei_agro');
  });
});
