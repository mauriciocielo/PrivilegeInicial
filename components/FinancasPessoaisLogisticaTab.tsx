'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Fuel,
  Gauge,
  MessageSquare,
  Plus,
  Route,
  Target,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import {
  CATEGORIAS_GASTO_LOGISTICA,
  formatarMoedaLogistica,
  formatarPlacaExibicao,
} from '../lib/financas-pessoais-logistica-utils';
import { useLogisticaDb } from '../lib/useLogisticaDb';

type SubAbaLogistica = 'frota' | 'gastos' | 'fretes' | 'orcamentos' | 'whatsapp';

export default function FinancasPessoaisLogisticaTab({ empresaId }: { empresaId?: string } = {}) {
  const { dados, carregando, executarPost, excluirRegistro } = useLogisticaDb(empresaId);
  const [subAba, setSubAba] = useState<SubAbaLogistica>('frota');
  const [salvando, setSalvando] = useState(false);

  // Forms: Veículo
  const [placa, setPlaca] = useState('');
  const [modelo, setModelo] = useState('');
  const [marca, setMarca] = useState('');
  const [ano, setAno] = useState(String(new Date().getFullYear()));

  // Forms: Motorista
  const [nomeMot, setNomeMot] = useState('');
  const [telMot, setTelMot] = useState('');
  const [cnhMot, setCnhMot] = useState('');
  const [vencCnhMot, setVencCnhMot] = useState('');

  // Forms: Gasto / Abastecimento
  const [veiculoGastoId, setVeiculoGastoId] = useState('');
  const [motoristaGastoId, setMotoristaGastoId] = useState('');
  const [catGasto, setCatGasto] = useState('Combustível');
  const [valorGasto, setValorGasto] = useState('');
  const [litrosGasto, setLitrosGasto] = useState('');
  const [kmGasto, setKmGasto] = useState('');
  const [dataGasto, setDataGasto] = useState(() => new Date().toISOString().slice(0, 10));
  const [descGasto, setDescGasto] = useState('');

  // Forms: Frete / Receita
  const [veiculoFreteId, setVeiculoFreteId] = useState('');
  const [motoristaFreteId, setMotoristaFreteId] = useState('');
  const [valorFrete, setValorFrete] = useState('');
  const [origemRota, setOrigemRota] = useState('');
  const [destinoRota, setDestinoRota] = useState('');
  const [dataFrete, setDataFrete] = useState(() => new Date().toISOString().slice(0, 10));
  const [descFrete, setDescFrete] = useState('');

  // Forms: Orçamento
  const [veiculoOrcId, setVeiculoOrcId] = useState('');
  const [mesOrc, setMesOrc] = useState(() => new Date().toISOString().slice(0, 7));
  const [limiteOrc, setLimiteOrc] = useState('');

  const r = dados.resumo;

  const handleCriarVeiculo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!placa.trim()) return toast.error('Informe a placa do veículo.');
    setSalvando(true);
    try {
      await executarPost({
        acao: 'criar_veiculo',
        placa,
        modelo,
        marca,
        ano: Number(ano) || new Date().getFullYear(),
      });
      toast.success('Veículo cadastrado!');
      setPlaca('');
      setModelo('');
      setMarca('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao cadastrar veículo.');
    } finally {
      setSalvando(false);
    }
  };

  const handleCriarMotorista = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeMot.trim()) return toast.error('Informe o nome do motorista.');
    setSalvando(true);
    try {
      await executarPost({
        acao: 'criar_motorista',
        nome: nomeMot,
        telefone: telMot,
        cnh: cnhMot,
        vencimentoCnh: vencCnhMot,
      });
      toast.success('Motorista autorizado cadastrado!');
      setNomeMot('');
      setTelMot('');
      setCnhMot('');
      setVencCnhMot('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao cadastrar motorista.');
    } finally {
      setSalvando(false);
    }
  };

  const handleLancarGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    const vid = veiculoGastoId || dados.veiculos[0]?.id || '';
    if (!vid) return toast.error('Cadastre um veículo primeiro.');
    setSalvando(true);
    try {
      await executarPost({
        acao: 'lancar_gasto',
        veiculoId: vid,
        motoristaId: motoristaGastoId,
        categoria: catGasto,
        valorTotal: Number(valorGasto.replace(',', '.')),
        litros: Number(litrosGasto.replace(',', '.')) || 0,
        kmAtual: Number(kmGasto.replace(/\./g, '')) || 0,
        data: dataGasto,
        descricao: descGasto || catGasto,
      });
      toast.success('Lançamento registrado na frota!');
      setValorGasto('');
      setLitrosGasto('');
      setKmGasto('');
      setDescGasto('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao lançar despesa.');
    } finally {
      setSalvando(false);
    }
  };

  const handleLancarFrete = async (e: React.FormEvent) => {
    e.preventDefault();
    const vid = veiculoFreteId || dados.veiculos[0]?.id || '';
    if (!vid) return toast.error('Cadastre um veículo primeiro.');
    setSalvando(true);
    try {
      await executarPost({
        acao: 'lancar_receita',
        veiculoId: vid,
        motoristaId: motoristaFreteId,
        valor: Number(valorFrete.replace(',', '.')),
        origemRota,
        destinoRota,
        data: dataFrete,
        descricao:
          descFrete ||
          (origemRota && destinoRota ? `Frete ${origemRota} → ${destinoRota}` : 'Frete / Viagem'),
      });
      toast.success('Frete registrado!');
      setValorFrete('');
      setOrigemRota('');
      setDestinoRota('');
      setDescFrete('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao lançar frete.');
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarOrcamento = async (e: React.FormEvent) => {
    e.preventDefault();
    const vid = veiculoOrcId || dados.veiculos[0]?.id || '';
    if (!vid) return toast.error('Cadastre um veículo primeiro.');
    setSalvando(true);
    try {
      await executarPost({
        acao: 'definir_orcamento',
        veiculoId: vid,
        mes: mesOrc,
        limiteGasto: Number(limiteOrc.replace(',', '.')),
      });
      toast.success('Orçamento mensal atualizado!');
      setLimiteOrc('');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao salvar orçamento.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Truck size={14} /> Veículos / Motoristas
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-1b1b18, #1b1b18)', marginTop: 4 }}>
            {r.veiculosAtivos} <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>veíc. · {r.totalMotoristas} mot.</span>
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-15803d, #15803d)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Route size={14} /> Receitas de Fretes
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 4 }}>
            {formatarMoedaLogistica(r.totalReceitas)}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-b91c1c, #b91c1c)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Fuel size={14} /> Gastos (Diesel {formatarMoedaLogistica(r.totalCombustivel)})
          </div>
          <div style={{ fontSize: 21, fontWeight: 800, color: 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 4 }}>
            {formatarMoedaLogistica(r.totalGastos)}
          </div>
        </div>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)' }}>
          <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Gauge size={14} /> Resultado / Consumo
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, color: r.saldoLiquido >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 4 }}>
            {formatarMoedaLogistica(r.saldoLiquido)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
            {r.consumoMedioGeralKmL > 0 ? `Média ${r.consumoMedioGeralKmL.toFixed(2)} km/L` : 'Informe km e litros'}
          </div>
        </div>
      </div>

      {/* Alertas CNH */}
      {r.cnhsAlerta.length > 0 && (
        <div style={{ padding: 12, borderRadius: 10, background: 'var(--dk-bg-fef2f2, #fef2f2)', border: '1px solid var(--dk-bd-fecaca, #fecaca)', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-991b1b, #991b1b)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={15} /> Alerta de Vencimento de CNH ({r.cnhsAlerta.length})
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--dk-tx-7f1d1d, #7f1d1d)' }}>
            {r.cnhsAlerta.map((c) => `${c.nome} (${c.vencimentoCnh}: ${(c.diasRestantes ?? 0) < 0 ? 'VENCIDA' : `${c.diasRestantes}d`})`).join(' · ')}
          </div>
        </div>
      )}

      {/* Sub-abas */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {([
          { id: 'frota', label: '🚛 Veículos & Motoristas', icon: Truck },
          { id: 'gastos', label: `⛽ Abastecimento & Gastos (${dados.gastos.length})`, icon: Fuel },
          { id: 'fretes', label: `💵 Fretes & Receitas (${dados.receitas.length})`, icon: Route },
          { id: 'orcamentos', label: `🎯 Orçamentos por Placa (${dados.orcamentos.length})`, icon: Target },
          { id: 'whatsapp', label: '💬 Comandos WhatsApp (Gestor & Motorista)', icon: MessageSquare },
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
              background: subAba === t.id ? '#600000' : 'var(--dk-bg-efede8, #efede8)',
              color: subAba === t.id ? '#fff' : 'var(--dk-tx-3e3d38, #3e3d38)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {carregando && (
        <div style={{ fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Carregando frota do PostgreSQL...</div>
      )}

      {subAba === 'frota' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 16 }}>
          {/* Veículos */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Car size={16} /> Veículos da Frota
            </h3>
            <form onSubmit={handleCriarVeiculo} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              <input value={placa} onChange={(e) => setPlaca(e.target.value)} placeholder="Placa (ABC-1234)*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={modelo} onChange={(e) => setModelo(e.target.value)} placeholder="Modelo (Scania R450)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="Marca (opcional)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={ano} onChange={(e) => setAno(e.target.value)} placeholder="Ano" type="number" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Plus size={15} /> Cadastrar Veículo
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {r.porVeiculo.map((v) => (
                <div key={v.veiculoId} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {v.placa} {v.modelo ? `· ${v.modelo}` : ''}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      Gasto: {formatarMoedaLogistica(v.totalGastos)} · Frete: {formatarMoedaLogistica(v.totalReceitas)}
                      {v.consumoMedioKmPorLitro > 0 ? ` · ${v.consumoMedioKmPorLitro.toFixed(2)} km/L` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => excluirRegistro('veiculo', v.veiculoId)}
                    title="Excluir veículo"
                    style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {dados.veiculos.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum veículo cadastrado ainda.</div>
              )}
            </div>
          </div>

          {/* Motoristas autorizados WhatsApp */}
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={16} /> Motoristas Autorizados no WhatsApp
            </h3>
            <p style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginBottom: 10 }}>
              Quem tiver o WhatsApp cadastrado aqui pode mandar foto ou texto de diesel, pedágio e frete direto pelo celular e o gestor recebe aviso automático.
            </p>
            <form onSubmit={handleCriarMotorista} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              <input value={nomeMot} onChange={(e) => setNomeMot(e.target.value)} placeholder="Nome do motorista*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={telMot} onChange={(e) => setTelMot(e.target.value)} placeholder="WhatsApp (46999998888)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={cnhMot} onChange={(e) => setCnhMot(e.target.value)} placeholder="CNH" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <input value={vencCnhMot} onChange={(e) => setVencCnhMot(e.target.value)} type="date" title="Vencimento CNH" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
              <button type="submit" disabled={salvando} style={{ gridColumn: '1 / -1', padding: '9px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <CheckCircle2 size={15} /> Autorizar Motorista
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {dados.motoristas.map((m) => (
                <div key={m.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{m.nome}</div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      WhatsApp: {m.telefone || '—'} {m.vencimentoCnh ? `· CNH vence ${m.vencimentoCnh}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => excluirRegistro('motorista', m.id)}
                    style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              {dados.motoristas.length === 0 && (
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum motorista cadastrado ainda.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {subAba === 'gastos' && (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Lançar Abastecimento / Despesa da Frota</h3>
          <form onSubmit={handleLancarGasto} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 16 }}>
            <select value={veiculoGastoId} onChange={(e) => setVeiculoGastoId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              <option value="">{dados.veiculos[0] ? `Padrão: ${formatarPlacaExibicao(dados.veiculos[0].placa)}` : 'Selecione o veículo'}</option>
              {dados.veiculos.map((v) => (
                <option key={v.id} value={v.id}>{formatarPlacaExibicao(v.placa)} · {v.modelo}</option>
              ))}
            </select>
            <select value={catGasto} onChange={(e) => setCatGasto(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              {CATEGORIAS_GASTO_LOGISTICA.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={motoristaGastoId} onChange={(e) => setMotoristaGastoId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              <option value="">Motorista (opcional)</option>
              {dados.motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <input value={valorGasto} onChange={(e) => setValorGasto(e.target.value)} placeholder="Valor R$*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={litrosGasto} onChange={(e) => setLitrosGasto(e.target.value)} placeholder="Litros (se diesel)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={kmGasto} onChange={(e) => setKmGasto(e.target.value)} placeholder="Km odômetro" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={dataGasto} onChange={(e) => setDataGasto(e.target.value)} type="date" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={descGasto} onChange={(e) => setDescGasto(e.target.value)} placeholder="Observação / Posto / Oficina" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <button type="submit" disabled={salvando} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              + Lançar
            </button>
          </form>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: 'var(--dk-bg-f5f4f0, #f5f4f0)', textAlign: 'left' }}>
                  <th style={{ padding: 8 }}>Data</th>
                  <th style={{ padding: 8 }}>Placa</th>
                  <th style={{ padding: 8 }}>Categoria</th>
                  <th style={{ padding: 8 }}>Km / Litros</th>
                  <th style={{ padding: 8 }}>Descrição</th>
                  <th style={{ padding: 8 }}>Valor</th>
                  <th style={{ padding: 8 }}></th>
                </tr>
              </thead>
              <tbody>
                {dados.gastos.map((g) => {
                  const v = dados.veiculos.find((x) => x.id === g.veiculoId);
                  return (
                    <tr key={g.id} style={{ borderBottom: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)' }}>
                      <td style={{ padding: 8 }}>{g.data.split('-').reverse().join('/')}</td>
                      <td style={{ padding: 8, fontWeight: 700 }}>{v ? formatarPlacaExibicao(v.placa) : '—'}</td>
                      <td style={{ padding: 8 }}>{g.categoria}</td>
                      <td style={{ padding: 8, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                        {g.kmAtual > 0 ? `${g.kmAtual.toLocaleString('pt-BR')} km` : '—'}
                        {Number(g.litros || 0) > 0 ? ` · ${g.litros}L` : ''}
                      </td>
                      <td style={{ padding: 8 }}>{g.descricao}</td>
                      <td style={{ padding: 8, fontWeight: 700, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>{formatarMoedaLogistica(g.valorTotal)}</td>
                      <td style={{ padding: 8 }}>
                        <button type="button" onClick={() => excluirRegistro('gasto', g.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {dados.gastos.length === 0 && (
                  <tr><td colSpan={7} style={{ padding: 14, textAlign: 'center', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum gasto registrado ainda.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subAba === 'fretes' && (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Lançar Frete / Receita por Veículo</h3>
          <form onSubmit={handleLancarFrete} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 16 }}>
            <select value={veiculoFreteId} onChange={(e) => setVeiculoFreteId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              <option value="">{dados.veiculos[0] ? `Padrão: ${formatarPlacaExibicao(dados.veiculos[0].placa)}` : 'Selecione o veículo'}</option>
              {dados.veiculos.map((v) => <option key={v.id} value={v.id}>{formatarPlacaExibicao(v.placa)} · {v.modelo}</option>)}
            </select>
            <select value={motoristaFreteId} onChange={(e) => setMotoristaFreteId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              <option value="">Motorista (opcional)</option>
              {dados.motoristas.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
            <input value={origemRota} onChange={(e) => setOrigemRota(e.target.value)} placeholder="Origem (ex.: Beltrão)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={destinoRota} onChange={(e) => setDestinoRota(e.target.value)} placeholder="Destino (ex.: Curitiba)" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={valorFrete} onChange={(e) => setValorFrete(e.target.value)} placeholder="Valor do Frete R$*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={dataFrete} onChange={(e) => setDataFrete(e.target.value)} type="date" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={descFrete} onChange={(e) => setDescFrete(e.target.value)} placeholder="Descrição / Cliente / CTe" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <button type="submit" disabled={salvando} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#15803d', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              + Lançar Frete
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {dados.receitas.map((rec) => {
              const v = dados.veiculos.find((x) => x.id === rec.veiculoId);
              return (
                <div key={rec.id} style={{ padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                      {v ? formatarPlacaExibicao(v.placa) : '—'} · {rec.origemRota && rec.destinoRota ? `${rec.origemRota} → ${rec.destinoRota}` : rec.descricao}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                      {rec.data.split('-').reverse().join('/')} · {rec.descricao}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)' }}>{formatarMoedaLogistica(rec.valor)}</span>
                    <button type="button" onClick={() => excluirRegistro('receita', rec.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
            {dados.receitas.length === 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum frete registrado ainda.</div>
            )}
          </div>
        </div>
      )}

      {subAba === 'orcamentos' && (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 16 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Orçamento Mensal por Veículo</h3>
          <form onSubmit={handleSalvarOrcamento} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8, marginBottom: 16 }}>
            <select value={veiculoOrcId} onChange={(e) => setVeiculoOrcId(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }}>
              <option value="">{dados.veiculos[0] ? `Padrão: ${formatarPlacaExibicao(dados.veiculos[0].placa)}` : 'Selecione o veículo'}</option>
              {dados.veiculos.map((v) => <option key={v.id} value={v.id}>{formatarPlacaExibicao(v.placa)} · {v.modelo}</option>)}
            </select>
            <input value={mesOrc} onChange={(e) => setMesOrc(e.target.value)} type="month" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <input value={limiteOrc} onChange={(e) => setLimiteOrc(e.target.value)} placeholder="Limite Mensal R$*" style={{ padding: 8, borderRadius: 8, border: '1px solid var(--dk-bd-d5d2ca, #d5d2ca)', fontSize: 13 }} />
            <button type="submit" disabled={salvando} style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#600000', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Salvar Limite
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {dados.orcamentos.map((o) => {
              const vr = r.porVeiculo.find((x) => x.veiculoId === o.veiculoId);
              const gastoMes = vr ? vr.gastosMesAtual : 0;
              const pct = o.limiteGasto > 0 ? Math.min(100, Math.round((gastoMes / o.limiteGasto) * 100)) : 0;
              return (
                <div key={o.id} style={{ padding: 12, borderRadius: 8, border: '1px solid var(--dk-bd-ebe8e0, #ebe8e0)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontWeight: 700 }}>{vr?.placa || 'Veículo'} · {o.mes}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>
                        {formatarMoedaLogistica(gastoMes)} / {formatarMoedaLogistica(o.limiteGasto)} ({pct}%)
                      </span>
                      <button type="button" onClick={() => excluirRegistro('orcamento', o.id)} style={{ background: 'transparent', border: 'none', color: 'var(--dk-tx-b91c1c, #b91c1c)', cursor: 'pointer' }}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div style={{ height: 8, borderRadius: 4, background: 'var(--dk-bg-ebe8e0, #ebe8e0)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: pct >= 80 ? '#b91c1c' : '#15803d' }} />
                  </div>
                </div>
              );
            })}
            {dados.orcamentos.length === 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Nenhum orçamento definido ainda.</div>
            )}
          </div>
        </div>
      )}

      {subAba === 'whatsapp' && (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700 }}>Comandos de Logística pelo WhatsApp (Gestor & Motoristas)</h3>
          <p style={{ fontSize: 13, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
            Cadastre o telefone dos motoristas na aba <strong>Veículos & Motoristas</strong>. Eles podem mandar texto, áudio ou foto do cupom fiscal direto pelo WhatsApp deles:
          </p>
          <ul style={{ fontSize: 13, color: 'var(--dk-tx-1b1b18, #1b1b18)', lineHeight: 1.8, paddingLeft: 18 }}>
            <li><strong>Cadastrar caminhão (gestor):</strong> <code>Cadastrar veículo placa ABC-1234 Scania R450 2022</code></li>
            <li><strong>Autorizar motorista (gestor):</strong> <code>Cadastrar motorista João Silva 46999998888 CNH 123456 vencimento 2027-05-10</code></li>
            <li><strong>Abastecimento com km/L (gestor ou motorista):</strong> <code>Abasteci placa ABC-1234 180L diesel R$ 1.120 km 248500</code></li>
            <li><strong>Pedágio / Manutenção / Pneus:</strong> <code>Paguei 480 de manutenção freios placa ABC-1234</code></li>
            <li><strong>Frete / Viagem:</strong> <code>Frete Beltrão → Curitiba placa ABC-1234 R$ 4.800</code></li>
            <li><strong>Consultas rápidas:</strong> <code>Resumo da frota</code>, <code>Como está o caminhão ABC-1234?</code> ou <code>CNH vencendo</code></li>
          </ul>
        </div>
      )}
    </div>
  );
}
