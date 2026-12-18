import { describe, expect, it } from 'vitest';
import {
  decidirSeRespondeAutomatico,
  defaultWhatsPessoalConfig,
  detectarMencaoNoTexto,
  estaNoHorarioComercial,
  type WhatsPessoalRegra,
} from './whats-pessoal';
import {
  precisaBuscaWebAtualidades,
  precisaConsultarAgenda,
  validarSlotNaAgenda,
} from './whats-pessoal-contexto';
import {
  calcularIntervaloSeguroMs,
  LIMITE_SEGURO_MAX_POR_MINUTO,
  parsearListaLeadsTexto,
} from './whats-pessoal-comercial';
import { detectarOptOut } from './whats-pessoal-automacao';
import {
  ehMensagemPromocionalOuBot,
  humanizarTextoWhatsApp,
  quebrarEmBaloesNaturais,
} from './whats-pessoal-humano';

describe('whats-pessoal — regras de decisão e menções', () => {
  const baseCfg = {
    ...defaultWhatsPessoalConfig('pessoal_1'),
    nomeDono: 'Cielo',
    palavrasMencao: 'chefe, financeiro',
  };

  it('detecta menção por nome ou apelido ignorando acentos e caixa', () => {
    expect(detectarMencaoNoTexto('Oi CIELO, pode ver isso?', baseCfg)).toBe(true);
    expect(detectarMencaoNoTexto('Fala com o financeiro hoje', baseCfg)).toBe(true);
    expect(detectarMencaoNoTexto('Bom dia pessoal!', baseCfg)).toBe(false);
  });

  it('nunca responde automático em contato com regra ignorar ou rascunho', () => {
    const regraIgnorar: WhatsPessoalRegra = {
      id: 'r1',
      ownerId: 'pessoal_1',
      alvoJid: '46999998888',
      nomeAlvo: 'Família',
      ehGrupo: false,
      acao: 'ignorar',
      instrucaoExtra: '',
    };
    const regraRascunho: WhatsPessoalRegra = { ...regraIgnorar, acao: 'rascunho' };

    expect(
      decidirSeRespondeAutomatico({
        config: { ...baseCfg, modo: 'ausente' },
        regra: regraIgnorar,
        ehGrupo: false,
        mencionouVoce: false,
      }).responderAuto
    ).toBe(false);

    expect(
      decidirSeRespondeAutomatico({
        config: { ...baseCfg, modo: 'ausente' },
        regra: regraRascunho,
        ehGrupo: false,
        mencionouVoce: false,
      }).responderAuto
    ).toBe(false);
  });

  it('responde automático em contato liberado por regra auto no modo híbrido', () => {
    const regraAuto: WhatsPessoalRegra = {
      id: 'r2',
      ownerId: 'pessoal_1',
      alvoJid: '46988887777',
      nomeAlvo: 'Cliente',
      ehGrupo: false,
      acao: 'auto',
      instrucaoExtra: '',
    };

    expect(
      decidirSeRespondeAutomatico({
        config: { ...baseCfg, modo: 'hibrido' },
        regra: regraAuto,
        ehGrupo: false,
        mencionouVoce: false,
      }).responderAuto
    ).toBe(true);
  });

  it('em grupos, só responde automático se mencionado e configurado para responder_mencao', () => {
    expect(
      decidirSeRespondeAutomatico({
        config: { ...baseCfg, gruposModoPadrao: 'responder_mencao' },
        regra: null,
        ehGrupo: true,
        mencionouVoce: false,
      }).responderAuto
    ).toBe(false);

    expect(
      decidirSeRespondeAutomatico({
        config: { ...baseCfg, gruposModoPadrao: 'monitorar_mencao' },
        regra: null,
        ehGrupo: true,
        mencionouVoce: true,
      }).responderAuto
    ).toBe(false);

    expect(
      decidirSeRespondeAutomatico({
        config: { ...baseCfg, gruposModoPadrao: 'responder_mencao' },
        regra: null,
        ehGrupo: true,
        mencionouVoce: true,
      }).responderAuto
    ).toBe(true);
  });

  it('identifica horário comercial corretamente em BRT', () => {
    // Quarta-feira 14:00 BRT (17:00 UTC)
    const quartaTarde = new Date('2026-12-16T17:00:00Z');
    // Quarta-feira 21:00 BRT (00:00 UTC do dia seguinte)
    const quartaNoite = new Date('2026-12-17T00:00:00Z');
    expect(estaNoHorarioComercial(baseCfg, quartaTarde)).toBe(true);
    expect(estaNoHorarioComercial(baseCfg, quartaNoite)).toBe(false);
  });

  it('detecta necessidade de consultar agenda e valida conflito de horário', () => {
    expect(precisaConsultarAgenda('Podemos marcar uma reunião amanhã às 15h?')).toBe(true);
    expect(precisaConsultarAgenda('Qual a alíquota do Simples?')).toBe(false);

    const disp = {
      googleConectado: true,
      eventosProximosDias: [
        { origem: 'google' as const, titulo: 'Reunião Diretoria', data: '2026-12-18', inicio: '15:00', fim: '16:00' },
      ],
      horariosLivresPorDia: {
        '2026-12-18': ['09:00', '10:00', '14:00', '16:00'],
      },
      resumoTextoParaIa: '',
    };

    const ocupado = validarSlotNaAgenda(disp, '2026-12-18', '15:00');
    expect(ocupado.disponivel).toBe(false);
    expect(ocupado.conflito).toContain('Reunião Diretoria');
    expect(ocupado.horariosLivres).toContain('16:00');

    const livre = validarSlotNaAgenda(disp, '2026-12-18', '14:00');
    expect(livre.disponivel).toBe(true);
  });

  it('ativa busca web para pautas atuais como escala 5x2, Reforma Tributária e Selic', () => {
    expect(precisaBuscaWebAtualidades('Como ficou a PEC da escala 5x2?')).toBe(true);
    expect(precisaBuscaWebAtualidades('Quanto está a taxa Selic hoje?')).toBe(true);
    expect(precisaBuscaWebAtualidades('O que muda com o IBS e CBS na Reforma Tributária?')).toBe(true);
    expect(precisaBuscaWebAtualidades('Oi, tudo bem?')).toBe(false);
  });

  it('impõe limite máximo seguro de mensagens por minuto e faz parse deduplicado de leads', () => {
    const travado = calcularIntervaloSeguroMs(50);
    expect(travado.msgsPorMinutoSeguro).toBe(LIMITE_SEGURO_MAX_POR_MINUTO);
    expect(travado.intervaloMinimoMs).toBeGreaterThanOrEqual(10_000);
    expect(travado.intervaloComJitterMs).toBeGreaterThan(travado.intervaloMinimoMs);

    const leads = parsearListaLeadsTexto(
      'João Silva, (46) 99999-8888, Metalúrgica Alfa\nMaria Souza; 46988887777; Clínica Vida\nDuplicado, 5546999998888, Outra'
    );
    expect(leads).toHaveLength(2);
    expect(leads[0].telefone).toBe('5546999998888');
    expect(leads[0].empresa).toBe('Metalúrgica Alfa');
    expect(leads[1].nome).toBe('Maria Souza');
  });

  it('detecta pedidos de opt-out para bloquear automaticamente na lista Não Chamar', () => {
    expect(detectarOptOut('Obrigado, mas não tenho interesse')).toBe(true);
    expect(detectarOptOut('Por favor, pare de mandar mensagem aqui')).toBe(true);
    expect(detectarOptOut('Remova meu número da lista')).toBe(true);
    expect(detectarOptOut('Sim, tenho interesse, podemos falar amanhã!')).toBe(false);
  });

  it('remove vícios de IA e quebra respostas longas em balões naturais de WhatsApp', () => {
    const limpo = humanizarTextoWhatsApp(
      'Com certeza! Olhei **aqui** — quinta às 15h está livre. Fico à disposição para quaisquer esclarecimentos.'
    );
    expect(limpo).not.toContain('Com certeza!');
    expect(limpo).not.toContain('—');
    expect(limpo).not.toContain('**');
    expect(limpo).not.toContain('quaisquer esclarecimentos');

    const baloes = quebrarEmBaloesNaturais(
      'Opa, tudo certo! Olhei sua agenda aqui para amanhã e às 15h está livre sim. Se quiser já deixo confirmado no Google Agenda pra gente conversar com calma.'
    );
    expect(baloes.length).toBeGreaterThanOrEqual(2);
    expect(baloes.length).toBeLessThanOrEqual(3);
  });

  it('aplica tratamento diferenciado para Equipe do Escritório (auto vs rascunho)', () => {
    const regraEquipeAuto: WhatsPessoalRegra = {
      id: 'r-eq-1',
      ownerId: 'pessoal_1',
      alvoJid: '46991112222',
      nomeAlvo: 'Analista Fiscal',
      ehGrupo: false,
      acao: 'equipe_escritorio',
      instrucaoExtra: '',
    };
    const regraEquipeRascunho: WhatsPessoalRegra = {
      ...regraEquipeAuto,
      id: 'r-eq-2',
      acao: 'equipe_rascunho',
    };

    const resAuto = decidirSeRespondeAutomatico({
      config: { ...baseCfg, modo: 'hibrido' },
      regra: regraEquipeAuto,
      ehGrupo: false,
      mencionouVoce: false,
    });
    expect(resAuto.responderAuto).toBe(true);
    expect(resAuto.motivo).toContain('Equipe do Escritório');

    const resRasc = decidirSeRespondeAutomatico({
      config: { ...baseCfg, modo: 'ausente' },
      regra: regraEquipeRascunho,
      ehGrupo: false,
      mencionouVoce: false,
    });
    expect(resRasc.responderAuto).toBe(false);
    expect(resRasc.motivo).toContain('Equipe do Escritório');

    const resFam = decidirSeRespondeAutomatico({
      config: { ...baseCfg, modo: 'hibrido' },
      regra: { ...regraEquipeAuto, id: 'r-fam-1', acao: 'familia_rascunho' },
      ehGrupo: false,
      mencionouVoce: false,
    });
    expect(resFam.responderAuto).toBe(false);
    expect(resFam.motivo).toContain('Família');
  });

  it('bloqueia mensagens promocionais, supermercados, códigos OTP e bots automáticos', () => {
    expect(
      ehMensagemPromocionalOuBot({
        senderName: 'supermercado industrial',
        text: '📷 Imagem\n*É SEXTA!!! Vai de churrasco?* Aproveite a oferta por R$ 29,90',
      })
    ).toBe(true);
    expect(
      ehMensagemPromocionalOuBot({
        senderName: 'Banco',
        text: 'Seu código de verificação é 482910. Não compartilhe este código.',
      })
    ).toBe(true);
    expect(
      ehMensagemPromocionalOuBot({
        senderName: 'Atendimento',
        text: 'Olá! Esta é uma mensagem automática. Digite 1 para financeiro ou 2 para suporte.',
      })
    ).toBe(true);
    expect(
      ehMensagemPromocionalOuBot({
        senderName: 'Alex (Millano)',
        text: 'Bom dia Maurício, podemos marcar uma reunião amanhã às 10h?',
      })
    ).toBe(false);
  });
});

// Casos reais: um amigo recebeu respostas de vendedor às 22h e uma colega marcada pelo botão "Equipe" recebeu respostas automáticas.
describe('whats-pessoal — modo híbrido sem resposta automática para contato não marcado', () => {
  const sempreForaDoHorario = {
    ...defaultWhatsPessoalConfig('pessoal_1'),
    modo: 'hibrido' as const,
    responderForaHorario: true,
    diasSemana: [] as number[],
    horarioInicio: '23:59',
    horarioFim: '00:00',
  };

  it('fora do horário, contato sem regra fica como rascunho', () => {
    expect(estaNoHorarioComercial(sempreForaDoHorario)).toBe(false);
    const r = decidirSeRespondeAutomatico({ config: sempreForaDoHorario, regra: null, ehGrupo: false, mencionouVoce: false });
    expect(r.responderAuto).toBe(false);
  });

  it('contato marcado como Auto continua respondendo sozinho', () => {
    const regraAuto: WhatsPessoalRegra = {
      id: 'r9',
      ownerId: 'pessoal_1',
      alvoJid: '46900001111',
      nomeAlvo: 'Cliente',
      ehGrupo: false,
      acao: 'auto',
      instrucaoExtra: '',
    };
    expect(
      decidirSeRespondeAutomatico({ config: sempreForaDoHorario, regra: regraAuto, ehGrupo: false, mencionouVoce: false }).responderAuto
    ).toBe(true);
  });

  it('contato marcado como Equipe (rascunho) não recebe resposta automática', () => {
    const regraEquipe: WhatsPessoalRegra = {
      id: 'r10',
      ownerId: 'pessoal_1',
      alvoJid: '46900002222',
      nomeAlvo: 'Colega',
      ehGrupo: false,
      acao: 'equipe_rascunho',
      instrucaoExtra: '',
    };
    expect(
      decidirSeRespondeAutomatico({ config: sempreForaDoHorario, regra: regraEquipe, ehGrupo: false, mencionouVoce: false }).responderAuto
    ).toBe(false);
  });
});
