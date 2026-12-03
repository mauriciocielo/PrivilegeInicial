import { describe, expect, it } from 'vitest';
import {
  ETAPAS_PADRAO_PECUARIA_LEITE,
  ETAPAS_PADRAO_PLANTIO,
  TETO_OBRIGATORIEDADE_LCDPR,
  auditarConformidadeLcdpr,
  avaliarConformidadeCampoPorTexto,
  avaliarJanelaPulverizacao,
  avaliarQualidadeLeite,
  calcularArrobasGado,
  calcularFunruralEstimado,
  calcularPrevisoesGestacaoBovina,
  calcularProgressoPlantioSafra,
  calcularResumoAgro,
  calcularResumoCreditoRural,
  calcularResumoLeite,
  calcularResumoRebanho,
  encontrarSafraPorTexto,
  etapasPadraoPorAtividade,
  gerarArquivoLcdprTxt,
  gerarCsvLcdprAgro,
  gerarCsvRebanhoAgro,
  inferirBaixaEstoquePorTexto,
  inferirCategoriaELcdprAgro,
  inferirEtapaPlantioPorTexto,
  interpretarComandoAgroTexto,
  pareceAnexoOuComandoAgro,
  pareceMensagemAgroLivre,
  parseDocumentoAgroPorImagemJson,
  parseExtratoLaticinioJson,
  parseIntencaoAgroIaJson,
  parseXmlNfeAgro,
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

  it('gera arquivo .TXT oficial do LCDPR (Blocos 0000, 0040, 0045, 0050, Q100, Q200 e 9999) com parceria e regime de caixa', () => {
    const out = gerarArquivoLcdprTxt({
      anoFiscal: '2026',
      configFiscal: { cpfDeclarante: '123.456.789-00', nomeDeclarante: 'João Produtor' },
      propriedades: [
        {
          id: 'p1',
          nome: 'Sítio Primavera',
          municipio: 'Francisco Beltrão',
          uf: 'PR',
          areaTotalHa: 80,
          inscricaoEstadual: '90123456',
          nirfCib: '12345678',
          tipoExploracao: 'agricultura',
          tipoContrato: 'parceria',
          participacaoPct: 60,
        },
      ],
      contasBancarias: [
        {
          id: 'c1',
          bancoCodigo: '756',
          bancoNome: 'SICOOB',
          agencia: '4321',
          numeroConta: '99887-1',
        },
      ],
      lancamentos: [
        {
          id: 'l1',
          propriedadeId: 'p1',
          safraId: '',
          contaBancariaId: 'c1',
          tipo: 'receita',
          categoria: 'Venda de Produção Rural',
          classificacaoLcdpr: 'receita_rural',
          tipoDocFiscal: 'NFP-e',
          numeroDoc: '701',
          cpfCnpjContraparte: '11.222.333/0001-44',
          quantidade: 100,
          unidade: 'sc',
          valorUnitario: 1000,
          valorTotal: 100000,
          data: '2026-03-15',
          descricao: 'Venda de soja para Cooperativa',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: true,
        },
        {
          id: 'l2',
          propriedadeId: 'p1',
          safraId: '',
          tipo: 'despesa',
          categoria: 'Adubos',
          classificacaoLcdpr: 'custeio_dedutivel',
          tipoDocFiscal: 'NF-e',
          numeroDoc: '55',
          cpfCnpjContraparte: '99.888.777/0001-66',
          quantidade: 1,
          unidade: 'lote',
          valorUnitario: 40000,
          valorTotal: 40000,
          data: '2026-04-01',
          descricao: 'Compra boleto a vencer (fora do regime de caixa)',
          formaPagamento: 'Boleto',
          status: 'pendente',
          dedutivelLcdpr: true,
        },
      ],
    });

    expect(out.nomeArquivo).toBe('LCDPR_2026.txt');
    expect(out.totalLancamentosQ100).toBe(1);
    // 60% de parceria rural sobre R$ 100.000 = R$ 60.000
    expect(out.receitaBrutaQ100).toBe(60000);
    expect(out.despesaQ100).toBe(0);
    expect(out.conteudoTxt).toContain('0000|LCDPR|0013|12345678900|JOÃO PRODUTOR|');
    expect(out.conteudoTxt).toContain('0040|001|105|BRL|12345678|90123456|');
    expect(out.conteudoTxt).toContain('0045|001|3||PARCEIRO RURAL / CONDOMINO|40,00|');
    expect(out.conteudoTxt).toContain('0050|001|105|756|SICOOB|4321|99887-1|');
    expect(out.conteudoTxt).toContain('Q100|15032026|001|001|701|1|Venda de soja para Cooperativa|11222333000144|1|6000000|6000000|P|');
    expect(out.conteudoTxt).toContain('Q200|032026|6000000|0|6000000|P|');
    expect(out.conteudoTxt).toContain(`9999|${out.totalLinhas}|`);
  });

  it('lê XML oficial de NF-e/NFP-e agro automaticamente', () => {
    const xmlMock = `
      <nfeProc><NFe><infNFe Id="NFe41260412345678000199550010000091231000000012">
        <ide><nNF>9123</nNF><serie>1</serie><dhEmi>2026-04-12T10:15:00-03:00</dhEmi><natOp>Venda de producao do estabelecimento</natOp><tpNF>1</tpNF></ide>
        <emit><CPF>12345678901</CPF><xNome>Fazenda Santa Clara</xNome></emit>
        <dest><CNPJ>77888999000122</CNPJ><xNome>Cooperativa Agroindustrial</xNome></dest>
        <det nItem="1"><prod><xProd>SOJA EM GRAO SAFRA 26</xProd><qCom>500.0000</qCom><uCom>SC</uCom></prod></det>
        <total><ICMSTot><vNF>64000.00</vNF></ICMSTot></total>
        <infAdic><infCpl>Retencao Funrural 1,5%: R$ 960,00</infCpl></infAdic>
      </infNFe></NFe></nfeProc>
    `;
    const parsed = parseXmlNfeAgro(xmlMock);
    expect(parsed).not.toBeNull();
    expect(parsed?.valido).toBe(true);
    expect(parsed?.numeroDoc).toBe('9123');
    expect(parsed?.chaveNfe).toBe('41260412345678000199550010000091231000000012');
    expect(parsed?.dataEmissao).toBe('2026-04-12');
    expect(parsed?.tipoSugerido).toBe('receita');
    expect(parsed?.cpfCnpjContraparte).toBe('77888999000122');
    expect(parsed?.valorTotal).toBe(64000);
    expect(parsed?.quantidade).toBe(500);
    expect(parsed?.unidade).toBe('SC');
    expect(parsed?.funruralRetidoXml).toBe(960);
  });

  it('calcula baixa automática de estoque pelo Diário de Campo e compensa prejuízo rural integral (Lei 8.023/90)', () => {
    const bx = inferirBaixaEstoquePorTexto({
      texto: 'Apliquei 40 L de Fungicida Fox na soja hoje cedo',
      estoques: [
        {
          id: 'e1',
          propriedadeId: 'p1',
          nomeItem: 'Fungicida Fox',
          grupo: 'insumo',
          unidade: 'L',
          quantidadeAtual: 120,
          custoMedioUnitario: 185,
          estoqueMinimo: 20,
        },
      ],
    });
    expect(bx).not.toBeNull();
    expect(bx?.quantidadeBaixa).toBe(40);
    expect(bx?.custoApropriado).toBe(7400);

    // Sem insumo/quantidade (apenas área em ha), não dá baixa indevida
    expect(
      inferirBaixaEstoquePorTexto({
        texto: 'Apliquei fungicida em 30 ha',
        estoques: [
          {
            id: 'e1',
            propriedadeId: 'p1',
            nomeItem: 'Fungicida Fox',
            grupo: 'insumo',
            unidade: 'L',
            quantidadeAtual: 120,
            custoMedioUnitario: 185,
            estoqueMinimo: 20,
          },
        ],
      })
    ).toBeNull();

    const resIrpf = calcularResumoAgro({
      anoFiscal: '2026',
      prejuizoAcumuladoAnterior: 50000,
      propriedades: [],
      safras: [],
      estoques: [],
      contratosBarter: [],
      lancamentos: [
        {
          id: 'r1',
          propriedadeId: '',
          safraId: '',
          tipo: 'receita',
          categoria: 'Venda de Grãos',
          classificacaoLcdpr: 'receita_rural',
          tipoDocFiscal: 'NFP-e',
          numeroDoc: '10',
          cpfCnpjContraparte: '11222333000144',
          quantidade: 1,
          unidade: 'un',
          valorUnitario: 200000,
          valorTotal: 200000,
          data: '2026-05-01',
          descricao: 'Venda de milho',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: true,
        },
        {
          id: 'd1',
          propriedadeId: '',
          safraId: '',
          tipo: 'despesa',
          categoria: 'Adubos',
          classificacaoLcdpr: 'custeio_dedutivel',
          tipoDocFiscal: 'NF-e',
          numeroDoc: '11',
          cpfCnpjContraparte: '99888777000166',
          quantidade: 1,
          unidade: 'un',
          valorUnitario: 120000,
          valorTotal: 120000,
          data: '2026-02-01',
          descricao: 'Adubo',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: true,
        },
        {
          id: 'arr1',
          propriedadeId: '',
          safraId: '',
          tipo: 'receita',
          categoria: 'Aluguel / Arrendamento (Carnê-Leão)',
          classificacaoLcdpr: 'nao_dedutivel',
          tipoDocFiscal: 'Recibo',
          numeroDoc: '12',
          cpfCnpjContraparte: '',
          quantidade: 1,
          unidade: 'un',
          valorUnitario: 25000,
          valorTotal: 25000,
          data: '2026-06-01',
          descricao: 'Arrendamento de pasto',
          formaPagamento: 'PIX',
          status: 'pago',
          dedutivelLcdpr: false,
        },
      ],
    });

    expect(resIrpf.lcdpr.resultadoReal).toBe(80000);
    expect(resIrpf.lcdpr.prejuizoCompensado).toBe(50000);
    expect(resIrpf.lcdpr.resultadoRealPosPrejuizo).toBe(30000);
    expect(resIrpf.lcdpr.prejuizoSaldoRestante).toBe(0);
    expect(resIrpf.lcdpr.receitasArrendamentoForaLcdpr).toBe(25000);
    expect(resIrpf.lcdpr.regimeMaisVantajoso).toBe('livro_caixa_real');
  });

  it('interpreta carência de leite, GTA e separação de arrendamento para Carnê-Leão', () => {
    const carencia = interpretarComandoAgroTexto('Vaca Mimosa em antibiótico 5 dias de carência');
    expect(carencia?.kind).toBe('evento_rebanho');
    if (carencia?.kind === 'evento_rebanho') {
      expect(carencia.tipoEvento).toBe('antibiotico_carencia');
      expect(carencia.diasCarencia).toBe(5);
      expect(carencia.identificacaoAnimal.toLowerCase()).toContain('mimosa');
    }

    const gta = interpretarComandoAgroTexto('Emiti GTA 44521 venda de 20 bois');
    expect(gta?.kind).toBe('evento_rebanho');
    if (gta?.kind === 'evento_rebanho') {
      expect(gta.tipoEvento).toBe('gta_movimentacao');
      expect(gta.numeroGta).toBe('44521');
    }

    const mover = interpretarComandoAgroTexto('Mover arrendamento para carnê-leão');
    expect(mover?.kind).toBe('mover_arrendamento_carne_leao');
  });

  it('libera XML sem legenda e foto de extrato do laticínio na porta do WhatsApp e parseia extrato JSON', () => {
    expect(
      pareceAnexoOuComandoAgro({
        texto: '',
        mediaUrl: 'data:text/xml;base64,PG5mZT48L25mZT4=',
        fileName: 'nfp_agro.xml',
      })
    ).toBe(true);

    expect(
      pareceAnexoOuComandoAgro({
        texto: 'Extrato do laticínio Latco março',
        mediaUrl: 'data:image/jpeg;base64,/9j/4AAQ',
        fileName: null,
      })
    ).toBe(true);

    expect(
      pareceAnexoOuComandoAgro({
        texto: 'Comprovante almoço',
        mediaUrl: 'data:image/jpeg;base64,/9j/4AAQ',
        fileName: null,
      })
    ).toBe(false);

    const ext = parseExtratoLaticinioJson(
      '```json\n{"ehExtratoLaticinio":true,"laticinio":"Latco","dataEntrega":"2026-04-30","litrosTotais":12400,"precoMedioLitro":2.65,"valorBruto":32860,"funruralRetido":492.9,"descontos":180,"valorLiquido":32187.1,"ccs":210000,"cbt":35000,"gorduraPct":3.7,"proteinaPct":3.3}\n```'
    );
    expect(ext).not.toBeNull();
    expect(ext?.ehExtratoLaticinio).toBe(true);
    expect(ext?.litrosTotais).toBe(12400);
    expect(ext?.funruralRetido).toBe(492.9);
    expect(ext?.ccs).toBe(210000);
  });

  it('avalia janela de pulverização (NR-31), crédito rural Plano Safra e comandos de clima/crédito no WhatsApp', () => {
    const ok = avaliarJanelaPulverizacao({
      temperaturaC: 23,
      umidadePct: 68,
      ventoKmh: 7,
      probChuvaPct: 10,
      municipio: 'Francisco Beltrão/PR',
    });
    expect(ok.severidade).toBe('favoravel');

    const ruim = avaliarJanelaPulverizacao({
      temperaturaC: 33,
      umidadePct: 40,
      ventoKmh: 19,
      probChuvaPct: 70,
      chuvaMm: 1.5,
    });
    expect(ruim.severidade).toBe('desfavoravel');
    expect(ruim.motivos.length).toBeGreaterThanOrEqual(3);

    const rc = calcularResumoCreditoRural([
      {
        id: 'cr1',
        propriedadeId: 'p1',
        safraId: 's1',
        banco: 'Banco do Brasil',
        linhaCredito: 'PRONAF Custeio',
        numeroCedula: '001',
        finalidade: 'custeio',
        valorPrincipal: 100000,
        taxaJurosAa: 6,
        parcelasTotal: 4,
        parcelasPagas: 1,
        dataLiberacao: '2026-01-10',
        dataVencimento: '2026-10-15',
        status: 'ativo',
      },
      {
        id: 'cr2',
        propriedadeId: 'p1',
        safraId: 's1',
        banco: 'Sicoob',
        linhaCredito: 'PRONAMP',
        numeroCedula: '002',
        finalidade: 'investimento',
        valorPrincipal: 50000,
        taxaJurosAa: 8,
        parcelasTotal: 2,
        parcelasPagas: 2,
        dataLiberacao: '2025-01-10',
        dataVencimento: '2025-12-15',
        status: 'quitado',
      },
    ]);
    expect(rc.totalContratosAtivos).toBe(1);
    expect(rc.saldoDevedorEstimado).toBe(75000);
    expect(rc.jurosAnualEstimado).toBe(4500);
    expect(rc.notaLegalLcdpr).toContain('8.023/1990');

    const climaCmd = interpretarComandoAgroTexto('Posso pulverizar hoje na lavoura?');
    expect(climaCmd?.kind).toBe('clima_agro');
    if (climaCmd?.kind === 'clima_agro') {
      expect(climaCmd.focoPulverizacao).toBe(true);
    }

    const credReg = interpretarComandoAgroTexto('Custeio Pronaf Banco do Brasil 120.000 juros 6% vence 15/10/2027');
    expect(credReg?.kind).toBe('credito_rural');
    if (credReg?.kind === 'credito_rural') {
      expect(credReg.operacao).toBe('registrar');
      expect(credReg.linhaCredito).toBe('PRONAF');
      expect(credReg.valorPrincipal).toBe(120000);
      expect(credReg.taxaJurosAa).toBe(6);
      expect(credReg.dataVencimento).toBe('2027-10-15');
    }

    const credCons = interpretarComandoAgroTexto('Como está meu crédito rural?');
    expect(credCons?.kind).toBe('credito_rural');
    if (credCons?.kind === 'credito_rural') {
      expect(credCons.operacao).toBe('consulta');
    }
  });

  it('calcula arrobas (@), previsões de gestação bovina (223d/283d), GMD e resumo completo do rebanho', () => {
    expect(calcularArrobasGado(500)).toBe(16.67);
    expect(calcularArrobasGado(450, 50)).toBe(15);

    const gest = calcularPrevisoesGestacaoBovina('2026-01-01');
    expect(gest).toEqual({
      dataCobertura: '2026-01-01',
      dataSecagemIdeal: '2026-08-12',
      dataPartoPrevisto: '2026-10-11',
    });

    const resumo = calcularResumoRebanho({
      dataRef: '2026-06-15',
      precoArrobaRef: 300,
      animais: [
        {
          id: 'a1',
          propriedadeId: 'p1',
          safraId: '',
          brinco: '104',
          nome: 'Mimosa',
          especie: 'bovino_leite',
          categoria: 'vaca_lactacao',
          raca: 'Holandesa',
          sexo: 'F',
          quantidadeCabecas: 1,
          dataNascimento: '',
          pesoAtualKg: 600,
          paiOuTouro: 'Touro A',
          maeBrinco: '',
          sisbov: '',
          pastoOuLote: 'Piquete 1',
          dataUltimaCobertura: '2025-11-15',
          dataSecagemPrevista: '2026-06-26',
          dataPartoPrevisto: '2026-08-25',
          situacao: 'ativo',
          dataSituacao: '2025-11-15',
          numeroGtaSaida: '',
          valorAquisicao: 7500,
          valorVenda: 0,
          observacoes: '',
        },
        {
          id: 'a2',
          propriedadeId: 'p1',
          safraId: '',
          brinco: 'LOTE-01',
          nome: 'Lote Novilhos Corte',
          especie: 'bovino_corte',
          categoria: 'boi_engorda',
          raca: 'Nelore',
          sexo: 'M',
          quantidadeCabecas: 10,
          dataNascimento: '',
          pesoAtualKg: 450,
          paiOuTouro: '',
          maeBrinco: '',
          sisbov: '',
          pastoOuLote: 'Pasto Fundo',
          dataUltimaCobertura: '',
          dataSecagemPrevista: '',
          dataPartoPrevisto: '',
          situacao: 'ativo',
          dataSituacao: '2026-01-10',
          numeroGtaSaida: '',
          valorAquisicao: 0,
          valorVenda: 0,
          observacoes: '',
        },
        {
          id: 'a3',
          propriedadeId: 'p1',
          safraId: '',
          brinco: '202',
          nome: 'Bezerra Bela',
          especie: 'bovino_leite',
          categoria: 'bezerro',
          raca: 'Girolando',
          sexo: 'F',
          quantidadeCabecas: 1,
          dataNascimento: '2026-01-01',
          pesoAtualKg: 90,
          paiOuTouro: '',
          maeBrinco: '104',
          sisbov: '',
          pastoOuLote: 'Bezerreiro',
          dataUltimaCobertura: '',
          dataSecagemPrevista: '',
          dataPartoPrevisto: '',
          situacao: 'ativo',
          dataSituacao: '2026-01-01',
          numeroGtaSaida: '',
          valorAquisicao: 0,
          valorVenda: 0,
          observacoes: '',
        },
        {
          id: 'a4',
          propriedadeId: 'p1',
          safraId: '',
          brinco: '99',
          nome: 'Estrela',
          especie: 'bovino_leite',
          categoria: 'vaca_seca',
          raca: 'Jersey',
          sexo: 'F',
          quantidadeCabecas: 1,
          dataNascimento: '',
          pesoAtualKg: 480,
          paiOuTouro: '',
          maeBrinco: '',
          sisbov: '',
          pastoOuLote: 'Piquete Pré-parto',
          dataUltimaCobertura: '2025-09-20',
          dataSecagemPrevista: '2026-05-01',
          dataPartoPrevisto: '2026-06-30',
          situacao: 'secagem',
          dataSituacao: '2026-05-01',
          numeroGtaSaida: '',
          valorAquisicao: 0,
          valorVenda: 0,
          observacoes: '',
        },
      ],
      pesagens: [
        {
          id: 'ps1',
          animalId: 'a2',
          identificacaoAnimal: 'LOTE-01',
          dataPesagem: '2026-04-16',
          pesoKg: 390,
          quantidadeCabecas: 10,
          observacao: '',
        },
        {
          id: 'ps2',
          animalId: 'a2',
          identificacaoAnimal: 'LOTE-01',
          dataPesagem: '2026-06-15',
          pesoKg: 450,
          quantidadeCabecas: 10,
          observacao: '',
        },
      ],
      eventosRebanho: [
        {
          id: 'ev1',
          propriedadeId: 'p1',
          safraId: '',
          identificacaoAnimal: 'Vaca Mimosa',
          tipoEvento: 'antibiotico_carencia',
          dataEvento: '2026-06-13',
          dataLiberacao: '2026-06-18',
          diasCarencia: 5,
          numeroGta: '',
          observacao: '',
          status: 'ativo',
        },
      ],
    });

    expect(resumo.totalCabecasAtivas).toBe(13);
    expect(resumo.totalVacasLactacao).toBe(1);
    expect(resumo.totalBoisEngorda).toBe(10);
    expect(resumo.totalBezerros).toBe(1);
    expect(resumo.totalVacasSecas).toBe(1);
    // 600 + (450*10) + 90 + 480 = 5670 kg -> 5670 / 30 = 189 @
    expect(resumo.pesoVivoTotalKg).toBe(5670);
    expect(resumo.totalArrobasEstimadas).toBe(189);
    // 7500 + (15*300*10) + (3*300) + (16*300) = 7500 + 45000 + 900 + 4800 = 58200
    expect(resumo.valorPatrimonioEstimado).toBe(58200);
    expect(resumo.gmdPorAnimal.a2).toEqual({
      gmdKgDia: 1,
      ganhoKg: 60,
      dias: 60,
      arrobasAtuais: 15,
    });
    expect(resumo.gmdMedioRebanho).toBe(1);
    expect(resumo.secagensProximas15d.map((a) => a.id)).toEqual(['a1']);
    expect(resumo.partosProximos30d.map((a) => a.id)).toEqual(['a4']);
    expect(resumo.carenciasAtivas).toBe(1);
  });

  it('interpreta comandos de WhatsApp do Rebanho (cadastro, nascimento, pesagem, prenhez, baixa e resumo)', () => {
    const cad = interpretarComandoAgroTexto('Cadastrei vaca Mimosa brinco 104 holandesa 580 kg');
    expect(cad?.kind).toBe('cadastro_animal');
    if (cad?.kind === 'cadastro_animal') {
      expect(cad.brinco).toBe('104');
      expect(cad.nome).toBe('Mimosa');
      expect(cad.categoria).toBe('vaca_lactacao');
      expect(cad.raca.toLowerCase()).toBe('holandesa');
      expect(cad.pesoKg).toBe(580);
    }

    const cria = interpretarComandoAgroTexto('Nasceu bezerro macho da vaca Mimosa');
    expect(cria?.kind).toBe('cadastro_animal');
    if (cria?.kind === 'cadastro_animal') {
      expect(cria.ehNascimento).toBe(true);
      expect(cria.categoria).toBe('bezerro');
      expect(cria.sexo).toBe('M');
      expect(cria.maeBrinco).toBe('Mimosa');
    }

    const pes = interpretarComandoAgroTexto('Pesei brinco 104 deu 610 kg');
    expect(pes?.kind).toBe('pesagem_animal');
    if (pes?.kind === 'pesagem_animal') {
      expect(pes.identificacao).toBe('brinco 104');
      expect(pes.pesoKg).toBe(610);
    }

    const pren = interpretarComandoAgroTexto('Prenhez confirmada vaca Mimosa hoje');
    expect(pren?.kind).toBe('prenhez_animal');
    if (pren?.kind === 'prenhez_animal') {
      expect(pren.identificacao).toBe('vaca Mimosa');
      expect(pren.dataCobertura).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    const baixaVenda = interpretarComandoAgroTexto('Baixa vaca 104 vendida por 4200 GTA 99812');
    expect(baixaVenda?.kind).toBe('baixa_animal');
    if (baixaVenda?.kind === 'baixa_animal') {
      expect(baixaVenda.identificacao).toBe('vaca 104');
      expect(baixaVenda.situacao).toBe('vendido');
      expect(baixaVenda.valorVenda).toBe(4200);
      expect(baixaVenda.numeroGta).toBe('99812');
    }

    const baixaMorte = interpretarComandoAgroTexto('Morreu 1 novilha');
    expect(baixaMorte?.kind).toBe('baixa_animal');
    if (baixaMorte?.kind === 'baixa_animal') {
      expect(baixaMorte.situacao).toBe('morto');
      expect(baixaMorte.quantidadeBaixa).toBe(1);
    }

    const res = interpretarComandoAgroTexto('Como está meu rebanho?');
    expect(res?.kind).toBe('resumo_rebanho');
  });

  it('interpreta comandos completos de automação 100% pelo Léo (fazenda, safra, declarante, conta rural, edição, exportação e exclusão)', () => {
    const ajuda = interpretarComandoAgroTexto('Quais comandos do agro?');
    expect(ajuda?.kind).toBe('ajuda_agro');

    const prop = interpretarComandoAgroTexto(
      'Cadastrar fazenda São José em Francisco Beltrão PR 45 ha IE 12345678 CIB 98765432 parceria 60%'
    );
    expect(prop?.kind).toBe('cadastro_propriedade');
    if (prop?.kind === 'cadastro_propriedade') {
      expect(prop.nome).toBe('São José');
      expect(prop.municipio).toBe('Francisco Beltrão');
      expect(prop.uf).toBe('PR');
      expect(prop.areaTotalHa).toBe(45);
      expect(prop.inscricaoEstadual).toBe('12345678');
      expect(prop.nirfCib).toBe('98765432');
      expect(prop.tipoContrato).toBe('parceria');
      expect(prop.participacaoPct).toBe(60);
    }

    const safra = interpretarComandoAgroTexto(
      'Cadastrar safra Soja 2026/27 50 ha orçamento 180.000 meta 65 sc talhão 2'
    );
    expect(safra?.kind).toBe('cadastro_safra');
    if (safra?.kind === 'cadastro_safra') {
      expect(safra.nome).toBe('Soja 2026/27');
      expect(safra.culturaOuAtividade).toBe('Soja');
      expect(safra.areaHa).toBe(50);
      expect(safra.orcamentoCusteio).toBe(180000);
      expect(safra.metaProdutividadeSacasHa).toBe(65);
      expect(safra.talhaoOuLote).toBe('talhão 2');
    }

    const cfg = interpretarComandoAgroTexto(
      'Configurar declarante LCDPR João da Silva CPF 123.456.789-00 prejuízo acumulado 25.000'
    );
    expect(cfg?.kind).toBe('config_fiscal_agro');
    if (cfg?.kind === 'config_fiscal_agro') {
      expect(cfg.nomeDeclarante).toBe('João da Silva');
      expect(cfg.cpfDeclarante).toBe('12345678900');
      expect(cfg.prejuizoAcumuladoAnterior).toBe(25000);
    }

    const cta = interpretarComandoAgroTexto('Cadastrar conta rural Sicredi agência 0710 conta 12345-6');
    expect(cta?.kind).toBe('cadastro_conta_agro');
    if (cta?.kind === 'cadastro_conta_agro') {
      expect(cta.bancoCodigo).toBe('748');
      expect(cta.agencia).toBe('0710');
      expect(cta.numeroConta).toBe('12345-6');
      expect(cta.tipoConta).toBe('rural');
    }

    const cadSisbov = interpretarComandoAgroTexto(
      'Cadastrei vaca Mimosa brinco 104 holandesa 580 kg SISBOV BR123456 nascida em 10/03/2023'
    );
    expect(cadSisbov?.kind).toBe('cadastro_animal');
    if (cadSisbov?.kind === 'cadastro_animal') {
      expect(cadSisbov.sisbov).toBe('BR123456');
      expect(cadSisbov.dataNascimento).toBe('2023-03-10');
    }

    const secar = interpretarComandoAgroTexto('Secar vaca Mimosa');
    expect(secar?.kind).toBe('editar_animal_rebanho');
    if (secar?.kind === 'editar_animal_rebanho') {
      expect(secar.identificacao).toBe('vaca Mimosa');
      expect(secar.novaSituacao).toBe('secagem');
    }

    const mover = interpretarComandoAgroTexto('Mover brinco 104 para piquete 3 SISBOV BR99999');
    expect(mover?.kind).toBe('editar_animal_rebanho');
    if (mover?.kind === 'editar_animal_rebanho') {
      expect(mover.identificacao).toBe('brinco 104');
      expect(mover.pastoOuLote).toBe('piquete 3');
      expect(mover.sisbov).toBe('BR99999');
    }

    const expZip = interpretarComandoAgroTexto('Baixar dossiê contador agro 2026');
    expect(expZip?.kind).toBe('exportar_agro_arquivo');
    if (expZip?.kind === 'exportar_agro_arquivo') {
      expect(expZip.formato).toBe('dossie_zip');
      expect(expZip.anoFiscal).toBe('2026');
    }

    const expReb = interpretarComandoAgroTexto('Exportar inventário rebanho');
    expect(expReb?.kind).toBe('exportar_agro_arquivo');
    if (expReb?.kind === 'exportar_agro_arquivo') {
      expect(expReb.formato).toBe('rebanho_csv');
    }

    const expTxt = interpretarComandoAgroTexto('Exportar LCDPR txt');
    expect(expTxt?.kind).toBe('exportar_agro_arquivo');
    if (expTxt?.kind === 'exportar_agro_arquivo') {
      expect(expTxt.formato).toBe('lcdpr_txt');
    }

    const barterEnt = interpretarComandoAgroTexto('Entreguei 150 sacas do barter Coamo');
    expect(barterEnt?.kind).toBe('acao_agro_registro');
    if (barterEnt?.kind === 'acao_agro_registro') {
      expect(barterEnt.acao).toBe('entrega_barter');
      expect(barterEnt.quantidade).toBe(150);
    }

    const credQuit = interpretarComandoAgroTexto('Quitar pronaf Banco do Brasil');
    expect(credQuit?.kind).toBe('acao_agro_registro');
    if (credQuit?.kind === 'acao_agro_registro') {
      expect(credQuit.acao).toBe('quitar_credito');
    }

    const libCar = interpretarComandoAgroTexto('Liberar vaca Mimosa da carência');
    expect(libCar?.kind).toBe('acao_agro_registro');
    if (libCar?.kind === 'acao_agro_registro') {
      expect(libCar.acao).toBe('liberar_carencia');
      expect(libCar.alvoTexto).toBe('vaca Mimosa');
    }

    const compFiscal = interpretarComandoAgroTexto('Informar CPF 123.456.789-00 NF 4580 no último lançamento agro');
    expect(compFiscal?.kind).toBe('acao_agro_registro');
    if (compFiscal?.kind === 'acao_agro_registro') {
      expect(compFiscal.acao).toBe('completar_fiscal_lancamento');
      expect(compFiscal.cpfCnpj).toBe('12345678900');
      expect(compFiscal.numeroDoc).toBe('4580');
    }

    const exclAn = interpretarComandoAgroTexto('Excluir animal brinco 104');
    expect(exclAn?.kind).toBe('acao_agro_registro');
    if (exclAn?.kind === 'acao_agro_registro') {
      expect(exclAn.acao).toBe('excluir_registro');
      expect(exclAn.tabelaAlvo).toBe('animal');
      expect(exclAn.alvoTexto).toBe('brinco 104');
    }

    // Garante que CSVs compartilhados geram conteúdo válido com cabeçalho
    const csvReb = gerarCsvRebanhoAgro([]);
    expect(csvReb).toContain('Brinco;Nome;Especie');
    const csvLcdpr = gerarCsvLcdprAgro({ lancamentos: [], safras: [], propriedades: [], anoFiscal: '2026' });
    expect(csvLcdpr).toContain('Data;Status_Regime_Caixa');
  });

  it('valida fallback IA livre, OCR de GTA/frigorífico/balança, auditoria GTA e config automática do contador', () => {
    expect(pareceMensagemAgroLivre('Comprei dez novilhas girolando do seu Pedro por 45 mil')).toBe(true);
    expect(pareceMensagemAgroLivre('Oi, tudo bem?')).toBe(false);

    // .xml sem texto e foto de GTA/balança devem ser reconhecidos como anexos Agro
    expect(
      pareceAnexoOuComandoAgro({
        texto: '',
        mediaUrl: 'data:application/xml;base64,PG5mZT48L25mZT4=',
        fileName: 'nfe123.xml',
      })
    ).toBe(true);
    expect(
      pareceAnexoOuComandoAgro({
        texto: 'GTA saída frigorífico 18 bois',
        mediaUrl: 'data:image/jpeg;base64,/9j/',
        fileName: 'gta.jpg',
      })
    ).toBe(true);

    const iaParsed = parseIntencaoAgroIaJson(
      '```json\n{"kind":"cadastro_animal","ehNascimento":false,"brinco":"305","nome":"Famosa","especie":"bovino_leite","categoria":"novilha","raca":"Girolando","sexo":"F","quantidadeCabecas":1,"pesoKg":320,"pastoOuLote":"Pasto Frente","valorAquisicao":4500}\n```',
      'Comprei uma novilha Famosa girolando 320 kg brinco 305 por 4500'
    );
    expect(iaParsed?.kind).toBe('cadastro_animal');
    if (iaParsed?.kind === 'cadastro_animal') {
      expect(iaParsed.brinco).toBe('305');
      expect(iaParsed.valorAquisicao).toBe(4500);
      expect(iaParsed.pastoOuLote).toBe('Pasto Frente');
    }

    const rom = parseDocumentoAgroPorImagemJson(
      JSON.stringify({
        tipoDocumento: 'romaneio_frigorifico',
        numeroGta: '554321',
        contraparte: 'Frigorífico Sul',
        quantidadeCabecas: 15,
        pesoCarcacaKg: 4500,
        valorTotal: 87000,
      })
    );
    expect(rom?.tipoDocumento).toBe('romaneio_frigorifico');
    expect(rom?.arrobasTotais).toBe(300);
    expect(rom?.numeroGta).toBe('554321');

    const bal = parseDocumentoAgroPorImagemJson(
      JSON.stringify({
        tipoDocumento: 'ticket_balanca',
        produtoGrao: 'Soja',
        pesoLiquidoKg: 36000,
        umidadePct: 13.5,
      })
    );
    expect(bal?.tipoDocumento).toBe('ticket_balanca');
    expect(bal?.sacasLiquidas).toBe(600);

    const aud = auditarConformidadeLcdpr({
      propriedades: [],
      lancamentos: [],
      animais: [
        {
          id: 'a1',
          propriedadeId: 'p1',
          safraId: '',
          brinco: '10',
          nome: 'Boi 10',
          especie: 'bovino_corte',
          categoria: 'boi_engorda',
          raca: 'Nelore',
          sexo: 'M',
          quantidadeCabecas: 1,
          dataNascimento: '',
          pesoAtualKg: 510,
          paiOuTouro: '',
          maeBrinco: '',
          sisbov: '',
          pastoOuLote: '',
          dataUltimaCobertura: '',
          dataSecagemPrevista: '',
          dataPartoPrevisto: '',
          situacao: 'vendido',
          dataSituacao: '2026-06-01',
          numeroGtaSaida: '',
          valorAquisicao: 0,
          valorVenda: 5200,
          observacoes: '',
        },
      ],
      anoFiscal: '2026',
    });
    expect(aud.pendencias.some((p) => p.lei.includes('12.097/2010'))).toBe(true);

    const cfgCont = interpretarComandoAgroTexto(
      'Configurar contador fiscal@escritorio.com.br WhatsApp contador 46 99911-2233 envio automático mensal'
    );
    expect(cfgCont?.kind).toBe('config_fiscal_agro');
    if (cfgCont?.kind === 'config_fiscal_agro') {
      expect(cfgCont.emailContador).toBe('fiscal@escritorio.com.br');
      expect(cfgCont.whatsappContador).toBe('46999112233');
      expect(cfgCont.envioMensalAutomatico).toBe(true);
    }
  });
});
