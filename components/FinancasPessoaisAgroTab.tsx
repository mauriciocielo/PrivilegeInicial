'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  BookOpenCheck,
  Calculator,
  Download,
  FileText,
  Handshake,
  MessageSquare,
  Package,
  Plus,
  Sprout,
  Tractor,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  CATEGORIAS_CUSTEIO_AGRO,
  CLASSIFICACOES_LCDPR,
  formatarMoedaAgro,
  simularMargemSafra,
  type BarterAgroItem,
  type EstoqueAgroItem,
  type LancamentoAgroItem,
  type PropriedadeAgroItem,
  type SafraAgroItem,
} from '../lib/financas-pessoais-agro-utils';

type SubAbaAgro = 'safras' | 'lcdpr' | 'estoque_barter' | 'simulador_whats';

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
    resultadoReal: number;
    basePresumida20Pct: number;
    baseTributavelMenor: number;
    regimeMaisVantajoso: string;
    notasAnexadas: number;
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
    }
  >;
  valorTotalEstoque: number;
  itensEstoqueBaixo: EstoqueAgroItem[];
  sacasPendentesBarter: number;
  contratosBarterAbertos: number;
}

export default function FinancasPessoaisAgroTab() {
  const [subAba, setSubAba] = useState<SubAbaAgro>('safras');
  const [anoFiscal, setAnoFiscal] = useState(() => String(new Date().getFullYear()));
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const [propriedades, setPropriedades] = useState<PropriedadeAgroItem[]>([]);
  const [safras, setSafras] = useState<SafraAgroItem[]>([]);
  const [lancamentos, setLancamentos] = useState<Array<LancamentoAgroItem & { temComprovante?: boolean }>>([]);
  const [estoques, setEstoques] = useState<EstoqueAgroItem[]>([]);
  const [barterList, setBarterList] = useState<BarterAgroItem[]>([]);
  const [resumo, setResumo] = useState<ResumoAgroPayload | null>(null);

  // Form Propriedade
  const [nomeProp, setNomeProp] = useState('');
  const [munProp, setMunProp] = useState('');
  const [areaProp, setAreaProp] = useState('');
  const [ieProp, setIeProp] = useState('');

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
        setResumo(j.resumo || null);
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
        <div style={{ padding: 14, borderRadius: 12, background: '#fff', border: '1px solid #e6e4de' }}>
          <div style={{ fontSize: 12, color: '#6e6c66', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Tractor size={14} /> Propriedades / Safras
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: '#1b1b18', marginTop: 4 }}>
            {resumo?.totalPropriedades || 0} <span style={{ fontSize: 13, fontWeight: 500, color: '#6e6c66' }}>({resumo?.areaTotalHa || 0} ha · {resumo?.safrasAtivas || 0} safra)</span>
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: '#fff', border: '1px solid #e6e4de' }}>
          <div style={{ fontSize: 12, color: '#15803d', display: 'flex', alignItems: 'center', gap: 6 }}>
            <TrendingUp size={14} /> Receita Rural
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: '#15803d', marginTop: 4 }}>
            {formatarMoedaAgro(resumo?.receitasTotais || 0)}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: '#fff', border: '1px solid #e6e4de' }}>
          <div style={{ fontSize: 12, color: '#b91c1c', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sprout size={14} /> Custeio & Investimentos
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: '#b91c1c', marginTop: 4 }}>
            {formatarMoedaAgro(resumo?.despesasTotais || 0)}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: '#fff', border: '1px solid #e6e4de' }}>
          <div style={{ fontSize: 12, color: '#1e40af', display: 'flex', alignItems: 'center', gap: 6 }}>
            <BookOpenCheck size={14} /> LCDPR {anoFiscal} (Base Real vs 20%)
          </div>
          <div style={{ fontSize: 19, fontWeight: 800, color: '#1e40af', marginTop: 4 }}>
            {formatarMoedaAgro(resumo?.lcdpr.resultadoReal || 0)}
          </div>
          <div style={{ fontSize: 11.5, color: '#6e6c66' }}>
            Presumido 20%: {formatarMoedaAgro(resumo?.lcdpr.basePresumida20Pct || 0)}
          </div>
        </div>
      </div>

      {/* Sub-abas */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([
            { id: 'safras', label: `🌱 Propriedades & Safras (${safras.length})` },
            { id: 'lcdpr', label: `📘 Livro Caixa & LCDPR (${lancamentos.length})` },
            { id: 'estoque_barter', label: `📦 Estoque (${estoques.length}) & 🤝 Barter (${barterList.length})` },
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
                background: subAba === t.id ? '#15803d' : '#efede8',
                color: subAba === t.id ? '#fff' : '#3e3d38',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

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

      {carregando && <div style={{ fontSize: 13, color: '#6e6c66' }}>Carregando dados Agro...</div>}

      {subAba === 'safras' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          {/* Propriedades */}
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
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
                  });
                  toast.success('Propriedade cadastrada!');
                  setNomeProp('');
                  setMunProp('');
                  setAreaProp('');
                  setIeProp('');
                } catch (err: any) {
                  toast.error(err?.message || 'Erro ao salvar propriedade.');
                }
              }}
              style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}
            >
              <input value={nomeProp} onChange={(e) => setNomeProp(e.target.value)} placeholder="Nome (ex.: Fazenda São José)*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={munProp} onChange={(e) => setMunProp(e.target.value)} placeholder="Município (ex.: Beltrão)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={areaProp} onChange={(e) => setAreaProp(e.target.value)} placeholder="Área total (ha)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={ieProp} onChange={(e) => setIeProp(e.target.value)} placeholder="Inscrição Estadual / CAD-PRO" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Plus size={15} /> Cadastrar Propriedade
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {propriedades.map((p) => (
                <div key={p.id} style={{ padding: 10, borderRadius: 8, border: '1px solid #ebe8e0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{p.nome}</div>
                    <div style={{ fontSize: 12, color: '#6e6c66' }}>
                      {p.municipio || '—'} · {p.areaTotalHa} ha {p.inscricaoEstadual ? `· IE: ${p.inscricaoEstadual}` : ''}
                    </div>
                  </div>
                  <button type="button" onClick={() => excluir('propriedade', p.id)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {propriedades.length === 0 && <div style={{ fontSize: 12.5, color: '#6e6c66' }}>Nenhuma propriedade cadastrada.</div>}
            </div>
          </div>

          {/* Safras / Talhões / Lotes */}
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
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
              <input value={nomeSafra} onChange={(e) => setNomeSafra(e.target.value)} placeholder="Nome (ex.: Soja 26/27)*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={culturaSafra} onChange={(e) => setCulturaSafra(e.target.value)} placeholder="Cultura / Atividade (Soja, Gado Leite)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={talhaoSafra} onChange={(e) => setTalhaoSafra(e.target.value)} placeholder="Talhão / Lote (opcional)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={areaSafra} onChange={(e) => setAreaSafra(e.target.value)} placeholder="Área (ha)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <select value={propSafraId} onChange={(e) => setPropSafraId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }}>
                <option value="">Propriedade (opcional)</option>
                {propriedades.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
              <input value={orcSafra} onChange={(e) => setOrcSafra(e.target.value)} placeholder="Orçamento Custeio R$" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Plus size={15} /> Cadastrar Safra / Lote
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(resumo?.porSafra || []).map((s) => (
                <div key={s.id} style={{ padding: 10, borderRadius: 8, border: '1px solid #ebe8e0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {s.nome} · <span style={{ color: '#15803d' }}>{s.culturaOuAtividade}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#6e6c66' }}>
                      Custeio: {formatarMoedaAgro(s.custeio)} {s.custoPorHa > 0 ? `(${formatarMoedaAgro(s.custoPorHa)}/ha)` : ''} · Receita: {formatarMoedaAgro(s.receita)} · Saldo: <strong>{formatarMoedaAgro(s.lucro)}</strong>
                    </div>
                  </div>
                  <button type="button" onClick={() => excluir('safra', s.id)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {safras.length === 0 && <div style={{ fontSize: 12.5, color: '#6e6c66' }}>Nenhuma safra cadastrada ainda.</div>}
            </div>
          </div>
        </div>
      )}

      {subAba === 'lcdpr' && (
        <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <FileText size={16} /> Livro Caixa Rural & Notas Fiscais (LCDPR)
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12.5, color: '#6e6c66' }}>Ano-calendário:</span>
              <input value={anoFiscal} onChange={(e) => setAnoFiscal(e.target.value)} style={{ width: 76, padding: '6px 8px', borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
            </div>
          </div>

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
              style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }}
            >
              <option value="despesa">Custeio / Despesa / Invest.</option>
              <option value="receita">Receita / Venda Rural</option>
            </select>
            <select value={safraLancId} onChange={(e) => setSafraLancId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }}>
              <option value="">{safras[0] ? `Padrão: ${safras[0].nome}` : 'Safra (opcional)'}</option>
              {safras.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
            {tipoLanc === 'despesa' && (
              <select value={catLanc} onChange={(e) => setCatLanc(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }}>
                {CATEGORIAS_CUSTEIO_AGRO.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <select value={classLcdpr} onChange={(e) => setClassLcdpr(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }}>
              {CLASSIFICACOES_LCDPR.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
            <input value={descLanc} onChange={(e) => setDescLanc(e.target.value)} placeholder="Descrição (ex.: 5t Adubo NPK)*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
            <input value={valorLanc} onChange={(e) => setValorLanc(e.target.value)} placeholder="Valor R$*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
            <input value={numDocLanc} onChange={(e) => setNumDocLanc(e.target.value)} placeholder="Nº NF-e / NFP-e" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
            <input value={docContraLanc} onChange={(e) => setDocContraLanc(e.target.value)} placeholder="CPF/CNPJ Fornecedor/Coop" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
            <input value={dataLanc} onChange={(e) => setDataLanc(e.target.value)} type="date" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
            <button type="submit" disabled={salvando} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              + Registrar no Livro Caixa
            </button>
          </form>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f5f4f0', textAlign: 'left' }}>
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
                  <tr key={l.id} style={{ borderBottom: '1px solid #ebe8e0' }}>
                    <td style={{ padding: 8 }}>{l.data.split('-').reverse().join('/')}</td>
                    <td style={{ padding: 8 }}>
                      <span style={{ fontWeight: 700, color: l.tipo === 'receita' ? '#15803d' : '#b91c1c' }}>
                        {l.tipo === 'receita' ? 'Receita' : 'Despesa'}
                      </span>{' '}
                      · {l.categoria}
                    </td>
                    <td style={{ padding: 8 }}>{l.descricao}</td>
                    <td style={{ padding: 8, fontSize: 12, color: '#4a4945' }}>
                      {l.numeroDoc ? `NF ${l.numeroDoc} · ` : ''}
                      {l.dedutivelLcdpr ? '✅ Dedutível/Trib. LCDPR' : 'Não dedutível'}
                      {l.temComprovante ? ' 📎' : ''}
                    </td>
                    <td style={{ padding: 8, fontWeight: 700, color: l.tipo === 'receita' ? '#15803d' : '#b91c1c' }}>
                      {formatarMoedaAgro(l.valorTotal)}
                    </td>
                    <td style={{ padding: 8 }}>
                      <button type="button" onClick={() => excluir('lancamento', l.id)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
                {lancamentos.length === 0 && (
                  <tr><td colSpan={6} style={{ padding: 14, textAlign: 'center', color: '#6e6c66' }}>Nenhum lançamento rural registrado ainda.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subAba === 'estoque_barter' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          {/* Estoque */}
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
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
              <input value={nomeItemEst} onChange={(e) => setNomeItemEst(e.target.value)} placeholder="Item (ex.: Soja Armazém / Adubo)*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <select value={grupoEst} onChange={(e) => setGrupoEst(e.target.value as any)} style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }}>
                <option value="insumo">Insumo</option>
                <option value="grao">Grão Colhido / Silo</option>
                <option value="pecuaria">Pecuária / Ração</option>
              </select>
              <input value={qtdEst} onChange={(e) => setQtdEst(e.target.value)} placeholder="Quantidade*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={unEst} onChange={(e) => setUnEst(e.target.value)} placeholder="Unidade (sc, L, kg)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                + Dar Entrada no Estoque
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {estoques.map((est) => (
                <div key={est.id} style={{ padding: 10, borderRadius: 8, border: '1px solid #ebe8e0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{est.nomeItem}</div>
                    <div style={{ fontSize: 12, color: '#6e6c66' }}>
                      Saldo: <strong>{est.quantidadeAtual.toLocaleString('pt-BR')} {est.unidade}</strong> · Grupo: {est.grupo}
                    </div>
                  </div>
                  <button type="button" onClick={() => excluir('estoque', est.id)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              {estoques.length === 0 && <div style={{ fontSize: 12.5, color: '#6e6c66' }}>Nenhum item no estoque.</div>}
            </div>
          </div>

          {/* Barter */}
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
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
              <input value={contraBarter} onChange={(e) => setContraBarter(e.target.value)} placeholder="Cooperativa / Empresa*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={prodBarter} onChange={(e) => setProdBarter(e.target.value)} placeholder="Insumo recebido (Adubo/Def.)*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={commBarter} onChange={(e) => setCommBarter(e.target.value)} placeholder="Commodity (Soja, Milho)" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <input value={sacasBarter} onChange={(e) => setSacasBarter(e.target.value)} placeholder="Sacas comprometidas*" style={{ padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                + Registrar Troca / Barter
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {barterList.map((b) => {
                const pct = b.sacasComprometidas > 0 ? Math.min(100, Math.round((b.sacasEntregues / b.sacasComprometidas) * 100)) : 0;
                return (
                  <div key={b.id} style={{ padding: 10, borderRadius: 8, border: '1px solid #ebe8e0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 700 }}>
                      <span>{b.contraparte} · {b.commodityEntrega}</span>
                      <button type="button" onClick={() => excluir('barter', b.id)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: '#4a4945', margin: '3px 0 6px' }}>
                      {b.produtoRecebido} · Entregue: {b.sacasEntregues} / {b.sacasComprometidas} sc ({pct}%)
                    </div>
                    <div style={{ height: 6, borderRadius: 4, background: '#ebe8e0', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: '#15803d' }} />
                    </div>
                  </div>
                );
              })}
              {barterList.length === 0 && <div style={{ fontSize: 12.5, color: '#6e6c66' }}>Nenhum contrato de barter ativo.</div>}
            </div>
          </div>
        </div>
      )}

      {subAba === 'simulador_whats' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Calculator size={16} /> Simulador de Margem por Hectare
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
              <label style={{ fontSize: 12, color: '#4a4945' }}>
                Hectares (ha)
                <input value={simHa} onChange={(e) => setSimHa(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: '#4a4945' }}>
                Produtividade (sc/ha)
                <input value={simProd} onChange={(e) => setSimProd(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: '#4a4945' }}>
                Preço da Saca (R$)
                <input value={simPreco} onChange={(e) => setSimPreco(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: '#4a4945' }}>
                Custo por ha (R$)
                <input value={simCustoHa} onChange={(e) => setSimCustoHa(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #d5d2ca', marginTop: 4 }} />
              </label>
            </div>
            <div style={{ padding: 12, borderRadius: 10, background: '#f5f4f0', fontSize: 13, lineHeight: 1.7 }}>
              <div><strong>Produção Total:</strong> {simResultado.producaoTotalSacas.toLocaleString('pt-BR')} sacas</div>
              <div><strong>Receita Bruta:</strong> {formatarMoedaAgro(simResultado.receitaBruta)}</div>
              <div><strong>Custo Total:</strong> {formatarMoedaAgro(simResultado.custoTotal)}</div>
              <div><strong>Resultado Líquido:</strong> <strong style={{ color: simResultado.resultadoLiquido >= 0 ? '#15803d' : '#b91c1c' }}>{formatarMoedaAgro(simResultado.resultadoLiquido)}</strong> ({simResultado.margemPct}%)</div>
              <div><strong>Ponto de equilíbrio:</strong> {simResultado.pontoEquilibrioSacasHa} sc/ha</div>
            </div>
          </div>

          <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <MessageSquare size={16} /> Comandos Agro & LCDPR pelo WhatsApp
            </h3>
            <ul style={{ fontSize: 13, color: '#1b1b18', lineHeight: 1.85, paddingLeft: 18 }}>
              <li><strong>Custeio / Nota Fiscal:</strong> <code>Gastei 18.500 de adubo na safra soja NF 4521</code></li>
              <li><strong>Venda de Produção / Gado:</strong> <code>Vendi 600 sacas de soja a 128 reais na Coasul</code></li>
              <li><strong>Guardar Nota do Produtor (PDF/Foto):</strong> mande a foto da nota com legenda <code>NF 8841 semente soja 9.400</code></li>
              <li><strong>Cotação ao vivo + Margem:</strong> <code>Cotação da soja hoje</code> ou <code>Simula 50 ha 65 sc a R$ 130 com custo 4500/ha</code></li>
              <li><strong>Estoque & Colheita:</strong> <code>Colhi 1200 sacas de soja no armazém</code> ou <code>Como tá meu estoque agro?</code></li>
              <li><strong>Barter / Troca:</strong> <code>Contrato barter 500 sacas de soja por adubo na cooperativa</code></li>
              <li><strong>Prévia LCDPR:</strong> <code>Como está meu LCDPR esse ano?</code></li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
