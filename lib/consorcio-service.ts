import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import {
  criarEventoGoogleMeetUsuario,
  listarEventosGoogleCalendarUsuario,
  obterGoogleCalendarAccessToken,
} from './financas-pessoais-assessor';
import { listarSessoesBaileysAtivas, sendBaileysLiveMessage } from './baileys-manager';
import { parseValorBR } from './valor-br';
import {
  classificarComandoConsultorZoe,
  ehTelefoneAssessorOuEquipe,
  extrairIntencaoAgendamentoZoe,
  sugerirHorariosLivresZoe,
} from './consorcio-rotina';
import { detectarComprovantePagamentoConsorcio } from './consorcio-carteira-pro';
import {
  INTELIGENCIA_NATIVA_CONSORCIOS,
  formatarCatalogoOfertasParaIa,
  type CategoriaConhecimentoZoe,
  type ConhecimentoZoeItem,
  type OfertaConsorcioItem,
  type TipoOfertaConsorcio,
} from './consorcio-inteligencia';
import {
  MENSAGEM_PADRAO_BOLETO_CONSORCIO,
  assinaturaAssistenteConsorcio,
  dataLimitePagamentoBoleto,
  formatarCpfCnpj,
  montarMensagemAvisoVencimento,
  normalizarCodigoCota,
  selecionarBoletosParaAvisoVencimento,
  type BoletoParaAviso,
  type EtapaAvisoVencimento,
  normalizarTextoConsorcio,
  ownerIdWhatsAppConsorcio,
  somenteDigitos,
  type AdministradoraConsorcioItem,
  type BoletoConsorcioItem,
  type ClienteConsorcioItem,
  type ConfigConsorcioItem,
  type CotaConsorcioItem,
  type PapelUsuarioConsorcio,
  type ResumoConsorcio,
  type ResumoVendedorEquipe,
  type ReuniaoLeadConsorcioItem,
  type StatusClienteConsorcio,
  type StatusCotaConsorcio,
  type StatusReuniaoLeadConsorcio,
  type TipoBemConsorcio,
  type VendedorConsorcioItem,
} from './consorcio-utils';

let tabelasGarantidas = false;

export async function ensureConsorcioTables(): Promise<void> {
  if (tabelasGarantidas) return;

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_config (
      dono_user_id TEXT PRIMARY KEY,
      nome_assessoria TEXT NOT NULL DEFAULT 'Assessoria de Consórcios',
      administradoras TEXT NOT NULL DEFAULT '',
      telefone_assessor TEXT NOT NULL DEFAULT '',
      nome_assistente TEXT NOT NULL DEFAULT 'Zoe',
      horario_atendimento TEXT NOT NULL DEFAULT 'Seg a Sex, 08:00 às 18:00',
      telefones_equipe TEXT NOT NULL DEFAULT '',
      mensagem_padrao_boleto TEXT NOT NULL DEFAULT '',
      responder_grupos_auto BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_clientes (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      cpf_cnpj TEXT NOT NULL DEFAULT '',
      telefone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      whatsapp_grupo_jid TEXT NOT NULL DEFAULT '',
      whatsapp_grupo_nome TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'ativo',
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_clientes_dono
      ON consorcio_clientes (dono_user_id, nome)
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_cotas (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      cliente_id TEXT NOT NULL,
      administradora TEXT NOT NULL DEFAULT '',
      tipo_bem TEXT NOT NULL DEFAULT 'imovel',
      grupo TEXT NOT NULL DEFAULT '',
      cota TEXT NOT NULL DEFAULT '',
      valor_carta NUMERIC(14,2) NOT NULL DEFAULT 0,
      valor_parcela NUMERIC(14,2) NOT NULL DEFAULT 0,
      dia_vencimento INT NOT NULL DEFAULT 10,
      dia_assembleia INT NOT NULL DEFAULT 15,
      parcelas_pagas INT NOT NULL DEFAULT 0,
      prazo_total INT NOT NULL DEFAULT 180,
      status TEXT NOT NULL DEFAULT 'ativa',
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_cotas_dono
      ON consorcio_cotas (dono_user_id, cliente_id)
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_boletos (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      cliente_id TEXT NOT NULL DEFAULT '',
      cliente_nome TEXT NOT NULL DEFAULT '',
      cota_id TEXT NOT NULL DEFAULT '',
      grupo TEXT NOT NULL DEFAULT '',
      cota TEXT NOT NULL DEFAULT '',
      arquivo_nome TEXT NOT NULL DEFAULT '',
      pagador_extraido TEXT NOT NULL DEFAULT '',
      cpf_cnpj_extraido TEXT NOT NULL DEFAULT '',
      valor NUMERIC(14,2) NOT NULL DEFAULT 0,
      vencimento TEXT NOT NULL DEFAULT '',
      linha_digitavel TEXT NOT NULL DEFAULT '',
      pix_copia_cola TEXT NOT NULL DEFAULT '',
      destino_jid TEXT NOT NULL DEFAULT '',
      destino_nome TEXT NOT NULL DEFAULT '',
      status_envio TEXT NOT NULL DEFAULT 'pendente',
      erro_envio TEXT NOT NULL DEFAULT '',
      enviado_em TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_boletos_dono
      ON consorcio_boletos (dono_user_id, created_at DESC)
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_vendedores (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      telefone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      comissao_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_administradoras (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      nome TEXT NOT NULL,
      cnpj TEXT NOT NULL DEFAULT '',
      contato TEXT NOT NULL DEFAULT '',
      dia_assembleia_padrao INT NOT NULL DEFAULT 15,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_reunioes (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      cliente_id TEXT NOT NULL DEFAULT '',
      lead_nome TEXT NOT NULL,
      lead_telefone TEXT NOT NULL DEFAULT '',
      lead_email TEXT NOT NULL DEFAULT '',
      titulo TEXT NOT NULL DEFAULT 'Apresentação de Consórcio',
      tipo_bem_interesse TEXT NOT NULL DEFAULT 'imovel',
      valor_carta_interesse NUMERIC(14,2) NOT NULL DEFAULT 0,
      data_hora_iso TEXT NOT NULL,
      duracao_min INT NOT NULL DEFAULT 45,
      status TEXT NOT NULL DEFAULT 'agendada',
      meet_link TEXT NOT NULL DEFAULT '',
      google_event_id TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_reunioes_dono
      ON consorcio_reunioes (dono_user_id, data_hora_iso ASC)
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_zoe_conhecimento (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      categoria TEXT NOT NULL DEFAULT 'faq',
      titulo TEXT NOT NULL,
      conteudo TEXT NOT NULL,
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_zoe_conhecimento_dono
      ON consorcio_zoe_conhecimento (dono_user_id, ativo)
  `);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_notificacoes_log (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      tipo TEXT NOT NULL,
      chave TEXT NOT NULL,
      enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_consorcio_notif_log_unico
      ON consorcio_notificacoes_log (dono_user_id, tipo, chave)
  `);

  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS consorciadora_nome TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS papel_usuario TEXT NOT NULL DEFAULT 'vendedor'`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS gestor_user_id TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS tom_voz_zoe TEXT NOT NULL DEFAULT 'consultivo_premium'`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS regras_ouro_zoe TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS zoe_agendar_meet_auto BOOLEAN NOT NULL DEFAULT TRUE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS resumo_matinal_ativo BOOLEAN NOT NULL DEFAULT TRUE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS aviso_assembleia_auto BOOLEAN NOT NULL DEFAULT FALSE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS dias_antes_assembleia INT NOT NULL DEFAULT 3`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS aviso_vencimento_auto BOOLEAN NOT NULL DEFAULT TRUE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_boletos ADD COLUMN IF NOT EXISTS pago_em TIMESTAMPTZ`);
  // Disparo em lotes (fila no servidor) e confirmação de entrega/leitura do WhatsApp
  for (const col of [
    `lote_id TEXT NOT NULL DEFAULT ''`,
    `ordem INT NOT NULL DEFAULT 0`,
    `pdf_data TEXT`,
    `mensagem_personalizada TEXT NOT NULL DEFAULT ''`,
    `cota_apelido TEXT NOT NULL DEFAULT ''`,
    `tentativas INT NOT NULL DEFAULT 0`,
    `wa_msg_id TEXT NOT NULL DEFAULT ''`,
    `entregue_em TIMESTAMPTZ`,
    `lido_em TIMESTAMPTZ`,
    `lido_por TEXT NOT NULL DEFAULT ''`,
  ]) {
    await db.$executeRawUnsafe(`ALTER TABLE consorcio_boletos ADD COLUMN IF NOT EXISTS ${col}`);
  }
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_consorcio_boletos_fila ON consorcio_boletos (status_envio, dono_user_id, created_at) WHERE status_envio = 'fila'`);
  await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS idx_consorcio_boletos_wamsg ON consorcio_boletos (wa_msg_id) WHERE wa_msg_id <> ''`);
  // Os avisos gravam destino/detalhes: sem estas colunas o registro falhava calado e o aviso se repetia
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_notificacoes_log ADD COLUMN IF NOT EXISTS destino TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_notificacoes_log ADD COLUMN IF NOT EXISTS detalhes TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_clientes ADD COLUMN IF NOT EXISTS vendedor_id TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_clientes ADD COLUMN IF NOT EXISTS vendedor_nome TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS vendedor_id TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS vendedor_nome TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS administradora_id TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS apelido TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS whatsapp_grupo_jid TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS whatsapp_grupo_nome TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS comissao_pct NUMERIC(6,2) NOT NULL DEFAULT 0`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_cotas ADD COLUMN IF NOT EXISTS comissao_parcelas INT NOT NULL DEFAULT 1`);

  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS consorcio_ofertas (
      id TEXT PRIMARY KEY,
      dono_user_id TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'carta',
      segmento TEXT NOT NULL DEFAULT 'imovel',
      administradora TEXT NOT NULL DEFAULT 'Ademicon',
      titulo TEXT NOT NULL DEFAULT '',
      valor_carta NUMERIC(14,2) NOT NULL DEFAULT 0,
      prazo_meses INTEGER NOT NULL DEFAULT 0,
      parcela_normal NUMERIC(14,2) NOT NULL DEFAULT 0,
      parcela_reduzida NUMERIC(14,2) NOT NULL DEFAULT 0,
      taxa_adm_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
      observacoes TEXT NOT NULL DEFAULT '',
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await db.$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_consorcio_ofertas_dono
      ON consorcio_ofertas (dono_user_id, ativo)
  `);

  tabelasGarantidas = true;
}

function mapearOfertaRow(r: any): OfertaConsorcioItem {
  return {
    id: String(r.id),
    tipo: String(r.tipo || 'carta') === 'promocao' ? ('promocao' as TipoOfertaConsorcio) : ('carta' as TipoOfertaConsorcio),
    segmento: String(r.segmento || 'imovel'),
    administradora: String(r.administradora || 'Ademicon'),
    titulo: String(r.titulo || ''),
    valorCarta: Number(r.valor_carta || 0),
    prazoMeses: Number(r.prazo_meses || 0),
    parcelaNormal: Number(r.parcela_normal || 0),
    parcelaReduzida: Number(r.parcela_reduzida || 0),
    taxaAdmPct: Number(r.taxa_adm_pct || 0),
    observacoes: String(r.observacoes || ''),
    ativo: r.ativo !== false,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  };
}

export async function listarOfertasConsorcioAtivas(donoUserId?: string): Promise<OfertaConsorcioItem[]> {
  await ensureConsorcioTables();
  const rows = donoUserId
    ? await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM consorcio_ofertas WHERE dono_user_id = $1 AND ativo = TRUE ORDER BY tipo ASC, valor_carta ASC, created_at DESC LIMIT 80`,
        donoUserId
      ).catch(() => [])
    : await db.$queryRawUnsafe<any[]>(
        `SELECT * FROM consorcio_ofertas WHERE ativo = TRUE ORDER BY tipo ASC, valor_carta ASC, created_at DESC LIMIT 80`
      ).catch(() => []);
  return (Array.isArray(rows) ? rows : []).map(mapearOfertaRow);
}

export async function carregarPainelConsorcio(
  donoUserId: string,
  filtroVendedorUserId?: string
): Promise<{
  config: ConfigConsorcioItem;
  vendedores: VendedorConsorcioItem[];
  administradoras: AdministradoraConsorcioItem[];
  equipeResumo: ResumoVendedorEquipe[];
  clientes: ClienteConsorcioItem[];
  cotas: CotaConsorcioItem[];
  boletos: BoletoConsorcioItem[];
  reunioes: ReuniaoLeadConsorcioItem[];
  conhecimentosZoe: ConhecimentoZoeItem[];
  ofertas: OfertaConsorcioItem[];
  googleConnected: boolean;
  googleEventos: Array<{ id: string; titulo: string; dataHoraIso: string; diaInteiro: boolean; local?: string }>;
  resumo: ResumoConsorcio;
}> {
  await ensureConsorcioTables();

  const cfgRows = await db.$queryRawUnsafe<any[]>(
    `SELECT * FROM consorcio_config WHERE dono_user_id = $1 LIMIT 1`,
    donoUserId
  );
  const c0 = Array.isArray(cfgRows) ? cfgRows[0] : null;
  const papelUsuario: PapelUsuarioConsorcio =
    String(c0?.papel_usuario || 'vendedor') === 'gestor' ? 'gestor' : 'vendedor';
  const gestorUserId = String(c0?.gestor_user_id || '');
  const consorciadoraNome = String(c0?.consorciadora_nome || '');

  // Se for Gestor, carrega também os usuários vendedores vinculados a ele
  let equipeUserIds: string[] = [donoUserId];
  if (papelUsuario === 'gestor') {
    const subRows = await db.$queryRawUnsafe<any[]>(
      `SELECT dono_user_id FROM consorcio_config WHERE gestor_user_id = $1`,
      donoUserId
    ).catch(() => []);
    for (const r of Array.isArray(subRows) ? subRows : []) {
      const uid = String(r.dono_user_id || '').trim();
      if (uid && !equipeUserIds.includes(uid)) equipeUserIds.push(uid);
    }
  }

  const escopoIds =
    papelUsuario === 'gestor' && filtroVendedorUserId && equipeUserIds.includes(filtroVendedorUserId)
      ? [filtroVendedorUserId]
      : equipeUserIds;

  // Nomes dos usuários (para exibir o nome do vendedor dono de cada registro e o nome do gestor)
  const idsParaBuscarUsuario = Array.from(new Set([...equipeUserIds, ...(gestorUserId ? [gestorUserId] : [])]));
  const usuariosDb =
    typeof db.user?.findMany === 'function' && idsParaBuscarUsuario.length > 0
      ? await Promise.resolve(
          db.user.findMany({
            where: { id: { in: idsParaBuscarUsuario } },
            select: { id: true, name: true, email: true, empresaIds: true },
          })
        ).catch(() => [])
      : [];
  const usuarioMap = new Map<string, { name: string; email: string; empresaIds: string[] }>(
    (Array.isArray(usuariosDb) ? usuariosDb : []).map((u: any) => [
      String(u.id),
      {
        name: String(u.name || ''),
        email: String(u.email || ''),
        empresaIds: Array.isArray(u.empresaIds) ? u.empresaIds.map(String) : [],
      },
    ])
  );

  // Razão social da empresa vinculada ao consultor logado
  const donoEmpresaIds = usuarioMap.get(donoUserId)?.empresaIds || [];
  const empresaConsultor =
    typeof db.empresa?.findFirst === 'function' && donoEmpresaIds.length > 0
      ? await Promise.resolve(
          db.empresa.findFirst({
            where: { id: { in: donoEmpresaIds } },
            select: { razaoSocial: true, nomeFantasia: true },
          })
        ).catch(() => null)
      : null;
  const razaoSocialConsultor = String(
    empresaConsultor?.razaoSocial || empresaConsultor?.nomeFantasia || ''
  ).trim();

  const [vendRows, adminRows, cliRows, cotaRows, bolRows, reunRows, zoeRows, ofertaRows, googleToken] = await Promise.all([
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_vendedores WHERE dono_user_id = ANY($1::text[]) ORDER BY nome ASC`,
      escopoIds
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_administradoras WHERE dono_user_id = ANY($1::text[]) ORDER BY nome ASC`,
      escopoIds
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_clientes WHERE dono_user_id = ANY($1::text[]) ORDER BY nome ASC`,
      escopoIds
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_cotas WHERE dono_user_id = ANY($1::text[]) ORDER BY created_at DESC`,
      escopoIds
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT id, dono_user_id, cliente_id, cliente_nome, cota_id, grupo, cota, arquivo_nome, pagador_extraido, cpf_cnpj_extraido, valor, vencimento, linha_digitavel, pix_copia_cola, destino_jid, destino_nome, status_envio, erro_envio, enviado_em, pago_em, lote_id, entregue_em, lido_em, lido_por, created_at FROM consorcio_boletos WHERE dono_user_id = ANY($1::text[]) AND status_envio <> 'cancelado' ORDER BY created_at DESC LIMIT 800`,
      escopoIds
    ),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_reunioes WHERE dono_user_id = ANY($1::text[]) ORDER BY data_hora_iso ASC LIMIT 120`,
      escopoIds
    ).catch(() => []),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_zoe_conhecimento WHERE dono_user_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 100`,
      escopoIds
    ).catch(() => []),
    db.$queryRawUnsafe<any[]>(
      `SELECT * FROM consorcio_ofertas WHERE dono_user_id = ANY($1::text[]) ORDER BY tipo ASC, valor_carta ASC, created_at DESC LIMIT 120`,
      escopoIds
    ).catch(() => []),
    obterGoogleCalendarAccessToken(donoUserId).catch(() => null),
  ]);

  const googleConnected = Boolean(googleToken);
  const googleEventos = googleConnected
    ? await listarEventosGoogleCalendarUsuario({ userId: donoUserId, dias: 14 }).catch(() => [])
    : [];

  const consultorNome = usuarioMap.get(donoUserId)?.name || '';
  const nomeSalvoRaw = String(c0?.nome_assessoria || '').trim();
  const ehNomeGenerico =
    !nomeSalvoRaw ||
    /^minha carteira de cons[oó]rcios$/i.test(nomeSalvoRaw) ||
    /^assessoria de cons[oó]rcios$/i.test(nomeSalvoRaw);
  const nomeAssessoriaFinal =
    !ehNomeGenerico
      ? nomeSalvoRaw
      : razaoSocialConsultor || consultorNome || (consorciadoraNome ? `Consórcios · ${consorciadoraNome}` : 'Ademicon · Consórcio e Investimento');

  const config: ConfigConsorcioItem = {
    nomeAssessoria: nomeAssessoriaFinal,
    consultorNome,
    razaoSocialConsultor,
    consorciadoraNome,
    papelUsuario,
    gestorUserId,
    gestorNome: gestorUserId ? usuarioMap.get(gestorUserId)?.name || '' : '',
    administradoras: String(c0?.administradoras || consorciadoraNome || ''),
    telefoneAssessor: String(c0?.telefone_assessor || ''),
    nomeAssistente: String(c0?.nome_assistente || 'Zoe'),
    tomVozZoe: String(c0?.tom_voz_zoe || 'consultivo_premium'),
    regrasOuroZoe: String(c0?.regras_ouro_zoe || ''),
    horarioAtendimento: String(c0?.horario_atendimento || 'Seg a Sex, 08:00 às 18:00'),
    telefonesEquipe: String(c0?.telefones_equipe || ''),
    mensagemPadraoBoleto: String(c0?.mensagem_padrao_boleto || MENSAGEM_PADRAO_BOLETO_CONSORCIO),
    responderGruposAuto: Boolean(c0?.responder_grupos_auto),
    zoeAgendarMeetAuto: c0?.zoe_agendar_meet_auto !== false,
    resumoMatinalAtivo: c0?.resumo_matinal_ativo !== false,
    avisoAssembleiaAuto: Boolean(c0?.aviso_assembleia_auto),
    diasAntesAssembleia: Math.min(10, Math.max(1, Number(c0?.dias_antes_assembleia || 3))),
    avisoVencimentoAuto: c0?.aviso_vencimento_auto !== false,
  };

  const vendedores: VendedorConsorcioItem[] = (Array.isArray(vendRows) ? vendRows : []).map((r) => ({
    id: String(r.id),
    nome: String(r.nome || ''),
    telefone: String(r.telefone || ''),
    email: String(r.email || ''),
    comissaoPct: Number(r.comissao_pct || 0),
    ativo: r.ativo !== false,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const administradoras: AdministradoraConsorcioItem[] = (Array.isArray(adminRows) ? adminRows : []).map((r) => ({
    id: String(r.id),
    nome: String(r.nome || ''),
    cnpj: String(r.cnpj || ''),
    contato: String(r.contato || ''),
    diaAssembleiaPadrao: Number(r.dia_assembleia_padrao || 15),
    ativo: r.ativo !== false,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const vendNomeMap = new Map(vendedores.map((v) => [v.id, v.nome]));
  const adminNomeMap = new Map(administradoras.map((a) => [a.id, a.nome]));

  const clientes: ClienteConsorcioItem[] = (Array.isArray(cliRows) ? cliRows : []).map((r) => {
    const vId = String(r.vendedor_id || r.dono_user_id || '');
    const donoNome = usuarioMap.get(String(r.dono_user_id || ''))?.name || '';
    return {
      id: String(r.id),
      nome: String(r.nome || ''),
      cpfCnpj: String(r.cpf_cnpj || ''),
      telefone: String(r.telefone || ''),
      email: String(r.email || ''),
      vendedorId: vId,
      vendedorNome: String(r.vendedor_nome || vendNomeMap.get(vId) || donoNome || ''),
      whatsappGrupoJid: String(r.whatsapp_grupo_jid || ''),
      whatsappGrupoNome: String(r.whatsapp_grupo_nome || ''),
      status: (String(r.status || 'ativo') as StatusClienteConsorcio) || 'ativo',
      observacoes: String(r.observacoes || ''),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
      donoUserId: String(r.dono_user_id || ''),
    };
  });

  const cliNomeMap = new Map(clientes.map((c) => [c.id, c.nome]));

  const cotas: CotaConsorcioItem[] = (Array.isArray(cotaRows) ? cotaRows : []).map((r) => {
    const vId = String(r.vendedor_id || r.dono_user_id || '');
    const aId = String(r.administradora_id || '');
    const donoNome = usuarioMap.get(String(r.dono_user_id || ''))?.name || '';
    return {
      id: String(r.id),
      clienteId: String(r.cliente_id || ''),
      clienteNome: cliNomeMap.get(String(r.cliente_id || '')) || '',
      vendedorId: vId,
      vendedorNome: String(r.vendedor_nome || vendNomeMap.get(vId) || donoNome || ''),
      administradoraId: aId,
      administradora: String(r.administradora || adminNomeMap.get(aId) || consorciadoraNome || ''),
      tipoBem: (String(r.tipo_bem || 'imovel') as TipoBemConsorcio) || 'imovel',
      grupo: String(r.grupo || ''),
      cota: String(r.cota || ''),
      apelido: String(r.apelido || ''),
      whatsappGrupoJid: String(r.whatsapp_grupo_jid || ''),
      whatsappGrupoNome: String(r.whatsapp_grupo_nome || ''),
      valorCarta: Number(r.valor_carta || 0),
      valorParcela: Number(r.valor_parcela || 0),
      diaVencimento: Number(r.dia_vencimento || 10),
      diaAssembleia: Number(r.dia_assembleia || 15),
      parcelasPagas: Number(r.parcelas_pagas || 0),
      prazoTotal: Number(r.prazo_total || 180),
      comissaoPct: Number(r.comissao_pct || 0),
      comissaoParcelas: Math.max(1, Number(r.comissao_parcelas || 1)),
      status: (String(r.status || 'ativa') as StatusCotaConsorcio) || 'ativa',
      observacoes: String(r.observacoes || ''),
      createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
    };
  });

  const boletos: BoletoConsorcioItem[] = (Array.isArray(bolRows) ? bolRows : []).map((r) => ({
    id: String(r.id),
    clienteId: String(r.cliente_id || ''),
    clienteNome: String(r.cliente_nome || cliNomeMap.get(String(r.cliente_id || '')) || ''),
    cotaId: String(r.cota_id || ''),
    grupo: String(r.grupo || ''),
    cota: String(r.cota || ''),
    arquivoNome: String(r.arquivo_nome || ''),
    pagadorExtraido: String(r.pagador_extraido || ''),
    cpfCnpjExtraido: String(r.cpf_cnpj_extraido || ''),
    valor: Number(r.valor || 0),
    vencimento: String(r.vencimento || ''),
    linhaDigitavel: String(r.linha_digitavel || ''),
    pixCopiaCola: String(r.pix_copia_cola || ''),
    destinoJid: String(r.destino_jid || ''),
    destinoNome: String(r.destino_nome || ''),
    statusEnvio: (String(r.status_envio || 'pendente') as BoletoConsorcioItem['statusEnvio']) || 'pendente',
    erroEnvio: String(r.erro_envio || ''),
    enviadoEm: r.enviado_em ? new Date(r.enviado_em).toISOString() : '',
    pagoEm: r.pago_em ? new Date(r.pago_em).toISOString() : '',
    loteId: String(r.lote_id || ''),
    entregueEm: r.entregue_em ? new Date(r.entregue_em).toISOString() : '',
    lidoEm: r.lido_em ? new Date(r.lido_em).toISOString() : '',
    lidoPor: String(r.lido_por || ''),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const hoje = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const mesAtual = hoje.toISOString().slice(0, 7);
  const diaHoje = hoje.getUTCDate();

  // Acompanhamento de boletos por vendedor (agregado no banco: o histórico carregado é limitado)
  const statsBoletos = new Map<string, any>();
  const cfgEquipe = new Map<string, any>();
  let conectadosWa = new Set<string>();
  if (papelUsuario === 'gestor') {
    const [st, cf] = await Promise.all([
      db
        .$queryRawUnsafe<any[]>(
          `SELECT dono_user_id,
                  COUNT(*) FILTER (WHERE status_envio = 'enviado' AND enviado_em >= date_trunc('month', NOW() - INTERVAL '3 hours'))::int AS enviados,
                  COUNT(*) FILTER (WHERE entregue_em >= date_trunc('month', NOW() - INTERVAL '3 hours'))::int AS entregues,
                  COUNT(*) FILTER (WHERE lido_em >= date_trunc('month', NOW() - INTERVAL '3 hours'))::int AS vistos,
                  COUNT(*) FILTER (WHERE pago_em >= date_trunc('month', NOW() - INTERVAL '3 hours'))::int AS pagos,
                  COUNT(*) FILTER (WHERE status_envio = 'fila')::int AS na_fila,
                  COUNT(*) FILTER (WHERE status_envio = 'erro' AND created_at >= date_trunc('month', NOW() - INTERVAL '3 hours'))::int AS erros,
                  MAX(enviado_em) AS ultimo_envio
             FROM consorcio_boletos WHERE dono_user_id = ANY($1::text[]) GROUP BY dono_user_id`,
          equipeUserIds
        )
        .catch(() => []),
      db
        .$queryRawUnsafe<any[]>(`SELECT dono_user_id, telefone_assessor FROM consorcio_config WHERE dono_user_id = ANY($1::text[])`, equipeUserIds)
        .catch(() => []),
    ]);
    for (const r of Array.isArray(st) ? st : []) statsBoletos.set(String(r.dono_user_id), r);
    for (const r of Array.isArray(cf) ? cf : []) cfgEquipe.set(String(r.dono_user_id), r);
    conectadosWa = new Set(
      listarSessoesBaileysAtivas()
        .filter((s) => s.connected || s.userId)
        .map((s) => s.ownerId)
    );
    // Fora do processo do WhatsApp (ex.: painel servido por outra instância), usa o status salvo
    const salvos = await db
      .$queryRawUnsafe<any[]>(
        `SELECT id FROM whatsapp_config WHERE id = ANY($1::text[]) AND status = 'conectado'`,
        equipeUserIds.map((u) => ownerIdWhatsAppConsorcio(u))
      )
      .catch(() => []);
    for (const r of Array.isArray(salvos) ? salvos : []) conectadosWa.add(String(r.id));
  }

  // Resumo por vendedor da equipe (quando Gestor)
  const equipeResumo: ResumoVendedorEquipe[] =
    papelUsuario === 'gestor'
      ? equipeUserIds.map((uid) => {
          const sb = statsBoletos.get(uid) || {};
          const uInfo = usuarioMap.get(uid) || { name: uid === donoUserId ? 'Minha Carteira (Gestor)' : 'Vendedor', email: '' };
          const clisU = (Array.isArray(cliRows) ? cliRows : []).filter((r) => String(r.dono_user_id) === uid);
          const cotasU = (Array.isArray(cotaRows) ? cotaRows : []).filter((r) => String(r.dono_user_id) === uid);
          const ativasU = cotasU.filter((r) => r.status !== 'cancelada' && r.status !== 'quitada');
          const bolsU = (Array.isArray(bolRows) ? bolRows : []).filter(
            (r) =>
              String(r.dono_user_id) === uid &&
              String(r.status_envio) === 'enviado' &&
              (r.enviado_em ? new Date(r.enviado_em).toISOString() : String(r.created_at || '')).startsWith(mesAtual)
          );
          return {
            userId: uid,
            nome: uInfo.name || 'Vendedor',
            email: uInfo.email || '',
            totalClientes: clisU.length,
            totalCotasAtivas: ativasU.length,
            totalContempladas: cotasU.filter((r) => r.status === 'contemplada').length,
            volumeCartas: ativasU.reduce((acc, r) => acc + Number(r.valor_carta || 0), 0),
            boletosEnviadosMes: Number(sb.enviados ?? bolsU.length),
            whatsappConectado: conectadosWa.has(ownerIdWhatsAppConsorcio(uid)),
            boletosEntreguesMes: Number(sb.entregues || 0),
            boletosVistosMes: Number(sb.vistos || 0),
            boletosPagosMes: Number(sb.pagos || 0),
            boletosNaFila: Number(sb.na_fila || 0),
            boletosErroMes: Number(sb.erros || 0),
            ultimoEnvio: sb.ultimo_envio ? new Date(sb.ultimo_envio).toISOString() : '',
            telefoneConsultorCadastrado: somenteDigitos(String(cfgEquipe.get(uid)?.telefone_assessor || '')).length >= 10,
          };
        })
      : [];

  const cotasAtivas = cotas.filter((c) => c.status !== 'cancelada' && c.status !== 'quitada');
  const proximasAssembleias = cotasAtivas.filter((c) => {
    const diff = c.diaAssembleia - diaHoje;
    return diff >= 0 && diff <= 7;
  }).length;

  const resumo: ResumoConsorcio = {
    totalClientes: clientes.length,
    totalCotasAtivas: cotasAtivas.length,
    totalContempladas: cotas.filter((c) => c.status === 'contemplada').length,
    carteiraTotalCartas: cotasAtivas.reduce((acc, c) => acc + c.valorCarta, 0),
    carteiraParcelasMensal: cotasAtivas.reduce((acc, c) => acc + c.valorParcela, 0),
    boletosEnviadosMes: boletos.filter(
      (b) => b.statusEnvio === 'enviado' && (b.enviadoEm || b.createdAt).startsWith(mesAtual)
    ).length,
    boletosPendentes: boletos.filter((b) => b.statusEnvio === 'pendente').length,
    clientesSemGrupo: clientes.filter((c) => c.status !== 'inativo' && !c.whatsappGrupoJid).length,
    proximasAssembleias,
  };

  const reunioes: ReuniaoLeadConsorcioItem[] = (Array.isArray(reunRows) ? reunRows : []).map((r) => ({
    id: String(r.id),
    clienteId: String(r.cliente_id || ''),
    leadNome: String(r.lead_nome || ''),
    leadTelefone: String(r.lead_telefone || ''),
    leadEmail: String(r.lead_email || ''),
    titulo: String(r.titulo || 'Apresentação de Consórcio'),
    tipoBemInteresse: (String(r.tipo_bem_interesse || 'imovel') as TipoBemConsorcio) || 'imovel',
    valorCartaInteresse: Number(r.valor_carta_interesse || 0),
    dataHoraIso: String(r.data_hora_iso || ''),
    duracaoMin: Number(r.duracao_min || 45),
    status: (String(r.status || 'agendada') as StatusReuniaoLeadConsorcio) || 'agendada',
    meetLink: String(r.meet_link || ''),
    googleEventId: String(r.google_event_id || ''),
    observacoes: String(r.observacoes || ''),
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const conhecimentosZoe: ConhecimentoZoeItem[] = (Array.isArray(zoeRows) ? zoeRows : []).map((r) => ({
    id: String(r.id),
    categoria: (String(r.categoria || 'faq') as CategoriaConhecimentoZoe) || 'faq',
    titulo: String(r.titulo || ''),
    conteudo: String(r.conteudo || ''),
    ativo: r.ativo !== false,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const ofertas: OfertaConsorcioItem[] = (Array.isArray(ofertaRows) ? ofertaRows : []).map(mapearOfertaRow);

  return {
    config,
    vendedores,
    administradoras,
    equipeResumo,
    clientes,
    cotas,
    boletos,
    reunioes,
    conhecimentosZoe,
    ofertas,
    googleConnected,
    googleEventos,
    resumo,
  };
}

/** Fallback heurístico determinístico para cadastro rápido via linguagem natural (quando IA estiver offline). */
export function extrairCadastroConsorcioHeuristico(texto: string): {
  nome: string;
  cpfCnpj: string;
  telefone: string;
  vendedor: string;
  administradora: string;
  tipoBem: TipoBemConsorcio;
  grupo: string;
  cota: string;
  valorCarta: string;
  valorParcela: string;
  diaVencimento: string;
  diaAssembleia: string;
} {
  const t = String(texto || '').trim();
  const docM = t.match(/\b(\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{11}|\d{14})\b/);
  const cpfCnpj = docM ? formatarCpfCnpj(docM[1]) : '';

  const telM = t.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9\d{4}[\s\-]?\d{4}/);
  const telefone = telM ? somenteDigitos(telM[0]) : '';

  const vendM = t.match(/(?:vendedor|consultor|assessor)[:\s\-]+([A-Za-zÀ-ÿ\s]{2,40}?)(?=[,;\n]|cpf|cnpj|tel|grupo|cota|porto|ademicon|embracon|rodobens|sicredi|consorciadora|$)/i);
  const vendedor = vendM ? vendM[1].trim() : '';

  const grupoM = t.match(/\bgrupo[:\s\-]*([A-Z0-9]{2,10})\b/i);
  const cotaM = t.match(/\bcota[:\s\-]*(\d{1,6})\b/i);
  const vencM = t.match(/(?:vence|vencimento)(?:\s+dia)?[:\s]*(\d{1,2})\b/i);
  const assM = t.match(/assembleia(?:\s+dia)?[:\s]*(\d{1,2})\b/i);

  let valorCarta = '';
  const cartaMil = t.match(/(?:carta|cr[eé]dito|im[oó]vel|ve[ií]culo|carro|caminh[aã]o)?\s*(?:de\s*)?R?\$?\s*(\d{2,4})\s*mil\b/i);
  const cartaCheia = t.match(/(?:carta|cr[eé]dito)\s*(?:de\s*)?R?\$?\s*([\d.]+(?:,\d{2})?)/i);
  if (cartaMil) {
    valorCarta = `${Number(cartaMil[1]) * 1000},00`;
  } else if (cartaCheia) {
    valorCarta = cartaCheia[1];
  }

  let valorParcela = '';
  const parcM = t.match(/parcela\s*(?:de\s*)?R?\$?\s*([\d.]+(?:,\d{2})?)/i);
  if (parcM) valorParcela = parcM[1];

  const tNorm = normalizarTextoConsorcio(t);
  let tipoBem: TipoBemConsorcio = 'imovel';
  if (/veic|carro|moto|auto/.test(tNorm)) tipoBem = 'veiculo';
  else if (/pesad|caminh|frota|maquin/.test(tNorm)) tipoBem = 'pesados';
  else if (/agro|trator|colheit/.test(tNorm)) tipoBem = 'agro';
  else if (/servic|cirurg|viagem|estetic/.test(tNorm)) tipoBem = 'servicos';

  const admins = ['Porto Seguro', 'Ademicon', 'Embracon', 'Rodobens', 'Sicredi', 'Itaú', 'Bradesco', 'Caixa', 'Santander', 'BB', 'HS Consórcios', 'Randon', 'Magalu', 'Servopa', 'Recon'];
  const consM = t.match(/(?:consorciadora|administradora)[:\s\-]+([A-Za-zÀ-ÿ0-9\s]{2,40}?)(?=[,;\n]|grupo|cota|imovel|veiculo|vendedor|$)/i);
  const administradora =
    (consM ? consM[1].trim() : '') ||
    admins.find((a) => tNorm.includes(normalizarTextoConsorcio(a))) ||
    '';

  const primeiraParte = t.split(/[,;\n]|cpf|cnpj|tel|whats|vendedor|consorciadora|administradora|grupo|cota|porto|ademicon|embracon|rodobens|sicredi/i)[0].trim();
  const nome = primeiraParte.length >= 3 && primeiraParte.length <= 70 ? primeiraParte : '';

  return {
    nome,
    cpfCnpj,
    telefone,
    vendedor,
    administradora,
    tipoBem,
    grupo: grupoM ? grupoM[1] : '',
    cota: cotaM ? cotaM[1] : '',
    valorCarta,
    valorParcela,
    diaVencimento: vencM ? vencM[1] : '10',
    diaAssembleia: assM ? assM[1] : '15',
  };
}

export async function executarAssistenteConsorcio(params: {
  donoUserId: string;
  modo: 'cadastro' | 'duvida' | 'mensagem' | 'simular_lead';
  texto: string;
}): Promise<{ resposta?: string; campos?: Record<string, any>; usadoFallback?: boolean }> {
  const painel = await carregarPainelConsorcio(params.donoUserId);
  const nomeIA = painel.config.nomeAssistente || 'Zoe';

  if (params.modo === 'cadastro') {
    const fallback = extrairCadastroConsorcioHeuristico(params.texto);
    try {
      const r = await generateText({
        system:
          `Você é ${nomeIA}, assistente de consórcios no WhatsApp. Extraia os dados do cliente, vendedor e consorciadora do texto abaixo e responda SOMENTE um JSON válido com as chaves: ` +
          `nome, cpfCnpj, telefone, vendedor, administradora, tipoBem (imovel|veiculo|pesados|servicos|agro|outro), grupo, cota, valorCarta, valorParcela, diaVencimento, diaAssembleia. ` +
          `Se algum campo não estiver no texto, use "". Sem markdown.`,
        messages: [{ role: 'user', content: params.texto }],
        maxTokens: 350,
        temperature: 0.1,
      });
      if (!r.text) throw new Error(r.error || 'IA indisponível');
      const limpo = r.text.replace(/```json|```/g, '').trim();
      const parsed = JSON.parse(limpo);
      return {
        campos: {
          ...fallback,
          ...Object.fromEntries(
            Object.entries(parsed || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined)
          ),
        },
      };
    } catch {
      return { campos: fallback, usadoFallback: true };
    }
  }

  const ensinamentosAtivos = painel.conhecimentosZoe
    .filter((k) => k.ativo && k.conteudo.trim())
    .slice(0, 30)
    .map((k) => `[${k.categoria.toUpperCase()}] ${k.titulo}: ${k.conteudo.slice(0, 900)}`)
    .join('\n');

  const catalogoOfertas = formatarCatalogoOfertasParaIa(painel.ofertas || []);
  const blocoTreinamento = [
    INTELIGENCIA_NATIVA_CONSORCIOS,
    painel.config.consorciadoraNome ? `\nCONSORCIADORA VINCULADA: ${painel.config.consorciadoraNome}` : '',
    painel.config.tomVozZoe ? `TOM DE VOZ CONFIGURADO: ${painel.config.tomVozZoe}` : '',
    painel.config.regrasOuroZoe ? `REGRAS DE OURO DO ASSESSOR:\n${painel.config.regrasOuroZoe}` : '',
    catalogoOfertas ? `\n${catalogoOfertas}` : '',
    ensinamentosAtivos ? `\nBASE DE CONHECIMENTO ENSINADA PELO ASSESSOR (PRIORIDADE MÁXIMA):\n${ensinamentosAtivos}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const assinaturaIA = assinaturaAssistenteConsorcio(painel.config);
  const nomeConsultor = painel.config.consultorNome || 'seu consultor';

  const contextoCarteira = [
    `Consultor titular: ${nomeConsultor}`,
    `Assessoria: ${painel.config.nomeAssessoria}`,
    `Consorciadora vinculada: ${painel.config.consorciadoraNome || painel.config.administradoras || 'não informada'}`,
    `Clientes cadastrados: ${painel.resumo.totalClientes} (${painel.resumo.clientesSemGrupo} sem grupo WhatsApp vinculado)`,
    `Cotas ativas: ${painel.resumo.totalCotasAtivas} | Contempladas: ${painel.resumo.totalContempladas}`,
    `Volume total de cartas ativas: R$ ${painel.resumo.carteiraTotalCartas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
    `Boletos enviados no mês: ${painel.resumo.boletosEnviadosMes}`,
    `Assembleias nos próximos 7 dias: ${painel.resumo.proximasAssembleias}`,
    '',
    'Amostra de clientes e cotas:',
    ...painel.cotas.slice(0, 25).map(
      (ct) =>
        `- ${ct.clienteNome || 'Cliente'} | Vendedor: ${ct.vendedorNome || 'N/I'} | Consorciadora: ${ct.administradora || 'N/I'} | ${ct.tipoBem} | Grupo ${ct.grupo} Cota ${ct.cota} | Carta R$ ${ct.valorCarta} | Parcela R$ ${ct.valorParcela} | Venc dia ${ct.diaVencimento} | Assembleia dia ${ct.diaAssembleia} | Status: ${ct.status}`
    ),
  ].join('\n');

  const instrucaoModo =
    params.modo === 'mensagem'
      ? `Redija uma mensagem limpa, cordial e profissional em português pronta para copiar e enviar no grupo de WhatsApp do cliente (objetiva e persuasiva, respeitando o tom de voz configurado, assinando como ${assinaturaIA}).`
      : params.modo === 'simular_lead'
        ? `Você está ATENDENDO UM LEAD/CLIENTE NO WHATSAPP agora. Responda diretamente ao lead em primeira pessoa apresentando-se como ${assinaturaIA}, de forma natural e consultiva, quebrando objeções com a base de inteligência e ensinamentos abaixo, sem revelar dados internos de outros clientes, e convidando para uma conversa rápida no Google Meet com ${nomeConsultor} quando fizer sentido.`
        : `Responda com precisão executiva ao consultor ${nomeConsultor} usando a inteligência de consórcios, os ensinamentos cadastrados e os dados reais da carteira abaixo.`;

  try {
    const r = await generateText({
      system: `Você é ${assinaturaIA}, especialista sênior em consórcios.\n${instrucaoModo}\n\n${blocoTreinamento}\n\nDADOS REAIS DA CARTEIRA:\n${contextoCarteira}`,
      messages: [{ role: 'user', content: params.texto }],
      maxTokens: 750,
      temperature: 0.35,
    });
    if (!r.text) throw new Error(r.error || 'IA indisponível');
    return { resposta: r.text.trim() };
  } catch {
    const fmt = (v: number) =>
      new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
    return {
      usadoFallback: true,
      resposta:
        `Resumo atual da carteira (${painel.config.nomeAssessoria}):\n` +
        `• ${painel.resumo.totalClientes} cliente(s) · ${painel.resumo.totalCotasAtivas} cota(s) ativa(s) (${painel.resumo.totalContempladas} contemplada(s))\n` +
        `• Volume em cartas: ${fmt(painel.resumo.carteiraTotalCartas)}\n` +
        `• Boletos disparados no mês: ${painel.resumo.boletosEnviadosMes}\n` +
        `• Clientes sem grupo WhatsApp: ${painel.resumo.clientesSemGrupo}\n` +
        `• Assembleias nos próximos 7 dias: ${painel.resumo.proximasAssembleias}`,
    };
  }
}

/**
 * Atendimento automático do Assistente Virtual no WhatsApp próprio do Assessor de Consórcios.
 * Responde dúvidas do cliente sobre suas cotas, vencimentos, assembleias e último boleto enviado.
 */
export async function processarMensagemConsorcioWhatsApp(params: {
  donoUserId: string;
  remoteJid: string;
  telefoneRemetente?: string;
  texto: string;
}): Promise<string | null> {
  const texto = String(params.texto || '').trim();
  if (!texto) return null;

  const painel = await carregarPainelConsorcio(params.donoUserId);
  const ehGrupo = params.remoteJid.endsWith('@g.us');
  if (ehGrupo && !painel.config.responderGruposAuto) {
    // Grupo sem resposta automática: a assistente não fala no grupo, mas ainda registra
    // comprovantes (baixa da parcela ou lance) e o consultor fica sabendo.
    const clienteGrupo = painel.clientes.find((c) => c.whatsappGrupoJid === params.remoteJid);
    if (clienteGrupo && detectarComprovantePagamentoConsorcio(texto).ehComprovante) {
      const cotasGrupo = painel.cotas.filter((c) => c.clienteId === clienteGrupo.id && c.status !== 'cancelada');
      await tratarComprovanteConsorcio({ donoUserId: params.donoUserId, painel, cliente: clienteGrupo, cotasCli: cotasGrupo, texto }).catch(() => null);
    }
    return null;
  }

  const telLimpo = somenteDigitos(params.telefoneRemetente || params.remoteJid.split('@')[0] || '');
  const cliente = ehGrupo
    ? painel.clientes.find((c) => c.whatsappGrupoJid === params.remoteJid)
    : painel.clientes.find((c) => {
        const cTel = somenteDigitos(c.telefone);
        if (!cTel || !telLimpo) return false;
        // Checagem de DDD + 8 últimos dígitos (isolamento estrito)
        const a = telLimpo.replace(/^55/, '');
        const b = cTel.replace(/^55/, '');
        return a.slice(-10) === b.slice(-10) || (a.slice(0, 2) === b.slice(0, 2) && a.slice(-8) === b.slice(-8));
      });

  const tNorm = normalizarTextoConsorcio(texto);
  const nomeIA = painel.config.nomeAssistente || 'Zoe';

  // 0) MODO CONSULTOR: se quem mandou mensagem/áudio é o próprio assessor ou equipe,
  // a Zoe executa cadastros, atualização de cotas, agendamentos Meet e consultas direto no sistema!
  if (
    !ehGrupo &&
    ehTelefoneAssessorOuEquipe(
      telLimpo,
      painel.config.telefoneAssessor,
      painel.config.telefonesEquipe
    )
  ) {
    const cmd = classificarComandoConsultorZoe(texto);
    const fmtBRL = (v: number) =>
      new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);

    if (cmd.tipo === 'ajuda') {
      return (
        `Olá! Sou a *${nomeIA}* no *Modo Consultor*. Pode mandar texto ou áudio que eu preencho direto no sistema:\n\n` +
        `• *Cadastrar cliente + cota:*\n  _"Cadastra João Silva, CPF 123.456.789-00, tel 46999887766, imóvel 400 mil, grupo 1045 cota 088, parcela 2.450, vence dia 15, assembleia dia 20"_\n\n` +
        `• *Atualizar status da cota:*\n  _"Cota 088 do grupo 1045 foi contemplada"_ (ou atrasada / lance ofertado / quitada)\n\n` +
        `• *Agendar Google Meet:*\n  _"Agenda Meet com Rafael Souza tel 46999112233 amanhã às 15h"_\n\n` +
        `• *Consultar carteira:*\n  _"Resumo da carteira"_ ou _"Minha agenda de hoje"_`
      );
    }

    if (cmd.tipo === 'cadastrar_cliente_cota') {
      const iaCad = await executarAssistenteConsorcio({
        donoUserId: params.donoUserId,
        modo: 'cadastro',
        texto,
      });
      const c = iaCad.campos || {};
      const nomeCli = String(c.nome || '').trim();
      const cpfCli = c.cpfCnpj ? formatarCpfCnpj(String(c.cpfCnpj)) : '';
      const cpfDig = somenteDigitos(cpfCli);
      const telCli = String(c.telefone || '').trim();
      const admCli = String(c.administradora || painel.config.consorciadoraNome || '').trim();
      const tipoBem = (String(c.tipoBem || 'imovel').trim() as TipoBemConsorcio) || 'imovel';
      const grupo = String(c.grupo || '').trim();
      const cotaRaw = String(c.cota || '').trim();
      const valorCarta = Math.max(0, parseValorBR(c.valorCarta) || 0);
      const valorParcela = Math.max(0, parseValorBR(c.valorParcela) || 0);
      const diaVenc = Math.min(31, Math.max(1, Math.trunc(Number(c.diaVencimento || 10))));
      const diaAss = Math.min(31, Math.max(1, Math.trunc(Number(c.diaAssembleia || 15))));

      // Localiza cliente existente por CPF ou nome
      let cliAlvo =
        (cpfDig.length >= 11
          ? painel.clientes.find((cl) => somenteDigitos(cl.cpfCnpj) === cpfDig)
          : undefined) ||
        (nomeCli
          ? painel.clientes.find(
              (cl) => normalizarTextoConsorcio(cl.nome) === normalizarTextoConsorcio(nomeCli)
            ) ||
            painel.clientes.find((cl) =>
              normalizarTextoConsorcio(cl.nome).includes(normalizarTextoConsorcio(nomeCli))
            )
          : undefined);

      if (!cliAlvo && !nomeCli) {
        return (
          `Não consegui identificar o nome do cliente na mensagem. Pode enviar assim?\n\n` +
          `_"Cadastra João Silva, CPF 123.456.789-00, tel 46999887766, imóvel 400 mil, grupo 1045 cota 088, parcela 2.450"_`
        );
      }

      let clienteCriadoAgora = false;
      if (!cliAlvo) {
        const novoCliId = crypto.randomUUID();
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_clientes
            (id, dono_user_id, nome, cpf_cnpj, telefone, email, vendedor_id, vendedor_nome, whatsapp_grupo_jid, whatsapp_grupo_nome, status, observacoes, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,'','','','','','ativo','Cadastrado via WhatsApp pela Zoe',NOW(),NOW())`,
          novoCliId,
          params.donoUserId,
          nomeCli,
          cpfCli,
          telCli
        );
        cliAlvo = {
          id: novoCliId,
          nome: nomeCli,
          cpfCnpj: cpfCli,
          telefone: telCli,
          email: '',
          vendedorId: '',
          vendedorNome: '',
          whatsappGrupoJid: '',
          whatsappGrupoNome: '',
          status: 'ativo',
          observacoes: '',
          createdAt: new Date().toISOString(),
        };
        clienteCriadoAgora = true;
      }

      const temDadosCota = Boolean(grupo || cotaRaw || valorCarta > 0 || valorParcela > 0);
      let cotasCriadas: string[] = [];
      if (temDadosCota) {
        const codigos = cotaRaw
          ? cotaRaw.split(/[,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 15)
          : ['001'];
        for (const cod of codigos) {
          await db.$executeRawUnsafe(
            `INSERT INTO consorcio_cotas
              (id, dono_user_id, cliente_id, vendedor_id, vendedor_nome, administradora_id, administradora, tipo_bem, grupo, cota, apelido, whatsapp_grupo_jid, whatsapp_grupo_nome, valor_carta, valor_parcela, dia_vencimento, dia_assembleia, parcelas_pagas, prazo_total, status, observacoes, created_at, updated_at)
             VALUES ($1,$2,$3,'','','',$4,$5,$6,$7,'','','',$8,$9,$10,$11,0,180,'ativa','Cadastrada via WhatsApp pela Zoe',NOW(),NOW())`,
            crypto.randomUUID(),
            params.donoUserId,
            cliAlvo.id,
            admCli,
            tipoBem,
            grupo || 'A definir',
            cod,
            valorCarta,
            valorParcela,
            diaVenc,
            diaAss
          );
          cotasCriadas.push(cod);
        }
      }

      return (
        `✅ *Lançado no sistema pela ${nomeIA}!*\n\n` +
        `• *Cliente:* ${cliAlvo.nome}${clienteCriadoAgora ? ' _(novo cadastro)_' : ' _(já existente)_'}\n` +
        (cliAlvo.cpfCnpj ? `• *CPF/CNPJ:* ${cliAlvo.cpfCnpj}\n` : '') +
        (cliAlvo.telefone ? `• *WhatsApp:* ${cliAlvo.telefone}\n` : '') +
        (cotasCriadas.length > 0
          ? `\n*Cota(s) registrada(s):*\n` +
            `• Administradora: ${admCli || 'Padrão'}\n` +
            `• Grupo ${grupo || 'A definir'} · Cota(s): ${cotasCriadas.join(', ')}\n` +
            (valorCarta > 0 ? `• Carta: ${fmtBRL(valorCarta)}` : '') +
            (valorParcela > 0 ? ` | Parcela: ${fmtBRL(valorParcela)}` : '') +
            `\n• Vencimento dia ${diaVenc} · Assembleia dia ${diaAss}`
          : `\n_Nenhuma cota informada — se quiser, me mande grupo, cota e valor que eu adiciono!_`)
      ).trim();
    }

    if (cmd.tipo === 'atualizar_status_cota' && cmd.cota && cmd.novoStatus) {
      const cotaAlvoNorm = normalizarCodigoCota(cmd.cota);
      const grupoAlvoNorm = cmd.grupo ? normalizarCodigoCota(cmd.grupo) : '';
      const candidatas = painel.cotas.filter((ct) => {
        if (normalizarCodigoCota(ct.cota) !== cotaAlvoNorm) return false;
        if (grupoAlvoNorm && normalizarCodigoCota(ct.grupo) !== grupoAlvoNorm) return false;
        return true;
      });

      const cotaHit =
        candidatas.length === 1
          ? candidatas[0]
          : candidatas.find((ct) =>
              tNorm.includes(normalizarTextoConsorcio(ct.clienteNome || ''))
            ) || candidatas[0];

      if (!cotaHit) {
        return `Não encontrei nenhuma cota *${cmd.cota}*${cmd.grupo ? ` no grupo *${cmd.grupo}*` : ''} na sua carteira.`;
      }

      await db.$executeRawUnsafe(
        `UPDATE consorcio_cotas SET status = $1, updated_at = NOW() WHERE id = $2 AND dono_user_id = $3`,
        cmd.novoStatus,
        cotaHit.id,
        params.donoUserId
      );

      const labelStatus: Record<StatusCotaConsorcio, string> = {
        ativa: 'Ativa',
        contemplada: 'Contemplada 🎉',
        lance_ofertado: 'Lance Ofertado',
        atrasada: 'Em Atraso',
        quitada: 'Quitada',
        cancelada: 'Cancelada',
      };

      const sugestaoCliente =
        cmd.novoStatus === 'contemplada'
          ? `\n\nMensagem pronta para o cliente:\n_Parabéns, ${(cotaHit.clienteNome || '').split(/\s+/)[0]}! A sua cota ${cotaHit.grupo}/${cotaHit.cota} foi contemplada! 🎉 Vou te passar os próximos passos para liberar a carta de crédito._`
          : cmd.novoStatus === 'ativa' && cotaHit.status === 'lance_ofertado'
            ? `\n\nO lance não saiu desta vez: a cota voltou para *Ativa*. Vale combinar com o cliente o lance da próxima assembleia.`
            : '';
      return (
        `✅ *Status atualizado no sistema!*\n\n` +
        `• *Cliente:* ${cotaHit.clienteNome}\n` +
        `• *Cota:* Grupo ${cotaHit.grupo} · Cota ${cotaHit.cota}${cotaHit.apelido ? ` (${cotaHit.apelido})` : ''}\n` +
        `• *Novo status:* ${labelStatus[cmd.novoStatus]}` +
        sugestaoCliente
      );
    }

    if (cmd.tipo === 'agendar_reuniao' && cmd.agendamento) {
      if (!cmd.agendamento.dataHoraIso) {
        return `Para agendar o Google Meet, me informe o dia e horário (ex.: *"Agenda Meet com Rafael Souza tel 46999112233 amanhã às 15h"*).`;
      }
      const leadNome = cmd.leadNome || 'Lead WhatsApp';
      const leadTel = cmd.leadTelefone || '';
      const titulo = `Conversa de Consórcio · ${leadNome}`;
      const gRes = await criarEventoGoogleMeetUsuario({
        userId: params.donoUserId,
        titulo,
        dataHoraIso: cmd.agendamento.dataHoraIso,
        duracaoMin: 45,
        descricao: `Agendado pelo consultor via WhatsApp (${nomeIA}).\nTelefone lead: ${leadTel}`,
        attendeesEmails: [],
        gerarMeet: true,
      }).catch(() => null);

      await db.$executeRawUnsafe(
        `INSERT INTO consorcio_reunioes
          (id, dono_user_id, cliente_id, lead_nome, lead_telefone, lead_email, titulo, tipo_bem_interesse, valor_carta_interesse, data_hora_iso, duracao_min, status, meet_link, google_event_id, observacoes, created_at, updated_at)
         VALUES ($1,$2,'',$3,$4,'',$5,'imovel',0,$6,45,'agendada',$7,$8,'Agendada pelo consultor no WhatsApp',NOW(),NOW())`,
        crypto.randomUUID(),
        params.donoUserId,
        leadNome,
        leadTel,
        titulo,
        cmd.agendamento.dataHoraIso,
        gRes?.meetLink || '',
        gRes?.eventId || ''
      );

      const dataBr = cmd.agendamento.dataIso.split('-').reverse().join('/');
      return (
        `✅ *Reunião agendada no sistema!*\n\n` +
        `• *Lead:* ${leadNome}${leadTel ? ` (${leadTel})` : ''}\n` +
        `• *Data:* ${dataBr} às ${cmd.agendamento.hora}\n` +
        (gRes?.meetLink
          ? `• *Google Meet:* ${gRes.meetLink}\n\n_(Já está salva na sua Google Agenda e na aba Agenda Meet)_`
          : `• _Conecte a Google Agenda no painel para gerar o link do Meet automaticamente._`)
      );
    }

    if (cmd.tipo === 'resumo_carteira') {
      const { hojeIso } = agoraBrasiliaPartes();
      const reunioesHoje = painel.reunioes.filter(
        (r) => r.status !== 'cancelada' && r.dataHoraIso.startsWith(hojeIso)
      );
      const atrasadas = painel.cotas.filter((c) => c.status === 'atrasada');
      return (
        `📊 *Resumo da sua Carteira (${painel.config.nomeAssessoria})*\n\n` +
        `• *Clientes:* ${painel.resumo.totalClientes} (${painel.resumo.clientesSemGrupo} sem grupo WhatsApp)\n` +
        `• *Volume em cartas ativas:* ${fmtBRL(painel.resumo.carteiraTotalCartas)}\n` +
        `• *Parcelas mensais:* ${fmtBRL(painel.resumo.carteiraParcelasMensal)}\n` +
        `• *Cotas:* ${painel.resumo.totalCotasAtivas} ativa(s) · ${painel.resumo.totalContempladas} contemplada(s)${atrasadas.length > 0 ? ` · ⚠️ ${atrasadas.length} em atraso` : ''}\n` +
        `• *Assembleias (7 dias):* ${painel.resumo.proximasAssembleias}\n` +
        `• *Reuniões Meet hoje:* ${reunioesHoje.length}` +
        (reunioesHoje.length > 0
          ? `\n` +
            reunioesHoje
              .slice(0, 5)
              .map((r) => `  - ${r.dataHoraIso.slice(11, 16)} ${r.leadNome}${r.meetLink ? ` (${r.meetLink})` : ''}`)
              .join('\n')
          : '')
      );
    }

    // Qualquer outra pergunta livre do consultor no WhatsApp → Zoe IA responde com o contexto da carteira
    const iaLivre = await executarAssistenteConsorcio({
      donoUserId: params.donoUserId,
      modo: 'duvida',
      texto,
    });
    if (iaLivre.resposta) return iaLivre.resposta;
  }

  // 1) Agendamento automático de reunião no Google Meet pela Zoe (chat privado)
  if (!ehGrupo && painel.config.zoeAgendarMeetAuto !== false) {
    const intAgenda = extrairIntencaoAgendamentoZoe(texto);
    if (intAgenda.querAgendar) {
      const ocupados = [
        ...painel.reunioes
          .filter((r) => r.status !== 'cancelada')
          .map((r) => r.dataHoraIso),
        ...painel.googleEventos.map((e) => e.dataHoraIso),
      ];

      if (!intAgenda.dataHoraIso) {
        const hojeBr = new Date(Date.now() - 3 * 60 * 60 * 1000);
        const amanhaDt = new Date(hojeBr.getTime() + 24 * 60 * 60 * 1000);
        const diaAlvo = intAgenda.dataIso || amanhaDt.toISOString().slice(0, 10);
        const livres = sugerirHorariosLivresZoe(diaAlvo, ocupados, 3);
        const diaFmt = diaAlvo.split('-').reverse().join('/');
        return (
          `Olá${cliente ? `, ${cliente.nome}` : ''}! Aqui é ${assinaturaAssistenteConsorcio(painel.config)}.\n\n` +
          `Posso agendar nossa conversa online com link do *Google Meet* agora mesmo! ` +
          (livres.length > 0
            ? `Para *${diaFmt}*, tenho horários livres às *${livres.join('*, *')}*.\n\n`
            : '') +
          `Me responda com o dia e horário que preferir (ex.: *"amanhã às 15h"*) que eu já confirmo e envio seu link do Meet!`
        );
      }

      const conflito = ocupados.some((oc) => oc.slice(0, 16) === intAgenda.dataHoraIso);
      const dataBr = intAgenda.dataIso.split('-').reverse().join('/');
      if (conflito) {
        const livres = sugerirHorariosLivresZoe(intAgenda.dataIso, ocupados, 3);
        return (
          `O horário de *${dataBr} às ${intAgenda.hora}* já está ocupado na agenda do assessor.\n\n` +
          (livres.length > 0
            ? `Temos horários livres em *${dataBr}* às *${livres.join('*, *')}*. Qual desses fica melhor para você?`
            : `Qual outro dia e horário ficaria melhor para conversarmos?`)
        );
      }

      const leadNome = cliente?.nome || 'Lead WhatsApp';
      const titulo = `Conversa de Consórcio · ${leadNome}`;
      const gRes = await criarEventoGoogleMeetUsuario({
        userId: params.donoUserId,
        titulo,
        dataHoraIso: intAgenda.dataHoraIso,
        duracaoMin: 45,
        descricao: `Agendado automaticamente pela ${nomeIA} no WhatsApp.\nTelefone: ${telLimpo}\nMensagem original: ${texto}`,
        attendeesEmails: cliente?.email ? [cliente.email] : [],
        gerarMeet: true,
      }).catch(() => null);

      await db.$executeRawUnsafe(
        `INSERT INTO consorcio_reunioes
          (id, dono_user_id, cliente_id, lead_nome, lead_telefone, lead_email, titulo, tipo_bem_interesse, valor_carta_interesse, data_hora_iso, duracao_min, status, meet_link, google_event_id, observacoes, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'imovel',0,$8,45,'confirmada',$9,$10,$11,NOW(),NOW())`,
        crypto.randomUUID(),
        params.donoUserId,
        cliente?.id || '',
        leadNome,
        telLimpo,
        cliente?.email || '',
        titulo,
        intAgenda.dataHoraIso,
        gRes?.meetLink || '',
        gRes?.eventId || '',
        `Agendado via WhatsApp com ${nomeIA}`
      ).catch(() => {});

      return (
        `Perfeito${cliente ? `, ${cliente.nome}` : ''}! Sua conversa está confirmada na agenda:\n\n` +
        `• *Assunto:* ${titulo}\n` +
        `• *Data:* ${dataBr} às ${intAgenda.hora}\n` +
        (gRes?.meetLink ? `• *Link Google Meet:* ${gRes.meetLink}\n` : '') +
        `\nQualquer ajuste é só me chamar aqui. Até lá!`
      );
    }
  }

  const perguntaTecnicaLead =
    /\b(consorcio|carta de credito|lance embutido|lance fixo|fgts|financiamento|incc|taxa de administracao|contemplar|contemplacao|como funciona|simulacao|simular)\b/.test(
      tNorm
    );

  // Se for lead novo no privado perguntando sobre consórcio e o assessor já tiver base/config de consórcio, Zoe responde com a inteligência treinada
  if (!cliente) {
    if (!ehGrupo && perguntaTecnicaLead && (painel.config.consorciadoraNome || painel.conhecimentosZoe.length > 0)) {
      const ia = await executarAssistenteConsorcio({
        donoUserId: params.donoUserId,
        modo: 'simular_lead',
        texto,
      });
      if (ia.resposta && !ia.usadoFallback) return ia.resposta;
    }
    return null;
  }

  const intencaoConsorcio =
    perguntaTecnicaLead ||
    /\b(boleto|2a via|segunda via|fatura|parcela|pix|codigo de barras|linha digitavel|assembleia|lances?|cota|grupo|contempla\w*|sorteio|vencimento|vence|comprovante|paguei|pago|protocolo)\b/.test(
      tNorm
    );
  if (!intencaoConsorcio) return null;

  const cotasCli = painel.cotas.filter((c) => c.clienteId === cliente.id && c.status !== 'cancelada');
  const boletosCli = painel.boletos.filter((b) => b.clienteId === cliente.id);

  // Leitura automática de comprovante (parcela ou lance) enviado pelo cliente no grupo ou privado
  const respComprovante = await tratarComprovanteConsorcio({ donoUserId: params.donoUserId, painel, cliente, cotasCli, texto });
  if (respComprovante) return respComprovante;

  return await responderClienteConsorcio({
    donoUserId: params.donoUserId,
    painel,
    cliente,
    cotasCli,
    boletosCli,
    texto,
    tNorm,
  });
}

/**
 * Resposta ao cliente sobre boleto, vencimento, assembleia, lance e contemplação.
 * Responde o que foi perguntado com os dados do sistema; quando precisa do consultor,
 * avisa o consultor de verdade antes de dizer ao cliente que avisou.
 */
export async function responderClienteConsorcio(params: {
  donoUserId: string;
  painel: Awaited<ReturnType<typeof carregarPainelConsorcio>>;
  cliente: ClienteConsorcioItem;
  cotasCli: CotaConsorcioItem[];
  boletosCli: BoletoConsorcioItem[];
  texto: string;
  tNorm: string;
}): Promise<string> {
  const { painel, cliente, cotasCli, boletosCli, tNorm } = params;
  const cfg = painel.config;
  const nome = cliente.nome.split(/\s+/)[0] || cliente.nome;
  const consultor = cfg.consultorNome ? `o consultor ${cfg.consultorNome}` : 'seu consultor';
  const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
  const br = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso);
  const { ano, mes, dia, hojeIso } = agoraBrasiliaPartes();
  const tituloCota = (c: { grupo: string; cota: string; apelido?: string }) =>
    `Grupo ${c.grupo} · Cota ${c.cota}${c.apelido ? ` (${c.apelido})` : ''}`;
  const avisar = (motivo: string) =>
    avisarConsultorConsorcio(params.donoUserId, cfg, `${motivo}\nCliente: ${cliente.nome}\nMensagem: "${params.texto.slice(0, 300)}"`, `${cliente.id}:${motivo}`);

  // Cota citada na mensagem ("boleto da cota 088")
  const mCota = tNorm.match(/\bcota\s*(\d{1,6})\b/);
  const cotaPedida = mCota ? mCota[1].replace(/^0+/, '') : '';
  const cotasAlvo = cotaPedida ? cotasCli.filter((c) => c.cota.replace(/^0+/, '') === cotaPedida) : cotasCli;

  if (cotasCli.length === 0) {
    const ok = await avisar('Cliente sem cota cadastrada mandou mensagem');
    return ok
      ? `Oi, ${nome}! Recebi sua mensagem e já avisei ${consultor}, que te responde por aqui.`
      : `Oi, ${nome}! Recebi sua mensagem. ${consultor[0].toUpperCase()}${consultor.slice(1)} te responde por aqui assim que possível.`;
  }

  // 1) Boleto / 2ª via / código de pagamento
  if (/\b(boleto|2a via|segunda via|pix|linha digitavel|codigo de barras|fatura)\b/.test(tNorm)) {
    // Boleto mais útil de cada cota: em aberto e ainda no prazo > em aberto vencido > o mais recente
    const porCota = new Map<string, BoletoConsorcioItem[]>();
    for (const b of boletosCli) {
      if (b.statusEnvio === 'erro') continue;
      if (cotaPedida && b.cota.replace(/^0+/, '') !== cotaPedida) continue;
      const k = b.cotaId || `${b.grupo}:${b.cota.replace(/^0+/, '')}`;
      porCota.set(k, [...(porCota.get(k) || []), b]);
    }
    const escolhidos = Array.from(porCota.values()).map((lista) => {
      const abertos = lista.filter((b) => !b.pagoEm);
      const noPrazo = abertos.filter((b) => dataLimitePagamentoBoleto(b.vencimento) >= hojeIso).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
      return noPrazo[0] || abertos.sort((a, b) => b.vencimento.localeCompare(a.vencimento))[0] || lista[0];
    });

    if (escolhidos.length === 0) {
      const ok = await avisar('Pediu boleto, mas não há boleto importado');
      return ok
        ? `Oi, ${nome}! Ainda não tenho o boleto deste mês aqui. Já avisei ${consultor}, que te manda por aqui.`
        : `Oi, ${nome}! Ainda não tenho o boleto deste mês aqui. ${consultor[0].toUpperCase()}${consultor.slice(1)} te manda por aqui.`;
    }

    let precisaSegundaVia = false;
    const blocos = escolhidos.slice(0, 6).map((b) => {
      const cotaObj = cotasCli.find((ct) => ct.id === b.cotaId);
      const titulo = b.grupo ? tituloCota({ grupo: b.grupo, cota: b.cota, apelido: cotaObj?.apelido }) : 'Consórcio';
      if (b.pagoEm) {
        return `*${titulo}*\n• Este boleto (venc. ${br(b.vencimento)}) já consta como *pago*. O próximo chega assim que a administradora emitir.`;
      }
      // Vencido em fim de semana/feriado ainda vale no próximo dia útil
      const vencido = Boolean(b.vencimento) && dataLimitePagamentoBoleto(b.vencimento) < hojeIso;
      if (vencido) precisaSegundaVia = true;
      return (
        `*${titulo}*\n` +
        (b.valor > 0 ? `• Valor: ${fmt(b.valor)}\n` : '') +
        (b.vencimento ? `• Vencimento: ${br(b.vencimento)}${vencido ? ' ⚠️ *vencido*' : b.vencimento === hojeIso ? ' (*hoje*)' : ''}\n` : '') +
        (vencido
          ? '• Vencido, este código pode não ser mais aceito: vou pedir a 2ª via atualizada.'
          : (b.pixCopiaCola ? `• Pix Copia e Cola:\n${b.pixCopiaCola}\n` : '') +
            (b.linhaDigitavel ? `• Linha digitável:\n${b.linhaDigitavel}` : ''))
      ).trim();
    });

    let rodape = 'Depois de pagar, é só mandar o comprovante aqui que eu dou baixa.';
    if (precisaSegundaVia) {
      const ok = await avisar('Cliente precisa de 2ª via de boleto vencido');
      rodape = ok
        ? `Já pedi a 2ª via atualizada para ${consultor}, que te manda por aqui.`
        : `${consultor[0].toUpperCase()}${consultor.slice(1)} te manda a 2ª via atualizada por aqui.`;
    }
    return `Oi, ${nome}! ${escolhidos.length > 1 ? `Aqui estão os boletos das suas ${escolhidos.length} cotas:` : 'Aqui está o seu boleto:'}\n\n${blocos.join('\n\n')}\n\n${rodape}`;
  }

  // 2) Quando vence
  if (/\b(vence|vencimento|venc)\b/.test(tNorm)) {
    const linhas = cotasAlvo.map((c) => {
      const aberto = boletosCli
        .filter((b) => !b.pagoEm && b.statusEnvio !== 'erro' && (b.cotaId === c.id || (b.grupo === c.grupo && b.cota.replace(/^0+/, '') === c.cota.replace(/^0+/, ''))) && b.vencimento >= hojeIso)
        .sort((a, b) => a.vencimento.localeCompare(b.vencimento))[0];
      return aberto
        ? `• *${tituloCota(c)}*: ${br(aberto.vencimento)}${aberto.valor > 0 ? ` — ${fmt(aberto.valor)}` : ''}`
        : `• *${tituloCota(c)}*: todo dia ${c.diaVencimento}${c.valorParcela > 0 ? ` — parcela de ${fmt(c.valorParcela)}` : ''}`;
    });
    return `Oi, ${nome}! Vencimento${cotasAlvo.length > 1 ? 's' : ''}:\n${linhas.join('\n')}\n\nSe quiser o código para pagar, é só pedir "boleto".`;
  }

  // 3) Lance (pergunta, não comprovante): explica as opções e chama o consultor para definir a estratégia
  if (/\blances?\b/.test(tNorm)) {
    const ativas = cotasAlvo.filter((c) => c.status !== 'contemplada' && c.status !== 'quitada');
    if (ativas.length === 0) {
      return `Oi, ${nome}! ${cotasAlvo.length > 0 ? 'Sua cota já está contemplada ou quitada, então não há lance a ofertar.' : 'Não encontrei essa cota.'} Qualquer dúvida, ${consultor} te ajuda por aqui.`;
    }
    const linhas = ativas.map((c) => {
      const dias = diasAteDiaDoMes(c.diaAssembleia || 15, dia, ano, mes);
      return `• *${tituloCota(c)}*: assembleia dia ${c.diaAssembleia} (${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`})`;
    });
    const temImovel = ativas.some((c) => c.tipoBem === 'imovel');
    const ok = await avisar('Cliente quer falar sobre lance');
    return (
      `Oi, ${nome}! Sobre lance:\n${linhas.join('\n')}\n\n` +
      `As formas mais comuns são:\n• *Lance livre*: você oferta um percentual com recursos próprios\n• *Lance embutido*: usa parte da própria carta de crédito\n` +
      (temImovel ? '• *FGTS*: no consórcio de imóvel, pode compor o lance dentro das regras da Caixa\n' : '') +
      `\nO lance precisa ser registrado antes da assembleia. ${ok ? `Já avisei ${consultor} para montar a melhor estratégia com você.` : `${consultor[0].toUpperCase()}${consultor.slice(1)} te ajuda a montar a melhor estratégia.`} Depois de ofertar, mande o comprovante aqui que eu registro.`
    );
  }

  // 4) Assembleia / contemplação
  if (/\b(assembleia|contempla\w*|sorteio)\b/.test(tNorm)) {
    const linhas = cotasAlvo.map((c) => {
      if (c.status === 'contemplada') return `• *${tituloCota(c)}*: ✅ contemplada`;
      const dias = diasAteDiaDoMes(c.diaAssembleia || 15, dia, ano, mes);
      return `• *${tituloCota(c)}*: próxima assembleia dia ${c.diaAssembleia} (${dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`})${c.status === 'lance_ofertado' ? ' · lance registrado' : ''}`;
    });
    return `Oi, ${nome}! Situação das suas cotas:\n${linhas.join('\n')}\n\nO resultado sai depois da assembleia. Se quiser ofertar lance, é só falar "lance".`;
  }

  // 5) Outros assuntos do consórcio: resumo das cotas
  const resumoCotas = cotasAlvo
    .map(
      (ct) =>
        `• *${ct.administradora || 'Consórcio'}* — ${tituloCota(ct)}\n` +
        `  Carta: ${fmt(ct.valorCarta)} | Parcela: ${fmt(ct.valorParcela)}\n` +
        `  Vencimento: dia ${ct.diaVencimento} | Assembleia: dia ${ct.diaAssembleia} | Parcelas pagas: ${ct.parcelasPagas}/${ct.prazoTotal}`
    )
    .join('\n\n');
  return (
    `Oi, ${nome}! Aqui é ${assinaturaAssistenteConsorcio(cfg)}.\n\n` +
    `Suas cotas:\n\n${resumoCotas}\n\n` +
    `Posso te mandar o *boleto*, dizer quando *vence*, quando é a *assembleia* ou ajudar com *lance*. É só pedir.`
  );
}

/**
 * Manda um aviso ao WhatsApp do consultor (pela sessão do consórcio). No máximo 1 por assunto/cliente a cada hora.
 * Devolve true só se o aviso saiu de fato, para a assistente nunca dizer "avisei" sem ter avisado.
 */
async function avisarConsultorConsorcio(
  donoUserId: string,
  cfg: ConfigConsorcioItem,
  texto: string,
  assunto: string
): Promise<boolean> {
  const tel = somenteDigitos(cfg.telefoneAssessor || '');
  if (tel.length < 10) return false;
  const destino = tel.startsWith('55') ? tel : `55${tel}`;
  const hora = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 13);
  const chave = `${assunto}:${hora}`;
  const ja = await db
    .$queryRawUnsafe<any[]>(
      `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'aviso_consultor' AND chave = $2 LIMIT 1`,
      donoUserId,
      chave
    )
    .catch(() => []);
  if (Array.isArray(ja) && ja.length > 0) return true;
  const env = await sendBaileysLiveMessage(destino, `📌 ${texto}`, undefined, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
  if (!env?.sent || env.queued) return false;
  await db
    .$executeRawUnsafe(
      `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino) VALUES ($1,$2,'aviso_consultor',$3,$4)
       ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
      crypto.randomUUID(),
      donoUserId,
      chave,
      destino
    )
    .catch(() => {});
  return true;
}

function agoraBrasiliaPartes() {
  const agoraBr = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const ano = agoraBr.getUTCFullYear();
  const mes = agoraBr.getUTCMonth() + 1;
  const dia = agoraBr.getUTCDate();
  const hojeIso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  const anoMes = `${ano}-${String(mes).padStart(2, '0')}`;
  return { ano, mes, dia, hojeIso, anoMes };
}

function diasAteDiaDoMes(diaAlvo: number, hojeDia: number, ano: number, mes: number): number {
  const ultimoDiaMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const alvoAjustado = Math.min(Math.max(1, Math.trunc(diaAlvo)), ultimoDiaMes);
  if (alvoAjustado >= hojeDia) return alvoAjustado - hojeDia;
  const proxUltimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const proxAlvo = Math.min(Math.max(1, Math.trunc(diaAlvo)), proxUltimoDia);
  return ultimoDiaMes - hojeDia + proxAlvo;
}

/**
 * Rotina #3A: Resumo Matinal no WhatsApp do Assessor (reuniões Meet do dia, assembleias próximas, pendências).
 */
export async function executarRotinaMatinalConsorcio(
  donoUserId: string,
  forcarEnvio = false
): Promise<{ enviado: boolean; motivo?: string; mensagem?: string }> {
  await ensureConsorcioTables();
  const painel = await carregarPainelConsorcio(donoUserId);
  const cfg = painel.config;

  if (!forcarEnvio && !cfg.resumoMatinalAtivo) {
    return { enviado: false, motivo: 'Resumo matinal desativado nas configurações.' };
  }

  const telRaw =
    somenteDigitos(cfg.telefoneAssessor || '') ||
    somenteDigitos((cfg.telefonesEquipe || '').split(',')[0] || '');
  if (telRaw.length < 10) {
    return {
      enviado: false,
      motivo: 'Cadastre o WhatsApp do assessor na aba "WhatsApp, Grupos & Regras" para receber o resumo matinal.',
    };
  }

  const { ano, mes, dia, hojeIso } = agoraBrasiliaPartes();
  if (!forcarEnvio) {
    const jaEnviou = await db
      .$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'resumo_matinal' AND chave = $2 LIMIT 1`,
        donoUserId,
        hojeIso
      )
      .catch(() => []);
    if (Array.isArray(jaEnviou) && jaEnviou.length > 0) {
      return { enviado: false, motivo: 'Resumo matinal de hoje já enviado.' };
    }
  }

  const reunioesHoje = painel.reunioes
    .filter((r) => r.status !== 'cancelada' && r.dataHoraIso.startsWith(hojeIso))
    .sort((a, b) => a.dataHoraIso.localeCompare(b.dataHoraIso));

  const janelaDias = Math.max(1, Math.min(10, Number(cfg.diasAntesAssembleia || 3)));
  const assembleiasProximas = painel.cotas
    .filter((c) => c.status === 'ativa')
    .map((c) => ({
      cota: c,
      dias: diasAteDiaDoMes(c.diaAssembleia || 15, dia, ano, mes),
    }))
    .filter((x) => x.dias >= 0 && x.dias <= janelaDias)
    .sort((a, b) => a.dias - b.dias);

  const inadimplentes = painel.cotas.filter((c) => c.status === 'atrasada');
  const boletosPendentes = painel.boletos.filter((b) => b.statusEnvio === 'pendente' || b.statusEnvio === 'erro');

  const dataBr = `${String(dia).padStart(2, '0')}/${String(mes).padStart(2, '0')}/${ano}`;
  const nomeIA = cfg.nomeAssistente || 'Zoe';
  const linhas: string[] = [
    `Bom dia${cfg.consultorNome ? `, *${cfg.consultorNome}*` : ''}! Aqui é a *${nomeIA}*, sua assistente virtual (${cfg.consorciadoraNome || cfg.nomeAssessoria}).`,
    `Seu resumo executivo de *${dataBr}*:\n`,
  ];

  if (reunioesHoje.length > 0) {
    linhas.push(`*📅 Reuniões de Hoje (${reunioesHoje.length}):*`);
    for (const r of reunioesHoje.slice(0, 8)) {
      const hora = r.dataHoraIso.slice(11, 16) || 'horário a confirmar';
      linhas.push(`• ${hora} — ${r.leadNome} (${r.titulo})${r.meetLink ? `\n  Meet: ${r.meetLink}` : ''}`);
    }
    linhas.push('');
  } else {
    linhas.push(`*📅 Reuniões de Hoje:* nenhuma agendada até agora.\n`);
  }

  if (assembleiasProximas.length > 0) {
    linhas.push(`*🏛️ Assembleias nos próximos ${janelaDias} dia(s) (${assembleiasProximas.length} cota(s)):*`);
    for (const item of assembleiasProximas.slice(0, 8)) {
      const quando = item.dias === 0 ? 'HOJE' : item.dias === 1 ? 'amanhã' : `em ${item.dias} dias`;
      linhas.push(
        `• ${item.cota.clienteNome || 'Cliente'} — Gr. ${item.cota.grupo} / Cota ${item.cota.cota} (${quando}, dia ${item.cota.diaAssembleia})`
      );
    }
    linhas.push('');
  }

  if (inadimplentes.length > 0 || boletosPendentes.length > 0) {
    linhas.push(`*⚠️ Atenção na Carteira:*`);
    if (inadimplentes.length > 0) {
      linhas.push(`• ${inadimplentes.length} cota(s) inadimplente(s)`);
    }
    if (boletosPendentes.length > 0) {
      linhas.push(`• ${boletosPendentes.length} boleto(s) aguardando disparo`);
    }
    linhas.push('');
  }

  linhas.push(`Ótimo dia de fechamentos! Qualquer coisa, me chame no painel.`);
  const mensagem = linhas.join('\n').trim();

  const destino = telRaw.startsWith('55') ? telRaw : `55${telRaw}`;
  const env = await sendBaileysLiveMessage(destino, mensagem, undefined, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
  if (!env?.sent && !env?.queued) {
    return {
      enviado: false,
      motivo: env?.error || 'WhatsApp desconectado. Conecte o QR Code na aba "WhatsApp, Grupos & Regras".',
      mensagem,
    };
  }

  await db
    .$executeRawUnsafe(
      `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino, detalhes)
       VALUES ($1,$2,'resumo_matinal',$3,$4,$5)
       ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
      crypto.randomUUID(),
      donoUserId,
      hojeIso,
      destino,
      `Reuniões:${reunioesHoje.length};Assembleias:${assembleiasProximas.length}`
    )
    .catch(() => {});

  return { enviado: true, mensagem };
}

/**
 * Rotina #3B: Aviso Pré-Assembleia automático nos grupos de WhatsApp (ou privado) dos clientes.
 */
export async function executarAvisosAssembleiaConsorcio(
  donoUserId: string,
  forcarEnvio = false
): Promise<{ enviados: number; pulados: number; erros: number; motivo?: string }> {
  await ensureConsorcioTables();
  const painel = await carregarPainelConsorcio(donoUserId);
  const cfg = painel.config;

  if (!forcarEnvio && !cfg.avisoAssembleiaAuto) {
    return { enviados: 0, pulados: 0, erros: 0, motivo: 'Aviso automático de assembleia desativado.' };
  }

  const { ano, mes, dia, anoMes } = agoraBrasiliaPartes();
  const janelaDias = Math.max(1, Math.min(10, Number(cfg.diasAntesAssembleia || 3)));
  const nomeIA = cfg.nomeAssistente || 'Zoe';

  const cotasElegiveis = painel.cotas
    .filter((c) => c.status === 'ativa')
    .map((c) => ({
      cota: c,
      dias: diasAteDiaDoMes(c.diaAssembleia || 15, dia, ano, mes),
    }))
    .filter((x) => x.dias >= 0 && x.dias <= janelaDias);

  if (cotasElegiveis.length === 0) {
    return {
      enviados: 0,
      pulados: 0,
      erros: 0,
      motivo: `Nenhuma cota ativa com assembleia nos próximos ${janelaDias} dia(s).`,
    };
  }

  // Agrupa por cliente para mandar apenas 1 aviso consolidado por grupo/cliente no mês
  const porCliente = new Map<string, Array<{ cota: (typeof cotasElegiveis)[number]['cota']; dias: number }>>();
  for (const item of cotasElegiveis) {
    const arr = porCliente.get(item.cota.clienteId) || [];
    arr.push(item);
    porCliente.set(item.cota.clienteId, arr);
  }

  let enviados = 0;
  let pulados = 0;
  let erros = 0;

  for (const [clienteId, itens] of porCliente.entries()) {
    const cliente = painel.clientes.find((c) => c.id === clienteId);
    if (!cliente) {
      pulados++;
      continue;
    }

    const destinoGrupo = String(cliente.whatsappGrupoJid || '').trim();
    const telDig = somenteDigitos(cliente.telefone || '');
    const destino = destinoGrupo || (telDig.length >= 10 ? (telDig.startsWith('55') ? telDig : `55${telDig}`) : '');
    if (!destino) {
      pulados++;
      continue;
    }

    const chave = `${anoMes}:${cliente.id}`;
    if (!forcarEnvio) {
      const ja = await db
        .$queryRawUnsafe<any[]>(
          `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'aviso_assembleia' AND chave = $2 LIMIT 1`,
          donoUserId,
          chave
        )
        .catch(() => []);
      if (Array.isArray(ja) && ja.length > 0) {
        pulados++;
        continue;
      }
    }

    const linhasCotas = itens
      .map(({ cota, dias }) => {
        const quando = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`;
        return `• *${cota.administradora || cfg.consorciadoraNome || 'Consórcio'}* — Grupo ${cota.grupo} · Cota ${cota.cota} (assembleia dia ${cota.diaAssembleia}, ${quando})`;
      })
      .join('\n');

    const msg =
      `Olá, ${cliente.nome}! Aqui é a *${assinaturaAssistenteConsorcio(cfg)}*.\n\n` +
      `Passando para lembrar que a assembleia da sua cota está chegando:\n${linhasCotas}\n\n` +
      `Se quiser alinhar uma estratégia de *lance livre, lance embutido ou uso de FGTS* antes do fechamento, é só responder por aqui que organizamos tudo com ${cfg.consultorNome || 'seu consultor'}!`;

    const env = await sendBaileysLiveMessage(destino, msg, undefined, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
    if (env?.sent || env?.queued) {
      enviados++;
      await db
        .$executeRawUnsafe(
          `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino, detalhes)
           VALUES ($1,$2,'aviso_assembleia',$3,$4,$5)
           ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
          crypto.randomUUID(),
          donoUserId,
          chave,
          destino,
          `Cotas:${itens.length}`
        )
        .catch(() => {});
    } else {
      erros++;
    }
  }

  return { enviados, pulados, erros };
}

/**
 * Comprovante (ou protocolo) de oferta de lance enviado no grupo/privado.
 * Não é pagamento de parcela: não soma parcela paga nem dá baixa em boleto.
 * Registra o lance na cota, avisa o consultor e confirma ao cliente.
 */
async function registrarComprovanteLanceConsorcio(params: {
  donoUserId: string;
  painel: Awaited<ReturnType<typeof carregarPainelConsorcio>>;
  cliente: ClienteConsorcioItem;
  cotasCli: CotaConsorcioItem[];
  comp: ReturnType<typeof detectarComprovantePagamentoConsorcio>;
}): Promise<string> {
  const { painel, cliente, cotasCli, comp } = params;
  const cfg = painel.config;
  const elegiveis = cotasCli.filter((c) => c.status !== 'quitada' && c.status !== 'contemplada');
  const cotaAlvo =
    (comp.cotaDetectada
      ? elegiveis.find(
          (c) =>
            normalizarCodigoCota(c.cota) === normalizarCodigoCota(comp.cotaDetectada) &&
            (!comp.grupoDetectado || normalizarCodigoCota(c.grupo) === normalizarCodigoCota(comp.grupoDetectado))
        )
      : undefined) || (elegiveis.length === 1 ? elegiveis[0] : undefined);

  const fmt = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
  const detalhesLance = [
    comp.modalidadeLance ? `lance ${comp.modalidadeLance}` : 'lance',
    comp.percentualLance ? `${String(comp.percentualLance).replace('.', ',')}%` : '',
    comp.valorDetectado > 0 ? fmt(comp.valorDetectado) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const { anoMes } = agoraBrasiliaPartes();
  const chave = `${anoMes}:${cotaAlvo?.id || `cliente_${cliente.id}`}`;
  const ja = await db
    .$queryRawUnsafe<any[]>(
      `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'comprovante_lance' AND chave = $2 LIMIT 1`,
      params.donoUserId,
      chave
    )
    .catch(() => []);
  const jaRegistrado = Array.isArray(ja) && ja.length > 0;

  if (!jaRegistrado) {
    await db
      .$executeRawUnsafe(
        `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino, detalhes)
         VALUES ($1,$2,'comprovante_lance',$3,$4,$5)
         ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
        crypto.randomUUID(),
        params.donoUserId,
        chave,
        cliente.whatsappGrupoJid || cliente.telefone || '',
        detalhesLance
      )
      .catch(() => {});
    if (cotaAlvo && cotaAlvo.status === 'ativa') {
      await db
        .$executeRawUnsafe(
          `UPDATE consorcio_cotas SET status = 'lance_ofertado', updated_at = NOW() WHERE id = $1 AND dono_user_id = $2`,
          cotaAlvo.id,
          params.donoUserId
        )
        .catch(() => {});
    }
    // Avisa o consultor no WhatsApp dele (o lance precisa de acompanhamento na assembleia)
    const telConsultor = somenteDigitos(cfg.telefoneAssessor || '');
    if (telConsultor.length >= 10) {
      const destinoConsultor = telConsultor.startsWith('55') ? telConsultor : `55${telConsultor}`;
      const cotaTxt = cotaAlvo ? `Grupo ${cotaAlvo.grupo} · Cota ${cotaAlvo.cota}` : 'cota não identificada (confirmar com o cliente)';
      await sendBaileysLiveMessage(
        destinoConsultor,
        `📌 *Comprovante de lance recebido*\nCliente: ${cliente.nome}\n${cotaTxt}\n${detalhesLance}` +
          (cotaAlvo?.diaAssembleia ? `\nAssembleia: dia ${cotaAlvo.diaAssembleia}` : ''),
        undefined,
        ownerIdWhatsAppConsorcio(params.donoUserId)
      ).catch(() => null);
    }
  }

  const primeiroNome = cliente.nome.split(/\s+/)[0] || cliente.nome;
  if (!cotaAlvo) {
    const lista = elegiveis.map((c) => `• Grupo ${c.grupo} · Cota ${c.cota}${c.apelido ? ` (${c.apelido})` : ''}`).join('\n');
    return (
      `Recebi o comprovante do lance, ${primeiroNome}! Só me confirma de qual cota ele é, para eu registrar certinho:\n${lista}`
    );
  }
  if (jaRegistrado) {
    return `Esse lance da *Grupo ${cotaAlvo.grupo} · Cota ${cotaAlvo.cota}* já está registrado aqui, ${primeiroNome}. O resultado sai na assembleia${cotaAlvo.diaAssembleia ? ` do dia ${cotaAlvo.diaAssembleia}` : ''}.`;
  }
  return (
    `Comprovante do lance recebido, ${primeiroNome}! ✅\n\n` +
    `• *Cota:* Grupo ${cotaAlvo.grupo} · Cota ${cotaAlvo.cota}${cotaAlvo.apelido ? ` (${cotaAlvo.apelido})` : ''}\n` +
    `• *Lance:* ${detalhesLance}\n` +
    (cotaAlvo.diaAssembleia ? `• *Assembleia:* dia ${cotaAlvo.diaAssembleia}\n` : '') +
    `\nJá deixei registrado e ${cfg.consultorNome || 'o consultor'} acompanha o resultado. ` +
    `Lance não substitui a parcela do mês: o boleto continua valendo normalmente.`
  );
}

/**
 * Lembrete do boleto: véspera (9h), no dia (9h) e último aviso no dia (17h).
 * Só para boletos enviados ao cliente e sem comprovante. Cada etapa sai uma vez por boleto.
 */
export async function executarAvisosVencimentoBoletoConsorcio(
  donoUserId: string,
  etapa: EtapaAvisoVencimento
): Promise<{ enviados: number; pulados: number; erros: number; motivo?: string }> {
  await ensureConsorcioTables();
  const painel = await carregarPainelConsorcio(donoUserId);
  const cfg = painel.config;
  if (cfg.avisoVencimentoAuto === false) {
    return { enviados: 0, pulados: 0, erros: 0, motivo: 'Aviso de vencimento desativado.' };
  }
  const { hojeIso } = agoraBrasiliaPartes();

  // Só os boletos deste assessor (o painel do gestor traz os da equipe, que avisam pelo próprio WhatsApp)
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT b.*, COALESCE(ct.apelido, '') AS cota_apelido
         FROM consorcio_boletos b
         LEFT JOIN consorcio_cotas ct ON ct.id = b.cota_id
        WHERE b.dono_user_id = $1 AND b.status_envio = 'enviado' AND b.pago_em IS NULL
          AND b.vencimento BETWEEN $2 AND $3`,
      donoUserId,
      // Vencido em feriado prolongado (ex.: Carnaval) ainda pode ser pago no próximo dia útil
      hojeIsoMaisDias(hojeIso, -7),
      hojeIsoMaisDias(hojeIso, 1)
    )
    .catch(() => []);
  const boletos: BoletoParaAviso[] = (Array.isArray(rows) ? rows : []).map((r) => ({
    id: String(r.id),
    clienteId: String(r.cliente_id || ''),
    clienteNome: String(r.cliente_nome || r.pagador_extraido || ''),
    grupo: String(r.grupo || ''),
    cota: String(r.cota || ''),
    apelido: String(r.cota_apelido || ''),
    valor: Number(r.valor || 0),
    vencimento: String(r.vencimento || ''),
    linhaDigitavel: String(r.linha_digitavel || ''),
    pixCopiaCola: String(r.pix_copia_cola || ''),
    destinoJid: String(r.destino_jid || ''),
    statusEnvio: String(r.status_envio || ''),
    pagoEm: r.pago_em ? String(r.pago_em) : null,
  }));

  const grupos = selecionarBoletosParaAvisoVencimento(boletos, hojeIso, etapa);
  if (grupos.length === 0) return { enviados: 0, pulados: 0, erros: 0, motivo: 'Nenhum boleto para avisar nesta etapa.' };

  let enviados = 0;
  let pulados = 0;
  let erros = 0;
  for (const g of grupos) {
    const chave = `${etapa}:${g.boletos.map((b) => b.id).sort().join(',')}`;
    const ja = await db
      .$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'aviso_vencimento' AND chave = $2 LIMIT 1`,
        donoUserId,
        chave
      )
      .catch(() => []);
    if (Array.isArray(ja) && ja.length > 0) {
      pulados++;
      continue;
    }
    // Registra antes de enviar: se o servidor reiniciar no meio, o cliente não recebe o aviso duas vezes
    await db
      .$executeRawUnsafe(
        `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino, detalhes)
         VALUES ($1,$2,'aviso_vencimento',$3,$4,$5)
         ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
        crypto.randomUUID(),
        donoUserId,
        chave,
        g.destinoJid,
        `Boletos:${g.boletos.length}`
      )
      .catch(() => {});
    const msg = montarMensagemAvisoVencimento({
      etapa,
      clienteNome: g.clienteNome,
      boletos: g.boletos,
      assinatura: assinaturaAssistenteConsorcio(cfg),
    });
    const env = await sendBaileysLiveMessage(g.destinoJid, msg, undefined, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
    if (env?.sent) enviados++;
    else erros++;
    await new Promise((r) => setTimeout(r, 800));
  }
  return { enviados, pulados, erros };
}

function hojeIsoMaisDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Comprovante de parcela (dá baixa) ou de lance (registra o lance). Devolve a resposta ao cliente, ou null se não for comprovante. */
export async function tratarComprovanteConsorcio(params: {
  donoUserId: string;
  painel: Awaited<ReturnType<typeof carregarPainelConsorcio>>;
  cliente: ClienteConsorcioItem;
  cotasCli: CotaConsorcioItem[];
  texto: string;
}): Promise<string | null> {
  const { painel, cliente, cotasCli, texto } = params;
  const comp = detectarComprovantePagamentoConsorcio(texto);
  if (comp.ehComprovante && comp.tipo === 'lance' && cotasCli.length > 0) {
    return await registrarComprovanteLanceConsorcio({
      donoUserId: params.donoUserId,
      painel,
      cliente,
      cotasCli,
      comp,
    });
  }
  if (comp.ehComprovante && cotasCli.length > 0) {
    const elegiveis = cotasCli.filter((c) => c.status !== 'quitada');
    let cotaAlvo =
      (comp.cotaDetectada
        ? elegiveis.find(
            (c) =>
              normalizarCodigoCota(c.cota) === normalizarCodigoCota(comp.cotaDetectada) &&
              (!comp.grupoDetectado || normalizarCodigoCota(c.grupo) === normalizarCodigoCota(comp.grupoDetectado))
          )
        : undefined) ||
      (comp.valorDetectado > 0
        ? elegiveis.find(
            (c) =>
              c.valorParcela > 0 &&
              Math.abs(c.valorParcela - comp.valorDetectado) / c.valorParcela <= 0.15
          )
        : undefined) ||
      elegiveis.find((c) => c.status === 'atrasada') ||
      elegiveis[0];

    if (cotaAlvo) {
      const { anoMes } = agoraBrasiliaPartes();
      const chaveComp = `${anoMes}:${cotaAlvo.id}`;
      const jaBaixou = await db
        .$queryRawUnsafe<any[]>(
          `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'comprovante_pago' AND chave = $2 LIMIT 1`,
          params.donoUserId,
          chaveComp
        )
        .catch(() => []);

      if (Array.isArray(jaBaixou) && jaBaixou.length > 0) {
        return (
          `Recebido, ${cliente.nome}! O pagamento deste mês da *Grupo ${cotaAlvo.grupo} · Cota ${cotaAlvo.cota}* já estava registrado no sistema (${cotaAlvo.parcelasPagas}/${cotaAlvo.prazoTotal} pagas). Obrigado!`
        );
      }

      const novasPagas = Math.min(cotaAlvo.prazoTotal, Number(cotaAlvo.parcelasPagas || 0) + 1);
      const novoStatus: StatusCotaConsorcio = cotaAlvo.status === 'atrasada' ? 'ativa' : cotaAlvo.status;

      await db.$executeRawUnsafe(
        `UPDATE consorcio_cotas SET parcelas_pagas = $1, status = $2, updated_at = NOW() WHERE id = $3 AND dono_user_id = $4`,
        novasPagas,
        novoStatus,
        cotaAlvo.id,
        params.donoUserId
      );
      await db
        .$executeRawUnsafe(
          `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave) VALUES ($1,$2,'comprovante_pago',$3) ON CONFLICT DO NOTHING`,
          crypto.randomUUID(),
          params.donoUserId,
          chaveComp
        )
        .catch(() => {});
      // Dá baixa no boleto em aberto desta cota: os lembretes de vencimento param
      await db
        .$executeRawUnsafe(
          `UPDATE consorcio_boletos SET pago_em = NOW()
            WHERE id = (
              SELECT id FROM consorcio_boletos
               WHERE dono_user_id = $1 AND pago_em IS NULL AND status_envio = 'enviado'
                 AND (cota_id = $2 OR (grupo = $3 AND ltrim(cota, '0') = ltrim($4, '0')))
               ORDER BY vencimento ASC, created_at ASC
               LIMIT 1
            )`,
          params.donoUserId,
          cotaAlvo.id,
          cotaAlvo.grupo,
          cotaAlvo.cota
        )
        .catch(() => {});

      return (
        `✅ Comprovante registrado, ${cliente.nome}! Aqui é a *${assinaturaAssistenteConsorcio(painel.config)}*.\n\n` +
        `• *Cota atualizada:* Grupo ${cotaAlvo.grupo} · Cota ${cotaAlvo.cota}${cotaAlvo.apelido ? ` (${cotaAlvo.apelido})` : ''}\n` +
        `• *Parcelas pagas:* ${novasPagas}/${cotaAlvo.prazoTotal}` +
        (cotaAlvo.status === 'atrasada' ? `\n• *Situação:* regularizada para *Ativa* ✅` : '') +
        `\n\nO consultor ${painel.config.consultorNome || 'responsável'} já visualiza o pagamento em dia no painel!`
      );
    }
  }

  return null;
}

/**
 * Dia seguinte à assembleia: pergunta ao consultor o resultado das cotas com lance registrado.
 * Ele responde "cota 45 grupo 3300 contemplada" ou "cota 45 grupo 3300 não contemplada".
 */
export async function executarFollowUpLanceConsorcio(donoUserId: string): Promise<{ enviado: boolean; cotas: number }> {
  await ensureConsorcioTables();
  const painel = await carregarPainelConsorcio(donoUserId);
  const cfg = painel.config;
  const tel = somenteDigitos(cfg.telefoneAssessor || '');
  if (tel.length < 10) return { enviado: false, cotas: 0 };

  const { hojeIso } = agoraBrasiliaPartes();
  const ontemIso = hojeIsoMaisDias(hojeIso, -1);
  const diaOntem = Number(ontemIso.slice(8, 10));
  const ultimoDiaMesOntem = new Date(Date.UTC(Number(ontemIso.slice(0, 4)), Number(ontemIso.slice(5, 7)), 0)).getUTCDate();
  const cotas = painel.cotas.filter((c) => {
    if (c.status !== 'lance_ofertado') return false;
    const diaAss = Math.min(Math.max(1, Math.trunc(c.diaAssembleia || 15)), ultimoDiaMesOntem);
    return diaAss === diaOntem;
  });
  if (cotas.length === 0) return { enviado: false, cotas: 0 };

  const chave = `${ontemIso}:${cotas.map((c) => c.id).sort().join(',')}`;
  const ja = await db
    .$queryRawUnsafe<any[]>(
      `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'followup_lance' AND chave = $2 LIMIT 1`,
      donoUserId,
      chave
    )
    .catch(() => []);
  if (Array.isArray(ja) && ja.length > 0) return { enviado: false, cotas: cotas.length };

  const linhas = cotas.map((c) => `• ${c.clienteNome} — Grupo ${c.grupo} · Cota ${c.cota}${c.apelido ? ` (${c.apelido})` : ''}`);
  const ex = cotas[0];
  const msg =
    `📋 *Resultado dos lances da assembleia de ontem*\n${linhas.join('\n')}\n\n` +
    `Me conta o resultado que eu atualizo o sistema. Exemplo:\n` +
    `_cota ${ex.cota} grupo ${ex.grupo} contemplada_\nou\n_cota ${ex.cota} grupo ${ex.grupo} não contemplada_`;
  const destino = tel.startsWith('55') ? tel : `55${tel}`;
  const env = await sendBaileysLiveMessage(destino, msg, undefined, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
  if (!env?.sent) return { enviado: false, cotas: cotas.length };
  await db
    .$executeRawUnsafe(
      `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino) VALUES ($1,$2,'followup_lance',$3,$4) ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
      crypto.randomUUID(),
      donoUserId,
      chave,
      destino
    )
    .catch(() => {});
  return { enviado: true, cotas: cotas.length };
}
