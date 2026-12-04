import { describe, expect, it } from 'vitest';
import { mesmoNumeroWhatsapp, pareceAtendimentoAutomatico } from './whatsapp-antiloop';
import { extrairListaLancamentos } from './leo-lista-lancamentos';

const MENU_URA =
  'Olá, tudo bem? \nVocê está falando com a Privilege Assessoria Contábil!\n\nPara iniciarmos seu atendimento, escolha a opção que melhor atende a sua necessidade neste momento:\n\n1 - Departamento Contábil\n2 - Fiscal (Notas Fiscais/Tributos)\n3 - RH - Recursos Humanos\n4 - Legalização / Licitação / Cadastro / Certificados\n5 - Imposto de Renda Pessoa Física\n6 - Financeiro / Administrativo\n7 - Consultoria \n\n';

describe('Trava robô × robô (caso 04/12/2026)', () => {
  it('reconhece URA e menu automático', () => {
    expect(pareceAtendimentoAutomatico(MENU_URA)).toBe(true);
    expect(pareceAtendimentoAutomatico('Desculpe! Não entendi sua resposta. Vamos tentar novamente! Escolha uma opção válida.')).toBe(true);
    expect(pareceAtendimentoAutomatico('1 - Vendas\n2 - Suporte\n3 - Financeiro')).toBe(true);
  });
  it('não confunde cliente de verdade', () => {
    expect(pareceAtendimentoAutomatico('Boa tarde, preciso da nota do mês')).toBe(false);
    expect(pareceAtendimentoAutomatico('1 - Mercado 50\n2 - Uber 20\n3 - Farmácia 35')).toBe(false);
    expect(pareceAtendimentoAutomatico('8,96 de Uber\n7,93 de uber\n15,35 do mercado')).toBe(false);
    expect(pareceAtendimentoAutomatico('10')).toBe(false);
  });
  it('menu numerado não vira lista de gastos', () => {
    expect(extrairListaLancamentos(MENU_URA)).toBeNull();
    expect(extrairListaLancamentos('1 - Mercado 50\n2 - Uber 20')?.itens.map((i) => i.valor)).toEqual([50, 20]);
  });
  it('compara o número de gestão com e sem 55', () => {
    expect(mesmoNumeroWhatsapp('554699048990', '5546999048990')).toBe(true);
    expect(mesmoNumeroWhatsapp('46999048990', '5546999048990')).toBe(true);
    expect(mesmoNumeroWhatsapp('5511999048990', '5546999048990')).toBe(false);
    expect(mesmoNumeroWhatsapp('554684137028', '5546999048990')).toBe(false);
  });
});
