const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');

const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  // Attach io to global so App Router API routes can access it
  global.io = io;

  io.on('connection', (socket) => {
    console.log('🔌 Cliente WebSocket conectado:', socket.id);

    // Permitir propagação rápida direta caso o cliente emita
    socket.on('lancamento_criado', (data) => {
      socket.broadcast.emit('lancamento_criado', data);
    });

    socket.on('lancamento_atualizado', (data) => {
      socket.broadcast.emit('lancamento_atualizado', data);
    });

    socket.on('lancamento_excluido', (id) => {
      socket.broadcast.emit('lancamento_excluido', id);
    });

    socket.on('colecao_atualizada', (data) => {
      socket.broadcast.emit('colecao_atualizada', data);
    });

    socket.on('disconnect', () => {
      console.log('🔌 Cliente WebSocket desconectado:', socket.id);
    });
  });

  const port = process.env.PORT || 3000;
  httpServer.listen(port, () => {
    console.log(`> Ready on http://localhost:${port}`);
    agendarRelatorioFiscalDiario(port);
    agendarMonitorNfeDestinadas(port);
    agendarWhatsAppDaemon(port);
    agendarFilaEmails(port);
    agendarRotinasLeo(port);
    agendarWhatsPessoalAutomacao(port);
    agendarAvisosVencimentoConsorcio(port);
  });
});

// Rotinas do Privilege Léo no servidor contínuo (Railway): bom dia completo às 7h (clima, notícias,
// compromissos, contas, insights e áudio), alertas de preço às 10h e 18h e alerta de qualidade da IA.
// Na Vercel isso estouraria o tempo-limite da função (pesquisa na web + áudio por cliente).
// Só roda no Railway (ou com LEO_ROTINAS_ATIVAS=1): localmente o banco é o de produção e dispararia
// mensagens reais. LEO_ROTINAS_DESATIVADAS=1 desliga. LEO_BOM_DIA_HORA muda a hora (padrão 7, Brasília).
function agendarRotinasLeo(port) {
  const ativo = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID || process.env.LEO_ROTINAS_ATIVAS === '1');
  if (!ativo || process.env.LEO_ROTINAS_DESATIVADAS === '1') return;
  const segredo = process.env.CRON_SECRET || '';
  const horaBomDia = Number(process.env.LEO_BOM_DIA_HORA ?? 7);
  const feitos = new Set();

  const chamar = (modo) =>
    fetch(`http://127.0.0.1:${port}/api/cron/financas-pessoais-lembrete?modo=${modo}`, {
      headers: segredo ? { Authorization: `Bearer ${segredo}` } : {},
    })
      .then((r) => r.json())
      .then((d) => console.log(`[leo-rotinas] ${modo}:`, JSON.stringify(d).slice(0, 300)))
      .catch((err) => console.error(`[leo-rotinas] Falha em ${modo}:`, err.message));

  setInterval(() => {
    const agora = new Date(Date.now() - 3 * 3600 * 1000); // Brasília
    const dia = agora.toISOString().slice(0, 10);
    const hora = agora.getUTCHours();
    const minuto = agora.getUTCMinutes();
    const umaVez = (chave, fn) => {
      if (feitos.has(chave)) return;
      feitos.add(chave);
      fn();
    };
    if (hora === horaBomDia) umaVez(`matinal|${dia}`, () => chamar('matinal'));
    if (hora === 10 || hora === 18) umaVez(`alertas|${dia}|${hora}`, () => chamar('alertas'));
    // Avisos automáticos às empresas (só envia se estiverem ligados no sistema)
    if (hora === 9) umaVez(`avisos|${dia}`, () => chamar('avisos'));
    if (hora >= 8 && hora <= 22 && (minuto === 0 || minuto === 30)) umaVez(`qualidade|${dia}|${hora}|${minuto}`, () => chamar('qualidade'));
    // Lembretes da agenda: a cada 5 min (avisa em 30, 15, 10 e 5 min antes do compromisso)
    if (minuto % 5 === 0) umaVez(`lembretes|${dia}|${hora}|${minuto}`, () => chamar('lembretes'));
    if (feitos.size > 500) feitos.clear();
  }, 60 * 1000);
}

// Consórcios (horário de Brasília), só no Railway (ou com CONSORCIO_AVISOS_ATIVOS=1: localmente o banco é o de produção):
// - 8h: resumo da manhã do assessor, aviso de assembleia (se ligados) e resultado dos lances de ontem
// - 9h: lembrete do boleto na véspera e no dia · 17h: último lembrete do dia
// - a cada 5s: fila de disparo de boletos em lote (o ritmo anti-banimento fica no próprio disparo)
function agendarAvisosVencimentoConsorcio(port) {
  const ativo = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID || process.env.CONSORCIO_AVISOS_ATIVOS === '1');
  if (!ativo || process.env.CONSORCIO_AVISOS_DESATIVADOS === '1') return;
  const segredo = process.env.CRON_SECRET || '';
  const headers = segredo ? { Authorization: `Bearer ${segredo}` } : {};
  const feitos = new Set();
  const chamar = (query, rotulo) =>
    fetch(`http://127.0.0.1:${port}/api/cron/consorcio-rotina${query}`, { headers })
      .then((r) => r.json())
      .then((d) => console.log(`[consorcio] ${rotulo}:`, JSON.stringify(d).slice(0, 300)))
      .catch((err) => console.error(`[consorcio] Falha em ${rotulo}:`, err.message));
  setInterval(() => {
    const agora = new Date(Date.now() - 3 * 3600 * 1000); // Brasília
    const dia = agora.toISOString().slice(0, 10);
    const hora = agora.getUTCHours();
    const tarefa = hora === 8 ? ['', 'rotina'] : hora === 9 ? ['?modo=vencimento&etapa=manha', 'vencimento-manha'] : hora === 17 ? ['?modo=vencimento&etapa=dia_17h', 'vencimento-17h'] : null;
    if (!tarefa || feitos.has(`${dia}|${tarefa[1]}`)) return;
    if (feitos.size > 60) feitos.clear();
    feitos.add(`${dia}|${tarefa[1]}`);
    chamar(tarefa[0], tarefa[1]);
  }, 60 * 1000);

  let filaRodando = false;
  setInterval(() => {
    if (filaRodando) return;
    filaRodando = true;
    fetch(`http://127.0.0.1:${port}/api/cron/consorcio-rotina?modo=fila`, { headers })
      .then((r) => r.json())
      .then((d) => {
        if (d?.enviados > 0 || d?.erros > 0) console.log('[consorcio] fila de boletos:', JSON.stringify(d));
      })
      .catch(() => {})
      .finally(() => {
        filaRodando = false;
      });
  }, 5 * 1000);
}

// Mantém todas as sessões de WhatsApp (Baileys), follow-ups e campanhas em lote rodando
// automaticamente 24h em 2º plano mesmo quando nenhum usuário está com o navegador aberto.
function agendarWhatsAppDaemon(port) {
  if (process.env.WHATSAPP_DAEMON_DESATIVADO === '1') return;

  const disparar = () => {
    fetch(`http://127.0.0.1:${port}/api/whatsapp/daemon`, { method: 'POST' })
      .then(r => r.json())
      .then(d => {
        if (d.startedOwners && d.startedOwners.length > 0 && !global.__waDaemonLoggedBoot) {
          global.__waDaemonLoggedBoot = true;
          console.log('[whatsapp-daemon] Sessões WhatsApp iniciadas em 2º plano:', d.startedOwners.join(', '));
        }
      })
      .catch(() => {});
  };

  setTimeout(() => {
    disparar();
    setInterval(disparar, 30 * 1000);
  }, 4 * 1000);
}

// Mantém a fila de lotes de E-mail Marketing / Newsletter rodando 24h no servidor,
// mesmo com o navegador fechado. Verifica a cada 2 minutos se há lote pronto para disparo.
function agendarFilaEmails(port) {
  if (process.env.EMAIL_QUEUE_DESATIVADO === '1') return;

  const disparar = () => {
    fetch(`http://127.0.0.1:${port}/api/email-servicos/queue/cron`)
      .then(r => r.json())
      .then(d => {
        if (d?.resultado?.enviados > 0) {
          console.log('[email-queue]', d.mensagem);
        }
      })
      .catch(() => {});
  };

  setTimeout(() => {
    disparar();
    setInterval(disparar, 2 * 60 * 1000);
  }, 12 * 1000);
}

// Envio diário das NFS-e (emitidas e tomadas) ao setor fiscal. O servidor roda
// continuamente (não é serverless), então o agendamento fica aqui mesmo.
// NFSE_RELATORIO_HORA: hora de Brasília (padrão 7). NFSE_RELATORIO_DESATIVADO=1 desliga.
function agendarRelatorioFiscalDiario(port) {
  if (process.env.NFSE_RELATORIO_DESATIVADO === '1') return;
  const segredo = process.env.CRON_SECRET || '835327beee70cd2d562f0621ace5090349fc8a37041db9c1';
  const hora = Number(process.env.NFSE_RELATORIO_HORA ?? 7);
  let ultimoDiaEnviado = '';
  setInterval(() => {
    const agoraBrasilia = new Date(Date.now() - 3 * 3600 * 1000);
    const dia = agoraBrasilia.toISOString().slice(0, 10);
    if (agoraBrasilia.getUTCHours() !== hora || ultimoDiaEnviado === dia) return;
    ultimoDiaEnviado = dia;
    fetch(`http://127.0.0.1:${port}/api/nfse/relatorio-diario`, { headers: { Authorization: `Bearer ${segredo}` } })
      .then(r => r.json())
      .then(d => console.log('[relatorio-fiscal]', d.mensagem || d.error))
      .catch(err => console.error('[relatorio-fiscal] Falha ao disparar:', err.message));
  }, 60 * 1000);
}

// Monitor contínuo de NF-e, CT-e e NFS-e destinadas às empresas com certificado A1 ativo.
// Consulta a SEFAZ respeitando a janela anti-bloqueio de 60-65 min e o ADN Nacional.
// NFE_MONITOR_DESATIVADO=1 desliga o agendador local.
function agendarMonitorNfeDestinadas(port) {
  if (process.env.NFE_MONITOR_DESATIVADO === '1') return;
  const segredo = process.env.CRON_SECRET || '835327beee70cd2d562f0621ace5090349fc8a37041db9c1';

  // Executa uma primeira rodada 15 segundos após o boot e a cada 10 minutos em seguida.
  setTimeout(() => {
    disparar();
    setInterval(disparar, 10 * 60 * 1000);
  }, 15 * 1000);

  function disparar() {
    fetch(`http://127.0.0.1:${port}/api/nfe/monitor/executar`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${segredo}` }
    })
      .then(r => r.json())
      .then(d => {
        if (d.iniciado) console.log('[nfe-monitor]', d.mensagem);
      })
      .catch(err => console.error('[nfe-monitor] Falha ao acionar rodada:', err.message));
  }
}

// Automação diária do WhatsApp Pessoal (pesquisa B2B, disparos anti-ban, follow-ups D+2/D+5/D+10 e briefing diário).
// Roda a cada 10 minutos no Railway (ou localmente se WHATS_PESSOAL_CRON_ATIVO=1).
function agendarWhatsPessoalAutomacao(port) {
  const ativo = Boolean(
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_SERVICE_ID ||
    process.env.WHATS_PESSOAL_CRON_ATIVO === '1'
  );
  if (!ativo || process.env.WHATS_PESSOAL_CRON_DESATIVADO === '1') return;
  const segredo = process.env.CRON_SECRET || '';

  const disparar = () => {
    fetch(`http://127.0.0.1:${port}/api/cron/whats-pessoal`, {
      method: 'POST',
      headers: segredo ? { Authorization: `Bearer ${segredo}` } : {},
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.processados > 0) {
          console.log('[whats-pessoal-cron] Ciclo executado:', d.processados, 'conta(s)');
        }
      })
      .catch((err) => console.error('[whats-pessoal-cron] Falha:', err.message));
  };

  setTimeout(() => {
    disparar();
    setInterval(disparar, 10 * 60 * 1000);
  }, 25 * 1000);
}
