import { describe, expect, it, vi } from 'vitest';

vi.mock('./prisma', () => ({ default: {} }));

import {
  interpretarComandoCompartilhar,
  mensagemConvite,
  mesmoTelefone,
  normalizarTelefoneConvite,
} from './leo-compartilhamento';

describe('Compartilhamento: comandos no WhatsApp', () => {
  it('casal: finanças e agenda', () => {
    expect(interpretarComandoCompartilhar('compartilhar finanças e agenda com 46 99999-8888 Ana')).toEqual({
      kind: 'convidar', escopo: 'casal', telefone: '5546999998888', nome: 'Ana',
    });
    expect(interpretarComandoCompartilhar('Compartilhar minha agenda com (46) 99999-8888')).toMatchObject({ kind: 'convidar', escopo: 'casal' });
    expect(interpretarComandoCompartilhar('adicionar minha esposa 46999998888 no compartilhamento')).toMatchObject({ kind: 'convidar', escopo: 'casal' });
  });

  it('equipes de obras, agro e frota', () => {
    expect(interpretarComandoCompartilhar('adicionar 46 99999-7777 João na equipe da obra')).toEqual({
      kind: 'convidar', escopo: 'obras', telefone: '5546999997777', nome: 'João',
    });
    expect(interpretarComandoCompartilhar('compartilhar fazenda com 46 99999-6666 Pedro')).toMatchObject({ kind: 'convidar', escopo: 'agro', nome: 'Pedro' });
    expect(interpretarComandoCompartilhar('compartilhar fazenda com 46 99999-6666 Pedro como peão')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro',
      nome: 'Pedro',
      papel: 'operacional',
    });
    expect(interpretarComandoCompartilhar('compartilhar fazenda com 46 99999-6666 Ana como gestor')).toMatchObject({
      kind: 'convidar',
      escopo: 'agro',
      nome: 'Ana',
      papel: 'gestor',
    });
    expect(interpretarComandoCompartilhar('compartilhar frota com 46 99999-5555 Carla')).toMatchObject({ kind: 'convidar', escopo: 'logistica', nome: 'Carla' });
    expect(interpretarComandoCompartilhar('compartilhar as obras com 4699995555')).toMatchObject({ kind: 'convidar', escopo: 'obras' });
  });

  it('aceitar, recusar, listar, sair e remover', () => {
    expect(interpretarComandoCompartilhar('ACEITO COMPARTILHAR')).toEqual({ kind: 'aceitar' });
    expect(interpretarComandoCompartilhar('aceito o convite')).toEqual({ kind: 'aceitar' });
    expect(interpretarComandoCompartilhar('RECUSO O CONVITE')).toEqual({ kind: 'recusar' });
    expect(interpretarComandoCompartilhar('meus compartilhamentos')).toEqual({ kind: 'listar' });
    expect(interpretarComandoCompartilhar('quem vê meus dados?')).toEqual({ kind: 'listar' });
    expect(interpretarComandoCompartilhar('sair do compartilhamento')).toEqual({ kind: 'sair', escopo: null });
    expect(interpretarComandoCompartilhar('sair da equipe da obra')).toMatchObject({ kind: 'sair', escopo: 'obras' });
    expect(interpretarComandoCompartilhar('parar de compartilhar com 46 99999-8888')).toMatchObject({ kind: 'remover', telefone: '5546999998888' });
    expect(interpretarComandoCompartilhar('remover 46999997777 da equipe da obra')).toMatchObject({ kind: 'remover', escopo: 'obras' });
  });

  it('não confunde com outras mensagens', () => {
    for (const t of [
      'Gastei 50 no mercado',
      'aceito',
      'ACEITO',
      'compartilhar o pdf do resumo',
      'me lembra de ligar pro 46 99999-8888 amanhã',
      'adiciona arroz na lista de mercado',
    ]) {
      expect(interpretarComandoCompartilhar(t), t).toBeNull();
    }
  });
});

describe('Compartilhamento: telefone e segurança', () => {
  it('normaliza com DDD e rejeita número incompleto', () => {
    expect(normalizarTelefoneConvite('(46) 99999-8888')).toBe('5546999998888');
    expect(normalizarTelefoneConvite('5546999998888')).toBe('5546999998888');
    expect(normalizarTelefoneConvite('4632231234')).toBe('554632231234');
    expect(normalizarTelefoneConvite('99999-8888')).toBe('');
  });

  it('mesmo final em DDD diferente NÃO é a mesma pessoa', () => {
    expect(mesmoTelefone('5546999998888', '46999998888')).toBe(true);
    expect(mesmoTelefone('5546999998888', '41999998888')).toBe(false);
    expect(mesmoTelefone('5546999998888', '')).toBe(false);
  });

  it('o convite explica o que é compartilhado e como aceitar', () => {
    const casal = mensagemConvite({ donoNome: 'Maurício Cielo', escopo: 'casal' });
    expect(casal).toContain('Maurício Cielo');
    expect(casal).toContain('ACEITO COMPARTILHAR');
    expect(casal).toMatch(/finanças e a agenda/);
    const obra = mensagemConvite({ donoNome: 'Maurício Cielo', escopo: 'obras' });
    expect(obra).toMatch(/não\* vê as finanças pessoais/);
    expect(obra).toContain('controle de obras');
  });
});
