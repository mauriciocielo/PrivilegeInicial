'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Hammer,
  HardHat,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Share2,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { fmt } from '../lib/reports';
import { confirmAsync } from './ConfirmProvider';
import { parseValorBR } from '../lib/valor-br';
import CompartilharResourceModal from './CompartilharResourceModal';
import {
  CATEGORIAS_FORNECEDOR_OBRA,
  gerarLinkWaMe,
  montarMensagemCotacaoFornecedor,
  montarMensagemPedidoCompraFornecedor,
} from '../lib/financas-pessoais-obras-utils';

export interface EtapaObra {
  id: string;
  obraId: string;
  nome: string;
  ordem: number;
  orcamentoPrevisto: number;
  status: string;
  progressoPct: number;
}

export interface ObraItem {
  id: string;
  nome: string;
  clienteNome: string;
  endereco: string;
  status: 'orcamento' | 'em_andamento' | 'pausada' | 'concluida';
  orcamentoPrevisto: number;
  dataInicio: string;
  previsaoEntrega: string;
  progressoPct: number;
  observacoes: string;
  etapas: EtapaObra[];
  resumo: {
    totalGasto: number;
    totalPago: number;
    totalPendente: number;
    totalMaterial: number;
    totalMaoDeObra: number;
    saldoOrcamento: number;
    percentualConsumido: number;
    estourouOrcamento: boolean;
    alertaOrcamento: boolean;
    progressoMedioEtapas: number;
    gastoPorEtapa: Record<string, number>;
  };
}

export interface FornecedorObra {
  id: string;
  nome: string;
  categoria: string;
  telefone: string;
  cidade: string;
  contatoNome: string;
  observacoes: string;
}

export interface PropostaCotacaoItem {
  id: string;
  cotacaoId: string;
  fornecedorId: string;
  fornecedorNome: string;
  fornecedorTelefone: string;
  status: string;
  valorTotal: number;
  prazoEntrega: string;
  condicaoPagamento: string;
  observacao: string;
  enviadoVia: string;
  enviadoEm: string | null;
  respondidoEm: string | null;
  ehMelhorPreco: boolean;
  diferencaParaMelhor: number;
}

export interface CotacaoObraItem {
  id: string;
  obraId: string;
  etapaId: string;
  titulo: string;
  categoria: string;
  itensTexto: string;
  prazoDesejado: string;
  status: string;
  fornecedorAprovadoId: string;
  valorAprovado: number;
  valorOrcamentoCliente?: number;
  createdAt: string;
  comparativo: {
    propostasOrdenadas: PropostaCotacaoItem[];
    melhorPropostaId: string | null;
    menorValor: number;
    maiorValor: number;
    mediaValores: number;
    economiaVsMedia: number;
    economiaVsMaior: number;
  };
}

export interface GastoObraItem {
  id: string;
  obraId: string;
  etapaId: string;
  lancamentoId: string;
  cotacaoId: string;
  fornecedorId: string;
  tipo: 'material' | 'mao_de_obra' | 'servico' | 'equipamento' | 'taxa';
  descricao: string;
  valor: number;
  data: string;
  formaPagamento: string;
  contaOuCartao: string;
  status: 'pago' | 'pendente';
}

interface ObrasResponse {
  construtorNome: string;
  resumoGeral: {
    totalObras: number;
    obrasAtivas: number;
    orcamentoTotalPrevisto: number;
    totalRealizadoPago: number;
    totalPendenteObras: number;
    cotacoesAbertas: number;
    totalFornecedores: number;
  };
  obras: ObraItem[];
  fornecedores: FornecedorObra[];
  cotacoes: CotacaoObraItem[];
  gastos: GastoObraItem[];
}

const LABELS_STATUS_OBRA: Record<string, { label: string; bg: string; cor: string }> = {
  orcamento: { label: 'Orçamento', bg: '#eff6ff', cor: '#1d4ed8' },
  em_andamento: { label: 'Em andamento', bg: '#dcfce7', cor: '#166534' },
  pausada: { label: 'Pausada', bg: '#fef3c7', cor: '#92400e' },
  concluida: { label: 'Concluída', bg: '#f1f5f9', cor: '#334155' },
};

const LABELS_TIPO_GASTO: Record<string, string> = {
  material: 'Material',
  mao_de_obra: 'Mão de Obra / Diária',
  servico: 'Serviço / Terceirizado',
  equipamento: 'Equipamento / Locação',
  taxa: 'Taxa / Projeto / Alvará',
};

export default function FinancasPessoaisObrasTab({
  contasBancarias = [],
  onAtualizado,
}: {
  contasBancarias?: Array<{ id: string; nome: string; saldoAtual: number }>;
  onAtualizado: () => void;
}) {
  const [subAba, setSubAba] = useState<'obras' | 'cotacoes' | 'fornecedores' | 'gastos'>('obras');
  const [dados, setDados] = useState<ObrasResponse | null>(null);
  const [carregando, setCarregando] = useState(true);

  // Obra expandida / formulários
  const [obraExpandidaId, setObraExpandidaId] = useState<string | null>(null);
  const [formObraAberto, setFormObraAberto] = useState(false);
  const [editObraId, setEditObraId] = useState<string | null>(null);
  const [obraNome, setObraNome] = useState('');
  const [obraCliente, setObraCliente] = useState('');
  const [obraEndereco, setObraEndereco] = useState('');
  const [obraOrcamento, setObraOrcamento] = useState('');
  const [obraStatus, setObraStatus] = useState<'orcamento' | 'em_andamento' | 'pausada' | 'concluida'>('em_andamento');
  const [obraPrevisao, setObraPrevisao] = useState('');
  const [salvandoObra, setSalvandoObra] = useState(false);

  // Nova etapa em obra
  const [novaEtapaNome, setNovaEtapaNome] = useState('');
  const [novaEtapaOrc, setNovaEtapaOrc] = useState('');

  // Form Lançar Gasto / Diária na Obra
  const [modalGastoObraId, setModalGastoObraId] = useState<string>('');
  const [gastoEtapaId, setGastoEtapaId] = useState('');
  const [gastoTipo, setGastoTipo] = useState<'material' | 'mao_de_obra' | 'servico' | 'equipamento' | 'taxa'>('material');
  const [gastoDesc, setGastoDesc] = useState('');
  const [gastoValor, setGastoValor] = useState('');
  const [gastoData, setGastoData] = useState(() => new Date().toISOString().slice(0, 10));
  const [gastoForma, setGastoForma] = useState('PIX');
  const [gastoConta, setGastoConta] = useState('');
  const [gastoStatus, setGastoStatus] = useState<'pago' | 'pendente'>('pago');
  const [gastoFornId, setGastoFornId] = useState('');
  const [salvandoGasto, setSalvandoGasto] = useState(false);

  // Form Fornecedor
  const [editFornId, setEditFornId] = useState<string | null>(null);
  const [fornNome, setFornNome] = useState('');
  const [fornCat, setFornCat] = useState<string>(CATEGORIAS_FORNECEDOR_OBRA[0]);
  const [fornTel, setFornTel] = useState('');
  const [fornCidade, setFornCidade] = useState('');
  const [fornContato, setFornContato] = useState('');
  const [fornObs, setFornObs] = useState('');
  const [filtroFornCat, setFiltroFornCat] = useState('');
  const [buscaForn, setBuscaForn] = useState('');
  const [salvandoForn, setSalvandoForn] = useState(false);

  // Form Nova Cotação
  const [cotObraId, setCotObraId] = useState('');
  const [cotEtapaId, setCotEtapaId] = useState('');
  const [cotTitulo, setCotTitulo] = useState('');
  const [cotCat, setCotCat] = useState<string>(CATEGORIAS_FORNECEDOR_OBRA[0]);
  const [cotPrazo, setCotPrazo] = useState('');
  const [cotItens, setCotItens] = useState('');
  const [cotFornIds, setCotFornIds] = useState<string[]>([]);
  const [salvandoCot, setSalvandoCot] = useState(false);
  const [linksGerados, setLinksGerados] = useState<Array<{ fornecedorNome: string; linkWaMe: string; enviado: boolean }>>([]);
  const [modalShareObra, setModalShareObra] = useState<{
    recursoId: string;
    titulo: string;
    valorTotal?: number;
    destinatarioNome?: string;
  } | null>(null);
  const [valorClienteInput, setValorClienteInput] = useState<Record<string, string>>({});

  // Registro inline de proposta recebida de fornecedor
  const [editPropId, setEditPropId] = useState<string | null>(null);
  const [propValor, setPropValor] = useState('');
  const [propPrazo, setPropPrazo] = useState('');
  const [propCondicao, setPropCondicao] = useState('PIX / À vista');
  const [propObs, setPropObs] = useState('');

  // Modal Aprovar & Comprar
  const [modalAprovar, setModalAprovar] = useState<{
    cotacao: CotacaoObraItem;
    proposta: PropostaCotacaoItem;
  } | null>(null);
  const [aprovarValor, setAprovarValor] = useState('');
  const [aprovarStatusPag, setAprovarStatusPag] = useState<'pago' | 'pendente'>('pago');
  const [aprovarDataPag, setAprovarDataPag] = useState(() => new Date().toISOString().slice(0, 10));
  const [aprovarFormaPag, setAprovarFormaPag] = useState('PIX');
  const [aprovarConta, setAprovarConta] = useState('');
  const [aprovarEnviarWhats, setAprovarEnviarWhats] = useState(true);
  const [aprovando, setAprovando] = useState(false);

  // Filtros da aba Gastos
  const [filtroGastoObraId, setFiltroGastoObraId] = useState('');
  const [filtroGastoTipo, setFiltroGastoTipo] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/financas-pessoais/obras');
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        setDados(d);
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const handleSalvarObra = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoObra(true);
    try {
      const orc = parseValorBR(obraOrcamento) || 0;
      const res = await fetch('/api/financas-pessoais/obras', {
        method: editObraId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: editObraId ? 'editar_obra' : 'criar_obra',
          id: editObraId || undefined,
          nome: obraNome.trim(),
          clienteNome: obraCliente.trim(),
          endereco: obraEndereco.trim(),
          orcamentoPrevisto: orc,
          status: obraStatus,
          previsaoEntrega: obraPrevisao,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar obra.');
        return;
      }
      toast.success(editObraId ? 'Obra atualizada!' : 'Obra cadastrada com etapas padrão!');
      setFormObraAberto(false);
      setEditObraId(null);
      setObraNome('');
      setObraCliente('');
      setObraEndereco('');
      setObraOrcamento('');
      setObraPrevisao('');
      await carregar();
      if (!editObraId && d.id) setObraExpandidaId(d.id);
    } finally {
      setSalvandoObra(false);
    }
  };

  const handleAtualizarEtapa = async (et: EtapaObra, progressoPct: number) => {
    const res = await fetch('/api/financas-pessoais/obras', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'editar_etapa',
        id: et.id,
        nome: et.nome,
        orcamentoPrevisto: et.orcamentoPrevisto,
        progressoPct,
      }),
    });
    if (res.ok) {
      toast.success(`Etapa "${et.nome}" em ${progressoPct}%!`);
      carregar();
    }
  };

  const handleAddEtapa = async (obraId: string) => {
    if (!novaEtapaNome.trim()) return;
    const res = await fetch('/api/financas-pessoais/obras', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'criar_etapa',
        obraId,
        nome: novaEtapaNome.trim(),
        orcamentoPrevisto: parseValorBR(novaEtapaOrc) || 0,
      }),
    });
    if (res.ok) {
      toast.success('Etapa adicionada!');
      setNovaEtapaNome('');
      setNovaEtapaOrc('');
      carregar();
    }
  };

  const handleSalvarGastoObra = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoGasto(true);
    try {
      const res = await fetch('/api/financas-pessoais/obras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'lancar_gasto_obra',
          obraId: modalGastoObraId,
          etapaId: gastoEtapaId,
          fornecedorId: gastoFornId,
          tipo: gastoTipo,
          descricao: gastoDesc.trim(),
          valor: parseValorBR(gastoValor) || 0,
          data: gastoData,
          formaPagamento: gastoForma,
          contaOuCartao: gastoConta,
          status: gastoStatus,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao lançar gasto na obra.');
        return;
      }
      toast.success('Gasto lançado na obra e integrado ao seu financeiro!');
      setModalGastoObraId('');
      setGastoDesc('');
      setGastoValor('');
      await carregar();
      onAtualizado();
    } finally {
      setSalvandoGasto(false);
    }
  };

  const handleSalvarFornecedor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoForn(true);
    try {
      const res = await fetch('/api/financas-pessoais/obras', {
        method: editFornId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: editFornId ? 'editar_fornecedor' : 'criar_fornecedor',
          id: editFornId || undefined,
          nome: fornNome.trim(),
          categoria: fornCat,
          telefone: fornTel.trim(),
          cidade: fornCidade.trim(),
          contatoNome: fornContato.trim(),
          observacoes: fornObs.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar fornecedor.');
        return;
      }
      toast.success(editFornId ? 'Fornecedor atualizado!' : 'Fornecedor cadastrado!');
      setEditFornId(null);
      setFornNome('');
      setFornTel('');
      setFornCidade('');
      setFornContato('');
      setFornObs('');
      carregar();
    } finally {
      setSalvandoForn(false);
    }
  };

  const handleCriarCotacao = async (enviarViaSistema: boolean) => {
    if (!cotTitulo.trim() || !cotItens.trim()) {
      toast.error('Informe o título e a lista de materiais para cotar.');
      return;
    }
    if (cotFornIds.length === 0) {
      toast.error('Selecione ao menos 1 fornecedor.');
      return;
    }
    setSalvandoCot(true);
    try {
      const res = await fetch('/api/financas-pessoais/obras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_cotacao',
          obraId: cotObraId,
          etapaId: cotEtapaId,
          titulo: cotTitulo.trim(),
          categoria: cotCat,
          prazoDesejado: cotPrazo.trim(),
          itensTexto: cotItens.trim(),
          fornecedorIds: cotFornIds,
          enviarAgora: enviarViaSistema,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao criar cotação.');
        return;
      }
      const resultados = Array.isArray(d.resultadosEnvio) ? d.resultadosEnvio : [];
      setLinksGerados(resultados);
      const qtdEnv = Number(d.enviadosWhatsapp || 0);
      if (enviarViaSistema && qtdEnv > 0) {
        toast.success(`Cotação enviada pelo Léo para ${qtdEnv} fornecedor(es) no WhatsApp!`);
      } else if (enviarViaSistema) {
        toast.info('Cotação criada! O servidor WhatsApp não entregou automático — use os botões Abrir no WhatsApp abaixo.');
      } else {
        toast.success('Cotação criada! Clique para abrir no seu WhatsApp com o texto pronto.');
      }
      setCotTitulo('');
      setCotItens('');
      setCotPrazo('');
      setCotFornIds([]);
      carregar();
    } finally {
      setSalvandoCot(false);
    }
  };

  const handleDispararCotacao = async (cotacaoId: string, propostaId?: string, modo: 'sistema' | 'link' = 'sistema') => {
    const res = await fetch('/api/financas-pessoais/obras', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao: 'disparar_cotacao_whatsapp', cotacaoId, propostaId, modo }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao enviar cotação.');
      return;
    }
    const saidas = Array.isArray(d.saidas) ? d.saidas : [];
    if (modo === 'link' && saidas[0]?.linkWaMe) {
      window.open(saidas[0].linkWaMe, '_blank', 'noopener,noreferrer');
      carregar();
      return;
    }
    if (Number(d.enviados || 0) > 0) {
      toast.success(`Mensagem enviada pelo Léo para ${d.enviados} fornecedor(es)!`);
    } else if (saidas[0]?.linkWaMe) {
      toast.info(saidas[0].motivo || 'Abrindo WhatsApp com a mensagem pronta...');
      window.open(saidas[0].linkWaMe, '_blank', 'noopener,noreferrer');
    } else {
      toast.error(saidas[0]?.motivo || 'Não foi possível enviar.');
    }
    carregar();
  };

  const handleSalvarPropostaValor = async (propostaId: string) => {
    const val = parseValorBR(propValor) || 0;
    if (val <= 0) {
      toast.error('Informe o valor total recebido.');
      return;
    }
    const res = await fetch('/api/financas-pessoais/obras', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'registrar_proposta',
        propostaId,
        valorTotal: val,
        prazoEntrega: propPrazo.trim(),
        condicaoPagamento: propCondicao.trim(),
        observacao: propObs.trim(),
      }),
    });
    if (!res.ok) {
      toast.error('Erro ao registrar preço.');
      return;
    }
    toast.success('Orçamento do fornecedor registrado no comparativo!');
    setEditPropId(null);
    setPropValor('');
    setPropPrazo('');
    setPropObs('');
    carregar();
  };

  const handleConfirmarCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalAprovar) return;
    setAprovando(true);
    try {
      const val = parseValorBR(aprovarValor) || 0;
      const res = await fetch('/api/financas-pessoais/obras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'aprovar_compra',
          cotacaoId: modalAprovar.cotacao.id,
          propostaId: modalAprovar.proposta.id,
          obraId: modalAprovar.cotacao.obraId,
          valorAprovado: val,
          statusPagamento: aprovarStatusPag,
          dataPagamento: aprovarDataPag,
          formaPagamento: aprovarFormaPag,
          contaOuCartao: aprovarConta,
          condicaoPagamento: modalAprovar.proposta.condicaoPagamento || aprovarFormaPag,
          enviarPedidoWhatsapp: aprovarEnviarWhats,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao aprovar compra.');
        return;
      }
      toast.success(
        d.pedidoEnviadoViaSistema
          ? 'Compra aprovada, pedido enviado no WhatsApp e lançado na obra!'
          : 'Compra aprovada e lançada no financeiro da obra!'
      );
      if (aprovarEnviarWhats && !d.pedidoEnviadoViaSistema && d.linkWaMe) {
        window.open(d.linkWaMe, '_blank', 'noopener,noreferrer');
      }
      setModalAprovar(null);
      await carregar();
      onAtualizado();
    } finally {
      setAprovando(false);
    }
  };

  const handleExcluir = async (tipo: 'obra' | 'etapa' | 'fornecedor' | 'cotacao' | 'gasto', id: string, label: string) => {
    const ok = await confirmAsync(`Excluir "${label}"?`);
    if (!ok) return;
    const res = await fetch(`/api/financas-pessoais/obras?tipo=${tipo}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('Removido!');
      await carregar();
      onAtualizado();
    }
  };

  const rg = dados?.resumoGeral;
  const obras = dados?.obras || [];
  const fornecedores = dados?.fornecedores || [];
  const cotacoes = dados?.cotacoes || [];
  const gastos = dados?.gastos || [];

  const fornecedoresFiltrados = fornecedores.filter((f) => {
    if (filtroFornCat && f.categoria !== filtroFornCat) return false;
    if (buscaForn.trim()) {
      const q = buscaForn.trim().toLowerCase();
      if (!f.nome.toLowerCase().includes(q) && !f.categoria.toLowerCase().includes(q) && !f.cidade.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const gastosFiltrados = gastos.filter((g) => {
    if (filtroGastoObraId && g.obraId !== filtroGastoObraId) return false;
    if (filtroGastoTipo && g.tipo !== filtroGastoTipo) return false;
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header + Resumo Geral do Construtor */}
      <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', display: 'flex', alignItems: 'center', gap: 8 }}>
              <HardHat size={21} color="#b45309" /> Controle de Obras, Fornecedores & Cotações
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
              Acompanhe orçamento × realizado por etapa, cote preços no WhatsApp com seus fornecedores e aprove compras já lançando no Contas a Pagar.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                setModalShareObra({
                  recursoId: obras[0] ? `obra:${obras[0].id}` : 'obra:geral',
                  titulo: obras[0] ? `Orçamentos de Produtos — ${obras[0].nome}` : 'Equipe & Orçamentos da Obra',
                  destinatarioNome: obras[0]?.clienteNome || '',
                })
              }
              style={{ fontWeight: 700, borderColor: '#600000', color: 'var(--dk-tx-600000, #600000)', background: 'var(--dk-bg-ffffff, #fff)', display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Share2 size={14} /> Compartilhar Obra / Equipe
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSubAba('cotacoes');
                setLinksGerados([]);
              }}
              style={{ fontWeight: 700, borderColor: 'var(--dk-bd-bfdbfe, #bfdbfe)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)', background: 'var(--dk-bg-eff6ff, #eff6ff)' }}
            >
              <Send size={14} /> Nova Cotação
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSubAba('obras');
                setEditObraId(null);
                setObraNome('');
                setObraCliente('');
                setObraEndereco('');
                setObraOrcamento('');
                setFormObraAberto((v) => !v);
              }}
              style={{ background: 'var(--accent, #600000)', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}
            >
              <Plus size={14} /> Nova Obra
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 12 }}>
          <div style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', borderRadius: 12, padding: 12, border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Obras Ativas</div>
            <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', marginTop: 4 }}>
              {rg?.obrasAtivas || 0} <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>de {rg?.totalObras || 0}</span>
            </div>
          </div>
          <div style={{ background: 'var(--dk-bg-eff6ff, #eff6ff)', borderRadius: 12, padding: 12, border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>Orçamento Previsto</div>
            <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--dk-tx-1e3a8a, #1e3a8a)', marginTop: 4 }}>
              {fmt.currency(rg?.orcamentoTotalPrevisto || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--dk-bg-fef2f2, #fef2f2)', borderRadius: 12, padding: 12, border: '1px solid var(--dk-bd-fecaca, #fecaca)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>Realizado (Pago)</div>
            <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--dk-tx-991b1b, #991b1b)', marginTop: 4 }}>
              {fmt.currency(rg?.totalRealizadoPago || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--dk-bg-fffbeb, #fffbeb)', borderRadius: 12, padding: 12, border: '1px solid var(--dk-bd-fde68a, #fde68a)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-92400e, #92400e)' }}>A Pagar (Obras)</div>
            <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--dk-tx-b45309, #b45309)', marginTop: 4 }}>
              {fmt.currency(rg?.totalPendenteObras || 0)}
            </div>
          </div>
          <div style={{ background: 'var(--dk-bg-f0fdf4, #f0fdf4)', borderRadius: 12, padding: 12, border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)' }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)' }}>Cotações & Fornecedores</div>
            <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--dk-tx-166534, #166534)', marginTop: 4 }}>
              {rg?.cotacoesAbertas || 0} abertas · {rg?.totalFornecedores || 0} forn.
            </div>
          </div>
        </div>

        {/* Sub-abas */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>
          {[
            { id: 'obras', label: `🏗️ Minhas Obras (${obras.length})` },
            { id: 'cotacoes', label: `📋 Cotações & Comparativo (${cotacoes.length})` },
            { id: 'fornecedores', label: `🧱 Fornecedores (${fornecedores.length})` },
            { id: 'gastos', label: `💸 Gastos & Diárias (${gastos.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubAba(t.id as typeof subAba)}
              style={{
                padding: '7px 14px',
                borderRadius: 10,
                border: 'none',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 700,
                background: subAba === t.id ? 'var(--text-primary, #141413)' : 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))',
                color: subAba === t.id ? '#fff' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Comandos WhatsApp para o Construtor */}
      <div style={{ background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)', borderRadius: 14, padding: '11px 16px', fontSize: 13, color: 'var(--dk-tx-166534, #166534)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <MessageSquare size={18} color="#15803d" />
        <div>
          <strong>Pelo WhatsApp do Léo (da obra mesmo!):</strong>{' '}
          <em>&quot;Gastei 850 de areia na Obra Casa Silva&quot;</em> ·{' '}
          <em>&quot;Diária do pedreiro 250 na Obra Centro&quot;</em> ·{' '}
          <em>&quot;Cota 50 sacos de cimento e 5m de areia nos fornecedores&quot;</em> ·{' '}
          <em>&quot;Como está a Obra Casa Silva?&quot;</em>
        </div>
      </div>

      {carregando && !dados ? (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 16, padding: 32, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
          Carregando controle de obras...
        </div>
      ) : subAba === 'obras' ? (
        <>
          {formObraAberto && (
            <form
              onSubmit={handleSalvarObra}
              style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}
            >
              <div style={{ gridColumn: '1 / -1', fontWeight: 800, fontSize: 15 }}>
                {editObraId ? 'Editar Obra' : 'Cadastrar Nova Obra (já cria etapas padrão: Fundação, Alvenaria, Elétrica...)'}
              </div>
              <input className="form-control" required placeholder="Nome da Obra (ex.: Casa Residencial Silva)" value={obraNome} onChange={(e) => setObraNome(e.target.value)} />
              <input className="form-control" placeholder="Cliente / Proprietário" value={obraCliente} onChange={(e) => setObraCliente(e.target.value)} />
              <input className="form-control" placeholder="Endereço da entrega/obra" value={obraEndereco} onChange={(e) => setObraEndereco(e.target.value)} />
              <input className="form-control" placeholder="Orçamento Previsto R$ (ex.: 250000)" value={obraOrcamento} onChange={(e) => setObraOrcamento(e.target.value)} />
              <select className="form-control" value={obraStatus} onChange={(e) => setObraStatus(e.target.value as any)}>
                <option value="orcamento">Orçamento</option>
                <option value="em_andamento">Em andamento</option>
                <option value="pausada">Pausada</option>
                <option value="concluida">Concluída</option>
              </select>
              <input type="date" className="form-control" title="Previsão de entrega" value={obraPrevisao} onChange={(e) => setObraPrevisao(e.target.value)} />
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setFormObraAberto(false)}>Cancelar</button>
                <button type="submit" disabled={salvandoObra} className="btn btn-primary" style={{ fontWeight: 700 }}>
                  {salvandoObra ? 'Salvando...' : editObraId ? 'Salvar Alterações' : 'Criar Obra'}
                </button>
              </div>
            </form>
          )}

          {obras.length === 0 ? (
            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 36, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
              <Hammer size={28} style={{ marginBottom: 8, opacity: 0.7 }} />
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>Nenhuma obra cadastrada ainda</div>
              <p style={{ margin: '6px 0 14px', fontSize: 13 }}>
                Clique em <strong>+ Nova Obra</strong> acima para controlar orçamento previsto × realizado, etapas e cotações com fornecedores.
              </p>
            </div>
          ) : (
            obras.map((o) => {
              const st = LABELS_STATUS_OBRA[o.status] || LABELS_STATUS_OBRA.em_andamento;
              const aberta = obraExpandidaId === o.id;
              const barColor = o.resumo.estourouOrcamento ? '#dc2626' : o.resumo.alertaOrcamento ? '#d97706' : '#15803d';

              return (
                <div key={o.id} style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text-primary, var(--dk-tx-141413, #141413))' }}>🏗️ {o.nome}</h3>
                        <span style={{ fontSize: 11.5, fontWeight: 800, padding: '2px 9px', borderRadius: 99, background: st.bg, color: st.cor }}>{st.label}</span>
                        {o.resumo.estourouOrcamento && (
                          <span style={{ fontSize: 11.5, fontWeight: 800, padding: '2px 8px', borderRadius: 99, background: 'var(--dk-bg-fef2f2, #fef2f2)', color: 'var(--dk-tx-dc2626, #dc2626)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <AlertTriangle size={12} /> Acima do orçamento
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 3 }}>
                        {o.clienteNome && <>Cliente: <strong>{o.clienteNome}</strong> · </>}
                        {o.endereco && <>{o.endereco} · </>}
                        Progresso físico: <strong>{o.progressoPct}%</strong>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px', fontWeight: 700, borderColor: 'var(--dk-bd-fde68a, #fde68a)', background: 'var(--dk-bg-fffbeb, #fffbeb)', color: 'var(--dk-tx-92400e, #92400e)' }}
                        onClick={() => {
                          setModalGastoObraId(o.id);
                          setGastoEtapaId(o.etapas[0]?.id || '');
                        }}
                      >
                        <Plus size={12} /> Gasto / Diária
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px', fontWeight: 700, borderColor: 'var(--dk-bd-bfdbfe, #bfdbfe)', background: 'var(--dk-bg-eff6ff, #eff6ff)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}
                        onClick={() => {
                          setCotObraId(o.id);
                          setSubAba('cotacoes');
                        }}
                      >
                        <Send size={12} /> Cotar Material
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px', fontWeight: 700 }}
                        onClick={() => setObraExpandidaId(aberta ? null : o.id)}
                      >
                        {aberta ? 'Ocultar Etapas' : `Etapas (${o.etapas.length})`}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 8px', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}
                        onClick={() => {
                          setEditObraId(o.id);
                          setObraNome(o.nome);
                          setObraCliente(o.clienteNome);
                          setObraEndereco(o.endereco);
                          setObraOrcamento(String(o.orcamentoPrevisto || 0));
                          setObraStatus(o.status);
                          setObraPrevisao(o.previsaoEntrega || '');
                          setFormObraAberto(true);
                        }}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '5px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                        onClick={() => handleExcluir('obra', o.id, o.nome)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Orçamento x Realizado */}
                  <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                    <div style={{ fontSize: 12.5 }}>
                      <span style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Previsto: </span>
                      <strong>{fmt.currency(o.orcamentoPrevisto)}</strong>
                    </div>
                    <div style={{ fontSize: 12.5 }}>
                      <span style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Realizado (Total): </span>
                      <strong style={{ color: barColor }}>{fmt.currency(o.resumo.totalGasto)}</strong>
                    </div>
                    <div style={{ fontSize: 12.5 }}>
                      <span style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Material / Mão de Obra: </span>
                      <strong>{fmt.currency(o.resumo.totalMaterial)}</strong> / <strong>{fmt.currency(o.resumo.totalMaoDeObra)}</strong>
                    </div>
                    <div style={{ fontSize: 12.5 }}>
                      <span style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>Saldo do Orçamento: </span>
                      <strong style={{ color: o.resumo.saldoOrcamento >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                        {fmt.currency(o.resumo.saldoOrcamento)}
                      </strong>
                    </div>
                  </div>

                  {o.orcamentoPrevisto > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 3, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                        <span>Consumido do orçamento</span>
                        <strong style={{ color: barColor }}>{o.resumo.percentualConsumido}%</strong>
                      </div>
                      <div style={{ height: 8, background: 'var(--bg-secondary, var(--dk-bg-efede8, #efede8))', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.min(100, o.resumo.percentualConsumido)}%`, background: barColor, borderRadius: 99 }} />
                      </div>
                    </div>
                  )}

                  {/* Etapas da Obra */}
                  {aberta && (
                    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px dashed var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))' }}>
                      <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 10 }}>Etapas & Progresso da Obra</div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 8 }}>
                        {o.etapas.map((et) => {
                          const gastoEt = o.resumo.gastoPorEtapa[et.id] || 0;
                          return (
                            <div key={et.id} style={{ background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', borderRadius: 10, padding: '10px 12px', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                                <strong style={{ fontSize: 13 }}>{et.nome}</strong>
                                <span style={{ fontSize: 11.5, fontWeight: 800, color: et.progressoPct >= 100 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-1d4ed8, #1d4ed8)' }}>
                                  {et.progressoPct}%
                                </span>
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', margin: '4px 0 6px' }}>
                                Gasto na etapa: <strong>{fmt.currency(gastoEt)}</strong>
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                {[0, 25, 50, 75, 100].map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    onClick={() => handleAtualizarEtapa(et, pct)}
                                    style={{
                                      fontSize: 11,
                                      padding: '2px 7px',
                                      borderRadius: 6,
                                      border: et.progressoPct === pct ? '1px solid #15803d' : '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                                      background: et.progressoPct === pct ? 'var(--dk-bg-dcfce7, #dcfce7)' : 'var(--dk-bg-ffffff, #fff)',
                                      color: et.progressoPct === pct ? 'var(--dk-tx-166534, #166534)' : 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                        <input
                          className="form-control"
                          style={{ maxWidth: 240, fontSize: 12.5 }}
                          placeholder="Nova etapa personalizada..."
                          value={novaEtapaNome}
                          onChange={(e) => setNovaEtapaNome(e.target.value)}
                        />
                        <input
                          className="form-control"
                          style={{ maxWidth: 150, fontSize: 12.5 }}
                          placeholder="Orç. etapa R$"
                          value={novaEtapaOrc}
                          onChange={(e) => setNovaEtapaOrc(e.target.value)}
                        />
                        <button type="button" className="btn btn-secondary" onClick={() => handleAddEtapa(o.id)} style={{ fontSize: 12.5, fontWeight: 700 }}>
                          <Plus size={13} /> Etapa
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </>
      ) : subAba === 'cotacoes' ? (
        <>
          {/* Criar & Disparar Nova Cotação em Lote */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
              <ClipboardList size={18} color="#1d4ed8" /> Pedir Cotação aos Fornecedores (em Lote via WhatsApp)
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 10 }}>
              <select
                className="form-control"
                value={cotObraId}
                onChange={(e) => {
                  setCotObraId(e.target.value);
                  setCotEtapaId('');
                }}
              >
                <option value="">Obra (opcional / compra geral)</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>{o.nome}</option>
                ))}
              </select>
              {cotObraId && (
                <select className="form-control" value={cotEtapaId} onChange={(e) => setCotEtapaId(e.target.value)}>
                  <option value="">Etapa da obra (opcional)</option>
                  {(obras.find((o) => o.id === cotObraId)?.etapas || []).map((et) => (
                    <option key={et.id} value={et.id}>{et.nome}</option>
                  ))}
                </select>
              )}
              <input className="form-control" placeholder="Título (ex.: Cimento e Areia da Laje)" value={cotTitulo} onChange={(e) => setCotTitulo(e.target.value)} />
              <select className="form-control" value={cotCat} onChange={(e) => setCotCat(e.target.value)}>
                {CATEGORIAS_FORNECEDOR_OBRA.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input className="form-control" placeholder="Prazo desejado (ex.: entregar sexta)" value={cotPrazo} onChange={(e) => setCotPrazo(e.target.value)} />
            </div>

            <textarea
              className="form-control"
              rows={3}
              placeholder={'Liste os materiais e quantidades (ex.:\n- 50 sacos de cimento CP-II\n- 5m³ de areia média\n- 30 barras de ferro 3/8)'}
              value={cotItens}
              onChange={(e) => setCotItens(e.target.value)}
              style={{ marginBottom: 12 }}
            />

            <div style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: 13 }}>Selecione os fornecedores para receberem esta cotação ({cotFornIds.length} selecionado(s)):</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 11.5, padding: '3px 9px' }}
                    onClick={() => setCotFornIds(fornecedores.filter((f) => f.categoria === cotCat).map((f) => f.id))}
                  >
                    Marcar ramo ({cotCat})
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 11.5, padding: '3px 9px' }}
                    onClick={() => setCotFornIds(fornecedores.map((f) => f.id))}
                  >
                    Marcar todos ({fornecedores.length})
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 11.5, padding: '3px 9px' }}
                    onClick={() => setCotFornIds([])}
                  >
                    Limpar
                  </button>
                </div>
              </div>

              {fornecedores.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--dk-bg-fffbeb, #fffbeb)', color: 'var(--dk-tx-92400e, #92400e)', fontSize: 12.5 }}>
                  Você ainda não cadastrou fornecedores.{' '}
                  <button type="button" onClick={() => setSubAba('fornecedores')} style={{ fontWeight: 800, textDecoration: 'underline', background: 'transparent', border: 'none', color: 'var(--dk-tx-92400e, #92400e)', cursor: 'pointer' }}>
                    Cadastrar fornecedores agora →
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {fornecedores.map((f) => {
                    const sel = cotFornIds.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setCotFornIds((prev) => (sel ? prev.filter((id) => id !== f.id) : [...prev, f.id]))
                        }
                        style={{
                          padding: '5px 11px',
                          borderRadius: 99,
                          border: sel ? '1.5px solid #1d4ed8' : '1px solid var(--border-dark, var(--dk-bd-d3d0c8, #d3d0c8))',
                          background: sel ? 'var(--dk-bg-eff6ff, #eff6ff)' : 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))',
                          color: sel ? 'var(--dk-tx-1d4ed8, #1d4ed8)' : 'var(--text-primary, var(--dk-tx-141413, #141413))',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {sel ? '✓ ' : ''}{f.nome} <span style={{ opacity: 0.7, fontWeight: 500 }}>({f.categoria})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={salvandoCot}
                onClick={() => handleCriarCotacao(true)}
                className="btn"
                style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700 }}
              >
                <Send size={14} /> {salvandoCot ? 'Enviando...' : 'Criar & Disparar pelo WhatsApp (Léo)'}
              </button>
              <button
                type="button"
                disabled={salvandoCot}
                onClick={() => handleCriarCotacao(false)}
                className="btn btn-secondary"
                style={{ fontWeight: 700 }}
              >
                <ExternalLink size={14} /> Criar & Gerar Links (meu WhatsApp)
              </button>
            </div>

            {linksGerados.length > 0 && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--dk-bg-f8fafc, #f8fafc)', border: '1px solid var(--dk-bd-cbd5e1, #cbd5e1)' }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6 }}>Links prontos para envio pelo seu WhatsApp:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {linksGerados.map((lg, i) =>
                    lg.linkWaMe ? (
                      <a
                        key={i}
                        href={lg.linkWaMe}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, textDecoration: 'none', borderColor: '#16a34a', color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 700 }}
                      >
                        <ExternalLink size={12} /> {lg.fornecedorNome} {lg.enviado ? '(Já enviado via Léo ✓)' : '(Abrir WhatsApp)'}
                      </a>
                    ) : null
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Lista de Cotações + Comparativo de Preços */}
          {cotacoes.map((cot) => {
            const obraObj = obras.find((o) => o.id === cot.obraId);
            const comp = cot.comparativo;
            const melhorProp = comp.propostasOrdenadas.find((p) => p.ehMelhorPreco);

            return (
              <div key={cot.id} style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>📋 {cot.titulo}</h3>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 800,
                          padding: '2px 9px',
                          borderRadius: 99,
                          background: cot.status === 'aprovada' ? 'var(--dk-bg-dcfce7, #dcfce7)' : cot.status === 'em_analise' ? 'var(--dk-bg-eff6ff, #eff6ff)' : 'var(--dk-bg-fef3c7, #fef3c7)',
                          color: cot.status === 'aprovada' ? 'var(--dk-tx-166534, #166534)' : cot.status === 'em_analise' ? 'var(--dk-tx-1d4ed8, #1d4ed8)' : 'var(--dk-tx-92400e, #92400e)',
                        }}
                      >
                        {cot.status === 'aprovada' ? 'Compra Aprovada' : cot.status === 'em_analise' ? 'Comparando Preços' : 'Aguardando Retorno'}
                      </span>
                      {obraObj && <span style={{ fontSize: 12, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontWeight: 600 }}>Obra: {obraObj.nome}</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))', marginTop: 6, whiteSpace: 'pre-line', background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', padding: '8px 10px', borderRadius: 8 }}>
                      {cot.itensTexto}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '5px 10px', fontWeight: 700, borderColor: '#600000', color: 'var(--dk-tx-600000, #600000)', background: 'var(--dk-bg-ffffff, #fff)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                      onClick={() =>
                        setModalShareObra({
                          recursoId: cot.id,
                          titulo: cot.titulo,
                          valorTotal:
                            (cot.valorOrcamentoCliente && cot.valorOrcamentoCliente > 0
                              ? cot.valorOrcamentoCliente
                              : cot.valorAprovado > 0
                              ? cot.valorAprovado
                              : comp.menorValor) || undefined,
                          destinatarioNome: obraObj?.clienteNome || '',
                        })
                      }
                    >
                      <Share2 size={12} /> Compartilhar Orçamento (Cliente / Cônjuge)
                    </button>
                    {cot.status !== 'aprovada' && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, padding: '5px 10px', fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)' }}
                        onClick={() => handleDispararCotacao(cot.id, undefined, 'sistema')}
                      >
                        <Send size={12} /> Disparar p/ fornecedores
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '5px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                      onClick={() => handleExcluir('cotacao', cot.id, cot.titulo)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Valor para o Cliente (repasse / orçamento fechado do cliente) */}
                <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: 'var(--dk-bg-f6f5f2, #f6f5f2)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: 12.5, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                    <strong>Orçamento para o Cliente / Cônjuge:</strong>{' '}
                    {cot.valorOrcamentoCliente && cot.valorOrcamentoCliente > 0 ? (
                      <span style={{ color: 'var(--dk-tx-600000, #600000)', fontWeight: 800 }}>{fmt.currency(cot.valorOrcamentoCliente)}</span>
                    ) : (
                      <span>Usa melhor cotação ({melhorProp ? fmt.currency(melhorProp.valorTotal) : 'a definir'})</span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      className="form-control"
                      style={{ width: 130, padding: '4px 8px', fontSize: 12.5 }}
                      placeholder="Valor cliente R$"
                      value={
                        valorClienteInput[cot.id] ??
                        (cot.valorOrcamentoCliente && cot.valorOrcamentoCliente > 0 ? String(cot.valorOrcamentoCliente) : '')
                      }
                      onChange={(e) => setValorClienteInput((prev) => ({ ...prev, [cot.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700 }}
                      onClick={async () => {
                        const v = parseValorBR(valorClienteInput[cot.id] || '') || 0;
                        const r = await fetch('/api/financas-pessoais/obras', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ acao: 'definir_orcamento_cliente', id: cot.id, valorOrcamentoCliente: v }),
                        });
                        if (r.ok) {
                          toast.success('Valor do orçamento para o cliente salvo!');
                          carregar();
                        }
                      }}
                    >
                      Salvar Valor
                    </button>
                  </div>
                </div>

                {melhorProp && (
                  <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-86efac, #86efac)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12.5, color: 'var(--dk-tx-166534, #166534)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Award size={16} color="#15803d" />
                      <strong>Melhor Preço: {melhorProp.fornecedorNome} — {fmt.currency(melhorProp.valorTotal)}</strong>
                    </div>
                    {comp.economiaVsMaior > 0 && (
                      <span>
                        Economia de <strong>{fmt.currency(comp.economiaVsMaior)}</strong> frente ao maior orçamento (média: {fmt.currency(comp.mediaValores)})
                      </span>
                    )}
                  </div>
                )}

                <div className="table-wrap" style={{ marginTop: 12 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Fornecedor</th>
                        <th>Status / Envio</th>
                        <th>Valor Cotado</th>
                        <th>Prazo / Condição</th>
                        <th style={{ textAlign: 'right' }}>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comp.propostasOrdenadas.map((p) => {
                        const msgReady = montarMensagemCotacaoFornecedor({
                          fornecedorNome: p.fornecedorNome,
                          construtorNome: dados?.construtorNome,
                          obraNome: obraObj?.nome,
                          endereco: obraObj?.endereco,
                          itensTexto: cot.itensTexto,
                          prazoDesejado: cot.prazoDesejado,
                        });
                        const waLink = gerarLinkWaMe(p.fornecedorTelefone, msgReady);
                        const editandoEste = editPropId === p.id;

                        return (
                          <tr key={p.id} style={{ background: p.ehMelhorPreco ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : undefined }}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{p.fornecedorNome}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{p.fornecedorTelefone || 'Sem telefone'}</div>
                            </td>
                            <td>
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: p.status === 'aprovada' ? 'var(--dk-tx-15803d, #15803d)' : p.status === 'respondida' ? 'var(--dk-tx-1d4ed8, #1d4ed8)' : 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                                {p.status === 'aprovada' ? '✅ Aprovada' : p.status === 'respondida' ? '💬 Respondida' : p.status === 'enviada' ? `📤 Enviada (${p.enviadoVia})` : '⏳ Pendente'}
                              </span>
                            </td>
                            <td>
                              {editandoEste ? (
                                <input className="form-control" style={{ maxWidth: 120, padding: '4px 6px', fontSize: 12.5 }} placeholder="Valor R$" value={propValor} onChange={(e) => setPropValor(e.target.value)} />
                              ) : p.valorTotal > 0 ? (
                                <div>
                                  <strong style={{ color: p.ehMelhorPreco ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-0f172a, #0f172a)' }}>{fmt.currency(p.valorTotal)}</strong>
                                  {p.ehMelhorPreco && (
                                    <span style={{ marginLeft: 6, fontSize: 10.5, fontWeight: 800, background: '#15803d', color: '#fff', padding: '1px 6px', borderRadius: 99 }}>🏆 Menor</span>
                                  )}
                                  {!p.ehMelhorPreco && p.diferencaParaMelhor > 0 && (
                                    <div style={{ fontSize: 11, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>+ {fmt.currency(p.diferencaParaMelhor)}</div>
                                  )}
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 12 }}>Sem valor ainda</span>
                              )}
                            </td>
                            <td>
                              {editandoEste ? (
                                <div style={{ display: 'flex', gap: 4 }}>
                                  <input className="form-control" style={{ maxWidth: 110, padding: '4px 6px', fontSize: 12 }} placeholder="Prazo" value={propPrazo} onChange={(e) => setPropPrazo(e.target.value)} />
                                  <input className="form-control" style={{ maxWidth: 120, padding: '4px 6px', fontSize: 12 }} placeholder="Condição" value={propCondicao} onChange={(e) => setPropCondicao(e.target.value)} />
                                </div>
                              ) : (
                                <span style={{ fontSize: 12, color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))' }}>
                                  {[p.prazoEntrega, p.condicaoPagamento].filter(Boolean).join(' · ') || '—'}
                                </span>
                              )}
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', gap: 5 }}>
                                {editandoEste ? (
                                  <>
                                    <button type="button" className="btn" style={{ padding: '4px 8px', fontSize: 11.5, background: '#15803d', color: '#fff', border: 'none' }} onClick={() => handleSalvarPropostaValor(p.id)}>
                                      Salvar
                                    </button>
                                    <button type="button" className="btn btn-secondary" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => setEditPropId(null)}>
                                      <X size={12} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    {cot.status !== 'aprovada' && (
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        title="Registrar valor retornado pelo fornecedor"
                                        style={{ padding: '4px 8px', fontSize: 11.5, fontWeight: 700 }}
                                        onClick={() => {
                                          setEditPropId(p.id);
                                          setPropValor(p.valorTotal > 0 ? String(p.valorTotal) : '');
                                          setPropPrazo(p.prazoEntrega || '');
                                          setPropCondicao(p.condicaoPagamento || 'PIX / À vista');
                                          setPropObs(p.observacao || '');
                                        }}
                                      >
                                        R$ Preço
                                      </button>
                                    )}
                                    {waLink && (
                                      <a
                                        href={waLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="btn btn-secondary"
                                        title="Abrir WhatsApp pronto para este fornecedor"
                                        style={{ padding: '4px 8px', fontSize: 11.5, color: 'var(--dk-tx-15803d, #15803d)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                      >
                                        <ExternalLink size={12} /> WA
                                      </a>
                                    )}
                                    {cot.status !== 'aprovada' && p.fornecedorTelefone && (
                                      <button
                                        type="button"
                                        className="btn btn-secondary"
                                        title="Enviar pelo WhatsApp do Léo"
                                        style={{ padding: '4px 8px', fontSize: 11.5, color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}
                                        onClick={() => handleDispararCotacao(cot.id, p.id, 'sistema')}
                                      >
                                        <Send size={12} />
                                      </button>
                                    )}
                                    {cot.status !== 'aprovada' && (
                                      <button
                                        type="button"
                                        className="btn"
                                        style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 700, background: '#15803d', color: '#fff', border: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                                        onClick={() => {
                                          setModalAprovar({ cotacao: cot, proposta: p });
                                          setAprovarValor(p.valorTotal > 0 ? String(p.valorTotal) : '');
                                          setAprovarConta(contasBancarias[0]?.nome || '');
                                        }}
                                      >
                                        <ShoppingCart size={12} /> Comprar
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </>
      ) : subAba === 'fornecedores' ? (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Truck size={18} color="#600000" /> {editFornId ? 'Editar Fornecedor' : 'Cadastrar Fornecedor de Obra'}
          </h3>
          <form onSubmit={handleSalvarFornecedor} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8, marginBottom: 16 }}>
            <input className="form-control" required placeholder="Nome / Loja (ex.: Construlândia)" value={fornNome} onChange={(e) => setFornNome(e.target.value)} />
            <select className="form-control" value={fornCat} onChange={(e) => setFornCat(e.target.value)}>
              {CATEGORIAS_FORNECEDOR_OBRA.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input className="form-control" placeholder="WhatsApp c/ DDD (ex.: 46999998888)" value={fornTel} onChange={(e) => setFornTel(e.target.value)} />
            <input className="form-control" placeholder="Cidade" value={fornCidade} onChange={(e) => setFornCidade(e.target.value)} />
            <input className="form-control" placeholder="Vendedor / Contato" value={fornContato} onChange={(e) => setFornContato(e.target.value)} />
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="submit" disabled={salvandoForn} className="btn btn-primary" style={{ fontWeight: 700, flex: 1 }}>
                <Plus size={14} /> {editFornId ? 'Salvar' : 'Fornecedor'}
              </button>
              {editFornId && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setEditFornId(null);
                    setFornNome('');
                    setFornTel('');
                    setFornCidade('');
                    setFornContato('');
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </form>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input className="form-control" style={{ maxWidth: 260, fontSize: 13 }} placeholder="Buscar fornecedor..." value={buscaForn} onChange={(e) => setBuscaForn(e.target.value)} />
            <select className="form-control" style={{ width: 'auto', fontSize: 13 }} value={filtroFornCat} onChange={(e) => setFiltroFornCat(e.target.value)}>
              <option value="">Todos os ramos</option>
              {CATEGORIAS_FORNECEDOR_OBRA.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {fornecedoresFiltrados.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13 }}>
              Nenhum fornecedor encontrado. Cadastre lojas de material, depósitos, elétricas, empreiteiros...
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Fornecedor</th>
                    <th>Ramo</th>
                    <th>WhatsApp</th>
                    <th>Cidade / Contato</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {fornecedoresFiltrados.map((f) => {
                    const wa = gerarLinkWaMe(f.telefone, `Olá ${f.nome}! Tudo bem? Aqui é da obra, gostaria de ver um orçamento com vocês.`);
                    return (
                      <tr key={f.id}>
                        <td><strong>{f.nome}</strong></td>
                        <td><span style={{ fontSize: 12, fontWeight: 700, background: 'var(--bg-card2, var(--dk-bg-f3f2ee, #f3f2ee))', padding: '2px 8px', borderRadius: 99 }}>{f.categoria}</span></td>
                        <td style={{ fontSize: 13 }}>{f.telefone || '—'}</td>
                        <td style={{ fontSize: 12.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{[f.cidade, f.contatoNome].filter(Boolean).join(' · ') || '—'}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            {wa && (
                              <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ fontSize: 11.5, padding: '4px 8px', color: 'var(--dk-tx-15803d, #15803d)', textDecoration: 'none' }}>
                                WhatsApp
                              </a>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '4px 8px', color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }}
                              onClick={() => {
                                setEditFornId(f.id);
                                setFornNome(f.nome);
                                setFornCat(f.categoria);
                                setFornTel(f.telefone);
                                setFornCidade(f.cidade);
                                setFornContato(f.contatoNome);
                                setFornObs(f.observacoes);
                              }}
                            >
                              <Pencil size={13} />
                            </button>
                            <button type="button" className="btn btn-secondary" style={{ padding: '4px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)' }} onClick={() => handleExcluir('fornecedor', f.id, f.nome)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Gastos & Diárias das Obras */
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', borderRadius: 16, padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>💸 Gastos & Diárias das Obras</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="form-control" style={{ width: 'auto', fontSize: 13 }} value={filtroGastoObraId} onChange={(e) => setFiltroGastoObraId(e.target.value)}>
                <option value="">Todas as obras</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>{o.nome}</option>
                ))}
              </select>
              <select className="form-control" style={{ width: 'auto', fontSize: 13 }} value={filtroGastoTipo} onChange={(e) => setFiltroGastoTipo(e.target.value)}>
                <option value="">Todos os tipos</option>
                {Object.entries(LABELS_TIPO_GASTO).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
          </div>

          {gastosFiltrados.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', fontSize: 13 }}>
              Nenhum gasto registrado em obras ainda.
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Obra / Etapa</th>
                    <th>Descrição</th>
                    <th>Tipo</th>
                    <th>Pagamento</th>
                    <th>Valor</th>
                    <th style={{ textAlign: 'right' }}>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {gastosFiltrados.map((g) => {
                    const obra = obras.find((o) => o.id === g.obraId);
                    const etapa = obra?.etapas.find((e) => e.id === g.etapaId);
                    return (
                      <tr key={g.id}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>{g.data}</td>
                        <td>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>{obra?.nome || 'Obra'}</div>
                          {etapa && <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>{etapa.nome}</div>}
                        </td>
                        <td style={{ fontWeight: 600 }}>{g.descricao}</td>
                        <td style={{ fontSize: 12 }}>{LABELS_TIPO_GASTO[g.tipo] || g.tipo}</td>
                        <td style={{ fontSize: 12 }}>
                          {g.formaPagamento} {g.contaOuCartao ? `· ${g.contaOuCartao}` : ''}
                        </td>
                        <td style={{ fontWeight: 800, color: 'var(--dk-tx-b91c1c, #b91c1c)', whiteSpace: 'nowrap' }}>{fmt.currency(g.valor)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '4px 8px', color: g.status === 'pago' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)' }}
                              onClick={async () => {
                                await fetch('/api/financas-pessoais/obras', {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ acao: 'alternar_status_gasto', id: g.id }),
                                });
                                await carregar();
                                onAtualizado();
                              }}
                            >
                              {g.status === 'pago' ? <CheckCircle2 size={13} /> : <Clock size={13} />}
                            </button>
                            <button type="button" className="btn btn-secondary" style={{ padding: '4px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)' }} onClick={() => handleExcluir('gasto', g.id, g.descricao)}>
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal Lançar Gasto / Diária na Obra */}
      {modalGastoObraId && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20, 20, 19, 0.44)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setModalGastoObraId('')}>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 16, width: '100%', maxWidth: 480, overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>+ Gasto ou Diária na Obra</h3>
              <button type="button" onClick={() => setModalGastoObraId('')} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleSalvarGastoObra} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="form-control" value={gastoTipo} onChange={(e) => setGastoTipo(e.target.value as any)}>
                  {Object.entries(LABELS_TIPO_GASTO).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <select className="form-control" value={gastoEtapaId} onChange={(e) => setGastoEtapaId(e.target.value)}>
                  <option value="">Etapa (opcional)</option>
                  {(obras.find((o) => o.id === modalGastoObraId)?.etapas || []).map((et) => (
                    <option key={et.id} value={et.id}>{et.nome}</option>
                  ))}
                </select>
              </div>
              <input className="form-control" required placeholder="Descrição (ex.: 40 sacos de cimento / Diária pedreiro)" value={gastoDesc} onChange={(e) => setGastoDesc(e.target.value)} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input className="form-control" required placeholder="Valor R$" value={gastoValor} onChange={(e) => setGastoValor(e.target.value)} />
                <input type="date" className="form-control" value={gastoData} onChange={(e) => setGastoData(e.target.value)} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="form-control" value={gastoForma} onChange={(e) => setGastoForma(e.target.value)}>
                  <option value="PIX">PIX</option>
                  <option value="Boleto">Boleto</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Débito">Débito</option>
                  <option value="Dinheiro">Dinheiro</option>
                </select>
                <select className="form-control" value={gastoStatus} onChange={(e) => setGastoStatus(e.target.value as any)}>
                  <option value="pago">Já Pago</option>
                  <option value="pendente">A Pagar (Contas a Pagar)</option>
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="form-control" value={gastoConta} onChange={(e) => setGastoConta(e.target.value)}>
                  <option value="">Conta bancária (opcional)</option>
                  {contasBancarias.map((c) => (
                    <option key={c.id} value={c.nome}>{c.nome}</option>
                  ))}
                </select>
                <select className="form-control" value={gastoFornId} onChange={(e) => setGastoFornId(e.target.value)}>
                  <option value="">Fornecedor (opcional)</option>
                  {fornecedores.map((f) => (
                    <option key={f.id} value={f.id}>{f.nome}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalGastoObraId('')}>Cancelar</button>
                <button type="submit" disabled={salvandoGasto} className="btn btn-primary" style={{ fontWeight: 700 }}>
                  {salvandoGasto ? 'Salvando...' : 'Lançar na Obra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Aprovar & Comprar */}
      {modalAprovar && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(20, 20, 19, 0.44)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setModalAprovar(null)}>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', borderRadius: 16, width: '100%', maxWidth: 460, overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>✅ Aprovar Compra — {modalAprovar.proposta.fornecedorNome}</h3>
              <button type="button" onClick={() => setModalAprovar(null)} style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmarCompra} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12.5, background: 'var(--dk-bg-f8fafc, #f8fafc)', padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-e2e8f0, #e2e8f0)' }}>
                <strong>{modalAprovar.cotacao.titulo}</strong>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Valor Fechado (R$)</label>
                  <input className="form-control" required value={aprovarValor} onChange={(e) => setAprovarValor(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Data Pagamento / Venc.</label>
                  <input type="date" className="form-control" value={aprovarDataPag} onChange={(e) => setAprovarDataPag(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <select className="form-control" value={aprovarStatusPag} onChange={(e) => setAprovarStatusPag(e.target.value as any)}>
                  <option value="pago">Já Pago</option>
                  <option value="pendente">Contas a Pagar (Pendente)</option>
                </select>
                <select className="form-control" value={aprovarFormaPag} onChange={(e) => setAprovarFormaPag(e.target.value)}>
                  <option value="PIX">PIX</option>
                  <option value="Boleto">Boleto</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Transferência">Transferência</option>
                </select>
              </div>
              <select className="form-control" value={aprovarConta} onChange={(e) => setAprovarConta(e.target.value)}>
                <option value="">Conta bancária de saída (opcional)</option>
                {contasBancarias.map((c) => (
                  <option key={c.id} value={c.nome}>{c.nome}</option>
                ))}
              </select>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, color: 'var(--dk-tx-15803d, #15803d)', cursor: 'pointer' }}>
                <input type="checkbox" checked={aprovarEnviarWhats} onChange={(e) => setAprovarEnviarWhats(e.target.checked)} />
                Enviar confirmação de pedido de compra no WhatsApp para {modalAprovar.proposta.fornecedorNome}
              </label>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))' }}>
                Preview: <em>{montarMensagemPedidoCompraFornecedor({
                  fornecedorNome: modalAprovar.proposta.fornecedorNome,
                  itensTexto: modalAprovar.cotacao.itensTexto,
                  valorAprovado: parseValorBR(aprovarValor) || 0,
                }).slice(0, 120)}...</em>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalAprovar(null)}>Cancelar</button>
                <button type="submit" disabled={aprovando} className="btn" style={{ background: '#15803d', color: '#fff', border: 'none', fontWeight: 700 }}>
                  {aprovando ? 'Confirmando...' : 'Aprovar & Lançar Compra'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <CompartilharResourceModal
        aberto={Boolean(modalShareObra)}
        onFechar={() => setModalShareObra(null)}
        tipo="orcamento_obra"
        recursoId={modalShareObra?.recursoId || ''}
        tituloInicial={modalShareObra?.titulo || 'Orçamento de Produtos da Obra'}
        valorTotal={modalShareObra?.valorTotal}
        alvoPadrao="cliente"
        destinatarioNomeInicial={modalShareObra?.destinatarioNome || ''}
        onAtualizado={carregar}
      />
    </div>
  );
}
