import { expect, it, vi } from 'vitest';
import db from './prisma';
import { telefoneConfereComAssinaturaPf } from './financas-pessoais-aprendizado';
import { termoAceitoPorTelefone, tratarTravaLgpdWhatsApp } from './leo-lgpd';

vi.mock('./prisma', () => ({ default: { $queryRawUnsafe: vi.fn(), $executeRawUnsafe: vi.fn(async () => 1) } }));
const consulta = vi.mocked(db.$queryRawUnsafe);
const phone = '5511998765432';

it('bloqueia final compartilhado por assinantes de DDDs diferentes', async () => {
  consulta.mockResolvedValue([{ phone }, { phone: '5521998765432' }]);
  expect(await telefoneConfereComAssinaturaPf(phone)).toBe(false);
});

it('aceita o mesmo DDD com ou sem nono digito', async () => {
  consulta.mockResolvedValue([{ phone: '1198765432' }]);
  expect(await telefoneConfereComAssinaturaPf(phone)).toBe(true);
});

it('falha de consulta nao autoriza acesso nem equivale a aceite', async () => {
  consulta.mockRejectedValue(new Error('offline'));
  expect(await telefoneConfereComAssinaturaPf(phone)).toBe(false);
  expect(await termoAceitoPorTelefone(phone)).toBe(false);
});

it('nao responde com dados de outro DDD', async () => {
  consulta.mockResolvedValue([{ phone: '5521998765432', nome: 'Teste' }]);
  const enviar = vi.fn();
  expect(await tratarTravaLgpdWhatsApp({ cleanPhone: phone, texto: 'oi', enviar })).toBe(true);
  expect(enviar).not.toHaveBeenCalled();
});
