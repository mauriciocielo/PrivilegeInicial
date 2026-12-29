import { expect, it } from 'vitest';
import { diasAteAniversario } from './consorcio-aniversarios';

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
