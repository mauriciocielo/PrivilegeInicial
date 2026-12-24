'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { store, PlanoConta, type TransactionPattern } from '../../../lib/store';
import { uid } from '../../../lib/store';
import { toast } from 'sonner';
import { confirmAsync } from '../../../components/ConfirmProvider';
import { ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight } from 'lucide-react';
import { Brain as IcoBrain } from 'lucide-react';
import { Pencil as IcoPencil, Trash2 as IcoTrash2 } from 'lucide-react';

export default function PlanoContasPage() {
  const [empresaId, setEmpresaId] = useState('e1');
  const [plano, setPlano] = useState<PlanoConta[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [edit, setEdit] = useState<PlanoConta | null>(null);
  const [form, setForm] = useState<Partial<PlanoConta>>({});
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'receita' | 'despesa' | 'transferencia'>('todos');
  const [search, setSearch] = useState('');

  // Estados de Mesclagem
  const [mergeSource, setMergeSource] = useState<PlanoConta | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [showMergeModal, setShowMergeModal] = useState(false);

  // Estados de Regras de IA
  const [activePageTab, setActivePageTab] = useState<'contas' | 'regras'>('contas');
  const [regras, setRegras] = useState<TransactionPattern[]>([]);
  const [showRegraModal, setShowRegraModal] = useState(false);
  const [regraForm, setRegraForm] = useState<Partial<TransactionPattern>>({});

  // Paginação — pagina por grupo principal (nível 1), preservando cada subárvore inteira.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Estado de Árvore Retrátil
  const [collapsedKeys, setCollapsedKeys] = useState<Record<string, boolean>>({});
  const toggleCollapse = (id: string) => {
    setCollapsedKeys(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const load = useCallback((eId: string) => {
    setEmpresaId(eId);
    setPlano(store.getPlanoContas(eId));
    setRegras(store.getTransactionPatterns(eId));
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem('cf_empresa_sel') || (store.getEmpresas()[0]?.id ?? '');
    load(saved);
    const handler = (e: Event) => load((e as CustomEvent).detail);
    const dataChangeHandler = () => {
      const current = sessionStorage.getItem('cf_empresa_sel') || (store.getEmpresas()[0]?.id ?? '');
      load(current);
    };
    window.addEventListener('empresaChange', handler);
    window.addEventListener('cfDataChange', dataChangeHandler);
    return () => {
      window.removeEventListener('empresaChange', handler);
      window.removeEventListener('cfDataChange', dataChangeHandler);
    };
  }, [load]);

  const handleSaveRegra = () => {
    if (!regraForm.pattern || !regraForm.categoryId) {
      toast.error('Preencha o termo da regra e selecione a categoria.');
      return;
    }
    const pt: TransactionPattern = {
      id: regraForm.id || 'pt_' + Math.random().toString(36).slice(2, 9),
      empresaId,
      pattern: regraForm.pattern!,
      categoryId: regraForm.categoryId!,
    };
    store.saveTransactionPattern(pt);
    setRegras(store.getTransactionPatterns(empresaId));
    setShowRegraModal(false);
    setRegraForm({});
  };

  const handleDeleteRegra = async (id: string) => {
    if (!(await confirmAsync('Deseja excluir esta regra de classificação automática?'))) return;
    store.deleteTransactionPattern(id);
    setRegras(store.getTransactionPatterns(empresaId));
  };
  
  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData('pc_sourceId', id);
  };
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = async (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = e.dataTransfer.getData('pc_sourceId');
    if (!sourceId || sourceId === targetId) return;

    const strList = store.getPlanoContas(empresaId);
    const src = strList.find(p => p.id === sourceId);
    const tgt = strList.find(p => p.id === targetId);

    if (src && tgt && src.nivel === tgt.nivel && src.parentId === tgt.parentId) {
      if (!(await confirmAsync(`Deseja alterar a ordem de [${src.codigo}] e [${tgt.codigo}]?`))) return;

      const codeSrc = src.codigo;
      const codeTgt = tgt.codigo;
      
      const updatedList = strList.map(p => {
        if (p.id === src.id) return { ...p, codigo: codeTgt };
        if (p.codigo.startsWith(codeSrc + '.')) return { ...p, codigo: p.codigo.replace(codeSrc + '.', codeTgt + '.') };
        if (p.id === tgt.id) return { ...p, codigo: codeSrc };
        if (p.codigo.startsWith(codeTgt + '.')) return { ...p, codigo: p.codigo.replace(codeTgt + '.', codeSrc + '.') };
        return p;
      });

      // Saving all directly avoids multiple UI delays
      updatedList.forEach(p => store.savePlanoConta(p));
      setPlano(store.getPlanoContas(empresaId));
    } else {
      toast.success('Só é possível reordenar contas do mesmo nível e grupo pai.');
    }
  };

  const openNew = (parent?: PlanoConta) => {
    setEdit(null);
    const nivelPai = parent ? parent.nivel + 1 : 1;
    const codigoPai = parent ? parent.codigo + '.' : '';
    setForm({
      tipo: parent?.tipo || 'receita',
      nivel: nivelPai,
      parentId: parent?.id,
      ativo: true,
      empresaId,
      codigo: codigoPai,
    });
    setShowModal(true);
  };

  const openEdit = (pc: PlanoConta) => {
    setEdit(pc);
    setForm({ ...pc });
    setShowModal(true);
  };

  const handleSave = () => {
    if (!form.codigo || !form.descricao) { toast.error('Preencha código e descrição.'); return; }
    const pc: PlanoConta = {
      id: edit?.id || uid(),
      codigo: form.codigo!,
      descricao: form.descricao!,
      tipo: form.tipo as 'receita' | 'despesa' | 'transferencia',
      nivel: form.nivel || 1,
      parentId: form.parentId,
      ativo: form.ativo !== false,
      empresaId,
      dreCategoria: form.dreCategoria,
    };
    store.savePlanoConta(pc);
    setPlano(store.getPlanoContas(empresaId));
    setShowModal(false);
  };

  const handleDelete = async (id: string) => {
    const children = plano.filter(p => p.parentId === id);
    if (children.length > 0) { toast.error('Não é possível excluir uma conta com subcategorias.'); return; }
    
    // Check if there are transactions associated
    const lancamentosDaConta = store.getLancamentos(empresaId).filter(l => l.planoContaId === id);
    if (lancamentosDaConta.length > 0) {
      if (!(await confirmAsync(`Existem ${lancamentosDaConta.length} lançamentos vinculados a esta conta. Se você excluí-la sem mesclar, os lançamentos ficarão órfãos. Deseja realmente excluir assim mesmo? (É recomendável usar o botão 🔄 Mesclar em vez disso)`))) return;
    } else {
      if (!(await confirmAsync('Excluir esta conta?'))) return;
    }

    store.deletePlanoConta(id);
    setPlano(store.getPlanoContas(empresaId));
  };

  const openMerge = (pc: PlanoConta) => {
    setMergeSource(pc);
    setMergeTargetId('');
    setShowMergeModal(true);
  };

  const handleMerge = async () => {
    if (!mergeSource) return;
    if (!mergeTargetId) { toast.error('Selecione para qual conta deseja transferir os lançamentos.'); return; }
    if (mergeSource.id === mergeTargetId) { toast.error('A conta destino não pode ser a mesma que a conta de origem.'); return; }

    const targetAccount = plano.find(p => p.id === mergeTargetId);
    if (!targetAccount) return;

    if (!(await confirmAsync(`Você está prestes a transferir todos os lançamentos vinculados a "${mergeSource.codigo} - ${mergeSource.descricao}" para "${targetAccount.codigo} - ${targetAccount.descricao}".\n\nA conta original "${mergeSource.descricao}" será EXCLUÍDA permanentemente após a transferência.\n\nDeseja continuar?`))) return;

    store.mergePlanoContas(empresaId, mergeSource.id, mergeTargetId);
    setPlano(store.getPlanoContas(empresaId));
    setShowMergeModal(false);
    setMergeSource(null);
  };

  const handleDeleteAll = async () => {
    if (!(await confirmAsync('ATENÇÃO: Você está prestes a excluir TODO o plano de contas desta empresa. Esta ação não pode ser desfeita e pode causar inconsistências se houver lançamentos vinculados. Deseja realmente excluir tudo?'))) return;
    store.deleteAllPlanoContas(empresaId);
    setPlano(store.getPlanoContas(empresaId));
  };

  const handleAutoDeduplicate = async () => {
    const grouped = plano.reduce((acc, pc) => {
      const key = `${pc.tipo}-${pc.descricao.trim().toLowerCase()}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(pc);
      return acc;
    }, {} as Record<string, PlanoConta[]>);

    const duplicates = Object.values(grouped).filter(g => g.length > 1);
    
    if (duplicates.length === 0) {
      toast.success('Nenhuma duplicata exata foi encontrada (contas com o exato mesmo nome e tipo).');
      return;
    }
    
    if (!(await confirmAsync(`Foram encontrados ${duplicates.length} grupos de categorias com nomes exatamente iguais. O sistema irá reclassificar todos os lançamentos para a versão original da categoria e excluir automaticamente as cópias duplicadas com trilha de auditoria. Deseja prosseguir com a correção profunda?`))) return;

    duplicates.forEach(group => {
      const sorted = group.sort((a,b) => a.id.localeCompare(b.id)); 
      const target = sorted[0];
      for (let i = 1; i < sorted.length; i++) {
        store.mergePlanoContas(empresaId, sorted[i].id, target.id);
      }
    });

    setPlano(store.getPlanoContas(empresaId));
    toast.success('✔ Limpeza automática concluída! As contas foram desduplicadas e os lançamentos reagrupados.');
  };

  const toggleAtivo = (pc: PlanoConta) => {
    store.savePlanoConta({ ...pc, ativo: !pc.ativo });
    setPlano(store.getPlanoContas(empresaId));
  };

  const filtered = plano.filter(p => {
    if (filtroTipo !== 'todos' && p.tipo !== filtroTipo) return false;
    if (search && !p.descricao.toLowerCase().includes(search.toLowerCase()) && !p.codigo.includes(search)) return false;
    return true;
  }).sort((a, b) => a.codigo.localeCompare(b.codigo));

  // Paginação por grupo principal — cada página mostra N grupos (nível 1) com toda a subárvore,
  // evitando renderizar milhares de linhas de uma vez sem quebrar a hierarquia pai/filho.
  const rootCodeOf = (codigo: string) => codigo.split('.')[0];
  const allRoots = useMemo(
    () => plano.filter(p => p.nivel === 1).sort((a, b) => a.codigo.localeCompare(b.codigo)),
    [plano]
  );
  const matchingRootCodes = useMemo(() => {
    const s = new Set<string>();
    filtered.forEach(pc => s.add(rootCodeOf(pc.codigo)));
    return s;
  }, [filtered]);
  const visibleRoots = useMemo(
    () => allRoots.filter(r => matchingRootCodes.has(r.codigo)),
    [allRoots, matchingRootCodes]
  );
  useEffect(() => { setPage(1); }, [filtroTipo, search, pageSize]);
  const totalPages = Math.max(1, Math.ceil(visibleRoots.length / pageSize));
  const pageSafe = Math.min(page, totalPages);
  const pagedRootCodes = useMemo(
    () => new Set(visibleRoots.slice((pageSafe - 1) * pageSize, pageSafe * pageSize).map(r => r.codigo)),
    [visibleRoots, pageSafe, pageSize]
  );
  const paginated = useMemo(
    () => filtered.filter(pc => pagedRootCodes.has(rootCodeOf(pc.codigo))),
    [filtered, pagedRootCodes]
  );

  const getNivelStyle = (nivel: number) => ({
    paddingLeft: `${(nivel - 1) * 20}px`,
    fontWeight: nivel === 1 ? 700 : nivel === 2 ? 600 : 400,
    fontSize: nivel === 1 ? '14px' : nivel === 2 ? '13px' : '12.5px',
    color: nivel === 1 ? 'var(--text-primary)' : nivel === 2 ? 'var(--text-primary)' : 'var(--text-secondary)',
  });

  const parents = plano.filter(p => p.nivel < 3);

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">Plano de Contas</div>
          <div className="page-subtitle">{plano.filter(p => p.ativo).length} contas ativas</div>
        </div>
        <div className="header-actions">
          <button className="btn btn-warning" style={{ marginRight: '8px' }} onClick={handleAutoDeduplicate}>Auto-Resolver Duplicadas</button>
          <button className="btn btn-danger" style={{ marginRight: '8px' }} onClick={handleDeleteAll}>Excluir Todo o Plano</button>
          <button className="btn btn-primary" onClick={() => openNew()}>＋ Nova Conta</button>
        </div>
      </div>

      <div className="page-body">
        {/* Abas Principais */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20, borderBottom: '1px solid var(--border-light)', paddingBottom: 10 }}>
          <button className={`btn ${activePageTab === 'contas' ? 'btn-primary' : 'btn-secondary'}`} style={{ fontSize: 14.5, padding: '6px 14px' }} onClick={() => setActivePageTab('contas')}>
            Estrutura de Contas
          </button>
          <button className={`btn ${activePageTab === 'regras' ? 'btn-primary' : 'btn-secondary'}`} style={{ fontSize: 14.5, padding: '6px 14px' }} onClick={() => setActivePageTab('regras')}>
            Regras de Classificação IA
          </button>
        </div>

        {activePageTab === 'contas' && (
          <>
            <div className="card card-sm" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <div className="tabs" style={{ margin: 0, border: 'none' }}>
                  {(['todos','receita','despesa','transferencia'] as const).map(t => (
                    <button key={t} className={`tab ${filtroTipo === t ? 'active' : ''}`} onClick={() => setFiltroTipo(t)} style={{ padding: '6px 14px' }}>
                      {t === 'todos' ? 'Todos' : t === 'receita' ? '↑ Receitas' : t === 'despesa' ? '↓ Despesas' : 'Transferências'}
                    </button>
                  ))}
                </div>
                <div className="search-bar">
                  <span>🔍</span>
                  <input placeholder="Buscar conta..." value={search} onChange={e => setSearch(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="card">
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Descrição</th>
                      <th>Tipo</th>
                      <th>Nível</th>
                      <th>Status</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      // We need collapsible state. Let's use a React state or local state. Since page.tsx is a client component, let's inject a state hook at the top, or track it in a state.
                      // Let's look at the top of the file to see how we define states.
                      // We will use standard React state defined at the top. Let's add expandedState tracker.
                      // We can check if any parent is collapsed to hide a child row.
                      return paginated.map(pc => {
                        // Check if parent is collapsed
                        const parentCollapsed = plano.some(p => {
                          if (p.nivel < pc.nivel && pc.codigo.startsWith(p.codigo + '.')) {
                            // If this parent exists and is collapsed
                            const isCollapsed = collapsedKeys[p.id];
                            if (isCollapsed) return true;
                          }
                          return false;
                        });

                        if (parentCollapsed) return null;

                        const hasChildren = plano.some(p => p.parentId === pc.id);
                        const isExpanded = !collapsedKeys[pc.id];

                        return (
                          <tr 
                            key={pc.id} 
                            style={{ opacity: pc.ativo ? 1 : 0.5, cursor: 'grab' }}
                            draggable
                            onDragStart={(e) => handleDragStart(e, pc.id)}
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, pc.id)}
                          >
                            <td style={{ fontFamily: 'monospace', fontSize: 14, color: 'var(--text-secondary)' }}>{pc.codigo}</td>
                            <td 
                              style={{ ...getNivelStyle(pc.nivel), cursor: 'pointer' }}
                              onClick={() => openEdit(pc)}
                              title="Clique para editar"
                            >
                              {pc.nivel > 1 && <span style={{ color: 'var(--border-light)', marginRight: 4 }}>{'└─'.padStart(pc.nivel * 2 - 2, '  ')}</span>}
                              {hasChildren && (
                                <button 
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    color: 'var(--text-secondary)',
                                    cursor: 'pointer',
                                    padding: '0 4px',
                                    marginRight: 4,
                                    fontSize: 12.5
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleCollapse(pc.id);
                                  }}
                                >
                                  {isExpanded ? '▼' : '▶'}
                                </button>
                              )}
                              {pc.descricao}
                            </td>
                            <td>
                              <span className={`badge ${pc.tipo === 'receita' ? 'badge-green' : pc.tipo === 'transferencia' ? 'badge-purple' : 'badge-red'}`}>
                                {pc.tipo === 'receita' ? '↑ Receita' : pc.tipo === 'transferencia' ? 'Transferência' : '↓ Despesa'}
                              </span>
                            </td>
                            <td style={{ fontSize: 14, color: 'var(--text-muted)' }}>Nível {pc.nivel}</td>
                            <td>
                              <span className={`badge ${pc.ativo ? 'badge-blue' : 'badge-gray'}`}>
                                {pc.ativo ? 'Ativo' : 'Inativo'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', gap: 4 }}>
                                {pc.nivel < 3 && (
                                  <button className="btn btn-secondary btn-sm" style={{ fontSize: 13, padding: '4px 8px' }} title="Nova Subconta" onClick={() => openNew(pc)}>+ Sub</button>
                                )}
                                <button className="btn btn-ghost btn-sm btn-icon" title="Editar" onClick={() => openEdit(pc)}><IcoPencil size={16} strokeWidth={2} aria-hidden /></button>
                                <button className="btn btn-ghost btn-sm btn-icon" title={pc.ativo ? 'Inativar' : 'Ativar'} onClick={() => toggleAtivo(pc)}>
                                  {pc.ativo ? '⏸️' : '▶️'}
                                </button>
                                <button className="btn btn-warning btn-sm" style={{ padding: '4px 8px', fontSize: 13, fontWeight: 600 }} title="Se a conta duplicou, clique aqui para despachar os lançamentos para a original" onClick={() => openMerge(pc)}>
                                  Resolver Duplicidade
                                </button>
                                <button className="btn btn-danger btn-sm btn-icon" title="Excluir" onClick={() => handleDelete(pc.id)}><IcoTrash2 size={16} strokeWidth={2} aria-hidden /></button>
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>

              {visibleRoots.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, padding: '14px 18px', borderTop: '1px solid var(--border-light)' }}>
                  <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                    Mostrando <strong style={{ color: 'var(--text-secondary)' }}>{(pageSafe - 1) * pageSize + 1}–{Math.min(pageSafe * pageSize, visibleRoots.length)}</strong> de <strong style={{ color: 'var(--text-secondary)' }}>{visibleRoots.length}</strong> grupos principais
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <select
                      className="form-control form-control-sm"
                      value={pageSize}
                      onChange={e => setPageSize(Number(e.target.value))}
                      style={{ width: 'auto', padding: '5px 8px', fontSize: 14 }}
                      title="Grupos principais por página"
                    >
                      {[5, 10, 20, 50].map(n => <option key={n} value={n}>{n} grupos / página</option>)}
                    </select>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button className="btn btn-ghost btn-sm btn-icon" disabled={pageSafe <= 1} onClick={() => setPage(1)} title="Primeira página">
                        <ChevronsLeft size={14} />
                      </button>
                      <button className="btn btn-ghost btn-sm btn-icon" disabled={pageSafe <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} title="Página anterior">
                        <ChevronLeft size={14} />
                      </button>
                      <span style={{ fontSize: 14, color: 'var(--text-secondary)', padding: '0 8px', minWidth: 90, textAlign: 'center' }}>
                        Página {pageSafe} de {totalPages}
                      </span>
                      <button className="btn btn-ghost btn-sm btn-icon" disabled={pageSafe >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} title="Próxima página">
                        <ChevronRight size={14} />
                      </button>
                      <button className="btn btn-ghost btn-sm btn-icon" disabled={pageSafe >= totalPages} onClick={() => setPage(totalPages)} title="Última página">
                        <ChevronsRight size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activePageTab === 'regras' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 14.5, color: 'var(--text-secondary)' }}>
                Regras automáticas aprendidas pelo sistema a partir dos seus lançamentos ou configuradas manualmente.
              </div>
              <button className="btn btn-primary btn-sm" onClick={() => { setRegraForm({}); setShowRegraModal(true); }}>
                ＋ Nova Regra Manual
              </button>
            </div>

            <div className="card">
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Padrão de Texto (Histórico)</th>
                      <th>Categoria Vinculada</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regras.length === 0 ? (
                      <tr>
                        <td colSpan={3}>
                          <div className="empty-state">
                            <div className="empty-state-icon"><IcoBrain size={20} strokeWidth={2} aria-hidden /></div>
                            <h3>Nenhuma regra configurada</h3>
                            <p>O sistema cria regras automaticamente quando você categoriza transações no OFX.</p>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      regras.map(r => {
                        const pc = plano.find(p => p.id === r.categoryId);
                        return (
                          <tr key={r.id}>
                            <td style={{ fontWeight: 600, fontFamily: 'monospace', color: 'var(--text-primary)' }}>{r.pattern}</td>
                            <td>
                              {pc ? (
                                <span className={`badge ${pc.tipo === 'receita' ? 'badge-green' : pc.tipo === 'transferencia' ? 'badge-purple' : 'badge-red'}`}>
                                  {pc.codigo} - {pc.descricao}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>Categoria não encontrada ({r.categoryId})</span>
                              )}
                            </td>
                            <td>
                              <button className="btn btn-danger btn-sm btn-icon" onClick={() => handleDeleteRegra(r.id)}><IcoTrash2 size={16} strokeWidth={2} aria-hidden /></button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      {showModal && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.target === e.currentTarget && setShowModal(false)}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">{edit ? 'Editar Conta' : 'Nova Conta'}</h2>
              <button className="modal-close" onClick={() => setShowModal(false)}>✕</button>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Código *</label>
                <input className="form-control" placeholder="Ex: 1.1.1" value={form.codigo||''} onChange={e=>setForm(f=>({...f,codigo:e.target.value}))} />
              </div>
              <div className="form-group">
                <label className="form-label">Tipo</label>
                <select className="form-control" value={form.tipo||'receita'} onChange={e=>setForm(f=>({...f,tipo:e.target.value as 'receita'|'despesa'|'transferencia'}))}>
                  <option value="receita">Receita</option>
                  <option value="despesa">Despesa</option>
                  <option value="transferencia">Transferência</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Descrição *</label>
              <input className="form-control" value={form.descricao||''} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nível</label>
                <select className="form-control" value={form.nivel||1} onChange={e=>setForm(f=>({...f,nivel:Number(e.target.value)}))}>
                  <option value={1}>1 — Grupo Principal</option>
                  <option value={2}>2 — Subgrupo</option>
                  <option value={3}>3 — Conta Analítica</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Conta Pai</label>
                <select className="form-control" value={form.parentId||''} onChange={e=>setForm(f=>({...f,parentId:e.target.value||undefined}))}>
                  <option value="">Nenhuma (raiz)</option>
                  {parents.map(p => <option key={p.id} value={p.id}>{p.codigo} - {p.descricao}</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Estrutura DRE (Classificação)</label>
              <select className="form-control" value={form.dreCategoria || ''} onChange={e=>setForm(f=>({...f,dreCategoria:e.target.value}))}>
                <option value="">Não classificado (Outros)</option>
                <option value="receita_vendas">Receita total de Vendas</option>
                <option value="impostos">Despesas com Impostos</option>
                <option value="cmv">CMV (Custo de Mercadoria)</option>
                <option value="despesas_fixas">Despesas Fixas</option>
                <option value="despesas_variaveis">Despesas Variáveis</option>
                <option value="despesas_pessoal">Despesas com Pessoal</option>
                <option value="despesas_bancarias">Despesas Bancárias</option>
                <option value="despesas_terceiros">Despesas com Terceiros</option>
              </select>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Selecione em qual linha do DRE Gerencial esta conta deve aparecer.
              </div>
            </div>

            <div className="form-actions">
              <button className="btn btn-secondary" onClick={() => setShowModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSave}>✓ Salvar</button>
            </div>
          </div>
        </div>
      )}
      {showRegraModal && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.target === e.currentTarget && setShowRegraModal(false)}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">Nova Regra de IA</h2>
              <button className="modal-close" onClick={() => setShowRegraModal(false)}>✕</button>
            </div>
            
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Termo / Histórico Bancário *</label>
              <input 
                className="form-control" 
                placeholder="Ex: POSTO IPIRANGA, MERCADINHO, PIX TRANSF..." 
                value={regraForm.pattern || ''} 
                onChange={e => setRegraForm(f => ({ ...f, pattern: e.target.value.toUpperCase() }))} 
              />
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                Ao importar um OFX, qualquer histórico que contenha este texto será sugerido para a categoria selecionada abaixo.
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label">Categoria Correspondente *</label>
              <select 
                className="form-control" 
                value={regraForm.categoryId || ''} 
                onChange={e => setRegraForm(f => ({ ...f, categoryId: e.target.value }))}
              >
                <option value="">Selecione...</option>
                {plano.filter(p => p.nivel === 3 && p.ativo).map(p => (
                  <option key={p.id} value={p.id}>{p.codigo} - {p.descricao} ({p.tipo === 'receita' ? 'Receita' : p.tipo === 'transferencia' ? 'Transferência' : 'Despesa'})</option>
                ))}
              </select>
            </div>

            <div className="form-actions">
              <button className="btn btn-secondary" onClick={() => setShowRegraModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleSaveRegra}>✓ Salvar Regra</button>
            </div>
          </div>
        </div>
      )}
      
      {showMergeModal && mergeSource && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={e => e.target === e.currentTarget && setShowMergeModal(false)}>
          <div className="modal">
            <div className="modal-header">
              <h2 className="modal-title">Mesclar Contas (Transferir Lançamentos)</h2>
              <button className="modal-close" onClick={() => setShowMergeModal(false)}>✕</button>
            </div>
            
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label" style={{ color: 'var(--text-danger)' }}>Conta Duplicada (A ser excluída):</label>
              <div style={{ padding: '10px 14px', background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: 6, fontWeight: 500 }}>
                {mergeSource.codigo} - {mergeSource.descricao}
              </div>
              <div style={{ fontSize: 14.5, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.5 }}>
                Os lançamentos desta conta serão reclassificados para a conta de destino, e em seguida esta cópia será apagada permanentemente.
                <div style={{ marginTop: 6, color: 'var(--green)', fontWeight: 600 }}>
                  ✓ Auditoria Ativa: Será gravado um log na observação de cada lançamento para você não perder qual era a categoria anterior dessa transferência em lote.
                </div>
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label" style={{ color: 'var(--text-primary)' }}>Transferir para (Conta Base):</label>
              <select 
                className="form-control" 
                value={mergeTargetId} 
                onChange={e => setMergeTargetId(e.target.value)}
              >
                <option value="">Selecione a conta correta...</option>
                {plano
                  .filter(p => p.id !== mergeSource.id && p.tipo === mergeSource.tipo)
                  .sort((a,b) => a.codigo.localeCompare(b.codigo))
                  .map(p => (
                    <option key={p.id} value={p.id}>{p.codigo} - {p.descricao} (Nível {p.nivel})</option>
                  ))
                }
              </select>
            </div>

            <div className="form-actions">
              <button className="btn btn-secondary" onClick={() => setShowMergeModal(false)}>Cancelar</button>
              <button className="btn btn-primary" onClick={handleMerge}>Transferir e Mesclar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
