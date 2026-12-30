# Privilege · revisão local do site

## Escopo

Mantivemos o modelo da página inicial anterior, com os arcos animados, a navegação responsiva, o guia lateral, a campanha de crédito, os cartões, as abas, as fotografias e o rodapé. O componente original agora está em app/Inicio.tsx e recebe os dados de app/page.tsx. As cinco páginas já existentes conservam seus respectivos conteúdos e leiautes. O cabeçalho e o rodapé de BPO orientam as páginas novas. Mantivemos a tipografia original para respeitar a última orientação.

O projeto usa Next.js App Router, React e PostgreSQL via Prisma. A área do cliente, o login e o agendamento mantêm suas rotas. O site institucional tem renderização no servidor e os fluxos internos continuam com seus provedores de sessão. A cópia local anterior às alterações está em out/site-audit/publico-antes.zip. Não houve implantação, envio de mensagens ou conexão deliberada ao banco oficial.

## Atendimento e operação

- Contabilidade · (46) 3035-1061
- Consultoria · (46) 99980-0010
- BPO · (46) 99920-9463
- Institucional existente · (46) 3035-1018

Os canais foram associados na ordem informada. Chapecó, Luiz Alves, Cascavel, Foz do Iguaçu, Curitiba, São Paulo e Porto Alegre entram como áreas atendidas. A sede continua em Francisco Beltrão. Palmas ficou pendente.

Em /consultor/site, o administrador edita a apresentação das páginas, biografias, metadados, canais e publicações. Os 12 artigos iniciais permanecem como rascunhos. Para publicar, selecione a categoria, o autor real e registre a revisão. Para cases e provas sociais, documente a autorização e anonimize o texto. Desmarcar a publicação e salvar retira a publicação ou recupera a apresentação original da página. Os relatórios mostram os 500 contatos mais recentes e as métricas agregadas de 30 dias.

O contato explícito grava os campos no banco. O visitante decide se quer continuar pelo WhatsApp. Não há envio automático. Origem por referência ou UTM depende de consentimento e disponibilidade. Cliques em WhatsApp, telefone e agendamento indicam intenção. O evento diagnostico representa um pedido registrado. As sete simulações financeiras são feitas no navegador.

## Validação

- Build otimizado do recorte institucional com Next.js 16.2.6 e webpack, banco PostgreSQL em memória e autenticação simulada. O build integral com integrações reais e a sessão real de administrador ainda precisam de homologação.
- 57 páginas com resposta 200, 57 títulos distintos, uma marcação H1 por página, caminho canônico conferido e JSON-LD interpretável. Página inexistente com 404. Artigo em revisão, publicado e retirado com respostas 404, 200 e 404. Conferido o reflexo no sitemap. Sem credencial, a API simulada respondeu 401. Publicação sem comprovação foi recusada.
- Três pedidos fictícios registrados, com origem ChatGPT informada por UTM, links para as três equipes e nenhuma mensagem enviada. As condições de entrega e titularidade das linhas ainda dependem da equipe.
- Capturas locais em 1440, 1024, 768 e 390 px, sem rolagem horizontal na página inicial. O formulário e os botões passaram pela inspeção de largura. Arquivos em out/site-audit/home<LARGURA>.png.
- Lighthouse móvel, uma execução local final na página inicial, com a campanha original. Desempenho 99, acessibilidade 100, SEO 100, LCP 1,44 s, CLS 0 e TBT 120 ms. Arquivo out/site-audit/final.json. INP ainda sem medição em campo. A nota automatizada não certifica conformidade integral com WCAG 2.2 AA.
- Testes com Vitest em lib/site/site.test.ts e lib/rotas-publicas.test.ts. Verificam rotas, canais, rascunhos, cálculos e entradas inválidas.

## SEO e acesso público

A publicação usa títulos, descrições, URLs canônicas, Open Graph, páginas de autoria, perguntas frequentes, links relacionados, dados estruturados e sitemap dinâmico. Foram preservados os endereços anteriores. A [página oficial](https://privilegecontabilidade.cnt.br/) e o [sitemap atual](https://privilegecontabilidade.cnt.br/sitemap.xml) responderam por HTTPS com 200. A resposta indicou Netlify. O [robots atual](https://privilegecontabilidade.cnt.br/robots.txt) permite as páginas públicas pela regra geral.

Na proposta local, a regra geral abrange Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, PerplexityBot e Claude-SearchBot. GPTBot, ClaudeBot e Google-Extended recebem regras separadas de bloqueio. Google-Extended também controla usos de fundamentação no Gemini. A política não garante inclusão em respostas ou exclusão de toda coleta. Agentes acionados por usuários podem tratar robots.txt de modo diferente. O controle de acesso depende de autenticação e autorização no servidor. Não foi possível verificar logs, IPs efetivos ou políticas privadas de firewall e CDN.

Referências para manutenção dos identificadores e das regras de acesso [Google](https://developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers), [Google-Extended](https://developers.google.com/crawling/docs/google-extended), [Bing](https://www.bing.com/webmasters/help/help/which-crawlers-does-bing-use-8c184ec0), [OpenAI](https://developers.openai.com/api/docs/bots), [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) e [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler).

## Antes da publicação

- [ ] Confirmar o portfólio com as duas diretorias, números de WhatsApp, horários, registros profissionais, vínculos, fotos, parcerias, preços e comprovação da campanha de R$ 10 milhões já existente. Confirmar eventual divulgação de cases, entrevistas e avaliações. Revisar trimestralmente.
- [ ] Aprovar o aviso de privacidade, prazo de retenção dos leads e acessos administrativos. Verificar política de consentimento, conteúdo de terceiros e configurações do Analytics.
- [ ] Fazer backup e homologar em PostgreSQL separado. A primeira abertura autorizada do painel prepara site_documentos, site_contatos e site_metricas se a conta tiver permissão. Conferir permissões antes de receber tráfego. Verificar edição, retirada de publicação, autenticação, acesso negado aos demais perfis, login, agenda e área do cliente.
- [ ] Configurar NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION, NEXT_PUBLIC_BING_SITE_VERIFICATION, NEXT_PUBLIC_GA_ID e, se usado, NEXT_PUBLIC_GTM_ID. Com GTM, configurar a tag GA4 e os eventos no contêiner para evitar duplicação. Validar com as contas do proprietário, enviar sitemap ao Google e Bing e conferir logs de rastreadores na Netlify.
- [ ] Conferir links externos, fluxos com teclado e leitor de tela, integrações, mobile e desempenho em homologação. Executar a suíte completa do projeto conforme AGENTS.md antes de publicar. Separar as mudanças não relacionadas no branch. Publicar apenas após autorização e acompanhar erros, conversões e Core Web Vitals.

## Páginas

A página / foi mantida. Os outros caminhos institucionais seguem abaixo. Artigos aprovados usam /conteudos/<slug>.

- /sobre-a-privilege
- /solucoes-por-segmento
- /conteudos
- /cases-de-sucesso
- /ferramentas
- /marcos
- /mauricio-cielo
- /contabilidade-francisco-beltrao
- /consultoria-empresarial-francisco-beltrao
- /bpo-financeiro-francisco-beltrao · mantida
- /contato · mantida
- /contabilidade-empresarial
- /contabilidade-consultiva
- /planejamento-tributario · mantida
- /departamento-fiscal
- /departamento-pessoal
- /abertura-de-empresa-francisco-beltrao · mantida
- /recuperacao-de-creditos-tributarios
- /contabilidade-simples-nacional
- /contabilidade-lucro-presumido
- /contabilidade-lucro-real
- /reforma-tributaria-ibs-cbs
- /auditoria-revisao-fiscal-contabil
- /consultoria-empresarial
- /consultoria-financeira-francisco-beltrao
- /reestruturacao-financeira
- /gestao-de-fluxo-de-caixa
- /planejamento-financeiro
- /planejamento-estrategico
- /formacao-de-precos
- /analise-de-custos-e-rentabilidade
- /analise-de-ponto-de-equilibrio
- /indicadores-de-desempenho
- /gestao-de-capital-de-giro
- /renegociacao-de-dividas-empresariais
- /processos-financeiros
- /diagnostico-empresarial
- /captacao-de-recursos
- /inovacao-e-financiamento
- /consultoria-comercial
- /desenvolvimento-de-liderancas
- /perfil-comportamental
- /treinamentos-empresariais
- /consultoria-para-farmacias
- /contabilidade-para-farmacias
- /distribuidoras-de-medicamentos
- /industrias
- /construcao-civil
- /clinicas-medicas
- /clinicas-odontologicas
- /comercio-varejista
- /prestadores-de-servicos
- /restaurantes-e-alimentacao
- /empresas-de-tecnologia
- /confeccoes-e-industria-textil
- /contabilidade-agronegocio · mantida
