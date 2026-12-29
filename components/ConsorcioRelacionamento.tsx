'use client';

import { useState } from 'react';
import { Cake, CalendarDays, MessageCircle, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { diaSP } from '../lib/consorcio-painel';
import { diasAteAniversario } from '../lib/consorcio-aniversarios';
import { normalizarTextoConsorcio, type ClienteConsorcioItem } from '../lib/consorcio-utils';
import s from './ConsorcioPainel.module.css';

type Cliente = ClienteConsorcioItem;
export default function ConsorcioRelacionamento({ clientes, atualizar, abrir }: {
  clientes: Cliente[];
  atualizar: (cliente: Cliente) => void;
  abrir: (chatId: string, texto: string) => void;
}) {
  const hoje = diaSP();
  const ano = Number(hoje.slice(0, 4));
  const [periodo, setPeriodo] = useState(hoje.slice(5, 7));
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState('');
  const [vendedor, setVendedor] = useState('');
  const [editor, setEditor] = useState<{ id: string; modo: 'data' | 'mensagem' }>();
  const [data, setData] = useState('');
  const [empresa, setEmpresa] = useState(false);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const vendedores = new Map(clientes.map(c => [c.vendedorId, c.vendedorNome || 'Carteira própria']));
  const base = clientes.filter(c => (!vendedor || c.vendedorId === vendedor) &&
    (!tipo || c.tipoAniversario === tipo) && normalizarTextoConsorcio(c.nome).includes(normalizarTextoConsorcio(busca)))
    .map(c => ({ c, dias: diasAteAniversario(c.aniversario || '', hoje) }));
  const opcoes = [
    { id: 'hoje', nome: 'Hoje', teste: (d: number) => d === 0 },
    { id: 'semana', nome: 'Próximos 7 dias', teste: (d: number) => d > 0 && d <= 7 },
    { id: 'revisar', nome: 'Sem data confirmada', teste: (d: number) => !Number.isFinite(d) },
  ];
  const filtro = opcoes.find(o => o.id === periodo);
  const lista = base.filter(({ c, dias }) => filtro ? filtro.teste(dias) : periodo === 'todos' || c.aniversario?.slice(5,7) === periodo)
    .sort((a,b) => (periodo === 'semana' ? a.dias - b.dias : (a.c.aniversario?.slice(5) || '99').localeCompare(b.c.aniversario?.slice(5) || '99')) || a.c.nome.localeCompare(b.c.nome));

  async function salvar(c: Cliente, marcar?: boolean) {
    setOcupado(true);
    try {
      const payload = marcar === undefined
        ? { acao: 'salvar_aniversario', data, tipo: empresa ? 'empresa' : 'pessoa' }
        : { acao: 'marcar_felicitacao', data: c.aniversario, marcado: marcar };
      const res = await fetch('/api/consorcio', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, clienteId: c.id }) });
      const r = await res.json();
      if (!res.ok) throw new Error(r.error);
      atualizar(marcar === undefined
        ? { ...c, aniversario: data, tipoAniversario: empresa ? 'empresa' : 'pessoa', felicitadoAno: c.aniversario === data ? c.felicitadoAno : 0 }
        : { ...c, felicitadoAno: marcar ? ano : 0 });
      setEditor(undefined);
      toast.success('Registro atualizado. Nenhuma mensagem foi enviada.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível salvar.'); }
    finally { setOcupado(false); }
  }

  async function preparar(c: Cliente) {
    if (!texto.trim() || ocupado) return;
    setOcupado(true);
    try {
      const res = await fetch('/api/whatsapp/chats', { method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-whatsapp-owner': 'consorcio' },
        body: JSON.stringify({ action: 'create_chat', phone: c.telefone, name: c.nome }) });
      const r = await res.json();
      if (!res.ok || !r.chat?.id) throw new Error(r.error || 'Conversa indisponível.');
      abrir(r.chat.id, texto.trim());
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível abrir o WhatsApp.'); }
    finally { setOcupado(false); }
  }

  return <section className={s.relations}>
    <div className={s.line}>
      <h2><Cake size={22}/> Aniversários</h2>
      <span>Felicitações manuais · {ano}</span>
    </div>
    <div className={s.pending}>
      {opcoes.map(o => <button key={o.id} aria-pressed={periodo === o.id} onClick={() => setPeriodo(o.id)}>
        <b>{base.filter(x => o.teste(x.dias)).length}</b>{o.nome}
      </button>)}
    </div>
    <div className={s.filters}>
      <label><input type="search" aria-label="Buscar cliente" placeholder="Buscar cliente" value={busca} onChange={e => { setBusca(e.target.value); setPeriodo('todos'); }}/></label>
      <select aria-label="Período" value={periodo} onChange={e => setPeriodo(e.target.value)}>
        <option value="todos">Todos os clientes</option>
        {opcoes.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
        {Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, '0')}>
          {new Date(2024,i,1).toLocaleDateString('pt-BR', { month: 'long' })}
        </option>)}
      </select>
      <select aria-label="Vendedor" value={vendedor} onChange={e => setVendedor(e.target.value)}>
        <option value="">Todos os vendedores</option>
        {[...vendedores].map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
      </select>
      <select aria-label="Tipo de aniversário" value={tipo} onChange={e => setTipo(e.target.value)}>
        <option value="">Pessoas e empresas</option><option value="pessoa">Pessoas</option><option value="empresa">Empresas</option>
      </select>
    </div>
    {!lista.length && <div className={s.empty}>Nenhum cliente neste período com os filtros atuais.</div>}
    {lista.map(({ c, dias }) => {
      const feito = c.felicitadoAno === ano;
      const telefoneValido = /^(55)?[1-9]\d\d{8,9}$/.test(c.telefone.replace(/\D/g, ''));
      return <article key={c.id}>
        <div className={s.line}>
          <strong><CalendarDays size={16}/> {c.aniversario ? c.aniversario.slice(5).split('-').reverse().join('/') : 'Sem data'} {dias === 0 && ' · Hoje'}</strong>
          <div className={s.contact}><strong>{c.nome}</strong><small>{c.tipoAniversario === 'empresa' ? 'Empresa' : 'Pessoa'} · {c.vendedorNome} · {c.telefone || 'Sem telefone'}</small></div>
          {feito && <span>Felicitado em {ano}</span>}
          {c.proprio && <>
            <button className="btn btn-secondary" disabled={ocupado} onClick={() => {
              setEditor({ id: c.id, modo: 'data' }); setData(c.aniversario || ''); setEmpresa(c.tipoAniversario === 'empresa');
            }}><Pencil size={14}/> Data</button>
            {c.aniversario && <>
              <button className="btn btn-secondary" disabled={ocupado} onClick={() => salvar(c,!feito)}>{feito ? 'Desfazer marcação' : 'Marcar como felicitado'}</button>
              <button className="btn btn-primary" disabled={!telefoneValido || ocupado} onClick={() => {
                setEditor({ id: c.id, modo: 'mensagem' });
                setTexto(c.tipoAniversario === 'empresa' ? `Parabéns à equipe da ${c.nome} por mais um ano de história! Desejo muito sucesso nesta nova etapa.` :
                  `Olá, ${c.nome.split(' ')[0]}! Feliz aniversário! Desejo muita saúde, alegria e realizações neste novo ciclo. Um abraço!`);
              }}><MessageCircle size={16}/> Preparar mensagem</button>
            </>}
          </>}
        </div>
        {editor?.id === c.id && <div className={s.editor}>
          {editor.modo === 'data' ? <>
            <label>Tipo<select className="form-control" value={empresa ? 'empresa' : 'pessoa'} onChange={e => setEmpresa(e.target.value === 'empresa')}>
              <option value="pessoa">Pessoa</option><option value="empresa">Empresa</option></select></label>
            <label>{empresa ? 'Data de fundação' : 'Nascimento'}<input className="form-control" type="date" max={hoje} value={data} onChange={e => setData(e.target.value)}/></label>
            <button className="btn btn-primary" disabled={ocupado} onClick={() => salvar(c)}>Salvar data</button>
          </> : <>
            <label>Rascunho para {c.telefone}. Confira a conversa antes de enviar.
              <textarea className="form-control" rows={3} value={texto} onChange={e => setTexto(e.target.value)}/>
            </label>
            <button className="btn btn-primary" disabled={ocupado || !texto.trim()} onClick={() => preparar(c)}>Abrir conversa privada</button>
          </>}
          <button className="btn btn-secondary" disabled={ocupado} onClick={() => setEditor(undefined)}>Cancelar</button>
        </div>}
      </article>;
    })}
  </section>;
}
