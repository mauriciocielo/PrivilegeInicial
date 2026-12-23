'use client';

import { useState } from 'react';
import {
  Calendar,
  FileText,
  FolderLock,
  Search,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';

interface ExemploPedido {
  titulo: string;
  mensagemUsuario: string;
  respostaBot: string;
}

interface AssessorSpec {
  id: string;
  nome: string;
  papel: string;
  cor: string;
  icone: any;
  resumo: string;
  pedidos: ExemploPedido[];
}

const EQUIPE_PRIVILEGE: AssessorSpec[] = [
  {
    id: 'leo',
    nome: 'Léo',
    papel: 'Finanças & Cartões',
    cor: '#600000',
    icone: Wallet,
    resumo: 'Registra gastos por áudio/foto, múltiplos lançamentos, parcelas, faturas PDF, assinaturas e metas.',
    pedidos: [
      {
        titulo: 'Lançar vários gastos de uma vez',
        mensagemUsuario: 'Paguei hoje: 50 mercado, 30 farmácia e 20 de uber no pix',
        respostaBot:
          '✅ 3 gastos pessoais anotados!\n• Mercado: R$ 50,00 (Alimentação)\n• Farmácia: R$ 30,00 (Saúde · IRPF)\n• Uber: R$ 20,00 (Transporte)\nTotal lançado hoje: R$ 100,00.',
      },
      {
        titulo: 'Conferir fatura do cartão em PDF',
        mensagemUsuario: '📄 Fatura_Nubank_Novembro.pdf — confere se lancei tudo',
        respostaBot:
          '💳 Fatura conferida com IA!\n• Total da fatura: R$ 2.840,00 (18 compras)\n• ✓ Já lançadas: 15 compras\n• Faltando lançar: 3 compras (R$ 219,90)\n• ⚠️ Alerta: Netflix subiu +R$ 6,00 este mês!',
      },
      {
        titulo: 'Definir meta mensal',
        mensagemUsuario: 'Define um orçamento de 800 por mês pra alimentação',
        respostaBot:
          '🎯 Meta definida!\nLimite mensal de Alimentação: R$ 800,00.\nVocê já usou R$ 412,00 (51%). Vou te avisar se chegar perto do limite!',
      },
      {
        titulo: 'Corrigir o último lançamento',
        mensagemUsuario: 'Corrige o último, o almoço foi 45, não 54',
        respostaBot:
          '✏️ Corrigido na hora!\nAlmoço atualizado de R$ 54,00 para R$ 45,00 (economia de R$ 9,00 no seu saldo do mês).',
      },
    ],
  },
  {
    id: 'clara',
    nome: 'Clara',
    papel: 'Investimentos & Dívidas',
    cor: '#15803d',
    icone: TrendingUp,
    resumo: 'Acompanha CDB, Tesouro, Bolsa, Day Trade (DARF 20%), Consórcios, Rendimentos por ativo e plano anti-juros.',
    pedidos: [
      {
        titulo: 'Lançar rendimento de investimento',
        mensagemUsuario: 'Recebi 142,50 de dividendos do MXRF11 hoje',
        respostaBot:
          '📈 Rendimento vinculado ao ativo MXRF11!\n• Valor líquido: +R$ 142,50 (Isento de IR)\n• Somado à sua Renda Passiva do mês (R$ 488,90)\n• Lançado como receita no seu caixa!',
      },
      {
        titulo: 'Plano IA para quitar dívidas',
        mensagemUsuario: 'Qual dívida devo quitar primeiro esse mês?',
        respostaBot:
          '🧠 Plano Avalanche da Clara:\n1º Ataque o Rotativo do Cartão (11,9% a.m.) — sobrando R$ 950/mês você quita em 3 meses e economiza R$ 1.420 em juros.\n2º Depois direcione para o CDB Liquidez Diária.',
      },
      {
        titulo: 'Calcular DARF de Day Trade',
        mensagemUsuario: 'Quanto deu de DARF no meu Day Trade desse mês?',
        respostaBot:
          '📊 Day Trade do mês:\n• Resultado líquido: +R$ 1.850,00\n• Alíquota oficial (20%): DARF estimado de R$ 370,00 (vencimento último dia útil do mês seguinte).',
      },
    ],
  },
  {
    id: 'helena',
    nome: 'Helena',
    papel: 'Agenda & Lembretes',
    cor: '#1d4ed8',
    icone: Calendar,
    resumo: 'Marca compromissos por áudio, sincroniza com seu Google Agenda e manda lembretes automáticos no WhatsApp.',
    pedidos: [
      {
        titulo: 'Agendar e sincronizar com Google',
        mensagemUsuario: 'Me lembra quinta às 15h do dentista e põe no meu Google Agenda',
        respostaBot:
          '⏰ Lembrete agendado!\n• O quê: Dentista\n• Quando: Quinta-feira às 15:00\n• 📅 Google Agenda: Sincronizado automaticamente (alerta 15 min antes)!',
      },
      {
        titulo: 'Lembrete recorrente todo mês',
        mensagemUsuario: 'Me lembra todo dia 10 às 9h de pagar o aluguel',
        respostaBot:
          '🔁 Lembrete mensal ativado!\nTodo dia 10 às 09:00 vou te avisar aqui no WhatsApp sobre "Pagar o aluguel".',
      },
      {
        titulo: 'Ver compromissos da semana',
        mensagemUsuario: 'Helena, o que eu tenho na minha agenda essa semana?',
        respostaBot:
          '📅 Seus próximos compromissos:\n• Terça 10:00 — Reunião com contador\n• Quinta 15:00 — Dentista (Google Agenda)\n• Sexta 09:00 — Vencimento fatura Itaú',
      },
    ],
  },
  {
    id: 'marina',
    nome: 'Marina',
    papel: 'Documentos, IRPF & Listas',
    cor: '#a88948',
    icone: FolderLock,
    resumo: 'Guarda recibos na Pasta IRPF, arquiva garantias/contratos no Cofre, devolve PDFs no WhatsApp e cuida da lista de mercado.',
    pedidos: [
      {
        titulo: 'Guardar PDF na Pasta IRPF',
        mensagemUsuario: '📄 Recibo_Unimed.pdf — Guardar para IRPF',
        respostaBot:
          '📋 Documento guardado na sua Pasta IRPF!\n• Arquivo: Recibo_Unimed.pdf\n• Categoria: Saúde (Dedutível)\n• Já disponível para download na aba Pasta IRPF do seu painel!',
      },
      {
        titulo: 'Encontrar documento no Cofre',
        mensagemUsuario: 'Marina, me manda a garantia da TV que eu guardei',
        respostaBot:
          '🗂️ Encontrei no seu Cofre (Pasta Garantias):\n📄 Garantia_TV_Samsung.pdf — enviado em anexo aqui mesmo no WhatsApp!',
      },
      {
        titulo: 'Montar lista de mercado',
        mensagemUsuario: 'Adiciona arroz, café, leite e detergente na lista de mercado',
        respostaBot:
          '🛒 Adicionado à sua Lista de Mercado:\n• Arroz\n• Café\n• Leite\n• Detergente\nQuando chegar no mercado é só dizer "minha lista de mercado"!',
      },
    ],
  },
  {
    id: 'rafael',
    nome: 'Rafael',
    papel: 'Notas Fiscais (NFS-e)',
    cor: '#0f766e',
    icone: FileText,
    resumo: 'Para quem também tem empresa/MEI: emite NFS-e guiada pelo WhatsApp, reenvia PDFs e conecta com a contabilidade.',
    pedidos: [
      {
        titulo: 'Emitir nota fiscal pelo WhatsApp',
        mensagemUsuario: 'Emitir nota fiscal de R$ 1.500 para consultoria',
        respostaBot:
          '🧾 Vamos emitir sua NFS-e passo a passo!\nInforme o CPF ou CNPJ do tomador (e o CEP para preenchermos o endereço automaticamente).',
      },
      {
        titulo: 'Reenviar PDF da última nota',
        mensagemUsuario: 'Me manda o PDF da última nota fiscal emitida',
        respostaBot:
          '📄 NFS-e Nº 148 autorizada!\nSegue o PDF (DANFSe) em anexo pronto para encaminhar ao seu cliente.',
      },
    ],
  },
  {
    id: 'bruno',
    nome: 'Bruno',
    papel: 'Casal, Rotina & Pesquisas',
    cor: '#7c3aed',
    icone: Search,
    resumo: 'Compartilha a assinatura com seu cônjuge, envia resumo semanal automático e pesquisa preços/regras na internet.',
    pedidos: [
      {
        titulo: 'Compartilhar assinatura com cônjuge',
        mensagemUsuario: 'Quero compartilhar minha conta com a minha esposa ❤️',
        respostaBot:
          '❤️ Acesso compartilhado sem custo extra!\nCadastre o WhatsApp e e-mail dela na aba "Perfil, Emprego & Casal": os dois lançam pelo próprio WhatsApp e veem o orçamento da família unificado.',
      },
      {
        titulo: 'Pesquisar preço ou regra fiscal',
        mensagemUsuario: 'Bruno, qual o teto do MEI e quanto está o dólar hoje?',
        respostaBot:
          '🔎 Pesquisa em tempo real:\n• Teto anual MEI: R$ 81.000,00 (média R$ 6.750/mês).\n• Dólar comercial hoje: consultado ao vivo na hora da sua pergunta!',
      },
      {
        titulo: 'Resumo semanal automático',
        mensagemUsuario: 'Me manda meu resumo da semana e me lembra se eu esquecer de lançar',
        respostaBot:
          '📊 Combinado!\nTodo domingo envio seu resumo completo da semana no WhatsApp — e se você ficar 1 dia sem anotar nada, te mando um lembrete leve às 20h!',
      },
    ],
  },
];

export default function EquipeAssessoresDemo() {
  const [assessorId, setAssessorId] = useState<string>('leo');
  const [pedidoIdx, setPedidoIdx] = useState<number>(0);

  const assessor = EQUIPE_PRIVILEGE.find((a) => a.id === assessorId) || EQUIPE_PRIVILEGE[0];
  const pedido = assessor.pedidos[pedidoIdx] || assessor.pedidos[0];
  const Icon = assessor.icone;

  return (
    <section style={{ marginTop: 56, paddingTop: 48, borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>
      <div style={{ textAlign: 'center', maxWidth: 740, margin: '0 auto 28px' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 800,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: 'var(--accent, var(--dk-tx-600000, #600000))',
          }}
        >
          <Sparkles size={14} /> É só pedir à sua equipe no WhatsApp
        </div>
        <h2
          style={{
            margin: '6px 0 10px',
            fontFamily: "'Instrument Serif', Georgia, serif",
            fontSize: 'clamp(30px, 4.5vw, 44px)',
            fontWeight: 400,
            color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
          }}
        >
          Conheça sua Equipe Privilege de Assessores IA
        </h2>
        <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
          Clique em qualquer especialista abaixo e teste os pedidos para ver como sua equipe responde na hora no WhatsApp.
        </p>
      </div>

      {/* Seletor dos 6 Assessores */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
          gap: 10,
          marginBottom: 22,
        }}
      >
        {EQUIPE_PRIVILEGE.map((a) => {
          const Ativo = a.id === assessor.id;
          const Ic = a.icone;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                setAssessorId(a.id);
                setPedidoIdx(0);
              }}
              style={{
                textAlign: 'left',
                padding: '13px 14px',
                borderRadius: 14,
                border: `2px solid ${Ativo ? a.cor : 'var(--border, #e6e4de)'}`,
                background: Ativo ? 'var(--dk-bg-ffffff, #ffffff)' : 'rgba(255,255,255,0.65)',
                boxShadow: Ativo ? '0 8px 20px -8px rgba(20,20,19,0.14)' : 'none',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <span
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 8,
                    background: `${a.cor}16`,
                    color: a.cor,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Ic size={15} />
                </span>
                <strong style={{ fontSize: 15, color: 'var(--dk-tx-141413, #141413)' }}>{a.nome}</strong>
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: Ativo ? a.cor : 'var(--dk-tx-6e6c66, #6e6c66)' }}>{a.papel}</div>
            </button>
          );
        })}
      </div>

      {/* Palco Interativo: Lista de Pedidos + Simulador de WhatsApp */}
      <div
        style={{
          background: 'var(--dk-bg-ffffff, #ffffff)',
          border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
          borderRadius: 18,
          padding: 22,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
          gap: 22,
          alignItems: 'stretch',
          boxShadow: 'var(--shadow-md, 0 4px 12px rgba(20, 20, 19, 0.05))',
        }}
      >
        {/* Coluna Esquerda: Pedidos clicáveis */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: `${assessor.cor}16`,
                color: assessor.cor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 17, color: 'var(--dk-tx-141413, #141413)' }}>
                {assessor.nome} · <span style={{ color: assessor.cor }}>{assessor.papel}</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{assessor.resumo}</div>
            </div>
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
            Escolha um pedido para testar:
          </div>

          {assessor.pedidos.map((p, i) => {
            const sel = i === pedidoIdx;
            return (
              <button
                key={p.titulo}
                type="button"
                onClick={() => setPedidoIdx(i)}
                style={{
                  textAlign: 'left',
                  padding: '11px 14px',
                  borderRadius: 12,
                  border: `1px solid ${sel ? assessor.cor : '#e6e4de'}`,
                  background: sel ? `${assessor.cor}0d` : 'var(--dk-bg-f9f8f6, #f9f8f6)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: sel ? assessor.cor : 'var(--dk-tx-141413, #141413)' }}>{p.titulo}</div>
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-4a4945, #4a4945)', marginTop: 2 }}>&ldquo;{p.mensagemUsuario}&rdquo;</div>
              </button>
            );
          })}
        </div>

        {/* Coluna Direita: Simulação de Chat WhatsApp */}
        <div
          style={{
            background: 'var(--dk-bg-efeae2, #efeae2)',
            borderRadius: 16,
            border: '1px solid var(--dk-bd-d3d0c8, #d3d0c8)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 310,
          }}
        >
          <div
            style={{
              background: '#600000',
              color: '#ffffff',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                {assessor.nome} · Equipe Privilege IA
              </div>
              <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.78)' }}>online no WhatsApp · resposta em segundos</div>
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 99, background: 'rgba(255,255,255,0.16)' }}>
              Demo Interativa
            </span>
          </div>

          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, flex: 1, justifyContent: 'center' }}>
            <div
              style={{
                alignSelf: 'flex-end',
                background: 'var(--dk-bg-dcf8c6, #dcf8c6)',
                color: 'var(--dk-tx-141413, #141413)',
                padding: '10px 13px',
                borderRadius: '14px 14px 2px 14px',
                fontSize: 13.5,
                maxWidth: '86%',
                boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
              }}
            >
              {pedido.mensagemUsuario}
              <div style={{ fontSize: 10.5, color: 'var(--dk-tx-4a5568, #4a5568)', textAlign: 'right', marginTop: 3 }}>agora ✓✓</div>
            </div>

            <div
              style={{
                alignSelf: 'flex-start',
                background: 'var(--dk-bg-ffffff, #ffffff)',
                color: 'var(--dk-tx-141413, #141413)',
                padding: '11px 14px',
                borderRadius: '14px 14px 14px 2px',
                fontSize: 13.5,
                lineHeight: 1.55,
                maxWidth: '92%',
                whiteSpace: 'pre-line',
                boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
              }}
            >
              {pedido.respostaBot}
              <div style={{ fontSize: 10.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', textAlign: 'right', marginTop: 4 }}>{assessor.nome} · agora</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
