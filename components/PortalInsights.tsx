'use client';

import { useEffect, useState } from 'react';
import { ArrowUpDown, Copy, ChartNoAxesCombined } from 'lucide-react';
import { periodAnalysis, type PeriodTotals } from '../lib/portal-finance';
import { toast } from 'sonner';
import styles from './PortalInsights.module.css';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const format = (n: number) => brl.format(n);
const delta = (n: number) => n === 0 ? 'sem alteração' : (n > 0 ? '+' : '−') + format(Math.abs(n));

function AskAboutPeriod({ facts }: { facts: string }) {
  const [question, setQuestion] = useState('');
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!prompt) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    let active = true;
    async function run() {
      try {
        const response = await fetch('/api/ai/gemini', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: [
              'Responda em português do Brasil, em até 120 palavras, sem markdown.',
              'Use apenas os totais abaixo. Não invente causas ou transações, nem trate o resultado como saldo bancário.',
              'Se faltarem informações, explique o que falta. Não faça recomendações de investimento.',
              facts,
              'Pergunta sobre o período: ' + prompt,
            ].join('\n'),
            generationConfig: { temperature: 0.1 },
          }),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        const reply = data.candidates?.[0]?.content?.parts?.find((p: { text?: string }) => p.text)?.text;
        if (typeof reply !== 'string' || !reply.trim()) throw new Error();
        if (active) setAnswer(reply);
      } catch {
        if (active) setFailed(true);
      } finally {
        clearTimeout(timer);
        if (active) setPrompt('');
      }
    }
    void run();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [facts, prompt]);

  return (
    <form className={styles.ask} onSubmit={event => {
      event.preventDefault();
      if (!question.trim() || prompt) return;
      setFailed(false);
      setAnswer('');
      setPrompt(question.trim());
    }}>
      <label>
        Pergunte sobre o período
        <input value={question} maxLength={500} required disabled={!!prompt}
          placeholder="O que mais pesou na variação do resultado?"
          onChange={event => { setQuestion(event.target.value); setAnswer(''); setFailed(false); }}/>
      </label>
      <small>Ao enviar, o Gemini recebe sua pergunta e os totais do resumo. Evite nomes, documentos ou outros dados pessoais.</small>
      <div className={styles.buttons}>
        {prompt ? <button type="button" onClick={() => setPrompt('')}>Cancelar consulta</button>
          : <button type="submit" disabled={!question.trim()}>Enviar ao Gemini</button>}
      </div>
      <div role="status">
        {prompt && 'Analisando os totais…'}
        {failed && 'Não foi possível consultar a IA. Os cálculos do painel continuam disponíveis.'}
        {answer && <><small>Resposta da IA · Confira os valores nos lançamentos.</small><p>{answer}</p></>}
      </div>
    </form>
  );
}

export default function PortalInsights({ month, current, previous, company, payments }: {
  month: string; current: PeriodTotals; previous: PeriodTotals; company: string;
  payments: { qtd: number; valor: number };
}) {
  const [index, setIndex] = useState(0);
  const [compareFirst, setCompareFirst] = useState(false);
  const stats = periodAnalysis(current, previous);
  const period = month.split('-').reverse().join('/');
  const margin = stats.margin === null ? 'Sem receita positiva para calcular a margem.'
    : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(stats.margin) + '% das receitas.';
  const answers = [
    ['Qual foi o resultado?', format(stats.result), `Receitas de ${format(current.receitas)} menos despesas de ${format(current.despesas)}.`],
    ['O que mudou?', delta(stats.change), `Resultado em relação ao mês anterior. Receitas: ${delta(stats.revenueChange)}. Despesas: ${delta(stats.expenseChange)}.`],
    ['Qual foi a margem?', margin, 'Resultado dividido pelas receitas realizadas no período.'],
    ['O que vence?', format(payments.valor), `${payments.qtd} despesa(s) prevista(s) nos próximos 7 dias, incluindo hoje. Não inclui transferências.`],
  ];
  const facts = ['Resumo de ' + period, ...answers.map(([label, amount, note]) => [label, amount, note].join(' ')),
    'Fonte: lançamentos realizados do mês e despesas previstas a partir de hoje.'].join('\n');
  const report = company + '\n' + facts;
  const max = Math.max(1, Math.abs(current.receitas), Math.abs(current.despesas));
  return (
    <details className={styles.panel}>
      <summary><ChartNoAxesCombined size={19}/>Consultar meus números · {period}</summary>
      <div className={styles.buttons}>
        {answers.map(([q], i) => <button type="button" key={q} aria-pressed={index === i} onClick={() => setIndex(i)}>{q}</button>)}
      </div>
      <div className={styles.grid} data-reverse={compareFirst}>
        <div role="status" aria-atomic="true">
          <strong>{answers[index][1]}</strong>
          <p>{answers[index][2]}</p>
        </div>
        <div>
          {(['receitas','despesas'] as const).map(k => <div key={k}>
            <div className={styles.row}><span>{k === 'receitas' ? 'Receitas' : 'Despesas'}</span><b>{format(current[k])}</b></div>
            <div className={styles.track} aria-hidden="true"><i style={{ width: Math.abs(current[k]) / max * 100 + '%' }} /></div>
          </div>)}
        </div>
      </div>
      <small>Fonte · Lançamentos realizados em {period} e despesas previstas a partir de hoje.</small>
      <div className={styles.buttons}>
        <button type="button" onClick={() => setCompareFirst(!compareFirst)}><ArrowUpDown size={15}/>Inverter blocos</button>
        <button type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(report); toast.success('Resumo copiado'); }
          catch { toast.error('O navegador não permitiu copiar o resumo.'); }
        }}><Copy size={15}/>Copiar resumo</button>
      </div>
      <AskAboutPeriod key={facts} facts={facts}/>
    </details>
  );
}
