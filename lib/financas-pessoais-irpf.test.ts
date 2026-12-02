import { describe, expect, it } from 'vitest';
import {
  avaliarDespesaDedutivelIrpf,
  montarPedidoDocumentoIrpf,
  pareceDocumentoFiscalParaAnexar,
} from './financas-pessoais-irpf';
import {
  listarDadosIniciaisFaltantesPf,
  montarPedidoDadosFaltantesPf,
  pareceRespostaContasOnboarding,
  pareceRespostaOcupacaoOnboarding,
  pareceRespostaRendaOnboarding,
  proximaEtapaOnboardingPf,
} from './financas-pessoais-parametrizacao';
import {
  interpretarEdicaoUltimoLancamento,
  interpretarRespostaCategoria,
  limparDescricaoLancamento,
} from './financas-pessoais';

describe('Categoria das contas fixas em "Outros"', () => {
  it('entende número, nome, palavra que indica categoria e categoria nova', () => {
    expect(interpretarRespostaCategoria('7')).toBe('Compras');
    expect(interpretarRespostaCategoria('saude')).toBe('Saúde');
    expect(interpretarRespostaCategoria('Categoria: lazer')).toBe('Lazer');
    expect(interpretarRespostaCategoria('mercado')).toBe('Alimentação');
    expect(interpretarRespostaCategoria('beleza')).toBe('Beleza');
  });

  it('não trata outras mensagens como resposta', () => {
    expect(interpretarRespostaCategoria('Gastei 50 no mercado')).toBeNull();
    expect(interpretarRespostaCategoria('qual o meu saldo?')).toBeNull();
    expect(interpretarRespostaCategoria('ok')).toBeNull();
    expect(interpretarRespostaCategoria('pular')).toBeNull();
  });
});
import { aplicarDescontoCupom, precosAssinaturaPf } from './financas-pessoais-assinaturas';

describe('Cupom no plano mensal', () => {
  it('calcula desconto percentual e fixo por cobrança', () => {
    expect(aplicarDescontoCupom(39.9, 'percentual', 20)).toEqual({ desconto: 7.98, valorFinal: 31.92 });
    expect(aplicarDescontoCupom(39.9, 'fixo', 10)).toEqual({ desconto: 10, valorFinal: 29.9 });
    expect(aplicarDescontoCupom(39.9, 'fixo', 100)).toEqual({ desconto: 39.9, valorFinal: 0 });
  });

  it('cobra a mensalidade com cupom só de quem tem cupom no mensal', () => {
    expect(precosAssinaturaPf(null)).toEqual({ valorMensal: 39.9, valorAnual: 358.8 });
    expect(
      precosAssinaturaPf({ cupom_codigo: 'LEO20', valor_renovacao: 358.8, valor_mensal_cupom: 31.92 })
    ).toEqual({ valorMensal: 31.92, valorAnual: 358.8 });
    expect(
      precosAssinaturaPf({ cupom_codigo: 'ANUAL10', valor_renovacao: 322.92, valor_mensal_cupom: 0 })
    ).toEqual({ valorMensal: 39.9, valorAnual: 322.92 });
    // Sem código de cupom, valores gravados não dão desconto
    expect(precosAssinaturaPf({ cupom_codigo: '', valor_mensal_cupom: 10 })).toEqual({ valorMensal: 39.9, valorAnual: 358.8 });
  });
});

describe('Entrevista de boas-vindas não engole outros pedidos', () => {
  it('pedido de edição não vira ocupação (caso real da Claudete)', () => {
    expect(pareceRespostaOcupacaoOnboarding('editar o lançamento para mercado')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('Quanto gastei este mês?')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('ok')).toBe(false);
    expect(pareceRespostaOcupacaoOnboarding('Sou CLT, analista na Cresol')).toBe(true);
    expect(pareceRespostaOcupacaoOnboarding('Tenho uma loja MEI')).toBe(true);
    expect(pareceRespostaOcupacaoOnboarding('Professora')).toBe(true);
  });

  it('gasto com valor não vira renda e texto qualquer não vira lista de bancos', () => {
    expect(pareceRespostaRendaOnboarding('Mercado 500')).toBe(false);
    expect(pareceRespostaRendaOnboarding('Ganho 4.500 todo dia 5')).toBe(true);
    expect(pareceRespostaRendaOnboarding('6 mil')).toBe(true);
    expect(pareceRespostaContasOnboarding('editar o lançamento')).toBe(false);
    expect(pareceRespostaContasOnboarding('Conta Nubank e Cartão Itaú')).toBe(true);
    expect(pareceRespostaContasOnboarding('Não uso cartão')).toBe(true);
  });
});

describe('Editar o último lançamento pelo WhatsApp', () => {
  it('troca descrição e categoria', () => {
    expect(interpretarEdicaoUltimoLancamento('editar o lançamento para mercado')).toEqual({
      campo: 'descricao',
      descricao: 'Mercado',
      categoria: 'Alimentação',
    });
  });

  it('troca valor, forma de pagamento e categoria', () => {
    expect(interpretarEdicaoUltimoLancamento('corrige o último gasto pra 60,50')).toEqual({ campo: 'valor', valor: 60.5 });
    expect(interpretarEdicaoUltimoLancamento('muda para crédito')).toEqual({
      campo: 'forma',
      formaPagamento: 'Cartão de Crédito',
    });
    expect(interpretarEdicaoUltimoLancamento('altera a categoria para saúde')).toEqual({ campo: 'categoria', categoria: 'Saúde' });
    expect(interpretarEdicaoUltimoLancamento('altera a categoria para farmácia')).toEqual({ campo: 'categoria', categoria: 'Saúde' });
  });

  it('ignora frases que não falam de lançamento', () => {
    expect(interpretarEdicaoUltimoLancamento('atualiza para o plano anual')).toBeNull();
    expect(interpretarEdicaoUltimoLancamento('mudar de ideia')).toBeNull();
    expect(interpretarEdicaoUltimoLancamento('Gastei 50 no mercado')).toBeNull();
  });

  it('tira o valor da descrição', () => {
    expect(limparDescricaoLancamento('50,00 combustivel')).toBe('Combustivel');
    // A forma de pagamento e a conta já ficam em campos próprios
    expect(limparDescricaoLancamento('Almoço R$ 45 no pix')).toBe('Almoço');
    expect(limparDescricaoLancamento('1.250,00')).toBe('');
    expect(limparDescricaoLancamento('Gastei 98 no pix')).toBe('');
    expect(limparDescricaoLancamento('Gastei 10 reais em alimentação')).toBe('Alimentação');
    expect(limparDescricaoLancamento('Paguei 85 no mercado pela Conta Sicredi')).toBe('Mercado');
    expect(limparDescricaoLancamento('Comprei 120 de ração no cartão de crédito')).toBe('Ração');
  });
});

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
