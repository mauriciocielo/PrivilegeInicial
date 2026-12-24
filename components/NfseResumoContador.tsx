'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Filter,
  Plus,
  Printer,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { NotaContadorItem, ResumoFiscalContador } from '../lib/nfse/resumo-contador';

interface EmpresaOpcao {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
}

interface AlertaCert {
  nome: string;
  diasRestantes: number;
  validoAte: string;
}

const RESUMO_VAZIO: ResumoFiscalContador = {
  documentos: { regular: 0, cancelada: 0, substituida: 0, total: 0 },
  totais: { vServ: 0, vDescIncond: 0, vDescCond: 0, vDR: 0, vTotalRet: 0, vLiq: 0 },
  retencoes: { vIssqnRetido: 0, vRetCP: 0, vRetIRRF: 0, vRetCSLL: 0, total: 0 },
  impostos: { vIssqn: 0, vPis: 0, vCofins: 0, total: 0 },
  ibsCbs: { vIBSUF: 0, vIBSMun: 0, vCBS: 0, vIBSSN: 0, vCBSSN: 0, total: 0 },
};

function fmtNum(v: number): string {
  return (Number(v) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDataHoraBr(dataEmissao: string, createdAt: string): string {
  const ymd = String(dataEmissao || '').slice(0, 10);
  const dataBr = /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? ymd.split('-').reverse().join('/') : ymd || '—';
  let hora = '';
  if (createdAt) {
    const dt = new Date(createdAt);
    if (!Number.isNaN(dt.getTime())) {
      hora = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
  }
  return hora ? `${dataBr} ${hora}` : dataBr;
}

function fmtCompetencia(raw: string): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}/.test(s)) return `${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return s || '—';
}

function calcularDatasPeriodo(preset: 'mes_atual' | 'mes_anterior' | 'ultimos_30' | 'personalizado') {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  if (preset === 'mes_anterior') {
    const ini = new Date(ano, mes - 1, 1);
    const fim = new Date(ano, mes, 0);
    return { ini: iso(ini), fim: iso(fim) };
  }
  if (preset === 'ultimos_30') {
    const ini = new Date(hoje.getTime() - 30 * 24 * 60 * 60 * 1000);
    return { ini: iso(ini), fim: iso(hoje) };
  }
  const ini = new Date(ano, mes, 1);
  const fim = new Date(ano, mes + 1, 0);
  return { ini: iso(ini), fim: iso(fim) };
}

function valStyle(v: number, corPositiva?: string) {
  if (!v || Math.abs(v) < 0.005) {
    return { color: 'var(--text-muted)', opacity: 0.5, fontWeight: 400 } as const;
  }
  return { color: corPositiva || 'var(--text-primary)', fontWeight: 700 } as const;
}

export default function NfseResumoContador({
  embutido = false,
  headerTabs,
  empresaInicialId,
  onEmpresaChange,
  onIrParaEmissor,
  onNovaNota,
}: {
  embutido?: boolean;
  headerTabs?: ReactNode;
  empresaInicialId?: string;
  onEmpresaChange?: (empresaId: string) => void;
  onIrParaEmissor?: () => void;
  onNovaNota?: (empresaId: string) => void;
} = {}) {
  const router = useRouter();
  const periodoInicial = calcularDatasPeriodo('mes_atual');

  const [empresas, setEmpresas] = useState<EmpresaOpcao[]>([]);
  const [empresaId, setEmpresaId] = useState(empresaInicialId || 'todas');
  const [notaDetalhe, setNotaDetalhe] = useState<NotaContadorItem | null>(null);
  const [tipo, setTipo] = useState<'emitidas' | 'tomadas' | 'todas'>('emitidas');
  const [baseData, setBaseData] = useState<'emissao' | 'competencia'>('emissao');
  const [periodo, setPeriodo] = useState<'mes_atual' | 'mes_anterior' | 'ultimos_30' | 'personalizado'>('mes_atual');
  const [dataInicio, setDataInicio] = useState(periodoInicial.ini);
  const [dataFim, setDataFim] = useState(periodoInicial.fim);
  const [situacao, setSituacao] = useState<'todas' | 'regular' | 'cancelada' | 'substituida'>('todas');
  const [retencao, setRetencao] = useState<'todas' | 'com_ret' | 'sem_ret'>('todas');
  const [busca, setBusca] = useState('');

  const [notas, setNotas] = useState<NotaContadorItem[]>([]);
  const [resumo, setResumo] = useState<ResumoFiscalContador>(RESUMO_VAZIO);
  const [totalEmpresas, setTotalEmpresas] = useState(0);
  const [empresasNoResultado, setEmpresasNoResultado] = useState(0);
  const [alertasCertificado, setAlertasCertificado] = useState<AlertaCert[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [sincronizando, setSincronizando] = useState(false);

  const carregar = useCallback(
    async (overrides?: {
      empresaId?: string;
      tipo?: string;
      baseData?: string;
      dataInicio?: string;
      dataFim?: string;
      situacao?: string;
      retencao?: string;
      busca?: string;
    }) => {
      setCarregando(true);
      try {
        const params = new URLSearchParams();
        params.set('empresaId', overrides?.empresaId ?? empresaId);
        params.set('tipo', overrides?.tipo ?? tipo);
        params.set('baseData', overrides?.baseData ?? baseData);
        const dIni = overrides?.dataInicio ?? dataInicio;
        const dFim = overrides?.dataFim ?? dataFim;
        if (dIni) params.set('dataInicio', dIni);
        if (dFim) params.set('dataFim', dFim);
        params.set('situacao', overrides?.situacao ?? situacao);
        params.set('retencao', overrides?.retencao ?? retencao);
        const q = (overrides?.busca ?? busca).trim();
        if (q) params.set('q', q);

        const res = await fetch(`/api/nfse/resumo-contador?${params.toString()}`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast.error(d.error || 'Erro ao carregar resumo fiscal.');
          return;
        }
        setEmpresas(Array.isArray(d.empresas) ? d.empresas : []);
        setNotas(Array.isArray(d.notas) ? d.notas : []);
        setResumo(d.resumo || RESUMO_VAZIO);
        setTotalEmpresas(Number(d.totalEmpresas || 0));
        setEmpresasNoResultado(Number(d.empresasNoResultado || 0));
        setAlertasCertificado(Array.isArray(d.alertasCertificado) ? d.alertasCertificado : []);
      } finally {
        setCarregando(false);
      }
    },
    [empresaId, tipo, baseData, dataInicio, dataFim, situacao, retencao, busca]
  );

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sincronizarEmpresaAtual = async () => {
    if (!empresaId || empresaId === 'todas') {
      toast.info('Selecione uma empresa específica no seletor superior para sincronizar notas do Portal Nacional (ADN).');
      return;
    }
    setSincronizando(true);
    try {
      const res = await fetch(`/api/nfse/emissores/${encodeURIComponent(empresaId)}/notas`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ meses: 2 }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao sincronizar notas no ADN.');
        return;
      }
      toast.success(
        d.criadas > 0
          ? `${d.criadas} nota(s) sincronizada(s) (${d.criadasEmitidas || 0} emitidas, ${d.criadasTomadas || 0} tomadas)!`
          : 'Nenhuma nota nova no portal para esta empresa.'
      );
      carregar();
    } finally {
      setSincronizando(false);
    }
  };

  const limparFiltros = () => {
    const p = calcularDatasPeriodo('mes_atual');
    setTipo('emitidas');
    setBaseData('emissao');
    setPeriodo('mes_atual');
    setDataInicio(p.ini);
    setDataFim(p.fim);
    setSituacao('todas');
    setRetencao('todas');
    setBusca('');
    carregar({
      tipo: 'emitidas',
      baseData: 'emissao',
      dataInicio: p.ini,
      dataFim: p.fim,
      situacao: 'todas',
      retencao: 'todas',
      busca: '',
    });
  };

  const exportarPlanilhaExcel = async () => {
    if (notas.length === 0) {
      toast.info('Nenhuma nota no filtro atual para exportar.');
      return;
    }
    const XLSX = await import('xlsx');
    const linhasNotas = notas.map((n) => ({
      Geração: fmtDataHoraBr(n.dataEmissao, n.createdAt),
      Competência: fmtCompetencia(n.dataCompetencia),
      Empresa: n.empresaNome,
      Papel: n.papel === 'emitida' ? 'Emitida' : 'Tomada',
      'CPF/CNPJ Contraparte': n.contraparteDoc,
      'Tomador / Prestador': n.contraparteNome,
      'NFS-e': n.numero,
      Situação: n.situacao === 'regular' ? 'Regular' : n.situacao === 'cancelada' ? 'Cancelada' : 'Substituída',
      vServ: n.vServ,
      vDescIncond: n.vDescIncond,
      vDescCond: n.vDescCond,
      vDR: n.vDR,
      'vISSQN Retido': n.vIssqnRetido,
      vRetCP: n.vRetCP,
      vRetIRRF: n.vRetIRRF,
      vRetCSLL: n.vRetCSLL,
      vTotalRet: n.vTotalRet,
      vLiq: n.vLiq,
      vISSQN: n.vIssqn,
      vPis: n.vPis,
      vCofins: n.vCofins,
      vIBSUF: n.vIBSUF,
      vIBSMun: n.vIBSMun,
      vCBS: n.vCBS,
      'Chave de Acesso': n.chaveAcesso,
    }));

    const linhasResumo = [
      { Bloco: 'Documentos', Campo: 'Regular', Valor: resumo.documentos.regular },
      { Bloco: 'Documentos', Campo: 'Cancelada', Valor: resumo.documentos.cancelada },
      { Bloco: 'Documentos', Campo: 'Substituída', Valor: resumo.documentos.substituida },
      { Bloco: 'Documentos', Campo: 'Total', Valor: resumo.documentos.total },
      { Bloco: 'Totais (só Regular)', Campo: 'vServ', Valor: resumo.totais.vServ },
      { Bloco: 'Totais (só Regular)', Campo: 'vDescIncond', Valor: resumo.totais.vDescIncond },
      { Bloco: 'Totais (só Regular)', Campo: 'vDescCond', Valor: resumo.totais.vDescCond },
      { Bloco: 'Totais (só Regular)', Campo: 'vDR', Valor: resumo.totais.vDR },
      { Bloco: 'Totais (só Regular)', Campo: 'vTotalRet', Valor: resumo.totais.vTotalRet },
      { Bloco: 'Totais (só Regular)', Campo: 'vLiq', Valor: resumo.totais.vLiq },
      { Bloco: 'Retenções (só Regular)', Campo: 'vISSQN retido', Valor: resumo.retencoes.vIssqnRetido },
      { Bloco: 'Retenções (só Regular)', Campo: 'vRetCP', Valor: resumo.retencoes.vRetCP },
      { Bloco: 'Retenções (só Regular)', Campo: 'vRetIRRF', Valor: resumo.retencoes.vRetIRRF },
      { Bloco: 'Retenções (só Regular)', Campo: 'vRetCSLL', Valor: resumo.retencoes.vRetCSLL },
      { Bloco: 'Retenções (só Regular)', Campo: 'Total Retenções', Valor: resumo.retencoes.total },
      { Bloco: 'Impostos (só Regular)', Campo: 'vISSQN', Valor: resumo.impostos.vIssqn },
      { Bloco: 'Impostos (só Regular)', Campo: 'vPis', Valor: resumo.impostos.vPis },
      { Bloco: 'Impostos (só Regular)', Campo: 'vCofins', Valor: resumo.impostos.vCofins },
      { Bloco: 'Impostos (só Regular)', Campo: 'Total Impostos', Valor: resumo.impostos.total },
      { Bloco: 'IBS/CBS (só Regular)', Campo: 'vIBSUF', Valor: resumo.ibsCbs.vIBSUF },
      { Bloco: 'IBS/CBS (só Regular)', Campo: 'vIBSMun', Valor: resumo.ibsCbs.vIBSMun },
      { Bloco: 'IBS/CBS (só Regular)', Campo: 'vCBS', Valor: resumo.ibsCbs.vCBS },
      { Bloco: 'IBS/CBS (só Regular)', Campo: 'vIBSSN', Valor: resumo.ibsCbs.vIBSSN },
      { Bloco: 'IBS/CBS (só Regular)', Campo: 'vCBSSN', Valor: resumo.ibsCbs.vCBSSN },
      { Bloco: 'IBS/CBS (só Regular)', Campo: 'Total IBS/CBS', Valor: resumo.ibsCbs.total },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasNotas), 'NFS-e');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasResumo), 'Resumo Fiscal');
    XLSX.writeFile(wb, `resumo-nfse-contador-${dataInicio || 'periodo'}.xlsx`);
    toast.success('Planilha Excel gerada!');
  };

  const abrirRelacaoImpressao = () => {
    if (notas.length === 0) {
      toast.info('Nenhuma nota no filtro atual para gerar relação.');
      return;
    }
    const win = window.open('', '_blank', 'width=1020,height=780');
    if (!win) {
      toast.info('Habilite pop-ups para imprimir/salvar a relação em PDF.');
      return;
    }
    const empSel = empresas.find((e) => e.id === empresaId);
    const tituloEmp = empSel ? `${empSel.razaoSocial} (${empSel.cnpj})` : `Todas as empresas (${empresasNoResultado})`;
    const linhasHtml = notas
      .map(
        (n) => `<tr>
          <td>${fmtDataHoraBr(n.dataEmissao, n.createdAt)}</td>
          <td>${fmtCompetencia(n.dataCompetencia)}</td>
          <td>${n.contraparteDoc} - ${n.contraparteNome}</td>
          <td style="text-align:right">${n.numero}</td>
          <td style="text-align:right">${fmtNum(n.vServ)}</td>
          <td style="text-align:center">${n.situacao === 'regular' ? 'Regular' : n.situacao === 'cancelada' ? 'Cancelada' : 'Substituída'}</td>
        </tr>`
      )
      .join('');

    win.document.open();
    win.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8" /><title>Relação NFS-e · ${tituloEmp}</title>
      <style>
        body { font-family: Arial, sans-serif; color: #141413; margin: 24px; font-size: 12px; }
        h1 { font-size: 18px; margin: 0 0 4px; color: #600000; }
        .sub { color: #555; margin-bottom: 16px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
        th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
        th { background: #f6f5f2; font-size: 11px; text-transform: uppercase; }
        .grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }
        .box { border: 1px solid #ddd; border-radius: 6px; padding: 8px 10px; background: #faf9f6; }
        .box h3 { font-size: 11px; margin: 0 0 6px; color: #600000; border-bottom: 1px solid #e5e5e5; padding-bottom: 4px; }
        .row { display: flex; justify-content: space-between; font-size: 11px; padding: 2px 0; }
        .row.tot { font-weight: bold; border-top: 1px solid #ccc; margin-top: 4px; padding-top: 4px; }
      </style></head><body>
      <h1>Relação de NFS-e · Resumo Contábil</h1>
      <div class="sub">${tituloEmp} · Período: ${dataInicio.split('-').reverse().join('/')} a ${dataFim.split('-').reverse().join('/')} · ${notas.length} registro(s)</div>
      <table><thead><tr><th>Geração</th><th>Competência</th><th>Contraparte</th><th style="text-align:right">NFS-e</th><th style="text-align:right">Preço Serviço (R$)</th><th style="text-align:center">Situação</th></tr></thead><tbody>${linhasHtml}</tbody></table>
      <div class="grid">
        <div class="box"><h3>Documentos</h3><div class="row"><span>Regular</span><span>${resumo.documentos.regular}</span></div><div class="row"><span>Cancelada</span><span>${resumo.documentos.cancelada}</span></div><div class="row"><span>Substituída</span><span>${resumo.documentos.substituida}</span></div><div class="row tot"><span>Total</span><span>${resumo.documentos.total}</span></div></div>
        <div class="box"><h3>Totais (só Regular)</h3><div class="row"><span>vServ</span><span>${fmtNum(resumo.totais.vServ)}</span></div><div class="row"><span>vDescIncond</span><span>${fmtNum(resumo.totais.vDescIncond)}</span></div><div class="row"><span>vDescCond</span><span>${fmtNum(resumo.totais.vDescCond)}</span></div><div class="row"><span>vDR</span><span>${fmtNum(resumo.totais.vDR)}</span></div><div class="row"><span>vTotalRet</span><span>${fmtNum(resumo.totais.vTotalRet)}</span></div><div class="row tot"><span>vLiq</span><span>${fmtNum(resumo.totais.vLiq)}</span></div></div>
        <div class="box"><h3>Retenções (só Regular)</h3><div class="row"><span>vISSQN retido</span><span>${fmtNum(resumo.retencoes.vIssqnRetido)}</span></div><div class="row"><span>vRetCP</span><span>${fmtNum(resumo.retencoes.vRetCP)}</span></div><div class="row"><span>vRetIRRF</span><span>${fmtNum(resumo.retencoes.vRetIRRF)}</span></div><div class="row"><span>vRetCSLL</span><span>${fmtNum(resumo.retencoes.vRetCSLL)}</span></div><div class="row tot"><span>Total</span><span>${fmtNum(resumo.retencoes.total)}</span></div></div>
        <div class="box"><h3>Impostos (só Regular)</h3><div class="row"><span>vISSQN</span><span>${fmtNum(resumo.impostos.vIssqn)}</span></div><div class="row"><span>vPis</span><span>${fmtNum(resumo.impostos.vPis)}</span></div><div class="row"><span>vCofins</span><span>${fmtNum(resumo.impostos.vCofins)}</span></div><div class="row tot"><span>Total</span><span>${fmtNum(resumo.impostos.total)}</span></div></div>
        <div class="box"><h3>IBS/CBS (só Regular)</h3><div class="row"><span>vIBSUF</span><span>${fmtNum(resumo.ibsCbs.vIBSUF)}</span></div><div class="row"><span>vIBSMun</span><span>${fmtNum(resumo.ibsCbs.vIBSMun)}</span></div><div class="row"><span>vCBS</span><span>${fmtNum(resumo.ibsCbs.vCBS)}</span></div><div class="row"><span>vIBSSN</span><span>${fmtNum(resumo.ibsCbs.vIBSSN)}</span></div><div class="row"><span>vCBSSN</span><span>${fmtNum(resumo.ibsCbs.vCBSSN)}</span></div><div class="row tot"><span>Total</span><span>${fmtNum(resumo.ibsCbs.total)}</span></div></div>
      </div>
      <script>window.onload = () => setTimeout(() => window.print(), 300);</script></body></html>`);
    win.document.close();
  };

  const baixarPacoteLote = (formato: 'pdf_unico' | 'ambos') => {
    if (notas.length === 0) {
      toast.info('Nenhuma nota filtrada para baixar.');
      return;
    }
    const empIds = Array.from(new Set(notas.map((n) => n.empresaId)));
    if (empIds.length > 1) {
      toast.info('Selecione uma empresa específica no topo para baixar o DANFSe único ou o pacote ZIP.');
      return;
    }
    const ids = notas.slice(0, 200).map((n) => n.id).join(',');
    window.open(`/api/nfse/emissores/${encodeURIComponent(empIds[0])}/exportar?ids=${encodeURIComponent(ids)}&formato=${formato}`, '_blank');
  };

  return (
    <div
      className={embutido ? undefined : 'page-body'}
      style={{
        padding: embutido ? '0' : '16px 22px',
        background: embutido ? 'transparent' : 'var(--bg-base, var(--dk-bg-f6f5f2, #f6f5f2))',
        minHeight: embutido ? undefined : '100%',
        overflowX: 'clip',
      }}
    >
      <div
        className="nfse-workbench-frame"
        style={{
          width: '100%',
          maxWidth: 1480,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 14,
          border: '1px solid var(--border)',
          background: 'var(--bg-card)',
          boxShadow: '0 8px 28px rgba(20, 20, 19, 0.06)',
          overflow: 'hidden',
        }}
      >
        {/* 1. Barra Superior Compacta no Padrão Claro do Sistema */}
        <div
          style={{
            background: 'linear-gradient(180deg, var(--dk-bg-ffffff, #ffffff) 0%, var(--dk-bg-faf9f6, #faf9f6) 100%)',
            color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
            padding: '11px 18px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  background: 'rgba(96, 0, 0, 0.08)',
                  border: '1px solid rgba(96, 0, 0, 0.18)',
                  color: 'var(--accent, var(--dk-tx-600000, #600000))',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <ReceiptText size={16} />
              </span>
              <div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', letterSpacing: '-0.01em', lineHeight: 1.15 }}>
                  Resumo NFS-e · Painel Contábil
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                  Consulta fiscal, conferência de retenções, IBS/CBS e download em lote
                </div>
              </div>
            </div>
            {headerTabs}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {onNovaNota && (
              <button
                type="button"
                onClick={() => onNovaNota(empresaId)}
                className="btn btn-primary"
                style={{ height: 31, padding: '0 13px', fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                title="Abrir tela de emissão de NFS-e"
              >
                <Plus size={14} /> Nova Nota
              </button>
            )}

            <button
              type="button"
              disabled={sincronizando}
              onClick={sincronizarEmpresaAtual}
              className={onNovaNota ? 'btn btn-secondary' : 'btn btn-primary'}
              style={{ height: 31, padding: '0 12px', fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              title="Buscar notas novas no Portal Nacional (ADN)"
            >
              <RefreshCw size={13} className={sincronizando ? 'animate-spin' : ''} />
              {sincronizando ? 'Sincronizando...' : 'Sincronizar ADN'}
            </button>

            {!headerTabs && (
              <button
                type="button"
                onClick={() => {
                  if (onIrParaEmissor) {
                    onIrParaEmissor();
                    return;
                  }
                  const emCliente = typeof window !== 'undefined' && window.location.pathname.startsWith('/cliente');
                  router.push(emCliente ? '/cliente/nfse' : '/consultor/nfse');
                }}
                className="btn btn-secondary"
                style={{ height: 31, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <FileText size={13} /> Voltar à Empresa
              </button>
            )}

            <select
              className="form-control"
              style={{
                minWidth: 250,
                maxWidth: 360,
                height: 31,
                padding: '0 10px',
                fontSize: 12,
                fontWeight: 600,
                background: 'var(--dk-bg-ffffff, #ffffff)',
                color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
                borderColor: 'var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                borderRadius: 8,
              }}
              value={empresaId}
              onChange={(e) => {
                const v = e.target.value;
                setEmpresaId(v);
                onEmpresaChange?.(v);
                carregar({ empresaId: v });
              }}
            >
              <option value="todas">TODAS AS EMPRESAS ({totalEmpresas})</option>
              {empresas.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.razaoSocial} — {emp.cnpj}
                </option>
              ))}
            </select>

            {empresaId !== 'todas' && totalEmpresas > 1 && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 31, padding: '0 10px', fontSize: 11.5 }}
                onClick={() => {
                  setEmpresaId('todas');
                  onEmpresaChange?.('todas');
                  carregar({ empresaId: 'todas' });
                }}
                title="Voltar para visão consolidada de todas as empresas"
              >
                Todas
              </button>
            )}
          </div>
        </div>

        {/* 2. Faixa de Filtros Compacta em 2 Linhas (Estilo Workbench Contábil) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            carregar();
          }}
          style={{
            padding: '10px 16px',
            background: 'var(--bg-card2)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
            {/* Pílula segmentada: Emitidas | Tomadas | Todas */}
            <div className="nfse-seg">
              {([
                { v: 'emitidas', label: 'Emitidas' },
                { v: 'tomadas', label: 'Tomadas' },
                { v: 'todas', label: 'Todas' },
              ] as const).map((op) => (
                <button
                  key={op.v}
                  type="button"
                  onClick={() => {
                    setTipo(op.v);
                    carregar({ tipo: op.v });
                  }}
                  className={`nfse-seg-btn${tipo === op.v ? ' active' : ''}`}
                >
                  {op.label}
                </button>
              ))}
            </div>

            {/* Pílula segmentada: Períodos rápidos */}
            <div className="nfse-seg">
              {([
                { v: 'mes_atual', label: 'Este mês' },
                { v: 'mes_anterior', label: 'Mês anterior' },
                { v: 'ultimos_30', label: '30 dias' },
              ] as const).map((op) => (
                <button
                  key={op.v}
                  type="button"
                  onClick={() => {
                    setPeriodo(op.v);
                    const dt = calcularDatasPeriodo(op.v);
                    setDataInicio(dt.ini);
                    setDataFim(dt.fim);
                    carregar({ dataInicio: dt.ini, dataFim: dt.fim });
                  }}
                  className={`nfse-seg-btn${periodo === op.v ? ' active' : ''}`}
                >
                  {op.label}
                </button>
              ))}
            </div>

            <input
              type="date"
              className="form-control"
              style={{ height: 31, fontSize: 12, width: 128, padding: '0 8px' }}
              value={dataInicio}
              onChange={(e) => {
                setPeriodo('personalizado');
                setDataInicio(e.target.value);
              }}
            />

            <input
              type="date"
              className="form-control"
              style={{ height: 31, fontSize: 12, width: 128, padding: '0 8px' }}
              value={dataFim}
              onChange={(e) => {
                setPeriodo('personalizado');
                setDataFim(e.target.value);
              }}
            />

            <select
              className="form-control"
              style={{ height: 31, fontSize: 12, width: 132, padding: '0 8px' }}
              value={baseData}
              onChange={(e) => setBaseData(e.target.value as any)}
            >
              <option value="emissao">Data geração</option>
              <option value="competencia">Competência</option>
            </select>

            <select
              className="form-control"
              style={{ height: 31, fontSize: 12, width: 145, padding: '0 8px' }}
              value={situacao}
              onChange={(e) => setSituacao(e.target.value as any)}
            >
              <option value="todas">Todas situações</option>
              <option value="regular">Somente Regular</option>
              <option value="cancelada">Somente Cancelada</option>
              <option value="substituida">Somente Substituída</option>
            </select>

            <select
              className="form-control"
              style={{ height: 31, fontSize: 12, width: 175, padding: '0 8px' }}
              value={retencao}
              onChange={(e) => setRetencao(e.target.value as any)}
            >
              <option value="todas">Com/sem retenção</option>
              <option value="com_ret">Só com retenções</option>
              <option value="sem_ret">Sem retenções</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 320px', minWidth: 220 }}>
              <Search size={13} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input
                className="form-control"
                style={{ height: 31, paddingLeft: 30, fontSize: 12 }}
                placeholder="Procurar por número, nome, CNPJ, chave de acesso, descrição ou código do serviço"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>

            <button
              type="submit"
              disabled={carregando}
              className="btn btn-primary"
              style={{ height: 31, padding: '0 16px', fontSize: 12, fontWeight: 600 }}
            >
              <Filter size={12} /> {carregando ? 'Filtrando...' : 'Filtrar'}
            </button>

            <button
              type="button"
              onClick={limparFiltros}
              className="btn btn-secondary"
              style={{ height: 31, padding: '0 12px', fontSize: 12 }}
            >
              <RotateCcw size={12} /> Limpar
            </button>
          </div>
        </form>

        {/* 3. Tabela Contábil de Alta Densidade (Estrela da Tela) */}
        <div style={{ minHeight: 340, maxHeight: 'calc(100vh - 430px)', overflowY: 'auto', overflowX: 'auto', background: 'var(--bg-card)' }}>
          <table className="data-table nfse-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th style={{ padding: '8px 12px' }}>Geração</th>
                <th style={{ padding: '8px 12px' }}>Competência</th>
                <th style={{ padding: '8px 12px' }}>{tipo === 'tomadas' ? 'Prestador' : 'Emitida para'}</th>
                {empresaId === 'todas' && <th style={{ padding: '8px 12px' }}>Empresa</th>}
                <th style={{ padding: '8px 12px', textAlign: 'right' }}>NFS-e</th>
                <th style={{ padding: '8px 12px', textAlign: 'right' }}>Preço Serviço (R$)</th>
                <th style={{ padding: '8px 12px', textAlign: 'center' }}>Situação</th>
                <th style={{ padding: '8px 12px', textAlign: 'center' }}>PDF / XML</th>
              </tr>
            </thead>
            <tbody>
              {carregando ? (
                <tr>
                  <td colSpan={empresaId === 'todas' ? 8 : 7} style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)', fontSize: 13 }}>
                    Carregando notas fiscais...
                  </td>
                </tr>
              ) : notas.length === 0 ? (
                <tr>
                  <td colSpan={empresaId === 'todas' ? 8 : 7} style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)', fontSize: 13 }}>
                    Nenhuma NFS-e encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                notas.map((n, idx) => (
                  <tr
                    key={n.id}
                    onClick={() => setNotaDetalhe(n)}
                    style={{
                      cursor: 'pointer',
                      background:
                        notaDetalhe?.id === n.id
                          ? 'rgba(96, 0, 0, 0.06)'
                          : idx % 2 === 1
                            ? 'rgba(246, 245, 242, 0.55)'
                            : undefined,
                      opacity: n.situacao === 'cancelada' ? 0.62 : 1,
                    }}
                    title="Clique para abrir conferência rápida desta nota"
                  >
                    <td style={{ padding: '6px 12px', whiteSpace: 'nowrap', fontSize: 12 }}>{fmtDataHoraBr(n.dataEmissao, n.createdAt)}</td>
                    <td style={{ padding: '6px 12px', whiteSpace: 'nowrap', fontSize: 12 }}>{fmtCompetencia(n.dataCompetencia)}</td>
                    <td style={{ padding: '6px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 260 }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 18,
                            height: 18,
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            background: n.papel === 'emitida' ? '#1d4ed8' : '#600000',
                            color: '#ffffff',
                            flexShrink: 0,
                          }}
                          title={n.papel === 'emitida' ? 'Tomador' : 'Prestador'}
                        >
                          {n.papel === 'emitida' ? 'T' : 'P'}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)' }}>
                          {n.contraparteDoc ? `${n.contraparteDoc} - ` : ''}
                          {n.contraparteNome || 'Não informado'}
                        </span>
                      </div>
                    </td>
                    {empresaId === 'todas' && (
                      <td style={{ padding: '6px 12px', fontSize: 11.5, color: 'var(--text-secondary)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {n.empresaNome}
                      </td>
                    )}
                    <td style={{ padding: '6px 12px', textAlign: 'right', fontSize: 12, fontWeight: 600 }}>{n.numero || '—'}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'right', fontSize: 12, fontWeight: 600 }}>{fmtNum(n.vServ)}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center' }}>
                      {n.situacao === 'regular' ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--green)' }} title="Regular / Autorizada">
                          <CheckCircle2 size={14} /> Regular
                        </span>
                      ) : n.situacao === 'cancelada' ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--red)' }} title="Cancelada">
                          <XCircle size={14} /> Cancelada
                        </span>
                      ) : (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600, color: 'var(--blue)' }} title="Substituída">
                          Substituída
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'inline-flex', gap: 2 }}>
                        <a
                          href={`/api/nfse/${encodeURIComponent(n.id)}/danfse`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="nfse-act-btn pdf"
                          title="Baixar DANFSe (PDF)"
                        >
                          <FileText size={12} /> PDF
                        </a>
                        <a
                          href={`/api/nfse/${encodeURIComponent(n.id)}/xml`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="nfse-act-btn xml"
                          title="Baixar XML Oficial"
                        >
                          <FileCode2 size={12} /> XML
                        </a>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* 4. Barra Centralizada de Exportação (Planilha · Relação · DANFSe · Zip) + Contador */}
        <div
          style={{
            padding: '9px 16px',
            background: 'var(--bg-card2)',
            borderTop: '1px solid var(--border)',
            borderBottom: '1px solid var(--border)',
            display: 'grid',
            gridTemplateColumns: '1fr auto 1fr',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div />
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" onClick={exportarPlanilhaExcel} className="cli-icon-action" style={{ height: 30, padding: '0 13px', color: 'var(--green)', fontWeight: 600, background: 'var(--bg-card)' }}>
              <FileSpreadsheet size={13} /> Planilha
            </button>
            <button type="button" onClick={abrirRelacaoImpressao} className="cli-icon-action" style={{ height: 30, padding: '0 13px', color: 'var(--dk-tx-b91c1c, #b91c1c)', fontWeight: 600, background: 'var(--bg-card)' }}>
              <Printer size={13} /> Relação
            </button>
            <button type="button" onClick={() => baixarPacoteLote('pdf_unico')} className="cli-icon-action" style={{ height: 30, padding: '0 13px', fontWeight: 600, background: 'var(--bg-card)' }}>
              <FileText size={13} /> DANFSe
            </button>
            <button type="button" onClick={() => baixarPacoteLote('ambos')} className="cli-icon-action" style={{ height: 30, padding: '0 13px', color: 'var(--accent)', fontWeight: 600, background: 'var(--bg-card)' }}>
              <Archive size={13} /> Zip
            </button>
          </div>
          <div style={{ textAlign: 'right', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
            {notas.length} registro(s) · {empresasNoResultado} empresa(s)
          </div>
        </div>

        {/* 5. Rodapé Fiscal de 5 Colunas — Balancete Executivo com Destaque Inteligente */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 1, background: 'var(--border-light)' }}>
          {/* 1. Documentos (clicável para filtrar situação) */}
          <div style={{ padding: '12px 16px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 7 }}>Documentos</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                {([
                  { key: 'regular', label: 'Regular', qtd: resumo.documentos.regular, cor: '#15803d' },
                  { key: 'cancelada', label: 'Cancelada', qtd: resumo.documentos.cancelada, cor: '#b91c1c' },
                  { key: 'substituida', label: 'Substituída', qtd: resumo.documentos.substituida, cor: '#b45309' },
                ] as const).map((item) => {
                  const ativo = situacao === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        const prox = ativo ? 'todas' : item.key;
                        setSituacao(prox);
                        carregar({ situacao: prox });
                      }}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        width: '100%',
                        border: 'none',
                        borderRadius: 5,
                        padding: '2px 5px',
                        margin: '0 -5px',
                        background: ativo ? 'rgba(96, 0, 0, 0.08)' : 'transparent',
                        cursor: 'pointer',
                        fontSize: 12,
                        textAlign: 'left',
                      }}
                      title={`Filtrar por ${item.label}`}
                    >
                      <span style={{ color: ativo ? 'var(--accent)' : 'var(--text-secondary)', fontWeight: ativo ? 700 : 400 }}>{item.label}</span>
                      <span style={valStyle(item.qtd, item.cor)}>{item.qtd}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSituacao('todas');
                carregar({ situacao: 'todas' });
              }}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                width: '100%',
                border: 'none',
                borderTop: '1px solid var(--border-light)',
                padding: '6px 0 0',
                marginTop: 6,
                background: 'transparent',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--text-primary)',
                fontVariantNumeric: 'tabular-nums',
              }}
              title="Mostrar todas as situações"
            >
              <span>Total</span>
              <span>{resumo.documentos.total}</span>
            </button>
          </div>

          {/* 2. Totais (só Regular) */}
          <div style={{ padding: '12px 16px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 7 }}>Totais (só Regular)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vServ</span><span style={valStyle(resumo.totais.vServ)}>{fmtNum(resumo.totais.vServ)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vDescIncond</span><span style={valStyle(resumo.totais.vDescIncond)}>{fmtNum(resumo.totais.vDescIncond)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vDescCond</span><span style={valStyle(resumo.totais.vDescCond)}>{fmtNum(resumo.totais.vDescCond)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vDR</span><span style={valStyle(resumo.totais.vDR)}>{fmtNum(resumo.totais.vDR)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vTotalRet</span><span style={valStyle(resumo.totais.vTotalRet, '#b45309')}>{fmtNum(resumo.totais.vTotalRet)}</span></div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 13, fontWeight: 800, color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>
              <span>vLiq</span>
              <span>{fmtNum(resumo.totais.vLiq)}</span>
            </div>
          </div>

          {/* 3. Retenções (só Regular) */}
          <div style={{ padding: '12px 16px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 7 }}>Retenções (só Regular)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vISSQN retido</span><span style={valStyle(resumo.retencoes.vIssqnRetido)}>{fmtNum(resumo.retencoes.vIssqnRetido)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vRetCP</span><span style={valStyle(resumo.retencoes.vRetCP)}>{fmtNum(resumo.retencoes.vRetCP)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vRetIRRF</span><span style={valStyle(resumo.retencoes.vRetIRRF)}>{fmtNum(resumo.retencoes.vRetIRRF)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vRetCSLL</span><span style={valStyle(resumo.retencoes.vRetCSLL)}>{fmtNum(resumo.retencoes.vRetCSLL)}</span></div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const prox = retencao === 'com_ret' ? 'todas' : 'com_ret';
                setRetencao(prox);
                carregar({ retencao: prox });
              }}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                width: '100%',
                border: 'none',
                borderTop: '1px solid var(--border-light)',
                padding: '6px 4px 2px',
                marginTop: 6,
                borderRadius: 5,
                background: retencao === 'com_ret' ? 'rgba(96, 0, 0, 0.08)' : 'transparent',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 700,
                color: retencao === 'com_ret' ? 'var(--accent)' : 'var(--text-primary)',
                fontVariantNumeric: 'tabular-nums',
              }}
              title="Clique para filtrar somente notas com retenções"
            >
              <span>Total {retencao === 'com_ret' ? '(Filtrado)' : ''}</span>
              <span style={valStyle(resumo.retencoes.total, '#b45309')}>{fmtNum(resumo.retencoes.total)}</span>
            </button>
          </div>

          {/* 4. Impostos (só Regular) */}
          <div style={{ padding: '12px 16px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 7 }}>Impostos (só Regular)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vISSQN</span><span style={valStyle(resumo.impostos.vIssqn)}>{fmtNum(resumo.impostos.vIssqn)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vPis</span><span style={valStyle(resumo.impostos.vPis)}>{fmtNum(resumo.impostos.vPis)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vCofins</span><span style={valStyle(resumo.impostos.vCofins)}>{fmtNum(resumo.impostos.vCofins)}</span></div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 12.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              <span>Total</span>
              <span style={valStyle(resumo.impostos.total, '#0c5ba8')}>{fmtNum(resumo.impostos.total)}</span>
            </div>
          </div>

          {/* 5. IBS/CBS (só Regular) */}
          <div style={{ padding: '12px 16px', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 7 }}>IBS/CBS (só Regular)</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vIBSUF</span><span style={valStyle(resumo.ibsCbs.vIBSUF)}>{fmtNum(resumo.ibsCbs.vIBSUF)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vIBSMun</span><span style={valStyle(resumo.ibsCbs.vIBSMun)}>{fmtNum(resumo.ibsCbs.vIBSMun)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vCBS</span><span style={valStyle(resumo.ibsCbs.vCBS)}>{fmtNum(resumo.ibsCbs.vCBS)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vIBSSN</span><span style={valStyle(resumo.ibsCbs.vIBSSN)}>{fmtNum(resumo.ibsCbs.vIBSSN)}</span></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>vCBSSN</span><span style={valStyle(resumo.ibsCbs.vCBSSN)}>{fmtNum(resumo.ibsCbs.vCBSSN)}</span></div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 6, fontSize: 12.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              <span>Total</span>
              <span style={valStyle(resumo.ibsCbs.total)}>{fmtNum(resumo.ibsCbs.total)}</span>
            </div>
          </div>
        </div>

        {/* 6. Barra de Status Inferior (Empresas + Alerta de Certificados) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '7px 16px',
            background: 'var(--bg-card2)',
            borderTop: '1px solid var(--border)',
            fontSize: 11.5,
            color: 'var(--text-muted)',
          }}
        >
          <span>{totalEmpresas} empresa(s) cadastrada(s)</span>
          {alertasCertificado.length > 0 && (
            <span style={{ color: 'var(--yellow)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <AlertTriangle size={12} />
              {alertasCertificado.length} certificado(s) vence(m) em breve: o mais próximo ({alertasCertificado[0].nome}) em{' '}
              {alertasCertificado[0].diasRestantes <= 0
                ? 'VENCIDO'
                : `${alertasCertificado[0].diasRestantes} dia(s)`}
            </span>
          )}
          <button
            type="button"
            onClick={() => carregar()}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary)',
              fontSize: 11.5,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <RefreshCw size={11} /> Atualizar
          </button>
        </div>
      </div>

      {/* 7. Drawer Lateral de Conferência Rápida da NFS-e */}
      {notaDetalhe && (
        <div
          onClick={() => setNotaDetalhe(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(20, 20, 19, 0.32)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="nfse-workbench-frame"
            style={{
              width: 450,
              maxWidth: '94vw',
              height: '100%',
              background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))',
              boxShadow: '-12px 0 36px rgba(20, 20, 19, 0.16)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Cabeçalho do Drawer */}
            <div
              style={{
                padding: '14px 18px',
                background: 'linear-gradient(180deg, var(--dk-bg-ffffff, #ffffff) 0%, var(--dk-bg-faf9f6, #faf9f6) 100%)',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                    NFS-e nº {notaDetalhe.numero || '—'}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '1px 7px',
                      borderRadius: 99,
                      background:
                        notaDetalhe.situacao === 'regular'
                          ? 'var(--dk-bg-f0fdf4, #f0fdf4)'
                          : notaDetalhe.situacao === 'cancelada'
                            ? 'var(--dk-bg-fef2f2, #fef2f2)'
                            : 'var(--dk-bg-eff6ff, #eff6ff)',
                      color:
                        notaDetalhe.situacao === 'regular'
                          ? 'var(--dk-tx-15803d, #15803d)'
                          : notaDetalhe.situacao === 'cancelada'
                            ? 'var(--dk-tx-b91c1c, #b91c1c)'
                            : 'var(--dk-tx-1d4ed8, #1d4ed8)',
                    }}
                  >
                    {notaDetalhe.situacao === 'regular' ? 'Regular' : notaDetalhe.situacao === 'cancelada' ? 'Cancelada' : 'Substituída'}
                  </span>
                  <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                    {notaDetalhe.papel === 'emitida' ? 'Emitida' : 'Tomada'}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Emissão {fmtDataHoraBr(notaDetalhe.dataEmissao, notaDetalhe.createdAt)} · Comp. {fmtCompetencia(notaDetalhe.dataCompetencia)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotaDetalhe(null)}
                aria-label="Fechar conferência"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg-card2)',
                  color: 'var(--text-secondary)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={15} />
              </button>
            </div>

            {/* Ações rápidas */}
            <div style={{ padding: '10px 18px', background: 'var(--bg-card2)', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a
                href={`/api/nfse/${encodeURIComponent(notaDetalhe.id)}/danfse`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary"
                style={{ height: 30, padding: '0 12px', fontSize: 12, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <FileText size={13} /> Abrir DANFSe (PDF)
              </a>
              <a
                href={`/api/nfse/${encodeURIComponent(notaDetalhe.id)}/xml`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
                style={{ height: 30, padding: '0 12px', fontSize: 12, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <FileCode2 size={13} /> Baixar XML
              </a>
              {notaDetalhe.chaveAcesso && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 30, padding: '0 10px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5, marginLeft: 'auto' }}
                  onClick={() => {
                    navigator.clipboard?.writeText(notaDetalhe.chaveAcesso);
                    toast.success('Chave de acesso copiada!');
                  }}
                >
                  <Copy size={12} /> Chave
                </button>
              )}
            </div>

            {/* Corpo do Drawer */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Partes */}
              <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border-light)', borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                    {notaDetalhe.papel === 'emitida' ? 'Tomador (Cliente)' : 'Prestador (Fornecedor)'}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', marginTop: 2 }}>
                    {notaDetalhe.contraparteNome || 'Não informado'}
                  </div>
                  {notaDetalhe.contraparteDoc && (
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                      {notaDetalhe.contraparteDoc}
                    </div>
                  )}
                </div>
                <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 7 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                    Empresa Escriturada
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginTop: 1 }}>
                    {notaDetalhe.empresaNome} · {notaDetalhe.empresaCnpj}
                  </div>
                </div>
              </div>

              {/* Serviço & Discriminação */}
              <div>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 5 }}>
                  Discriminação do Serviço {notaDetalhe.codigoServico ? `· Cód. ${notaDetalhe.codigoServico}` : ''}
                </div>
                <div
                  style={{
                    background: 'var(--bg-card2)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 10,
                    padding: '10px 12px',
                    fontSize: 12.5,
                    color: 'var(--text-primary)',
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                    maxHeight: 150,
                    overflowY: 'auto',
                  }}
                >
                  {notaDetalhe.discriminacao || 'Sem discriminação registrada.'}
                </div>
              </div>

              {/* Detalhamento Fiscal */}
              <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                <div style={{ padding: '8px 12px', background: 'var(--bg-card2)', borderBottom: '1px solid var(--border-light)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
                  Detalhamento Fiscal (R$)
                </div>
                <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Valor dos Serviços (vServ)</span><span style={valStyle(notaDetalhe.vServ)}>{fmtNum(notaDetalhe.vServ)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Desconto Incondicionado</span><span style={valStyle(notaDetalhe.vDescIncond)}>{fmtNum(notaDetalhe.vDescIncond)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Desconto Condicionado</span><span style={valStyle(notaDetalhe.vDescCond)}>{fmtNum(notaDetalhe.vDescCond)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Deduções / Reduções (vDR)</span><span style={valStyle(notaDetalhe.vDR)}>{fmtNum(notaDetalhe.vDR)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--text-secondary)' }}>Total Retenções</span><span style={valStyle(notaDetalhe.vTotalRet, '#b45309')}>{fmtNum(notaDetalhe.vTotalRet)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-light)', paddingTop: 6, marginTop: 2, fontSize: 13.5, fontWeight: 800, color: 'var(--accent)' }}>
                    <span>Valor Líquido (vLiq)</span>
                    <span>R$ {fmtNum(notaDetalhe.vLiq)}</span>
                  </div>
                </div>
              </div>

              {/* Retenções + Impostos + IBS/CBS */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={{ border: '1px solid var(--border-light)', borderRadius: 10, padding: '10px 12px', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>Retenções</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}><span>ISSQN Ret.</span><span style={valStyle(notaDetalhe.vIssqnRetido, '#b45309')}>{fmtNum(notaDetalhe.vIssqnRetido)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}><span>INSS (CP)</span><span style={valStyle(notaDetalhe.vRetCP, '#b45309')}>{fmtNum(notaDetalhe.vRetCP)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}><span>IRRF</span><span style={valStyle(notaDetalhe.vRetIRRF, '#b45309')}>{fmtNum(notaDetalhe.vRetIRRF)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>CSLL</span><span style={valStyle(notaDetalhe.vRetCSLL, '#b45309')}>{fmtNum(notaDetalhe.vRetCSLL)}</span></div>
                </div>
                <div style={{ border: '1px solid var(--border-light)', borderRadius: 10, padding: '10px 12px', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>Impostos &amp; IBS/CBS</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}><span>ISSQN</span><span style={valStyle(notaDetalhe.vIssqn, '#0c5ba8')}>{fmtNum(notaDetalhe.vIssqn)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}><span>PIS</span><span style={valStyle(notaDetalhe.vPis, '#0c5ba8')}>{fmtNum(notaDetalhe.vPis)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}><span>COFINS</span><span style={valStyle(notaDetalhe.vCofins, '#0c5ba8')}>{fmtNum(notaDetalhe.vCofins)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>IBS / CBS</span><span style={valStyle(notaDetalhe.vIBSUF + notaDetalhe.vIBSMun + notaDetalhe.vCBS + notaDetalhe.vIBSSN + notaDetalhe.vCBSSN)}>{fmtNum(notaDetalhe.vIBSUF + notaDetalhe.vIBSMun + notaDetalhe.vCBS + notaDetalhe.vIBSSN + notaDetalhe.vCBSSN)}</span></div>
                </div>
              </div>

              {/* Chave de Acesso */}
              {notaDetalhe.chaveAcesso && (
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', marginBottom: 4 }}>
                    Chave de Acesso NFS-e
                  </div>
                  <div
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 11,
                      padding: '8px 10px',
                      borderRadius: 8,
                      background: 'var(--bg-card2)',
                      border: '1px solid var(--border-light)',
                      wordBreak: 'break-all',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {notaDetalhe.chaveAcesso}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
