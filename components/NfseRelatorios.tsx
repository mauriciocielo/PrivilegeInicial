'use client';

import { useEffect, useMemo, useState } from 'react';
import { FileText, BarChart3, Sparkles, ChevronDown, ChevronRight } from 'lucide-react';
import type { NfsE, Empresa } from '../lib/store';
import { fmt } from '../lib/reports';
import ComercialExportBar from './ComercialExportBar';
import { formatarCpfCnpj } from '../lib/formatar-documento';

type Relatorio = 'notas' | 'faturamento';
type Agrupamento = 'mes' | 'cliente';

interface Props {
  /** Notas prestadas já filtradas pelo período da tela. */
  notas: NfsE[];
  empresa: Empresa | null;
  /** Ambiente configurado: em homologação, o relatório mostra as notas de teste. */
  ambiente: 'homologacao' | 'producao' | null;
  periodo: string;
  analiseIaVisivel: boolean;
  onAlternarAnaliseIa: () => void;
}

const retidoNaNota = (n: NfsE) =>
  (n.valorIr || 0) + (n.valorPis || 0) + (n.valorCofins || 0) + (n.valorCsll || 0) + (n.valorInss || 0)
  + (n.issRetido ? n.valorIss || 0 : 0);

const mesAnoBr = (competencia: string) => (competencia ? `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}` : '—');
const dataBr = (data: string) => (data ? data.slice(0, 10).split('-').reverse().join('/') : '—');

/** Relatórios só com notas emitidas (autorizadas e não canceladas): lista das notas e faturamento. */
export default function NfseRelatorios({ notas, empresa, ambiente, periodo, analiseIaVisivel, onAlternarAnaliseIa }: Props) {
  const [relatorio, setRelatorio] = useState<Relatorio>('notas');
  const [agrupamento, setAgrupamento] = useState<Agrupamento>('mes');
  const emTeste = ambiente === 'homologacao';

  // Fechado por padrão: só abre quando o usuário quer ver. A escolha vale para este navegador.
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    try { setAberto(localStorage.getItem('nfse_relatorios_abertos') === '1'); } catch { /* sem armazenamento: fica fechado */ }
  }, []);
  const alternarAberto = () => setAberto(v => {
    try { localStorage.setItem('nfse_relatorios_abertos', v ? '0' : '1'); } catch { /* segue só nesta sessão */ }
    return !v;
  });

  const emitidas = useMemo(() => notas
    .filter(n => n.status === 'emitida' && (n.ambiente || 'producao') === (ambiente || 'producao'))
    .sort((a, b) => a.dataEmissao.localeCompare(b.dataEmissao) || a.numero.localeCompare(b.numero, 'pt-BR', { numeric: true })),
  [notas, ambiente]);

  const total = useMemo(() => emitidas.reduce((t, n) => ({
    servicos: t.servicos + (n.valorServicos || 0),
    iss: t.iss + (n.valorIss || 0),
    retido: t.retido + retidoNaNota(n),
    liquido: t.liquido + (n.valorLiquido || 0),
  }), { servicos: 0, iss: 0, retido: 0, liquido: 0 }), [emitidas]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, { rotulo: string; doc: string; qtd: number; servicos: number; iss: number; retido: number; liquido: number }>();
    for (const n of emitidas) {
      const chave = agrupamento === 'mes' ? n.dataCompetencia || n.dataEmissao.slice(0, 7) : (n.tomadorCnpjCpf || n.tomadorRazaoSocial || '—');
      const g = mapa.get(chave) || {
        rotulo: agrupamento === 'mes' ? mesAnoBr(chave) : (n.tomadorRazaoSocial || '—'),
        doc: agrupamento === 'mes' ? '' : (n.tomadorCnpjCpf ? formatarCpfCnpj(n.tomadorCnpjCpf) : '—'),
        qtd: 0, servicos: 0, iss: 0, retido: 0, liquido: 0,
      };
      g.qtd += 1;
      g.servicos += n.valorServicos || 0;
      g.iss += n.valorIss || 0;
      g.retido += retidoNaNota(n);
      g.liquido += n.valorLiquido || 0;
      mapa.set(chave, g);
    }
    const lista = [...mapa.entries()];
    return agrupamento === 'mes'
      ? lista.sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => g)
      : lista.map(([, g]) => g).sort((a, b) => b.servicos - a.servicos);
  }, [emitidas, agrupamento]);

  if (!empresa) return null;

  const sufixo = `${periodo}${emTeste ? ' — ambiente de teste' : ''}`;
  const kpis = [
    { label: 'Notas emitidas', value: String(emitidas.length) },
    { label: 'Valor dos serviços', value: fmt.currency(total.servicos) },
    { label: 'ISS', value: fmt.currency(total.iss) },
    { label: 'Retenções', value: fmt.currency(total.retido) },
    { label: 'Valor líquido', value: fmt.currency(total.liquido) },
  ];

  const botao = (ativo: boolean) => ({
    background: ativo ? '#111827' : '#fff',
    color: ativo ? '#fff' : '#374151',
    border: `1px solid ${ativo ? '#111827' : '#e5e7eb'}`,
    borderRadius: 8,
    padding: '7px 14px',
    fontSize: 14,
    fontWeight: 600,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    cursor: 'pointer',
  });

  return (
    <div style={{ background: 'var(--dk-bg-ffffff, #fff)', border: '1px solid var(--dk-bd-e5e7eb, #e5e7eb)', borderRadius: 16, padding: aberto ? '18px 20px' : '10px 18px', marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <button
          type="button"
          onClick={alternarAberto}
          aria-expanded={aberto}
          title={aberto ? 'Ocultar relatórios' : 'Mostrar relatórios'}
          style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
        >
          {aberto ? <ChevronDown size={20} color="#6b7280" /> : <ChevronRight size={20} color="#6b7280" />}
          <span>
            <span style={{ display: 'block', fontSize: aberto ? 19 : 16.5, fontWeight: 700, color: 'var(--dk-tx-111827, #111827)' }}>Relatórios das notas emitidas</span>
            <span style={{ display: 'block', fontSize: 13.5, color: 'var(--dk-tx-6b7280, #6b7280)', marginTop: 2 }}>
              {aberto
                ? `${sufixo}. Só notas autorizadas: rascunhos e canceladas ficam de fora.`
                : `${emitidas.length} nota(s) · ${fmt.currency(total.servicos)} — clique para ver os relatórios`}
            </span>
          </span>
        </button>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {aberto && <>
          <button type="button" style={botao(relatorio === 'notas')} onClick={() => setRelatorio('notas')}>
            <FileText size={15} /> Notas emitidas
          </button>
          <button type="button" style={botao(relatorio === 'faturamento')} onClick={() => setRelatorio('faturamento')}>
            <BarChart3 size={15} /> Faturamento
          </button>
          </>}
          <button
            type="button"
            style={{ ...botao(false), color: 'var(--dk-tx-6b7280, #6b7280)' }}
            onClick={onAlternarAnaliseIa}
            title="A análise automática com IA fica escondida até você pedir"
          >
            <Sparkles size={15} /> {analiseIaVisivel ? 'Ocultar análise com IA' : 'Mostrar análise com IA'}
          </button>
        </div>
      </div>

      {aberto && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, margin: '16px 0' }}>
        {kpis.map(k => (
          <div key={k.label} style={{ background: 'var(--dk-bg-f9fafb, #f9fafb)', border: '1px solid var(--dk-bd-f3f4f6, #f3f4f6)', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ fontSize: 12.5, color: 'var(--dk-tx-6b7280, #6b7280)', fontWeight: 600 }}>{k.label}</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--dk-tx-111827, #111827)', marginTop: 2 }}>{k.value}</div>
          </div>
        ))}
      </div>

      {emitidas.length === 0 ? (
        <div style={{ fontSize: 14, color: 'var(--dk-tx-6b7280, #6b7280)' }}>Nenhuma nota emitida no período.</div>
      ) : relatorio === 'notas' ? (
        <ComercialExportBar
          title={`Relatório de notas emitidas — ${sufixo}`}
          fileNameBase="relatorio_notas_emitidas"
          empresaNome={empresa.razaoSocial || empresa.nomeFantasia || undefined}
          empresaLogoData={empresa.logoData ?? null}
          kpis={kpis}
          columns={[
            { header: 'Número', key: 'numero' },
            { header: 'Emissão', key: 'emissao' },
            { header: 'Competência', key: 'competencia' },
            { header: 'Tomador', key: 'tomador' },
            { header: 'CNPJ/CPF', key: 'doc' },
            { header: 'Serviços', key: 'servicos' },
            { header: 'ISS', key: 'iss' },
            { header: 'Retenções', key: 'retido' },
            { header: 'Líquido', key: 'liquido' },
          ]}
          rows={emitidas.map(n => ({
            numero: n.numero || '—',
            emissao: dataBr(n.dataEmissao),
            competencia: mesAnoBr(n.dataCompetencia),
            tomador: n.tomadorRazaoSocial || '—',
            doc: n.tomadorCnpjCpf ? formatarCpfCnpj(n.tomadorCnpjCpf) : '—',
            servicos: fmt.currency(n.valorServicos || 0),
            iss: fmt.currency(n.valorIss || 0),
            retido: fmt.currency(retidoNaNota(n)),
            liquido: fmt.currency(n.valorLiquido || 0),
          }))}
        />
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, color: 'var(--dk-tx-374151, #374151)', fontWeight: 600 }}>Agrupar por</span>
            <button type="button" style={botao(agrupamento === 'mes')} onClick={() => setAgrupamento('mes')}>Mês de competência</button>
            <button type="button" style={botao(agrupamento === 'cliente')} onClick={() => setAgrupamento('cliente')}>Cliente (tomador)</button>
          </div>
          <div style={{ overflowX: 'auto', marginBottom: 12 }}>
            <table className="data-table" style={{ width: '100%', fontSize: 14 }}>
              <thead>
                <tr>
                  <th>{agrupamento === 'mes' ? 'Competência' : 'Cliente'}</th>
                  <th style={{ textAlign: 'right' }}>Notas</th>
                  <th style={{ textAlign: 'right' }}>Serviços</th>
                  <th style={{ textAlign: 'right' }}>ISS</th>
                  <th style={{ textAlign: 'right' }}>Retenções</th>
                  <th style={{ textAlign: 'right' }}>Líquido</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map(g => (
                  <tr key={`${g.rotulo}-${g.doc}`}>
                    <td>{g.rotulo}{g.doc && g.doc !== '—' ? <span style={{ color: '#9ca3af' }}> · {g.doc}</span> : null}</td>
                    <td style={{ textAlign: 'right' }}>{g.qtd}</td>
                    <td style={{ textAlign: 'right' }}>{fmt.currency(g.servicos)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt.currency(g.iss)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt.currency(g.retido)}</td>
                    <td style={{ textAlign: 'right' }}>{fmt.currency(g.liquido)}</td>
                  </tr>
                ))}
                <tr style={{ fontWeight: 700 }}>
                  <td>Total</td>
                  <td style={{ textAlign: 'right' }}>{emitidas.length}</td>
                  <td style={{ textAlign: 'right' }}>{fmt.currency(total.servicos)}</td>
                  <td style={{ textAlign: 'right' }}>{fmt.currency(total.iss)}</td>
                  <td style={{ textAlign: 'right' }}>{fmt.currency(total.retido)}</td>
                  <td style={{ textAlign: 'right' }}>{fmt.currency(total.liquido)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ComercialExportBar
            title={`Relatório de faturamento por ${agrupamento === 'mes' ? 'mês' : 'cliente'} — ${sufixo}`}
            fileNameBase={agrupamento === 'mes' ? 'relatorio_faturamento_mensal' : 'relatorio_faturamento_clientes'}
            empresaNome={empresa.razaoSocial || empresa.nomeFantasia || undefined}
            empresaLogoData={empresa.logoData ?? null}
            kpis={kpis}
            columns={[
              { header: agrupamento === 'mes' ? 'Competência' : 'Cliente', key: 'rotulo' },
              ...(agrupamento === 'cliente' ? [{ header: 'CNPJ/CPF', key: 'doc' }] : []),
              { header: 'Notas', key: 'qtd' },
              { header: 'Serviços', key: 'servicos' },
              { header: 'ISS', key: 'iss' },
              { header: 'Retenções', key: 'retido' },
              { header: 'Líquido', key: 'liquido' },
            ]}
            rows={[
              ...grupos.map(g => ({
                rotulo: g.rotulo,
                doc: g.doc,
                qtd: String(g.qtd),
                servicos: fmt.currency(g.servicos),
                iss: fmt.currency(g.iss),
                retido: fmt.currency(g.retido),
                liquido: fmt.currency(g.liquido),
              })),
              {
                rotulo: 'TOTAL',
                doc: '',
                qtd: String(emitidas.length),
                servicos: fmt.currency(total.servicos),
                iss: fmt.currency(total.iss),
                retido: fmt.currency(total.retido),
                liquido: fmt.currency(total.liquido),
              },
            ]}
          />
        </>
      )}
      </>}
    </div>
  );
}
