import { textoLembreteManual } from './consorcio-utils';
import crypto from 'crypto';
import db from './prisma';
import { generateText } from './ai-provider';
import {
  criarEventoGoogleMeetUsuario,
  listarEventosGoogleCalendarUsuario,
  obterGoogleCalendarAccessToken,
} from './financas-pessoais-assessor';
import { ensureBaileysConnected, listarSessoesBaileysAtivas, sendBaileysLiveMessage } from './baileys-manager';
import { aguardarVezRitmo, fimDoHorarioDeHojeMs, registrarEnvioRitmo } from './consorcio-ritmo';
import { parseValorBR } from './valor-br';
import {
  classificarComandoConsultorZoe,
  ehTelefoneAssessorOuEquipe,
  extrairIntencaoAgendamentoZoe,
  sugerirHorariosLivresZoe,
} from './consorcio-rotina';
import { detectarComprovantePagamentoConsorcio } from './consorcio-carteira-pro';
import { simularConsorcioVsFinanciamento } from './consorcio-simulador';
import { getEmailDbPool } from './email-db';
import { contatoEhExcecaoEquipeOuFamilia } from './whats-pessoal';
import { removerPalavrasDeCasal } from './whats-pessoal-guardas';
import {
  getPerfilEstiloAprendido,
  montarBlocoEstiloConsultorConsorcio,
} from './whats-pessoal-perfil';
import {
  atualizarMemoriaContatoConsorcio,
  criarRascunhoCopiloto,
  listarMemoriasContatosConsorcio,
  listarRascunhosCopiloto,
  montarBlocoFeedbackCorrecoesConsorcio,
  montarBlocoMemoriaContatoConsorcio,
  type MemoriaContatoListaItem,
  type RascunhoCopilotoItem,
} from './consorcio-aprendizado';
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
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS cor_primaria TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS cor_secundaria TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS modo_ausente BOOLEAN NOT NULL DEFAULT FALSE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS mensagem_ausencia TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS mensagem_ia_indisponivel TEXT NOT NULL DEFAULT ''`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS modo_copiloto BOOLEAN NOT NULL DEFAULT FALSE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS responder_audio_com_audio BOOLEAN NOT NULL DEFAULT TRUE`);
  await db.$executeRawUnsafe(`ALTER TABLE consorcio_config ADD COLUMN IF NOT EXISTS responder_privado_auto BOOLEAN NOT NULL DEFAULT TRUE`);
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

  await db.$executeRawUnsafe(`ALTER TABLE consorcio_ofertas ADD COLUMN IF NOT EXISTS imagem_url TEXT NOT NULL DEFAULT ''`);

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
    imagemUrl: String(r.imagem_url || ''),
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
  estiloConsultor: {
    ativo: boolean;
    mensagensAnalisadas: number;
    atualizadoEm: string;
    resumoEstilo: string;
    jeitoComercial: string;
    saudacoes: string[];
    expressoesTipicas: string[];
    usoEmojis: string;
  };
  rascunhosCopiloto: RascunhoCopilotoItem[];
  memoriasContatos: MemoriaContatoListaItem[];
  consultoresDisponiveis: Array<{
    userId: string;
    nome: string;
    email: string;
    consorciadoraNome: string;
    vinculadoAMim: boolean;
  }>;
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

  const [vendRows, adminRows, cliRows, cotaRows, bolRows, reunRows, zoeRows, ofertaRows, googleToken, estiloConsultorRes, rascunhosCopiloto, memoriasContatos] = await Promise.all([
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
    getPerfilEstiloAprendido(ownerIdWhatsAppConsorcio(donoUserId)).catch(() => ({ ativo: true, perfil: null })),
    listarRascunhosCopiloto(donoUserId).catch(() => []),
    listarMemoriasContatosConsorcio(donoUserId).catch(() => []),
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
    corPrimaria: String(c0?.cor_primaria || ''),
    corSecundaria: String(c0?.cor_secundaria || ''),
    modoAusente: Boolean(c0?.modo_ausente),
    modoCopiloto: Boolean(c0?.modo_copiloto),
    responderAudioComAudio: c0?.responder_audio_com_audio !== false,
    responderPrivadoAuto: c0?.responder_privado_auto !== false,
    mensagemAusencia: String(
      c0?.mensagem_ausencia ||
        'Olá! No momento o consultor está em reunião ou fora do horário de atendimento, mas já posso tirar suas dúvidas de consórcio, simular valores ou agendar um horário no Google Meet com ele!'
    ),
    mensagemIaIndisponivel: String(
      c0?.mensagem_ia_indisponivel ||
        'Olá! Recebi sua mensagem. No momento estou com uma instabilidade temporária no atendimento automático, mas já avisei o consultor para te responder por aqui!'
    ),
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

  let consultoresDisponiveis: Array<{
    userId: string;
    nome: string;
    email: string;
    consorciadoraNome: string;
    vinculadoAMim: boolean;
  }> = [];
  if (papelUsuario === 'gestor' && typeof db.user?.findMany === 'function') {
    const [todasCfgs, todosUsers] = await Promise.all([
      db
        .$queryRawUnsafe<any[]>(
          `SELECT dono_user_id, papel_usuario, gestor_user_id, consorciadora_nome FROM consorcio_config`
        )
        .catch(() => []),
      Promise.resolve(
        db.user.findMany({
          where: { id: { not: donoUserId } },
          select: { id: true, name: true, email: true, role: true, allowedRoutes: true },
          orderBy: { name: 'asc' },
        })
      ).catch(() => []),
    ]);
    const cfgPorUser = new Map<string, any>(
      (Array.isArray(todasCfgs) ? todasCfgs : []).map((r: any) => [String(r.dono_user_id || ''), r])
    );
    consultoresDisponiveis = (Array.isArray(todosUsers) ? todosUsers : [])
      .filter((u: any) => {
        const cfgU = cfgPorUser.get(String(u.id));
        if (String(cfgU?.papel_usuario || '') === 'gestor') return false;
        const rotas = Array.isArray(u.allowedRoutes) ? u.allowedRoutes.map(String) : [];
        const usaConsorcio =
          Boolean(cfgU) ||
          String(u.role || '') === 'consultor' ||
          rotas.some((r: string) => r.includes('consorcio'));
        return usaConsorcio;
      })
      .map((u: any) => {
        const cfgU = cfgPorUser.get(String(u.id));
        return {
          userId: String(u.id),
          nome: String(u.name || u.email || u.id),
          email: String(u.email || ''),
          consorciadoraNome: String(cfgU?.consorciadora_nome || ''),
          vinculadoAMim: String(cfgU?.gestor_user_id || '') === donoUserId,
        };
      });
  }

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
    estiloConsultor: {
      ativo: estiloConsultorRes.ativo,
      mensagensAnalisadas: estiloConsultorRes.perfil?.mensagensAnalisadas || 0,
      atualizadoEm: estiloConsultorRes.perfil?.atualizadoEm || '',
      resumoEstilo: estiloConsultorRes.perfil?.resumoEstilo || '',
      jeitoComercial: estiloConsultorRes.perfil?.jeitoComercial || '',
      saudacoes: estiloConsultorRes.perfil?.saudacoes || [],
      expressoesTipicas: estiloConsultorRes.perfil?.expressoesTipicas || [],
      usoEmojis: estiloConsultorRes.perfil?.usoEmojis || '',
    },
    rascunhosCopiloto,
    memoriasContatos,
    consultoresDisponiveis,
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

function extrairInteresseLead(texto: string): { tipoBem: TipoBemConsorcio; valorCarta: number } {
  const norm = normalizarTextoConsorcio(texto);
  let valorCarta = 0;
  const mMil = texto.match(/R?\$?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(mil|k)\b/i);
  if (mMil) {
    valorCarta = Number(mMil[1].replace(',', '.')) * 1000;
  } else {
    const mCheio = texto.match(/R?\$?\s*(\d{2,3}\.\d{3}(?:,\d{2})?)/);
    if (mCheio) {
      valorCarta = Number(mCheio[1].replace(/\./g, '').replace(',', '.'));
    }
  }
  if (!Number.isFinite(valorCarta) || valorCarta < 20000 || valorCarta > 20000000) valorCarta = 0;
  const ehVeiculo = /veic|carro|moto|caminh|frota/.test(norm);
  const ehServico = /servic|viagem|reforma|solar|estetic|cirurg/.test(norm);
  const tipoBem: TipoBemConsorcio = ehVeiculo ? 'veiculo' : ehServico ? 'servicos' : 'imovel';
  return { tipoBem, valorCarta };
}

function montarCalculoSimulacaoParaPrompt(texto: string): string {
  const { tipoBem, valorCarta } = extrairInteresseLead(texto);
  if (valorCarta <= 0) return '';

  const mPrazo = texto.match(/\b(\d{2,3})\s*(?:meses|x|parcelas)\b/i);
  const prazoMeses = mPrazo ? Math.min(240, Math.max(24, Number(mPrazo[1]))) : tipoBem === 'veiculo' ? 80 : tipoBem === 'servicos' ? 48 : 180;
  const taxaAdmTotalPct = tipoBem === 'veiculo' ? 16 : tipoBem === 'servicos' ? 20 : 18;
  const sim = simularConsorcioVsFinanciamento({
    valorCarta,
    prazoMeses,
    taxaAdmTotalPct,
    fundoReservaPct: 2,
    lanceEmbutidoPct: 25,
    tipoBem,
  });
  const fmt = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });
  return (
    `SIMULAÇÃO MATEMÁTICA EXATA DO SISTEMA PARA REFERÊNCIA (se o cliente não escolheu carta exata da tabela acima):\n` +
    `• Carta ${tipoBem} de ${fmt(sim.valorCartaBruta)} em ${prazoMeses}x (taxa adm est. ${taxaAdmTotalPct}% + FR 2%)\n` +
    `• Parcela cheia estimada: ${fmt(sim.parcelaInicialConsorcio)}/mês (meia-parcela ~${fmt(sim.parcelaInicialConsorcio / 2)}/mês nos grupos elegíveis)\n` +
    `• Com lance embutido de 25% (${fmt(sim.lanceEmbutidoValor)}): crédito líquido de ${fmt(sim.creditoLiquido)}\n` +
    `• Economia estimada frente ao financiamento bancário: ${fmt(sim.economiaTotalReais)} (${sim.economiaPct}%)`
  );
}

function aplicarGuardrailZoe(resposta: string): string {
  let limpa = String(resposta || '')
    .replace(/\[\s*(CHAMAR[_\s]EQUIPE|BUSCAR[_\s]WEB|AGENDAR[_\s]MEET|ENVIAR[_\s]IMAGEM[_\s]OFERTA)[^\]]*\]/gi, '')
    .replace(/\[(?:seu\s+nome|nome(?:\s+do\s+cliente)?|link|valor|telefone|data|hor[aá]rio)\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Compliance BACEN: evita promessa de contemplação garantida
  limpa = limpa.replace(/contempla[cç][aã]o\s+garantida/gi, 'estratégia de contemplação conforme regras do grupo');
  // Palavras de casal (amor, querida, linda...) nunca saem da assistente, com ninguém
  return removerPalavrasDeCasal(limpa);
}

const ZOE_MEET_MARKER = /\[\s*AGENDAR[_\s]MEET\s*:\s*([^\]]+)\]/i;
const ZOE_IMAGEM_OFERTA_MARKER = /\[\s*ENVIAR[_\s]IMAGEM[_\s]OFERTA\s*:\s*([^\]]+)\]/i;

async function carregarHistoricoChatZoe(
  donoUserId: string,
  remoteJid: string,
  textoAtual: string
): Promise<{ historyMessages: Array<{ role: 'user' | 'assistant'; content: string }>; conversaRecenteAtiva: boolean }> {
  try {
    const pool = getEmailDbPool();
    if (!pool || !remoteJid) return { historyMessages: [], conversaRecenteAtiva: false };
    const ownerId = ownerIdWhatsAppConsorcio(donoUserId);
    const chatRes = await pool.query(
      `SELECT id FROM whatsapp_chats WHERE owner_id = $1 AND remote_jid = $2 LIMIT 1`,
      [ownerId, remoteJid]
    );
    const chatId = chatRes.rows?.[0]?.id;
    if (!chatId) return { historyMessages: [], conversaRecenteAtiva: false };

    const msgRes = await pool.query(
      `SELECT from_me, text, timestamp
         FROM whatsapp_messages
        WHERE chat_id = $1 AND text IS NOT NULL AND TRIM(text) <> ''
        ORDER BY timestamp DESC
        LIMIT 10`,
      [chatId]
    );
    const rows = Array.isArray(msgRes.rows) ? [...msgRes.rows].reverse() : [];
    const agoraMs = Date.now();
    const conversaRecenteAtiva = rows.some((r: any) => {
      const ts = r.timestamp ? new Date(r.timestamp).getTime() : 0;
      return Boolean(r.from_me) && ts > 0 && agoraMs - ts < 12 * 60 * 60 * 1000;
    });

    const historyMessages: Array<{ role: 'user' | 'assistant'; content: string }> = rows.map((r: any) => ({
      role: r.from_me ? ('assistant' as const) : ('user' as const),
      content: String(r.text || '').trim().slice(0, 1000),
    }));

    // Evita duplicar a mensagem atual se o webhook já a gravou no banco antes de chamar a Zoe
    const ultima = historyMessages[historyMessages.length - 1];
    if (ultima && ultima.role === 'user' && ultima.content === textoAtual.trim()) {
      historyMessages.pop();
    }
    return { historyMessages, conversaRecenteAtiva };
  } catch {
    return { historyMessages: [], conversaRecenteAtiva: false };
  }
}

function montarResumoHorariosZoe(painel: Awaited<ReturnType<typeof carregarPainelConsorcio>>): string {
  const ocupados = [
    ...painel.reunioes.filter((r) => r.status !== 'cancelada').map((r) => r.dataHoraIso),
    ...painel.googleEventos.map((e) => e.dataHoraIso),
  ];
  const hojeBr = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const linhas: string[] = [];
  for (let offset = 0; offset <= 5 && linhas.length < 4; offset++) {
    const dt = new Date(hojeBr.getTime() + offset * 24 * 60 * 60 * 1000);
    const dow = dt.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const diaIso = dt.toISOString().slice(0, 10);
    const livres = sugerirHorariosLivresZoe(diaIso, ocupados, 4);
    if (livres.length > 0) {
      linhas.push(`- ${diaIso.split('-').reverse().join('/')}: ${livres.join(', ')}`);
    }
  }
  return linhas.length > 0 ? `HORÁRIOS LIVRES REAIS NA AGENDA DO CONSULTOR:\n${linhas.join('\n')}` : '';
}

export async function executarAssistenteConsorcio(params: {
  donoUserId: string;
  modo: 'cadastro' | 'duvida' | 'mensagem' | 'simular_lead';
  texto: string;
  historicoMensagens?: Array<{ role: 'user' | 'assistant'; content: string }>;
  leadNome?: string;
  leadTelefone?: string;
  leadEmail?: string;
  clienteId?: string;
  remoteJid?: string;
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

  const [estiloConsultor, blocoMemoriaContato, blocoFeedback] = await Promise.all([
    getPerfilEstiloAprendido(ownerIdWhatsAppConsorcio(params.donoUserId)).catch(() => ({
      ativo: true,
      perfil: null,
    })),
    montarBlocoMemoriaContatoConsorcio(params.donoUserId, params.remoteJid).catch(() => ''),
    montarBlocoFeedbackCorrecoesConsorcio(params.donoUserId).catch(() => ''),
  ]);
  const blocoEstiloConsultor = montarBlocoEstiloConsultorConsorcio(
    estiloConsultor.perfil,
    estiloConsultor.ativo
  );

  const historico = Array.isArray(params.historicoMensagens) ? params.historicoMensagens.slice(-10) : [];
  const textoCombinadoCalc = [...historico.filter((m) => m.role === 'user').slice(-3).map((m) => m.content), params.texto].join(' ');
  const catalogoOfertas = formatarCatalogoOfertasParaIa(painel.ofertas || []);
  const calculoRef = params.modo === 'simular_lead' || params.modo === 'duvida' ? montarCalculoSimulacaoParaPrompt(textoCombinadoCalc) : '';
  const resumoHorarios = params.modo === 'simular_lead' && painel.config.zoeAgendarMeetAuto !== false ? montarResumoHorariosZoe(painel) : '';
  const blocoTreinamento = [
    INTELIGENCIA_NATIVA_CONSORCIOS,
    painel.config.consorciadoraNome ? `\nCONSORCIADORA VINCULADA: ${painel.config.consorciadoraNome}` : '',
    painel.config.tomVozZoe ? `TOM DE VOZ CONFIGURADO: ${painel.config.tomVozZoe}` : '',
    blocoEstiloConsultor ? `\n${blocoEstiloConsultor}` : '',
    blocoMemoriaContato ? `\n${blocoMemoriaContato}` : '',
    blocoFeedback ? `\n${blocoFeedback}` : '',
    painel.config.regrasOuroZoe ? `REGRAS DE OURO DO ASSESSOR:\n${painel.config.regrasOuroZoe}` : '',
    painel.config.modoAusente && painel.config.mensagemAusencia
      ? `MODO AUSENTE ATIVO DO CONSULTOR: Se o cliente pedir para falar com o consultor agora, informe que ele está indisponível no momento usando o sentido desta mensagem: "${painel.config.mensagemAusencia}" e ofereça agendar no Google Meet.`
      : '',
    catalogoOfertas ? `\n${catalogoOfertas}` : '',
    calculoRef ? `\n${calculoRef}` : '',
    resumoHorarios ? `\n${resumoHorarios}\nSe o lead confirmar dia e horário para reunião/simulação, inclua no fim: [AGENDAR_MEET: YYYY-MM-DD HH:mm | Conversa de Consórcio]` : '',
    ensinamentosAtivos ? `\nBASE DE CONHECIMENTO ENSINADA PELO ASSESSOR (PRIORIDADE MÁXIMA):\n${ensinamentosAtivos}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const assinaturaIA = assinaturaAssistenteConsorcio(painel.config);
  const nomeConsultor = painel.config.consultorNome || 'seu consultor';

  // Atendendo lead/cliente: a IA só recebe as cotas DESTE cliente (nunca nome, cota ou valor de outro cliente
  // da carteira). Os números da carteira toda ficam só para o próprio consultor (modo dúvida/mensagem).
  const cotasDoCliente = params.clienteId ? painel.cotas.filter((ct) => ct.clienteId === params.clienteId) : [];
  const contextoCarteira =
    params.modo === 'simular_lead'
      ? [
          `Consultor titular: ${nomeConsultor}`,
          `Assessoria: ${painel.config.nomeAssessoria}`,
          `Consorciadora vinculada: ${painel.config.consorciadoraNome || painel.config.administradoras || 'não informada'}`,
          ...(cotasDoCliente.length > 0
            ? [
                '',
                'Cotas da pessoa com quem você está falando:',
                ...cotasDoCliente.map(
                  (ct) =>
                    `- ${ct.administradora || 'Consórcio'} | ${ct.tipoBem} | Grupo ${ct.grupo} Cota ${ct.cota} | Carta R$ ${ct.valorCarta} | Parcela R$ ${ct.valorParcela} | Venc dia ${ct.diaVencimento} | Assembleia dia ${ct.diaAssembleia} | Status: ${ct.status}`
                ),
              ]
            : []),
        ].join('\n')
      : [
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
        ? `Você está ATENDENDO UM LEAD/CLIENTE NO WHATSAPP agora como ${assinaturaIA}, especialista sênior em consórcios e fechamento consultivo.\n` +
          `ROTEIRO DE FECHAMENTO EM 4 ETAPAS (SIGA COM NATURALIDADE, MÁX. 2 PARÁGRAFOS CURTOS):\n` +
          `1. DIAGNÓSTICO (1 pergunta por vez): se ainda não souber objetivo/valor, descubra o objetivo (morar, renda de aluguel, carro/frota, Home Equity) e o valor desejado.\n` +
          `2. ANCORAGEM FINANCEIRA: use os valores da tabela de Cartas/Promoções ou da Simulação Matemática acima e compare com o financiamento bancário (mostrando economia em juros compostos + poder de compra à vista).\n` +
          `3. QUEBRA DE OBJEÇÕES: responda objeções ("demora", "reajuste", "prefiro financiar") com estratégia (lance embutido/fixo/fidelidade/FGTS/meia-parcela), sem prometer contemplação garantida.\n` +
          `4. FECHAMENTO POR ESCOLHA DUPLA: conduza para uma conversa rápida no Google Meet com ${nomeConsultor} oferecendo 2 horários livres reais da agenda ("Fica melhor amanhã às XX:XX ou depois às YY:YY?"). Nunca revele dados de outros clientes.`
        : `Responda com precisão executiva ao consultor ${nomeConsultor} usando a inteligência de consórcios, os ensinamentos cadastrados e os dados reais da carteira abaixo.`;

  try {
    const r = await generateText({
      system: `Você é ${assinaturaIA}, especialista sênior em consórcios.\n${instrucaoModo}\n\n${blocoTreinamento}\n\nDADOS REAIS DA CARTEIRA:\n${contextoCarteira}`,
      messages: [...historico, { role: 'user', content: params.texto }],
      maxTokens: 750,
      temperature: 0.35,
    });
    if (!r.text) throw new Error(r.error || 'IA indisponível');

    let respostaFinal = r.text;
    const mImg = respostaFinal.match(ZOE_IMAGEM_OFERTA_MARKER);
    if (mImg && mImg[1] && params.remoteJid) {
      const ofertaId = mImg[1].trim();
      const ofertaAlvo = (painel.ofertas || []).find((o) => o.id === ofertaId && o.imagemUrl);
      if (ofertaAlvo?.imagemUrl) {
        sendBaileysLiveMessage(
          params.remoteJid,
          ofertaAlvo.titulo || 'Confira os detalhes desta condição:',
          { mediaType: 'image', mediaUrl: ofertaAlvo.imagemUrl, fileName: 'oferta-consorcio.jpg' },
          ownerIdWhatsAppConsorcio(params.donoUserId)
        ).catch(() => {});
      }
    }

    const mAgenda = respostaFinal.match(ZOE_MEET_MARKER);
    if (mAgenda && mAgenda[1]) {
      const partes = mAgenda[1].split('|').map((s) => s.trim());
      const mDt = (partes[0] || '').replace(/\s+/, 'T').match(/^(\d{4}-\d{2}-\d{2})T?(\d{2}:\d{2})/);
      if (mDt) {
        const dataHoraIso = `${mDt[1]}T${mDt[2]}`;
        const leadNome = params.leadNome || 'Lead WhatsApp';
        const titulo = (partes[1] || `Conversa de Consórcio · ${leadNome}`).slice(0, 120);
        const gRes = await criarEventoGoogleMeetUsuario({
          userId: params.donoUserId,
          titulo,
          dataHoraIso,
          duracaoMin: 45,
          descricao: `Agendado via WhatsApp com ${nomeIA}.\nTelefone: ${params.leadTelefone || ''}`,
          attendeesEmails: params.leadEmail ? [params.leadEmail] : [],
          gerarMeet: true,
        }).catch(() => null);

        const interesse = extrairInteresseLead(textoCombinadoCalc);
        await db.$executeRawUnsafe(
          `INSERT INTO consorcio_reunioes
            (id, dono_user_id, cliente_id, lead_nome, lead_telefone, lead_email, titulo, tipo_bem_interesse, valor_carta_interesse, data_hora_iso, duracao_min, status, meet_link, google_event_id, observacoes, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,45,'confirmada',$11,$12,$13,NOW(),NOW())`,
          crypto.randomUUID(),
          params.donoUserId,
          params.clienteId || '',
          leadNome,
          params.leadTelefone || '',
          params.leadEmail || '',
          titulo,
          interesse.tipoBem,
          interesse.valorCarta,
          dataHoraIso,
          gRes?.meetLink || '',
          gRes?.eventId || '',
          `Agendado via WhatsApp com ${nomeIA}`
        ).catch(() => {});

        const dataBr = mDt[1].split('-').reverse().join('/');
        await avisarConsultorConsorcio(
          params.donoUserId,
          painel.config,
          `🗓️ *Lead agendou Google Meet via ${nomeIA}!*\n• *Lead:* ${leadNome}${params.leadTelefone ? ` (${params.leadTelefone})` : ''}\n• *Interesse:* ${interesse.tipoBem}${interesse.valorCarta > 0 ? ` · Carta R$ ${interesse.valorCarta.toLocaleString('pt-BR')}` : ''}\n• *Data:* ${dataBr} às ${mDt[2]}${gRes?.meetLink ? `\n• *Meet:* ${gRes.meetLink}` : ''}`,
          `meet:${params.leadTelefone || leadNome}:${dataHoraIso}`
        ).catch(() => false);

        respostaFinal =
          aplicarGuardrailZoe(respostaFinal) +
          (gRes?.meetLink
            ? `\n\n📅 *Reunião confirmada para ${dataBr} às ${mDt[2]}!*\n🔗 *Link Google Meet:* ${gRes.meetLink}`
            : `\n\n📅 *Horário reservado para ${dataBr} às ${mDt[2]}!*`);
        return { resposta: respostaFinal };
      }
    }

    // Alerta instantâneo de lead quente com intenção de contratar/simular
    if (
      params.modo === 'simular_lead' &&
      params.leadTelefone &&
      /\b(fechar|contratar|aderir|quero fazer|como contrato|manda o link|proposta|simular|simulacao)\b/.test(
        normalizarTextoConsorcio(params.texto)
      )
    ) {
      const interesse = extrairInteresseLead(textoCombinadoCalc);
      avisarConsultorConsorcio(
        params.donoUserId,
        painel.config,
        `🔥 *Lead Quente na ${nomeIA}!*\n• *Contato:* ${params.leadNome || 'Lead'} (${params.leadTelefone})\n• *Interesse:* ${interesse.tipoBem}${interesse.valorCarta > 0 ? ` · R$ ${interesse.valorCarta.toLocaleString('pt-BR')}` : ''}\n• *Mensagem:* "${params.texto.slice(0, 200)}"`,
        `lead_quente:${params.leadTelefone}:${interesse.valorCarta}`
      ).catch(() => false);
    }

    return { resposta: aplicarGuardrailZoe(respostaFinal) };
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
 * Trava geral (decisão de 21/12/2026): no WhatsApp do consórcio nenhuma IA responde sozinha.
 * O número fica só para as mensagens que o consultor manda (boletos em lote, resultado de
 * assembleia, conversa manual).
 */
/**
 * WhatsApp do consórcio pronto para enviar. Se a sessão não está na memória (servidor reiniciou, conexão
 * caiu), mas o número consta conectado, reconecta antes de desistir: a tela fazia isso e mostrava
 * "conectado", enquanto o envio do resultado da assembleia dizia "desconectado".
 */
export async function whatsappConsorcioProntoParaEnviar(ownerId: string): Promise<boolean> {
  if (listarSessoesBaileysAtivas().some((s) => s.ownerId === ownerId && s.connected)) return true;
  const pool = getEmailDbPool();
  const cfg = pool
    ? await pool.query(`SELECT status FROM whatsapp_config WHERE id = $1`, [ownerId]).catch(() => ({ rows: [] as any[] }))
    : { rows: [] as any[] };
  if (String(cfg.rows?.[0]?.status || '') !== 'conectado') return false;
  const sock = await ensureBaileysConnected(true, ownerId).catch(() => null);
  return Boolean(sock?.user);
}

/**
 * A Zoe foi removida (21/12/2026): no WhatsApp do consórcio nenhuma IA responde, em nenhuma hipótese.
 * Fixo no código de propósito: nenhuma variável de ambiente ou configuração do painel religa isso.
 */
export function iaConsorcioRespondeAutomatico(): false {
  return false;
}

/**
 * Com a IA desligada, a mensagem não recebe resposta, mas o comprovante de pagamento (ou de lance)
 * enviado pelo cliente continua dando baixa no boleto, para os lembretes não cobrarem quem já pagou.
 */
export async function registrarComprovanteSemResponderConsorcio(params: {
  donoUserId: string;
  remoteJid: string;
  telefoneRemetente?: string;
  texto: string;
}): Promise<void> {
  const texto = String(params.texto || '').trim();
  if (!texto || !detectarComprovantePagamentoConsorcio(texto).ehComprovante) return;
  const painel = await carregarPainelConsorcio(params.donoUserId);
  const proprios = painel.clientes.filter((c) => !c.donoUserId || c.donoUserId === params.donoUserId);
  const telLimpo = somenteDigitos(params.telefoneRemetente || params.remoteJid.split('@')[0] || '').replace(/^55/, '');
  const cliente = params.remoteJid.endsWith('@g.us')
    ? proprios.find((c) => c.whatsappGrupoJid === params.remoteJid)
    : proprios.find((c) => {
        const cTel = somenteDigitos(c.telefone).replace(/^55/, '');
        if (!cTel || !telLimpo) return false;
        // DDD + 8 últimos dígitos (isolamento estrito)
        return cTel.slice(-10) === telLimpo.slice(-10) || (cTel.slice(0, 2) === telLimpo.slice(0, 2) && cTel.slice(-8) === telLimpo.slice(-8));
      });
  if (!cliente) return;
  const cotasCli = painel.cotas.filter((c) => c.clienteId === cliente.id && c.status !== 'cancelada');
  await tratarComprovanteConsorcio({ donoUserId: params.donoUserId, painel, cliente, cotasCli, texto }).catch(() => null);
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

  // Contatos marcados como Equipe do Escritório, Família ou Ignorar nunca recebem atendimento comercial automático da Zoe
  if (!ehGrupo) {
    const excecao = await contatoEhExcecaoEquipeOuFamilia(params.telefoneRemetente || params.remoteJid).catch(() => ({ bloquear: false }));
    if (excecao.bloquear) return null;
    // Se o gestor/consultor desativou o atendimento automático no privado, a IA não responde por ele
    if (painel.config.responderPrivadoAuto === false) {
      if (cliente && detectarComprovantePagamentoConsorcio(texto).ehComprovante) {
        const cotasCliSil = painel.cotas.filter((c) => c.clienteId === cliente.id && c.status !== 'cancelada');
        await tratarComprovanteConsorcio({ donoUserId: params.donoUserId, painel, cliente, cotasCli: cotasCliSil, texto }).catch(() => null);
      }
      return null;
    }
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
    /\b(consorcio|ademicon|carta de credito|carta|credito|lance embutido|lance fixo|lance fidelidade|meia parcela|home equity|cota equity|fgts|financiamento|incc|taxa de administracao|contemplar|contemplacao|como funciona|simulacao|simular|promocao|imovel|veiculo|caminhao)\b/.test(
      tNorm
    );

  const histZoe = !ehGrupo ? await carregarHistoricoChatZoe(params.donoUserId, params.remoteJid, texto) : { historyMessages: [], conversaRecenteAtiva: false };

  if (!ehGrupo && params.remoteJid) {
    atualizarMemoriaContatoConsorcio({
      donoUserId: params.donoUserId,
      remoteJid: params.remoteJid,
      texto,
      nomeContato: cliente?.nome,
    }).catch(() => {});
  }

  // Se for lead novo no privado perguntando sobre consórcio (ou continuando conversa recente), Zoe responde com histórico + catálogo + calculadora
  if (!cliente) {
    if (!ehGrupo && (perguntaTecnicaLead || histZoe.conversaRecenteAtiva)) {
      const ia = await executarAssistenteConsorcio({
        donoUserId: params.donoUserId,
        modo: 'simular_lead',
        texto,
        historicoMensagens: histZoe.historyMessages,
        leadTelefone: telLimpo,
        remoteJid: params.remoteJid,
      });
      if (ia.resposta && !ia.usadoFallback) {
        if (painel.config.modoCopiloto) {
          await criarRascunhoCopiloto({
            donoUserId: params.donoUserId,
            remoteJid: params.remoteJid,
            leadNome: telLimpo || 'Lead WhatsApp',
            mensagemCliente: texto,
            rascunhoIa: ia.resposta,
          }).catch(() => '');
          avisarConsultorConsorcio(
            params.donoUserId,
            painel.config,
            `✍️ *Copiloto · Rascunho pronto para aprovação*\n• *Contato:* ${telLimpo || params.remoteJid}\n• *Cliente:* "${texto.slice(0, 140)}"\n• *Sugestão:* "${ia.resposta.slice(0, 220)}"\n\nAprove com 1 clique no painel de Consórcios.`,
            `copiloto:${params.remoteJid}:${Date.now()}`
          ).catch(() => false);
          return null;
        }
        return ia.resposta;
      }
      if (ia.usadoFallback) {
        avisarConsultorConsorcio(
          params.donoUserId,
          painel.config,
          `⚠️ *Lead aguardando retorno (IA em fallback)*\n• *Contato:* ${telLimpo || params.remoteJid}\n• *Mensagem:* "${texto.slice(0, 200)}"`,
          `ia_fallback:${telLimpo || params.remoteJid}`
        ).catch(() => false);
        return painel.config.modoAusente && painel.config.mensagemAusencia
          ? painel.config.mensagemAusencia
          : painel.config.mensagemIaIndisponivel || null;
      }
    }
    if (!ehGrupo && painel.config.modoAusente && painel.config.mensagemAusencia) {
      return painel.config.mensagemAusencia;
    }
    return null;
  }

  // Cliente já cadastrado fazendo pergunta comercial / simulação / nova carta / Home Equity (não operacional de boleto/assembleia)
  const ehOperacionalCliente = /\b(boleto|2a via|segunda via|fatura|pix|codigo de barras|linha digitavel|assembleia|vencimento|vence|comprovante|paguei|pago|protocolo|atras\w*|minha cota|minhas cotas)\b/.test(tNorm);
  if (!ehGrupo && !ehOperacionalCliente && (perguntaTecnicaLead || histZoe.conversaRecenteAtiva)) {
    const ia = await executarAssistenteConsorcio({
      donoUserId: params.donoUserId,
      modo: 'simular_lead',
      texto,
      historicoMensagens: histZoe.historyMessages,
      leadNome: cliente.nome,
      leadTelefone: telLimpo,
      leadEmail: cliente.email,
      clienteId: cliente.id,
      remoteJid: params.remoteJid,
    });
    if (ia.resposta && !ia.usadoFallback) {
      if (painel.config.modoCopiloto) {
        await criarRascunhoCopiloto({
          donoUserId: params.donoUserId,
          remoteJid: params.remoteJid,
          leadNome: cliente.nome,
          mensagemCliente: texto,
          rascunhoIa: ia.resposta,
        }).catch(() => '');
        avisarConsultorConsorcio(
          params.donoUserId,
          painel.config,
          `✍️ *Copiloto · Rascunho para ${cliente.nome}*\n• *Cliente:* "${texto.slice(0, 140)}"\n• *Sugestão:* "${ia.resposta.slice(0, 220)}"\n\nAprove com 1 clique no painel de Consórcios.`,
          `copiloto:${params.remoteJid}:${Date.now()}`
        ).catch(() => false);
        return null;
      }
      return ia.resposta;
    }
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
  const env = await sendBaileysLiveMessage(destino, texto, undefined, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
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
  origem: 'manual' | 'retomada'
): Promise<{ enviados: number; pulados: number; erros: number; motivo?: string }> {
  if (origem !== 'manual' && origem !== 'retomada') return { enviados: 0, pulados: 0, erros: 0 };
  const forcarEnvio = origem === 'manual';
  await ensureConsorcioTables();
  const painel = await carregarPainelConsorcio(donoUserId);
  const cfg = painel.config;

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
      `Olá, ${cliente.nome}! Aqui é a ${assinaturaAssistenteConsorcio(cfg)}.\n\n` +
      `Passando para lembrar que a assembleia da sua cota está chegando:\n${linhasCotas}\n\n` +
      `Se quiser alinhar uma estratégia de *lance livre, lance embutido ou uso de FGTS* antes do fechamento, é só responder por aqui que organizamos tudo com ${cfg.consultorNome || 'seu consultor'}!`;

    // Ritmo anti-banimento do número; o aviso de hoje não fica para amanhã
    if (!(await aguardarVezRitmo(ownerIdWhatsAppConsorcio(donoUserId), { ate: fimDoHorarioDeHojeMs() }))) break;
    // Registra antes de enviar: se o servidor reiniciar no meio, a rotina retomada não repete este grupo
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
    const env = await sendBaileysLiveMessage(destino, msg, { liberadoConsorcio: true }, ownerIdWhatsAppConsorcio(donoUserId)).catch(() => null);
    registrarEnvioRitmo(ownerIdWhatsAppConsorcio(donoUserId), Boolean(env?.sent));
    if (env?.sent || env?.queued) enviados++;
    else erros++;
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
    // Ritmo anti-banimento do número (o mesmo dos boletos). Lembrete de hoje não sai amanhã: acabou o
    // horário de envio, o resto desta etapa é descartado.
    if (!(await aguardarVezRitmo(ownerIdWhatsAppConsorcio(donoUserId), { ate: fimDoHorarioDeHojeMs() }))) {
      pulados += grupos.length - (enviados + erros + pulados);
      break;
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
    registrarEnvioRitmo(ownerIdWhatsAppConsorcio(donoUserId), Boolean(env?.sent));
    if (env?.sent) enviados++;
    else erros++;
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

/**
 * Follow-up D+1 automático da Zoe para leads que pediram simulação/informação no privado
 * entre 18h e 48h atrás e ainda não agendaram reunião no Google Meet.
 */
export async function executarFollowUpLeadsZoeConsorcio(
  donoUserId: string
): Promise<{ enviados: number; pulados: number }> {
  await ensureConsorcioTables();
  const pool = getEmailDbPool();
  if (!pool) return { enviados: 0, pulados: 0 };

  // Follow-up é texto escrito pela IA: com a IA do consórcio desligada, não sai
  if (!iaConsorcioRespondeAutomatico()) return { enviados: 0, pulados: 0 };
  const ownerId = ownerIdWhatsAppConsorcio(donoUserId);
  const ativas = listarSessoesBaileysAtivas();
  if (!ativas.some((s) => s.ownerId === ownerId && s.connected)) return { enviados: 0, pulados: 0 };

  const painel = await carregarPainelConsorcio(donoUserId);
  if (painel.config.responderPrivadoAuto === false) return { enviados: 0, pulados: 0 };
  const nomeIA = painel.config.nomeAssistente || 'Zoe';
  const nomeConsultor = painel.config.consultorNome || 'nosso consultor';
  const { hojeIso } = agoraBrasiliaPartes();
  const mesChave = hojeIso.slice(0, 7);

  // Busca chats privados que tiveram atividade entre 18h e 48h atrás e alguma resposta da Zoe
  const chatsRes = await pool
    .query(
      `SELECT c.id, c.remote_jid, c.name, MAX(m.timestamp) AS ultima_msg
         FROM whatsapp_chats c
         JOIN whatsapp_messages m ON m.chat_id = c.id
        WHERE c.owner_id = $1
          AND c.remote_jid NOT LIKE '%@g.us'
          AND c.remote_jid NOT LIKE '%@broadcast'
        GROUP BY c.id, c.remote_jid, c.name
       HAVING MAX(m.timestamp) BETWEEN NOW() - INTERVAL '48 hours' AND NOW() - INTERVAL '18 hours'
          AND BOOL_OR(m.from_me = TRUE)
        ORDER BY MAX(m.timestamp) DESC
        LIMIT 20`,
      [ownerId]
    )
    .catch(() => ({ rows: [] }));

  const candidatos = Array.isArray(chatsRes.rows) ? chatsRes.rows : [];
  if (candidatos.length === 0) return { enviados: 0, pulados: 0 };

  const telsClientes = new Set(painel.clientes.map((c) => somenteDigitos(c.telefone)).filter((t) => t.length >= 8));
  const telsReunioes = new Set(
    painel.reunioes
      .filter((r) => r.status !== 'cancelada')
      .map((r) => somenteDigitos(r.leadTelefone))
      .filter((t) => t.length >= 8)
  );

  const resumoHorarios = montarResumoHorariosZoe(painel);
  const estiloFollow = await getPerfilEstiloAprendido(ownerId).catch(() => ({ ativo: true, perfil: null }));
  const blocoEstiloFollow = montarBlocoEstiloConsultorConsorcio(estiloFollow.perfil, estiloFollow.ativo);
  let enviados = 0;
  let pulados = 0;

  for (const chat of candidatos) {
    if (enviados >= 10) break;
    const remoteJid = String(chat.remote_jid || '').trim();
    const tel = somenteDigitos(remoteJid.split('@')[0] || '');
    const tel8 = tel.slice(-8);
    if (!remoteJid || tel8.length < 8) {
      pulados++;
      continue;
    }

    // Não envia follow-up de lead novo para quem já é cliente com cota, já tem Meet marcado ou é Equipe/Família
    if (Array.from(telsClientes).some((t) => t.endsWith(tel8)) || Array.from(telsReunioes).some((t) => t.endsWith(tel8))) {
      pulados++;
      continue;
    }
    const excecaoFollow = await contatoEhExcecaoEquipeOuFamilia(remoteJid).catch(() => ({ bloquear: false }));
    if (excecaoFollow.bloquear) {
      pulados++;
      continue;
    }

    const chave = `${remoteJid}:${mesChave}`;
    const ja = await db
      .$queryRawUnsafe<any[]>(
        `SELECT id FROM consorcio_notificacoes_log WHERE dono_user_id = $1 AND tipo = 'followup_lead_d1' AND chave = $2 LIMIT 1`,
        donoUserId,
        chave
      )
      .catch(() => []);
    if (Array.isArray(ja) && ja.length > 0) {
      pulados++;
      continue;
    }

    const msgsRes = await pool
      .query(
        `SELECT from_me, text FROM whatsapp_messages WHERE chat_id = $1 AND text IS NOT NULL AND TRIM(text) <> '' ORDER BY timestamp DESC LIMIT 6`,
        [chat.id]
      )
      .catch(() => ({ rows: [] }));
    const histTexto = (Array.isArray(msgsRes.rows) ? [...msgsRes.rows].reverse() : [])
      .map((m: any) => `${m.from_me ? nomeIA : 'Lead'}: ${String(m.text || '').slice(0, 220)}`)
      .join('\n');

    const interesse = extrairInteresseLead(histTexto);
    const primeiroNome = String(chat.name || '').trim().split(/\s+/)[0] || '';
    const saudacao = primeiroNome && !/^\d+$/.test(primeiroNome) ? `Oi, ${primeiroNome}! ` : 'Oi! ';

    let msgFollow =
      `${saudacao}Aqui é a ${nomeIA} (${painel.config.nomeAssessoria}). 😊\n` +
      `Passando para saber se ficou alguma dúvida sobre a simulação${interesse.valorCarta > 0 ? ` da carta de R$ ${interesse.valorCarta.toLocaleString('pt-BR')}` : ''}. ` +
      `Consigo uma conversa rápida de 15 min no Google Meet com ${nomeConsultor} para te mostrar as melhores condições de lance e parcela — prefere hoje ou amanhã?`;

    try {
      const memoriaFollow = await montarBlocoMemoriaContatoConsorcio(donoUserId, remoteJid).catch(() => '');
      const ia = await generateText({
        system:
          `Você é ${nomeIA}, especialista em consórcios (${painel.config.nomeAssessoria}). Escreva UM follow-up curto de D+1 (máximo 3 linhas, tom leve, próximo, pessoal e profissional, sem pressão) para retomar um lead que conversou ontem e não agendou Meet ainda.\n` +
          (blocoEstiloFollow ? `\n${blocoEstiloFollow}\n` : '') +
          (memoriaFollow ? `\n${memoriaFollow}\n` : '') +
          (resumoHorarios ? `${resumoHorarios}\nOfereça 2 horários livres reais da lista acima.` : `Pergunte qual melhor horário para uma conversa rápida de 15 min no Google Meet com ${nomeConsultor}.`) +
          `\nNão use marcadores internos nem prometa contemplação garantida.`,
        prompt: `Nome do contato: ${primeiroNome || 'não informado'}\nHistórico recente:\n${histTexto}`,
        maxTokens: 200,
        temperature: 0.4,
      });
      if (ia.text && ia.text.trim().length >= 20) {
        msgFollow = aplicarGuardrailZoe(ia.text);
      }
    } catch {
      // usa fallback determinístico
    }

    const env = await sendBaileysLiveMessage(remoteJid, msgFollow, undefined, ownerId).catch(() => null);
    if (env?.sent) {
      enviados++;
      await db
        .$executeRawUnsafe(
          `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino) VALUES ($1,$2,'followup_lead_d1',$3,$4) ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
          crypto.randomUUID(),
          donoUserId,
          chave,
          remoteJid
        )
        .catch(() => {});
      await new Promise((r) => setTimeout(r, 4000));
    } else {
      pulados++;
    }
  }

  return { enviados, pulados };
}

/**
 * Envia uma imagem com o resultado da assembleia para os grupos de WhatsApp dos clientes
 * (todos os grupos vinculados ou filtrado por número do grupo do consórcio).
 */
export function renderizarLegendaAssembleiaConsorcio(params: {
  template: string;
  clienteNome: string;
  cota: string;
  grupo: string;
  cotaContemplada?: string;
}): string {
  const primeiroNome = String(params.clienteNome || '').trim().split(/\s+/)[0] || '';
  const nomeCompleto = String(params.clienteNome || '').trim();
  const cotaStr = String(params.cota || '').trim();
  const grupoStr = String(params.grupo || '').trim();
  const contempladaStr = String(params.cotaContemplada || '').trim();

  let txt = String(params.template || '');
  txt = primeiroNome
    ? txt.replace(/\{nome\}/gi, primeiroNome)
    : txt.replace(/\s*\{nome\}/gi, '');
  txt = nomeCompleto
    ? txt.replace(/\{nome_completo\}/gi, nomeCompleto)
    : txt.replace(/\s*\{nome_completo\}/gi, '');
  txt = txt
    .replace(/\{cota_contemplada\}|\{contemplada\}/gi, contempladaStr)
    .replace(/\{cota\}/gi, cotaStr)
    .replace(/\{grupo\}/gi, grupoStr);
  return txt.trim();
}

export async function enviarResultadoAssembleiaImagemConsorcio(params: {
  donoUserId: string;
  imagemDataUrl: string;
  legenda?: string;
  filtroGrupo?: string;
  cotaContemplada?: string;
  semLegenda?: boolean;
  /** Só para testes: sem esperar o ritmo anti-banimento. */
  semRitmo?: boolean;
}): Promise<{ enviados: number; erros: number; totalDestinos: number; motivo?: string; emSegundoPlano?: boolean }> {
  await ensureConsorcioTables();
  const imagem = String(params.imagemDataUrl || '').trim();
  if (!imagem) return { enviados: 0, erros: 0, totalDestinos: 0, motivo: 'Anexe a imagem do resultado da assembleia.' };

  const ownerId = ownerIdWhatsAppConsorcio(params.donoUserId);
  if (!(await whatsappConsorcioProntoParaEnviar(ownerId))) {
    return {
      enviados: 0,
      erros: 0,
      totalDestinos: 0,
      motivo: 'O WhatsApp do consórcio está desconectado. Abra "WhatsApp & Rotina" e leia o QR Code com o celular do consultor.',
    };
  }

  const painel = await carregarPainelConsorcio(params.donoUserId);
  const filtroRaw = String(params.filtroGrupo || '').trim();
  const filtroJid = filtroRaw.endsWith('@g.us') ? filtroRaw : '';
  const grupoFiltroNorm = normalizarCodigoCota(filtroRaw);
  const grupoFiltroTxt = normalizarTextoConsorcio(filtroRaw);
  const destinosMap = new Map<
    string,
    { nomeCliente: string; cotas: Set<string>; grupos: Set<string> }
  >();

  for (const cota of painel.cotas) {
    if (cota.status === 'cancelada' || cota.status === 'quitada') continue;
    const cli = painel.clientes.find((c) => c.id === cota.clienteId);
    const jid = String(cota.whatsappGrupoJid || cli?.whatsappGrupoJid || '').trim();
    if (filtroRaw) {
      const bateJid = Boolean(filtroJid && jid === filtroJid);
      const bateNumero = Boolean(grupoFiltroNorm && normalizarCodigoCota(cota.grupo) === grupoFiltroNorm);
      const nomeGrupo = normalizarTextoConsorcio(cota.whatsappGrupoNome || cli?.whatsappGrupoNome || '');
      const nomeCli = normalizarTextoConsorcio(cli?.nome || '');
      const bateNome = Boolean(grupoFiltroTxt && (nomeGrupo.includes(grupoFiltroTxt) || nomeCli.includes(grupoFiltroTxt)));
      if (!bateJid && !bateNumero && !bateNome) continue;
    }
    if (jid.endsWith('@g.us')) {
      const atual = destinosMap.get(jid) || {
        nomeCliente: cli?.nome || cota.whatsappGrupoNome || cli?.whatsappGrupoNome || '',
        cotas: new Set<string>(),
        grupos: new Set<string>(),
      };
      if (!atual.nomeCliente && cli?.nome) atual.nomeCliente = cli.nome;
      if (cota.cota) atual.cotas.add(cota.cota);
      if (cota.grupo) atual.grupos.add(cota.grupo);
      destinosMap.set(jid, atual);
    }
  }

  for (const cli of painel.clientes) {
    if (cli.status === 'inativo') continue;
    const jid = String(cli.whatsappGrupoJid || '').trim();
    if (!jid.endsWith('@g.us') || destinosMap.has(jid)) continue;
    if (filtroRaw) {
      const bateJid = Boolean(filtroJid && jid === filtroJid);
      const nomeGrupo = normalizarTextoConsorcio(cli.whatsappGrupoNome || '');
      const nomeCli = normalizarTextoConsorcio(cli.nome || '');
      const bateNome = Boolean(grupoFiltroTxt && (nomeGrupo.includes(grupoFiltroTxt) || nomeCli.includes(grupoFiltroTxt)));
      if (!bateJid && !bateNome) continue;
    }
    destinosMap.set(jid, {
      nomeCliente: cli.nome || cli.whatsappGrupoNome || '',
      cotas: new Set<string>(),
      grupos: new Set<string>(),
    });
  }

  const destinos = Array.from(destinosMap.entries());
  if (destinos.length === 0) {
    return {
      enviados: 0,
      erros: 0,
      totalDestinos: 0,
      motivo: grupoFiltroNorm
        ? `Nenhum grupo de WhatsApp vinculado encontrado para o grupo ${params.filtroGrupo}.`
        : 'Nenhum grupo de WhatsApp vinculado encontrado nos clientes.',
    };
  }

  const legendaTemplate = params.semLegenda
    ? ''
    : String(params.legenda || '').trim() ||
      `📊 *Resultado da Assembleia*\nConfira os números contemplados! Qualquer dúvida sobre estratégia de lance para a próxima assembleia, é só chamar por aqui.`;

  // Em segundo plano, no ritmo anti-banimento do número (o mesmo dos boletos). Antes saía um grupo a
  // cada 2,5 s: 443 grupos em 18 minutos, padrão de robô que o WhatsApp bloqueia.
  const { iniciarEnvioGruposConsorcio } = await import('./consorcio-comunicados');
  await iniciarEnvioGruposConsorcio({
    donoUserId: params.donoUserId,
    tipo: 'assembleia',
    textoResumo: legendaTemplate || 'Resultado da assembleia (só imagem)',
    destinos: destinos.map(([jid, info]) => ({
      jid,
      texto: legendaTemplate
        ? renderizarLegendaAssembleiaConsorcio({
            template: legendaTemplate,
            clienteNome: info.nomeCliente,
            cota: Array.from(info.cotas).join(', '),
            grupo: Array.from(info.grupos).join(', '),
            cotaContemplada: params.cotaContemplada,
          })
        : '',
    })),
    anexoDataUrl: imagem,
    anexoNome: 'resultado-assembleia.jpg',
    anexoTipo: 'image',
    semRitmo: params.semRitmo,
  });

  return { enviados: 0, erros: 0, totalDestinos: destinos.length, emSegundoPlano: true };
}

export async function deveResponderAudioConsorcio(donoUserId: string): Promise<boolean> {
  if (!donoUserId) return true;
  await ensureConsorcioTables();
  const rows = await db
    .$queryRawUnsafe<any[]>(
      `SELECT responder_audio_com_audio FROM consorcio_config WHERE dono_user_id = $1 LIMIT 1`,
      donoUserId
    )
    .catch(() => []);
  const r = Array.isArray(rows) ? rows[0] : null;
  return r ? r.responder_audio_com_audio !== false : true;
}

export async function lembrarBoletoManual(dono: string, id: string, jid: string, vencimento: string, valor: number) {
  const texto = textoLembreteManual(vencimento, valor);
  if (!texto || !id || !/^[0-9-]+@g\.us$/.test(jid) || !Number.isFinite(valor)) {
    return { ok: false, erro: 'Confira o vencimento e o grupo do boleto.' };
  }
  const owner = ownerIdWhatsAppConsorcio(dono);
  if (!(await whatsappConsorcioProntoParaEnviar(owner))) {
    return { ok: false, erro: 'Conecte o WhatsApp de Consórcios antes de enviar.' };
  }
  const registro = crypto.randomUUID();
  const chave = id + ':' + agoraBrasiliaPartes().hojeIso;
  // A reserva e a validação do destino são atômicas, inclusive entre abas.
  const reservado = await db.$executeRawUnsafe(
    `INSERT INTO consorcio_notificacoes_log (id, dono_user_id, tipo, chave, destino, detalhes)
     SELECT $1, b.dono_user_id, 'lembrete_manual', $2, b.destino_jid, b.id
     FROM consorcio_boletos b
     JOIN consorcio_clientes c ON c.id=b.cliente_id AND c.dono_user_id=b.dono_user_id
     LEFT JOIN consorcio_cotas t ON t.id=b.cota_id AND t.cliente_id=c.id AND t.dono_user_id=b.dono_user_id
     WHERE b.id=$3 AND b.dono_user_id=$4 AND b.pago_em IS NULL AND b.status_envio='enviado'
       AND c.status <> 'inativo' AND (COALESCE(b.cota_id,'')='' OR t.id IS NOT NULL)
       AND b.destino_jid=$5 AND b.destino_jid=COALESCE(NULLIF(t.whatsapp_grupo_jid,''),c.whatsapp_grupo_jid)
       AND b.vencimento=$6 AND b.valor=$7
     ON CONFLICT (dono_user_id, tipo, chave) DO NOTHING`,
    registro, chave, id, dono, jid, vencimento, valor
  );
  if (!reservado) return { ok: false, erro: 'Já houve um lembrete hoje ou o boleto e o grupo precisam ser conferidos. Atualize o painel.' };
  const envio = await sendBaileysLiveMessage(jid, texto, {
    liberadoConsorcio: true,
    remetente: { nome: 'Você', sentBy: 'consultor' },
  }, owner);
  if (envio.sent || envio.queued) return { ok: true, fila: Boolean(envio.queued) };
  await db.$executeRawUnsafe('DELETE FROM consorcio_notificacoes_log WHERE id=$1 AND dono_user_id=$2', registro, dono);
  return { ok: false, erro: 'Não foi possível enviar. Verifique a conexão do WhatsApp.' };
}
