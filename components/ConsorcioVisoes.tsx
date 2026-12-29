import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { BoletoConsorcioItem, CotaConsorcioItem } from '../lib/consorcio-utils';
import { agendaMensal, cadastrosPorMes, diaSP, mesRelativo } from '../lib/consorcio-painel';
import s from './ConsorcioPainel.module.css';

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (iso: string) => iso.split('-').reverse().join('/');

export function CalendarioConsorcio({ cotas }: { cotas: CotaConsorcioItem[] }) {
  const hoje = diaSP();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [dia, setDia] = useState<number>();
  const inicio = new Date(mes + '-01T12:00:00Z');
  const dias = useMemo(() => agendaMensal(cotas, mes), [cotas, mes]);
  const indice = dia ?? dias.findIndex((lista, i) => lista.length && (mes !== hoje.slice(0, 7) || i + 1 >= Number(hoje.slice(-2))));
  const ativo = indice < 0 ? dias.findIndex(lista => lista.length) : indice;
  function mudar(n: number) {
    setDia(n ? undefined : Number(hoje.slice(-2)) - 1);
    setMes(n ? mesRelativo(mes, n) : hoje.slice(0, 7));
  }
  return <section className={s.calendar} aria-label="Calendário de assembleias">
    <div>
      <div className={s.line}>
        <button aria-label="Mês anterior" onClick={() => mudar(-1)}><ChevronLeft size={16}/></button>
        <strong aria-live="polite">{inicio.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong>
        <button aria-label="Próximo mês" onClick={() => mudar(1)}><ChevronRight size={16}/></button>
        <button onClick={() => mudar(0)}>Hoje</button>
      </div>
      <div className={s.days}>
        {['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(d => <span key={d}>{d}</span>)}
        {dias.map((lista, i) => <button key={i} style={i ? undefined : { gridColumnStart: inicio.getUTCDay() + 1 }}
          onClick={() => setDia(i)} aria-pressed={i === ativo}
          aria-current={mes === hoje.slice(0, 7) && i + 1 === Number(hoje.slice(-2)) ? 'date' : undefined}
          aria-label={`Dia ${i + 1}, ${lista.length} cotas`}>
          {i + 1}{lista.length > 0 && <small>{lista.length}</small>}
        </button>)}
      </div>
    </div>
    <div aria-live="polite">
      <h3>{ativo < 0 ? 'Assembleias' : 'Assembleias de ' + dataBR(mes + '-' + String(ativo + 1).padStart(2, '0'))}</h3>
      <p>Previsão pelo dia cadastrado em cada cota. Confirme a data com a administradora.</p>
      <div className={s.scrollList}>
        {!dias[ativo]?.length && <p>Nenhuma cota prevista.</p>}
        {dias[ativo]?.map(c => <div key={c.id}><strong>{c.clienteNome}</strong><br/>{c.administradora} · Grupo {c.grupo} · Cota {c.cota}</div>)}
      </div>
    </div>
  </section>;
}

export function EvolucaoConsorcio({ cotas }: { cotas: CotaConsorcioItem[] }) {
  const mes = diaSP().slice(0, 7);
  const dados = useMemo(() => cadastrosPorMes(cotas, mes), [cotas, mes]);
  const max = Math.max(1, ...dados.map(d => d.total));
  return <details className={s.insight} open>
    <summary>Cotas cadastradas nos últimos seis meses</summary>
    <p>Total de cadastros por mês e quantas dessas cotas estão contempladas hoje.</p>
    <div className={s.chart}>
      {dados.map(d => <div key={d.mes}>
        <strong>{d.total}</strong>
        <div className={s.track}><div style={{ height: 100 * d.total / max + '%' }}>
          <span style={{ height: 100 * d.contempladas / (d.total || 1) + '%' }}/>
        </div></div>
        {new Date(d.mes + '-01T12:00:00Z').toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })}
        <small aria-label={d.contempladas + ' contempladas'}>{d.contempladas}</small>
      </div>)}
    </div>
    <p><strong>Topo</strong> · Cadastradas &nbsp; <strong>Base</strong> · Contempladas hoje</p>
  </details>;
}

export function HistoricoCliente({ boletos, cotas }: { boletos: BoletoConsorcioItem[]; cotas: CotaConsorcioItem[] }) {
  const eventos = [
    ...cotas.map(c => ({ data: c.createdAt, texto: 'Cadastro da cota ' + c.cota + ' · Grupo ' + c.grupo, valor: c.valorCarta })),
    ...boletos.flatMap(b => [
      { data: b.enviadoEm || b.createdAt, texto: 'Boleto ' + b.statusEnvio + ' · ' + b.arquivoNome, valor: b.valor },
      ...(b.pagoEm ? [{ data: b.pagoEm, texto: 'Baixa registrada · ' + b.arquivoNome, valor: b.valor }] : []),
    ]),
  ].filter(e => Number.isFinite(Date.parse(e.data))).sort((a,b) => Date.parse(b.data) - Date.parse(a.data));
  return <details className={s.insight}>
    <summary>Histórico do cliente ({eventos.length})</summary>
    <p>Cadastros de cotas e boletos disponíveis no histórico do painel.</p>
    <div className={s.scrollList}>{eventos.map((e,i) =>
      <div key={i}><strong>{dataBR(diaSP(new Date(e.data)))}</strong> · {e.texto} · {moeda.format(e.valor)}</div>)}</div>
  </details>;
}

export function ConferirEnvio({ titulo, itens, fechar, confirmar }: {
  titulo: string; itens: { nome: string; detalhe: string; valor?: number }[];
  fechar: () => void; confirmar: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const temValor = itens.some(i => i.valor !== undefined);
  return <dialog className={s.review} ref={dialog} onCancel={fechar} aria-labelledby="titulo-envio">
    <div className={s.line}><h2 id="titulo-envio">{titulo}</h2><button aria-label="Fechar" onClick={fechar}><X size={18}/></button></div>
    <p>{itens.length} {itens.length === 1 ? 'envio' : 'envios'} pelo WhatsApp {temValor && ' · ' + moeda.format(itens.reduce((a,i) => a + (i.valor || 0), 0))}</p>
    <div className={s.scrollList}>
      {itens.map((item,i) => <div key={i}><strong>{item.nome}</strong> {temValor && (item.valor ? moeda.format(item.valor) : 'Valor não identificado')}<br/>{item.detalhe}</div>)}
    </div>
    <div className={s.line}>
      <button className="btn btn-secondary" onClick={fechar}>Voltar</button>
      <button className="btn btn-primary" onClick={confirmar}>Confirmar envio</button>
    </div>
  </dialog>;
}
