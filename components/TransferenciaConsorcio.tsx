'use client';

import { useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { CatalogoTransferencia, PreviaTransferencia } from '@/lib/consorcio-transferencia';
import s from './TransferenciaConsorcio.module.css';

const url = '/api/consorcio/transferencia';
async function solicitar<T>(body?: object): Promise<T> {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Confira o histórico antes de tentar novamente.');
  return data;
}

export default function TransferenciaConsorcio() {
  const [catalogo, setCatalogo] = useState<CatalogoTransferencia>();
  const [previa, setPrevia] = useState<PreviaTransferencia>();
  const [vendedor, setVendedor] = useState('');
  const [destino, setDestino] = useState('');
  const [nomeDestino, setNomeDestino] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');
  const contas = catalogo?.contas || [];
  const origem = catalogo?.vendedores.find(v => v.id === vendedor)?.origem;
  const de = contas.find(c => c.id === origem);
  const destinos = contas.filter(c => c.empresa !== de?.empresa && !c.gestor && c.id !== de?.gestor);
  const para = destinos.find(c => c.id === destino);

  function limpar() {
    setPrevia(undefined);
    setNomeDestino('');
    setErro('');
    setSucesso('');
  }
  async function executar(acao: 'listar' | 'prever' | 'confirmar') {
    if (ocupado) return;
    setOcupado(true);
    setErro('');
    setSucesso('');
    try {
      if (acao === 'listar') {
        limpar();
        setCatalogo(await solicitar<CatalogoTransferencia>());
        return;
      }
      const resultado = await solicitar<PreviaTransferencia>({ acao, vendedor, origem, destino, token: previa?.token, nomeDestino });
      setNomeDestino('');
      if (acao === 'prever') {
        setPrevia(resultado);
      } else {
        setPrevia(undefined);
        setVendedor('');
        setDestino('');
        setSucesso(`Transferência concluída para ${para?.nome}. Clientes transferidos: ${resultado.clientes.length}. Cotas: ${resultado.cotas}. Vincule os grupos na nova carteira.`);
        setCatalogo(undefined);
        setCatalogo(await solicitar<CatalogoTransferencia>());
      }
    } catch (e) {
      setPrevia(undefined);
      setNomeDestino('');
      setErro(e instanceof Error ? e.message : 'Não foi possível acessar o sistema.');
    } finally { setOcupado(false); }
  }

  return <details className={s.box} onToggle={e => {
    if (e.currentTarget.open && !catalogo) void executar('listar');
    if (!e.currentTarget.open) limpar();
  }}>
    <summary><ArrowRightLeft size={17} aria-hidden/> Transferência de carteira de consórcios</summary>
    <p>Transfira todos os clientes de um vendedor interno para uma empresa independente já cadastrada. A operação altera somente este sistema. A titularidade na administradora permanece inalterada.</p>
    {sucesso && <p role="status">{sucesso}</p>}
    {erro && <p role="alert">{erro}</p>}
    <fieldset disabled={ocupado}>
      <div className={s.controls}>
        <label>Empresa de origem e vendedor
          <select className="form-control" value={vendedor} onChange={e => { limpar(); setVendedor(e.target.value); setDestino(''); }}>
            <option value="">Escolha a carteira</option>
            {catalogo?.vendedores.map(v => <option key={v.id} value={v.id}>
              {contas.find(c => c.id === v.origem)?.nome} · {v.nome} ({v.clientes})
            </option>)}
          </select>
        </label>
        <label>Empresa e responsável de destino
          <select className="form-control" disabled={!de} value={destino} onChange={e => { limpar(); setDestino(e.target.value); }}>
            <option value="">Selecione a nova conta</option>
            {destinos.map(c => <option key={c.id} value={c.id}>{c.nome} · {c.usuario}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-secondary" onClick={() => executar('prever')} disabled={!para || !de}>Gerar prévia</button>
        <button type="button" className="btn btn-secondary" onClick={() => executar('listar')}>Atualizar</button>
      </div>
      {ocupado && <p role="status">Processando…</p>}
      {catalogo && !catalogo.vendedores.length && <p>Nenhum vendedor interno com clientes em uma conta vinculada a uma única empresa.</p>}
      {de && !destinos.length && <p>Cadastre uma conta de Consórcios vinculada a outra empresa e sem gestor da origem.</p>}
      {previa && para && <>
        <h3>{de?.nome} → {para.nome}</h3>
        <div className={s.metrics}>
          {Object.entries({ Clientes: previa.clientes.length, Cotas: previa.cotas, Contempladas: previa.contempladas, Aniversários: previa.aniversarios,
            Boletos: previa.boletos, Pagos: previa.pagos, 'Reuniões encerradas': previa.reunioes }).map(([nome,n]) =>
            <span key={nome}><strong>{n}</strong>{nome}</span>)}
        </div>
        <div className={s.list}>
          {previa.clientes.map((c,i) => <div key={i}><strong>{c.nome}</strong> · {c.cotas} {c.cotas === 1 ? 'cota' : 'cotas'}
            {!!c.conflitos.length && <span role="alert"> · {c.conflitos.join(' · ')}</span>}</div>)}
        </div>
        {previa.bloqueios.map(b => <p key={b} role="alert">{b}</p>)}
        {previa.token && <>
          <p>A origem perderá o acesso aos cadastros transferidos. O histórico de boletos e as baixas acompanham a carteira. Grupos, conversas, credenciais de WhatsApp e links de reuniões não serão transferidos. Nenhuma mensagem será enviada.</p>
          <div className={s.controls}>
            <label>Digite “{para.nome}” para confirmar a mudança. A prévia vale por 15 minutos.
              <input className="form-control" autoComplete="off" value={nomeDestino} onChange={e => setNomeDestino(e.target.value)} />
            </label>
            <button type="button" className="btn btn-secondary" onClick={limpar}>Cancelar</button>
            <button type="button" className="btn btn-primary" disabled={!nomeDestino.trim() || nomeDestino.trim() !== para.nome.trim()} onClick={() => executar('confirmar')}>Transferir carteira</button>
          </div>
        </>}
      </>}
    </fieldset>
    {!!catalogo?.historico.length && <details><summary>Últimas transferências</summary>
      <div className={s.list}>{catalogo.historico.map(r => <div key={r.id}>
        {new Date(r.data).toLocaleString('pt-BR')} · {r.admin} · {r.origem} / {r.vendedor} → {r.destino} · {r.clientes} clientes · {r.cotas} cotas
      </div>)}</div>
    </details>}
  </details>;
}
