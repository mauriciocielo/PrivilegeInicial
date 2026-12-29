import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  ensureFinancasPessoaisTables,
  obterSituacaoParametrizacaoPf,
  perguntarProximaCategoriaContaFixa,
} from '../../../../lib/financas-pessoais';
import {
  listarDadosIniciaisFaltantesPf,
  montarPedidoDadosFaltantesPf,
} from '../../../../lib/financas-pessoais-parametrizacao';
import { ensureFinancasWealthTables } from '../../../../lib/financas-pessoais-wealth';
import { ensureFinancasAssessorTables } from '../../../../lib/financas-pessoais-assessor';
import {
  ensureFinancasPremiumTables,
  materializarRecorrenciasDoMes,
} from '../../../../lib/financas-pessoais-premium';
import { criarCobrancaPixSicoob, ensureFinancasPixTable } from '../../../../lib/sicoob-pix';
import {
  PLANOS_PF,
  ensureFinancasAssinaturasTable,
  enviarBoasVindasPfWhatsApp,
  normalizarTelefoneBr,
  precosAssinaturaPf,
} from '../../../../lib/financas-pessoais-assinaturas';
import { encontrarSessaoAdminPorNumero } from '../../../../lib/nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from '../../../../lib/baileys-manager';
import {
  DAS_MEI_2026,
  avisarPedidosContadorAtrasados,
  ensurePremiumPlusTables,
  gerarAudioDoLeo,
  montarLembreteDasMei,
  montarRoteiroAudioMatinal,
  temVozDoLeoConfigurada,
} from '../../../../lib/financas-pessoais-premium-plus';
import { ensureLimiteDiarioTable } from '../../../../lib/financas-pessoais-limite-moeda';
import {
  calcularInsightsDia,
  climaDeHoje,
  ensureLeoPremiumDiaTables,
  montarFechamentoMes,
  montarMensagemBomDia,
  noticiasDoDia,
  verificarAlertasPreco,
  verificarQualidadeLeo,
  dispararLembretesAgenda,
} from '../../../../lib/leo-premium-dia';
import { gerarGraficoMesPng } from '../../../../lib/leo-grafico';
import { montarPlanoDaSemana } from '../../../../lib/leo-plano-semana';
import { chavesDoParceiro } from '../../../../lib/leo-compartilhamento';
import { garantirColunaModulo, SO_ASSINATURA_LEO } from '../../../../lib/assinatura-modulo';
import { ensureVersiculoColumns, meditacaoDoDia, mensagemMeditacao, versiculoDoDia } from '../../../../lib/leo-versiculo';
import { VERSAO_TERMO_LEO, ensureAceitesLgpdTable, mensagemPedidoAceite } from '../../../../lib/leo-lgpd';

export const dynamic = 'force-dynamic';

async function executarLembretesDiariosPf(appUrl: string) {
  await Promise.all([
    ensureFinancasPessoaisTables(),
    ensureFinancasWealthTables(),
    ensureFinancasAssessorTables(),
    ensureFinancasAssinaturasTable(),
    ensureFinancasPixTable(),
  ]);
  await ensurePremiumPlusTables();

  const ownerId = await encontrarSessaoAdminPorNumero();
  if (!ownerId) {
    return {
      ok: false,
      error: 'Nenhuma sessão WhatsApp conectada no servidor para enviar lembretes.',
      boasVindasReenviadas: 0,
      lembretesEnviados: 0,
      lembretesAgendaEnviados: 0,
      alertasVencimentoEnviados: 0,
      resumosSemanaisEnviados: 0,
      ignoradosAtivos: 0,
    };
  }

  const agoraBrt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const hoje = agoraBrt.toISOString().slice(0, 10);
  const agoraIso = agoraBrt.toISOString().slice(0, 16);
  const diaDoMes = agoraBrt.getUTCDate();
  const ehDomingo = agoraBrt.getUTCDay() === 0;
  const seteDiasAtras = new Date(agoraBrt.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // 0. Disparar Lembretes Pessoais da Agenda que chegaram na hora
  let lembretesAgendaEnviados = 0;
  try {
    const pendentesAgenda = await db.$queryRawUnsafe<any[]>(
      `SELECT * FROM financas_pessoais_lembretes
       WHERE concluido = FALSE AND enviado = FALSE AND data_hora_iso <= $1 AND COALESCE(phone, '') <> ''
       ORDER BY data_hora_iso ASC LIMIT 80`,
      agoraIso
    );
    for (const lb of pendentesAgenda) {
      const pNorm = normalizarTelefoneBr(String(lb.phone || ''));
      if (!pNorm || pNorm.length < 10) continue;
      if (lb.compartilhar_com === 'privado') {
        const {termoAceitoPorTelefone} = await import('../../../../lib/leo-lgpd');
        if (!await termoAceitoPorTelefone(pNorm)) continue;
      }
      const textoLemb = `⏰ *Lembrete do seu Assessor Pessoal:*\n\n*${lb.titulo}*\n_(Agendado para ${String(lb.data_hora_iso).replace('T', ' às ')})_`;
      const resWa = await sendBaileysLiveMessage(
        pNorm,
        textoLemb,
        undefined,
        ownerId
      ).catch(() => null);

      if (resWa?.sent) {
        try {
          const { telefonesAgendaCompartilhada } = await import('../../../../lib/leo-compartilhamento');
          const extras = lb.compartilhar_com === 'privado' ? [] : await telefonesAgendaCompartilhada(pNorm, lb.compartilhar_com, lb.cliente_phone);
          for (const dest of extras) {
            const prefixo =
              dest.perfil === 'cliente'
                ? `📅 *Lembrete de compromisso / visita*`
                : `👥 *Agenda compartilhada (cônjuge)*`;
            await sendBaileysLiveMessage(dest.telefone, `${prefixo}\n${textoLemb}`, undefined, ownerId).catch(() => null);
          }
        } catch {
          // segue normal
        }
        lembretesAgendaEnviados++;
        if (lb.recorrencia === 'mensal' || lb.recorrencia === 'semanal' || lb.recorrencia === 'diaria') {
          const dt = new Date(`${String(lb.data_hora_iso).slice(0, 16)}:00Z`);
          if (lb.recorrencia === 'mensal') dt.setUTCMonth(dt.getUTCMonth() + 1);
          else if (lb.recorrencia === 'semanal') dt.setUTCDate(dt.getUTCDate() + 7);
          else dt.setUTCDate(dt.getUTCDate() + 1);
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_lembretes SET data_hora_iso = $1, enviado = FALSE, lembretes_enviados = NULL WHERE id = $2`,
            dt.toISOString().slice(0, 16),
            String(lb.id)
          );
        } else {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_lembretes SET enviado = TRUE WHERE id = $1`,
            String(lb.id)
          );
        }
      }
    }
  } catch (err) {
    console.warn('[CronPF] Erro ao disparar lembretes de agenda:', err);
  }

  // 0b. Disparar Lembretes de Consulta da Clínica (via WhatsApp próprio da clínica com fallback ao servidor)
  try {
    const { dispararLembretesClinica } = await import('../../../../lib/financas-pessoais-clinica');
    await dispararLembretesClinica();
  } catch (err) {
    console.warn('[CronPF] Erro ao disparar lembretes da clínica:', err);
  }

  await garantirColunaModulo();
  const assinantes = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM financas_pessoais_assinaturas
     WHERE status IN ('ativo', 'trial')
       AND valido_ate >= $1
       AND COALESCE(phone, '') <> ''
     ORDER BY created_at ASC`,
    hoje
  );

  let boasVindasReenviadas = 0;
  let lembretesEnviados = 0;
  let dadosFaltantesSolicitados = 0;
  let alertasVencimentoEnviados = 0;
  let resumosSemanaisEnviados = 0;
  let cobrancasPixEnviadas = 0;
  let avisosDasEnviados = 0;
  let ignoradosAtivos = 0;

  for (const a of assinantes) {
    const phoneNorm = normalizarTelefoneBr(String(a.phone || ''));
    if (!phoneNorm || phoneNorm.length < 10) continue;

    // 1. Garante que quem se cadastrou quando o WhatsApp estava offline receba as boas-vindas
    const ehClinica = String(a.modulo || 'pf') === 'clinica';
    if (!a.boas_vindas_enviadas_em) {
      const enviou = await enviarBoasVindasPfWhatsApp({
        nome: String(a.nome || 'Cliente'),
        email: String(a.email || ''),
        phone: phoneNorm,
        planoNome: PLANOS_PF[String(a.plano)]?.nome || String(a.plano || (ehClinica ? 'Privilege Clínicas' : 'Privilege Léo')),
        validoAte: String(a.valido_ate || ''),
        appUrl,
        loginGoogle: String(a.origem || '').startsWith('google'),
        modulo: ehClinica ? 'clinica' : 'pf',
      });
      if (enviou) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET boas_vindas_enviadas_em = NOW(), ultimo_lembrete_data = $1 WHERE id = $2`,
          hoje,
          String(a.id)
        );
        boasVindasReenviadas++;
      }
      continue;
    }

    // Clínica não é assinante do Léo: sem alertas de cartão/dívida, pedidos de dados ou cobrança do plano do Léo
    if (ehClinica) continue;

    // Evita mandar mais de 1 lembrete no mesmo dia
    if (String(a.ultimo_lembrete_data || '') === hoje) {
      ignoradosAtivos++;
      continue;
    }

    // Não cobra lembrete de quem acabou de se cadastrar há menos de 20 horas
    const createdMs = a.created_at ? new Date(a.created_at).getTime() : 0;
    if (createdMs && Date.now() - createdMs < 20 * 60 * 60 * 1000) {
      ignoradosAtivos++;
      continue;
    }

    // 2. Alertas Proativos (Cartões vencendo nos próximos 3 dias / Dívidas vencendo hoje ou amanhã)
    const ult8 = phoneNorm.slice(-8);
    const keys = [`phone:${ult8}`, `user:${String(a.user_id)}`];
    const primeiroNome = String(a.nome || 'Cliente').trim().split(/\s+/)[0] || 'Cliente';

    try {
      const [cartoes, dividas] = await Promise.all([
        db.$queryRawUnsafe<Array<{ nome: string; dia_vencimento: number }>>(
          `SELECT nome, dia_vencimento FROM financas_pessoais_cartoes WHERE owner_key = ANY($1::text[])`,
          keys
        ),
        db.$queryRawUnsafe<Array<{ credor: string; valor_parcela: number; dia_vencimento: number }>>(
          `SELECT credor, valor_parcela, dia_vencimento FROM financas_pessoais_dividas WHERE owner_key = ANY($1::text[])`,
          keys
        ),
      ]);
      const avisos: string[] = [];
      for (const c of cartoes) {
        const diff = Number(c.dia_vencimento || 15) - diaDoMes;
        if (diff >= 0 && diff <= 3) {
          avisos.push(`💳 Fatura do cartão *${c.nome}* vence ${diff === 0 ? 'HOJE' : `em ${diff} dia(s)`} (dia ${c.dia_vencimento})`);
        }
      }
      for (const d of dividas) {
        const diff = Number(d.dia_vencimento || 10) - diaDoMes;
        if (diff >= 0 && diff <= 2) {
          avisos.push(`🏦 Parcela *${d.credor}* (R$ ${Number(d.valor_parcela || 0).toFixed(2).replace('.', ',')}) vence ${diff === 0 ? 'HOJE' : `em ${diff} dia(s)`}`);
        }
      }
      if (avisos.length > 0) {
        await sendBaileysLiveMessage(
          phoneNorm,
          `🔔 *Alertas do seu Assessor Pessoal, ${primeiroNome}:*\n\n${avisos.join('\n')}`,
          undefined,
          ownerId
        ).catch(() => {});
        alertasVencimentoEnviados++;
      }
    } catch {
      // ignora
    }

    // 2.1 DAS do MEI: lembra 3 dias antes e na véspera do vencimento (dia 20) e oferece a emissão pela equipe
    if (
      (diaDoMes === DAS_MEI_2026.diaVencimento - 3 || diaDoMes === DAS_MEI_2026.diaVencimento - 1) &&
      /\bmei\b/i.test(String(a.emprego_cargo || '')) &&
      String(a.ultimo_aviso_das_data || '') !== hoje
    ) {
      const resDas = await sendBaileysLiveMessage(
        phoneNorm,
        montarLembreteDasMei(primeiroNome, DAS_MEI_2026.diaVencimento - diaDoMes),
        undefined,
        ownerId
      ).catch(() => null);
      if (resDas?.sent) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas SET ultimo_aviso_das_data = $1 WHERE id = $2`,
          hoje,
          String(a.id)
        );
        avisosDasEnviados++;
      }
    }

    // 2.5 Régua Automática de Renovação Pix Sicoob (Trial faltando <= 1 dia ou Mensal faltando <= 3 dias)
    const planoAtual = String(a.plano || '');
    if (planoAtual !== 'cortesia' && planoAtual !== 'conjuge_incluso') {
      const valMs = Date.parse(`${String(a.valido_ate || '')}T12:00:00Z`);
      const hojeMs = Date.parse(`${hoje}T12:00:00Z`);
      const diasRest = Number.isFinite(valMs) ? Math.ceil((valMs - hojeMs) / (24 * 60 * 60 * 1000)) : 99;
      const deveCobrar =
        (String(a.status) === 'trial' && diasRest >= 0 && diasRest <= 1) ||
        (String(a.status) === 'ativo' && diasRest >= 0 && diasRest <= 3);
      const ultCobStr = String(a.ultima_cobranca_pix_data || '');
      const ultCobMs = ultCobStr ? Date.parse(`${ultCobStr}T12:00:00Z`) : 0;
      const jaCobrouRecente = ultCobMs && hojeMs - ultCobMs < 3 * 24 * 60 * 60 * 1000;

      if (deveCobrar && !jaCobrouRecente) {
        try {
          // Mensalidade com o cupom do cliente, se o cupom dele vale no mensal
          const valorCob = precosAssinaturaPf(a).valorMensal;
          const cob = await criarCobrancaPixSicoob({
            valor: valorCob,
            descricao: `Renovacao Privilege Leo (${String(a.email || '')})`,
            pagadorNome: String(a.nome || 'Assinante PF'),
            expiracaoSegundos: 86400 * 3,
          });
          await db.$executeRawUnsafe(
            `INSERT INTO financas_pessoais_cobrancas_pix
              (txid, user_id, email, nome, phone, plano, valor, brcode, status, created_at)
             VALUES ($1, $2, $3, $4, $5, 'mensal', $6, $7, 'ATIVA', NOW())`,
            cob.txid,
            String(a.user_id),
            String(a.email || ''),
            String(a.nome || ''),
            phoneNorm,
            valorCob,
            cob.brcode
          );
          const tituloCob =
            String(a.status) === 'trial'
              ? `🎁 *Oi, ${primeiroNome}! Seu teste grátis de 7 dias termina ${diasRest === 0 ? 'hoje' : 'amanhã'}!*`
              : `💳 *Oi, ${primeiroNome}! Sua assinatura do Privilege Léo vence em ${diasRest === 0 ? 'hoje' : `${diasRest} dia(s)`}.*`;

          const resPixWa = await sendBaileysLiveMessage(
            phoneNorm,
            `${tituloCob}\n\nPara continuar usando o Privilege Léo no WhatsApp + painel sem interrupção, é só pagar o *Pix Copia e Cola* abaixo (*R$ ${valorCob.toFixed(2).replace('.', ',')}* · libera automaticamente +30 dias):\n\n${cob.brcode}`,
            undefined,
            ownerId
          ).catch(() => null);

          if (resPixWa?.sent) {
            await db.$executeRawUnsafe(
              `UPDATE financas_pessoais_assinaturas SET ultima_cobranca_pix_data = $1 WHERE id = $2`,
              hoje,
              String(a.id)
            );
            cobrancasPixEnviadas++;
          }
        } catch (err) {
          console.warn('[CronPF] Falha ao gerar régua Pix Sicoob para', phoneNorm, err);
        }
      }
    }

    // 3. Resumo Semanal Automático (todo domingo!)
    if (ehDomingo) {
      try {
        const lancs7d = await db.$queryRawUnsafe<Array<{ tipo: string; valor: number; categoria: string }>>(
          `SELECT tipo, valor, categoria FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[]) AND data >= $2`,
          keys,
          seteDiasAtras
        );
        if (lancs7d.length > 0) {
          let ent = 0;
          let sai = 0;
          const cats = new Map<string, number>();
          for (const l of lancs7d) {
            const v = Number(l.valor || 0);
            if (l.tipo === 'receita') ent += v;
            else {
              sai += v;
              cats.set(l.categoria, (cats.get(l.categoria) || 0) + v);
            }
          }
          const top3 = Array.from(cats.entries())
            .sort((x, y) => y[1] - x[1])
            .slice(0, 3)
            .map(([c, v]) => `• ${c}: R$ ${v.toFixed(2).replace('.', ',')}`)
            .join('\n');
          const fmtV = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
          await sendBaileysLiveMessage(
            phoneNorm,
            `📊 *Seu Resumo Semanal (7 dias), ${primeiroNome}:*\n\n🟢 Entrou: *${fmtV(ent)}*\n🔴 Saiu: *${fmtV(sai)}*\n💰 Saldo: *${fmtV(ent - sai)}*${top3 ? `\n\n*Top gastos da semana:*\n${top3}` : ''}`,
            undefined,
            ownerId
          ).catch(() => {});
          resumosSemanaisEnviados++;
        }
      } catch {
        // ignora
      }
    }

    // 4. Dados iniciais / parametrização que faltam + notas fiscais IRPF pendentes
    //    (pede no máximo a cada 2 dias para não virar cobrança diária)
    const ultPedidoDados = String(a.ultimo_pedido_dados_data || '');
    const ultPedidoMs = ultPedidoDados ? Date.parse(`${ultPedidoDados}T12:00:00Z`) : 0;
    const podePedirDados =
      !ultPedidoMs || Date.parse(`${hoje}T12:00:00Z`) - ultPedidoMs >= 2 * 24 * 60 * 60 * 1000;
    let blocoDados = '';
    let etapaDados = 0;
    let blocoNotasIrpf = '';
    if (podePedirDados) {
      try {
        const situacao = await obterSituacaoParametrizacaoPf({
          keys,
          empregoCargo: a.emprego_cargo,
          rendaMensal: a.renda_mensal,
        });
        const pedido = montarPedidoDadosFaltantesPf(listarDadosIniciaisFaltantesPf(situacao));
        blocoDados = pedido.texto;
        etapaDados = pedido.etapaOnboarding;
        // Perfil completo, mas com conta fixa em "Outros": pergunta a categoria (uma por vez)
        if (!blocoDados) {
          await ensureFinancasPremiumTables();
          blocoDados = await perguntarProximaCategoriaContaFixa(`phone:${ult8}`).catch(() => '');
        }

        const semNota = await db.$queryRawUnsafe<Array<{ qtd: number }>>(
          `SELECT COUNT(*)::int AS qtd FROM financas_pessoais_lancamentos
           WHERE owner_key = ANY($1::text[]) AND dedutivel_irpf = TRUE AND tipo = 'despesa'
             AND status = 'pago' AND comprovante_data IS NULL
             AND created_at >= NOW() - INTERVAL '7 days'`,
          keys
        );
        const qtdSemNota = Number(semNota[0]?.qtd || 0);
        if (qtdSemNota > 0) {
          blocoNotasIrpf = `📋 *Pasta IRPF:* ${qtdSemNota} gasto(s) dedutível(is) desta semana ainda sem *NFS-e / NF-e ou recibo*. Me envie o PDF ou a foto com a legenda _"nota do dentista"_ (por exemplo) que eu anexo.`;
        }
      } catch (err) {
        console.warn('[CronPF] Falha ao verificar dados faltantes de', phoneNorm, err);
      }
    }

    // 5. Verifica se houve alguma movimentação nas últimas 24 horas
    const recentes = await db.$queryRawUnsafe<Array<{ total: string | number }>>(
      `SELECT COUNT(*)::int AS total
       FROM financas_pessoais_lancamentos
       WHERE owner_key = ANY($1::text[])
         AND created_at >= NOW() - INTERVAL '24 hours'`,
      keys
    );
    const total24h = Number(recentes[0]?.total || 0);
    const extras = [blocoNotasIrpf, blocoDados].filter(Boolean);

    if (total24h > 0 && extras.length === 0) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas SET ultimo_lembrete_data = $1 WHERE id = $2`,
        hoje,
        String(a.id)
      );
      ignoradosAtivos++;
      continue;
    }

    const msg =
      total24h > 0
        ? [`👋 *Oi, ${primeiroNome}! Vi que você já anotou suas movimentações hoje* 👏`, ``, extras.join('\n\n')].join(
            '\n'
          )
        : [
            `👋 *Oi, ${primeiroNome}! Hoje você ainda não registrou nenhuma movimentação no Privilege Léo.*`,
            ``,
            `Teve algum gasto (mercado, combustível, café, farmácia) ou algum recebimento hoje?`,
            `🎙️ É só mandar um *áudio*, *texto* ou *foto/PDF do recibo* aqui mesmo — leva 3 segundos!`,
            `• _"Gastei 45 no almoço no pix"_`,
            `• _"Resumo do mês"_`,
            ...(extras.length > 0 ? [``, extras.join('\n\n')] : []),
          ].join('\n');

    try {
      const resWa = await sendBaileysLiveMessage(phoneNorm, msg, undefined, ownerId);
      if (resWa?.sent) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_assinaturas
           SET ultimo_lembrete_data = $1,
               ultimo_pedido_dados_data = CASE WHEN $3 THEN $1 ELSE ultimo_pedido_dados_data END,
               onboarding_etapa = CASE WHEN $4 > 0 THEN $4 ELSE onboarding_etapa END
           WHERE id = $2`,
          hoje,
          String(a.id),
          extras.length > 0,
          etapaDados
        );
        if (total24h > 0) dadosFaltantesSolicitados++;
        else lembretesEnviados++;
      }
    } catch (err) {
      console.warn('Falha ao enviar lembrete diário PF para', phoneNorm, err);
    }
  }

  return {
    ok: true,
    totalElegiveis: assinantes.length,
    boasVindasReenviadas,
    lembretesEnviados,
    dadosFaltantesSolicitados,
    lembretesAgendaEnviados,
    alertasVencimentoEnviados,
    resumosSemanaisEnviados,
    cobrancasPixEnviadas,
    avisosDasEnviados,
    ignoradosAtivos,
  };
}

async function executarResumoMatinalPf() {
  await Promise.all([
    ensureFinancasPessoaisTables(),
    ensureFinancasAssessorTables(),
    ensureFinancasAssinaturasTable(),
    ensureFinancasPremiumTables(),
  ]);
  await ensurePremiumPlusTables();
  await ensureLimiteDiarioTable().catch(() => {});
  await ensureLeoPremiumDiaTables();
  await ensureAceitesLgpdTable();
  await ensureVersiculoColumns();

  const ownerId = await encontrarSessaoAdminPorNumero();
  if (!ownerId) return { ok: false, error: 'Nenhuma sessão WhatsApp conectada.', enviados: 0 };

  const agoraBrt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const hoje = agoraBrt.toISOString().slice(0, 10);
  const mesAtual = hoje.slice(0, 7);
  const diaHoje = agoraBrt.getUTCDate();
  const amanha = new Date(agoraBrt.getTime() + 86400000).toISOString().slice(0,10);
  const { proximasContas, destaquesDia } = await import('../../../../lib/leo-acompanhamento');
  const { telefoneConfereComAssinaturaPf } = await import('../../../../lib/financas-pessoais-aprendizado');

  await garantirColunaModulo();
  // Pergunta da cidade vai uma vez só: depois disso o bom dia usa a cidade padrão sem insistir
  await db
    .$executeRawUnsafe(`ALTER TABLE financas_pessoais_assinaturas ADD COLUMN IF NOT EXISTS cidade_perguntada_em TIMESTAMP`)
    .catch(() => {});
  const assinantes = await db.$queryRawUnsafe<any[]>(
    `SELECT id, user_id, nome, phone, resumo_matinal_ativo, ultimo_resumo_matinal_data, resumo_matinal_audio,
            cidade, uf, cidade_perguntada_em, preferencia_resposta, ultimo_fechamento_mes, termo_versao_aceita, termo_pedido_em,
            renda_mensal, dia_pagamento, onboarding_etapa,
            versiculo_ativo, meditacao_ativa, versiculo_perguntado_em
     FROM financas_pessoais_assinaturas
     WHERE status IN ('trial', 'ativo')
       AND valido_ate >= $1
       AND COALESCE(phone, '') <> ''
       AND ${SO_ASSINATURA_LEO}
       AND COALESCE(resumo_matinal_ativo, TRUE) = TRUE
       AND COALESCE(ultimo_resumo_matinal_data, '') <> $1`,
    hoje
  );

  let enviados = 0;
  let audiosEnviados = 0;
  let fechamentosEnviados = 0;
  let planosSemanaEnviados = 0;
  let pedidosAceite = 0;
  const fmtV =(n: number) => `R$ ${Number(n || 0).toFixed(2).replace('.', ',')}`;

  for (const a of assinantes) {
    const phoneNorm = normalizarTelefoneBr(String(a.phone || ''));
    if (!phoneNorm || phoneNorm.length < 10) continue;
    if (!await telefoneConfereComAssinaturaPf(phoneNorm)) continue;
    const ownerKey = `wa:${phoneNorm.slice(-11)}`;
    // Mantém a chave anterior para leitura e grava na mesma chave usada pelo WhatsApp.
    const keys = [ownerKey, `phone:${phoneNorm.slice(-8)}`, ...(a.user_id ? [`user:${a.user_id}`] : [])];
    const primeiroNome = String(a.nome || 'Cliente').trim().split(/\s+/)[0];

    // LGPD: sem o aceite da versão vigente do termo, nada de dados no bom dia — só o pedido de aceite
    // (no máximo a cada 3 dias, para não virar cobrança diária)
    if (String(a.termo_versao_aceita || '') !== VERSAO_TERMO_LEO) {
      const ultimoPedido = a.termo_pedido_em ? new Date(a.termo_pedido_em).getTime() : 0;
      if (!ultimoPedido || Date.now() - ultimoPedido > 3 * 86400000) {
        const resPedido = await sendBaileysLiveMessage(
          phoneNorm,
          `☀️ Bom dia, ${primeiroNome}!\n\n${mensagemPedidoAceite(primeiroNome)}`,
          undefined,
          ownerId
        ).catch(() => null);
        if (resPedido?.sent) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_assinaturas SET termo_pedido_em = NOW(), ultimo_resumo_matinal_data = $1 WHERE id = $2`,
            hoje,
            String(a.id)
          );
          pedidosAceite++;
        }
      }
      continue;
    }

    const { registrarPatrimonioMensal } = await import('../../../../lib/leo-relatorio');
    await registrarPatrimonioMensal(keys, hoje).catch(() => {});
    // Auto-materializa contas fixas do mês
    await materializarRecorrenciasDoMes({
      ownerKey: `phone:${phoneNorm.slice(-8)}`,
      allKeys: keys,
      userId: String(a.user_id),
      phone: phoneNorm,
      mes: mesAtual,
    }).catch(() => {});

    // Casal que compartilha finanças e agenda: o bom dia mostra os dois (só leitura; as contas
    // fixas acima continuam sendo geradas só com as chaves da própria pessoa, sem duplicar)
    const keysCasal = [...keys, ...(await chavesDoParceiro(phoneNorm).catch(() => [] as string[]))];

    const [agendaHoje, recsProx, lancsMes, codigosHoje] = await Promise.all([
      db.$queryRawUnsafe<Array<{ titulo: string; data_hora_iso: string; local: string | null }>>(
        `SELECT titulo, data_hora_iso, local FROM financas_pessoais_lembretes
         WHERE owner_key = ANY($1::text[]) AND concluido = FALSE AND data_hora_iso LIKE $2
         ORDER BY data_hora_iso ASC LIMIT 6`,
        keysCasal,
        `${hoje}%`
      ),
      proximasContas(keysCasal, hoje, amanha).catch(() => []),
      db.$queryRawUnsafe<Array<{ tipo: string; valor: number }>>(
        `SELECT tipo, valor FROM financas_pessoais_lancamentos
         WHERE owner_key = ANY($1::text[]) AND data LIKE $2 AND escopo='pf' AND status='pago'
           AND COALESCE(origem,'') NOT LIKE 'transferencia%' AND data <= $3`,
        keysCasal,
        `${mesAtual}%`, hoje
      ),
      db
        .$queryRawUnsafe<Array<{ descricao: string; codigo: string; valor: any }>>(
          `SELECT descricao, codigo, valor FROM financas_pessoais_codigos_pagamento
           WHERE owner_key = ANY($1::text[]) AND pago = FALSE AND vencimento = $2`,
          keys,
          hoje
        )
        .catch(() => [] as Array<{ descricao: string; codigo: string; valor: any }>),
    ]);

    let entrou = 0;
    let saiu = 0;
    for (const l of lancsMes) {
      if (l.tipo === 'receita') entrou += Number(l.valor || 0);
      else saiu += Number(l.valor || 0);
    }

    // Clima e notícias com pesquisa real (cache por cidade no dia) + insights do bolso
    // Cidade salva no perfil, com o estado ("Francisco Beltrão" + "PR" → "Francisco Beltrão-PR")
    const cidadeSalva = String(a.cidade || '').trim();
    const ufSalva = String(a.uf || '').trim().toUpperCase();
    const cidadeCliente =
      cidadeSalva && /^[A-Z]{2}$/.test(ufSalva) && !new RegExp(`[-\\s,/]${ufSalva}$`, 'i').test(cidadeSalva)
        ? `${cidadeSalva}-${ufSalva}`
        : cidadeSalva;
    const cidadeBusca = cidadeCliente;
    // Sem cidade, pergunta uma vez e omite o clima até receber a resposta.
    const perguntarCidade = !cidadeCliente && !a.cidade_perguntada_em;
    const [clima, noticias, insights, destaques] = await Promise.all([
      cidadeBusca ? climaDeHoje(cidadeBusca, hoje).catch(() => '') : '',
      cidadeBusca ? noticiasDoDia(cidadeBusca, hoje).catch(() => [] as string[]) : [],
      calcularInsightsDia(keys, hoje).catch(() => [] as string[]),
      destaquesDia(keys, hoje, Number(a.dia_pagamento)).catch(() => []),
    ]);
    const hora = (iso: string) => String(iso).slice(11, 16);
    const compromissos = agendaHoje.map(
      (ag) => `${hora(ag.data_hora_iso) || 'Dia todo'} — ${ag.titulo}${ag.local ? ` (📍 ${ag.local})` : ''}`
    );
    const contasHoje = recsProx
      .filter((r) => r.tipo === 'despesa' && r.data === hoje)
      .map((r) => ({ descricao: r.descricao, valor: Number(r.valor || 0) }));
    const contasAmanha = recsProx
      .filter((r) => r.tipo === 'despesa' && r.data === amanha)
      .map((r) => ({ descricao: r.descricao, valor: Number(r.valor || 0) }));

    const mensagem = montarMensagemBomDia({
      primeiroNome,
      cidade: cidadeBusca,
      cidadeInformada: !perguntarCidade,
      hojeIso: hoje,
      diaSemana: new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' }).format(new Date()),
      compromissos,
      contasHoje,
      contasAmanha,
      codigosHoje: codigosHoje.map((c) => ({ descricao: c.descricao, codigo: c.codigo })),
      insights: [...destaques,...insights].slice(0,3),
      clima,
      noticias,
      versiculo: a.versiculo_ativo ? versiculoDoDia(hoje) : null,
      // Pergunta uma vez só, para quem não está no meio da entrevista do cadastro (etapas 1 a 3).
      // Etapa 0 = perfil feito pelo site; etapa 4 = entrevista concluída.
      perguntarVersiculo: !a.versiculo_ativo && !a.versiculo_perguntado_em && ![1, 2, 3].includes(Number(a.onboarding_etapa || 0)),
    });
    const perguntouVersiculo = !a.versiculo_ativo && !a.versiculo_perguntado_em && ![1, 2, 3].includes(Number(a.onboarding_etapa || 0));

    const resWa = await sendBaileysLiveMessage(phoneNorm, mensagem, undefined, ownerId).catch(() => null);
    if (resWa?.sent) {
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_assinaturas SET ultimo_resumo_matinal_data = $1${perguntouVersiculo ? ', versiculo_perguntado_em = NOW()' : ''}${perguntarCidade ? ', cidade_perguntada_em = NOW()' : ''} WHERE id = $2`,
        hoje,
        String(a.id)
      );
      enviados++;

      // Meditação do dia (só para quem pediu): mensagem separada; sem texto aprovado, não manda nada
      if (a.versiculo_ativo && a.meditacao_ativa) {
        const med = await meditacaoDoDia(hoje).catch(() => null);
        if (med) await sendBaileysLiveMessage(phoneNorm, mensagemMeditacao(versiculoDoDia(hoje), med), undefined, ownerId).catch(() => null);
      }

      // Boleto/Pix guardado que vence hoje: o código vai sozinho numa mensagem, pronto pra copiar
      for (const c of codigosHoje) {
        await sendBaileysLiveMessage(
          phoneNorm,
          `🧾 *${c.descricao}* vence hoje${Number(c.valor) ? ` (${fmtV(Number(c.valor))})` : ''}. Código abaixo 👇`,
          undefined,
          ownerId
        ).catch(() => null);
        await sendBaileysLiveMessage(phoneNorm, c.codigo, undefined, ownerId).catch(() => null);
      }

      const querAudio = a.resumo_matinal_audio !== false && a.preferencia_resposta !== 'texto' && temVozDoLeoConfigurada();

      // Dia 1º: fechamento do mês anterior (texto + gráfico + áudio)
      const [yy, mm] = mesAtual.split('-').map(Number);
      const mesAnterior = `${mm === 1 ? yy - 1 : yy}-${String(mm === 1 ? 12 : mm - 1).padStart(2, '0')}`;
      if (diaHoje === 1 && String(a.ultimo_fechamento_mes || '') !== mesAnterior) {
        try {
          const fech = await montarFechamentoMes(keys, primeiroNome, mesAnterior);
          if (fech) {
            await sendBaileysLiveMessage(phoneNorm, fech.texto, undefined, ownerId).catch(() => null);
            try {
              const { relatorioExecutivo } = await import('../../../../lib/leo-relatorio');
              const ate = new Date(Date.parse(hoje) - 86400000).toISOString().slice(0,10);
              const pdf = await relatorioExecutivo(keys, primeiroNome, ate);
              await sendBaileysLiveMessage(phoneNorm, 'Seu relatório pessoal de '+mesAnterior, {
                mediaType: 'document', mediaUrl: pdf, mimeType:'application/pdf', fileName:'Privilege_Leo_'+mesAnterior+'.pdf',
              },ownerId);
            } catch (err) {
              console.warn('[CronPF] Falha ao gerar ou enviar fechamento em PDF', err);
            }
            const png = await gerarGraficoMesPng(fech.grafico).catch(() => null);
            if (png) {
              await sendBaileysLiveMessage(phoneNorm, '📊 Seu mês em um gráfico', { mediaType: 'image', mediaUrl: png, mimeType: 'image/png' }, ownerId).catch(() => null);
            }
            if (querAudio) {
              const audioFech = await gerarAudioDoLeo(fech.roteiro).catch(() => null);
              if (audioFech) {
                await sendBaileysLiveMessage(phoneNorm, '🎧 Fechamento do mês', { mediaType: 'audio', mediaUrl: audioFech.audioDataUrl, mimeType: audioFech.mimeType }, ownerId).catch(() => null);
              }
            }
            fechamentosEnviados++;
          }
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_assinaturas SET ultimo_fechamento_mes = $1 WHERE id = $2`,
            mesAnterior,
            String(a.id)
          );
        } catch (err) {
          console.warn('[CronPF] Falha no fechamento do mês de', phoneNorm, err);
        }
      }

      // Domingo: plano da semana (contas e agenda dos próximos 7 dias, gasto por dia, salário x contas, meta sugerida)
      if (agoraBrt.getUTCDay() === 0) {
        try {
          const plano = await montarPlanoDaSemana({
            keys,
            primeiroNome,
            hojeIso: hoje,
            rendaMensal: Number(a.renda_mensal || 0),
            diaPagamento: Number(a.dia_pagamento || 0),
          });
          const resPlano = await sendBaileysLiveMessage(phoneNorm, plano, undefined, ownerId).catch(() => null);
          if (resPlano?.sent) planosSemanaEnviados++;
        } catch (err) {
          console.warn('[CronPF] Falha no plano da semana de', phoneNorm, err);
        }
      }

      // Bom dia do Léo em áudio (~30 s), na voz dele
      if (querAudio) {
        try {
          const limiteDiario = await db
            .$queryRawUnsafe<Array<{ limite: any }>>(
              `SELECT limite FROM financas_pessoais_limite_diario WHERE owner_key = $1`,
              `phone:${phoneNorm.slice(-8)}`
            )
            .catch(() => []);
          const roteiro = montarRoteiroAudioMatinal({
            primeiroNome,
            saldoMes: entrou - saiu,
            saiuMes: saiu,
            contasHoje,
            contasAmanha: contasAmanha.length,
            compromissosHoje: agendaHoje.map((ag) => `${hora(ag.data_hora_iso) ? `às ${hora(ag.data_hora_iso)}, ` : ''}${ag.titulo}`),
            limiteDiario: Number(limiteDiario[0]?.limite || 0),
            clima,
            manchete: noticias[0],
          });
          const audio = await gerarAudioDoLeo(roteiro);
          if (audio) {
            await sendBaileysLiveMessage(
              phoneNorm,
              '🎧 Bom dia do Léo',
              { mediaType: 'audio', mediaUrl: audio.audioDataUrl, mimeType: audio.mimeType },
              ownerId
            ).catch(() => null);
            audiosEnviados++;
          }
        } catch (err) {
          console.warn('[CronPF] Falha no áudio do bom dia de', phoneNorm, err);
        }
      }
    }
  }

  // Radar Diário Agro (carências IN MAPA 77, queda/qualidade do leite, estoque baixo, Barter, teto R$ 4,8M LCDPR e dossiê mensal ao contador)
  let alertasAgro = { verificados: 0, enviados: 0, dossiesMensaisEnviados: 0 };
  try {
    const { verificarAlertasAgroDiarios } = await import('../../../../lib/financas-pessoais-agro');
    alertasAgro = await verificarAlertasAgroDiarios(
      async (telefone, texto) =>
        Boolean((await sendBaileysLiveMessage(telefone, texto, undefined, ownerId).catch(() => null))?.sent),
      async (telefone, legenda, media) =>
        Boolean((await sendBaileysLiveMessage(telefone, legenda, media, ownerId).catch(() => null))?.sent)
    );
  } catch (err) {
    console.warn('[CronPF] Erro ao rodar radar Agro matinal:', err);
  }

  return {
    ok: true,
    modo: 'matinal',
    totalElegiveis: assinantes.length,
    enviados,
    audiosEnviados,
    fechamentosEnviados,
    planosSemanaEnviados,
    pedidosAceite,
    alertasAgro,
    audioDisponivel: temVozDoLeoConfigurada(),
  };
}

/**
 * GET /api/cron/financas-pessoais-lembrete
 * Executado automaticamente pelo Vercel Cron:
 * - `?modo=matinal`: 07h BRT (10h UTC) -> Resumo matinal (agenda + contas vencendo + saldo)
 * - padrão: 20h BRT (23h UTC) -> Lembretes, régua Pix, alertas de vencimento e resumo semanal
 */
export async function GET(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = request.headers.get('authorization') || '';
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const url = new URL(request.url);
    const modo = url.searchParams.get('modo');
    if (modo === 'matinal') {
      const resMatinal = await executarResumoMatinalPf();
      return NextResponse.json(resMatinal);
    }

    // Avisos automáticos às empresas (configurados em Financeiro → Relatório Mensal; desligados por padrão)
    if (modo === 'avisos') {
      const { executarAvisosAutomaticos } = await import('../../../../lib/avisos-automaticos');
      return NextResponse.json({ ok: true, modo, ...(await executarAvisosAutomaticos()) });
    }

    if (modo === 'agro') {
      const ownerId = await encontrarSessaoAdminPorNumero();
      if (!ownerId) return NextResponse.json({ ok: false, error: 'Nenhuma sessão WhatsApp conectada.' });
      const { verificarAlertasAgroDiarios } = await import('../../../../lib/financas-pessoais-agro');
      const agroRes = await verificarAlertasAgroDiarios(
        async (telefone, texto) =>
          Boolean((await sendBaileysLiveMessage(telefone, texto, undefined, ownerId).catch(() => null))?.sent),
        async (telefone, legenda, media) =>
          Boolean((await sendBaileysLiveMessage(telefone, legenda, media, ownerId).catch(() => null))?.sent)
      );
      return NextResponse.json({ ok: true, modo, ...agroRes });
    }

    // Alertas de preço ("me avisa quando baixar"), lembretes (agenda + clínica) e alerta de qualidade para a gestão
    if (modo === 'alertas' || modo === 'qualidade' || modo === 'lembretes') {
      const ownerId = await encontrarSessaoAdminPorNumero();
      if (!ownerId && modo !== 'lembretes') {
        return NextResponse.json({ ok: false, error: 'Nenhuma sessão WhatsApp conectada.' });
      }
      const enviar = async (telefone: string, texto: string) =>
        ownerId
          ? Boolean((await sendBaileysLiveMessage(telefone, texto, undefined, ownerId).catch(() => null))?.sent)
          : false;
      const resultado =
        modo === 'alertas'
          ? await verificarAlertasPreco(enviar)
          : modo === 'lembretes'
            ? await dispararLembretesAgenda(enviar)
            : await verificarQualidadeLeo(enviar);
      const clinicaRes =
        modo === 'lembretes'
          ? await (await import('../../../../lib/financas-pessoais-clinica')).dispararLembretesClinica().catch(() => ({
              enviados: 0,
              viaClinica: 0,
              viaSistema: 0,
            }))
          : undefined;
      // Na rotina de qualidade: pedidos do contador que passaram do prazo prometido vão para a equipe
      const pedidosAtrasadosAvisados =
        modo === 'qualidade' ? await avisarPedidosContadorAtrasados().catch(() => 0) : undefined;
      // Sentinela: lê as conversas novas de todos os clientes do Léo e avisa a gestão de cada erro
      const sentinela =
        modo === 'qualidade'
          ? await (await import('../../../../lib/leo-sentinela')).verificarConversasLeo(enviar).catch((err) => ({ erro: String(err?.message || err) }))
          : undefined;
      // E a saúde da plataforma inteira: avisa a gestão quando algo cai, segue fora há 6h ou volta
      const monitor =
        modo === 'qualidade'
          ? await (await import('../../../../lib/saude-plataforma')).verificarEAlertarPlataforma().catch((err) => ({ erro: String(err?.message || err) }))
          : undefined;
      return NextResponse.json({ ok: true, modo, ...resultado, clinicaRes, pedidosAtrasadosAvisados, monitor, sentinela });
    }

    const res = await executarLembretesDiariosPf(url.origin);
    return NextResponse.json(res);
  } catch (error) {
    console.error('Erro em GET /api/cron/financas-pessoais-lembrete:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao executar lembretes PF.' }, { status: 500 });
  }
}

/**
 * POST /api/cron/financas-pessoais-lembrete
 * Disparo manual pelo painel do consultor/admin.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const role = String(auth.session.role || '').toLowerCase();
    if (!['consultor', 'administrador', 'admin', 'superadmin'].includes(role)) {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    const res = await executarLembretesDiariosPf(new URL(request.url).origin);
    if (!res.ok) return NextResponse.json(res, { status: 400 });
    return NextResponse.json(res);
  } catch (error) {
    console.error('Erro em POST /api/cron/financas-pessoais-lembrete:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao disparar lembretes PF.' }, { status: 500 });
  }
}
