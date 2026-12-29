'use client';
import { useEffect, useState } from 'react';
import { fmt } from '../lib/reports';
import { podeRetomar, type EstadoItem, type LoteSalvo, type ResumoLote } from '../lib/nfse/lote-persistido';

const titulo: Record<EstadoItem, string> = {
  pendente: 'Pendente', enviando: 'Aguardando resposta', incerta: 'Sem confirmação',
  rejeitada: 'Rejeitada', autorizada: 'Autorizada', cancelada: 'Cancelada', revisar: 'Rascunho alterado',
};

export default function NfseHistoricoLotes({ empresaId, ambiente, revisao, ocupado, retomar }: {
  empresaId: string; ambiente: string; revisao: number; ocupado: boolean;
  retomar: (lote: LoteSalvo) => void;
}) {
  const [consulta, setConsulta] = useState({ lote: '', vez: 0 });
  const [lista, setLista] = useState<ResumoLote[]>([]);
  const [atual, setAtual] = useState<LoteSalvo | null>(null);
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(true);
  const [filtro, setFiltro] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    setLendo(true);
    setErro('');
    fetch('/api/nfse/lotes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
      body: JSON.stringify({ empresaId, ambiente, acao: 'consultar', lote: consulta.lote }),
    }).then(async res => {
      const d = await res.json();
      if (!res.ok || !Array.isArray(d.lotes)) throw new Error();
      if (!abort.signal.aborted) { setLista(d.lotes); setAtual(d.atual); }
    }).catch(() => {
      if (!abort.signal.aborted) setErro('Histórico indisponível. Consulte novamente antes de repetir um lote.');
    }).finally(() => { if (!abort.signal.aborted) setLendo(false); });
    return () => abort.abort();
  }, [empresaId, ambiente, consulta, revisao]);
  const atualizar = (lote = '') => { setFiltro(''); setConsulta(c => ({ lote, vez: c.vez + 1 })); };
  const itens = atual?.itens || [];
  const fila = itens.filter(podeRetomar);
  const emCurso = itens.some(i => i.estado === 'enviando');
  useEffect(() => {
    if (ocupado) return;
    const conferir = () => setConsulta(c => ({ ...c, vez: c.vez + 1 }));
    window.addEventListener('online', conferir);
    const timer = emCurso && !lendo ? window.setTimeout(conferir, 15000) : undefined;
    return () => {
      window.removeEventListener('online', conferir);
      window.clearTimeout(timer);
    };
  }, [ocupado, emCurso, lendo]);
  const autorizadas = itens.filter(i => i.estado === 'autorizada').length;
  const rejeitadas = itens.filter(i => i.estado === 'rejeitada').length;
  if (!erro && !atual) return null;
  return <section aria-label="Lotes de NFS-e" style={{ padding: 16, borderBottom: '1px solid var(--border)', background: 'var(--bg-card)' }}>
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <strong>Lotes de NFS-e</strong>
      {erro ? <span role="alert">{erro}</span> : <>
        <select aria-label="Escolher lote" disabled={ocupado || lendo} className="form-control" style={{ width: 'auto', maxWidth: '100%' }}
          value={atual?.id} onChange={e => atualizar(e.target.value)}>
          {lista.map(l => <option key={l.id} value={l.id}>{new Date(l.criado).toLocaleString('pt-BR')} · {l.total} notas</option>)}
        </select>
        <span>{autorizadas} autorizada{autorizadas === 1 ? '' : 's'} · {fila.length} pendente{fila.length === 1 ? '' : 's'} · {rejeitadas} rejeitada{rejeitadas === 1 ? '' : 's'}</span>
      </>}
      <button type="button" className="btn btn-secondary" disabled={ocupado || lendo} onClick={() => atualizar(atual?.id)}>Atualizar lote</button>
      {!erro && atual && fila.length > 0 && <button type="button" className="btn btn-primary"
        disabled={ocupado || lendo || emCurso} onClick={() => retomar(atual)}>Retomar {fila.length} pendente{fila.length === 1 ? '' : 's'}</button>}
    </div>
    {!erro && <>
      {emCurso && <p>Há uma transmissão em andamento. Se a conexão caiu, atualize o lote após cinco minutos.</p>}
      {fila.some(i => i.estado === 'incerta') && <p>Há respostas sem confirmação. Confira o ADN antes de retomar. O sistema reutiliza a DPS registrada.</p>}
      {rejeitadas > 0 && <p>Corrija as rejeitadas nos rascunhos. Elas ficam fora da retomada automática.</p>}
      <details style={{ marginTop: 10 }}>
        <summary style={{ cursor: 'pointer' }}>Histórico por nota</summary>
        <select aria-label="Filtrar histórico" className="form-control" style={{ width: 'auto', marginBlock: 8 }} value={filtro} onChange={e => setFiltro(e.target.value)}>
          <option value="">Todas as situações</option>
          {Object.entries(titulo).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <div style={{ maxHeight: 340, overflow: 'auto', overflowWrap: 'anywhere' }}>
          {itens.map((i, pos) => filtro && i.estado !== filtro ? null : <div key={i.nota.id} style={{ paddingBlock: 10, borderTop: '1px solid var(--border)' }}>
            <strong>{pos + 1}. {i.nota.tomadorRazaoSocial || 'Sem tomador'} · {fmt.currency(i.nota.valorServicos)}</strong>
            <div>{i.nota.dataCompetencia} · {titulo[i.estado]} {i.numero && `· NFS-e ${i.numero}`}</div>
            {i.historico.map((e,k) => <div key={k} style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {new Date(e.data).toLocaleString('pt-BR')} · {e.mensagem}
            </div>)}
          </div>)}
        </div>
      </details>
    </>}
  </section>;
}
