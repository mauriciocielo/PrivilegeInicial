'use client';

import { useRef, useState } from 'react';
import { Users } from 'lucide-react';
import type { PerfilEquipe } from '../lib/consorcio-equipe';

type Membro = { id: string; nome: string; email: string; perfil: PerfilEquipe; ativo: boolean };
export default function ConsorcioEquipe({ titular }: { titular: boolean }) {
  const opcoes = <>
  <option value="relacionamento">Relacionamento</option>
  <option value="financeiro">Financeiro</option>
    {titular && <option value="administrador">Administrador</option>}
  </>;
  const modal = useRef<HTMLDialogElement>(null);
  const [membros, setMembros] = useState<Membro[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  async function executar(dados?: Record<string, unknown>) {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      const res = await fetch('/api/consorcio/equipe', dados ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados),
      } : { cache: 'no-store' });
      const d = await res.json();
      if (!res.ok || !Array.isArray(d.membros)) throw new Error(d.error || 'Não foi possível consultar a equipe.');
      setMembros(d.membros);
      if (dados) setAviso(dados.acao === 'criar' ? 'Login criado. Nenhuma mensagem foi enviada.' : 'Acesso atualizado.');
      return true;
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível atualizar os acessos.');
      return false;
    } finally { setOcupado(false); }
  }
  return <>
    <button type="button" className="btn btn-secondary" onClick={() => {
      modal.current?.showModal();
      void executar();
    }}><Users size={15} /> Equipe</button>
    <dialog ref={modal} aria-labelledby="equipe-titulo" onClose={() => modal.current?.querySelector('form')?.reset()}
      style={{ margin: 'auto', width: 'min(640px, 94vw)', maxHeight: '90dvh', overflowY: 'auto', padding: 22,
        color: 'var(--text-primary)', background: 'var(--bg-card, white)', border: '1px solid var(--border)', borderRadius: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
        <h2 id="equipe-titulo" style={{ fontSize: 19 }}>Equipe administrativa</h2>
        <button type="button" className="btn btn-secondary" onClick={() => modal.current?.close()}>Fechar</button>
      </div>
      <p style={{ fontSize: 14, lineHeight: 1.6, margin: '16px 0' }}>
        <strong>Relacionamento</strong> atende clientes e opera a carteira sem acesso a comissões, ranking ou NFS-e.
        <br /><strong>Financeiro</strong> tem acesso completo à operação, incluindo comissões e faturamento.
        <br /><strong>Administrador</strong> tem os mesmos acessos do Financeiro e gerencia os logins de Relacionamento e Financeiro.
        Só o titular gerencia administradores.
      </p>
      {membros.map(m => <div key={m.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center',
        borderTop: '1px solid var(--border)', padding: '12px 0', gap: 8 }}>
        <div style={{ flex: '1 1 170px', overflowWrap: 'anywhere' }}>
          <strong>{m.nome}</strong>{!m.ativo && ' · Suspenso'}<br /><small>{m.email}</small>
        </div>
        {!titular && m.perfil === 'administrador' ? <span>Administrador</span> : <>
        <select aria-label={'Perfil de ' + m.nome} className="form-control" style={{ width: 'auto' }}
          disabled={ocupado} value={m.perfil} onChange={e => {
            const perfil = e.target.value;
            if (perfil === 'administrador' && !window.confirm('Liberar gestão da equipe, comissões e faturamento para ' + m.nome + '?')) return;
            if (perfil === 'financeiro' && !window.confirm('Liberar comissões e faturamento para ' + m.nome + '?')) return;
            void executar({ acao: 'alterar', id: m.id, perfil });
          }}>{opcoes}</select>
        <button className="btn btn-secondary" disabled={ocupado} type="button"
          onClick={() => executar({ acao: m.ativo ? 'suspender' : 'reativar', id: m.id })}>
          {m.ativo ? 'Suspender' : 'Reativar'}
        </button>
        </>}
      </div>)}
      <form style={{ display: 'grid', gap: 12, marginTop: 16 }} onSubmit={async e => {
        e.preventDefault();
        const form = e.currentTarget;
        if (await executar({ ...Object.fromEntries(new FormData(form)), acao: 'criar' })) form.reset();
      }}>
        <h3 style={{ fontSize: 16 }}>Novo acesso</h3>
        <label>Nome<input className="form-control" name="nome" required maxLength={150} /></label>
        <label>E-mail de acesso<input className="form-control" name="email" type="email" required autoComplete="off" /></label>
        <label>Senha (mínimo de 12 caracteres)<input className="form-control" name="senha" type="password"
          required minLength={12} autoComplete="new-password" /></label>
        <label>Perfil<select className="form-control" name="perfil">{opcoes}</select></label>
        <button className="btn btn-primary" disabled={ocupado}>{ocupado ? 'Aguarde…' : 'Criar acesso'}</button>
      </form>
      {erro && <p role="alert" style={{ color: 'var(--red)' }}>{erro}</p>}
      {aviso && <p role="status">{aviso}</p>}
    </dialog>
  </>;
}
