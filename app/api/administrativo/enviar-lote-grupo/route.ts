import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import db from '../../../../lib/prisma';
import { getEmailDbPool } from '../../../../lib/email-db';
import { requireAuth } from '../../../../lib/api-auth';
import { encontrarSessaoAdminPorNumero } from '../../../../lib/nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from '../../../../lib/baileys-manager';
import { resolveWhatsAppOwnerId } from '../../../../lib/whatsapp-owner';
import logoNfse from '../../../../lib/nfse/dados/logo-nfse.json';
import { gerarDanfsePdf, lerDadosDanfse, marcaDaguaDaNota, urlConsultaPublica } from '../../../../lib/nfse/danfse';
import { ensureEnviosMensaisTable } from '../grupos-acompanhamento/route';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface ArquivoLoteInput {
  nome: string;
  tipo?: 'nota' | 'boleto' | 'outro';
  mimeType?: string;
  base64: string;
  legenda?: string;
}

const MAX_ARQUIVOS_POR_CHAMADA = 20;
const MAX_BYTES_ARQUIVO = 12 * 1024 * 1024; // 12 MB

function inferirMimeType(nome: string, informado?: string): string {
  const clean = (informado || '').trim().toLowerCase();
  if (clean && clean !== 'application/octet-stream') return clean;
  const lower = nome.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.xml')) return 'application/xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/pdf';
}

function sanitizarNomeArquivo(nome: string): string {
  const base = (nome || 'documento.pdf').trim().replace(/[\\/:*?"<>|\r\n]+/g, '_');
  return base.slice(0, 180) || 'documento.pdf';
}

function montarLegendaPadrao(nome: string, tipo?: 'nota' | 'boleto' | 'outro'): string {
  if (tipo === 'nota') return `📄 Nota Fiscal: ${nome}`;
  if (tipo === 'boleto') return `🧾 Boleto: ${nome}`;
  return `📎 ${nome}`;
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role === 'cliente') {
      return NextResponse.json(
        { error: 'Acesso restrito a consultores e administradores.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const groupJid = String(body?.groupJid || '').trim();
    const mensagemCapa = typeof body?.mensagemCapa === 'string' ? body.mensagemCapa.trim() : '';
    const arquivos: ArquivoLoteInput[] = Array.isArray(body?.arquivos) ? body.arquivos : [];
    const nfseIds: string[] = Array.isArray(body?.nfseIds)
      ? body.nfseIds.map((x: any) => String(x || '').trim()).filter(Boolean)
      : [];
    const empresaId = typeof body?.empresaId === 'string' ? body.empresaId.trim() : '';
    const competencia =
      typeof body?.competencia === 'string' && /^\d{4}-\d{2}$/.test(body.competencia.trim())
        ? body.competencia.trim()
        : '';
    const registrarEnvioMensal = Boolean(body?.registrarEnvioMensal);

    if (!groupJid || !groupJid.endsWith('@g.us')) {
      return NextResponse.json(
        { error: 'Selecione um grupo de WhatsApp válido (@g.us).' },
        { status: 400 }
      );
    }

    if (arquivos.length === 0 && nfseIds.length === 0 && !mensagemCapa) {
      return NextResponse.json(
        { error: 'Adicione ao menos um arquivo (nota ou boleto), uma NFS-e do sistema ou uma mensagem de capa.' },
        { status: 400 }
      );
    }

    if (arquivos.length > MAX_ARQUIVOS_POR_CHAMADA) {
      return NextResponse.json(
        { error: `Envie no máximo ${MAX_ARQUIVOS_POR_CHAMADA} arquivos por requisição.` },
        { status: 400 }
      );
    }

    const ownerIdPreferencial = resolveWhatsAppOwnerId(request);
    const ownerId =
      (await encontrarSessaoAdminPorNumero('46999800010', ownerIdPreferencial)) ||
      ownerIdPreferencial ||
      'default';

    let capaEnviada = false;
    let capaErro: string | undefined;

    if (mensagemCapa) {
      const resCapa = await sendBaileysLiveMessage(
        groupJid,
        mensagemCapa,
        { mediaType: 'text' },
        ownerId
      );
      capaEnviada = Boolean(resCapa?.sent || resCapa?.queued);
      if (!capaEnviada) {
        capaErro = resCapa?.error || 'Falha ao enviar mensagem de capa.';
      }
      if (arquivos.length > 0 || nfseIds.length > 0) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    const resultados: Array<{
      nome: string;
      ok: boolean;
      queued?: boolean;
      error?: string;
    }> = [];

    let qtdNotasEnviadas = 0;
    let qtdBoletosEnviados = 0;

    // 1. Envia NFS-e já emitidas no sistema (gerando o PDF DANFSe oficial automaticamente)
    if (nfseIds.length > 0) {
      const notasDb = await db.nfsE.findMany({
        where: { id: { in: nfseIds } },
        include: { documento: true },
      });
      const logoPng = Buffer.from(logoNfse.png, 'base64');

      for (let i = 0; i < notasDb.length; i++) {
        const nota = notasDb[i];
        const safeTomador = (nota.tomadorRazaoSocial || 'cliente')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 32);
        const fileName = `NFSe_${nota.numero || 'emitida'}_${safeTomador || 'cliente'}.pdf`;

        if (!nota.documento?.nfseXml) {
          resultados.push({ nome: fileName, ok: false, error: 'XML da NFS-e não encontrado para gerar PDF.' });
          continue;
        }

        try {
          const dados = lerDadosDanfse(nota.documento.nfseXml);
          const qrText = dados.chave && dados.chave !== '-' ? urlConsultaPublica(dados.chave) : '';
          const qrPng = qrText
            ? await QRCode.toBuffer(qrText, { errorCorrectionLevel: 'M', margin: 0, width: 140 }).catch(() => Buffer.alloc(0))
            : Buffer.alloc(0);
          const pdfBytes = gerarDanfsePdf(dados, {
            logoPng,
            qrPng,
            marcaDagua: marcaDaguaDaNota('emitida', null),
          });
          const pdfBase64 = Buffer.from(pdfBytes).toString('base64');
          const valorFmt = Number(nota.valorLiquido || 0).toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL',
          });
          const legenda = `📄 *NFS-e nº ${nota.numero}* · ${nota.tomadorRazaoSocial} · ${valorFmt}`;

          const res = await sendBaileysLiveMessage(
            groupJid,
            legenda,
            {
              mediaType: 'document',
              mediaUrl: `data:application/pdf;base64,${pdfBase64}`,
              fileName,
              mimeType: 'application/pdf',
            },
            ownerId
          );
          const okEnvio = Boolean(res?.sent || res?.queued);
          if (okEnvio) qtdNotasEnviadas++;
          resultados.push({
            nome: fileName,
            ok: okEnvio,
            queued: Boolean(res?.queued),
            error: okEnvio ? undefined : res?.error || 'Falha ao enviar DANFSe.',
          });
        } catch (err) {
          resultados.push({
            nome: fileName,
            ok: false,
            error: (err as Error).message || 'Erro ao gerar/enviar DANFSe.',
          });
        }

        if (i < notasDb.length - 1 || arquivos.length > 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }

    // 2. Envia arquivos subidos manualmente (boletos, notas extras, XMLs, imagens)

    for (let i = 0; i < arquivos.length; i++) {
      const arq = arquivos[i];
      const safeName = sanitizarNomeArquivo(arq?.nome || `arquivo-${i + 1}.pdf`);
      const rawB64 = String(arq?.base64 || '').trim();
      const cleanB64 = rawB64.includes('base64,') ? rawB64.split('base64,')[1] : rawB64;

      if (!cleanB64) {
        resultados.push({ nome: safeName, ok: false, error: 'Arquivo vazio ou inválido.' });
        continue;
      }

      const estimatedBytes = Math.floor((cleanB64.length * 3) / 4);
      if (estimatedBytes > MAX_BYTES_ARQUIVO) {
        resultados.push({
          nome: safeName,
          ok: false,
          error: 'Arquivo excede o limite de 12 MB.',
        });
        continue;
      }

      const mimeType = inferirMimeType(safeName, arq?.mimeType);
      const mediaType: 'image' | 'document' = mimeType.startsWith('image/') ? 'image' : 'document';
      const mediaUrl = `data:${mimeType};base64,${cleanB64}`;
      const legenda =
        typeof arq?.legenda === 'string' && arq.legenda.trim()
          ? arq.legenda.trim()
          : montarLegendaPadrao(safeName, arq?.tipo);

      try {
        const res = await sendBaileysLiveMessage(
          groupJid,
          legenda,
          {
            mediaType,
            mediaUrl,
            fileName: safeName,
            mimeType,
          },
          ownerId
        );

        const okEnvio = Boolean(res?.sent || res?.queued);
        if (okEnvio) {
          if (arq?.tipo === 'nota') qtdNotasEnviadas++;
          else if (arq?.tipo === 'boleto') qtdBoletosEnviados++;
        }
        resultados.push({
          nome: safeName,
          ok: okEnvio,
          queued: Boolean(res?.queued),
          error: okEnvio ? undefined : res?.error || 'Falha ao enviar arquivo.',
        });
      } catch (err) {
        resultados.push({
          nome: safeName,
          ok: false,
          error: (err as Error).message || 'Erro inesperado ao enviar arquivo.',
        });
      }

      if (i < arquivos.length - 1) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    const enviados = resultados.filter((r) => r.ok).length;
    const falhas = resultados.length - enviados;

    // Registra/atualiza o controle mensal de envio de Nota/Boleto para o Radar de Grupos
    if (registrarEnvioMensal && empresaId && competencia && (enviados > 0 || capaEnviada)) {
      const pool = getEmailDbPool();
      if (pool) {
        await ensureEnviosMensaisTable();
        const regId = `env_${empresaId}_${competencia}`;
        await pool
          .query(
            `INSERT INTO empresa_grupo_envios_mensais
               (id, empresa_id, group_jid, competencia, qtd_notas, qtd_boletos, enviado_por, enviado_em)
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
             ON CONFLICT (empresa_id, competencia) DO UPDATE SET
               group_jid = EXCLUDED.group_jid,
               qtd_notas = empresa_grupo_envios_mensais.qtd_notas + EXCLUDED.qtd_notas,
               qtd_boletos = empresa_grupo_envios_mensais.qtd_boletos + EXCLUDED.qtd_boletos,
               enviado_por = EXCLUDED.enviado_por,
               enviado_em = NOW()`,
            [
              regId,
              empresaId,
              groupJid,
              competencia,
              qtdNotasEnviadas,
              qtdBoletosEnviados,
              auth.session.email || auth.session.userId,
            ]
          )
          .catch(() => {});
      }
    }

    return NextResponse.json({
      ok: falhas === 0 && (!mensagemCapa || capaEnviada),
      capaEnviada,
      capaErro,
      enviados,
      falhas,
      resultados,
    });
  } catch (err) {
    console.error('[admin/enviar-lote-grupo] Erro:', err);
    return NextResponse.json(
      { error: (err as Error).message || 'Erro ao enviar lote para o grupo.' },
      { status: 500 }
    );
  }
}
