import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import {
  criarEventoGoogleMeetUsuario,
  listarEventosGoogleCalendarUsuario,
  obterGoogleCalendarAccessToken,
} from './financas-pessoais-assessor';
import { sendBaileysLiveMessage } from './baileys-manager';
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
  type CategoriaConhecimentoZoe,
  type ConhecimentoZoeItem,
} from './consorcio-inteligencia';
import {
  MENSAGEM_PADRAO_BOLETO_CONSORCIO,
  assinaturaAssistenteConsorcio,
  formatarCpfCnpj,
  normalizarCodigoCota,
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

  tabelasGarantidas = true;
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

  const [vendRows, adminRows, cliRows, cotaRows, bolRows, reunRows, zoeRows, googleToken] = await Promise.all([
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
      `SELECT * FROM consorcio_boletos WHERE dono_user_id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 180`,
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
    statusEnvio: (String(r.status_envio || 'pendente') as 'pendente' | 'enviado' | 'erro') || 'pendente',
    erroEnvio: String(r.erro_envio || ''),
    enviadoEm: r.enviado_em ? new Date(r.enviado_em).toISOString() : '',
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : '',
  }));

  const hoje = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const mesAtual = hoje.toISOString().slice(0, 7);
  const diaHoje = hoje.getUTCDate();

  // Resumo por vendedor da equipe (quando Gestor)
  const equipeResumo: ResumoVendedorEquipe[] =
    papelUsuario === 'gestor'
      ? equipeUserIds.map((uid) => {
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
            boletosEnviadosMes: bolsU.length,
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

  const blocoTreinamento = [
    INTELIGENCIA_NATIVA_CONSORCIOS,
    painel.config.consorciadoraNome ? `\nCONSORCIADORA VINCULADA: ${painel.config.consorciadoraNome}` : '',
    painel.config.tomVozZoe ? `TOM DE VOZ CONFIGURADO: ${painel.config.tomVozZoe}` : '',
    painel.config.regrasOuroZoe ? `REGRAS DE OURO DO ASSESSOR:\n${painel.config.regrasOuroZoe}` : '',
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

      return (
        `✅ *Status atualizado no sistema!*\n\n` +
        `• *Cliente:* ${cotaHit.clienteNome}\n` +
        `• *Cota:* Grupo ${cotaHit.grupo} · Cota ${cotaHit.cota}${cotaHit.apelido ? ` (${cotaHit.apelido})` : ''}\n` +
        `• *Novo status:* ${labelStatus[cmd.novoStatus]}`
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
    /\b(boleto|2a via|segunda via|fatura|parcela|pix|codigo de barras|linha digitavel|assembleia|lance|cota|grupo|contempla|vencimento)\b/.test(
      tNorm
    );
  if (!intencaoConsorcio) return null;

  const cotasCli = painel.cotas.filter((c) => c.clienteId === cliente.id && c.status !== 'cancelada');
  const boletosCli = painel.boletos.filter((b) => b.clienteId === cliente.id);

  // Leitura automática de comprovante de pagamento enviado pelo cliente no grupo ou privado
  const comp = detectarComprovantePagamentoConsorcio(texto);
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

      return (
        `✅ Comprovante registrado, ${cliente.nome}! Aqui é a *${assinaturaAssistenteConsorcio(painel.config)}*.\n\n` +
        `• *Cota atualizada:* Grupo ${cotaAlvo.grupo} · Cota ${cotaAlvo.cota}${cotaAlvo.apelido ? ` (${cotaAlvo.apelido})` : ''}\n` +
        `• *Parcelas pagas:* ${novasPagas}/${cotaAlvo.prazoTotal}` +
        (cotaAlvo.status === 'atrasada' ? `\n• *Situação:* regularizada para *Ativa* ✅` : '') +
        `\n\nO consultor ${painel.config.consultorNome || 'responsável'} já visualiza o pagamento em dia no painel!`
      );
    }
  }

  if (/\b(boleto|2a via|segunda via|pix|linha digitavel|codigo de barras)\b/.test(tNorm)) {
    if (boletosCli.length > 0) {
      // Verifica se o cliente mencionou um número de cota específico (ex: "boleto da cota 088")
      const matchCotaPedida = tNorm.match(/\bcota\s*(\d{1,6})\b/);
      const cotaPedidaNum = matchCotaPedida ? matchCotaPedida[1].replace(/^0+/, '') : '';

      // Seleciona o boleto mais recente de cada cota do cliente
      const vistos = new Set<string>();
      const boletosPorCota: typeof boletosCli = [];
      for (const b of boletosCli) {
        const chave = b.cotaId || `${b.grupo}:${b.cota.replace(/^0+/, '')}` || b.id;
        if (vistos.has(chave)) continue;
        if (cotaPedidaNum) {
          const cNorm = String(b.cota || '').replace(/^0+/, '');
          if (cNorm !== cotaPedidaNum) continue;
        }
        vistos.add(chave);
        boletosPorCota.push(b);
      }

      const listaFinal = boletosPorCota.length > 0 ? boletosPorCota : [boletosCli[0]];
      const blocos = listaFinal.slice(0, 6).map((b) => {
        const cotaObj = cotasCli.find((ct) => ct.id === b.cotaId);
        const apelidoStr = cotaObj?.apelido ? ` — ${cotaObj.apelido}` : '';
        const valorFmt =
          b.valor > 0
            ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(b.valor)
            : '';
        const vencFmt =
          b.vencimento && /^\d{4}-\d{2}-\d{2}$/.test(b.vencimento)
            ? b.vencimento.split('-').reverse().join('/')
            : b.vencimento;
        return (
          `*${b.grupo ? `Grupo ${b.grupo} · Cota ${b.cota}` : 'Consórcio'}${apelidoStr}*\n` +
          (valorFmt ? `• Valor: ${valorFmt}\n` : '') +
          (vencFmt ? `• Vencimento: ${vencFmt}\n` : '') +
          (b.linhaDigitavel ? `• Linha digitável:\n${b.linhaDigitavel}\n` : '') +
          (b.pixCopiaCola ? `• Pix Copia e Cola:\n${b.pixCopiaCola}\n` : '')
        ).trim();
      });

      const assinaturaCli = assinaturaAssistenteConsorcio(painel.config);
      const cabecalho =
        listaFinal.length > 1
          ? `Olá, ${cliente.nome}! Aqui é ${assinaturaCli}.\n\nEncontrei os boletos mais recentes das suas ${listaFinal.length} cotas:`
          : `Olá, ${cliente.nome}! Aqui é ${assinaturaCli}.\n\nÚltimo boleto registrado:`;

      return (
        `${cabecalho}\n\n${blocos.join('\n\n')}\n\n` +
        `Se precisar de uma 2ª via atualizada em PDF, já avisei ${painel.config.consultorNome ? `o consultor ${painel.config.consultorNome}` : 'seu consultor'} para encaminhar aqui!`
      ).trim();
    }
    return `Olá, ${cliente.nome}! Ainda não encontrei um boleto importado para este mês no sistema. Já sinalizei ${painel.config.consultorNome ? `o consultor ${painel.config.consultorNome}` : `seu assessor em ${painel.config.nomeAssessoria}`} para enviar a 2ª via por aqui.`;
  }

  if (cotasCli.length === 0) {
    return `Olá, ${cliente.nome}! Aqui é ${assinaturaAssistenteConsorcio(painel.config)}. Recebi sua mensagem e já encaminhei para ${painel.config.consultorNome || 'seu consultor'} responder em instantes.`;
  }

  const fmt = (v: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

  const resumoCotas = cotasCli
    .map(
      (ct) =>
        `• *${ct.administradora || 'Consórcio'}* — Grupo ${ct.grupo} · Cota ${ct.cota}${ct.apelido ? ` (${ct.apelido})` : ''}\n` +
        `  Carta: ${fmt(ct.valorCarta)} | Parcela: ${fmt(ct.valorParcela)}\n` +
        `  Vencimento: dia ${ct.diaVencimento} | Assembleia: dia ${ct.diaAssembleia} | Status: ${ct.status}`
    )
    .join('\n\n');

  return (
    `Olá, ${cliente.nome}! Aqui é ${assinaturaAssistenteConsorcio(painel.config)}.\n\n` +
    `Resumo da(s) sua(s) cota(s):\n\n${resumoCotas}\n\n` +
    `Para ofertar lance ou tirar dúvidas específicas, responda aqui que ${painel.config.consultorNome || 'seu consultor'} acompanha!`
  );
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
