import { describe, expect, it } from 'vitest';
import {
  detectarCotasFaltantesNoLote,
  extrairDadosBoletoConsorcio,
  extrairUserIdDeOwnerConsorcio,
  identificarClienteDoBoleto,
  montarMensagemBoletoConsorcio,
  ownerIdWhatsAppConsorcio,
  type ClienteConsorcioItem,
  type CotaConsorcioItem,
} from './consorcio-utils';
import {
  calcularComissoesCarteiraConsorcio,
  detectarComprovantePagamentoConsorcio,
  gerarCsvModeloCarteiraConsorcio,
  parsearPlanilhaCarteiraConsorcio,
} from './consorcio-carteira-pro';
import { resolveWhatsAppOwnerId } from './whatsapp-owner';
import {
  extrairCadastroConsorcioHeuristico,
  renderizarLegendaAssembleiaConsorcio,
} from './consorcio-service';
import { montarBlocoEstiloConsultorConsorcio } from './whats-pessoal-perfil';
import { extrairSinaisMemoriaContato } from './consorcio-aprendizado';
import {
  CATEGORIAS_CONHECIMENTO_ZOE,
  INTELIGENCIA_NATIVA_CONSORCIOS,
  PLAYBOOK_INICIAL_ZOE,
} from './consorcio-inteligencia';
import {
  calcularRadarOportunidadesConsorcio,
  montarMensagemSimulacaoWhatsApp,
  simularConsorcioVsFinanciamento,
} from './consorcio-simulador';
import {
  classificarComandoConsultorZoe,
  ehTelefoneAssessorOuEquipe,
  extrairIntencaoAgendamentoZoe,
  sugerirHorariosLivresZoe,
} from './consorcio-rotina';
import {
  ROTA_SOMENTE_CONSORCIO,
  destinoPosLoginUsuario,
  ehSomenteConsorcio,
  ehUsuarioStandaloneSemEmpresa,
  ehUsuarioTelaConsorcio,
} from './rotas-modulos';

const CLIENTES_MOCK: ClienteConsorcioItem[] = [
  {
    id: 'cli-1',
    nome: 'Marcos Vinícius Oliveira',
    cpfCnpj: '123.456.789-00',
    telefone: '46999112233',
    email: 'marcos@teste.com',
    vendedorId: 'vend-1',
    vendedorNome: 'Carlos Mendes',
    whatsappGrupoJid: '120363000111222@g.us',
    whatsappGrupoNome: 'Consórcio · Marcos Oliveira',
    status: 'ativo',
    observacoes: '',
    createdAt: '',
  },
  {
    id: 'cli-2',
    nome: 'Construtora Horizonte Ltda',
    cpfCnpj: '12.345.678/0001-90',
    telefone: '46988001122',
    email: 'fin@horizonte.com',
    vendedorId: 'vend-1',
    vendedorNome: 'Carlos Mendes',
    whatsappGrupoJid: '120363000999888@g.us',
    whatsappGrupoNome: 'Horizonte · Cartas Imóvel',
    status: 'ativo',
    observacoes: '',
    createdAt: '',
  },
];

const COTAS_MOCK: CotaConsorcioItem[] = [
  {
    id: 'cota-1',
    clienteId: 'cli-1',
    clienteNome: 'Marcos Vinícius Oliveira',
    vendedorId: 'vend-1',
    vendedorNome: 'Carlos Mendes',
    administradoraId: 'adm-1',
    administradora: 'Porto Seguro',
    tipoBem: 'imovel',
    grupo: '1045',
    cota: '088',
    valorCarta: 400000,
    valorParcela: 2450.5,
    diaVencimento: 15,
    diaAssembleia: 20,
    parcelasPagas: 12,
    prazoTotal: 180,
    status: 'ativa',
    observacoes: '',
    createdAt: '',
  },
  {
    id: 'cota-2',
    clienteId: 'cli-2',
    clienteNome: 'Construtora Horizonte Ltda',
    vendedorId: 'vend-1',
    vendedorNome: 'Carlos Mendes',
    administradoraId: 'adm-2',
    administradora: 'Ademicon',
    tipoBem: 'pesados',
    grupo: '2200',
    cota: '15',
    valorCarta: 650000,
    valorParcela: 4100,
    diaVencimento: 10,
    diaAssembleia: 18,
    parcelasPagas: 24,
    prazoTotal: 120,
    status: 'contemplada',
    observacoes: '',
    createdAt: '',
  },
];

describe('Módulo Assessores de Consórcio — Parser de Boletos, Match Automático e Rotas', () => {
  it('extrai pagador, CPF (ignorando CNPJ do beneficiário), grupo/cota, valor, vencimento e linha digitável', () => {
    const textoPdf = `
      BENEFICIÁRIO: PORTO SEGURO ADMINISTRADORA DE CONSORCIOS LTDA - CNPJ: 48.041.735/0001-90
      34191.09008 63571.277308 71444.640008 1 95810000245050
      Data de Vencimento: 15/12/2026
      (=) Valor do Documento: R$ 2.450,50
      Grupo/Cota: 1045/088
      Pagador: Marcos Vinícius Oliveira - CPF: 123.456.789-00
      Rua Pará, 100 - Francisco Beltrão - PR
    `;

    const dados = extrairDadosBoletoConsorcio(textoPdf, 'boleto_dezembro.pdf');
    expect(dados.cpfCnpj).toBe('12345678900');
    expect(dados.pagador).toBe('Marcos Vinícius Oliveira');
    expect(dados.grupo).toBe('1045');
    expect(dados.cota).toBe('088');
    expect(dados.valor).toBe(2450.5);
    expect(dados.vencimento).toBe('2026-12-15');
    expect(dados.linhaDigitavel).toContain('34191.09008');

    const match = identificarClienteDoBoleto(dados, CLIENTES_MOCK, COTAS_MOCK, 'boleto_dezembro.pdf');
    expect(match.confianca).toBe('alta');
    expect(match.clienteId).toBe('cli-1');
    expect(match.cotaId).toBe('cota-1');
    expect(match.destinoJid).toBe('120363000111222@g.us');
  });

  it('identifica cliente por Grupo + Cota mesmo sem CPF no boleto', () => {
    const dados = extrairDadosBoletoConsorcio(
      'Administradora Ademicon\nGrupo: 2200 Cota: 0015\nVencimento: 10/12/2026\nValor Cobrado: 4.100,00',
      'parcela.pdf'
    );
    const match = identificarClienteDoBoleto(dados, CLIENTES_MOCK, COTAS_MOCK, 'parcela.pdf');
    expect(match.confianca).toBe('alta');
    expect(match.clienteId).toBe('cli-2');
    expect(match.destinoJid).toBe('120363000999888@g.us');
  });

  it('identifica cliente por similaridade de nome e monta mensagem completa de boleto', () => {
    const dados = extrairDadosBoletoConsorcio(
      'Pagador: MARCOS VINICIUS OLIVEIRA\nVencimento: 15/12/2026\nValor do Documento: 2.450,50',
      'boleto.pdf'
    );
    const match = identificarClienteDoBoleto(dados, CLIENTES_MOCK, COTAS_MOCK, 'boleto.pdf');
    expect(match.clienteId).toBe('cli-1');
    expect(match.confianca).toBe('alta');

    const msg = montarMensagemBoletoConsorcio({
      clienteNome: match.clienteNome,
      valor: dados.valor,
      vencimento: dados.vencimento,
      grupo: match.grupo,
      cota: match.cota,
      linhaDigitavel: '34191.09008 63571.277308 71444.640008 1 95810000245050',
    });
    expect(msg).toContain('Marcos Vinícius Oliveira');
    expect(msg).toContain('15/12/2026');
    expect(msg).toContain('Grupo 1045 · Cota 088');
    expect(msg).toContain('34191.09008');
  });

  it('extrai cadastro rápido por linguagem natural com vendedor e consorciadora no fallback da Zoe', () => {
    const res = extrairCadastroConsorcioHeuristico(
      'Ana Paula Mendes, CPF 987.654.321-11, tel 46998765432, vendedor Carlos Mendes, consorciadora Porto Seguro, imóvel 350 mil, grupo 1090 cota 42, parcela 1.980,00 vence dia 12 assembleia dia 18'
    );
    expect(res.nome).toBe('Ana Paula Mendes');
    expect(res.cpfCnpj).toBe('987.654.321-11');
    expect(res.vendedor).toBe('Carlos Mendes');
    expect(res.administradora).toBe('Porto Seguro');
    expect(res.tipoBem).toBe('imovel');
    expect(res.grupo).toBe('1090');
    expect(res.cota).toBe('42');
    expect(res.valorCarta).toBe('350000,00');
    expect(res.valorParcela).toBe('1.980,00');
    expect(res.diaVencimento).toBe('12');
    expect(res.diaAssembleia).toBe('18');
  });

  it('consultor de consórcio com WhatsApp e NFS-e também abre a tela dedicada (sem barra lateral)', () => {
    const rotas = [ROTA_SOMENTE_CONSORCIO, '/cliente/consorcio', '/cliente/whatsapp', '/cliente/nfse'];
    expect(ehUsuarioTelaConsorcio(rotas)).toBe(true);
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: rotas })).toBe('/cliente/consorcio');
    // Quem só tem a tela de consórcio liberada entre outras não perde a barra lateral
    expect(ehUsuarioTelaConsorcio(['/cliente/consorcio', '/cliente/dashboard', '/cliente/lancamentos'])).toBe(false);
  });

  it('isola rotas do módulo dedicado de Assessores de Consórcios corretamente', () => {
    const rotas = [ROTA_SOMENTE_CONSORCIO, '/cliente/consorcio', '/cliente/whatsapp'];
    expect(ehSomenteConsorcio(rotas)).toBe(true);
    expect(ehUsuarioStandaloneSemEmpresa(rotas)).toBe(true);
    expect(destinoPosLoginUsuario({ role: 'cliente', allowedRoutes: rotas })).toBe('/cliente/consorcio');
    expect(
      destinoPosLoginUsuario({
        role: 'consultor',
        allowedRoutes: [ROTA_SOMENTE_CONSORCIO, '/consultor/consorcio', '/consultor/whatsapp'],
      })
    ).toBe('/consultor/consorcio');
  });

  it('carrega base nativa de inteligência em consórcios e playbook inicial da Zoe com compliance', () => {
    expect(INTELIGENCIA_NATIVA_CONSORCIOS).toContain('11.795/2008');
    expect(INTELIGENCIA_NATIVA_CONSORCIOS).toContain('Lance Embutido');
    expect(INTELIGENCIA_NATIVA_CONSORCIOS).toContain('FGTS');
    expect(INTELIGENCIA_NATIVA_CONSORCIOS).toContain('NUNCA prometer data exata');
    expect(PLAYBOOK_INICIAL_ZOE.length).toBeGreaterThanOrEqual(5);
    const catsValidas = new Set(CATEGORIAS_CONHECIMENTO_ZOE.map((c) => c.id));
    for (const item of PLAYBOOK_INICIAL_ZOE) {
      expect(catsValidas.has(item.categoria)).toBe(true);
      expect(item.titulo.length).toBeGreaterThan(5);
      expect(item.conteudo.length).toBeGreaterThan(30);
    }
  });

  it('simula comparativo patrimonial Consórcio × Financiamento com lance embutido, FGTS e alavancagem', () => {
    const sim = simularConsorcioVsFinanciamento({
      valorCarta: 400000,
      prazoMeses: 180,
      taxaAdmTotalPct: 18,
      fundoReservaPct: 2,
      lanceEmbutidoPct: 25,
      lanceProprioValor: 40000,
      lanceFgtsValor: 20000,
      taxaFinanciamentoAnualPct: 11.49,
      tipoBem: 'imovel',
    });

    expect(sim.lanceEmbutidoValor).toBe(100000);
    expect(sim.creditoLiquido).toBe(300000);
    expect(sim.lanceTotalValor).toBe(160000);
    expect(sim.lanceTotalPct).toBe(40);
    expect(sim.economiaTotalReais).toBeGreaterThan(100000);
    expect(sim.economiaPct).toBeGreaterThan(20);
    expect(sim.rendaAluguelEstimadaMes).toBe(1950);

    const msg = montarMensagemSimulacaoWhatsApp({
      nomeLead: 'Roberto',
      consorciadora: 'Ademicon',
      simulacao: sim,
      prazoMeses: 180,
    });
    expect(msg).toContain('Roberto');
    expect(msg).toContain('Ademicon');
    expect(msg).toContain('Economia Estimada');

    const radar = calcularRadarOportunidadesConsorcio({
      clientes: CLIENTES_MOCK,
      cotas: COTAS_MOCK,
      boletos: [],
      reunioes: [],
      hojeDate: new Date('2026-12-16T12:00:00Z'),
    });
    expect(radar.scoreSaude).toBe(100);
    expect(radar.nivelSaude).toBe('Excelente');
    expect(radar.oportunidades.some((o) => o.tipo === 'assembleia_proxima')).toBe(true);
  });

  it('detecta intenção de agendamento Meet via WhatsApp na Zoe e sugere horários livres sem conflito', () => {
    const baseSegunda = new Date('2026-12-07T12:00:00Z'); // segunda-feira

    const amanha15 = extrairIntencaoAgendamentoZoe('Quero marcar uma conversa amanhã às 15h', baseSegunda);
    expect(amanha15.querAgendar).toBe(true);
    expect(amanha15.dataIso).toBe('2026-12-08');
    expect(amanha15.hora).toBe('15:00');
    expect(amanha15.dataHoraIso).toBe('2026-12-08T15:00');

    const sexta = extrairIntencaoAgendamentoZoe('Pode ser sexta 10:30?', baseSegunda);
    expect(sexta.querAgendar).toBe(true);
    expect(sexta.dataIso).toBe('2026-12-11');
    expect(sexta.hora).toBe('10:30');

    const semHora = extrairIntencaoAgendamentoZoe('Quero agendar uma reunião com vocês', baseSegunda);
    expect(semHora.querAgendar).toBe(true);
    expect(semHora.dataHoraIso).toBe('');

    const naoAgenda = extrairIntencaoAgendamentoZoe('Qual o valor da carta de imóvel?', baseSegunda);
    expect(naoAgenda.querAgendar).toBe(false);

    const livres = sugerirHorariosLivresZoe('2026-12-08', ['2026-12-08T09:00', '2026-12-08T14:00'], 3);
    expect(livres).toEqual(['10:30', '15:30', '17:00']);
  });

  it('suporta cliente multi-cota: override de grupo WhatsApp por cota, apelido e detecção de cotas faltantes no lote', () => {
    const cotasMulti: CotaConsorcioItem[] = [
      ...COTAS_MOCK,
      {
        ...COTAS_MOCK[0],
        id: 'cota-1b',
        grupo: '1045',
        cota: '089',
        apelido: 'Apto Praia #2',
        whatsappGrupoJid: '120363000555666@g.us',
        whatsappGrupoNome: 'Marcos · Grupo PJ',
      },
    ];

    const dados = extrairDadosBoletoConsorcio(
      'Pagador: Marcos Vinícius Oliveira - CPF: 123.456.789-00\nGrupo/Cota: 1045/089\nVencimento: 15/12/2026\nValor do Documento: R$ 2.450,50',
      'boleto_089.pdf'
    );
    const match = identificarClienteDoBoleto(dados, CLIENTES_MOCK, cotasMulti, 'boleto_089.pdf');
    expect(match.cotaId).toBe('cota-1b');
    expect(match.cotaApelido).toBe('Apto Praia #2');
    expect(match.destinoJid).toBe('120363000555666@g.us');
    expect(match.destinoNome).toBe('Marcos · Grupo PJ');

    // Lote só tem a cota 089 de cli-1 -> deve avisar que faltou a cota 088
    const alertas = detectarCotasFaltantesNoLote(
      [{ clienteId: 'cli-1', cotaId: 'cota-1b', grupo: '1045', cota: '089' }],
      CLIENTES_MOCK,
      cotasMulti
    );
    expect(alertas).toHaveLength(1);
    expect(alertas[0].clienteId).toBe('cli-1');
    expect(alertas[0].totalAtivas).toBe(2);
    expect(alertas[0].importadasNoLote).toBe(1);
    expect(alertas[0].cotasFaltantes.map((c) => c.cota)).toEqual(['088']);
  });

  it('reconhece WhatsApp do consultor/equipe com checagem de DDD e classifica comandos do Modo Consultor', () => {
    // DDD + 8 últimos dígitos (isolamento rigoroso)
    expect(ehTelefoneAssessorOuEquipe('5546999887766', '(46) 99988-7766', '')).toBe(true);
    expect(ehTelefoneAssessorOuEquipe('554699887766', '46999887766', '')).toBe(true);
    expect(ehTelefoneAssessorOuEquipe('5511999887766', '46999887766', '')).toBe(false); // DDD diferente!
    expect(ehTelefoneAssessorOuEquipe('5546991112222', '46999887766', '46991112222, 46988887777')).toBe(true);

    const base = new Date('2026-12-07T12:00:00Z');
    expect(
      classificarComandoConsultorZoe(
        'Zoe, cadastra o cliente João Silva CPF 123.456.789-00 imóvel 400 mil grupo 1045 cota 088',
        base
      ).tipo
    ).toBe('cadastrar_cliente_cota');

    const cmdStatus = classificarComandoConsultorZoe('Cota 088 do grupo 1045 foi contemplada!', base);
    expect(cmdStatus.tipo).toBe('atualizar_status_cota');
    expect(cmdStatus.grupo).toBe('1045');
    expect(cmdStatus.cota).toBe('088');
    expect(cmdStatus.novoStatus).toBe('contemplada');

    const cmdMeet = classificarComandoConsultorZoe(
      'Agenda Meet com Rafael Souza tel 46999112233 amanhã às 15h',
      base
    );
    expect(cmdMeet.tipo).toBe('agendar_reuniao');
    expect(cmdMeet.leadNome).toBe('Rafael Souza');
    expect(cmdMeet.leadTelefone).toBe('46999112233');
    expect(cmdMeet.agendamento?.dataHoraIso).toBe('2026-12-08T15:00');

    expect(classificarComandoConsultorZoe('Me passa o resumo da carteira', base).tipo).toBe('resumo_carteira');
  });

  it('unifica sessão WhatsApp isolada consorcio_<userId> entre plataforma WhatsApp e módulo Consórcios', () => {
    const owner = ownerIdWhatsAppConsorcio('usr-abc-123');
    expect(owner).toBe('consorcio_usr-abc-123');
    expect(extrairUserIdDeOwnerConsorcio(owner)).toBe('usr-abc-123');

    const req = new Request('http://localhost:3000/api/whatsapp/chats', {
      headers: { 'x-whatsapp-owner': 'consorcio' },
    });
    const resolved = resolveWhatsAppOwnerId(req, {
      userId: 'usr-abc-123',
      role: 'cliente',
    });
    expect(resolved).toBe('consorcio_usr-abc-123');
  });

  it('importa planilha Excel/CSV, calcula comissões/estorno/ranking e detecta comprovante de pagamento pela Zoe', () => {
    const csvModelo = gerarCsvModeloCarteiraConsorcio();
    expect(csvModelo).toContain('Cliente;CPF_CNPJ');

    const linhas = parsearPlanilhaCarteiraConsorcio(
      [
        {
          Cliente: 'Maria Fernanda Souza',
          CPF: '11122233344',
          WhatsApp: '(46) 99911-2233',
          Segmento: 'Imóvel',
          Grupo: '3050',
          Cota: '112',
          Apelido: 'Casa Nova',
          'Valor Carta': '500.000,00',
          Parcela: '2.900,00',
          Vencimento: '12',
          Assembleia: '18',
          Pagas: '2',
          Prazo: '200',
          Status: 'Ativa',
          'Comissao %': '2,0',
          'Parcelas Comissao': '4',
        },
      ],
      'Ademicon'
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0].cpfCnpj).toBe('111.222.333-44');
    expect(linhas[0].administradora).toBe('Ademicon');
    expect(linhas[0].valorCarta).toBe(500000);
    expect(linhas[0].comissaoPct).toBe(2);
    expect(linhas[0].comissaoParcelas).toBe(4);

    // Comissão total: 2% de 500k = 10.000 em 4 parcelas (2.500/mês); 2 pagas => 5.000 recebida, 5.000 a receber, 2.500 previsão mês, em risco de estorno (< 3 pagas)
    const relCom = calcularComissoesCarteiraConsorcio([
      {
        ...COTAS_MOCK[0],
        id: 'c-com-1',
        valorCarta: 500000,
        parcelasPagas: 2,
        comissaoPct: 2,
        comissaoParcelas: 4,
        status: 'ativa',
        vendedorNome: 'Carlos Mendes',
      },
    ]);
    expect(relCom.comissaoTotalCarteira).toBe(10000);
    expect(relCom.comissaoRecebida).toBe(5000);
    expect(relCom.comissaoAReceber).toBe(5000);
    expect(relCom.previsaoMesAtual).toBe(2500);
    expect(relCom.cotasEmRiscoEstorno).toBe(1);
    expect(relCom.rankingVendedores[0].vendedorNome).toBe('Carlos Mendes');

    const compOk = detectarComprovantePagamentoConsorcio(
      'Segue o comprovante do pagamento da cota 088 grupo 1045 valor R$ 2.450,50'
    );
    expect(compOk.ehComprovante).toBe(true);
    expect(compOk.cotaDetectada).toBe('088');
    expect(compOk.grupoDetectado).toBe('1045');
    expect(compOk.valorDetectado).toBe(2450.5);

    const naoComp = detectarComprovantePagamentoConsorcio('Oi Zoe, manda a 2ª via do meu boleto?');
    expect(naoComp.ehComprovante).toBe(false);
  });

  it('calcula comissão em 13 meses (carência no 1º pagamento + 1/12 do 2º ao 13º) e à vista (1x)', () => {
    // Regra 13 meses: carta 600k, 2% => R$ 12.000 total (R$ 1.000/mês em 12x após o 1º pagto)
    // 1) Cliente pagou 1 parcela => 0/12 liberada (carência), R$ 0 recebida, R$ 12.000 a receber, próxima R$ 1.000
    const rel1 = calcularComissoesCarteiraConsorcio([
      {
        ...COTAS_MOCK[0],
        id: 'c-13m-1',
        valorCarta: 600000,
        parcelasPagas: 1,
        comissaoPct: 2,
        comissaoParcelas: 13,
        status: 'ativa',
      },
    ]);
    expect(rel1.comissaoTotalCarteira).toBe(12000);
    expect(rel1.comissaoRecebida).toBe(0);
    expect(rel1.comissaoAReceber).toBe(12000);
    expect(rel1.previsaoMesAtual).toBe(1000);
    expect(rel1.itensPorCota[0].parcelasComissaoPagas).toBe(0);
    expect(rel1.itensPorCota[0].totalParcelasComissao).toBe(12);
    expect(rel1.itensPorCota[0].aguardandoCarencia1a).toBe(false);

    // 2) Cliente ainda não pagou (0 pagas) => aguardandoCarencia1a = true e próxima parcela = 0
    const rel0 = calcularComissoesCarteiraConsorcio([
      {
        ...COTAS_MOCK[0],
        id: 'c-13m-0',
        valorCarta: 600000,
        parcelasPagas: 0,
        comissaoPct: 2,
        comissaoParcelas: 13,
        status: 'ativa',
      },
    ]);
    expect(rel0.previsaoMesAtual).toBe(0);
    expect(rel0.itensPorCota[0].aguardandoCarencia1a).toBe(true);

    // 3) Cliente pagou 4 parcelas => 3/12 liberadas (R$ 3.000 recebida, R$ 9.000 a receber)
    // + 1 cota à vista (comissaoParcelas: 1) com 1 paga => 100% recebida
    const relMisto = calcularComissoesCarteiraConsorcio([
      {
        ...COTAS_MOCK[0],
        id: 'c-13m-4',
        valorCarta: 600000,
        parcelasPagas: 4,
        comissaoPct: 2,
        comissaoParcelas: 13,
        status: 'ativa',
      },
      {
        ...COTAS_MOCK[0],
        id: 'c-avista',
        valorCarta: 200000,
        parcelasPagas: 1,
        comissaoPct: 1.5,
        comissaoParcelas: 1,
        status: 'ativa',
      },
    ]);
    // 12.000 + 3.000 = 15.000 total; 3.000 + 3.000 = 6.000 recebida; 9.000 a receber
    expect(relMisto.comissaoTotalCarteira).toBe(15000);
    expect(relMisto.comissaoRecebida).toBe(6000);
    expect(relMisto.comissaoAReceber).toBe(9000);
    expect(relMisto.itensPorCota[0].parcelasComissaoPagas).toBe(3);
    expect(relMisto.itensPorCota[1].modalidadeLabel).toBe('À vista (1x)');
    expect(relMisto.itensPorCota[1].parcelasComissaoPagas).toBe(1);
    expect(relMisto.itensPorCota[1].proximaParcelaComissao).toBe(0);
  });

  it('monta diretriz de estilo pessoal e profissional para o consultor de consórcios', () => {
    const base = montarBlocoEstiloConsultorConsorcio(null, true);
    expect(base).toContain('próximo, caloroso e humano');
    expect(base).toContain('profissionalismo');

    const pausado = montarBlocoEstiloConsultorConsorcio(null, false);
    expect(pausado).toBe('');

    const comPerfil = montarBlocoEstiloConsultorConsorcio(
      {
        resumoEstilo: 'Direto, acolhedor e consultivo.',
        saudacoes: ['Bom dia', 'Tudo certo?'],
        expressoesTipicas: ['combinado', 'perfeito'],
        usoEmojis: 'Usa poucos emojis (👍).',
        tamanhoMedioMensagens: '2 a 3 linhas',
        jeitoComercial: 'Escuta o objetivo antes de mandar simulação.',
        exemplosReais: [
          { pergunta: 'Quanto fica uma carta de 300k?', respostaDono: 'Bom dia! Para 300 mil consigo montar uma estratégia bem leve pra você.' },
        ],
        instrucoesClonagem: 'Mantenha tom próximo sem perder a postura consultiva.',
        mensagensAnalisadas: 42,
        atualizadoEm: '2026-12-21T10:00:00.000Z',
      },
      true
    );
    expect(comPerfil).toContain('42 MENSAGENS REAIS');
    expect(comPerfil).toContain('Direto, acolhedor e consultivo.');
    expect(comPerfil).toContain('Bom dia, Tudo certo?');
    expect(comPerfil).toContain('EQUILÍBRIO OBRIGATÓRIO');
  });

  it('extrai sinais de memória individual por contato (nome, objetivo, estratégia e valor)', () => {
    const s = extrairSinaisMemoriaContato(
      'Oi, quero uma carta de 450 mil para investir em renda de aluguel usando lance embutido e FGTS',
      'Ricardo Almeida'
    );
    expect(s.nomePreferido).toBe('Ricardo');
    expect(s.objetivo).toBe('Renda / Investimento Imobiliário');
    expect(s.valorInteresse).toBe(450000);
    expect(s.preferenciaEstrategia).toContain('Lance embutido');
    expect(s.preferenciaEstrategia).toContain('Uso de FGTS');
  });

  it('personaliza legenda de assembleia com {nome}, {cota_contemplada}, {cota} e {grupo}', () => {
    const out = renderizarLegendaAssembleiaConsorcio({
      template:
        'Bom dia {nome}! Tudo bem?\nNeste mês, a cota contemplada foi a {cota_contemplada}, e a sua cota é: {cota} do grupo {grupo}.',
      clienteNome: 'Mauricio Silva',
      cota: '3147',
      grupo: '910',
      cotaContemplada: '762',
    });
    expect(out).toBe(
      'Bom dia Mauricio! Tudo bem?\nNeste mês, a cota contemplada foi a 762, e a sua cota é: 3147 do grupo 910.'
    );
  });
});
