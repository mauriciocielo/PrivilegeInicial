import {describe, expect, it} from 'vitest';
import { compararPeriodos, proximoPagamento } from './leo-acompanhamento';
import { detectarAnomaliasConversa } from './leo-sentinela';
import { gerarPdfResumoMensalPf } from './financas-pessoais-pdf';

describe('Atendimento pessoal do Léo',()=>{
  it('ajusta pagamento no dia 31, ano bissexto e virada do ano',()=>{
    expect(proximoPagamento('2028-01-31',31)).toBe('2028-02-29');
    expect(proximoPagamento('2027-02-27',31)).toBe('2027-02-28');
    expect(proximoPagamento('2027-12-31',5)).toBe('2028-01-05');
    expect(proximoPagamento('2027-12-31',0)).toBeNull();
  });
  it('compara períodos de mesmo tamanho sem incluir o que ainda não foi pago',()=>{
    const gasto=(data:string,valor:number,status='pago')=>({data,valor,status,tipo:'despesa',categoria:'Mercado',descricao:'Feira',forma_pagamento:'PIX',semDocumento:false,semValor:false});
    const linhas=[gasto('2027-02-28',200),gasto('2027-03-18',246),gasto('2027-03-29',100),gasto('2027-03-19',999,'pendente')];
    expect(compararPeriodos(linhas,'2027-03-30').altas[0]).toMatchObject({delta:46,percentual:23});
    expect(compararPeriodos(linhas,'2027-03-31').atual.saiu).toBe(346);
  });
  it('sinaliza falha de contexto e insatisfação sem disparar abandono prematuro',()=>{
    const em = new Date('2027-01-02T10:00:00Z');
    const msgs=[{fromMe:false,texto:'Meu saldo?',em},{fromMe:true,texto:'Qual o ramo da sua empresa?',em},
      {fromMe:false,texto:'Não resolveu. Preciso de ajuda',em}];
    const antes=detectarAnomaliasConversa(msgs,em).map(a=>a.tipo);
    expect(antes).toContain('insatisfacao');
    expect(antes).toContain('resposta_incompativel');
    expect(antes).not.toContain('sem_resposta');
    expect(detectarAnomaliasConversa(msgs,new Date(+em+16*60000)).map(a=>a.tipo)).toContain('sem_resposta');
  });
  it('confere no PDF a capa, a comparação e o último dos 105 registros',async()=>{
    const pdf=gerarPdfResumoMensalPf({mes:'2027-01',entrou:0,saiu:105,saldo:-105,
      executivo:{nome:'Pessoa Teste',detalhes:[['Comparativo','Categoria em alta']]},
      porCategoria:[{categoria:'Mercado',total:105}],
      lancamentos:Array.from({length:105},(_,i)=>({data:'2027-01-01',tipo:'despesa',valor:1,categoria:'Mercado',formaPagamento:'PIX',descricao:'Registro '+(i+1)}))});
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc=await getDocument({data:new Uint8Array(Buffer.from(pdf.split(',')[1],'base64')),verbosity:0}).promise;
    const page=async(n:number)=>(await (await doc.getPage(n)).getTextContent()).items.map(x=>'str' in x?x.str:'').join(' ');
    expect(await page(1)).toContain('Categoria em alta');
    expect(await page(doc.numPages)).toContain('Registro 105');
    await doc.destroy();
  });
});
