const numeros: Record<string,number> = { duas:2, dois:2, três:3, tres:3, quatro:4, cinco:5, seis:6, sete:7, oito:8, nove:9, dez:10, onze:11, doze:12 };
export function parcelasDoTurno(t:string) {
  const m = t.trim().toLowerCase().match(/^(?:em\s+|parcelad[oa]\s+em\s+)?(\d{1,2}|duas|dois|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s*(?:x|vezes|parcelas)[.!]?$/);
  return m ? Number(m[1]) || numeros[m[1]] : null;
}
export const cartaoCurto = /^(?:(?:no|pelo|meu|cart[aã]o)\s+)*(nubank|inter|sicoob|ita[uú]|bradesco|santander|sicredi|cresol|caixa|bb|c6)(?:\s+bank)?[.!]?$/i;
export const meioCurto = /^(?:(?:foi|paguei|passei)\s+)?(?:no |em |via |com )?(cart[aã]o(?: de cr[eé]dito)?|cr[eé]dito|d[eé]bito|dinheiro|pix)[.!]?$/i;
const contexto = /^fui (?:ao|no|na|à|a) (mercado|supermercado|dentista|posto|restaurante|farm[aá]cia|padaria|m[eé]dico|shopping)[.!]?$/i;
const despesa = /^(?:eu )?(?:gastei|comprei|paguei) (?:r\$\s*)?[\d.,]+(?: reais)?(?: [\p{L} ]{1,60})?[.!]?$/iu;
const quantia = /^(?:r\$\s*)?[\d.,]+(?: reais)?$/i;
const detalhe = (s:string) => cartaoCurto.test(s) || meioCurto.test(s) || parcelasDoTurno(s) !== null;

// Só junta complementos. Outro verbo, pergunta ou segunda quantia inicia uma conversa separada.
export function juntarTurno(partes:string[]): string | null {
  const [primeira, ...resto] = partes;
  const local = primeira.match(contexto)?.[1];
  let base = local ? resto.shift() : primeira;
  if (!base) return null;
  if (local && quantia.test(base)) base = 'Gastei ' + base;
  if (!despesa.test(base) || (local && !/^(?:gastei|paguei|comprei) (?:r\$\s*)?[\d.,]+(?: reais)?$/i.test(base))) return null;
  if (!resto.every(detalhe)) return null;
  const meios = resto.filter(x=>meioCurto.test(x));
  const bancos = resto.filter(x=>cartaoCurto.test(x));
  const parcelas = resto.map(parcelasDoTurno).filter(n=>n!==null);
  if (meios.length>1 || bancos.length>1 || parcelas.length>1) return null;
  const forma = meios[0]?.match(meioCurto)?.[1];
  if (parcelas.length && /pix|dinheiro|d[eé]bito/i.test([base,forma].join(' '))) return null;
  return [base, local && 'no '+local, forma && 'no '+forma, bancos[0]?.match(cartaoCurto)?.[1],
    parcelas.length ? 'em '+parcelas[0]+' vezes' : ''].filter(Boolean).join(' ');
}

type Turno = {partes:string[]; entregar: (t:string|null)=>void; timer:ReturnType<typeof setTimeout>; inicio:number};
const ativos = new Map<string,Turno>();
function concluir(chave:string, turno:Turno) {
  clearTimeout(turno.timer);
  ativos.delete(chave);
  turno.entregar(juntarTurno(turno.partes) || turno.partes[0]);
}

// O WhatsApp já gravou cada mensagem separadamente. Só a resposta financeira é agrupada.
export function aguardarTurno(chave:string, texto:string):Promise<string|null> {
  const anterior = ativos.get(chave);
  if (anterior) {
    if (texto && juntarTurno([...anterior.partes,texto])) {
      anterior.partes.push(texto);
      clearTimeout(anterior.timer);
      anterior.timer = setTimeout(()=>concluir(chave,anterior),Math.max(0,Math.min(2100,anterior.inicio+9000-Date.now())));
      return Promise.resolve(null);
    }
    concluir(chave,anterior);
  }
  if (!despesa.test(texto) && !contexto.test(texto)) return Promise.resolve(texto);
  return new Promise(entregar=>{
    const turno:Turno={partes:[texto], entregar, inicio:Date.now(), timer:setTimeout(()=>concluir(chave,turno),2100)};
    ativos.set(chave,turno);
  });
}

export function dividirCentavos(valor:number,n:number) {
  const total = Math.round(valor*100);
  if (!Number.isSafeInteger(total) || !Number.isInteger(n) || n<2 || n>36 || total<n) return [];
  return Array.from({length:n},(_,i)=>(Math.floor(total/n)+(i<total%n?1:0))/100);
}
