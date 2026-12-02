import QRCode from 'qrcode';
import logoNfse from '../../../../../lib/nfse/dados/logo-nfse.json';
import db from '../../../../../lib/prisma';
import { requireAuth } from '../../../../../lib/api-auth';
import { captureError } from '../../../../../lib/sentry-helper';
import { acessoEmissaoNegado } from '../../../../../lib/nfse/servidor';
import { gerarDanfsePdf, lerDadosDanfse, marcaDaguaDaNota, urlConsultaPublica } from '../../../../../lib/nfse/danfse';

/** DANFSe em PDF, gerado do XML autorizado. Com ?baixar=1, força o download. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const { id } = await params;

    const nota = await db.nfsE.findUnique({
      where: { id },
      select: { empresaId: true, status: true, chaveAcesso: true, documento: { select: { nfseXml: true, eventoXml: true } } },
    });
    // A resposta abre dentro da tela (iframe) ou numa aba: mensagem legível, não JSON.
    if (!nota?.documento) return paginaAviso('O XML desta nota não está no sistema, por isso o PDF não pode ser gerado aqui. Use “Buscar no ADN” para trazer o arquivo oficial do portal nacional.', 404);
    const negado = await acessoEmissaoNegado(auth.session, nota.empresaId);
    if (negado) return negado;

    const dados = lerDadosDanfse(nota.documento.nfseXml);
    // A logo vai no código: a função na Netlify não enxerga a pasta public.
    const logoPng = Buffer.from(logoNfse.png, 'base64');
    const qrPng = await QRCode.toBuffer(urlConsultaPublica(dados.chave), { errorCorrectionLevel: 'M', margin: 0, width: 300 });
    const pdf = gerarDanfsePdf(dados, { logoPng, qrPng, marcaDagua: marcaDaguaDaNota(nota.status, nota.documento.eventoXml) });

    const baixar = new URL(request.url).searchParams.get('baixar') === '1';
    return new Response(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${baixar ? 'attachment' : 'inline'}; filename="DANFSe-${nota.chaveAcesso || id}.pdf"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('Erro em GET nfse/danfse:', error);
    captureError(error);
    return paginaAviso('Não foi possível gerar o PDF desta nota agora. Tente novamente em instantes.', 500);
  }
}

function paginaAviso(mensagem: string, status: number) {
  const texto = mensagem.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DANFSe</title></head>`
    + `<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f5f5f4;font-family:Inter,system-ui,sans-serif">`
    + `<div style="max-width:440px;margin:24px;padding:28px;background:#fff;border:1px solid #e5e5e5;border-radius:14px;text-align:center;color:#262626;font-size:15px;line-height:1.5">`
    + `<div style="font-weight:700;font-size:17px;color:#600000;margin-bottom:8px">PDF indisponível</div>${texto}</div></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' } });
}
