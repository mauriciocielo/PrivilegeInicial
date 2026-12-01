import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { captureError } from '../../../../lib/sentry-helper';
import {
  idsEmpresasDoEscritorio,
  obterBrandingDaEmpresa,
  obterEscritorioDoUsuario,
} from '../../../../lib/nfse/escritorios-terceiros';
import { obterTetoMeiPorAno } from '../../../../lib/financas-pessoais-premium';
import { sendBaileysLiveMessage } from '../../../../lib/baileys-manager';
import { encontrarSessaoAdminPorNumero } from '../../../../lib/nfse/enviar-whatsapp-nfse';

export const dynamic = 'force-dynamic';

let tabelaEnviosGarantida = false;

async function ensureFechamentoEnviosTable() {
  if (tabelaEnviosGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS escritorio_fechamento_whatsapp_envios (
      empresa_id TEXT NOT NULL,
      competencia TEXT NOT NULL,
      telefone TEXT NOT NULL,
      notas_qtd INTEGER NOT NULL DEFAULT 0,
      faturamento_mes NUMERIC(14,2) NOT NULL DEFAULT 0,
      enviado_em TIMESTAMP NOT NULL DEFAULT NOW(),
      PRIMARY KEY (empresa_id, competencia)
    )
  `);
  tabelaEnviosGarantida = true;
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

function competenciaMesAnterior(): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function normalizarFoneBr(raw: string): string {
  const dig = String(raw || '').replace(/\D/g, '');
  if (dig.length < 10) return '';
  return dig.startsWith('55') ? dig : `55${dig}`;
}

async function executarDisparoFechamento(params: {
  competencia: string;
  escritorioFiltroId?: string | null;
  dryRun?: boolean;
}) {
  await ensureFechamentoEnviosTable();
  const { competencia, escritorioFiltroId, dryRun } = params;
  const anoComp = Number(competencia.slice(0, 4)) || new Date().getFullYear();
  const tetoMei = obterTetoMeiPorAno(anoComp).tetoAnual;

  const idsPermitidos = escritorioFiltroId ? await idsEmpresasDoEscritorio(escritorioFiltroId) : null;
  if (idsPermitidos && idsPermitidos.length === 0) {
    return { enviados: 0, ignorados: 0, detalhes: [] as any[] };
  }

  const empresas = await db.empresa.findMany({
    where: idsPermitidos ? { id: { in: idsPermitidos } } : { nfseConfig: { isNot: null } },
    select: {
      id: true,
      razaoSocial: true,
      nomeFantasia: true,
      cnpj: true,
      telefone: true,
      nfseConfig: { select: { opSimpNac: true } },
    },
    take: 250,
  });

  const ownerWhatsId = await encontrarSessaoAdminPorNumero('46999800010').catch(() => null);
  let enviados = 0;
  let ignorados = 0;
  const detalhes: Array<{ empresa: string; telefone: string; status: string; notas: number; total: number }> = [];

  for (const emp of empresas) {
    const fone = normalizarFoneBr(emp.telefone || '');
    if (!fone) {
      ignorados++;
      continue;
    }

    const jaEnviado = await db.$queryRawUnsafe<any[]>(
      `SELECT 1 FROM escritorio_fechamento_whatsapp_envios WHERE empresa_id = $1 AND competencia = $2 LIMIT 1`,
      emp.id,
      competencia
    );
    if (jaEnviado[0]) {
      ignorados++;
      continue;
    }

    const [notasMes, notasAno] = await Promise.all([
      db.nfsE.findMany({
        where: {
          empresaId: emp.id,
          status: 'autorizada',
          OR: [{ dataCompetencia: { startsWith: competencia } }, { dataEmissao: { startsWith: competencia } }],
        },
        select: { valorServicos: true },
      }),
      db.nfsE.findMany({
        where: {
          empresaId: emp.id,
          status: 'autorizada',
          dataEmissao: { startsWith: `${anoComp}-` },
        },
        select: { valorServicos: true },
      }),
    ]);

    const qtdMes = notasMes.length;
    const totalMes = Math.round(notasMes.reduce((acc, n) => acc + Number(n.valorServicos || 0), 0) * 100) / 100;
    const totalAno = Math.round(notasAno.reduce((acc, n) => acc + Number(n.valorServicos || 0), 0) * 100) / 100;
    if (qtdMes === 0) {
      ignorados++;
      continue;
    }

    const branding = await obterBrandingDaEmpresa(emp.id);
    const nomeEscritorio = branding?.nome || 'Privilege Contabilidade';
    const ehMei = emp.nfseConfig?.opSimpNac === 2;
    const pctMei = tetoMei > 0 ? Math.round((totalAno / tetoMei) * 1000) / 10 : 0;

    const linhas = [
      `📊 *Fechamento Fiscal Automático — ${competencia}*`,
      `🏢 *${emp.nomeFantasia || emp.razaoSocial}* (${emp.cnpj})`,
      ``,
      `• *NFS-e emitidas no mês:* ${qtdMes} nota(s)`,
      `• *Faturamento de serviços:* *${fmtBRL(totalMes)}*`,
      `• *Acumulado no ano (${anoComp}):* ${fmtBRL(totalAno)}`,
      ehMei
        ? `• 🌡️ *Termômetro MEI (${anoComp}):* *${pctMei}%* do teto de ${fmtBRL(tetoMei)}${pctMei >= 80 ? ' ⚠️ Atenção ao limite!' : ' ✅'}`
        : null,
      ``,
      `🎙️ *Precisa emitir uma nova NFS-e?* Basta responder aqui mesmo por áudio ou texto (ex.: _"Emitir nota de R$ 1.500 pro CNPJ X referente a consultoria"_).`,
      ``,
      `_${nomeEscritorio}${branding?.telefone ? ` · ${branding.telefone}` : ''}_`,
    ].filter(Boolean);

    const texto = linhas.join('\n');

    if (dryRun) {
      detalhes.push({ empresa: emp.nomeFantasia || emp.razaoSocial, telefone: fone, status: 'dry_run', notas: qtdMes, total: totalMes });
      enviados++;
      continue;
    }

    if (ownerWhatsId) {
      try {
        await sendBaileysLiveMessage(fone, texto, undefined, ownerWhatsId);
        await db.$executeRawUnsafe(
          `INSERT INTO escritorio_fechamento_whatsapp_envios (empresa_id, competencia, telefone, notas_qtd, faturamento_mes, enviado_em)
           VALUES ($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (empresa_id, competencia) DO NOTHING`,
          emp.id,
          competencia,
          fone,
          qtdMes,
          totalMes
        );
        enviados++;
        detalhes.push({ empresa: emp.nomeFantasia || emp.razaoSocial, telefone: fone, status: 'enviado', notas: qtdMes, total: totalMes });
      } catch {
        detalhes.push({ empresa: emp.nomeFantasia || emp.razaoSocial, telefone: fone, status: 'erro_envio', notas: qtdMes, total: totalMes });
      }
    } else {
      detalhes.push({ empresa: emp.nomeFantasia || emp.razaoSocial, telefone: fone, status: 'sem_sessao_whatsapp', notas: qtdMes, total: totalMes });
    }
  }

  return { competencia, enviados, ignorados, detalhes };
}

/**
 * GET /api/cron/escritorio-fechamento-whatsapp
 * Executado via Cron (ex.: todo dia 1º às 09h) com CRON_SECRET.
 */
export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
    }
    const url = new URL(request.url);
    const competencia = url.searchParams.get('competencia') || competenciaMesAnterior();
    const dryRun = url.searchParams.get('dryRun') === '1';

    const resultado = await executarDisparoFechamento({ competencia, dryRun });
    return NextResponse.json({ ok: true, ...resultado });
  } catch (error) {
    console.error('Erro em GET /api/cron/escritorio-fechamento-whatsapp:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro no piloto automático de fechamento.' }, { status: 500 });
  }
}

/**
 * POST /api/cron/escritorio-fechamento-whatsapp
 * Disparo sob demanda pelo próprio Contador Parceiro (restrito apenas às empresas do escritório dele) ou Admin.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    if (auth.session.role === 'cliente') {
      return NextResponse.json({ error: 'Acesso restrito.' }, { status: 403 });
    }

    const vinculo = await obterEscritorioDoUsuario(auth.session.userId);
    if (vinculo && (!vinculo.ativo || vinculo.papel !== 'admin_escritorio')) {
      return NextResponse.json({ error: 'Apenas o administrador do escritório pode disparar o fechamento.' }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const competencia =
      typeof body?.competencia === 'string' && /^\d{4}-\d{2}$/.test(body.competencia)
        ? body.competencia
        : competenciaMesAnterior();
    const dryRun = Boolean(body?.dryRun);

    const resultado = await executarDisparoFechamento({
      competencia,
      escritorioFiltroId: vinculo ? vinculo.escritorioId : null,
      dryRun,
    });
    return NextResponse.json({ ok: true, ...resultado });
  } catch (error) {
    console.error('Erro em POST /api/cron/escritorio-fechamento-whatsapp:', error);
    captureError(error);
    return NextResponse.json({ error: 'Erro ao disparar fechamento mensal.' }, { status: 500 });
  }
}
