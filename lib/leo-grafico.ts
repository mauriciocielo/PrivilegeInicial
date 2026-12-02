// ============================================================
// GRÁFICO DO MÊS EM IMAGEM (PNG) PARA O WHATSAPP
// ============================================================
// Gerado no próprio servidor com o next/og (satori + resvg): os dados do cliente não saem
// para nenhum serviço externo de gráficos.

import { createElement as h } from 'react';
import { ImageResponse } from 'next/og';

const VINHO = '#600000';
const CORES = ['#600000', '#9a3412', '#b45309', '#15803d', '#0f766e', '#1d4ed8', '#6d28d9', '#64748b'];

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

export interface DadosGraficoMes {
  titulo: string; // "Dezembro de 2026"
  nomeCliente?: string;
  entrou: number;
  saiu: number;
  categorias: Array<{ nome: string; valor: number; mesAnterior?: number }>;
}

/** PNG (data URL) com o "para onde foi o dinheiro" do mês. null se não houver gastos. */
export async function gerarGraficoMesPng(d: DadosGraficoMes): Promise<string | null> {
  const cats = d.categorias.filter((c) => c.valor > 0).sort((a, b) => b.valor - a.valor).slice(0, 7);
  if (cats.length === 0) return null;
  const maior = Math.max(...cats.map((c) => c.valor));
  const saldo = d.entrou - d.saiu;
  const largura = 1000;
  const altura = 290 + cats.length * 78;

  const cartao = (rotulo: string, valor: string, cor: string) =>
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', flex: 1, padding: '16px 20px', borderRadius: 16, background: '#f8f5f2' } },
      h('div', { style: { display: 'flex', fontSize: 22, color: '#57534e' } }, rotulo),
      h('div', { style: { display: 'flex', fontSize: 34, color: cor, marginTop: 4 } }, valor)
    );

  const linhaCategoria = (c: (typeof cats)[number], i: number) => {
    const pct = Math.max(2, Math.round((c.valor / maior) * 100));
    const variacao =
      c.mesAnterior && c.mesAnterior > 0 ? Math.round(((c.valor - c.mesAnterior) / c.mesAnterior) * 100) : null;
    return h(
      'div',
      { key: c.nome, style: { display: 'flex', flexDirection: 'column', marginTop: 14 } },
      h(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', fontSize: 24, color: '#1c1917' } },
        h('div', { style: { display: 'flex' } }, c.nome),
        h(
          'div',
          { style: { display: 'flex' } },
          `${fmtBRL(c.valor)}  ·  ${Math.round((c.valor / Math.max(d.saiu, 1)) * 100)}%`,
          variacao !== null
            ? h(
                'span',
                { style: { marginLeft: 12, color: variacao > 0 ? '#b91c1c' : variacao < 0 ? '#15803d' : '#78716c' } },
                variacao === 0 ? '= igual' : `${variacao > 0 ? '▲' : '▼'} ${Math.abs(variacao)}%`
              )
            : null
        )
      ),
      h(
        'div',
        { style: { display: 'flex', height: 26, marginTop: 6, borderRadius: 13, background: '#efe9e4', width: '100%' } },
        h('div', { style: { display: 'flex', width: `${pct}%`, height: 26, borderRadius: 13, background: CORES[i % CORES.length] } })
      )
    );
  };

  const img = new ImageResponse(
    h(
      'div',
      { style: { display: 'flex', flexDirection: 'column', width: '100%', height: '100%', background: '#ffffff', padding: 40 } },
      h(
        'div',
        { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column' } },
          h('div', { style: { display: 'flex', fontSize: 34, color: VINHO } }, 'Para onde foi seu dinheiro'),
          h('div', { style: { display: 'flex', fontSize: 24, color: '#57534e', marginTop: 2 } }, d.titulo)
        ),
        h('div', { style: { display: 'flex', fontSize: 22, color: '#78716c' } }, 'Privilege Léo')
      ),
      h(
        'div',
        { style: { display: 'flex', gap: 16, marginTop: 24 } },
        cartao('Entrou', fmtBRL(d.entrou), '#15803d'),
        cartao('Saiu', fmtBRL(d.saiu), '#b91c1c'),
        cartao('Saldo', fmtBRL(saldo), saldo >= 0 ? '#15803d' : '#b91c1c')
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column', marginTop: 18 } }, ...cats.map(linhaCategoria)),
      cats.some((c) => c.mesAnterior)
        ? h('div', { style: { display: 'flex', marginTop: 18, fontSize: 18, color: '#a8a29e' } }, '▲▼ comparado com o mês anterior')
        : null
    ),
    { width: largura, height: altura }
  );
  const buf = Buffer.from(await img.arrayBuffer());
  return `data:image/png;base64,${buf.toString('base64')}`;
}
