'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  logisticaStore,
  type GastoLogistica,
  type Motorista,
  type OrcamentoFrota,
  type ReceitaLogistica,
  type Veiculo,
} from './logisticaStore';
import type {
  GastoLogisticaItem,
  MotoristaLogisticaItem,
  OrcamentoLogisticaItem,
  ReceitaLogisticaItem,
  VeiculoLogisticaItem,
} from './financas-pessoais-logistica-utils';

export interface DadosLogisticaPainel {
  veiculos: VeiculoLogisticaItem[];
  motoristas: MotoristaLogisticaItem[];
  gastos: Array<GastoLogisticaItem & { temComprovante?: boolean }>;
  receitas: ReceitaLogisticaItem[];
  orcamentos: OrcamentoLogisticaItem[];
  resumo: {
    mesAtual: string;
    totalVeiculos: number;
    veiculosAtivos: number;
    totalMotoristas: number;
    totalGastos: number;
    totalCombustivel: number;
    totalManutencao: number;
    totalPedagio: number;
    totalReceitas: number;
    saldoLiquido: number;
    kmRodadosTotal: number;
    consumoMedioGeralKmL: number;
    custoMedioPorKm: number;
    cnhsAlerta: Array<{
      motoristaId: string;
      nome: string;
      telefone: string;
      cnh: string;
      vencimentoCnh: string;
      diasRestantes: number | null;
    }>;
    porVeiculo: Array<{
      veiculoId: string;
      placa: string;
      modelo: string;
      status: 'ativo' | 'inativo';
      kmRodados: number;
      totalLitros: number;
      totalCombustivel: number;
      totalGastos: number;
      consumoMedioKmPorLitro: number;
      custoPorKm: number;
      ultimoKm: number;
      totalReceitas: number;
      saldoLiquido: number;
      gastosMesAtual: number;
      limiteMesAtual: number;
      pctOrcamento: number;
      alertaOrcamento: boolean;
    }>;
  };
}

const VAZIO: DadosLogisticaPainel = {
  veiculos: [],
  motoristas: [],
  gastos: [],
  receitas: [],
  orcamentos: [],
  resumo: {
    mesAtual: new Date().toISOString().slice(0, 7),
    totalVeiculos: 0,
    veiculosAtivos: 0,
    totalMotoristas: 0,
    totalGastos: 0,
    totalCombustivel: 0,
    totalManutencao: 0,
    totalPedagio: 0,
    totalReceitas: 0,
    saldoLiquido: 0,
    kmRodadosTotal: 0,
    consumoMedioGeralKmL: 0,
    custoMedioPorKm: 0,
    cnhsAlerta: [],
    porVeiculo: [],
  },
};

async function migrarLocalStorageSeExistir(empresaId: string) {
  if (!empresaId || typeof window === 'undefined') return;
  const flagKey = `log_pg_migrated_${empresaId}`;
  if (localStorage.getItem(flagKey)) return;

  const veiculos: Veiculo[] = logisticaStore.getVeiculos(empresaId);
  const motoristas: Motorista[] = logisticaStore.getMotoristas(empresaId);
  const gastos: GastoLogistica[] = logisticaStore.getGastos(empresaId);
  const receitas: ReceitaLogistica[] = logisticaStore.getReceitas(empresaId);
  const orcamentos: OrcamentoFrota[] = logisticaStore.getOrcamentos(empresaId);

  if (veiculos.length + motoristas.length + gastos.length + receitas.length + orcamentos.length > 0) {
    await fetch('/api/logistica', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        acao: 'importar_local',
        empresaId,
        veiculos,
        motoristas,
        gastos,
        receitas,
        orcamentos,
      }),
    }).catch(() => null);
  }
  localStorage.setItem(flagKey, '1');
}

export function useLogisticaDb(empresaIdExplicita?: string) {
  const [empresaId, setEmpresaId] = useState(empresaIdExplicita || '');
  const [dados, setDados] = useState<DadosLogisticaPainel>(VAZIO);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (empresaIdExplicita !== undefined) {
      setEmpresaId(empresaIdExplicita);
      return;
    }
    const eid = typeof window !== 'undefined' ? sessionStorage.getItem('cf_empresa_sel') || '' : '';
    setEmpresaId(eid);

    const onEmp = (e: Event) => {
      const next = String((e as CustomEvent).detail || '');
      setEmpresaId(next);
    };
    window.addEventListener('empresaChange', onEmp);
    return () => window.removeEventListener('empresaChange', onEmp);
  }, [empresaIdExplicita]);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try {
      if (empresaId) {
        await migrarLocalStorageSeExistir(empresaId);
      }
      const qs = empresaId ? `?empresaId=${encodeURIComponent(empresaId)}` : '';
      const r = await fetch(`/api/logistica${qs}`, { cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) {
        setDados({
          veiculos: j.veiculos || [],
          motoristas: j.motoristas || [],
          gastos: j.gastos || [],
          receitas: j.receitas || [],
          orcamentos: j.orcamentos || [],
          resumo: j.resumo || VAZIO.resumo,
        });
      }
    } finally {
      setCarregando(false);
    }
  }, [empresaId]);

  useEffect(() => {
    recarregar();
    const onDataChange = () => recarregar();
    window.addEventListener('cfDataChange', onDataChange);
    return () => window.removeEventListener('cfDataChange', onDataChange);
  }, [recarregar]);

  const executarPost = async (payload: Record<string, any>) => {
    const r = await fetch('/api/logistica', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, empresaId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j?.ok) throw new Error(j?.error || 'Erro ao salvar.');
    window.dispatchEvent(new CustomEvent('cfDataChange'));
    await recarregar();
    return j;
  };

  const excluirRegistro = async (
    tipo: 'veiculo' | 'motorista' | 'gasto' | 'receita' | 'orcamento',
    id: string
  ) => {
    const qs = new URLSearchParams({ tipo, id });
    if (empresaId) qs.set('empresaId', empresaId);
    const r = await fetch(`/api/logistica?${qs.toString()}`, { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j?.ok) throw new Error(j?.error || 'Erro ao excluir.');
    window.dispatchEvent(new CustomEvent('cfDataChange'));
    await recarregar();
  };

  return {
    empresaId,
    dados,
    carregando,
    recarregar,
    executarPost,
    excluirRegistro,
  };
}
