// ============================================================
// PRIVILEGE LÉO — DOCUMENTOS TIMBRADOS DA CLÍNICA (PDF / WHATSAPP)
// ============================================================

import type { ConfigClinicaItem, ConsultaClinicaItem, EvolucaoClinicaItem, OrcamentoClinicaItem, PacienteClinicaItem } from './financas-pessoais-clinica-utils';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtMoedaBR(v: number): string {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtDataBr(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return iso || new Date().toLocaleDateString('pt-BR');
}

export type DocumentoClinicoInput =
  | {
      tipo: 'receita';
      config: ConfigClinicaItem;
      paciente: PacienteClinicaItem;
      evolucao: EvolucaoClinicaItem;
    }
  | {
      tipo: 'atestado';
      config: ConfigClinicaItem;
      paciente?: PacienteClinicaItem;
      consulta: ConsultaClinicaItem;
    }
  | {
      tipo: 'orcamento';
      config: ConfigClinicaItem;
      orcamento: OrcamentoClinicaItem;
    };

export function montarHtmlDocumentoClinicoTimbrado(doc: DocumentoClinicoInput): string {
  const cfg = doc.config;
  const hojeBr = new Date().toLocaleDateString('pt-BR');

  let titulo = 'Documento Clínico';
  let subtitulo = '';
  let corpoHtml = '';
  let assinatura = cfg.nomeClinica;

  if (doc.tipo === 'receita') {
    titulo = 'Receituário & Orientações Clínicas';
    subtitulo = `Emitido em ${fmtDataBr(doc.evolucao.data)}`;
    assinatura = doc.evolucao.profissional || cfg.nomeClinica;
    corpoHtml = `
      <div class="box">
        <div><strong>Paciente:</strong> ${escapeHtml(doc.paciente.nome)}${doc.paciente.cpf ? ` &nbsp;·&nbsp; <strong>CPF:</strong> ${escapeHtml(doc.paciente.cpf)}` : ''}</div>
        ${doc.paciente.alergias ? `<div class="alerta"><strong>Atenção — Alergias registradas:</strong> ${escapeHtml(doc.paciente.alergias)}</div>` : ''}
      </div>
      <h3>Prescrição e Orientações</h3>
      <div class="conteudo">${escapeHtml(doc.evolucao.receitaOuOrientacao || doc.evolucao.queixaConduta).replace(/\n/g, '<br/>')}</div>
      ${doc.evolucao.proximoRetorno ? `<p class="retorno"><strong>Retorno sugerido:</strong> ${escapeHtml(fmtDataBr(doc.evolucao.proximoRetorno))}</p>` : ''}
    `;
  } else if (doc.tipo === 'atestado') {
    titulo = 'Atestado de Comparecimento';
    const dtBr = fmtDataBr(doc.consulta.dataHoraIso);
    const hora = String(doc.consulta.dataHoraIso || '').slice(11, 16) || 'horário agendado';
    subtitulo = `Atendimento em ${dtBr} às ${hora}`;
    assinatura = doc.consulta.profissional || cfg.nomeClinica;
    const cpf = doc.paciente?.cpf ? `, inscrito(a) no CPF ${escapeHtml(doc.paciente.cpf)}` : '';
    corpoHtml = `
      <div class="atestado-texto">
        Atesto, para os devidos fins, que o(a) paciente <strong>${escapeHtml(doc.consulta.pacienteNome)}</strong>${cpf}
        compareceu a esta unidade de saúde (<strong>${escapeHtml(cfg.nomeClinica)}</strong>) no dia <strong>${escapeHtml(dtBr)}</strong>,
        às <strong>${escapeHtml(hora)}</strong>, para realização de atendimento clínico (${escapeHtml(doc.consulta.procedimento || 'Consulta')}).
      </div>
      ${doc.consulta.observacoes ? `<div class="box"><strong>Observações:</strong> ${escapeHtml(doc.consulta.observacoes)}</div>` : ''}
    `;
  } else {
    titulo = doc.orcamento.titulo || 'Plano de Tratamento & Orçamento';
    subtitulo = `Válido até ${doc.orcamento.validade ? fmtDataBr(doc.orcamento.validade) : 'combinar com a recepção'}`;
    assinatura = doc.orcamento.profissional || cfg.nomeClinica;
    const linhas = doc.orcamento.itens
      .map(
        (it) => `
        <tr>
          <td>${escapeHtml(it.procedimento)}${it.observacao ? `<br/><small>${escapeHtml(it.observacao)}</small>` : ''}</td>
          <td style="text-align:center">${Number(it.sessoes || 1)}</td>
          <td style="text-align:right">${escapeHtml(fmtMoedaBR(it.valorUnitario))}</td>
          <td style="text-align:right"><strong>${escapeHtml(fmtMoedaBR(it.subtotal))}</strong></td>
        </tr>`
      )
      .join('');
    corpoHtml = `
      <div class="box">
        <div><strong>Paciente:</strong> ${escapeHtml(doc.orcamento.pacienteNome || 'Paciente')}</div>
        ${doc.orcamento.pacienteTelefone ? `<div><strong>WhatsApp:</strong> ${escapeHtml(doc.orcamento.pacienteTelefone)}</div>` : ''}
      </div>
      <table>
        <thead>
          <tr><th>Procedimento</th><th style="text-align:center">Sessões</th><th style="text-align:right">Valor Unit.</th><th style="text-align:right">Subtotal</th></tr>
        </thead>
        <tbody>${linhas}</tbody>
      </table>
      <div class="totais">
        ${doc.orcamento.desconto > 0 ? `<div>Desconto aplicado: - ${escapeHtml(fmtMoedaBR(doc.orcamento.desconto))}</div>` : ''}
        <div class="total-final">Valor Total do Plano: ${escapeHtml(fmtMoedaBR(doc.orcamento.valorTotal))}</div>
      </div>
      ${doc.orcamento.observacoes ? `<div class="box"><strong>Condições / Observações:</strong> ${escapeHtml(doc.orcamento.observacoes)}</div>` : ''}
    `;
  }

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(titulo)} - ${escapeHtml(cfg.nomeClinica)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #141413; margin: 0; padding: 34px 40px; background: #ffffff; }
    .header { border-bottom: 2px solid #600000; padding-bottom: 14px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .clinica-nome { font-size: 22px; font-weight: 700; color: #600000; margin: 0; }
    .clinica-meta { font-size: 12px; color: #555; margin-top: 4px; line-height: 1.45; }
    .doc-badge { text-align: right; font-size: 11px; color: #6e6c66; }
    h1 { font-size: 18px; color: #141413; margin: 0 0 4px; }
    .sub { font-size: 12.5px; color: #6e6c66; margin-bottom: 18px; }
    h3 { font-size: 13.5px; text-transform: uppercase; letter-spacing: 0.04em; color: #600000; margin: 18px 0 8px; }
    .box { background: #f8f7f4; border: 1px solid #e2dfd7; border-radius: 8px; padding: 12px 14px; font-size: 13px; margin-bottom: 16px; line-height: 1.5; }
    .alerta { color: #b91c1c; margin-top: 4px; }
    .conteudo { border: 1px solid #e2dfd7; border-radius: 8px; padding: 16px; font-size: 14px; line-height: 1.65; min-height: 180px; }
    .atestado-texto { font-size: 15px; line-height: 1.8; margin: 26px 0; text-align: justify; }
    .retorno { font-size: 13px; color: #600000; margin-top: 14px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
    th { background: #f3f1eb; color: #4a4945; text-align: left; padding: 9px 10px; border-bottom: 1px solid #d5d1c6; font-size: 12px; }
    td { padding: 9px 10px; border-bottom: 1px solid #efede8; }
    .totais { text-align: right; margin-top: 12px; font-size: 13px; }
    .total-final { font-size: 16px; font-weight: 700; color: #600000; margin-top: 4px; }
    .assinatura { margin-top: 56px; text-align: center; }
    .linha { width: 280px; border-top: 1px solid #333; margin: 0 auto 6px; }
    .ass-nome { font-size: 13.5px; font-weight: 600; }
    .ass-reg { font-size: 12px; color: #666; }
    @media print { body { padding: 18px 24px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <p class="clinica-nome">${escapeHtml(cfg.nomeClinica || 'Clínica')}</p>
      <div class="clinica-meta">
        ${cfg.especialidade ? `${escapeHtml(cfg.especialidade)}<br/>` : ''}
        ${cfg.endereco ? `${escapeHtml(cfg.endereco)}<br/>` : ''}
        ${cfg.telefoneClinica ? `Tel/WhatsApp: ${escapeHtml(cfg.telefoneClinica)}` : ''}
      </div>
    </div>
    <div class="doc-badge">
      <div>Emitido em ${escapeHtml(hojeBr)}</div>
      ${cfg.registroProfissional ? `<div>Reg.: ${escapeHtml(cfg.registroProfissional)}</div>` : ''}
    </div>
  </div>
  <h1>${escapeHtml(titulo)}</h1>
  <div class="sub">${escapeHtml(subtitulo)}</div>
  ${corpoHtml}
  <div class="assinatura">
    <div class="linha"></div>
    <div class="ass-nome">${escapeHtml(assinatura)}</div>
    <div class="ass-reg">${escapeHtml(cfg.nomeClinica)}${cfg.registroProfissional ? ` · ${escapeHtml(cfg.registroProfissional)}` : ''}</div>
  </div>
</body>
</html>`;
}

export function abrirImpressaoPdfDocumentoClinico(doc: DocumentoClinicoInput): boolean {
  if (typeof window === 'undefined') return false;
  const html = montarHtmlDocumentoClinicoTimbrado(doc);
  const w = window.open('', '_blank', 'width=860,height=920');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  setTimeout(() => {
    try {
      w.focus();
      w.print();
    } catch {
      // ignora erro de bloqueio em ambiente headless
    }
  }, 250);
  return true;
}

export function montarMensagemDocumentoWhatsApp(doc: DocumentoClinicoInput): string {
  const cfg = doc.config;
  if (doc.tipo === 'receita') {
    return [
      `📄 *Orientações & Prescrição — ${cfg.nomeClinica}*`,
      ``,
      `Olá, *${doc.paciente.nome}*! Seguem suas orientações da consulta (${fmtDataBr(doc.evolucao.data)}):`,
      doc.evolucao.profissional ? `• *Profissional:* ${doc.evolucao.profissional}` : '',
      ``,
      `${doc.evolucao.receitaOuOrientacao || doc.evolucao.queixaConduta}`,
      doc.evolucao.proximoRetorno ? `\n📅 *Retorno indicado:* ${fmtDataBr(doc.evolucao.proximoRetorno)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (doc.tipo === 'atestado') {
    const dtBr = fmtDataBr(doc.consulta.dataHoraIso);
    const hora = String(doc.consulta.dataHoraIso || '').slice(11, 16) || 'horário agendado';
    return [
      `📄 *Comprovante de Comparecimento — ${cfg.nomeClinica}*`,
      ``,
      `Confirmamos o comparecimento de *${doc.consulta.pacienteNome}* em *${dtBr} às ${hora}* para *${doc.consulta.procedimento || 'Consulta'}*${doc.consulta.profissional ? ` com *${doc.consulta.profissional}*` : ''}.`,
      cfg.endereco ? `📍 ${cfg.endereco}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  const itensTxt = doc.orcamento.itens
    .map((it) => `• ${it.sessoes}x ${it.procedimento} — ${fmtMoedaBR(it.subtotal)}`)
    .join('\n');
  return [
    `💼 *${doc.orcamento.titulo || 'Plano de Tratamento'} — ${cfg.nomeClinica}*`,
    ``,
    `Olá, *${doc.orcamento.pacienteNome || 'Paciente'}*! Resumo do seu orçamento:`,
    itensTxt,
    ``,
    `*Valor Total:* ${fmtMoedaBR(doc.orcamento.valorTotal)}`,
  ].join('\n');
}
