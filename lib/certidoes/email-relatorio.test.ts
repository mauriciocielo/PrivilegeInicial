import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enviarRelatorioFiscal } from './email-relatorio';

const sendMail = vi.hoisted(() => vi.fn());
const createTransport = vi.hoisted(() => vi.fn(() => ({ sendMail })));
vi.mock('nodemailer', () => ({ default: { createTransport } }));
const dados = {
  destinatario: 'fiscal@example.org', empresaNome: 'Empresa Teste', cnpj: '00000000000000',
  pdfBase64: Buffer.from('%PDF-1.7\nTeste').toString('base64'),
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('SMTP_HOST', 'smtp.example.org');
  vi.stubEnv('SMTP_PORT', '465');
  vi.stubEnv('SMTP_USER', 'usuario@example.org');
  vi.stubEnv('SMTP_PASS', 'teste');
  vi.stubEnv('SMTP_FROM', 'origem@example.org');
  sendMail.mockResolvedValue({ accepted: [dados.destinatario] });
});
afterEach(() => { vi.unstubAllEnvs(); });

it('usa o SMTP do sistema e entrega o PDF original somente ao destinatário cadastrado', async () => {
  expect((await enviarRelatorioFiscal(dados)).status).toBe('enviado');
  expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
    host: 'smtp.example.org', port: 465, secure: true, auth: { user: 'usuario@example.org', pass: 'teste' },
  }));
  const carta = sendMail.mock.calls[0][0];
  expect(carta.from).toBe('origem@example.org');
  expect(carta.to.address).toBe(dados.destinatario);
  expect(carta.cc).toBeUndefined();
  expect(carta.bcc).toBeUndefined();
  expect(carta.attachments[0].content.toString('base64')).toBe(dados.pdfBase64);
});

it.each(['', 'invalido', 'a@example.org,b@example.org', 'a@example.org\r\nBcc: b@example.org'])('bloqueia destino ausente ou ambíguo %s', async destinatario => {
  expect((await enviarRelatorioFiscal({ ...dados, destinatario })).status).toBe('sem_email');
  expect(createTransport).not.toHaveBeenCalled();
});

it('não envia sem PDF ou sem credenciais', async () => {
  expect((await enviarRelatorioFiscal({ ...dados, pdfBase64: 'QQ==' })).status).toBe('sem_pdf');
  vi.stubEnv('SMTP_PASS', '');
  expect((await enviarRelatorioFiscal(dados)).status).toBe('sem_smtp');
  expect(sendMail).not.toHaveBeenCalled();
});

it('não repete uma tentativa com resposta incerta', async () => {
  sendMail.mockRejectedValueOnce(new Error('timeout'));
  expect((await enviarRelatorioFiscal(dados)).status).toBe('falha');
  expect(sendMail).toHaveBeenCalledTimes(1);
});
