import db from './prisma';
import { hojeBrasilia } from './nfse/dps';
import { reais, acompanhamento } from './leo-acompanhamento';
import { valorSoltoDaMensagem } from './leo-valor-solto';
import { limiteLancamentoSemConfirmar } from './leo-intencao';
import { telefoneConfereComAssinaturaPf } from './financas-pessoais-aprendizado';
import { VERSAO_TERMO_LEO } from './leo-termo-versao';
import { SO_ASSINATURA_LEO } from './assinatura-modulo';

export async function gravarComConferencia(
  p: {owner: string; tipo: string; valor: number; descricao: string; data: string; escopo: string; confirmar: boolean},
  sql: string, ...args: unknown[]
) {
  return db.$transaction(async tx => {
    await tx.$queryRawUnsafe('SELECT 1 FROM pg_advisory_xact_lock(hashtext($1))', 'lancamento:'+p.owner);
    if (!p.confirmar) {
      const [dupla] = await tx.$queryRawUnsafe<Array<{ status: string; descricao: string }>>(
        `SELECT status,descricao FROM financas_pessoais_lancamentos
         WHERE owner_key=$1 AND tipo=$2 AND ABS(valor-$3)<0.005 AND escopo=$4
           AND LOWER(TRIM(descricao))=LOWER(TRIM($5))
           AND (data=$6 OR (LEFT(data,7)=LEFT($6,7) AND status='pendente'))
         ORDER BY created_at DESC LIMIT 1`,p.owner,p.tipo,p.valor,p.escopo,p.descricao,p.data);
      if (dupla) return dupla.status === 'pendente' ? 'pendente' : 'repetido';
    }
    await tx.$executeRawUnsafe(sql,...args);
    return 'gravado';
  });
}

export async function atenderPedidoPessoal(phone: string, texto: string) {
  const t = texto.trim().replace(/[!?.]+$/, '');
  const relatorio = /^(?:me (?:mande|envie) |quero |gerar )?(?:o )?(?:relat[oó]rio (?:executivo|mensal)|pdf (?:do m[eê]s|mensal)|resumo (?:do m[eê]s |mensal )?em pdf)(?: em pdf| pdf)?(?: do m[eê]s passado)?$/i.test(t);
  const comparar = /^(?:onde (?:meus gastos aumentaram|gastei mais)|comparar meses|comparativo do m[eê]s|o que aumentou)$/i.test(t);
  const prever = /(?:at[eé] (?:o |meu |o meu )?(?:pr[oó]ximo )?(?:sal[aá]rio|pagamento)|at[eé] (?:eu )?receber|previs[aã]o de saldo|saldo previsto)/i.test(t);
  const memoria = /^(minhas regras|o que voc[eê] aprendeu|meus h[aá]bitos|minhas prefer[eê]ncias)$/i.test(t);
  const esquecer = /^esque[cç]a (?:a )?regra (?:de )?(.{2,45})$/i.exec(t);
  if (!relatorio && !comparar && !prever && !memoria && !esquecer) return null;
  if (!await telefoneConfereComAssinaturaPf(phone)) return {texto:'Não consegui confirmar sua conta.'};
  const suf = phone.replace(/\D/g,'').slice(-8);
  const [a] = await db.$queryRawUnsafe<Array<{nome:string; dia_pagamento:number; user_id:string; termo_versao_aceita:string}>>(
    `SELECT nome,dia_pagamento,user_id,termo_versao_aceita FROM financas_pessoais_assinaturas
     WHERE RIGHT(REGEXP_REPLACE(phone,'[^0-9]','','g'),8)=$1 AND ${SO_ASSINATURA_LEO}
     ORDER BY updated_at DESC LIMIT 1`,suf);
  if (!a || a.termo_versao_aceita !== VERSAO_TERMO_LEO)
    return {texto:'Preciso confirmar o cadastro e o aceite do termo do titular para consultar esses dados.'};
  const owner = 'phone:'+suf;
  const numero = phone.replace(/\D/g,'');
  const br = numero.length <= 11 ? '55'+numero : numero;
  const keys = [owner, 'wa:'+br.slice(-11), ...(a.user_id ? ['user:'+a.user_id] : [])];
  const hoje = hojeBrasilia();
  if (relatorio) {
    const { relatorioExecutivo } = await import('./leo-relatorio');
    const ate = /passado$/i.test(t) ? new Date(Date.parse(hoje.slice(0,7)+'-01')-86400000).toISOString().slice(0,10) : hoje;
    const pdf = await relatorioExecutivo(keys, a.nome || 'Cliente', ate);
    return { texto:'Seu relatório pessoal até '+ate.split('-').reverse().join('/')+'. Incluí os pagamentos, a comparação mensal e os compromissos em aberto.', pdf, mes:ate.slice(0,7) };
  }
  if (esquecer) {
    const removidas = await db.$executeRawUnsafe('DELETE FROM financas_pessoais_regras_cat WHERE owner_key=$1 AND LOWER(termo)=LOWER($2)',owner,esquecer[1].trim());
    return {texto:removidas ? 'Removi essa regra. Os lançamentos anteriores continuam iguais.' : 'Não encontrei essa regra. Envie *minhas regras* para conferir.'};
  }
  if (memoria) {
    const regras = await db.$queryRawUnsafe<Array<{termo:string;categoria:string}>>(
      'SELECT termo,categoria FROM financas_pessoais_regras_cat WHERE owner_key=$1 ORDER BY created_at DESC LIMIT 10',owner);
    const habitos = await db.$queryRawUnsafe<Array<{descricao:string; n:number; media:number}>>(
      `SELECT LOWER(descricao) descricao,COUNT(*)::int n,AVG(valor) media FROM financas_pessoais_lancamentos
       WHERE owner_key=ANY($1::text[]) AND escopo='pf' AND tipo='despesa' AND status='pago' AND valor>0
       AND origem='whatsapp' AND data BETWEEN $2 AND $3 AND LENGTH(descricao)>2
       GROUP BY LOWER(descricao) HAVING COUNT(DISTINCT data)>=2 ORDER BY COUNT(*) DESC LIMIT 3`,
       keys,new Date(Date.parse(hoje)-89*86400000).toISOString().slice(0,10),hoje);
    return {texto:[
      habitos.length ? '*Gastos repetidos nos últimos 90 dias*' : '',
      ...habitos.map(h=>h.descricao+' · '+h.n+' vezes · média de '+reais(h.media)),
      regras.length ? '*Regras recentes de categoria*' : 'Ainda não há regras de categoria.',
      ...regras.map(r=>r.termo+' → '+r.categoria),
      'Para ensinar, envie “Padaria Central é sempre Alimentação”. Para remover, “esqueça a regra Padaria Central”.',
    ].filter(Boolean).join('\n')};
  }
  return {texto:await acompanhamento(keys,t,Number(a.dia_pagamento))};
}

export async function corrigirConversa(owner: string, texto: string) {
  const t = texto.trim().replace(/[.!]+$/, '');
  const confuso = /^(?:n[aã]o foi isso(?: que eu quis dizer)?|voc[eê] entendeu errado|t[aá] errado|est[aá] errado)$/i.test(t);
  const cartao = /^(?:esse|este|o|essa|a|aquele)(?: [uú]ltim[oa]| gasto)? (?:foi|era) (?:no|em) (cart[aã]o(?: de cr[eé]dito)?|cr[eé]dito|d[eé]bito|pix|dinheiro)$/i.exec(t);
  const empresa = /^(?:esse|este|essa|o)(?: [uú]ltim[oa]| gasto| despesa)? (?:foi|era|[ée]) (?:da|do) (?:minha )?(empresa|pj)$/i.test(t);
  const valor = /^n[aã]o (?:era|foi|[ée]) (r\$\s*)?([\d.,]+)\s*,?\s+(?:era|foi|[ée])\s+(?:r\$\s*)?([\d.,]+)$/i.exec(t);
  const copia = /^apag(?:a|ue|ar) (?:s[oó] |apenas )?(?:o |a )?duplicad[oa]$/i.test(t);
  if (!confuso && !cartao && !empresa && !valor && !copia) return null;
  const semMudanca = 'Não consegui identificar um único lançamento recente. Não alterei nada. Confira em *meus lançamentos*.';
  return db.$transaction(async tx => {
    const lista = await tx.$queryRawUnsafe<Array<{id:string;descricao:string;valor:number;tipo:string;escopo:string;data:string;anexo:boolean;origem:string; protegido:boolean}>>(
      `SELECT id,descricao,valor,tipo,escopo,data,origem,comprovante_data IS NOT NULL AS anexo,
       (COALESCE(to_jsonb(l)->>'external_id','')<>'' OR COALESCE(linha_digitavel,'')<>'' OR COALESCE(to_jsonb(l)->>'viagem_id','')<>'') protegido
       FROM financas_pessoais_lancamentos l WHERE owner_key=$1 AND created_at>=LOCALTIMESTAMP-INTERVAL '30 minutes'
       ORDER BY created_at DESC, id DESC LIMIT 3 FOR UPDATE`,owner);
    const [l, anterior] = lista;
    if (confuso) return 'Não alterei nada. Você pode me dizer “não era 80, era 50”, “esse último foi no cartão” ou “esse gasto foi da empresa”.';
    if (!l || l.origem!=='whatsapp' || l.protegido || !(l.valor>0)) return semMudanca;
    const resumo = l.descricao+' · '+reais(l.valor);
    if (copia) {
      const igual = (x: typeof l) => x && x.tipo===l.tipo && x.valor===l.valor && x.escopo===l.escopo && x.descricao===l.descricao && x.data===l.data && x.origem===l.origem;
      if (!igual(anterior) || igual(lista[2]) || l.anexo || anterior.protegido) return semMudanca;
      await tx.$executeRawUnsafe('DELETE FROM financas_pessoais_lancamentos WHERE id=$1 AND owner_key=$2',l.id,owner);
      return 'Removi só a cópia mais recente. Mantive *'+resumo+'*.';
    }
    if (valor) {
      const antes = valorSoltoDaMensagem(valor[2].replace(/,$/,''));
      const depois = valorSoltoDaMensagem(valor[3]);
      if (l.anexo || antes!==Number(l.valor) || !depois || depois>limiteLancamentoSemConfirmar(0)) return semMudanca;
      await tx.$executeRawUnsafe('UPDATE financas_pessoais_lancamentos SET valor=$1 WHERE id=$2 AND owner_key=$3',depois,l.id,owner);
      return 'Corrigi *'+l.descricao+'* de '+reais(antes)+' para *'+reais(depois)+'*.';
    }
    if (l.tipo!=='despesa') return semMudanca;
    if (empresa) {
      if (l.anexo || l.escopo!=='pf') return semMudanca;
      await tx.$executeRawUnsafe("UPDATE financas_pessoais_lancamentos SET escopo='pj',dedutivel_irpf=FALSE,conta_ou_cartao='' WHERE id=$1 AND owner_key=$2",l.id,owner);
      return 'Movi *'+resumo+'* para a empresa. Retirei a conta pessoal desse gasto.';
    }
    const forma = /pix/i.test(t) ? 'PIX' : /dinheiro/i.test(t) ? 'Dinheiro' : /d[eé]bito/i.test(t) ? 'Débito' : 'Cartão de Crédito';
    await tx.$executeRawUnsafe("UPDATE financas_pessoais_lancamentos SET forma_pagamento=$1,conta_ou_cartao='' WHERE id=$2 AND owner_key=$3",forma,l.id,owner);
    return 'Atualizei *'+resumo+'* para '+forma+'. A conta ficou sem vínculo.';
  });
}
