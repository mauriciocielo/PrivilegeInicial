// ============================================================
// GERADOR DE PDF SERVER-SIDE — FINANÇAS PESSOAIS & PASTA IRPF
// Usado para enviar relatórios em PDF diretamente no WhatsApp.
// ============================================================

import { jsPDF } from 'jspdf';
import { hojeBrasilia } from './nfse/dps';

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
  executivo?: { nome: string; detalhes: string[][] };
  mes: string;
  entrou: number;
  saiu: number;
  saldo: number;
  porCategoria: Array<{ categoria: string; total: number }>;
  lancamentos: Array<{ data: string; tipo: string; categoria: string; formaPagamento: string; descricao: string; valor: number }>;
}): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  let y = 46;

  if (params.executivo) {
    const texto = (s: string) => s.replace(/\u00a0/g, ' ').replace(/[^\x20-\xFF]/g, ' ');
    doc.setFillColor(66, 13, 27);
    doc.rect(0, 0, 595, 178, 'F');
    doc.setTextColor(245, 206, 154);
    doc.setFont('helvetica', 'bold').setFontSize(11);
    doc.text('PRIVILEGE   /   LÉO', 42, 44);
    doc.text(params.mes.split('-').reverse().join('/'), 550, 44, {align:'right'});
    doc.setTextColor(255, 255, 255).setFontSize(26);
    doc.text('Seu mês em números', 42, 99);
    doc.setFont('helvetica','normal').setFontSize(12);
    doc.text(texto(params.executivo.nome).slice(0,50) + '   /   Finanças pessoais', 42, 132);
    const indicadores = [params.entrou,params.saiu,params.saldo];
    ['Entradas','Saídas pagas','Resultado do mês'].forEach((label,i)=>{
      const x = 42 + i * 175;
      doc.setTextColor(97, 90, 86).setFontSize(10).text(label,x,215);
      const valor = texto(fmtBRL(indicadores[i]));
      doc.setFont('helvetica','bold').setFontSize(16);
      doc.setFontSize(Math.min(16, 16 * 158 / doc.getTextWidth(valor)));
      doc.setTextColor(66,13,27).text(valor,x,242);
      doc.setFont('helvetica','normal');
    });
    params.executivo.detalhes.forEach(([titulo,corpo],i)=>{
      const topo = 280+i*123;
      doc.setDrawColor(206,186,162).line(42,topo,552,topo);
      doc.setFont('helvetica','bold').setFontSize(14).text(texto(titulo),42,topo+28);
      doc.setFont('helvetica','normal').setTextColor(50,48,48).setFontSize(11);
      doc.text(doc.splitTextToSize(texto(corpo),500).slice(0,5),42,topo+53,{lineHeightFactor:1.3});
    });
    doc.setFontSize(9).text('Uso pessoal   /   Gerado em '+hojeBrasilia().split('-').reverse().join('/'),42,800);
    doc.addPage();
  }

  // Cabeçalho Privilege
  doc.setFillColor(96, 0, 0);
  doc.rect(0, 0, 595, 72, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('Privilege Léo', 40, 34);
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
    for (const c of params.porCategoria) {
      if (y > 755) { doc.addPage(); y = 48; }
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

  for (const l of params.lancamentos) {
    if (y > 780) {
      doc.addPage();
      y = 48;
    }
    const sinal = l.tipo === 'receita' ? '+' : '-';
    doc.text(String(l.data || ''), 40, y);
    doc.text(limparAscii(l.categoria).slice(0, 18), 110, y);
    doc.text(doc.splitTextToSize(limparAscii(l.descricao), 218)[0] || '-', 220, y);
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
  doc.text(`Privilege Léo | Total Dedutivel: ${fmtBRL(total)}`, 40, 54);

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

export function gerarPdfOrcamentoOuReciboPj(params: {
  tipoDoc: 'orcamento' | 'recibo';
  numero?: string;
  emitenteNome: string;
  emitenteDocumento?: string;
  emitenteTelefone?: string;
  clienteNome: string;
  descricaoServico: string;
  valor: number;
  formaPagamento?: string;
  validadeDias?: number;
  dataIso?: string;
}): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const dataRef = params.dataIso || hojeBrasilia();
  const [ano, mes, dia] = dataRef.split('-');
  const dataBr = dia && mes && ano ? `${dia}/${mes}/${ano}` : dataRef;
  const numDoc = params.numero || `${ano || '2026'}${String(Date.now()).slice(-4)}`;
  const ehRecibo = params.tipoDoc === 'recibo';

  // Cabeçalho Editorial Privilege
  doc.setFillColor(96, 0, 0);
  doc.rect(0, 0, 595, 84, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(ehRecibo ? `RECIBO DE PAGAMENTO #${numDoc}` : `ORCAMENTO COMERCIAL #${numDoc}`, 40, 38);
  doc.setFontSize(11);
  doc.text(
    limparAscii(
      `${params.emitenteNome || 'Empresa / Prestador'}${params.emitenteDocumento ? ` | CPF/CNPJ: ${params.emitenteDocumento}` : ''} | Emitido em ${dataBr}`
    ),
    40,
    60
  );

  let y = 120;
  // Quadro Cliente & Valor
  doc.setFillColor(246, 245, 242);
  doc.rect(40, y, 515, 74, 'F');
  doc.setTextColor(20, 20, 19);
  doc.setFontSize(11);
  doc.text(ehRecibo ? 'RECEBEMOS DE:' : 'CLIENTE / DESTINATARIO:', 56, y + 24);
  doc.setFontSize(14);
  doc.text(limparAscii(params.clienteNome || 'Cliente'), 56, y + 46);

  doc.setFontSize(11);
  doc.text('VALOR TOTAL:', 410, y + 24);
  doc.setFontSize(18);
  doc.setTextColor(96, 0, 0);
  doc.text(fmtBRL(params.valor), 410, y + 48);

  y += 105;
  doc.setTextColor(96, 0, 0);
  doc.setFontSize(13);
  doc.text(ehRecibo ? 'Referente a / Descricao do Servico ou Produto' : 'Escopo do Orcamento / Servicos Inclusos', 40, y);

  y += 20;
  doc.setTextColor(35, 35, 35);
  doc.setFontSize(11.5);
  const linhasDesc = doc.splitTextToSize(limparAscii(params.descricaoServico || 'Servicos prestados'), 510);
  doc.text(linhasDesc, 40, y);
  y += Math.max(40, linhasDesc.length * 16 + 20);

  // Condições
  doc.setDrawColor(230, 228, 222);
  doc.line(40, y, 555, y);
  y += 24;
  doc.setFontSize(10.5);
  doc.setTextColor(74, 73, 69);
  doc.text(`Forma de Pagamento: ${limparAscii(params.formaPagamento || 'PIX / A combinar')}`, 40, y);
  y += 18;
  if (!ehRecibo) {
    doc.text(`Validade desta proposta: ${params.validadeDias || 7} dias a partir de ${dataBr}.`, 40, y);
    y += 18;
  } else {
    doc.text(
      `Declaramos para os devidos fins que recebemos a importancia de ${fmtBRL(params.valor)} dando plena quitacao.`,
      40,
      y
    );
    y += 18;
  }
  if (params.emitenteTelefone) {
    doc.text(`Contato / WhatsApp: ${limparAscii(params.emitenteTelefone)}`, 40, y);
    y += 18;
  }

  // Assinatura
  y += 70;
  doc.setDrawColor(120, 120, 120);
  doc.line(170, y, 425, y);
  doc.setFontSize(11);
  doc.setTextColor(20, 20, 19);
  doc.text(limparAscii(params.emitenteNome || 'Responsavel'), 297, y + 18, { align: 'center' });
  doc.setFontSize(9);
  doc.setTextColor(110, 108, 102);
  doc.text('Documento gerado digitalmente via Privilege Léo', 297, y + 34, { align: 'center' });

  const arrBuf = doc.output('arraybuffer');
  return `data:application/pdf;base64,${Buffer.from(arrBuf).toString('base64')}`;
}

export function gerarPdfDossieContabilPj(params: {
  mes: string;
  empresaNome: string;
  cnpj?: string;
  faturamentoMes: number;
  despesasPjMes: number;
  lucroOperacional: number;
  retiradasSocio: number;
  faturamentoAcumuladoAno: number;
  tetoMeiAno: number;
  tetoMeiProximoAno: number;
  lancamentosPj: Array<{ data: string; tipo: string; categoria: string; formaPagamento: string; contaOuCartao?: string; descricao: string; valor: number }>;
  recebiveisPendentes: Array<{ clienteNome: string; descricao: string; dataVencimento: string; valor: number }>;
}): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pctMei = params.tetoMeiAno > 0 ? Math.round((params.faturamentoAcumuladoAno / params.tetoMeiAno) * 100) : 0;

  doc.setFillColor(96, 0, 0);
  doc.rect(0, 0, 595, 82, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(`DOSSIE CONTABIL MENSAL (PJ / MEI) - ${params.mes}`, 40, 34);
  doc.setFontSize(11);
  doc.text(
    limparAscii(`${params.empresaNome || 'Empresa'}${params.cnpj ? ` | CNPJ: ${params.cnpj}` : ''} | Privilege Contabilidade`),
    40,
    56
  );

  let y = 112;
  doc.setTextColor(20, 20, 19);
  doc.setFontSize(11.5);
  doc.text(`Faturamento Recebido no Mes: ${fmtBRL(params.faturamentoMes)}`, 40, y);
  doc.text(`Despesas da Empresa (PJ): ${fmtBRL(params.despesasPjMes)}`, 310, y);
  y += 18;
  doc.text(`Lucro Operacional: ${fmtBRL(params.lucroOperacional)}`, 40, y);
  doc.text(`Retiradas Socio / Pro-labore (PJ->PF): ${fmtBRL(params.retiradasSocio)}`, 310, y);

  y += 26;
  doc.setFillColor(246, 245, 242);
  doc.rect(40, y, 515, 48, 'F');
  doc.setFontSize(10.5);
  doc.setTextColor(96, 0, 0);
  doc.text(
    `Termometro Anual MEI: ${fmtBRL(params.faturamentoAcumuladoAno)} de ${fmtBRL(params.tetoMeiAno)} (${pctMei}% utilizado)`,
    52,
    y + 18
  );
  doc.setTextColor(74, 73, 69);
  doc.text(
    `Teto ajustado para o Proximo Ano (Super MEI): ${fmtBRL(params.tetoMeiProximoAno)}/ano (${fmtBRL(params.tetoMeiProximoAno / 12)}/mes)`,
    52,
    y + 36
  );

  y += 72;
  doc.setFontSize(13);
  doc.setTextColor(96, 0, 0);
  doc.text(`Movimentacoes do Caixa da Empresa em ${params.mes} (${params.lancamentosPj.length})`, 40, y);
  y += 18;
  doc.setFontSize(9.5);
  doc.setTextColor(35, 35, 35);

  if (params.lancamentosPj.length === 0) {
    doc.text('Nenhuma movimentacao PJ registrada neste mes.', 40, y);
    y += 16;
  } else {
    for (const l of params.lancamentosPj.slice(0, 65)) {
      if (y > 770) {
        doc.addPage();
        y = 48;
      }
      const sinal = l.tipo === 'receita' ? '+' : '-';
      const cc = l.contaOuCartao ? ` [${limparAscii(l.contaOuCartao)}]` : '';
      doc.text(String(l.data || ''), 40, y);
      doc.text(limparAscii(`${l.descricao}${cc}`).slice(0, 52), 110, y);
      doc.text(`${sinal} ${fmtBRL(l.valor)}`, 555, y, { align: 'right' });
      y += 14;
    }
  }

  if (params.recebiveisPendentes.length > 0) {
    y += 18;
    if (y > 740) {
      doc.addPage();
      y = 48;
    }
    doc.setFontSize(12.5);
    doc.setTextColor(96, 0, 0);
    doc.text(`Contas a Receber de Clientes em Aberto (${params.recebiveisPendentes.length})`, 40, y);
    y += 16;
    doc.setFontSize(9.5);
    doc.setTextColor(40, 40, 40);
    for (const r of params.recebiveisPendentes.slice(0, 25)) {
      doc.text(String(r.dataVencimento || ''), 40, y);
      doc.text(limparAscii(`${r.clienteNome} - ${r.descricao}`).slice(0, 50), 110, y);
      doc.text(fmtBRL(r.valor), 555, y, { align: 'right' });
      y += 14;
    }
  }

  const arrBuf = doc.output('arraybuffer');
  return `data:application/pdf;base64,${Buffer.from(arrBuf).toString('base64')}`;
}
