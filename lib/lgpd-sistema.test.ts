import 'dotenv/config';
import { describe, expect, it } from 'vitest';
import { colunaSecreta, exportarDadosEmpresa, precisaTermoDoSistema } from './lgpd-sistema';

describe('LGPD do sistema', () => {
  it('senhas, certificados, chaves e tokens nunca saem na exportação', () => {
    for (const c of ['password', 'senha', 'certSenha', 'certPfx', 'cert_data', 'certificado_base64', 'api_key', 'apiKey', 'twoFactorSecret', 'twoFactorBackupCodes', 'access_token', 'client_secret']) {
      expect(colunaSecreta(c), c).toBe(true);
    }
    for (const c of ['razaoSocial', 'cnpj', 'valor', 'descricao', 'empresaId', 'certValidoAte', 'email']) {
      expect(colunaSecreta(c), c).toBe(false);
    }
  });

  it('cliente só do Léo não vê o termo do sistema (tem o dele)', () => {
    expect(precisaTermoDoSistema({ role: 'cliente', empresaIds: [] })).toBe(false);
    expect(precisaTermoDoSistema({ role: 'cliente', empresaIds: ['e1'] })).toBe(true);
    expect(precisaTermoDoSistema({ role: 'consultor', empresaIds: [] })).toBe(true);
  });

  // Roda as consultas de verdade com uma empresa inexistente: confere o SQL sem trazer dado de ninguém
  it.skipIf(!process.env.DATABASE_URL || process.env.LGPD_DB !== '1')('exportação roda em todas as tabelas sem erro', async () => {
    const r = await exportarDadosEmpresa('empresa-inexistente-teste-lgpd');
    expect(r.tabelas).toEqual({});
    expect(r.removidoPorSeguranca.length).toBeGreaterThan(0);
    console.log('COLUNAS_REMOVIDAS', r.removidoPorSeguranca.join(', '));
  }, 120000);
});
