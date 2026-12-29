import { autorizarPainelConsorcio } from '../../../lib/consorcio-envio-manual';
import { semComissoes } from '../../../lib/consorcio-equipe';
import { diaSP } from '../../../lib/consorcio-painel';
import { creditosParaCompletar } from '../../../lib/consorcio-carteira-pro';
import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../lib/prisma';
import { requireAuth } from '../../../lib/api-auth';
import { captureError } from '../../../lib/sentry-helper';
import { parseValorBR } from '../../../lib/valor-br';
import {
  carregarPainelConsorcio,
  ensureConsorcioTables,
  enviarResultadoAssembleiaImagemConsorcio,
  executarAvisosAssembleiaConsorcio,
  executarRotinaMatinalConsorcio,
} from '../../../lib/consorcio-service';
import {
  MENSAGEM_PADRAO_BOLETO_CONSORCIO,
  formatarCpfCnpj,
  normalizarCodigoCota,
  normalizarTextoConsorcio,
  ownerIdWhatsAppConsorcio,
  somenteDigitos,
  tiposConsorcio,
} from '../../../lib/consorcio-utils';
import { PLAYBOOK_INICIAL_ZOE } from '../../../lib/consorcio-inteligencia';
import {
  ensureConsorcioAprendizadoTables,
  excluirMemoriaContatoConsorcio,
  registrarFeedbackManualConsorcio,
  salvarMemoriaContatoManualConsorcio,
} from '../../../lib/consorcio-aprendizado';
import { extrairTextoPdfServidor } from '../../../lib/financas-pessoais-fatura';
import { criarEventoGoogleMeetUsuario } from '../../../lib/financas-pessoais-assessor';
import { sendBaileysLiveMessage } from '../../../lib/baileys-manager';
import { rodarRodadaPersistida } from '../../../lib/consorcio-rodadas';
import {
  cancelarComunicadoConsorcio,
  enviarComunicadoConsorcio,
  listarComunicadosConsorcio,
  listarDestinosComunicado,
} from '../../../lib/consorcio-comunicados';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const { searchParams } = new URL(request.url);
    const perfil = auth.session.perfilEquipe || 'titular';
    if (searchParams.get('somentePerfil') === '1') {
      return NextResponse.json({ perfil }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const filtroVendedor = String(searchParams.get('vendedorUserId') || '').trim() || undefined;
    const dados = await carregarPainelConsorcio(auth.session.titularConsorcio ?? auth.session.userId, filtroVendedor);
    const painel = perfil === 'relacionamento' ? {
      ...dados, cotas: dados.cotas.map(semComissoes), vendedores: dados.vendedores.map(semComissoes),
      consultoresDisponiveis: [],
    } : dados;
    return NextResponse.json({ ok: true, ...painel, perfil }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
  } catch (error) {
    console.error('Erro em GET /api/consorcio:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar carteira de consórcios.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    if (!autorizarPainelConsorcio(request, auth.session)) return NextResponse.json({ success: false, error: 'Use a tela de Consórcios com a conta do consultor.' }, { status: 403 });
    await ensureConsorcioTables();
    const donoId = (auth.session.titularConsorcio ?? auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();
    const restrito = auth.session.perfilEquipe === 'relacionamento';
    if (restrito && acao === 'salvar_equipe_gestor') {
      return NextResponse.json({ error: 'Configuração restrita.' }, { status: 403 });
    }

    const filtroTipo = tiposConsorcio.find(t => t === body?.filtroTipo) || '';
    if (body?.filtroTipo && !filtroTipo) {
      return NextResponse.json({ error: 'Tipo de consórcio inválido.' }, { status: 400 });
    }
    const dataInvalida = (data: string) => data && (!/^\d{4}-\d{2}-\d{2}$/.test(data) ||
      data.startsWith('0000') || !Number.isFinite(Date.parse(data)) ||
      !new Date(data).toISOString().startsWith(data) || data > diaSP());

    if (acao === 'salvar_aniversario' || acao === 'marcar_felicitacao') {
      const clienteId = String(body.clienteId || '');
      const data = String(body.data || '');
      if (dataInvalida(data)) {
        return NextResponse.json({ error: 'Confira a data informada.' }, { status: 400 });
      }
      const alterados = acao === 'marcar_felicitacao'
        ? await db.$executeRawUnsafe(`UPDATE consorcio_clientes SET felicitado_ano=$3, updated_at=NOW()
            WHERE id=$1 AND dono_user_id=$2 AND data_aniversario=$4::date`,
          clienteId, donoId, body.marcado === true ? Number(diaSP().slice(0, 4)) : null, data || null)
        : await db.$executeRawUnsafe(`UPDATE consorcio_clientes SET data_aniversario=$3::date, tipo_aniversario=$4,
            felicitado_ano=CASE WHEN data_aniversario IS DISTINCT FROM $3::date THEN NULL ELSE felicitado_ano END,
            updated_at=NOW() WHERE id=$1 AND dono_user_id=$2`,
          clienteId, donoId, data || null, body.tipo === 'empresa' ? 'empresa' : 'pessoa');
      return alterados ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'Cliente indisponível ou data alterada.' }, { status: 409 });
    }

    if (acao === 'salvar_config') {
      const nomeAssessoria = String(body?.nomeAssessoria || 'Minha Carteira de Consórcios').trim();
      const administradoras = String(body?.administradoras || '').trim();
      const telefoneAssessor = String(body?.telefoneAssessor || '').trim();
      const nomeAssistente = String(body?.nomeAssistente || 'Zoe').trim();
      const tomVozZoe = String(body?.tomVozZoe || 'consultivo_premium').trim();
      const regrasOuroZoe = String(body?.regrasOuroZoe || '').trim();
      const horarioAtendimento = String(body?.horarioAtendimento || 'Seg a Sex, 08:00 às 18:00').trim();
      const telefonesEquipe = String(body?.telefonesEquipe || '').trim();
      const mensagemPadraoBoleto =
        String(body?.mensagemPadraoBoleto || '').trim() || MENSAGEM_PADRAO_BOLETO_CONSORCIO;
      const responderGruposAuto = false;
      const zoeAgendarMeetAuto = false;
      const resumoMatinalAtivo = false;
      const avisoAssembleiaAuto = false;
      const diasAntesAssembleia = Math.min(10, Math.max(1, Math.trunc(Number(body?.diasAntesAssembleia || 3))));
      const avisoVencimentoAuto = false;
      const hexValido = (v: unknown) => {
        const s = String(v || '').trim();
        return /^#[0-9a-fA-F]{6}$/.test(s) ? s : '';
      };
      const corPrimaria = hexValido(body?.corPrimaria);
      const corSecundaria = hexValido(body?.corSecundaria);
      const modoAusente = false;
      const mensagemAusencia = String(body?.mensagemAusencia || '').trim();
      const mensagemIaIndisponivel = String(body?.mensagemIaIndisponivel || '').trim();
      const modoCopiloto = false;
      const responderAudioComAudio = false;
      const responderPrivadoAuto = false;

      await db.$executeRawUnsafe(
        `INSERT INTO consorcio_config
          (dono_user_id, nome_assessoria, administradoras, telefone_assessor, nome_assistente, tom_voz_zoe, regras_ouro_zoe, horario_atendimento, telefones_equipe, mensagem_padrao_boleto, responder_grupos_auto, zoe_agendar_meet_auto, resumo_matinal_ativo, aviso_assembleia_auto, dias_antes_assembleia, aviso_vencimento_auto, cor_primaria, cor_secundaria, modo_ausente, mensagem_ausencia, mensagem_ia_indisponivel, modo_copiloto, responder_audio_com_audio, responder_privado_auto, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,NOW())
         ON CONFLICT (dono_user_id) DO UPDATE SET
          nome_assessoria = EXCLUDED.nome_assessoria,
          administradoras = EXCLUDED.administradoras,
          telefone_assessor = EXCLUDED.telefone_assessor,
          nome_assistente = EXCLUDED.nome_assistente,
          tom_voz_zoe = EXCLUDED.tom_voz_zoe,
          regras_ouro_zoe = EXCLUDED.regras_ouro_zoe,
          horario_atendimento = EXCLUDED.horario_atendimento,
          telefones_equipe = EXCLUDED.telefones_equipe,
          mensagem_padrao_boleto = EXCLUDED.mensagem_padrao_boleto,
          responder_grupos_auto = EXCLUDED.responder_grupos_auto,
          zoe_agendar_meet_auto = EXCLUDED.zoe_agendar_meet_auto,
          resumo_matinal_ativo = EXCLUDED.resumo_matinal_ativo,
          aviso_assembleia_auto = EXCLUDED.aviso_assembleia_auto,
          dias_antes_assembleia = EXCLUDED.dias_antes_assembleia,
          aviso_vencimento_auto = EXCLUDED.aviso_vencimento_auto,
          cor_primaria = EXCLUDED.cor_primaria,
          cor_secundaria = EXCLUDED.cor_secundaria,
          modo_ausente = EXCLUDED.modo_ausente,
          mensagem_ausencia = EXCLUDED.mensagem_ausencia,
          mensagem_ia_indisponivel = EXCLUDED.mensagem_ia_indisponivel,
          modo_copiloto = EXCLUDED.modo_copiloto,
          responder_audio_com_audio = EXCLUDED.responder_audio_com_audio,
          responder_privado_auto = EXCLUDED.responder_privado_auto,
          updated_at = NOW()`,
        donoId,
        nomeAssessoria,
        administradoras,
        telefoneAssessor,
        nomeAssistente,
        tomVozZoe,
        regrasOuroZoe,
        horarioAtendimento,
        telefonesEquipe,
        mensagemPadraoBoleto,
        responderGruposAuto,
        zoeAgendarMeetAuto,
        resumoMatinalAtivo,
        avisoAssembleiaAuto,
        diasAntesAssembleia,
        avisoVencimentoAuto,
        corPrimaria,
        corSecundaria,
        modoAusente,
        mensagemAusencia,
        mensagemIaIndisponivel,
        modoCopiloto,
        responderAudioComAudio,
        responderPrivadoAuto
      );
      return NextResponse.json({ ok: true });
    }

    if (acao === 'salvar_oferta') {
      const tipo = String(body?.tipo || 'carta') === 'promocao' ? 'promocao' : 'carta';
      const segmento = String(body?.segmento || 'imovel').trim() || 'imovel';
      const administradora = String(body?.administradora || 'Ademicon').trim() || 'Ademicon';
      const titulo = String(body?.titulo || '').trim();
      const valorCarta = Number(body?.valorCarta || 0);
      const prazoMeses = Math.max(0, Math.trunc(Number(body?.prazoMeses || 0)));
      const parcelaNormal = Number(body?.parcelaNormal || 0);
      const parcelaReduzida = Number(body?.parcelaReduzida || 0);
      const taxaAdmPct = Number(body?.taxaAdmPct || 0);
      const observacoes = String(body?.observacoes || '').trim();
      const imagemUrl = String(body?.imagemUrl || '').trim();

      if (!titulo && valorCarta <= 0) {
        return NextResponse.json({ error: 'Informe um título/plano ou o valor da carta.' }, { status: 400 });
      }

      const id = String(body?.id || '').trim() || crypto.randomUUID();
      const existe = await db.$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_ofertas WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );
      if (Array.isArray(existe) && existe.length > 0) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_ofertas
              SET tipo = $1, segmento = $2, administradora = $3, titulo = $4, valor_carta = $5,
                  prazo_meses = $6, parcela_normal = $7, parcela_reduzida = $8, taxa_adm_pct = $9,
                  observacoes = $10, imagem_url = $11, updated_at = NOW()
            WHERE id = $12 AND dono_user_id = $13`,
          tipo, segmento, administradora, titulo, valorCarta,
          prazoMeses, parcelaNormal, parcelaReduzida, taxaAdmPct,
          observacoes, imagemUrl, id, donoId
        );
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_ofertas
            (id, dono_user_id, tipo, segmento, administradora, titulo, valor_carta, prazo_meses, parcela_normal, parcela_reduzida, taxa_adm_pct, observacoes, imagem_url, ativo, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,NOW(),NOW())`,
          id, donoId, tipo, segmento, administradora, titulo, valorCarta,
          prazoMeses, parcelaNormal, parcelaReduzida, taxaAdmPct, observacoes, imagemUrl
        );
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'salvar_conhecimento_zoe') {
      const titulo = String(body?.titulo || '').trim();
      let conteudo = String(body?.conteudo || '').trim();
      const dataUrl = String(body?.dataUrl || '').trim();
      if (!conteudo && dataUrl) {
        conteudo = (await extrairTextoPdfServidor(dataUrl, { semVision: true })).slice(0, 6000);
      }
      if (!titulo || !conteudo) {
        return NextResponse.json({ error: 'Informe o título e o conteúdo (ou envie um PDF) para ensinar a Zoe.' }, { status: 400 });
      }
      const id = String(body?.id || '').trim() || crypto.randomUUID();
      const categoria = String(body?.categoria || 'faq').trim();

      const existe = await db.$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_zoe_conhecimento WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );
      if (Array.isArray(existe) && existe.length > 0) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_zoe_conhecimento
             SET categoria = $1, titulo = $2, conteudo = $3, updated_at = NOW()
           WHERE id = $4 AND dono_user_id = $5`,
          categoria,
          titulo,
          conteudo,
          id,
          donoId
        );
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_zoe_conhecimento
            (id, dono_user_id, categoria, titulo, conteudo, ativo, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,TRUE,NOW(),NOW())`,
          id,
          donoId,
          categoria,
          titulo,
          conteudo
        );
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'carregar_playbook_zoe') {
      const existentes = await db.$queryRawUnsafe<any[]>(
        `SELECT titulo FROM consorcio_zoe_conhecimento WHERE dono_user_id = $1`,
        donoId
      ).catch(() => []);
      const titulosSet = new Set((Array.isArray(existentes) ? existentes : []).map((r) => String(r.titulo || '').toLowerCase()));
      let adicionados = 0;
      for (const item of PLAYBOOK_INICIAL_ZOE) {
        if (titulosSet.has(item.titulo.toLowerCase())) continue;
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_zoe_conhecimento
            (id, dono_user_id, categoria, titulo, conteudo, ativo, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,TRUE,NOW(),NOW())`,
          crypto.randomUUID(),
          donoId,
          item.categoria,
          item.titulo,
          item.conteudo
        );
        adicionados++;
      }
      return NextResponse.json({ ok: true, adicionados });
    }

    if (['aprender_estilo_consultor', 'toggle_estilo_consultor', 'aprovar_rascunho_copiloto'].includes(acao)) {
      return NextResponse.json({ error: 'Esta linha aceita apenas atendimento manual.' }, { status: 403 });
    }

    if (acao === 'descartar_rascunho_copiloto') {
      await ensureConsorcioAprendizadoTables();
      const id = String(body?.id || '').trim();
      if (id) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_rascunhos_copiloto SET status = 'descartado', updated_at = NOW() WHERE id = $1 AND dono_user_id = $2`,
          id,
          donoId
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (acao === 'salvar_memoria_contato') {
      const remoteJid = String(body?.remoteJid || '').trim();
      if (!remoteJid) return NextResponse.json({ error: 'Contato não informado.' }, { status: 400 });
      await salvarMemoriaContatoManualConsorcio({
        donoUserId: donoId,
        remoteJid,
        nomePreferido: String(body?.nomePreferido || ''),
        objetivo: String(body?.objetivo || ''),
        preferenciaEstrategia: String(body?.preferenciaEstrategia || ''),
        valorInteresse: Number(body?.valorInteresse || 0),
      });
      return NextResponse.json({ ok: true });
    }

    if (acao === 'excluir_memoria_contato') {
      const remoteJid = String(body?.remoteJid || '').trim();
      if (remoteJid) await excluirMemoriaContatoConsorcio(donoId, remoteJid);
      return NextResponse.json({ ok: true });
    }

    if (acao === 'salvar_equipe_gestor') {
      const cfgRows = await db.$queryRawUnsafe<any[]>(
        `SELECT papel_usuario, consorciadora_nome FROM consorcio_config WHERE dono_user_id = $1 LIMIT 1`,
        donoId
      );
      const papelAtual = String(cfgRows?.[0]?.papel_usuario || 'vendedor');
      if (papelAtual !== 'gestor' && auth.session.role !== 'administrador') {
        return NextResponse.json({ error: 'Apenas usuários com perfil Gestor podem gerenciar a equipe.' }, { status: 403 });
      }
      const vendedoresIds = Array.isArray(body?.vendedoresIds)
        ? body.vendedoresIds.map((v: any) => String(v || '').trim()).filter((v: string) => v && v !== donoId)
        : [];
      const consorciadoraGestor = String(cfgRows?.[0]?.consorciadora_nome || '').trim();

      await db.$executeRawUnsafe(
        `UPDATE consorcio_config SET gestor_user_id = '', updated_at = NOW() WHERE gestor_user_id = $1`,
        donoId
      );

      for (const vid of vendedoresIds) {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_config
            (dono_user_id, nome_assessoria, consorciadora_nome, papel_usuario, gestor_user_id, administradoras, nome_assistente, mensagem_padrao_boleto, updated_at)
           VALUES ($1, 'Minha Carteira de Consórcios', $2, 'vendedor', $3, $2, 'Zoe', $4, NOW())
           ON CONFLICT (dono_user_id) DO UPDATE SET
            gestor_user_id = EXCLUDED.gestor_user_id,
            updated_at = NOW()`,
          vid,
          consorciadoraGestor,
          donoId,
          MENSAGEM_PADRAO_BOLETO_CONSORCIO
        );
      }
      return NextResponse.json({ ok: true, totalVinculados: vendedoresIds.length });
    }

    if (acao === 'salvar_vendedor') {
      const nome = String(body?.nome || '').trim();
      if (!nome) return NextResponse.json({ error: 'Informe o nome do vendedor.' }, { status: 400 });
      const id = String(body?.id || '').trim() || crypto.randomUUID();
      const telefone = String(body?.telefone || '').trim();
      const email = String(body?.email || '').trim().toLowerCase();
      const comissaoPct = restrito ? 0 : Math.max(0, Math.min(100, parseValorBR(body?.comissaoPct) || 0));
      const ativo = body?.ativo !== false;

      const existe = await db.$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_vendedores WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );
      if (Array.isArray(existe) && existe.length > 0) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_vendedores
             SET nome = $1, telefone = $2, email = $3, comissao_pct = CASE WHEN $8 THEN comissao_pct ELSE $4 END, ativo = $5, updated_at = NOW()
           WHERE id = $6 AND dono_user_id = $7`,
          nome,
          telefone,
          email,
          comissaoPct,
          ativo,
          id,
          donoId, restrito
        );
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_vendedores
            (id, dono_user_id, nome, telefone, email, comissao_pct, ativo, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),NOW())`,
          id,
          donoId,
          nome,
          telefone,
          email,
          comissaoPct,
          ativo
        );
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'salvar_administradora') {
      const nome = String(body?.nome || '').trim();
      if (!nome) return NextResponse.json({ error: 'Informe o nome da consorciadora.' }, { status: 400 });
      const id = String(body?.id || '').trim() || crypto.randomUUID();
      const cnpj = body?.cnpj ? formatarCpfCnpj(String(body.cnpj)) : '';
      const contato = String(body?.contato || '').trim();
      const diaAssembleiaPadrao = Math.min(31, Math.max(1, Math.trunc(Number(body?.diaAssembleiaPadrao || 15))));
      const ativo = body?.ativo !== false;

      const existe = await db.$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_administradoras WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );
      if (Array.isArray(existe) && existe.length > 0) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_administradoras
             SET nome = $1, cnpj = $2, contato = $3, dia_assembleia_padrao = $4, ativo = $5, updated_at = NOW()
           WHERE id = $6 AND dono_user_id = $7`,
          nome,
          cnpj,
          contato,
          diaAssembleiaPadrao,
          ativo,
          id,
          donoId
        );
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_administradoras
            (id, dono_user_id, nome, cnpj, contato, dia_assembleia_padrao, ativo, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,NOW(),NOW())`,
          id,
          donoId,
          nome,
          cnpj,
          contato,
          diaAssembleiaPadrao,
          ativo
        );
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'salvar_cliente') {
      const aniversario = String(body.aniversario ?? '').trim();
      if (dataInvalida(aniversario)) return NextResponse.json({ error: 'Confira a data de aniversário.' }, { status: 400 });
      const tipoAniversario = String(body.cpfCnpj || '').replace(/\D/g, '').length === 14 || body.tipoAniversario === 'empresa' ? 'empresa' : 'pessoa';
      const nome = String(body?.nome || '').trim();
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome do cliente.' }, { status: 400 });
      }
      const id = String(body?.id || '').trim() || crypto.randomUUID();
      const cpfCnpj = body?.cpfCnpj ? formatarCpfCnpj(String(body.cpfCnpj)) : '';
      const telefone = String(body?.telefone || '').trim();
      const email = String(body?.email || '').trim().toLowerCase();
      const vendedorId = String(body?.vendedorId || '').trim();
      const vendedorNome = String(body?.vendedorNome || '').trim();
      const whatsappGrupoJid = String(body?.whatsappGrupoJid || '').trim();
      const whatsappGrupoNome = String(body?.whatsappGrupoNome || '').trim();
      const status = String(body?.status || 'ativo').trim();
      const observacoes = String(body?.observacoes || '').trim();

      const existe = await db.$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_clientes WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );

      if (Array.isArray(existe) && existe.length > 0) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_clientes
             SET nome = $1, cpf_cnpj = $2, telefone = $3, email = $4,
                 vendedor_id = $5, vendedor_nome = $6,
                 whatsapp_grupo_jid = $7, whatsapp_grupo_nome = $8,
                 status = $9, observacoes = $10, updated_at = NOW(),
                 data_aniversario = CASE WHEN $13 THEN $14::date ELSE data_aniversario END,
                 tipo_aniversario = CASE WHEN $13 THEN $15 ELSE tipo_aniversario END,
                 felicitado_ano = CASE WHEN $13 AND data_aniversario IS DISTINCT FROM $14::date THEN NULL ELSE felicitado_ano END
           WHERE id = $11 AND dono_user_id = $12`,
          nome,
          cpfCnpj,
          telefone,
          email,
          vendedorId,
          vendedorNome,
          whatsappGrupoJid,
          whatsappGrupoNome,
          status,
          observacoes,
          id,
          donoId,
          body.aniversario !== undefined, aniversario || null, tipoAniversario
        );
      } else {
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_clientes
            (id, dono_user_id, nome, cpf_cnpj, telefone, email, vendedor_id, vendedor_nome, whatsapp_grupo_jid, whatsapp_grupo_nome, status, observacoes, data_aniversario, tipo_aniversario, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$14,NOW(),NOW())`,
          id,
          donoId,
          nome,
          cpfCnpj,
          telefone,
          email,
          vendedorId,
          vendedorNome,
          whatsappGrupoJid,
          whatsappGrupoNome,
          status,
          observacoes, aniversario || null, tipoAniversario
        );
      }
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'salvar_cota') {
      const clienteId = String(body?.clienteId || '').trim();
      if (!clienteId) {
        return NextResponse.json({ error: 'Selecione o cliente da cota.' }, { status: 400 });
      }
      const idInformado = String(body?.id || '').trim();
      const id = idInformado || crypto.randomUUID();
      const vendedorId = String(body?.vendedorId || '').trim();
      const vendedorNome = String(body?.vendedorNome || '').trim();
      const administradoraId = String(body?.administradoraId || '').trim();
      const administradora = String(body?.administradora || '').trim();
      const tipoBem = String(body?.tipoBem || 'imovel').trim();
      const grupo = String(body?.grupo || '').trim();
      const cotaRaw = String(body?.cota || '').trim();
      const apelido = String(body?.apelido || '').trim();
      const whatsappGrupoJid = String(body?.whatsappGrupoJid || '').trim();
      const whatsappGrupoNome = String(body?.whatsappGrupoNome || '').trim();
      const valorCarta = Math.max(0, parseValorBR(body?.valorCarta) || 0);
      const valorParcela = Math.max(0, parseValorBR(body?.valorParcela) || 0);
      const diaVencimento = body.diaVencimento === '' ? 0 : Math.min(31, Math.max(1, Math.trunc(Number(body?.diaVencimento || 10))));
      const diaAssembleia = body.diaAssembleia === '' ? 0 : Math.min(31, Math.max(1, Math.trunc(Number(body?.diaAssembleia || 15))));
      const parcelasPagas = Math.max(0, Math.trunc(Number(body?.parcelasPagas || 0)));
      const prazoTotal = body.prazoTotal === '' ? 0 : Math.max(1, Math.trunc(Number(body?.prazoTotal || 180)));
      const comissaoPct = restrito ? 0 : Math.max(0, Math.min(20, parseValorBR(body?.comissaoPct) || 0));
      const comissaoParcelas = restrito ? 1 : Math.max(1, Math.min(24, Math.trunc(Number(body?.comissaoParcelas || 1))));
      const status = String(body?.status || 'ativa').trim();
      const observacoes = String(body?.observacoes || '').trim();

      const existe = idInformado
        ? await db.$queryRawUnsafe<any[]>(
            `SELECT id FROM consorcio_cotas WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
            id,
            donoId
          )
        : [];

      if (Array.isArray(existe) && existe.length > 0) {
        await db.$executeRawUnsafe(
          `UPDATE consorcio_cotas
             SET cliente_id = $1, vendedor_id = $2, vendedor_nome = $3, administradora_id = $4, administradora = $5,
                 tipo_bem = $6, grupo = $7, cota = $8, apelido = $9, whatsapp_grupo_jid = $10, whatsapp_grupo_nome = $11,
                 valor_carta = $12, valor_parcela = $13, dia_vencimento = $14, dia_assembleia = $15,
                 parcelas_pagas = $16, prazo_total = $17, comissao_pct = CASE WHEN $24 THEN comissao_pct ELSE $18 END,
                 comissao_parcelas = CASE WHEN $24 THEN comissao_parcelas ELSE $19 END,
                 status = $20, observacoes = $21, updated_at = NOW()
           WHERE id = $22 AND dono_user_id = $23`,
          clienteId,
          vendedorId,
          vendedorNome,
          administradoraId,
          administradora,
          tipoBem,
          grupo,
          cotaRaw,
          apelido,
          whatsappGrupoJid,
          whatsappGrupoNome,
          valorCarta,
          valorParcela,
          diaVencimento,
          diaAssembleia,
          parcelasPagas,
          prazoTotal,
          comissaoPct,
          comissaoParcelas,
          status,
          observacoes,
          id,
          donoId, restrito
        );
        return NextResponse.json({ ok: true, id, criadas: 0, atualizada: true });
      } else {
        // Suporta cadastro em lote: "088, 089, 090" cria 3 cotas idênticas de uma vez
        const codigosCota = cotaRaw
          .split(/[,;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const lista = codigosCota.length > 0 ? codigosCota.slice(0, 20) : [''];
        const idsCriados: string[] = [];

        for (let idx = 0; idx < lista.length; idx++) {
          const cod = lista[idx];
          const novoId = idx === 0 ? id : crypto.randomUUID();
          const apelidoItem =
            apelido && lista.length > 1 ? `${apelido} #${idx + 1}` : apelido;
          await db.$executeRawUnsafe(
            `INSERT INTO consorcio_cotas
              (id, dono_user_id, cliente_id, vendedor_id, vendedor_nome, administradora_id, administradora, tipo_bem, grupo, cota, apelido, whatsapp_grupo_jid, whatsapp_grupo_nome, valor_carta, valor_parcela, dia_vencimento, dia_assembleia, parcelas_pagas, prazo_total, comissao_pct, comissao_parcelas, status, observacoes, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,NOW(),NOW())`,
            novoId,
            donoId,
            clienteId,
            vendedorId,
            vendedorNome,
            administradoraId,
            administradora,
            tipoBem,
            grupo,
            cod,
            apelidoItem,
            whatsappGrupoJid,
            whatsappGrupoNome,
            valorCarta,
            valorParcela,
            diaVencimento,
            diaAssembleia,
            parcelasPagas,
            prazoTotal,
            comissaoPct,
            comissaoParcelas,
            status,
            observacoes
          );
          idsCriados.push(novoId);
        }
        return NextResponse.json({ ok: true, id: idsCriados[0], criadas: idsCriados.length });
      }
    }

    if (acao === 'completar_creditos') {
      if (!Array.isArray(body.linhas) || body.linhas.length > 5000) {
        return NextResponse.json({ error: 'Envie uma planilha de até 5.000 linhas.' }, { status: 400 });
      }
      const painel = await carregarPainelConsorcio(donoId);
      const itens = creditosParaCompletar(body.linhas, painel.cotas, painel.clientes);
      if (!itens.length || JSON.stringify(itens) !== JSON.stringify(body.conferidos)) {
        return NextResponse.json({ error: 'A carteira mudou. Atualize e confira os valores novamente.' }, { status: 409 });
      }
      const atualizadas = await db.$executeRawUnsafe(
        `UPDATE consorcio_cotas AS c SET valor_carta=v.valor, updated_at=NOW()
          FROM jsonb_to_recordset($2::jsonb) AS v(id text,cliente text,grupo text,cota text,valor numeric)
          WHERE c.dono_user_id=$1 AND c.id=v.id AND c.cliente_id=v.cliente
          AND c.grupo=v.grupo AND c.cota=v.cota AND c.valor_carta=0 AND c.status NOT IN ('cancelada','quitada')`,
        donoId, JSON.stringify(itens));
      return NextResponse.json({ ok: true, atualizadas });
    }

    if (acao === 'importar_carteira_lote') {
      const linhas = Array.isArray(body?.linhas) ? body.linhas.slice(0, 500) : [];
      if (linhas.length === 0) {
        return NextResponse.json({ error: 'Nenhuma linha válida para importar.' }, { status: 400 });
      }

      const painel = await carregarPainelConsorcio(donoId);
      const cliByCpf = new Map<string, string>();
      const cliByNome = new Map<string, string>();
      // Só a carteira do próprio usuário: o gestor vê a equipe no painel, mas a planilha dele não mexe no cliente do vendedor
      const clientesProprios = painel.clientes.filter((c) => !c.donoUserId || c.donoUserId === donoId);
      for (const c of clientesProprios) {
        const cpfD = somenteDigitos(c.cpfCnpj);
        if (cpfD.length >= 11) cliByCpf.set(cpfD, c.id);
        const nm = normalizarTextoConsorcio(c.nome);
        if (nm) cliByNome.set(nm, c.id);
      }

      const cotasExistentes = new Set<string>(
        painel.cotas.map(
          (ct) => `${ct.clienteId}:${normalizarCodigoCota(ct.grupo)}:${normalizarCodigoCota(ct.cota)}`
        )
      );

      let clientesCriados = 0;
      let clientesAtualizados = 0;
      let gruposVinculados = 0;
      let cotasCriadas = 0;
      let ignoradas = 0;
      const clientePorId = new Map(clientesProprios.map((c) => [c.id, c]));
      const atualizadosNestaImportacao = new Set<string>();

      for (const item of linhas) {
        const nome = String(item?.clienteNome || '').trim();
        if (!nome || nome.length < 2) {
          ignoradas++;
          continue;
        }
        const cpf = item?.cpfCnpj ? formatarCpfCnpj(String(item.cpfCnpj)) : '';
        const cpfDig = somenteDigitos(cpf);
        const tel = String(item?.telefone || '').trim();
        const email = String(item?.email || '').trim().toLowerCase();
        const nomeNorm = normalizarTextoConsorcio(nome);

        const grupoJid = /@g\.us$/.test(String(item?.grupoWhatsappJid || '')) ? String(item.grupoWhatsappJid) : '';
        const grupoNome = grupoJid ? String(item?.grupoWhatsappNome || '').trim().slice(0, 200) : '';

        let clienteId =
          (cpfDig.length >= 11 ? cliByCpf.get(cpfDig) : undefined) || cliByNome.get(nomeNorm);

        // Cliente já existe: completa só o que está em branco (nunca sobrescreve o que o consultor já cadastrou)
        if (clienteId && !atualizadosNestaImportacao.has(clienteId)) {
          const atual = clientePorId.get(clienteId);
          if (atual) {
            const novoCpf = !somenteDigitos(atual.cpfCnpj) && cpfDig.length >= 11 ? cpf : '';
            const novoTel = !somenteDigitos(atual.telefone || '') && tel ? tel : '';
            const novoEmail = !(atual.email || '').trim() && email ? email : '';
            const novoGrupo = !(atual.whatsappGrupoJid || '').trim() && grupoJid ? grupoJid : '';
            if (novoCpf || novoTel || novoEmail || novoGrupo) {
              await db.$executeRawUnsafe(
                `UPDATE consorcio_clientes SET
                   cpf_cnpj = CASE WHEN $3 <> '' THEN $3 ELSE cpf_cnpj END,
                   telefone = CASE WHEN $4 <> '' THEN $4 ELSE telefone END,
                   email = CASE WHEN $5 <> '' THEN $5 ELSE email END,
                   whatsapp_grupo_jid = CASE WHEN $6 <> '' THEN $6 ELSE whatsapp_grupo_jid END,
                   whatsapp_grupo_nome = CASE WHEN $6 <> '' THEN $7 ELSE whatsapp_grupo_nome END,
                   updated_at = NOW()
                 WHERE id = $1 AND dono_user_id = $2`,
                clienteId,
                donoId,
                novoCpf,
                novoTel,
                novoEmail,
                novoGrupo,
                grupoNome
              );
              clientesAtualizados++;
              if (novoGrupo) gruposVinculados++;
              if (novoCpf) cliByCpf.set(cpfDig, clienteId);
            }
            atualizadosNestaImportacao.add(clienteId);
          }
        }

        if (!clienteId) {
          clienteId = crypto.randomUUID();
          await db.$executeRawUnsafe(
            `INSERT INTO consorcio_clientes
              (id, dono_user_id, nome, cpf_cnpj, telefone, email, vendedor_id, vendedor_nome, whatsapp_grupo_jid, whatsapp_grupo_nome, status, observacoes, created_at, updated_at)
             VALUES ($1,$2,$3,$4,$5,$6,'','',$7,$8,'ativo','Importado via planilha',NOW(),NOW())`,
            clienteId,
            donoId,
            nome,
            cpf,
            tel,
            email,
            grupoJid,
            grupoNome
          );
          if (grupoJid) gruposVinculados++;
          atualizadosNestaImportacao.add(clienteId);
          if (cpfDig.length >= 11) cliByCpf.set(cpfDig, clienteId);
          if (nomeNorm) cliByNome.set(nomeNorm, clienteId);
          clientesCriados++;
        }

        const grupo = String(item?.grupo || '').trim();
        const cota = String(item?.cota || '').trim();
        if (!grupo && !cota && Number(item?.valorCarta || 0) <= 0) continue;

        const chaveCota = `${clienteId}:${normalizarCodigoCota(grupo)}:${normalizarCodigoCota(cota)}`;
        if (grupo && cota && cotasExistentes.has(chaveCota)) {
          ignoradas++;
          continue;
        }

        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_cotas
            (id, dono_user_id, cliente_id, vendedor_id, vendedor_nome, administradora_id, administradora, tipo_bem, grupo, cota, apelido, whatsapp_grupo_jid, whatsapp_grupo_nome, valor_carta, valor_parcela, dia_vencimento, dia_assembleia, parcelas_pagas, prazo_total, comissao_pct, comissao_parcelas, status, observacoes, created_at, updated_at)
           VALUES ($1,$2,$3,'','','',$4,$5,$6,$7,$8,'','',$9,$10,$11,$12,$13,$14,$15,$16,$17,'Importada via planilha',NOW(),NOW())`,
          crypto.randomUUID(),
          donoId,
          clienteId,
          String(item?.administradora || painel.config.consorciadoraNome || '').trim(),
          String(item?.tipoBem || 'imovel').trim(),
          grupo || 'A definir',
          cota || '001',
          String(item?.apelido || '').trim(),
          Math.max(0, Number(item?.valorCarta || 0)),
          Math.max(0, Number(item?.valorParcela || 0)),
          Math.min(31, Math.max(1, Math.trunc(Number(item?.diaVencimento || 10)))),
          Math.min(31, Math.max(1, Math.trunc(Number(item?.diaAssembleia || 15)))),
          Math.max(0, Math.trunc(Number(item?.parcelasPagas || 0))),
          Math.max(1, Math.trunc(Number(item?.prazoTotal || 180))),
          restrito ? 0 : Math.max(0, Math.min(20, Number(item?.comissaoPct || 0))),
          restrito ? 1 : Math.max(1, Math.min(24, Math.trunc(Number(item?.comissaoParcelas || 1)))),
          String(item?.status || 'ativa').trim()
        );
        cotasExistentes.add(chaveCota);
        cotasCriadas++;
      }

      return NextResponse.json({ ok: true, clientesCriados, clientesAtualizados, gruposVinculados, cotasCriadas, ignoradas });
    }

    if (acao === 'salvar_reuniao') {
      const leadNome = String(body?.leadNome || '').trim();
      const dataHoraIso = String(body?.dataHoraIso || '').trim();
      if (!leadNome || !dataHoraIso) {
        return NextResponse.json({ error: 'Informe o nome do lead e a data/hora da reunião.' }, { status: 400 });
      }
      const id = String(body?.id || '').trim() || crypto.randomUUID();
      const clienteId = String(body?.clienteId || '').trim();
      const leadTelefone = String(body?.leadTelefone || '').trim();
      const leadEmail = String(body?.leadEmail || '').trim().toLowerCase();
      const titulo = String(body?.titulo || '').trim() || `Conversa de Consórcio · ${leadNome}`;
      const tipoBemInteresse = String(body?.tipoBemInteresse || 'imovel').trim();
      const valorCartaInteresse = Math.max(0, parseValorBR(body?.valorCartaInteresse) || 0);
      const duracaoMin = Math.min(240, Math.max(15, Math.trunc(Number(body?.duracaoMin || 45))));
      const observacoes = String(body?.observacoes || '').trim();
      const gerarGoogleMeet = body?.gerarGoogleMeet !== false;
      const enviarWhatsapp = Boolean(body?.enviarWhatsapp);

      let meetLink = String(body?.meetLink || '').trim();
      let googleEventId = String(body?.googleEventId || '').trim();

      if (gerarGoogleMeet && !googleEventId) {
        const gRes = await criarEventoGoogleMeetUsuario({
          userId: donoId,
          titulo,
          dataHoraIso,
          duracaoMin,
          descricao: `Lead: ${leadNome}${leadTelefone ? ` | Tel: ${leadTelefone}` : ''}${valorCartaInteresse > 0 ? ` | Interesse: R$ ${valorCartaInteresse.toLocaleString('pt-BR')}` : ''}${observacoes ? `\n${observacoes}` : ''}`,
          attendeesEmails: leadEmail ? [leadEmail] : [],
          gerarMeet: true,
        });
        if (gRes) {
          googleEventId = gRes.eventId;
          meetLink = gRes.meetLink || meetLink;
        }
      }

      await db.$executeRawUnsafe(
        `INSERT INTO consorcio_reunioes
          (id, dono_user_id, cliente_id, lead_nome, lead_telefone, lead_email, titulo, tipo_bem_interesse, valor_carta_interesse, data_hora_iso, duracao_min, status, meet_link, google_event_id, observacoes, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'agendada',$12,$13,$14,NOW(),NOW())`,
        id,
        donoId,
        clienteId,
        leadNome,
        leadTelefone,
        leadEmail,
        titulo,
        tipoBemInteresse,
        valorCartaInteresse,
        dataHoraIso,
        duracaoMin,
        meetLink,
        googleEventId,
        observacoes
      );

      let whatsappEnviado = false;
      const telLimpo = somenteDigitos(leadTelefone);
      if (enviarWhatsapp && telLimpo.length >= 10) {
        const dataBr = dataHoraIso.slice(0, 10).split('-').reverse().join('/');
        const horaBr = dataHoraIso.slice(11, 16);
        const msgConvite =
          `Olá, ${leadNome}! Sua conversa de consórcio está agendada:\n\n` +
          `• *Assunto:* ${titulo}\n` +
          `• *Data:* ${dataBr} às ${horaBr}\n` +
          (meetLink ? `• *Link Google Meet:* ${meetLink}\n` : '') +
          `\nNos vemos lá! Qualquer imprevisto, pode avisar por aqui.`;
        const destino = telLimpo.startsWith('55') ? telLimpo : `55${telLimpo}`;
        const env = await sendBaileysLiveMessage(destino, msgConvite, { liberadoConsorcio: true }, ownerIdWhatsAppConsorcio(donoId)).catch(() => null);
        whatsappEnviado = Boolean(env?.sent || env?.queued);
      }

      return NextResponse.json({
        ok: true,
        id,
        meetLink,
        googleEventId,
        whatsappEnviado,
      });
    }

    if (acao === 'sincronizar_reuniao_google') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'ID da reunião obrigatório.' }, { status: 400 });
      const rows = await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM consorcio_reunioes WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );
      const r = Array.isArray(rows) ? rows[0] : null;
      if (!r) return NextResponse.json({ error: 'Reunião não encontrada.' }, { status: 404 });

      const gRes = await criarEventoGoogleMeetUsuario({
        userId: donoId,
        titulo: String(r.titulo || `Conversa · ${r.lead_nome}`),
        dataHoraIso: String(r.data_hora_iso || ''),
        duracaoMin: Number(r.duracao_min || 45),
        descricao: `Lead: ${r.lead_nome}${r.observacoes ? `\n${r.observacoes}` : ''}`,
        attendeesEmails: r.lead_email ? [String(r.lead_email)] : [],
        gerarMeet: true,
      });
      if (!gRes) {
        return NextResponse.json(
          { error: 'Google Agenda não conectado. Clique em "Conectar Google" no topo da tela.' },
          { status: 400 }
        );
      }
      await db.$executeRawUnsafe(
        `UPDATE consorcio_reunioes SET google_event_id = $1, meet_link = $2, updated_at = NOW() WHERE id = $3 AND dono_user_id = $4`,
        gRes.eventId,
        gRes.meetLink,
        id,
        donoId
      );
      return NextResponse.json({ ok: true, googleEventId: gRes.eventId, meetLink: gRes.meetLink });
    }

    if (acao === 'enviar_convite_reuniao') {
      const id = String(body?.id || '').trim();
      if (!id) return NextResponse.json({ error: 'ID da reunião obrigatório.' }, { status: 400 });
      const rows = await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM consorcio_reunioes WHERE id = $1 AND dono_user_id = $2 LIMIT 1`,
        id,
        donoId
      );
      const r = Array.isArray(rows) ? rows[0] : null;
      if (!r) return NextResponse.json({ error: 'Reunião não encontrada.' }, { status: 404 });

      const telLimpo = somenteDigitos(String(r.lead_telefone || ''));
      if (telLimpo.length < 10) {
        return NextResponse.json({ error: 'Lead sem telefone WhatsApp cadastrado.' }, { status: 400 });
      }
      const dataIso = String(r.data_hora_iso || '');
      const dataBr = dataIso.slice(0, 10).split('-').reverse().join('/');
      const horaBr = dataIso.slice(11, 16);
      const msgConvite =
        `Olá, ${r.lead_nome}! Passando para confirmar nossa conversa:\n\n` +
        `• *Assunto:* ${r.titulo}\n` +
        `• *Data:* ${dataBr} às ${horaBr}\n` +
        (r.meet_link ? `• *Link Google Meet:* ${r.meet_link}\n` : '') +
        `\nTe aguardo!`;
      const destino = telLimpo.startsWith('55') ? telLimpo : `55${telLimpo}`;
      const env = await sendBaileysLiveMessage(destino, msgConvite, { liberadoConsorcio: true }, ownerIdWhatsAppConsorcio(donoId)).catch(() => null);
      if (env?.sent || env?.queued) {
        return NextResponse.json({ ok: true, enviado: true });
      }
      const waMeUrl = `https://wa.me/${destino}?text=${encodeURIComponent(msgConvite)}`;
      return NextResponse.json({ ok: true, enviado: false, waMeUrl });
    }

    if (acao === 'disparar_resumo_matinal') {
      const r = await executarRotinaMatinalConsorcio(donoId, true);
      if (!r.enviado) {
        return NextResponse.json({ error: r.motivo || 'Não foi possível enviar o resumo matinal.' }, { status: 400 });
      }
      return NextResponse.json({ ok: true, enviado: true, mensagem: r.mensagem });
    }

    if (acao === 'disparar_avisos_assembleia') {
      // No ritmo anti-banimento pode levar horas: roda em segundo plano, registrada no banco para
      // recomeçar se o servidor reiniciar (na retomada, só para quem ainda não recebeu)
      const confirmados = body.confirmados;
      if (!confirmados || typeof confirmados !== 'object' || Array.isArray(confirmados) || !Object.keys(confirmados).length ||
          Object.values(confirmados).some(v => typeof v !== 'string' || !v)) {
        return NextResponse.json({ error: 'Confira os destinatários antes de enviar.' }, { status: 400 });
      }
      const r = rodarRodadaPersistida(filtroTipo ? `assembleia_tipo:${filtroTipo}:${donoId}` : `assembleia_manual:${donoId}`, () => executarAvisosAssembleiaConsorcio(donoId, 'manual', confirmados, filtroTipo), { confirmados });
      return NextResponse.json(r);
    }

    if (acao === 'listar_comunicados') {
      const [comunicados, destinos] = await Promise.all([
        listarComunicadosConsorcio(donoId),
        body?.comDestinos ? listarDestinosComunicado(donoId, filtroTipo) : Promise.resolve(null),
      ]);
      return NextResponse.json({ ok: true, comunicados, ...(destinos ? { destinos } : {}) });
    }

    if (acao === 'cancelar_comunicado') {
      const ok = await cancelarComunicadoConsorcio(donoId, String(body?.id || ''));
      if (!ok) return NextResponse.json({ ok: false, motivo: 'Este comunicado não está mais sendo enviado.' }, { status: 400 });
      return NextResponse.json({ ok: true });
    }

    if (acao === 'enviar_comunicado') {
      if (!Array.isArray(body.gruposJids) || !body.gruposJids.length || body.gruposJids.some((j: unknown) => typeof j !== 'string' || !j.trim())) {
        return NextResponse.json({ error: 'Confira os grupos antes de enviar.' }, { status: 400 });
      }
      const r = await enviarComunicadoConsorcio({
        filtroTipo,
        donoUserId: donoId,
        texto: String(body?.texto || ''),
        anexoDataUrl: String(body?.anexoDataUrl || ''),
        anexoNome: String(body?.anexoNome || ''),
        gruposJids: Array.isArray(body?.gruposJids) ? body.gruposJids.map((j: any) => String(j || '')) : [],
      });
      const { concluido: _emSegundoPlano, ...resposta } = r;
      if (!r.ok) return NextResponse.json(resposta, { status: 400 });
      return NextResponse.json(resposta);
    }

    if (acao === 'enviar_resultado_assembleia_imagem') {
      const imagemDataUrl = String(body?.imagemDataUrl || '').trim();
      const legenda = String(body?.legenda || '').trim();
      const filtroGrupo = String(body?.filtroGrupo || '').trim();
      const cotaContemplada = String(body?.cotaContemplada || '').trim();
      const semLegenda = Boolean(body?.semLegenda);
      const r = await enviarResultadoAssembleiaImagemConsorcio({
        gruposConfirmados: Array.isArray(body.gruposConfirmados) ? body.gruposConfirmados : [],
        donoUserId: donoId,
        imagemDataUrl,
        legenda,
        filtroGrupo, filtroTipo,
        cotaContemplada,
        semLegenda,
      });
      return NextResponse.json({ ok: true, ...r });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/consorcio:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar dados de consórcio.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureConsorcioTables();
    const donoId = (auth.session.titularConsorcio ?? auth.session.userId);
    const body = await request.json().catch(() => ({}));
    const entidade = String(body?.entidade || '').trim();
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    if (entidade === 'cliente_grupo') {
      await db.$executeRawUnsafe(
        `UPDATE consorcio_clientes
            SET whatsapp_grupo_jid = $1, whatsapp_grupo_nome = $2, updated_at = NOW()
          WHERE id = $3 AND dono_user_id = $4`,
        String(body?.whatsappGrupoJid || '').trim(),
        String(body?.whatsappGrupoNome || '').trim(),
        id,
        donoId
      );
      return NextResponse.json({ ok: true });
    }

    if (entidade === 'cota_status') {
      await db.$executeRawUnsafe(
        `UPDATE consorcio_cotas SET status = $1, updated_at = NOW() WHERE id = $2 AND dono_user_id = $3`,
        String(body?.status || 'ativa').trim(),
        id,
        donoId
      );
      return NextResponse.json({ ok: true });
    }

    if (entidade === 'reuniao_status') {
      await db.$executeRawUnsafe(
        `UPDATE consorcio_reunioes SET status = $1, updated_at = NOW() WHERE id = $2 AND dono_user_id = $3`,
        String(body?.status || 'agendada').trim(),
        id,
        donoId
      );
      return NextResponse.json({ ok: true });
    }

    if (entidade === 'conhecimento_zoe_ativo') {
      await db.$executeRawUnsafe(
        `UPDATE consorcio_zoe_conhecimento SET ativo = $1, updated_at = NOW() WHERE id = $2 AND dono_user_id = $3`,
        Boolean(body?.ativo),
        id,
        donoId
      );
      return NextResponse.json({ ok: true });
    }

    if (entidade === 'oferta_ativo') {
      await db.$executeRawUnsafe(
        `UPDATE consorcio_ofertas SET ativo = $1, updated_at = NOW() WHERE id = $2 AND dono_user_id = $3`,
        Boolean(body?.ativo),
        id,
        donoId
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Entidade inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/consorcio:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar registro.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureConsorcioTables();
    const donoId = (auth.session.titularConsorcio ?? auth.session.userId);
    const { searchParams } = new URL(request.url);
    const entidade = String(searchParams.get('entidade') || '').trim();
    const id = String(searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    if (entidade === 'cliente') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_cotas WHERE cliente_id = $1 AND dono_user_id = $2`, id, donoId);
      await db.$executeRawUnsafe(`DELETE FROM consorcio_clientes WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'cota') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_cotas WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'boleto') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_boletos WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'vendedor') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_vendedores WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'administradora') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_administradoras WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'reuniao') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_reunioes WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'conhecimento_zoe') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_zoe_conhecimento WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }
    if (entidade === 'oferta') {
      await db.$executeRawUnsafe(`DELETE FROM consorcio_ofertas WHERE id = $1 AND dono_user_id = $2`, id, donoId);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Entidade inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em DELETE /api/consorcio:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao excluir registro.' }, { status: 500 });
  }
}
