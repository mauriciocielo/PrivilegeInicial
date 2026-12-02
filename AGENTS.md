<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Privilege Léo (assistente de finanças pessoais no WhatsApp)

Arquivos principais: `lib/financas-pessoais*.ts`, `lib/leo-*.ts`, `lib/whatsapp-service.ts`, `app/api/cron/financas-pessoais-lembrete/route.ts`.

## Uma frente por vez
- Só **uma sessão de IA** mexe no Léo por vez. Duas sessões no mesmo repositório já apagaram o trabalho uma da outra (colunas do SELECT da rotina matinal, reação 👀).
- Se precisar de duas frentes em paralelo, cada uma vai num **branch próprio com pull request**, nunca as duas direto na `main`.
- Antes de editar, confira `git status` e `git diff`: arquivo alterado que não é seu é de outra sessão. Investigue antes de reverter.

## Antes de publicar
1. `npx tsc --noEmit`
2. Testes do Léo: `npx vitest run lib/leo-*.test.ts lib/financas-pessoais*.test.ts lib/formatar-whatsapp.test.ts`
3. Banco de perguntas reais (fluxo completo do WhatsApp): `LEO_REGRESSAO=1 npx vitest run lib/leo-regressao.test.ts`. Rode **uma vez**: as buscas na web gastam a cota diária da Groq, a mesma dos clientes (ou configure `GROQ_API_KEY_TESTES`).
4. `npm run build`

## Banco de perguntas reais
- Todo erro que um cliente de verdade encontrar vira um caso em `lib/leo-regressao.test.ts` **antes** da correção (o teste falha, a correção faz passar).
- Nunca use dados reais do cliente no teste: troque nome, telefone e valores.

## Regras que não podem quebrar
- Dado de um cliente nunca vai para outro: as chaves são `phone:<8 últimos dígitos>`, então toda consulta por telefone passa pela checagem de DDD (`telefoneConfereComAssinaturaPf`).
- Sem aceite da versão vigente do termo (`VERSAO_TERMO_LEO`), o Léo não trata dados do cliente.
- O banco do `.env` é o de **produção** (Railway).
