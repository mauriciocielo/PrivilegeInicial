## O que muda

<!-- Uma ou duas frases: o que o cliente ou a equipe vai notar. -->

## Por quê

<!-- Pedido, erro de cliente real ou melhoria. Se for erro, descreva a mensagem que falhou (sem dados reais). -->

## Conferência

- [ ] `npx tsc --noEmit` sem erros
- [ ] Testes do Léo passando (`npx vitest run lib/leo-*.test.ts lib/financas-pessoais*.test.ts`)
- [ ] Banco de perguntas reais passando (`LEO_REGRESSAO=1 npx vitest run lib/leo-regressao.test.ts`), rodado uma vez só: gasta a cota diária da Groq
- [ ] Erro de cliente real? O caso foi adicionado em `lib/leo-regressao.test.ts`
- [ ] Nenhuma consulta nova por telefone sem a checagem de DDD (dado de um cliente nunca vai para outro)
- [ ] Mudou tabela? As colunas novas são criadas com `ADD COLUMN IF NOT EXISTS`
- [ ] Nenhuma outra sessão mexendo nos mesmos arquivos
