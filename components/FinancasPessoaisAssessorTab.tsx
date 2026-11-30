'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  FolderLock,
  Plus,
  ShoppingCart,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { confirmAsync } from './ConfirmProvider';

const PASTAS = ['IRPF', 'Contratos', 'Garantias', 'Veículos', 'Saúde', 'Pessoais'];

interface LembreteItem {
  id: string;
  titulo: string;
  dataHoraIso: string;
  recorrencia: string;
  enviado: boolean;
  concluido: boolean;
  googleEventId: string | null;
}

interface DocumentoItem {
  id: string;
  pasta: string;
  titulo: string;
  arquivoNome: string;
  temArquivo: boolean;
  createdAt: string;
}

interface CompraItem {
  id: string;
  listaNome: string;
  item: string;
  concluido: boolean;
}

export default function FinancasPessoaisAssessorTab() {
  const [carregando, setCarregando] = useState(true);
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [conectandoGoogle, setConectandoGoogle] = useState(false);

  const [lembretes, setLembretes] = useState<LembreteItem[]>([]);
  const [documentos, setDocumentos] = useState<DocumentoItem[]>([]);
  const [listaCompras, setListaCompras] = useState<CompraItem[]>([]);

  // Form Lembrete
  const [lembTitulo, setLembTitulo] = useState('');
  const [lembDataHora, setLembDataHora] = useState(() => {
    const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return `${amanha.toISOString().slice(0, 10)}T09:00`;
  });
  const [lembRecorrencia, setLembRecorrencia] = useState('nenhuma');
  const [lembSyncGoogle, setLembSyncGoogle] = useState(true);

  // Form Cofre Documentos
  const [filtroPasta, setFiltroPasta] = useState('Todos');
  const [docPasta, setDocPasta] = useState('Garantias');
  const [docTitulo, setDocTitulo] = useState('');
  const [docArquivoData, setDocArquivoData] = useState<string | null>(null);
  const [docArquivoNome, setDocArquivoNome] = useState<string | null>(null);
  const [salvandoDoc, setSalvandoDoc] = useState(false);

  // Form Lista Compras
  const [novoItemCompra, setNovoItemCompra] = useState('');

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/financas-pessoais/assessor');
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setGoogleConnected(Boolean(d.googleCalendarConnected));
        setGoogleClientId(String(d.googleClientId || ''));
        setLembretes(Array.isArray(d.lembretes) ? d.lembretes : []);
        setDocumentos(Array.isArray(d.documentos) ? d.documentos : []);
        setListaCompras(Array.isArray(d.listaCompras) ? d.listaCompras : []);
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const conectarGoogleAgenda = () => {
    const cid = googleClientId || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '';
    if (!cid) {
      toast.error('Integração Google Agenda ainda não configurada no servidor (NEXT_PUBLIC_GOOGLE_CLIENT_ID).');
      return;
    }
    setConectandoGoogle(true);

    const iniciarOAuth = () => {
      const googleObj = (window as any).google;
      if (!googleObj?.accounts?.oauth2) {
        setConectandoGoogle(false);
        toast.error('Não foi possível carregar o conector do Google. Tente novamente.');
        return;
      }
      const client = googleObj.accounts.oauth2.initCodeClient({
        client_id: cid,
        scope: 'https://www.googleapis.com/auth/calendar.events',
        ux_mode: 'popup',
        callback: async (resp: any) => {
          try {
            if (!resp?.code) {
              setConectandoGoogle(false);
              return;
            }
            const res = await fetch('/api/google-calendar/token', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ code: resp.code }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
              toast.error(d.error || 'Erro ao conectar Google Agenda.');
            } else {
              toast.success('Google Agenda conectado! Seus lembretes do WhatsApp e painel agora sincronizam automaticamente!');
              setGoogleConnected(true);
            }
          } finally {
            setConectandoGoogle(false);
          }
        },
        error_callback: () => setConectandoGoogle(false),
      });
      client.requestCode();
    };

    if ((window as any).google?.accounts?.oauth2) {
      iniciarOAuth();
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = iniciarOAuth;
      script.onerror = () => {
        setConectandoGoogle(false);
        toast.error('Falha ao carregar script do Google.');
      };
      document.body.appendChild(script);
    }
  };

  const handleAddLembrete = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/financas-pessoais/assessor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recurso: 'lembrete',
        titulo: lembTitulo,
        dataHoraIso: lembDataHora,
        recorrencia: lembRecorrencia,
        sincronizarGoogle: lembSyncGoogle,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(d.error || 'Erro ao criar lembrete.');
      return;
    }
    toast.success(
      d.sincronizadoGoogle
        ? 'Lembrete criado e sincronizado com o seu Google Agenda!'
        : 'Lembrete agendado! Você será avisado no WhatsApp.'
    );
    setLembTitulo('');
    carregar();
  };

  const handleAddDocumento = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoDoc(true);
    try {
      const res = await fetch('/api/financas-pessoais/assessor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recurso: 'documento',
          pasta: docPasta,
          titulo: docTitulo,
          arquivoNome: docArquivoNome,
          arquivoData: docArquivoData,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao salvar documento.');
        return;
      }
      toast.success('Documento salvo no seu Cofre!');
      setDocTitulo('');
      setDocArquivoData(null);
      setDocArquivoNome(null);
      carregar();
    } finally {
      setSalvandoDoc(false);
    }
  };

  const handleAddCompra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoItemCompra.trim()) return;
    await fetch('/api/financas-pessoais/assessor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recurso: 'compra', item: novoItemCompra }),
    });
    setNovoItemCompra('');
    carregar();
  };

  const handleExcluir = async (recurso: 'lembrete' | 'documento' | 'compra', id: string, label: string) => {
    const ok = await confirmAsync(`Remover "${label}"?`);
    if (!ok) return;
    await fetch(`/api/financas-pessoais/assessor?recurso=${recurso}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    carregar();
  };

  const docsFiltrados = documentos.filter((d) => filtroPasta === 'Todos' || d.pasta === filtroPasta);

  if (carregando) {
    return <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}>Carregando Assessor Pessoal...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* 1. Agenda & Lembretes + Google Agenda */}
      <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 16, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#141413', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={18} color="var(--accent, #600000)" /> Agenda & Lembretes Pessoais (WhatsApp + Google Agenda)
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: 13, color: '#6e6c66' }}>
              Diga no WhatsApp: <em>&ldquo;Me lembra amanhã às 9h de pagar a escola&rdquo;</em> ou agende aqui abaixo.
            </p>
          </div>
          {googleConnected ? (
            <span style={{ padding: '6px 12px', borderRadius: 99, background: '#dcfce7', color: '#166534', fontSize: 12.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} /> Google Agenda Conectado
            </span>
          ) : (
            <button
              type="button"
              disabled={conectandoGoogle}
              onClick={conectarGoogleAgenda}
              className="btn"
              style={{ background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Calendar size={14} /> {conectandoGoogle ? 'Conectando...' : 'Conectar meu Google Agenda'}
            </button>
          )}
        </div>

        <form onSubmit={handleAddLembrete} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
            <input className="form-control" required placeholder="O que lembrar? (ex.: Pagar escola, Dentista)" value={lembTitulo} onChange={(e) => setLembTitulo(e.target.value)} />
            <input type="datetime-local" className="form-control" required value={lembDataHora} onChange={(e) => setLembDataHora(e.target.value)} />
            <select className="form-control" value={lembRecorrencia} onChange={(e) => setLembRecorrencia(e.target.value)}>
              <option value="nenhuma">Uma única vez</option>
              <option value="mensal">Todo mês</option>
              <option value="semanal">Toda semana</option>
              <option value="diaria">Todo dia</option>
            </select>
            <button type="submit" className="btn" style={{ background: 'var(--accent, #600000)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>
              <Plus size={14} /> Agendar
            </button>
          </div>
          {googleConnected && (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, color: '#1d4ed8', cursor: 'pointer' }}>
              <input type="checkbox" checked={lembSyncGoogle} onChange={(e) => setLembSyncGoogle(e.target.checked)} />
              Criar evento automaticamente no meu Google Agenda
            </label>
          )}
        </form>

        {lembretes.length === 0 ? (
          <div style={{ padding: 18, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>Nenhum lembrete agendado ainda.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {lembretes.map((l) => (
              <div
                key={l.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: l.concluido ? '#f8fafc' : '#fff',
                  border: '1px solid #e6e4de',
                  opacity: l.concluido ? 0.65 : 1,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input
                    type="checkbox"
                    checked={l.concluido}
                    onChange={async (e) => {
                      await fetch('/api/financas-pessoais/assessor', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ recurso: 'lembrete', id: l.id, concluido: e.target.checked }),
                      });
                      carregar();
                    }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, textDecoration: l.concluido ? 'line-through' : 'none' }}>{l.titulo}</div>
                    <div style={{ fontSize: 12, color: '#6e6c66', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <span>{l.dataHoraIso.replace('T', ' às ')}</span>
                      {l.recorrencia !== 'nenhuma' && <span>· Repete: {l.recorrencia}</span>}
                      {l.googleEventId && <span style={{ color: '#1d4ed8', fontWeight: 700 }}>· ✓ No Google Agenda</span>}
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-secondary" style={{ color: '#b91c1c', padding: '4px 8px' }} onClick={() => handleExcluir('lembrete', l.id, l.titulo)}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Cofre de Documentos Pessoais */}
      <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 16, padding: 20 }}>
        <div style={{ marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#141413', display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderLock size={18} color="#a88948" /> Cofre de Documentos Pessoais (PDFs, Garantias, Contratos & Exames)
          </h3>
          <p style={{ margin: '3px 0 0', fontSize: 13, color: '#6e6c66' }}>
            Envie no WhatsApp: <em>&ldquo;Guarda a garantia da TV&rdquo;</em> e depois peça <em>&ldquo;Me manda a garantia da TV&rdquo;</em> para receber o arquivo na hora!
          </p>
        </div>

        <form onSubmit={handleAddDocumento} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 8, marginBottom: 14 }}>
          <select className="form-control" value={docPasta} onChange={(e) => setDocPasta(e.target.value)}>
            {PASTAS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <input className="form-control" required placeholder="Título (ex.: Garantia TV Sala)" value={docTitulo} onChange={(e) => setDocTitulo(e.target.value)} />
          <label
            className="btn btn-secondary"
            style={{ margin: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer', fontSize: 12.5 }}
          >
            <Upload size={13} /> {docArquivoNome ? docArquivoNome.slice(0, 18) : 'Anexar PDF / Foto'}
            <input
              type="file"
              accept=".pdf,image/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.size > 3 * 1024 * 1024) {
                  toast.error('Arquivo muito grande (limite 3 MB).');
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  setDocArquivoData(String(reader.result || ''));
                  setDocArquivoNome(f.name);
                  if (!docTitulo) setDocTitulo(f.name.replace(/\.[^.]+$/, ''));
                };
                reader.readAsDataURL(f);
              }}
            />
          </label>
          <button type="submit" disabled={salvandoDoc} className="btn" style={{ background: 'var(--accent, #600000)', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>
            <Plus size={14} /> {salvandoDoc ? 'Salvando...' : 'Guardar no Cofre'}
          </button>
        </form>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {['Todos', ...PASTAS].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setFiltroPasta(p)}
              style={{
                padding: '5px 11px',
                borderRadius: 99,
                border: 'none',
                cursor: 'pointer',
                fontSize: 12,
                fontWeight: 700,
                background: filtroPasta === p ? 'var(--accent, #600000)' : '#f3f2ee',
                color: filtroPasta === p ? '#fff' : '#4a4945',
              }}
            >
              {p}
            </button>
          ))}
        </div>

        {docsFiltrados.length === 0 ? (
          <div style={{ padding: 18, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>Nenhum documento nesta pasta ainda.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Pasta</th>
                  <th>Documento</th>
                  <th>Arquivo</th>
                  <th style={{ textAlign: 'right' }}>Ações</th>
                </tr>
              </thead>
              <tbody>
                {docsFiltrados.map((d) => (
                  <tr key={d.id}>
                    <td><span style={{ padding: '2px 8px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, background: '#f3f2ee', color: '#4a4945' }}>{d.pasta}</span></td>
                    <td style={{ fontWeight: 700 }}>{d.titulo}</td>
                    <td style={{ fontSize: 12.5, color: '#6e6c66' }}>{d.arquivoNome}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        {d.temArquivo && (
                          <a
                            href={`/api/financas-pessoais/documento?id=${encodeURIComponent(d.id)}`}
                            className="btn"
                            style={{ background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 700, padding: '4px 10px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <Download size={12} /> Baixar
                          </a>
                        )}
                        <button type="button" className="btn btn-secondary" style={{ color: '#b91c1c', padding: '4px 8px' }} onClick={() => handleExcluir('documento', d.id, d.titulo)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Lista de Compras / Mercado */}
      <div style={{ background: '#fff', border: '1px solid #e6e4de', borderRadius: 16, padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#141413', display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingCart size={18} color="#15803d" /> Lista de Compras / Mercado (Sincronizada com WhatsApp)
            </h3>
            <p style={{ margin: '3px 0 0', fontSize: 13, color: '#6e6c66' }}>
              Diga no WhatsApp: <em>&ldquo;Adiciona arroz, café e leite na lista de mercado&rdquo;</em> ou <em>&ldquo;Minha lista de mercado&rdquo;</em>.
            </p>
          </div>
          {listaCompras.some((c) => c.concluido) && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: 12.5 }}
              onClick={async () => {
                await fetch('/api/financas-pessoais/assessor', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ recurso: 'limpar_compras_concluidas' }),
                });
                carregar();
              }}
            >
              Limpar comprados
            </button>
          )}
        </div>

        <form onSubmit={handleAddCompra} style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input
            className="form-control"
            style={{ flex: 1 }}
            placeholder="Adicionar item (ex.: Arroz 5kg, Café, Detergente...)"
            value={novoItemCompra}
            onChange={(e) => setNovoItemCompra(e.target.value)}
          />
          <button type="submit" className="btn" style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 8, fontWeight: 700 }}>
            <Plus size={14} /> Adicionar
          </button>
        </form>

        {listaCompras.length === 0 ? (
          <div style={{ padding: 14, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>Sua lista de mercado está vazia.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 8 }}>
            {listaCompras.map((c) => (
              <div
                key={c.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: '1px solid #e6e4de',
                  background: c.concluido ? '#f8fafc' : '#fff',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1, fontSize: 13.5, fontWeight: 600, textDecoration: c.concluido ? 'line-through' : 'none', color: c.concluido ? '#94a3b8' : '#141413' }}>
                  <input
                    type="checkbox"
                    checked={c.concluido}
                    onChange={async (e) => {
                      await fetch('/api/financas-pessoais/assessor', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ recurso: 'compra', id: c.id, concluido: e.target.checked }),
                      });
                      carregar();
                    }}
                  />
                  {c.item}
                </label>
                <button type="button" onClick={() => handleExcluir('compra', c.id, c.item)} style={{ background: 'transparent', border: 'none', color: '#b91c1c', cursor: 'pointer' }}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
