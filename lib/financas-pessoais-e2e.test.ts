import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
import db from './prisma';
import {
  ensureFinancasPessoaisTables,
  processarComandoFinancasPessoaisWhatsApp,
} from './financas-pessoais';
import { ensureFinancasPremiumTables } from './financas-pessoais-premium';
import { ensureFinancasAssinaturasTable } from './financas-pessoais-assinaturas';
import { ensureFinancasWealthTables } from './financas-pessoais-wealth';
import { ensureFinancasAssessorTables } from './financas-pessoais-assessor';
import { GET as getPf, POST as postPf, PATCH as patchPf, DELETE as deletePf } from '../app/api/financas-pessoais/route';
import { GET as getPremium, POST as postPremium, DELETE as deletePremium } from '../app/api/financas-pessoais/premium/route';
import { GET as getWealth, POST as postWealth } from '../app/api/financas-pessoais/wealth/route';
import { GET as getAssessor, POST as postAssessor } from '../app/api/financas-pessoais/assessor/route';
import { GET as getPerfil, PUT as putPerfil } from '../app/api/financas-pessoais/perfil/route';
import { POST as postMeta } from '../app/api/financas-pessoais/metas/route';

// Banco remoto (Railway): cada etapa leva vários segundos, o limite padrão de 5 s derruba o teste
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const TEST_USER_ID = `e2e_user_${crypto.randomUUID().slice(0, 8)}`;
const TEST_PHONE_DIGITS = `554699${String(Math.floor(1000000 + Math.random() * 8999999))}`;
const TEST_ULT8 = TEST_PHONE_DIGITS.slice(-8);
const TEST_OWNER_KEY = `phone:${TEST_ULT8}`;
const TEST_EMAIL = `${TEST_USER_ID}@teste-e2e.privilege.local`;
const TEST_MES = new Date().toISOString().slice(0, 7);
const TEST_HOJE = new Date().toISOString().slice(0, 10);

vi.mock('./api-auth', () => ({
  requireAuth: vi.fn(async () => ({
    session: {
      userId: TEST_USER_ID,
      email: TEST_EMAIL,
      role: 'cliente',
      empresaIds: [],
      whatsappScope: 'none',
    },
    error: null,
  })),
}));

vi.mock('./sentry-helper', () => ({
  captureError: vi.fn(),
}));

async function testarBancoDisponivel(): Promise<boolean> {
  try {
    await db.$queryRawUnsafe('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

const DB_DISPONIVEL = await testarBancoDisponivel();

describe.skipIf(!DB_DISPONIVEL)('Testes Reais E2E — Todos os Campos da API + Fluxo Completo no WhatsApp', () => {
  beforeAll(async () => {
    await Promise.all([
      ensureFinancasPessoaisTables(),
      ensureFinancasPremiumTables(),
      ensureFinancasAssinaturasTable(),
      ensureFinancasWealthTables(),
      ensureFinancasAssessorTables(),
    ]);

    await db.user.create({
      data: {
        id: TEST_USER_ID,
        name: 'Teste E2E Privilege',
        email: TEST_EMAIL,
        password: 'hash_teste_e2e_nao_usado',
        role: 'cliente',
        phone: TEST_PHONE_DIGITS,
        empresaIds: [],
        allowedRoutes: ['/cliente/dashboard3', '/cliente/financas-pessoais'],
      },
    });

    await db.$executeRawUnsafe(
      `INSERT INTO financas_pessoais_assinaturas
        (id, user_id, nome, email, phone, plano, valor_mensal, status, valido_ate, origem, onboarding_etapa, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'trial_7d', 0, 'trial', '2027-12-31', 'e2e_test', 1, NOW(), NOW())`,
      crypto.randomUUID(),
      TEST_USER_ID,
      'Teste E2E Privilege',
      TEST_EMAIL,
      TEST_PHONE_DIGITS
    );
  }, 30000);

  afterAll(async () => {
    const keys = [TEST_OWNER_KEY, `user:${TEST_USER_ID}`];
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lancamentos WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_recorrencias WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_metas WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_sonhos WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_regras_cat WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_memoria_ia WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_contas_bancarias WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_recebiveis_pj WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_cartoes WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_patrimonio WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_dividas WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lembretes WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_documentos WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_lista_compras WHERE owner_key = ANY($1::text[])`, keys).catch(() => {});
    await db.$executeRawUnsafe(`DELETE FROM financas_pessoais_assinaturas WHERE user_id = $1`, TEST_USER_ID).catch(() => {});
    await db.user.delete({ where: { id: TEST_USER_ID } }).catch(() => {});
  }, 30000);

  // Helper para enviar mensagem real ao bot WhatsApp e capturar todas as respostas enviadas
  async function enviarWhats(
    text: string,
    extra?: { mediaUrl?: string | null; fileName?: string | null }
  ): Promise<{ tratado: boolean; respostas: Array<{ texto: string; media?: any }> }> {
    const respostas: Array<{ texto: string; media?: any }> = [];
    const tratado = await processarComandoFinancasPessoaisWhatsApp({
      sendJid: `${TEST_PHONE_DIGITS}@s.whatsapp.net`,
      cleanPhone: TEST_PHONE_DIGITS,
      text,
      mediaUrl: extra?.mediaUrl ?? null,
      fileName: extra?.fileName ?? null,
      enviarMensagem: async (_jid, texto, media) => {
        respostas.push({ texto, media });
      },
    });
    return { tratado, respostas };
  }

  it('1. WhatsApp Onboarding Conversacional (3 etapas: Emprego -> Salário -> Contas/Cartões)', async () => {
    const r1 = await enviarWhats('Sou empresário MEI, tenho uma oficina de elétrica');
    expect(r1.tratado).toBe(true);
    expect(r1.respostas[0]?.texto).toContain('renda mensal');

    const r2 = await enviarWhats('Meu pró-labore é 5.500 todo dia 5');
    expect(r2.tratado).toBe(true);
    expect(r2.respostas[0]?.texto).toContain('5.500,00');
    expect(r2.respostas[0]?.texto).toMatch(/Contas Correntes|Cartões/i);

    const r3 = await enviarWhats('Uso Conta Cresol, Conta Sicredi e Cartão Bradesco');
    expect(r3.tratado).toBe(true);
    expect(r3.respostas[0]?.texto).toContain('100% configurado');
    expect(r3.respostas[0]?.texto).toContain('Conta Cresol');
    expect(r3.respostas[0]?.texto).toContain('Conta Sicredi');
    expect(r3.respostas[0]?.texto).toContain('Cartão Bradesco');
  });

  it('2. WhatsApp: Lista de Contas Fixas (caso real Yasmin + Boleto/PIX/Crediário/Parcelas) + Editar + Baixa sem duplicar', async () => {
    const lista = [
      'Moto - 370 boleto Conta Cresol 8x',
      'Álbum - 184 pix',
      'Penteadeira - 476 crediário faltam 5 parcelas',
      'Academia - 100',
      'Netflix - 30 Cartão Bradesco',
      'Seguro de vida -',
      'Todos com vencimentos pra dia 10',
    ].join('\n');

    const rLista = await enviarWhats(lista);
    expect(rLista.tratado).toBe(true);
    expect(rLista.respostas[0]?.texto).toContain('5 conta(s) fixa(s)');
    expect(rLista.respostas[0]?.texto).toContain('Seguro de vida');
    expect(rLista.respostas[0]?.texto).toContain('faltam 8x');

    // Consulta "O que falta pagar esse mês?"
    const rFalta = await enviarWhats('O que falta pagar esse mês?');
    expect(rFalta.tratado).toBe(true);
    expect(rFalta.respostas[0]?.texto).toContain('Moto');
    expect(rFalta.respostas[0]?.texto).toContain('Penteadeira');

    // Dar baixa sem duplicar e decrementar parcela (8x -> 7x)
    const rBaixa = await enviarWhats('Paguei a Moto no pix pela Conta Cresol');
    expect(rBaixa.tratado).toBe(true);
    expect(rBaixa.respostas[0]?.texto).toContain('Baixa confirmada (sem duplicar)');
    expect(rBaixa.respostas[0]?.texto).toContain('faltam *7 parcela(s)*');

    // Editar valor e vencimento de conta fixa
    const rEdVal = await enviarWhats('Muda o valor da academia fixa para 119,90');
    expect(rEdVal.tratado).toBe(true);
    expect(rEdVal.respostas[0]?.texto).toContain('119,90');

    const rEdVenc = await enviarWhats('Muda o vencimento da academia para dia 15');
    expect(rEdVenc.tratado).toBe(true);
    expect(rEdVenc.respostas[0]?.texto).toContain('dia 15');

    // Remover conta fixa
    const rDel = await enviarWhats('Remove a Netflix das minhas contas fixas');
    expect(rDel.tratado).toBe(true);
    expect(rDel.respostas[0]?.texto).toContain('removida');
  });

  it('3. WhatsApp: Gasto Dedutível IRPF pede NFS-e + Anexa PDF automaticamente + Gasto Farmácia NÃO dedutível', async () => {
    const rMed = await enviarWhats('Paguei 350 de consulta no dentista no pix pela Conta Cresol');
    expect(rMed.tratado).toBe(true);
    const txtMed = rMed.respostas.map((r) => r.texto).join('\n');
    expect(txtMed).toContain('350,00');
    expect(txtMed).toContain('Conta Cresol');
    expect(txtMed).toContain('Pasta IRPF');
    expect(txtMed).toContain('NFS-e');

    // Envia PDF da NFS-e logo em seguida — deve anexar ao lançamento do dentista sem duplicar!
    const fakePdf = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 fake nfse').toString('base64')}`;
    const rAnexo = await enviarWhats('NFSe_Dentista_350.pdf', {
      mediaUrl: fakePdf,
      fileName: 'NFSe_Dentista_350.pdf',
    });
    expect(rAnexo.tratado).toBe(true);
    expect(rAnexo.respostas[0]?.texto).toMatch(/anexad|Pasta IRPF/i);

    // Farmácia não é dedutível
    const rFarm = await enviarWhats('Gastei 85 na farmácia no Cartão Bradesco');
    expect(rFarm.tratado).toBe(true);
    expect(rFarm.respostas[0]?.texto).toContain('Cartão Bradesco');
    expect(rFarm.respostas[0]?.texto).not.toContain('Despesa dedutível no IRPF');
  });

  it('4. WhatsApp: Contas Correntes, Transferência, Modo Pequeno Empresário (PJ), Fiado, Pix EMV, Limite MEI e Dossiê PDF', async () => {
    const rTransf = await enviarWhats('Transferi 500 da Conta Sicredi pra Conta Cresol');
    expect(rTransf.tratado).toBe(true);
    expect(rTransf.respostas[0]?.texto).toContain('Transferência entre contas');

    const rSaldoContas = await enviarWhats('Quanto tenho em cada conta?');
    expect(rSaldoContas.tratado).toBe(true);
    expect(rSaldoContas.respostas[0]?.texto).toContain('Conta Cresol');
    expect(rSaldoContas.respostas[0]?.texto).toContain('Conta Sicredi');

    // Modo PJ: Despesa da empresa + Retirada de sócio + Venda a prazo + Baixa do cliente
    const rPjDesp = await enviarWhats('PJ: paguei 450 de fornecedor pela Conta Sicredi');
    expect(rPjDesp.tratado).toBe(true);
    expect(rPjDesp.respostas[0]?.texto).toContain('Empresa (PJ');

    const rRet = await enviarWhats('Tirei 2000 da empresa pra minha conta pessoal');
    expect(rRet.tratado).toBe(true);
    expect(rRet.respostas[0]?.texto).toContain('Retirada de Sócio (PJ → PF)');

    const rChave = await enviarWhats('Minha chave pix da empresa é 46999800010');
    expect(rChave.tratado).toBe(true);
    expect(rChave.respostas[0]?.texto).toContain('46999800010');

    const rFiado = await enviarWhats('Vendi 850 pro Marcos pra receber dia 20 referente a instalacao');
    expect(rFiado.tratado).toBe(true);
    expect(rFiado.respostas[0]?.texto).toContain('Marcos');
    expect(rFiado.respostas.length).toBeGreaterThanOrEqual(2);

    const rQuemDeve = await enviarWhats('Quem me deve?');
    expect(rQuemDeve.tratado).toBe(true);
    expect(rQuemDeve.respostas[0]?.texto).toContain('Marcos');

    const rPagouCli = await enviarWhats('O Marcos me pagou na Conta Cresol');
    expect(rPagouCli.tratado).toBe(true);
    expect(rPagouCli.respostas[0]?.texto).toContain('Recebimento de cliente confirmado');

    const rMei = await enviarWhats('Como está meu limite MEI?');
    expect(rMei.tratado).toBe(true);
    expect(rMei.respostas[0]?.texto).toContain('81.000,00');
    expect(rMei.respostas[0]?.texto).toContain('144.913,41');

    const rDossie = await enviarWhats('Fechar mês da empresa');
    expect(rDossie.tratado).toBe(true);
    expect(rDossie.respostas[0]?.media?.mimeType).toBe('application/pdf');
    expect(String(rDossie.respostas[0]?.media?.mediaUrl || '')).toContain('data:application/pdf;base64,');

    const rResumoEmp = await enviarWhats('Resumo da empresa');
    expect(rResumoEmp.tratado).toBe(true);
    expect(rResumoEmp.respostas[0]?.texto).toContain('Faturamento recebido');
  });

  it('5. API REST Real — Lançamentos em TODOS os campos (Finanças, Premium, Wealth, Assessor, Metas, Perfil LGPD)', async () => {
    // 5.1 POST /api/financas-pessoais com todos os campos (incluindo contaOuCartao, status, dedutivelIrpf e comprovante)
    const reqPostPf = new Request('http://localhost/api/financas-pessoais', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'despesa',
        valor: 420.5,
        categoria: 'Saúde',
        formaPagamento: 'PIX',
        contaOuCartao: 'Conta Cresol',
        descricao: 'Consulta Cardiologista E2E',
        data: TEST_HOJE,
        status: 'pago',
        dedutivelIrpf: true,
        comprovanteData: `data:application/pdf;base64,${Buffer.from('%PDF-1.4 cardio').toString('base64')}`,
        comprovanteNome: 'NFSe_Cardio.pdf',
      }),
    });
    const resPostPf = await postPf(reqPostPf);
    expect(resPostPf.status).toBe(200);
    const jsonPostPf = await resPostPf.json();
    expect(jsonPostPf.ok).toBe(true);
    expect(jsonPostPf.id).toBeTruthy();

    // Validação de erro bobo: valor 0 deve retornar 400 (não 500)
    const resPostInvalido = await postPf(
      new Request('http://localhost/api/financas-pessoais', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'despesa', valor: 0, descricao: 'Inválido' }),
      })
    );
    expect(resPostInvalido.status).toBe(400);

    // PATCH status + GET conferindo todos os campos retornados
    const resPatchPf = await patchPf(
      new Request('http://localhost/api/financas-pessoais', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: jsonPostPf.id, status: 'pendente' }),
      })
    );
    expect(resPatchPf.status).toBe(200);

    const resGetPf = await getPf(new Request(`http://localhost/api/financas-pessoais?mes=${TEST_MES}`));
    expect(resGetPf.status).toBe(200);
    const jsonGetPf = await resGetPf.json();
    const lancEncontrado = jsonGetPf.lancamentos.find((l: any) => l.id === jsonPostPf.id);
    expect(lancEncontrado).toBeTruthy();
    expect(lancEncontrado.contaOuCartao).toBe('Conta Cresol');
    expect(lancEncontrado.status).toBe('pendente');
    expect(lancEncontrado.dedutivelIrpf).toBe(true);
    expect(lancEncontrado.temComprovante).toBe(true);

    // 5.2 POST /api/financas-pessoais/metas
    const resMeta = await postMeta(
      new Request('http://localhost/api/financas-pessoais/metas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categoria: 'Alimentação', limiteMensal: 1200 }),
      })
    );
    expect(resMeta.status).toBe(200);

    // 5.3 POST + GET /api/financas-pessoais/premium (conta_bancaria, recorrencia, sonho, regra, recebivel_pj, orcamento PDF, dossiê PDF)
    const acoesPremium = [
      { acao: 'conta_bancaria', nome: 'Conta Itaú E2E', saldoInicial: 1500 },
      { acao: 'recorrencia', tipo: 'despesa', descricao: 'Internet Fibra E2E', valor: 119.9, categoria: 'Moradia', formaPagamento: 'Boleto', contaOuCartao: 'Conta Cresol', parcelasRestantes: 12, diaVencimento: 15 },
      { acao: 'sonho', titulo: 'Reserva E2E', valorAlvo: 10000, valorAtual: 2000, prazoData: '2027-12-31' },
      { acao: 'regra', termo: 'padaria e2e', categoria: 'Alimentação' },
      { acao: 'recebivel_pj', clienteNome: 'Cliente Web E2E', descricao: 'Projeto Elétrico', valor: 1800, dataVencimento: TEST_HOJE },
      { acao: 'salvar_config_empresa_pj', chavePixEmpresa: '46999800010', tetoMeiAnual: 144913.41 },
      { acao: 'gerar_orcamento_pdf', tipoDoc: 'orcamento', clienteNome: 'Maria E2E', descricaoServico: 'Consultoria', valor: 950 },
      { acao: 'gerar_dossie_contabil_pdf', mes: TEST_MES },
    ];
    for (const payload of acoesPremium) {
      const r = await postPremium(
        new Request('http://localhost/api/financas-pessoais/premium', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      );
      expect(r.status, `Falha na ação premium ${payload.acao}`).toBe(200);
    }

    const resGetPrem = await getPremium(new Request(`http://localhost/api/financas-pessoais/premium?mes=${TEST_MES}`));
    expect(resGetPrem.status).toBe(200);
    const jsonPrem = await resGetPrem.json();
    expect(jsonPrem.contasBancarias.some((c: any) => c.nome === 'Conta Itaú E2E')).toBe(true);
    expect(jsonPrem.empresaInfo.tetoMeiVigente).toBe(144913.41);
    expect(jsonPrem.recebiveisPj.some((r: any) => r.clienteNome === 'Cliente Web E2E' && r.pixCopiaECola)).toBe(true);

    // 5.4 POST + GET /api/financas-pessoais/wealth (cartao, patrimonio, divida)
    for (const payload of [
      { recurso: 'cartao', nome: 'Cartão Itaú E2E', banco: 'Itaú', limiteTotal: 8000, diaFechamento: 5, diaVencimento: 12 },
      { recurso: 'patrimonio', classe: 'renda_fixa', nome: 'CDB Cresol 105%', instituicao: 'Cresol', valorAplicado: 5000, valorAtual: 5250 },
      { recurso: 'divida', credor: 'Financiamento Moto E2E', tipo: 'financiamento', saldoDevedor: 4000, taxaJurosMensal: 1.8, valorParcela: 370, parcelasRestantes: 12 },
    ]) {
      const r = await postWealth(
        new Request('http://localhost/api/financas-pessoais/wealth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      );
      expect(r.status, `Falha no recurso wealth ${payload.recurso}`).toBe(200);
    }
    const resGetWealth = await getWealth(new Request(`http://localhost/api/financas-pessoais/wealth?mes=${TEST_MES}`));
    expect(resGetWealth.status).toBe(200);
    const jsonWealth = await resGetWealth.json();
    expect(jsonWealth.cartoes.some((c: any) => c.nome === 'Cartão Itaú E2E')).toBe(true);

    // 5.5 POST + GET /api/financas-pessoais/assessor (lembrete, documento, compra)
    for (const payload of [
      { recurso: 'lembrete', titulo: 'Pagar DAS MEI E2E', dataHoraIso: `${TEST_HOJE}T10:00`, sincronizarGoogle: false },
      { recurso: 'documento', pasta: 'Contratos', titulo: 'Contrato Aluguel E2E', arquivoNome: 'contrato.pdf' },
      { recurso: 'compra', listaNome: 'Mercado', item: 'Café E2E' },
    ]) {
      const r = await postAssessor(
        new Request('http://localhost/api/financas-pessoais/assessor', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      );
      expect(r.status, `Falha no recurso assessor ${payload.recurso}`).toBe(200);
    }
    const resGetAssessor = await getAssessor(new Request('http://localhost/api/financas-pessoais/assessor'));
    expect(resGetAssessor.status).toBe(200);

    // 5.6 PUT + GET /api/financas-pessoais/perfil + Exportação LGPD
    const resPutPerfil = await putPerfil(
      new Request('http://localhost/api/financas-pessoais/perfil', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpf: '123.456.789-00',
          cep: '85601-000',
          endereco: 'Rua Teste E2E, 100',
          cidade: 'Francisco Beltrão',
          uf: 'PR',
          empregoEmpresa: 'Elétrica E2E MEI',
          empregoCargo: 'Proprietário',
          empregoTipo: 'pj_socio',
          rendaMensal: 5500,
          diaPagamento: 5,
        }),
      })
    );
    expect(resPutPerfil.status).toBe(200);

    const resLgpd = await getPerfil(new Request('http://localhost/api/financas-pessoais/perfil?exportarLgpd=1'));
    expect(resLgpd.status).toBe(200);
    const jsonLgpd = await resLgpd.json();
    expect(jsonLgpd.lgpdPortabilidade).toBe(true);
    expect(jsonLgpd.lancamentos.length).toBeGreaterThan(0);

    // 5.7 DELETE lançamento + DELETE conta bancária
    const resDelPf = await deletePf(new Request(`http://localhost/api/financas-pessoais?id=${jsonPostPf.id}`, { method: 'DELETE' }));
    expect(resDelPf.status).toBe(200);

    const contaItau = jsonPrem.contasBancarias.find((c: any) => c.nome === 'Conta Itaú E2E');
    const resDelConta = await deletePremium(
      new Request(`http://localhost/api/financas-pessoais/premium?tipo=conta_bancaria&id=${contaItau.id}`, { method: 'DELETE' })
    );
    expect(resDelConta.status).toBe(200);
  });
});
