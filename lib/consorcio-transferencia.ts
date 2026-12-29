import { createHash, randomUUID } from 'node:crypto';
import { normalizarCodigoCota, normalizarTextoConsorcio, ownerIdWhatsAppConsorcio, somenteDigitos } from './consorcio-utils';

export type BancoTransferencia = (sql: string, args?: unknown[]) => Promise<Record<string, any>[]>;
export class TransferenciaRecusada extends Error {}
export interface ContaCarteira {
  id: string; empresa: string; nome: string; usuario: string; gestor: string;
}
interface Vendedor { id: string; origem: string; nome: string; clientes: number }
export interface CatalogoTransferencia {
  contas: ContaCarteira[];
  vendedores: Vendedor[];
  historico: { id: string; origem: string; destino: string; vendedor: string; admin: string; data: string; clientes: number; cotas: number }[];
}
export interface SelecaoTransferencia { origem: string; destino: string; vendedor: string }
export interface PreviaTransferencia {
  token?: string;
  clientes: { nome: string; cotas: number; conflitos: string[] }[];
  bloqueios: string[];
  cotas: number; boletos: number; pagos: number; aniversarios: number; contempladas: number; reunioes: number;
}

export async function prepararTransferencias(q: BancoTransferencia, adminId: string) {
  const [admin] = await q('SELECT name FROM "User" WHERE id=$1 AND role=\'administrador\'', [adminId]);
  if (!admin) throw new TransferenciaRecusada('Acesso restrito à administração.');
  await q(`CREATE TABLE IF NOT EXISTS consorcio_transferencias (
    id TEXT PRIMARY KEY, admin_id TEXT NOT NULL, admin TEXT NOT NULL,
    origem_id TEXT NOT NULL, destino_id TEXT NOT NULL, vendedor_id TEXT NOT NULL,
    origem TEXT NOT NULL, destino TEXT NOT NULL, vendedor TEXT NOT NULL,
    assinatura TEXT NOT NULL, totais JSONB NOT NULL, criada_em TIMESTAMPTZ DEFAULT NOW(),
    concluida_em TIMESTAMPTZ
  )`);
  return String(admin.name);
}

async function opcoes(q: BancoTransferencia) {
  const contas = await q(`SELECT u.id, e.id empresa, e."razaoSocial" nome, u.name usuario,
      COALESCE(cfg.gestor_user_id,'') gestor
    FROM "User" u JOIN "Empresa" e ON e.id=u."empresaIds"[1]
    LEFT JOIN consorcio_config cfg ON cfg.dono_user_id=u.id
    WHERE cardinality(u."empresaIds")=1 AND u.role IN ('cliente','consultor')
      AND u."allowedRoutes" && ARRAY['somente-consorcio','/cliente/consorcio','/consultor/consorcio']::text[]
    ORDER BY e."razaoSocial", u.id`) as ContaCarteira[];
  const vendedores = await q(`SELECT v.id, v.nome, v.dono_user_id origem, count(c.id)::int clientes
    FROM consorcio_vendedores v JOIN consorcio_clientes c ON c.dono_user_id=v.dono_user_id AND c.vendedor_id=v.id
    GROUP BY v.id,v.nome,v.dono_user_id ORDER BY v.nome`) as Vendedor[];
  return { contas, vendedores: vendedores.filter(v => contas.some(c => c.id === v.origem)) };
}

export async function catalogoTransferencia(q: BancoTransferencia): Promise<CatalogoTransferencia> {
  const historico = await q(`SELECT id, origem, destino, vendedor, admin, concluida_em data,
      (totais->>'clientes')::int clientes, (totais->>'cotas')::int cotas FROM consorcio_transferencias
    WHERE concluida_em IS NOT NULL ORDER BY concluida_em DESC LIMIT 30`) as CatalogoTransferencia['historico'];
  return { ...await opcoes(q), historico };
}

function telefone(v: string) {
  const n = somenteDigitos(v || '').replace(/^55(?=\d{10,11}$)/, '');
  return n.length >= 10 ? n.slice(0,2) + n.slice(-8) : '';
}
function chave(c: { grupo: string; cota: string }) {
  return [c.grupo, c.cota].map(x => normalizarCodigoCota(x).toUpperCase()).join('/');
}

// Chamado dentro da mesma transação que grava a prévia ou efetiva a mudança.
export async function transferirCarteira(q: BancoTransferencia, adminId: string, pedido: SelecaoTransferencia,
  confirmar?: { token: string; nomeDestino: string }): Promise<PreviaTransferencia> {
  const admin = await prepararTransferencias(q, adminId);
  const { origem, destino, vendedor } = pedido;
  const op = await opcoes(q);
  const de = op.contas.find(c => c.id === origem);
  const para = op.contas.find(c => c.id === destino);
  const vend = op.vendedores.find(v => v.id === vendedor && v.origem === origem);
  if (!de || !para || !vend || de.empresa === para.empresa || para.gestor || de.gestor === destino)
    throw new TransferenciaRecusada('Escolha uma carteira de origem e outra empresa independente com acesso a Consórcios.');
  const bloqueios: string[] = [];
  const pessoas = await q(`SELECT id,nome,telefone,cpf_cnpj,data_aniversario,updated_at FROM consorcio_clientes
    WHERE dono_user_id=$1 AND vendedor_id=$2 ORDER BY id`, [origem, vendedor]);
  if (!pessoas.length) throw new TransferenciaRecusada('O vendedor não tem clientes nesta carteira.');
  const ids = pessoas.map(c => c.id);
  const cotas = await q(`SELECT id,cliente_id,grupo,cota,status,vendedor_id,updated_at FROM consorcio_cotas
    WHERE dono_user_id=$1 AND (cliente_id=ANY($2::text[]) OR vendedor_id=$3) ORDER BY id`, [origem, ids, vendedor]);
  const idsCotas = cotas.map(c => c.id);
  const boletos = await q(`SELECT id,cliente_id,cota_id,status_envio,pago_em FROM consorcio_boletos
    WHERE dono_user_id=$1 AND (cliente_id=ANY($2::text[]) OR cota_id=ANY($3::text[])) ORDER BY id`, [origem, ids, idsCotas]);
  const reunioes = await q(`SELECT id,status,updated_at FROM consorcio_reunioes WHERE dono_user_id=$1
    AND cliente_id=ANY($2::text[]) ORDER BY id`, [origem, ids]);
  const clientesDestino = await q('SELECT nome,cpf_cnpj,telefone FROM consorcio_clientes WHERE dono_user_id=$1', [destino]);
  const cotasDestino = await q('SELECT grupo,cota FROM consorcio_cotas WHERE dono_user_id=$1', [destino]);
  const nomes = new Set(clientesDestino.map(c => normalizarTextoConsorcio(c.nome)));
  const docs = new Set(clientesDestino.map(c => somenteDigitos(c.cpf_cnpj)).filter(Boolean));
  const tels = new Set(clientesDestino.map(c => telefone(c.telefone)).filter(Boolean));
  const pares = new Set(cotasDestino.map(c => chave({ grupo: c.grupo, cota: c.cota })));
  const porCliente = new Map(pessoas.map(c => [c.id, { nome: String(c.nome), cotas: 0, conflitos: [] as string[] }]));
  for (const c of pessoas) {
    const f = porCliente.get(c.id)!.conflitos;
    if (nomes.has(normalizarTextoConsorcio(c.nome))) f.push('Nome já cadastrado');
    if (docs.has(somenteDigitos(c.cpf_cnpj))) f.push('CPF/CNPJ já cadastrado');
    if (tels.has(telefone(c.telefone))) f.push('Telefone já cadastrado');
  }
  for (const ct of cotas) {
    const pessoa = porCliente.get(ct.cliente_id);
    if (!pessoa) {
      bloqueios.push('Há cotas do vendedor vinculadas a clientes de outra carteira.');
      continue;
    }
    pessoa.cotas++;
    if (ct.vendedor_id && ct.vendedor_id !== vendedor) pessoa.conflitos.push('Cota de outro vendedor');
    const par = chave({ grupo: ct.grupo, cota: ct.cota });
    if (pares.has(par)) pessoa.conflitos.push('Grupo/cota repetido ' + par);
    pares.add(par);
  }
  const titulares = new Map(cotas.map(c => [c.id,c.cliente_id]));
  if (boletos.some(b => (b.cliente_id && !porCliente.has(b.cliente_id)) ||
      (b.cota_id && (!titulares.has(b.cota_id) || (b.cliente_id && titulares.get(b.cota_id) !== b.cliente_id)))))
    bloqueios.push('Há boletos com vínculos inconsistentes. Revise os titulares.');
  if (boletos.some(b => ['fila','pendente','enviando','processando'].includes(b.status_envio)))
    bloqueios.push('Existem boletos aguardando envio.');
  if (reunioes.some(r => !['cancelada','realizada'].includes(r.status)))
    bloqueios.push('Há reuniões em aberto. Resolva a agenda antes de transferir.');
  const filas = [
    ['consorcio_comunicados', "dono_user_id=$1 AND status IN ('preparando','enviando')", origem],
    ['consorcio_rodadas', "tarefa=$1 AND status='rodando'", 'assembleia_manual:' + origem],
    ['whatsapp_outbox', "owner_id=$1 AND status IN ('pendente','processando')", ownerIdWhatsAppConsorcio(origem)],
  ];
  for (const [tabela, condicao, valor] of filas) {
    if ((await q('SELECT to_regclass($1)::text AS nome', [tabela]))[0].nome &&
        (await q(`SELECT 1 FROM ${tabela} WHERE ${condicao} LIMIT 1`, [valor])).length)
      bloqueios.push('Há disparos ativos na origem. Aguarde a conclusão.');
  }
  const clientes = [...porCliente.values()];
  if (clientes.some(c => c.conflitos.length)) bloqueios.push('Resolva os conflitos indicados antes de transferir.');
  const totais = { cotas: cotas.length, boletos: boletos.length, pagos: boletos.filter(b => b.pago_em).length,
    reunioes: reunioes.length, aniversarios: pessoas.filter(c => c.data_aniversario).length,
    contempladas: cotas.filter(c => c.status === 'contemplada').length };
  const previa = { clientes, bloqueios: [...new Set(bloqueios)], ...totais };
  if (bloqueios.length) {
    if (confirmar) throw new TransferenciaRecusada('A carteira mudou. Gere uma nova prévia.');
    return previa;
  }
  const assinatura = createHash('sha256').update(JSON.stringify([de,para,vend,pessoas,cotas,boletos,reunioes])).digest('hex');
  if (!confirmar) {
    const token = randomUUID();
    await q(`INSERT INTO consorcio_transferencias
      (id,admin_id,admin,origem_id,destino_id,vendedor_id,origem,destino,vendedor,assinatura,totais)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
      [token, adminId, admin, origem, destino, vendedor, de.nome, para.nome, vend.nome, assinatura, JSON.stringify({ ...totais, clientes: clientes.length })]);
    return { ...previa, token };
  }
  if (confirmar.nomeDestino.trim() !== para.nome.trim()) throw new TransferenciaRecusada('Confirme a razão social do destino.');
  const recibo = await q(`UPDATE consorcio_transferencias SET concluida_em=NOW()
    WHERE id=$1 AND admin_id=$2 AND origem_id=$3 AND destino_id=$4 AND vendedor_id=$5 AND assinatura=$6
      AND concluida_em IS NULL AND criada_em > NOW() - INTERVAL '15 minutes' RETURNING id`,
    [confirmar.token,adminId,origem,destino,vendedor,assinatura]);
  if (!recibo.length) throw new TransferenciaRecusada('Prévia alterada, expirada ou já utilizada. Confira novamente.');
  async function mover(tabela: string, registros: Record<string,any>[], campos: string) {
    if (!registros.length) return;
    const movidos = await q(`UPDATE ${tabela} SET dono_user_id=$1, ${campos}
      WHERE dono_user_id=$2 AND id=ANY($3::text[]) RETURNING id`, [destino, origem, registros.map(r => r.id)]);
    if (movidos.length !== registros.length) throw new TransferenciaRecusada('A carteira mudou durante a transferência.');
  }
  const limpar = "vendedor_id='', vendedor_nome='', whatsapp_grupo_jid='', whatsapp_grupo_nome='', updated_at=NOW()";
  await mover('consorcio_clientes', pessoas, limpar);
  await mover('consorcio_cotas', cotas, limpar + ", administradora_id=''");
  await mover('consorcio_boletos', boletos, "destino_jid='', destino_nome='', lote_id='', wa_msg_id='', lido_por='', pdf_data=NULL");
  await mover('consorcio_reunioes', reunioes, "meet_link='', google_event_id='', updated_at=NOW()");
  return previa;
}
