import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../../lib/api-auth';
import { captureError } from '../../../../../lib/sentry-helper';
import {
  carregarDadosClinica,
  ensureFinancasClinicaTables,
  executarAssistenteTheoPreenchimento,
  resolverContextoClinicaWeb,
  type ModoTheoClinica,
} from '../../../../../lib/financas-pessoais-clinica';
import { resolverStatusAssinaturaClinica } from '../../../../../lib/financas-pessoais-assinaturas';

export const dynamic = 'force-dynamic';

const MODOS_VALIDOS: ModoTheoClinica[] = ['consulta', 'paciente', 'evolucao', 'orcamento'];

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;

    const body = await request.json().catch(() => ({}));
    const modo = String(body?.modo || '').trim() as ModoTheoClinica;
    const texto = String(body?.texto || '').trim();

    if (!MODOS_VALIDOS.includes(modo)) {
      return NextResponse.json({ error: 'Modo inválido para o assistente Théo.' }, { status: 400 });
    }
    if (!texto || texto.length < 3) {
      return NextResponse.json({ error: 'Digite ou cole um texto para o Théo preencher.' }, { status: 400 });
    }

    await ensureFinancasClinicaTables();
    const ctx = await resolverContextoClinicaWeb(auth.session.userId);
    if (auth.session.role !== 'administrador') {
      const assin = await resolverStatusAssinaturaClinica(ctx.donoUserId).catch(() => null);
      if (assin?.bloqueado) {
        return NextResponse.json(
          { error: 'Assinatura do módulo Clínicas expirada. Efetue o pagamento para usar o Théo IA.', assinaturaExpirada: true },
          { status: 402 }
        );
      }
    }
    const dados = await carregarDadosClinica(ctx.allKeys, ctx.donoUserId);

    const resultado = await executarAssistenteTheoPreenchimento({
      modo,
      texto: texto.slice(0, 3000),
      nomeClinica: dados.config.nomeClinica,
      especialidade: dados.config.especialidade,
      profissionais: dados.profissionais.map((p) => ({
        id: p.id,
        nome: p.nome,
        especialidade: p.especialidade,
        valorPadrao: p.valorPadrao,
        duracaoPadraoMin: p.duracaoPadraoMin,
      })),
    });

    return NextResponse.json({
      ok: true,
      assistente: 'Théo',
      ...resultado,
    });
  } catch (error) {
    console.error('Erro em POST /api/financas-pessoais/clinica/theo:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao consultar o assistente Théo.' }, { status: 500 });
  }
}
