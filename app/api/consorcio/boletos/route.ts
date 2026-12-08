import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { extrairTextoPdfServidor } from '../../../../lib/financas-pessoais-fatura';
import { sendBaileysLiveMessage } from '../../../../lib/baileys-manager';
import { carregarPainelConsorcio, ensureConsorcioTables } from '../../../../lib/consorcio-service';
import {
  extrairDadosBoletoConsorcio,
  identificarClienteDoBoleto,
  montarMensagemBoletoConsorcio,
  ownerIdWhatsAppConsorcio,
} from '../../../../lib/consorcio-utils';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureConsorcioTables();
    const donoId = auth.session.userId;
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'analisar_lote') {
      const arquivos = Array.isArray(body?.arquivos) ? body.arquivos.slice(0, 40) : [];
      if (arquivos.length === 0) {
        return NextResponse.json({ error: 'Envie ao menos um boleto em PDF.' }, { status: 400 });
      }

      const painel = await carregarPainelConsorcio(donoId);
      const resultados = [];

      for (const arq of arquivos) {
        const arquivoNome = String(arq?.arquivoNome || 'boleto.pdf').trim();
        const dataUrl = String(arq?.dataUrl || '').trim();
        const textoPdf = dataUrl ? await extrairTextoPdfServidor(dataUrl) : String(arq?.textoExtraido || '');
        const extraido = extrairDadosBoletoConsorcio(textoPdf, arquivoNome);
        const match = identificarClienteDoBoleto(extraido, painel.clientes, painel.cotas, arquivoNome);

        const mensagemSugerida = montarMensagemBoletoConsorcio({
          template: painel.config.mensagemPadraoBoleto,
          clienteNome: match.clienteNome || extraido.pagador || 'cliente',
          valor: extraido.valor,
          vencimento: extraido.vencimento,
          grupo: match.grupo || extraido.grupo,
          cota: match.cota || extraido.cota,
          apelido: match.cotaApelido || '',
          linhaDigitavel: extraido.linhaDigitavel,
          pixCopiaCola: extraido.pixCopiaCola,
        });

        resultados.push({
          tempId: crypto.randomUUID(),
          arquivoNome,
          pagadorExtraido: extraido.pagador,
          cpfCnpjExtraido: extraido.cpfCnpj,
          valor: extraido.valor,
          vencimento: extraido.vencimento,
          linhaDigitavel: extraido.linhaDigitavel,
          pixCopiaCola: extraido.pixCopiaCola,
          clienteId: match.clienteId,
          clienteNome: match.clienteNome,
          cotaId: match.cotaId,
          cotaApelido: match.cotaApelido || '',
          grupo: match.grupo,
          cota: match.cota,
          destinoJid: match.destinoJid,
          destinoNome: match.destinoNome,
          confianca: match.confianca,
          motivoMatch: match.motivoMatch,
          mensagemSugerida,
        });
      }

      return NextResponse.json({ ok: true, itens: resultados });
    }

    if (acao === 'disparar_lote') {
      const itens = Array.isArray(body?.itens) ? body.itens.slice(0, 40) : [];
      if (itens.length === 0) {
        return NextResponse.json({ error: 'Nenhum boleto selecionado para envio.' }, { status: 400 });
      }

      const painel = await carregarPainelConsorcio(donoId);
      const relatorio: Array<{ arquivoNome: string; clienteNome: string; destinoNome: string; ok: boolean; erro?: string }> = [];

      // Agrupamento inteligente: quando um mesmo destino (grupo) recebe 2+ boletos no lote,
      // envia primeiro 1 resumo consolidado do mês e depois cada PDF com legenda objetiva.
      const contagemPorDestino = new Map<string, any[]>();
      for (const it of itens) {
        const dest = String(it?.destinoJid || '').trim();
        if (!dest) continue;
        const arr = contagemPorDestino.get(dest) || [];
        arr.push(it);
        contagemPorDestino.set(dest, arr);
      }

      const fmtBRL = (v: number) =>
        new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

      const waOwnerId = ownerIdWhatsAppConsorcio(donoId);
      const resumoEnviadoDestino = new Set<string>();
      for (const [dest, listaDest] of contagemPorDestino.entries()) {
        if (listaDest.length < 2) continue;
        const primeiro = listaDest[0];
        const nomeCli = String(primeiro?.clienteNome || primeiro?.pagadorExtraido || 'cliente').trim();
        const totalValor = listaDest.reduce((s, x) => s + Number(x?.valor || 0), 0);
        const linhas = listaDest.map((x, idx) => {
          const g = String(x?.grupo || '').trim();
          const c = String(x?.cota || '').trim();
          const ap = String(x?.cotaApelido || '').trim();
          const v = Number(x?.valor || 0);
          const vencRaw = String(x?.vencimento || '').trim();
          const vencBr = /^\d{4}-\d{2}-\d{2}$/.test(vencRaw)
            ? vencRaw.split('-').reverse().join('/')
            : vencRaw;
          return `${idx + 1}. *${g && c ? `Grupo ${g} · Cota ${c}` : x?.arquivoNome || 'Cota'}${ap ? ` (${ap})` : ''}*${v > 0 ? ` — ${fmtBRL(v)}` : ''}${vencBr ? ` · venc. ${vencBr}` : ''}`;
        });
        const msgResumo =
          `Olá, ${nomeCli}! Seguem os *${listaDest.length} boletos* das suas cotas neste mês` +
          (totalValor > 0 ? ` (Total: *${fmtBRL(totalValor)}*)` : '') +
          `:\n\n${linhas.join('\n')}\n\nOs PDFs e códigos de pagamento seguem logo abaixo.`;

        const envRes = await sendBaileysLiveMessage(dest, msgResumo, undefined, waOwnerId).catch(() => null);
        if (envRes?.sent || envRes?.queued) {
          resumoEnviadoDestino.add(dest);
          await new Promise((resolve) => setTimeout(resolve, 450));
        }
      }

      for (let i = 0; i < itens.length; i++) {
        const it = itens[i];
        const idBoleto = crypto.randomUUID();
        const arquivoNome = String(it?.arquivoNome || 'boleto.pdf').trim();
        const dataUrl = String(it?.dataUrl || '').trim();
        const clienteId = String(it?.clienteId || '').trim();
        const clienteNome = String(it?.clienteNome || '').trim();
        const cotaId = String(it?.cotaId || '').trim();
        const cotaApelido = String(it?.cotaApelido || '').trim();
        const grupo = String(it?.grupo || '').trim();
        const cota = String(it?.cota || '').trim();
        const pagadorExtraido = String(it?.pagadorExtraido || '').trim();
        const cpfCnpjExtraido = String(it?.cpfCnpjExtraido || '').trim();
        const valor = Number(it?.valor || 0);
        const vencimento = String(it?.vencimento || '').trim();
        const linhaDigitavel = String(it?.linhaDigitavel || '').trim();
        const pixCopiaCola = String(it?.pixCopiaCola || '').trim();
        const destinoJid = String(it?.destinoJid || '').trim();
        const destinoNome = String(it?.destinoNome || destinoJid).trim();

        const vencFmt =
          vencimento && /^\d{4}-\d{2}-\d{2}$/.test(vencimento)
            ? vencimento.split('-').reverse().join('/')
            : vencimento;

        const mensagem =
          String(it?.mensagem || '').trim() ||
          (resumoEnviadoDestino.has(destinoJid)
            ? (
                `*${grupo && cota ? `Grupo ${grupo} · Cota ${cota}` : arquivoNome}${cotaApelido ? ` — ${cotaApelido}` : ''}*\n` +
                (valor > 0 ? `Valor: ${fmtBRL(valor)}\n` : '') +
                (vencFmt ? `Vencimento: ${vencFmt}\n` : '') +
                (linhaDigitavel ? `\nLinha digitável:\n${linhaDigitavel}` : '') +
                (pixCopiaCola ? `\n\nPix Copia e Cola:\n${pixCopiaCola}` : '')
              ).trim()
            : montarMensagemBoletoConsorcio({
                template: painel.config.mensagemPadraoBoleto,
                clienteNome: clienteNome || pagadorExtraido || 'cliente',
                valor,
                vencimento,
                grupo,
                cota,
                apelido: cotaApelido,
                linhaDigitavel,
                pixCopiaCola,
              }));

        let statusEnvio: 'enviado' | 'erro' = 'erro';
        let erroEnvio = '';

        if (!destinoJid) {
          erroEnvio = 'Cliente sem grupo/WhatsApp de destino selecionado.';
        } else {
          try {
            const envio = await sendBaileysLiveMessage(
              destinoJid,
              mensagem,
              dataUrl
                ? {
                    mediaType: 'document',
                    mediaUrl: dataUrl,
                    fileName: arquivoNome,
                    mimeType: 'application/pdf',
                  }
                : undefined,
              waOwnerId
            );
            if (envio?.sent || envio?.queued) {
              statusEnvio = 'enviado';
            } else {
              erroEnvio = envio?.error || 'Falha ao enviar no WhatsApp conectado.';
            }
          } catch (err: any) {
            erroEnvio = err?.message || 'Erro de conexão com WhatsApp.';
          }
        }

        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_boletos
            (id, dono_user_id, cliente_id, cliente_nome, cota_id, grupo, cota, arquivo_nome, pagador_extraido, cpf_cnpj_extraido, valor, vencimento, linha_digitavel, pix_copia_cola, destino_jid, destino_nome, status_envio, erro_envio, enviado_em, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NOW())`,
          idBoleto,
          donoId,
          clienteId,
          clienteNome,
          cotaId,
          grupo,
          cota,
          arquivoNome,
          pagadorExtraido,
          cpfCnpjExtraido,
          valor,
          vencimento,
          linhaDigitavel,
          pixCopiaCola,
          destinoJid,
          destinoNome,
          statusEnvio,
          erroEnvio,
          statusEnvio === 'enviado' ? new Date() : null
        );

        relatorio.push({
          arquivoNome,
          clienteNome: clienteNome || pagadorExtraido || 'Sem cliente',
          destinoNome,
          ok: statusEnvio === 'enviado',
          erro: erroEnvio || undefined,
        });

        // Pequena pausa anti-flood entre disparos no lote
        if (i < itens.length - 1 && statusEnvio === 'enviado') {
          await new Promise((resolve) => setTimeout(resolve, 650));
        }
      }

      const enviados = relatorio.filter((r) => r.ok).length;
      const falhas = relatorio.length - enviados;
      return NextResponse.json({ ok: true, enviados, falhas, relatorio });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/consorcio/boletos:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao processar boletos de consórcio.' }, { status: 500 });
  }
}
