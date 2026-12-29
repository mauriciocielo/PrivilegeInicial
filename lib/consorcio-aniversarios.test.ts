import { expect, it } from 'vitest';
import { diasAteAniversario, mensagemAniversario } from './consorcio-aniversarios';

it('personaliza as duas versões sem sobrenome e mantém a identificação da empresa', () => {
  for (const breve of [true, false]) {
    const texto = mensagemAniversario('  ÉRICA SILVA ', false, breve);
    expect(texto).toContain('Feliz aniversário, Érica!');
    expect(texto).not.toContain('SILVA');
    expect(mensagemAniversario('', false, breve)).toContain('Feliz aniversário!');
    expect(mensagemAniversario('ABC LTDA', true, breve)).toContain('equipe da ABC LTDA');
  }
});

it('separa hoje, os próximos sete dias e as datas sem confirmação', () => {
  const hoje = '2026-12-29';
  expect(diasAteAniversario('1990-12-29', hoje)).toBe(0);
  expect(diasAteAniversario('1990-12-30', hoje)).toBe(1);
  expect(diasAteAniversario('2000-01-05', hoje)).toBe(7);
  expect(diasAteAniversario('2000-01-06', hoje)).toBe(8);
  expect(diasAteAniversario('', hoje)).toBe(Infinity);
});

it('não troca o aniversário de 29 de fevereiro por 1º de março', () => {
  expect(diasAteAniversario('2000-02-29', '2027-02-28')).toBe(366);
  expect(diasAteAniversario('2000-02-29', '2028-02-28')).toBe(1);
});
