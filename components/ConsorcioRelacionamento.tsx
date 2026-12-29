'use client';

import { useState } from 'react';
import { Cake, CalendarDays, MessageCircle, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { diaSP } from '../lib/consorcio-painel';
import { diasAteAniversario, mensagemAniversario } from '../lib/consorcio-aniversarios';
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
  const [pendentes, setPendentes] = useState(false);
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
  const aniversariantes = base.filter(x => x.dias === 0);
  const celebrados = aniversariantes.filter(x => x.c.felicitadoAno === ano).length;
  const visiveis = base.filter(({ c }) => !pendentes || c.felicitadoAno !== ano);
  const lista = visiveis.filter(({ c, dias }) => filtro ? filtro.teste(dias) : periodo === 'todos' || c.aniversario?.slice(5,7) === periodo)
    .sort((a,b) => Number(b.dias === 0) - Number(a.dias === 0) ||
      (periodo === 'semana' ? a.dias - b.dias : (a.c.aniversario?.slice(5) || '99').localeCompare(b.c.aniversario?.slice(5) || '99')) || a.c.nome.localeCompare(b.c.nome));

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
    <div className={s.birthdayHeader}>
      <div>
        <small>AGENDA DE ANIVERSÁRIOS · {hoje.slice(5).split('-').reverse().join('/')}</small>
        <h2><Cake size={24}/> Felicitações</h2>
      </div>
      <div>
        {aniversariantes.length ? <>
          <strong>{celebrados} de {aniversariantes.length} felicitados hoje</strong>
          <progress aria-label="Felicitações de hoje" value={celebrados} max={aniversariantes.length}/>
        </> : 'Nenhum aniversário hoje com estes filtros'}
      </div>
    </div>
    <div className={s.pending}>
      {opcoes.map(o => <button key={o.id} aria-pressed={periodo === o.id} onClick={() => setPeriodo(o.id)}>
        <b>{visiveis.filter(x => o.teste(x.dias)).length}</b>{o.nome}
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
    <div className={s.line}>
      <strong aria-live="polite">{lista.length} {lista.length === 1 ? 'cliente' : 'clientes'}</strong>
      <label><input type="checkbox" checked={pendentes} onChange={e => setPendentes(e.target.checked)}/> Ocultar quem já recebeu parabéns</label>
    </div>
    {!lista.length && <div className={s.empty}>Nenhum cliente neste período com os filtros atuais.</div>}
    {lista.map(({ c, dias }) => {
      const feito = c.felicitadoAno === ano;
      const telefoneValido = /^(55)?[1-9]\d\d{8,9}$/.test(c.telefone.replace(/\D/g, ''));
      const modelo = mensagemAniversario(c.nome, c.tipoAniversario === 'empresa');
      const breve = mensagemAniversario(c.nome, c.tipoAniversario === 'empresa', true);
      return <article key={c.id} data-hoje={dias === 0}>
        <div className={s.line}>
          <strong><CalendarDays size={16}/> {c.aniversario ? c.aniversario.slice(5).split('-').reverse().join('/') : 'Sem data'} {dias === 0 && ' · Hoje'}</strong>
          <div className={s.contact}><strong>{c.nome}</strong><small>{c.tipoAniversario === 'empresa' ? 'Empresa' : 'Pessoa'} · {c.vendedorNome} · {c.telefone || 'Sem telefone'}</small></div>
          {feito && <span className={s.celebrated}>✓ Felicitado em {ano}</span>}
          {!c.proprio && <small>Somente leitura</small>}
          {c.proprio && c.aniversario && !telefoneValido && <small>Confira o telefone em Clientes e cotas para preparar a mensagem.</small>}
          {c.proprio && <>
            <button className="btn btn-secondary" disabled={ocupado} onClick={() => {
              setEditor({ id: c.id, modo: 'data' }); setData(c.aniversario || ''); setEmpresa(c.tipoAniversario === 'empresa');
            }}><Pencil size={14}/> Data</button>
            {c.aniversario && <>
              <button className="btn btn-secondary" disabled={ocupado} onClick={() => salvar(c,!feito)}>{feito ? 'Desfazer marcação' : 'Marcar como felicitado'}</button>
              <button className="btn btn-primary" disabled={!telefoneValido || ocupado} onClick={() => {
                setEditor({ id: c.id, modo: 'mensagem' });
                if (editor?.id !== c.id || editor.modo !== 'mensagem') setTexto(modelo);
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
            <div className={s.templates}>
              <strong>Rascunho para {c.nome} · {c.telefone}</strong>
              {[modelo, breve].map((opcao, i) => <button key={i} className="btn btn-secondary" aria-pressed={texto === opcao} onClick={() => {
                if (!texto.trim() || texto === modelo || texto === breve || window.confirm('Substituir sua mensagem personalizada pelo modelo?')) setTexto(opcao);
              }}>{i ? 'Breve' : 'Carinhosa'}</button>)}
            </div>
            <label>Personalize a mensagem
              <textarea className="form-control" rows={8} value={texto} onChange={e => setTexto(e.target.value)}/>
            </label>
            <small className={s.manualNote}>Abrir a conversa não envia a mensagem. Confira o destinatário e envie pelo WhatsApp. Depois, marque a felicitação aqui.</small>
            <button className="btn btn-primary" disabled={ocupado || !texto.trim()} onClick={() => preparar(c)}>Abrir conversa privada</button>
          </>}
          <button className="btn btn-secondary" disabled={ocupado} onClick={() => setEditor(undefined)}>Cancelar</button>
        </div>}
      </article>;
    })}
  </section>;
}
