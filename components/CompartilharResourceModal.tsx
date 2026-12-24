'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Send,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

export type ModalTipoCompartilhamento = 'agenda' | 'orcamento_obra' | 'orcamento_agro' | 'orcamento_clinica';

interface LinkItem {
  id: string;
  token: string;
  tipo: string;
  recursoId: string;
  titulo: string;
  alvoTipo: 'conjuge' | 'cliente' | 'equipe';
  destinatarioNome: string;
  destinatarioTelefone: string;
  aprovadoStatus: 'pendente' | 'aprovado' | 'revisao';
  aprovadoPor: string;
  aprovadoObs: string;
  visualizacoes: number;
  createdAt: string;
}

interface CompartilhamentoRow {
  id: string;
  escopo: string;
  membroNome: string;
  membroPhone: string;
  donoNome: string;
  status: string;
  papel: string;
  souDono: boolean;
}

interface Props {
  aberto: boolean;
  onFechar: () => void;
  tipo: ModalTipoCompartilhamento;
  recursoId: string;
  tituloInicial: string;
  valorTotal?: number;
  alvoPadrao?: 'conjuge' | 'cliente' | 'equipe';
  destinatarioNomeInicial?: string;
  destinatarioTelefoneInicial?: string;
  ocultarLinkPublico?: boolean;
  onAtualizado?: () => void;
}

const NOME_ESCOPO_UI: Record<string, string> = {
  casal: 'Finanças + Agenda (Casal)',
  agro_familia: 'Agro + Finanças (Casal / Família)',
  agenda_conjuge: 'Somente Agenda (Cônjuge)',
  agenda_cliente: 'Agenda com Cliente',
  obras: 'Obras & Orçamentos de Produtos',
  agro: 'Somente Agro & Orçamentos (Sem finanças)',
  logistica: 'Frota & Logística',
  clinica: 'Clínica, Pacientes & Consultas',
};

export default function CompartilharResourceModal({
  aberto,
  onFechar,
  tipo,
  recursoId,
  tituloInicial,
  valorTotal,
  alvoPadrao = 'cliente',
  destinatarioNomeInicial = '',
  destinatarioTelefoneInicial = '',
  ocultarLinkPublico = false,
  onAtualizado,
}: Props) {
  const [carregando, setCarregando] = useState(false);
  const [salvandoLink, setSalvandoLink] = useState(false);
  const [salvandoConvite, setSalvandoConvite] = useState(false);

  const [links, setLinks] = useState<LinkItem[]>([]);
  const [compartilhamentos, setCompartilhamentos] = useState<CompartilhamentoRow[]>([]);

  const [alvoTipo, setAlvoTipo] = useState<'conjuge' | 'cliente' | 'equipe'>(alvoPadrao);
  const [tituloLink, setTituloLink] = useState(tituloInicial);
  const [destNome, setDestNome] = useState(destinatarioNomeInicial);
  const [destTelefone, setDestTelefone] = useState(destinatarioTelefoneInicial);
  const [incluirFinancasLink, setIncluirFinancasLink] = useState(alvoPadrao !== 'cliente' && tipo === 'orcamento_agro');
  const [enviarWhatsLink, setEnviarWhatsLink] = useState(true);
  const [ultimoLinkCriado, setUltimoLinkCriado] = useState<{
    url: string;
    linkWaMe: string;
    mensagem: string;
    whatsappEnviado: boolean;
  } | null>(null);

  const escopoPadraoConvite =
    tipo === 'agenda'
      ? alvoPadrao === 'conjuge'
        ? 'agenda_conjuge'
        : 'agenda_cliente'
      : tipo === 'orcamento_obra'
      ? 'obras'
      : tipo === 'orcamento_clinica'
      ? 'clinica'
      : alvoPadrao === 'conjuge'
      ? 'agro_familia'
      : 'agro';
  const [escopoConvite, setEscopoConvite] = useState<string>(escopoPadraoConvite);
  const [conviteNome, setConviteNome] = useState(destinatarioNomeInicial);
  const [conviteTelefone, setConviteTelefone] = useState(destinatarioTelefoneInicial);

  useEffect(() => {
    if (!aberto) return;
    setAlvoTipo(alvoPadrao);
    setTituloLink(tituloInicial);
    setDestNome(destinatarioNomeInicial);
    setDestTelefone(destinatarioTelefoneInicial);
    setConviteNome(destinatarioNomeInicial);
    setConviteTelefone(destinatarioTelefoneInicial);
    setIncluirFinancasLink(alvoPadrao !== 'cliente' && tipo === 'orcamento_agro');
    setEscopoConvite(
      tipo === 'agenda'
        ? alvoPadrao === 'conjuge'
          ? 'agenda_conjuge'
          : 'agenda_cliente'
        : tipo === 'orcamento_obra'
        ? 'obras'
        : tipo === 'orcamento_clinica'
        ? 'clinica'
        : alvoPadrao === 'conjuge'
        ? 'agro_familia'
        : 'agro'
    );
    setUltimoLinkCriado(null);
  }, [aberto, alvoPadrao, tituloInicial, destinatarioNomeInicial, destinatarioTelefoneInicial, tipo]);

  const carregar = useCallback(async () => {
    if (!aberto) return;
    setCarregando(true);
    try {
      const res = await fetch(`/api/financas-pessoais/compartilhamentos?tipo=${encodeURIComponent(tipo)}`);
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        setLinks(Array.isArray(d.links) ? d.links : []);
        setCompartilhamentos(Array.isArray(d.compartilhamentos) ? d.compartilhamentos : []);
      }
    } finally {
      setCarregando(false);
    }
  }, [aberto, tipo]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  if (!aberto) return null;

  const escoposDisponiveis =
    tipo === 'agenda'
      ? [
          { value: 'agenda_conjuge', label: 'Somente Agenda (Cônjuge)' },
          { value: 'agenda_cliente', label: 'Agenda de Visitas / Compromissos (Cliente)' },
          { value: 'casal', label: 'Finanças + Agenda (Casal Completo)' },
        ]
      : tipo === 'orcamento_obra'
      ? [
          { value: 'obras', label: 'Equipe / Sócio / Cônjuge da Obra (WhatsApp + Painel)' },
          { value: 'casal', label: 'Cônjuge (Finanças, Agenda & Obras)' },
        ]
      : tipo === 'orcamento_clinica'
      ? [
          { value: 'clinica', label: 'Recepção / Médico / Equipe da Clínica (WhatsApp + Painel)' },
          { value: 'casal', label: 'Cônjuge / Sócio Geral' },
        ]
      : [
          { value: 'agro_familia', label: 'Casal / Família no Agro (Agro + Finanças compartilhadas)' },
          { value: 'agro', label: 'Equipe / Cliente Agro (Somente Agro — finanças privadas)' },
          { value: 'casal', label: 'Cônjuge (Finanças, Agenda & Agro)' },
        ];

  const handleGerarLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvandoLink(true);
    try {
      const res = await fetch('/api/financas-pessoais/compartilhamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar_link',
          tipo,
          recursoId,
          titulo: tituloLink,
          alvoTipo,
          destinatarioNome: destNome,
          destinatarioTelefone: destTelefone,
          permiteAprovar: tipo !== 'agenda',
          incluirFinancas: tipo === 'orcamento_agro' && alvoTipo !== 'cliente' && incluirFinancasLink,
          enviarWhatsApp: enviarWhatsLink && Boolean(destTelefone.trim()),
          valorTotal,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao gerar link de compartilhamento.');
        return;
      }
      setUltimoLinkCriado({
        url: String(d.url || ''),
        linkWaMe: String(d.linkWaMe || ''),
        mensagem: String(d.mensagem || ''),
        whatsappEnviado: Boolean(d.whatsappEnviado),
      });
      toast.success(
        d.whatsappEnviado
          ? 'Link criado e enviado no WhatsApp!'
          : 'Link seguro criado! Copie ou envie no WhatsApp abaixo.'
      );
      carregar();
      onAtualizado?.();
    } finally {
      setSalvandoLink(false);
    }
  };

  const handleEnviarConviteWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conviteTelefone.trim()) {
      toast.error('Informe o WhatsApp com DDD.');
      return;
    }
    setSalvandoConvite(true);
    try {
      const res = await fetch('/api/financas-pessoais/compartilhamentos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'convidar',
          escopo: escopoConvite,
          nome: conviteNome,
          telefone: conviteTelefone,
          enviarWhatsApp: true,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Não foi possível enviar o convite.');
        return;
      }
      toast.success(d.mensagem || 'Convite registrado!');
      setConviteNome('');
      setConviteTelefone('');
      carregar();
      onAtualizado?.();
    } finally {
      setSalvandoConvite(false);
    }
  };

  const linksFiltrados = links.filter((l) => !recursoId || l.recursoId === recursoId || tipo === 'agenda');
  const compartilhamentosFiltrados = compartilhamentos.filter((c) =>
    escoposDisponiveis.some((e) => e.value === c.escopo)
  );

  const subtitulo =
    tipo === 'agenda'
      ? 'Compartilhe compromissos e lembretes com seu cônjuge ou cliente sem expor suas finanças pessoais.'
      : tipo === 'orcamento_obra'
      ? 'Envie o orçamento de produtos da obra com comparativo de valores ou libere acesso para cônjuge/equipe.'
      : tipo === 'orcamento_clinica'
      ? 'Envie o plano de tratamento para aprovação do paciente ou convide recepção/médicos para o controle da clínica.'
      : 'Compartilhe o orçamento de insumos e produtos agro com cliente, sócio ou cônjuge para aprovação online.';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: 'rgba(20, 20, 19, 0.56)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
      onClick={onFechar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 680,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: 'var(--dk-bg-f6f5f2, #f6f5f2)',
          borderRadius: 18,
          border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
          boxShadow: '0 24px 60px rgba(0,0,0,0.25)',
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {/* Cabeçalho */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Share2 size={18} color="#600000" />
              Compartilhar{' '}
              {tipo === 'agenda'
                ? 'Agenda'
                : tipo === 'orcamento_obra'
                  ? 'Orçamento da Obra'
                  : tipo === 'orcamento_clinica'
                    ? 'Plano / Equipe da Clínica'
                    : 'Orçamento de Produtos Agro'}
            </h3>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{subtitulo}</p>
          </div>
          <button
            type="button"
            onClick={onFechar}
            style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 10, padding: 6, cursor: 'pointer', color: 'var(--dk-tx-4a4945, #4a4945)' }}
          >
            <X size={16} />
          </button>
        </div>

        {/* 1. Link Público com Escopo (Sem login para Cliente ou Cônjuge) */}
        {!ocultarLinkPublico && (
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <Link2 size={16} color="#600000" />
            Gerar Link Direto (Cliente / Cônjuge visualiza sem precisar de senha)
          </div>

          <form onSubmit={handleGerarLink} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))', gap: 8 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block', marginBottom: 3 }}>Quem vai acessar?</label>
                <select
                  className="form-control"
                  value={alvoTipo}
                  onChange={(e) => setAlvoTipo(e.target.value as 'conjuge' | 'cliente' | 'equipe')}
                >
                  <option value="cliente">Cliente</option>
                  <option value="conjuge">Cônjuge / Família</option>
                  <option value="equipe">Equipe / Sócio</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block', marginBottom: 3 }}>Nome do destinatário</label>
                <input
                  className="form-control"
                  placeholder="Ex.: Ana / Marcos Silva"
                  value={destNome}
                  onChange={(e) => setDestNome(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block', marginBottom: 3 }}>WhatsApp com DDD</label>
                <input
                  className="form-control"
                  placeholder="Ex.: 46 99999-8888"
                  value={destTelefone}
                  onChange={(e) => setDestTelefone(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 8, alignItems: 'end' }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'block', marginBottom: 3 }}>Título exibido no link</label>
                <input
                  className="form-control"
                  required
                  value={tituloLink}
                  onChange={(e) => setTituloLink(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={salvandoLink}
                className="btn"
                style={{ background: '#600000', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, height: 38, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              >
                <Share2 size={14} /> {salvandoLink ? 'Gerando...' : 'Gerar Link Seguro'}
              </button>
            </div>

            {tipo === 'orcamento_agro' && alvoTipo !== 'cliente' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, color: 'var(--dk-tx-600000, #600000)', cursor: 'pointer' }}>
                <input type="checkbox" checked={incluirFinancasLink} onChange={(e) => setIncluirFinancasLink(e.target.checked)} />
                Incluir resumo financeiro do Agro &amp; Finanças do Casal/Família neste link
              </label>
            )}
            {destTelefone.trim() && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600, color: 'var(--dk-tx-15803d, #15803d)', cursor: 'pointer' }}>
                <input type="checkbox" checked={enviarWhatsLink} onChange={(e) => setEnviarWhatsLink(e.target.checked)} />
                Enviar automaticamente pelo WhatsApp do Privilege Léo
              </label>
            )}
          </form>

          {ultimoLinkCriado && (
            <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-86efac, #86efac)', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--dk-tx-166534, #166534)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} /> Link pronto para compartilhar!
              </div>
              <div style={{ fontSize: 12, wordBreak: 'break-all', color: 'var(--dk-tx-14532d, #14532d)', background: 'var(--dk-bg-ffffff, #fff)', padding: '6px 10px', borderRadius: 8, border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)' }}>
                {ultimoLinkCriado.url}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: 12, fontWeight: 700 }}
                  onClick={() => {
                    navigator.clipboard?.writeText(ultimoLinkCriado.url);
                    toast.success('Link copiado!');
                  }}
                >
                  <Copy size={13} /> Copiar Link
                </button>
                <a
                  href={ultimoLinkCriado.linkWaMe}
                  target="_blank"
                  rel="noreferrer"
                  className="btn"
                  style={{ background: '#15803d', color: '#fff', border: 'none', fontSize: 12, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Send size={13} /> Enviar no WhatsApp
                </a>
                <a
                  href={ultimoLinkCriado.url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                  style={{ fontSize: 12, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <ExternalLink size={13} /> Abrir Visualização
                </a>
              </div>
            </div>
          )}

          {linksFiltrados.length > 0 && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', textTransform: 'uppercase' }}>
                Links Ativos ({linksFiltrados.length})
              </div>
              {linksFiltrados.map((l) => {
                const urlAbs =
                  typeof window !== 'undefined' ? `${window.location.origin}/compartilhar/${l.token}` : `/compartilhar/${l.token}`;
                return (
                  <div
                    key={l.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--dk-bg-f6f5f2, #f6f5f2)',
                      border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-141413, #141413)' }}>
                        {l.titulo}
                        {l.destinatarioNome ? ` · ${l.destinatarioNome}` : ''}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span>Perfil: {l.alvoTipo}</span>
                        <span>· {l.visualizacoes} acessos</span>
                        {tipo !== 'agenda' && (
                          <span
                            style={{
                              fontWeight: 700,
                              color:
                                l.aprovadoStatus === 'aprovado'
                                  ? 'var(--dk-tx-15803d, #15803d)'
                                  : l.aprovadoStatus === 'revisao'
                                  ? 'var(--dk-tx-b45309, #b45309)'
                                  : 'var(--dk-tx-6e6c66, #6e6c66)',
                            }}
                          >
                            · {l.aprovadoStatus === 'aprovado' ? `Aprovado${l.aprovadoPor ? ` por ${l.aprovadoPor}` : ''}` : l.aprovadoStatus === 'revisao' ? 'Revisão solicitada' : 'Aguardando retorno'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '4px 8px', fontSize: 11.5 }}
                        onClick={() => {
                          navigator.clipboard?.writeText(urlAbs);
                          toast.success('Link copiado!');
                        }}
                      >
                        <Copy size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '4px 8px', fontSize: 11.5, color: 'var(--dk-tx-b91c1c, #b91c1c)' }}
                        onClick={async () => {
                          await fetch(`/api/financas-pessoais/compartilhamentos?tipo=link&id=${encodeURIComponent(l.id)}`, {
                            method: 'DELETE',
                          });
                          toast.success('Link revogado.');
                          carregar();
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* 2. Compartilhamento Contínuo via WhatsApp do Léo (Lembretes & Painel Compartilhado) */}
        <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)', display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Users size={16} color="#a88948" />
            Convidar no WhatsApp do Léo (Notificações & Acesso Contínuo)
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
            O convidado recebe um convite no WhatsApp e confirma respondendo <strong>ACEITO COMPARTILHAR</strong>. Finanças pessoais ficam protegidas quando você escolhe apenas Agenda, Obras ou Agro.
          </p>

          <form onSubmit={handleEnviarConviteWhatsApp} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))', gap: 8 }}>
            <select
              className="form-control"
              value={escopoConvite}
              onChange={(e) => setEscopoConvite(e.target.value)}
            >
              {escoposDisponiveis.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <input
              className="form-control"
              placeholder="Nome (ex.: Ana)"
              value={conviteNome}
              onChange={(e) => setConviteNome(e.target.value)}
            />
            <input
              className="form-control"
              required
              placeholder="WhatsApp c/ DDD"
              value={conviteTelefone}
              onChange={(e) => setConviteTelefone(e.target.value)}
            />
            <button
              type="submit"
              disabled={salvandoConvite}
              className="btn"
              style={{ background: '#141413', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <UserPlus size={14} /> {salvandoConvite ? 'Enviando...' : 'Convidar'}
            </button>
          </form>

          {carregando ? (
            <div style={{ fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 10 }}>Carregando compartilhamentos...</div>
          ) : (
            compartilhamentosFiltrados.length > 0 && (
              <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {compartilhamentosFiltrados.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: 'var(--dk-bg-f6f5f2, #f6f5f2)',
                      border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--dk-tx-141413, #141413)' }}>
                        {c.souDono ? c.membroNome || c.membroPhone : c.donoNome} ·{' '}
                        <span style={{ color: 'var(--dk-tx-600000, #600000)' }}>{NOME_ESCOPO_UI[c.escopo] || c.escopo}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                        Status: <strong>{c.status === 'ativo' ? 'Ativo' : 'Aguardando aceite'}</strong>
                        {c.souDono && c.membroPhone ? ` · ${c.membroPhone}` : ' · Você participa'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 8px', color: 'var(--dk-tx-b91c1c, #b91c1c)', fontSize: 11.5 }}
                      onClick={async () => {
                        await fetch(`/api/financas-pessoais/compartilhamentos?tipo=convite&id=${encodeURIComponent(c.id)}`, {
                          method: 'DELETE',
                        });
                        toast.success('Compartilhamento encerrado.');
                        carregar();
                        onAtualizado?.();
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
