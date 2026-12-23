'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Empresa } from '../lib/store';
import { toast } from 'sonner';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  Radio,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import WhatsAppIcon from './WhatsAppIcon';

type TipoDocLote = 'nota' | 'boleto' | 'outro';
type StatusItemLote = 'pendente' | 'enviando' | 'enviado' | 'enfileirado' | 'erro';
type SubAbaAdminGrupo = 'radar' | 'envio';

interface GrupoWhatsApp {
  jid: string;
  nome: string;
  participantes: number;
}

interface VinculoGrupo {
  empresaId: string;
  groupJid: string;
  groupName: string;
  notificarAgenda: boolean;
}

interface GrupoAcompanhamento {
  empresaId: string;
  empresaNome: string;
  groupJid: string;
  groupName: string;
  slaStatus: 'critico' | 'aguardando' | 'em_dia' | 'sem_movimento';
  semRetornoMinutos: number;
  ultimaMensagem: {
    fromMe: boolean;
    senderName: string;
    text: string;
    timestamp: string;
  } | null;
  envioMes: {
    qtdNotas: number;
    qtdBoletos: number;
    enviadoEm: string;
  } | null;
  nfseEmitidasMes: number;
}

interface NfseDoMesItem {
  id: string;
  numero: string;
  tomadorNome: string;
  valorLiquido: number;
  dataEmissao: string;
  dataCompetencia: string;
  ambiente: string;
  temXml: boolean;
}

interface ItemArquivoLote {
  id: string;
  file: File;
  nome: string;
  tamanho: number;
  mimeType: string;
  tipo: TipoDocLote;
  legenda: string;
  status: StatusItemLote;
  erro?: string;
}

const MAX_BYTES = 12 * 1024 * 1024;
const ACCEPT_EXT = '.pdf,.xml,.jpg,.jpeg,.png,.webp';

function mesAtualYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatarCompetenciaBr(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  return `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
}

function formatarTempoEspera(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d ${h % 24}h`;
}

function classificarArquivo(nome: string): TipoDocLote {
  const lower = nome.toLowerCase();
  if (/(boleto|bol[_ -]|fatura|cobran[cç]a|duplicata|guia|darf|das|fgts|inss|gps|gnre)/i.test(lower)) {
    return 'boleto';
  }
  if (/(nfse|nfe|nf[_ -]?e|nota|danfse|danfe|\.xml$)/i.test(lower)) {
    return 'nota';
  }
  return 'outro';
}

function proximoTipo(atual: TipoDocLote): TipoDocLote {
  if (atual === 'nota') return 'boleto';
  if (atual === 'boleto') return 'outro';
  return 'nota';
}

function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function arquivoParaBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes('base64,') ? res.split('base64,')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error(`Falha ao ler ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function labelTipo(tipo: TipoDocLote): string {
  if (tipo === 'nota') return 'Nota Fiscal';
  if (tipo === 'boleto') return 'Boleto';
  return 'Documento';
}

export default function AdminEnvioLoteGrupo({ empresas }: { empresas: Empresa[] }) {
  const [subAba, setSubAba] = useState<SubAbaAdminGrupo>('radar');
  const [competencia, setCompetencia] = useState<string>(mesAtualYmd);

  // Radar de Grupos (SLA + Controle Mensal)
  const [radarGrupos, setRadarGrupos] = useState<GrupoAcompanhamento[]>([]);
  const [radarResumo, setRadarResumo] = useState({
    totalGrupos: 0,
    criticos: 0,
    aguardando: 0,
    emDia: 0,
    faltaEnvioMes: 0,
    enviadosMes: 0,
  });
  const [carregandoRadar, setCarregandoRadar] = useState(false);
  const [filtroRadar, setFiltroRadar] = useState<'todos' | 'sem_retorno' | 'falta_mes' | 'em_dia'>('todos');
  const [buscaRadar, setBuscaRadar] = useState('');

  // Resposta rápida inline + histórico de mensagens no Radar
  const [respondendoGroupJid, setRespondendoGroupJid] = useState<string | null>(null);
  const [mensagensGrupoAberto, setMensagensGrupoAberto] = useState<
    Array<{ id: string; fromMe: boolean; senderName: string; text: string; timestamp: string }>
  >([]);
  const [carregandoMsgsGrupo, setCarregandoMsgsGrupo] = useState(false);
  const [textoRespostaRapida, setTextoRespostaRapida] = useState('');
  const [sugerindoIa, setSugerindoIa] = useState(false);
  const [enviandoRespostaRapida, setEnviandoRespostaRapida] = useState(false);

  // Envio em Lote (Notas + Boletos)
  const [grupos, setGrupos] = useState<GrupoWhatsApp[]>([]);
  const [vinculos, setVinculos] = useState<VinculoGrupo[]>([]);
  const [sessaoConectada, setSessaoConectada] = useState<boolean | null>(null);
  const [carregandoGrupos, setCarregandoGrupos] = useState(false);

  const [empresaId, setEmpresaId] = useState('');
  const [groupJid, setGroupJid] = useState('');
  const [buscaGrupo, setBuscaGrupo] = useState('');
  const [salvandoVinculo, setSalvandoVinculo] = useState(false);

  // NFS-e emitidas no mês da empresa selecionada
  const [nfseDoMes, setNfseDoMes] = useState<NfseDoMesItem[]>([]);
  const [nfseSelecionadasIds, setNfseSelecionadasIds] = useState<string[]>([]);
  const [carregandoNfseMes, setCarregandoNfseMes] = useState(false);

  const [itens, setItens] = useState<ItemArquivoLote[]>([]);
  const [arrastando, setArrastando] = useState(false);

  const [usarCapa, setUsarCapa] = useState(true);
  const [mensagemCapa, setMensagemCapa] = useState('');
  const [capaEditadaManual, setCapaEditadaManual] = useState(false);

  const [enviando, setEnviando] = useState(false);
  const [progresso, setProgresso] = useState({ atual: 0, total: 0 });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const empresasOrdenadas = useMemo(
    () =>
      [...empresas].sort((a, b) =>
        (a.nomeFantasia || a.razaoSocial || '').localeCompare(
          b.nomeFantasia || b.razaoSocial || '',
          'pt-BR'
        )
      ),
    [empresas]
  );

  const carregarRadar = useCallback(async () => {
    setCarregandoRadar(true);
    try {
      const res = await fetch(
        `/api/administrativo/grupos-acompanhamento?competencia=${encodeURIComponent(competencia)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar radar de grupos');
      setRadarGrupos(Array.isArray(data.grupos) ? data.grupos : []);
      if (data.resumo) setRadarResumo(data.resumo);
    } catch (err) {
      toast.error((err as Error).message || 'Falha ao carregar radar de grupos.');
    } finally {
      setCarregandoRadar(false);
    }
  }, [competencia]);

  const carregarGrupos = useCallback(async () => {
    setCarregandoGrupos(true);
    try {
      const res = await fetch('/api/agenda/grupos');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao carregar grupos');
      setGrupos(Array.isArray(data.gruposWhatsApp) ? data.gruposWhatsApp : []);
      setVinculos(Array.isArray(data.vinculos) ? data.vinculos : []);
      setSessaoConectada(Boolean(data.sessaoConectada));
    } catch (err) {
      toast.error((err as Error).message || 'Não foi possível listar os grupos do WhatsApp.');
    } finally {
      setCarregandoGrupos(false);
    }
  }, []);

  const carregarNfseDaEmpresaNoMes = useCallback(
    async (empId: string) => {
      if (!empId) {
        setNfseDoMes([]);
        setNfseSelecionadasIds([]);
        return;
      }
      setCarregandoNfseMes(true);
      try {
        const res = await fetch(
          `/api/administrativo/grupos-acompanhamento?competencia=${encodeURIComponent(competencia)}&empresaId=${encodeURIComponent(empId)}`
        );
        const data = await res.json();
        const lista: NfseDoMesItem[] = Array.isArray(data.nfseDoMes) ? data.nfseDoMes : [];
        setNfseDoMes(lista);
        setNfseSelecionadasIds(lista.filter((n) => n.temXml).map((n) => n.id));
      } catch {
        setNfseDoMes([]);
        setNfseSelecionadasIds([]);
      } finally {
        setCarregandoNfseMes(false);
      }
    },
    [competencia]
  );

  useEffect(() => {
    carregarRadar();
    carregarGrupos();
  }, [carregarRadar, carregarGrupos]);

  useEffect(() => {
    if (empresaId) {
      carregarNfseDaEmpresaNoMes(empresaId);
    }
  }, [empresaId, competencia, carregarNfseDaEmpresaNoMes]);

  const handleSelecionarEmpresa = (novaEmpresaId: string) => {
    setEmpresaId(novaEmpresaId);
    if (!novaEmpresaId) {
      setNfseDoMes([]);
      setNfseSelecionadasIds([]);
      return;
    }
    const vinc = vinculos.find((v) => v.empresaId === novaEmpresaId);
    if (vinc?.groupJid) {
      setGroupJid(vinc.groupJid);
      setGrupos((prev) => {
        if (prev.some((g) => g.jid === vinc.groupJid)) return prev;
        return [{ jid: vinc.groupJid, nome: vinc.groupName || vinc.groupJid, participantes: 0 }, ...prev];
      });
    }
  };

  const abrirEnvioParaGrupo = (g: GrupoAcompanhamento) => {
    setEmpresaId(g.empresaId);
    setGroupJid(g.groupJid);
    setGrupos((prev) => {
      if (prev.some((x) => x.jid === g.groupJid)) return prev;
      return [{ jid: g.groupJid, nome: g.groupName, participantes: 0 }, ...prev];
    });
    setCapaEditadaManual(false);
    setSubAba('envio');
  };

  const handleSugerirRespostaGrupo = async (g: GrupoAcompanhamento) => {
    setSugerindoIa(true);
    try {
      const res = await fetch('/api/administrativo/grupos-acompanhamento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sugerir_resposta',
          groupJid: g.groupJid,
          empresaNome: g.empresaNome,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao sugerir resposta');
      setTextoRespostaRapida(data.sugestao || '');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSugerindoIa(false);
    }
  };

  const carregarMensagensDoGrupo = async (gJid: string) => {
    setCarregandoMsgsGrupo(true);
    try {
      const res = await fetch(
        `/api/administrativo/grupos-acompanhamento?groupJid=${encodeURIComponent(gJid)}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.mensagens)) {
        setMensagensGrupoAberto(data.mensagens);
      }
    } catch {
      setMensagensGrupoAberto([]);
    } finally {
      setCarregandoMsgsGrupo(false);
    }
  };

  const handleEnviarRespostaRapida = async (g: GrupoAcompanhamento) => {
    if (!textoRespostaRapida.trim()) {
      toast.error('Digite ou gere uma resposta antes de enviar.');
      return;
    }
    setEnviandoRespostaRapida(true);
    try {
      const res = await fetch('/api/administrativo/grupos-acompanhamento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'responder_grupo',
          groupJid: g.groupJid,
          texto: textoRespostaRapida.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao responder no grupo');
      toast.success(`Retorno enviado no grupo ${g.groupName}!`);
      setRespondendoGroupJid(null);
      setTextoRespostaRapida('');
      carregarRadar();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setEnviandoRespostaRapida(false);
    }
  };

  const radarFiltrado = useMemo(() => {
    const q = buscaRadar.trim().toLowerCase();
    return radarGrupos.filter((g) => {
      if (filtroRadar === 'sem_retorno' && g.slaStatus !== 'critico' && g.slaStatus !== 'aguardando') return false;
      if (filtroRadar === 'falta_mes' && Boolean(g.envioMes)) return false;
      if (filtroRadar === 'em_dia' && g.slaStatus !== 'em_dia') return false;
      if (q && !g.empresaNome.toLowerCase().includes(q) && !g.groupName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [radarGrupos, filtroRadar, buscaRadar]);

  const vinculoAtual = useMemo(
    () => vinculos.find((v) => v.empresaId === empresaId),
    [vinculos, empresaId]
  );

  const gruposFiltrados = useMemo(() => {
    const q = buscaGrupo.trim().toLowerCase();
    if (!q) return grupos;
    return grupos.filter(
      (g) => g.nome.toLowerCase().includes(q) || g.jid.toLowerCase().includes(q)
    );
  }, [grupos, buscaGrupo]);

  const grupoSelecionado = useMemo(
    () => grupos.find((g) => g.jid === groupJid),
    [grupos, groupJid]
  );

  const contadores = useMemo(() => {
    let notas = 0;
    let boletos = 0;
    let outros = 0;
    let pendentes = 0;
    let enviados = 0;
    let falhas = 0;
    let bytes = 0;
    for (const item of itens) {
      if (item.tipo === 'nota') notas++;
      else if (item.tipo === 'boleto') boletos++;
      else outros++;
      if (item.status === 'pendente') pendentes++;
      else if (item.status === 'enviado' || item.status === 'enfileirado') enviados++;
      else if (item.status === 'erro') falhas++;
      bytes += item.tamanho;
    }
    return { notas, boletos, outros, pendentes, enviados, falhas, bytes };
  }, [itens]);

  // Monta mensagem de abertura automática completa para o mês (Notas do sistema + Boletos subidos)
  useEffect(() => {
    if (capaEditadaManual) return;
    const compBr = formatarCompetenciaBr(competencia);
    const emp = empresas.find((e) => e.id === empresaId);
    const empNome = emp ? ` — ${emp.nomeFantasia || emp.razaoSocial}` : '';
    const totalNotas = contadores.notas + nfseSelecionadasIds.length;
    const linhas: string[] = [`Olá pessoal! Seguem os documentos da competência *${compBr}*${empNome}:`];

    if (nfseSelecionadasIds.length > 0) {
      const selecionadas = nfseDoMes.filter((n) => nfseSelecionadasIds.includes(n.id));
      const nums = selecionadas.map((n) => `nº ${n.numero}`).join(', ');
      linhas.push(`• 📄 NFS-e emitida(s): ${nums}`);
    } else if (totalNotas > 0) {
      linhas.push(`• 📄 ${totalNotas} ${totalNotas === 1 ? 'Nota Fiscal' : 'Notas Fiscais'}`);
    }
    if (contadores.boletos > 0) {
      linhas.push(`• 🧾 ${contadores.boletos} ${contadores.boletos === 1 ? 'Boleto do mês' : 'Boletos do mês'}`);
    }
    if (contadores.outros > 0) {
      linhas.push(`• 📎 ${contadores.outros} ${contadores.outros === 1 ? 'Documento complementar' : 'Documentos complementares'}`);
    }
    linhas.push(`Qualquer dúvida, estamos à disposição por aqui!`);
    setMensagemCapa(linhas.join('\n'));
  }, [
    competencia,
    empresaId,
    empresas,
    contadores.notas,
    contadores.boletos,
    contadores.outros,
    nfseSelecionadasIds,
    nfseDoMes,
    capaEditadaManual,
  ]);

  const adicionarArquivos = useCallback((fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    const novos: ItemArquivoLote[] = [];
    let ignoradosGrandes = 0;

    for (const file of arr) {
      if (file.size > MAX_BYTES) {
        ignoradosGrandes++;
        continue;
      }
      const tipo = classificarArquivo(file.name);
      novos.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        nome: file.name,
        tamanho: file.size,
        mimeType:
          file.type || (file.name.toLowerCase().endsWith('.xml') ? 'application/xml' : 'application/pdf'),
        tipo,
        legenda: '',
        status: 'pendente',
      });
    }

    if (ignoradosGrandes > 0) {
      toast.warning(`${ignoradosGrandes} arquivo(s) ignorado(s) por excederem o limite de 12 MB.`);
    }

    if (novos.length > 0) {
      setItens((prev) => [...prev, ...novos]);
      toast.success(`${novos.length} arquivo(s) adicionado(s) à fila.`);
    }
  }, []);

  const handleSalvarVinculo = async () => {
    if (!empresaId || !groupJid) return;
    setSalvandoVinculo(true);
    try {
      const res = await fetch('/api/agenda/grupos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          empresaId,
          groupJid,
          groupName: grupoSelecionado?.nome || groupJid,
          notificarAgenda: vinculoAtual?.notificarAgenda ?? true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao vincular grupo');
      setVinculos((prev) => {
        const sem = prev.filter((v) => v.empresaId !== empresaId);
        return [
          ...sem,
          {
            empresaId,
            groupJid,
            groupName: grupoSelecionado?.nome || groupJid,
            notificarAgenda: vinculoAtual?.notificarAgenda ?? true,
          },
        ];
      });
      toast.success('Grupo salvo como padrão para esta empresa!');
      carregarRadar();
    } catch (err) {
      toast.error((err as Error).message || 'Falha ao salvar vínculo.');
    } finally {
      setSalvandoVinculo(false);
    }
  };

  const dispararLote = async (somenteFalhas = false) => {
    if (!groupJid) {
      toast.error('Selecione o grupo de WhatsApp de destino.');
      return;
    }

    const filaArquivos = itens.filter((i) =>
      somenteFalhas ? i.status === 'erro' : i.status === 'pendente' || i.status === 'erro'
    );
    const nfseParaEnviar = somenteFalhas ? [] : nfseSelecionadasIds;
    const totalPassos = (nfseParaEnviar.length > 0 ? 1 : 0) + filaArquivos.length;

    if (totalPassos === 0) {
      toast.info('Selecione ao menos uma NFS-e do mês ou suba um boleto/arquivo.');
      return;
    }

    setEnviando(true);
    setProgresso({ atual: 0, total: totalPassos });

    let passo = 0;
    let enviadosOk = 0;
    let falhasCount = 0;
    let capaJaEnviada = false;

    // 1. Envia primeiro a mensagem de abertura + NFS-e emitidas selecionadas do sistema (gerando DANFSe PDF)
    if (nfseParaEnviar.length > 0) {
      passo++;
      setProgresso({ atual: passo, total: totalPassos });
      try {
        const res = await fetch('/api/administrativo/enviar-lote-grupo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            groupJid,
            empresaId: empresaId || undefined,
            competencia,
            registrarEnvioMensal: true,
            mensagemCapa: usarCapa && mensagemCapa.trim() ? mensagemCapa.trim() : undefined,
            nfseIds: nfseParaEnviar,
            arquivos: [],
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
        capaJaEnviada = true;
        enviadosOk += Number(data.enviados || 0);
        falhasCount += Number(data.falhas || 0);
      } catch (err) {
        falhasCount += nfseParaEnviar.length;
        toast.error(`Falha ao enviar NFS-e do sistema: ${(err as Error).message}`);
      }
      if (filaArquivos.length > 0) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    // 2. Envia os boletos/arquivos subidos manualmente (1 por requisição para nunca estourar payload)
    for (let idx = 0; idx < filaArquivos.length; idx++) {
      const item = filaArquivos[idx];
      passo++;
      setProgresso({ atual: passo, total: totalPassos });

      setItens((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'enviando', erro: undefined } : x))
      );

      try {
        const base64 = await arquivoParaBase64(item.file);
        const enviarCapaNeste =
          !capaJaEnviada && idx === 0 && !somenteFalhas && usarCapa && mensagemCapa.trim().length > 0;

        const res = await fetch('/api/administrativo/enviar-lote-grupo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            groupJid,
            empresaId: empresaId || undefined,
            competencia,
            registrarEnvioMensal: true,
            mensagemCapa: enviarCapaNeste ? mensagemCapa.trim() : undefined,
            arquivos: [
              {
                nome: item.nome,
                tipo: item.tipo,
                mimeType: item.mimeType,
                base64,
                legenda: item.legenda.trim() || undefined,
              },
            ],
          }),
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `Erro HTTP ${res.status}`);
        if (enviarCapaNeste) capaJaEnviada = true;

        const r0 = Array.isArray(data.resultados) ? data.resultados[0] : null;
        if (r0?.ok) {
          enviadosOk++;
          setItens((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? { ...x, status: r0.queued ? 'enfileirado' : 'enviado', erro: undefined }
                : x
            )
          );
        } else {
          falhasCount++;
          const msgErro = r0?.error || data.error || 'Falha no envio';
          setItens((prev) =>
            prev.map((x) => (x.id === item.id ? { ...x, status: 'erro', erro: msgErro } : x))
          );
        }
      } catch (err) {
        falhasCount++;
        const msgErro = (err as Error).message || 'Erro de conexão';
        setItens((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'erro', erro: msgErro } : x))
        );
      }

      if (idx < filaArquivos.length - 1) {
        await new Promise((r) => setTimeout(r, 350));
      }
    }

    setEnviando(false);
    carregarRadar();

    if (falhasCount === 0) {
      toast.success(`${enviadosOk} documento(s) enviado(s) no grupo com sucesso!`);
    } else if (enviadosOk > 0) {
      toast.warning(`${enviadosOk} enviado(s) e ${falhasCount} com falha.`);
    } else {
      toast.error(`Falha ao enviar os documentos. Verifique a conexão do WhatsApp.`);
    }
  };

  const totalItensEnvio = contadores.pendentes + contadores.falhas + nfseSelecionadasIds.length;

  return (
    <div className="nfse-workbench-frame" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Cabeçalho + Seletor de Sub-aba */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          paddingBottom: 14,
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'rgba(37, 211, 102, 0.12)',
              border: '1px solid rgba(37, 211, 102, 0.28)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <WhatsAppIcon size={20} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--text-primary)' }}>
              Grupos de Clientes · Radar de Retorno & Envio Mensal
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              Acompanhe todos os grupos de clientes para não deixar faltar retorno e envie NFS-e do mês + boletos direto no grupo em 1 clique.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="month"
            className="form-control"
            value={competencia}
            onChange={(e) => {
              if (e.target.value) setCompetencia(e.target.value);
            }}
            style={{ width: 'auto', fontSize: 12.5, padding: '5px 9px' }}
            title="Competência mensal"
          />

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              onClick={() => setSubAba('radar')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                border: subAba === 'radar' ? '1px solid var(--accent)' : '1px solid var(--border)',
                background: subAba === 'radar' ? 'var(--accent)' : 'var(--bg-card)',
                color: subAba === 'radar' ? '#fff' : 'var(--text-primary)',
              }}
            >
              <Radio size={13} />
              Radar de Grupos ({radarResumo.criticos + radarResumo.aguardando} sem retorno)
            </button>
            <button
              type="button"
              onClick={() => setSubAba('envio')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                border: subAba === 'envio' ? '1px solid var(--accent)' : '1px solid var(--border)',
                background: subAba === 'envio' ? 'var(--accent)' : 'var(--bg-card)',
                color: subAba === 'envio' ? '#fff' : 'var(--text-primary)',
              }}
            >
              <Send size={13} />
              Enviar Notas & Boletos
            </button>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              carregarRadar();
              carregarGrupos();
            }}
            disabled={carregandoRadar || carregandoGrupos || enviando}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, padding: '6px 10px' }}
          >
            <RefreshCw size={13} className={carregandoRadar || carregandoGrupos ? 'animate-spin' : ''} />
            Atualizar
          </button>
        </div>
      </div>

      {/* SUB-ABA 1: RADAR DE GRUPOS DE CLIENTES */}
      {subAba === 'radar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div style={{ background: 'rgba(220, 38, 38, 0.06)', border: '1px solid rgba(220, 38, 38, 0.22)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-b91c1c, #b91c1c)' }}>Sem retorno (+2h)</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-b91c1c, #b91c1c)', marginTop: 2 }}>{radarResumo.criticos}</div>
            </div>
            <div style={{ background: 'rgba(217, 119, 6, 0.07)', border: '1px solid rgba(217, 119, 6, 0.22)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-b45309, #b45309)' }}>Aguardando retorno</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-b45309, #b45309)', marginTop: 2 }}>{radarResumo.aguardando}</div>
            </div>
            <div style={{ background: 'rgba(22, 163, 74, 0.06)', border: '1px solid rgba(22, 163, 74, 0.22)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--dk-tx-15803d, #15803d)' }}>Grupos em dia</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--dk-tx-15803d, #15803d)', marginTop: 2 }}>{radarResumo.emDia}</div>
            </div>
            <div style={{ background: 'var(--bg-card2)', border: '1px solid var(--border)', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--accent)' }}>
                Falta Nota/Boleto ({formatarCompetenciaBr(competencia)})
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)', marginTop: 2 }}>
                {radarResumo.faltaEnvioMes} <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>/ {radarResumo.totalGrupos}</span>
              </div>
            </div>
          </div>

          {/* Filtros */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {[
                { k: 'todos' as const, label: `Todos (${radarGrupos.length})` },
                { k: 'sem_retorno' as const, label: `Sem retorno (${radarResumo.criticos + radarResumo.aguardando})` },
                { k: 'falta_mes' as const, label: `Falta Nota/Boleto (${radarResumo.faltaEnvioMes})` },
                { k: 'em_dia' as const, label: `Em dia (${radarResumo.emDia})` },
              ].map((f) => (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => setFiltroRadar(f.k)}
                  style={{
                    padding: '5px 11px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: filtroRadar === f.k ? '1px solid var(--accent)' : '1px solid var(--border)',
                    background: filtroRadar === f.k ? 'rgba(96, 0, 0, 0.08)' : 'var(--bg-card2)',
                    color: filtroRadar === f.k ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              className="form-control"
              placeholder="Buscar empresa ou grupo..."
              value={buscaRadar}
              onChange={(e) => setBuscaRadar(e.target.value)}
              style={{ maxWidth: 260, fontSize: 12.5, padding: '6px 10px' }}
            />
          </div>

          {/* Lista de Grupos Monitorados */}
          {carregandoRadar ? (
            <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
              Verificando mensagens e envios dos grupos...
            </div>
          ) : radarFiltrado.length === 0 ? (
            <div style={{ padding: 30, textAlign: 'center', border: '1px dashed var(--border)', borderRadius: 12, background: 'var(--bg-card2)', fontSize: 13, color: 'var(--text-muted)' }}>
              {radarGrupos.length === 0
                ? 'Nenhum grupo vinculado a empresa ainda. Use a aba "Enviar Notas & Boletos" → selecione Empresa + Grupo → "Lembrar grupo" para começar a monitorar.'
                : 'Nenhum grupo encontrado para este filtro.'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {radarFiltrado.map((g) => {
                const abertoResponder = respondendoGroupJid === g.groupJid;
                const badgeSla =
                  g.slaStatus === 'critico'
                    ? { bg: 'rgba(220, 38, 38, 0.12)', color: '#b91c1c', label: `Sem retorno há ${formatarTempoEspera(g.semRetornoMinutos)}` }
                    : g.slaStatus === 'aguardando'
                      ? { bg: 'rgba(217, 119, 6, 0.12)', color: '#b45309', label: `Aguardando há ${formatarTempoEspera(g.semRetornoMinutos)}` }
                      : g.slaStatus === 'em_dia'
                        ? { bg: 'rgba(22, 163, 74, 0.1)', color: '#15803d', label: 'Em dia' }
                        : { bg: 'var(--bg-card2)', color: 'var(--text-muted)', label: 'Sem histórico recente' };

                return (
                  <div
                    key={`${g.empresaId}-${g.groupJid}`}
                    style={{
                      border: `1px solid ${g.slaStatus === 'critico' ? 'rgba(220, 38, 38, 0.35)' : 'var(--border)'}`,
                      borderRadius: 12,
                      padding: 14,
                      background: 'var(--bg-card)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14.5, color: 'var(--text-primary)' }}>{g.empresaNome}</strong>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>· 👥 {g.groupName}</span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: 11.5,
                              fontWeight: 700,
                              background: badgeSla.bg,
                              color: badgeSla.color,
                            }}
                          >
                            {g.slaStatus === 'critico' ? <AlertCircle size={11} /> : g.slaStatus === 'aguardando' ? <Clock size={11} /> : <CheckCircle2 size={11} />}
                            {badgeSla.label}
                          </span>
                          {g.envioMes ? (
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 600,
                                background: 'rgba(22, 163, 74, 0.1)',
                                color: 'var(--dk-tx-15803d, #15803d)',
                              }}
                            >
                              ✓ Mês enviado ({g.envioMes.qtdNotas} NF · {g.envioMes.qtdBoletos} boleto)
                            </span>
                          ) : (
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 600,
                                background: 'rgba(96, 0, 0, 0.08)',
                                color: 'var(--accent)',
                              }}
                            >
                              Falta enviar mês{g.nfseEmitidasMes > 0 ? ` (${g.nfseEmitidasMes} NFS-e pronta)` : ''}
                            </span>
                          )}
                        </div>

                        {g.ultimaMensagem && (
                          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                            <strong>{g.ultimaMensagem.fromMe ? 'Equipe:' : `${g.ultimaMensagem.senderName || 'Cliente'}:`}</strong>{' '}
                            “{g.ultimaMensagem.text}”
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            if (abertoResponder) {
                              setRespondendoGroupJid(null);
                              setMensagensGrupoAberto([]);
                            } else {
                              setRespondendoGroupJid(g.groupJid);
                              setTextoRespostaRapida('');
                              carregarMensagensDoGrupo(g.groupJid);
                            }
                          }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '6px 10px' }}
                        >
                          <MessageSquare size={13} />
                          Ver mensagens / Responder
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => abrirEnvioParaGrupo(g)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 12,
                            padding: '6px 11px',
                            background: '#15803d',
                            borderColor: '#15803d',
                          }}
                        >
                          <WhatsAppIcon size={13} color="#ffffff" />
                          Enviar Nota / Boleto
                        </button>
                      </div>
                    </div>

                    {/* Caixa inline de histórico + resposta rápida no grupo */}
                    {abertoResponder && (
                      <div
                        style={{
                          background: 'var(--bg-card2)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          padding: 12,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            maxHeight: 240,
                            overflowY: 'auto',
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            padding: 10,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          {carregandoMsgsGrupo ? (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
                              Carregando mensagens do grupo...
                            </div>
                          ) : mensagensGrupoAberto.length === 0 ? (
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
                              Nenhuma mensagem sincronizada deste grupo ainda.
                            </div>
                          ) : (
                            mensagensGrupoAberto.map((m) => (
                              <div
                                key={m.id}
                                style={{
                                  alignSelf: m.fromMe ? 'flex-end' : 'flex-start',
                                  maxWidth: '82%',
                                  padding: '6px 10px',
                                  borderRadius: 9,
                                  background: m.fromMe ? 'rgba(22, 163, 74, 0.1)' : 'var(--bg-card2)',
                                  border: `1px solid ${m.fromMe ? 'rgba(22, 163, 74, 0.25)' : 'var(--border)'}`,
                                  fontSize: 12.5,
                                }}
                              >
                                <div style={{ fontSize: 11, fontWeight: 700, color: m.fromMe ? 'var(--dk-tx-15803d, #15803d)' : 'var(--accent)' }}>
                                  {m.fromMe ? 'Equipe' : m.senderName}
                                </div>
                                <div style={{ color: 'var(--text-primary)', whiteSpace: 'pre-wrap' }}>{m.text}</div>
                              </div>
                            ))
                          )}
                        </div>
                        <textarea
                          className="form-control"
                          rows={2}
                          value={textoRespostaRapida}
                          onChange={(e) => setTextoRespostaRapida(e.target.value)}
                          placeholder={`Escreva o retorno para o grupo ${g.groupName}...`}
                          style={{ fontSize: 13 }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={sugerindoIa}
                            onClick={() => handleSugerirRespostaGrupo(g)}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}
                          >
                            {sugerindoIa ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                            {sugerindoIa ? 'Gerando...' : 'Sugerir resposta com IA'}
                          </button>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setRespondendoGroupJid(null)}
                              style={{ fontSize: 12 }}
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={enviandoRespostaRapida || !textoRespostaRapida.trim()}
                              onClick={() => handleEnviarRespostaRapida(g)}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 12.5,
                                background: '#15803d',
                                borderColor: '#15803d',
                              }}
                            >
                              {enviandoRespostaRapida ? <Loader2 size={12} className="animate-spin" /> : <WhatsAppIcon size={13} color="#ffffff" />}
                              Enviar no grupo
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 2: ENVIO MENSAL DE NOTA & BOLETO NO GRUPO */}
      {subAba === 'envio' && (
        <>
          {/* Status WhatsApp */}
          {sessaoConectada !== null && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  background: sessaoConectada ? 'rgba(22, 163, 74, 0.1)' : 'rgba(217, 119, 6, 0.1)',
                  color: sessaoConectada ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b45309, #b45309)',
                  border: `1px solid ${sessaoConectada ? 'rgba(22, 163, 74, 0.25)' : 'rgba(217, 119, 6, 0.25)'}`,
                }}
              >
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: sessaoConectada ? '#16a34a' : '#d97706' }} />
                {sessaoConectada ? 'WhatsApp conectado' : 'Envio via fila (WhatsApp offline)'}
              </span>
            </div>
          )}

          {/* Passo 1: Destino (Empresa + Grupo) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 14,
              background: 'var(--bg-card2)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 16,
            }}
          >
            <div>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--text-muted)',
                  marginBottom: 6,
                }}
              >
                1. Empresa (puxa grupo vinculado e NFS-e do mês)
              </label>
              <select
                className="form-control"
                value={empresaId}
                onChange={(e) => handleSelecionarEmpresa(e.target.value)}
                disabled={enviando}
              >
                <option value="">— Selecionar manualmente o grupo —</option>
                {empresasOrdenadas.map((emp) => {
                  const temVinculo = vinculos.some((v) => v.empresaId === emp.id);
                  return (
                    <option key={emp.id} value={emp.id}>
                      {emp.nomeFantasia || emp.razaoSocial}
                      {temVinculo ? ' ✓ (grupo vinculado)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--text-muted)',
                  }}
                >
                  2. Grupo de WhatsApp de destino *
                </label>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  {grupos.length} grupo(s) disponível(is)
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexDirection: 'column' }}>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Filtrar grupo pelo nome..."
                  value={buscaGrupo}
                  onChange={(e) => setBuscaGrupo(e.target.value)}
                  disabled={enviando}
                  style={{ fontSize: 13, padding: '7px 10px' }}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="form-control"
                    value={groupJid}
                    onChange={(e) => setGroupJid(e.target.value)}
                    disabled={enviando || carregandoGrupos}
                    style={{ flex: 1 }}
                  >
                    <option value="">
                      {carregandoGrupos ? 'Carregando grupos...' : '— Escolha o grupo de destino —'}
                    </option>
                    {gruposFiltrados.map((g) => (
                      <option key={g.jid} value={g.jid}>
                        {g.nome}
                        {g.participantes > 0 ? ` (${g.participantes} membros)` : ''}
                      </option>
                    ))}
                  </select>

                  {empresaId && groupJid && vinculoAtual?.groupJid !== groupJid && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleSalvarVinculo}
                      disabled={salvandoVinculo || enviando}
                      title="Salvar este grupo como padrão desta empresa"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap', fontSize: 12.5 }}
                    >
                      <Save size={13} />
                      {salvandoVinculo ? 'Salvando...' : 'Lembrar grupo'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Bloco Automático: NFS-e já emitidas no mês para esta empresa */}
          {empresaId && (
            <div
              style={{
                background: 'var(--bg-card2)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                  <FileText size={15} style={{ color: 'var(--dk-tx-1d4ed8, #1d4ed8)' }} />
                  NFS-e emitidas no sistema ({formatarCompetenciaBr(competencia)}) — anexa o PDF DANFSe automaticamente
                </div>
                {carregandoNfseMes && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Buscando notas...</span>}
              </div>

              {!carregandoNfseMes && nfseDoMes.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                  Nenhuma NFS-e emitida encontrada para esta empresa em {formatarCompetenciaBr(competencia)}. Você pode subir o PDF/XML da nota manualmente abaixo.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                  {nfseDoMes.map((n) => {
                    const checked = nfseSelecionadasIds.includes(n.id);
                    return (
                      <label
                        key={n.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '7px 10px',
                          borderRadius: 8,
                          background: checked ? 'rgba(37, 99, 235, 0.06)' : 'var(--bg-card)',
                          border: `1px solid ${checked ? 'rgba(37, 99, 235, 0.3)' : 'var(--border)'}`,
                          fontSize: 12.5,
                          cursor: n.temXml ? 'pointer' : 'not-allowed',
                          opacity: n.temXml ? 1 : 0.6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            type="checkbox"
                            disabled={!n.temXml || enviando}
                            checked={checked}
                            onChange={(e) => {
                              setNfseSelecionadasIds((prev) =>
                                e.target.checked ? [...prev, n.id] : prev.filter((x) => x !== n.id)
                              );
                            }}
                          />
                          <strong>NFS-e nº {n.numero}</strong>
                          <span style={{ color: 'var(--text-secondary)' }}>· {n.tomadorNome}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, color: 'var(--text-primary)' }}>
                          <span>{Number(n.valorLiquido || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</span>
                          <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--text-muted)' }}>{n.dataEmissao}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Passo 2: Dropzone de Boletos e Arquivos */}
          <div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!enviando) setArrastando(true);
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrastando(false);
                if (enviando) return;
                if (e.dataTransfer.files?.length) {
                  adicionarArquivos(e.dataTransfer.files);
                }
              }}
              onClick={() => !enviando && fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${arrastando ? 'var(--accent)' : 'var(--border)'}`,
                background: arrastando ? 'rgba(96, 0, 0, 0.04)' : 'var(--bg-card)',
                borderRadius: 12,
                padding: '22px 20px',
                textAlign: 'center',
                cursor: enviando ? 'not-allowed' : 'pointer',
                transition: 'border-color 0.15s ease, background 0.15s ease',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPT_EXT}
                style={{ display: 'none' }}
                onChange={(e) => {
                  if (e.target.files?.length) {
                    adicionarArquivos(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  background: 'var(--bg-card2)',
                  border: '1px solid var(--border)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 8,
                  color: 'var(--accent)',
                }}
              >
                <UploadCloud size={20} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                Arraste os boletos do mês (e notas extras) aqui ou clique para selecionar
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                Aceita múltiplos PDF, XML e imagens (JPG, PNG, WEBP) · até 12 MB cada · classificação automática pelo nome
              </div>
            </div>
          </div>

          {/* Lista de arquivos selecionados */}
          {itens.length > 0 && (
            <div style={{ border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg-card)', overflow: 'hidden' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: '10px 14px',
                  background: 'var(--bg-card2)',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>{itens.length} arquivo(s)</strong>
                  <span style={{ color: 'var(--text-muted)' }}>· {formatarTamanho(contadores.bytes)}</span>
                  {contadores.notas > 0 && (
                    <span style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(37, 99, 235, 0.1)', color: 'var(--dk-tx-1d4ed8, #1d4ed8)', fontWeight: 600, fontSize: 11.5 }}>
                      {contadores.notas} Nota(s)
                    </span>
                  )}
                  {contadores.boletos > 0 && (
                    <span style={{ padding: '2px 8px', borderRadius: 999, background: 'rgba(217, 119, 6, 0.12)', color: 'var(--dk-tx-b45309, #b45309)', fontWeight: 600, fontSize: 11.5 }}>
                      {contadores.boletos} Boleto(s)
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {contadores.enviados > 0 && !enviando && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '4px 10px' }}
                      onClick={() =>
                        setItens((prev) => prev.filter((i) => i.status !== 'enviado' && i.status !== 'enfileirado'))
                      }
                    >
                      Limpar enviados
                    </button>
                  )}
                  {!enviando && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: 12, padding: '4px 10px' }}
                      onClick={() => setItens([])}
                    >
                      Limpar lista
                    </button>
                  )}
                </div>
              </div>

              <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                {itens.map((item) => {
                  const badgeStyle =
                    item.tipo === 'nota'
                      ? { bg: 'rgba(37, 99, 235, 0.1)', color: '#1d4ed8', icon: <FileText size={12} /> }
                      : item.tipo === 'boleto'
                        ? { bg: 'rgba(217, 119, 6, 0.12)', color: '#b45309', icon: <Receipt size={12} /> }
                        : { bg: 'rgba(100, 116, 139, 0.12)', color: '#475569', icon: <Paperclip size={12} /> };

                  return (
                    <div
                      key={item.id}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '118px minmax(180px, 1.3fr) minmax(160px, 1fr) 128px 34px',
                        gap: 10,
                        alignItems: 'center',
                        padding: '9px 14px',
                        borderBottom: '1px solid var(--border)',
                        background:
                          item.status === 'enviado' || item.status === 'enfileirado'
                            ? 'rgba(22, 163, 74, 0.04)'
                            : item.status === 'erro'
                              ? 'rgba(220, 38, 38, 0.04)'
                              : 'transparent',
                      }}
                    >
                      <button
                        type="button"
                        disabled={enviando || item.status === 'enviado' || item.status === 'enfileirado'}
                        onClick={() =>
                          setItens((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, tipo: proximoTipo(x.tipo) } : x))
                          )
                        }
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 5,
                          padding: '4px 8px',
                          borderRadius: 7,
                          border: 'none',
                          background: badgeStyle.bg,
                          color: badgeStyle.color,
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: enviando ? 'default' : 'pointer',
                        }}
                      >
                        {badgeStyle.icon}
                        {labelTipo(item.tipo)}
                      </button>

                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.nome}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {formatarTamanho(item.tamanho)}
                          {item.erro && <span style={{ color: 'var(--dk-tx-dc2626, #dc2626)', marginLeft: 8 }}>{item.erro}</span>}
                        </div>
                      </div>

                      <input
                        type="text"
                        className="form-control"
                        placeholder="Legenda opcional..."
                        value={item.legenda}
                        disabled={enviando || item.status === 'enviado' || item.status === 'enfileirado'}
                        onChange={(e) =>
                          setItens((prev) =>
                            prev.map((x) => (x.id === item.id ? { ...x, legenda: e.target.value } : x))
                          )
                        }
                        style={{ fontSize: 12.5, padding: '5px 8px' }}
                      />

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', fontSize: 12, fontWeight: 600 }}>
                        {item.status === 'pendente' && <span style={{ color: 'var(--text-muted)' }}>Na fila</span>}
                        {item.status === 'enviando' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--accent)' }}>
                            <Loader2 size={13} className="animate-spin" />
                            Enviando...
                          </span>
                        )}
                        {item.status === 'enviado' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--dk-tx-15803d, #15803d)' }}>
                            <CheckCircle2 size={14} />
                            Enviado
                          </span>
                        )}
                        {item.status === 'enfileirado' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--dk-tx-0369a1, #0369a1)' }}>
                            <CheckCircle2 size={14} />
                            Na fila WA
                          </span>
                        )}
                        {item.status === 'erro' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--dk-tx-dc2626, #dc2626)' }}>
                            <XCircle size={14} />
                            Erro
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={enviando}
                        onClick={() => setItens((prev) => prev.filter((x) => x.id !== item.id))}
                        style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: enviando ? 'not-allowed' : 'pointer', padding: 4 }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Passo 3: Mensagem do Mês + Botão de Envio */}
          <div
            style={{
              background: 'var(--bg-card2)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: 16,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={usarCapa}
                onChange={(e) => setUsarCapa(e.target.checked)}
                disabled={enviando}
              />
              Enviar mensagem de abertura do mês no grupo antes dos arquivos
            </label>

            {usarCapa && (
              <textarea
                className="form-control"
                rows={4}
                value={mensagemCapa}
                disabled={enviando}
                onChange={(e) => {
                  setCapaEditadaManual(true);
                  setMensagemCapa(e.target.value);
                }}
                style={{ fontSize: 13, resize: 'vertical' }}
              />
            )}

            {enviando && progresso.total > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, fontWeight: 600 }}>
                  <span>Enviando documentos para {grupoSelecionado?.nome || 'o grupo'}...</span>
                  <span>
                    {progresso.atual} de {progresso.total}
                  </span>
                </div>
                <div style={{ width: '100%', height: 7, borderRadius: 999, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.round((progresso.atual / progresso.total) * 100)}%`, height: '100%', background: '#16a34a', transition: 'width 0.25s ease' }} />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                {grupoSelecionado ? (
                  <>
                    Destino: <strong style={{ color: 'var(--text-primary)' }}>{grupoSelecionado.nome}</strong>
                  </>
                ) : (
                  'Selecione um grupo acima para habilitar o envio.'
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {contadores.falhas > 0 && !enviando && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => dispararLote(true)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
                  >
                    <RotateCcw size={14} />
                    Reenviar falhas ({contadores.falhas})
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={enviando || !groupJid || totalItensEnvio === 0}
                  onClick={() => dispararLote(false)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 18px',
                    fontSize: 13.5,
                    fontWeight: 700,
                    background: enviando || !groupJid || totalItensEnvio === 0 ? undefined : '#15803d',
                    borderColor: enviando || !groupJid || totalItensEnvio === 0 ? undefined : '#15803d',
                  }}
                >
                  {enviando ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      Enviando {progresso.atual}/{progresso.total}...
                    </>
                  ) : (
                    <>
                      <WhatsAppIcon size={15} color="#ffffff" />
                      Enviar {totalItensEnvio > 0 ? `${totalItensEnvio} documento(s)` : 'pacote do mês'} no grupo
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
