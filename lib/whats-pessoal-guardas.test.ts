import { describe, expect, it } from 'vitest';
import {
  ehEcoDeEnvioDaIa,
  mensagemSemNecessidadeDeResposta,
  pareceMensagemDeRobo,
  perguntaSeEhIa,
  registrarEnvioDaIa,
  validarRascunhoParaEnvioAutomatico,
} from './whats-pessoal-guardas';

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

  it('bloqueia apelido íntimo fora da família e libera na família', () => {
    expect(validarRascunhoParaEnvioAutomatico('Bom dia, amor! Tudo certo?').ok).toBe(false);
    expect(validarRascunhoParaEnvioAutomatico('Bom dia, amor! Tudo certo?', { ehFamilia: true }).ok).toBe(true);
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
