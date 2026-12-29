import crypto from 'node:crypto';
import db from './prisma';
import { perguntar, type Conversa } from './leo-dialogo';
import { hojeBrasilia } from './nfse/dps';
import { valorSoltoDaMensagem, ehNumeroDeMenu } from './leo-valor-solto';
import { limiteLancamentoSemConfirmar } from './leo-intencao';

type Arquivo = { dados: string; nome: string; categoria: string; telefone: string; leitura?: string };
type Gasto = { id: string; descricao: string; data: string; valor: number; dedutivel_irpf: boolean };
const moeda = (valor: number) => Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// O conteúdo lido serve apenas para sugerir correspondências. O cliente decide o vínculo.
export function sugerirValorRecibo(texto:string) {
  const resultados = new Set<number>();
  const fonte = texto.replace(/\s+/g,' ');
  for (const m of fonte.matchAll(/\b(?:valor (?:total(?: d[ao] (?:nota|servi[cç]o|recibo))?|d[eo]s? servi[cç]os?|pago|recebido)|total pago|recebi (?:a )?quantia de)\s*[:=-]?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})(?!\d)/gi)) {
    const n = valorSoltoDaMensagem(m[1]);
    if (!n || n>limiteLancamentoSemConfirmar(0)) return null;
    resultados.add(n);
  }
  return resultados.size===1 ? [...resultados][0] : null;
}

// O código identifica o par, não a posição na lista, que pode mudar entre mensagens.
function opcao(doc: string, gasto: Gasto) {
  return crypto.createHash('sha256').update(JSON.stringify([doc, gasto])).digest('hex').slice(0, 8);
}

function respostaRecibo(texto: string) {
  const codigo = /^vincular\s+([a-f0-9]{8})$/i.exec(texto)?.[1].toLowerCase();
  const alvo = /^anexar\s+(?:(?:ao|à|a|na|no)\s+)?(.+?)\s*$/i.exec(texto)?.[1];
  const novo = /^novo recibo\s+/i.test(texto);
  const valor = ehNumeroDeMenu(texto) ? 0 : valorSoltoDaMensagem(texto.replace(/^(?:novo recibo|valor(?: de)?)\s+/i, ''));
  return { codigo, novo, valor, alvo };
}

function palavras(texto: string) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z]{3,}/g) || [];
}

export function selecionarGastosRecibo<T extends Pick<Gasto, 'valor' | 'descricao'>>(gastos: T[], alvo: string): T[] {
  const valor = valorSoltoDaMensagem(alvo);
  if (valor > 0) return gastos.filter(g => Math.abs(Number(g.valor) - valor) < 0.01);
  if (/\d/.test(alvo)) return [];
  const termos = palavras(alvo);
  if (!termos.length) return [];
  return gastos.filter(g => {
    const descricao = new Set(palavras(g.descricao || ''));
    return termos.every(t => descricao.has(t));
  });
}

function listarOpcoes(doc: string, opcoes: Gasto[], gastos: Gasto[]) {
  return opcoes.slice(0, 6).map(g => {
    const valor = moeda(g.valor);
    const unica = gastos.filter(outro => Number(outro.valor) === Number(g.valor)).length === 1;
    const palavra = palavras(g.descricao || '').find(t => selecionarGastosRecibo(gastos, t).length === 1);
    const comando = unica ? 'anexar ' + valor : palavra ? 'anexar ' + palavra : 'vincular ' + opcao(doc, g);
    return `${g.data.split('-').reverse().join('/')} · ${g.descricao} · ${valor}\nResponda *${comando}*`;
  });
}

export async function tratarReciboIrpf(owner: string, texto: string, arquivo?: Arquivo, conversa?: Conversa|null): Promise<string | null> {
  const { codigo, novo, valor, alvo: escolha } = respostaRecibo(texto);
  if (!arquivo && !codigo && !valor && !novo && !escolha) return null;
  const expirou = 'Não encontrei esse recibo pendente. Reenvie o arquivo com a legenda “Pasta IRPF”.';
  let oferta = '';
  const resposta = await db.$transaction(async tx => {
    // Serializa os reenvios apenas para o titular deste documento.
    await tx.$queryRawUnsafe('SELECT 1 FROM pg_advisory_xact_lock(hashtext($1))', 'recibo:' + owner);
    let doc: string;
    let pendentes: string[] = [];
    if (arquivo) {
      const repetido = await tx.$queryRawUnsafe<Array<{ id: string; valor: number; recente: boolean }>>(
        `SELECT id, valor, created_at >= LOCALTIMESTAMP - INTERVAL '15 minutes' AS recente
         FROM financas_pessoais_lancamentos WHERE owner_key=$1 AND comprovante_data=$2 LIMIT 1`,
        owner, arquivo.dados
      );
      if (repetido.length) {
        if (Number(repetido[0].valor) || !repetido[0].recente)
          return 'Esse arquivo já está salvo. Não criei outro lançamento.';
        doc = repetido[0].id;
      } else {
        doc = crypto.randomUUID();
        await tx.$executeRawUnsafe(
          `INSERT INTO financas_pessoais_lancamentos
           (id,owner_key,phone,tipo,valor,categoria,forma_pagamento,descricao,data,status,dedutivel_irpf,origem,comprovante_data,comprovante_nome,created_at)
           VALUES ($1,$2,$3,'despesa',0,$4,'PIX',$5,$6,'pago',TRUE,'whatsapp',$7,$8,NOW())`,
          doc, owner, arquivo.telefone, arquivo.categoria, ('Documento IRPF — ' + arquivo.nome).slice(0,120),
          hojeBrasilia(), arquivo.dados, arquivo.nome
        );
      }
    } else {
      const docs = await tx.$queryRawUnsafe<Array<{id: string}>>(
        `SELECT id FROM financas_pessoais_lancamentos WHERE owner_key=$1 AND valor=0 AND dedutivel_irpf
         AND tipo='despesa' AND origem='whatsapp' AND descricao LIKE 'Documento IRPF%'
         AND comprovante_data IS NOT NULL AND created_at >= LOCALTIMESTAMP - INTERVAL '15 minutes'
         ORDER BY created_at DESC LIMIT 2 FOR UPDATE`, owner
      );
      if (!docs.length) return codigo || novo || escolha ? expirou : null;
      if (docs.length > 1 && !codigo) return 'Há mais de um recibo pendente. Reenvie o arquivo com a legenda “Pasta IRPF” e o valor.';
      doc = docs[0].id;
      pendentes = docs.map(d => d.id);
    }
    async function candidatos() {
      return tx.$queryRawUnsafe<Gasto[]>(
        `SELECT id,descricao,data,valor,dedutivel_irpf FROM financas_pessoais_lancamentos
         WHERE owner_key=$1 AND tipo='despesa' AND valor>0 AND escopo='pf'
         AND comprovante_data IS NULL AND created_at >= LOCALTIMESTAMP - INTERVAL '30 days'
         ORDER BY created_at DESC`, owner
      );
    }
    const gastos = await candidatos();
    if ((codigo || escolha) && !arquivo) {
      const correspondentes = escolha ? selecionarGastosRecibo(gastos, escolha) : [];
      if (escolha && correspondentes.length !== 1) {
        const opcoes = correspondentes.length ? correspondentes : gastos.filter(g => g.dedutivel_irpf);
        return [correspondentes.length ? 'Encontrei mais de uma despesa. Qual delas recebeu o comprovante?' :
          'Não encontrei uma despesa correspondente sem comprovante. O recibo continua guardado.',
          ...listarOpcoes(doc, opcoes, gastos)].join('\n\n');
      }
      const escolhas = pendentes.flatMap(id => (codigo ? gastos.filter(g => opcao(id, g) === codigo) : correspondentes).map(alvo => ({id, alvo})));
      if (escolhas.length !== 1) return expirou;
      const {id, alvo} = escolhas[0];
      doc = id;
      const movidos = await tx.$executeRawUnsafe(
        `UPDATE financas_pessoais_lancamentos g SET comprovante_data=d.comprovante_data, comprovante_nome=d.comprovante_nome
         FROM financas_pessoais_lancamentos d WHERE g.owner_key=$1 AND d.owner_key=$1 AND g.id=$2 AND d.id=$3
         AND g.comprovante_data IS NULL AND g.valor=$4 AND g.escopo='pf' AND d.valor=0 AND d.comprovante_data IS NOT NULL`,
        owner, alvo.id, doc, alvo.valor
      );
      if (!movidos) return expirou;
      await tx.$executeRawUnsafe('DELETE FROM financas_pessoais_lancamentos WHERE owner_key=$1 AND id=$2 AND valor=0', owner, doc);
      return 'Documento anexado a ' + alvo.descricao + ' (' + moeda(alvo.valor) + '). Não criei outra despesa.';
    }
    const lido = sugerirValorRecibo(arquivo?.leitura || '');
    if (valor && lido && valor!==lido)
      return 'Guardei o arquivo sem lançar um gasto. Li '+moeda(lido)+' no documento e você informou '+moeda(valor)+'. Confira e envie “valor” com a quantia correta.';
    const referencia = valor || lido;
    const possiveis = gastos.filter(g => referencia ? Math.abs(Number(g.valor) - referencia) < 0.01 : g.dedutivel_irpf);
    if (possiveis.length && (!novo || arquivo)) {
      if (conversa && possiveis.length===1) {
        const gasto=possiveis[0];
        oferta=opcao(doc,gasto);
        return 'Guardei o arquivo na *Pasta IRPF*. Posso anexar a *'+gasto.descricao+' · '+moeda(gasto.valor)+'* de '+gasto.data.split('-').reverse().join('/')+'? Responda *sim* ou *não*.';
      }
      return ['📋 Guardei o documento na *Pasta IRPF*. A qual despesa ele pertence?',
        ...listarOpcoes(doc, possiveis, gastos),
        'Você tem 15 minutos para escolher. Se for outro gasto, envie *novo recibo* e o valor.'].join('\n\n');
    }
    if (!valor && lido) return 'Guardei o comprovante na Pasta IRPF. Li *'+moeda(lido)+'*, mas não encontrei uma despesa desse valor sem comprovante nos últimos 30 dias. Se for um novo gasto, envie *valor '+lido.toFixed(2).replace('.',',')+'*.';
    if (!valor) return 'Guardei o arquivo na Pasta IRPF. Não consegui confirmar o valor. Envie uma imagem mais nítida ou informe a quantia em até 15 minutos, por exemplo “valor 250”.';
    if (!Number.isFinite(valor) || valor > limiteLancamentoSemConfirmar(0))
      return 'Guardei o documento sem alterar o valor. Confira o valor alto no painel antes de lançar.';
    const mudou = await tx.$executeRawUnsafe(
      'UPDATE financas_pessoais_lancamentos SET valor=$1 WHERE owner_key=$2 AND id=$3 AND valor=0',
      valor, owner, doc
    );
    return mudou ? '✅ Valor atualizado na Pasta IRPF: ' + moeda(valor) + '. O recibo ficou anexado à despesa.' : expirou;
  });
  if (conversa && oferta) await perguntar(conversa,{tipo:'recibo',codigo:oferta});
  return resposta;
}
