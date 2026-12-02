import { describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));

import { VERSICULOS } from './leo-versiculos-dados';
import { blocoVersiculo, detectarComandoVersiculo, meditacaoAceitavel, perguntaVersiculo, versiculoDoDia } from './leo-versiculo';
import { montarMensagemBomDia } from './leo-premium-dia';

describe('Dados da Bíblia Livre', () => {
  it('tem versículos para o ano inteiro, sem repetir referência', () => {
    expect(VERSICULOS.length).toBeGreaterThanOrEqual(365);
    expect(new Set(VERSICULOS.map((v) => v.ref)).size).toBe(VERSICULOS.length);
  });

  it('só livros comuns às Bíblias católica e evangélica', () => {
    for (const v of VERSICULOS) {
      expect(v.ref, v.ref).not.toMatch(/^(Tobias|Judite|Macabeus|1 Macabeus|2 Macabeus|Sabedoria|Eclesiástico|Sirácida|Baruque)\b/);
    }
  });

  it('texto limpo: sem colchetes, sem título de salmo, nada vazio ou longo demais', () => {
    for (const v of VERSICULOS) {
      expect(v.texto.length, v.ref).toBeGreaterThan(15);
      expect(v.texto.length, v.ref).toBeLessThanOrEqual(420);
      expect(v.texto, v.ref).not.toMatch(/[[\]]|regente|Mictão|Masquil|^Salmo de/);
    }
  });
});

describe('Versículo do dia', () => {
  it('é o mesmo para todos no dia e muda no dia seguinte', () => {
    expect(versiculoDoDia('2026-12-01')).toEqual(versiculoDoDia('2026-12-01'));
    expect(versiculoDoDia('2026-12-01').ref).not.toBe(versiculoDoDia('2026-12-02').ref);
  });

  it('não repete nenhum versículo dentro de um ano', () => {
    const refs = new Set<string>();
    for (let i = 0; i < 365; i++) refs.add(versiculoDoDia(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)).ref);
    expect(refs.size).toBe(365);
  });

  it('o bloco cita a referência e o texto exato', () => {
    const v = { ref: 'Provérbios 21:5', texto: 'Os planos de quem trabalha com empenho somente levam à abundância.' };
    expect(blocoVersiculo(v)).toBe(`📖 *Versículo do dia* (Provérbios 21:5)\n_“${v.texto}”_`);
  });
});

describe('Consentimento separado', () => {
  it('só comandos explícitos ligam', () => {
    for (const t of ['VERSÍCULO SIM', 'versiculo sim', 'Quero versículos', 'quero receber versículos', 'ativar versículo do dia', 'Versículos diários sim']) {
      expect(detectarComandoVersiculo(t), t).toBe('ativar');
    }
    for (const t of ['sim', 'quero', 'ok', 'versículo', 'qual o versículo de hoje?', 'Gastei 50 no mercado']) {
      expect(detectarComandoVersiculo(t), t).toBeNull();
    }
  });

  it('desligar a qualquer momento', () => {
    for (const t of ['PARAR VERSÍCULOS', 'pare de receber versículos', 'não quero mais versículos', 'desativar versículo', 'versículo não']) {
      expect(detectarComandoVersiculo(t), t).toBe('desativar');
    }
  });

  it('meditação liga e desliga separada', () => {
    expect(detectarComandoVersiculo('QUERO MEDITAÇÃO')).toBe('meditacao_on');
    expect(detectarComandoVersiculo('meditação sim')).toBe('meditacao_on');
    expect(detectarComandoVersiculo('meditação')).toBeNull();
    expect(detectarComandoVersiculo('PARAR MEDITAÇÃO')).toBe('meditacao_off');
  });

  it('a pergunta explica que é opcional, não pergunta religião e traz o link', () => {
    const q = perguntaVersiculo();
    expect(q).toMatch(/Opcional/);
    expect(q).toContain('VERSÍCULO SIM');
    expect(q).toContain('/financas-pessoais/versiculos');
    expect(q).not.toMatch(/cat[oó]lic|evang[eé]lic|religi/i);
  });
});

describe('Meditação: o que a IA não pode escrever', () => {
  const ok = 'Planejar com calma é uma forma de cuidado. Antes de decidir uma compra hoje, pare um minuto, pense no que é essencial e siga com serenidade. Pequenas escolhas bem feitas constroem um mês tranquilo.';
  it('aceita uma reflexão prática e curta', () => {
    expect(meditacaoAceitavel(ok)).toBe(true);
  });
  it('recusa doutrina que divide as igrejas, outras citações e textos fora do tamanho', () => {
    expect(meditacaoAceitavel(`${ok} Peça a intercessão de Maria.`)).toBe(false);
    expect(meditacaoAceitavel(`${ok} Como diz João 3:16, Deus nos ama.`)).toBe(false);
    expect(meditacaoAceitavel(`${ok} Separe o seu dízimo.`)).toBe(false);
    expect(meditacaoAceitavel('Curto demais.')).toBe(false);
    expect(meditacaoAceitavel(ok.repeat(4))).toBe(false);
  });
});

describe('Bom dia', () => {
  const base = {
    primeiroNome: 'Ana', cidade: 'Chapecó-SC', cidadeInformada: true, hojeIso: '2026-12-01', diaSemana: 'terça-feira',
    compromissos: [], contasHoje: [], contasAmanha: [], codigosHoje: [], insights: [], clima: '', noticias: [],
  };
  it('com consentimento, o versículo vai no fim e a pergunta não aparece', () => {
    const m = montarMensagemBomDia({ ...base, versiculo: { ref: 'Salmos 23:1', texto: 'O SENHOR é meu pastor, nada me faltará.' }, perguntarVersiculo: true });
    expect(m).toContain('Versículo do dia* (Salmos 23:1)');
    expect(m).not.toContain('VERSÍCULO SIM');
  });
  it('sem consentimento, nenhum versículo; a pergunta só quando pedida', () => {
    expect(montarMensagemBomDia(base)).not.toMatch(/Versículo|VERSÍCULO/);
    expect(montarMensagemBomDia({ ...base, perguntarVersiculo: true })).toContain('VERSÍCULO SIM');
  });
});
