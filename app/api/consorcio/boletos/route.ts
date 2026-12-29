import { autorizarPainelConsorcio } from '../../../../lib/consorcio-envio-manual';
import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { guardarPdf, listarConferencia, prepararConferencia, recuperarPdfs, retirarConferencia } from '../../../../lib/consorcio-conferencia';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { extrairTextoPdfServidor } from '../../../../lib/financas-pessoais-fatura';
import { lembrarBoletoManual, carregarPainelConsorcio, ensureConsorcioTables } from '../../../../lib/consorcio-service';
import {
  extrairDadosBoletoConsorcio,
  identificarClienteDoBoleto,
  montarMensagemBoletoConsorcio,
} from '../../../../lib/consorcio-utils';
import {
  LIMITE_BOLETOS_POR_LOTE,
  andamentoLotesConsorcio,
  cancelarLoteConsorcio,
  enfileirarBoletosConsorcio,
} from '../../../../lib/consorcio-disparo-lote';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    if (!autorizarPainelConsorcio(request, auth.session)) return NextResponse.json({ success: false, error: 'Use a tela de Consórcios com a conta do consultor.' }, { status: 403 });
    await ensureConsorcioTables();
    const donoId = (auth.session.titularConsorcio ?? auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'lembrar_vencimento') {
      const resultado = await lembrarBoletoManual(donoId, String(body.id || ''), String(body.jid || ''), String(body.vencimento || ''), body.valor);
      return NextResponse.json(resultado, { status: resultado.ok ? 200 : 409 });
    }

    if (acao === 'listar_conferencia' || acao === 'retirar_conferencia') {
      await prepararConferencia();
      if (acao === 'retirar_conferencia' && Array.isArray(body.codigos)) {
        await retirarConferencia(donoId, body.codigos.map(String));
      }
      return NextResponse.json({ ok: true, codigos: await listarConferencia(donoId) });
    }

    if (acao === 'analisar_lote' || acao === 'retomar_conferencia') {
      const retomando = acao === 'retomar_conferencia';
      const guardar = !retomando && body.guardar === true;
      if (retomando || guardar) await prepararConferencia();
      const arquivos = retomando
        ? await recuperarPdfs(donoId, Array.isArray(body.codigos) ? body.codigos.map(String) : [])
        : Array.isArray(body?.arquivos) ? body.arquivos.slice(0, 40) : [];
      if (arquivos.length === 0) {
        return NextResponse.json({ error: 'Envie ao menos um boleto em PDF.' }, { status: 400 });
      }

      const painel = await carregarPainelConsorcio(donoId);
      const resultados = [];

      for (const arq of arquivos) {
        const arquivoNome = String(arq?.arquivoNome || 'boleto.pdf').trim();
        const dataUrl = String(arq?.dataUrl || '').trim();
        const textoPdf = dataUrl ? await extrairTextoPdfServidor(dataUrl, { semVision: true }) : String(arq?.textoExtraido || '');
        const extraido = extrairDadosBoletoConsorcio(textoPdf, arquivoNome);
        const match = identificarClienteDoBoleto(extraido, painel.clientes, painel.cotas, arquivoNome, textoPdf);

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

        const codigo = retomando ? arq.codigo : guardar ? await guardarPdf(donoId, arquivoNome, dataUrl) : undefined;
        resultados.push({
          tempId: codigo || crypto.randomUUID(),
          ...(retomando ? { dataUrl } : {}),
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
      // Lotes grandes (até 700): o painel manda em partes de até 20 PDFs com o mesmo loteId.
      // Aqui só entra na fila; o servidor envia aos poucos, no ritmo anti-banimento.
      const itens = Array.isArray(body?.itens) ? body.itens.slice(0, 50) : [];
      if (itens.length === 0) {
        return NextResponse.json({ error: 'Nenhum boleto selecionado para envio.' }, { status: 400 });
      }
      const loteIdInformado = String(body?.loteId || '').trim();
      if (loteIdInformado) {
        const jaNoLote = await db
          .$queryRawUnsafe<any[]>(`SELECT COUNT(*)::int AS n FROM consorcio_boletos WHERE dono_user_id = $1 AND lote_id = $2`, donoId, loteIdInformado)
          .catch(() => [{ n: 0 }]);
        if (Number(jaNoLote?.[0]?.n || 0) + itens.length > LIMITE_BOLETOS_POR_LOTE) {
          return NextResponse.json({ error: `Cada lote aceita até ${LIMITE_BOLETOS_POR_LOTE} boletos.` }, { status: 400 });
        }
      }
      const r = await enfileirarBoletosConsorcio(donoId, itens, loteIdInformado);
      const falhas = r.relatorio.filter((x) => !x.naFila).length;
      return NextResponse.json({ ok: true, loteId: r.loteId, enviados: 0, naFila: r.naFila, falhas, relatorio: r.relatorio });
    }

    if (acao === 'andamento_lotes') {
      return NextResponse.json({ ok: true, ...(await andamentoLotesConsorcio(donoId)) });
    }

    if (acao === 'cancelar_lote') {
      const loteId = String(body?.loteId || '').trim();
      if (!loteId) return NextResponse.json({ error: 'Informe o lote.' }, { status: 400 });
      const cancelados = await cancelarLoteConsorcio(donoId, loteId);
      return NextResponse.json({ ok: true, cancelados });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/consorcio/boletos:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao processar boletos de consórcio.' }, { status: 500 });
  }
}
