import { describe, expect, it, vi } from 'vitest';
import {
  contemPalavraDeCasal,
  ehEcoDeEnvioDaIa,
  removerPalavrasDeCasal,
  mensagemSemNecessidadeDeResposta,
  pareceMensagemDeRobo,
  perguntaSeEhIa,
  registrarEnvioDaIa,
  validarRascunhoParaEnvioAutomatico,
} from './whats-pessoal-guardas';
import { limparPerfilDePalavrasDeCasal, montarBlocoPromptEstiloPessoal } from './whats-pessoal-perfil';

// Casos tirados de conversas reais do WhatsApp pessoal (nomes e números trocados).
describe('perguntaSeEhIa', () => {
  it.each([
    'Isso é IA?',
    'Isso é IA',
    'é ia?',
    'IA?',
    'vc é um robô?',
    'tá usando IA pra responder?',
    'é o chatgpt?',
    'essa resposta foi feita por IA',
    'é resposta automática?',
    'Você é uma inteligência artificial?',
  ])('reconhece "%s"', (texto) => {
    expect(perguntaSeEhIa(texto)).toBe(true);
  });

  it.each([
    'eu ia te ligar agora',
    'ia passar aí mais tarde',
    'Vai estar na sua sala hoje às 13:40',
    'Preciso de um lugar para treinar as meninas',
    'a gente ia de carro',
  ])('não confunde "%s"', (texto) => {
    expect(perguntaSeEhIa(texto)).toBe(false);
  });
});

describe('mensagemSemNecessidadeDeResposta', () => {
  it.each(['Kkk', 'Sim', 'De boas', 'Tá', 'ok', '👍', 'kkkk\nSim\nDe boas', 'rsrs'])(
    'não responde "%s"',
    (texto) => {
      expect(mensagemSemNecessidadeDeResposta(texto)).toBe(true);
    }
  );

  it.each(['Bom dia', 'Me avise daí', 'Só preciso da TV', 'Os contatos eu tenho', 'Kkk\nSerá que podemos usar lá embaixo?'])(
    'responde "%s"',
    (texto) => {
      expect(mensagemSemNecessidadeDeResposta(texto)).toBe(false);
    }
  );
});

describe('pareceMensagemDeRobo', () => {
  it('reconhece a saudação de outro assistente', () => {
    expect(
      pareceMensagemDeRobo(
        'Oi, tudo ótimo! 😊 Estou aqui para te ajudar com finanças, controle de gastos e cotações. Como posso ser útil hoje?'
      )
    ).toBe(true);
  });
  it('não marca conversa normal', () => {
    expect(pareceMensagemDeRobo('Essa do Tiago dando certo, já tenho bagagem pra vender')).toBe(false);
  });
});

describe('validarRascunhoParaEnvioAutomatico', () => {
  it('bloqueia a resposta que negou ser IA e chamou de amor', () => {
    const r = validarRascunhoParaEnvioAutomatico(
      'kkk não amor, sou eu mesmo. Só estava agilizando a resposta. Já vou ver com a equipe o espaço de baixo aí.'
    );
    expect(r.ok).toBe(false);
  });

  it.each([
    'kkk relaxa, sou eu sim. Qualquer coisa me chama',
    'Não sou robô não, pode falar',
  ])('bloqueia negação de IA: "%s"', (texto) => {
    expect(validarRascunhoParaEnvioAutomatico(texto)).toEqual({ ok: false, motivo: 'Rascunho nega ser IA' });
  });

  it('bloqueia palavra de casal com qualquer pessoa, inclusive família', () => {
    expect(validarRascunhoParaEnvioAutomatico('Bom dia, amor! Tudo certo?').ok).toBe(false);
    expect(validarRascunhoParaEnvioAutomatico('Bom dia, amor! Tudo certo?', { ehFamilia: true }).ok).toBe(false);
  });

  it.each([
    'Claro, vou ver aqui com a equipe qual sala está livre. Já te retorno com as opções, tá?',
    'claroo, te aviso assim que terminar kkk',
    'Pode sim, a sala está liberada',
  ])('bloqueia promessa de ação: "%s"', (texto) => {
    expect(validarRascunhoParaEnvioAutomatico(texto).ok).toBe(false);
  });

  it('bloqueia confirmar presença sem conferir a agenda', () => {
    expect(validarRascunhoParaEnvioAutomatico('claroo, te espero').ok).toBe(false);
    expect(validarRascunhoParaEnvioAutomatico('Combinado, quinta às 10h então', { horarioConferidoNaAgenda: true }).ok).toBe(
      true
    );
  });

  it.each(['Bom dia, tudo bem?', 'Vi sua mensagem, já te respondo com calma.', 'Que bom! Me conta mais como está o projeto?'])(
    'libera resposta comum: "%s"',
    (texto) => {
      expect(validarRascunhoParaEnvioAutomatico(texto).ok).toBe(true);
    }
  );
});

describe('eco das mensagens da IA', () => {
  it('reconhece o eco da IA e não confunde com o dono respondendo logo depois', () => {
    const agora = 1_000_000;
    registrarEnvioDaIa('5546911112222@s.whatsapp.net', 'Bom dia, tudo bem? Já te respondo.', agora);
    // Eco do balão enviado pela IA (mesmo texto, sem pontuação)
    expect(ehEcoDeEnvioDaIa('5546911112222', 'Bom dia, tudo bem?', agora + 2_000)).toBe(true);
    // O dono escreveu 5 segundos depois: NÃO é eco, a IA tem que pausar
    expect(ehEcoDeEnvioDaIa('5546911112222', 'minha ia kkkk', agora + 5_000)).toBe(false);
    expect(ehEcoDeEnvioDaIa('5546911112222', 'vou apagar', agora + 8_000)).toBe(false);
  });

  it('outro telefone ou tempo vencido não é eco', () => {
    const agora = 5_000_000;
    registrarEnvioDaIa('5546933334444', 'Perfeito, combinado.', agora);
    expect(ehEcoDeEnvioDaIa('5546955556666', 'Perfeito, combinado.', agora + 1_000)).toBe(false);
    expect(ehEcoDeEnvioDaIa('5546933334444', 'Perfeito, combinado.', agora + 10 * 60 * 1000)).toBe(false);
  });
});

// O dono pediu: palavras que ele usa com a esposa não aparecem em lugar nenhum.
describe('palavras de casal', () => {
  it.each(['quando amor ?', 'Bom dia, amor!', 'oi mozão', 'tá bom, meu bem', 'obrigado linda', 'Oi bem, chego já', 'sim, vida', 'beijos bebê'])(
    'reconhece "%s"',
    (texto) => {
      expect(contemPalavraDeCasal(texto)).toBe(true);
    }
  );

  it.each(['tudo bem?', 'está tudo bem com a empresa', 'a vida do empresário é corrida', 'Amorim Contabilidade', 'bem-vindo', 'a sala lá de baixo'])(
    'não confunde "%s"',
    (texto) => {
      expect(contemPalavraDeCasal(texto)).toBe(false);
    }
  );

  it('tira a palavra e mantém o resto da frase', () => {
    expect(removerPalavrasDeCasal('Bom dia, amor! Tudo certo?')).toBe('Bom dia! Tudo certo?');
    expect(removerPalavrasDeCasal('quando amor ?')).toBe('quando?');
    expect(removerPalavrasDeCasal('Oi bem, chego já')).toBe('Oi, chego já');
    expect(removerPalavrasDeCasal('Tudo bem? Te ligo já')).toBe('Tudo bem? Te ligo já');
  });

  it('limpa o perfil de estilo aprendido (caso real, nomes trocados)', () => {
    const perfil = limparPerfilDePalavrasDeCasal({
      resumoEstilo:
        'Fulano escreve de forma informal e descontraída, usando muitos termos carinhosos como "amor" e abreviações. Seu ritmo é rápido, com mensagens curtas.',
      saudacoes: ['Bom diaaa', 'Oi amor', 'Olá meu amigo'],
      expressoesTipicas: ['kkk', 'amor', 'clarooo', 'Fala manoo'],
      usoEmojis: 'Usa quase nunca emojis.',
      tamanhoMedioMensagens: 'Mensagens muito curtas.',
      jeitoComercial:
        'Atende clientes de forma rápida. Usa linguagem amigável ("amigo", "amor") para criar proximidade.',
      exemplosReais: [
        { pergunta: 'Posso te ligar?', respostaDono: 'Claro, pode sim' },
        { pergunta: 'Quando vamos marcar?', respostaDono: 'quando amor ?' },
      ],
      instrucoesClonagem:
        'Responda sempre com frases curtas, usando "amor" ou "amigo" quando apropriado. Mantenha o tom informal.',
      mensagensAnalisadas: 150,
      atualizadoEm: '2026-12-18T00:00:00.000Z',
    });
    const bloco = montarBlocoPromptEstiloPessoal(perfil, true);
    expect(contemPalavraDeCasal(bloco)).toBe(false);
    expect(bloco).not.toMatch(/carinhos/i);
    expect(bloco).toContain('clarooo');
    expect(bloco).toContain('Claro, pode sim');
    expect(perfil.instrucoesClonagem).toBe('Mantenha o tom informal.');
  });
});

// Servidor local conectando o WhatsApp derrubava a produção (código 440) a cada ~30s.
describe('WhatsApp só conecta em produção', () => {
  it('fora da produção não conecta, a menos que WHATSAPP_LOCAL=1', async () => {
    const { whatsappPodeConectarNesteProcesso } = await import('./baileys-manager');
    vi.stubEnv('VERCEL', '');
    vi.stubEnv('NETLIFY', '');
    vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', '');
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('WHATSAPP_LOCAL', '');
    expect(whatsappPodeConectarNesteProcesso()).toBe(false);
    vi.stubEnv('WHATSAPP_LOCAL', '1');
    expect(whatsappPodeConectarNesteProcesso()).toBe(true);
    vi.stubEnv('WHATSAPP_LOCAL', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(whatsappPodeConectarNesteProcesso()).toBe(true);
    vi.stubEnv('VERCEL', '1');
    expect(whatsappPodeConectarNesteProcesso()).toBe(false);
    vi.unstubAllEnvs();
  });

  it('fila do WhatsApp: mensagem só sai pelo número que a criou, nunca por outro conectado', async () => {
    const { sessaoParaEnviarItemDaFila } = await import('./baileys-manager');
    expect(sessaoParaEnviarItemDaFila('consorcio_u1', ['default', 'pessoal_u_x'])).toBeNull();
    expect(sessaoParaEnviarItemDaFila('consorcio_u1', ['default', 'consorcio_u1'])).toBe('consorcio_u1');
    expect(sessaoParaEnviarItemDaFila('', ['default'])).toBe('default');
    expect(sessaoParaEnviarItemDaFila('default', ['pessoal_u_x'])).toBeNull();
  });
});
