// ============================================================
// MOTOR DE CONVERSA INTELIGENTE & APRENDIZADO CONTÍNUO — PRIVILEGE LÉO
// ============================================================
// Garante que, para clientes do Privilege Léo (PF & MEI), quando uma mensagem
// não corresponder a um comando fixo nem a um lançamento direto:
//   1. A IA (sempre Groq) NUNCA joga para a equipe humana à toa;
//   2. Responde tentando entender e ajudar com base no bolso real do cliente;
//   3. Aprende continuamente gravando a nova intenção/lição em
//      `financas_pessoais_aprendizados` e reutilizando os aprendizados futuros.

import crypto from 'crypto';
import db from './prisma';
import { garantirColunaModulo, SO_ASSINATURA_LEO } from './assinatura-modulo';
import { generateText } from './ai-provider';
import { carregarContextoBolsoReal } from './financas-pessoais-concierge';
import { temVozDoLeoConfigurada } from './financas-pessoais-premium-plus';

let tabelaAprendizadoGarantida = false;

export async function ensureAprendizadoPfTable() {
  if (tabelaAprendizadoGarantida) return;
  await db.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS financas_pessoais_aprendizados (
      id TEXT PRIMARY KEY,
      owner_key TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      mensagem_cliente TEXT NOT NULL,
      resposta_ia TEXT NOT NULL,
      intencao_detectada TEXT NOT NULL DEFAULT 'conversa_geral',
      licao_aprendida TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )
  `);
  await db.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS idx_fp_aprendizados_owner_dt ON financas_pessoais_aprendizados(owner_key, created_at DESC)`
  );
  tabelaAprendizadoGarantida = true;
}

/** Retorna true apenas se o cliente pediu explicitamente falar com uma pessoa/atendente humano. */
export function clientePediuHumanoExplicitamente(texto: string): boolean {
  const lower = texto.trim().toLowerCase();
  return /\b(falar\s+com\s+(um\s+)?(humano|atendente|pessoa|algu[eé]m|consultor|marcos|equipe)|chama\s+(um\s+)?(atendente|humano|algu[eé]m)|quero\s+atendimento\s+humano|suporte\s+humano)\b/i.test(
    lower
  );
}

/**
 * O pedido provavelmente vai exigir pesquisa na internet (demora alguns segundos)?
 * Usado só para mandar um "pesquisando…" antes; errar aqui não muda a resposta.
 */
/**
 * A resposta da IA diz que algo foi feito (lançado, apagado, cancelado, agendado)? A IA não faz nada
 * disso: só os comandos do Léo fazem. Caso real do Emanuel: "✅ Lançamento cancelado!" sem apagar.
 */
export function iaAnunciaAcaoQueNaoFez(texto: string): boolean {
  const t = String(texto || '');
  const feito = '(cancelad|removid|exclu[ií]d|apagad|deletad|estornad|registrad|anotad|lan[cç]ad|salv[ao]|agendad|atualizad|ativad|desativad|alterad|corrigid)';
  const coisa = '(lan[cç]amento|registro|gasto|despesa|receita|valor|conta|lembrete|compromisso|agendamento|alerta|fatura|boleto|meta|limite|pedido|assinatura|cadastro|categoria|vencimento)';
  return (
    // "✅ *Alerta de preço cancelado!*", "Fatura registrada no seu histórico", "Gasto cancelado"
    new RegExp(`(^|\\n|✅|🧾|\\*)\\s*\\*?\\s*${coisa}(\\s+d[eoa]s?\\s+[a-zà-ÿ]+)?\\s+${feito}`, 'i').test(t) ||
    // "O registro foi removido", "o lançamento já está cancelado"
    new RegExp(`${coisa}[^.\\n]{0,60}\\b(foi|foram|est[aá]|ficou|ficaram|j[aá])\\s+(\\w+\\s+)?${feito}`, 'i').test(t) ||
    // "cancelei", "apaguei", "registrei", "salvei", "agendei"
    /\b(j[aá]\s+)?(cancelei|removi|exclu[ií]|apaguei|estornei|registrei|anotei|lancei|salvei|agendei|atualizei|ativei|desativei|corrigi)\b/i.test(t)
  );
}

export const RESPOSTA_SEM_ACAO = [
  `Por aqui eu ainda não fiz nenhuma alteração. Para eu mexer nos seus lançamentos, use um destes comandos:`,
  `• _"apaga o último gasto"_ (apaga o lançamento mais recente)`,
  `• _"corrige o último, o valor é 45"_`,
  `• Ou ajuste qualquer lançamento no painel, aba *Lançamentos*.`,
].join('\n');

export function pedidoPareceBuscaNaWeb(texto: string): boolean {
  const t = String(texto || '').toLowerCase();
  if (t.length < 12) return false;
  return /\b(ach[ae]|busc[ae]|procur[ae]|pesquis[ae]|encontr[ae]|indica|indique|recomend[ae]|passage(m|ns)|voo|voos|hotel|hot[eé]is|pousada|restaurante|clima|previs[aã]o\s+do\s+tempo|cota[cç][aã]o|d[oó]lar|euro|pre[cç]o|quanto\s+custa|onde\s+(fica|tem|compro|comprar)|hor[aá]rio\s+d[eo]|telefone\s+d[eo]|not[ií]cia)/i.test(
    t
  );
}

/** DDD de um telefone brasileiro ("5546999998888", "46999998888") ou '' se não der para saber. */
export function extrairDddTelefone(telefone: string): string {
  let d = String(telefone || '').replace(/\D/g, '');
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d.slice(0, 2) : '';
}

/**
 * Os dados do Léo são separados pelos 8 últimos dígitos do telefone (owner_key = phone:XXXXXXXX).
 * Dois números de DDDs diferentes podem ter o mesmo final: este teste impede que um desconhecido
 * com o mesmo final veja ou altere as finanças de um assinante. Retorna false quando existe
 * assinatura com esse final e DDD diferente do número que está falando.
 */
export async function telefoneConfereComAssinaturaPf(cleanPhone: string): Promise<boolean> {
  const sufixo = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  const ddd = extrairDddTelefone(cleanPhone);
  if (sufixo.length !== 8 || !ddd) return false;
  try {
    const rows = await db.$queryRawUnsafe<Array<{ phone: string | null }>>(
      `SELECT phone FROM financas_pessoais_assinaturas
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1`,
      sufixo
    );
    // A chave de oito dígitos não distingue dois assinantes com DDDs diferentes.
    return rows.every((r) => extrairDddTelefone(String(r.phone || '')) === ddd);
  } catch {
    return false;
  }
}

/**
 * O número pode usar as finanças pessoais do Léo? Só assinante (ou cônjuge cadastrado na assinatura) e
 * quem aceitou compartilhar com um assinante (casal). Contato do escritório — cliente que recebe NFS-e,
 * fornecedor, lead — NÃO entra: antes "Boa tard3" de quem recebeu uma nota virou gasto de R$ 3 (04/12/2026).
 * Erro no banco = não entra (o contato cai no atendimento normal do escritório).
 */
export async function numeroTemAcessoFinancasPf(cleanPhone: string): Promise<boolean> {
  const sufixo = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (sufixo.length !== 8) return false;
  await garantirColunaModulo();
  try {
    const rows = await db.$queryRawUnsafe<Array<{ id: string }>>(
      `SELECT id FROM financas_pessoais_assinaturas
       WHERE (RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
          OR RIGHT(REGEXP_REPLACE(COALESCE(conjuge_phone, ''), '[^0-9]', '', 'g'), 8) = $1)
         AND ${SO_ASSINATURA_LEO}
       LIMIT 1`,
      sufixo
    );
    if (rows[0]) return true;
  } catch {
    // coluna conjuge_phone ausente em ambiente antigo: tenta só pelo telefone
    const rows = await db
      .$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM financas_pessoais_assinaturas WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1 AND ${SO_ASSINATURA_LEO} LIMIT 1`,
        sufixo
      )
      .catch(() => []);
    if (rows[0]) return true;
  }
  const { telefoneDoParceiro } = await import('./leo-compartilhamento');
  return Boolean(await telefoneDoParceiro(cleanPhone).catch(() => null));
}

/**
 * Todos os usuários do painel com o mesmo final de 8 dígitos E mesmo DDD (quando os dois
 * números têm DDD). Útil quando a mesma pessoa tem usuário consultor/admin e usuário cliente.
 */
export async function buscarTodosUsuariosPorTelefonePf(cleanPhone: string): Promise<Array<{ id: string }>> {
  const sufixo = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (sufixo.length !== 8) return [];
  const ddd = extrairDddTelefone(cleanPhone);
  try {
    const rows = await db.$queryRawUnsafe<Array<{ id: string; phone: string | null }>>(
      `SELECT id, phone FROM "User"
       WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g'), 8) = $1
       LIMIT 10`,
      sufixo
    );
    return rows
      .filter((r) => {
        const dddUser = extrairDddTelefone(String(r.phone || ''));
        return !ddd || !dddUser || dddUser === ddd;
      })
      .map((r) => ({ id: String(r.id) }));
  } catch {
    return [];
  }
}

/**
 * Usuário do painel dono deste WhatsApp: mesmos 8 últimos dígitos E mesmo DDD (quando os dois
 * números têm DDD). Sem a conferência do DDD, alguém de outra região com o mesmo final veria as
 * finanças do usuário. Retorna no máximo 1 linha, no formato das consultas antigas.
 */
export async function buscarUsuariosPorTelefonePf(cleanPhone: string): Promise<Array<{ id: string }>> {
  const todos = await buscarTodosUsuariosPorTelefonePf(cleanPhone);
  return todos[0] ? [todos[0]] : [];
}

/** Verifica se o telefone pertence a um cliente/assinante ativo ou em trial do Privilege Léo (PF). */
export async function ehClientePrivilegeLeo(cleanPhone: string): Promise<boolean> {
  const sufixo = String(cleanPhone || '').replace(/\D/g, '').slice(-8);
  if (sufixo.length !== 8) return false;
  if (!(await telefoneConfereComAssinaturaPf(cleanPhone))) return false;
  // Só assinatura do Léo (ou parceiro com compartilhamento). Antes bastava ter um lançamento gravado,
  // e um contato com gastos anotados por engano passava a receber respostas de "seu saldo" (04/12/2026).
  return numeroTemAcessoFinancasPf(cleanPhone);
}

/**
 * Últimas mensagens da conversa (curtas) para dar contexto à IA sem estourar o limite de tokens.
 * Ignora a própria mensagem atual, que já foi gravada antes de chegar aqui.
 */
async function carregarHistoricoCurto(chatId: string | undefined, mensagemAtual: string): Promise<string> {
  if (!chatId) return '';
  try {
    const rows = await db.$queryRawUnsafe<Array<{ from_me: boolean; text: string | null }>>(
      `SELECT from_me, text FROM whatsapp_messages
       WHERE chat_id = $1 AND COALESCE(text, '') <> ''
       ORDER BY "timestamp" DESC LIMIT 9`,
      chatId
    );
    const ordenadas = rows.reverse();
    const ultima = ordenadas[ordenadas.length - 1];
    if (ultima && !ultima.from_me && String(ultima.text || '').trim() === mensagemAtual.trim()) {
      ordenadas.pop();
    }
    return ordenadas
      .slice(-8)
      .map((r) => {
        const t = String(r.text || '').replace(/\s+/g, ' ').trim();
        return `${r.from_me ? 'Léo' : 'Cliente'}: ${t.length > 350 ? `${t.slice(0, 350)}…` : t}`;
      })
      .join('\n');
  } catch {
    return '';
  }
}

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

export function extrairAprendizadoDaResposta(raw: string): {
  respostaLimpa: string;
  intencao: string;
  licao: string;
} {
  const m = raw.match(/<<<APRENDIZADO>>>([\s\S]*?)<<<FIM>>>/);
  const respostaLimpa = raw
    .replace(/<<<APRENDIZADO>>>[\s\S]*?<<<FIM>>>/g, '')
    // Bloco cortado no meio (sem <<<FIM>>>) também não pode chegar ao cliente
    .replace(/<<<APRENDIZADO>>>[\s\S]*$/, '')
    .trim();
  let intencao = 'conversa_geral';
  let licao = '';
  if (m?.[1]) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (typeof parsed.intencao === 'string' && parsed.intencao.trim()) {
        intencao = parsed.intencao.trim().slice(0, 60);
      }
      if (typeof parsed.licao === 'string' && parsed.licao.trim()) {
        licao = parsed.licao.trim().slice(0, 240);
      }
    } catch {
      /* mantém padrão */
    }
  }
  return { respostaLimpa, intencao, licao };
}

/**
 * Responde qualquer mensagem aberta de um cliente do Privilege Léo usando Groq,
 * tentando sempre entender, ajudar e registrar um aprendizado contínuo no banco.
 */
export async function responderComAprendizadoContinuoPf(params: {
  ownerKey: string;
  ownerKeys: string[];
  cleanPhone: string;
  mensagem: string;
  /** Conversa do WhatsApp, para o Léo entender respostas curtas ("sim", "hoje à tarde") no contexto. */
  chatId?: string;
}): Promise<string> {
  await ensureAprendizadoPfTable();

  const [bolso, aprendizadosRecentes, historico, perfil, estilos] = await Promise.all([
    carregarContextoBolsoReal(params.ownerKeys),
    db
      .$queryRawUnsafe<Array<{ intencao_detectada: string; licao_aprendida: string }>>(
        `SELECT intencao_detectada, licao_aprendida
         FROM financas_pessoais_aprendizados
         WHERE owner_key = $1 AND licao_aprendida <> ''
         ORDER BY created_at DESC LIMIT 8`,
        params.ownerKey
      )
      .catch(() => []),
    carregarHistoricoCurto(params.chatId, params.mensagem),
    import('./leo-premium-dia').then((m) => m.obterPerfilLeo(params.cleanPhone)).catch(() => null),
    params.chatId ? db.$queryRawUnsafe<Array<{estilo:string}>>(
      'SELECT estilo FROM financas_pessoais_dialogo WHERE owner_key=$1 AND chat_id=$2',
      params.ownerKey,params.chatId).catch(()=>[]) : [],
  ]);

  const memoriaAprendizados =
    aprendizadosRecentes.length > 0
      ? aprendizadosRecentes
          .map((a) => `- [${a.intencao_detectada}] ${a.licao_aprendida}`)
          .join('\n')
      : 'Nenhum aprendizado anterior ainda.';

  const agoraBrasilia = new Date().toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const system = [
    'Você é o Léo, assistente pessoal (financeiro, fiscal e concierge) do Privilege Léo no WhatsApp.',
    'Responda como um assessor atencioso, com palavras simples. Retome o contexto sem repetir a pergunta. Evite slogans, elogios automáticos e menus longos. Faça uma pergunta por vez.',
    'Em dificuldades financeiras, acolha sem julgamento e comece pelas despesas essenciais. Não invente saldo nem prometa resultados.',
    'Nunca afirme que gravou, corrigiu, agendou ou encaminhou uma operação sem confirmação do sistema. Se a pessoa continuar com dificuldade, ofereça “quero falar com um atendente”.',
    estilos[0]?.estilo==='curto' ? 'O cliente prefere respostas diretas. Comece pelo resultado e use até três linhas quando possível.' :
      estilos[0]?.estilo==='detalhado' ? 'O cliente quer detalhes. Explique as contas, hipóteses e próximos passos em blocos curtos.' :
      'Adapte o vocabulário ao cliente, sem pressupor idade, profissão ou conhecimento financeiro.',
    `Agora é ${agoraBrasilia} (horário de Brasília).`,
    perfil?.cidade
      ? `Cidade do cliente: ${perfil.cidade} (use para clima, passagens, preços e indicações, salvo se ele citar outra).`
      : 'Cidade do cliente: ainda não informada.',
    '',
    'VOCÊ É UM AUXILIAR QUE FAZ, NÃO UM GUIA QUE ENSINA O CAMINHO:',
    '- Quando o cliente pedir ajuda com algo (passagens, hotel, preço, clima, restaurante, indicação de lugar ou serviço, horário, telefone, cotação, notícia, dúvida), PESQUISE NA INTERNET com a ferramenta de busca e entregue o RESULTADO pronto: opções concretas com nome, horário, preço/valor, endereço ou telefone e a fonte.',
    '- NUNCA responda "vou buscar", "vou verificar" ou "um momento" sem já trazer o resultado na mesma mensagem.',
    '- NUNCA mande o cliente pesquisar sozinho nem responda só com links. Link é complemento (ex.: onde comprar a opção que você achou), nunca a resposta.',
    '- NUNCA invente dados de tempo real (clima, preços, voos, horários, cotações). Se a busca não encontrou, diga isso com sinceridade e traga o que conseguiu.',
    perfil?.cidade
      ? '- A cidade do cliente já está salva: NUNCA peça a cidade de novo.'
      : '- Quando a pergunta depender de localização (clima, passagens, restaurante, lugar ou serviço local) e faltar a cidade, use Francisco Beltrão-PR (ou o contexto da conversa). Peça a cidade NO MÁXIMO UMA VEZ: se já pediu antes nesta conversa (veja o histórico), não peça de novo. Nunca peça cidade em cancelamentos ou assuntos financeiros sem busca local.',
    '- Você NÃO executa ações: não lança, não apaga, não cancela, não altera nem agenda nada. Nunca diga que algo foi anotado, cancelado, removido, apagado ou agendado. Se o cliente pedir isso, explique o comando: para apagar o último lançamento, "apaga o último gasto"; para corrigir, "corrige o último, o valor é 45"; para agendar, "amanhã às 15h reunião com Fulano".',
    '- Não prometa o que você não executa: você NÃO emite nota fiscal, NÃO compra passagem e NÃO paga boleto. Nesses casos, traga as opções pesquisadas e diga como o cliente conclui.',
    '- Pedido de emitir nota fiscal: responda apenas que a emissão de NFS-e pelo WhatsApp é liberada para empresas/MEI cadastrados no emissor da Privilege e que, se ele quiser ativar para a empresa dele, basta pedir para falar com a equipe. Não descreva nenhum outro processo.',
    '- Se a mensagem for só um arquivo ("📄 ..." ou "📷 ...") sem pedido, pergunte em 1 linha se ele quer: guardar na *Pasta IRPF*, *lançar como gasto* ou guardar no *cofre de documentos*.',
    '- Quando fizer sentido, cruze com o bolso real do cliente (abaixo): diga se cabe na sobra do mês.',
    '- Preços em moeda estrangeira: informe também em reais, dizendo a cotação usada e de onde veio.',
    '',
    'PRIVACIDADE (OBRIGATÓRIO):',
    '- Nas pesquisas na internet use só termos genéricos (cidade, produto, data). NUNCA coloque nome, telefone, CPF/CNPJ, e-mail, valores ou qualquer dado pessoal do cliente no texto da busca.',
    '- Você só conhece os dados DESTE cliente. Nunca cite, compare ou invente dados de outros clientes.',
    '',
    'ÁUDIO:',
    temVozDoLeoConfigurada()
      ? '- Quando o cliente manda áudio, sua resposta curta já sai automaticamente em áudio, na sua voz. Se ele pedir para ouvir sua voz, responda com uma frase curta e simpática (ela vai em áudio). Nunca diga que não consegue mandar áudio.'
      : '- A resposta em áudio (a voz do Léo) ainda está sendo ativada. Se o cliente pedir áudio, diga com sinceridade que por enquanto você responde por texto e que a sua voz chega em breve. Nunca diga que o WhatsApp não permite áudio e nunca ofereça outro canal.',
    '',
    'REGRAS:',
    '- NUNCA diga "vou chamar alguém da equipe" a menos que o cliente peça explicitamente para falar com um humano.',
    '- Use o histórico da conversa para entender respostas curtas ("sim", "o primeiro", "hoje à tarde").',
    '- Formato WhatsApp: curto e escaneável, *negrito* com um asterisco, listas com •, emojis com moderação. Sem tabelas, sem ###, sem **.',
    '- Se a mensagem for ambígua, ajude no que der e faça 1 pergunta curta.',
    '',
    'Ao final da resposta, inclua este bloco (ele é removido antes de enviar ao cliente):',
    '<<<APRENDIZADO>>>{"intencao":"nome_curto_da_intencao","licao":"O que aprendi sobre este cliente ou pedido para atender melhor nas proximas vezes"}<<<FIM>>>',
  ].join('\n');

  const prompt = [
    historico ? `CONVERSA RECENTE (mais antiga primeiro):\n${historico}\n` : '',
    `MENSAGEM DO CLIENTE: "${params.mensagem}"`,
    ``,
    `CONTEXTO FINANCEIRO REAL DO CLIENTE (${bolso.mesAtual}):`,
    `- Entrou no mês: ${fmtBRL(bolso.entrouMes)} | Já pago: ${fmtBRL(bolso.saiuPagoMes)}`,
    `- Contas a pagar neste mês: ${fmtBRL(bolso.aPagarMes)} | Próximo mês: ${fmtBRL(bolso.aPagarProximoMes)}`,
    `- Sobra livre estimada: ${fmtBRL(bolso.sobraEstimadaMes)}`,
    ``,
    `APRENDIZADOS ANTERIORES COM ESTE CLIENTE:`,
    memoriaAprendizados,
  ].join('\n');

  const res = await generateText({
    preferred: 'groq',
    system,
    prompt,
    maxTokens: 900,
    temperature: 0.4,
    timeoutMs: 40000,
    ollamaTimeoutMs: 15000,
    webSearch: true,
  });

  const bruto = (res.text || '').trim();
  const { respostaLimpa, intencao, licao } = extrairAprendizadoDaResposta(bruto);

  if (!respostaLimpa) {
    console.warn(`[Léo PF] IA sem resposta para ${params.ownerKey}: ${res.error || 'sem detalhe'}`);
  }

  // Sem IA: avisa com sinceridade em vez de fingir que não entendeu o pedido.
  // A IA nunca executa ações: se ela "anunciar" que apagou/cancelou/anotou algo, a resposta é trocada.
  const respostaFinal =
    (respostaLimpa && iaAnunciaAcaoQueNaoFez(respostaLimpa) ? RESPOSTA_SEM_ACAO : respostaLimpa) ||
    [
      `⚠️ Tive uma instabilidade aqui e não consegui concluir isso agora.`,
      `Pode me mandar de novo em 1 minutinho? Já vou direto ao ponto.`,
      ``,
      `_Gastos, contas e resumos continuam funcionando normalmente: ex. "Gastei 50 no mercado" ou "Meu resumo do mês"._`,
    ].join('\n');

  await db
    .$executeRawUnsafe(
      `INSERT INTO financas_pessoais_aprendizados
        (id, owner_key, phone, mensagem_cliente, resposta_ia, intencao_detectada, licao_aprendida, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())`,
      crypto.randomUUID(),
      params.ownerKey,
      params.cleanPhone,
      params.mensagem.slice(0, 500),
      respostaFinal.slice(0, 1500),
      intencao,
      licao || `Cliente perguntou: "${params.mensagem.slice(0, 120)}"`
    )
    .catch(() => {});

  return respostaFinal;
}
