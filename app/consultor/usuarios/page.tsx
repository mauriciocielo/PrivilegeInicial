'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { store, User, Empresa, uid } from '../../../lib/store';
import { TIPO_EMPRESA_SO_EMISSOR, emiteViaProcuracao } from '../../../lib/nfse/emissor';
import { hashPassword } from '../../../lib/auth-hash';
import ImageCropper from '../../../components/ImageCropper';
import TransferenciaConsorcio from '../../../components/TransferenciaConsorcio';
import { toast } from 'sonner';
import { confirmAsync } from '../../../components/ConfirmProvider';
import { ROTA_SOMENTE_FISCAL, ROTA_SOMENTE_WHATSAPP } from '../../../components/Sidebar';
import {
  ROTA_SOMENTE_AGRO,
  ROTA_SOMENTE_CLINICA,
  ROTA_SOMENTE_CONSORCIO,
  ROTA_SOMENTE_OBRAS,
  ehSomenteAgro,
  ehSomenteClinica,
  ehSomenteConsorcio,
  ehSomenteObras,
  ehSomenteObrasOuAgro,
  ehUsuarioStandaloneSemEmpresa,
} from '../../../lib/rotas-modulos';
import { Pencil as IcoPencil, Trash2 as IcoTrash2 } from 'lucide-react';

const ROTA_CLIENTE_NFSE = '/cliente/nfse';

const AVAILABLE_SCREENS = [
  { label: 'Dashboard 2 (Fiscal & CNDs)', route: '/consultor/dashboard2' },
  { label: 'Dashboard Financeiro', route: '/consultor/dashboard' },
  { label: 'Radar Administrativo', route: '/consultor/administrativo' },
  { label: 'Inteligência Tributária', route: '/consultor/inteligencia-tributaria' },
  { label: 'Diagnóstico 360º', route: '/consultor/diagnostico-360' },
  { label: 'Perfil Comportamental', route: '/consultor/perfil-disc' },
  { label: 'Atividades e Tempos', route: '/consultor/atividades' },
  { label: 'Agenda Semanal', route: '/consultor/agenda' },
  { label: 'Apresentação Cliente', route: '/consultor/apresentacao' },
  { label: 'Inteligência Financeira', route: '/consultor/inteligencia' },
  { label: 'Lançamentos', route: '/consultor/lancamentos' },
  { label: 'Importar OFX', route: '/consultor/importar-ofx' },
  { label: 'Endividamento', route: '/consultor/endividamento' },
  { label: 'Indicadores', route: '/consultor/indicadores' },
  { label: 'Orçamento', route: '/consultor/orcamento' },
  { label: 'Clientes / Fornecedores', route: '/consultor/clientes' },
  { label: 'Contas a Pagar', route: '/consultor/contas-pagar' },
  { label: 'Contas a Receber', route: '/consultor/contas-receber' },
  { label: 'Contas via ERP', route: '/consultor/contas-erp' },
  { label: 'NFS-e', route: '/consultor/nfse' },
  { label: 'Resumo NFS-e (Contador)', route: '/consultor/nfse/resumo-contador' },
  { label: 'NF-e Destinadas', route: '/consultor/nfe-destinadas' },
  { label: 'Comparador de SPED', route: '/consultor/comparador-sped' },
  { label: 'APIs Open Finance', route: '/consultor/open-finance' },
  { label: 'Políticas Financeiras', route: '/consultor/politicas' },
  { label: 'Integração C6 Bank', route: '/consultor/integracao-c6' },
  { label: 'Financeiro — Fluxograma (Presencial & Conectado)', route: '/consultor/financeiro/fluxograma' },
  { label: 'Projeção de Caixa', route: '/consultor/projecao-caixa' },
  { label: 'Ecossistema BPO (IA)', route: '/consultor/bpo' },
  { label: 'WhatsApp & Bot IA', route: '/consultor/whatsapp' },
  { label: 'Comercial — Fluxograma 180 Dias', route: '/consultor/comercial/fluxograma' },
  { label: 'Comercial — Indicadores & Projeções', route: '/consultor/comercial/indicadores' },
  { label: 'Comercial — Equipe & Remuneração', route: '/consultor/comercial/equipe' },
  { label: 'Comercial — Concorrência & Estoque', route: '/consultor/comercial/concorrencia-estoque' },
  { label: 'Comercial — Pós-Venda & CS', route: '/consultor/comercial/pos-venda' },
  { label: 'Comercial — Garimpador de Leads B2B', route: '/consultor/comercial/garimpo-leads' },
  { label: 'Marketing — Fluxograma & Diagnóstico 360º', route: '/consultor/marketing/fluxograma' },
  { label: 'Marketing — Plano de Ação 5W2H', route: '/consultor/marketing/plano-acao' },
  { label: 'Marketing — Orçamento, Calendário & ROI', route: '/consultor/marketing/orcamento-calendario' },
  { label: 'Pessoas — Fluxograma RH & Cargos', route: '/consultor/pessoas/fluxograma' },
  { label: 'Pessoas — Organograma & Descritivo', route: '/consultor/pessoas/organograma' },
  { label: 'Pessoas — Cargos, Salários & CLT x PJ', route: '/consultor/pessoas/cargos-salarios' },
  { label: 'Pessoas — Pesquisa de Clima', route: '/consultor/pessoas/clima' },
  { label: 'Quiz Arena (Kahoot)', route: '/consultor/quiz-game' },
  { label: 'Empresas', route: '/consultor/empresas' },
  { label: 'Usuários e Permissões', route: '/consultor/usuarios' },
  { label: 'Plano de Contas', route: '/consultor/plano-de-contas' },
  { label: 'Centros de Custo', route: '/consultor/centros-custo' },
  { label: 'Atas de Atendimento', route: '/consultor/atas' },
  { label: 'Portadores / Contas', route: '/consultor/portadores' },
  { label: 'Segurança & Auditoria', route: '/consultor/configuracoes-avancadas' },
  { label: 'Relatórios', route: '/consultor/relatorios' },
  { label: 'Logística', route: '/consultor/logistica' },
  { label: 'Controle de Obras (Construtores)', route: '/consultor/obras' },
  { label: 'Controle Financeiro Agro & LCDPR', route: '/consultor/agro' },
  { label: 'Clínicas & Pacientes', route: '/consultor/clinica' },
  { label: 'Painel Condomínio', route: '/consultor/condominio' },
];

const AVAILABLE_CLIENT_SCREENS = [
  { label: 'Privilege Léo (Finanças Pessoais)', route: '/cliente/financas-pessoais' },
  { label: 'Controle de Obras (Construtores)', route: '/cliente/obras' },
  { label: 'Controle Financeiro Agro & LCDPR', route: '/cliente/agro' },
  { label: 'Clínicas & Pacientes', route: '/cliente/clinica' },
  { label: 'Dashboard', route: '/cliente/dashboard' },
  { label: 'Dashboard 2 (Fiscal & CNDs)', route: '/cliente/dashboard2' },
  { label: 'NFS-e / Emissão', route: '/cliente/nfse' },
  { label: 'Resumo NFS-e (Contador)', route: '/cliente/nfse/resumo-contador' },
  { label: 'NF-e Recebidas (Destinadas)', route: '/cliente/nfe-destinadas' },
  { label: 'Contas a Pagar', route: '/cliente/contas-pagar' },
  { label: 'Contas a Receber', route: '/cliente/contas-receber' },
  { label: 'Clientes / Fornecedores', route: '/cliente/clientes' },
  { label: 'Agenda', route: '/cliente/agenda' },
  { label: 'Financeiro — Fluxograma (Presencial & Conectado)', route: '/cliente/financeiro/fluxograma' },
  { label: 'Extrato Detalhado', route: '/cliente/extrato' },
  { label: 'Inteligência Financeira', route: '/cliente/inteligencia' },
  { label: 'Lançamentos', route: '/cliente/lancamentos' },
  { label: 'Importar OFX', route: '/cliente/importar-ofx' },
  { label: 'Contas via ERP', route: '/cliente/contas-erp' },
  { label: 'Relatórios', route: '/cliente/relatorios' },
  { label: 'WhatsApp & Bot IA', route: '/cliente/whatsapp' },
  { label: 'Comercial — Fluxograma 180 Dias', route: '/cliente/comercial/fluxograma' },
  { label: 'Comercial — Indicadores & Projeções', route: '/cliente/comercial/indicadores' },
  { label: 'Comercial — Equipe & Remuneração', route: '/cliente/comercial/equipe' },
  { label: 'Comercial — Concorrência & Estoque', route: '/cliente/comercial/concorrencia-estoque' },
  { label: 'Comercial — Pós-Venda & CS', route: '/cliente/comercial/pos-venda' },
  { label: 'Comercial — Garimpador de Leads B2B', route: '/cliente/comercial/garimpo-leads' },
  { label: 'Marketing — Fluxograma & Diagnóstico 360º', route: '/cliente/marketing/fluxograma' },
  { label: 'Marketing — Plano de Ação 5W2H', route: '/cliente/marketing/plano-acao' },
  { label: 'Marketing — Orçamento, Calendário & ROI', route: '/cliente/marketing/orcamento-calendario' },
  { label: 'Pessoas — Fluxograma RH & Cargos', route: '/cliente/pessoas/fluxograma' },
  { label: 'Pessoas — Organograma & Descritivo', route: '/cliente/pessoas/organograma' },
  { label: 'Pessoas — Cargos, Salários & CLT x PJ', route: '/cliente/pessoas/cargos-salarios' },
  { label: 'Pessoas — Pesquisa de Clima', route: '/cliente/pessoas/clima' },
  { label: 'Módulo Logística', route: '/cliente/logistica' },
  { label: 'Políticas Financeiras', route: '/cliente/politicas' },
  { label: 'Atas de Atendimento', route: '/cliente/atas' },
];

interface EmpresaEmissoraInfo {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  tipo: string;
  nfseConfig?: {
    usarProcuracao?: boolean;
    procuracaoStatus?: 'ativa' | 'sem_procuracao' | 'indeterminada' | null;
  } | null;
}

type ModoCliente = 'nfse' | 'obras' | 'agro' | 'clinica' | 'consorcio' | 'obras_agro' | 'bpo';

function situacaoProcuracao(config: EmpresaEmissoraInfo['nfseConfig']): { texto: string; classe: string } {
  if (emiteViaProcuracao(config)) return { texto: 'Procuração ativa', classe: 'badge-green' };
  if (config?.usarProcuracao === false) return { texto: 'Certificado próprio', classe: 'badge-gray' };
  if (config?.procuracaoStatus === 'sem_procuracao') return { texto: 'Sem procuração', classe: 'badge-red' };
  if (config?.procuracaoStatus === 'indeterminada') return { texto: 'Não confirmada', classe: 'badge-yellow' };
  return { texto: 'Não verificada', classe: 'badge-gray' };
}

function gerarSenhaSugerida(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export default function UsuariosPage() {
  const [adminCarteira, setAdminCarteira] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [edit, setEdit] = useState<User | null>(null);
  const [form, setForm] = useState<Partial<User> & { newPassword?: string }>({});
  const [modoCliente, setModoCliente] = useState<ModoCliente>('nfse');
  const [buscaEmpresa, setBuscaEmpresa] = useState('');
  const [filtroEmpresa, setFiltroEmpresa] = useState<'todas' | 'procuracao' | 'so_emissor'>('todas');
  const [salvando, setSalvando] = useState(false);
  const [credencialRecente, setCredencialRecente] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [cliModoCobranca, setCliModoCobranca] = useState<'trial_7d' | 'aguardando_pagamento' | 'cortesia'>('trial_7d');
  const [cliValorMensal, setCliValorMensal] = useState('149,90');
  const [cliValorAnual, setCliValorAnual] = useState('');

  // Configuração comercial de Consórcio (cada usuário vendido = vendedor ou gestor vinculado à consorciadora)
  const [consConsorciadora, setConsConsorciadora] = useState('');
  const [consPapel, setConsPapel] = useState<'vendedor' | 'gestor'>('vendedor');
  const [consGestorId, setConsGestorId] = useState('');
  const [consVendedoresIds, setConsVendedoresIds] = useState<string[]>([]);
  const [perfisConsorcio, setPerfisConsorcio] = useState<
    Array<{ userId: string; consorciadoraNome: string; papelUsuario: 'vendedor' | 'gestor'; gestorUserId: string }>
  >([]);

  const [search, setSearch] = useState('');
  const [rawImageData, setRawImageData] = useState<string | null>(null);
  const [emissoresTodos, setEmissoresTodos] = useState<EmpresaEmissoraInfo[]>([]);
  const [emissoresEstado, setEmissoresEstado] = useState<'carregando' | 'ok' | 'erro'>('carregando');

  // As empresas só emissoras não vêm no cadastro local: sem esta lista elas não aparecem para seleção.
  const carregarEmissores = useCallback(() => {
    setEmissoresEstado('carregando');
    fetch('/api/nfse/emissores')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('falha ao listar emissores'))))
      .then(d => {
        setEmissoresTodos(d?.empresas || []);
        setEmissoresEstado('ok');
      })
      .catch(() => setEmissoresEstado('erro'));
  }, []);

  useEffect(() => {
    const load = () => {
      setAdminCarteira(store.getCurrentUser()?.role === 'administrador');
      setUsers(store.getUsers());
      setEmpresas(store.getEmpresas());
    };
    load();
    window.addEventListener('cfDataChange', load);
    carregarEmissores();
    return () => window.removeEventListener('cfDataChange', load);
  }, [carregarEmissores]);

  // Lista unificada de empresas (BPO + Só Emissor) com status de procuração NFS-e
  const todasEmpresasUnificadas = useMemo(() => {
    const mapa = new Map<string, EmpresaEmissoraInfo>();
    for (const e of empresas) {
      mapa.set(e.id, {
        id: e.id,
        razaoSocial: e.razaoSocial,
        nomeFantasia: e.nomeFantasia || e.razaoSocial,
        cnpj: e.cnpj || '',
        tipo: e.tipo || 'empresa',
        nfseConfig: null,
      });
    }
    for (const em of emissoresTodos) {
      const atual = mapa.get(em.id);
      mapa.set(em.id, {
        id: em.id,
        razaoSocial: em.razaoSocial || atual?.razaoSocial || '',
        nomeFantasia: em.nomeFantasia || em.razaoSocial || atual?.nomeFantasia || '',
        cnpj: em.cnpj || atual?.cnpj || '',
        tipo: em.tipo || atual?.tipo || 'empresa',
        nfseConfig: em.nfseConfig ?? atual?.nfseConfig ?? null,
      });
    }
    return Array.from(mapa.values()).sort((a, b) =>
      (a.nomeFantasia || a.razaoSocial).localeCompare(b.nomeFantasia || b.razaoSocial)
    );
  }, [empresas, emissoresTodos]);

  const ehUsuarioEmissorNfse = (u: User): boolean => {
    if (u.role !== 'cliente') return false;
    if ((u.allowedRoutes || []).includes(ROTA_CLIENTE_NFSE)) return true;
    const vinculadas = todasEmpresasUnificadas.filter(e => u.empresaIds?.includes(e.id));
    return vinculadas.some(e => e.tipo === TIPO_EMPRESA_SO_EMISSOR || emiteViaProcuracao(e.nfseConfig));
  };

  const openNew = (modoInicial: ModoCliente = 'bpo') => {
    setEdit(null);
    setModoCliente(modoInicial);
    setBuscaEmpresa('');
    setFiltroEmpresa(modoInicial === 'nfse' ? 'procuracao' : 'todas');
    setCredencialRecente(null);
    setCliModoCobranca('trial_7d');
    setCliValorMensal('149,90');
    setCliValorAnual('');
    setConsConsorciadora('');
    setConsPapel('vendedor');
    setConsGestorId('');
    setConsVendedoresIds([]);
    fetch('/api/consorcio/perfil-usuario')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (Array.isArray(d?.perfis)) setPerfisConsorcio(d.perfis);
      })
      .catch(() => {});
    const rotasIniciais =
      modoInicial === 'nfse'
        ? [ROTA_CLIENTE_NFSE]
        : modoInicial === 'obras'
        ? [ROTA_SOMENTE_OBRAS, '/cliente/obras']
        : modoInicial === 'agro'
        ? [ROTA_SOMENTE_AGRO, '/cliente/agro']
        : modoInicial === 'clinica'
        ? [ROTA_SOMENTE_CLINICA, '/cliente/clinica', '/cliente/whatsapp', '/cliente/nfse']
        : modoInicial === 'consorcio'
        ? [ROTA_SOMENTE_CONSORCIO, '/cliente/consorcio', '/cliente/whatsapp', '/cliente/nfse']
        : modoInicial === 'obras_agro'
        ? [ROTA_SOMENTE_OBRAS, ROTA_SOMENTE_AGRO, '/cliente/obras', '/cliente/agro']
        : ['/cliente/dashboard2'];
    setForm({
      role: 'cliente',
      empresaIds: [],
      allowedRoutes: rotasIniciais,
      newPassword: modoInicial === 'bpo' ? '' : gerarSenhaSugerida(),
    });
    setShowModal(true);
  };

  const openEdit = (u: User) => {
    setEdit(u);
    const isNfse = ehUsuarioEmissorNfse(u);
    const isObras = u.role === 'cliente' && ehSomenteObras(u.allowedRoutes);
    const isAgro = u.role === 'cliente' && ehSomenteAgro(u.allowedRoutes);
    const isClinica = u.role === 'cliente' && ehSomenteClinica(u.allowedRoutes);
    const isConsorcio = u.role === 'cliente' && ehSomenteConsorcio(u.allowedRoutes);
    const isObrasAgro = u.role === 'cliente' && !isObras && !isAgro && !isClinica && !isConsorcio && ehSomenteObrasOuAgro(u.allowedRoutes);
    const modoEdit: ModoCliente = isNfse
      ? 'nfse'
      : isObras
      ? 'obras'
      : isAgro
      ? 'agro'
      : isClinica
      ? 'clinica'
      : isConsorcio
      ? 'consorcio'
      : isObrasAgro
      ? 'obras_agro'
      : 'bpo';
    setModoCliente(modoEdit);
    setBuscaEmpresa('');
    setFiltroEmpresa(isNfse ? 'procuracao' : 'todas');
    setCredencialRecente(null);
    setCliModoCobranca('trial_7d');
    setCliValorMensal('149,90');
    setCliValorAnual('');
    setConsConsorciadora('');
    setConsPapel('vendedor');
    setConsGestorId('');
    setConsVendedoresIds([]);
    fetch(`/api/consorcio/perfil-usuario?userId=${encodeURIComponent(u.id)}`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (Array.isArray(d?.perfis)) setPerfisConsorcio(d.perfis);
        if (d?.perfil) {
          setConsConsorciadora(String(d.perfil.consorciadoraNome || ''));
          setConsPapel(d.perfil.papelUsuario === 'gestor' ? 'gestor' : 'vendedor');
          setConsGestorId(String(d.perfil.gestorUserId || ''));
        }
        if (Array.isArray(d?.vendedoresVinculados)) {
          setConsVendedoresIds(d.vendedoresVinculados);
        }
      })
      .catch(() => {});
    if (ehSomenteClinica(u.allowedRoutes)) {
      fetch(`/api/financas-pessoais/clinica/assinatura?userId=${encodeURIComponent(u.id)}`)
        .then(r => (r.ok ? r.json() : null))
        .then(d => {
          const st = d?.assinatura;
          if (!st) return;
          setCliModoCobranca(
            st.bloqueado || st.status === 'suspenso' || st.status === 'expirado'
              ? 'aguardando_pagamento'
              : st.plano === 'cortesia'
                ? 'cortesia'
                : 'trial_7d'
          );
          if (st.valorMensal > 0) setCliValorMensal(String(st.valorMensal).replace('.', ','));
          if (st.valorAnual > 0) setCliValorAnual(String(st.valorAnual).replace('.', ','));
        })
        .catch(() => {});
    }
    setForm({ ...u, newPassword: '', allowedRoutes: u.allowedRoutes || [] });
    setShowModal(true);
  };

  const toggleEmpresa = (id: string) => {
    const ids = form.empresaIds || [];
    const selecionando = !ids.includes(id);
    const novasEmpresas = selecionando ? [...ids, id] : ids.filter(x => x !== id);
    const emp = todasEmpresasUnificadas.find(e => e.id === id);

    setForm(f => ({
      ...f,
      empresaIds: novasEmpresas,
      // Se estiver criando cliente de NFS-e e o nome ainda estiver em branco, sugere o nome da empresa
      name: (!f.name?.trim() && selecionando && form.role === 'cliente' && emp)
        ? (emp.nomeFantasia || emp.razaoSocial)
        : f.name,
    }));
  };

  const toggleRoute = (route: string) => {
    const routes = form.allowedRoutes || [];
    setForm(f => ({
      ...f,
      allowedRoutes: routes.includes(route) ? routes.filter(x => x !== route) : [...routes, route],
    }));
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setRawImageData(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!form.name?.trim() || !form.email?.trim()) {
      toast.error('Preencha nome e e-mail.');
      return;
    }
    if (!edit && !form.newPassword?.trim()) {
      toast.error('Informe uma senha para o novo usuário.');
      return;
    }
    const emailNormalizado = form.email.trim().toLowerCase();
    const donoDoEmail = users.find(x => x.id !== edit?.id && x.email.trim().toLowerCase() === emailNormalizado);
    if (donoDoEmail) {
      toast.error(`Este e-mail já é de ${donoDoEmail.name}. Edite esse usuário para vincular mais empresas.`);
      return;
    }

    const rotasFinais = form.role === 'administrador'
      ? undefined
      : form.role === 'cliente' && modoCliente === 'nfse'
        ? [ROTA_CLIENTE_NFSE]
        : form.role === 'cliente' && modoCliente === 'obras'
        ? [ROTA_SOMENTE_OBRAS, '/cliente/obras']
        : form.role === 'cliente' && modoCliente === 'agro'
        ? [ROTA_SOMENTE_AGRO, '/cliente/agro']
        : form.role === 'cliente' && modoCliente === 'clinica'
        ? [ROTA_SOMENTE_CLINICA, '/cliente/clinica', '/cliente/whatsapp', '/cliente/nfse']
        : form.role === 'cliente' && modoCliente === 'consorcio'
        ? [ROTA_SOMENTE_CONSORCIO, '/cliente/consorcio', '/cliente/whatsapp', '/cliente/nfse']
        : form.role === 'cliente' && modoCliente === 'obras_agro'
        ? [ROTA_SOMENTE_OBRAS, ROTA_SOMENTE_AGRO, '/cliente/obras', '/cliente/agro']
        : (form.allowedRoutes || []).filter(r => r !== ROTA_CLIENTE_NFSE);

    const exigeEmpresa =
      form.role !== 'administrador' &&
      !(form.role === 'cliente' && ['obras', 'agro', 'clinica', 'consorcio', 'obras_agro'].includes(modoCliente)) &&
      !ehUsuarioStandaloneSemEmpresa(rotasFinais) &&
      !ehSomenteObrasOuAgro(rotasFinais);

    if (exigeEmpresa && (!form.empresaIds || form.empresaIds.length === 0)) {
      toast.error('Selecione pelo menos uma empresa vinculada para este usuário.');
      return;
    }

    const senhaPlana = form.newPassword?.trim() || '';
    const u: User = {
      id: edit?.id || uid(),
      name: form.name.trim(),
      email: emailNormalizado,
      password: senhaPlana ? hashPassword(senhaPlana) : (edit?.password || ''),
      role: (form.role || 'cliente') as any,
      empresaIds: form.role === 'administrador' ? [] : (form.empresaIds || []),
      receberEmailDiario: !!form.receberEmailDiario,
      phone: form.phone || '',
      avatarData: form.avatarData,
      allowedRoutes: rotasFinais,
      createdAt: edit?.createdAt || new Date().toISOString(),
    };

    setSalvando(true);
    try {
      // Grava primeiro no PostgreSQL: é de lá que o login lê, e só confirma o que o servidor aceitou.
      const res = await fetch('/api/migrate-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collection: 'cf_users', data: [u] }),
      }).catch(() => null);
      const resposta = res?.ok ? await res.json().catch(() => null) : null;
      if (!resposta) {
        toast.error('Não foi possível gravar o usuário no servidor. Nada foi salvo; tente novamente.');
        return;
      }
      if (resposta.ignorados > 0) {
        toast.error('O servidor recusou este cadastro: seu perfil não tem permissão para este usuário ou para estas empresas.');
        return;
      }

      store.saveUser(u);
      setUsers(store.getUsers());

      if (ehSomenteClinica(rotasFinais)) {
        await fetch('/api/financas-pessoais/clinica/assinatura', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: u.id,
            email: u.email,
            modoCobranca: cliModoCobranca,
            valorMensal: cliValorMensal,
            valorAnual: cliValorAnual,
          }),
        }).catch(() => null);
      }

      if (ehSomenteConsorcio(rotasFinais)) {
        const resCons = await fetch('/api/consorcio/perfil-usuario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: u.id,
            email: u.email,
            phone: u.phone,
            senhaPlana: !edit ? senhaPlana : undefined,
            enviarBoasVindas: !edit,
            consorciadoraNome: consConsorciadora,
            papelUsuario: consPapel,
            gestorUserId: consPapel === 'vendedor' ? consGestorId : '',
            vendedoresVinculadosIds: consPapel === 'gestor' ? consVendedoresIds : undefined,
          }),
        }).catch(() => null);
        const consDados = resCons?.ok ? await resCons.json().catch(() => null) : null;
        if (consDados?.boasVindas) {
          const { whatsappEnviado, emailEnviado } = consDados.boasVindas;
          if (whatsappEnviado || emailEnviado) {
            const canais = [whatsappEnviado && 'WhatsApp', emailEnviado && 'e-mail'].filter(Boolean).join(' e ');
            toast.success(`Boas-vindas enviadas no ${canais} do consultor!`);
          }
        }
      }

      if (senhaPlana && u.role === 'cliente') {
        setCredencialRecente({ nome: u.name, email: u.email, senha: senhaPlana });
        toast.success('Usuário salvo! Copie os dados de acesso abaixo para enviar ao cliente.');
      } else {
        toast.success('Usuário salvo com sucesso!');
        setShowModal(false);
      }
    } finally {
      setSalvando(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmAsync('Excluir este usuário?'))) return;
    store.deleteUser(id);
    setUsers(store.getUsers());
  };

  const empresasFiltradasModal = useMemo(() => {
    const termo = buscaEmpresa.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return todasEmpresasUnificadas.filter(e => {
      // Sempre exibe as que já estão marcadas no formulário
      const jaMarcada = (form.empresaIds || []).includes(e.id);
      if (!jaMarcada) {
        if (filtroEmpresa === 'procuracao' && !emiteViaProcuracao(e.nfseConfig)) {
          return false;
        }
        if (filtroEmpresa === 'so_emissor' && e.tipo !== TIPO_EMPRESA_SO_EMISSOR) {
          return false;
        }
      }
      if (!termo) return true;
      return (
        e.razaoSocial.toLowerCase().includes(termo) ||
        e.nomeFantasia.toLowerCase().includes(termo) ||
        (!!digitos && e.cnpj.replace(/\D/g, '').includes(digitos))
      );
    });
  }, [todasEmpresasUnificadas, buscaEmpresa, filtroEmpresa, form.empresaIds]);

  const selecionadas = todasEmpresasUnificadas.filter(e => (form.empresaIds || []).includes(e.id));
  const selecionadasComEmissao = selecionadas.filter(e => emiteViaProcuracao(e.nfseConfig));
  const selecionadasSemEmissao = selecionadas.filter(e => !emiteViaProcuracao(e.nfseConfig));

  const filtered = users.filter(
    u => !search || u.name.toLowerCase().includes(search.toLowerCase()) || u.email.toLowerCase().includes(search.toLowerCase())
  );

  const copiarCredencial = async (cred: { nome: string; email: string; senha: string }) => {
    const origem = typeof window !== 'undefined' ? window.location.origin : '';
    const msg = [
      `Olá, *${cred.nome}*!`,
      `Seu acesso ao portal já está liberado:`,
      ``,
      `🔗 *Link:* ${origem}/login`,
      `📧 *E-mail:* ${cred.email}`,
      `🔑 *Senha:* ${cred.senha}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      toast.success('Dados de acesso copiados!');
    } catch {
      toast.error('Não foi possível copiar automaticamente.');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Usuários e Permissões</div>
          <div className="page-subtitle">{users.length} usuários cadastrados no sistema</div>
        </div>
        <div className="header-actions" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary"
            style={{ borderColor: '#b45309', color: 'var(--dk-tx-b45309, #b45309)', fontWeight: 600 }}
            onClick={() => openNew('obras')}
          >
            🧱 Novo Usuário Obras
          </button>
          <button
            className="btn btn-secondary"
            style={{ borderColor: '#15803d', color: 'var(--dk-tx-15803d, #15803d)', fontWeight: 600 }}
            onClick={() => openNew('agro')}
          >
            🌱 Novo Usuário Agro
          </button>
          <button
            className="btn btn-secondary"
            style={{ borderColor: '#600000', color: 'var(--dk-tx-600000, #600000)', fontWeight: 600 }}
            onClick={() => openNew('clinica')}
          >
            🩺 Novo Usuário Clínica
          </button>
          <button
            className="btn btn-secondary"
            style={{ borderColor: 'var(--green)', color: 'var(--green)', fontWeight: 600 }}
            onClick={() => openNew('nfse')}
          >
            Novo Cliente Emissor NFS-e
          </button>
          <button className="btn btn-primary" onClick={() => openNew('bpo')}>
            ＋ Novo Usuário
          </button>
        </div>
      </div>

      <div className="page-body">
        {adminCarteira && <TransferenciaConsorcio />}
        <div className="card card-sm" style={{ marginBottom: 20 }}>
          <div className="search-bar">
            <span>🔍</span>
            <input placeholder="Buscar por nome ou e-mail..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Usuário</th>
                  <th>E-mail</th>
                  <th>Perfil / Nível</th>
                  <th>Empresas / Telas</th>
                  <th>Cadastrado em</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(u => {
                  const initials = u.name.split(' ').map(w => w[0]).slice(0, 2).join('');
                  const emps = todasEmpresasUnificadas.filter(e => u.empresaIds?.includes(e.id));
                  const clienteNfse = ehUsuarioEmissorNfse(u);
                    const soObras = ehSomenteObras(u.allowedRoutes);
                  const soAgro = ehSomenteAgro(u.allowedRoutes);
                  const soClinica = ehSomenteClinica(u.allowedRoutes);
                  const soObrasAgro = !soObras && !soAgro && !soClinica && ehSomenteObrasOuAgro(u.allowedRoutes);

                  let roleText = clienteNfse && !soClinica
                    ? '🧾 Cliente — Emissor NFS-e'
                    : soClinica
                    ? '🩺 Cliente — Clínica (Whats + NFS-e)'
                    : soObras
                    ? '🧱 Cliente — Somente Obras'
                    : soAgro
                    ? '🌱 Cliente — Somente Agro'
                    : soObrasAgro
                    ? '🧱🌱 Cliente — Obras & Agro'
                    : '🏢 Cliente — Portal BPO';
                  let roleBadge = (clienteNfse && !soClinica) || soAgro ? 'badge-green' : soObras || soObrasAgro || soClinica ? 'badge-yellow' : 'badge-blue';
                  if (u.role === 'administrador') {
                    roleText = '💎 Administrador';
                    roleBadge = 'badge-green';
                  } else if (u.role === 'consultor') {
                    roleText = soClinica ? '🩺 Consultor — Clínica' : soObras ? '🧱 Consultor — Obras' : soAgro ? '🌱 Consultor — Agro' : '👔 Consultor';
                    roleBadge = 'badge-purple';
                  }

                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div className="user-avatar" style={{ width: 32, height: 32, fontSize: 14, position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {u.avatarData ? (
                              <img src={u.avatarData === '__PRUNED_IN_LOCAL_STAGE__' ? `/api/users/avatar?id=${u.id}` : u.avatarData} alt={u.name} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                            ) : (
                              initials
                            )}
                          </div>
                          <span style={{ fontWeight: 500 }}>{u.name}</span>
                        </div>
                      </td>
                      <td style={{ fontSize: 14.5, color: 'var(--text-secondary)' }}>{u.email}</td>
                      <td>
                        <span className={`badge ${roleBadge}`}>
                          {roleText}
                        </span>
                      </td>
                      <td style={{ fontSize: 14, maxWidth: 340 }}>
                        {u.role === 'administrador' && (
                          <span style={{ color: 'var(--accent)', fontWeight: 600 }}>Acesso Total (Todas as Telas e Empresas)</span>
                        )}
                        {u.role === 'consultor' && (
                          <div>
                            <strong style={{ display: 'block', marginBottom: 2 }}>Telas permitidas ({u.allowedRoutes?.length || 0}):</strong>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginBottom: 6 }}>
                              {(u.allowedRoutes || ['/consultor/dashboard']).map(r => {
                                const screen = AVAILABLE_SCREENS.find(s => s.route === r);
                                return (
                                  <span key={r} className="badge badge-gray" style={{ fontSize: 12.5 }}>
                                    {screen?.label.split(' ')[1] || r.split('/').pop()}
                                  </span>
                                );
                              })}
                            </div>
                            <strong style={{ display: 'block', marginBottom: 2 }}>Empresas:</strong>
                            {emps.length === 0 ? <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Nenhuma (Sem acesso)</span> : emps.map(e => (
                              <span key={e.id} className="badge badge-gray" style={{ marginRight: 4, fontSize: 12.5 }}>{e.nomeFantasia}</span>
                            ))}
                          </div>
                        )}
                        {u.role === 'cliente' && (
                          <div>
                            {clienteNfse ? (
                              <div style={{ marginBottom: 6 }}>
                                <span className="badge badge-green" style={{ fontSize: 12.5 }}>
                                  Acesso direto ao Emissor Nacional de NFS-e
                                </span>
                              </div>
                            ) : (
                              <>
                                <strong style={{ display: 'block', marginBottom: 2 }}>Telas permitidas ({u.allowedRoutes?.length || 0}):</strong>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2, marginBottom: 6 }}>
                                  {(!u.allowedRoutes || u.allowedRoutes.length === 0) ? (
                                    <span className="badge badge-gray" style={{ fontSize: 12.5 }}>Acesso Total (Antigo)</span>
                                  ) : u.allowedRoutes.map(r => {
                                    const screen = AVAILABLE_CLIENT_SCREENS.find(s => s.route === r);
                                    return (
                                      <span key={r} className="badge badge-gray" style={{ fontSize: 12.5 }}>
                                        {screen?.label.split(' ')[1] || r.split('/').pop()}
                                      </span>
                                    );
                                  })}
                                </div>
                              </>
                            )}
                            <strong style={{ display: 'block', marginBottom: 2 }}>Empresas vinculadas:</strong>
                            {emps.length === 0 ? (
                              ehSomenteObrasOuAgro(u.allowedRoutes) || ehUsuarioStandaloneSemEmpresa(u.allowedRoutes) ? (
                                <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Módulo independente (sem empresa ERP)</span>
                              ) : (
                                <span style={{ color: 'var(--red)', fontSize: 13 }}>Nenhuma empresa vinculada</span>
                              )
                            ) : emps.map(e => (
                              <span key={e.id} className="badge badge-gray" style={{ marginRight: 4, marginBottom: 2, fontSize: 12.5 }}>
                                {e.nomeFantasia || e.razaoSocial}{e.cnpj ? ` (${e.cnpj})` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 14, color: 'var(--text-muted)' }}>{new Date(u.createdAt).toLocaleDateString('pt-BR')}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button className="btn btn-ghost btn-sm btn-icon" onClick={() => openEdit(u)} title="Editar usuário"><IcoPencil size={16} strokeWidth={2} aria-hidden /></button>
                          <button className="btn btn-danger btn-sm btn-icon" onClick={() => handleDelete(u.id)} title="Excluir usuário"><IcoTrash2 size={16} strokeWidth={2} aria-hidden /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {showModal && (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal modal-lg" style={{ maxWidth: 820, maxHeight: '92vh', overflowY: 'auto' }}>
            <div className="modal-header">
              <h2 className="modal-title">
                {edit
                  ? 'Editar Usuário e Permissões'
                  : form.role === 'cliente' && modoCliente === 'nfse'
                    ? 'Novo Login de Cliente — Emissor de NFS-e'
                    : form.role === 'cliente' && modoCliente === 'obras'
                    ? 'Novo Usuário — Somente Controle de Obras'
                    : form.role === 'cliente' && modoCliente === 'agro'
                    ? 'Novo Usuário — Somente Controle Agro & LCDPR'
                    : form.role === 'cliente' && modoCliente === 'clinica'
                    ? 'Novo Usuário — Somente Clínicas & Pacientes'
                    : form.role === 'cliente' && modoCliente === 'obras_agro'
                    ? 'Novo Usuário — Obras & Agro'
                    : 'Novo Usuário'}
              </h2>
              <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            </div>

            {credencialRecente && (
              <div style={{
                background: 'rgba(34,197,94,0.1)',
                border: '1px solid rgba(34,197,94,0.4)',
                borderRadius: 10,
                padding: 14,
                marginBottom: 16,
              }}>
                <div style={{ fontWeight: 700, color: 'var(--green)', fontSize: 15, marginBottom: 6 }}>
                  Acesso criado com sucesso!
                </div>
                <div style={{ fontSize: 14, marginBottom: 10, fontFamily: 'monospace' }}>
                  <strong>E-mail:</strong> {credencialRecente.email} &nbsp;|&nbsp; <strong>Senha:</strong> {credencialRecente.senha}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => copiarCredencial(credencialRecente)}>
                    Copiar mensagem para enviar ao cliente
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowModal(false)}>
                    Fechar janela
                  </button>
                </div>
              </div>
            )}

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Perfil de Acesso</label>
                <select
                  className="form-control"
                  value={form.role || 'cliente'}
                  onChange={e => setForm(f => ({ ...f, role: e.target.value as any }))}
                >
                  <option value="cliente">Cliente (Emissor NFS-e ou Portal BPO)</option>
                  <option value="consultor">Consultor (Equipe do Escritório)</option>
                  <option value="administrador">Administrador (Acesso Total)</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">{edit ? 'Nova Senha (deixe vazio para manter)' : 'Senha Inicial *'}</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    className="form-control"
                    style={{ fontFamily: 'monospace', fontWeight: 600 }}
                    placeholder={edit ? 'Manter senha atual' : 'Digite ou gere ao lado'}
                    value={form.newPassword || ''}
                    onChange={e => setForm(f => ({ ...f, newPassword: e.target.value }))}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ whiteSpace: 'nowrap', padding: '0 10px', fontSize: 14 }}
                    onClick={() => setForm(f => ({ ...f, newPassword: gerarSenhaSugerida() }))}
                  >
                    Gerar
                  </button>
                </div>
              </div>
            </div>

            {/* Seletor visual claro quando Perfil === Cliente */}
            {form.role === 'cliente' && (
              <div className="form-group" style={{ marginTop: 12 }}>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  O que este cliente vai acessar?
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 10, marginTop: 6 }}>
                  <div
                    onClick={() => {
                      setModoCliente('obras');
                      setFiltroEmpresa('todas');
                      setForm(f => ({
                        ...f,
                        allowedRoutes: [ROTA_SOMENTE_OBRAS, '/cliente/obras'],
                        newPassword: f.newPassword || (!edit ? gerarSenhaSugerida() : ''),
                      }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'obras' ? '#b45309' : 'var(--border-light)'}`,
                      background: modoCliente === 'obras' ? 'rgba(180,83,9,0.08)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'obras' ? 'var(--dk-tx-b45309, #b45309)' : 'var(--text-main)' }}>
                      🧱 Somente Controle de Obras
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      Acesso exclusivo a <strong>Obras, Etapas, Cotações e Orçamentos</strong>. Não acessa BPO nem Finanças Pessoais. Empresa vinculada opcional.
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      setModoCliente('agro');
                      setFiltroEmpresa('todas');
                      setForm(f => ({
                        ...f,
                        allowedRoutes: [ROTA_SOMENTE_AGRO, '/cliente/agro'],
                        newPassword: f.newPassword || (!edit ? gerarSenhaSugerida() : ''),
                      }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'agro' ? '#15803d' : 'var(--border-light)'}`,
                      background: modoCliente === 'agro' ? 'rgba(21,128,61,0.08)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'agro' ? 'var(--dk-tx-15803d, #15803d)' : 'var(--text-main)' }}>
                      🌱 Somente Controle Agro &amp; LCDPR
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      Acesso exclusivo a <strong>Safras, Plantio, Leite, Rebanho, Orçamentos e LCDPR</strong>. Não acessa BPO nem Finanças Pessoais. Empresa opcional.
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      setModoCliente('clinica');
                      setFiltroEmpresa('todas');
                      setForm(f => ({
                        ...f,
                        allowedRoutes: [ROTA_SOMENTE_CLINICA, '/cliente/clinica', '/cliente/whatsapp', '/cliente/nfse'],
                        newPassword: f.newPassword || (!edit ? gerarSenhaSugerida() : ''),
                      }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'clinica' ? '#600000' : 'var(--border-light)'}`,
                      background: modoCliente === 'clinica' ? 'rgba(96,0,0,0.06)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'clinica' ? 'var(--dk-tx-600000, #600000)' : 'var(--text-main)' }}>
                      🩺 Clínica (Pacientes, WhatsApp &amp; NFS-e)
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      Acesso exclusivo a <strong>Clínicas &amp; Pacientes</strong>, <strong>WhatsApp Próprio (Théo)</strong> e <strong>Emissão de NFS-e</strong> — sem Portal BPO ou outros módulos.
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      setModoCliente('consorcio');
                      setFiltroEmpresa('todas');
                      setForm(f => ({
                        ...f,
                        allowedRoutes: [ROTA_SOMENTE_CONSORCIO, '/cliente/consorcio', '/cliente/whatsapp', '/cliente/nfse'],
                        newPassword: f.newPassword || (!edit ? gerarSenhaSugerida() : ''),
                      }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'consorcio' ? '#a88948' : 'var(--border-light)'}`,
                      background: modoCliente === 'consorcio' ? 'rgba(168,137,72,0.10)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'consorcio' ? 'var(--dk-tx-8f6f2d, #8f6f2d)' : 'var(--text-main)' }}>
                      🏦 Assessor de Consórcios (Carteira, WhatsApp &amp; NFS-e)
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      Acesso exclusivo a <strong>Gestão de Consórcios</strong>, <strong>Disparo de Boletos</strong>, <strong>Zoe IA</strong>, <strong>WhatsApp Próprio</strong> e <strong>Emissão de NFS-e</strong> (somente da própria empresa vinculada).
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      setModoCliente('obras_agro');
                      setFiltroEmpresa('todas');
                      setForm(f => ({
                        ...f,
                        allowedRoutes: [ROTA_SOMENTE_OBRAS, ROTA_SOMENTE_AGRO, '/cliente/obras', '/cliente/agro'],
                        newPassword: f.newPassword || (!edit ? gerarSenhaSugerida() : ''),
                      }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'obras_agro' ? '#600000' : 'var(--border-light)'}`,
                      background: modoCliente === 'obras_agro' ? 'rgba(96,0,0,0.06)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'obras_agro' ? 'var(--dk-tx-600000, #600000)' : 'var(--text-main)' }}>
                      🧱🌱 Obras + Agro
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      Libera os dois módulos operacionais (Obras + Agro) em um só login, isolados do BPO e de Finanças Pessoais.
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      setModoCliente('nfse');
                      setFiltroEmpresa('procuracao');
                      setForm(f => ({ ...f, allowedRoutes: [ROTA_CLIENTE_NFSE] }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'nfse' ? 'var(--green)' : 'var(--border-light)'}`,
                      background: modoCliente === 'nfse' ? 'rgba(34,197,94,0.08)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'nfse' ? 'var(--green)' : 'var(--text-main)' }}>
                      Somente Emissor de NFS-e
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      O cliente entra <strong>direto na tela de emissão de notas fiscais</strong> da empresa vinculada (usando a procuração do escritório), sem ver telas do BPO.
                    </div>
                  </div>

                  <div
                    onClick={() => {
                      setModoCliente('bpo');
                      setFiltroEmpresa('todas');
                      setForm(f => ({
                        ...f,
                        allowedRoutes: (f.allowedRoutes || []).filter(
                          r => r !== ROTA_CLIENTE_NFSE && r !== ROTA_SOMENTE_OBRAS && r !== ROTA_SOMENTE_AGRO
                        ),
                      }));
                    }}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: `2px solid ${modoCliente === 'bpo' ? 'var(--accent)' : 'var(--border-light)'}`,
                      background: modoCliente === 'bpo' ? 'var(--accent-glow)' : 'var(--bg-card2)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 15, color: modoCliente === 'bpo' ? 'var(--accent-light)' : 'var(--text-main)' }}>
                      Portal Financeiro BPO
                    </div>
                    <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.45 }}>
                      Para clientes de BPO Financeiro que acompanham Dashboard, Extrato, Lançamentos, Relatórios e Atas.
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="form-row" style={{ marginTop: 12 }}>
              <div className="form-group">
                <label className="form-label">Nome do Usuário / Cliente *</label>
                <input
                  className="form-control"
                  placeholder="Ex: João Silva ou Nome da Empresa"
                  value={form.name || ''}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div className="form-group">
                <label className="form-label">E-mail de Login *</label>
                <input
                  type="email"
                  className="form-control"
                  placeholder="cliente@empresa.com.br"
                  value={form.email || ''}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                />
              </div>
            </div>

            {((form.role === 'cliente' && modoCliente === 'clinica') ||
              (form.role === 'consultor' && (form.allowedRoutes || []).includes(ROTA_SOMENTE_CLINICA))) && (
              <div
                style={{
                  marginTop: 12,
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(96, 0, 0, 0.25)',
                  background: 'rgba(96, 0, 0, 0.04)',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--dk-tx-600000, #600000)', marginBottom: 8 }}>
                  💳 Assinatura &amp; Cobrança desta Clínica (Pix Sicoob / Cartão InfinitePay)
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Liberação inicial</label>
                    <select
                      className="form-control"
                      value={cliModoCobranca}
                      onChange={e => setCliModoCobranca(e.target.value as any)}
                    >
                      <option value="trial_7d">7 dias de Teste Grátis (depois pede Pix/Cartão)</option>
                      <option value="aguardando_pagamento">Cobrar 1º pagamento imediato no login (Paywall)</option>
                      <option value="cortesia">Cortesia / Ativo (365 dias sem cobrança)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Mensalidade personalizada (R$)</label>
                    <input
                      className="form-control"
                      placeholder="149,90"
                      value={cliValorMensal}
                      onChange={e => setCliValorMensal(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Anual personalizado (opcional)</label>
                    <input
                      className="form-control"
                      placeholder="Auto (20% OFF)"
                      value={cliValorAnual}
                      onChange={e => setCliValorAnual(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="form-row" style={{ marginTop: 12 }}>
              <div className="form-group" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                {!(form.role === 'cliente' && modoCliente === 'nfse') && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14.5, color: 'var(--text-main)', marginBottom: 8 }}>
                    <input
                      type="checkbox"
                      checked={!!form.receberEmailDiario}
                      onChange={e => setForm(f => ({ ...f, receberEmailDiario: e.target.checked }))}
                    />
                    Receber resumo financeiro diário por e-mail e WhatsApp
                  </label>
                )}
              </div>
              <div className="form-group">
                <label className="form-label">Telefone / WhatsApp (opcional)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="DDD + Número (apenas números)"
                  value={form.phone || ''}
                  onChange={e => setForm(f => ({ ...f, phone: e.target.value.replace(/\D/g, '') }))}
                />
              </div>
            </div>

            {/* Configuração Comercial — Consórcios (Consorciadora + Vendedor / Gestor) */}
            {((form.role === 'cliente' && modoCliente === 'consorcio') || ehSomenteConsorcio(form.allowedRoutes)) && (
              <div
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 12,
                  border: '1px solid rgba(168, 137, 72, 0.42)',
                  background: 'rgba(168, 137, 72, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary)' }}>
                  Vínculo Comercial · Consorciadora &amp; Hierarquia (Vendedor / Gestor)
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Consorciadora vinculada à venda *</label>
                    <input
                      className="form-control"
                      placeholder="Ex: Ademicon, Porto Seguro, Servopa, Rodobens, Sicredi"
                      value={consConsorciadora}
                      onChange={e => setConsConsorciadora(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Perfil do usuário</label>
                    <select
                      className="form-control"
                      value={consPapel}
                      onChange={e => setConsPapel(e.target.value === 'gestor' ? 'gestor' : 'vendedor')}
                    >
                      <option value="vendedor">Vendedor (carteira própria + Zoe no WhatsApp)</option>
                      <option value="gestor">Gestor (acompanha sua carteira + vendedores vinculados)</option>
                    </select>
                  </div>
                </div>

                {consPapel === 'vendedor' ? (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Vincular a um Gestor (opcional)</label>
                    <select
                      className="form-control"
                      value={consGestorId}
                      onChange={e => setConsGestorId(e.target.value)}
                    >
                      <option value="">Vendedor independente (sem gestor)</option>
                      {users
                        .filter(
                          uItem =>
                            uItem.id !== edit?.id &&
                            ehSomenteConsorcio(uItem.allowedRoutes) &&
                            perfisConsorcio.some(p => p.userId === uItem.id && p.papelUsuario === 'gestor')
                        )
                        .map(g => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.email})
                          </option>
                        ))}
                    </select>
                  </div>
                ) : (
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Vendedores vinculados a este Gestor</label>
                    {users.filter(uItem => uItem.id !== edit?.id && ehSomenteConsorcio(uItem.allowedRoutes)).length === 0 ? (
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                        Cadastre os usuários vendedores de Consórcio para vinculá-los a este Gestor.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {users
                          .filter(uItem => uItem.id !== edit?.id && ehSomenteConsorcio(uItem.allowedRoutes))
                          .map(vUser => {
                            const marcado = consVendedoresIds.includes(vUser.id);
                            return (
                              <label
                                key={vUser.id}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  padding: '6px 10px',
                                  borderRadius: 8,
                                  fontSize: 13,
                                  cursor: 'pointer',
                                  border: `1px solid ${marcado ? '#a88948' : 'var(--border-light)'}`,
                                  background: marcado ? 'rgba(168,137,72,0.16)' : 'var(--bg-card)',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={marcado}
                                  onChange={() =>
                                    setConsVendedoresIds(prev =>
                                      prev.includes(vUser.id) ? prev.filter(x => x !== vUser.id) : [...prev, vUser.id]
                                    )
                                  }
                                />
                                <span>{vUser.name}</span>
                              </label>
                            );
                          })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Seleção de Empresas Vinculadas com busca e filtro */}
            {(form.role === 'cliente' || form.role === 'consultor') && (
              <div className="form-group" style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                  <label className="form-label" style={{ fontWeight: 700, margin: 0 }}>
                    {form.role === 'cliente' && modoCliente === 'nfse'
                      ? '1️⃣ Selecione a(s) empresa(s) que este cliente poderá emitir NFS-e *'
                      : form.role === 'cliente' && ['obras', 'agro', 'clinica', 'obras_agro'].includes(modoCliente)
                      ? 'Empresas Vinculadas (opcional para usuário exclusivo de Obras / Agro / Clínica)'
                      : 'Empresas Vinculadas *'}
                  </label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'todas', label: `Todas (${todasEmpresasUnificadas.length})` },
                        {
                          id: 'procuracao',
                          label: `🧾 Com procuração ativa (${todasEmpresasUnificadas.filter(e => emiteViaProcuracao(e.nfseConfig)).length})`,
                        },
                        {
                          id: 'so_emissor',
                          label: `Só Emissor (${todasEmpresasUnificadas.filter(e => e.tipo === TIPO_EMPRESA_SO_EMISSOR).length})`,
                        },
                      ] as const
                    ).map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        className={`btn btn-sm ${filtroEmpresa === tab.id ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ fontSize: 13, padding: '3px 8px' }}
                        onClick={() => setFiltroEmpresa(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {emissoresEstado === 'erro' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 12px', marginBottom: 10, borderRadius: 8, background: 'rgba(245,158,11,0.14)', color: 'var(--dk-tx-f59e0b, #f59e0b)', fontSize: 14, fontWeight: 600 }}>
                    Não foi possível carregar as empresas com procuração. A lista abaixo está incompleta.
                    <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 13, padding: '3px 8px' }} onClick={carregarEmissores}>
                      Tentar de novo
                    </button>
                  </div>
                )}

                <div className="search-bar" style={{ marginBottom: 10 }}>
                  <span>🔍</span>
                  <input
                    placeholder="Filtrar empresa por razão social, nome fantasia ou CNPJ..."
                    value={buscaEmpresa}
                    onChange={e => setBuscaEmpresa(e.target.value)}
                  />
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                  gap: 8,
                  maxHeight: 240,
                  overflowY: 'auto',
                  padding: 10,
                  background: 'var(--bg-card2)',
                  borderRadius: 8,
                  border: '1px solid var(--border-light)',
                }}>
                  {empresasFiltradasModal.length === 0 ? (
                    <div style={{ gridColumn: '1 / -1', fontSize: 14, color: 'var(--text-muted)', padding: 8 }}>
                      {emissoresEstado === 'carregando'
                        ? 'Carregando empresas com procuração...'
                        : <>Nenhuma empresa encontrada neste filtro. Clique em &quot;Todas&quot; ou importe o CNPJ em <strong>NFS-e → Emissores por Procuração</strong>.</>}
                    </div>
                  ) : empresasFiltradasModal.map(e => {
                    const checked = (form.empresaIds || []).includes(e.id);
                    const soEmissor = e.tipo === TIPO_EMPRESA_SO_EMISSOR;
                    const situacao = situacaoProcuracao(e.nfseConfig);
                    // No cadastro de BPO, a situação só interessa quando a procuração muda o que o cliente acessa.
                    const mostrarSituacao = soEmissor || emiteViaProcuracao(e.nfseConfig) || (form.role === 'cliente' && modoCliente === 'nfse');
                    return (
                      <label
                        key={e.id}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: `1px solid ${checked ? 'var(--green)' : 'var(--border-light)'}`,
                          cursor: 'pointer',
                          background: checked ? 'rgba(34,197,94,0.1)' : 'var(--bg-base)',
                          fontSize: 14,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: checked ? 'var(--green)' : 'var(--text-main)' }}>
                          <input type="checkbox" checked={checked} onChange={() => toggleEmpresa(e.id)} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {e.nomeFantasia || e.razaoSocial}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 20, flexWrap: 'wrap' }}>
                          {e.cnpj && <span style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{e.cnpj}</span>}
                          {mostrarSituacao && <span className={`badge ${situacao.classe}`} style={{ fontSize: 11.5, padding: '1px 5px' }}>{situacao.texto}</span>}
                          {soEmissor && <span className="badge badge-gray" style={{ fontSize: 11.5, padding: '1px 5px' }}>Só emissor</span>}
                        </div>
                      </label>
                    );
                  })}
                </div>
                {form.role === 'cliente' && modoCliente === 'nfse' && emissoresEstado === 'ok' && selecionadasSemEmissao.length > 0 && (
                  <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: 'rgba(245,158,11,0.14)', color: 'var(--dk-tx-f59e0b, #f59e0b)', fontSize: 14, fontWeight: 600 }}>
                    Sem procuração ativa: {selecionadasSemEmissao.map(e => e.nomeFantasia || e.razaoSocial).join(', ')}. O cliente só emite por essas empresas depois que a procuração for confirmada.
                  </div>
                )}
                {form.role === 'cliente' && modoCliente === 'bpo' && emissoresEstado === 'ok' && selecionadasComEmissao.length > 0 && (
                  <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: 'rgba(245,158,11,0.14)', color: 'var(--dk-tx-f59e0b, #f59e0b)', fontSize: 14, fontWeight: 600 }}>
                    ⚠️ {selecionadasComEmissao.map(e => e.nomeFantasia || e.razaoSocial).join(', ')} tem procuração ativa: com esse vínculo, o cliente entra só na emissão de NFS-e e não vê as telas do Portal BPO.
                  </div>
                )}
                {form.role === 'cliente' && modoCliente === 'nfse' && (
                  <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 6 }}>
                    Dica: você também pode criar o login do cliente direto na tela de <strong>NFS-e → Login do Cliente</strong> ou em <strong>Emissores por Procuração</strong>.
                  </div>
                )}
              </div>
            )}

            {/* Customização baseada no tipo de acesso */}
            {form.role === 'administrador' && (
              <div style={{ marginTop: 16, padding: '16px', background: 'rgba(46, 204, 113, 0.05)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--green)' }}>
                <span style={{ fontSize: 16, marginRight: 8 }}>💎</span>
                <strong>Perfil Administrador:</strong> Este usuário terá acesso irrestrito a todas as empresas, configurações, geração de arquivos de remessa, relatórios e telas do sistema.
              </div>
            )}

            {(form.role === 'consultor' || (form.role === 'cliente' && modoCliente === 'bpo')) && (
              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Telas e Rotas Autorizadas (Selecione quais módulos o {form.role} poderá acessar)
                </label>

                {/* Escolha manual do painel inicial: por padrão o usuário vê os dois dashboards.
                    Ativando aqui, ele fica só no painel fiscal (o Dashboard Financeiro some do menu). */}
                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 14, fontWeight: 500,
                    border: `1px solid ${(form.allowedRoutes || []).includes(ROTA_SOMENTE_FISCAL) ? 'var(--accent)' : 'var(--border-light)'}`,
                    background: (form.allowedRoutes || []).includes(ROTA_SOMENTE_FISCAL) ? 'var(--accent-glow)' : 'transparent',
                    color: (form.allowedRoutes || []).includes(ROTA_SOMENTE_FISCAL) ? 'var(--accent-light)' : 'var(--text-secondary)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={(form.allowedRoutes || []).includes(ROTA_SOMENTE_FISCAL)}
                    onChange={() => toggleRoute(ROTA_SOMENTE_FISCAL)}
                  />
                  <span>🛡️ <strong>Somente Painel Fiscal</strong> — esconde o Dashboard Financeiro; o usuário abre direto no Dashboard 2 (Fiscal &amp; CNDs).</span>
                </label>

                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 14, fontWeight: 500,
                    border: `1px solid ${(form.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP) ? '#16a34a' : 'var(--border-light)'}`,
                    background: (form.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP) ? 'rgba(22, 163, 74, 0.12)' : 'transparent',
                    color: (form.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP) ? 'var(--dk-tx-15803d, #15803d)' : 'var(--text-secondary)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={(form.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP)}
                    onChange={() => {
                      const waRoute = form.role === 'cliente' ? '/cliente/whatsapp' : '/consultor/whatsapp';
                      const has = (form.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP);
                      const currentScope = (form.allowedRoutes || []).includes('wa-scope:individual')
                        ? 'wa-scope:individual'
                        : 'wa-scope:default';
                      setForm(f => ({
                        ...f,
                        allowedRoutes: has
                          ? (f.allowedRoutes || []).filter(r => r !== ROTA_SOMENTE_WHATSAPP && !r.startsWith('wa-scope:'))
                          : [ROTA_SOMENTE_WHATSAPP, waRoute, currentScope],
                      }));
                    }}
                  />
                  <span>💬 <strong>Somente WhatsApp (Atendente)</strong> — acesso exclusivo à tela de WhatsApp para responder clientes, sem acesso aos demais módulos.</span>
                </label>

                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 14, fontWeight: 500,
                    border: `1px solid ${(form.allowedRoutes || []).includes(ROTA_SOMENTE_OBRAS) ? '#b45309' : 'var(--border-light)'}`,
                    background: (form.allowedRoutes || []).includes(ROTA_SOMENTE_OBRAS) ? 'rgba(180, 83, 9, 0.1)' : 'transparent',
                    color: (form.allowedRoutes || []).includes(ROTA_SOMENTE_OBRAS) ? 'var(--dk-tx-b45309, #b45309)' : 'var(--text-secondary)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={(form.allowedRoutes || []).includes(ROTA_SOMENTE_OBRAS)}
                    onChange={() => {
                      const obraRoute = form.role === 'cliente' ? '/cliente/obras' : '/consultor/obras';
                      const has = (form.allowedRoutes || []).includes(ROTA_SOMENTE_OBRAS);
                      setForm(f => ({
                        ...f,
                        allowedRoutes: has
                          ? (f.allowedRoutes || []).filter(r => r !== ROTA_SOMENTE_OBRAS)
                          : [ROTA_SOMENTE_OBRAS, obraRoute],
                      }));
                    }}
                  />
                  <span>🧱 <strong>Somente Controle de Obras</strong> — acesso exclusivo ao Controle de Obras, Cotações e Orçamentos.</span>
                </label>

                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 14, fontWeight: 500,
                    border: `1px solid ${(form.allowedRoutes || []).includes(ROTA_SOMENTE_AGRO) ? '#15803d' : 'var(--border-light)'}`,
                    background: (form.allowedRoutes || []).includes(ROTA_SOMENTE_AGRO) ? 'rgba(21, 128, 61, 0.1)' : 'transparent',
                    color: (form.allowedRoutes || []).includes(ROTA_SOMENTE_AGRO) ? 'var(--dk-tx-15803d, #15803d)' : 'var(--text-secondary)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={(form.allowedRoutes || []).includes(ROTA_SOMENTE_AGRO)}
                    onChange={() => {
                      const agroRoute = form.role === 'cliente' ? '/cliente/agro' : '/consultor/agro';
                      const has = (form.allowedRoutes || []).includes(ROTA_SOMENTE_AGRO);
                      setForm(f => ({
                        ...f,
                        allowedRoutes: has
                          ? (f.allowedRoutes || []).filter(r => r !== ROTA_SOMENTE_AGRO)
                          : [ROTA_SOMENTE_AGRO, agroRoute],
                      }));
                    }}
                  />
                  <span>🌱 <strong>Somente Controle Agro &amp; LCDPR</strong> — acesso exclusivo a Safras, Orçamentos Agro, Rebanho, Leite e LCDPR.</span>
                </label>

                <label
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)', cursor: 'pointer', fontSize: 14, fontWeight: 500,
                    border: `1px solid ${(form.allowedRoutes || []).includes(ROTA_SOMENTE_CLINICA) ? '#600000' : 'var(--border-light)'}`,
                    background: (form.allowedRoutes || []).includes(ROTA_SOMENTE_CLINICA) ? 'rgba(96, 0, 0, 0.08)' : 'transparent',
                    color: (form.allowedRoutes || []).includes(ROTA_SOMENTE_CLINICA) ? 'var(--dk-tx-600000, #600000)' : 'var(--text-secondary)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={(form.allowedRoutes || []).includes(ROTA_SOMENTE_CLINICA)}
                    onChange={() => {
                      const has = (form.allowedRoutes || []).includes(ROTA_SOMENTE_CLINICA);
                      const rotasClinica =
                        form.role === 'cliente'
                          ? [ROTA_SOMENTE_CLINICA, '/cliente/clinica', '/cliente/whatsapp', '/cliente/nfse']
                          : [ROTA_SOMENTE_CLINICA, '/consultor/clinica', '/consultor/whatsapp', '/consultor/nfse'];
                      setForm(f => ({
                        ...f,
                        allowedRoutes: has
                          ? (f.allowedRoutes || []).filter(r => r !== ROTA_SOMENTE_CLINICA)
                          : rotasClinica,
                      }));
                    }}
                  />
                  <span>🩺 <strong>Somente Clínicas (Clínicas, WhatsApp e NFS-e)</strong> — acesso exclusivo a Pacientes/Agenda, WhatsApp Próprio (Théo) e Emissão de NFS-e.</span>
                </label>

                {((form.allowedRoutes || []).includes(ROTA_SOMENTE_WHATSAPP) ||
                  (form.allowedRoutes || []).includes('/consultor/whatsapp') ||
                  (form.allowedRoutes || []).includes('/cliente/whatsapp')) && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-light)',
                      background: 'var(--bg-card2)',
                      fontSize: 14,
                    }}
                  >
                    <div style={{ fontWeight: 600, marginBottom: 6, color: 'var(--text-primary)' }}>
                      Número de WhatsApp utilizado por este usuário:
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="wa-scope"
                          checked={!(form.allowedRoutes || []).includes('wa-scope:individual')}
                          onChange={() => {
                            setForm(f => ({
                              ...f,
                              allowedRoutes: [
                                ...(f.allowedRoutes || []).filter(r => !r.startsWith('wa-scope:')),
                                'wa-scope:default',
                              ],
                            }));
                          }}
                        />
                        <span>
                          <strong>Compartilhado da Equipe (Mesmo número)</strong> — vê todas as conversas, histórico, CRM e protocolos sem perder informações
                        </span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="radio"
                          name="wa-scope"
                          checked={(form.allowedRoutes || []).includes('wa-scope:individual')}
                          onChange={() => {
                            setForm(f => ({
                              ...f,
                              allowedRoutes: [
                                ...(f.allowedRoutes || []).filter(r => !r.startsWith('wa-scope:')),
                                'wa-scope:individual',
                              ],
                            }));
                          }}
                        />
                        <span>
                          <strong>Número Individual Próprio</strong> — conecta outro QR Code isolado só para este usuário
                        </span>
                      </label>
                    </div>
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, marginTop: 8, padding: '12px', background: 'var(--bg-card2)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-light)' }}>
                  {(form.role === 'consultor' ? AVAILABLE_SCREENS : AVAILABLE_CLIENT_SCREENS).map(screen => {
                    const checked = (form.allowedRoutes || []).includes(screen.route);
                    const isDashboard2 = screen.route.endsWith('/dashboard2');
                    return (
                      <label
                        key={screen.route}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '6px 10px',
                          borderRadius: 'var(--radius-sm)',
                          border: `1px solid ${checked || isDashboard2 ? 'var(--accent)' : 'var(--border-light)'}`,
                          cursor: isDashboard2 ? 'not-allowed' : 'pointer',
                          background: checked || isDashboard2 ? 'var(--accent-glow)' : 'transparent',
                          fontSize: 14,
                          color: checked || isDashboard2 ? 'var(--accent-light)' : 'var(--text-secondary)',
                          opacity: isDashboard2 ? 0.75 : 1,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked || isDashboard2}
                          disabled={isDashboard2}
                          onChange={() => toggleRoute(screen.route)}
                        />
                        {screen.label}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="form-row" style={{ marginTop: 14 }}>
              <div className="form-group">
                <label className="form-label">Foto do Usuário (opcional)</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="file" accept="image/*" onChange={handleAvatarChange} style={{ fontSize: 14 }} />
                  {form.avatarData && (
                    <img
                      src={form.avatarData === '__PRUNED_IN_LOCAL_STAGE__' && edit ? `/api/users/avatar?id=${edit.id}` : form.avatarData}
                      alt="Miniatura"
                      style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: '50%', border: '1px solid var(--border-light)' }}
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="form-actions" style={{ marginTop: 20 }}>
              <button className="btn btn-secondary" onClick={() => setShowModal(false)} disabled={salvando}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSave} disabled={salvando}>
                {salvando ? 'Salvando...' : '✓ Salvar Usuário'}
              </button>
            </div>
          </div>
        </div>
      )}
      {rawImageData && (
        <ImageCropper
          src={rawImageData}
          aspectRatio="circle"
          onCrop={(cropped) => {
            setForm(f => ({ ...f, avatarData: cropped }));
            setRawImageData(null);
          }}
          onCancel={() => setRawImageData(null)}
        />
      )}
    </>
  );
}
