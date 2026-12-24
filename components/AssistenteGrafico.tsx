'use client';
import type { Grafico, PacoteFinanceiro } from '../lib/assistente-empresa';

// Gráfico do assistente: sempre com os números calculados pelo sistema, nunca com números da IA.
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const mesCurto = (m: string) => {
  const [a, mm] = m.split('-').map(Number);
  return new Date(Date.UTC(a, mm - 1, 1)).toLocaleString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '');
};

type Barra = { rotulo: string; valor: number; detalhe: string };

export default function AssistenteGrafico({ grafico, pacote, nome }: {
  grafico: Grafico; pacote: PacoteFinanceiro; nome: (apelido: string) => string;
}) {
  let titulo = '';
  let fonte = '';
  let barras: Barra[] = [];
  if (grafico === 'resultado') {
    titulo = 'Resultado mês a mês';
    fonte = 'F1';
    barras = pacote.meses.map(m => ({
      rotulo: mesCurto(m.mes), valor: m.resultado,
      detalhe: `Receitas ${brl(m.receitas)} · Despesas ${brl(m.despesas)}`,
    }));
  } else if (grafico === 'despesas') {
    titulo = 'Despesas que mais variaram (mês atual × anterior)';
    fonte = 'F3';
    barras = pacote.despesasPorConta.slice(0, 6).map(d => ({
      rotulo: d.conta, valor: d.variacao, detalhe: `${brl(d.anterior)} → ${brl(d.atual)}`,
    }));
  } else {
    titulo = 'Maiores valores em atraso';
    fonte = 'F5';
    barras = pacote.inadimplencia.devedores.slice(0, 6).map(d => ({
      rotulo: nome(d.apelido), valor: d.valor, detalhe: `${d.titulos} título(s) · ${d.diasAtraso} dia(s) de atraso`,
    }));
  }
  if (!barras.length) return <p className="assistente-grafico-vazio">Sem dados para o gráfico.</p>;
  const maximo = Math.max(...barras.map(b => Math.abs(b.valor)), 1);

  return (
    <figure className="assistente-grafico" aria-label={titulo}>
      <figcaption>{titulo} <span>[{fonte}]</span></figcaption>
      <ul>
        {barras.map((b, i) => (
          <li key={b.rotulo + i} title={b.detalhe}>
            <span className="rotulo">{b.rotulo}</span>
            <span className="trilho">
              <span className={'barra' + ((grafico === 'despesas' ? b.valor > 0 : grafico === 'resultado' ? b.valor < 0 : true) ? ' ruim' : '')}
                style={{ width: `${Math.max(2, (Math.abs(b.valor) / maximo) * 100)}%`, animationDelay: `${i * 60}ms` }} />
            </span>
            <span className="valor">{b.valor > 0 && grafico === 'despesas' ? '+' : ''}{brl(b.valor)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
