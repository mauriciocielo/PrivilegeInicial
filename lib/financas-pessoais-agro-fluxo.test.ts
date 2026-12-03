import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({
  animais: [] as any[],
  pesagens: [] as any[],
  leite: [] as any[],
  lancamentos: [] as any[],
  eventosRebanho: [] as any[],
  safras: [] as any[],
  propriedades: [] as any[],
  config: [] as any[],
  generateTextMock: vi.fn(async () => ({ text: null as string | null })),
}));

vi.mock('./prisma', () => ({
  default: {
    $executeRawUnsafe: vi.fn(async (sql: string, ...args: any[]) => {
      const s = sql.trim().replace(/\s+/g, ' ');
      if (/^INSERT INTO financas_pessoais_agro_animais/i.test(s)) {
        store.animais.push({
          id: args[0],
          owner_key: args[1],
          user_id: args[2],
          propriedade_id: args[3],
          safra_id: args[4],
          brinco: args[5],
          nome: args[6],
          especie: args[7],
          categoria: args[8],
          raca: args[9],
          sexo: args[10],
          quantidade_cabecas: args[11],
          data_nascimento: args[12],
          peso_atual_kg: args[13],
          pai_ou_touro: args[14],
          mae_brinco: args[15],
          sisbov: args[16],
          pasto_ou_lote: args[17],
          situacao: 'ativo',
          data_situacao: args[18],
          numero_gta_saida: '',
          valor_aquisicao: args[19],
          valor_venda: 0,
          observacoes: args[20],
        });
      } else if (/^INSERT INTO financas_pessoais_agro_pesagens/i.test(s)) {
        store.pesagens.push({
          id: args[0],
          owner_key: args[1],
          user_id: args[2],
          animal_id: args[3],
          identificacao_animal: args[4],
          data_pesagem: args[5],
          peso_kg: args[6],
          quantidade_cabecas: args[7],
          observacao: args[8] || '',
        });
      } else if (/^UPDATE financas_pessoais_agro_animais SET peso_atual_kg/i.test(s)) {
        const a = store.animais.find((x) => x.id === args[0]);
        if (a) a.peso_atual_kg = args[1];
      } else if (/^INSERT INTO financas_pessoais_agro_leite/i.test(s)) {
        store.leite.push({
          id: args[0],
          owner_key: args[1],
          user_id: args[2],
          propriedade_id: args[3],
          safra_id: args[4],
          data: args[5],
          periodo: args[6],
          tipo_registro: args[7],
          litros: args[8],
          vacas_lactacao: args[9],
          preco_litro: args[10],
          valor_venda: args[11],
          laticinio: args[12],
          observacao: args[18] || '',
        });
      } else if (/^INSERT INTO financas_pessoais_agro_lancamentos/i.test(s)) {
        store.lancamentos.push({
          id: args[0],
          owner_key: args[1],
          user_id: args[2],
          propriedade_id: args[3],
          safra_id: args[4],
          lancamento_pf_id: args[5],
          tipo: args[6],
          categoria: args[7],
          classificacao_lcdpr: args[8],
          tipo_doc_fiscal: args[9],
          numero_doc: args[10],
          cpf_cnpj_contraparte: args[11],
          quantidade: args[12],
          unidade: args[13],
          valor_unitario: args[14],
          valor_total: args[15],
          data: args[16],
          descricao: args[17],
          forma_pagamento: args[18],
          status: args[19],
          dedutivel_lcdpr: args[20],
        });
      } else if (/^INSERT INTO financas_pessoais_agro_rebanho_eventos/i.test(s)) {
        store.eventosRebanho.push({
          id: args[0],
          owner_key: args[1],
          user_id: args[2],
          propriedade_id: args[3],
          safra_id: args[4],
          identificacao_animal: args[5],
          tipo_evento: args[6],
          data_evento: args[7],
          data_liberacao: args[8],
          dias_carencia: args[9],
          numero_gta: args[10],
          observacao: args[11],
          status: 'ativo',
        });
      }
      return 1;
    }),
    $queryRawUnsafe: vi.fn(async (sql: string, ...args: any[]) => {
      const s = sql.trim().replace(/\s+/g, ' ');
      if (/FROM financas_pessoais_agro_animais/i.test(s)) {
        return [...store.animais];
      }
      if (/FROM financas_pessoais_agro_pesagens/i.test(s)) {
        const filtered = args[0] && !Array.isArray(args[0])
          ? store.pesagens.filter((p) => p.animal_id === args[0])
          : store.pesagens;
        return [...filtered];
      }
      if (/FROM financas_pessoais_agro_leite/i.test(s)) {
        return [...store.leite];
      }
      if (/FROM financas_pessoais_agro_lancamentos/i.test(s)) {
        return [...store.lancamentos];
      }
      if (/FROM financas_pessoais_agro_rebanho_eventos/i.test(s)) {
        return [...store.eventosRebanho];
      }
      if (/FROM financas_pessoais_agro_safras/i.test(s)) {
        return [...store.safras];
      }
      if (/FROM financas_pessoais_agro_propriedades/i.test(s)) {
        return [...store.propriedades];
      }
      if (/FROM financas_pessoais_agro_config/i.test(s)) {
        return [...store.config];
      }
      return [];
    }),
  },
}));

vi.mock('./ai-provider', () => ({
  generateText: store.generateTextMock,
}));

vi.mock('./whatsapp-premium-plus', () => ({
  lerImagemComVision: vi.fn(async () => null),
}));

vi.mock('./leo-premium-dia', () => ({
  climaDeHoje: vi.fn(async () => null),
}));

import { processarComandoAgroWhatsApp } from './financas-pessoais-agro';

describe('Fluxo End-to-End WhatsApp Agro (mock DB & envio)', () => {
  beforeEach(() => {
    store.animais.length = 0;
    store.pesagens.length = 0;
    store.leite.length = 0;
    store.lancamentos.length = 0;
    store.eventosRebanho.length = 0;
    store.safras.length = 0;
    store.propriedades.length = 0;
    store.config.length = 0;
    store.generateTextMock.mockReset();
    store.generateTextMock.mockResolvedValue({ text: null });
  });

  it('executa fluxo completo: XML sem legenda -> cadastro/pesagem GMD -> ordenha auto-vacas + IN 77 -> trava operacional -> envio .ZIP', async () => {
    const mensagens: Array<{ texto: string; media?: any }> = [];
    const enviarMensagem = async (_jid: string, texto: string, media?: any) => {
      mensagens.push({ texto, media });
    };

    // 1) XML NF-e encaminhado SEM texto de legenda
    const xmlNfe = `
      <nfeProc><NFe><infNFe Id="NFe41260612345678000199550010000045211234567890">
        <ide><nNF>4521</nNF><dhEmi>2026-06-15T10:00:00-03:00</dhEmi></ide>
        <emit><CNPJ>12345678000199</CNPJ><xNome>COOPERATIVA RURAL SUL</xNome></emit>
        <det><prod><xProd>ADUBO NPK 08-20-20</xProd><qCom>5.00</qCom><uCom>TON</uCom><vProd>18500.00</vProd></prod></det>
        <total><ICMSTot><vNF>18500.00</vNF></ICMSTot></total>
      </infNFe></NFe></nfeProc>`;
    const okXml = await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: '',
      mediaUrl: `data:application/xml;base64,${Buffer.from(xmlNfe, 'utf8').toString('base64')}`,
      fileName: 'nota4521.xml',
      enviarMensagem,
    });
    expect(okXml).toBe(true);
    expect(store.lancamentos).toHaveLength(1);
    expect(store.lancamentos[0].numero_doc).toBe('4521');
    expect(store.lancamentos[0].valor_total).toBe(18500);
    expect(mensagens.at(-1)?.texto).toContain('XML NF-e/NFP-e lido');

    // 2) Cadastro de vaca em lactação e pesagem com evolução
    await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: 'Cadastrei vaca Mimosa brinco 104 holandesa 580 kg SISBOV BR778899',
      enviarMensagem,
    });
    expect(store.animais).toHaveLength(1);
    expect(store.animais[0].sisbov).toBe('BR778899');
    expect(store.pesagens).toHaveLength(1);

    await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: 'Pesei brinco 104 deu 610 kg',
      enviarMensagem,
    });
    expect(store.pesagens).toHaveLength(2);
    expect(mensagens.at(-1)?.texto).toContain('+30 kg');
    expect(mensagens.at(-1)?.texto).toContain('GMD:');

    // 3) Carência IN 77 ativa + Ordenha SEM informar nº de vacas -> puxa automaticamente do Rebanho e alerta descarte!
    await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: 'Vaca Mimosa em antibiótico 5 dias de carência',
      enviarMensagem,
    });
    expect(store.eventosRebanho).toHaveLength(1);

    await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: 'Ordenha hoje 32 litros',
      enviarMensagem,
    });
    expect(store.leite).toHaveLength(1);
    expect(store.leite[0].vacas_lactacao).toBe(1);
    expect(mensagens.at(-1)?.texto).toContain('do rebanho');
    expect(mensagens.at(-1)?.texto).toContain('IN MAPA 77');

    // 4) Perfil operacional (peão) NÃO pode exportar dossiê financeiro nem excluir registros
    await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999112233',
      sendJid: '5546999112233@s.whatsapp.net',
      texto: 'Baixar dossiê contador agro 2026',
      apenasOperacional: true,
      enviarMensagem,
    });
    expect(mensagens.at(-1)?.media).toBeUndefined();
    expect(mensagens.at(-1)?.texto).toContain('Acesso operacional');

    // 5) Gestor solicita Dossiê .ZIP no WhatsApp -> envia documento ZIP real!
    await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: 'Baixar dossiê contador agro 2026',
      enviarMensagem,
    });
    expect(mensagens.at(-1)?.media?.mediaType).toBe('document');
    expect(mensagens.at(-1)?.media?.mimeType).toBe('application/zip');
    expect(mensagens.at(-1)?.media?.fileName).toBe('Dossie_Agro_Contador_2026.zip');

    // 6) Fallback IA para frase rural livre fora de regex
    store.generateTextMock.mockResolvedValueOnce({
      text: JSON.stringify({
        kind: 'cadastro_animal',
        ehNascimento: false,
        brinco: '555',
        nome: 'Lote Frentes',
        especie: 'bovino_leite',
        categoria: 'novilha',
        raca: 'Girolando',
        sexo: 'F',
        quantidadeCabecas: 5,
        pesoKg: 290,
        pastoOuLote: 'Pasto Frente',
        valorAquisicao: 0,
      }),
    });
    const okIa = await processarComandoAgroWhatsApp({
      ownerKey: 'phone:99998888',
      allKeys: ['phone:99998888'],
      cleanPhone: '5546999998888',
      sendJid: '5546999998888@s.whatsapp.net',
      texto: 'Seu Pedro trouxe cinco novilha girolando pro pasto da frente pesando uns duzentos e noventa quilos brinco quinhentos e cinquenta e cinco',
      enviarMensagem,
    });
    expect(okIa).toBe(true);
    expect(store.animais).toHaveLength(2);
    expect(store.animais[1].quantidade_cabecas).toBe(5);
  });
});
