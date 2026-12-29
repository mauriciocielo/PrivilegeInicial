import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import db from '../../../../lib/prisma';
import { requireAuth } from '../../../../lib/api-auth';
import { acessoEmissaoNegado } from '../../../../lib/nfse/servidor';
import { conciliarItem, podeRetomar, validarFila, type ItemLote, type EstadoItem, type ResumoLote } from '../../../../lib/nfse/lote-persistido';
import { POST as emitir } from '../emitir/route';
import type { NfsE } from '../../../../lib/store';

const erro = (error: string, status = 409) => NextResponse.json({ error, incerto: true }, { status });
let pronta = false;
async function criarTabela() {
  if (pronta) return;
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS nfse_lote_itens (
  empresa TEXT NOT NULL, usuario TEXT NOT NULL, ambiente TEXT NOT NULL, lote TEXT NOT NULL,
  ordem INT NOT NULL, nota_id TEXT NOT NULL, nota JSONB NOT NULL, estado TEXT NOT NULL DEFAULT 'pendente',
  historico JSONB NOT NULL DEFAULT '[]', tentativa TEXT, criado TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY(empresa,usuario,ambiente,lote,nota_id)
  )`);
  await db.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS nfse_lote_reserva
    ON nfse_lote_itens (empresa,ambiente,nota_id) WHERE estado IN ('pendente','enviando','incerta')`);
  pronta = true;
}

const evento = (estado: EstadoItem, mensagem: string) =>
  JSON.stringify([{ data: new Date().toISOString(), estado, mensagem: mensagem.slice(0, 1500) }]);

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (auth.error) return auth.error;
    const body = await request.json();
    const empresa = String(body.empresaId || '');
    if (!empresa) return erro('Selecione a empresa.', 400);
    const negado = await acessoEmissaoNegado(auth.session, empresa);
    if (negado) return negado;
    const cfg = await db.nfseConfig.findUnique({ where: { empresaId: empresa }, select: { ambiente: true } });
    if (!cfg || body.ambiente !== cfg.ambiente) return erro('O ambiente mudou. Reabra o emissor.');
    const escopo = [empresa, auth.session.userId, cfg.ambiente];
    await criarTabela();
    if (body.acao === 'criar') {
      const itens: NfsE[] = body.itens;
      if (!validarFila(itens, empresa)) return erro('Revise a seleção de rascunhos. Limite de 1.000 por lote.', 400);
      const id = randomUUID();
      try {
        await db.$executeRawUnsafe(`INSERT INTO nfse_lote_itens (empresa,usuario,ambiente,lote,ordem,nota_id,nota)
        SELECT $1,$2,$3,$4,pos::int,valor->>'id',valor FROM jsonb_array_elements($5::jsonb)
        WITH ORDINALITY AS fila(valor,pos)`, ...escopo, id, JSON.stringify(itens));
      } catch (e) {
        const causa = e as { code?: string; meta?: { code?: string } };
        if (causa.code === '23505' || causa.meta?.code === '23505') return erro('Rascunho já reservado. Retome o lote existente.');
        throw e;
      }
      return NextResponse.json({ id });
    }
    const lote = String(body.lote || '');
    const condicao = 'empresa=$1 AND usuario=$2 AND ambiente=$3';
    if (body.acao === 'consultar') {
      const lotes = await db.$queryRawUnsafe<ResumoLote[]>(`SELECT lote AS id,min(criado) AS criado,
        count(*)::int AS total, count(*) FILTER (WHERE estado IN ('pendente','incerta','enviando'))::int AS pendentes
        FROM nfse_lote_itens WHERE ${condicao} GROUP BY lote ORDER BY min(criado) DESC LIMIT 100`, ...escopo);
      const id = lote || lotes.find(l => l.pendentes)?.id || lotes[0]?.id;
      const itens = id ? await db.$queryRawUnsafe<ItemLote[]>(`SELECT nota,historico,
        CASE WHEN estado='enviando' AND atualizado < now()-interval '5 minutes' THEN 'incerta' ELSE estado END AS estado
        FROM nfse_lote_itens WHERE ${condicao} AND lote=$4 ORDER BY ordem`, ...escopo, id) : [];
      const notas = itens.length ? await db.nfsE.findMany({
        where: { empresaId: empresa, id: { in: itens.map(i => i.nota.id) } },
        select: { id: true, empresaId: true, numero: true, status: true, chaveAcesso: true,
          tomadorCnpjCpf: true, valorServicos: true, dataCompetencia: true, discriminacao: true },
      }) : [];
      const atuais = new Map(notas.map(n => [n.id, n]));
      const conciliados = itens.map(i => conciliarItem(i, atuais.get(i.nota.id) as Partial<NfsE> | undefined));
      const mudancas = conciliados.flatMap((i, k) => podeRetomar(itens[k]) && !podeRetomar(i)
        ? [{ chave: i.nota.id, destino: i.estado }] : []);
      if (mudancas.length) {
        await db.$executeRawUnsafe(`UPDATE nfse_lote_itens SET estado=m.destino, atualizado=now()
          FROM jsonb_to_recordset($5::jsonb) AS m(chave text,destino text)
          WHERE ${condicao} AND lote=$4 AND nota_id=m.chave AND (estado IN ('pendente','incerta')
          OR (estado='enviando' AND atualizado < now()-interval '5 minutes'))`,
          ...escopo, id, JSON.stringify(mudancas));
        const resumo = lotes.find(l => l.id === id);
        if (resumo) resumo.pendentes = conciliados.filter(i => podeRetomar(i) || i.estado === 'enviando').length;
      }
      return NextResponse.json({ lotes, atual: itens.length ? { id, criado: lotes.find(l => l.id === id)?.criado,
        itens: conciliados } : null });
    }
    if (body.acao !== 'transmitir' || !lote || !body.notaId) return erro('Operação inválida.', 400);
    const chave = [...escopo, lote, String(body.notaId)];
    const tentativa = randomUUID();
    const filtro = condicao + ' AND lote=$4 AND nota_id=$5';
    // A reserva é atômica, inclusive entre abas. Uma reserva abandonada exige nova confirmação.
    const [item] = await db.$queryRawUnsafe<ItemLote[]>(`UPDATE nfse_lote_itens SET estado='enviando',
      tentativa=$6, atualizado=now(), historico=historico || $7::jsonb WHERE ${filtro}
      AND (estado IN ('pendente','incerta') OR (estado='enviando' AND atualizado < now()-interval '5 minutes'))
      RETURNING nota,estado,historico`, ...chave, tentativa, evento('enviando','Transmissão solicitada'));
    if (!item) return erro('Nota já processada ou em andamento. Atualize o lote.');
    const salvar = (estado: EstadoItem, mensagem: string) => db.$executeRawUnsafe(
      `UPDATE nfse_lote_itens SET estado=$7, atualizado=now(), historico=historico || $8::jsonb
        WHERE ${filtro} AND tentativa=$6`, ...chave, tentativa, estado, evento(estado, mensagem));
    const nota = item.nota;
    const atual = await db.nfsE.findUnique({ where: { id: nota.id } });
    if (atual && atual.empresaId !== empresa) {
      await salvar('revisar', 'Rascunho indisponível.');
      return erro('Rascunho indisponível.');
    }
    const estado = conciliarItem({ ...item, estado: 'pendente' }, (atual ?? undefined) as Partial<NfsE> | undefined);
    if (!podeRetomar(estado)) {
      await salvar(estado.estado, 'A nota mudou desde a criação do lote. Confira no painel.');
      return erro('A nota mudou. Atualize o lote antes de continuar.');
    }
    const duplicada = await db.$queryRawUnsafe<{id:string}[]>(`SELECT id FROM "NfsE"
      WHERE "empresaId"=$1 AND ambiente=$2 AND status='emitida' AND "chaveAcesso" <> ''
      AND "dataCompetencia"=$3 AND abs("valorServicos"-$4::numeric)<0.005
      AND regexp_replace("tomadorCnpjCpf",'[^0-9]','','g')=$5
      AND regexp_replace("prestadorCnpj",'[^0-9]','','g')=$6 LIMIT 1`,
      empresa, cfg.ambiente, nota.dataCompetencia, nota.valorServicos,
      String(nota.tomadorCnpjCpf || '').replace(/\D/g, ''), String(nota.prestadorCnpj || '').replace(/\D/g, ''));
    if (duplicada.length) {
      const mensagem = 'Já existe nota autorizada com mesmo tomador, competência e valor. Revise a emissão.';
      await salvar('revisar', mensagem);
      return erro(mensagem);
    }
    const resposta = await emitir(new Request(request.url, { method: 'POST',
      headers: { cookie: request.headers.get('cookie') || '', 'Content-Type': 'application/json' },
      body: JSON.stringify({ empresaId: empresa, nota, ambienteLote: cfg.ambiente, ibsCbs: body.ibsCbs,
        enviarWhatsappEmissor: body.enviarWhatsappEmissor, whatsappEmissor: body.whatsappEmissor,
        tomadorWhatsapp: nota.tomadorTelefone || '' }) }));
    const d = await resposta.clone().json().catch(() => ({}));
    const autorizada = resposta.ok && d.nota?.status === 'emitida' && d.nota.chaveAcesso;
    const resultado = autorizada ? 'autorizada' : resposta.status === 422 && !d.incerto ? 'rejeitada' : 'incerta';
    await salvar(resultado, autorizada ? 'NFS-e ' + d.nota.numero : d.error || 'Sem confirmação da emissão.');
    if (resultado === 'incerta') return erro(d.error || 'Sem confirmação da emissão.', resposta.ok ? 502 : resposta.status);
    return resposta;
  } catch {
    return erro('Falha ao processar o lote. Atualize o histórico antes de continuar.', 503);
  }
}
