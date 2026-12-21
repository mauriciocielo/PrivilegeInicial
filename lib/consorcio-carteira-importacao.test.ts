import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  corrigirDocumentoPlanilha,
  diaDoMesPlanilha,
  documentoCpfCnpjValido,
  linhasDaMatrizPlanilha,
  normalizarTelefonePlanilha,
  parsearPlanilhaCarteiraConsorcio,
  sugerirGrupoWhatsappCliente,
} from './consorcio-carteira-pro';

// Dados fictícios (CPF 529.982.247-25 é o exemplo público de CPF válido)
function lerPlanilha(matriz: any[][]) {
  const ws = XLSX.utils.aoa_to_sheet(matriz);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Carteira');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const lido = XLSX.read(buf, { type: 'array' });
  const m = XLSX.utils.sheet_to_json<any[]>(lido.Sheets[lido.SheetNames[0]], { header: 1, defval: '', raw: true });
  return parsearPlanilhaCarteiraConsorcio(linhasDaMatrizPlanilha(m), 'Ademicon');
}

describe('importação da carteira por planilha', () => {
  it('acha o cabeçalho depois do título do relatório e lê números do Excel sem estragar', () => {
    const linhas = lerPlanilha([
      ['Relatório de carteira - Ademicon'],
      ['Emitido em 18/12/2026'],
      [],
      ['Nome do Consorciado', 'CPF', 'Celular', 'Grupo', 'Cota', 'Valor Crédito', 'Valor Parcela', 'Vencimento', 'Grupo WhatsApp'],
      ['Ana Teste Lima', 52998224725, '(46) 99999-0001', 1045, 88, 400000, 2450.5, 15, 'Consórcio Ana Lima'],
      ['Bruno Exemplo', '6074953910', '046999990002', '2020', '7', '150.000,00', '1.200,90', '10/01/2027', ''],
      ['Total', '', '', '', '', 550000, 3651.4, '', ''],
    ]);
    expect(linhas).toHaveLength(2);
    const [ana, bruno] = linhas;
    expect(ana.clienteNome).toBe('Ana Teste Lima');
    expect(ana.cpfCnpj).toBe('529.982.247-25');
    expect(ana.avisos).toEqual([]);
    expect(ana.telefone).toBe('46999990001');
    expect(ana.grupo).toBe('1045');
    expect(ana.cota).toBe('88');
    expect(ana.valorCarta).toBe(400000);
    expect(ana.valorParcela).toBe(2450.5);
    expect(ana.diaVencimento).toBe(15);
    expect(ana.grupoWhatsappNome).toBe('Consórcio Ana Lima');
    expect(ana.linhaPlanilha).toBe(5);

    // CPF que o Excel guardou como número perdeu o zero da frente
    expect(bruno.cpfCnpj).toBe('060.749.539-10');
    expect(bruno.telefone).toBe('46999990002');
    expect(bruno.valorCarta).toBe(150000);
    expect(bruno.valorParcela).toBe(1200.9);
    expect(bruno.diaVencimento).toBe(10);
    expect(bruno.grupoWhatsappNome).toBeUndefined();
  });

  it('coluna "Grupo WhatsApp" sozinha não vira o grupo do consórcio nem o telefone', () => {
    const linhas = lerPlanilha([
      ['Cliente', 'Grupo WhatsApp'],
      ['Carla Ficticia Souza', 'Carla Souza - Cotas'],
    ]);
    expect(linhas[0].grupo).toBe('');
    expect(linhas[0].telefone).toBe('');
    expect(linhas[0].grupoWhatsappNome).toBe('Carla Souza - Cotas');
    expect(linhas[0].avisos?.[0]).toMatch(/Sem CPF/);
  });

  it('avisa CPF com dígito errado e telefone sem DDD', () => {
    const linhas = lerPlanilha([
      ['Cliente', 'CPF', 'Telefone'],
      ['Diego Teste', '529.982.247-26', '99990003'],
    ]);
    expect(linhas[0].avisos).toEqual(['CPF/CNPJ com dígito inválido, confira', 'Telefone sem DDD ou incompleto']);
  });

  it('sem coluna de nome não importa nada', () => {
    expect(lerPlanilha([['CPF', 'Grupo'], ['52998224725', '1045']])).toEqual([]);
  });

  it('funções auxiliares', () => {
    expect(documentoCpfCnpjValido('52998224725')).toBe(true);
    expect(documentoCpfCnpjValido('11111111111')).toBe(false);
    expect(documentoCpfCnpjValido('33.000.167/0001-01')).toBe(true);
    expect(corrigirDocumentoPlanilha('6074953910')).toBe('06074953910');
    expect(corrigirDocumentoPlanilha('3000167000101')).toBe('03000167000101');
    expect(normalizarTelefonePlanilha('+55 (46) 99999-0001')).toBe('5546999990001');
    expect(normalizarTelefonePlanilha('046999990001')).toBe('46999990001');
    expect(diaDoMesPlanilha('15/03/2027', 10)).toBe(15);
    expect(diaDoMesPlanilha(46037, 10)).toBe(15); // 15/01/2026 como número de série do Excel
    expect(diaDoMesPlanilha('', 10)).toBe(10);
    expect(diaDoMesPlanilha(45, 10)).toBe(10);
  });
});

describe('vínculo automático do grupo do WhatsApp', () => {
  const grupos = [
    { jid: '1@g.us', nome: 'Consórcio Ana Lima' },
    { jid: '2@g.us', nome: 'Bruno Exemplo - Ademicon' },
    { jid: '3@g.us', nome: 'Família Souza' },
    { jid: '4@g.us', nome: 'Carla Souza Cotas' },
    { jid: '5@g.us', nome: 'Carla Mendes' },
    { jid: '6@g.us', nome: 'Karen' },
  ];

  it('acha pelo nome e sobrenome do cliente', () => {
    expect(sugerirGrupoWhatsappCliente('Ana Teste Lima', grupos)?.jid).toBe('1@g.us');
    expect(sugerirGrupoWhatsappCliente('Bruno Exemplo', grupos)?.jid).toBe('2@g.us');
    expect(sugerirGrupoWhatsappCliente('Carla Ficticia Souza', grupos)?.jid).toBe('4@g.us');
  });

  it('usa o nome do grupo escrito na planilha', () => {
    expect(sugerirGrupoWhatsappCliente('Qualquer Nome', grupos, 'carla mendes')?.jid).toBe('5@g.us');
  });

  it('na dúvida não vincula', () => {
    // Só o sobrenome bate ("Souza") e o primeiro nome não: nenhum grupo
    expect(sugerirGrupoWhatsappCliente('Pedro Souza', grupos)).toBeNull();
    // Só o primeiro nome, e há dois grupos "Carla ..."
    expect(sugerirGrupoWhatsappCliente('Carla', grupos)).toBeNull();
    // Nome único só casa com grupo que tenha só esse nome
    expect(sugerirGrupoWhatsappCliente('Karen', grupos)?.jid).toBe('6@g.us');
    expect(sugerirGrupoWhatsappCliente('Ana', grupos)).toBeNull();
    expect(sugerirGrupoWhatsappCliente('Ana Lima', [])).toBeNull();
  });
});
