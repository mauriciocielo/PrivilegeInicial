'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Building2, KeyRound, Search, UploadCloud, ShieldCheck, RefreshCw, Users, X, CheckCircle2 } from 'lucide-react';
import { TIPO_EMPRESA_SO_EMISSOR, extrairCnpjs, formatarCnpj } from '../lib/nfse/emissor';
import NfseAcessoClienteModal from './NfseAcessoClienteModal';

type StatusProcuracao = 'ativa' | 'sem_procuracao' | 'indeterminada';

export interface EmpresaEmissora {
  id: string;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  tipo: string;
  usuariosCliente?: Array<{ id: string; name: string; email: string }>;
  nfseConfig: {
    ambiente: string;
    usarProcuracao: boolean;
    codigoMunicipio: string | null;
    procuracaoStatus: StatusProcuracao | null;
    procuracaoMensagem: string | null;
    procuracaoVerificadaEm: string | null;
    dadosImportadosEm: string | null;
    servicosConhecidos: unknown[] | null;
    certValidoAte?: string | null;
    certTitular?: string | null;
  } | null;
}

interface ItemCertificadoLote {
  id: string;
  arquivo: File;
  senha: string;
}

interface ResultadoLoteCert {
  id: string;
  nomeArquivo: string;
  ok: boolean;
  texto: string;
}

/** Tenta sugerir a senha quando o nome do arquivo traz "senha 1234" ou "senha_1234". */
function sugerirSenhaDoNome(nomeArquivo: string): string {
  const semExt = nomeArquivo.replace(/\.(pfx|p12)$/i, '');
  const m = semExt.match(/(?:senha|pass|pwd)[\s._:-]+([^\s._\-()]{3,32})/i);
  return m?.[1]?.trim() || '';
}

interface ResultadoImportacao {
  cnpj: string;
  ok: boolean;
  texto: string;
}

function descreverImportacao(cnpj: string, r: Record<string, unknown>): ResultadoImportacao {
  const doc = formatarCnpj(cnpj);
  if (r.status === 'sem_procuracao') return { cnpj, ok: false, texto: `${doc}: sem procuração para o certificado do contador. Nada foi criado.` };
  if (r.status !== 'ativa') return { cnpj, ok: false, texto: `${doc}: não foi possível confirmar agora. ${r.mensagem || ''}` };
  const notas = Number(r.notasEmitidas) || 0;
  const partes = [notas > 0 ? `${notas} nota(s) lida(s), ${r.servicos} serviço(s)` : 'nenhuma nota emitida: informe o código do serviço na nota'];
  if (r.parcial) partes.push('leitura parcial');
  if (r.faltaMunicipio) partes.push('falta o código IBGE');
  return { cnpj, ok: true, texto: `${doc}: procuração confirmada. ${partes.join('; ')}.` };
}

interface CertificadoEscritorio {
  titular: string;
  documento: string | null;
  nomeArquivo: string | null;
  validoAte: string;
}

function lerArquivoBase64(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',')[1] || '');
    leitor.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

const PAUSA_ENTRE_CONSULTAS_MS = 1000; // o ADN limita a taxa (HTTP 429)

const ORDEM_STATUS: Record<string, number> = { ativa: 0, indeterminada: 1, nao_verificada: 2, sem_procuracao: 3 };

// Selo sempre numa linha só (a coluna Situação é estreita e ele quebrava em "Procuração / ativa").
const SELO = { whiteSpace: 'nowrap' } as const;

function badgeStatus(status: StatusProcuracao | null | undefined) {
  if (status === 'ativa') return <span className="badge badge-green" style={SELO}>Procuração ativa</span>;
  if (status === 'sem_procuracao') return <span className="badge badge-red" style={SELO}>Sem procuração</span>;
  if (status === 'indeterminada') return <span className="badge badge-yellow" style={SELO}>Não confirmada</span>;
  return <span className="badge" style={{ ...SELO, background: 'rgba(148,163,184,0.15)', color: 'var(--text-muted)' }}>Não verificada</span>;
}

// "04/11/2026 16:06" — sem segundos, cabe numa linha embaixo do selo.
function dataCurta(iso: string) {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

interface Props {
  empresaAtualId: string;
  onFechar: () => void;
  onSelecionar: (empresa: EmpresaEmissora) => void;
  /** Avisa a tela de que o certificado do contador mudou. */
  onCertificadoAlterado: () => void;
}

export default function NfseEmissoresModal({ empresaAtualId, onFechar, onSelecionar, onCertificadoAlterado }: Props) {
  const [empresas, setEmpresas] = useState<EmpresaEmissora[] | null>(null);
  const [certificado, setCertificado] = useState<CertificadoEscritorio | null>(null);
  const [escritorioNome, setEscritorioNome] = useState<string | null>(null);
  const [podeAlterar, setPodeAlterar] = useState(false);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [soAtivas, setSoAtivas] = useState(true);
  const [textoCnpjs, setTextoCnpjs] = useState('');
  const [resultados, setResultados] = useState<ResultadoImportacao[]>([]);
  const [progressoImportacao, setProgressoImportacao] = useState<{ feitas: number; total: number } | null>(null);
  const [verificando, setVerificando] = useState<string | null>(null);
  const [progresso, setProgresso] = useState<{ feitas: number; total: number } | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [empresaAcessoModal, setEmpresaAcessoModal] = useState<EmpresaEmissora | null>(null);
  const cnpjsTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  // Upload em lote de certificados A1 dos clientes (sem precisar cadastrar antes)
  const [filaCerts, setFilaCerts] = useState<ItemCertificadoLote[]>([]);
  const [senhaPadraoLote, setSenhaPadraoLote] = useState('');
  const [progressoLoteCert, setProgressoLoteCert] = useState<{ feitas: number; total: number } | null>(null);
  const [resultadosLoteCert, setResultadosLoteCert] = useState<ResultadoLoteCert[]>([]);
  const [arrastandoCert, setArrastandoCert] = useState(false);
  const [abaModal, setAbaModal] = useState<'empresas' | 'procuracoes' | 'certificados'>('empresas');

  const carregar = useCallback(async (): Promise<EmpresaEmissora[] | null> => {
    setErro('');
    try {
      const res = await fetch('/api/nfse/emissores');
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(dados.error || 'Não foi possível carregar as empresas.'); return null; }
      setEmpresas(dados.empresas);
      setCertificado(dados.certificado);
      setEscritorioNome(dados.escritorioNome || null);
      setPodeAlterar(!!dados.podeAlterarCertificado);
      return Array.isArray(dados.empresas) ? dados.empresas : [];
    } catch {
      setErro('Sem conexão com o servidor.');
      return null;
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  const certVencido = !!certificado && new Date(certificado.validoAte).getTime() < Date.now();

  const verificarLista = async (fila: EmpresaEmissora[]) => {
    if (fila.length === 0) return;
    setProgresso({ feitas: 0, total: fila.length });
    for (let i = 0; i < fila.length; i++) {
      if (!(await verificar(fila[i].id))) break;
      setProgresso({ feitas: i + 1, total: fila.length });
      if (i < fila.length - 1) await new Promise(r => setTimeout(r, PAUSA_ENTRE_CONSULTAS_MS));
    }
    setProgresso(null);
  };

  const salvarCertificado = async () => {
    if (!arquivo || !senha) { toast.error('Selecione o arquivo e informe a senha.'); return; }
    setSalvando(true);
    try {
      const res = await fetch('/api/nfse/emissores', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pfxBase64: await lerArquivoBase64(arquivo), senha, nomeArquivo: arquivo.name }),
      });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(dados.error || 'Erro ao salvar o certificado.'); return; }
      setArquivo(null);
      setSenha('');
      onCertificadoAlterado();
      const atualizadas = await carregar();
      if (atualizadas && atualizadas.length > 0) {
        setSoAtivas(false);
        toast.success(`Certificado salvo! Verificando procurações de ${atualizadas.length} empresa(s)...`);
        setSalvando(false);
        await verificarLista(atualizadas);
        return;
      }
      toast.success('Certificado salvo! Cole abaixo os CNPJs com procuração (e-CAC) e clique em Buscar.');
      setTimeout(() => cnpjsTextareaRef.current?.focus(), 120);
    } catch {
      toast.error('Erro de conexão ao salvar o certificado.');
    } finally {
      setSalvando(false);
    }
  };

  /** Devolve false se a falha for geral (ex.: sem certificado) e não adiantar seguir para as demais. */
  const verificar = async (empresaId: string): Promise<boolean> => {
    setVerificando(empresaId);
    try {
      const res = await fetch(`/api/nfse/emissores/${empresaId}/verificar`, { method: 'POST' });
      const dados = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(dados.error || 'Não foi possível verificar a procuração.'); return false; }
      const { razaoSocial, nomeFantasia, ...cfgDados } = dados;
      setEmpresas(lista => (lista || []).map(e => e.id === empresaId
        ? {
            ...e,
            ...(typeof razaoSocial === 'string' ? { razaoSocial } : {}),
            ...(typeof nomeFantasia === 'string' ? { nomeFantasia } : {}),
            nfseConfig: { ambiente: 'homologacao', usarProcuracao: true, codigoMunicipio: null, ...e.nfseConfig, ...cfgDados },
          }
        : e));
      return true;
    } catch {
      toast.error('Sem conexão com o servidor.');
      return false;
    } finally {
      setVerificando(null);
    }
  };

  const empresaProntaParaEmitir = (e: EmpresaEmissora) => {
    const c = e.nfseConfig;
    if (!c) return false;
    if (c.procuracaoStatus === 'ativa') return true;
    if (c.usarProcuracao === false && c.certValidoAte && new Date(c.certValidoAte).getTime() >= Date.now()) {
      return true;
    }
    return false;
  };

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const digitos = termo.replace(/\D/g, '');
    return (empresas || [])
      .filter(e => !soAtivas || empresaProntaParaEmitir(e))
      .filter(e => !termo
        || e.razaoSocial.toLowerCase().includes(termo)
        || e.nomeFantasia.toLowerCase().includes(termo)
        || (!!digitos && e.cnpj.replace(/\D/g, '').includes(digitos)))
      .sort((a, b) => {
        const oa = empresaProntaParaEmitir(a) ? 0 : ORDEM_STATUS[a.nfseConfig?.procuracaoStatus || 'nao_verificada'];
        const ob = empresaProntaParaEmitir(b) ? 0 : ORDEM_STATUS[b.nfseConfig?.procuracaoStatus || 'nao_verificada'];
        return oa - ob || a.razaoSocial.localeCompare(b.razaoSocial);
      });
  }, [empresas, busca, soAtivas]);

  const verificarTodas = async () => {
    await verificarLista([...visiveis]);
  };

  const cnpjsColados = useMemo(() => extrairCnpjs(textoCnpjs), [textoCnpjs]);

  const cnpjsJaAtivos = useMemo(() => {
    const set = new Set<string>();
    for (const e of empresas || []) {
      const d = e.cnpj.replace(/\D/g, '');
      if (d && e.nfseConfig?.procuracaoStatus === 'ativa') {
        set.add(d);
      }
    }
    return set;
  }, [empresas]);

  const cnpjsNovos = useMemo(
    () => cnpjsColados.validos.filter(c => !cnpjsJaAtivos.has(c)),
    [cnpjsColados.validos, cnpjsJaAtivos]
  );

  const qtdJaAdicionados = cnpjsColados.validos.length - cnpjsNovos.length;

  const buscarEmpresas = async () => {
    const fila = cnpjsNovos;
    if (fila.length === 0) {
      toast.info('Todos os CNPJs informados já estão adicionados com procuração ativa.');
      return;
    }
    setResultados([]);
    setProgressoImportacao({ feitas: 0, total: fila.length });
    let falhouGeral = false;
    let processados = 0;
    for (let i = 0; i < fila.length; i++) {
      try {
        const res = await fetch('/api/nfse/emissores/importar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cnpj: fila[i] }),
        });
        const dados = await res.json().catch(() => ({}));
        if (!res.ok) {
          // Falha geral (certificado, chave, permissão): repetir só geraria o mesmo erro.
          toast.error(dados.error || 'Não foi possível consultar a empresa.');
          falhouGeral = true;
          break;
        }
        processados++;
        setResultados(atual => [...atual, descreverImportacao(fila[i], dados)]);
      } catch {
        toast.error('Sem conexão com o servidor.');
        falhouGeral = true;
        break;
      }
      setProgressoImportacao({ feitas: i + 1, total: fila.length });
      if (i < fila.length - 1) await new Promise(r => setTimeout(r, PAUSA_ENTRE_CONSULTAS_MS));
    }
    setProgressoImportacao(null);
    if (!falhouGeral && processados > 0) {
      setTextoCnpjs('');
      setSoAtivas(true);
    }
    await carregar();
  };

  const adicionarArquivosLote = (files: FileList | File[]) => {
    const lista = Array.from(files).filter((f) => /\.(pfx|p12)$/i.test(f.name));
    if (lista.length === 0) {
      toast.error('Selecione arquivos .pfx ou .p12.');
      return;
    }
    setFilaCerts((atual) => {
      const existentes = new Set(atual.map((i) => `${i.arquivo.name}:${i.arquivo.size}`));
      const novos: ItemCertificadoLote[] = [];
      for (const f of lista) {
        const chave = `${f.name}:${f.size}`;
        if (existentes.has(chave)) continue;
        novos.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          arquivo: f,
          senha: sugerirSenhaDoNome(f.name),
        });
      }
      return [...atual, ...novos];
    });
  };

  const importarCertificadosEmLote = async () => {
    if (filaCerts.length === 0) return;
    setResultadosLoteCert([]);
    setProgressoLoteCert({ feitas: 0, total: filaCerts.length });
    const falhasRestantes: ItemCertificadoLote[] = [];
    let sucessos = 0;

    for (let i = 0; i < filaCerts.length; i++) {
      const item = filaCerts[i];
      const senhaUsar = item.senha || senhaPadraoLote;
      try {
        const pfxBase64 = await lerArquivoBase64(item.arquivo);
        const res = await fetch('/api/nfse/emissores/importar-certificado', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pfxBase64,
            senha: senhaUsar,
            nomeArquivo: item.arquivo.name,
          }),
        });
        const dados = await res.json().catch(() => ({}));
        if (!res.ok) {
          falhasRestantes.push(item);
          setResultadosLoteCert((prev) => [
            ...prev,
            {
              id: item.id,
              nomeArquivo: item.arquivo.name,
              ok: false,
              texto: `${item.arquivo.name}: ${dados.error || 'Erro ao importar certificado.'}`,
            },
          ]);
        } else {
          sucessos++;
          const validadeFmt = dados.validoAte
            ? new Date(dados.validoAte).toLocaleDateString('pt-BR')
            : '';
          setResultadosLoteCert((prev) => [
            ...prev,
            {
              id: item.id,
              nomeArquivo: item.arquivo.name,
              ok: true,
              texto: `${dados.razaoSocial} (${dados.cnpj}): ${dados.criada ? 'cadastrada e ' : ''}certificado salvo${validadeFmt ? ` · válido até ${validadeFmt}` : ''}${dados.codigoMunicipio ? ` · IBGE ${dados.codigoMunicipio}` : ''}.`,
            },
          ]);
        }
      } catch {
        falhasRestantes.push(item);
        setResultadosLoteCert((prev) => [
          ...prev,
          {
            id: item.id,
            nomeArquivo: item.arquivo.name,
            ok: false,
            texto: `${item.arquivo.name}: falha de conexão com o servidor.`,
          },
        ]);
      }
      setProgressoLoteCert({ feitas: i + 1, total: filaCerts.length });
    }

    setProgressoLoteCert(null);
    setFilaCerts(falhasRestantes);
    if (sucessos > 0) {
      toast.success(`${sucessos} empresa(s) importada(s) e pronta(s) para emitir!`);
      onCertificadoAlterado();
      await carregar();
    }
  };

  const ocupado = !!progresso || !!verificando || !!progressoImportacao || !!progressoLoteCert;
  const totalProntas = useMemo(() => (empresas || []).filter(empresaProntaParaEmitir).length, [empresas]);

  return (
    <div className="modal-overlay nfse-ui" onClick={(e) => { if (e.target === e.currentTarget && !ocupado) onFechar(); }}>
      <div
        className="modal modal-lg nfse-workbench-frame"
        style={{
          maxWidth: 1040,
          width: '96vw',
          maxHeight: '90vh',
          padding: 0,
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 14,
          border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
          boxShadow: '0 22px 60px rgba(20, 20, 19, 0.28)',
        }}
      >
        {/* 1. Barra Superior Compacta no Padrão Claro do Sistema */}
        <div
          style={{
            background: 'linear-gradient(180deg, var(--dk-bg-ffffff, #ffffff) 0%, var(--dk-bg-faf9f6, #faf9f6) 100%)',
            color: 'var(--text-primary, var(--dk-tx-141413, #141413))',
            padding: '12px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'rgba(96, 0, 0, 0.08)',
                border: '1px solid rgba(96, 0, 0, 0.18)',
                color: 'var(--accent, var(--dk-tx-600000, #600000))',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Building2 size={16} />
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary, var(--dk-tx-141413, #141413))', letterSpacing: '-0.01em', lineHeight: 1.15 }}>
                Trocar Empresa · Emissores NFS-e
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted, var(--dk-tx-6e6c66, #6e6c66))', marginTop: 1 }}>
                {escritorioNome
                  ? `Ambiente isolado: ${escritorioNome} · ${totalProntas} pronta(s) para emitir`
                  : `${totalProntas} empresa(s) pronta(s) para emitir de ${(empresas || []).length} cadastrada(s)`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            disabled={ocupado}
            aria-label="Fechar"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
              border: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
              color: 'var(--text-secondary, var(--dk-tx-4a4945, #4a4945))',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: ocupado ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* 2. Barra de Abas Compacta */}
        <div
          style={{
            padding: '8px 16px',
            background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
            borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setAbaModal('empresas')}
            style={{
              height: 30,
              padding: '0 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: abaModal === 'empresas' ? 700 : 500,
              background: abaModal === 'empresas' ? 'var(--dk-bg-ffffff, #ffffff)' : 'transparent',
              color: abaModal === 'empresas' ? 'var(--accent, var(--dk-tx-600000, #600000))' : 'var(--text-secondary)',
              border: abaModal === 'empresas' ? '1px solid var(--border)' : '1px solid transparent',
              boxShadow: abaModal === 'empresas' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Building2 size={13} /> Empresas ({(empresas || []).length})
          </button>

          <button
            type="button"
            onClick={() => setAbaModal('procuracoes')}
            style={{
              height: 30,
              padding: '0 12px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: abaModal === 'procuracoes' ? 700 : 500,
              background: abaModal === 'procuracoes' ? 'var(--dk-bg-ffffff, #ffffff)' : 'transparent',
              color: abaModal === 'procuracoes' ? 'var(--accent, var(--dk-tx-600000, #600000))' : 'var(--text-secondary)',
              border: abaModal === 'procuracoes' ? '1px solid var(--border)' : '1px solid transparent',
              boxShadow: abaModal === 'procuracoes' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <ShieldCheck size={13} /> Certificado &amp; Procurações (e-CAC)
          </button>

          {podeAlterar && (
            <button
              type="button"
              onClick={() => setAbaModal('certificados')}
              style={{
                height: 30,
                padding: '0 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: abaModal === 'certificados' ? 700 : 500,
                background: abaModal === 'certificados' ? 'var(--dk-bg-ffffff, #ffffff)' : 'transparent',
                color: abaModal === 'certificados' ? 'var(--accent, var(--dk-tx-600000, #600000))' : 'var(--text-secondary)',
                border: abaModal === 'certificados' ? '1px solid var(--border)' : '1px solid transparent',
                boxShadow: abaModal === 'certificados' ? '0 1px 3px rgba(0,0,0,0.06)' : 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <UploadCloud size={13} /> Importar Certificados A1 em Lote
              {filaCerts.length > 0 && (
                <span style={{ background: 'var(--accent)', color: '#fff', borderRadius: 99, padding: '0 6px', fontSize: 10.5, fontWeight: 700 }}>
                  {filaCerts.length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* 3. Conteúdo Dinâmico das Abas */}
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', background: 'var(--bg-card, var(--dk-bg-ffffff, #ffffff))' }}>
          {erro && (
            <div style={{ padding: '8px 16px', background: 'var(--dk-bg-fef2f2, #fef2f2)', borderBottom: '1px solid var(--dk-bd-fecaca, #fecaca)', fontSize: 12.5, color: 'var(--dk-tx-991b1b, #991b1b)' }}>
              {erro}
            </div>
          )}

          {/* ABA 1: TROCAR EMPRESA (LISTA RÁPIDA DE ALTA DENSIDADE) */}
          {abaModal === 'empresas' && (
            <>
              <div
                style={{
                  padding: '10px 16px',
                  background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
                  borderBottom: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ position: 'relative', flex: '1 1 280px', minWidth: 200 }}>
                  <Search size={13} color="var(--text-muted)" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                  <input
                    className="form-control"
                    autoFocus
                    style={{ height: 31, paddingLeft: 30, fontSize: 12 }}
                    placeholder="Buscar empresa por razão social, nome fantasia ou CNPJ..."
                    value={busca}
                    onChange={e => setBusca(e.target.value)}
                  />
                </div>

                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    padding: '0 8px',
                    height: 31,
                    borderRadius: 7,
                    background: 'var(--dk-bg-ffffff, #ffffff)',
                    border: '1px solid var(--border)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <input type="checkbox" checked={soAtivas} onChange={e => setSoAtivas(e.target.checked)} style={{ accentColor: 'var(--accent)' }} />
                  Só prontas ({totalProntas})
                </label>

                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 31, padding: '0 11px', fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  onClick={verificarTodas}
                  disabled={ocupado || !certificado || certVencido || visiveis.length === 0}
                >
                  <RefreshCw size={12} className={progresso ? 'animate-spin' : ''} />
                  {progresso ? `Verificando ${progresso.feitas + 1}/${progresso.total}...` : `Verificar (${visiveis.length})`}
                </button>
              </div>

              <div style={{ flex: 1, overflowY: 'auto', minHeight: 300 }}>
                <table className="data-table nfse-table" style={{ width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ fontSize: 11.5, padding: '8px 14px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2 }}>Empresa</th>
                      <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap' }}>CNPJ</th>
                      <th style={{ fontSize: 11.5, padding: '8px 10px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, whiteSpace: 'nowrap' }}>Situação</th>
                      <th style={{ fontSize: 11.5, padding: '8px 14px', background: 'var(--bg-card2)', position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {empresas === null ? (
                      <tr><td colSpan={4} style={{ padding: '28px 16px', textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>{erro ? '—' : 'Carregando empresas...'}</td></tr>
                    ) : visiveis.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ padding: '32px 18px', textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {soAtivas
                            ? 'Nenhuma empresa com procuração ou A1 confirmada ainda. Desmarque "Só prontas" ou importe na aba Certificado & Procurações.'
                            : 'Nenhuma empresa encontrada para este filtro.'}
                        </td>
                      </tr>
                    ) : visiveis.map((e, idx) => {
                      const c = e.nfseConfig;
                      const ehAtual = e.id === empresaAtualId;
                      return (
                        <tr
                          key={e.id}
                          onClick={() => { if (!ocupado && !ehAtual) onSelecionar(e); }}
                          style={{
                            cursor: ocupado || ehAtual ? 'default' : 'pointer',
                            background: ehAtual
                              ? 'rgba(96, 0, 0, 0.06)'
                              : idx % 2 === 0
                                ? 'var(--bg-card)'
                                : 'rgba(246, 245, 242, 0.45)',
                          }}
                        >
                          <td style={{ padding: '7px 14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text-primary)' }}>
                                {e.razaoSocial || e.nomeFantasia}
                              </span>
                              {ehAtual && (
                                <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 99, background: 'var(--accent)', color: '#fff' }}>
                                  ATUAL
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2, fontSize: 11, color: 'var(--text-muted)' }}>
                              {e.nomeFantasia && e.nomeFantasia !== e.razaoSocial && <span>{e.nomeFantasia}</span>}
                              {c?.usarProcuracao === false && <span>· Cert. próprio</span>}
                              {e.tipo === TIPO_EMPRESA_SO_EMISSOR && <span>· Só emissor</span>}
                              {!!c?.dadosImportadosEm && (
                                <span style={{ color: c.codigoMunicipio ? 'var(--text-muted)' : 'var(--red)' }}>
                                  · {c.codigoMunicipio ? `IBGE ${c.codigoMunicipio}` : 'Falta IBGE'} ({(c.servicosConhecidos || []).length} serv.)
                                </span>
                              )}
                              {(e.usuariosCliente?.length || 0) > 0 && (
                                <span style={{ color: 'var(--dk-tx-15803d, #15803d)' }}>
                                  · Login: {e.usuariosCliente!.map(u => u.email).join(', ')}
                                </span>
                              )}
                            </div>
                          </td>
                          <td style={{ padding: '7px 10px', fontSize: 12, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                            {formatarCnpj(e.cnpj)}
                          </td>
                          <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>
                            {c?.usarProcuracao === false && c?.certValidoAte ? (
                              <>
                                {new Date(c.certValidoAte).getTime() >= Date.now() ? (
                                  <span className="badge badge-green" style={{ fontSize: 11 }}>Certificado A1</span>
                                ) : (
                                  <span className="badge badge-red" style={{ fontSize: 11 }}>A1 vencido</span>
                                )}
                                <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                  Até {new Date(c.certValidoAte).toLocaleDateString('pt-BR')}
                                </div>
                              </>
                            ) : (
                              <>
                                {badgeStatus(c?.procuracaoStatus)}
                                {c?.procuracaoVerificadaEm && (
                                  <div
                                    style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, whiteSpace: 'nowrap' }}
                                    title={`Verificada em ${new Date(c.procuracaoVerificadaEm).toLocaleString('pt-BR')}`}
                                  >
                                    {dataCurta(c.procuracaoVerificadaEm)}
                                  </div>
                                )}
                                {c?.procuracaoStatus === 'indeterminada' && c.procuracaoMensagem && (
                                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2, maxWidth: 210, whiteSpace: 'normal' }}>{c.procuracaoMensagem}</div>
                                )}
                              </>
                            )}
                          </td>
                          <td style={{ padding: '7px 14px', textAlign: 'right', whiteSpace: 'nowrap' }} onClick={ev => ev.stopPropagation()}>
                            <div style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6 }}
                                onClick={() => verificar(e.id)}
                                disabled={ocupado || !certificado || certVencido}
                              >
                                {verificando === e.id ? '...' : 'Verificar'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                                onClick={() => setEmpresaAcessoModal(e)}
                                disabled={ocupado}
                                title="Criar ou gerenciar o login para o cliente emitir NFS-e desta empresa"
                              >
                                <Users size={11} /> Login {(e.usuariosCliente?.length || 0) > 0 ? `(${e.usuariosCliente!.length})` : ''}
                              </button>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ fontSize: 11.5, padding: '3px 11px', borderRadius: 6, fontWeight: 600 }}
                                onClick={() => onSelecionar(e)}
                                disabled={ocupado || ehAtual}
                              >
                                {ehAtual ? 'Atual' : 'Selecionar'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ABA 2: CERTIFICADO DO CONTADOR & BUSCAR PROCURAÇÕES */}
          {abaModal === 'procuracoes' && (
            <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ background: 'var(--bg-card2)', borderRadius: 10, padding: 14, border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.06em', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KeyRound size={13} /> Certificado Digital A1 do Contador
                </div>
                {certificado ? (
                  <div style={{ fontSize: 13, marginBottom: podeAlterar ? 10 : 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <CheckCircle2 size={14} color={certVencido ? 'var(--red)' : '#15803d'} />
                    <strong>{certificado.titular}</strong>
                    <span style={{ color: certVencido ? 'var(--red)' : 'var(--text-muted)' }}>
                      ({certVencido ? 'Vencido em' : 'Válido até'} {new Date(certificado.validoAte).toLocaleDateString('pt-BR')})
                    </span>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, marginBottom: 10, color: 'var(--text-muted)' }}>Nenhum certificado do contador enviado.</div>
                )}
                {podeAlterar ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10 }}>
                    <div className="form-group" style={{ flex: '1.4 1 260px', minWidth: 0, marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: 12 }}>{certificado ? 'Substituir (.pfx / .p12)' : 'Arquivo (.pfx / .p12) *'}</label>
                      <label className="form-control" style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 0, height: 34, fontSize: 12.5 }}>
                        <input type="file" accept=".pfx,.p12" style={{ display: 'none' }} onChange={e => setArquivo(e.target.files?.[0] || null)} />
                        <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>Escolher arquivo</span>
                        <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                          {arquivo ? arquivo.name : 'nenhum selecionado'}
                        </span>
                      </label>
                    </div>
                    <div className="form-group" style={{ flex: '1 1 180px', minWidth: 0, marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: 12 }}>Senha</label>
                      <input type="password" className="form-control" style={{ height: 34, fontSize: 12.5 }} autoComplete="new-password" value={senha} onChange={e => setSenha(e.target.value)} disabled={!arquivo} />
                    </div>
                    <button className="btn btn-primary" style={{ height: 34, padding: '0 16px', fontSize: 12.5 }} onClick={salvarCertificado} disabled={!arquivo || salvando}>
                      {salvando ? 'Salvando...' : 'Salvar Certificado'}
                    </button>
                  </div>
                ) : !certificado && (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Peça a um administrador para enviar o certificado.</div>
                )}
              </div>

              {podeAlterar && (
                <div style={{ background: 'var(--bg-card2)', borderRadius: 10, padding: 14, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                    Buscar empresas com procuração (e-CAC)
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.5 }}>
                    Cole os CNPJs da aba <strong>Recebidas</strong> em Minhas Autorizações de Acesso (Portal de Serviços da Receita). O sistema confirma cada procuração e preenche município, regime e serviços automaticamente.
                  </div>
                  <textarea
                    ref={cnpjsTextareaRef}
                    className="form-control"
                    rows={4}
                    style={{ fontSize: 13, lineHeight: 1.55, fontVariantNumeric: 'tabular-nums', resize: 'vertical' }}
                    placeholder="Cole aqui os CNPJs, em qualquer formato..."
                    value={textoCnpjs}
                    onChange={e => setTextoCnpjs(e.target.value)}
                    disabled={!!progressoImportacao}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {cnpjsColados.validos.length} CNPJ(s) válido(s)
                      {qtdJaAdicionados > 0 && <span style={{ color: 'var(--dk-tx-15803d, #15803d)' }}> · {qtdJaAdicionados} já adicionado(s)</span>}
                      {cnpjsNovos.length > 0 && <span> · <strong>{cnpjsNovos.length} novo(s)</strong></span>}
                      {cnpjsColados.invalidos.length > 0 && <span style={{ color: 'var(--red)' }}> · inválidos: {cnpjsColados.invalidos.join(', ')}</span>}
                    </span>
                    <button
                      className="btn btn-primary"
                      style={{ marginLeft: 'auto', height: 32, padding: '0 14px', fontSize: 12.5 }}
                      onClick={buscarEmpresas}
                      disabled={ocupado || cnpjsNovos.length === 0 || !certificado || certVencido}
                    >
                      {progressoImportacao
                        ? `Consultando ${Math.min(progressoImportacao.feitas + 1, progressoImportacao.total)} de ${progressoImportacao.total}...`
                        : `Buscar ${cnpjsNovos.length > 0 ? `(${cnpjsNovos.length})` : ''}`}
                    </button>
                  </div>
                  {resultados.length > 0 && (
                    <div style={{ marginTop: 10, fontSize: 12, maxHeight: 160, overflowY: 'auto', background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border-light)', borderRadius: 8, padding: 10 }}>
                      {resultados.map(r => (
                        <div key={r.cnpj} style={{ color: r.ok ? 'var(--dk-tx-15803d, #15803d)' : 'var(--red)', marginBottom: 3 }}>{r.ok ? '✓' : '✕'} {r.texto}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ABA 3: IMPORTAR CERTIFICADOS A1 EM LOTE */}
          {abaModal === 'certificados' && podeAlterar && (
            <div style={{ padding: 16 }}>
              <div style={{ background: 'var(--bg-card2)', borderRadius: 10, padding: 14, border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--accent)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Enviar Certificados A1 dos clientes em lote (sem cadastrar antes)
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12, lineHeight: 1.5 }}>
                  Arraste ou selecione vários arquivos <strong>.pfx / .p12</strong> de uma vez. O sistema lê automaticamente o <strong>CNPJ</strong>, busca razão social, município IBGE e regime na Receita Federal, cadastra a empresa e salva o certificado pronto para emitir NFS-e.
                </div>

                <div
                  onDragOver={(e) => { e.preventDefault(); setArrastandoCert(true); }}
                  onDragLeave={() => setArrastandoCert(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setArrastandoCert(false);
                    if (e.dataTransfer.files?.length) adicionarArquivosLote(e.dataTransfer.files);
                  }}
                  style={{
                    border: `2px dashed ${arrastandoCert ? 'var(--accent)' : 'var(--border-dark, #cbd5e1)'}`,
                    background: arrastandoCert ? 'rgba(96,0,0,0.05)' : 'var(--bg-card, var(--dk-bg-ffffff, #fff))',
                    borderRadius: 10,
                    padding: '16px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong>Arraste os arquivos .pfx / .p12 aqui</strong> ou clique para selecionar vários de uma vez
                  </div>
                  <label className="btn btn-secondary" style={{ cursor: 'pointer', margin: 0, height: 32, padding: '0 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center' }}>
                    Selecionar Certificados (.pfx/.p12)
                    <input
                      type="file"
                      accept=".pfx,.p12"
                      multiple
                      disabled={!!progressoLoteCert}
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        if (e.target.files?.length) adicionarArquivosLote(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {filaCerts.length > 0 && (
                  <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 220 }}>
                        <label className="form-label" style={{ fontSize: 11.5 }}>
                          Senha padrão (opcional — usada nos arquivos sem senha individual)
                        </label>
                        <input
                          type="password"
                          className="form-control"
                          style={{ height: 32, fontSize: 12.5 }}
                          autoComplete="new-password"
                          placeholder="Ex.: 123456"
                          value={senhaPadraoLote}
                          onChange={(e) => setSenhaPadraoLote(e.target.value)}
                          disabled={!!progressoLoteCert}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={!!progressoLoteCert}
                        onClick={() => setFilaCerts([])}
                        style={{ height: 32, padding: '0 12px', fontSize: 12 }}
                      >
                        Limpar lista
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ height: 32, padding: '0 14px', fontSize: 12.5 }}
                        disabled={ocupado || filaCerts.length === 0}
                        onClick={importarCertificadosEmLote}
                      >
                        {progressoLoteCert
                          ? `Importando ${Math.min(progressoLoteCert.feitas + 1, progressoLoteCert.total)} de ${progressoLoteCert.total}...`
                          : `Importar ${filaCerts.length} certificado(s)`}
                      </button>
                    </div>

                    <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {filaCerts.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            background: 'var(--bg-card, var(--dk-bg-ffffff, #fff))',
                            border: '1px solid var(--border-light)',
                            borderRadius: 8,
                            padding: '5px 10px',
                          }}
                        >
                          <span style={{ flex: 1, fontSize: 12.5, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.arquivo.name}>
                            {item.arquivo.name}
                          </span>
                          <input
                            type="password"
                            className="form-control"
                            autoComplete="new-password"
                            placeholder={senhaPadraoLote ? 'Usa senha padrão' : 'Senha deste .pfx'}
                            value={item.senha}
                            disabled={!!progressoLoteCert}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFilaCerts((prev) => prev.map((x) => (x.id === item.id ? { ...x, senha: val } : x)));
                            }}
                            style={{ width: 170, height: 29, fontSize: 12, padding: '0 8px' }}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={!!progressoLoteCert}
                            onClick={() => setFilaCerts((prev) => prev.filter((x) => x.id !== item.id))}
                            title="Remover da lista"
                            style={{ padding: '3px 7px', fontSize: 11 }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {resultadosLoteCert.length > 0 && (
                  <div style={{ marginTop: 10, fontSize: 12, maxHeight: 160, overflowY: 'auto', background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--border-light)', borderRadius: 8, padding: 10 }}>
                    {resultadosLoteCert.map((r) => (
                      <div key={r.id} style={{ color: r.ok ? 'var(--dk-tx-15803d, #15803d)' : 'var(--red)', marginBottom: 3 }}>
                        {r.ok ? '✓' : '✕'} {r.texto}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 4. Barra de Status Inferior */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            padding: '7px 16px',
            background: 'var(--bg-card2, var(--dk-bg-faf9f6, #faf9f6))',
            borderTop: '1px solid var(--border, var(--dk-bd-e6e4de, #e6e4de))',
            fontSize: 11.5,
            color: 'var(--text-muted)',
            flexShrink: 0,
          }}
        >
          <span>
            {certificado ? (
              <>
                Certificado contador: <strong style={{ color: certVencido ? 'var(--red)' : 'var(--text-primary)' }}>{certificado.titular.replace(/:\d+$/, '')}</strong>
                {' · '}
                {certVencido ? 'Vencido' : `Válido até ${new Date(certificado.validoAte).toLocaleDateString('pt-BR')}`}
              </>
            ) : (
              'Nenhum certificado do contador configurado'
            )}
          </span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>
            {visiveis.length} exibida(s) · {totalProntas} pronta(s) para emitir
          </span>
        </div>
      </div>
      {empresaAcessoModal && (
        <NfseAcessoClienteModal
          empresa={{
            id: empresaAcessoModal.id,
            razaoSocial: empresaAcessoModal.razaoSocial,
            nomeFantasia: empresaAcessoModal.nomeFantasia,
            cnpj: empresaAcessoModal.cnpj,
            procuracaoStatus: empresaAcessoModal.nfseConfig?.procuracaoStatus ?? null,
          }}
          onFechar={() => setEmpresaAcessoModal(null)}
          onAtualizado={() => carregar()}
        />
      )}
    </div>
  );
}
