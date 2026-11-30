import { describe, expect, it } from 'vitest';
import {
  avaliarDespesaDedutivelIrpf,
  montarPedidoDocumentoIrpf,
  pareceDocumentoFiscalParaAnexar,
} from './financas-pessoais-irpf';
import {
  listarDadosIniciaisFaltantesPf,
  montarPedidoDadosFaltantesPf,
  proximaEtapaOnboardingPf,
} from './financas-pessoais-parametrizacao';

const PDF = 'data:application/pdf;base64,AAAA';
const IMG = 'data:image/jpeg;base64,AAAA';

describe('IRPF: o que é dedutível e qual nota pedir', () => {
  it('pede NFS-e para consulta, dentista e escola', () => {
    const dentista = avaliarDespesaDedutivelIrpf('Paguei 300 no dentista', 'Saúde');
    expect(dentista.dedutivel).toBe(true);
    expect(dentista.documento).toBe('NFS-e');
    expect(avaliarDespesaDedutivelIrpf('Mensalidade da escola 850', 'Educação').documento).toBe('NFS-e');
  });

  it('pede NF-e para prótese e aparelho ortopédico', () => {
    const r = avaliarDespesaDedutivelIrpf('Comprei aparelho ortopédico 1200', 'Saúde');
    expect(r.dedutivel).toBe(true);
    expect(r.documento).toBe('NF-e');
    expect(r.documentoDescricao).toContain('receita');
  });

  it('não deduz farmácia, idiomas, material escolar nem VGBL', () => {
    for (const [texto, cat] of [
      ['Farmácia 80 remédios', 'Saúde'],
      ['Curso de inglês 300', 'Educação'],
      ['Material escolar 250', 'Educação'],
      ['Aporte VGBL 500', 'Previdência'],
    ]) {
      const r = avaliarDespesaDedutivelIrpf(texto, cat);
      expect(r.dedutivel).toBe(false);
      expect(r.motivoNaoDedutivel).not.toBe('');
    }
  });

  it('PGBL deduz e categorias comuns não', () => {
    expect(avaliarDespesaDedutivelIrpf('PGBL 400', 'Previdência').dedutivel).toBe(true);
    expect(avaliarDespesaDedutivelIrpf('Mercado 200', 'Alimentação').dedutivel).toBe(false);
  });

  it('monta o pedido do documento só quando é dedutível', () => {
    const r = avaliarDespesaDedutivelIrpf('Psicólogo 200', 'Saúde');
    expect(montarPedidoDocumentoIrpf(r, 'Psicólogo')).toContain('NFS-e');
    expect(montarPedidoDocumentoIrpf(avaliarDespesaDedutivelIrpf('x', 'Lazer'))).toBe('');
  });

  it('reconhece a nota enviada depois e ignora boleto e cupom de mercado', () => {
    expect(pareceDocumentoFiscalParaAnexar({ texto: '📄 NFSe_2026_123.pdf', mediaUrl: PDF })).toBe(true);
    expect(pareceDocumentoFiscalParaAnexar({ texto: 'nota do dentista', mediaUrl: IMG })).toBe(true);
    expect(pareceDocumentoFiscalParaAnexar({ texto: '📄 boleto_escola.pdf', mediaUrl: PDF })).toBe(false);
    expect(
      pareceDocumentoFiscalParaAnexar({
        texto: '[Análise da imagem enviada pelo cliente: boleto bancário, linha digitável 1234]',
        mediaUrl: IMG,
      })
    ).toBe(false);
    expect(
      pareceDocumentoFiscalParaAnexar({
        texto: '[Análise da imagem enviada pelo cliente: cupom nota fiscal supermercado total R$ 80]',
        mediaUrl: IMG,
      })
    ).toBe(false);
    expect(pareceDocumentoFiscalParaAnexar({ texto: '📄 documento.pdf', mediaUrl: PDF })).toBe(false);
    expect(pareceDocumentoFiscalParaAnexar({ texto: 'nota do dentista', mediaUrl: null })).toBe(false);
  });
});

describe('Dados iniciais faltantes do cliente PF', () => {
  const completo = { empregoCargo: 'Analista', rendaMensal: 5000, qtdContasOuCartoes: 2, qtdContasFixas: 3 };

  it('lista o que falta na ordem da entrevista', () => {
    expect(listarDadosIniciaisFaltantesPf(completo)).toEqual([]);
    expect(
      listarDadosIniciaisFaltantesPf({ empregoCargo: '', rendaMensal: 0, qtdContasOuCartoes: 0, qtdContasFixas: 0 })
    ).toEqual(['ocupacao', 'renda', 'contas', 'contas_fixas']);
  });

  it('pergunta um dado por vez e ativa a etapa certa da entrevista', () => {
    const p = montarPedidoDadosFaltantesPf(['renda', 'contas_fixas']);
    expect(p.etapaOnboarding).toBe(2);
    expect(p.texto).toContain('renda mensal');
    expect(p.texto).toContain('contas fixas');

    const soFixas = montarPedidoDadosFaltantesPf(['contas_fixas']);
    expect(soFixas.etapaOnboarding).toBe(0);
    expect(soFixas.texto).toContain('vencimento');

    expect(montarPedidoDadosFaltantesPf([]).texto).toBe('');
  });

  it('a entrevista pula as perguntas já respondidas', () => {
    expect(proximaEtapaOnboardingPf({ ...completo, rendaMensal: 0 }, 1)).toBe(2);
    expect(proximaEtapaOnboardingPf({ ...completo, qtdContasOuCartoes: 0 }, 1)).toBe(3);
    expect(proximaEtapaOnboardingPf(completo, 1)).toBe(4);
    expect(proximaEtapaOnboardingPf({ ...completo, empregoCargo: '' }, 2)).toBe(4);
  });
});
