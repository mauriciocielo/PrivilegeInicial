import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { extrairTextoPdfServidor } from '../../../../lib/financas-pessoais-fatura';
import { generateText, stripJsonFences } from '../../../../lib/ai-provider';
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

    await ensureConsorcioTables();
    const donoId = auth.session.userId;
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();

    if (acao === 'lembrar_vencimento') {
      const resultado = await lembrarBoletoManual(donoId, String(body.id || ''), String(body.jid || ''), String(body.vencimento || ''), body.valor);
      return NextResponse.json(resultado, { status: resultado.ok ? 200 : 409 });
    }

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
        let match = identificarClienteDoBoleto(extraido, painel.clientes, painel.cotas, arquivoNome, textoPdf);

        // Fallback inteligente por IA: quando o layout do banco/administradora foge dos padrões determinísticos
        if (match.confianca === 'nenhuma' && textoPdf.trim().length >= 20 && painel.clientes.length > 0) {
          try {
            const listaClientes = painel.clientes
              .slice(0, 120)
              .map((c) => `${c.id} | ${c.nome}${c.cpfCnpj ? ` | ${c.cpfCnpj}` : ''}`)
              .join('\n');
            const iaResp = await generateText({
              preferred: 'groq',
              system:
                'Você identifica a qual cliente cadastrado pertence um boleto de consórcio. Responda APENAS JSON válido: {"clienteId": string|null, "pagador": string, "cpfCnpj": string, "grupo": string, "cota": string}. Se não tiver certeza razoável, use clienteId: null.',
              prompt: `ARQUIVO: ${arquivoNome}\n\nTEXTO DO BOLETO:\n${textoPdf.slice(0, 2600)}\n\nCLIENTES CADASTRADOS (id | nome | cpf/cnpj):\n${listaClientes}`,
              maxTokens: 220,
              temperature: 0.1,
              timeoutMs: 12000,
            });
            if (iaResp.text) {
              const parsed = JSON.parse(stripJsonFences(iaResp.text));
              if (parsed?.pagador && !extraido.pagador) extraido.pagador = String(parsed.pagador).trim();
              if (parsed?.cpfCnpj && !extraido.cpfCnpj) extraido.cpfCnpj = String(parsed.cpfCnpj).replace(/\D/g, '');
              if (parsed?.grupo && !extraido.grupo) extraido.grupo = String(parsed.grupo).trim();
              if (parsed?.cota && !extraido.cota) extraido.cota = String(parsed.cota).trim();

              const cliIa = parsed?.clienteId
                ? painel.clientes.find((c) => c.id === String(parsed.clienteId))
                : null;
              if (cliIa) {
                const cotaIa =
                  painel.cotas.find(
                    (ct) =>
                      ct.clienteId === cliIa.id &&
                      extraido.grupo &&
                      extraido.cota &&
                      ct.grupo.replace(/^0+/, '') === extraido.grupo.replace(/^0+/, '') &&
                      ct.cota.replace(/^0+/, '') === extraido.cota.replace(/^0+/, '')
                  ) || painel.cotas.find((ct) => ct.clienteId === cliIa.id && ct.status !== 'cancelada');
                match = {
                  clienteId: cliIa.id,
                  clienteNome: cliIa.nome,
                  cotaId: cotaIa?.id || '',
                  cotaApelido: cotaIa?.apelido || '',
                  grupo: extraido.grupo || cotaIa?.grupo || '',
                  cota: extraido.cota || cotaIa?.cota || '',
                  destinoJid: cotaIa?.whatsappGrupoJid || cliIa.whatsappGrupoJid || '',
                  destinoNome: cotaIa?.whatsappGrupoJid
                    ? cotaIa.whatsappGrupoNome || cotaIa.whatsappGrupoJid
                    : cliIa.whatsappGrupoNome || '',
                  confianca: 'media',
                  motivoMatch: `Identificado por IA (${cliIa.nome}) — confirmar`,
                };
              } else {
                match = identificarClienteDoBoleto(extraido, painel.clientes, painel.cotas, arquivoNome, textoPdf);
              }
            }
          } catch {
            // fallback silencioso
          }
        }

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
