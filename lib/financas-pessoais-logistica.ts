// ============================================================
// PRIVILEGE LÉO & ERP — LOGÍSTICA / FROTA NO POSTGRESQL + WHATSAPP
// ============================================================

import crypto from 'crypto';
import db from './prisma';
import { encontrarSessaoAdminPorNumero } from './nfse/enviar-whatsapp-nfse';
import { sendBaileysLiveMessage } from './baileys-manager';
import {
  apenasDigitosLogistica,
  calcularResumoFrota,
  encontrarVeiculoPorTexto,
  formatarMoedaLogistica,
  formatarPlacaExibicao,
  interpretarComandoLogisticaTexto,
  normalizarPlaca,
  normalizarTextoLogistica,
  telefonesIguaisComDdd,
  type GastoLogisticaItem,
  type MotoristaLogisticaItem,
  type OrcamentoLogisticaItem,
  type ReceitaLogisticaItem,
  type VeiculoLogisticaItem,
} from './financas-pessoais-logistica-utils';

export * from './financas-pessoais-logistica-utils';

let tabelasLogisticaGarantidas = false;

export async function ensureLogisticaTables() {
  if (tabelasLogisticaGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS logistica_veiculos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      empresa_id TEXT NOT NULL DEFAULT '',
      user_id TEXT NOT NULL DEFAULT '',
      placa TEXT NOT NULL,
      modelo TEXT NOT NULL DEFAULT '',
      marca TEXT NOT NULL DEFAULT '',
      ano INTEGER NOT NULL DEFAULT 2024,
      capacidade_tanque DOUBLE PRECISION NOT NULL DEFAULT 0,
      km_atual INTEGER NOT NULL DEFAULT 0,
      apelido TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_log_veic_scope ON logistica_veiculos(owner_key, empresa_id, placa)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS logistica_motoristas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      empresa_id TEXT NOT NULL DEFAULT '',
      user_id TEXT NOT NULL DEFAULT '',
      nome TEXT NOT NULL,
      cnh TEXT NOT NULL DEFAULT '',
      vencimento_cnh TEXT NOT NULL DEFAULT '',
      telefone TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_log_mot_scope ON logistica_motoristas(owner_key, empresa_id, nome)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS logistica_gastos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      empresa_id TEXT NOT NULL DEFAULT '',
      veiculo_id TEXT NOT NULL,
      motorista_id TEXT NOT NULL DEFAULT '',
      lancamento_id TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'Combustível',
      km_atual INTEGER NOT NULL DEFAULT 0,
      litros DOUBLE PRECISION NOT NULL DEFAULT 0,
      valor_total DOUBLE PRECISION NOT NULL DEFAULT 0,
      descricao TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'painel',
      comprovante_data TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_log_gastos_scope ON logistica_gastos(owner_key, empresa_id, data DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS logistica_receitas (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      empresa_id TEXT NOT NULL DEFAULT '',
      veiculo_id TEXT NOT NULL,
      motorista_id TEXT NOT NULL DEFAULT '',
      lancamento_id TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      valor DOUBLE PRECISION NOT NULL DEFAULT 0,
      origem_rota TEXT NOT NULL DEFAULT '',
      destino_rota TEXT NOT NULL DEFAULT '',
      descricao TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'painel',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_log_rec_scope ON logistica_receitas(owner_key, empresa_id, data DESC)`
  );

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS logistica_orcamentos (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      empresa_id TEXT NOT NULL DEFAULT '',
      veiculo_id TEXT NOT NULL,
      mes TEXT NOT NULL,
      limite_gasto DOUBLE PRECISION NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_log_orc_scope ON logistica_orcamentos(owner_key, empresa_id, mes DESC)`
  );

  tabelasLogisticaGarantidas = true;
}

function hojeBrasiliaLogistica(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function buildScopeSql(params: { allKeys: string[]; empresaId?: string | null; empresaIdsCliente?: string[] }): {
  clause: string;
  args: any[];
} {
  const emp = String(params.empresaId || '').trim();
  if (emp) {
    return { clause: `empresa_id = $1`, args: [emp] };
  }
  const keys = params.allKeys.length > 0 ? params.allKeys : ['__none__'];
  const emps = (params.empresaIdsCliente || []).filter(Boolean);
  if (emps.length > 0) {
    return {
      clause: `(owner_key = ANY($1) OR (empresa_id <> '' AND empresa_id = ANY($2)))`,
      args: [keys, emps],
    };
  }
  return { clause: `owner_key = ANY($1)`, args: [keys] };
}

export async function carregarDadosLogistica(params: {
  allKeys: string[];
  empresaId?: string | null;
  empresaIdsCliente?: string[];
}) {
  await ensureLogisticaTables();
  const { clause, args } = buildScopeSql(params);

  const [veicRows, motRows, gastoRows, recRows, orcRows] = await Promise.all([
    db.$queryRawUnsafe<any[]>(`SELECT * FROM logistica_veiculos WHERE ${clause} ORDER BY created_at DESC`, ...args),
    db.$queryRawUnsafe<any[]>(`SELECT * FROM logistica_motoristas WHERE ${clause} ORDER BY nome ASC`, ...args),
    db.$queryRawUnsafe<any[]>(
      `SELECT id, owner_key, empresa_id, veiculo_id, motorista_id, lancamento_id, data, categoria, km_atual, litros, valor_total, descricao, origem, (comprovante_data IS NOT NULL) AS tem_comprovante, created_at
       FROM logistica_gastos WHERE ${clause} ORDER BY data DESC, created_at DESC LIMIT 600`,
      ...args
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM logistica_receitas WHERE ${clause} ORDER BY data DESC, created_at DESC LIMIT 600`,
      ...args
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM logistica_orcamentos WHERE ${clause} ORDER BY mes DESC, created_at DESC`,
      ...args
    ),
  ]);

  const veiculos: VeiculoLogisticaItem[] = veicRows.map((v) => ({
    id: String(v.id),
    empresaId: String(v.empresa_id || ''),
    placa: String(v.placa || ''),
    modelo: String(v.modelo || ''),
    marca: String(v.marca || ''),
    ano: Number(v.ano || 2024),
    capacidadeTanque: Number(v.capacidade_tanque || 0),
    kmAtual: Number(v.km_atual || 0),
    apelido: String(v.apelido || ''),
    status: v.status === 'inativo' ? 'inativo' : 'ativo',
    createdAt: v.created_at ? new Date(v.created_at).toISOString() : '',
  }));

  const motoristas: MotoristaLogisticaItem[] = motRows.map((m) => ({
    id: String(m.id),
    empresaId: String(m.empresa_id || ''),
    nome: String(m.nome || ''),
    cnh: String(m.cnh || ''),
    vencimentoCnh: String(m.vencimento_cnh || ''),
    telefone: String(m.telefone || ''),
    status: m.status === 'inativo' ? 'inativo' : 'ativo',
    createdAt: m.created_at ? new Date(m.created_at).toISOString() : '',
  }));

  const gastos: Array<GastoLogisticaItem & { temComprovante?: boolean }> = gastoRows.map((g) => ({
    id: String(g.id),
    empresaId: String(g.empresa_id || ''),
    veiculoId: String(g.veiculo_id || ''),
    motoristaId: String(g.motorista_id || ''),
    data: String(g.data || ''),
    categoria: String(g.categoria || 'Outros'),
    kmAtual: Number(g.km_atual || 0),
    litros: Number(g.litros || 0),
    valorTotal: Number(g.valor_total || 0),
    descricao: String(g.descricao || ''),
    origem: String(g.origem || 'painel'),
    temComprovante: Boolean(g.tem_comprovante),
    createdAt: g.created_at ? new Date(g.created_at).toISOString() : '',
  }));

  const receitas: ReceitaLogisticaItem[] = recRows.map((r) => ({
    id: String(r.id),
    empresaId: String(r.empresa_id || ''),
    veiculoId: String(r.veiculo_id || ''),
    motoristaId: String(r.motorista_id || ''),
    data: String(r.data || ''),
    valor: Number(r.valor || 0),
    origemRota: String(r.origem_rota || ''),
    destinoRota: String(r.destino_rota || ''),
    descricao: String(r.descricao || ''),
    origem: String(r.origem || 'painel'),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const orcamentos: OrcamentoLogisticaItem[] = orcRows.map((o) => ({
    id: String(o.id),
    empresaId: String(o.empresa_id || ''),
    veiculoId: String(o.veiculo_id || ''),
    mes: String(o.mes || ''),
    limiteGasto: Number(o.limite_gasto || 0),
    createdAt: o.created_at ? new Date(o.created_at).toISOString() : '',
  }));

  const resumo = calcularResumoFrota({ veiculos, motoristas, gastos, receitas, orcamentos });
  return { veiculos, motoristas, gastos, receitas, orcamentos, resumo };
}

export async function registrarGastoLogisticaELancamento(params: {
  ownerKey: string;
  empresaId?: string;
  userId?: string | null;
  phone?: string | null;
  veiculoId: string;
  placa: string;
  motoristaId?: string;
  data: string;
  categoria: string;
  kmAtual?: number;
  litros?: number;
  valorTotal: number;
  descricao: string;
  origem?: string;
  comprovanteData?: string | null;
  espelharFinanceiroPf?: boolean;
}) {
  await ensureLogisticaTables();
  const id = crypto.randomUUID();
  let lancamentoId = '';
  const valor = Math.round(Math.max(0, Number(params.valorTotal || 0)) * 100) / 100;
  const km = Math.max(0, Math.trunc(Number(params.kmAtual || 0)));
  const litros = Math.round(Math.max(0, Number(params.litros || 0)) * 100) / 100;
  const placaFmt = formatarPlacaExibicao(params.placa);

  if (params.espelharFinanceiroPf !== false && valor > 0 && params.ownerKey) {
    lancamentoId = crypto.randomUUID();
    const catPf =
      params.categoria === 'Combustível' || params.categoria === 'Manutenção' || params.categoria === 'Pneus'
        ? 'Transporte'
        : 'Outros';
    const descPf = `[Frota ${placaFmt}] ${params.categoria}: ${params.descricao}`.slice(0, 140);
    await db
      .$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, escopo, created_at)
         VALUES ($1, $2, $3, $4, 'despesa', $5, $6, 'PIX', $7, $8, 'pago', FALSE, $9, 'pj', NOW())`,
        lancamentoId,
        params.ownerKey,
        params.userId || null,
        params.phone || '',
        valor,
        catPf,
        descPf,
        params.data,
        params.origem || `logistica:${params.veiculoId}`
      )
      .catch(() => {});
  }

  await db.$executeRawUnsafe(
    `INSERT INTO logistica_gastos
      (id, owner_key, empresa_id, veiculo_id, motorista_id, lancamento_id, data, categoria, km_atual, litros, valor_total, descricao, origem, comprovante_data, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())`,
    id,
    params.ownerKey,
    params.empresaId || '',
    params.veiculoId,
    params.motoristaId || '',
    lancamentoId,
    params.data,
    params.categoria,
    km,
    litros,
    valor,
    params.descricao.slice(0, 140),
    params.origem || 'painel',
    params.comprovanteData && params.comprovanteData.length <= 4 * 1024 * 1024 ? params.comprovanteData : null
  );

  if (km > 0) {
    await db.$executeRawUnsafe(
      `UPDATE logistica_veiculos SET km_atual = GREATEST(km_atual, $2), updated_at = NOW() WHERE id = $1`,
      params.veiculoId,
      km
    );
  }

  return { id, lancamentoId };
}

export async function registrarReceitaLogisticaELancamento(params: {
  ownerKey: string;
  empresaId?: string;
  userId?: string | null;
  phone?: string | null;
  veiculoId: string;
  placa: string;
  motoristaId?: string;
  data: string;
  valor: number;
  origemRota?: string;
  destinoRota?: string;
  descricao: string;
  origem?: string;
  espelharFinanceiroPf?: boolean;
}) {
  await ensureLogisticaTables();
  const id = crypto.randomUUID();
  let lancamentoId = '';
  const valor = Math.round(Math.max(0, Number(params.valor || 0)) * 100) / 100;
  const placaFmt = formatarPlacaExibicao(params.placa);

  if (params.espelharFinanceiroPf !== false && valor > 0 && params.ownerKey) {
    lancamentoId = crypto.randomUUID();
    const descPf = `[Frete ${placaFmt}] ${params.descricao}`.slice(0, 140);
    await db
      .$executeRawUnsafe(
        `INSERT INTO financas_pessoais_lancamentos
          (id, owner_key, user_id, phone, tipo, valor, categoria, forma_pagamento, descricao, data, status, dedutivel_irpf, origem, escopo, created_at)
         VALUES ($1, $2, $3, $4, 'receita', $5, 'Serviços Prestados', 'PIX', $6, $7, 'pago', FALSE, $8, 'pj', NOW())`,
        lancamentoId,
        params.ownerKey,
        params.userId || null,
        params.phone || '',
        valor,
        descPf,
        params.data,
        params.origem || `logistica_frete:${params.veiculoId}`
      )
      .catch(() => {});
  }

  await db.$executeRawUnsafe(
    `INSERT INTO logistica_receitas
      (id, owner_key, empresa_id, veiculo_id, motorista_id, lancamento_id, data, valor, origem_rota, destino_rota, descricao, origem, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())`,
    id,
    params.ownerKey,
    params.empresaId || '',
    params.veiculoId,
    params.motoristaId || '',
    lancamentoId,
    params.data,
    valor,
    String(params.origemRota || '').slice(0, 80),
    String(params.destinoRota || '').slice(0, 80),
    params.descricao.slice(0, 140),
    params.origem || 'painel'
  );

  return { id, lancamentoId };
}

export async function encontrarMotoristaAutorizadoPorTelefone(cleanPhone: string): Promise<{
  id: string;
  nome: string;
  telefone: string;
  ownerKey: string;
  empresaId: string;
  userId: string;
} | null> {
  await ensureLogisticaTables();
  const suf = apenasDigitosLogistica(cleanPhone).slice(-8);
  if (suf.length < 8) return null;

  const candidatos = await db.$queryRawUnsafe<any[]>(
    `SELECT id, nome, telefone, owner_key, empresa_id, user_id
     FROM logistica_motoristas
     WHERE status = 'ativo'
       AND RIGHT(REGEXP_REPLACE(COALESCE(telefone, ''), '[^0-9]', '', 'g'), 8) = $1`,
    suf
  );

  for (const m of candidatos) {
    if (telefonesIguaisComDdd(cleanPhone, String(m.telefone || ''))) {
      return {
        id: String(m.id),
        nome: String(m.nome || ''),
        telefone: String(m.telefone || ''),
        ownerKey: String(m.owner_key || ''),
        empresaId: String(m.empresa_id || ''),
        userId: String(m.user_id || ''),
      };
    }
  }
  return null;
}

async function resolverTelefoneGestorLogistica(params: {
  ownerKey: string;
  userId?: string | null;
  cleanPhoneRemetente: string;
}): Promise<string> {
  try {
    if (params.ownerKey.startsWith('phone:')) {
      const suf = params.ownerKey.slice('phone:'.length);
      const r = await db.$queryRawUnsafe<Array<{ phone: string }>>(
        `SELECT phone FROM financas_pessoais_assinaturas
         WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 LIMIT 1`,
        suf
      );
      if (r[0]?.phone && !telefonesIguaisComDdd(r[0].phone, params.cleanPhoneRemetente)) {
        return String(r[0].phone);
      }
    }
    const uid = params.userId || (params.ownerKey.startsWith('user:') ? params.ownerKey.slice('user:'.length) : '');
    if (uid) {
      const a = await db.$queryRawUnsafe<Array<{ phone: string }>>(
        `SELECT phone FROM financas_pessoais_assinaturas WHERE user_id = $1 LIMIT 1`,
        uid
      );
      if (a[0]?.phone && !telefonesIguaisComDdd(a[0].phone, params.cleanPhoneRemetente)) {
        return String(a[0].phone);
      }
      const u = await db.user.findUnique({ where: { id: uid }, select: { phone: true } }).catch(() => null);
      if (u?.phone && !telefonesIguaisComDdd(u.phone, params.cleanPhoneRemetente)) {
        return String(u.phone);
      }
    }
  } catch {
    // fallback silencioso
  }
  return '';
}

async function notificarGestorLogisticaWhatsApp(params: {
  ownerKey: string;
  userId?: string | null;
  cleanPhoneRemetente: string;
  mensagem: string;
}) {
  try {
    const telGestor = await resolverTelefoneGestorLogistica(params);
    if (!telGestor) return;
    const digits = apenasDigitosLogistica(telGestor);
    if (digits.length < 10) return;
    const numDestino = digits.startsWith('55') ? digits : `55${digits}`;
    const ownerId = await encontrarSessaoAdminPorNumero();
    if (!ownerId) return;
    await sendBaileysLiveMessage(numDestino, params.mensagem, undefined, ownerId);
  } catch {
    // notificação best-effort
  }
}

export async function processarComandoLogisticaWhatsApp(params: {
  ownerKey: string;
  allKeys: string[];
  empresaId?: string;
  empresaIdsCliente?: string[];
  userId?: string | null;
  cleanPhone: string;
  sendJid: string;
  texto: string;
  mediaUrl?: string | null;
  motoristaIdentificado?: { id: string; nome: string; ownerKey: string; empresaId: string; userId: string } | null;
  enviarMensagem: (jid: string, msg: string) => Promise<any>;
}): Promise<boolean> {
  const texto = String(params.texto || '').trim();
  if (!texto) return false;

  const cmd = interpretarComandoLogisticaTexto(texto);
  if (!cmd) return false;

  await ensureLogisticaTables();

  const motorista = params.motoristaIdentificado || null;
  const ehMotoristaExterno = Boolean(motorista);
  const scopeOwnerKey = motorista?.ownerKey || params.ownerKey;
  const scopeEmpresaId = motorista?.empresaId || params.empresaId || '';
  const scopeAllKeys = motorista
    ? Array.from(new Set([motorista.ownerKey, ...(motorista.userId ? [`user:${motorista.userId}`] : [])].filter(Boolean)))
    : params.allKeys;

  if (cmd.kind === 'cadastrar_veiculo') {
    if (ehMotoristaExterno) {
      await params.enviarMensagem(
        params.sendJid,
        `🚛 Apenas o gestor da frota pode cadastrar novos veículos. Você pode enviar seus abastecimentos, pedágios, manutenções e fretes normalmente!`
      );
      return true;
    }
    const id = crypto.randomUUID();
    const placaNorm = normalizarPlaca(cmd.placa);
    const placaFmt = formatarPlacaExibicao(placaNorm);
    await db.$executeRawUnsafe(
      `INSERT INTO logistica_veiculos
        (id, owner_key, empresa_id, user_id, placa, modelo, marca, ano, capacidade_tanque, km_atual, apelido, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, '', $7, 0, 0, '', 'ativo', NOW(), NOW())`,
      id,
      scopeOwnerKey,
      scopeEmpresaId,
      params.userId || '',
      placaFmt,
      cmd.modelo,
      cmd.ano
    );
    await params.enviarMensagem(
      params.sendJid,
      [
        `🚛 *Veículo cadastrado na Frota!*`,
        `• *Placa:* ${placaFmt}`,
        `• *Modelo:* ${cmd.modelo} (${cmd.ano})`,
        ``,
        `Agora você ou seus motoristas já podem mandar:`,
        `_"Abasteci ${placaFmt} 150L diesel R$ 940 km 125400"_`,
      ].join('\n')
    );
    return true;
  }

  if (cmd.kind === 'cadastrar_motorista') {
    if (ehMotoristaExterno) {
      await params.enviarMensagem(params.sendJid, `🚛 Apenas o gestor pode cadastrar outros motoristas.`);
      return true;
    }
    const id = crypto.randomUUID();
    await db.$executeRawUnsafe(
      `INSERT INTO logistica_motoristas
        (id, owner_key, empresa_id, user_id, nome, cnh, vencimento_cnh, telefone, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ativo', NOW(), NOW())`,
      id,
      scopeOwnerKey,
      scopeEmpresaId,
      params.userId || '',
      cmd.nome,
      cmd.cnh,
      cmd.vencimentoCnh,
      cmd.telefone
    );
    await params.enviarMensagem(
      params.sendJid,
      [
        `🪪 *Motorista autorizado na Frota!*`,
        `• *Nome:* ${cmd.nome}`,
        `• *WhatsApp autorizado:* ${cmd.telefone || 'Não informado'}`,
        cmd.cnh ? `• *CNH:* ${cmd.cnh}${cmd.vencimentoCnh ? ` (vence ${cmd.vencimentoCnh})` : ''}` : '',
        ``,
        cmd.telefone
          ? `✅ *Ativo no WhatsApp!* ${cmd.nome} já pode mandar foto ou texto de abastecimento, pedágio, manutenção e frete direto pelo número dele(a).`
          : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return true;
  }

  const dados = await carregarDadosLogistica({
    allKeys: scopeAllKeys,
    empresaId: scopeEmpresaId || undefined,
    empresaIdsCliente: params.empresaIdsCliente,
  });

  if (cmd.kind === 'resumo_frota') {
    if (dados.veiculos.length === 0 && dados.motoristas.length === 0) {
      if (ehMotoristaExterno) return true;
      await params.enviarMensagem(
        params.sendJid,
        [
          `🚚 *Controle Logístico & Frota*`,
          `Você ainda não tem veículos cadastrados.`,
          ``,
          `Cadastre o primeiro pelo painel na aba *🚚 Logística & Frota* ou mande aqui:`,
          `_"Cadastrar veículo placa ABC-1234 Scania R450"_`,
        ].join('\n')
      );
      return true;
    }

    if (cmd.apenasCnh) {
      if (dados.motoristas.length === 0) {
        await params.enviarMensagem(params.sendJid, `🪪 Nenhum motorista cadastrado ainda na frota.`);
        return true;
      }
      const linhas = [`🪪 *Status das CNHs da Frota*`, ``];
      if (dados.resumo.cnhsAlerta.length > 0) {
        for (const a of dados.resumo.cnhsAlerta) {
          const st =
            (a.diasRestantes ?? 0) < 0
              ? `🚨 VENCIDA há ${Math.abs(a.diasRestantes || 0)} dia(s)`
              : `⚠️ Vence em ${a.diasRestantes} dia(s)`;
          linhas.push(`• *${a.nome}* (${a.vencimentoCnh}) — ${st}`);
        }
      } else {
        linhas.push(`✅ Todas as ${dados.motoristas.length} CNH(s) estão em dia.`);
      }
      await params.enviarMensagem(params.sendJid, linhas.join('\n'));
      return true;
    }

    const vMatch = encontrarVeiculoPorTexto(cmd.texto, dados.veiculos);
    if (vMatch) {
      const vr = dados.resumo.porVeiculo.find((x) => x.veiculoId === vMatch.id);
      if (vr) {
        const linhas = [
          `🚛 *Resumo do Veículo: ${vr.placa}* (${vr.modelo})`,
          `• *Fretes / Receitas:* ${formatarMoedaLogistica(vr.totalReceitas)}`,
          `• *Gastos totais:* ${formatarMoedaLogistica(vr.totalGastos)}`,
          `• *Resultado líquido:* ${formatarMoedaLogistica(vr.saldoLiquido)}`,
          vr.consumoMedioKmPorLitro > 0 ? `• *Média de consumo:* ${vr.consumoMedioKmPorLitro.toFixed(2)} km/L` : '',
          vr.custoPorKm > 0 ? `• *Custo por km:* ${formatarMoedaLogistica(vr.custoPorKm)}/km` : '',
          vr.ultimoKm > 0 ? `• *Último odômetro:* ${vr.ultimoKm.toLocaleString('pt-BR')} km` : '',
          vr.limiteMesAtual > 0
            ? `${vr.alertaOrcamento ? '⚠️' : '✅'} *Orçamento do mês:* ${formatarMoedaLogistica(vr.gastosMesAtual)} / ${formatarMoedaLogistica(vr.limiteMesAtual)} (${vr.pctOrcamento}%)`
            : '',
        ].filter(Boolean);
        await params.enviarMensagem(params.sendJid, linhas.join('\n'));
        return true;
      }
    }

    const r = dados.resumo;
    const linhas = [
      `🚚 *Resumo Geral da Frota (${r.veiculosAtivos} veículos ativos)*`,
      `• *Fretes / Receitas:* ${formatarMoedaLogistica(r.totalReceitas)}`,
      `• *Gastos totais:* ${formatarMoedaLogistica(r.totalGastos)} (Diesel: ${formatarMoedaLogistica(r.totalCombustivel)} | Manut.: ${formatarMoedaLogistica(r.totalManutencao)})`,
      `• *Resultado líquido:* ${formatarMoedaLogistica(r.saldoLiquido)}`,
      r.consumoMedioGeralKmL > 0 ? `• *Média geral:* ${r.consumoMedioGeralKmL.toFixed(2)} km/L` : '',
      r.cnhsAlerta.length > 0 ? `⚠️ *${r.cnhsAlerta.length} CNH(s) vencendo/vencida(s)*` : '',
      ``,
      ...r.porVeiculo.slice(0, 5).map(
        (v) =>
          `• *${v.placa}* — Gasto: ${formatarMoedaLogistica(v.totalGastos)} | Frete: ${formatarMoedaLogistica(v.totalReceitas)}${
            v.consumoMedioKmPorLitro > 0 ? ` | ${v.consumoMedioKmPorLitro.toFixed(2)} km/L` : ''
          }`
      ),
    ].filter(Boolean);
    await params.enviarMensagem(params.sendJid, linhas.join('\n'));
    return true;
  }

  // Para abastecimento, despesa ou frete, precisa resolver qual veículo
  if (dados.veiculos.length === 0) {
    if (!ehMotoristaExterno && cmd.kind !== 'abastecimento') {
      return false;
    }
    await params.enviarMensagem(
      params.sendJid,
      `🚛 Ainda não há veículos cadastrados na frota. Peça ao gestor para cadastrar (ex.: _"Cadastrar veículo placa ABC-1234 Scania"_).`
    );
    return true;
  }

  const ativos = dados.veiculos.filter((v) => v.status === 'ativo');
  const veiculoAlvo =
    encontrarVeiculoPorTexto(cmd.texto, dados.veiculos) ||
    (ativos.length === 1 ? ativos[0] : dados.veiculos.length === 1 ? dados.veiculos[0] : null);

  if (!veiculoAlvo) {
    await params.enviarMensagem(
      params.sendJid,
      [
        `🚛 Você tem ${dados.veiculos.length} veículos cadastrados. Qual placa devo vincular?`,
        ...dados.veiculos.slice(0, 6).map((v) => `• *${formatarPlacaExibicao(v.placa)}* — ${v.modelo}`),
      ].join('\n')
    );
    return true;
  }

  const hoje = hojeBrasiliaLogistica();
  const placaFmt = formatarPlacaExibicao(veiculoAlvo.placa);

  if (cmd.kind === 'frete_receita') {
    await registrarReceitaLogisticaELancamento({
      ownerKey: scopeOwnerKey,
      empresaId: scopeEmpresaId || veiculoAlvo.empresaId || '',
      userId: params.userId || motorista?.userId || null,
      phone: params.cleanPhone,
      veiculoId: veiculoAlvo.id,
      placa: placaFmt,
      motoristaId: motorista?.id || '',
      data: hoje,
      valor: cmd.valor,
      origemRota: cmd.origemRota,
      destinoRota: cmd.destinoRota,
      descricao: cmd.texto,
      origem: ehMotoristaExterno ? 'whatsapp_motorista' : 'whatsapp_gestor',
    });

    const msgConf = [
      `💵 *Frete / Viagem registrado!*`,
      `• *Veículo:* ${placaFmt}${veiculoAlvo.modelo ? ` (${veiculoAlvo.modelo})` : ''}`,
      cmd.origemRota && cmd.destinoRota ? `• *Rota:* ${cmd.origemRota} → ${cmd.destinoRota}` : '',
      `• *Valor:* ${formatarMoedaLogistica(cmd.valor)}`,
      motorista ? `• *Motorista:* ${motorista.nome}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    await params.enviarMensagem(params.sendJid, msgConf);
    if (ehMotoristaExterno) {
      await notificarGestorLogisticaWhatsApp({
        ownerKey: scopeOwnerKey,
        userId: motorista?.userId,
        cleanPhoneRemetente: params.cleanPhone,
        mensagem: `📩 *Notificação da Frota (Motorista ${motorista!.nome}):*\n${msgConf}`,
      });
    }
    return true;
  }

  if (cmd.kind === 'abastecimento' || cmd.kind === 'despesa_frota') {
    const categoria = cmd.kind === 'abastecimento' ? 'Combustível' : cmd.categoria;
    const litros = cmd.kind === 'abastecimento' ? cmd.litros : 0;
    const kmAtual = cmd.km;

    // Calcula média instantânea deste abastecimento se houver odômetro anterior
    let consumoTrechoTexto = '';
    if (cmd.kind === 'abastecimento' && kmAtual > 0 && litros > 0) {
      const kmAnterior = Math.max(
        Number(veiculoAlvo.kmAtual || 0),
        ...dados.gastos.filter((g) => g.veiculoId === veiculoAlvo.id).map((g) => Number(g.kmAtual || 0))
      );
      if (kmAnterior > 0 && kmAtual > kmAnterior) {
        const mediaTrecho = (kmAtual - kmAnterior) / litros;
        consumoTrechoTexto = `${mediaTrecho.toFixed(2)} km/L (${kmAtual - kmAnterior} km percorridos)`;
      }
    }

    await registrarGastoLogisticaELancamento({
      ownerKey: scopeOwnerKey,
      empresaId: scopeEmpresaId || veiculoAlvo.empresaId || '',
      userId: params.userId || motorista?.userId || null,
      phone: params.cleanPhone,
      veiculoId: veiculoAlvo.id,
      placa: placaFmt,
      motoristaId: motorista?.id || '',
      data: hoje,
      categoria,
      kmAtual,
      litros,
      valorTotal: cmd.valor,
      descricao: cmd.texto,
      origem: ehMotoristaExterno ? 'whatsapp_motorista' : 'whatsapp_gestor',
      comprovanteData: params.mediaUrl || null,
    });

    // Checa orçamento mensal do veículo
    const mesAtual = hoje.slice(0, 7);
    const orc = dados.orcamentos.find((o) => o.veiculoId === veiculoAlvo.id && o.mes === mesAtual);
    let alertaOrcamentoTexto = '';
    if (orc && orc.limiteGasto > 0) {
      const gastoMes =
        dados.gastos
          .filter((g) => g.veiculoId === veiculoAlvo.id && g.data.startsWith(mesAtual))
          .reduce((a, g) => a + g.valorTotal, 0) + cmd.valor;
      const pct = Math.round((gastoMes / orc.limiteGasto) * 100);
      if (pct >= 80) {
        alertaOrcamentoTexto = `⚠️ *Orçamento do mês (${placaFmt}):* ${pct}% usado (${formatarMoedaLogistica(gastoMes)} de ${formatarMoedaLogistica(orc.limiteGasto)})`;
      }
    }

    const msgConf = [
      `⛽ *${categoria} lançado na frota!*`,
      `• *Veículo:* ${placaFmt}${veiculoAlvo.modelo ? ` (${veiculoAlvo.modelo})` : ''}`,
      motorista ? `• *Motorista:* ${motorista.nome}` : '',
      cmd.valor > 0 ? `• *Valor:* ${formatarMoedaLogistica(cmd.valor)}` : '',
      litros > 0 ? `• *Litros:* ${litros} L` : '',
      kmAtual > 0 ? `• *Odômetro:* ${kmAtual.toLocaleString('pt-BR')} km` : '',
      consumoTrechoTexto ? `📊 *Consumo neste trecho:* ${consumoTrechoTexto}` : '',
      alertaOrcamentoTexto,
    ]
      .filter(Boolean)
      .join('\n');

    await params.enviarMensagem(params.sendJid, msgConf);
    if (ehMotoristaExterno) {
      await notificarGestorLogisticaWhatsApp({
        ownerKey: scopeOwnerKey,
        userId: motorista?.userId,
        cleanPhoneRemetente: params.cleanPhone,
        mensagem: `📩 *Lançamento enviado pelo motorista ${motorista!.nome}:*\n${msgConf}`,
      });
    }
    return true;
  }

  return false;
}
