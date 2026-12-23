// pageData.tsx — Dados estáticos da Landing Page Privilege

export const consultoriaServices = [
  {
    title: 'BPO Financeiro Estratégico',
    desc: 'Conferimos as movimentações bancárias e mostramos o que entra e sai do caixa.',
    items: ['Gestão de Contas a Pagar/Receber', 'Conciliação Diária', 'Fluxo de Caixa (DFC)']
  },
  {
    title: 'Consultoria e Planejamento Tributário',
    desc: 'Comparamos regimes fiscais e avaliamos o impacto das mudanças tributárias na empresa.',
    items: ['Diagnóstico e Enquadramento', 'Auditoria SPED', 'Planejamento Patrimonial']
  },
  {
    title: 'Controladoria e BI',
    desc: 'Organizamos os dados de vendas e custos para comparar margens e orientar a formação de preços.',
    items: ['DRE por Centro de Custos', 'Formação de preços', 'Painéis de indicadores']
  },
  {
    title: 'Captação de Recursos',
    desc: 'Preparamos estudos de viabilidade para você apresentar seu projeto a instituições financeiras.',
    items: ['Laudos de Viabilidade', 'Linhas de Fomento/BNDES', 'Valuation e M&A']
  },
  {
    title: 'Treinamentos para equipes',
    desc: 'Usamos situações da rotina da empresa para ensinar gestores e equipes a interpretar relatórios financeiros.',
    items: ['Gestão Financeira para Líderes', 'Workshops Setoriais']
  },
  {
    title: 'Consultoria Setorial',
    desc: 'Adaptamos a análise à realidade do produtor rural, do varejista e de quem administra franquias.',
    items: ['Agronegócio (LCDPR)', 'Varejo e Franquias']
  },
];

export const contabilidadeServices = [
  {
    title: 'Abertura e Legalização',
    desc: 'Cuidamos dos documentos para abrir, alterar ou encerrar sua empresa.',
    items: ['Abertura de CNPJ', 'Alterações Contratuais', 'Certidões Negativas']
  },
  {
    title: 'Escrituração Fiscal',
    desc: 'Conferimos notas fiscais, apuramos impostos e preparamos as declarações da empresa.',
    items: ['Apuração (ICMS, PIS, COFINS)', 'Entrega de SPED', 'Gestão de Notas Fiscais']
  },
  {
    title: 'Folha de Pagamento',
    desc: 'Calculamos salários, férias, décimo terceiro, pró-labore e encargos.',
    items: ['Folha e Pró-labore', 'Férias e 13º Salário', 'Encargos Sociais']
  },
  {
    title: 'Contabilidade Consultiva',
    desc: 'Explicamos o que o balanço e a demonstração de resultados revelam sobre a saúde da empresa.',
    items: ['Balanço Patrimonial', 'DRE Anual', 'Indicadores Estratégicos']
  },
  {
    title: 'Imposto de Renda PF',
    desc: 'Preparamos sua declaração de Imposto de Renda e revisamos os dados de rendimentos e patrimônio.',
    items: ['Declaração IRPF', 'Revisão de Restituições', 'Planejamento Patrimonial']
  },
  {
    title: 'Certificação Digital',
    desc: 'Orientamos a emissão e a renovação do e-CPF e do e-CNPJ.',
    items: ['e-CNPJ', 'e-CPF', 'Validação Eletrônica']
  },
];

export const cnds = [
  { label: 'CND Receita Federal & PGFN', url: 'https://solucoes.receita.fazenda.gov.br/servicos/certidaointernet/PJ/emitir' },
  { label: 'CND Previdenciária (INSS)', url: 'https://www.fazenda.gov.br/cidadao/certidoes' },
  { label: 'CND FGTS (Caixa)', url: 'https://consulta-crf.caixa.gov.br/consultacrf/main.asp' },
  { label: 'CND Débitos Estaduais (SEFAZ-PR)', url: 'https://www.fazenda.pr.gov.br/certidao' },
];

export const faqs = [
  {
    q: 'O que é BPO financeiro?',
    a: 'É a terceirização de tarefas financeiras. A Privilege acompanha as contas a pagar e a receber, confere os extratos bancários e prepara relatórios de fluxo de caixa para você acompanhar os resultados.',
  },
  {
    q: 'Como faço para trocar de contador?',
    a: 'Começamos com uma conversa gratuita para entender a situação da empresa. Depois, entramos em contato com o escritório anterior, organizamos os documentos e conferimos os saldos contábeis e fiscais para dar continuidade ao trabalho.',
  },
  {
    q: 'Quais regimes tributários a Privilege atende?',
    a: 'Atendemos empresas do Simples Nacional, do Lucro Presumido e do Lucro Real. Também podemos comparar os regimes com base nas atividades e nos resultados da sua empresa.',
  },
  {
    q: 'Posso contratar a Privilege se a minha empresa fica em outra cidade?',
    a: 'Sim. Nossa sede fica em Francisco Beltrão, no Paraná, e atendemos empresas de todo o Brasil por videoconferência e pelos nossos canais digitais.',
  },
];

export const setoresAtuacao = [
  { title: 'Farmácias e Distribuidoras', desc: 'Regimes específicos, ST e margem.' },
  { title: 'Construção Civil', desc: 'Exclusão ICMS, gestão de obras e retenções.' },
  { title: 'Agronegócio', desc: 'LCDPR, patrimonial e sucessório.' },
  { title: 'Varejo e Franquias', desc: 'BPO, DRE e controle de estoques.' }
];

export const metodologiaPassos = [
  { step: '01', title: 'Diagnóstico', desc: 'Mapeamento analítico das operações e riscos.' },
  { step: '02', title: 'Estruturação', desc: 'Planejamento tributário e processos.' },
  { step: '03', title: 'Execução', desc: 'BPO, Controladoria e Fiscal.' },
  { step: '04', title: 'Gestão', desc: 'KPIs e comitê estratégico mensal.' }
];
