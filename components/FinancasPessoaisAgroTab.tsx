'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import WhatsAppIcon from './WhatsAppIcon';
import {
  BookOpenCheck,
  Calculator,
  Camera,
  CheckCircle2,
  Clock,
  CloudRain,
  Download,
  FileText,
  Handshake,
  Landmark,
  MessageSquare,
  Milk,
  Package,
  Plus,
  Scale,
  Share2,
  ShieldAlert,
  Sprout,
  Tractor,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import CompartilharResourceModal from './CompartilharResourceModal';
import {
  CATEGORIAS_ANIMAL_AGRO,
  CATEGORIAS_CUSTEIO_AGRO,
  CLASSIFICACOES_LCDPR,
  ESPECIES_REBANHO,
  REGRAS_LEI_AGRO,
  calcularArrobasGado,
  calcularFunruralEstimado,
  calcularProgressoPlantioSafra,
  calcularTotalOrcamentoAgro,
  formatarMoedaAgro,
  simularMargemSafra,
  type AnimalRebanhoItem,
  type BarterAgroItem,
  type ConfigFiscalAgroItem,
  type ContaBancariaRuralItem,
  type CreditoRuralItem,
  type DiarioCampoItem,
  type EstoqueAgroItem,
  type EtapaPlantioItem,
  type EventoRebanhoItem,
  type ItemOrcamentoAgro,
  type LancamentoAgroItem,
  type OrcamentoProdutosAgroItem,
  type PendenciaLegalAgro,
  type PesagemAnimalItem,
  type ProducaoLeiteItem,
  type PropriedadeAgroItem,
  type SafraAgroItem,
} from '../lib/financas-pessoais-agro-utils';

type SubAbaAgro = 'plantio' | 'leite' | 'rebanho' | 'safras' | 'lcdpr' | 'estoque_barter' | 'orcamentos' | 'simulador_whats';

interface ResumoAgroPayload {
  totalPropriedades: number;
  areaTotalHa: number;
  safrasAtivas: number;
  receitasTotais: number;
  despesasTotais: number;
  resultadoGeral: number;
  despesasCusteio: number;
  investimentosDedutiveis: number;
  pendentesPagar: number;
  pendentesReceber: number;
  lcdpr: {
    ano: string;
    receitaBruta: number;
    despesaDedutivel: number;
    investimentosDedutidosNoAno?: number;
    resultadoReal: number;
    prejuizoAnterior?: number;
    prejuizoCompensado?: number;
    resultadoRealPosPrejuizo?: number;
    prejuizoSaldoRestante?: number;
    basePresumida20Pct: number;
    baseTributavelMenor: number;
    regimeMaisVantajoso: string;
    notasAnexadas: number;
    receitasArrendamentoForaLcdpr?: number;
  };
  porSafra: Array<
    SafraAgroItem & {
      custeio: number;
      receita: number;
      lucro: number;
      custoPorHa: number;
      receitaPorHa: number;
      pctOrcamento: number;
      alertaOrcamento: boolean;
      progressoGeralPct?: number;
      etapasConcluidas?: number;
      totalEtapas?: number;
      etapaAtual?: string;
      proximaEtapa?: string;
    }
  >;
  valorTotalEstoque: number;
  itensEstoqueBaixo: EstoqueAgroItem[];
  sacasPendentesBarter: number;
  contratosBarterAbertos: number;
  auditoriaLcdpr?: {
    ano: string;
    scoreConformidade: number;
    tetoLcdpr: number;
    pctTetoLcdpr: number;
    obrigatorioLcdpr: boolean;
    proximoLimiteLcdpr: boolean;
    totalAnalisados: number;
    pendencias: PendenciaLegalAgro[];
  };
}

export default function FinancasPessoaisAgroTab() {
  const [subAba, setSubAba] = useState<SubAbaAgro>('plantio');
  const [anoFiscal, setAnoFiscal] = useState(() => String(new Date().getFullYear()));
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const [propriedades, setPropriedades] = useState<PropriedadeAgroItem[]>([]);
  const [safras, setSafras] = useState<SafraAgroItem[]>([]);
  const [lancamentos, setLancamentos] = useState<Array<LancamentoAgroItem & { temComprovante?: boolean }>>([]);
  const [estoques, setEstoques] = useState<EstoqueAgroItem[]>([]);
  const [barterList, setBarterList] = useState<BarterAgroItem[]>([]);
  const [etapasPlantio, setEtapasPlantio] = useState<EtapaPlantioItem[]>([]);
  const [diarioCampo, setDiarioCampo] = useState<DiarioCampoItem[]>([]);
  const [producaoLeite, setProducaoLeite] = useState<ProducaoLeiteItem[]>([]);
  const [contasBancarias, setContasBancarias] = useState<ContaBancariaRuralItem[]>([]);
  const [eventosRebanho, setEventosRebanho] = useState<EventoRebanhoItem[]>([]);
  const [creditosRurais, setCreditosRurais] = useState<CreditoRuralItem[]>([]);
  const [animais, setAnimais] = useState<AnimalRebanhoItem[]>([]);
  const [pesagens, setPesagens] = useState<PesagemAnimalItem[]>([]);
  const [orcamentosAgro, setOrcamentosAgro] = useState<OrcamentoProdutosAgroItem[]>([]);
  const [resumoCredito, setResumoCredito] = useState<any>(null);
  const [resumoRebanho, setResumoRebanho] = useState<any>(null);
  const [climaPulverizacao, setClimaPulverizacao] = useState<any>(null);
  const [carregandoClima, setCarregandoClima] = useState(false);
  const [resumo, setResumo] = useState<ResumoAgroPayload | null>(null);
  const [resumoLeite, setResumoLeite] = useState<any>(null);

  // Rebanho & Animais
  const [anBrinco, setAnBrinco] = useState('');
  const [anNome, setAnNome] = useState('');
  const [anEspecie, setAnEspecie] = useState<string>('bovino_leite');
  const [anCategoria, setAnCategoria] = useState<string>('vaca_lactacao');
  const [anRaca, setAnRaca] = useState('');
  const [anSexo, setAnSexo] = useState<'F' | 'M'>('F');
  const [anQtd, setAnQtd] = useState('1');
  const [anPeso, setAnPeso] = useState('');
  const [anSisbov, setAnSisbov] = useState('');
  const [anPasto, setAnPasto] = useState('');
  const [anTouro, setAnTouro] = useState('');
  const [anMae, setAnMae] = useState('');
  const [anValorAq, setAnValorAq] = useState('');
  const [anLancarLcdpr, setAnLancarLcdpr] = useState(false);

  const [pesAnimalId, setPesAnimalId] = useState('');
  const [pesPesoKg, setPesPesoKg] = useState('');
  const [pesData, setPesData] = useState(() => new Date().toISOString().slice(0, 10));
  const [prenAnimalId, setPrenAnimalId] = useState('');
  const [prenData, setPrenData] = useState(() => new Date().toISOString().slice(0, 10));
  const [prenTouro, setPrenTouro] = useState('');
  const [baixaAnimalId, setBaixaAnimalId] = useState('');
  const [baixaSituacao, setBaixaSituacao] = useState<'vendido' | 'abatido' | 'morto' | 'transferido'>('vendido');
  const [baixaQtd, setBaixaQtd] = useState('1');
  const [baixaValor, setBaixaValor] = useState('');
  const [baixaGta, setBaixaGta] = useState('');

  // Crédito Rural / Plano Safra
  const [credBanco, setCredBanco] = useState('');
  const [credLinha, setCredLinha] = useState('PRONAF Custeio');
  const [credFinalidade, setCredFinalidade] = useState<'custeio' | 'investimento' | 'comercializacao'>('custeio');
  const [credValor, setCredValor] = useState('');
  const [credJuros, setCredJuros] = useState('6');
  const [credVenc, setCredVenc] = useState('');

  // Perfil Declarante / IRPF Rural / Contas 0050 / Eventos Rebanho
  const [cpfDeclarante, setCpfDeclarante] = useState('');
  const [nomeDeclarante, setNomeDeclarante] = useState('');
  const [prejuizoAnterior, setPrejuizoAnterior] = useState('0');
  const [regimeFunruralPadrao, setRegimeFunruralPadrao] =
    useState<ConfigFiscalAgroItem['regimeFunruralPadrao']>('pf_comercializacao_1_5');
  const [emailContador, setEmailContador] = useState('');
  const [whatsappContador, setWhatsappContador] = useState('');
  const [envioMensalAutomatico, setEnvioMensalAutomatico] = useState(false);
  const [bancoNomeConta, setBancoNomeConta] = useState('');
  const [agenciaConta, setAgenciaConta] = useState('');
  const [numContaRural, setNumContaRural] = useState('');
  const [rebAnimal, setRebAnimal] = useState('');
  const [rebTipo, setRebTipo] = useState<EventoRebanhoItem['tipoEvento']>('antibiotico_carencia');
  const [rebDias, setRebDias] = useState('5');
  const [rebGta, setRebGta] = useState('');
  const [rebObs, setRebObs] = useState('');

  // Produção de Leite
  const [leiteTipoReg, setLeiteTipoReg] = useState<'ordenha' | 'entrega' | 'qualidade'>('ordenha');
  const [leitePeriodo, setLeitePeriodo] = useState<'dia' | 'manha' | 'tarde'>('dia');
  const [leiteData, setLeiteData] = useState(() => new Date().toISOString().slice(0, 10));
  const [leiteLitros, setLeiteLitros] = useState('');
  const [leiteVacas, setLeiteVacas] = useState('');
  const [leitePrecoLitro, setLeitePrecoLitro] = useState('');
  const [leiteLaticinio, setLeiteLaticinio] = useState('');
  const [leiteCcs, setLeiteCcs] = useState('');
  const [leiteCbt, setLeiteCbt] = useState('');
  const [leiteGordura, setLeiteGordura] = useState('');
  const [leiteObs, setLeiteObs] = useState('');

  // Controle do Plantio & Diário de Campo
  const [safraPlantioSelId, setSafraPlantioSelId] = useState('');
  const [diarioEtapaId, setDiarioEtapaId] = useState('');
  const [diarioStatus, setDiarioStatus] = useState<'em_andamento' | 'concluida'>('em_andamento');
  const [diarioPct, setDiarioPct] = useState('50');
  const [diarioArea, setDiarioArea] = useState('');
  const [diarioProduto, setDiarioProduto] = useState('');
  const [diarioDesc, setDiarioDesc] = useState('');
  const [fotoModal, setFotoModal] = useState<{ url: string; nome: string } | null>(null);

  // Form Propriedade
  const [nomeProp, setNomeProp] = useState('');
  const [munProp, setMunProp] = useState('');
  const [areaProp, setAreaProp] = useState('');
  const [ieProp, setIeProp] = useState('');
  const [cibProp, setCibProp] = useState('');
  const [tipoContratoProp, setTipoContratoProp] = useState<'propria' | 'parceria' | 'arrendamento' | 'comodato'>('propria');
  const [participacaoProp, setParticipacaoProp] = useState('100');
  const [funruralProp, setFunruralProp] =
    useState<'pf_comercializacao_1_5' | 'folha_pagamento' | 'exportacao_imune'>('pf_comercializacao_1_5');

  // Form Safra
  const [propSafraId, setPropSafraId] = useState('');
  const [nomeSafra, setNomeSafra] = useState('');
  const [culturaSafra, setCulturaSafra] = useState('Soja');
  const [talhaoSafra, setTalhaoSafra] = useState('');
  const [areaSafra, setAreaSafra] = useState('');
  const [orcSafra, setOrcSafra] = useState('');

  // Form Lançamento Rural / LCDPR
  const [tipoLanc, setTipoLanc] = useState<'despesa' | 'receita'>('despesa');
  const [safraLancId, setSafraLancId] = useState('');
  const [contaLancId, setContaLancId] = useState('');
  const [modalidadeVendaLanc, setModalidadeVendaLanc] =
    useState<'pj_subrogacao' | 'pf_direto' | 'exportacao'>('pj_subrogacao');
  const [catLanc, setCatLanc] = useState<string>(CATEGORIAS_CUSTEIO_AGRO[1]);
  const [classLcdpr, setClassLcdpr] = useState<string>('custeio_dedutivel');
  const [descLanc, setDescLanc] = useState('');
  const [numDocLanc, setNumDocLanc] = useState('');
  const [docContraLanc, setDocContraLanc] = useState('');
  const [valorLanc, setValorLanc] = useState('');
  const [dataLanc, setDataLanc] = useState(() => new Date().toISOString().slice(0, 10));

  // Form Estoque & Barter
  const [nomeItemEst, setNomeItemEst] = useState('');
  const [grupoEst, setGrupoEst] = useState<'insumo' | 'grao' | 'pecuaria'>('insumo');
  const [qtdEst, setQtdEst] = useState('');
  const [unEst, setUnEst] = useState('sc');
  const [contraBarter, setContraBarter] = useState('');
  const [prodBarter, setProdBarter] = useState('');
  const [sacasBarter, setSacasBarter] = useState('');
  const [commBarter, setCommBarter] = useState('Soja');

  // Simulador Margem Lavoura
  const [simHa, setSimHa] = useState('50');
  const [simProd, setSimProd] = useState('65');
  const [simPreco, setSimPreco] = useState('128');
  const [simCustoHa, setSimCustoHa] = useState('4500');

  // Orçamentos de Produtos / Insumos Agro & Compartilhamento
  const [orcTitulo, setOrcTitulo] = useState('');
  const [orcPropId, setOrcPropId] = useState('');
  const [orcSafraId, setOrcSafraId] = useState('');
  const [orcDestNome, setOrcDestNome] = useState('');
  const [orcDestTel, setOrcDestTel] = useState('');
  const [orcAlvoTipo, setOrcAlvoTipo] = useState<'cliente' | 'conjuge' | 'equipe'>('cliente');
  const [orcValidade, setOrcValidade] = useState('');
  const [orcObs, setOrcObs] = useState('');
  const [orcItens, setOrcItens] = useState<ItemOrcamentoAgro[]>([
    { produto: '', categoria: 'Insumos', quantidade: 1, unidade: 'sc', valorUnitario: 0, subtotal: 0, fornecedor: '' },
  ]);
  const [modalShareAgro, setModalShareAgro] = useState<{
    recursoId: string;
    titulo: string;
    valorTotal?: number;
    alvoPadrao?: 'cliente' | 'conjuge' | 'equipe';
    destNome?: string;
    destTel?: string;
  } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const r = await fetch(`/api/financas-pessoais/agro?ano=${encodeURIComponent(anoFiscal)}`, { cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) {
        setPropriedades(j.propriedades || []);
        setSafras(j.safras || []);
        setLancamentos(j.lancamentos || []);
        setEstoques(j.estoques || []);
        setBarterList(j.contratosBarter || []);
        setEtapasPlantio(j.etapasPlantio || []);
        setDiarioCampo(j.diarioCampo || []);
        setProducaoLeite(j.producaoLeite || []);
        setContasBancarias(j.contasBancarias || []);
        setEventosRebanho(j.eventosRebanho || []);
        setCreditosRurais(j.creditosRurais || []);
        setAnimais(j.animais || []);
        setPesagens(j.pesagens || []);
        setOrcamentosAgro(j.orcamentos || []);
        setResumoCredito(j.resumoCredito || null);
        setResumoRebanho(j.resumoRebanho || null);
        if (j.configFiscal) {
          setCpfDeclarante(String(j.configFiscal.cpfDeclarante || ''));
          setNomeDeclarante(String(j.configFiscal.nomeDeclarante || ''));
          setPrejuizoAnterior(String(j.configFiscal.prejuizoAcumuladoAnterior ?? 0));
          if (j.configFiscal.regimeFunruralPadrao) {
            setRegimeFunruralPadrao(j.configFiscal.regimeFunruralPadrao);
          }
          setEmailContador(String(j.configFiscal.emailContador || ''));
          setWhatsappContador(String(j.configFiscal.whatsappContador || ''));
          setEnvioMensalAutomatico(Boolean(j.configFiscal.envioMensalAutomatico));
        }
        setResumo(j.resumo || null);
        setResumoLeite(j.resumoLeite || null);
      }
    } finally {
      setCarregando(false);
    }
  }, [anoFiscal]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const postAcao = async (payload: Record<string, any>) => {
    setSalvando(true);
    try {
      const r = await fetch('/api/financas-pessoais/agro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.ok) throw new Error(j?.error || 'Erro ao salvar.');
      await carregar();
      return j;
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (tipo: string, id: string) => {
    const r = await fetch(`/api/financas-pessoais/agro?tipo=${encodeURIComponent(tipo)}&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (r.ok) {
      toast.success('Registro excluído.');
      await carregar();
    } else {
      toast.error('Erro ao excluir.');
    }
  };

  const atualizarEtapaQuick = async (
    etapaId: string,
    status: 'pendente' | 'em_andamento' | 'concluida',
    progressoPct: number
  ) => {
    setSalvando(true);
    try {
      const r = await fetch('/api/financas-pessoais/agro', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo: 'editar_etapa_plantio', id: etapaId, status, progressoPct }),
      });
      if (!r.ok) throw new Error('Erro ao atualizar etapa.');
      toast.success('Etapa atualizada!');
      await carregar();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar etapa.');
    } finally {
      setSalvando(false);
    }
  };

  const abrirFotoDiario = async (diarioId: string) => {
    try {
      const r = await fetch(`/api/financas-pessoais/agro?acao=foto_diario&id=${encodeURIComponent(diarioId)}`);
      const j = await r.json().catch(() => null);
      if (r.ok && j?.fotoData) {
        setFotoModal({ url: j.fotoData, nome: j.fotoNome || 'Registro de Campo' });
      } else {
        toast.error('Foto indisponível.');
      }
    } catch {
      toast.error('Erro ao carregar foto.');
    }
  };

  const safraAtivaPlantio =
    safras.find((s) => s.id === safraPlantioSelId) || safras.find((s) => s.status === 'ativa') || safras[0] || null;
  const etapasSafraAtual = safraAtivaPlantio
    ? etapasPlantio.filter((e) => e.safraId === safraAtivaPlantio.id).sort((a, b) => a.ordem - b.ordem)
    : [];
  const diarioSafraAtual = safraAtivaPlantio ? diarioCampo.filter((d) => d.safraId === safraAtivaPlantio.id) : [];
  const progPlantioAtual = calcularProgressoPlantioSafra(etapasSafraAtual);

  const simResultado = simularMargemSafra({
    hectares: Number(simHa.replace(',', '.')) || 0,
    produtividadeSacasHa: Number(simProd.replace(',', '.')) || 0,
    precoSaca: Number(simPreco.replace(',', '.')) || 0,
    custoPorHa: Number(simCustoHa.replace(',', '.')) || 0,
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPIs principais */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Tractor size={14} /> Propriedades / Safras
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-1b1b18, #1b1b18)', marginTop: 4 }}>
            {resumo?.totalPropriedades || 0} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>({resumo?.areaTotalHa || 0} ha · {resumo?.safrasAtivas || 0} safra)</span>
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-15803d, #15803d)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <TrendingUp size={14} /> Receita Rural
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>
            {formatarMoedaAgro(resumo?.receitasTotais || 0)}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-b91c1c, #b91c1c)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sprout size={14} /> Custeio & Investimentos
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 4 }}>
            {formatarMoedaAgro(resumo?.despesasTotais || 0)}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-1e40af, #1e40af)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <BookOpenCheck size={14} /> LCDPR {anoFiscal} (Base Real vs 20%)
          </div>
          <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--dk-tx-1e40af, #1e40af)', marginTop: 4 }}>
            {formatarMoedaAgro(resumo?.lcdpr.resultadoReal || 0)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
            Presumido 20%: {formatarMoedaAgro(resumo?.lcdpr.basePresumida20Pct || 0)}
          </div>
        </div>
      </div>

      {/* Sub-abas */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([
            { id: 'plantio', label: `🚜 Plantio & Campo (${diarioCampo.length})` },
            { id: 'leite', label: `🥛 Produção de Leite (${producaoLeite.length})` },
            { id: 'rebanho', label: `🐄 Rebanho & Animais (${resumoRebanho?.totalCabecasAtivas || animais.length})` },
            { id: 'safras', label: `🌱 Propriedades & Safras (${safras.length})` },
            { id: 'lcdpr', label: `📘 Livro Caixa & LCDPR (${lancamentos.length})` },
            { id: 'estoque_barter', label: `📦 Estoque (${estoques.length}) & 🤝 Barter (${barterList.length})` },
            { id: 'orcamentos', label: `🧾 Orçamentos Produtos (${orcamentosAgro.length})` },
            { id: 'simulador_whats', label: '💬 WhatsApp Agro & Simulador' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubAba(t.id)}
              style={{
                padding: '8px 14px',
                borderRadius: 10,
                border: 'none',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 700,
                background: subAba === t.id ? '#15803d' : 'var(--dk-bg-efede8, #efede8)',
                color: subAba === t.id ? '#fff' : 'var(--dk-tx-3e3d38, #3e3d38)',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() =>
              setModalShareAgro({
                recursoId: orcamentosAgro[0]?.id || '',
                titulo: orcamentosAgro[0]?.titulo || 'Gestão Agro & Finanças da Família',
                valorTotal: orcamentosAgro[0]?.valorTotal,
                alvoPadrao: 'conjuge',
              })
            }
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              border: '1px solid #600000',
              background: 'var(--dk-bg-ffffff, #fff)',
              color: 'var(--dk-tx-600000, #600000)',
              fontWeight: 700,
              fontSize: 13,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Share2 size={14} /> Compartilhar Agro / Família (c/ Finanças)
          </button>
          <a
            href={`/api/financas-pessoais/agro?acao=exportar_dossie_zip&ano=${encodeURIComponent(anoFiscal)}`}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              background: '#600000',
              color: '#fff',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: 13,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Download size={14} /> Dossiê .ZIP Contador ({anoFiscal})
          </a>
          <a
            href={`/api/financas-pessoais/agro?acao=exportar_lcdpr_txt&ano=${encodeURIComponent(anoFiscal)}`}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              background: '#15803d',
              color: '#fff',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: 13,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Download size={14} /> Exportar .TXT PVA Receita ({anoFiscal})
          </a>
          <a
            href={`/api/financas-pessoais/agro?acao=exportar_lcdpr&ano=${encodeURIComponent(anoFiscal)}`}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              background: '#1e40af',
              color: '#fff',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: 13,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Download size={14} /> Exportar CSV LCDPR ({anoFiscal})
          </a>
        </div>
      </div>

      {carregando && <div style={{ fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Carregando dados Agro...</div>}

      {subAba === 'plantio' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Janela Climática & Pulverização (NR-31) */}
          <div
            style={{
              background: 'var(--dk-bg-ffffff, #fff)',
              border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)',
              borderRadius: 12,
              padding: 14,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13 }}>
              <div style={{ fontWeight: 700, color: 'var(--dk-tx-1e3a8a, #1e3a8a)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CloudRain size={15} /> Janela Climática & Pulverização (NR-31)
                {climaPulverizacao?.municipio ? ` — ${climaPulverizacao.municipio}` : ''}
              </div>
              {climaPulverizacao ? (
                <div style={{ marginTop: 4, color: 'var(--dk-tx-1b1b18, #1b1b18)' }}>
                  <span>{climaPulverizacao.recomendacao}</span>
                  {(climaPulverizacao.temperaturaC > 0 || climaPulverizacao.ventoKmh > 0) && (
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--dk-tx-57534e, #57534e)', marginTop: 2 }}>
                      Temp: {climaPulverizacao.temperaturaC}°C · UR: {climaPulverizacao.umidadePct}% · Vento: {climaPulverizacao.ventoKmh} km/h · Prob. Chuva (6h): {climaPulverizacao.probChuvaPct}% ({climaPulverizacao.fonte})
                    </span>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                  Consulte vento, umidade e risco de chuva antes de aplicar defensivos na lavoura (ou pergunte no WhatsApp: &ldquo;Posso pulverizar hoje?&rdquo;).
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={carregandoClima}
              onClick={async () => {
                setCarregandoClima(true);
                try {
                  const p = propriedades[0];
                  const r = await fetch(
                    `/api/financas-pessoais/agro?acao=clima_pulverizacao&municipio=${encodeURIComponent(p?.municipio || 'Francisco Beltrao')}&uf=${encodeURIComponent(p?.uf || 'PR')}`
                  );
                  const j = await r.json().catch(() => null);
                  if (r.ok && j?.ok) setClimaPulverizacao(j.clima);
                  else toast.error('Não foi possível consultar a janela climática.');
                } finally {
                  setCarregandoClima(false);
                }
              }}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: 'none',
                background: '#1d4ed8',
                color: '#fff',
                fontWeight: 700,
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              {carregandoClima ? 'Consultando...' : '🌦️ Checar Janela de Pulverização'}
            </button>
          </div>

          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sprout size={17} color="#15803d" /> Acompanhamento Passo a Passo do Plantio
                </h3>
                <p style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                  O produtor pode mandar áudios, textos ou fotos no WhatsApp (ex.: <em>&ldquo;Comecei o plantio 40 ha&rdquo;</em>, <em>&ldquo;Apliquei fungicida&rdquo;</em>, <em>&ldquo;Terminei o plantio 100%&rdquo;</em>) e o sistema atualiza automaticamente cada etapa.
                </p>
              </div>
              {safras.length > 0 && (
                <select
                  value={safraAtivaPlantio?.id || ''}
                  onChange={(e) => {
                    setSafraPlantioSelId(e.target.value);
                    setDiarioEtapaId('');
                  }}
                  style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontWeight: 700, fontSize: 13 }}
                >
                  {safras.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome} ({s.culturaOuAtividade})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!safraAtivaPlantio ? (
              <div style={{ padding: 16, borderRadius: 10, background: 'var(--dk-bg-f5f4f0, #f5f4f0)', fontSize: 13, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                Cadastre sua primeira safra na aba <strong>Propriedades & Safras</strong> — ou mande no WhatsApp: <em>&ldquo;Comecei o plantio da soja na safra 26/27&rdquo;</em> que ela é criada automaticamente com as 10 etapas do ciclo!
              </div>
            ) : (
              <>
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)', marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontWeight: 800, fontSize: 14, color: 'var(--dk-tx-166534, #166534)' }}>
                      {safraAtivaPlantio.nome} · Avanço Geral: {progPlantioAtual.progressoGeralPct}% ({progPlantioAtual.etapasConcluidas}/{progPlantioAtual.totalEtapas} etapas)
                    </span>
                    {progPlantioAtual.proximaEtapa && (
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--dk-tx-15803d, #15803d)' }}>
                        Próximo passo: {progPlantioAtual.proximaEtapa}
                      </span>
                    )}
                  </div>
                  <div style={{ height: 10, borderRadius: 6, background: 'var(--dk-bg-dcfce7, #dcfce7)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${progPlantioAtual.progressoGeralPct}%`, background: '#15803d', transition: 'width 0.3s ease' }} />
                  </div>
                </div>

                {etapasSafraAtual.length === 0 ? (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={async () => {
                        await postAcao({ acao: 'gerar_etapas_plantio', safraId: safraAtivaPlantio.id, tipoCiclo: 'lavoura' });
                        toast.success('Etapas padrão da lavoura geradas!');
                      }}
                      style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                    >
                      + Gerar 10 Etapas (Lavoura / Plantio)
                    </button>
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={async () => {
                        await postAcao({ acao: 'gerar_etapas_plantio', safraId: safraAtivaPlantio.id, tipoCiclo: 'pecuaria_leite' });
                        toast.success('Etapas de Pecuária Leiteira geradas!');
                      }}
                      style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                    >
                      + Gerar 10 Etapas (Pecuária / Leite)
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                    {etapasSafraAtual.map((et) => {
                      const icon =
                        et.status === 'concluida' ? (
                          <CheckCircle2 size={16} color="#15803d" />
                        ) : et.status === 'em_andamento' ? (
                          <Clock size={16} color="#d97706" />
                        ) : (
                          <Clock size={16} color="#9ca3af" />
                        );
                      return (
                        <div
                          key={et.id}
                          style={{
                            padding: 12,
                            borderRadius: 10,
                            border: `1px solid ${et.status === 'concluida' ? '#bbf7d0' : et.status === 'em_andamento' ? '#fde68a' : '#e6e4de'}`,
                            background: et.status === 'concluida' ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : et.status === 'em_andamento' ? 'var(--dk-bg-fffbeb, #fffbeb)' : 'var(--dk-bg-ffffff, #fff)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
                              {icon} {et.ordem}. {et.nome}
                            </div>
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: et.status === 'concluida' ? 'var(--dk-tx-15803d, #15803d)' : et.status === 'em_andamento' ? 'var(--dk-tx-b45309, #b45309)' : 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                              {et.progressoPct}%
                            </span>
                          </div>
                          {et.observacao && (
                            <div style={{ fontSize: 11.5, color: 'var(--dk-tx-4a4945, #4a4945)', lineHeight: 1.4 }}>{et.observacao}</div>
                          )}
                          {(et.dataInicio || et.dataConclusao) && (
                            <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                              {et.dataInicio ? `Início: ${et.dataInicio.split('-').reverse().join('/')}` : ''}
                              {et.dataConclusao ? ` · Fim: ${et.dataConclusao.split('-').reverse().join('/')}` : ''}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                            <button
                              type="button"
                              disabled={salvando}
                              onClick={() => atualizarEtapaQuick(et.id, 'em_andamento', 50)}
                              style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #d97706', background: 'var(--dk-bg-ffffff, #fff)', color: 'var(--dk-tx-b45309, #b45309)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                            >
                              50% Em andamento
                            </button>
                            <button
                              type="button"
                              disabled={salvando}
                              onClick={() => atualizarEtapaQuick(et.id, 'concluida', 100)}
                              style={{ padding: '4px 8px', borderRadius: 6, border: 'none', background: '#15803d', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                            >
                              ✓ Concluir 100%
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {safraAtivaPlantio && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Registrar Passo no Diário de Campo</h3>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!diarioDesc.trim()) return toast.error('Descreva o andamento no campo.');
                    try {
                      await postAcao({
                        acao: 'registrar_passo_plantio',
                        safraId: safraAtivaPlantio.id,
                        etapaId: diarioEtapaId || undefined,
                        novoStatus: diarioStatus,
                        progressoPct: diarioStatus === 'concluida' ? 100 : Number(diarioPct) || 50,
                        areaAplicadaHa: Number(diarioArea.replace(',', '.')) || 0,
                        produtoOuCultivar: diarioProduto,
                        descricao: diarioDesc,
                      });
                      toast.success('Diário de campo atualizado!');
                      setDiarioDesc('');
                      setDiarioArea('');
                      setDiarioProduto('');
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao registrar passo.');
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
                >
                  <select value={diarioEtapaId} onChange={(e) => setDiarioEtapaId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                    <option value="">Etapa atual automática</option>
                    {etapasSafraAtual.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.ordem}. {e.nome}
                      </option>
                    ))}
                  </select>
                  <select value={diarioStatus} onChange={(e) => setDiarioStatus(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                    <option value="em_andamento">Em andamento</option>
                    <option value="concluida">Concluída (100%)</option>
                  </select>
                  {diarioStatus === 'em_andamento' && (
                    <input value={diarioPct} onChange={(e) => setDiarioPct(e.target.value)} type="number" min="0" max="100" placeholder="Progresso %" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                  )}
                  <input value={diarioArea} onChange={(e) => setDiarioArea(e.target.value)} placeholder="Área trabalhada (ha)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                  <input value={diarioProduto} onChange={(e) => setDiarioProduto(e.target.value)} placeholder="Cultivar / Produto aplicado" style={{ gridColumn: '1 / -1', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                  <textarea value={diarioDesc} onChange={(e) => setDiarioDesc(e.target.value)} rows={2} placeholder="Como está o campo hoje? Ex.: Germinação uniforme no talhão fundo*" style={{ gridColumn: '1 / -1', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                  <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    + Salvar no Diário de Campo
                  </button>
                </form>
              </div>

              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Histórico do Campo ({diarioSafraAtual.length})</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                  {diarioSafraAtual.map((d) => (
                    <div key={d.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)' }}>
                          {d.data.split('-').reverse().join('/')} · {d.etapaNome} ({d.progressoPct}%)
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--dk-tx-1b1b18, #1b1b18)', marginTop: 2 }}>{d.descricao}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                          {d.areaAplicadaHa > 0 ? `${d.areaAplicadaHa} ha · ` : ''}
                          {d.produtoOuCultivar ? `${d.produtoOuCultivar} · ` : ''}
                          Origem: {d.origem === 'whatsapp_plantio' ? 'WhatsApp' : 'Painel'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                        {d.temFoto && (
                          <button
                            type="button"
                            onClick={() => abrirFotoDiario(d.id)}
                            title="Ver foto enviada do campo"
                            style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)', background: 'var(--dk-bg-eff6ff, #eff6ff)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <Camera size={12} /> Foto
                          </button>
                        )}
                        <button type="button" onClick={() => excluir('diario', d.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {diarioSafraAtual.length === 0 && (
                    <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum registro no diário de campo desta safra ainda.</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {subAba === 'leite' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* KPIs do Leite */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)' }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-1e40af, #1e40af)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Milk size={14} /> Produção no Mês
              </div>
              <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-1b1b18, #1b1b18)', marginTop: 4 }}>
                {(resumoLeite?.litrosOrdenhaMes || 0).toLocaleString('pt-BR')} L
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                Média: {resumoLeite?.mediaLitrosDia || 0} L/dia · Entregas: {(resumoLeite?.litrosEntreguesMes || 0).toLocaleString('pt-BR')} L
              </div>
            </div>

            <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Produtividade / Vaca</div>
              <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>
                {resumoLeite?.mediaLitrosPorVacaDia || 0} L/vaca
              </div>
              <div style={{ fontSize: 11.5, color: resumoLeite?.alertaQuedaProducao ? 'var(--dk-tx-b91c1c, #b91c1c)' : 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                {resumoLeite?.alertaQuedaProducao
                  ? `⚠️ Queda de ${resumoLeite.variacaoUltimoDiaPct}% na última ordenha`
                  : 'Média das ordenhas com contagem de vacas'}
              </div>
            </div>

            <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Preço x Custo por Litro</div>
              <div style={{ fontSize: 19, fontWeight: 800, color: 'var(--dk-tx-1b1b18, #1b1b18)', marginTop: 4 }}>
                {formatarMoedaAgro(resumoLeite?.precoMedioLitro || 0)}/L{' '}
                <span style={{ fontSize: 12.5, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                  (Custo {formatarMoedaAgro(resumoLeite?.custoPorLitro || 0)})
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: (resumoLeite?.margemPorLitro || 0) >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', fontWeight: 700 }}>
                Margem: {formatarMoedaAgro(resumoLeite?.margemPorLitro || 0)}/L · Saldo mês: {formatarMoedaAgro(resumoLeite?.resultadoLeiteMes || 0)}
              </div>
            </div>

            <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Qualidade (IN 76/77)</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--dk-tx-1b1b18, #1b1b18)', marginTop: 4 }}>
                CCS {resumoLeite?.ultimoCcs ? resumoLeite.ultimoCcs.toLocaleString('pt-BR') : '—'} · CBT{' '}
                {resumoLeite?.ultimoCbt ? resumoLeite.ultimoCbt.toLocaleString('pt-BR') : '—'}
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  color:
                    resumoLeite?.qualidadeAvaliacao?.nivel === 'critico'
                      ? 'var(--dk-tx-b91c1c, #b91c1c)'
                      : resumoLeite?.qualidadeAvaliacao?.nivel === 'atencao'
                      ? 'var(--dk-tx-b45309, #b45309)'
                      : 'var(--dk-tx-15803d, #15803d)',
                }}
              >
                {resumoLeite?.qualidadeAvaliacao?.alerta || 'Sem análise recente'}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                <h3 style={{ fontSize: 15, fontWeight: 700 }}>Registrar Ordenha, Entrega ou Qualidade</h3>
                <label
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--dk-bg-eff6ff, #eff6ff)',
                    border: '1px solid var(--dk-bd-bfdbfe, #bfdbfe)',
                    color: 'var(--dk-tx-1e40af, #1e40af)',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Upload size={13} /> Ler Extrato Laticínio (Foto)
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const dataUrl = await new Promise<string>((resolve, reject) => {
                          const reader = new FileReader();
                          reader.onload = () => resolve(String(reader.result || ''));
                          reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
                          reader.readAsDataURL(file);
                        });
                        const res = await postAcao({
                          acao: 'ler_extrato_laticinio_imagem',
                          mediaUrl: dataUrl,
                          fileName: file.name,
                        });
                        toast.success(
                          `Extrato de ${res?.extrato?.litrosTotais || 0} L (${res?.extrato?.laticinio || 'Laticínio'}) lançado no Leite e LCDPR!`
                        );
                      } catch (err: any) {
                        toast.error(err?.message || 'Erro ao ler extrato do laticínio.');
                      } finally {
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const litrosNum = Number(leiteLitros.replace(',', '.')) || 0;
                    const precoNum = Number(leitePrecoLitro.replace(',', '.')) || 0;
                    await postAcao({
                      acao: 'registrar_leite',
                      tipoRegistro: leiteTipoReg,
                      periodo: leitePeriodo,
                      data: leiteData,
                      litros: litrosNum,
                      vacasLactacao: Number(leiteVacas) || 0,
                      precoLitro: precoNum,
                      valorVenda: leiteTipoReg === 'entrega' && litrosNum > 0 && precoNum > 0 ? Math.round(litrosNum * precoNum * 100) / 100 : 0,
                      laticinio: leiteLaticinio,
                      ccs: Number(leiteCcs.replace(/\./g, '')) || 0,
                      cbt: Number(leiteCbt.replace(/\./g, '')) || 0,
                      gorduraPct: Number(leiteGordura.replace(',', '.')) || 0,
                      observacao: leiteObs,
                    });
                    toast.success('Registro de leite salvo!');
                    setLeiteLitros('');
                    setLeitePrecoLitro('');
                    setLeiteCcs('');
                    setLeiteCbt('');
                    setLeiteGordura('');
                    setLeiteObs('');
                  } catch (err: any) {
                    toast.error(err?.message || 'Erro ao registrar leite.');
                  }
                }}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
              >
                <select value={leiteTipoReg} onChange={(e) => setLeiteTipoReg(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                  <option value="ordenha">Ordenha Diária</option>
                  <option value="entrega">Entrega / Venda Laticínio (LCDPR)</option>
                  <option value="qualidade">Análise Qualidade (CCS/CBT)</option>
                </select>
                <input value={leiteData} onChange={(e) => setLeiteData(e.target.value)} type="date" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />

                {leiteTipoReg !== 'qualidade' ? (
                  <>
                    <input value={leiteLitros} onChange={(e) => setLeiteLitros(e.target.value)} placeholder="Litros*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                    {leiteTipoReg === 'ordenha' ? (
                      <>
                        <input value={leiteVacas} onChange={(e) => setLeiteVacas(e.target.value)} placeholder="Vacas em lactação" type="number" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                        <select value={leitePeriodo} onChange={(e) => setLeitePeriodo(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                          <option value="dia">Total do Dia</option>
                          <option value="manha">Ordenha Manhã</option>
                          <option value="tarde">Ordenha Tarde</option>
                        </select>
                      </>
                    ) : (
                      <>
                        <input value={leitePrecoLitro} onChange={(e) => setLeitePrecoLitro(e.target.value)} placeholder="Preço/L (ex.: 2,65)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                        <input value={leiteLaticinio} onChange={(e) => setLeiteLaticinio(e.target.value)} placeholder="Laticínio / Cooperativa" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <input value={leiteCcs} onChange={(e) => setLeiteCcs(e.target.value)} placeholder="CCS (ex.: 180000)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                    <input value={leiteCbt} onChange={(e) => setLeiteCbt(e.target.value)} placeholder="CBT (ex.: 25000)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                    <input value={leiteGordura} onChange={(e) => setLeiteGordura(e.target.value)} placeholder="Gordura %" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                  </>
                )}

                <input value={leiteObs} onChange={(e) => setLeiteObs(e.target.value)} placeholder="Observação (opcional)" style={{ gridColumn: '1 / -1', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  + Salvar Registro do Leite
                </button>
              </form>
            </div>

            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Histórico do Leite ({producaoLeite.length})</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
                {producaoLeite.map((item) => {
                  const med = item.vacasLactacao > 0 && item.litros > 0 ? Math.round((item.litros / item.vacasLactacao) * 10) / 10 : 0;
                  return (
                    <div key={item.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>
                          {item.data.split('-').reverse().join('/')} ·{' '}
                          {item.tipoRegistro === 'qualidade'
                            ? `Qualidade: CCS ${item.ccs.toLocaleString('pt-BR')} | CBT ${item.cbt.toLocaleString('pt-BR')}`
                            : item.tipoRegistro === 'entrega'
                            ? `Entrega: ${item.litros} L (${formatarMoedaAgro(item.valorVenda)})`
                            : `Ordenha (${item.periodo}): ${item.litros} L`}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                          {item.vacasLactacao > 0 ? `${item.vacasLactacao} vacas (${med} L/vaca) · ` : ''}
                          {item.laticinio ? `${item.laticinio} · ` : ''}
                          {item.observacao}
                        </div>
                      </div>
                      <button type="button" onClick={() => excluir('leite', item.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
                {producaoLeite.length === 0 && (
                  <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum registro de leite lançado ainda.</div>
                )}
              </div>
            </div>
          </div>

          {/* Controle de Rebanho, Carência de Antibiótico (IN MAPA 77), Secagem & GTA */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldAlert size={16} color="#b45309" /> Sanidade do Rebanho, Carência no Leite (IN MAPA nº 77) & GTA
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!rebAnimal.trim()) return toast.error('Informe a vaca, brinco ou lote.');
                try {
                  await postAcao({
                    acao: 'registrar_evento_rebanho',
                    identificacaoAnimal: rebAnimal,
                    tipoEvento: rebTipo,
                    diasCarencia: rebTipo === 'antibiotico_carencia' ? Number(rebDias) || 4 : 0,
                    numeroGta: rebGta,
                    observacao: rebObs,
                  });
                  toast.success('Evento sanitário / GTA registrado!');
                  setRebAnimal('');
                  setRebGta('');
                  setRebObs('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao registrar evento.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 12 }}
            >
              <select value={rebTipo} onChange={(e) => setRebTipo(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="antibiotico_carencia">Carência Antibiótico (IN 77)</option>
                <option value="secagem">Secagem de Vaca</option>
                <option value="iatf_cio">IATF / Cio</option>
                <option value="parto_previsto">Previsão de Parto</option>
                <option value="vacinacao">Vacinação Obrigatória</option>
                <option value="gta_movimentacao">GTA / Movimentação</option>
              </select>
              <input value={rebAnimal} onChange={(e) => setRebAnimal(e.target.value)} placeholder="Vaca / Brinco / Lote*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              {rebTipo === 'antibiotico_carencia' && (
                <input value={rebDias} onChange={(e) => setRebDias(e.target.value)} type="number" placeholder="Dias de carência" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              )}
              {rebTipo === 'gta_movimentacao' && (
                <input value={rebGta} onChange={(e) => setRebGta(e.target.value)} placeholder="Nº da GTA (Lei 12.097)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              )}
              <input value={rebObs} onChange={(e) => setRebObs(e.target.value)} placeholder="Observação / Medicamento" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ padding: '8px 12px', borderRadius: 8, border: 'none', background: '#b45309', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                + Registrar Manejo
              </button>
            </form>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
              {eventosRebanho.map((ev) => (
                <div
                  key={ev.id}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: ev.status === 'ativo' && ev.tipoEvento === 'antibiotico_carencia' ? 'var(--dk-bg-fef2f2, #fef2f2)' : 'var(--dk-bg-faf9f5, #faf9f5)',
                    border: `1px solid ${ev.status === 'ativo' && ev.tipoEvento === 'antibiotico_carencia' ? '#fecaca' : '#ebe8e0'}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12.5 }}>
                    <div style={{ fontWeight: 700 }}>
                      {ev.identificacaoAnimal} {ev.status === 'concluido' ? '✅ Liberado' : ev.tipoEvento === 'antibiotico_carencia' ? '🚨 NÃO ORDENHAR NO TANQUE' : '🟡 Ativo'}
                    </div>
                    <div style={{ color: 'var(--dk-tx-57534e, #57534e)', fontSize: 11.5 }}>
                      {ev.tipoEvento.replace(/_/g, ' ')} · {ev.dataEvento.split('-').reverse().join('/')}
                      {ev.dataLiberacao ? ` → Liberação: ${ev.dataLiberacao.split('-').reverse().join('/')}` : ''}
                      {ev.numeroGta ? ` · GTA ${ev.numeroGta}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/financas-pessoais/agro', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            tipo: 'alternar_status_rebanho',
                            id: ev.id,
                            status: ev.status === 'concluido' ? 'ativo' : 'concluido',
                          }),
                        });
                        await carregar();
                      }}
                      style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', background: 'var(--dk-bg-ffffff, #fff)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                    >
                      {ev.status === 'concluido' ? 'Reabrir' : 'Liberar'}
                    </button>
                    <button type="button" onClick={() => excluir('evento_rebanho', ev.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {eventosRebanho.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                  Nenhuma vaca em carência de antibiótico ou evento sanitário ativo. Também dá para registrar pelo WhatsApp: <code>Vaca Mimosa em antibiótico 5 dias de carência</code>.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {subAba === 'rebanho' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* KPIs do Rebanho */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Cabeças Ativas</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>
                {resumoRebanho?.totalCabecasAtivas ?? 0}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                Lactação: {resumoRebanho?.totalVacasLactacao ?? 0} · Secas: {resumoRebanho?.totalVacasSecas ?? 0} · Nov/Bez: {(resumoRebanho?.totalNovilhas ?? 0) + (resumoRebanho?.totalBezerros ?? 0)}
              </div>
            </div>

            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Peso Vivo & Arrobas (@)</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-1e40af, #1e40af)', marginTop: 4 }}>
                {(resumoRebanho?.totalArrobasEstimadas ?? 0).toLocaleString('pt-BR')} @
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                {(resumoRebanho?.pesoVivoTotalKg ?? 0).toLocaleString('pt-BR')} kg totais (média {resumoRebanho?.pesoMedioKg ?? 0} kg/cab)
              </div>
            </div>

            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>GMD Médio & Patrimônio</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-1f1e1b, #1f1e1b)', marginTop: 4 }}>
                {(resumoRebanho?.gmdMedioRebanho ?? 0).toFixed(3)} kg/dia
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                Patrimônio est.: {formatarMoedaAgro(resumoRebanho?.valorPatrimonioEstimado || 0)}
              </div>
            </div>

            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Agenda Sanitária & Partos</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-b45309, #b45309)', marginTop: 4 }}>
                {resumoRebanho?.partosProximos30d?.length ?? 0} parto(s) / {resumoRebanho?.secagensProximas15d?.length ?? 0} sec.
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                Carências antibiótico IN 77 ativas: {resumoRebanho?.carenciasAtivas ?? 0}
              </div>
            </div>
          </div>

          {/* Barra de exportação + dicas WhatsApp */}
          <div style={{ background: 'var(--dk-bg-f7f6f2, #f7f6f2)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 12, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div style={{ fontSize: 12.5, color: 'var(--dk-tx-3e3d38, #3e3d38)' }}>
              <strong>Pelo WhatsApp:</strong> <code>Cadastrei vaca Mimosa brinco 104 holandesa 580 kg</code> · <code>Pesei brinco 104 deu 610 kg</code> · <code>Prenhez confirmada vaca Mimosa hoje</code> · <code>Baixa vaca 104 vendida por 4200 GTA 99812</code>
            </div>
            <a
              href={`/api/financas-pessoais/agro?acao=exportar_rebanho_csv`}
              style={{ padding: '7px 12px', borderRadius: 8, background: '#15803d', color: '#fff', textDecoration: 'none', fontWeight: 700, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Download size={14} /> Exportar Inventário CSV
            </a>
          </div>

          {/* Formulários: Cadastro + Manejo (Pesagem / Prenhez / Baixa) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 16 }}>
            {/* Form Cadastrar Animal / Lote */}
            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Cadastrar Animal ou Lote</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!anBrinco.trim() && !anNome.trim()) {
                    return toast.error('Informe o número do brinco ou o nome do animal/lote.');
                  }
                  try {
                    await postAcao({
                      acao: 'cadastrar_animal',
                      brinco: anBrinco.trim(),
                      nome: anNome.trim(),
                      especie: anEspecie,
                      categoria: anCategoria,
                      raca: anRaca.trim(),
                      sexo: anSexo,
                      quantidadeCabecas: Math.max(1, Number(anQtd || 1)),
                      pesoAtualKg: Number(String(anPeso).replace(',', '.') || 0),
                      sisbov: anSisbov.trim(),
                      pastoOuLote: anPasto.trim(),
                      paiOuTouro: anTouro.trim(),
                      maeBrinco: anMae.trim(),
                      valorAquisicao: Number(String(anValorAq).replace(',', '.') || 0),
                      registrarCusteioLcdpr: anLancarLcdpr,
                    });
                    toast.success('Animal/lote cadastrado no rebanho!');
                    setAnBrinco('');
                    setAnNome('');
                    setAnRaca('');
                    setAnQtd('1');
                    setAnPeso('');
                    setAnSisbov('');
                    setAnPasto('');
                    setAnTouro('');
                    setAnMae('');
                    setAnValorAq('');
                    setAnLancarLcdpr(false);
                  } catch (err: any) {
                    toast.error(err?.message || 'Erro ao cadastrar animal.');
                  }
                }}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
              >
                <input value={anBrinco} onChange={(e) => setAnBrinco(e.target.value)} placeholder="Brinco / Tag (ex.: 104)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <input value={anNome} onChange={(e) => setAnNome(e.target.value)} placeholder="Nome ou Lote (ex.: Mimosa / Lote Engorda)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />

                <select value={anEspecie} onChange={(e) => setAnEspecie(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                  {ESPECIES_REBANHO.map((esp) => (
                    <option key={esp.value} value={esp.value}>{esp.label}</option>
                  ))}
                </select>

                <select value={anCategoria} onChange={(e) => setAnCategoria(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                  {CATEGORIAS_ANIMAL_AGRO.map((cat) => (
                    <option key={cat.value} value={cat.value}>{cat.label}</option>
                  ))}
                </select>

                <input value={anRaca} onChange={(e) => setAnRaca(e.target.value)} placeholder="Raça (ex.: Holandesa, Nelore)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <select value={anSexo} onChange={(e) => setAnSexo(e.target.value as 'F' | 'M')} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                  <option value="F">Fêmea</option>
                  <option value="M">Macho</option>
                </select>

                <input value={anQtd} onChange={(e) => setAnQtd(e.target.value)} type="number" min="1" placeholder="Qtd. cabeças" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <input value={anPeso} onChange={(e) => setAnPeso(e.target.value)} placeholder="Peso atual (kg)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />

                <input value={anSisbov} onChange={(e) => setAnSisbov(e.target.value)} placeholder="SISBOV (opcional)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <input value={anPasto} onChange={(e) => setAnPasto(e.target.value)} placeholder="Pasto / Piquete / Lote" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />

                <input value={anTouro} onChange={(e) => setAnTouro(e.target.value)} placeholder="Pai / Touro / Sêmen" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <input value={anMae} onChange={(e) => setAnMae(e.target.value)} placeholder="Mãe (nome ou brinco)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />

                <input value={anValorAq} onChange={(e) => setAnValorAq(e.target.value)} placeholder="Valor aquisição R$ (opcional)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--dk-tx-3e3d38, #3e3d38)' }}>
                  <input type="checkbox" checked={anLancarLcdpr} onChange={(e) => setAnLancarLcdpr(e.target.checked)} />
                  Lançar compra no LCDPR
                </label>

                <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  + Cadastrar no Rebanho
                </button>
              </form>
            </div>

            {/* Coluna direita: Pesagem (GMD), Prenhez (283d) e Baixa/GTA */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Pesagem e GMD */}
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
                <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Registrar Pesagem (calcula GMD e @)</h4>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const kg = Number(String(pesPesoKg).replace(',', '.') || 0);
                    if (!pesAnimalId || kg <= 0) {
                      return toast.error('Selecione o animal/lote e informe o peso em kg.');
                    }
                    try {
                      await postAcao({
                        acao: 'registrar_pesagem',
                        animalId: pesAnimalId,
                        pesoKg: kg,
                        dataPesagem: pesData,
                      });
                      toast.success('Pesagem registrada!');
                      setPesPesoKg('');
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao registrar pesagem.');
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 1fr auto', gap: 8 }}
                >
                  <select value={pesAnimalId} onChange={(e) => setPesAnimalId(e.target.value)} style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }}>
                    <option value="">Animal / Lote*</option>
                    {animais.filter((a) => a.situacao === 'ativo' || a.situacao === 'secagem').map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.brinco ? `#${a.brinco} ` : ''}{a.nome} ({a.pesoAtualKg} kg)
                      </option>
                    ))}
                  </select>
                  <input value={pesPesoKg} onChange={(e) => setPesPesoKg(e.target.value)} placeholder="Peso (kg)*" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <input value={pesData} onChange={(e) => setPesData(e.target.value)} type="date" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <button type="submit" disabled={salvando} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#1e40af', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                    Pesar
                  </button>
                </form>
              </div>

              {/* Prenhez / Cobertura (+223d secagem, +283d parto) */}
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
                <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Prenhez / Inseminação (Secagem 223d · Parto 283d)</h4>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!prenAnimalId) return toast.error('Selecione a matriz/vaca.');
                    try {
                      await postAcao({
                        acao: 'registrar_prenhez',
                        animalId: prenAnimalId,
                        dataCobertura: prenData,
                        paiOuTouro: prenTouro.trim(),
                      });
                      toast.success('Prenhez registrada com secagem e parto previstos!');
                      setPrenTouro('');
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao registrar prenhez.');
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr auto', gap: 8 }}
                >
                  <select value={prenAnimalId} onChange={(e) => setPrenAnimalId(e.target.value)} style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }}>
                    <option value="">Vaca / Matriz*</option>
                    {animais.filter((a) => (a.situacao === 'ativo' || a.situacao === 'secagem') && a.sexo === 'F').map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.brinco ? `#${a.brinco} ` : ''}{a.nome}
                      </option>
                    ))}
                  </select>
                  <input value={prenData} onChange={(e) => setPrenData(e.target.value)} type="date" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <input value={prenTouro} onChange={(e) => setPrenTouro(e.target.value)} placeholder="Touro / Sêmen" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <button type="submit" disabled={salvando} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#7c3aed', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                    Salvar
                  </button>
                </form>
              </div>

              {/* Baixa / Venda / GTA / Óbito */}
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 14 }}>
                <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>Baixa de Animal/Lote (Venda, Abate, Óbito ou GTA)</h4>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!baixaAnimalId) return toast.error('Selecione o animal ou lote para baixa.');
                    try {
                      await postAcao({
                        acao: 'dar_baixa_animal',
                        animalId: baixaAnimalId,
                        situacao: baixaSituacao,
                        quantidadeBaixa: Math.max(1, Number(baixaQtd || 1)),
                        valorVenda: Number(String(baixaValor).replace(',', '.') || 0),
                        numeroGta: baixaGta.trim(),
                      });
                      toast.success('Baixa registrada no rebanho!');
                      setBaixaValor('');
                      setBaixaGta('');
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao dar baixa.');
                    }
                  }}
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
                >
                  <select value={baixaAnimalId} onChange={(e) => setBaixaAnimalId(e.target.value)} style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }}>
                    <option value="">Animal / Lote*</option>
                    {animais.filter((a) => a.situacao === 'ativo' || a.situacao === 'secagem').map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.brinco ? `#${a.brinco} ` : ''}{a.nome} ({a.quantidadeCabecas} cab.)
                      </option>
                    ))}
                  </select>
                  <select value={baixaSituacao} onChange={(e) => setBaixaSituacao(e.target.value as any)} style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }}>
                    <option value="vendido">Vendido (lança receita LCDPR se R$ &gt; 0)</option>
                    <option value="abatido">Abatido / Frigorífico</option>
                    <option value="morto">Óbito / Mortalidade</option>
                    <option value="transferido">Transferido p/ outro pasto/fazenda</option>
                  </select>
                  <input value={baixaQtd} onChange={(e) => setBaixaQtd(e.target.value)} type="number" min="1" placeholder="Qtd. cabeças" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <input value={baixaValor} onChange={(e) => setBaixaValor(e.target.value)} placeholder="Valor venda R$ (opcional)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <input value={baixaGta} onChange={(e) => setBaixaGta(e.target.value)} placeholder="Nº GTA saída (opcional)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                  <button type="submit" disabled={salvando} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                    Confirmar Baixa
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Lista / Inventário Completo do Rebanho */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>Inventário do Rebanho ({animais.length} registros)</h3>
              <span style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Últimas pesagens registradas: {pesagens.length}</span>
            </div>

            {animais.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                Nenhum animal ou lote cadastrado ainda. Cadastre acima ou envie pelo WhatsApp: <code>Cadastrei vaca Mimosa brinco 104 holandesa 580 kg</code>.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 440, overflowY: 'auto' }}>
                {animais.map((an) => {
                  const gmdInfo = resumoRebanho?.gmdPorAnimal?.[an.id];
                  const catLabel = CATEGORIAS_ANIMAL_AGRO.find((c) => c.value === an.categoria)?.label || an.categoria;
                  const espLabel = ESPECIES_REBANHO.find((e) => e.value === an.especie)?.label || an.especie;
                  const ativo = an.situacao === 'ativo' || an.situacao === 'secagem';
                  return (
                    <div key={an.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', background: ativo ? 'var(--dk-bg-ffffff, #fff)' : 'var(--dk-bg-faf9f6, #faf9f6)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--dk-tx-1f1e1b, #1f1e1b)' }}>
                          {an.brinco ? `#${an.brinco} · ` : ''}{an.nome}{' '}
                          <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 99, background: an.situacao === 'ativo' ? 'var(--dk-bg-dcfce7, #dcfce7)' : an.situacao === 'secagem' ? 'var(--dk-bg-fef3c7, #fef3c7)' : 'var(--dk-bg-fee2e2, #fee2e2)', color: an.situacao === 'ativo' ? 'var(--dk-tx-166534, #166534)' : an.situacao === 'secagem' ? 'var(--dk-tx-92400e, #92400e)' : 'var(--dk-tx-991b1b, #991b1b)', fontWeight: 700 }}>
                            {an.situacao.toUpperCase()}
                          </span>
                          {an.quantidadeCabecas > 1 && (
                            <span style={{ marginLeft: 6, fontSize: 11.5, color: 'var(--dk-tx-1e40af, #1e40af)' }}>({an.quantidadeCabecas} cab.)</span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--dk-tx-5c5a54, #5c5a54)', marginTop: 2 }}>
                          {espLabel} · {catLabel}{an.raca ? ` · ${an.raca}` : ''} · Sexo: {an.sexo === 'M' ? 'Macho' : 'Fêmea'}
                          {an.pesoAtualKg > 0 ? ` · ${an.pesoAtualKg} kg (${calcularArrobasGado(an.pesoAtualKg)} @)` : ''}
                          {gmdInfo && gmdInfo.dias > 0 ? ` · GMD: ${gmdInfo.gmdKgDia.toFixed(3)} kg/d (+${gmdInfo.ganhoKg} kg em ${gmdInfo.dias}d)` : ''}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                          {an.pastoOuLote ? `Pasto/Lote: ${an.pastoOuLote} · ` : ''}
                          {an.sisbov ? `SISBOV: ${an.sisbov} · ` : ''}
                          {an.paiOuTouro ? `Pai/Touro: ${an.paiOuTouro} · ` : ''}
                          {an.maeBrinco ? `Mãe: ${an.maeBrinco} · ` : ''}
                          {an.dataSecagemPrevista ? `Secagem prev.: ${an.dataSecagemPrevista.split('-').reverse().join('/')} · ` : ''}
                          {an.dataPartoPrevisto ? `Parto prev.: ${an.dataPartoPrevisto.split('-').reverse().join('/')} · ` : ''}
                          {an.numeroGtaSaida ? `GTA saída: ${an.numeroGtaSaida} · ` : ''}
                          {an.valorVenda > 0 ? `Venda: ${formatarMoedaAgro(an.valorVenda)}` : an.valorAquisicao > 0 ? `Aquisição: ${formatarMoedaAgro(an.valorAquisicao)}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {ativo && an.sexo === 'F' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch('/api/financas-pessoais/agro', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  tipo: 'editar_situacao_animal',
                                  id: an.id,
                                  situacao: an.situacao === 'secagem' ? 'ativo' : 'secagem',
                                }),
                              });
                              await carregar();
                            }}
                            style={{ padding: '4px 9px', borderRadius: 6, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', background: 'var(--dk-bg-ffffff, #fff)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                          >
                            {an.situacao === 'secagem' ? 'Voltar Lactação' : 'Secar Vaca'}
                          </button>
                        )}
                        <button type="button" onClick={() => excluir('animal', an.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }} title="Excluir animal/lote">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subAba === 'safras' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
          {/* Propriedades */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Fazendas / Propriedades Rurais</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nomeProp.trim()) return toast.error('Informe o nome da propriedade.');
                try {
                  await postAcao({
                    acao: 'criar_propriedade',
                    nome: nomeProp,
                    municipio: munProp,
                    areaTotalHa: Number(areaProp.replace(',', '.')) || 0,
                    inscricaoEstadual: ieProp,
                    nirfCib: cibProp,
                    tipoContrato: tipoContratoProp,
                    participacaoPct: Number(participacaoProp) || 100,
                    regimeFunrural: funruralProp,
                  });
                  toast.success('Propriedade cadastrada!');
                  setNomeProp('');
                  setMunProp('');
                  setAreaProp('');
                  setIeProp('');
                  setCibProp('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao salvar propriedade.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}
            >
              <input value={nomeProp} onChange={(e) => setNomeProp(e.target.value)} placeholder="Nome (ex.: Fazenda São José)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={munProp} onChange={(e) => setMunProp(e.target.value)} placeholder="Município (ex.: Beltrão)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={areaProp} onChange={(e) => setAreaProp(e.target.value)} placeholder="Área total (ha)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={ieProp} onChange={(e) => setIeProp(e.target.value)} placeholder="Inscrição Estadual / CAD-PRO" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={cibProp} onChange={(e) => setCibProp(e.target.value)} placeholder="CIB / NIRF do Imóvel (ITR/LCDPR)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <select value={tipoContratoProp} onChange={(e) => setTipoContratoProp(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="propria">Exploração Própria (100%)</option>
                <option value="parceria">Parceria Rural (cota %)</option>
                <option value="arrendamento">Área Arrendada</option>
                <option value="comodato">Comodato</option>
              </select>
              <input value={participacaoProp} onChange={(e) => setParticipacaoProp(e.target.value)} placeholder="Sua cota % (ex.: 100 ou 50)" type="number" min="1" max="100" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <select value={funruralProp} onChange={(e) => setFunruralProp(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="pf_comercializacao_1_5">Funrural: 1,5% Comercialização</option>
                <option value="folha_pagamento">Funrural: Folha de Pagamento (0,2% SENAR)</option>
                <option value="exportacao_imune">Exportação Direta (Imune EC 33)</option>
              </select>
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Plus size={15} /> Cadastrar Propriedade
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {propriedades.map((p) => (
                <div key={p.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{p.nome}</div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      {p.municipio || '—'} · {p.areaTotalHa} ha {p.inscricaoEstadual ? `· IE: ${p.inscricaoEstadual}` : ''}{' '}
                      {p.nirfCib ? `· CIB: ${p.nirfCib}` : ''} · {p.tipoContrato === 'parceria' ? `Parceria (${p.participacaoPct ?? 100}%)` : p.tipoContrato || 'própria'}
                    </div>
                  </div>
                  <button type="button" onClick={() => excluir('propriedade', p.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {propriedades.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhuma propriedade cadastrada.</div>}
            </div>

            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)' }}>
              <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Landmark size={15} /> Contas Bancárias Rurais (Registro 0050 LCDPR)
              </h4>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!bancoNomeConta.trim() || !numContaRural.trim()) return toast.error('Informe banco e conta.');
                  try {
                    await postAcao({
                      acao: 'criar_conta_bancaria',
                      bancoNome: bancoNomeConta,
                      agencia: agenciaConta,
                      numeroConta: numContaRural,
                    });
                    toast.success('Conta rural salva!');
                    setBancoNomeConta('');
                    setAgenciaConta('');
                    setNumContaRural('');
                  } catch (err: any) {
                    toast.error(err?.message || 'Erro ao salvar conta.');
                  }
                }}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 6, marginBottom: 10 }}
              >
                <input value={bancoNomeConta} onChange={(e) => setBancoNomeConta(e.target.value)} placeholder="Banco (ex.: Sicoob / BB)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                <input value={agenciaConta} onChange={(e) => setAgenciaConta(e.target.value)} placeholder="Agência" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                <input value={numContaRural} onChange={(e) => setNumContaRural(e.target.value)} placeholder="Nº Conta" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5 }} />
                <button type="submit" disabled={salvando} style={{ padding: '7px 10px', borderRadius: 8, border: 'none', background: '#1e40af', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                  + Conta
                </button>
              </form>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {contasBancarias.map((c) => (
                  <div key={c.id} style={{ padding: 8, borderRadius: 8, background: 'var(--dk-bg-faf9f5, #faf9f5)', border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                    <span><strong>{c.bancoNome}</strong> · Ag. {c.agencia || '—'} · Conta {c.numeroConta}</span>
                    <button type="button" onClick={() => excluir('conta', c.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Safras / Talhões / Lotes */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Safras, Talhões & Lotes Pecuários</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nomeSafra.trim()) return toast.error('Informe o nome da safra/lote.');
                try {
                  await postAcao({
                    acao: 'criar_safra',
                    propriedadeId: propSafraId || propriedades[0]?.id || '',
                    nome: nomeSafra,
                    culturaOuAtividade: culturaSafra,
                    talhaoOuLote: talhaoSafra,
                    areaHa: Number(areaSafra.replace(',', '.')) || 0,
                    orcamentoCusteio: Number(orcSafra.replace(',', '.')) || 0,
                  });
                  toast.success('Safra / lote cadastrado!');
                  setNomeSafra('');
                  setTalhaoSafra('');
                  setAreaSafra('');
                  setOrcSafra('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao salvar safra.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}
            >
              <input value={nomeSafra} onChange={(e) => setNomeSafra(e.target.value)} placeholder="Nome (ex.: Soja 26/27)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={culturaSafra} onChange={(e) => setCulturaSafra(e.target.value)} placeholder="Cultura / Atividade (Soja, Gado Leite)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={talhaoSafra} onChange={(e) => setTalhaoSafra(e.target.value)} placeholder="Talhão / Lote (opcional)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={areaSafra} onChange={(e) => setAreaSafra(e.target.value)} placeholder="Área (ha)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <select value={propSafraId} onChange={(e) => setPropSafraId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="">Propriedade (opcional)</option>
                {propriedades.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
              <input value={orcSafra} onChange={(e) => setOrcSafra(e.target.value)} placeholder="Orçamento Custeio R$" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Plus size={15} /> Cadastrar Safra / Lote
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(resumo?.porSafra || []).map((s) => (
                <div key={s.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {s.nome} · <span style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>{s.culturaOuAtividade}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      Custeio: {formatarMoedaAgro(s.custeio)} {s.custoPorHa > 0 ? `(${formatarMoedaAgro(s.custoPorHa)}/ha)` : ''} · Receita: {formatarMoedaAgro(s.receita)} · Saldo: <strong>{formatarMoedaAgro(s.lucro)}</strong>
                    </div>
                  </div>
                  <button type="button" onClick={() => excluir('safra', s.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {safras.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhuma safra cadastrada ainda.</div>}
            </div>
          </div>
        </div>
      )}

      {subAba === 'lcdpr' && (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <FileText size={16} /> Livro Caixa Rural & Notas Fiscais (LCDPR)
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <label
                style={{
                  padding: '6px 12px',
                  borderRadius: 8,
                  background: '#1e40af',
                  color: '#fff',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Upload size={13} /> Importar XML NF-e / NFP-e
                <input
                  type="file"
                  accept=".xml,text/xml,application/xml"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const xmlText = await file.text();
                      const resXml = await postAcao({
                        acao: 'importar_xml_nfe',
                        xmlText,
                        safraId: safraLancId || safras[0]?.id || '',
                        propriedadeId: propriedades[0]?.id || '',
                        contaBancariaId: contaLancId || contasBancarias[0]?.id || '',
                      });
                      toast.success(`NF-e ${resXml?.nfe?.numeroDoc || ''} importada do XML com sucesso!`);
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao importar XML NF-e.');
                    } finally {
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              <span style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Ano-calendário:</span>
              <input value={anoFiscal} onChange={(e) => setAnoFiscal(e.target.value)} style={{ width: 76, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            </div>
          </div>

          {/* Apuração IRPF Rural (Lei 8.023/90) + Perfil Declarante LCDPR (0000) */}
          <div style={{ marginBottom: 14, padding: 12, borderRadius: 10, background: 'var(--dk-bg-f5f4f0, #f5f4f0)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: 13 }}>Apuração IRPF Rural (Compensação Integral de Prejuízos — Lei nº 8.023/90) & Declarante (0000)</strong>
              <button
                type="button"
                disabled={salvando}
                onClick={async () => {
                  try {
                    const resArr = await postAcao({ acao: 'mover_arrendamento_carne_leao' });
                    toast.success(
                      resArr?.movidos > 0
                        ? `${resArr.movidos} receita(s) de arrendamento movida(s) para Aluguel / Carnê-Leão!`
                        : 'Nenhum arrendamento pendente dentro do LCDPR.'
                    );
                  } catch (err: any) {
                    toast.error(err?.message || 'Erro ao separar arrendamentos.');
                  }
                }}
                style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', background: 'var(--dk-bg-ffffff, #fff)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
              >
                Separar Arrendamentos → Carnê-Leão
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
              <input value={cpfDeclarante} onChange={(e) => setCpfDeclarante(e.target.value)} placeholder="CPF Declarante (Bloco 0000)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5, background: 'var(--dk-bg-ffffff, #fff)' }} />
              <input value={nomeDeclarante} onChange={(e) => setNomeDeclarante(e.target.value)} placeholder="Nome Produtor Declarante" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5, background: 'var(--dk-bg-ffffff, #fff)' }} />
              <input value={prejuizoAnterior} onChange={(e) => setPrejuizoAnterior(e.target.value)} placeholder="Prejuízo Acumulado Ant. (R$)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5, background: 'var(--dk-bg-ffffff, #fff)' }} />
              <select value={regimeFunruralPadrao} onChange={(e) => setRegimeFunruralPadrao(e.target.value as any)} style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5, background: 'var(--dk-bg-ffffff, #fff)' }}>
                <option value="pf_comercializacao_1_5">Funrural Padrão: 1,5%</option>
                <option value="folha_pagamento">Funrural Padrão: Folha (0,2%)</option>
                <option value="exportacao_imune">Exportação Direta (0%)</option>
              </select>
              <input value={emailContador} onChange={(e) => setEmailContador(e.target.value)} placeholder="E-mail do Contador (dossiê auto)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5, background: 'var(--dk-bg-ffffff, #fff)' }} />
              <input value={whatsappContador} onChange={(e) => setWhatsappContador(e.target.value)} placeholder="WhatsApp Contador (DDD+núm)" style={{ padding: 7, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 12.5, background: 'var(--dk-bg-ffffff, #fff)' }} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--dk-tx-3e3d38, #3e3d38)' }}>
                <input type="checkbox" checked={envioMensalAutomatico} onChange={(e) => setEnvioMensalAutomatico(e.target.checked)} />
                Enviar .ZIP todo mês (dias 1–5)
              </label>
              <button
                type="button"
                disabled={salvando}
                onClick={async () => {
                  try {
                    await postAcao({
                      acao: 'salvar_config_fiscal',
                      cpfDeclarante,
                      nomeDeclarante,
                      prejuizoAcumuladoAnterior: Number(String(prejuizoAnterior).replace(',', '.')) || 0,
                      regimeFunruralPadrao,
                      emailContador: emailContador.trim(),
                      whatsappContador: whatsappContador.trim(),
                      envioMensalAutomatico,
                    });
                    toast.success('Configuração fiscal & envio ao contador salvos!');
                  } catch (err: any) {
                    toast.error(err?.message || 'Erro ao salvar configuração.');
                  }
                }}
                style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
              >
                Salvar Perfil Fiscal
              </button>
            </div>
            {resumo?.lcdpr && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 12, color: 'var(--dk-tx-374151, #374151)' }}>
                <span><strong>Investimentos deduzidos no ano:</strong> {formatarMoedaAgro(resumo.lcdpr.investimentosDedutidosNoAno || 0)}</span>
                <span><strong>Prejuízo compensado:</strong> {formatarMoedaAgro(resumo.lcdpr.prejuizoCompensado || 0)}</span>
                <span><strong>Base Real após prejuízo:</strong> {formatarMoedaAgro(resumo.lcdpr.resultadoRealPosPrejuizo ?? resumo.lcdpr.resultadoReal)}</span>
                <span><strong>Prejuízo p/ próximo ano:</strong> {formatarMoedaAgro(resumo.lcdpr.prejuizoSaldoRestante || 0)}</span>
                {(resumo.lcdpr.receitasArrendamentoForaLcdpr || 0) > 0 && (
                  <span style={{ color: 'var(--dk-tx-92400e, #92400e)' }}>
                    <strong>Arrendamento (Carnê-Leão / fora LCDPR):</strong> {formatarMoedaAgro(resumo.lcdpr.receitasArrendamentoForaLcdpr || 0)}
                  </span>
                )}
              </div>
            )}
          </div>

          {resumo?.auditoriaLcdpr && (
            <div
              style={{
                marginBottom: 14,
                padding: 12,
                borderRadius: 10,
                background: 'var(--dk-bg-faf9f5, #faf9f5)',
                border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13.5, color: 'var(--dk-tx-1b1b18, #1b1b18)' }}>
                  <Scale size={15} /> Conformidade Legal Agro & LCDPR ({resumo.auditoriaLcdpr.ano})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontWeight: 700,
                      background: resumo.auditoriaLcdpr.scoreConformidade >= 85 ? 'var(--dk-bg-dcfce7, #dcfce7)' : 'var(--dk-bg-fef3c7, #fef3c7)',
                      color: resumo.auditoriaLcdpr.scoreConformidade >= 85 ? 'var(--dk-tx-166534, #166534)' : 'var(--dk-tx-92400e, #92400e)',
                    }}
                  >
                    Score: {resumo.auditoriaLcdpr.scoreConformidade}%
                  </span>
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontWeight: 700,
                      background: resumo.auditoriaLcdpr.obrigatorioLcdpr ? 'var(--dk-bg-fee2e2, #fee2e2)' : 'var(--dk-bg-e0f2fe, #e0f2fe)',
                      color: resumo.auditoriaLcdpr.obrigatorioLcdpr ? 'var(--dk-tx-991b1b, #991b1b)' : 'var(--dk-tx-075985, #075985)',
                    }}
                  >
                    {resumo.auditoriaLcdpr.pctTetoLcdpr}% do teto R$ 4,8M ({resumo.auditoriaLcdpr.obrigatorioLcdpr ? 'Obrigatório IN 1.848/18' : 'Abaixo do teto'})
                  </span>
                  <span
                    style={{
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontWeight: 600,
                      background: 'var(--dk-bg-f3f4f6, #f3f4f6)',
                      color: 'var(--dk-tx-374151, #374151)',
                    }}
                  >
                    Funrural 1,5% est.: {formatarMoedaAgro(calcularFunruralEstimado({ valorBruto: resumo.lcdpr.receitaBruta }).valorRetencao)}
                  </span>
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--dk-tx-57534e, #57534e)' }}>
                Apuração em <strong>Regime de Caixa</strong> (Lei nº 8.023/1990): apenas receitas recebidas e despesas pagas entram no LCDPR; lançamentos pendentes aguardam quitação.
              </div>
              {resumo.auditoriaLcdpr.pendencias.length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
                  {resumo.auditoriaLcdpr.pendencias.map((p, idx) => (
                    <div
                      key={`${p.lei}-${idx}`}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        background: p.gravidade === 'alta' ? 'var(--dk-bg-fef2f2, #fef2f2)' : p.gravidade === 'media' ? 'var(--dk-bg-fffbeb, #fffbeb)' : 'var(--dk-bg-eff6ff, #eff6ff)',
                        border: `1px solid ${p.gravidade === 'alta' ? '#fecaca' : p.gravidade === 'media' ? '#fde68a' : '#bfdbfe'}`,
                        fontSize: 12,
                        lineHeight: 1.45,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: 'var(--dk-tx-1b1b18, #1b1b18)' }}>
                        {p.titulo} ({p.quantidade})
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginBottom: 2 }}>{p.lei}</div>
                      <div style={{ color: 'var(--dk-tx-44403c, #44403c)' }}>{p.orientacao}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12, color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600 }}>
                  Nenhuma pendência legal encontrada nos registros do ano {resumo.auditoriaLcdpr.ano}.
                </div>
              )}
            </div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const val = Number(valorLanc.replace(',', '.'));
              if (!descLanc.trim() || val <= 0) return toast.error('Informe descrição e valor.');
              try {
                await postAcao({
                  acao: 'lancar_agro',
                  tipo: tipoLanc,
                  safraId: safraLancId || safras[0]?.id || '',
                  contaBancariaId: contaLancId || contasBancarias[0]?.id || '',
                  modalidadeVenda: modalidadeVendaLanc,
                  categoria: tipoLanc === 'receita' ? 'Venda de Produção Rural' : catLanc,
                  classificacaoLcdpr: tipoLanc === 'receita' ? 'receita_rural' : classLcdpr,
                  numeroDoc: numDocLanc,
                  cpfCnpjContraparte: docContraLanc,
                  valorTotal: val,
                  data: dataLanc,
                  descricao: descLanc,
                });
                toast.success('Lançamento rural salvo!');
                setDescLanc('');
                setValorLanc('');
                setNumDocLanc('');
                setDocContraLanc('');
              } catch (err: any) {
                toast.error(err?.message || 'Erro ao lançar.');
              }
            }}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 16 }}
          >
            <select
              value={tipoLanc}
              onChange={(e) => {
                const t = e.target.value === 'receita' ? 'receita' : 'despesa';
                setTipoLanc(t);
                setClassLcdpr(t === 'receita' ? 'receita_rural' : 'custeio_dedutivel');
              }}
              style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}
            >
              <option value="despesa">Custeio / Despesa / Invest.</option>
              <option value="receita">Receita / Venda Rural</option>
            </select>
            <select value={safraLancId} onChange={(e) => setSafraLancId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              <option value="">{safras[0] ? `Padrão: ${safras[0].nome}` : 'Safra (opcional)'}</option>
              {safras.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
            {tipoLanc === 'despesa' && (
              <select value={catLanc} onChange={(e) => setCatLanc(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                {CATEGORIAS_CUSTEIO_AGRO.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <select value={classLcdpr} onChange={(e) => setClassLcdpr(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              {CLASSIFICACOES_LCDPR.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            {contasBancarias.length > 0 && (
              <select value={contaLancId} onChange={(e) => setContaLancId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="">Conta Rural (0050): {contasBancarias[0].bancoNome}</option>
                {contasBancarias.map((c) => <option key={c.id} value={c.id}>{c.bancoNome} · {c.numeroConta}</option>)}
              </select>
            )}
            {tipoLanc === 'receita' && (
              <select value={modalidadeVendaLanc} onChange={(e) => setModalidadeVendaLanc(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="pj_subrogacao">Venda p/ Coop/Laticínio PJ (Sub-rogação)</option>
                <option value="pf_direto">Venda PF-a-PF (GPS/DARF Web)</option>
                <option value="exportacao">Exportação Direta (Imune)</option>
              </select>
            )}
            <input value={descLanc} onChange={(e) => setDescLanc(e.target.value)} placeholder="Descrição (ex.: 5t Adubo NPK)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={valorLanc} onChange={(e) => setValorLanc(e.target.value)} placeholder="Valor R$*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={numDocLanc} onChange={(e) => setNumDocLanc(e.target.value)} placeholder="Nº NF-e / NFP-e" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={docContraLanc} onChange={(e) => setDocContraLanc(e.target.value)} placeholder="CPF/CNPJ Fornecedor/Coop" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={dataLanc} onChange={(e) => setDataLanc(e.target.value)} type="date" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <button type="submit" disabled={salvando} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              + Registrar no Livro Caixa
            </button>
          </form>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: 'var(--dk-bg-f5f4f0, #f5f4f0)', textAlign: 'left' }}>
                  <th style={{ padding: 8 }}>Data</th>
                  <th style={{ padding: 8 }}>Tipo / Categoria</th>
                  <th style={{ padding: 8 }}>Descrição</th>
                  <th style={{ padding: 8 }}>Doc / LCDPR</th>
                  <th style={{ padding: 8 }}>Valor</th>
                  <th style={{ padding: 8 }}></th>
                </tr>
              </thead>
              <tbody>
                {lancamentos.map((l) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)' }}>
                    <td style={{ padding: 8 }}>{l.data.split('-').reverse().join('/')}</td>
                    <td style={{ padding: 8 }}>
                      <span style={{ fontWeight: 700, color: l.tipo === 'receita' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                        {l.tipo === 'receita' ? 'Receita' : 'Despesa'}
                      </span>{' '}
                      · {l.categoria}
                    </td>
                    <td style={{ padding: 8 }}>{l.descricao}</td>
                    <td style={{ padding: 8, fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                      {l.numeroDoc ? `NF ${l.numeroDoc} · ` : ''}
                      {l.dedutivelLcdpr ? '✅ Dedutível/Trib. LCDPR' : 'Não dedutível'}
                      {l.temComprovante ? ' 📎' : ''}
                    </td>
                    <td style={{ padding: 8, fontWeight: 700, color: l.tipo === 'receita' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>
                      {formatarMoedaAgro(l.valorTotal)}
                    </td>
                    <td style={{ padding: 8 }}>
                      <button type="button" onClick={() => excluir('lancamento', l.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {lancamentos.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: 14, textAlign: 'center', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum lançamento rural registrado ainda.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subAba === 'estoque_barter' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
          {/* Estoque */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Package size={16} /> Estoque de Insumos & Grãos
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!nomeItemEst.trim()) return toast.error('Informe o item.');
                try {
                  await postAcao({
                    acao: 'movimentar_estoque',
                    operacao: 'entrada',
                    nomeItem: nomeItemEst,
                    grupo: grupoEst,
                    quantidade: Number(qtdEst.replace(',', '.')) || 0,
                    unidade: unEst || 'sc',
                  });
                  toast.success('Entrada no estoque registrada!');
                  setNomeItemEst('');
                  setQtdEst('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro no estoque.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}
            >
              <input value={nomeItemEst} onChange={(e) => setNomeItemEst(e.target.value)} placeholder="Item (ex.: Soja Armazém / Adubo)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <select value={grupoEst} onChange={(e) => setGrupoEst(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="insumo">Insumo</option>
                <option value="grao">Grão Colhido / Silo</option>
                <option value="pecuaria">Pecuária / Ração</option>
              </select>
              <input value={qtdEst} onChange={(e) => setQtdEst(e.target.value)} placeholder="Quantidade*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={unEst} onChange={(e) => setUnEst(e.target.value)} placeholder="Unidade (sc, L, kg)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                + Dar Entrada no Estoque
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {estoques.map((est) => (
                <div key={est.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{est.nomeItem}</div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      Saldo: <strong>{est.quantidadeAtual.toLocaleString('pt-BR')} {est.unidade}</strong> · Grupo: {est.grupo}
                    </div>
                  </div>
                  <button type="button" onClick={() => excluir('estoque', est.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {estoques.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum item no estoque.</div>}
            </div>
          </div>

          {/* Barter */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Handshake size={16} /> Contratos de Barter (Troca por Grãos)
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!contraBarter.trim() || !prodBarter.trim()) return toast.error('Preencha contraparte e insumo.');
                try {
                  await postAcao({
                    acao: 'criar_barter',
                    safraId: safras[0]?.id || '',
                    contraparte: contraBarter,
                    produtoRecebido: prodBarter,
                    commodityEntrega: commBarter,
                    sacasComprometidas: Number(sacasBarter.replace(',', '.')) || 0,
                  });
                  toast.success('Contrato de barter registrado!');
                  setContraBarter('');
                  setProdBarter('');
                  setSacasBarter('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro no barter.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}
            >
              <input value={contraBarter} onChange={(e) => setContraBarter(e.target.value)} placeholder="Cooperativa / Empresa*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={prodBarter} onChange={(e) => setProdBarter(e.target.value)} placeholder="Insumo recebido (Adubo/Def.)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={commBarter} onChange={(e) => setCommBarter(e.target.value)} placeholder="Commodity (Soja, Milho)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={sacasBarter} onChange={(e) => setSacasBarter(e.target.value)} placeholder="Sacas comprometidas*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                + Registrar Troca / Barter
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {barterList.map((b) => {
                const pct = b.sacasComprometidas > 0 ? Math.min(100, Math.round((b.sacasEntregues / b.sacasComprometidas) * 100)) : 0;
                return (
                  <div key={b.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700 }}>
                      <span>{b.contraparte} · {b.commodityEntrega}</span>
                      <button type="button" onClick={() => excluir('barter', b.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)', margin: '3px 0 6px' }}>
                      {b.produtoRecebido} · Entregue: {b.sacasEntregues} / {b.sacasComprometidas} sc ({pct}%)
                    </div>
                    <div style={{ height: 6, borderRadius: 4, background: 'var(--dk-bg-ebe8e0, #ebe8e0)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: '#15803d' }} />
                    </div>
                  </div>
                );
              })}
              {barterList.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum contrato de barter ativo.</div>}
            </div>
          </div>

          {/* Crédito Rural & Plano Safra (PRONAF / PRONAMP) */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16, gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Landmark size={16} /> Crédito Rural, Custeio Bancário & Plano Safra (PRONAF / PRONAMP)
              </h3>
              {resumoCredito && (
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-374151, #374151)', fontWeight: 700 }}>
                  Saldo Devedor Est.: {formatarMoedaAgro(resumoCredito.saldoDevedorEstimado || 0)} · Juros Anual Est.: {formatarMoedaAgro(resumoCredito.jurosAnualEstimado || 0)}
                </div>
              )}
            </div>
            <div style={{ fontSize: 12, color: 'var(--dk-tx-57534e, #57534e)', marginBottom: 10 }}>
              ⚖️ <strong>Lei nº 8.023/1990:</strong> o dinheiro captado no financiamento não é receita nem despesa no LCDPR; lançam-se as NFs dos insumos/máquinas comprados e os juros pagos na quitação.
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const val = Number(credValor.replace(',', '.'));
                if (!credBanco.trim() || val <= 0) return toast.error('Informe banco e valor contratado.');
                try {
                  await postAcao({
                    acao: 'criar_credito_rural',
                    banco: credBanco,
                    linhaCredito: credLinha,
                    finalidade: credFinalidade,
                    valorPrincipal: val,
                    taxaJurosAa: Number(credJuros.replace(',', '.')) || 0,
                    dataVencimento: credVenc,
                    safraId: safras[0]?.id || '',
                  });
                  toast.success('Cédula de crédito rural registrada!');
                  setCredBanco('');
                  setCredValor('');
                  setCredVenc('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao registrar crédito rural.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8, marginBottom: 12 }}
            >
              <input value={credBanco} onChange={(e) => setCredBanco(e.target.value)} placeholder="Banco / Coop (ex.: Sicoob, BB)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={credLinha} onChange={(e) => setCredLinha(e.target.value)} placeholder="Linha (ex.: PRONAF Custeio)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <select value={credFinalidade} onChange={(e) => setCredFinalidade(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
                <option value="custeio">Custeio</option>
                <option value="investimento">Investimento / Máquina</option>
                <option value="comercializacao">Comercialização</option>
              </select>
              <input value={credValor} onChange={(e) => setCredValor(e.target.value)} placeholder="Valor Principal R$*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={credJuros} onChange={(e) => setCredJuros(e.target.value)} placeholder="Juros % a.a." style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={credVenc} onChange={(e) => setCredVenc(e.target.value)} type="date" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ padding: '8px 12px', borderRadius: 8, border: 'none', background: '#1e40af', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                + Registrar Cédula Rural
              </button>
            </form>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
              {creditosRurais.map((cr) => (
                <div key={cr.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', background: cr.status === 'quitado' ? 'var(--dk-bg-f0fdf4, #f0fdf4)' : 'var(--dk-bg-faf9f5, #faf9f5)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontSize: 12.5 }}>
                    <div style={{ fontWeight: 700 }}>{cr.linhaCredito} · {cr.banco}</div>
                    <div style={{ color: 'var(--dk-tx-57534e, #57534e)', fontSize: 11.5 }}>
                      {formatarMoedaAgro(cr.valorPrincipal)} · {cr.taxaJurosAa}% a.a. ({cr.finalidade}){cr.dataVencimento ? ` · Venc. ${cr.dataVencimento.split('-').reverse().join('/')}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch('/api/financas-pessoais/agro', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            tipo: 'alternar_status_credito',
                            id: cr.id,
                            status: cr.status === 'quitado' ? 'ativo' : 'quitado',
                          }),
                        });
                        await carregar();
                      }}
                      style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', background: 'var(--dk-bg-ffffff, #fff)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                    >
                      {cr.status === 'quitado' ? 'Quitado' : 'Quitar'}
                    </button>
                    <button type="button" onClick={() => excluir('credito', cr.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {creditosRurais.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhuma cédula de crédito rural lançada ainda.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {subAba === 'simulador_whats' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calculator size={16} /> Simulador de Margem por Hectare
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
              <label style={{ fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                Hectares (ha)
                <input value={simHa} onChange={(e) => setSimHa(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                Produtividade (sc/ha)
                <input value={simProd} onChange={(e) => setSimProd(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                Preço da Saca (R$)
                <input value={simPreco} onChange={(e) => setSimPreco(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                Custo por ha (R$)
                <input value={simCustoHa} onChange={(e) => setSimCustoHa(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', marginTop: 4 }} />
              </label>
            </div>
            <div style={{ padding: 12, borderRadius: 10, background: 'var(--dk-bg-f5f4f0, #f5f4f0)', fontSize: 13, lineHeight: 1.7 }}>
              <div><strong>Produção Total:</strong> {simResultado.producaoTotalSacas.toLocaleString('pt-BR')} sacas</div>
              <div><strong>Receita Bruta:</strong> {formatarMoedaAgro(simResultado.receitaBruta)}</div>
              <div><strong>Custo Total:</strong> {formatarMoedaAgro(simResultado.custoTotal)}</div>
              <div><strong>Resultado Líquido:</strong> <strong style={{ color: simResultado.resultadoLiquido >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)' }}>{formatarMoedaAgro(simResultado.resultadoLiquido)}</strong> ({simResultado.margemPct}%)</div>
              <div><strong>Ponto de equilíbrio:</strong> {simResultado.pontoEquilibrioSacasHa} sc/ha</div>
            </div>
          </div>

          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <WhatsAppIcon size={16} /> Comandos Agro & LCDPR pelo WhatsApp
            </h3>
            <ul style={{ fontSize: 13, color: 'var(--dk-tx-1b1b18, #1b1b18)', lineHeight: 1.85, paddingLeft: 18 }}>
              <li><strong>Plantio & Diário de Campo:</strong> <code>Comecei o plantio da soja</code>, <code>Apliquei fungicida em 30 ha</code>, <code>Terminei o plantio 100%</code> ou mande uma foto da lavoura com legenda!</li>
              <li><strong>Produção de Leite & Qualidade:</strong> <code>Ordenha hoje 680 litros com 28 vacas</code>, <code>Entreguei 850 litros de leite a 2,65 na Latco</code>, <code>Qualidade do leite CCS 180 mil CBT 25 mil</code> ou <code>Resumo do leite</code></li>
              <li><strong>Andamento do Plantio / Rebanho:</strong> <code>Como está o plantio?</code> ou <code>Vacinei as vacas contra aftosa 100%</code></li>
              <li><strong>Custeio / Nota Fiscal:</strong> <code>Gastei 18.500 de adubo na safra soja NF 4521</code></li>
              <li><strong>Venda de Produção / Gado:</strong> <code>Vendi 600 sacas de soja a 128 reais na Coasul</code></li>
              <li><strong>Guardar Nota do Produtor (PDF/Foto):</strong> mande a foto da nota com legenda <code>NF 8841 semente soja 9.400</code></li>
              <li><strong>Cotação ao vivo + Margem:</strong> <code>Cotação da soja hoje</code> ou <code>Simula 50 ha 65 sc a R$ 130 com custo 4500/ha</code></li>
              <li><strong>Estoque & Colheita:</strong> <code>Colhi 1200 sacas de soja no armazém</code> ou <code>Como tá meu estoque agro?</code></li>
              <li><strong>Barter / Troca:</strong> <code>Contrato barter 500 sacas de soja por adubo na cooperativa</code></li>
              <li><strong>Prévia & Arquivo LCDPR:</strong> <code>Como está meu LCDPR esse ano?</code> ou exporte <code>.TXT</code> PVA e Dossiê <code>.ZIP</code> do contador</li>
              <li><strong>NF-e / XML & Extrato Laticínio:</strong> mande o arquivo <code>.xml</code> (com ou sem legenda) ou foto com legenda <code>Extrato do laticínio</code></li>
              <li><strong>Carência de Leite & GTA:</strong> <code>Vaca Mimosa em antibiótico 5 dias de carência</code> ou <code>Emiti GTA 44521 venda de 20 bois</code></li>
              <li><strong>Fazendas, Safras, Conta & Declarante:</strong> <code>Cadastrar fazenda São José em Francisco Beltrão PR 45 ha IE 123456 CIB 987654</code>, <code>Cadastrar safra Soja 2026/27 50 ha orçamento 180.000</code>, <code>Cadastrar conta rural Sicredi agência 0710 conta 12345-6</code>, <code>Configurar declarante LCDPR João da Silva CPF 123.456.789-00</code></li>
              <li><strong>Exportar Arquivos direto no WhatsApp:</strong> <code>Baixar dossiê contador agro</code>, <code>Exportar LCDPR txt</code>, <code>Exportar CSV LCDPR</code>, <code>Exportar inventário rebanho</code></li>
              <li><strong>Rebanho, Manejo, Edição & Baixa:</strong> <code>Cadastrei vaca Mimosa brinco 104 holandesa 580 kg SISBOV BR123456</code>, <code>Pesei brinco 104 deu 610 kg</code>, <code>Prenhez confirmada vaca Mimosa hoje</code>, <code>Secar vaca Mimosa</code>, <code>Mover brinco 104 para piquete 3</code>, <code>Baixa vaca 104 vendida por 4200 GTA 99812</code></li>
              <li><strong>Barter, Crédito, Carência & Exclusão:</strong> <code>Entreguei 150 sacas do barter Coamo</code>, <code>Quitar pronaf Banco do Brasil</code>, <code>Liberar vaca Mimosa da carência</code>, <code>Informar CPF 12345678900 NF 4580 no último lançamento agro</code>, <code>Excluir último lançamento agro</code> ou <code>Quais comandos do agro?</code></li>
              <li><strong>⚖️ Dúvidas na Lei do Agro:</strong> <code>Qual o limite do LCDPR?</code>, <code>Como funciona o Funrural?</code>, <code>Arrendamento entra no LCDPR?</code></li>
            </ul>
          </div>

          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16, gridColumn: '1 / -1' }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Scale size={16} /> Base Legal do Agro (Regras Aplicadas pelo Léo & LCDPR)
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
              {REGRAS_LEI_AGRO.map((regra) => (
                <div key={regra.tema} style={{ padding: 10, borderRadius: 10, background: 'var(--dk-bg-faf9f5, #faf9f5)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', fontSize: 12.5, lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 700, color: 'var(--dk-tx-1b1b18, #1b1b18)' }}>{regra.tema}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600, marginBottom: 4 }}>{regra.lei}</div>
                  <div style={{ color: 'var(--dk-tx-4a4945, #4a4945)' }}>{regra.resumo}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subAba === 'orcamentos' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 14, padding: 18 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <FileText size={17} color="#15803d" /> Novo Orçamento de Produtos / Insumos Agro
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Monte orçamentos de sementes, fertilizantes, defensivos, ração ou peças e compartilhe via link ou WhatsApp com cliente, cônjuge ou sócio.
            </p>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const validos = orcItens
                  .filter((it) => it.produto.trim())
                  .map((it) => ({
                    ...it,
                    subtotal: Math.round((Number(it.quantidade) || 0) * (Number(it.valorUnitario) || 0) * 100) / 100,
                  }));
                if (!orcTitulo.trim() || validos.length === 0) {
                  toast.error('Informe o título e ao menos 1 produto.');
                  return;
                }
                try {
                  await postAcao({
                    acao: 'criar_orcamento_agro',
                    titulo: orcTitulo,
                    propriedadeId: orcPropId,
                    safraId: orcSafraId,
                    destinatarioNome: orcDestNome,
                    destinatarioTelefone: orcDestTel,
                    alvoTipo: orcAlvoTipo,
                    validade: orcValidade,
                    observacoes: orcObs,
                    itens: validos,
                  });
                  toast.success('Orçamento de produtos Agro salvo!');
                  setOrcTitulo('');
                  setOrcDestNome('');
                  setOrcDestTel('');
                  setOrcValidade('');
                  setOrcObs('');
                  setOrcItens([
                    { produto: '', categoria: 'Insumos', quantidade: 1, unidade: 'sc', valorUnitario: 0, subtotal: 0, fornecedor: '' },
                  ]);
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao salvar orçamento.');
                }
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 8 }}>
                <input className="form-control" required placeholder="Título (ex.: Insumos Soja 26/27)*" value={orcTitulo} onChange={(e) => setOrcTitulo(e.target.value)} />
                <select className="form-control" value={orcPropId} onChange={(e) => setOrcPropId(e.target.value)}>
                  <option value="">Propriedade (opcional)</option>
                  {propriedades.map((p) => (
                    <option key={p.id} value={p.id}>{p.nome}</option>
                  ))}
                </select>
                <select className="form-control" value={orcSafraId} onChange={(e) => setOrcSafraId(e.target.value)}>
                  <option value="">Safra / Lote (opcional)</option>
                  {safras.map((s) => (
                    <option key={s.id} value={s.id}>{s.nome}</option>
                  ))}
                </select>
                <select className="form-control" value={orcAlvoTipo} onChange={(e) => setOrcAlvoTipo(e.target.value as any)}>
                  <option value="cliente">Para Cliente</option>
                  <option value="conjuge">Para Cônjuge</option>
                  <option value="equipe">Para Equipe / Sócio</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 8 }}>
                <input className="form-control" placeholder="Nome destinatário" value={orcDestNome} onChange={(e) => setOrcDestNome(e.target.value)} />
                <input className="form-control" placeholder="WhatsApp destinatário c/ DDD" value={orcDestTel} onChange={(e) => setOrcDestTel(e.target.value)} />
                <input type="date" className="form-control" title="Validade" value={orcValidade} onChange={(e) => setOrcValidade(e.target.value)} />
                <input className="form-control" placeholder="Observações (frete, prazo)" value={orcObs} onChange={(e) => setOrcObs(e.target.value)} />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--dk-tx-4a4945, #4a4945)' }}>Produtos / Insumos:</div>
                {orcItens.map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 110px), 1fr))',
                      gap: 6,
                      padding: 8,
                      borderRadius: 10,
                      background: 'var(--dk-bg-f6f5f2, #f6f5f2)',
                      border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                    }}
                  >
                    <input
                      className="form-control"
                      placeholder="Produto*"
                      value={it.produto}
                      onChange={(e) =>
                        setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, produto: e.target.value } : x)))
                      }
                    />
                    <input
                      className="form-control"
                      type="number"
                      step="0.01"
                      placeholder="Qtd"
                      value={it.quantidade || ''}
                      onChange={(e) =>
                        setOrcItens((prev) =>
                          prev.map((x, i) => {
                            const q = Number(e.target.value) || 0;
                            return i === idx ? { ...x, quantidade: q, subtotal: Math.round(q * x.valorUnitario * 100) / 100 } : x;
                          })
                        )
                      }
                    />
                    <input
                      className="form-control"
                      placeholder="Un (sc, L, kg)"
                      value={it.unidade}
                      onChange={(e) =>
                        setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, unidade: e.target.value } : x)))
                      }
                    />
                    <input
                      className="form-control"
                      type="number"
                      step="0.01"
                      placeholder="Valor unit. R$"
                      value={it.valorUnitario || ''}
                      onChange={(e) =>
                        setOrcItens((prev) =>
                          prev.map((x, i) => {
                            const vu = Number(e.target.value) || 0;
                            return i === idx ? { ...x, valorUnitario: vu, subtotal: Math.round(x.quantidade * vu * 100) / 100 } : x;
                          })
                        )
                      }
                    />
                    <input
                      className="form-control"
                      placeholder="Fornecedor"
                      value={it.fornecedor}
                      onChange={(e) =>
                        setOrcItens((prev) => prev.map((x, i) => (i === idx ? { ...x, fornecedor: e.target.value } : x)))
                      }
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 12.5, fontWeight: 800 }}>
                      <span>{formatarMoedaAgro(Math.round((Number(it.quantidade) || 0) * (Number(it.valorUnitario) || 0) * 100) / 100)}</span>
                      {orcItens.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setOrcItens((prev) => prev.filter((_, i) => i !== idx))}
                          style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: 12.5, fontWeight: 700 }}
                    onClick={() =>
                      setOrcItens((prev) => [
                        ...prev,
                        { produto: '', categoria: 'Insumos', quantidade: 1, unidade: 'sc', valorUnitario: 0, subtotal: 0, fornecedor: '' },
                      ])
                    }
                  >
                    + Adicionar Produto
                  </button>
                  <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)' }}>
                    Total Estimado:{' '}
                    {formatarMoedaAgro(
                      calcularTotalOrcamentoAgro(
                        orcItens.map((it) => ({
                          ...it,
                          subtotal: Math.round((Number(it.quantidade) || 0) * (Number(it.valorUnitario) || 0) * 100) / 100,
                        }))
                      )
                    )}
                  </div>
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  disabled={salvando}
                  className="btn"
                  style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, padding: '9px 18px' }}
                >
                  {salvando ? 'Salvando...' : 'Salvar Orçamento de Produtos Agro'}
                </button>
              </div>
            </form>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {orcamentosAgro.length === 0 ? (
              <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 14, padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                Nenhum orçamento de produtos Agro criado ainda.
              </div>
            ) : (
              orcamentosAgro.map((orc) => (
                <div key={orc.id} style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 14, padding: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 15.5, color: 'var(--dk-tx-141413, #141413)' }}>🧾 {orc.titulo}</strong>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: 99,
                            fontSize: 11.5,
                            fontWeight: 800,
                            background: orc.status === 'aprovado' ? 'var(--dk-bg-dcfce7, #dcfce7)' : orc.status === 'revisao' ? 'var(--dk-bg-fef3c7, #fef3c7)' : 'var(--dk-bg-f3f2ee, #f3f2ee)',
                            color: orc.status === 'aprovado' ? 'var(--dk-tx-166534, #166534)' : orc.status === 'revisao' ? 'var(--dk-tx-92400e, #92400e)' : 'var(--dk-tx-4a4945, #4a4945)',
                          }}
                        >
                          {orc.status === 'aprovado' ? 'Aprovado' : orc.status === 'revisao' ? 'Revisão solicitada' : 'Rascunho / Enviado'}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 3 }}>
                        {orc.destinatarioNome ? `Destinatário: ${orc.destinatarioNome} · ` : ''}
                        Total: <strong style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>{formatarMoedaAgro(orc.valorTotal)}</strong>
                        {orc.validade ? ` · Validade: ${orc.validade}` : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ fontSize: 12, fontWeight: 700, borderColor: '#600000', color: 'var(--dk-tx-600000, #600000)', background: 'var(--dk-bg-ffffff, #fff)', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        onClick={() =>
                          setModalShareAgro({
                            recursoId: orc.id,
                            titulo: orc.titulo,
                            valorTotal: orc.valorTotal,
                            alvoPadrao: orc.alvoTipo,
                            destNome: orc.destinatarioNome,
                            destTel: orc.destinatarioTelefone,
                          })
                        }
                      >
                        <Share2 size={13} /> Compartilhar (Cliente / Cônjuge / WhatsApp)
                      </button>
                      <button
                        type="button"
                        onClick={() => excluir('orcamento_agro', orc.id)}
                        style={{ background: 'transparent', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 8, padding: '5px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {orc.itens.map((it, i) => (
                      <div key={i} style={{ fontSize: 12.5, color: 'var(--dk-tx-3e3d38, #3e3d38)', display: 'flex', justifyContent: 'space-between', padding: '4px 8px', background: 'var(--dk-bg-f6f5f2, #f6f5f2)', borderRadius: 6 }}>
                        <span>
                          <strong>{it.produto}</strong> · {it.quantidade} {it.unidade} × {formatarMoedaAgro(it.valorUnitario)}
                          {it.fornecedor ? ` (${it.fornecedor})` : ''}
                        </span>
                        <strong>{formatarMoedaAgro(it.subtotal)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {fotoModal && (
        <div
          onClick={() => setFotoModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--dk-bg-ffffff, #fff)',
              borderRadius: 12,
              padding: 16,
              maxWidth: 640,
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 14 }}>{fotoModal.nome}</strong>
              <button
                type="button"
                onClick={() => setFotoModal(null)}
                style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', background: 'var(--dk-bg-ffffff, #fff)', cursor: 'pointer', fontWeight: 700 }}
              >
                Fechar
              </button>
            </div>
            <img src={fotoModal.url} alt={fotoModal.nome} style={{ maxHeight: '70vh', width: '100%', objectFit: 'contain', borderRadius: 8 }} />
          </div>
        </div>
      )}

      <CompartilharResourceModal
        aberto={Boolean(modalShareAgro)}
        onFechar={() => setModalShareAgro(null)}
        tipo="orcamento_agro"
        recursoId={modalShareAgro?.recursoId || ''}
        tituloInicial={modalShareAgro?.titulo || 'Orçamento de Produtos Agro'}
        valorTotal={modalShareAgro?.valorTotal}
        alvoPadrao={modalShareAgro?.alvoPadrao || 'cliente'}
        destinatarioNomeInicial={modalShareAgro?.destNome || ''}
        destinatarioTelefoneInicial={modalShareAgro?.destTel || ''}
        onAtualizado={carregar}
      />
    </div>
  );
}
