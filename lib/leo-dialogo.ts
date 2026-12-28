import crypto from 'node:crypto';
import db from './prisma';
import { diaNoMes, reais } from './leo-acompanhamento';
import { hojeBrasilia } from './nfse/dps';
import { cartaoCurto, dividirCentavos, meioCurto, parcelasDoTurno } from './leo-turnos';
import { clientePediuHumanoExplicitamente } from './financas-pessoais-aprendizado';
import { valorSoltoDaMensagem } from './leo-valor-solto';

type Pergunta =
  | {tipo:'baixa'; id:string; valor:number; data:string; descricao:string; forma:string}
  | {tipo:'lembrete'; data:string}
  | {tipo:'humano'; resumo:string}
  | {tipo:'recibo'; codigo:string}
  | {tipo:'local'; local:string}
  | {tipo:'gasto'; id:string; parcelas?:number}
  | {tipo:'apoio'};
type Estilo = 'curto'|'detalhado'|'normal';
export type Conversa = {owner:string; chat:string; telefone:string};
type Estado = {pergunta:Pergunta|null; estilo:Estilo};
let pronta = false;
async function preparar() {
  if (pronta) return;
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS financas_pessoais_dialogo(
    owner_key TEXT NOT NULL, chat_id TEXT NOT NULL, pergunta JSONB, validade TIMESTAMPTZ,
    estilo TEXT NOT NULL DEFAULT 'normal', PRIMARY KEY(owner_key,chat_id))`);
  pronta = true;
}
export async function perguntar(c:Conversa,p:Pergunta) {
  await preparar();
  await db.$executeRawUnsafe(
    `INSERT INTO financas_pessoais_dialogo(owner_key,chat_id,pergunta,validade)
     VALUES ($1,$2,$3::jsonb,NOW()+INTERVAL '10 minutes')
     ON CONFLICT(owner_key,chat_id) DO UPDATE SET pergunta=EXCLUDED.pergunta,validade=EXCLUDED.validade`,
    c.owner,c.chat,JSON.stringify(p));
}

// A próxima mensagem consome uma única pergunta. Um novo assunto não deixa um "sim" antigo ativo.
async function consumir(c:Conversa):Promise<Estado> {
  await preparar();
  const [estado] = await db.$queryRawUnsafe<Estado[]>(
    `WITH anterior AS (SELECT owner_key, chat_id, estilo, CASE WHEN validade>NOW() THEN pergunta END AS pergunta
      FROM financas_pessoais_dialogo WHERE owner_key=$1 AND chat_id=$2 FOR UPDATE),
     limpar AS (UPDATE financas_pessoais_dialogo d SET pergunta=NULL,validade=NULL FROM anterior a
       WHERE d.owner_key=a.owner_key AND d.chat_id=a.chat_id AND d.pergunta IS NOT NULL)
     SELECT estilo,pergunta FROM anterior`,c.owner,c.chat);
  return estado || {estilo:'normal',pergunta:null};
}

export function interpretarEstilo(texto:string):Estilo|null {
  const t=texto.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[.!]+$/,'');
  if (/^(?:prefiro |quero |modo )?(?:respostas? )?(?:mais )?(curtas?|diretas?|objetivas?|resumidas?|resumido)$|^(?:seja|responda) (?:mais )?(?:breve|direto|objetivo)$/.test(t)) return 'curto';
  if (/^(?:prefiro |quero |modo )?(?:respostas? )?(?:mais )?(detalhadas?|detalhado|explicadas?)$|^explique com detalhes$/.test(t)) return 'detalhado';
  if (/^(modo normal|voltar ao normal|respostas normais)$/.test(t)) return 'normal';
  return null;
}
export function intencaoCurta(texto:string) {
  const t=texto.trim().toLowerCase().replace(/[.!]+$/,'');
  if (/^(sim|sim,? por favor|isso|isso mesmo|ess[ea] mesm[oa]|pode|pode sim|confirmo|pode anexar|pode dar baixa|pode encaminhar|pode lembrar)$/.test(t)) return 'sim';
  if (/^(n[aã]o|n[aã]o,? obrigad[oa]|agora n[aã]o|deixa pra l[aá]|melhor n[aã]o|cancelar|cancela)$/.test(t)) return 'nao';
  return null;
}

export function perguntaVisivel(texto:string) {
  if (/posso marcar como paga\?/i.test(texto)) return 'baixa';
  if (/posso anexar a /i.test(texto)) return 'recibo';
  if (/posso encaminhar este resumo/i.test(texto)) return 'humano';
  if (/quer que eu pergunte na sexta/i.test(texto)) return 'lembrete';
  return null;
}

export async function cancelarPergunta(c:Conversa) {
  await preparar();
  await db.$executeRawUnsafe('UPDATE financas_pessoais_dialogo SET pergunta=NULL,validade=NULL WHERE owner_key=$1 AND chat_id=$2 AND pergunta IS NOT NULL',c.owner,c.chat);
}
export function proximaSexta(hoje:string) {
  const data = new Date(hoje+'T12:00:00Z');
  data.setUTCDate(data.getUTCDate()+((5-data.getUTCDay()+7)%7 || 7));
  return data.toISOString().slice(0,10)+'T09:00';
}
function formaCurta(t:string) {
  const forma=t.match(meioCurto)?.[1] || '';
  return !forma ? '' : /pix/i.test(forma)?'PIX':/dinheiro/i.test(forma)?'Dinheiro':/d[eé]bito/i.test(forma)?'Débito':'Cartão de Crédito';
}
type Gasto = {id:string;descricao:string;valor:number;data:string;forma_pagamento:string;conta_ou_cartao:string;categoria:string;escopo:string;dedutivel_irpf:boolean;anexo:boolean;phone:string};
export async function complementarGasto(c:Conversa,id:string,t:string,parcelas?:number) {
  const forma=formaCurta(t);
  const banco=t.match(cartaoCurto)?.[1];
  const n=parcelas ?? parcelasDoTurno(t);
  if (!forma && !banco && n===null) return null;
  if (n!==null && (n<2 || n>36)) return 'Informe entre 2 e 36 parcelas. Não alterei a compra.';
  const resultado=await db.$transaction(async tx=>{
    const [g]=await tx.$queryRawUnsafe<Gasto[]>(
      `SELECT id,descricao,valor,data,forma_pagamento,conta_ou_cartao,categoria,escopo,dedutivel_irpf,phone,
       comprovante_data IS NOT NULL AS anexo FROM financas_pessoais_lancamentos
       WHERE owner_key=$1 AND id=$2 AND tipo='despesa' AND origem='whatsapp' AND valor>0 AND status='pago'
       AND created_at >= LOCALTIMESTAMP-INTERVAL '10 minutes' AND COALESCE(linha_digitavel,'')=''
       AND descricao !~ '\\([0-9]+/[0-9]+\\)$' FOR UPDATE`,c.owner,id);
    if (!g) return {msg:'Não encontrei a compra recente. Não alterei nenhum lançamento.'};
    const cartao=banco ? 'Cartão '+banco : /^cart[aã]o/i.test(g.conta_ou_cartao) ? g.conta_ou_cartao : '';
    if (!n) {
      const fp=forma || 'Cartão de Crédito';
      const conta=fp==='Cartão de Crédito'?cartao:'';
      await tx.$executeRawUnsafe('UPDATE financas_pessoais_lancamentos SET forma_pagamento=$1,conta_ou_cartao=$2 WHERE id=$3 AND owner_key=$4',fp,conta,id,c.owner);
      return {msg:'Atualizei *'+g.descricao+' · '+reais(g.valor)+'* para '+(conta || fp)+'.',seguir:true};
    }
    if (!cartao) return {msg:'Qual cartão você usou para dividir *'+reais(g.valor)+'* em '+n+' vezes? Envie o banco, por exemplo *Nubank*.',seguir:true,parcelas:n};
    const valores=dividirCentavos(g.valor,n);
    if (!valores.length || g.anexo) return {msg:'Mantive a compra original. Confira o valor e o comprovante antes de parcelar.'};
    const [cadastro]=await tx.$queryRawUnsafe<Array<{dia_vencimento:number;dia_fechamento:number}>>(
      `SELECT dia_vencimento,dia_fechamento FROM financas_pessoais_cartoes
       WHERE owner_key=$1 AND LOWER(nome) IN (LOWER($2),LOWER($3)) LIMIT 1`,c.owner,cartao,cartao.replace(/^cart[aã]o /i,''));
    const dia = Number(g.data.slice(-2));
    const primeiro = cadastro ? Number(dia>=cadastro.dia_fechamento)+Number(cadastro.dia_vencimento<=cadastro.dia_fechamento) : 0;
    const datas=valores.map((_,i)=>diaNoMes(g.data,cadastro?.dia_vencimento || dia,primeiro+i));
    await tx.$executeRawUnsafe(`UPDATE financas_pessoais_lancamentos SET valor=$1,descricao=$2,forma_pagamento='Cartão de Crédito',
      conta_ou_cartao=$3,data=$4,status='pendente' WHERE id=$5 AND owner_key=$6`,
      valores[0],g.descricao+' (1/'+n+')',cartao,datas[0],id,c.owner);
    for(let i=1;i<n;i++) {
      await tx.$executeRawUnsafe(`INSERT INTO financas_pessoais_lancamentos
        (id,owner_key,phone,tipo,valor,categoria,forma_pagamento,conta_ou_cartao,escopo,descricao,data,status,dedutivel_irpf,origem)
        VALUES ($1,$2,$3,'despesa',$4,$5,'Cartão de Crédito',$6,$7,$8,$9,'pendente',$10,'whatsapp')`,
        crypto.randomUUID(),c.owner,g.phone,valores[i],g.categoria,cartao,g.escopo,g.descricao+' ('+(i+1)+'/'+n+')',datas[i],g.dedutivel_irpf);
    }
    return {msg:'*'+g.descricao+' · '+reais(g.valor)+'*\n'+cartao+' · '+n+' parcelas '+(valores[0]===valores[n-1]?'de '+reais(valores[0]):'entre '+reais(valores[n-1])+' e '+reais(valores[0]))+
      '.\n'+(cadastro?'Primeiro vencimento previsto em '+datas[0].split('-').reverse().join('/')+'.':'Datas estimadas a partir da compra. Ainda não tenho o fechamento desse cartão.')};
  },{timeout:20000});
  if (resultado.seguir) await perguntar(c,{tipo:'gasto',id,parcelas:resultado.parcelas});
  return resultado.msg;
}

export async function iniciarDialogo(c:Conversa,t:string,midia:boolean,visivel?:string) {
  const {pergunta:p,estilo}=await consumir(c);
  const resposta=(texto:string)=>({texto,estilo,reescrever:''});
  const continuar=(reescrever='')=>({texto:'',estilo,reescrever});
  if (midia) return continuar();
  const curta=intencaoCurta(t);
  if (visivel && visivel!==p?.tipo) return resposta('Essa pergunta não está mais ativa. Não alterei nada. Pode repetir o pedido?');
  const modo=interpretarEstilo(t);
  if (modo) {
    await db.$executeRawUnsafe(`INSERT INTO financas_pessoais_dialogo(owner_key,chat_id,estilo) VALUES ($1,$2,$3)
      ON CONFLICT(owner_key,chat_id) DO UPDATE SET estilo=EXCLUDED.estilo`,c.owner,c.chat,modo);
    return resposta(modo==='curto'?'Combinado. Vou resumir as confirmações.':modo==='detalhado'?'Vou incluir os detalhes e explicar como ajustar cada gasto.':'Voltei às confirmações padrão.');
  }
  if (p && curta && p.tipo!=='gasto' && p.tipo!=='local' && p.tipo!=='apoio') {
    if (/pode anexar/i.test(t) && p.tipo!=='recibo' || /pode dar baixa/i.test(t) && p.tipo!=='baixa' ||
        /pode encaminhar/i.test(t) && p.tipo!=='humano' || /pode lembrar/i.test(t) && p.tipo!=='lembrete')
      return resposta('Esse pedido é diferente da pergunta anterior. Não fiz nenhuma alteração.');
    if (curta==='nao') return resposta('Tudo bem. Não fiz essa alteração.');
    if (p.tipo==='recibo') return continuar('vincular '+p.codigo);
    if (p.tipo==='humano') {
      const n=await db.$executeRawUnsafe(`UPDATE whatsapp_chats SET triage_status='transferido_humano',triage_summary=$1,
        crm_stage='em_atendimento',bot_paused_until=NOW()+INTERVAL '60 minutes'
        WHERE id=$2 AND COALESCE(owner_id,'default')='default' AND REGEXP_REPLACE(phone,'[^0-9]','','g')=$3`,
        'Privilege Léo · '+p.resumo,c.chat,c.telefone.replace(/\D/g,''));
      return resposta(n?'Encaminhei seu pedido para a equipe da Privilege. O atendimento continua por aqui.':'Não consegui encaminhar. Seu pedido ainda não chegou à equipe.');
    }
    if (p.tipo==='lembrete') {
      const {ensureFinancasAssessorTables}=await import('./financas-pessoais-assessor');
      await ensureFinancasAssessorTables();
      await db.$executeRawUnsafe(`INSERT INTO financas_pessoais_lembretes (id,owner_key,phone,titulo,data_hora_iso,compartilhar_com)
        VALUES ($1,$2,$3,$4,$5,'privado')`,crypto.randomUUID(),c.owner,c.telefone,'Conseguiu negociar a dívida? Se recebeu uma proposta, pode me mandar para comparar os valores.',p.data);
      return resposta('Combinado. Vou lembrar você na sexta-feira às 9h, pelo WhatsApp.');
    }
    const n=await db.$executeRawUnsafe(`UPDATE financas_pessoais_lancamentos SET status='pago',
        forma_pagamento=COALESCE(NULLIF($6,''),forma_pagamento)
        WHERE owner_key=$1 AND id=$2 AND valor=$3 AND data=$4 AND descricao=$5 AND status='pendente'
        AND tipo='despesa' AND escopo='pf' AND origem NOT LIKE 'divida:%'`,c.owner,p.id,p.valor,p.data,p.descricao,p.forma);
    if (!n) return resposta('A conta mudou desde a confirmação. Não alterei nada.');
    const {marcarCodigoPago}=await import('./leo-premium-dia');
    await marcarCodigoPago(c.owner,p.descricao,p.valor,p.data).catch(()=>{});
    return resposta('Dei baixa em *'+p.descricao+' · '+reais(p.valor)+'*. Mantive um único lançamento.');
  }
  if (p?.tipo==='gasto' && !curta) {
    const extra=await complementarGasto(c,p.id,t,p.parcelas && cartaoCurto.test(t)?p.parcelas:undefined);
    if(extra) return resposta(extra);
  }
  if (p?.tipo==='local' && /^(?:gastei |paguei )?(?:r\$\s*)?[\d.,]+(?: reais)?$/i.test(t))
    return continuar('Gastei '+t.replace(/^(?:gastei|paguei) /i,'')+' no '+p.local);
  const local=t.match(/^fui (?:ao|no|na|à|a) (mercado|supermercado|dentista|posto|restaurante|farm[aá]cia|padaria|m[eé]dico|shopping)[.!]?$/i);
  if(local) {
    await perguntar(c,{tipo:'local',local:local[1]});
    return resposta('Quanto você gastou?');
  }
  if (p?.tipo==='apoio' && valorSoltoDaMensagem(t)>0)
    return continuar('saldo '+t+' até o próximo salário');
  if (/\b(?:desesperad[oa]|n[aã]o consigo pagar (?:as |minhas )?contas|n[aã]o sei como pagar|estou endividad[oa])\b/i.test(t)) {
    await perguntar(c,{tipo:'apoio'});
    return resposta('Sinto muito que esteja passando por isso. Vamos por partes. Posso organizar as contas em aberto até seu próximo pagamento. Quanto você tem disponível hoje?');
  }
  if (/\b(?:vou|preciso|quero|pretendo) (?:re)?negociar\b.*\b(?:d[ií]vida|cart[aã]o|empr[eé]stimo)\b/i.test(t)) {
    const data=proximaSexta(hojeBrasilia());
    await perguntar(c,{tipo:'lembrete',data});
    return resposta('Quer que eu pergunte na sexta-feira, '+data.slice(8,10)+'/'+data.slice(5,7)+', às 9h, como foi a negociação? Responda *sim* ou *não*.');
  }
  if (/\b(?:n[aã]o quero|n[aã]o precisa|n[aã]o chame|n[aã]o encaminhe)\b.*\b(?:humano|atendente|equipe|consultor)\b/i.test(t))
    return resposta('Tudo bem. Seguimos por aqui.');
  if (clientePediuHumanoExplicitamente(t) || /\b(?:n[aã]o resolveu|errou de novo|falar com a equipe|quero um atendente)\b/i.test(t)) {
    const assunto=/recibo|irpf|comprovante/i.test(t)?'revisar um comprovante':/duplic|lan[cç]amento|gasto/i.test(t)?'conferir um lançamento':/d[ií]vida|negociar/i.test(t)?'conversar sobre uma negociação':'receber ajuda com o Léo';
    const resumo='O cliente pediu atendimento para '+assunto+'.';
    await perguntar(c,{tipo:'humano',resumo});
    return resposta('Posso encaminhar este resumo à equipe da Privilege?\n“'+resumo+'”\nResponda *sim* ou *não*.');
  }
  const pagamento=t.match(/^(?:j[aá] )?paguei\s+(?:r\$\s*)?([\d.,]+)(?: reais)?\s+(?:d[ao]|n[ao]|de|pela?|pel[ao])\s+(.+?)(?:\s+(?:no|via|em) (pix|dinheiro|d[eé]bito))?[.!]?$/i);
  if(pagamento && !/\b(?:empresa|pj)\b/i.test(t)) {
    const valor=valorSoltoDaMensagem(pagamento[1]);
    const alvo=pagamento[2].trim();
    if (valor && alvo.length>=3) {
      const candidatas=await db.$queryRawUnsafe<Array<{id:string;descricao:string;data:string;valor:number;origem:string}>>(
        `SELECT id,descricao,data,valor,origem FROM financas_pessoais_lancamentos
         WHERE owner_key=$1 AND escopo='pf' AND tipo='despesa' AND status='pendente'
         AND (strpos(LOWER(descricao),LOWER($2))>0 OR (valor=$3 AND LOWER(categoria)=LOWER($2)))
         ORDER BY data LIMIT 3`,c.owner,alvo,valor);
      if (candidatas.length) {
        const [g]=candidatas;
        if(candidatas.length!==1 || Number(g.valor)!==valor || g.origem.startsWith('divida:'))
          return resposta('Há contas parecidas ou com outro valor. Não dei baixa. Envie *minhas contas* para conferir o nome e o vencimento.');
        await perguntar(c,{tipo:'baixa',id:g.id,descricao:g.descricao,data:g.data,valor,forma:formaCurta(pagamento[3]||'')});
        return resposta('Encontrei *'+g.descricao+' · '+reais(valor)+'*, vencimento em '+g.data.split('-').reverse().join('/')+'. Posso marcar como paga? Responda *sim* ou *não*.');
      }
    }
  }
  return continuar();
}
