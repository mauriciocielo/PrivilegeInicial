'use client';

import { useEffect, useMemo, useState } from 'react';
import { BellRing, Send } from 'lucide-react';
import { toast } from 'sonner';
import { store } from '../lib/store';
import { confirmAsync } from './ConfirmProvider';

type Tipo = 'resumoMensal' | 'certificado' | 'contasVencendo' | 'nfseErro';
interface Config {
  ativo: boolean;
  destinatario: 'empresa' | 'escritorio';
  canal: 'whatsapp' | 'email' | 'ambos';
  avisos: Record<Tipo, boolean>;
  modo: 'piloto' | 'todas';
  empresasPiloto: string[];
  copiaGestao: boolean;
  diaResumo: number;
  atualizadoPor?: string | null;
  atualizadoEm?: string | null;
}
interface Envio { empresa: string; tipo: string; canal: string; destino: string; ok: boolean; erro: string | null; teste: boolean; em: string }

const AVISOS: Array<{ id: Tipo; titulo: string; quando: string }> = [
  { id: 'resumoMensal', titulo: 'Resumo do mês', quando: 'no dia escolhido, com receita, despesas e resultado do mês anterior' },
  { id: 'certificado', titulo: 'Certificado digital vencendo', quando: '30, 15 e 3 dias antes (só empresas com certificado próprio)' },
  { id: 'contasVencendo', titulo: 'Contas a pagar vencendo amanhã', quando: 'na véspera, com a lista e o total' },
  { id: 'nfseErro', titulo: 'Nota fiscal com erro', quando: 'quando uma NFS-e não é emitida' },
];
const NOME_TIPO: Record<string, string> = { resumoMensal: 'Resumo do mês', certificado: 'Certificado', contasVencendo: 'Contas amanhã', nfseErro: 'NFS-e com erro', teste: 'Teste' };

/** Configuração dos avisos automáticos às empresas (só administrador). Começa desligado. */
export default function AvisosAutomaticosConfig({ empresaAtualId }: { empresaAtualId: string }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [emailOk, setEmailOk] = useState(false);
  const [gestao, setGestao] = useState('');
  const [envios, setEnvios] = useState<Envio[]>([]);
  const [busca, setBusca] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);

  const empresas = useMemo(
    () => store.getEmpresas().map((e) => ({ id: e.id, nome: e.nomeFantasia || e.razaoSocial, tel: e.telefone || '' })).sort((a, b) => a.nome.localeCompare(b.nome)),
    []
  );

  const carregar = async () => {
    const res = await fetch('/api/avisos-automaticos');
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return;
    setCfg(d.config);
    setEmailOk(Boolean(d.emailConfigurado));
    setGestao(String(d.numeroGestao || ''));
    setEnvios(d.envios || []);
  };
  useEffect(() => {
    carregar();
  }, []);

  if (!cfg) return null;
  const set = (p: Partial<Config>) => setCfg({ ...cfg, ...p });

  const salvar = async (novo: Config) => {
    if (novo.ativo && !cfg.ativo) {
      const alvo = novo.modo === 'todas' ? `TODAS as ${empresas.length} empresas` : `${novo.empresasPiloto.length} empresa(s) do piloto`;
      const ok = await confirmAsync(`Ligar os avisos automáticos para ${alvo}? A partir de amanhã, às 9h, as mensagens começam a sair para clientes reais.`);
      if (!ok) return;
    }
    setSalvando(true);
    try {
      const res = await fetch('/api/avisos-automaticos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ config: novo }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível salvar.');
        return;
      }
      setCfg(d.config);
      toast.success(d.config.ativo ? 'Avisos automáticos ligados.' : 'Configuração salva (avisos desligados).');
    } finally {
      setSalvando(false);
    }
  };

  const testar = async () => {
    if (!empresaAtualId) return;
    setTestando(true);
    try {
      const res = await fetch('/api/avisos-automaticos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'teste', empresaId: empresaAtualId }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(d.error || 'Falha no teste.');
      else toast.success(`${d.mensagens} mensagem(ns) de teste enviada(s) só para o seu WhatsApp.`);
      carregar();
    } finally {
      setTestando(false);
    }
  };

  const filtradas = empresas.filter((e) => !busca || e.nome.toLowerCase().includes(busca.toLowerCase()));
  const radio = (nome: string, valor: string, atual: string, rotulo: string, onChange: () => void, desabilitado = false) => (
    <label key={valor} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: desabilitado ? 'not-allowed' : 'pointer', opacity: desabilitado ? 0.55 : 1 }}>
      <input type="radio" name={nome} checked={atual === valor} onChange={onChange} disabled={desabilitado} /> {rotulo}
    </label>
  );

  return (
    <div className="card no-print" style={{ padding: 20, marginTop: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BellRing size={17} aria-hidden /> Envio automático às empresas
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text-muted)' }}>
            Roda todo dia às 9h. {cfg.atualizadoEm ? `Última alteração por ${cfg.atualizadoPor || '—'} em ${new Date(cfg.atualizadoEm).toLocaleString('pt-BR')}.` : 'Ainda não configurado.'}
          </p>
        </div>
        <span className={`badge ${cfg.ativo ? 'badge-blue' : 'badge-gray'}`} style={{ fontSize: 13 }}>
          {cfg.ativo ? 'Ligado' : 'Desligado'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 20 }}>
        <div>
          <div className="form-label">1. Quem recebe</div>
          {radio('dest', 'empresa', cfg.destinatario, 'A empresa (WhatsApp e e-mail do cadastro)', () => set({ destinatario: 'empresa' }))}
          {radio('dest', 'escritorio', cfg.destinatario, 'O escritório parceiro que atende a empresa', () => set({ destinatario: 'escritorio' }))}

          <div className="form-label" style={{ marginTop: 14 }}>2. Por onde</div>
          {radio('canal', 'whatsapp', cfg.canal, 'WhatsApp', () => set({ canal: 'whatsapp' }))}
          {radio('canal', 'email', cfg.canal, 'E-mail', () => set({ canal: 'email' }), !emailOk)}
          {radio('canal', 'ambos', cfg.canal, 'Os dois', () => set({ canal: 'ambos' }), !emailOk)}
          {!emailOk && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>E-mail disponível depois de configurar SMTP_HOST, SMTP_USER e SMTP_PASS no servidor.</div>}

          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, marginTop: 14 }}>
            <input type="checkbox" checked={cfg.copiaGestao} onChange={(e) => set({ copiaGestao: e.target.checked })} />
            Mandar cópia de cada WhatsApp para a gestão ({gestao})
          </label>
        </div>

        <div>
          <div className="form-label">3. Quais avisos</div>
          {AVISOS.map((a) => (
            <label key={a.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, marginBottom: 8 }}>
              <input type="checkbox" style={{ marginTop: 4 }} checked={cfg.avisos[a.id]} onChange={(e) => set({ avisos: { ...cfg.avisos, [a.id]: e.target.checked } })} />
              <span>
                <strong>{a.titulo}</strong>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)' }}>{a.quando}</span>
              </span>
            </label>
          ))}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
            Resumo no dia
            <select className="form-control" style={{ width: 80 }} value={cfg.diaResumo} onChange={(e) => set({ diaResumo: Number(e.target.value) })}>
              {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            de cada mês
          </label>
        </div>

        <div>
          <div className="form-label">4. Para quais empresas</div>
          {radio('modo', 'piloto', cfg.modo, `Piloto: só as marcadas (${cfg.empresasPiloto.length})`, () => set({ modo: 'piloto' }))}
          {radio('modo', 'todas', cfg.modo, `Todas as empresas (${empresas.length})`, () => set({ modo: 'todas' }))}
          {cfg.modo === 'piloto' && (
            <div style={{ marginTop: 8 }}>
              <input className="form-control" placeholder="Buscar empresa..." value={busca} onChange={(e) => setBusca(e.target.value)} style={{ marginBottom: 6 }} />
              <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 6 }}>
                {filtradas.map((e) => (
                  <label key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, padding: '3px 2px' }}>
                    <input
                      type="checkbox"
                      checked={cfg.empresasPiloto.includes(e.id)}
                      onChange={(ev) =>
                        set({ empresasPiloto: ev.target.checked ? [...cfg.empresasPiloto, e.id] : cfg.empresasPiloto.filter((x) => x !== e.id) })
                      }
                    />
                    <span style={{ flex: 1 }}>{e.nome}</span>
                    {!e.tel && <span style={{ fontSize: 11.5, color: 'var(--red)' }}>sem telefone</span>}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 18 }}>
        <button className="btn btn-secondary" disabled={salvando} onClick={() => salvar(cfg)}>Salvar</button>
        <button
          className={`btn ${cfg.ativo ? 'btn-danger' : 'btn-primary'}`}
          disabled={salvando}
          onClick={() => salvar({ ...cfg, ativo: !cfg.ativo })}
        >
          {cfg.ativo ? 'Desligar avisos' : 'Salvar e ligar avisos'}
        </button>
        <button className="btn btn-secondary" disabled={testando || !empresaAtualId} onClick={testar} title="Manda os avisos desta empresa só para o WhatsApp da gestão">
          <Send size={14} aria-hidden /> {testando ? 'Enviando...' : 'Testar com esta empresa (só para mim)'}
        </button>
      </div>

      {envios.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div className="form-label">Últimos envios</div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Quando</th><th>Empresa</th><th>Aviso</th><th>Canal</th><th>Situação</th></tr></thead>
              <tbody>
                {envios.map((e, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(e.em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                    <td>{e.empresa}</td>
                    <td>{NOME_TIPO[e.tipo] || e.tipo}{e.teste ? ' (teste)' : ''}</td>
                    <td>{e.canal === 'whatsapp' ? 'WhatsApp' : 'E-mail'}</td>
                    <td>
                      <span className={`badge ${e.ok ? 'badge-blue' : 'badge-red'}`} title={e.erro || ''}>{e.ok ? 'Enviado' : e.erro || 'Falhou'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
