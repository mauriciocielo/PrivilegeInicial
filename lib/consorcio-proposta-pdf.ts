import type { ResultadoSimulacaoConsorcio } from './consorcio-simulador';

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

function esc(v: string): string {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Abre janela de impressão / Salvar em PDF com Proposta Executiva Private Banking
 * comparando Consórcio (com estratégia de lance) vs Financiamento Bancário.
 */
export function abrirImpressaoPropostaConsorcioPdf(params: {
  nomeAssessoria: string;
  consultorNome?: string;
  consorciadora?: string;
  nomeLead: string;
  segmentoLabel: string;
  prazoMeses: number;
  taxaAdmTotalPct: number;
  simulacao: ResultadoSimulacaoConsorcio;
}): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open('', '_blank', 'width=920,height=780');
  if (!win) return false;

  const s = params.simulacao;
  const hojeBr = new Date().toLocaleDateString('pt-BR');
  const ehAdemicon = !params.consorciadora || /ademicon/i.test(params.consorciadora);
  const logoAdemiconUrl = `${window.location.origin}/images/ademicon-logo.png`;
  const pctBarraCons =
    s.custoTotalFinanciamento > 0
      ? Math.min(100, Math.max(18, Math.round((s.custoTotalConsorcio / s.custoTotalFinanciamento) * 100)))
      : 60;

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Proposta Patrimonial · ${esc(params.nomeLead || 'Cliente')}</title>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Inter', -apple-system, sans-serif;
      color: #141413;
      background: #f6f5f2;
      margin: 0;
      padding: 28px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2dfd7;
      border-radius: 16px;
      overflow: hidden;
    }
    .hero {
      background: linear-gradient(140deg, #161514 0%, #231111 65%, #111110 100%);
      color: #f6f5f2;
      padding: 28px 32px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
    }
    .hero h1 {
      margin: 6px 0 0;
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 30px;
      font-weight: 400;
      color: #ffffff;
    }
    .gold { color: #dfd0ad; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
    .body { padding: 28px 32px; display: flex; flex-direction: column; gap: 22px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .kpi { border: 1px solid #e6e4de; border-radius: 12px; padding: 14px 16px; background: #faf9f6; }
    .kpi.accent { background: #161514; color: #fff; border-color: #2d2b26; }
    .kpi-lbl { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: #6e6c66; }
    .kpi.accent .kpi-lbl { color: #dfd0ad; }
    .kpi-val { font-size: 22px; font-weight: 700; margin-top: 4px; font-variant-numeric: tabular-nums; }
    .section-title { font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #600000; margin: 0 0 10px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 12px; border-bottom: 1px solid #efede8; text-align: left; font-variant-numeric: tabular-nums; }
    th { font-size: 11.5px; text-transform: uppercase; color: #6e6c66; background: #faf9f6; }
    .bar-wrap { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 12px; background: #faf9f6; border: 1px solid #e6e4de; }
    .bar-track { height: 12px; border-radius: 99px; background: #e6e4de; overflow: hidden; }
    .bar-fill-cons { height: 100%; background: #15803d; border-radius: 99px; width: ${pctBarraCons}%; }
    .bar-fill-fin { height: 100%; background: #b91c1c; border-radius: 99px; width: 100%; }
    .footer { padding: 16px 32px; background: #faf9f6; border-top: 1px solid #efede8; font-size: 11px; color: #6e6c66; line-height: 1.5; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; border-radius: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hero">
      <div>
        <div class="gold">${esc(params.consorciadora || 'Ademicon')} · Estudo Patrimonial</div>
        <h1>Proposta Estratégica de Consórcio</h1>
        <div style="font-size: 13px; color: #cfcbc1; margin-top: 6px;">
          Preparado para <strong>${esc(params.nomeLead || 'Cliente')}</strong> · ${esc(params.segmentoLabel)} · ${params.prazoMeses} meses
        </div>
      </div>
      <div style="text-align: right; font-size: 12px; color: #cfcbc1; display: flex; flex-direction: column; align-items: flex-end; gap: 6px;">
        ${
          ehAdemicon
            ? `<div style="background: #ffffff; padding: 6px 12px; border-radius: 9px; display: inline-flex; align-items: center;"><img src="${logoAdemiconUrl}" alt="Ademicon" style="height: 24px; width: auto; display: block;" /></div>`
            : ''
        }
        ${params.consultorNome ? `<div style="color: #f5e6c4; font-weight: 600;">Consultor: ${esc(params.consultorNome)}</div>` : ''}
        <div>${esc(params.nomeAssessoria)} · ${hojeBr}</div>
      </div>
    </div>

    <div class="body">
      <div class="kpi-grid">
        <div class="kpi accent">
          <div class="kpi-lbl">Economia vs Financiamento</div>
          <div class="kpi-val" style="color: #4ade80;">${fmtBRL(s.economiaTotalReais)}</div>
          <div style="font-size: 11.5px; color: #cfcbc1; margin-top: 3px;">${s.economiaPct}% menos desembolso total</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Crédito Líquido na Mão</div>
          <div class="kpi-val">${fmtBRL(s.creditoLiquido)}</div>
          <div style="font-size: 11.5px; color: #6e6c66; margin-top: 3px;">Carta bruta: ${fmtBRL(s.valorCartaBruta)}</div>
        </div>
        <div class="kpi">
          <div class="kpi-lbl">Parcela Inicial Estimada</div>
          <div class="kpi-val" style="color: #600000;">${fmtBRL(s.parcelaInicialConsorcio)}</div>
          <div style="font-size: 11.5px; color: #6e6c66; margin-top: 3px;">Pós-lance: ${fmtBRL(s.parcelaPosLanceReduzida)}/mês</div>
        </div>
      </div>

      <div>
        <h2 class="section-title">Comparativo Financeiro · Consórcio × Financiamento Bancário</h2>
        <table>
          <thead>
            <tr>
              <th>Indicador</th>
              <th>Consórcio (${params.taxaAdmTotalPct}% adm. total)</th>
              <th>Financiamento (${s.taxaFinanciamentoAnualPct}% a.a.)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Crédito líquido disponível</td>
              <td><strong>${fmtBRL(s.creditoLiquido)}</strong></td>
              <td>${fmtBRL(s.creditoLiquido)}</td>
            </tr>
            <tr>
              <td>Parcela mensal estimada</td>
              <td><strong style="color: #15803d;">${fmtBRL(s.parcelaInicialConsorcio)}</strong></td>
              <td style="color: #b91c1c;">${fmtBRL(s.parcelaFinanciamentoPrice)}</td>
            </tr>
            <tr>
              <td>Desembolso total do bolso</td>
              <td><strong style="color: #15803d;">${fmtBRL(s.custoTotalConsorcio)}</strong></td>
              <td style="color: #b91c1c;">${fmtBRL(s.custoTotalFinanciamento)}</td>
            </tr>
            ${
              s.lanceTotalValor > 0
                ? `<tr>
              <td>Estratégia de lance (${s.lanceTotalPct}%)</td>
              <td colspan="2">Embutido: ${fmtBRL(s.lanceEmbutidoValor)} · Próprio: ${fmtBRL(s.lanceProprioValor)} · FGTS: ${fmtBRL(s.lanceFgtsValor)} · <strong>Total: ${fmtBRL(s.lanceTotalValor)}</strong></td>
            </tr>`
                : ''
            }
            ${
              s.rendaAluguelEstimadaMes > 0
                ? `<tr>
              <td>Alavancagem com aluguel estimado</td>
              <td colspan="2">Renda mensal estimada: <strong>${fmtBRL(s.rendaAluguelEstimadaMes)}</strong> · Fluxo líquido pós-contemplação: <strong>${fmtBRL(s.fluxoLiquidoAlavancagemMes)}/mês</strong></td>
            </tr>`
                : ''
            }
          </tbody>
        </table>
      </div>

      <div class="bar-wrap">
        <div style="display: flex; justify-content: space-between; font-size: 12.5px; font-weight: 600;">
          <span>Custo Total Consórcio</span>
          <span style="color: #15803d;">${fmtBRL(s.custoTotalConsorcio)}</span>
        </div>
        <div class="bar-track"><div class="bar-fill-cons"></div></div>
        <div style="display: flex; justify-content: space-between; font-size: 12.5px; font-weight: 600; margin-top: 4px;">
          <span>Custo Total Financiamento Bancário</span>
          <span style="color: #b91c1c;">${fmtBRL(s.custoTotalFinanciamento)}</span>
        </div>
        <div class="bar-track"><div class="bar-fill-fin"></div></div>
      </div>
    </div>

    <div class="footer">
      <strong>Nota de Compliance (Lei nº 11.795/2008 · Banco Central do Brasil):</strong> Esta simulação tem caráter estritamente ilustrativo e educativo para planejamento patrimonial. Valores de parcelas e lances podem variar conforme o regulamento vigente da administradora e reajuste anual do índice contratual (INCC/IPCA/FIPE). A contemplação ocorre exclusivamente por sorteio ou lance em assembleia, sem promessa de data garantida.
    </div>
  </div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 350); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}
