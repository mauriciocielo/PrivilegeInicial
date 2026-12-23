'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Briefcase,
  Calendar,
  CheckCircle2,
  Copy,
  FileText,
  Landmark,
  Plus,
  Repeat,
  Sparkles,
  Sun,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';
import { parseValorBR } from '../lib/valor-br';

export interface PremiumData {
  mes: string;
  scoreInfo: {
    score: number;
    nivel: 'Excelente' | 'Saudável' | 'Atenção' | 'Crítico';
    cor: string;
    taxaPoupancaPct: number;
    previsaoFimMes: number;
    despesasFixasPendentes: number;
    receitasFixasPendentes: number;
  };
  sugestoesTempoReal: Array<{
    id: string;
    severidade: 'alerta' | 'dica' | 'oportunidade' | 'sucesso';
    titulo: string;
    mensagem: string;
  }>;
  contasBancarias?: Array<{
    id: string;
    nome: string;
    banco: string;
    tipo: string;
    saldoInicial: number;
    saldoInicioMes?: number;
    entradasMes?: number;
    saidasMes?: number;
    saldoAtual: number;
    cor: string;
    ultimaConciliacao?: {
      id: string;
      contaNome: string;
      nomeArquivo: string;
      totalLidas: number;
      novosImportados: number;
      baixadosPendentes: number;
      totalCreditos: number;
      totalDebitos: number;
      saldoContaApos: number;
      createdAt: string;
    } | null;
  }>;
  conciliacoesRecentes?: Array<{
    id: string;
    contaNome: string;
    nomeArquivo: string;
    totalLidas: number;
    novosImportados: number;
    baixadosPendentes: number;
    totalCreditos: number;
    totalDebitos: number;
    saldoContaApos: number;
    createdAt: string;
  }>;
  empresaInfo?: {
    nomeEmpresa: string;
    cnpjEmpresa: string;
    chavePixEmpresa: string;
    faturamentoPj: number;
    despesasPj: number;
    lucroOperacionalPj: number;
    retiradasSocioPj: number;
    faltaReceberPj: number;
    faturamentoAcumuladoAnoPj?: number;
    tetoMeiVigente?: number;
    tetoMei2026?: number;
    tetoMeiProximoAno?: number;
    percentualMeiVigente?: number;
    percentualMeiProximoAno?: number;
  };
  recebiveisPj?: Array<{
    id: string;
    clienteNome: string;
    clienteTelefone: string;
    descricao: string;
    valor: number;
    dataVencimento: string;
    status: 'pendente' | 'recebido';
    contaOuCartao: string;
    pixCopiaECola?: string;
    mensagemCobranca: string;
  }>;
  recorrencias: Array<{
    id: string;
    tipo: 'despesa' | 'receita';
    descricao: string;
    valor: number;
    categoria: string;
    formaPagamento: string;
    contaOuCartao?: string;
    parcelasTotais?: number;
    parcelasRestantes?: number;
    diaVencimento: number;
    ativo: boolean;
    ultimoMesLancado: string;
    noGoogleAgenda?: boolean;
  }>;
  sonhos: Array<{
    id: string;
    titulo: string;
    emoji: string;
    valorAlvo: number;
    valorAtual: number;
    percentual: number;
    prazoData: string;
    aporteMensalNecessario: number;
  }>;
  regras: Array<{
    id: string;
    termo: string;
    categoria: string;
  }>;
  resumoMatinal: {
    ativo: boolean;
    hora: number;
  };
}

export function useFinancasPremium(mes: string) {
  const [data, setData] = useState<PremiumData | null>(null);
  const [loading, setLoading] = useState(false);

  const recarregar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/financas-pessoais/premium?mes=${encodeURIComponent(mes)}`);
      const d = await res.json().catch(() => null);
      if (res.ok && d) setData(d);
    } finally {
      setLoading(false);
    }
  }, [mes]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  return { data, loading, recarregar };
}

/**
 * Painel compacto no topo da aba Visão Geral:
 * Score de Saúde Financeira (0-100) + Previsão de Fim de Mês + Sugestões Proativas da IA em Tempo Real.
 */
export function ScoreESugestoesIaBar({
  premium,
  onIrParaPremium,
}: {
  premium: PremiumData | null;
  onIrParaPremium: () => void;
}) {
  if (!premium) return null;
  const { scoreInfo, sugestoesTempoReal } = premium;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
        gap: 14,
        marginBottom: 20,
      }}
    >
      {/* Score de Saúde Financeira + Previsão de Fim de Mês */}
      <div
        style={{
          background: 'var(--dk-bg-ffffff, #ffffff)',
          border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
          borderRadius: 16,
          padding: '18px 20px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
              Score de Saúde Financeira
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4 }}>
              <span style={{ fontSize: 32, fontWeight: 900, color: scoreInfo.cor, lineHeight: 1 }}>
                {scoreInfo.score}
              </span>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>/ 100</span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  padding: '2px 9px',
                  borderRadius: 99,
                  background: `${scoreInfo.cor}15`,
                  color: scoreInfo.cor,
                }}
              >
                {scoreInfo.nivel}
              </span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600 }}>Previsão Fim do Mês</div>
            <div
              style={{
                fontSize: 19,
                fontWeight: 900,
                color: scoreInfo.previsaoFimMes >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)',
                marginTop: 2,
              }}
            >
              {fmt.currency(scoreInfo.previsaoFimMes)}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
              Taxa de poupança: <strong>{scoreInfo.taxaPoupancaPct}%</strong>
            </div>
          </div>
        </div>

        {/* Barra de progresso do Score */}
        <div style={{ height: 8, borderRadius: 99, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', overflow: 'hidden' }}>
          <div
            style={{
              width: `${scoreInfo.score}%`,
              height: '100%',
              background: scoreInfo.cor,
              borderRadius: 99,
              transition: 'width 0.4s ease',
            }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', flexWrap: 'wrap', gap: 6 }}>
          <span>
            Fixas pendentes: <strong>{fmt.currency(scoreInfo.despesasFixasPendentes)}</strong>
          </span>
          <button
            type="button"
            onClick={onIrParaPremium}
            style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-600000, #600000)', fontWeight: 700, fontSize: 12, cursor: 'pointer', padding: 0 }}
          >
            Gerenciar Fixas, Sonhos & Regras →
          </button>
        </div>
      </div>

      {/* Leitura Ativa em Tempo Real */}
      <div
        className="card"
        style={{
          padding: '18px 20px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <span className="saas-icon-box burgundy">
            <Sparkles size={15} />
          </span>
          <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
            Leitura Financeira do Momento
          </span>
        </div>

        {sugestoesTempoReal.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', lineHeight: 1.5 }}>
            <CheckCircle2 size={14} color="#15803d" style={{ verticalAlign: 'middle', marginRight: 5 }} />
            Suas finanças estão equilibradas neste momento. Continue registrando seus gastos pelo WhatsApp para receber alertas proativos!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sugestoesTempoReal.slice(0, 3).map((s) => (
              <div
                key={s.id}
                style={{
                  background: 'var(--dk-bg-ffffff, #ffffff)',
                  border: `1px solid ${
                    s.severidade === 'alerta'
                      ? '#fecaca'
                      : s.severidade === 'sucesso'
                      ? '#bbf7d0'
                      : 'var(--border, #e6e4de)'
                  }`,
                  borderRadius: 10,
                  padding: '9px 11px',
                }}
              >
                <div
                  style={{
                    fontSize: 12.5,
                    fontWeight: 800,
                    color:
                      s.severidade === 'alerta'
                        ? 'var(--dk-tx-b91c1c, #b91c1c)'
                        : s.severidade === 'sucesso'
                        ? 'var(--dk-tx-15803d, #15803d)'
                        : 'var(--text-primary, var(--dk-tx-141413, #141413))',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  {s.severidade === 'alerta' ? (
                    <AlertTriangle size={13} />
                  ) : s.severidade === 'sucesso' ? (
                    <TrendingUp size={13} />
                  ) : (
                    <Brain size={13} color="#600000" />
                  )}
                  {s.titulo}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 2, lineHeight: 1.45 }}>
                  {s.mensagem}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const CATEGORIAS_OPCOES = [
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Cartão de Crédito',
  'Compras',
  'Contas Fixas',
  'Juros',
  'Investimentos',
  'Previdência',
  'Salário / Pró-labore',
  'Renda Extra',
  'Outros',
];

/**
 * Aba completa "Metas, Fixas & IA":
 * - Contas Fixas & Recorrentes Automáticas
 * - Metas de Sonhos / Caixinhas
 * - Regras Personalizadas da IA ("Ensinar Categorias")
 * - Configuração do Resumo Matinal no WhatsApp
 */
export function FinancasPessoaisPremiumTab({
  premium,
  onAtualizado,
}: {
  premium: PremiumData | null;
  onAtualizado: () => void;
}) {
  // Form Conta Bancária (Conta Cresol, Conta Sicredi...)
  const [contaNome, setContaNome] = useState('');
  const [contaSaldoIni, setContaSaldoIni] = useState('0');
  const [salvandoConta, setSalvandoConta] = useState(false);

  // Transferência entre Contas Correntes
  const [transfOrigem, setTransfOrigem] = useState('');
  const [transfDestino, setTransfDestino] = useState('');
  const [transfValor, setTransfValor] = useState('');
  const [transfData, setTransfData] = useState(() => new Date().toISOString().slice(0, 10));
  const [salvandoTransf, setSalvandoTransf] = useState(false);

  // Form Pequeno Empresário (PJ / MEI)
  const [cliNomePj, setCliNomePj] = useState('');
  const [cliDescPj, setCliDescPj] = useState('');
  const [cliValorPj, setCliValorPj] = useState('');
  const [cliVencPj, setCliVencPj] = useState(() => new Date().toISOString().slice(0, 10));
  const [salvandoRecPj, setSalvandoRecPj] = useState(false);

  const [retiradaVal, setRetiradaVal] = useState('');
  const [retiradaConta, setRetiradaConta] = useState('');
  const [salvandoRetirada, setSalvandoRetirada] = useState(false);

  const [docTipoPj, setDocTipoPj] = useState<'orcamento' | 'recibo'>('orcamento');
  const [docClientePj, setDocClientePj] = useState('');
  const [docServicoPj, setDocServicoPj] = useState('');
  const [docValorPj, setDocValorPj] = useState('');
  const [gerandoDocPj, setGerandoDocPj] = useState(false);

  const [chavePixEmp, setChavePixEmp] = useState(premium?.empresaInfo?.chavePixEmpresa || '');
  const [tetoMeiSelect, setTetoMeiSelect] = useState<string>(
    String(premium?.empresaInfo?.tetoMeiVigente || 81000)
  );
  const [salvandoCfgPj, setSalvandoCfgPj] = useState(false);
  const [gerandoDossiePj, setGerandoDossiePj] = useState(false);

  useEffect(() => {
    if (premium?.empresaInfo) {
      setChavePixEmp(premium.empresaInfo.chavePixEmpresa || '');
      if (premium.empresaInfo.tetoMeiVigente) {
        setTetoMeiSelect(String(premium.empresaInfo.tetoMeiVigente));
      }
    }
  }, [premium?.empresaInfo]);

  const handleSalvarCfgPj = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoCfgPj(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_config_empresa_pj',
          chavePixEmpresa: chavePixEmp,
          tetoMeiAnual: Number(tetoMeiSelect) || 81000,
        }),
      });
      if (res.ok) {
        toast.success('Chave PIX da Empresa e Teto MEI atualizados!');
        onAtualizado();
      }
    } finally {
      setSalvandoCfgPj(false);
    }
  };

  const handleBaixarDossieContabilPj = async () => {
    setGerandoDossiePj(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'gerar_dossie_contabil_pdf',
          mes: premium?.mes,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.pdfDataUrl) {
        const a = document.createElement('a');
        a.href = d.pdfDataUrl;
        a.download = `Dossie_Contabil_PJ_${premium?.mes || 'mes'}.pdf`;
        a.click();
        toast.success('Dossiê Contábil Mensal PJ gerado em PDF!');
      } else {
        toast.error(d.error || 'Erro ao gerar Dossiê Contábil.');
      }
    } finally {
      setGerandoDossiePj(false);
    }
  };

  const handleAddRecebivelPj = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoRecPj(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'recebivel_pj',
          clienteNome: cliNomePj,
          descricao: cliDescPj || 'Venda / Serviço prestado',
          valor: parseValorBR(cliValorPj) || 0,
          dataVencimento: cliVencPj,
        }),
      });
      if (!res.ok) {
        toast.error('Erro ao salvar conta a receber.');
        return;
      }
      toast.success('Conta a receber de cliente anotada!');
      setCliNomePj('');
      setCliDescPj('');
      setCliValorPj('');
      onAtualizado();
    } finally {
      setSalvandoRecPj(false);
    }
  };

  const handleBaixarRecebivelPj = async (id: string, cliente: string) => {
    const res = await fetch('/api/financas-pessoais/premium', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'baixar_recebivel_pj', id }),
    });
    if (res.ok) {
      toast.success(`Recebimento de ${cliente} confirmado no Caixa da Empresa (PJ)!`);
      onAtualizado();
    }
  };

  const handleRetiradaSocio = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseValorBR(retiradaVal) || 0;
    if (val <= 0) return;
    setSalvandoRetirada(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'retirada_socio', valor: val, contaOuCartao: retiradaConta }),
      });
      if (res.ok) {
        toast.success('Retirada de Sócio (Saída PJ → Entrada PF) registrada sem misturar os caixas!');
        setRetiradaVal('');
        onAtualizado();
      }
    } finally {
      setSalvandoRetirada(false);
    }
  };

  const handleGerarDocPdfPj = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseValorBR(docValorPj) || 0;
    if (!docClientePj || val <= 0) return;
    setGerandoDocPj(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'gerar_orcamento_pdf',
          tipoDoc: docTipoPj,
          clienteNome: docClientePj,
          descricaoServico: docServicoPj || 'Prestação de serviços',
          valor: val,
          emitenteNome: premium?.empresaInfo?.nomeEmpresa || 'Empresa / Prestador',
          emitenteDocumento: premium?.empresaInfo?.cnpjEmpresa || '',
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.pdfDataUrl) {
        const a = document.createElement('a');
        a.href = d.pdfDataUrl;
        a.download = `${docTipoPj === 'recibo' ? 'Recibo' : 'Orcamento'}_${docClientePj.replace(/\s+/g, '_')}.pdf`;
        a.click();
        toast.success(`${docTipoPj === 'recibo' ? 'Recibo' : 'Orçamento'} em PDF gerado!`);
      } else {
        toast.error(d.error || 'Erro ao gerar PDF.');
      }
    } finally {
      setGerandoDocPj(false);
    }
  };

  // Form Conta Fixa
  const [recTipo, setRecTipo] = useState<'despesa' | 'receita'>('despesa');
  const [recDesc, setRecDesc] = useState('');
  const [recValor, setRecValor] = useState('');
  const [recCat, setRecCat] = useState('Contas Fixas');
  const [recForma, setRecForma] = useState('Boleto');
  const [recContaOuCartao, setRecContaOuCartao] = useState('');
  const [recParcelas, setRecParcelas] = useState('');
  const [recDia, setRecDia] = useState('5');
  const [salvandoRec, setSalvandoRec] = useState(false);
  const [sincronizandoGcal, setSincronizandoGcal] = useState(false);

  const handleAddContaBancaria = async (e: React.FormEvent, presetNome?: string) => {
    e.preventDefault();
    const nomeFinal = (presetNome || contaNome).trim();
    if (!nomeFinal) return;
    setSalvandoConta(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'conta_bancaria',
          nome: nomeFinal,
          saldoInicial: parseValorBR(contaSaldoIni) || 0,
        }),
      });
      if (!res.ok) {
        toast.error('Erro ao cadastrar conta corrente.');
        return;
      }
      toast.success(`${nomeFinal} cadastrada!`);
      setContaNome('');
      setContaSaldoIni('0');
      onAtualizado();
    } finally {
      setSalvandoConta(false);
    }
  };

  const handleTransferenciaContas = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = parseValorBR(transfValor) || 0;
    if (!transfOrigem.trim() || !transfDestino.trim() || v <= 0) {
      toast.error('Informe origem, destino e valor da transferência.');
      return;
    }
    setSalvandoTransf(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'transferencia_contas',
          contaOrigem: transfOrigem.trim(),
          contaDestino: transfDestino.trim(),
          valor: v,
          data: transfData,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao registrar transferência.');
        return;
      }
      toast.success(`Transferência de ${fmt.currency(v)} registrada!`);
      setTransfValor('');
      onAtualizado();
    } finally {
      setSalvandoTransf(false);
    }
  };

  const handleSincronizarGoogleAgenda = async () => {
    setSincronizandoGcal(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'sincronizar_google_agenda' }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao sincronizar com o Google Agenda.');
        return;
      }
      if (!d.conectado) {
        toast.info('Conecte seu Google Agenda primeiro na aba "Agenda, Cofre & Lista"!');
        return;
      }
      if (d.sincronizadasAgora > 0) {
        toast.success(`${d.sincronizadasAgora} conta(s) fixa(s) adicionada(s) como eventos mensais no seu Google Agenda!`);
      } else {
        toast.success('Todas as suas contas fixas já estão sincronizadas no Google Agenda!');
      }
      onAtualizado();
    } finally {
      setSincronizandoGcal(false);
    }
  };

  // Form Sonho / Caixinha
  const [sonhoTitulo, setSonhoTitulo] = useState('');
  const [sonhoAlvo, setSonhoAlvo] = useState('');
  const [sonhoAtual, setSonhoAtual] = useState('0');
  const [sonhoPrazo, setSonhoPrazo] = useState('');
  const [salvandoSonho, setSalvandoSonho] = useState(false);

  // Form Regra IA
  const [regraTermo, setRegraTermo] = useState('');
  const [regraCat, setRegraCat] = useState('Alimentação');
  const [salvandoRegra, setSalvandoRegra] = useState(false);

  // Resumo Matinal
  const [matinalAtivo, setMatinalAtivo] = useState(premium?.resumoMatinal?.ativo ?? true);
  const [matinalHora, setMatinalHora] = useState(String(premium?.resumoMatinal?.hora || 7));

  useEffect(() => {
    if (premium?.resumoMatinal) {
      setMatinalAtivo(premium.resumoMatinal.ativo);
      setMatinalHora(String(premium.resumoMatinal.hora || 7));
    }
  }, [premium?.resumoMatinal]);

  const handleAddRec = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoRec(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'recorrencia',
          tipo: recTipo,
          descricao: recDesc,
          valor: parseValorBR(recValor) || 0,
          categoria: recCat,
          formaPagamento: recForma,
          contaOuCartao: recContaOuCartao.trim(),
          parcelasRestantes: Number(recParcelas) || 0,
          diaVencimento: Number(recDia) || 5,
          lancarMesAtual: true,
        }),
      });
      if (!res.ok) {
        toast.error('Erro ao salvar conta fixa.');
        return;
      }
      toast.success('Conta fixa cadastrada e lançada para este mês!');
      setRecDesc('');
      setRecValor('');
      setRecContaOuCartao('');
      setRecParcelas('');
      onAtualizado();
    } finally {
      setSalvandoRec(false);
    }
  };

  const handleAddSonho = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoSonho(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'sonho',
          titulo: sonhoTitulo,
          valorAlvo: parseValorBR(sonhoAlvo) || 0,
          valorAtual: parseValorBR(sonhoAtual) || 0,
          prazoData: sonhoPrazo,
        }),
      });
      if (!res.ok) {
        toast.error('Erro ao criar meta de sonho.');
        return;
      }
      toast.success('Meta de sonho criada!');
      setSonhoTitulo('');
      setSonhoAlvo('');
      setSonhoAtual('0');
      setSonhoPrazo('');
      onAtualizado();
    } finally {
      setSalvandoSonho(false);
    }
  };

  const handleAportarSonho = async (id: string, titulo: string) => {
    const valStr = window.prompt(`Quanto deseja adicionar à meta "${titulo}"? (ex.: 250)`);
    if (!valStr) return;
    const val = parseValorBR(valStr);
    if (!val || val <= 0) return;
    const res = await fetch('/api/financas-pessoais/premium', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'aportar_sonho', id, valor: val }),
    });
    if (res.ok) {
      toast.success(`Aporte de ${fmt.currency(val)} registrado em "${titulo}"!`);
      onAtualizado();
    }
  };

  const handleAddRegra = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoRegra(true);
    try {
      const res = await fetch('/api/financas-pessoais/premium', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'regra', termo: regraTermo, categoria: regraCat }),
      });
      if (!res.ok) {
        toast.error('Erro ao ensinar regra.');
        return;
      }
      toast.success(`IA ensinada: "${regraTermo}" → ${regraCat}`);
      setRegraTermo('');
      onAtualizado();
    } finally {
      setSalvandoRegra(false);
    }
  };

  const handleSalvarMatinal = async (ativo: boolean, hora: number) => {
    setMatinalAtivo(ativo);
    setMatinalHora(String(hora));
    const res = await fetch('/api/financas-pessoais/premium', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'resumo_matinal', ativo, hora }),
    });
    if (res.ok) {
      toast.success(ativo ? `Resumo matinal ativado às ${hora}h no WhatsApp!` : 'Resumo matinal pausado.');
      onAtualizado();
    }
  };

  const handleExcluir = async (tipo: 'recorrencia' | 'sonho' | 'regra' | 'conta_bancaria' | 'recebivel_pj', id: string) => {
    await fetch(`/api/financas-pessoais/premium?tipo=${tipo}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    toast.success('Removido.');
    onAtualizado();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* 1. Resumo Matinal no WhatsApp */}
      <div
        style={{
          background: 'linear-gradient(135deg, var(--dk-bg-fffbeb, #fffbeb) 0%, var(--dk-bg-fef3c7, #fef3c7) 100%)',
          border: '1px solid var(--dk-bd-fde68a, #fde68a)',
          borderRadius: 16,
          padding: '16px 20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Sun size={22} color="#b45309" />
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--dk-tx-78350f, #78350f)' }}>
              Resumo Matinal Automático no WhatsApp
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--dk-tx-92400e, #92400e)' }}>
              Receba toda manhã sua agenda do dia, contas fixas que vencem e saldo atualizado do mês.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <select
            className="form-control"
            value={matinalHora}
            onChange={(e) => handleSalvarMatinal(matinalAtivo, Number(e.target.value))}
            style={{ width: 95, background: 'var(--dk-bg-ffffff, #fff)' }}
          >
            {[6, 7, 8, 9, 10].map((h) => (
              <option key={h} value={h}>
                {h}:00h
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleSalvarMatinal(!matinalAtivo, Number(matinalHora))}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              border: 'none',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
              background: matinalAtivo ? '#15803d' : 'var(--text-muted, #6e6c66)',
              color: '#fff',
            }}
          >
            {matinalAtivo ? 'Ativado' : 'Pausado'}
          </button>
        </div>
      </div>

      {/* 1.5 Minhas Contas Correntes (Conta Cresol, Conta Sicredi, Sicoob, Itaú, Bradesco...) */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 16.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Landmark size={18} color="#600000" /> Minhas Contas Correntes (Conta Cresol, Conta Sicredi, Sicoob, Itaú...)
        </h3>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
          Cadastre mais de uma conta corrente para separar o saldo de cada banco. No WhatsApp você pode mandar: <em>&quot;Paguei 180 de luz pela Conta Cresol&quot;</em> ou <em>&quot;Recebi 3000 na Conta Sicredi&quot;</em>.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {['Conta Cresol', 'Conta Sicredi', 'Conta Sicoob', 'Conta Bradesco', 'Conta Itaú', 'Conta Nubank', 'Conta Caixa', 'Conta BB'].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setContaNome(preset)}
              style={{
                padding: '4px 10px',
                borderRadius: 99,
                border: '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                background: contaNome === preset ? 'var(--accent, #600000)' : 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                color: contaNome === preset ? '#fff' : 'var(--text-primary, var(--dk-tx-141413, #141413))',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              + {preset}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => handleAddContaBancaria(e)} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8, marginBottom: 14 }}>
          <input
            className="form-control"
            required
            placeholder="Nome da Conta (ex.: Conta Cresol, Conta Sicredi)"
            value={contaNome}
            onChange={(e) => setContaNome(e.target.value)}
          />
          <input
            className="form-control"
            placeholder="Saldo Inicial (R$)"
            value={contaSaldoIni}
            onChange={(e) => setContaSaldoIni(e.target.value)}
          />
          <button type="submit" disabled={salvandoConta} className="btn btn-primary" style={{ fontWeight: 700 }}>
            <Plus size={14} /> {salvandoConta ? 'Salvando...' : 'Adicionar Conta'}
          </button>
        </form>

        {(premium?.contasBancarias || []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
            Nenhuma conta cadastrada ainda. Clique em um dos atalhos acima (<strong>+ Conta Cresol</strong>, <strong>+ Conta Sicredi</strong>...) ou cadastre pelo WhatsApp!
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
            {(premium?.contasBancarias || []).map((cb) => (
              <div
                key={cb.id}
                style={{
                  border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  borderRadius: 12,
                  padding: '12px 14px',
                  background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>🏦 {cb.nome}</div>
                  <div style={{ fontSize: 16, fontWeight: 900, color: cb.saldoAtual >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 2 }}>
                    {fmt.currency(cb.saldoAtual)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                    Inicial: {fmt.currency(cb.saldoInicial)} · +{fmt.currency(cb.entradasMes || 0)} / -{fmt.currency(cb.saidasMes || 0)}
                  </div>
                  {cb.ultimaConciliacao && (
                    <div style={{ fontSize: 10.5, color: 'var(--dk-tx-047857, #047857)', fontWeight: 700, marginTop: 2 }}>
                      ✓ {cb.ultimaConciliacao.nomeArquivo.slice(0, 22)} ({cb.ultimaConciliacao.createdAt.slice(0, 10)})
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleExcluir('conta_bancaria', cb.id)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', cursor: 'pointer' }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleTransferenciaContas}
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: '1px dashed var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <div style={{ gridColumn: '1 / -1', fontSize: 13, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
            🔄 Transferir entre Contas (sem alterar despesas do mês)
          </div>
          <input
            className="form-control"
            list="fp-lista-contas-transf"
            required
            placeholder="De (ex.: Conta Caixa)"
            value={transfOrigem}
            onChange={(e) => setTransfOrigem(e.target.value)}
          />
          <input
            className="form-control"
            list="fp-lista-contas-transf"
            required
            placeholder="Para (ex.: Conta Sicredi)"
            value={transfDestino}
            onChange={(e) => setTransfDestino(e.target.value)}
          />
          <input
            className="form-control"
            required
            placeholder="Valor R$ (ex.: 500)"
            value={transfValor}
            onChange={(e) => setTransfValor(e.target.value)}
          />
          <input
            type="date"
            className="form-control"
            value={transfData}
            onChange={(e) => setTransfData(e.target.value)}
          />
          <button type="submit" disabled={salvandoTransf} className="btn btn-primary" style={{ fontWeight: 700 }}>
            {salvandoTransf ? 'Transferindo...' : '🔄 Transferir'}
          </button>
          <datalist id="fp-lista-contas-transf">
            {(premium?.contasBancarias || []).map((cb) => (
              <option key={`tr-${cb.id}`} value={cb.nome} />
            ))}
            {['Conta Cresol', 'Conta Sicredi', 'Conta Sicoob', 'Conta Bradesco', 'Conta Itaú', 'Conta Nubank', 'Conta Caixa', 'Conta BB'].map((n) => (
              <option key={`pr-${n}`} value={n} />
            ))}
          </datalist>
        </form>
      </div>

      {/* 2. Metas de Sonhos / Caixinhas */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Target size={18} color="#600000" /> Metas de Sonhos & Caixinhas (Reserva, Viagem, Imóvel)
        </h3>
        <form onSubmit={handleAddSonho} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 14 }}>
          <input className="form-control" required placeholder="Nome (ex.: Reserva de Emergência)" value={sonhoTitulo} onChange={(e) => setSonhoTitulo(e.target.value)} />
          <input className="form-control" required placeholder="Valor Alvo (R$)" value={sonhoAlvo} onChange={(e) => setSonhoAlvo(e.target.value)} />
          <input className="form-control" placeholder="Já guardado (R$)" value={sonhoAtual} onChange={(e) => setSonhoAtual(e.target.value)} />
          <input className="form-control" type="date" title="Data alvo (opcional)" value={sonhoPrazo} onChange={(e) => setSonhoPrazo(e.target.value)} />
          <button type="submit" disabled={salvandoSonho} className="btn btn-primary" style={{ fontWeight: 700 }}>
            <Plus size={14} /> {salvandoSonho ? 'Criando...' : 'Criar Meta'}
          </button>
        </form>

        {(premium?.sonhos || []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', padding: '12px 0' }}>
            Nenhuma meta de sonho criada ainda. Crie sua Reserva de Emergência ou próximo objetivo acima!
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
            {(premium?.sonhos || []).map((s) => (
              <div key={s.id} style={{ border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14, background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                    {s.emoji} {s.titulo}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExcluir('sonho', s.id)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', cursor: 'pointer' }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 4 }}>
                  <strong>{fmt.currency(s.valorAtual)}</strong> de {fmt.currency(s.valorAlvo)} ({s.percentual}%)
                </div>
                <div style={{ height: 8, background: 'var(--border, var(--dk-bg-e6e4de, #e6e4de))', borderRadius: 99, overflow: 'hidden', margin: '8px 0' }}>
                  <div style={{ width: `${s.percentual}%`, height: '100%', background: s.percentual >= 100 ? '#15803d' : '#600000' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                  <span>
                    {s.aporteMensalNecessario > 0
                      ? `Guardar ${fmt.currency(s.aporteMensalNecessario)}/mês`
                      : s.prazoData
                      ? `Prazo: ${s.prazoData}`
                      : 'Sem prazo fixo'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAportarSonho(s.id, s.titulo)}
                    style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 7, padding: '4px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                  >
                    + Aportar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Contas Fixas & Recorrentes */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
            <Repeat size={18} color="#600000" /> Contas Fixas & Receitas Recorrentes (Lançamento Automático)
          </h3>
          <button
            type="button"
            disabled={sincronizandoGcal}
            onClick={handleSincronizarGoogleAgenda}
            className="btn btn-secondary"
            style={{ fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6, borderColor: 'var(--accent, #600000)', color: 'var(--accent, var(--dk-tx-600000, #600000))' }}
          >
            <Calendar size={14} /> {sincronizandoGcal ? 'Sincronizando...' : 'Colocar Vencimentos no Google Agenda'}
          </button>
        </div>
        <form onSubmit={handleAddRec} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8, marginBottom: 14 }}>
          <select className="form-control" value={recTipo} onChange={(e) => setRecTipo(e.target.value === 'receita' ? 'receita' : 'despesa')}>
            <option value="despesa">Conta Fixa (Despesa)</option>
            <option value="receita">Receita Fixa (Salário)</option>
          </select>
          <input className="form-control" required placeholder="Descrição (ex.: Moto, Penteadeira)" value={recDesc} onChange={(e) => setRecDesc(e.target.value)} />
          <input className="form-control" required placeholder="Valor (R$)" value={recValor} onChange={(e) => setRecValor(e.target.value)} />
          <select className="form-control" value={recForma} onChange={(e) => setRecForma(e.target.value)}>
            <option value="Boleto">Boleto</option>
            <option value="PIX">PIX</option>
            <option value="Crediário">Crediário</option>
            <option value="Cartão de Crédito">Cartão de Crédito</option>
            <option value="Débito">Débito</option>
            <option value="Dinheiro">Dinheiro</option>
          </select>
          <input
            className="form-control"
            placeholder="Conta/Cartão (ex.: Conta Cresol, Cartão Itaú)"
            value={recContaOuCartao}
            onChange={(e) => setRecContaOuCartao(e.target.value)}
          />
          <input
            className="form-control"
            type="number"
            min={0}
            max={240}
            placeholder="Parcelas rest. (opcional)"
            value={recParcelas}
            onChange={(e) => setRecParcelas(e.target.value)}
          />
          <select className="form-control" value={recCat} onChange={(e) => setRecCat(e.target.value)}>
            {CATEGORIAS_OPCOES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input className="form-control" type="number" min={1} max={31} placeholder="Dia (1-31)" value={recDia} onChange={(e) => setRecDia(e.target.value)} />
          <button type="submit" disabled={salvandoRec} className="btn btn-primary" style={{ fontWeight: 700 }}>
            <Plus size={14} /> {salvandoRec ? 'Salvando...' : 'Adicionar'}
          </button>
        </form>

        {(premium?.recorrencias || []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
            Nenhuma conta fixa cadastrada. Você também pode mandar no WhatsApp: <em>&quot;Todo dia 5 tem 1200 de aluguel&quot;</em>.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Descrição</th>
                  <th>Pagamento / Conta</th>
                  <th>Categoria</th>
                  <th>Dia / Prazo</th>
                  <th style={{ textAlign: 'right' }}>Valor</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {(premium?.recorrencias || []).map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 700, fontSize: 13.5 }}>{r.descricao}</td>
                    <td style={{ fontSize: 12.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
                      {r.formaPagamento || 'PIX'}
                      {r.contaOuCartao ? ` · ${r.contaOuCartao}` : ''}
                    </td>
                    <td style={{ fontSize: 13 }}>{r.categoria}</td>
                    <td style={{ fontSize: 13 }}>
                      Todo dia {r.diaVencimento}
                      {Number(r.parcelasRestantes || 0) > 0 && (
                        <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: 'var(--dk-tx-b45309, #b45309)' }}>
                          · faltam {r.parcelasRestantes}x
                        </span>
                      )}
                      {r.noGoogleAgenda && (
                        <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)' }}>· 📅 Google Agenda</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: r.tipo === 'receita' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                      {r.tipo === 'receita' ? '+' : '-'}{fmt.currency(r.valor)}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        onClick={() => handleExcluir('recorrencia', r.id)}
                        style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. Regras Personalizadas da IA ("Ensinar Categorias") */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <h3 style={{ margin: '0 0 6px', fontSize: 16.5, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
          <Brain size={18} color="#600000" /> Ensinar Categorias para a IA
        </h3>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
          Diga palavras-chave que a IA deve classificar sempre na mesma categoria (também funciona no WhatsApp: <em>&quot;Guincho é sempre Transporte&quot;</em>).
        </p>
        <form onSubmit={handleAddRegra} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, marginBottom: 12 }}>
          <input className="form-control" required placeholder="Quando aparecer (ex.: guincho, michelle, padaria)" value={regraTermo} onChange={(e) => setRegraTermo(e.target.value)} />
          <select className="form-control" value={regraCat} onChange={(e) => setRegraCat(e.target.value)}>
            {CATEGORIAS_OPCOES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <button type="submit" disabled={salvandoRegra} className="btn btn-primary" style={{ fontWeight: 700 }}>
            <Plus size={14} /> Ensinar
          </button>
        </form>

        {(premium?.regras || []).length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(premium?.regras || []).map((rg) => (
              <span
                key={rg.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))',
                  border: '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                  borderRadius: 99,
                  padding: '5px 12px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                }}
              >
                &quot;{rg.termo}&quot; → <span style={{ color: 'var(--dk-tx-600000, #600000)' }}>{rg.categoria}</span>
                <button
                  type="button"
                  onClick={() => handleExcluir('regra', rg.id)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                >
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 5. Modo Pequeno Empresário / MEI (Caixa PJ Separado, "Quem me deve", Retirada de Sócio e Orçamento/Recibo PDF) */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 7 }}>
              <Briefcase size={18} color="#600000" /> Modo Pequeno Empresário &amp; MEI (PF + PJ no mesmo WhatsApp)
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
              Para quem trabalha sozinho: separe o caixa da empresa do pessoal, acompanhe o Termômetro do Teto MEI (2026 + Próximo Ano Super MEI já ajustado), gere Pix Copia e Cola e feche o mês para a contabilidade em 1 clique.
            </p>
          </div>
          <button
            type="button"
            disabled={gerandoDossiePj}
            onClick={handleBaixarDossieContabilPj}
            className="btn"
            style={{
              background: 'var(--accent, #600000)',
              color: '#fff',
              border: 'none',
              borderRadius: 10,
              fontWeight: 700,
              fontSize: 12.5,
              padding: '8px 14px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <FileText size={14} /> {gerandoDossiePj ? 'Gerando PDF...' : 'Fechar Mês p/ Contador (Dossiê PDF)'}
          </button>
        </div>

        {/* Termômetro do Limite MEI (2026: R$ 81.000/ano + Próximo Ano Super MEI: R$ 144.913,41/ano ajustado) */}
        <div
          style={{
            background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
            border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            borderRadius: 14,
            padding: '14px 16px',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <div>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>
                📊 Termômetro Anual do Limite MEI — Faturado no Ano:{' '}
                <span style={{ color: 'var(--accent, var(--dk-tx-600000, #600000))' }}>
                  {fmt.currency(premium?.empresaInfo?.faturamentoAcumuladoAnoPj || 0)}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 2 }}>
                Teto Vigente: <strong>{fmt.currency(premium?.empresaInfo?.tetoMeiVigente || 81000)}/ano</strong> ({premium?.empresaInfo?.percentualMeiVigente || 0}% usado) ·{' '}
                Próximo Ano Ajustado (Super MEI): <strong>{fmt.currency(premium?.empresaInfo?.tetoMeiProximoAno || 144913.41)}/ano</strong> ({premium?.empresaInfo?.percentualMeiProximoAno || 0}%)
              </div>
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 800,
                padding: '3px 10px',
                borderRadius: 99,
                background:
                  (premium?.empresaInfo?.percentualMeiVigente || 0) >= 75
                    ? 'var(--dk-bg-fecaca, #fecaca)'
                    : 'var(--dk-bg-dcfce7, #dcfce7)',
                color:
                  (premium?.empresaInfo?.percentualMeiVigente || 0) >= 75
                    ? 'var(--dk-tx-b91c1c, #b91c1c)'
                    : 'var(--dk-tx-15803d, #15803d)',
              }}
            >
              {(premium?.empresaInfo?.percentualMeiVigente || 0) >= 75
                ? '🚨 Atenção: Planejar Migração ME / Super MEI'
                : '✅ Dentro do Limite MEI'}
            </span>
          </div>

          <div style={{ height: 9, background: 'var(--border, var(--dk-bg-e6e4de, #e6e4de))', borderRadius: 99, overflow: 'hidden', marginBottom: 10 }}>
            <div
              style={{
                width: `${Math.min(100, premium?.empresaInfo?.percentualMeiVigente || 0)}%`,
                height: '100%',
                background:
                  (premium?.empresaInfo?.percentualMeiVigente || 0) >= 80
                    ? '#b91c1c'
                    : (premium?.empresaInfo?.percentualMeiVigente || 0) >= 65
                      ? '#b45309'
                      : '#15803d',
                borderRadius: 99,
              }}
            />
          </div>

          <form onSubmit={handleSalvarCfgPj} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
            <input
              className="form-control"
              placeholder="Chave PIX da Empresa (p/ gerar Copia e Cola nas cobranças)"
              value={chavePixEmp}
              onChange={(e) => setChavePixEmp(e.target.value)}
            />
            <select className="form-control" value={tetoMeiSelect} onChange={(e) => setTetoMeiSelect(e.target.value)}>
              <option value="81000">Teto MEI Atual (R$ 81.000,00 / ano — R$ 6.750/mês)</option>
              <option value="144913.41">Novo Teto Super MEI Próximo Ano (R$ 144.913,41 / ano — R$ 12.076/mês)</option>
              <option value="130000">Teto Transição MEI (R$ 130.000,00 / ano)</option>
              <option value="251600">MEI Caminhoneiro (R$ 251.600,00 / ano)</option>
            </select>
            <button type="submit" disabled={salvandoCfgPj} className="btn btn-secondary" style={{ fontWeight: 700, fontSize: 12.5 }}>
              {salvandoCfgPj ? 'Salvando...' : 'Salvar Chave Pix & Teto MEI'}
            </button>
          </form>
        </div>

        {/* KPIs Caixa da Empresa (PJ) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10, marginBottom: 18 }}>
          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Faturamento PJ (Mês)</div>
            <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 2 }}>
              {fmt.currency(premium?.empresaInfo?.faturamentoPj || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Custos/Despesas PJ</div>
            <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 2 }}>
              {fmt.currency(premium?.empresaInfo?.despesasPj || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Lucro Operacional PJ</div>
            <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--accent, var(--dk-tx-600000, #600000))', marginTop: 2 }}>
              {fmt.currency(premium?.empresaInfo?.lucroOperacionalPj || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Retiradas p/ Pessoal (PF)</div>
            <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginTop: 2 }}>
              {fmt.currency(premium?.empresaInfo?.retiradasSocioPj || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Falta Receber (Clientes)</div>
            <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--dk-tx-b45309, #b45309)', marginTop: 2 }}>
              {fmt.currency(premium?.empresaInfo?.faltaReceberPj || 0)}
            </div>
          </div>
        </div>

        {/* Bloco 1: Retirada de Sócio (PJ -> PF) + Orçamento/Recibo PDF em 10s */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 14, marginBottom: 18 }}>
          <form
            onSubmit={handleRetiradaSocio}
            style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}
          >
            <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginBottom: 4 }}>
              🔀 Retirada de Sócio / Pró-labore (PJ → PF)
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginBottom: 10 }}>
              Lança automaticamente a saída na Empresa (PJ) e a entrada no seu Pessoal (PF). No WhatsApp: <em>&quot;Tirei 3000 da empresa pra minha conta pessoal&quot;</em>.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 6 }}>
              <input
                className="form-control"
                required
                placeholder="Valor (R$)"
                value={retiradaVal}
                onChange={(e) => setRetiradaVal(e.target.value)}
              />
              <input
                className="form-control"
                placeholder="Conta (ex.: Conta Cresol)"
                value={retiradaConta}
                onChange={(e) => setRetiradaConta(e.target.value)}
              />
              <button type="submit" disabled={salvandoRetirada} className="btn btn-primary" style={{ fontWeight: 700 }}>
                Transferir
              </button>
            </div>
          </form>

          <form
            onSubmit={handleGerarDocPdfPj}
            style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 12, padding: 14 }}
          >
            <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              <FileText size={15} color="#600000" /> Gerador de Orçamento &amp; Recibo em PDF
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginBottom: 10 }}>
              No WhatsApp basta mandar: <em>&quot;Gera um orçamento para Maria Silva de instalação no valor de 1450&quot;</em>.
            </div>
            <div className="fp-doc-pj-grid" style={{ display: 'grid', gridTemplateColumns: '110px minmax(0, 1fr) 100px', gap: 6, marginBottom: 6 }}>
              <select className="form-control" value={docTipoPj} onChange={(e) => setDocTipoPj(e.target.value === 'recibo' ? 'recibo' : 'orcamento')}>
                <option value="orcamento">Orçamento</option>
                <option value="recibo">Recibo</option>
              </select>
              <input
                className="form-control"
                required
                placeholder="Nome do Cliente"
                value={docClientePj}
                onChange={(e) => setDocClientePj(e.target.value)}
              />
              <input
                className="form-control"
                required
                placeholder="Valor R$"
                value={docValorPj}
                onChange={(e) => setDocValorPj(e.target.value)}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 6 }}>
              <input
                className="form-control"
                placeholder="Serviço ou produto (ex.: Manutenção / Consultoria)"
                value={docServicoPj}
                onChange={(e) => setDocServicoPj(e.target.value)}
              />
              <button type="submit" disabled={gerandoDocPj} className="btn btn-primary" style={{ fontWeight: 700 }}>
                {gerandoDocPj ? 'Gerando...' : 'Baixar PDF'}
              </button>
            </div>
          </form>
        </div>

        {/* Bloco 2: "Quem me deve" / Contas a Receber de Clientes com Mensagem de Cobrança */}
        <div style={{ fontWeight: 800, fontSize: 14.5, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginBottom: 8 }}>
          🤝 Quem tem para me pagar (Contas a Receber de Clientes)
        </div>
        <form onSubmit={handleAddRecebivelPj} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 12 }}>
          <input className="form-control" required placeholder="Cliente (ex.: Marcos)" value={cliNomePj} onChange={(e) => setCliNomePj(e.target.value)} />
          <input className="form-control" placeholder="Referente a (ex.: Serviço / Venda)" value={cliDescPj} onChange={(e) => setCliDescPj(e.target.value)} />
          <input className="form-control" required placeholder="Valor (R$)" value={cliValorPj} onChange={(e) => setCliValorPj(e.target.value)} />
          <input className="form-control" type="date" required value={cliVencPj} onChange={(e) => setCliVencPj(e.target.value)} />
          <button type="submit" disabled={salvandoRecPj} className="btn btn-primary" style={{ fontWeight: 700 }}>
            <Plus size={14} /> Anotar a Receber
          </button>
        </form>

        {(premium?.recebiveisPj || []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
            Nenhum cliente pendente. No WhatsApp você pode mandar: <em>&quot;Vendi 850 pro Marcos pra receber dia 15&quot;</em> e perguntar <em>&quot;Quem me deve?&quot;</em>.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Vencimento</th>
                  <th>Cliente</th>
                  <th>Referente a</th>
                  <th style={{ textAlign: 'right' }}>Valor</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Cobrança / Baixa</th>
                </tr>
              </thead>
              <tbody>
                {(premium?.recebiveisPj || []).map((rec) => (
                  <tr key={rec.id}>
                    <td style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{rec.dataVencimento}</td>
                    <td style={{ fontWeight: 800, fontSize: 13.5 }}>{rec.clienteNome}</td>
                    <td style={{ fontSize: 13 }}>{rec.descricao}</td>
                    <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)' }}>{fmt.currency(rec.valor)}</td>
                    <td>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 99,
                          background: rec.status === 'recebido' ? 'var(--dk-bg-dcfce7, #dcfce7)' : 'var(--dk-bg-fef3c7, #fef3c7)',
                          color: rec.status === 'recebido' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)',
                        }}
                      >
                        {rec.status === 'recebido' ? 'Recebido ✅' : 'Pendente ⏳'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {rec.status === 'pendente' && (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => {
                                navigator.clipboard.writeText(rec.mensagemCobranca);
                                toast.success(`Mensagem de cobrança para ${rec.clienteNome} copiada! Basta colar no WhatsApp dele.`);
                              }}
                            >
                              <Copy size={12} /> Copiar Cobrança
                            </button>
                            {rec.pixCopiaECola && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--accent, var(--dk-tx-600000, #600000))', fontWeight: 700 }}
                                onClick={() => {
                                  navigator.clipboard.writeText(rec.pixCopiaECola || '');
                                  toast.success(`Código Pix Copia e Cola de ${fmt.currency(rec.valor)} copiado!`);
                                }}
                              >
                                Pix Copia e Cola
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 700 }}
                              onClick={() => handleBaixarRecebivelPj(rec.id, rec.clienteNome)}
                            >
                              Já Recebi ✅
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleExcluir('recebivel_pj', rec.id)}
                          style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
