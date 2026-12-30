import nodemailer from 'nodemailer';

export type EnvioRelatorio = {
  status: 'enviado' | 'sem_email' | 'sem_pdf' | 'sem_smtp' | 'falha';
  mensagem: string;
};

export async function enviarRelatorioFiscal(dados: {
  destinatario: string | null | undefined;
  empresaNome: string;
  cnpj: string;
  pdfBase64?: string;
  documento?: 'CND';
}): Promise<EnvioRelatorio> {
  const cnd = dados.documento === "CND";
  const pdf = Buffer.from(dados.pdfBase64 || '', 'base64');
  if (pdf.subarray(0, 5).toString() !== '%PDF-') {
    return { status: 'sem_pdf', mensagem: 'Não há PDF disponível para envio.' };
  }
  const email = dados.destinatario?.trim() || '';
  if (!/^[^\s@,;<>:"()]+@[^\s@,;<>:"()]+\.[^\s@,;<>:"()]+$/.test(email)) {
    return { status: 'sem_email', mensagem: cnd ? 'Confira o e-mail cadastrado.' : 'Relatório salvo. Confira o e-mail cadastrado antes de enviar.' };
  }
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM, SMTP_PORT } = process.env;
  if (!host || !user || !pass) {
    return { status: 'sem_smtp', mensagem: cnd ? 'Servidor de e-mail não configurado.' : 'Relatório salvo. Servidor de e-mail não configurado.' };
  }
  try {
    const port = Number(SMTP_PORT) || 587;
    const smtp = nodemailer.createTransport({
      host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    });
    const nome = dados.empresaNome.replace(/[\r\n]+/g, ' ').trim();
    const info = await smtp.sendMail({
      from: SMTP_FROM || user,
      to: { name: '', address: email },
      subject: (cnd ? 'Certidão de regularidade fiscal federal — ' : 'Relatório de Situação Fiscal — ') + nome,
      text: cnd ? ['Olá,', 'Segue em anexo a certidão federal de ' + nome + ' (CNPJ ' + dados.cnpj + ').', 'Atenciosamente,\nPrivilege Contabilidade'].join('\n\n') : [
        'Olá,',
        'Segue em anexo o Relatório de Situação Fiscal (SITFIS) de ' + nome + ' (CNPJ ' + dados.cnpj + ').',
        'O relatório apresenta a situação fiscal na Receita Federal e na PGFN e não substitui a certidão negativa de débitos.',
        'Atenciosamente,\nPrivilege Contabilidade',
      ].join('\n\n'),
      attachments: [{ filename: (cnd ? 'CND-' : 'SITFIS-') + dados.cnpj + '.pdf', content: pdf, contentType: 'application/pdf' }],
    });
    if (info.accepted.length === 1) return { status: 'enviado', mensagem: cnd ? 'Servidor de e-mail aceitou a certidão.' : 'Servidor de e-mail aceitou o relatório para envio.' };
  } catch {
    // Não registrar dados do destinatário nem retornar detalhes do SMTP ao navegador.
  }
  return { status: 'falha', mensagem: cnd ? 'O servidor não confirmou o envio da certidão.' : 'Relatório salvo. O servidor de e-mail não confirmou o envio.' };
}
