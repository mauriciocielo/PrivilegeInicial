// ============================================================
// GERADOR DE PDF SERVER-SIDE — FINANÇAS PESSOAIS & PASTA IRPF
// Usado para enviar relatórios em PDF diretamente no WhatsApp.
// ============================================================

import { jsPDF } from 'jspdf';

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0));
}

function limparAscii(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function gerarPdfResumoMensalPf(params: {
  mes: string;
  entrou: number;
  saiu: number;
  saldo: number;
  porCategoria: Array<{ categoria: string; total: number }>;
  lancamentos: Array<{ data: string; tipo: string; categoria: string; formaPagamento: string; descricao: string; valor: number }>;
}): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 46;

  // Cabeçalho Privilege
  doc.setFillColor(96, 0, 0);
  doc.rect(0, 0, 595, 72, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('Privilege Minhas Financas (PF)', 40, 34);
  doc.setFontSize(11);
  doc.text(`Relatorio Mensal Consolidado - Competencia ${params.mes}`, 40, 54);

  y = 102;
  doc.setTextColor(20, 20, 19);
  doc.setFontSize(12);
  doc.text(`Entradas: ${fmtBRL(params.entrou)}`, 40, y);
  doc.text(`Saidas: ${fmtBRL(params.saiu)}`, 220, y);
  doc.text(`Saldo: ${fmtBRL(params.saldo)}`, 400, y);

  y += 28;
  doc.setFontSize(13);
  doc.setTextColor(96, 0, 0);
  doc.text('Gastos por Categoria', 40, y);
  y += 16;
  doc.setFontSize(10);
  doc.setTextColor(40, 40, 40);

  if (params.porCategoria.length === 0) {
    doc.text('Nenhuma despesa registrada neste mes.', 40, y);
    y += 16;
  } else {
    for (const c of params.porCategoria.slice(0, 12)) {
      doc.text(limparAscii(c.categoria), 40, y);
      doc.text(fmtBRL(c.total), 480, y, { align: 'right' });
      y += 15;
    }
  }

  y += 18;
  doc.setFontSize(13);
  doc.setTextColor(96, 0, 0);
  doc.text(`Lancamentos do Mes (${params.lancamentos.length})`, 40, y);
  y += 18;
  doc.setFontSize(9.5);
  doc.setTextColor(40, 40, 40);

  for (const l of params.lancamentos.slice(0, 80)) {
    if (y > 780) {
      doc.addPage();
      y = 48;
    }
    const sinal = l.tipo === 'receita' ? '+' : '-';
    doc.text(String(l.data || ''), 40, y);
    doc.text(limparAscii(l.categoria).slice(0, 18), 110, y);
    doc.text(limparAscii(l.descricao).slice(0, 44), 220, y);
    doc.text(`${sinal} ${fmtBRL(l.valor)}`, 555, y, { align: 'right' });
    y += 14;
  }

  const arrBuf = doc.output('arraybuffer');
  return `data:application/pdf;base64,${Buffer.from(arrBuf).toString('base64')}`;
}

export function gerarPdfPastaIrpf(params: {
  ano: string;
  itens: Array<{ data: string; categoria: string; descricao: string; valor: number; temComprovante: boolean }>;
}): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const total = params.itens.reduce((acc, i) => acc + Number(i.valor || 0), 0);

  doc.setFillColor(21, 128, 61);
  doc.rect(0, 0, 595, 72, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`Pasta IRPF - Despesas Dedutiveis (${params.ano})`, 40, 34);
  doc.setFontSize(11);
  doc.text(`Privilege Minhas Financas (PF) | Total Dedutivel: ${fmtBRL(total)}`, 40, 54);

  let y = 104;
  doc.setFontSize(10);
  doc.setTextColor(30, 30, 30);

  if (params.itens.length === 0) {
    doc.text(`Nenhuma despesa dedutivel registrada em ${params.ano}.`, 40, y);
  } else {
    for (const i of params.itens.slice(0, 100)) {
      if (y > 780) {
        doc.addPage();
        y = 48;
      }
      doc.text(String(i.data || ''), 40, y);
      doc.text(limparAscii(i.categoria).slice(0, 15), 110, y);
      doc.text(limparAscii(i.descricao).slice(0, 40), 205, y);
      doc.text(i.temComprovante ? '[PDF Salvo]' : '[Sem anexo]', 430, y);
      doc.text(fmtBRL(i.valor), 555, y, { align: 'right' });
      y += 15;
    }
  }

  const arrBuf = doc.output('arraybuffer');
  return `data:application/pdf;base64,${Buffer.from(arrBuf).toString('base64')}`;
}
