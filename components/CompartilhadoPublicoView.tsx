'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  HardHat,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Sprout,
  Stethoscope,
} from 'lucide-react';
import { toast } from 'sonner';
import type { DadosPublicosLinkCompartilhado } from '../lib/leo-links-compartilhados';

function fmtBRL(v: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
}

export default function CompartilhadoPublicoView({ token }: { token: string }) {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [dados, setDados] = useState<DadosPublicosLinkCompartilhado | null>(null);

  const [nomeResp, setNomeResp] = useState('');
  const [obsResp, setObsResp] = useState('');
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro('');
    try {
      const res = await fetch(`/api/compartilhar/${encodeURIComponent(token)}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErro(d.error || 'Link não encontrado ou expirado.');
        setDados(null);
        return;
      }
      setDados(d);
      if (d?.link?.destinatarioNome) setNomeResp((prev) => prev || d.link.destinatarioNome);
    } finally {
      setCarregando(false);
    }
  }, [token]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const enviarAprovacao = async (status: 'aprovado' | 'revisao') => {
    setEnviando(true);
    try {
      const res = await fetch(`/api/compartilhar/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, nome: nomeResp, observacao: obsResp }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(d.error || 'Erro ao registrar sua resposta.');
        return;
      }
      toast.success(status === 'aprovado' ? 'Orçamento aprovado com sucesso!' : 'Solicitação de revisão enviada!');
      setObsResp('');
      carregar();
    } finally {
      setEnviando(false);
    }
  };

  if (carregando) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--dk-bg-f6f5f2, #f6f5f2)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
        Carregando visualização segura...
      </div>
    );
  }

  if (erro || !dados) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--dk-bg-f6f5f2, #f6f5f2)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ maxWidth: 460, width: '100%', background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 24, textAlign: 'center' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)' }}>Link indisponível</h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{erro || 'Este link foi revogado ou expirou.'}</p>
        </div>
      </div>
    );
  }

  const { link, agenda, orcamentoObra, orcamentoAgro, orcamentoClinica } = dados;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--dk-bg-f6f5f2, #f6f5f2)', padding: '24px 14px 48px', color: 'var(--dk-tx-141413, #141413)' }}>
      <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Header Private Banking */}
        <div
          style={{
            background: 'var(--dk-bg-ffffff, #fff)',
            border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
            borderTop: '4px solid #600000',
            borderRadius: 16,
            padding: 20,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--dk-tx-a88948, #a88948)', letterSpacing: '0.06em', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={14} /> Privilege Léo · Acesso Compartilhado Seguro
            </div>
            <h1 style={{ margin: '6px 0 4px', fontSize: 21, fontWeight: 900, color: 'var(--dk-tx-141413, #141413)' }}>{link.titulo}</h1>
            <div style={{ fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
              Compartilhado por <strong>{link.donoNome || 'Privilege Léo'}</strong>
              {link.destinatarioNome ? ` · Para: ${link.destinatarioNome}` : ''}
            </div>
          </div>

          {link.tipo !== 'agenda' && (
            <span
              style={{
                padding: '6px 12px',
                borderRadius: 99,
                fontSize: 12.5,
                fontWeight: 800,
                background:
                  link.aprovadoStatus === 'aprovado'
                    ? 'var(--dk-bg-dcfce7, #dcfce7)'
                    : link.aprovadoStatus === 'revisao'
                    ? 'var(--dk-bg-fef3c7, #fef3c7)'
                    : 'var(--dk-bg-f3f2ee, #f3f2ee)',
                color:
                  link.aprovadoStatus === 'aprovado'
                    ? 'var(--dk-tx-166534, #166534)'
                    : link.aprovadoStatus === 'revisao'
                    ? 'var(--dk-tx-92400e, #92400e)'
                    : 'var(--dk-tx-4a4945, #4a4945)',
              }}
            >
              {link.aprovadoStatus === 'aprovado'
                ? '✓ Aprovado'
                : link.aprovadoStatus === 'revisao'
                ? 'Revisão solicitada'
                : 'Aguardando aprovação'}
            </span>
          )}
        </div>

        {/* Agenda Compartilhada */}
        {agenda && (
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 20 }}>
            <h2 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Calendar size={18} color="#600000" />
              Próximos Compromissos ({agenda.compromissos.length})
            </h2>
            {agenda.compromissos.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--dk-tx-6e6c66, #6e6c66)', fontSize: 13.5 }}>
                Nenhum compromisso futuro agendado para este compartilhamento no momento.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {agenda.compromissos.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: 'var(--dk-bg-f6f5f2, #f6f5f2)',
                      border: '1px solid var(--dk-bd-e6e4de, #e6e4de)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--dk-tx-141413, #141413)' }}>{c.titulo}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--dk-tx-4a4945, #4a4945)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={13} color="#600000" /> {c.dataHoraIso.replace('T', ' às ')}
                      </span>
                      {c.local && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <MapPin size={13} color="#a88948" /> {c.local}
                        </span>
                      )}
                    </div>
                    {c.observacoes && <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>{c.observacoes}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Orçamento de Produtos - Obras */}
        {orcamentoObra && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)', display: 'flex', alignItems: 'center', gap: 5 }}>
                    <HardHat size={15} color="#b45309" /> {orcamentoObra.obraNome || 'Obra'}
                  </div>
                  {orcamentoObra.endereco && (
                    <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 3 }}>{orcamentoObra.endereco}</div>
                  )}
                </div>
                {orcamentoObra.valorTotalSugerido > 0 && (
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Valor do Orçamento</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--dk-tx-600000, #600000)' }}>
                      {fmtBRL(orcamentoObra.valorTotalSugerido)}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {orcamentoObra.cotacoes.map((c) => (
              <div key={c.id} style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ClipboardList size={16} color="#600000" /> {c.titulo}
                  </h3>
                  {(c.valorOrcamentoCliente > 0 || c.valorAprovado > 0) && (
                    <span style={{ fontSize: 15, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)' }}>
                      {fmtBRL(c.valorOrcamentoCliente > 0 ? c.valorOrcamentoCliente : c.valorAprovado)}
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--dk-bg-f6f5f2, #f6f5f2)', fontSize: 13, whiteSpace: 'pre-line', color: 'var(--dk-tx-2b2a27, #2b2a27)' }}>
                  {c.itensTexto}
                </div>
                {c.prazoDesejado && (
                  <div style={{ marginTop: 8, fontSize: 12, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                    <strong>Prazo:</strong> {c.prazoDesejado}
                  </div>
                )}

                {c.propostas.length > 0 && (
                  <div style={{ marginTop: 12, overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--dk-bd-e6e4de, #e6e4de)', textAlign: 'left', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                          <th style={{ padding: '6px 8px' }}>Fornecedor / Opção</th>
                          <th style={{ padding: '6px 8px' }}>Valor</th>
                          <th style={{ padding: '6px 8px' }}>Prazo / Condição</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.propostas.map((p) => (
                          <tr key={p.id} style={{ borderBottom: '1px solid var(--dk-bd-f0efe9, #f0efe9)' }}>
                            <td style={{ padding: '8px', fontWeight: 700 }}>{p.fornecedorNome}</td>
                            <td style={{ padding: '8px', fontWeight: 800, color: p.valorTotal > 0 ? 'var(--dk-tx-141413, #141413)' : '#9ca3af' }}>
                              {p.valorTotal > 0 ? fmtBRL(p.valorTotal) : 'Aguardando'}
                            </td>
                            <td style={{ padding: '8px', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                              {[p.prazoEntrega, p.condicaoPagamento].filter(Boolean).join(' · ') || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Orçamento de Produtos - Agro */}
        {orcamentoAgro && (
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-15803d, #15803d)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Sprout size={15} /> Orçamento de Produtos Agro · {orcamentoAgro.orcamento.categoria}
                </div>
                <div style={{ fontSize: 13, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 4 }}>
                  {[orcamentoAgro.orcamento.propriedadeNome, orcamentoAgro.orcamento.safraNome]
                    .filter(Boolean)
                    .join(' · ') || 'Insumos & Produtos'}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Total do Orçamento</div>
                <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--dk-tx-15803d, #15803d)' }}>
                  {fmtBRL(orcamentoAgro.orcamento.valorTotal)}
                </div>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--dk-bd-e6e4de, #e6e4de)', textAlign: 'left', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                    <th style={{ padding: '8px 6px' }}>Produto / Insumo</th>
                    <th style={{ padding: '8px 6px' }}>Qtd</th>
                    <th style={{ padding: '8px 6px' }}>Unitário</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {orcamentoAgro.orcamento.itens.map((it, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid var(--dk-bd-f0efe9, #f0efe9)' }}>
                      <td style={{ padding: '9px 6px' }}>
                        <div style={{ fontWeight: 700 }}>{it.produto}</div>
                        {it.fornecedor && <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{it.fornecedor}</div>}
                      </td>
                      <td style={{ padding: '9px 6px' }}>
                        {it.quantidade} {it.unidade}
                      </td>
                      <td style={{ padding: '9px 6px' }}>{fmtBRL(it.valorUnitario)}</td>
                      <td style={{ padding: '9px 6px', textAlign: 'right', fontWeight: 800 }}>{fmtBRL(it.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(orcamentoAgro.orcamento.validade || orcamentoAgro.orcamento.observacoes) && (
              <div style={{ marginTop: 12, padding: 12, borderRadius: 10, background: 'var(--dk-bg-f6f5f2, #f6f5f2)', fontSize: 12.5, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                {orcamentoAgro.orcamento.validade && (
                  <div><strong>Validade:</strong> {orcamentoAgro.orcamento.validade}</div>
                )}
                {orcamentoAgro.orcamento.observacoes && (
                  <div><strong>Observações:</strong> {orcamentoAgro.orcamento.observacoes}</div>
                )}
              </div>
            )}

            {orcamentoAgro.resumoFinanceiro && (
              <div style={{ marginTop: 14, padding: 14, borderRadius: 12, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)' }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--dk-tx-166534, #166534)', marginBottom: 8 }}>
                  💰 Resumo Financeiro Compartilhado (Agro &amp; Casal/Família)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 155px), 1fr))', gap: 10, fontSize: 12.5 }}>
                  <div style={{ background: 'var(--dk-bg-ffffff, #fff)', padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-dcfce7, #dcfce7)' }}>
                    <div style={{ color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Receitas Agro</div>
                    <strong style={{ color: 'var(--dk-tx-15803d, #15803d)', fontSize: 15 }}>{fmtBRL(orcamentoAgro.resumoFinanceiro.receitasAgro)}</strong>
                  </div>
                  <div style={{ background: 'var(--dk-bg-ffffff, #fff)', padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-dcfce7, #dcfce7)' }}>
                    <div style={{ color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Despesas Agro</div>
                    <strong style={{ color: 'var(--dk-tx-b91c1c, #b91c1c)', fontSize: 15 }}>{fmtBRL(orcamentoAgro.resumoFinanceiro.despesasAgro)}</strong>
                  </div>
                  <div style={{ background: 'var(--dk-bg-ffffff, #fff)', padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-dcfce7, #dcfce7)' }}>
                    <div style={{ color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Resultado Agro</div>
                    <strong style={{ color: orcamentoAgro.resumoFinanceiro.resultadoAgro >= 0 ? 'var(--dk-tx-15803d, #15803d)' : 'var(--dk-tx-b91c1c, #b91c1c)', fontSize: 15 }}>
                      {fmtBRL(orcamentoAgro.resumoFinanceiro.resultadoAgro)}
                    </strong>
                  </div>
                  <div style={{ background: 'var(--dk-bg-ffffff, #fff)', padding: 10, borderRadius: 8, border: '1px solid var(--dk-bd-dcfce7, #dcfce7)' }}>
                    <div style={{ color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Saldo Família ({orcamentoAgro.resumoFinanceiro.mesReferencia})</div>
                    <strong style={{ color: orcamentoAgro.resumoFinanceiro.saldoFamiliaMes >= 0 ? 'var(--dk-tx-141413, #141413)' : 'var(--dk-tx-b91c1c, #b91c1c)', fontSize: 15 }}>
                      {fmtBRL(orcamentoAgro.resumoFinanceiro.saldoFamiliaMes)}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Plano de Tratamento / Orçamento - Clínica */}
        {orcamentoClinica && (
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dk-tx-600000, #600000)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Stethoscope size={14} /> {orcamentoClinica.orcamento.clinicaNome}
                </div>
                <h2 style={{ margin: '4px 0 0', fontSize: 18, fontWeight: 800, color: 'var(--dk-tx-141413, #141413)' }}>
                  {orcamentoClinica.orcamento.titulo}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6e6c66, #6e6c66)', marginTop: 2 }}>
                  {[
                    orcamentoClinica.orcamento.pacienteNome ? `Paciente: ${orcamentoClinica.orcamento.pacienteNome}` : '',
                    orcamentoClinica.orcamento.profissional ? `Profissional: ${orcamentoClinica.orcamento.profissional}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11.5, color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>Valor do Plano</div>
                <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--dk-tx-600000, #600000)' }}>{fmtBRL(orcamentoClinica.orcamento.valorTotal)}</div>
                {orcamentoClinica.orcamento.desconto > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--dk-tx-15803d, #15803d)' }}>
                    Inclui desconto de {fmtBRL(orcamentoClinica.orcamento.desconto)}
                  </div>
                )}
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--dk-bd-e6e4de, #e6e4de)', textAlign: 'left', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>
                    <th style={{ padding: '7px 8px' }}>Procedimento</th>
                    <th style={{ padding: '7px 8px' }}>Região / Sessões</th>
                    <th style={{ padding: '7px 8px' }}>Qtd</th>
                    <th style={{ padding: '7px 8px' }}>Unitário</th>
                    <th style={{ padding: '7px 8px' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {orcamentoClinica.orcamento.itens.map((it, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--dk-bd-f0efe9, #f0efe9)' }}>
                      <td style={{ padding: '8px', fontWeight: 700 }}>{it.procedimento}</td>
                      <td style={{ padding: '8px', color: 'var(--dk-tx-6e6c66, #6e6c66)' }}>{it.denteOuRegiao || '—'}</td>
                      <td style={{ padding: '8px' }}>{it.quantidade}</td>
                      <td style={{ padding: '8px' }}>{fmtBRL(it.valorUnitario)}</td>
                      <td style={{ padding: '8px', fontWeight: 800 }}>{fmtBRL(it.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(orcamentoClinica.orcamento.validade || orcamentoClinica.orcamento.observacoes) && (
              <div style={{ marginTop: 12, padding: 10, borderRadius: 10, background: 'var(--dk-bg-f6f5f2, #f6f5f2)', fontSize: 12.5, color: 'var(--dk-tx-4a4945, #4a4945)' }}>
                {orcamentoClinica.orcamento.validade && (
                  <div><strong>Validade:</strong> {orcamentoClinica.orcamento.validade}</div>
                )}
                {orcamentoClinica.orcamento.observacoes && (
                  <div><strong>Observações:</strong> {orcamentoClinica.orcamento.observacoes}</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Aprovação / Retorno do Cliente (apenas para Orçamentos com permissão) */}
        {link.tipo !== 'agenda' && link.permiteAprovar && (
          <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e6e4de, #e6e4de)', borderRadius: 16, padding: 18 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={16} color="#15803d" /> Retorno / Aprovação do Orçamento
            </h3>

            {link.aprovadoStatus !== 'pendente' && (
              <div style={{ marginBottom: 12, padding: 12, borderRadius: 10, background: 'var(--dk-bg-f0fdf4, #f0fdf4)', border: '1px solid var(--dk-bd-bbf7d0, #bbf7d0)', fontSize: 13, color: 'var(--dk-tx-166534, #166534)' }}>
                Status atual: <strong>{link.aprovadoStatus === 'aprovado' ? 'Aprovado' : 'Revisão solicitada'}</strong>
                {link.aprovadoPor ? ` por ${link.aprovadoPor}` : ''}.
                {link.aprovadoObs ? ` Obs.: "${link.aprovadoObs}"` : ''}
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 8, marginBottom: 10 }}>
              <input
                className="form-control"
                placeholder="Seu nome"
                value={nomeResp}
                onChange={(e) => setNomeResp(e.target.value)}
              />
              <input
                className="form-control"
                placeholder="Observação ou comentário opcional"
                value={obsResp}
                onChange={(e) => setObsResp(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={enviando}
                onClick={() => enviarAprovacao('aprovado')}
                className="btn"
                style={{ background: '#15803d', color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <CheckCircle2 size={14} /> {enviando ? 'Enviando...' : 'Aprovar Orçamento'}
              </button>
              <button
                type="button"
                disabled={enviando}
                onClick={() => enviarAprovacao('revisao')}
                className="btn btn-secondary"
                style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <MessageSquare size={14} /> Solicitar Ajuste / Revisão
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
