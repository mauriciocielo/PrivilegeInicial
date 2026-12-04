import { NextResponse } from 'next/server';
import crypto from 'crypto';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import { resolverChavesModuloWeb } from '../../../../lib/leo-compartilhamento';
import {
  calcularTotalOrcamentoClinica,
  carregarDadosClinica,
  clinicWhatsAppOwnerIdForUser,
  ensureFinancasClinicaTables,
  enviarWhatsAppClinica,
  montarMensagemConfirmacaoConsulta,
  normalizarItensOrcamentoClinica,
} from '../../../../lib/financas-pessoais-clinica';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasClinicaTables();
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'clinica');
    const dados = await carregarDadosClinica(allKeys, auth.session.userId);
    const whatsappOwnerIdSugerido = clinicWhatsAppOwnerIdForUser(auth.session.userId);

    return NextResponse.json({
      ok: true,
      whatsappOwnerIdSugerido,
      ...dados,
    });
  } catch (error) {
    console.error('Erro em GET /api/financas-pessoais/clinica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao carregar dados da clínica.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasClinicaTables();
    const { primaryKey, allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'clinica');
    const body = await request.json().catch(() => ({}));
    const acao = String(body?.acao || '').trim();
    const waOwnerSugerido = clinicWhatsAppOwnerIdForUser(auth.session.userId);

    if (acao === 'salvar_config') {
      const nomeClinica = String(body?.nomeClinica || '').trim().slice(0, 120) || 'Minha Clínica';
      const whatsappOwnerId = String(body?.whatsappOwnerId || waOwnerSugerido).trim().slice(0, 80) || waOwnerSugerido;
      const antecedencia = Math.min(72, Math.max(1, Math.trunc(Number(body?.antecedenciaLembreteHoras || 24))));

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_clinica_config
          (owner_key, user_id, nome_clinica, especialidade, registro_profissional, telefone_clinica, endereco,
           horario_funcionamento, convenios, telefones_equipe, whatsapp_owner_id, antecedencia_lembrete_horas, mensagem_boas_vindas, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
         ON CONFLICT (owner_key) DO UPDATE SET
           nome_clinica = EXCLUDED.nome_clinica,
           especialidade = EXCLUDED.especialidade,
           registro_profissional = EXCLUDED.registro_profissional,
           telefone_clinica = EXCLUDED.telefone_clinica,
           endereco = EXCLUDED.endereco,
           horario_funcionamento = EXCLUDED.horario_funcionamento,
           convenios = EXCLUDED.convenios,
           telefones_equipe = EXCLUDED.telefones_equipe,
           whatsapp_owner_id = EXCLUDED.whatsapp_owner_id,
           antecedencia_lembrete_horas = EXCLUDED.antecedencia_lembrete_horas,
           mensagem_boas_vindas = EXCLUDED.mensagem_boas_vindas,
           updated_at = NOW()`,
        primaryKey,
        auth.session.userId,
        nomeClinica,
        String(body?.especialidade || '').trim().slice(0, 100),
        String(body?.registroProfissional || '').trim().slice(0, 60),
        String(body?.telefoneClinica || '').trim().slice(0, 40),
        String(body?.endereco || '').trim().slice(0, 220),
        String(body?.horarioFuncionamento || 'Seg a Sex, 08:00 às 18:00').trim().slice(0, 140),
        String(body?.convenios || '').trim().slice(0, 250),
        String(body?.telefonesEquipe || '').trim().slice(0, 250),
        whatsappOwnerId,
        antecedencia,
        String(body?.mensagemBoasVindas || '').trim().slice(0, 400)
      );
      return NextResponse.json({ ok: true, whatsappOwnerId });
    }

    if (acao === 'criar_paciente') {
      const nome = String(body?.nome || '').trim().slice(0, 120);
      if (!nome) {
        return NextResponse.json({ error: 'Informe o nome do paciente.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_clinica_pacientes
          (id, owner_key, user_id, nome, telefone, cpf, data_nascimento, convenio, numero_carteirinha, alergias, observacoes_clinicas, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'ativo', NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        nome,
        String(body?.telefone || '').trim().slice(0, 30),
        String(body?.cpf || '').trim().slice(0, 20),
        String(body?.dataNascimento || '').trim().slice(0, 10),
        String(body?.convenio || '').trim().slice(0, 80),
        String(body?.numeroCarteirinha || '').trim().slice(0, 60),
        String(body?.alergias || '').trim().slice(0, 200),
        String(body?.observacoesClinicas || '').trim().slice(0, 500)
      );
      return NextResponse.json({ ok: true, id });
    }

    if (acao === 'criar_consulta') {
      const pacienteNome = String(body?.pacienteNome || '').trim().slice(0, 120);
      const dataHoraIso = String(body?.dataHoraIso || '').trim().slice(0, 16);
      if (!pacienteNome || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(dataHoraIso)) {
        return NextResponse.json({ error: 'Informe paciente e data/hora da consulta.' }, { status: 400 });
      }

      const id = crypto.randomUUID();
      const pacienteTelefone = String(body?.pacienteTelefone || '').trim().slice(0, 30);
      const profissional = String(body?.profissional || '').trim().slice(0, 100);
      const procedimento = String(body?.procedimento || 'Consulta').trim().slice(0, 120);
      const duracaoMin = Math.min(240, Math.max(10, Math.trunc(Number(body?.duracaoMin || 40))));
      const valor = Math.max(0, Number(body?.valor || 0));
      const status = ['agendada', 'confirmada', 'solicitada', 'em_atendimento', 'realizada', 'remarcar', 'cancelada', 'faltou'].includes(
        String(body?.status)
      )
        ? String(body.status)
        : 'agendada';
      const pagamentoStatus = ['pendente', 'pago', 'convenio'].includes(String(body?.pagamentoStatus))
        ? String(body.pagamentoStatus)
        : 'pendente';

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_clinica_consultas
          (id, owner_key, user_id, paciente_id, paciente_nome, paciente_telefone, profissional, procedimento,
           data_hora_iso, duracao_min, valor, convenio, status, pagamento_status, observacoes, origem, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'painel', NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.pacienteId || '').trim(),
        pacienteNome,
        pacienteTelefone,
        profissional,
        procedimento,
        dataHoraIso,
        duracaoMin,
        valor,
        String(body?.convenio || '').trim().slice(0, 80),
        status,
        pagamentoStatus,
        String(body?.observacoes || '').trim().slice(0, 400)
      );

      let envioConfirmacao: { enviado: boolean; via: string; linkWaMe: string } | null = null;
      if (body?.enviarConfirmacaoWhatsapp && pacienteTelefone) {
        const dados = await carregarDadosClinica(allKeys, auth.session.userId);
        const msg = montarMensagemConfirmacaoConsulta({
          nomeClinica: dados.config.nomeClinica,
          pacienteNome,
          profissional: profissional || undefined,
          procedimento,
          dataHoraIso,
          endereco: dados.config.endereco || undefined,
        });
        envioConfirmacao = await enviarWhatsAppClinica({
          telefone: pacienteTelefone,
          mensagem: msg,
          whatsappOwnerId: dados.config.whatsappOwnerId || waOwnerSugerido,
        });
        if (envioConfirmacao.enviado) {
          await db.$executeRawUnsafe(
            `UPDATE financas_pessoais_clinica_consultas SET lembrete_24h_enviado = TRUE WHERE id = $1`,
            id
          );
        }
      }

      return NextResponse.json({ ok: true, id, envioConfirmacao });
    }

    if (acao === 'enviar_confirmacao_consulta') {
      const consultaId = String(body?.consultaId || '').trim();
      if (!consultaId) return NextResponse.json({ error: 'Consulta obrigatória.' }, { status: 400 });

      const rows = await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM financas_pessoais_clinica_consultas WHERE id = $1 AND owner_key = ANY($2::text[]) LIMIT 1`,
        consultaId,
        allKeys
      );
      const c = rows[0];
      if (!c) return NextResponse.json({ error: 'Consulta não encontrada.' }, { status: 404 });
      if (!String(c.paciente_telefone || '').trim()) {
        return NextResponse.json({ error: 'Paciente sem telefone cadastrado para enviar WhatsApp.' }, { status: 400 });
      }

      const dados = await carregarDadosClinica(allKeys, auth.session.userId);
      const msg = montarMensagemConfirmacaoConsulta({
        nomeClinica: dados.config.nomeClinica,
        pacienteNome: String(c.paciente_nome || 'Paciente'),
        profissional: String(c.profissional || ''),
        procedimento: String(c.procedimento || 'Consulta'),
        dataHoraIso: String(c.data_hora_iso || ''),
        endereco: dados.config.endereco || undefined,
      });

      const envio = await enviarWhatsAppClinica({
        telefone: String(c.paciente_telefone),
        mensagem: msg,
        whatsappOwnerId: dados.config.whatsappOwnerId || waOwnerSugerido,
      });

      if (envio.enviado) {
        await db.$executeRawUnsafe(
          `UPDATE financas_pessoais_clinica_consultas SET lembrete_24h_enviado = TRUE, updated_at = NOW() WHERE id = $1`,
          consultaId
        );
      }
      return NextResponse.json({ ok: true, ...envio });
    }

    if (acao === 'criar_orcamento') {
      const titulo = String(body?.titulo || '').trim().slice(0, 140);
      if (!titulo) {
        return NextResponse.json({ error: 'Informe o título do orçamento/plano de tratamento.' }, { status: 400 });
      }
      const itens = normalizarItensOrcamentoClinica(body?.itens);
      if (itens.length === 0) {
        return NextResponse.json({ error: 'Adicione ao menos um procedimento ou item ao orçamento.' }, { status: 400 });
      }
      const desconto = Math.max(0, Number(body?.desconto || 0));
      const valorTotal = calcularTotalOrcamentoClinica(itens, desconto);
      const id = crypto.randomUUID();

      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_clinica_orcamentos
          (id, owner_key, user_id, paciente_id, paciente_nome, paciente_telefone, titulo, profissional,
           itens_json, desconto, valor_total, validade, observacoes, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'rascunho', NOW(), NOW())`,
        id,
        primaryKey,
        auth.session.userId,
        String(body?.pacienteId || '').trim(),
        String(body?.pacienteNome || '').trim().slice(0, 120),
        String(body?.pacienteTelefone || '').trim().slice(0, 30),
        titulo,
        String(body?.profissional || '').trim().slice(0, 100),
        JSON.stringify(itens),
        desconto,
        valorTotal,
        String(body?.validade || '').trim().slice(0, 10),
        String(body?.observacoes || '').trim().slice(0, 400)
      );

      return NextResponse.json({ ok: true, id, valorTotal });
    }

    if (acao === 'criar_evolucao') {
      const pacienteId = String(body?.pacienteId || '').trim();
      const queixaConduta = String(body?.queixaConduta || '').trim().slice(0, 2000);
      if (!pacienteId || !queixaConduta) {
        return NextResponse.json({ error: 'Selecione o paciente e informe a evolução clínica.' }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.$executeRawUnsafe(
        `INSERT INTO financas_pessoais_clinica_evolucoes
          (id, owner_key, paciente_id, consulta_id, data, profissional, queixa_conduta, receita_ou_orientacao, proximo_retorno, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
        id,
        primaryKey,
        pacienteId,
        String(body?.consultaId || '').trim(),
        String(body?.data || new Date().toISOString().slice(0, 10)).slice(0, 10),
        String(body?.profissional || '').trim().slice(0, 100),
        queixaConduta,
        String(body?.receitaOuOrientacao || '').trim().slice(0, 1000),
        String(body?.proximoRetorno || '').trim().slice(0, 10)
      );
      return NextResponse.json({ ok: true, id });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/clinica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao salvar registro da clínica.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasClinicaTables();
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'clinica');
    const body = await request.json().catch(() => ({}));
    const entidade = String(body?.entidade || '').trim();
    const id = String(body?.id || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    if (entidade === 'consulta') {
      const sets: string[] = ['updated_at = NOW()'];
      const vals: any[] = [id, allKeys];
      let idx = 3;

      if (body?.status !== undefined) {
        const st = String(body.status);
        if (['agendada', 'confirmada', 'solicitada', 'em_atendimento', 'realizada', 'remarcar', 'cancelada', 'faltou'].includes(st)) {
          sets.push(`status = $${idx++}`);
          vals.push(st);
        }
      }
      if (body?.pagamentoStatus !== undefined) {
        const pg = String(body.pagamentoStatus);
        if (['pendente', 'pago', 'convenio'].includes(pg)) {
          sets.push(`pagamento_status = $${idx++}`);
          vals.push(pg);
        }
      }
      if (body?.dataHoraIso !== undefined && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(body.dataHoraIso))) {
        sets.push(`data_hora_iso = $${idx++}`);
        vals.push(String(body.dataHoraIso).slice(0, 16));
      }
      if (body?.observacoes !== undefined) {
        sets.push(`observacoes = $${idx++}`);
        vals.push(String(body.observacoes || '').trim().slice(0, 400));
      }

      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_clinica_consultas SET ${sets.join(', ')} WHERE id = $1 AND owner_key = ANY($2::text[])`,
        ...vals
      );
      return NextResponse.json({ ok: true });
    }

    if (entidade === 'paciente') {
      const nome = String(body?.nome || '').trim().slice(0, 120);
      if (!nome) return NextResponse.json({ error: 'Nome obrigatório.' }, { status: 400 });
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_clinica_pacientes
         SET nome = $3, telefone = $4, convenio = $5, alergias = $6, observacoes_clinicas = $7, status = $8, updated_at = NOW()
         WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys,
        nome,
        String(body?.telefone || '').trim().slice(0, 30),
        String(body?.convenio || '').trim().slice(0, 80),
        String(body?.alergias || '').trim().slice(0, 200),
        String(body?.observacoesClinicas || '').trim().slice(0, 500),
        body?.status === 'inativo' ? 'inativo' : 'ativo'
      );
      return NextResponse.json({ ok: true });
    }

    if (entidade === 'orcamento') {
      const status = ['rascunho', 'enviado', 'aprovado', 'revisao'].includes(String(body?.status))
        ? String(body.status)
        : 'rascunho';
      await db.$executeRawUnsafe(
        `UPDATE financas_pessoais_clinica_orcamentos SET status = $3, updated_at = NOW() WHERE id = $1 AND owner_key = ANY($2::text[])`,
        id,
        allKeys,
        status
      );
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Entidade inválida.' }, { status: 400 });
  } catch (error) {
    console.error('Erro em PATCH /api/financas-pessoais/clinica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao atualizar registro da clínica.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    await ensureFinancasClinicaTables();
    const { allKeys } = await resolverChavesModuloWeb(auth.session.userId, 'clinica');
    const url = new URL(request.url);
    const entidade = String(url.searchParams.get('entidade') || '').trim();
    const id = String(url.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ error: 'ID obrigatório.' }, { status: 400 });

    const tabela =
      entidade === 'paciente'
        ? 'financas_pessoais_clinica_pacientes'
        : entidade === 'consulta'
          ? 'financas_pessoais_clinica_consultas'
          : entidade === 'orcamento'
            ? 'financas_pessoais_clinica_orcamentos'
            : entidade === 'evolucao'
              ? 'financas_pessoais_clinica_evolucoes'
              : null;

    if (!tabela) return NextResponse.json({ error: 'Entidade inválida.' }, { status: 400 });

    await db.$executeRawUnsafe(`DELETE FROM ${tabela} WHERE id = $1 AND owner_key = ANY($2::text[])`, id, allKeys);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Erro em DELETE /api/financas-pessoais/clinica:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao excluir registro da clínica.' }, { status: 500 });
  }
}
